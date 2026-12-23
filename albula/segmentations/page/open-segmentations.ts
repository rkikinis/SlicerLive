// THE SEGMENTATIONS OPEN NOW, the Segmentations module's (Albula version 2, step 6 piece 1; STEP-6.md, "Where segmentations
// live in the code", draft 6). Page code. As the Scenes module's list of scans open (scenes/page/open-scans.ts): it puts what
// it is handed into the core and holds it; whoever shows a segmentation takes its own hold and is told before it goes.
//
// VERSION 1 (render/demos/segmentations-panel.ts and the scene's segmentation node at the branch v1): any number of
// segmentations, each on the scan it was drawn on; for each, how it is shown (in the slices, in 3D, its opacity) and each
// structure's name, color, visibility and opacity. The core holds those as plain data; what is medical of a structure (its
// codes, the model's own name for it) is kept here, as it came, and written back by a save (load-save/page/segmentation-nodes.ts).
// Since 2026-12-13 (service version 13) each structure also has its own switches in the slices and in 3D (Slicer's segment
// Visible2DFill and Visible3D; core/kinds.ts structureVisible2D), held in the core only once one is off.
//
// A SEGMENTATION GOES WITH ITS SCAN: the core says when an entry is released (core.ts onReleased), and a segmentation whose
// scan went is closed then, without asking the Scenes module, which this module may not (one level deep, the strict rule;
// critic 2026-11-21, step 6 plan round 5, P2).

import type { Core, Hold, Result } from "../../core/core.ts";
import { SCAN, type ScanData, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData } from "../../core/kinds.ts";
import type { OpenSegmentation, SegmentationForSave, SegmentationLook, SegmentationOpened, SegmentationSavedAs, SegmentationsOpen, SegmentationState, SegmentationToOpen } from "./declaration.ts";
import { addUnsavedWork } from "../../core/unsaved-work.ts";
import { type ProbeModuleRow, voxelAt, type Vec3 } from "../../core/probe.ts";
import { volumeSaid } from "./structure-volume.ts";
import { albulaVersionOf, differsFromScheme, SAME, type SchemeSegment, schemeColors } from "../shared/anatomy/scheme-colors.ts";
import { deltaE } from "../shared/anatomy/segment-colours.ts";
import { paletteVersion } from "../shared/anatomy/palettes.ts";
import { Terminologies } from "../shared/anatomy/terminology.ts";
import { finishFor, finishNumbers, onShadingVersion } from "../shared/anatomy/shading-versions.ts";
import { lookupStructure } from "../shared/anatomy/segment-naming.ts";
import { albulaColorChanges, codeTablesOf, nameFromFile, structureForSave } from "../shared/network-structures.ts";
import { framesWith, memberOf, memberShown, seriesOf, shownMember } from "../../core/series-info.ts";
import { anyDrawnIn, eyeShows } from "./slices-and-3d.ts";
import { SERIES_INFO, SERIES_PLAYER } from "../../core/kinds.ts";

/** A segmentation of lymph nodes, shown in the slices when it opens: a lymph node network's (LNQ: its model "lnq:…"), or
 *  one whose every structure is a lymph node by its name (an expert's annotation, with no model: the code critic of
 *  2026-12-12, finding 4). */
export function isLymphNodes(s: { kept: Record<string, unknown>; structures?: readonly { name: string; kept?: Record<string, unknown> }[] }): boolean {
  if (typeof s.kept.model === "string" && /^lnq:/i.test(s.kept.model)) return true;
  const named = (x: { name: string; kept?: Record<string, unknown> }) => [x.name, typeof x.kept?.structure === "string" ? x.kept.structure : ""]
    .some((n) => /lymph[ _]?node|^((mediastinal|axillary|inguinal)_ln|retro)$/i.test(n));
  return !!s.structures?.length && s.structures.every(named);
}

/** Version 1's limit: at most 255 structures on one segmentation's label map (Ron, 2026-11-21: "If the limit of 255 labels
 *  causes problems down the road, we can revisit"). */
export const MOST_STRUCTURES = 255;

/** What a structure keeps from its file (the opening adds them: scene-open.ts), as opposed to what a scene keeps of it. */
const FILE_FIELDS = ["fileCodes", "fileLabel", "fileColor", "networkName"];
function fileFields(kept: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(kept).filter(([k]) => FILE_FIELDS.includes(k)));
}

const who = "the Segmentations module";

/** How it is shown, as the core holds it: numbers from 0 to 1 (a number that is not one taken as 1). Its place in the
 *  drawing order is set once it is in the list (#reorder). */
function displayOf(s: SegmentationToOpen): SegmentationDisplayData {
  const unit = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);
  return {
    visible: s.visible ? 1 : 0, visible3D: (s.visible3D ?? s.visible) ? 1 : 0, opacity: unit(s.opacity),
    colors: s.structures.flatMap((x) => x.color.map(unit)),
    structureVisible: s.structures.map((x) => (x.visible ? 1 : 0)),
    structureOpacity: s.structures.map((x) => unit(x.opacity)),
    order: 0,
    foldColors: foldColorsOf(s.structures.map((x) => x.value), s.kept.mergedGroups),
    // EACH STRUCTURE IN THE SLICES AND IN 3D (2026-12-13; core/kinds.ts structureVisible2D): only when one of them is off,
    // so a segmentation whose structures are each shown in both (every one saved before) opens exactly as before.
    ...(s.structures.some((x) => x.visible2D === false) ? { structureVisible2D: s.structures.map((x) => (x.visible2D === false ? 0 : 1)) } : {}),
    ...(s.structures.some((x) => x.visible3D === false) ? { structureVisible3D: s.structures.map((x) => (x.visible3D === false ? 0 : 1)) } : {}),
  };
}

/** A folded group: the structures it draws in one color, by their numbers, and that color (version 1's mergedGroups). */
export interface FoldedGroup { labels: number[]; color: number[] }

/** The folded groups a scene or the panel gives, as the core's foldColors for these structures (version 1's mergedColours:
 *  a later group wins where two hold one structure). A color is read from 0 to 1, or from 0 to 255 when a part is above 1
 *  (version 1's node kept "0-1 or 0-255 as the scene holds it"). Anything else is left out, the structure in its own. */
export function foldColorsOf(values: readonly number[], groups: unknown): number[] {
  const out = values.flatMap(() => [-1, -1, -1]);
  if (!Array.isArray(groups)) return out;
  const at = new Map(values.map((v, i) => [v, i]));
  for (const g of groups as FoldedGroup[]) {
    const c = Array.isArray(g?.color) && g.color.length >= 3 && g.color.slice(0, 3).every((x) => Number.isFinite(x) && x >= 0) ? g.color.slice(0, 3) : undefined;
    if (!c || !Array.isArray(g.labels)) continue;
    const scale = c.some((x) => x > 1) ? 255 : 1;
    const rgb = c.map((x) => Math.min(1, x / scale));
    for (const v of g.labels) {
      const i = at.get(v);
      if (i !== undefined) out.splice(3 * i, 3, ...rgb);
    }
  }
  return out;
}

/** One segmentation open: what is said of it, the list's holds on its two entries (labels, display), and about how many
 *  voxels carry a label (the drawing order). */
interface Held { seg: OpenSegmentation; holds: Hold[]; labeled: number }

/** Voxels carrying a label, counted on every 7th voxel and scaled (version 1's countLabelled): an estimate, which is all
 *  the drawing order needs. */
function countLabeled(lab: ArrayLike<number>): number {
  let n = 0;
  for (let i = 0; i < lab.length; i += 7) if (lab[i] !== 0) n++;
  return n * 7;
}

export class OpenSegmentations implements SegmentationsOpen {
  #core: Core;
  #open: Held[] = [];
  #listeners = new Set<() => void>();
  #closing = new Set<(segmentation: string) => void>();

  /** Asked as a segmentation opens from its file alone: false keeps it in the slice views (unset: off there, as by default). */
  slicesOffAtOpen?: () => boolean;

