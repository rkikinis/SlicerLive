// THE SOLID LOOK OVER EVERY SEGMENTATION SHOWN IN 3D (Albula version 2, step 6 piece 3a, 2026-11-22; STEP-6.md). Page code,
// the core's. Version 1's updateSolid (render/livescene.ts at the branch v1, "THE SOLID LOOK OVER EVERY SEGMENTATION"),
// reading what the core holds instead of version 1's scene, and nothing medical: each structure's number, color, finish
// (piece 3b), visibility and opacity are the display's plain numbers.
//
// VERSION 1'S RULES, KEPT:
//   - Drawn: a segmentation shown in 3D (its display's visible3D), on a scan whose In 3D is Solid (its display's look3D: 3,
//     or not chosen, version 1's default for a scan with a segmentation; Off and Volume draw none of it). Also on a scan
//     drawn as the brightest value along each line of sight (look3D 4, core/volume/max-look.ts; 2026-12-15): the solid
//     shapes inside the projection, which stop its rays.
//   - Those on one voxel grid are merged into ONE label image on the card (solid-merge.ts), in the drawing order (a later
//     one over an earlier), with one shared numbering 1 to 255 of the structures shown; a structure hidden, or at opacity
//     0, gets no number and is not written, so what lies behind it shows.
//   - At most two voxel grids drawn solid at once; a third grid's segmentations, and a scan with more than 255 structures
//     shown, are left out and said, still shown in the slices.
//   - A new merge only when the voxels or the numbers change; a color or an opacity is a palette write.
//   - What the clean edges leave out (too thin or small for the blur) is said per structure.
// VERSION 2: a segmentation's first label map only (its further maps, for overlapping structures, are not in the merge; none
// of the saved segmentations has one); each structure's finish as the display holds it (piece 3b, kinds.ts `finishes`).

import type { Core, Hold } from "../core.ts";
import { type DisplayData, SCAN, SEGMENTATION, type SegmentationData, type SegmentationDisplayData } from "../kinds.ts";
import { ColorizeField } from "./colorize-field.ts";
import { makeMergedLabelTexture, type MergeInput, mergeLabels } from "./solid-merge.ts";
import { solidLabelsVersion } from "./solid-label-versions.ts";
import { dropSolidScratch } from "./solid-scratch.ts";
import { LabelRay } from "./label-ray.ts";
import type { Finish } from "./finish.ts";
import type { Vec3 } from "../probe.ts";
import { drawnWith, memberOf } from "../series-info.ts";
import { FrameSwitch } from "./frame-switch.ts";

/** Frames of one series kept ready in 3D (each its own merged labels and smoothed copy), at most. */
export const MAX_FRAMES_KEPT = 32;

/** Structure i's finish from the display's seven numbers a structure (kinds.ts `finishes`), or none. */
function finishAt(f: readonly number[] | undefined, i: number): Finish | undefined {
  if (!f || f.length < 7 * (i + 1) || f[7 * i] < 0) return undefined;
  const [roughness, ior, coat, coatRoughness, sheen, subsurface, metallic] = f.slice(7 * i, 7 * i + 7);
  return { name: "", roughness, ior, coat, coatRoughness, sheen, subsurface, metallic };
}

/** Version 1's limits: two grids at once (a solid set reads 6 of the 16 images one drawing step may read); 255 numbers. */
const MAX_GRIDS = 2;
/** A structure the clean edges leave more of out than this is said (version 1's MAX_LEFT_OUT). */
const MAX_LEFT_OUT = 0.05;

/** Images kept to be filled again are let go when nothing took them for this long. */
const SPARE_IDLE_MS = 10_000;
/** A voxel grid, for the images made for it: its size and where it lies. */
const gridOf = (dims: readonly number[], ijkToRAS: readonly number[]) => `${dims.join("x")}|${ijkToRAS.map((v) => v.toFixed(3)).join(",")}`;

const who = "the solid look";

/** The images of a look no longer drawn, kept to be filled again (SolidLook #spares). */
interface Spare {
  grid: string; dims: [number, number, number]; field: ColorizeField; labels: GPUTexture;
  /** When it was taken away: let go SPARE_IDLE_MS later, whatever else goes on. */
  since: number;
  /** It was on screen: neither filled again nor let go until the views draw with the new fields (settle). */
  drawn: boolean;
}
/** What one look keeps on the card: the merged labels, the smoothed copy, the labels that agree with it. */
const lookBytes = (d: readonly number[]) => 3 * d[0] * d[1] * d[2];

