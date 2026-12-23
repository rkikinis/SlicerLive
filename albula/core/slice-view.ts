// One slice view: Steve's slice renderer (albula/steve/, unchanged), drawing a scan it gets from the core. Runs in the
// page. The view is given the core and holds on the entries, never data: the geometry and the window and level come from
// the core's handles, the voxels from the core's one texture on the graphics card (shared by every view). The view holds
// both entries until it is closed. Its renderer is private: what is shown changes only through the core (window and
// level) or through the view's own plane.

// Albula's copy of Steve's slice renderer: his, with Slicer's threshold added in marked blocks (core/slice-renderer.ts).
import { SliceRenderer, slicerDefaultOffset01 } from "./slice-renderer.ts";
import type { Gpu } from "../steve/render/device.ts";
import { applyMat4, patientToTextureFromIjkToRAS, texToRASFromIjkToRAS, volumeAABBFromIjkToRAS } from "../steve/render/mat4.ts";
import type { Core, Hold } from "./core.ts";
import type { DisplayData, ScanData, SegmentationData, SegmentationDisplayData } from "./kinds.ts";
import { colorTables, lut } from "./color-tables.ts";
import { type Plane, type PresetName, planeName, preset, samePlane } from "./plane.ts";

/** INTERPOLATE OFF, AROUND STEVE'S RENDERER (Ron, 2026-11-17, 19:53, "a it is": Slicer's Interpolate, built in version 2's
 *  own code around his renderer). His slice renderer, used here through Albula's marked copy (core/slice-renderer.ts,
 *  step 4 part 5b), samples the image through its linear sampler and keeps a nearest sampler for labels (its fields
 *  `sampler` and `nnSampler`, bound in `rebind`); off binds the nearest one in the linear one's place and rebuilds the
 *  binding, on puts the linear one back. His fields are private in TypeScript only, so they are reached by name here, in
 *  this one place; a copy that renames them is caught by core/steve-samplers.test.ts, which reads the copy for these
 *  names (critic 2026-11-18, qa/2026-11-18-step-4-part-5ab.md finding 10). The one binding also samples the overlay
 *  (`sample_slab_tex`): the image underneath's Interpolate decides the overlay's sampling too, where Slicer decides it per
 *  layer (vtkMRMLSliceLayerLogic.cxx:655-664). */
function setNearest(r: SliceRenderer, nearest: boolean): void {
  const x = r as unknown as { sampler: GPUSampler; nnSampler: GPUSampler; linearSampler?: GPUSampler; rebind(): void; scalarTex?: unknown };
  if (!x.sampler || !x.nnSampler || typeof x.rebind !== "function") throw new Error("Steve's slice renderer has no linear and nearest samplers by the names this code knows.");
  x.linearSampler ??= x.sampler;
  x.sampler = nearest ? x.nnSampler : x.linearSampler;
  if (x.scalarTex) x.rebind();
}

/** A view's plane by its name, Slicer's way: one of the three starting planes, or "reformat" for any other (plane.ts). */
export type Orientation = PresetName | "reformat";
type Vec3 = [number, number, number];
/** STEVE'S RENDERER KEEPS A PAN AND ZOOM AND A PLANE FOR EACH OF THREE ORIENTATIONS (his `viewState`, `basisOverride`); a
 *  view of any plane uses one of his slots, its plane given by his setBasis (core/slice-renderer.ts:498: "setBasis()
 *  accepts an arbitrary one"), so nothing of his is changed (step 4 part 6). */
const SLOT = "axial" as const;

/** Where a view's plane can go along its normal, in mm, and one step (the voxel size along the normal, as Slicer's
 *  GetSliceOffsetRangeResolution). */
export interface OffsetRange { min: number; max: number; step: number }

/** A segmentation a view draws. `fill`, `outline`: how strongly each is drawn, 0 to 1 (0 and 0: held, not drawn). */
interface ShownSegmentation {
  segmentation: Hold;
  display: Hold;
  tex: GPUTexture;
  palette: GPUTexture;
  p2t: Float32Array;
  maps: number;
  /** The label maps the segmentation has; more than `maps` when the card could not take them all. */
  held: number;
  fill: number;
  outline: number;
  /** The palette's colors as last written, so a change of something else does not write it again. */
  colors: string;
  /** Where along its own slices it is drawn (texture z, 0 to 1): a pass of a stack, only where the stack shows it. */
  clip?: readonly [number, number];
}

/** VERSION 1'S 2D OPACITIES (render/livescene.ts at the branch v1, slice2DOpacities): the fill at half the segmentation's
 *  opacity, the outline at its whole; nothing when it is not shown in the slices. No saved scene sets a fill or an outline
 *  of its own (surveyed 2026-11-21: no fill2D or outline2D in any scene of the databases), so these are the defaults. */
export function sliceOpacities(d: SegmentationDisplayData): { fill: number; outline: number } {
  if (d.visible !== 1) return { fill: 0, outline: 0 };
  const o = Number.isFinite(d.opacity) ? Math.max(0, Math.min(1, d.opacity)) : 1;
  return { fill: o * 0.5, outline: o };
}

/** VERSION 1'S PALETTE (render/livescene.ts at the branch v1, segPalette): each structure's color at its number, opaque;
 *  a structure not shown is transparent, so it drops out of the fill and its neighbors keep their outline against it.
 *  256 x 2 colors, red, green, blue, alpha, 0 to 255; the slice renderer reads the second row. */
