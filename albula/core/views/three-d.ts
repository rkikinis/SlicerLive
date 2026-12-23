// THE 3D VIEW'S DRAWING (Albula version 2, step 4 part 5e; Ron, 2026-11-18, "go ahead with part 5"). Page code, the core's.
// Steve's 3D renderer, through Albula's marked copy (core/scene-renderer.ts), and his port of Slicer's camera and its mouse
// (render/vtk-camera.ts, render/vtk-interactor.ts, used by views.ts).
//
// SLICES IN 3D ARE VERSION 1'S (Ron, 2026-11-18, night: "As Slicer", then "V1 is your reference. Deviate only where the
// new architecture requires it"): each slice view whose 3D button is on gives its own finished picture (its image, its
// overlay, its threshold, its interpolation), drawn over the scan's whole extent, transparent outside the scan and where
// the threshold hides a value (SliceView.picture3D, version 1's renderPatientFrameInto), and the 3D view draws it on a quad
// in its model pass (version 1's SliceQuad, in the renderer copy). Before this, Steve's slice plane field drew the scan
// alone, gray, every value, black around it. Version 1's words for why a quad and not a field: the 3D slice cannot disagree
// with the 2D view; its cost does not grow with the datasets; it does not drag the ray-march's sample step (+15% for one
// slice as a field, measured in version 1).
//
// THE BACKGROUND IS VERSION 1'S (core/background.ts; Ron: "I prefer the light blue Slicer gradient as the default
// background, with other options such as black and white that would naturally fit in settings").

import type { Gpu } from "../../steve/render/device.ts";
import type { Vec3 } from "../../steve/render/mat4.ts";
// His 3D renderer through Albula's marked copy (core/scene-renderer.ts).
import { SceneRenderer } from "../scene-renderer.ts";
import type { Field } from "../../steve/render/fields.ts";
import { BACKGROUNDS, type BackgroundName } from "../background.ts";
import type { CameraData } from "../kinds.ts";

/** A slice to show in 3D (SliceView.picture3D): its key (the view's name), its picture, the frame the picture was drawn
 *  over (its middle and the vectors across its full width and height, in the patient) and the scan's box. */
export interface Plane3D {
  key: string;
  tex: GPUTexture;
  origin: Vec3; uvec: Vec3; vvec: Vec3;
  lo: Vec3; hi: Vec3;
}

/** The box around boxes (the scans', or the rectangles of the planes shown); nothing when there are none. */
export function boundsOf(boxes: readonly { lo: Vec3; hi: Vec3 }[]): { lo: Vec3; hi: Vec3 } | undefined {
  if (!boxes.length) return undefined;
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b.lo[i], b.hi[i]); hi[i] = Math.max(hi[i], b.lo[i], b.hi[i]); }
  return { lo, hi };
}

/** The rectangles of the planes shown, as boxes: what a fit takes the middle of (as Slicer does of its visible props' bounds). */
export function planeBoxes(planes: readonly Plane3D[]): { lo: Vec3; hi: Vec3 }[] {
  return planes.map((p) => {
    const corners = [[0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5]].map(([a, b]) => [0, 1, 2].map((i) => p.origin[i] + a * p.uvec[i] + b * p.vvec[i]));
    return { lo: [0, 1, 2].map((i) => Math.min(...corners.map((c) => c[i]))) as Vec3, hi: [0, 1, 2].map((i) => Math.max(...corners.map((c) => c[i]))) as Vec3 };
  });
}

/** The camera looking at boxes from the front, the whole of them in view: Slicer's default direction (vtkMRMLCameraNode,
 *  from anterior, superior up) and VTK's fit (vtkRenderer::ResetCamera: the bounding sphere within the 30 degree view
 *  angle, the angle narrowed for a view taller than wide, `aspect` its width over its height; critic 2026-11-18,
 *  qa/2026-11-18-step-4-part-5e.md finding 4). With nothing to look at, Slicer's default camera, (0, 500, 0) toward the
 *  origin. */