  constructor(core: Core) {
    this.#core = core;
    // A new shading version: every open segmentation's finishes again (version 1 drew the solid look again).
    onShadingVersion(() => { for (const o of this.#open) this.#refreshFinishes(o); });
    core.onReleased((id, kind) => {
      if (kind !== SCAN.name) return;
      const on = this.#open.filter((o) => o.seg.scan === id).map((o) => o.seg.segmentation);
      // Its scan gone: as removed by the person (version 1 took both out of the scene; critic 2026-11-22, piece 5 plan,
      // finding 1). Load / Save forgets these when it opens a scene, after its own closing.
      if (on.length) this.closeAll(on, true);
    });
    // WHAT IS SAID TO CHANGE: one shown differently (its 2D or 3D switched, or dragged to another place in the drawing order
    // in the Scenes list, which sets it in the core, asking no module) or renamed there. Not while this list itself writes.
    core.watchAppearance((id) => {
      const o = this.#quiet ? undefined : this.#open.find((x) => x.seg.display === id);
      if (!o) return;
      this.#shownByOthers(o);
      this.#changed();
    });
    core.onListChange((id) => { if (this.#open.some((o) => o.seg.segmentation === id)) this.#changed(); });
    // NOT SAVED IN A DATABASE: each said in the core's unsaved work while it is open, by its name as it is then, whichever
    // modules run (step 6 piece 4c-1; the plan's critic 2, finding 9). Load / Save, which writes them, gives its Save
    // (saveUnsavedWith); without it the words say they cannot be saved here.
    this.#unsavedOff = addUnsavedWork(this.#sayUnsaved, undefined, this.#sayUnsavedOn);
  }

  /** Whether Load / Save gave its Save. */
  #canSave = false;
  /** The words of the unsaved work, one line for each not in a database. */
  #sayUnsaved = () => this.unsaved().map((x) => `“${this.#core.nameOf(x.segmentation) ?? "a segmentation"}”, a segmentation not saved in a database${this.#canSave ? "" : " (it cannot be saved while Load / Save is switched off)"}`);
  /** The same, of those lying on these scans (asked before the scans are closed: step 7 piece 1). */
  #sayUnsavedOn = (scans: readonly string[]) => this.unsaved().filter((x) => scans.includes(x.scan)).map((x) => `“${this.#core.nameOf(x.segmentation) ?? "a segmentation"}”, a segmentation not saved in a database`);
  /** Takes this list's entry out of the core's unsaved work. */
  #unsavedOff: () => void;

  /** THE WAY OUT OF THE UNSAVED WORK (version 9; the piece 4c-1 critic, finding 8): Load / Save, which writes them (piece
   *  4c-2), gives its Save, which the core's unsaved work then offers for these; none takes it back. The entry is put in
   *  again with it (the core takes a save only with an entry). */
  saveUnsavedWith(save: (() => Promise<boolean>) | undefined): void {
    this.#canSave = !!save;
    this.#unsavedOff();
    this.#unsavedOff = addUnsavedWork(this.#sayUnsaved, save, this.#sayUnsavedOn);
  }

  /** While this list writes several appearances as one change (#reorder), they are said once, by the caller. */
  #quiet = false;

  /** THE DRAWING ORDER OF ONE SCAN'S SEGMENTATIONS, put in the core (version 1's drawOrder, render/livescene.ts at the
   *  branch v1): the scene's own order (its zOrder) where every segmentation of the scan has one; else the one with more
   *  labeled voxels behind, so a small one (the vessels) is not covered by a large one (the whole body), equal ones in the
   *  order they were opened. None of the saved scenes has a zOrder (2026-11-21, every scene of the version 2 databases
   *  read); a drag in the Scenes list sets the order in the core.
   *  ONE OPENED (`added`) TAKES ITS PLACE AMONG THOSE PLACED (step 7 piece 7; the critic of piece 7, finding 1): in front of
   *  every larger one, the others keeping their order, so a drag or a scene's order is not undone by the next segmentation
   *  opened beside them. A CHANGE FROM VERSION 1, which put every one of the scan in size order again at each opening; with
   *  a series' frames one scan here, that undid a drag on every phase at any opening on one. Segmentations opened one after
   *  another without an order of their own still come out by size. */
  #reorder(scan: string, added?: Held): void {
    // A SERIES IN TIME IS ONE SCAN HERE (step 7 piece 7): its frames' segmentations ordered together, so a segmentation made
    // on one phase keeps its place among the companions' members on every frame (it went behind them all at the first step,
    // and the 3D look made each frame again in the new order).
    const frames = new Set(framesWith(this.#core, scan));
    const on = this.#open.map((o, i) => ({ o, i })).filter((x) => frames.has(x.o.seg.scan));
    const z = (x: { o: Held }) => x.o.seg.kept.zOrder;
    const byScene = on.every((x) => typeof z(x) === "number" && Number.isFinite(z(x)));
    if (byScene) on.sort((a, b) => ((z(a) as number) - (z(b) as number)) || (a.i - b.i));
    else if (added && on.some((x) => x.o === added)) {
      const placed = on.filter((x) => x.o !== added).sort((a, b) => ((this.#look(a.o)?.order ?? 0) - (this.#look(b.o)?.order ?? 0)) || (a.i - b.i));
      // After the last one at least as large: in front of every larger one, behind any smaller one placed after them.
      let at = 0;
      placed.forEach((x, j) => { if (x.o.labeled >= added.labeled) at = j + 1; });
      placed.splice(at, 0, on.find((x) => x.o === added)!);
      on.splice(0, on.length, ...placed);
    } else on.sort((a, b) => (b.o.labeled - a.o.labeled) || (a.i - b.i));
    this.#quiet = true;
    try {
      on.forEach((x, k) => this.#core.setAppearance(x.o.seg.display, { order: k }, who));
    } finally {
      this.#quiet = false;
    }
  }

  /** A FILE'S STRUCTURES NAMED AS VERSION 1 NAMED THEM AT A LOAD (render/demos/load-panel.ts at the branch v1, :870-925):
   *  each by what the catalog knows it to be, by its file's label, FreeSurfer's table first when the model numbers as
   *  FreeSurfer does (three names live in both: Brainstem, Third and Fourth ventricle, which would otherwise be filed
   *  outside the brain), the terminologies loaded first of all; the catalog's name, else the file's label; its key kept for
   *  the tree, the colors and saving (critic 2026-11-22, piece 5b, finding 1). */
  #namedFromFile(s: SegmentationToOpen): SegmentationToOpen {
    const model = typeof s.kept.model === "string" ? s.kept.model : "";
    return {
      ...s,
      structures: s.structures.map((x) => {
        const label = typeof x.kept.fileLabel === "string" && x.kept.fileLabel ? x.kept.fileLabel : x.name;
        // The one naming, shared with the server's (shared/network-structures.ts; AI-AT-IMPORT-PLAN.md step 3).
        const known = nameFromFile(label, model, this.terms);
        return { ...x, name: known.name, kept: { ...x.kept, ...(known.key ? { structure: known.key } : {}) } };
      }),
    };
  }

  /** EACH STRUCTURE'S FINISH (step 6 piece 3b; version 1's finishOfSegment, render/livescene.ts at the branch v1): under the
   *  shading version in use, by the structure its name is (the terminologies known, as the tree reads them); seven numbers
   *  a structure for the core. */
  #finishes(names: readonly string[]): number[] {
    return names.flatMap((n) => finishNumbers(n ? finishFor(lookupStructure(n, undefined, this.terms)?.key) : undefined));
  }

  /** A TERMINOLOGY REGISTERED (New term…, Terminology…): its names may now mean another structure in every open
   *  segmentation, so every one's finishes are read again (version 1 read them at each drawing; critic 2026-11-22, piece
   *  3b-1a, finding 1). */
  registerTerms(src: Parameters<Terminologies["register"]>[0]): void {
    this.terms.register(src);
    for (const o of this.#open) this.#refreshFinishes(o);
  }

  #refreshFinishes(o: Held): void {
    const finishes = this.#finishes(o.seg.structures.map((x) => x.name));
    const r = this.#core.setAppearance(o.seg.display, { finishes }, who);
    if (!r.ok) console.warn(`Albula: the finishes of a segmentation not set: ${r.reason}`);
  }

  /** How one is shown now, as the core holds it. */
  #look(o: Held): SegmentationDisplayData | undefined {
    return this.#core.read<SegmentationDisplayData>(o.holds[1])?.data;
  }

  open(s: SegmentationToOpen): SegmentationOpened {
    if (s.fromFile) s = this.#namedFromFile(s);
    // The scan it lies on, read through a hold of this list's own for the moment of the check.
    const scan = this.#core.use<ScanData>(s.scan, who);
    if (!scan || scan.kind !== SCAN.name) {
      if (scan) this.#core.release(scan.hold);
      return { ok: false, why: "The scan it was drawn on is not open" };
    }
    const dims = [...scan.data.dims] as [number, number, number], ijkToRAS = [...scan.data.ijkToRAS];
    this.#core.release(scan.hold);
    const voxels = dims[0] * dims[1] * dims[2];
    if (!s.layers.length || s.layers.some((l) => l.length !== voxels)) return { ok: false, why: "Its labels do not fit the scan it was drawn on" };
    if (s.structures.length > MOST_STRUCTURES) return { ok: false, why: `It has ${s.structures.length} structures; Albula shows at most ${MOST_STRUCTURES} on one segmentation` };
    const values = s.structures.map((x) => x.value);
    if (values.some((v) => !Number.isInteger(v) || v < 1 || v > 255) || new Set(values).size !== values.length) return { ok: false, why: "Its file is damaged: a structure is numbered twice, or outside 1 to 255" };
    const display: SegmentationDisplayData = { ...displayOf(s), finishes: this.#finishes(s.structures.map((x) => x.name)) };
    // OFF IN THE CROSS SECTIONS (Ron, 2026-12-11: in Two Studies, "segmentations off in the cross sections"; 2026-12-12:
    // "Segmentations should be off in the 2d views by default, with the exception of lymph nodes and, later, the manually
    // segmented tumor"): one opened from its file alone, not a scene's, starts shown in 3D only, in every layout, unless it
    // is a lymph node network's (LNQ's, its model "lnq:…"). A scene's opens as saved. The page may still say no
    // (`slicesOffAtOpen`); a hand-drawn tumor joins the exception when the Segment Editor comes (step 8).
    if (s.fromFile && !isLymphNodes(s) && (this.slicesOffAtOpen?.() ?? true)) { display.visible3D = display.visible || display.visible3D ? 1 : 0; display.visible = 0; }
    const d = this.#core.add(SEGMENTATION_DISPLAY.name, display, who, {}, `${s.name} display`);
    if (!d.ok) {
      console.warn(`Albula: how a segmentation is shown not kept: ${d.reason}`);
      return { ok: false, why: "Albula could not keep it; open the scene again" };
    }
    // A LABEL MAP ANOTHER OPEN SEGMENTATION HOLDS IS COPIED: the core hands a released entry's memory on to the next one
    // (core.ts, spares), which would empty the other's labels (found by this module's test, 2026-11-21).
    const held = new Set<ArrayBufferLike>();
    for (const o of this.#open) for (const l of this.#core.read<SegmentationData>(o.holds[0])?.data.layers ?? []) held.add(l.buffer);
    const layers = s.layers.map((l) => held.has(l.buffer) ? l.slice() : l);
    const data: SegmentationData = { voxels: layers[0], layers, dims, ijkToRAS, scan: s.scan, structures: s.structures.map((x) => ({ value: x.value, name: x.name })) };
    const g = this.#core.add(SEGMENTATION.name, data, who, { dims, ijkToRAS, scan: s.scan, layers: layers.length, structures: data.structures, refs: { display: [d.id] } }, s.name);
    if (!g.ok) {
      this.#core.release(d.hold);
      console.warn(`Albula: a segmentation not kept: ${g.reason}`);
      return { ok: false, why: "Albula could not keep it; open the scene again" };
    }
    const seg: OpenSegmentation = {
      segmentation: g.id, display: d.id, scan: s.scan, database: s.database, series: s.series,
      structures: s.structures.map((x) => ({ value: x.value, name: x.name, kept: structuredClone(x.kept) })), kept: structuredClone(s.kept),
    };
    const entry: Held = { seg, holds: [g.hold, d.hold], labeled: countLabeled(layers[0]) };
    this.#open.push(entry);
    if (s.visible3D === undefined) this.#unsaid3D.set(g.id, display.visible3D);
    this.#reorder(s.scan, entry);
    // VERSION 1'S followAlbulaColors (logic/scheme-colors.ts at the branch v1, :77-89): opened from its file alone, written
    // by Albula, colored by a version of its scheme, and differing from the scheme in use: it takes the scheme in use. The
    // colors alone do not decide it (version 1's critic, 2026-10-20, finding 3: public tables match others' files too).
    if (s.fromFile && (s.kept.origin as { writtenBy?: unknown } | undefined)?.writtenBy === "SlicerAlbula") {
      const held = this.#open.find((x) => x.seg.segmentation === seg.segmentation);
      const segs = held ? this.#schemeSegments(held) : [];
      if (albulaVersionOf(segs) !== undefined && differsFromScheme(segs)) this.useAlbulaColors(seg.segmentation);
    }
    this.#changed();
    return { ok: true, open: seg };
  }

  restyle(segmentation: string, look: SegmentationLook): Result {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return { ok: false, reason: "That segmentation is not open." };
    const at = new Map(o.seg.structures.map((x, i) => [x.value, i]));
    if (look.structures.some((x) => !at.has(x.value) || (x.name !== undefined && x.name !== o.seg.structures[at.get(x.value)!].name))) {
      return { ok: false, reason: "Its structures are not the same." };
    }
    const h = this.#core.read<SegmentationDisplayData>(o.holds[1]);
    if (!h) return { ok: false, reason: "That segmentation is not open." };
    const cur = h.data, unit = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);
    const colors = [...cur.colors], shown = [...cur.structureVisible], opacity = [...cur.structureOpacity];
    // Each structure's own switches in the slices and in 3D (2026-12-13): none in the core is every one on.
    const in2D = cur.structureVisible2D ? [...cur.structureVisible2D] : shown.map(() => 1), in3D = cur.structureVisible3D ? [...cur.structureVisible3D] : shown.map(() => 1);
    for (const x of look.structures) {
      const i = at.get(x.value)!;
      if (x.color) for (let c = 0; c < 3; c++) colors[3 * i + c] = unit(x.color[c]);
      if (x.visible !== undefined) shown[i] = x.visible ? 1 : 0;
      if (x.visible2D !== undefined) in2D[i] = x.visible2D ? 1 : 0;
      if (x.visible3D !== undefined) in3D[i] = x.visible3D ? 1 : 0;
      if (x.opacity !== undefined) opacity[i] = unit(x.opacity);
      // What a scene keeps of a structure REPLACES what an earlier opening kept, the file's own fields staying (critic
      // 2026-11-22, piece 5 plan, finding 4: another version opened kept the later version's New term keys).
      if (x.kept) o.seg.structures[i].kept = { ...fileFields(o.seg.structures[i].kept), ...structuredClone(x.kept) };
    }
    const visible = look.visible === undefined ? cur.visible : look.visible ? 1 : 0;
    // No 3D switch given: 3D follows the slices' switch when it was off, else stays (version 1, scene-restore.ts section 4).
    // Only when the slices' switch is given (2026-12-21: a structure's color or eye changed on one shown in the slices only
    // turned its 3D on).
    const visible3D = look.visible3D !== undefined ? (look.visible3D ? 1 : 0) : look.visible !== undefined && cur.visible3D === 0 ? visible : cur.visible3D;
    // A scene's folded groups come back with it (version 1, scene-restore.ts: "mergedGroups IS PART OF THE PICTURE").
    // A scene's whole kept fields given: its folded groups, or none (critic 2026-11-22, piece 5a, finding 5: another
    // version without groups kept the earlier groups' colors).
    const folds = look.kept ? { foldColors: foldColorsOf(o.seg.structures.map((x) => x.value), look.kept.mergedGroups) } : {};
    // The structures' own switches written once one is off, or the core already holds them (then all on again too).
    const own = {
      ...(cur.structureVisible2D || in2D.some((v) => v === 0) ? { structureVisible2D: in2D } : {}),
      ...(cur.structureVisible3D || in3D.some((v) => v === 0) ? { structureVisible3D: in3D } : {}),
    };
    this.#quiet = true;
    let r: Result;
    try {
      r = this.#core.setAppearance(o.seg.display, { visible, visible3D, opacity: look.opacity === undefined ? cur.opacity : unit(look.opacity), colors, structureVisible: shown, structureOpacity: opacity, ...own, ...folds }, who);
    } finally {
      this.#quiet = false;
    }
    if (!r.ok) return r;
    // Its name, when the scene gives one (critic 2026-11-22, piece 5a, finding 2: Discard left the renamed name).
    if (look.name !== undefined && look.name.trim() && look.name.trim() !== this.#core.nameOf(segmentation)) {
      const n = this.#core.rename(segmentation, look.name.trim(), who);
      if (!n.ok) return n;
    }
    // What a scene keeps of the whole replaces what an earlier opening kept (the same finding: its folded groups and order).
    if (look.kept) o.seg.kept = structuredClone(look.kept);
    if (look.visible3D !== undefined) this.#unsaid3D.delete(segmentation);
    if (look.visible !== undefined || look.visible3D !== undefined) this.#shownByOthers(o);
    if (look.kept && "zOrder" in look.kept) this.#reorder(o.seg.scan);
    this.#changed();
    return r;
  }

  databaseRenamed(from: string, to: string): void {
    let any = false;
    for (const o of this.#open) if (o.seg.database === from) { o.seg.database = to; any = true; }
    if (any) this.#changed();
  }

  list(): OpenSegmentation[] {
    return this.#open.map((o) => o.seg);
  }

  /** A SEGMENTATION IN TIME (step 7 piece 4; the core's reader): is it drawn now (no member of a series' companion, or the
   *  member for the frame shown), and the member shown of its companion (itself when it is no member). */
  shownNow(segmentation: string): boolean { return memberShown(this.#core, segmentation); }
  shownMemberOf(segmentation: string): string { return shownMember(this.#core, segmentation); }
  /** Told when which member is shown may have changed: a step of a series, a segmentation joining or leaving one. */
  onShownChange(fn: () => void): () => void {
    const a = this.#core.watchAppearance((id) => { if (this.#core.listOf(SERIES_PLAYER.name).some((e) => e.id === id)) fn(); });
    const b = this.#core.onChanged((_id, kind) => { if (kind === SERIES_INFO.name) fn(); });
    return () => { a(); b(); };
  }

  /** THE ORDER THEY ARE DRAWN IN, BACK TO FRONT (version 1's drawOrder, render/livescene.ts at the branch v1): grouped by
   *  the series they lie on (a scan alone is a series of one; step 7 piece 7), in the order the scans first came; within it
   *  by each one's place in the core (#reorder sets
   *  it when one opens: the scene's own order, else the larger behind; a drag in the Scenes list changes it). */
  inDrawOrder(): OpenSegmentation[] {
    const groups = new Map<string, { o: Held; i: number; at: number }[]>();
    // A SEGMENTATION IN TIME (step 7 piece 4): of a companion's members only the one for the frame shown is drawn (the core's
    // reader, core/series-info.ts memberShown).
    // A series' frames are one scan here (#reorder): a segmentation on one phase and the members for the frame shown together.
    const groupOf = (scan: string) => seriesOf(this.#core, scan)?.id ?? scan;
    this.#open.forEach((o, i) => memberShown(this.#core, o.seg.segmentation) && groups.set(groupOf(o.seg.scan), [...groups.get(groupOf(o.seg.scan)) ?? [], { o, i, at: this.#look(o)?.order ?? 0 }]));
    // Each scan's in its place in the core (#reorder; a drag in the Scenes list), equal places in the order they were opened.
    return [...groups.values()].flatMap((g) => g.sort((a, b) => (a.at - b.at) || (a.i - b.i)).map((x) => x.o.seg));
  }

  /** WHAT THE DATA PROBE SAYS OF THE SEGMENTATIONS AT A POINT (step 6 piece 2; version 1's render/demos/probe-box.ts and
   *  probeAtRas, render/moduleserver/live-views.ts at the branch v1): for each segmentation shown in the slices, the
   *  structure under the pointer (on a solid structure in 3D, each the solid look drew), with its color, its voxel and its number; a structure switched off reads as nothing
   *  there (Ron, version 1: "the probe should show me what is visible. Period"). What is not there is one line: "no
   *  structure here" (or "no other structure here"), with how many segmentations were looked at. Where structures overlap,
   *  each is named (version 1 read the first label map only; none of the saved segmentations overlaps). */
  probeRows(ras: Vec3, drawn?: readonly string[]): ProbeModuleRow[] {
    const hits: ProbeModuleRow[] = [];
    let looked = 0, missed = 0;
    for (const o of this.#open) {
      const [gh, dh] = o.holds;
      const g = this.#core.read<SegmentationData>(gh), d = this.#core.read<SegmentationDisplayData>(dh);
      // On a solid structure in 3D: only the segmentations the solid look drew there, each structure shown and not fully
      // see-through (step 6 piece 3a; version 1's 3D probe asked only what the 3D view draws). Elsewhere, on a slice in 2D
      // or in 3D, what the slices draw (critic 2026-11-22, piece 3a pick, findings 5 and 6).
      if (!g || !d || (drawn ? !drawn.includes(o.seg.segmentation) : d.data.visible !== 1)) continue;
      // A member of a companion not for the frame shown is not drawn, so not named (step 7 piece 4).
      if (!memberShown(this.#core, o.seg.segmentation)) continue;
      // Only a segmentation whose grid reaches the point is looked at there (version 1 read none outside its grid).
      const ijk = voxelAt(g.data.ijkToRAS, g.data.dims, ras);
      if (!ijk) continue;
      looked++;
      const found: ProbeModuleRow[] = [];
      {
        const at = (ijk[2] * g.data.dims[1] + ijk[1]) * g.data.dims[0] + ijk[0];
        for (const map of g.data.layers.length ? g.data.layers : [g.data.voxels]) {
          const v = map[at];
          if (!v) continue;
          const i = g.data.structures.findIndex((x) => x.value === v);
          // Its own switch where the pointer is: in 3D on a solid structure, else in the slices (2026-12-13).
          const own = drawn ? (d.data.structureVisible3D?.[i] ?? 1) : (d.data.structureVisible2D?.[i] ?? 1);
          if (i < 0 || d.data.structureVisible[i] !== 1 || own !== 1 || (drawn && !((d.data.structureOpacity[i] ?? 1) > 0))) continue;
          // ITS VOLUME (Ron, 2026-12-12: "if the probe hits a segmented structure, give the volume"; structure-volume.ts):
          // the whole structure's, and the piece under the pointer when it is in several.
          const volume = volumeSaid(g.data.layers.length ? g.data.layers : [g.data.voxels], g.data.dims, g.data.ijkToRAS, at, v);
          found.push({
            color: [d.data.colors[3 * i], d.data.colors[3 * i + 1], d.data.colors[3 * i + 2]],
            text: volume ? `${g.data.structures[i].name} · ${volume}` : g.data.structures[i].name, ijk,
            source: `${this.#core.nameOf(g.hold.id) ?? "a segmentation"} · label ${v}`,
          });
        }
      }
      if (found.length) hits.push(...found);
      else missed++;
    }
    if (!looked) return [];
    if (missed) hits.push({ text: hits.length ? "no other structure here" : "no structure here", source: `${missed} segmentation${missed === 1 ? "" : "s"} looked at`, none: true });
    return hits;
  }

  /** How one is shown now (for the panel's eyes and see-through buttons), or nothing when it is not open. */
  lookOf(segmentation: string): SegmentationDisplayData | undefined {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    return o ? this.#look(o) : undefined;
  }

  /** What 3D was before the panel's eye hid a segmentation, by segmentation (version 1's visible3DBeforeHide). */
  #was3D = new Map<string, number>();
  /** Opened from a scene that did not say whether it is shown in 3D, with the 3D it was given then (as in the slices):
   *  while 3D is still that, the panel's eye shows it in 3D (version 1's `visible3D ?? true`; critic 2026-11-21, piece 4a,
   *  finding 4: one saved with 3D off stays off). */
  #unsaid3D = new Map<string, number>();
  /** Hidden by the panel's eye while shown in 3D only: shown again so. */
  #only3D = new Set<string>();

  /** WHAT THE PANEL'S EYE REMEMBERS of one (its 3D before it hid it; a scene's unsaid 3D), taken and put back by Merge's
   *  review, whose switches would otherwise forget it (the critic of Merge, 2026-11-26, finding 3). */
  eyeMemory(segmentation: string): { was3D?: number; unsaid3D?: number; only3D?: boolean } {
    return { was3D: this.#was3D.get(segmentation), unsaid3D: this.#unsaid3D.get(segmentation), only3D: this.#only3D.has(segmentation) };
  }
  putEyeMemory(segmentation: string, m: { was3D?: number; unsaid3D?: number; only3D?: boolean }): void {
    if (!this.#open.some((x) => x.seg.segmentation === segmentation)) return;
    if (m.only3D) this.#only3D.add(segmentation); else this.#only3D.delete(segmentation);
    if (m.was3D === undefined) this.#was3D.delete(segmentation); else this.#was3D.set(segmentation, m.was3D);
    if (m.unsaid3D === undefined) this.#unsaid3D.delete(segmentation); else this.#unsaid3D.set(segmentation, m.unsaid3D);
  }

  /** THE MEMBERS OF ITS SEGMENTATION IN TIME, itself among them (alone when it is in none): the eye's memory is the
   *  family's, whichever member is on screen at each click (TRACKING-LIST 53: hidden on one phase, the heart stepped, shown
   *  again, and 3D stayed off). */
  #family(segmentation: string): string[] { return [segmentation, ...this.companionsOf(segmentation)]; }

  /** WHERE A HIDDEN ONE COMES BACK when an eye shows it: where it was when an eye hid it. With no eye's memory of it (a scene
   *  saved it hidden, or its last view was switched off on its own): as one opened from its file is shown, in 3D, and in the
   *  slices too for lymph nodes (Ron, 2026-12-12: "Segmentations should be off in the 2d views by default, with the exception
   *  of lymph nodes"; the setting of that rule is asked). A scene that does not say its 3D: in both (version 1's `visible3D ??
   *  true`). Changed 2026-12-21: it came back in the slices alone, and Ron, switching on a coronary result saved hidden, saw
   *  an open eye and nothing in 3D: "something is rotten". */
  #comesBack(segmentation: string): { visible: boolean; visible3D: boolean } {
    const family = this.#family(segmentation);
    if (family.some((m) => this.#only3D.has(m))) return { visible: false, visible3D: true };
    const holder = family.find((m) => this.#was3D.has(m));
    if (holder !== undefined) return { visible: true, visible3D: this.#was3D.get(holder) === 1 };
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    const slices = family.some((m) => this.#unsaid3D.has(m)) || !(this.slicesOffAtOpen?.() ?? true) || (!!o && isLymphNodes(o.seg));
    return { visible: slices, visible3D: true };
  }
  /** SHOWN BY ANYTHING BUT THE EYE (the Scenes list's 2D and 3D, a scene opened over it, ⋯): what the eye remembered is over
   *  (the critic of 2026-12-21, finding 4: one last seen in 3D came back in the slices only). */
  #shownByOthers(o: Held): void {
    const d = this.#look(o);
    if (!d || (d.visible === 0 && d.visible3D === 0)) return;
    for (const m of this.#family(o.seg.segmentation)) { this.#was3D.delete(m); this.#only3D.delete(m); }
  }
  #forget(segmentation: string): void {
    for (const m of this.#family(segmentation)) { this.#was3D.delete(m); this.#unsaid3D.delete(m); this.#only3D.delete(m); }
  }

  /** THE PANEL'S EYE ON A SEGMENTATION (version 1, render/demos/segmentations-panel.ts at the branch v1): it covers the
   *  slices and 3D. Hiding takes 3D down with it and remembers whether 3D was on; showing puts 3D back as it was, so one
   *  shown in the slices only stays so (Ron, 2026-09-21: "I had turned off the first segmentation in the list and it worked
   *  on the slices but not in the 3d view"). A CLICK THAT SHOWS ALWAYS SHOWS SOMETHING (2026-12-21): with every structure's
   *  eye closed (Show › Nothing, All structures), they open. */
  setShown(segmentation: string, shown: boolean): Result {
    const look = this.lookOf(segmentation), st = this.stateOf(segmentation);
    if (!look || !st) return { ok: false, reason: "That segmentation is not open." };
    const hidden = look.visible === 0 && look.visible3D === 0;
    if (!shown) {
      if (hidden) return this.restyle(segmentation, { structures: [], visible: false, visible3D: false });   // already: what it remembers stays
      const only3D = look.visible === 0, was3D = this.#unsaid3D.get(segmentation) === look.visible3D ? 1 : look.visible3D;
      this.#forget(segmentation);
      // Shown in 3D only (as one opened in Two Studies starts): remembered, so the eye shows it again as it was, not in
      // the slices too (the UI critic of 2026-12-11, finding 1).
      for (const m of this.#family(segmentation)) { this.#was3D.set(m, was3D); if (only3D) this.#only3D.add(m); }
      return this.restyle(segmentation, { structures: [], visible: false, visible3D: false });
    }
    const at = hidden ? this.#comesBack(segmentation) : { visible: st.visible, visible3D: st.visible3D };
    const there = { ...st, ...at };
    if (!anyDrawnIn(there, "2D") && !anyDrawnIn(there, "3D")) return this.showStructures(segmentation, st.structures.map((x) => x.value));
    this.#forget(segmentation);
    return this.restyle(segmentation, { structures: [], ...at });
  }

  /** STRUCTURES SHOWN BY THE EYE OF ALL STRUCTURES (2026-12-21): a segmentation hidden comes back with them alone, where it
   *  was (slices-and-3d.ts eyeShows). */
  showStructures(segmentation: string, values: readonly number[]): Result {
    const st = this.stateOf(segmentation);
    if (!st) return { ok: false, reason: "That segmentation is not open." };
    const look = eyeShows(st, values, this.#comesBack(segmentation));
    if (!st.visible && !st.visible3D) this.#forget(segmentation);
    return this.restyle(segmentation, look);
  }

  /** The frame a member of a segmentation in time was made on ("250 ms"), for a list of every frame's (Merge). */
  frameOf(segmentation: string): string | undefined {
    const m = memberOf(this.#core, segmentation);
    return m ? `${m.index}${m.series.indexUnit ? ` ${m.series.indexUnit}` : ""}` : undefined;
  }

  /** A SEGMENTATION IN TIME, for its one row in the panel (2026-12-21; Ron: "let's do a"): its members open now, how many
   *  frames its series has, and the frame whose own is drawn ("213 ms"); nothing for one in no series. */
  inTime(segmentation: string): { members: string[]; frames: number; shown: string } | undefined {
    const m = memberOf(this.#core, shownMember(this.#core, segmentation));
    if (!m) return undefined;
    const open = new Set(this.#open.map((x) => x.seg.segmentation));
    return {
      members: m.series.companions[m.k].members.map((x) => x.segmentation).filter((x) => open.has(x)),
      frames: m.series.frames.length, shown: `${m.index}${m.series.indexUnit ? ` ${m.series.indexUnit}` : ""}`,
    };
  }

  /** FOLDED AS ANOTHER IS (version 11, 2026-11-27; the Sequences module's, one grouping on every frame). The tree is the
   *  Segmentations panel's, so the panel does it (`foldLikeWith`); without the panel, nothing. */
  foldLike(segmentation: string, like: string): void {
    if (segmentation === like || !this.#open.some((x) => x.seg.segmentation === segmentation) || !this.#open.some((x) => x.seg.segmentation === like)) return;
    this.#foldLike?.(segmentation, like);
  }
  #foldLike?: (segmentation: string, like: string) => void;
  /** The panel's folding of one as another is folded (registered by the panel, which holds the trees). */
  foldLikeWith(f: (segmentation: string, like: string) => void): void { this.#foldLike = f; }

  /** THE FOLDED GROUPS of one segmentation, each drawn in one color (version 1's publishMerges): kept with it as version 1's
   *  mergedGroups for saving, and put in the core. The same groups again change nothing. */
  setFolds(segmentation: string, groups: FoldedGroup[]): Result {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return { ok: false, reason: "That segmentation is not open." };
    if (JSON.stringify(groups) === JSON.stringify(o.seg.kept.mergedGroups ?? [])) return { ok: true, id: segmentation, version: 1 };
    // No group folded: no list (version 1 read an empty one as none; critic 2026-11-22, piece 5 plan, finding 11).
    const { mergedGroups: _drop, ...rest } = o.seg.kept;
    o.seg.kept = groups.length ? { ...rest, mergedGroups: structuredClone(groups) } : rest;
    // Not drawn while Merge's review has them off (drawFolds); drawn when it puts them back.
    if (this.#foldsOff.has(segmentation)) { this.#changed(); return { ok: true, id: segmentation, version: 1 }; }
    return this.#core.setAppearance(o.seg.display, { foldColors: foldColorsOf(o.seg.structures.map((x) => x.value), groups) }, who);
  }

  /** THE OTHER MEMBERS OF ITS SEGMENTATION IN TIME (the core's information about the series, core/series-info.ts), open
   *  here: one grouping on every frame (Ron, 2026-11-27), so the panel folds them with it. None for one not in a series. */
  companionsOf(segmentation: string): string[] {
    const m = memberOf(this.#core, segmentation);
    if (!m) return [];
    const open = new Set(this.#open.map((x) => x.seg.segmentation));
    return m.series.companions[m.k].members.map((x) => x.segmentation).filter((x) => x !== segmentation && open.has(x));
  }

  /** ITS FOLDED GROUPS DRAWN IN THEIR ONE COLOR, OR EACH STRUCTURE IN ITS OWN (Merge's review, step 6 piece 6: the pair in the
   *  review's colors, which a folded group's color would cover; version 1's review predates the folding). The folding itself
   *  is not changed, so the panel's tree stays as it is; `true` draws the groups again. */
  drawFolds(segmentation: string, on: boolean): Result {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return { ok: false, reason: "That segmentation is not open." };
    if (on) this.#foldsOff.delete(segmentation); else this.#foldsOff.add(segmentation);
    return this.#core.setAppearance(o.seg.display, { foldColors: foldColorsOf(o.seg.structures.map((x) => x.value), on ? o.seg.kept.mergedGroups : undefined) }, who);
  }

  /** Those whose folded groups are not drawn now (Merge's review: drawFolds off), so their groups are not drawn again
   *  meanwhile, and the panel does not take the review's colors into them (the critic of 2026-11-27, frame grouping, 2). */
  #foldsOff = new Set<string>();
  /** Whether its folded groups are drawn now (not during Merge's review). */
  foldsDrawn(segmentation: string): boolean { return !this.#foldsOff.has(segmentation); }

  /** Gives one another name (the panel's and the Scenes list's renaming; the core holds the name). */
  rename(segmentation: string, name: string): Result {
    const t = name.trim();
    if (!this.#open.some((o) => o.seg.segmentation === segmentation)) return { ok: false, reason: "That segmentation is not open." };
    if (!t) return { ok: false, reason: "A name cannot be empty." };
    // EVERY FRAME'S OF ONE IN TIME (2026-12-21): one name in the lists, whichever frame is on screen.
    // The member on screen renamed alone, its row's name changed back and forth as the heart played (the critic of the
    // one-row mockup, finding 6). The first refusal is given back.
    let r = this.#core.rename(segmentation, t, who);
    for (const m of this.companionsOf(segmentation)) if (r.ok) r = this.#core.rename(m, t, who);
    return r;
  }

  /** One segmentation's structures as the color scheme reads them: the structure each is (a scene's `structure`, else its
   *  file's label, else its name) and its color now, 0 to 1. */
  #schemeSegments(o: Held): SchemeSegment[] {
    const look = this.#look(o);
    return o.seg.structures.map((x, i) => ({
      labelValue: x.value, name: x.name, color: look ? [look.colors[3 * i], look.colors[3 * i + 1], look.colors[3 * i + 2]] : [0, 0, 0],
      ...(typeof x.kept.structure === "string" && x.kept.structure ? { structure: x.kept.structure } : {}),
      ...(typeof x.kept.fileLabel === "string" && x.kept.fileLabel ? { fileLabel: x.kept.fileLabel } : {}),
    }));
  }

  /** THE SEGMENTATIONS DRAWN IN OTHER COLORS THAN ALBULA'S (version 1's segmentationsOffScheme, logic/scheme-colors.ts at the
   *  branch v1; Ron, 2026-09-25: what arrives keeps its colors, nobody is asked; bringing it to the scheme is a click): each
   *  with how many of its structures differ, to the eye, from the color scheme's. */
  offScheme(): { segmentation: string; name: string; differ: number }[] {
    const out: { segmentation: string; name: string; differ: number }[] = [];
    for (const o of this.#open) {
      const segs = this.#schemeSegments(o), want = schemeColors(segs, this.terms, this.namedIn(o.seg.segmentation));
      const differ = segs.reduce((n, x, i) => n + (want[i] && deltaE(to255(x.color), to255(want[i]!)) >= SAME ? 1 : 0), 0);
      if (differ) out.push({ segmentation: o.seg.segmentation, name: this.#core.nameOf(o.seg.segmentation) ?? "", differ });
    }
    return out;
  }

  /** "USE ALBULA'S COLORS" (version 1's useCurrentColors): the scheme's color for every structure it knows, the others
   *  unchanged; the segmentation then says it follows the scheme in use (`colorScheme`, kept for saving). Gives back how
   *  many structures changed. */
  useAlbulaColors(segmentation: string, undoable = false): number {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return 0;
    const segs = this.#schemeSegments(o);
    // The one coloring, shared with the server's (shared/network-structures.ts; AI-AT-IMPORT-PLAN.md step 3).
    const structures = albulaColorChanges(segs, this.terms, this.namedIn(o.seg.segmentation));
    // Kept for its undo, when the person asked (`undoable`), not when an opening brings Albula's own file to the scheme.
    if (undoable && structures.length) {
      const before = new Map(segs.map((x) => [x.labelValue, x.color]));
      this.#colorUndo.set(segmentation, { changed: structures.map((x) => ({ value: x.value, before: [...before.get(x.value)!] as [number, number, number], applied: [...x.color] as [number, number, number] })), colorScheme: o.seg.kept.colorScheme });
    }
    o.seg.kept = { ...o.seg.kept, colorScheme: paletteVersion() };
    if (structures.length) this.restyle(segmentation, { structures });
    else this.#changed();
    return structures.length;
  }

  /** USE ALBULA'S COLORS, UNDONE (Ron, 2026-11-24, 08:40: "Apply default colors is an option and should go to the
   *  segmentations module with an undo ability"). What the last Use changed, kept here with the segmentation it was taken
   *  on: for each structure, the color before and the color applied, and the scheme mark as it was. Forgotten when the
   *  segmentation closes. Only a structure still in the color Use gave it is put back: one recolored since (by hand, by
   *  another version of the scene opening) is left alone (the critic of 2026-11-24, finding 5). Until Undo comes through
   *  the core for every change (ROADMAP), this is the one undo here. */
  #colorUndo = new Map<string, { changed: { value: number; before: [number, number, number]; applied: [number, number, number] }[]; colorScheme: unknown }>();
  #same = (a: readonly number[], b: readonly number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);

  /** How many structures an undo of Use Albula's colors would put back now (0: nothing to undo). */
  colorsToPutBack(): number {
    let n = 0;
    for (const [id, u] of this.#colorUndo) {
      const st = this.stateOf(id);
      if (!st) continue;
      const now = new Map(st.structures.map((x) => [x.value, x.color]));
      n += u.changed.filter((c) => { const cur = now.get(c.value); return !!cur && this.#same(cur, c.applied); }).length;
    }
    return n;
  }

  /** Use Albula's colors undone, for every segmentation the last Use changed. How many structures were put back. */
  putColorsBack(): number {
    let n = 0;
    for (const [id, u] of [...this.#colorUndo]) {
      this.#colorUndo.delete(id);
      const o = this.#open.find((x) => x.seg.segmentation === id), st = this.stateOf(id);
      if (!o || !st) continue;
      const now = new Map(st.structures.map((x) => [x.value, x.color]));
      const structures = u.changed.filter((c) => { const cur = now.get(c.value); return !!cur && this.#same(cur, c.applied); }).map((c) => ({ value: c.value, color: c.before }));
      if (!structures.length) continue;
      const kept = { ...o.seg.kept };
      if (u.colorScheme === undefined) delete kept.colorScheme; else kept.colorScheme = u.colorScheme;
      o.seg.kept = kept;
      this.restyle(id, { structures });
      n += structures.length;
    }
    if (!n) this.#changed();
    return n;
  }

  /** THE TERMINOLOGIES LOADED (version 1's registry, held here: shared/anatomy/terminology.ts): a scene's, and the person's
   *  own made with New term…; consulted, with a segmentation's own (`terminology`, its Named in), before the built-in tables. */
  readonly terms = new Terminologies();

  /** The terminology a segmentation's names are read in (version 1's `terminology` on the segmentation, its Named in), or
   *  none: the built-in tables. */
  namedIn(segmentation: string): string | undefined {
    const t = this.#open.find((x) => x.seg.segmentation === segmentation)?.seg.kept.terminology;
    return typeof t === "string" && t ? t : undefined;
  }

  /** Reads a segmentation's names in another terminology (one of `terms`), or in the built-in tables (none). */
  setNamedIn(segmentation: string, terminology: string | undefined): Result {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return { ok: false, reason: "That segmentation is not open." };
    if (terminology !== undefined && !this.terms.get(terminology)) return { ok: false, reason: "That terminology is not loaded." };
    // Every frame's of one in time (2026-12-21: one row stands for all of them).
    for (const x of this.#open.filter((y) => this.#family(segmentation).includes(y.seg.segmentation))) {
      const { terminology: _drop, ...rest } = x.seg.kept;
      x.seg.kept = terminology === undefined ? rest : { ...rest, terminology };
    }
    this.#changed();
    return { ok: true, id: segmentation, version: 1 };
  }

  /** NEW TERM… NAMES STRUCTURES (version 1's New term, render/demos/segmentations-panel.ts at the branch v1): the structures
   *  given take the term's name, its color and the structure it is (its key, kept for the tree and for saving). The names
   *  are the core's (a new version of the segmentation, its labels the same); the color its display's. */
  nameStructures(segmentation: string, values: number[], term: { name: string; color: [number, number, number]; structure: string }): Result {
    // EVERY FRAME'S OF ONE IN TIME, by the structures' names (2026-12-21; the critic, finding 5: named on one frame alone, the
    // step's hand-over, which goes by name, no longer reached it).
    const names = new Set(this.#open.find((x) => x.seg.segmentation === segmentation)?.seg.structures.filter((x) => values.includes(x.value)).map((x) => x.name));
    const others = this.companionsOf(segmentation).map((m) => ({ m, values: this.#open.find((x) => x.seg.segmentation === m)!.seg.structures.filter((x) => names.has(x.name)).map((x) => x.value) }));
    const r = this.#nameOne(segmentation, values, term);
    if (r.ok) for (const x of others) if (x.values.length) this.#nameOne(x.m, x.values, term);
    return r;
  }
  #nameOne(segmentation: string, values: number[], term: { name: string; color: [number, number, number]; structure: string }): Result {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return { ok: false, reason: "That segmentation is not open." };
    const want = new Set(values);
    if (!values.length || values.some((v) => !o.seg.structures.some((x) => x.value === v))) return { ok: false, reason: "Its structures are not the same." };
    const g = this.#core.read<SegmentationData>(o.holds[0]);
    if (!g) return { ok: false, reason: "That segmentation is not open." };
    const structures = g.data.structures.map((x) => (want.has(x.value) ? { value: x.value, name: term.name } : { ...x }));
    const r = this.#core.change(o.seg.segmentation, { ...g.data, structures }, who, { structures });
    if (!r.ok) return r;
    for (const x of o.seg.structures) if (want.has(x.value)) { x.name = term.name; x.kept = { ...x.kept, structure: term.structure }; }
    this.#refreshFinishes(o); // a new name may be another tissue
    return this.restyle(segmentation, { structures: values.map((value) => ({ value, color: term.color })) });
  }

  nameOf(segmentation: string): string | undefined {
    return this.#open.some((o) => o.seg.segmentation === segmentation) ? this.#core.nameOf(segmentation) : undefined;
  }

  /** DRAWN IN FRONT OF THE OTHERS ON ITS SCAN, every frame of its series (Merge's review's "claimed by both", step 6 piece 6: version 1 gave it zOrder
   *  1000, over the pair's two colors; the module's own order, more labeled voxels behind, does not put it there when the
   *  pair's voxels are nearly all shared). */
  drawInFront(segmentation: string): Result {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return { ok: false, reason: "That segmentation is not open." };
    const frames = new Set(framesWith(this.#core, o.seg.scan));
    return this.setOrder(segmentation, Math.max(-1, ...this.#open.filter((x) => x !== o && frames.has(x.seg.scan)).map((x) => this.#look(x)?.order ?? 0)) + 1);
  }

  /** Its place in the drawing order (0 at the back), as the core holds it. */
  orderOf(segmentation: string): number | undefined {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    return o ? this.#look(o)?.order : undefined;
  }

  /** Its place in the drawing order set (Merge's review puts back the places a temporary one's opening renumbered). */
  setOrder(segmentation: string, order: number): Result {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return { ok: false, reason: "That segmentation is not open." };
    if (this.#look(o)?.order === order) return { ok: true, id: segmentation, version: 1 };
    this.#quiet = true;
    let r: Result;
    try { r = this.#core.setAppearance(o.seg.display, { order }, who); } finally { this.#quiet = false; }
    if (r.ok) this.#changed();
    return r;
  }

  /** ITS LABEL MAPS AS THE CORE HOLDS THEM, read and never changed (Merge, step 6 piece 6: "Never changed in place: Merge
   *  makes a new one", kinds.ts), with its grid. */
  labelsOf(segmentation: string): { layers: readonly Uint8Array[]; dims: [number, number, number]; ijkToRAS: number[] } | undefined {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    const g = o && this.#core.read<SegmentationData>(o.holds[0]);
    if (!o || !g) return undefined;
    return { layers: g.data.layers, dims: [...g.data.dims] as [number, number, number], ijkToRAS: [...g.data.ijkToRAS] };
  }

  /** Closes one: whoever shows it lets go first, then this list; the core frees it when nobody holds it. */
  close(segmentation: string, removed = false): Result {
    const i = this.#open.findIndex((o) => o.seg.segmentation === segmentation);
    if (i < 0) return { ok: false, reason: "That segmentation is not open." };
    this.#colorUndo.delete(segmentation);
    if (removed) { const s = this.#open[i].seg; this.#removed.push({ database: s.database, series: s.series }); }
    for (const fn of [...this.#closing]) fn(segmentation);
    this.#was3D.delete(segmentation);
    this.#unsaid3D.delete(segmentation);
    const [gone] = this.#open.splice(i, 1);
    for (const h of gone.holds) this.#core.release(h);
    this.#changed();
    return { ok: true, id: segmentation, version: 1 };
  }

  closeAll(segmentations = this.list().map((s) => s.segmentation), removed = false): void {
    for (const s of segmentations) this.close(s, removed);
  }

  /** THE SEGMENTATIONS THE PERSON TOOK OUT (Remove from scene, or their scan removed), by where they came from, since Load /
   *  Save last forgot them (step 6 piece 5a): a save leaves them out of the scene, as version 1 did. */
  #removed: { database: string; series: string }[] = [];
  removed(): { database: string; series: string }[] { return this.#removed.map((x) => ({ ...x })); }
  forgetRemoved(): void { this.#removed = []; }

  /** HOW ONE IS SHOWN NOW, as a scene keeps it (step 6 piece 5a): its name; its switches, opacity and place in the drawing
   *  order; each structure's name, own color (not a folded group's), visibility, opacity and what is kept of it; what is
   *  kept of the whole. Plain data, copies. */
  stateOf(segmentation: string): SegmentationState | undefined {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    const d = o && this.#look(o);
    if (!o || !d) return undefined;
    return {
      name: this.#core.nameOf(segmentation) ?? "", visible: d.visible === 1, visible3D: d.visible3D === 1, opacity: d.opacity, order: d.order ?? 0,
      structures: o.seg.structures.map((x, i) => ({
        value: x.value, name: x.name, color: [d.colors[3 * i], d.colors[3 * i + 1], d.colors[3 * i + 2]] as [number, number, number],
        visible: d.structureVisible[i] === 1, opacity: d.structureOpacity[i], kept: structuredClone(x.kept),
        // Said only when off (2026-12-13): a structure shown in both reads as every state said before.
        ...((d.structureVisible2D?.[i] ?? 1) === 0 ? { visible2D: false } : {}), ...((d.structureVisible3D?.[i] ?? 1) === 0 ? { visible3D: false } : {}),
      })),
      kept: structuredClone(o.seg.kept),
    };
  }

  /** THOSE NOT SAVED IN A DATABASE (version 9): opened with no series (an AI result), in the order they were opened. */
  unsaved(): OpenSegmentation[] {
    // Merge's review's "claimed by both" (`origin.review`, version 1's) is Merge's to close, never work to save (piece 6).
    return this.#open.filter((o) => !o.seg.series && (o.seg.kept.origin as { review?: unknown } | undefined)?.review !== true).map((o) => o.seg);
  }

  /** ONE AS A SAVE WRITES IT (version 9; version 1's save of a segmentation, render/demos/slicer-app.ts at the branch v1,
   *  :352-392): its label map (a copy: the core may hand the memory of one closed meanwhile to another), each structure
   *  with its own color and its codes (the catalog's by its key, else by its name, in its Named in terminology; else its
   *  file's; else none, and the writer's generic code), the network's own name for each (`networkName`) when a network
   *  made it, the name in the core, and what the opening kept of what made it (`origin`: the network as `task`, its type, the
   *  run's record). One label map only: overlapping structures are written as separate frames
   *  (the binary form), which is not built yet. */
  toSave(segmentation: string): { ok: true; save: SegmentationForSave } | { ok: false; why: string } {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    const g = o && this.#core.read<SegmentationData>(o.holds[0]), d = o && this.#look(o);
    if (!o || !g || !d) return { ok: false, why: "That segmentation is not open." };
    if (g.data.layers.length > 1) return { ok: false, why: "Some of its structures overlap; a segmentation with overlapping structures cannot be saved yet." };
    const origin = (o.seg.kept.origin && typeof o.seg.kept.origin === "object" ? o.seg.kept.origin : {}) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
    const run = origin.run && typeof origin.run === "object" && !Array.isArray(origin.run) ? structuredClone(origin.run as Record<string, unknown>) : undefined;
    const task = text(origin.task);
    const context = this.namedIn(segmentation);
    const type = ["AUTOMATIC", "SEMIAUTOMATIC", "MANUAL"].includes(origin.algorithmType as string) ? origin.algorithmType as SegmentationForSave["algorithmType"] : undefined;
    // The one coding, shared with the server's (shared/network-structures.ts; AI-AT-IMPORT-PLAN.md step 3).
    const structures = o.seg.structures.map((x, i) => structureForSave({ value: x.value, name: x.name, color: [d.colors[3 * i], d.colors[3 * i + 1], d.colors[3 * i + 2]], kept: x.kept }, context, this.terms));
    const tables = codeTablesOf(task ?? text(run?.task));
    return {
      ok: true,
      save: {
        scan: o.seg.scan, labels: g.data.layers[0].slice(), dims: [...g.data.dims] as [number, number, number], structures,
        name: this.#core.nameOf(segmentation) ?? "Segmentation",
        ...(task ? { algorithmName: task } : {}), ...(type ? { algorithmType: type } : {}), ...(origin.merged ? { merged: true } : {}), // version 1's `!!origin.merged` (slicer-app.ts :381 at v1): Merge keeps its inputs there (piece 6)
        ...(tables.length ? { codeTables: tables } : {}), ...(run ? { run } : {}),
      },
    };
  }

  /** SAVED (version 9): the segmentation is now the database's series; its DICOM identity kept in the shape the database
   *  window gives one opened from the database (`dicom`, load-save/page/database-window.ts; version 1's node `dicom`), so a
   *  scene's save makes its node as for any other; its name as the database stored it ("(2)" when the name was taken). */
  savedAs(segmentation: string, saved: SegmentationSavedAs): Result {
    const o = this.#open.find((x) => x.seg.segmentation === segmentation);
    if (!o) return { ok: false, reason: "That segmentation is not open." };
    if (![saved.series, saved.study, saved.sop, saved.sopClass].every((v) => typeof v === "string" && /^[0-9.]{1,64}$/.test(v))) return { ok: false, reason: "That is not what a segmentation is saved as." };
    if (saved.name.trim() && saved.name.trim() !== this.#core.nameOf(segmentation)) {
      const n = this.#core.rename(segmentation, saved.name.trim(), who);
      if (!n.ok) return n;
    }
    o.seg.series = saved.series;
    // The database it went into (step 6 piece 4d; its critic, finding 1: one made on a file's scan said the scratch place
    // after its save, and a scene's save left it out).
    if (typeof saved.database === "string" && saved.database) o.seg.database = saved.database;
    o.seg.kept = { ...o.seg.kept, dicom: { kind: "dicom-seg", seriesInstanceUID: saved.series, studyInstanceUID: saved.study, sopClassUID: saved.sopClass, instances: [saved.sop] } };
    // ITS STRUCTURES AS THE FILE WRITTEN HOLDS THEM (the piece 4c-1 critic, finding 5): the file's label is the name
    // written, cut to 64 characters as the writer cuts it (its SegmentLabel); what came from the file it was opened from (an
    // AI result's .seg.nrrd: its label, its number there, its codes and color) no longer describes it, and a scene's node
    // would carry it; the network's own name stays (a scene's node leaves it out). Opened again
    // from the database, the file gives the rest.
    for (const x of o.seg.structures) {
      const { fileLabel: _l, fileValue: _v, fileCodes: _c, fileColor: _k, ...rest } = x.kept;
      x.kept = { ...rest, fileLabel: x.name.slice(0, 64) };
    }
    this.#changed();
    return { ok: true, id: segmentation, version: 1 };
  }

  onChange(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  onClosing(fn: (segmentation: string) => void): () => void {
    this.#closing.add(fn);
    return () => this.#closing.delete(fn);
  }

  #changed() {
    for (const fn of [...this.#listeners]) fn();
  }
}

/** A color from 0 to 1 as 0 to 255, as the scheme compares them. */
const to255 = (c: number[]): [number, number, number] => [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)];