interface Group {
  dims: [number, number, number];
  /** Its grid (row-major 4 x 4), for the pick's voxel. */
  ijkToRAS: number[];
  field: ColorizeField;
  labels: GPUTexture;
  mergeSig: string;
  palSig: string;
  names: Map<number, string>;
  /** The field's last count is of an earlier merge (structures shown or hidden since): not read until it counts again. */
  countStale?: boolean;
  /** The segmentations merged into it (the probe names only these: critic 2026-11-22, piece 3a pick, finding 6). */
  segs: string[];
  /** A FRAME OF A SERIES IN TIME (step 7 piece 5): its grid's key, the frames of which share one stand-in in the 3D view
   *  (frame-switch.ts); a frame not shown now is kept ready (`active` false), not let go. */
  series?: string;
  active?: boolean;
  /** When it was last shown (a count), so the frame shown longest ago is let go first. */
  lastShown?: number;
}

/** The segmentations to draw, in the drawing order (back to front): the core's two entries of each. */
/** `rows`: the rows (view groups) it is drawn in (Two Studies, 2026-12-11; core/views/rows.ts); none: every row, as in a
 *  layout of one. The two-grid limit holds for each row's 3D view: a grid counts in every row it is drawn in, one drawn in
 *  every row in all of them (the code critic, finding 1: counted by label, one view was given three grids and the card
 *  refused the drawing). A grid is never shared by two sets of rows (finding 2: two studies on one grid were merged). */
export interface SolidInput {
  segmentation: string; display: string; rows?: readonly number[];
  /** A SEGMENTATION ON A PASS OF A STACK (STACK-PLAN.md): drawn on the stack's grid, from its pass's slices `zlo`..`zhi` of
   *  the stack (every slice of the pass), its own slice `k0 - z` (`up`: its k runs up the body) or `z - k0`. Merged from
   *  the upper pass down, so where two overlap the lower pass's structures lie over the upper's, and the upper's show where
   *  the lower draws nothing (code critic of 2026-12-11, finding 1: a range cut at the seam left organs ending in a plane
   *  when the lower pass's segmentation was hidden). The run's segmentations are then one grid, not one a pass. */
  onto?: { stack: string; dims: [number, number, number]; ijkToRAS: number[]; k0: number; up: boolean; zlo: number; zhi: number; order?: number;
    /** For the slice views: where along its own slices (texture z) the stack shows its pass. */
    clip?: [number, number] };
}

/** Whether a grid drawn in `rows` (none: every row) may join `grids` with each row's 3D view drawing at most `most`. */
export function fitsRows(grids: readonly { rows?: readonly number[] }[], rows: readonly number[] | undefined, most: number): boolean {
  const inRow = (g: number) => grids.filter((w) => !w.rows || w.rows.includes(g)).length;
  if (rows) return rows.every((g) => inRow(g) < most);
  // Drawn in every row: every row named so far, and a row no grid names (it holds the grids drawn everywhere).
  const named = new Set(grids.flatMap((w) => w.rows ?? []));
  return [...named].every((g) => inRow(g) < most) && grids.filter((w) => !w.rows).length < most;
}

/** The center of the voxel nearest `ras` in a grid (row-major 4 x 4 ijkToRAS), clamped into it: the voxel the label ray
 *  read there (floor of the texture coordinate times the size, the same as rounding the voxel coordinate). */
function voxelCenter(m: readonly number[], dims: readonly number[], ras: Vec3): Vec3 {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!det) return ras;
  const x = ras[0] - m[3], y = ras[1] - m[7], z = ras[2] - m[11];
  const ijk = [
    ((e * i - f * h) * x - (b * i - c * h) * y + (b * f - c * e) * z) / det,
    (-(d * i - f * g) * x + (a * i - c * g) * y - (a * f - c * d) * z) / det,
    ((d * h - e * g) * x - (a * h - b * g) * y + (a * e - b * d) * z) / det,
  ].map((v, k) => Math.max(0, Math.min(dims[k] - 1, Math.round(v))));
  return [0, 1, 2].map((r) => m[4 * r] * ijk[0] + m[4 * r + 1] * ijk[1] + m[4 * r + 2] * ijk[2] + m[4 * r + 3]) as Vec3;
}