export function fittedCamera(boxes: readonly { lo: Vec3; hi: Vec3 }[], aspect = 1): Omit<CameraData, "fitted"> {
  const b = boundsOf(boxes);
  if (!b) return { posR: 0, posA: 500, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 };
  const c = [0, 1, 2].map((i) => (b.lo[i] + b.hi[i]) / 2);
  const radius = Math.max(1e-6, Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2);
  let half = (30 / 2) * Math.PI / 180;
  if (aspect > 0 && aspect < 1) half = Math.atan(Math.tan(half) * aspect); // a tall view: the narrower, horizontal angle
  const d = radius / Math.sin(half);
  return { posR: c[0], posA: c[1] + d, posS: c[2], focR: c[0], focA: c[1], focS: c[2], upR: 0, upA: 0, upS: 1 };
}

/** An up for a camera whose own up lies along its direction (bad saved data): superior, or anterior when it looks along
 *  superior, made square to the direction (the critic of 2026-11-24, finding 14: [0, 0, 1] was still along it). */
function squareUp(dir: readonly number[]): number[] {
  const base = Math.abs(dir[2]) > 0.9 * Math.hypot(dir[0], dir[1], dir[2]) ? [0, 1, 0] : [0, 0, 1];
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1, n = dir.map((x) => x / l);
  const k = base[0] * n[0] + base[1] * n[1] + base[2] * n[2];
  const o = [base[0] - k * n[0], base[1] - k * n[1], base[2] - k * n[2]], ol = Math.hypot(o[0], o[1], o[2]) || 1;
  return o.map((x) => x / ol);
}

/** VERSION 1'S SIX SIDES (render/moduleserver/live-views.ts at the branch v1, VIEW_DIRS, LV:1640): where the camera sits
 *  from the point looked at, and its up. */
export const LOOK_FROM = {
  R: { dir: [1, 0, 0], up: [0, 0, 1], words: "the right" }, L: { dir: [-1, 0, 0], up: [0, 0, 1], words: "the left" },
  A: { dir: [0, 1, 0], up: [0, 0, 1], words: "the front (anterior)" }, P: { dir: [0, -1, 0], up: [0, 0, 1], words: "behind (posterior)" },
  S: { dir: [0, 0, 1], up: [0, 1, 0], words: "above (superior)" }, I: { dir: [0, 0, -1], up: [0, 1, 0], words: "below (inferior)" },
} as const;
export type Side = keyof typeof LOOK_FROM;

/** LOOK FROM A SIDE, AND CHANGE NOTHING ELSE (version 1's resetCamera3D, LV:1645-1671; Ron, 2026-09: "They should only
 *  change the camera orientation. Instead they change both zoom and pan."): the point looked at and the distance kept. */
export function lookFromSide(cam: Omit<CameraData, "fitted">, side: Side): Omit<CameraData, "fitted"> {
  const v = LOOK_FROM[side];
  const f = [cam.focR, cam.focA, cam.focS];
  const d0 = Math.hypot(cam.posR - f[0], cam.posA - f[1], cam.posS - f[2]);
  const d = d0 > 1e-3 && Number.isFinite(d0) ? d0 : 500; // no distance (bad saved data): Slicer's default camera's, 500 mm
  return { posR: f[0] + v.dir[0] * d, posA: f[1] + v.dir[1] * d, posS: f[2] + v.dir[2] * d, focR: f[0], focA: f[1], focS: f[2], upR: v.up[0], upA: v.up[1], upS: v.up[2] };
}

/** VERSION 1'S FIT ("Center and fit the view to the data", fitCamera3D, LV:1701-1730): the point looked at moves to the
 *  middle of what is drawn and the distance is fitted to it (VTK's sphere in the 30 degree view angle, the narrower angle
 *  of a tall view); the direction the camera looks from is kept. Nothing drawn: undefined. */