export function slicePalette(g: SegmentationData, d: SegmentationDisplayData): Uint8Array {
  const p = new Uint8Array(256 * 2 * 4);
  g.structures.forEach((st, i) => {
    const v = st.value;
    // Its own switch in the slices too (structureVisible2D, 2026-12-13; none: on).
    if (v <= 0 || v > 255 || d.structureVisible[i] !== 1 || (d.structureVisible2D?.[i] ?? 1) !== 1) return;
    for (const row of [0, 1]) {
      const at = (row * 256 + v) * 4;
      // A folded group's one color, where the structure is in one (version 1's mergedColours over segPalette: only a label
      // already shown, so a hidden one stays hidden).
      const fold = d.foldColors && d.foldColors[3 * i] >= 0 ? d.foldColors : undefined;
      for (let c = 0; c < 3; c++) p[at + c] = Math.round(Math.max(0, Math.min(1, (fold ?? d.colors)[3 * i + c] ?? 0)) * 255);
      p[at + 3] = 255;
    }
  });
  return p;
}

export class SliceView {
  #core: Core;
  #renderer: SliceRenderer;
  #gpu: Gpu;
  #scan: Hold;
  #display: Hold;
  /** The color table and the sampling now drawn, so a refresh changes only what changed. */
  #table = 0;
  #nearest = false;
  #closed = false;
  #ijkToRAS: ArrayLike<number>;
  /** The scan's texture on the card (the core's, shared), for the 3D view's plane of this slice (step 4 part 5e). */
  #tex?: GPUTexture;
  #dims: Vec3;
  #lo: Vec3;
  #hi: Vec3;
  /** THE VIEW'S PLANE, ANY PLANE (step 4 part 6; Ron, 2026-11-18: "in the core"): its three directions; the views put the
   *  core's plane in before each drawing. Before part 6 the view held one of three axes, and a slice for each. */
  #plane: Plane = preset("axial");
  /** The plane's place along its normal, 0..1 of the volume's extent along it. */
  #at = 0.5;
  /** THE OVERLAY (step 4 part 5; Ron, 2026-11-18: "overlay", Slicer's foreground layer): a second scan drawn over this one
   *  by Steve's renderer's own foreground layer (setForeground, his files unchanged), through its own display settings;
   *  the view holds its two entries while it shows it. `opacity`: how strongly it is drawn, 0 to 1. */
  #fg?: { scan: Hold; display: Hold; p2t: Float32Array | number[]; tex: GPUTexture; table: number };
  #fgOpacity = 0;
  /** Asked for an overlay: only the latest request shows when two overlap. */
  #fgAsked = 0;
  /** Asked for another frame (swapScan): only the latest step shows when two overlap. */
  #swapAsked = 0;
  /** The texture of this slice's picture in the 3D view (picture3D), the view's own. */
  #pic?: { tex: GPUTexture; w: number; h: number };
  /** THE SEGMENTATIONS DRAWN OVER THE SCAN (step 6 piece 2; version 1's segOverlays, render/moduleserver/live-views.ts at the
   *  branch v1), back to front: each held as the scan is (its labels and how it is shown), its labels on the card (the
   *  core's, shared by every view), its colors (a palette of the view's own, 2 KB), its grid, and its fill and outline. */
  #segs: ShownSegmentation[] = [];
  /** Asked for a list of segmentations: only the latest request is kept when two overlap. */
  #segsAsked = 0;
  /** The pair of segmentations the renderer is bound to now ("" none), so it is bound again only when it changes. */
  #bound = "-";
  /** The format the view draws in (the renderer's), for a drawing read back. */
  #format: GPUTextureFormat = "rgba8unorm-srgb";