export class SolidLook {
  #core: Core;
  #device: GPUDevice;
  #groups = new Map<string, Group>();
  /** The holds this look keeps on what it draws, by segmentation. */
  #held = new Map<string, Hold>();
  #left: string[] = [];
  #thin: { name: string; missing: number }[] = [];
  #missingSig = "";
  /** Each grid's last fresh list of thin structures, by the group's key (kept across a remake). */
  #thinByKey = new Map<string, { name: string; missing: number }[]>();
  /** Between remake() and the next update's end: the groups' keys come back. */
  #remaking = false;
  /** Updates run one after another, the latest list last (critic 2026-11-22, piece 3a, finding 2: two at once, the older
   *  finishing last put back a field In 3D Off had taken away). */
  #chain: Promise<unknown> = Promise.resolve();
  /** Counts the segmentations let go of (forget) and the closing: an update asked before one, or waiting across one, stops
   *  before it merges, and the next update, which the close asks for, does the work (finding 3a: a texture freed while it
   *  waited). */
  #gen = 0;
  #closed = false;
  /** Fields and merged labels no longer drawn, destroyed only when the views have the new fields (settle; finding 3b: a
   *  drawing between the update and the views' new fields used a destroyed texture). */
  #retired: { field: ColorizeField; labels: GPUTexture }[] = [];
  /** LOOKS TAKEN AWAY, KEPT TO BE FILLED AGAIN (2026-12-22, Ron: "graphics crashed", then "yes" to the fix;
   *  qa/2026-12-22-heart-memory in version 2's folder): one of the same voxel grid gives its images to the next group made
   *  there. Each eye clicked on the beating heart took away five frames' looks (three images of 140 MB each) and made five
   *  new; WebKit gives a destroyed image's memory back only at the page's garbage collection (solid-scratch.ts), and a few
   *  clicks went past the 16 GB at which it ends the page. Each is let go SPARE_IDLE_MS after it was taken away, and at once
   *  when there is no room for it. */
  #spares: Spare[] = [];
  #spareTimer?: ReturnType<typeof setTimeout>;
  /** Version 1's label ray (label-ray.ts), made at the first question; the questions on the card now, while which the
   *  labels taken away wait (settle). */
  #ray?: LabelRay;
  #asking = 0;
  #settleLater = false;
  /** WHAT THE 3D PICTURE DOES NOT SHOW (2026-11-25; Ron: "a single icon in the top bar? Consolidated"; core/warnings.ts):
   *  what is left out altogether, each with its reason, and the structures the smoothing leaves out in part or whole,
   *  each with the share missing. Told whenever either changes; both empty when nothing is missing. Not the status line
   *  any more: it stood there for minutes and said nothing a resident could use. */
  onMissing?: (m: { left: string[]; thin: { name: string; missing: number }[] }) => void;
  onChanged?: () => void;
  /** THE ROOM THERE IS for the looks, all together, in bytes, beside what the core and the other looks hold (views.ts;
   *  TRACKING-LIST 37, "A limit on what a series keeps ready", Ron's option for later of 2026-11-28, taken 2026-12-22): what
   *  is drawn always, then the frames kept ready, the one shown last first, then the spares. None given: no limit. */
  room?: () => number;
  #groupBytes(): number { return [...this.#groups.values()].reduce((n, g) => n + lookBytes(g.dims), 0); }
  /** How many frames what a group draws has in time; one when it is not in time. */
  #framesOf(g: Group): number { return g.segs.map((s) => memberOf(this.#core, s)).find((m) => m)?.series.frames.length ?? 1; }
  /** Whether another frame's look may be made ahead of the ones there are. */
  roomForAnother(): boolean {
    const g = this.#shown().find((x) => this.#framesOf(x) > 1);
    return !g || !this.room || this.#groupBytes() + lookBytes(g.dims) <= this.room();
  }

  constructor(core: Core, device: GPUDevice) {
    this.#core = core;
    this.#device = device;
  }