export function fitKeepingDirection(cam: Omit<CameraData, "fitted">, boxes: readonly { lo: Vec3; hi: Vec3 }[], aspect = 1): Omit<CameraData, "fitted"> | undefined {
  const b = boundsOf(boxes);
  if (!b) return undefined;
  const c = [0, 1, 2].map((i) => (b.lo[i] + b.hi[i]) / 2);
  const radius = Math.max(1e-6, Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2);
  let half = (30 / 2) * Math.PI / 180;
  if (aspect > 0 && aspect < 1) half = Math.atan(Math.tan(half) * aspect);
  const dist = radius / Math.sin(half);
  let dir = [cam.posR - cam.focR, cam.posA - cam.focA, cam.posS - cam.focS];
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  dir = len < 1e-6 ? [0, 1, 0] : dir.map((x) => x / len); // no direction: from the front, Slicer's default
  const up = [cam.upR, cam.upA, cam.upS];
  const k = up[0] * dir[0] + up[1] * dir[1] + up[2] * dir[2];
  const o = [up[0] - k * dir[0], up[1] - k * dir[1], up[2] - k * dir[2]], ol = Math.hypot(o[0], o[1], o[2]);
  const u = ol > 1e-9 ? o.map((x) => x / ol) : squareUp(dir);
  return { posR: c[0] + dir[0] * dist, posA: c[1] + dir[1] * dist, posS: c[2] + dir[2] * dist, focR: c[0], focA: c[1], focS: c[2], upR: u[0], upA: u[1], upS: u[2] };
}

/** THE RAY FROM THE CAMERA through (u, v) (0 to 1 from the view's top left): its start and its unit direction, the camera's
 *  view angle 30 degrees up and down, as it is drawn. */
export function cameraRay(cam: Omit<CameraData, "fitted">, aspect: number, u: number, v: number): { origin: Vec3; dir: Vec3 } {
  const pos = [cam.posR, cam.posA, cam.posS];
  const norm = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return a.map((x) => x / l); };
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const f = norm([cam.focR - pos[0], cam.focA - pos[1], cam.focS - pos[2]]);
  const r = norm(cross(f, [cam.upR, cam.upA, cam.upS])), up = cross(r, f), t = Math.tan(15 * Math.PI / 180);
  const x = (2 * u - 1) * t * (aspect > 0 ? aspect : 1), y = (1 - 2 * v) * t;
  return { origin: pos as Vec3, dir: norm([0, 1, 2].map((i) => f[i] + x * r[i] + y * up[i])) as Vec3 };
}

export class ThreeDView {
  #renderer: SceneRenderer;
  #closed = false;
  #built = false;
  /** The fields drawn (step 6 piece 3a: the solid look's, one per voxel grid), as last built. */
  #fields: Field[] = [];
  /** The slices and the camera of the last drawing, for the pick. */
  #last?: { planes: readonly Plane3D[]; cam: Omit<CameraData, "fitted">; aspect: number };
  #background: BackgroundName = "light blue";

  constructor(gpu: Gpu, format: GPUTextureFormat) {
    this.#renderer = new SceneRenderer(gpu, format);
    // Illustration on, version 1's default for a new window (its Settings › 3D view; step 6 piece 3b-1b). Its switch is
    // the Look in the view's settings (core/views/three-d-settings.ts, piece 3b-2a), kept in the view's entry in the core.
    this.#renderer.setDrawingLook(true);
  }

  /** The drawing look (Illustration) on or off. */
  setDrawingLook(on: boolean): void {
    this.#renderer.setDrawingLook(on);
  }

  /** The background, one of Slicer's three (core/background.ts): light blue (its gradient, the default), black or white.
   *  WHILE A SCAN IS DRAWN AS ITS BRIGHTEST VALUE ALONG EACH LINE OF SIGHT (a field of kind "mip", core/volume/max-field.ts),
   *  the view is drawn on white whatever the choice (the nightly critic of 2026-12-15, finding 2: its black ink could not
   *  be seen on Black, and on the light blue gradient one value was a different gray at each height). The printed look of
   *  Ron's answer of 2026-12-15 (inverted gray, black on white) is that projection on white. The choice
   *  itself is kept (the view's entry is not written) and comes back when no projection is drawn. */
  setBackground(name: BackgroundName): void {
    this.#background = name;
    const b = BACKGROUNDS[this.backgroundDrawn()];
    this.#renderer.setBackgroundGradient(b.top, b.bottom);
  }