  private constructor(core: Core, gpu: Gpu, renderer: SliceRenderer, scan: Hold, display: Hold, dims: Vec3, ijkToRAS: ArrayLike<number>, lo: Vec3, hi: Vec3) {
    this.#core = core;
    this.#gpu = gpu;
    this.#renderer = renderer;
    this.#scan = scan;
    this.#display = display;
    this.#ijkToRAS = ijkToRAS;
    this.#dims = dims;
    this.#lo = lo;
    this.#hi = hi;
    renderer.setBasis(SLOT, { uDir: this.#plane.right, vDir: this.#plane.up, nDir: this.#plane.normal });
    this.#at = this.#startAt();
    renderer.setPlane(SLOT, this.#at);
  }

  /** A view of entry `scan` shown through entry `display`, for `user`; nothing if the core has no such entries. */
  static async open(core: Core, gpu: Gpu, scan: string, display: string, user: string, format?: GPUTextureFormat): Promise<SliceView | undefined> {
    const s = core.use<ScanData>(scan, user);
    const d = core.use<DisplayData>(display, user);
    const texture = s && d && s.kind === "scan" && d.kind === "display settings" ? await core.texture(s.hold, gpu.device) : undefined;
    if (!s || !d || !texture) {
      if (s) core.release(s.hold);
      if (d) core.release(d.hold);
      return undefined;
    }
    const r = new SliceRenderer(gpu, format);
    r.setOverlayOpacity(0); // no segmentation until one is given (Steve's renderer starts at 0.55)
    const { dims, ijkToRAS } = s.data;
    const [lo, hi] = volumeAABBFromIjkToRAS(ijkToRAS, dims);
    r.setVolume(patientToTextureFromIjkToRAS(ijkToRAS, dims), lo, hi);
    r.setTextures(texture);
    const view = new SliceView(core, gpu, r, s.hold, d.hold, [dims[0], dims[1], dims[2]], ijkToRAS, lo as Vec3, hi as Vec3);
    view.#tex = texture;
    view.#format = format ?? "rgba8unorm-srgb";
    view.refresh();
    return view;
  }

  /** Takes the display settings from the core again (after a change of appearance): window and level; the color table
   *  (Steve's renderer takes one after the window: 256 colors, setLayerLUTs; none for gray); Interpolate (Slicer's: on,
   *  linear, Steve's renderer as it is; off, nearest neighbor, his renderer's own nearest sampler bound in its place,
   *  his files unchanged: Ron, 2026-11-17, 19:53, "a it is"). */
  refresh(): void {
    const d = this.#core.read<DisplayData>(this.#display);
    if (!d) return;
    this.#renderer.setWindowLevel(d.data.window, d.data.level);
    const table = d.data.colorTable ?? 0;
    // The overlay's own window, level and color table, from its display settings (Slicer's: each layer its own).
    const f = this.#fg ? this.#core.read<DisplayData>(this.#fg.display) : undefined;
    const fgTable = f ? f.data.colorTable ?? 0 : -1;
    if (table !== this.#table || (this.#fg && fgTable !== this.#fg.table)) {
      const t = colorTables()[table];
      // Back to gray goes through a gray table, never Steve's "none" (null): that path still writes u[58], which his own
      // comment four lines below says lies inside the label layer's transform (slice-renderer.ts:421, :426-432; critic
      // 2026-11-17, part 2, finding 9). A view never given a table is drawn by his gray ramp, as before. The overlay's
      // table is his second row; none while there is no overlay.
      this.#renderer.setLayerLUTs(lut(t ?? colorTables()[0]), f ? lut(colorTables()[fgTable] ?? colorTables()[0]) : null);
      this.#table = table;
      if (this.#fg) this.#fg.table = fgTable;
    }
    if (this.#fg && f) this.#renderer.setForeground(this.#fg.tex, this.#fg.p2t as never, f.data.window, f.data.level, this.#fgOpacity, 0);
    // SLICER'S THRESHOLD, each layer its own (step 4 part 5b; Albula's copy of Steve's renderer, core/slice-renderer.ts).
    // EXACT TO THE CARD'S PRECISION, NOT BEYOND IT (critic 2026-11-18, qa/2026-11-18-step-4-part-5ab.md finding 1): the
    // scan is on the card as half-floats (core.ts; Ron, 2026-11-14), so whole numbers above 2048 are rounded there (to 2
    // up to 4096, 4 up to 8192, ... 32 above 32768) and the comparison is made on the rounded value; a voxel within one
    // such step of an end can fall on the other side. Values beyond the card's largest number are held at it, 65504
    // (core.ts halfBits, half-on-card.ts; not infinite: the critic's count used another rounding), so a lower end above it
    // is taken as it, or the held voxels would all be hidden; the same below -65504 for an upper end.
    const HALF_MAX = 65504;
    const thr = (x?: DisplayData): [number, number] | null =>
      x?.thresholdOn === 1 && Number.isFinite(x.thresholdLower) && Number.isFinite(x.thresholdUpper)
        ? [Math.min(x.thresholdLower!, HALF_MAX), Math.max(x.thresholdUpper!, -HALF_MAX)] : null;
    this.#renderer.setThresholds(thr(d.data), this.#fg && f ? thr(f.data) : null);
    const nearest = (d.data.interpolate ?? 1) === 0;
    if (nearest !== this.#nearest) {
      setNearest(this.#renderer, nearest);
      this.#nearest = nearest;
    }
  }

  /** Where Slicer puts a plane for a volume just loaded: for a starting plane the middle voxel along the scan's axis
   *  nearest its normal (Steve's slicerDefaultOffset01, checked against Slicer), for another plane the scan's middle. */
  #startAt(): number {
    const name = planeName(this.#plane);
    if (name !== "reformat") return slicerDefaultOffset01(name, this.#dims, this.#ijkToRAS, this.#lo, this.#hi);
    const mid = [(this.#lo[0] + this.#hi[0]) / 2, (this.#lo[1] + this.#hi[1]) / 2, (this.#lo[2] + this.#hi[2]) / 2];
    const n = this.#plane.normal, r = this.offsetRange();
    const d = mid[0] * n[0] + mid[1] * n[1] + mid[2] * n[2];
    return r.max > r.min ? (d - r.min) / (r.max - r.min) : 0.5;
  }

  #setAt(offset01: number): void {
    this.#at = Math.max(0, Math.min(1, offset01));
    this.#renderer.setPlane(SLOT, this.#at);
  }

  /** A named starting plane at a place along its normal, 0..1 of the scan's extent (the tests' and the old callers' form). */
  setPlane(name: PresetName, offset01: number): void {
    this.setPlaneTo(preset(name), Number.NaN);
    this.#setAt(offset01);
  }

  /** The plane's name, Slicer's way: axial, sagittal, coronal or reformat. */
  orientation(): Orientation {
    return planeName(this.#plane);
  }

  /** The view's plane: its right, up and normal in the patient. */
  planeNow(): Plane {
    const p = this.#plane;
    return { right: [...p.right] as Vec3, up: [...p.up] as Vec3, normal: [...p.normal] as Vec3 };
  }

  /** Shows another plane. `throughMm`: the slice position along the new normal; none: where Slicer puts a volume just
   *  loaded. The same plane again changes nothing. */
  setPlaneTo(p: Plane, throughMm?: number): void {
    if (!samePlane(p, this.#plane)) {
      this.#plane = { right: [...p.right] as Vec3, up: [...p.up] as Vec3, normal: [...p.normal] as Vec3 };
      this.#renderer.setBasis(SLOT, { uDir: this.#plane.right, vDir: this.#plane.up, nDir: this.#plane.normal });
    }
    if (throughMm !== undefined && Number.isFinite(throughMm)) this.setOffsetMm(throughMm);
    else if (throughMm === undefined) this.#setAt(this.#startAt());
  }

  /** THE POINT THE VIEW LOOKS AT, in the patient: the middle of its last frame, on its slice, pan included. A plane chosen
   *  passes through it; Slicer's SetOrientation (vtkMRMLSliceNode.cxx:269-291) keeps its slice node's SliceToRAS origin
   *  instead, which a pan does not move (version 1 the same; version 2's core holds no origin apart from the view's
   *  center: tracking list). */
  lookPoint(aspect: number): Vec3 {
    const c = this.#renderer.mirrorFrame(SLOT, aspect > 0 ? aspect : 1).centerRAS, n = this.#plane.normal;
    const k = this.offsetMm() - (c[0] * n[0] + c[1] * n[1] + c[2] * n[2]);
    return [c[0] + n[0] * k, c[1] + n[1] * k, c[2] + n[2] * k];
  }

  /** The volume's extent along the plane's normal, in mm, and one step along it. */
  offsetRange(): OffsetRange {
    const n = this.#plane.normal;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 8; k++) {
      const d = (k & 1 ? this.#hi[0] : this.#lo[0]) * n[0] + (k & 2 ? this.#hi[1] : this.#lo[1]) * n[1] + (k & 4 ? this.#hi[2] : this.#lo[2]) * n[2];
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    // The step: the voxel size of the volume's axis most nearly along the normal (today's rule, live-views.ts).
    const m = this.#ijkToRAS;
    let step = 0, best = 0;
    for (let ax = 0; ax < 3; ax++) {
      const dx = m[ax], dy = m[4 + ax], dz = m[8 + ax];
      const sp = Math.hypot(dx, dy, dz);
      if (!(sp > 0)) continue;
      const dot = Math.abs((dx * n[0] + dy * n[1] + dz * n[2]) / sp);
      if (dot > best) { best = dot; step = sp; }
    }
    return { min: lo, max: hi, step };
  }

  /** The window and level the scan underneath is shown with now (the core's), for the line in the view's corner. */
  windowLevel(): { window: number; level: number } | undefined {
    const d = this.#core.read<DisplayData>(this.#display);
    return d ? { window: d.data.window, level: d.data.level } : undefined;
  }

  /** Where the plane is along its normal, in mm (the coordinate today's slice bar shows). */
  offsetMm(): number {
    const r = this.offsetRange();
    return r.min + this.#at * (r.max - r.min);
  }

  setOffsetMm(mm: number): void {
    const r = this.offsetRange();
    this.#setAt(r.max > r.min ? (mm - r.min) / (r.max - r.min) : 0.5);
  }

  /** ONTO ONE OF THE SCAN'S OWN SLICES: the place along the normal of the nearest voxel center, when the normal runs along
   *  one of the scan's axes (Slicer's SnapSliceOffsetToIJK; version 1's snapOffsetToVoxel); a plane at a slant to the
   *  scan's slices is left where it is. */
  snapToVoxel(): void {
    const m = this.#ijkToRAS, n = this.#plane.normal;
    for (let ax = 0; ax < 3; ax++) {
      const col = [m[ax], m[4 + ax], m[8 + ax]], len = Math.hypot(col[0], col[1], col[2]);
      if (!(len > 0)) continue;
      const along = (col[0] * n[0] + col[1] * n[1] + col[2] * n[2]) / len;
      if (Math.abs(Math.abs(along) - 1) > 1e-3) continue;
      const step = (col[0] * n[0] + col[1] * n[1] + col[2] * n[2]);
      const base = m[3] * n[0] + m[7] * n[1] + m[11] * n[2]; // voxel (0, 0, 0)'s center along the normal
      const k = Math.round((this.offsetMm() - base) / step);
      this.setOffsetMm(base + k * step);
      return;
    }
  }

  /** Moves the plane by whole steps (a turn of the wheel, an arrow key). */
  step(steps: number): void {
    this.setOffsetMm(this.offsetMm() + steps * (this.offsetRange().step || 1));
  }

  /** WHERE THE VIEW LOOKS IN ITS PLANE, FROM THE CORE (step 4 part 4): the view's place (kinds.ts VIEW_PLACE) put into
   *  Steve's renderer before each drawing, at the view's width over its height. Fitted: the scan fitted, as Slicer puts a
   *  volume just loaded (his resetView). Otherwise the center and the field of view across the height, in mm (his
   *  setMirrorFrame, which takes the width's and the height's: the width's is the height's times the view's shape). Only
   *  the center's part in the plane is used; the plane's place along its normal stays the view's slice position. His
   *  renderer keeps a pan and zoom for each orientation; here the core's one place serves every orientation, its center a
   *  point in the patient (Slicer keeps the pan in the plane's own axes instead: kinds.ts VIEW_PLACE). */
  applyPlace(p: { fitted: number; centerR: number; centerA: number; centerS: number; fieldOfView: number } | undefined, aspect: number): void {
    if (!p || p.fitted || !(p.fieldOfView > 0) || !(aspect > 0)) this.#renderer.resetView(SLOT);
    else this.#renderer.setMirrorFrame(SLOT, [p.centerR, p.centerA, p.centerS], p.fieldOfView * aspect, p.fieldOfView);
  }

  /** WHERE A VIEW SAVED BY VERSION 1 LOOKED, AT THIS VIEW'S SHAPE (step 5 piece 3b; critic 2026-11-19, piece 3b, finding
   *  3): version 1 put a saved width and height back as a zoom against the fit at the saved shape (Steve's setMirrorFrame,
   *  given both) and drew that zoom against the fit at the view's shape now. The same here: the saved frame given to his
   *  renderer as version 1 gave it, read back at `aspect` in the core's form (the center, the height in mm). The view's
   *  plane and scan must be set first: the fit is the scan's, in that plane. */
  placeAsSaved(center: [number, number, number], width: number, height: number, aspect: number): { centerR: number; centerA: number; centerS: number; fieldOfView: number } {
    this.#renderer.setMirrorFrame(SLOT, center, width, height);
    const f = this.#renderer.mirrorFrame(SLOT, aspect);
    return { centerR: f.centerRAS[0], centerA: f.centerRAS[1], centerS: f.centerRAS[2], fieldOfView: f.fovY };
  }

  /** Where the view looks now, as the core keeps it (after applyPlace): the center in the plane and the field of view
   *  across the height, mm; and the field of view fitted would give, at the same shape. */
  place(aspect: number): { centerR: number; centerA: number; centerS: number; fieldOfView: number; fittedFieldOfView: number } {
    const f = this.#renderer.mirrorFrame(SLOT, aspect);
    return { centerR: f.centerRAS[0], centerA: f.centerRAS[1], centerS: f.centerRAS[2], fieldOfView: f.fovY, fittedFieldOfView: f.fovY * this.#renderer.zoom(SLOT) };
  }

  /** THE NEXT FRAME OF A SERIES, IN PLACE (step 7 piece 2; STEP-7.md, "A step writes the frame"; version 1's step is a
   *  binding change, not an upload, livescene.ts:3419-3421 at v1): the view takes a hold on `scan`, gives its renderer the
   *  scan's texture (on the card already, or uploaded now and waited for), and lets go of the scan it showed; its renderer,
   *  pipeline, plane and place stay, and so do its segmentations and its overlay. A frame on another grid sets the
   *  renderer's volume again. `display`: the display it is drawn with (a series' frames share one; taken only if it
   *  differs). False when the core did not give it or a later step overtook this one. */
  async swapScan(scan: string, display: string): Promise<boolean> {
    if (this.#closed) return false;
    // Counted first, so a step back to the frame shown overtakes a step still on its way (the critic of piece 2, finding 1).
    const ask = ++this.#swapAsked;
    if (scan === this.#scan.id) return true;
    const user = this.#scan.user;
    const s = this.#core.use<ScanData>(scan, user);
    const tex = s && s.kind === "scan" ? await this.#core.texture(s.hold, this.#gpu.device) : undefined;
    if (!s || !tex || ask !== this.#swapAsked || this.#closed) {
      if (s) this.#core.release(s.hold);
      return false;
    }
    const { dims, ijkToRAS } = s.data;
    const same = dims.every((v, i) => v === this.#dims[i]) && ijkToRAS.length === this.#ijkToRAS.length && ijkToRAS.every((v, i) => v === this.#ijkToRAS[i]);
    if (!same) {
      const [lo, hi] = volumeAABBFromIjkToRAS(ijkToRAS, dims);
      this.#renderer.setVolume(patientToTextureFromIjkToRAS(ijkToRAS, dims), lo, hi);
      this.#dims = [dims[0], dims[1], dims[2]];
      this.#ijkToRAS = ijkToRAS;
      this.#lo = lo as Vec3;
      this.#hi = hi as Vec3;
    }
    this.#renderer.setTextures(tex);
    const was = this.#scan;
    this.#scan = s.hold;
    this.#tex = tex;
    this.#core.release(was);
    if (display !== this.#display.id) {
      const d = this.#core.use<DisplayData>(display, user);
      if (d && d.kind === "display settings") { const old = this.#display; this.#display = d.hold; this.#core.release(old); }
      else if (d) this.#core.release(d.hold);
    }
    this.refresh();
    return true;
  }

  /** The scan this view shows. */
  scan(): string {
    return this.#scan.id;
  }

  /** Shows `scan` (through `display`) over this view's own scan, or no overlay (null). False when the core did not give it
   *  (closed meanwhile) or a later request overtook this one. */
  async setOverlay(scan: string | null, display?: string): Promise<boolean> {
    const ask = ++this.#fgAsked;
    if (!scan || !display) { this.#dropOverlay(); return true; }
    const user = `overlay of ${this.#scan.user}`;
    const s = this.#core.use<ScanData>(scan, user);
    const d = this.#core.use<DisplayData>(display, user);
    const tex = s && d && s.kind === "scan" && d.kind === "display settings" ? await this.#core.texture(s.hold, this.#gpu.device) : undefined;
    if (!s || !d || !tex || ask !== this.#fgAsked || this.#closed) {
      if (s) this.#core.release(s.hold);
      if (d) this.#core.release(d.hold);
      return false;
    }
    this.#dropOverlay();
    this.#fg = { scan: s.hold, display: d.hold, p2t: patientToTextureFromIjkToRAS(s.data.ijkToRAS, s.data.dims), tex, table: -1 };
    this.refresh();
    return true;
  }

  /** Takes away the overlay drawn, its entries let go, leaving one on its way to the card to arrive (part 5d, finding 6). */
  dropDrawnOverlay(): void {
    this.#dropOverlay();
    this.refresh();
  }

  /** Stops an overlay on its way to the card, leaving the one drawn (its holds let go when it arrives). */
  cancelOverlayRequest(): void {
    this.#fgAsked++;
  }

  /** The scan drawn over this one, if any. */
  overlay(): string | undefined {
    return this.#fg?.scan.id;
  }

  /** How strongly the overlay is drawn, 0 to 1 (Slicer's foreground opacity). */
  setOverlayOpacity(a: number): void {
    const v = Math.max(0, Math.min(1, Number.isFinite(a) ? a : 0));
    if (v === this.#fgOpacity) return;
    this.#fgOpacity = v;
    this.refresh();
  }

  /** WHICH IMAGE A CHANGE AT A POINT OF THE VIEW CHANGES, SLICER'S RULE (vtkMRMLSliceLogic.cxx
   *  GetEditableLayerAtWorldPosition, :2719-2753): the overlay when it is drawn at least 1% strong and the point is inside
   *  both scans; otherwise the scan underneath. `u`, `v` from the view's top left, 0 to 1, in the last drawing. */
  layerAt(u: number, v: number): "B" | "F" {
    if (!this.#fg || this.#fgOpacity < 0.01) return "B";
    const inside = (t: ArrayLike<number>) => t[0] >= 0 && t[0] <= 1 && t[1] >= 0 && t[1] <= 1 && t[2] >= 0 && t[2] <= 1;
    return inside(this.viewToTex(u, v)) && inside(this.viewToTexOf("F", u, v)) ? "F" : "B";
  }

  /** Where a pixel of the last drawing falls in a layer's scan (normalized texture coordinates): B underneath, F the
   *  overlay. */
  viewToTexOf(layer: "B" | "F", u: number, v: number): [number, number, number] {
    if (layer === "B" || !this.#fg) return this.viewToTex(u, v);
    return applyMat4(this.#fg.p2t as never, this.viewToRas(u, v)) as [number, number, number];
  }

  #dropOverlay(): void {
    if (!this.#fg) return;
    const f = this.#fg;
    this.#fg = undefined;
    this.#renderer.setForeground(null, null, 0, 0, 0);
    // Back to his background-only tables (the overlay's row cleared).
    this.#renderer.setLayerLUTs(lut(colorTables()[this.#table] ?? colorTables()[0]), null);
    this.#core.release(f.scan);
    this.#core.release(f.display);
  }

  /** THIS SLICE IN THE 3D VIEW, VERSION 1'S (step 4; Ron, 2026-11-18: "As Slicer", "V1 is your reference"): the view's own
   *  picture (its image, overlay, threshold, interpolation) drawn over the scan's whole extent in its plane, transparent
   *  outside the scan and where the threshold hides a value (version 1's renderPatientFrameInto, in the renderer copy),
   *  into a texture of the view's own, one texel per voxel of the scan across (at least 16, at most 2048: version 1's
   *  sliceTexSize, render/moduleserver/live-views.ts at the branch v1, after a slice drawn too small came out as "blurred
   *  blocks" in Ron's CTPA scene, 2026-09-24); with the frame it was drawn over and the scan's box. Nothing once closed. */
  picture3D(): { tex: GPUTexture; origin: Vec3; uvec: Vec3; vvec: Vec3; lo: Vec3; hi: Vec3 } | undefined {
    if (this.#closed || !this.#tex) return undefined;
    const f = this.#renderer.patientFrame();
    const m = this.#ijkToRAS;
    let vox = Infinity;
    for (let ax = 0; ax < 3; ax++) { const sp = Math.hypot(m[ax], m[4 + ax], m[8 + ax]); if (sp > 0 && sp < vox) vox = sp; }
    if (!Number.isFinite(vox)) vox = 1;
    const across = (v: number[]) => { const n = Math.ceil(Math.hypot(v[0], v[1], v[2]) / vox); return Number.isFinite(n) ? Math.max(16, Math.min(2048, n)) : 16; };
    const w = across(f.uvec), h = across(f.vvec);
    if (!this.#pic || this.#pic.w !== w || this.#pic.h !== h) {
      this.#pic?.tex.destroy();
      this.#pic = { tex: this.#renderer.makeSliceTarget(w, h), w, h };
    }
    const into = this.#pic.tex.createView();
    let fr!: { origin: Vec3; uvec: Vec3; vvec: Vec3 };
    this.#withSegmentations(() => { fr = this.#renderer.renderPatientFrameInto(into, w, h); }, () => this.#renderer.renderOverlayPassInto(into));
    return { tex: this.#pic.tex, origin: [...fr.origin] as Vec3, uvec: [...fr.uvec] as Vec3, vvec: [...fr.vvec] as Vec3, lo: [...this.#lo] as Vec3, hi: [...this.#hi] as Vec3 };
  }

  /** Lets go of this slice's picture for the 3D view (its 3D button off), as version 1 destroyed it. */
  releasePicture3D(): void {
    this.#pic?.tex.destroy();
    this.#pic = undefined;
  }

  /** The scan's grid: its ijkToRAS (row-major 4 x 4) and its size in voxels (Slicer's Rotate to volume plane reads them). */
  scanGrid(): { ijkToRAS: number[]; dims: Vec3 } {
    return { ijkToRAS: Array.from(this.#ijkToRAS), dims: [...this.#dims] as Vec3 };
  }

  /** The scan's box in the patient (right, anterior, superior, mm): its lowest and highest corner. */
  bounds(): { lo: Vec3; hi: Vec3 } {
    return { lo: [...this.#lo] as Vec3, hi: [...this.#hi] as Vec3 };
  }

  /** The plane's normal, in the patient (unit): a point's place along it is the slice position (offsetMm). */
  normal(): [number, number, number] {
    const n = this.#plane.normal;
    return [n[0], n[1], n[2]];
  }

  /** The view's plane: its rightward and upward directions on the screen, in the patient. */
  plane(): { uDir: [number, number, number]; vDir: [number, number, number] } {
    const b = this.#plane;
    return { uDir: [b.right[0], b.right[1], b.right[2]], vDir: [b.up[0], b.up[1], b.up[2]] };
  }

  /** THE SEGMENTATIONS TO DRAW (step 6 piece 2), back to front, each by its two entries in the core (its labels; how it is
   *  shown): those new are held and their labels put on the card, those gone let go; the order is the one given. A list
   *  asked while another is on its way replaces it. False when one could not be had (closed meanwhile): the others are
   *  drawn. */
  async setSegmentations(list: readonly { segmentation: string; display: string; clip?: readonly [number, number] }[]): Promise<boolean> {
    const ask = ++this.#segsAsked;
    const user = `segmentations of ${this.#scan.user}`;
    const next: ShownSegmentation[] = [];
    const made: ShownSegmentation[] = [];
    let all = true;
    for (const x of list) {
      const have = this.#segs.find((s) => s.segmentation.id === x.segmentation && s.display.id === x.display);
      if (have) { have.clip = x.clip; next.push(have); continue; }
      const g = this.#core.use<SegmentationData>(x.segmentation, user);
      const d = this.#core.use<SegmentationDisplayData>(x.display, user);
      const tex = g && d && g.kind === "segmentation" && d.kind === "segmentation display" ? await this.#core.texture(g.hold, this.#gpu.device) : undefined;
      if (!g || !d || !tex) {
        if (g) this.#core.release(g.hold);
        if (d) this.#core.release(d.hold);
        all = false;
        continue;
      }
      const palette = this.#gpu.device.createTexture({ size: [256, 2], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      const s: ShownSegmentation = {
        // The label maps on the card: fewer than it holds when they would not all fit (core.ts #uploadLabels).
        segmentation: g.hold, display: d.hold, tex, palette, maps: Math.max(1, Math.round(tex.depthOrArrayLayers / g.data.dims[2])), held: Math.max(1, g.data.layers.length),
        p2t: patientToTextureFromIjkToRAS(g.data.ijkToRAS, g.data.dims) as Float32Array, fill: 0, outline: 0, colors: "",
        ...(x.clip ? { clip: x.clip } : {}),
      };
      made.push(s);
      next.push(s);
    }
    if (ask !== this.#segsAsked || this.#closed) {
      for (const s of made) this.#letGo(s);
      return false;
    }
    // The renderer's binding names none of them before any is let go (bound again at the next drawing).
    this.#bindPair(undefined, undefined);
    for (const s of this.#segs) if (!next.includes(s)) this.#letGo(s);
    this.#segs = next;
    this.#bound = "-";
    this.refreshSegmentations();
    return all;
  }

  /** The segmentations of which some label maps (overlapping structures) are not drawn: the card could not take them all. */
  cutShort(): string[] {
    return this.#segs.filter((s) => s.maps < s.held).map((s) => s.segmentation.id);
  }

  /** The segmentations drawn, back to front: their entries in the core. */
  segmentations(): { segmentation: string; display: string; clip?: readonly [number, number] }[] {
    return this.#segs.map((s) => ({ segmentation: s.segmentation.id, display: s.display.id, ...(s.clip ? { clip: s.clip } : {}) }));
  }

  /** Lets go of one segmentation at once (it is being closed: whoever shows it lets go first). */
  forgetSegmentation(segmentation: string): void {
    const s = this.#segs.find((x) => x.segmentation.id === segmentation);
    if (!s) return;
    this.#segs = this.#segs.filter((x) => x !== s);
    this.#segsAsked++;
    this.#bound = "-";
    this.#bindPair(undefined, undefined); // the renderer's binding names it no more (bound again at the next drawing)
    this.#letGo(s);
  }

  /** Takes how each segmentation is shown from the core again (after a change of appearance): its colors and which
   *  structures show (its palette, written only when it changed), and its fill and outline. */
  refreshSegmentations(): void {
    for (const s of this.#segs) {
      const g = this.#core.read<SegmentationData>(s.segmentation), d = this.#core.read<SegmentationDisplayData>(s.display);
      if (!g || !d) { s.fill = 0; s.outline = 0; continue; }
      ({ fill: s.fill, outline: s.outline } = sliceOpacities(d.data));
      const p = slicePalette(g.data, d.data);
      const key = p.join(",");
      if (key !== s.colors) {
        this.#gpu.device.queue.writeTexture({ texture: s.palette }, p, { bytesPerRow: 256 * 4 }, [256, 2]);
        s.colors = key;
      }
    }
  }

  #letGo(s: ShownSegmentation): void {
    s.palette.destroy();
    this.#core.release(s.segmentation);
    this.#core.release(s.display);
  }

  /** The renderer given a pass's segmentations: A (any number of label maps) and B (one), each its labels, colors, grid,
   *  fill and outline; none: nothing drawn over the scan. Bound again only when the pair changes (a binding made at every
   *  drawing names every texture until the collector runs). */
  #bindPair(a: ShownSegmentation | undefined, b: ShownSegmentation | undefined): void {
    const r = this.#renderer;
    const key = a ? `${a.segmentation.id}|${b?.segmentation.id ?? ""}` : "";
    if (key !== this.#bound) {
      r.setLabelOverlay(a?.tex ?? null, a?.palette ?? null, a?.maps ?? 1);
      r.setLabelOverlayB(b?.tex ?? null, b?.palette ?? null, b?.p2t ?? null, b?.fill ?? 0, b?.outline ?? 0);
      this.#bound = key;
    }
    r.setLabelOverlayGrid(a?.p2t ?? null);
    r.setLabelOverlayClip(a?.clip, b?.clip);
    r.setOverlayOpacity(a?.fill ?? 0);
    r.setOutlineOpacity(a?.outline ?? 0);
    if (b) r.setLabelOverlayBLook(b.fill, b.outline);
  }

  /** THE SEGMENTATIONS SHOWN, TWO TO A PASS (version 1's segmentation pairs, render/moduleserver/live-views.ts at the branch
   *  v1, bindSegPair and drawExtraOverlays): the first pair with the drawing of the scan, each further pair over the result;
   *  a segmentation of several label maps (overlapping structures) is always the first of its pair. In one pass the second
   *  is composited over the first exactly as the first over the scan, so two read alike over any image; from the third on,
   *  as in version 1, the blend over the picture is the card's. `first` draws the scan with a pair; `over` draws a pair over
   *  the result. */
  #withSegmentations(first: () => void, over: () => void): void {
    const shown = this.#segs.filter((s) => s.fill > 0 || s.outline > 0);
    const pairs: [ShownSegmentation, ShownSegmentation | undefined][] = [];
    for (let i = 0; i < shown.length;) {
      const b = shown[i + 1]?.maps === 1 ? shown[i + 1] : undefined;
      pairs.push([shown[i], b]);
      i += b ? 2 : 1;
    }
    this.#bindPair(pairs[0]?.[0], pairs[0]?.[1]);
    first();
    for (const [a, b] of pairs.slice(1)) { this.#bindPair(a, b); over(); }
    if (pairs.length > 1) this.#bindPair(pairs[0][0], pairs[0][1]);
  }

  /** Draws into a texture view of the page (a canvas): the scan, its overlay, the segmentations. */
  draw(view: GPUTextureView, w: number, h: number): void {
    if (this.#closed) return;
    this.#withSegmentations(() => this.#renderer.renderToView(view, w, h), () => this.#renderer.renderOverlayPassInto(view));
  }

  /** Draws off screen and reads the pixels back (RGBA, 8 bits each), for checking what the view shows: the same drawing
   *  as `draw`, segmentations included. */
  async renderToRGBA(w: number, h: number): Promise<Uint8Array> {
    const dev = this.#gpu.device;
    const target = dev.createTexture({ size: [w, h], format: this.#format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    this.draw(target.createView(), w, h);
    const bpr = Math.ceil((w * 4) / 256) * 256;
    const buf = dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: target }, { buffer: buf, bytesPerRow: bpr, rowsPerImage: h }, [w, h]);
    dev.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const padded = new Uint8Array(buf.getMappedRange());
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) out.set(padded.subarray(y * bpr, y * bpr + w * 4), y * w * 4);
    buf.unmap(); target.destroy(); buf.destroy();
    return out;
  }

  /** Where a pixel of the last drawing falls in the volume (normalized texture coordinates). */
  viewToTex(u: number, v: number): [number, number, number] {
    return this.#renderer.viewToTex(u, v) as [number, number, number];
  }

  /** Where a pixel of the last drawing is in the patient (right, anterior, superior, mm): u and v from the view's top
   *  left, 0 to 1 (the data probe). */
  viewToRas(u: number, v: number): [number, number, number] {
    return applyMat4(texToRASFromIjkToRAS(this.#ijkToRAS, this.#dims), this.viewToTex(u, v)) as [number, number, number];
  }

  /** The view lets go of its holds; the core releases the entries if nobody else holds them. */
  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    // The renderer's binding is pointed at a one-voxel placeholder, so nothing of the view names the scan's texture any
    // more. (Measured 11-12 in WebKit: a texture the core destroyed kept its 1.6 GB while the view's binding still named
    // it, until WebKit's collector ran.)
    this.#fgAsked++;
    this.#dropOverlay();
    this.#segsAsked++;
    this.#bound = "-";
    this.#bindPair(undefined, undefined);
    for (const s of this.#segs) this.#letGo(s);
    this.#segs = [];
    this.#pic?.tex.destroy();
    this.#pic = undefined;
    this.#renderer.setTextures(this.#gpu.device.createTexture({ size: [1, 1, 1], dimension: "3d", format: "r16float", usage: GPUTextureUsage.TEXTURE_BINDING }));
    this.#core.release(this.#scan);
    this.#core.release(this.#display);
  }
}