  /** The fields to draw, one per voxel grid: for a series in time, its stand-in showing the frame's (frame-switch.ts). */
  fields(): ColorizeField[] {
    if (this.#closed) return [];
    const out: ColorizeField[] = [];
    const seen = new Set<string>();
    this.#segsOf = new Map();
    for (const g of this.#shown()) {
      if (!g.series) { out.push(g.field); this.#segsOf.set(g.field, g.segs); continue; }
      seen.add(g.series);
      let sw = this.#switches.get(g.series);
      if (!sw) { sw = new FrameSwitch(g.field); this.#switches.set(g.series, sw); this.#switchHow = "rebuild"; }
      else {
        const how = sw.show(g.field);
        if (how === "rebuild" || (how === "rebind" && this.#switchHow !== "rebuild")) this.#switchHow = how;
      }
      out.push(sw.field);
      this.#segsOf.set(sw.field, g.segs);
    }
    for (const k of [...this.#switches.keys()]) if (!seen.has(k)) this.#switches.delete(k);
    return out;
  }
  /** The segmentations a field of the last fields() draws (Two Studies, 2026-12-11: each row's 3D view draws its own; core/
   *  views/rows.ts); none for a field it did not give. */
  segmentationsOf(field: ColorizeField): readonly string[] { return this.#segsOf.get(field) ?? []; }
  #segsOf = new Map<ColorizeField, readonly string[]>();

  /** What the views must do for the fields given last (once, then nothing): "rebind" when a stand-in shows another frame
   *  with the same shader; "rebuild" when its shader differs or a stand-in is new. */
  takeSwitch(): "rebind" | "rebuild" | undefined {
    const how = this.#switchHow;
    this.#switchHow = undefined;
    return how;
  }
  #switches = new Map<string, FrameSwitch>();
  #shownTick = 0;
  #switchHow: "rebind" | "rebuild" | undefined;
  /** The groups drawn now (a frame of a series not shown is kept, not drawn). */
  #shown(): Group[] { return [...this.#groups.values()].filter((g) => g.active !== false); }

  /** What the look draws now, by group: each one's structures' names by their shared number (for the probe and checks). */
  groups(): { key: string; names: Map<number, string>; field: ColorizeField }[] {
    return [...this.#groups.entries()].filter(([, g]) => g.active !== false).map(([key, g]) => ({ key, names: g.names, field: g.field }));
  }

  /** Reads what to draw again from the core: `list` in the drawing order. Gives back whether the set of fields changed.
   *  After giving the views the new fields, call settle(). */
  update(list: readonly SolidInput[], ahead = false): Promise<boolean> {
    const gen = this.#gen; // a list given before a segmentation was let go of is stale
    const run = this.#chain.then(() => this.#update(list, gen, ahead));
    this.#chain = run.catch(() => {});
    return run;
  }

  /** Destroys what the last updates took away: call once the views draw with the fields given now. */
  settle(): void {
    if (this.#asking > 0) { this.#settleLater = true; return; } // a question reads them on the card now
    this.#settleLater = false;
    for (const r of this.#retired) { r.field.destroy(); r.labels.destroy(); }
    this.#retired = [];
    for (const x of this.#spares) x.drawn = false; // the views draw without them now
  }

  /** A group no longer drawn nor kept ready: its images wait to be filled again. */
  #spare(g: Group, drawn: boolean): void {
    this.#spares.push({ grid: gridOf(g.dims, g.ijkToRAS), dims: g.dims, field: g.field, labels: g.labels, since: performance.now(), drawn });
  }
  /** The spares there is room for beside the groups, the newest first, none older than SPARE_IDLE_MS; the rest go at settle. */
  #trimSpares(room: number): void {
    const now = performance.now();
    let left = room - this.#groupBytes();
    const kept: Spare[] = [];
    for (const x of [...this.#spares].reverse()) {
      left -= lookBytes(x.dims);
      if (left >= 0 && now - x.since < SPARE_IDLE_MS) kept.unshift(x); else this.#retired.push(x);
    }
    this.#spares = kept;
    clearTimeout(this.#spareTimer);
    if (kept.length) this.#spareTimer = setTimeout(() => this.dropSpares(SPARE_IDLE_MS), Math.max(0, SPARE_IDLE_MS - (now - kept[0].since)) + 50);
  }

  /** The spares taken away at least `age` ms ago let go now (all of them: the checks); one still on screen, or read by a
   *  question on the card, at the next settle. */
  dropSpares(age = 0): void {
    clearTimeout(this.#spareTimer);
    const now = performance.now(), old = this.#spares.filter((x) => now - x.since >= age);
    this.#spares = this.#spares.filter((x) => now - x.since < age);
    for (const x of old) {
      if (x.drawn || this.#asking > 0) { this.#retired.push(x); if (!x.drawn) this.#settleLater = true; continue; }
      x.field.destroy(); x.labels.destroy();
    }
    if (this.#spares.length) this.#spareTimer = setTimeout(() => this.dropSpares(SPARE_IDLE_MS), Math.max(0, SPARE_IDLE_MS - (now - this.#spares[0].since)) + 50);
  }

  /** `ahead` (step 7 piece 7): another frame's look MADE AHEAD, not shown: its group is made or kept, and nothing else changes
   *  (what is drawn, its holds, what the pick, the probe and the warnings read; the critic of piece 7, findings 5 and 6). */
  async #update(list: readonly SolidInput[], gen: number, ahead = false): Promise<boolean> {
    if (this.#closed || gen !== this.#gen) return false;
    const peek = <D>(id: string): D | undefined => {
      const h = this.#core.use<D>(id, who);
      if (!h) return undefined;
      try { return h.data; } finally { this.#core.release(h.hold); }
    };
    // The display a scan is drawn with: a frame of a series, the series' (core/series-info.ts; step 7 piece 1).
    const scanDisplay = new Map(this.#core.listOf(SCAN.name).map((e) => [e.id, drawnWith(this.#core, e.id)]));
    const want = new Map<string, { dims: [number, number, number]; ijkToRAS: number[]; items: { input: SolidInput; seg: SegmentationData; look: SegmentationDisplayData }[]; series?: string; rows?: readonly number[] }>();
    const left: string[] = [];
    for (const input of list) {
      const seg = peek<SegmentationData>(input.segmentation), look = peek<SegmentationDisplayData>(input.display);
      if (!seg || !look || look.visible3D !== 1) continue;
      const sd = scanDisplay.get(seg.scan);
      const l3 = sd ? peek<DisplayData>(sd)?.look3D ?? 0 : 0;
      // The scan's In 3D Off or Volume: none; Solid, not chosen, or the brightest value along each line of sight (4,
      // core/volume/max-look.ts: its segmentations solid within it, 2026-12-15): drawn.
      if (l3 !== 0 && l3 !== 3 && l3 !== 4) continue;
      // Version 2: the first label map only; structures on its further maps (overlapping ones) are said (finding 8).
      if (seg.layers.length > 1) left.push(`the structures of ${this.#core.nameOf(input.segmentation) ?? "a segmentation"} that overlap others (3D does not draw them yet)`);
      const grid = input.onto ?? seg;
      const key = `${input.rows ? input.rows.join(",") : "*"}|${grid.dims.join("x")}|${grid.ijkToRAS.map((v) => v.toFixed(3)).join(",")}`;
      let g = want.get(key);
      if (!g) {
        if (!fitsRows([...want.values()], input.rows, MAX_GRIDS)) { left.push(`${this.#core.nameOf(input.segmentation) ?? "a segmentation"} (made on a third scan${input.rows ? " of its row" : ""}; 3D draws the segmentations of two scans at once${input.rows ? " in each row" : ""}: hide the others to bring it in)`); continue; }
        g = { dims: [...grid.dims] as [number, number, number], ijkToRAS: [...grid.ijkToRAS], items: [], ...(input.rows ? { rows: input.rows } : {}) };
        want.set(key, g);
      }
      g.items.push({ input, seg, look });
    }
    // A STACK'S GRID: its passes' segmentations in the stack's order, the pass it shows in an overlap last (`order`; else
    // from the upper pass down); stable, so a pass's own keep their drawing order.
    const rank = (x: SolidInput) => x.onto?.order ?? x.onto?.zlo ?? 0;
    for (const w of want.values()) if (w.items.some((x) => x.input.onto)) w.items.sort((a, b) => rank(a.input) - rank(b.input));
    // A GRID WITH SEGMENTATIONS IN TIME (step 7 piece 5; version 1's merged label image per frame): its group is the frame's,
    // keyed by the members drawn, so each frame keeps its own merged labels and smoothed copy, made once; a step shows
    // another frame's (frame-switch.ts) instead of merging again.
    // Re-keyed IN PLACE, the grids' order kept (the critic of piece 5, finding 7: a series' grid was moved to the end).
    if ([...want.values()].some((w) => w.items.some((x) => memberOf(this.#core, x.input.segmentation)))) {
      const all = [...want];
      want.clear();
      for (const [gk, w] of all) {
        if (w.items.some((x) => memberOf(this.#core, x.input.segmentation))) want.set(`${gk}|${w.items.map((x) => x.input.segmentation).join(",")}`, { ...w, series: gk });
        else want.set(gk, w);
      }
    }
    // Holds: what is drawn is held; what is no longer, let go.
    const drawnNow = new Set([...want.values()].flatMap((g) => g.items.map((x) => x.input.segmentation)));
    if (!ahead) for (const [id, h] of [...this.#held]) if (!drawnNow.has(id)) { this.#core.release(h); this.#held.delete(id); }
    for (const id of drawnNow) if (!this.#held.has(id)) { const h = this.#core.use(id, who); if (h) this.#held.set(id, h.hold); }
    // THE LABELS ON THE CARD FIRST, every one (each may wait); then, if nothing was let go of meanwhile, the merges, all in
    // one turn.
    const textures = new Map<string, GPUTexture>();
    for (const id of drawnNow) {
      const hold = this.#held.get(id);
      const tex = hold ? await this.#core.texture(hold, this.#device) : undefined;
      if (tex) textures.set(id, tex);
    }
    if (gen !== this.#gen || this.#closed) return false;
    let changed = false;
    // FRAMES KEPT READY (the critic of piece 5, finding 1: kept frames were never let go while their segmentations stayed
    // open, up to 33 on the heart, 419 MB each): a frame not shown now is kept only while its series is drawn now with the
    // same companions (the same segmentations in time and the same others on the grid; what is drawn is the series' own
    // business: a 3D switch off, In 3D Off or a companion added makes the others stale), and at most one a frame of the
    // series, the frame shown longest ago let go first.
    const alive = new Set(this.#core.listOf(SEGMENTATION.name).map((e) => e.id));
    const compSig = (segs: readonly string[]) => segs.map((s) => { const m = memberOf(this.#core, s); return m ? `${m.info}#${m.k}` : `x:${s}`; }).sort().join(",");
    const drawnSig = new Map<string, string>();
    for (const w of want.values()) if (w.series) drawnSig.set(w.series, compSig(w.items.map((x) => x.input.segmentation)));
    const candidates: [string, Group][] = [];
    const roomNow = this.room?.() ?? Infinity; // asked once an update: it adds up all the core holds
    // Made ahead: the groups drawn now stay as they are, never let go nor counted among the frames kept.
    const drawnBefore = ahead ? new Set([...this.#groups].filter(([, g]) => g.active !== false).map(([k]) => k)) : undefined;
    for (const [key, g] of [...this.#groups]) {
      if (drawnBefore?.has(key) && !want.has(key)) continue;
      if (want.has(key)) { g.active = true; g.lastShown = ++this.#shownTick; continue; }
      if (g.series && drawnSig.get(g.series) === compSig(g.segs) && g.segs.every((s) => alive.has(s))) {
        if (g.active !== false) changed = true;
        g.active = false;
        candidates.push([key, g]);
        continue;
      }
      this.#spare(g, g.active !== false);
      this.#groups.delete(key);
      changed = true;
    }
    // KEPT WHILE THERE IS ROOM beside what is drawn, all series together, and at most one a frame of its series.
    let left0 = roomNow - [...want.values()].reduce((n, w) => n + lookBytes(w.dims), 0);
    const ready = new Map<string, number>();
    for (const [key, g] of candidates.sort((a, b) => (b[1].lastShown ?? 0) - (a[1].lastShown ?? 0))) {
      const of = g.series!, n = ready.get(of) ?? 0;
      left0 -= lookBytes(g.dims);
      if (left0 >= 0 && n < Math.min(MAX_FRAMES_KEPT, this.#framesOf(g) - 1)) { ready.set(of, n + 1); continue; }
      left0 += lookBytes(g.dims);
      this.#spare(g, false);
      this.#groups.delete(key);
      changed = true;
    }
    for (const [key, w] of want) {
      let next = 1;
      const inputs: MergeInput[] = [];
      const pal: { c: number[]; a: number; m?: Finish }[] = [];
      const names = new Map<number, string>();
      const segs: string[] = [];
      const parts: string[] = [];
      for (const { input, seg, look } of w.items) {
        const shown = seg.structures.map((x, i) => ({ x, i })).filter(({ x, i }) => x.value > 0 && x.value < 256 && look.structureVisible[i] === 1 && (look.structureVisible3D?.[i] ?? 1) === 1 && (look.structureOpacity[i] ?? 1) > 0);
        if (next + shown.length > 256) { left.push(`${this.#core.nameOf(input.segmentation) ?? "a segmentation"} (more than 255 structures shown on one scan; hide some to bring it in)`); continue; }
        const hold = this.#held.get(input.segmentation);
        const tex = textures.get(input.segmentation);
        if (!tex) continue;
        const remap = new Uint32Array(256);
        for (const { x, i } of shown) {
          const fold = look.foldColors && look.foldColors[3 * i] >= 0 ? look.foldColors : undefined;
          const c = [0, 1, 2].map((k) => (fold ?? look.colors)[3 * i + k]);
          names.set(next, x.name);
          remap[x.value] = next;
          pal[next] = { c, a: Math.max(0, Math.min(1, look.structureOpacity[i] ?? 1)), m: finishAt(look.finishes, i) };
          next++;
        }
        inputs.push({ labels: tex, remap, ...(input.onto ? { onto: { k0: input.onto.k0, up: input.onto.up, zlo: input.onto.zlo, zhi: input.onto.zhi } } : {}) });
        segs.push(input.segmentation);
        // Its version too: a new version of its labels is a new merge (names alone keep the same labels: still a new merge,
        // which costs one pass; the editor's changes need it).
        const on = input.onto ? `@${input.onto.k0},${input.onto.up},${input.onto.zlo},${input.onto.zhi},${input.onto.order ?? ""}` : "";
        parts.push(`${input.segmentation}${on}:${hold ? this.#core.read(hold)?.version ?? 0 : 0}:${Array.from(remap).join(",")}`);
      }
      const mergeSig = parts.join(";"), palSig = JSON.stringify(pal);
      let g = this.#groups.get(key);
      if (!g) {
        const at = this.#spares.findIndex((x) => !x.drawn && x.grid === gridOf(w.dims, w.ijkToRAS) && x.field.solidVersion === solidLabelsVersion());
        const spare = at >= 0 ? this.#spares.splice(at, 1)[0] : undefined;
        const labels = spare?.labels ?? makeMergedLabelTexture(this.#device, w.dims);
        const field = spare?.field ?? new ColorizeField(this.#device, null, null, w.dims, new Uint8Array(256 * 4), {
          clim: [0, 1], ijkToRAS: w.ijkToRAS, adoptLabels: labels, noCT: true, contextOpacity: 0,
          shade: [0.30, 0.70, 0.15, 20],
          clippable: false, // the crop box does not cut the anatomy (Ron, 2026-09-24: "no")
        });
        field.onlyVisibleLabels = true; // the merge writes visible structures only
        field.onChanged = () => this.onChanged?.();
        field.onDrawnCounted = () => { for (const x of this.#groups.values()) if (x.field === field) x.countStale = false; this.#sayThin(); };
        field.solidDrawn = undefined; // a spare's count is of what it held before
        g = { dims: w.dims, ijkToRAS: w.ijkToRAS, field, labels, mergeSig: "", palSig: "", names, segs, ...(w.series ? { series: w.series } : {}), active: true };
        this.#groups.set(key, g);
        changed = true;
      }
      if (g.active === false) { g.active = true; changed = true; }
      g.lastShown = ++this.#shownTick;
      g.names = names;
      g.segs = segs;
      if (g.mergeSig !== mergeSig) {
        mergeLabels(this.#device, inputs, w.dims, g.labels);
        g.field.labelsChanged(); // new voxels: the smoothed copy is made again
        g.countStale = true;    // its count is of the merge before: its numbers name other structures now
        g.mergeSig = mergeSig;
        g.palSig = "";
      }
      if (g.palSig !== palSig) {
        for (let l = 1; l < 256; l++) {
          const e = pal[l];
          if (e) { g.field.setSegmentColor(l, [e.c[0], e.c[1], e.c[2]]); g.field.setSegmentOpacity(l, e.a); g.field.setSegmentMaterial(l, e.m); }
          else { g.field.setSegmentOpacity(l, 0); g.field.setSegmentMaterial(l, undefined); }
        }
        g.field.flushPalette(); // after the merge was submitted: a smoothed copy, if needed, is made from it
        if (!g.field.isSolid()) g.field.setSolid(true);
        g.palSig = palSig;
      }
    }
    if (drawnBefore) {
      // What is drawn stays as it was; the frame made ahead is kept, not drawn.
      for (const [k, g] of this.#groups) {
        g.active = drawnBefore.has(k);
        if (g.active) g.lastShown = ++this.#shownTick;
      }
      this.#trimSpares(roomNow);
      return changed;
    }
    this.#trimSpares(roomNow);
    this.#left = left;
    this.#remaking = false;
    // Counted again from the groups there are now: a segmentation hidden or closed takes its structures out of the count
    // at once (its field's own count comes only when a field is drawn).
    this.#countThin();
    this.#tellMissing();
    return changed;
  }

  /** The structures the clean edges leave out, in whole or in more than MAX_LEFT_OUT of their voxels (version 1's). */
  #sayThin(): void {
    this.#countThin();
    this.#tellMissing();
    this.onChanged?.();
  }

  #countThin(): void {
    const all: { name: string; missing: number }[] = [];
    const now = new Set<string>();
    for (const [key, g] of this.#groups) {
      if (g.active === false) continue; // a frame kept ready is not on screen: its structures are not counted (step 7 piece 5)
      now.add(key);
      const d = g.field.solidDrawn;
      // NOT COUNTED YET, OR COUNTED FOR AN EARLIER MERGE (the critic of 2026-11-25, warnings icon, findings 2 and 9): the
      // field's last fresh list stands until it counts again, by names, not numbers (a structure hidden a moment ago may
      // stay named for that moment; none is named by another's number, and the icon does not go dim while the 3D picture
      // is rebuilt).
      if (!d || g.countStale) { all.push(...(this.#thinByKey.get(key) ?? [])); continue; }
      const mine: { name: string; missing: number }[] = [];
      for (let l = 1; l < 256; l++) {
        const painted = d.painted[l], drawn = d.drawn[l];
        if (painted && 1 - drawn / painted > MAX_LEFT_OUT) mine.push({ name: g.names.get(l) ?? `Structure ${l}`, missing: 1 - drawn / painted });
      }
      this.#thinByKey.set(key, mine);
      all.push(...mine);
    }
    for (const k of [...this.#thinByKey.keys()]) if (!now.has(k) && !this.#remaking) this.#thinByKey.delete(k);
    all.sort((a, b) => b.missing - a.missing);
    this.#thin = all;
  }

  #tellMissing(): void {
    const sig = JSON.stringify([this.#left, this.#thin.map((x) => [x.name, Math.round(1000 * x.missing)])]);
    if (sig === this.#missingSig) return;
    this.#missingSig = sig;
    this.onMissing?.({ left: [...this.#left], thin: this.#thin.map((x) => ({ ...x })) });
  }

  /** Bytes the look keeps on the card: the merged labels and the smoothed copy, and the labels that agree with it from
   *  version 2 of the solid labels (version 1's count). */
  /** How many frames' groups it holds (drawn and kept ready): the views count a frame made ahead by it. */
  frameCount(): number { return this.#groups.size; }

  bytes(): number {
    let n = 0;
    for (const g of [...this.#groups.values(), ...this.#spares]) { const d = g.dims; n += (solidLabelsVersion() >= 2 ? 3 : 2) * d[0] * d[1] * d[2]; }
    return n;
  }

  /** The finest voxel among the grids drawn (mm), for the label ray's step; undefined when none is drawn. */
  voxel(): number | undefined {
    const v = this.#shown().map((g) => g.field.sampleStep()).filter((x) => Number.isFinite(x) && x > 0);
    return v.length ? Math.min(...v) : undefined;
  }

  /** The segmentations drawn solid now (merged into a field). */
  drawnSegmentations(): string[] {
    return this.#shown().flatMap((g) => g.segs);
  }

  /** THE FIRST STRUCTURE DRAWN ALONG A RAY (version 1's label ray, asked of the merged labels, which hold only the
   *  structures shown; you cannot point at what is not in the picture), with its name, or null. `stepMm` at or below the
   *  finest voxel. VERSION 2: a structure the clean edges leave out whole (too thin; said on the status line) is skipped,
   *  as it is not drawn (critic 2026-11-22, piece 3a pick, finding 3; version 1 named it). The point given is the CENTER
   *  OF THE VOXEL FOUND (the ray's nearest voxel, as the probe's): the march's own point could lie on the voxel's edge (at
   *  a grid's face, where it starts; finding 2) or, half a step on, across it on a grazing ray, and the probe then read
   *  the voxel beside it. `tMm` is the march's distance, for the comparison with a slice. */
  async firstAlong(origin: Vec3, dir: Vec3, stepMm: number): Promise<{ ras: Vec3; tMm: number; name: string } | null> {
    const gs = this.#shown();
    if (this.#closed || !gs.length) return null;
    this.#ray ??= new LabelRay({ device: this.#device });
    this.#asking++;
    try {
      const targets = gs.map((g) => {
        const d = g.field.solidDrawn;
        let visible: Uint32Array | undefined;
        if (d) {
          visible = new Uint32Array(8);
          for (let l = 1; l < 256; l++) if (!(d.painted[l] > 0 && d.drawn[l] === 0)) visible[l >> 5] |= 1 << (l & 31);
        }
        return { labels: g.labels, p2t: g.field.patientToTexture(), visible };
      });
      const hit = await this.#ray.first(targets, origin, dir, stepMm);
      if (!hit) return null;
      const g = gs[hit.slot];
      return { ras: voxelCenter(g.ijkToRAS, g.dims, hit.ras), tMm: hit.tMm, name: g.names.get(hit.label) ?? `Structure ${hit.label}` };
    } catch {
      return null; // a question that fails names nothing; it never breaks the view
    } finally {
      this.#asking--;
      if (this.#asking === 0) {
        if (this.#closed) this.#destroyAll();
        else if (this.#settleLater) this.settle();
      }
    }
  }

  /** A segmentation being closed: let go of at once (whoever shows one lets go first; open-segmentations.ts close). Its
   *  structures stay in the merged picture until the next update, which follows the close. */
  forget(segmentation: string): void {
    this.#gen++;
    const h = this.#held.get(segmentation);
    if (h) { this.#core.release(h); this.#held.delete(segmentation); }
  }

  /** Every field is let go and made again at the next update: the version of the solid look changed (a field reads it when
   *  it is made). Only tests change it since 2026-11-27 evening (the Surfaces choice is gone). */
  remake(): void {
    for (const [key, g] of [...this.#groups]) { this.#retired.push({ field: g.field, labels: g.labels }); this.#groups.delete(key); }
    this.#retired.push(...this.#spares);
    this.#spares = [];
    this.#switches.clear();
    this.#remaking = true;
    this.#missingSig = "";
  }

  /** Lets go of everything: the fields, the merged labels, the holds. */
  close(): void {
    this.#closed = true;
    this.#gen++;
    for (const h of this.#held.values()) this.#core.release(h);
    this.#held.clear();
    // What is on the card waits for a question still there (critic 2026-11-22, piece 3a pick, finding 9).
    if (this.#asking === 0) this.#destroyAll();
  }

  #destroyAll(): void {
    this.#settleLater = false;
    clearTimeout(this.#spareTimer);
    for (const r of [...this.#retired, ...this.#spares]) { r.field.destroy(); r.labels.destroy(); }
    this.#retired = [];
    this.#spares = [];
    dropSolidScratch(this.#device);
    this.#ray?.destroy();
    this.#ray = undefined;
    for (const g of this.#groups.values()) { g.field.destroy(); g.labels.destroy(); }
    this.#groups.clear();
    this.#switches.clear();
  }
}