  /** The background drawn now: the one chosen, or white while a projection is drawn (setBackground). */
  backgroundDrawn(): BackgroundName {
    return this.#fields.some((f) => f.kind === "mip") ? "white" : this.#background;
  }

  /** THE FIELDS TO DRAW (step 6 piece 3a: the solid look, core/solid/solid-look.ts): the renderer is built again when they
   *  change (version 1's setVolume3D), not at every drawing. True when it built (so a rebind or a rebuild asked in the same
   *  turn is done already: the critic of piece 5, finding 6, two builds at a series' first show). */
  setFields(fields: readonly Field[]): boolean {
    if (this.#closed || (this.#built && fields.length === this.#fields.length && fields.every((f, i) => f === this.#fields[i]))) return false;
    this.#fields = [...fields];
    this.#renderer.build(this.#fields);
    this.#built = true;
    this.setBackground(this.#background);
    return true;
  }

  /** THE SAME FIELDS, ANOTHER FRAME (step 7 piece 5; version 1's SeriesField): a stand-in now shows another frame's field
   *  with the same shader: its bind group made again and its uniforms sent, nothing compiled. */
  rebind(): void {
    if (this.#closed || !this.#built) return;
    this.#renderer.refreshBindings();
    this.#renderer.syncUniforms();
  }

  /** The same fields, a shader changed (a stand-in shows a frame drawn another way): the renderer built again. */
  rebuild(): void {
    if (this.#closed) return;
    this.#renderer.build(this.#fields);
    this.#built = true;
    this.setBackground(this.#background);
  }

  /** THE PICTURE QUALITY (version 1's Best, Balanced, Fastest: live-views.ts at the branch v1, :430-469; Ron, 2026-12-13,
   *  D3: "a"): the 3D picture is drawn at this fraction of the view's pixels along each side and smoothed up to its size
   *  (the renderer's renderUpscaled, Catmull-Rom). Fixed while the person looks (Ron: a resolution that changes while he
   *  looks reads as flicker). 1: every pixel. */
  #scale = 1;
  setScale(s: number): void { this.#scale = Number.isFinite(s) ? Math.max(0.25, Math.min(1, s)) : 1; }
  scale(): number { return this.#scale; }

  /** Draws `planes` as seen from `cam` into a texture view of the page, w by h pixels, over the background. */
  draw(view: GPUTextureView, w: number, h: number, planes: readonly Plane3D[], cam: Omit<CameraData, "fitted">): void {
    if (this.#closed) return;
    // The renderer is built with the fields given (none until a segmentation is shown solid or a scan is drawn as its
    // brightest value along each line of sight, core/volume/max-look.ts, or see-through through its transfer function,
    // core/volume/transfer-look.ts);
    // the slices are quads in its model pass (version 1's).
    if (!this.#built) { this.#renderer.build(this.#fields); this.#built = true; this.setBackground(this.#background); }
    this.#renderer.setSliceQuads(planes.map((p) => ({ id: p.key, tex: p.tex, origin: p.origin, uvec: p.uvec, vvec: p.vvec, opacity: 1 })));
    this.#last = { planes: [...planes], cam, aspect: w / Math.max(1, h) };
    const rw = this.#scale < 1 ? Math.max(1, Math.round(w * this.#scale)) : w, rh = this.#scale < 1 ? Math.max(1, Math.round(h * this.#scale)) : h;
    this.#renderer.setCamera([cam.posR, cam.posA, cam.posS], [cam.focR, cam.focA, cam.focS], [cam.upR, cam.upA, cam.upS], 30, rw, rh);
    // What the fields' own settings hold (which labels the solid look draws with, its smoothed copy's cut-off) reaches the
    // card at each drawing: a re-pack on the processor, no new program.
    if (this.#fields.length) this.#renderer.syncUniforms();
    // ONE FRAME A DRAWING, as version 1's 3D view drew at its default picture quality, Balanced (live-views.ts at the branch
    // v1, :440-469: one frame, no averaging; Best averaged 8). Averaging comes with the Picture quality choice (the 3D view's
    // gear, 3b-2; critic 2026-11-22, piece 3b-1b, findings 1 to 4: a settling average restarted at every slice drawing).
    if (rw !== w || rh !== h) this.#renderer.renderUpscaled(view, rw, rh, w, h);
    else this.#renderer.renderToView(view, w, h);
  }

  /** Where the pointer meets what the 3D view shows (u, v from its top left, 0 to 1), in the patient, as of the last
   *  drawing: VERSION 1'S PICK OF WHAT WAS DRAWN (pickMeshSurface, in the renderer copy): the distance the model pass wrote
   *  at that pixel, along the camera's ray; nothing where nothing was drawn (a slice's transparent parts write none). A
   *  slice in 3D picked is ours: version 1's 3D probe did not pick slice quads; its pick of the models is what it uses. */
  async pick(u: number, v: number): Promise<Vec3 | null> {
    if (this.#closed || !this.#last) return null;
    const dist = await this.#renderer.meshDistanceAt(u, v);
    // The camera of the drawing the distance was read from: the latest, as the readback reads the latest frame; a drawing
    // meanwhile does not throw the pick away, as version 1's did not (critic's rerun on 5fa34b6: the probe blinked empty
    // while the view kept drawing under a still pointer).
    const last = this.#last;
    if (dist === null || !last || this.#closed) return null;
    const ray = cameraRay(last.cam, last.aspect, u, v);
    return [ray.origin[0] + ray.dir[0] * dist, ray.origin[1] + ray.dir[1] * dist, ray.origin[2] + ray.dir[2] * dist];
  }

  /** How far along the camera's ray through (u, v) a slice shown in 3D was drawn, as of the last drawing, or nothing
   *  where none was (what was drawn there is a solid structure, or nothing): the solid look's pick compares it with the
   *  first structure (core/solid/solid-pick.ts). */
  async sliceDistance(u: number, v: number): Promise<number | undefined> {
    if (this.#closed || !this.#last) return undefined;
    const dist = await this.#renderer.meshDistanceAt(u, v);
    const last = this.#last;
    if (dist === null || !last || this.#closed) return undefined;
    const r = cameraRay(last.cam, last.aspect, u, v);
    const p = [0, 1, 2].map((i) => r.origin[i] + r.dir[i] * dist);
    for (const q of last.planes) {
      const n = [q.uvec[1] * q.vvec[2] - q.uvec[2] * q.vvec[1], q.uvec[2] * q.vvec[0] - q.uvec[0] * q.vvec[2], q.uvec[0] * q.vvec[1] - q.uvec[1] * q.vvec[0]];
      const ln = Math.hypot(n[0], n[1], n[2]);
      if (!ln) continue;
      const off = Math.abs(n.reduce((s, x, i) => s + x * (p[i] - q.origin[i]), 0)) / ln;
      // On the plane, to the distance's own precision (a 32-bit float; 1e-4 of it, and a thousandth of a millimeter).
      if (off <= 1e-4 * dist + 1e-3) return dist;
    }
    return undefined;
  }

  /** The camera's ray through (u, v) as of the last drawing, or nothing before one (the solid look's pick). */
  rayAt(u: number, v: number): { origin: Vec3; dir: Vec3 } | undefined {
    return this.#last && !this.#closed ? cameraRay(this.#last.cam, this.#last.aspect, u, v) : undefined;
  }

  /** Lets go of the slices' pictures (theirs, owned by the slice views): a 3D view with nothing to show, or hidden, names
   *  none of them (critic 2026-11-18, part 5e, finding 7). */
  release(): void {
    this.#renderer.setSliceQuads([]);
    this.#last = undefined;
  }

  close(): void {
    this.release();
    this.#closed = true;
  }
}
