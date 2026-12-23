// A SCENE'S SEGMENTATIONS AS A SAVE WRITES THEM (Albula version 2, step 6 piece 5a, 2026-11-22; STEP-6.md, "Piece 5, the
// plan", "5a, as revised after the critic"). Page code, Load / Save's.
//
// VERSION 1 WROTE A SEGMENTATION'S NODE AS IT HELD IT (logic/scene/write.ts at the branch v1, :174-200): a field it did not
// have stayed absent, and an untouched scene came back unchanged. Version 2 keeps that by writing only what changed: for each
// segmentation it opened from a scene, how it was shown just after the opening (or the last save) is remembered here, and a
// save writes, into a copy of the scene's node, each field that differs now: the name, the 2D and 3D switches, the opacity,
// the drawing order (zOrder, for every segmentation of the scan when one moved, as version 1 wrote them after a drag), what
// the module keeps of the whole (its folded groups, its color scheme, Named in), and each segment by its number: its name,
// color (in the form the node had: four numbers when it had four, else version 1's RGBA), visibility, its own switches in
// the slices and in 3D (`visible2D`, `visible3D`, 2026-12-13: written when they change, and in a new node only when off, so
// a scene nobody switched them in is written as before), opacity and what is kept of it (New term…'s key). Everything else stays as the scene had it, the file's codes and label included.
//
// WHAT LEAVES THE SCENE: a segmentation the person took out (Remove from scene, or its scan removed), its node dropped, as
// version 1 dropped it (a sequence's member too, when the Sequences module runs; the sequence and its browser then lose it:
// scene-look.ts). WHAT STAYS AS IT WAS: one not opened (a sequence's while the Sequences module does not run, a read that
// failed, the Segmentations module switched off; Ron, 2026-11-19, "Keep them"). One open that the scene does not hold gets a node of its own when it names
// its DICOM series and lies on a scan of the scene (step 6 piece 5b); others (Merge's result, piece 6; one on a scan the
// scene does not hold) are said in the save's line.

import { sequencesRunning } from "./sequences-run.ts";
import { frameInTime } from "../../core/zarr-copy.ts";
import type { SceneNode, SceneParts } from "../shared/scene-form.ts";
import { type LookScan, scansOfImages } from "../shared/scene-look.ts";
import type { SegmentationsOpen, SegmentationState } from "./asks.ts";

/** How each segmentation was shown when it was opened from a scene or the scene was last saved, by segmentation. */
const opened = new Map<string, SegmentationState>();

/** Remembers how one is shown now, as the scene holds it (after the opening; after a save). */
export function rememberSegmentation(segs: SegmentationsOpen, segmentation: string): void {
  const st = segs.stateOf(segmentation);
  if (st) opened.set(segmentation, st);
  else opened.delete(segmentation);
}

/** Whether a segmentation belongs to the scene open now (opened from it, or given a node by its last save): one that does
 *  and that another version does not list is closed when that version opens (critic 2026-11-22, piece 5b-2b, finding 3). */
export function inOpenScene(segmentation: string): boolean { return opened.has(segmentation); }

/** After a save: how each was shown when the document was written is what the scene holds. */
export function rememberStates(states: ReadonlyMap<string, SegmentationState>): void {
  opened.clear();
  for (const [id, st] of states) opened.set(id, st);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The scene's segmentation nodes as a save writes them now: `holds` a copy (the scene's own left as it is), and what could
 *  not be written, in words. Without the module: the holds as they are. */
export function segmentationNodes(parts: SceneParts, database: string, scans: LookScan[], segs: SegmentationsOpen | undefined): { holds: Record<string, SceneNode>; missed: string[]; states: Map<string, SegmentationState>; keys: Map<string, string> } {
  const states = new Map<string, SegmentationState>();
  // EACH OPEN SEGMENTATION'S NODE, by its id (step 7 piece 6, second part): for the save to write a segmentation in time's
  // members into its sequence (scene-look.ts partsWithLook).
  const keys = new Map<string, string>();
  if (!segs) return { holds: parts.holds, missed: [], states, keys };
  const holds: Record<string, SceneNode> = { ...parts.holds };
  const { byImage } = scansOfImages(parts, scans);
  const open = segs.list().filter((x) => x.database === database);
  const removed = segs.removed().filter((x) => x.database === database);
  const matched = new Set<string>();
  // Each segmentation the scene holds, with the one open for it.
  const pairs: { key: string; node: SceneNode; now: SegmentationState; then: SegmentationState; segmentation: string; scan: string }[] = [];
  for (const [key, n] of Object.entries(parts.holds)) {
    if (n.type !== "segmentation" || (n.sequence && !sequencesRunning())) continue;
    const series = (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID;
    const on = byImage.get(String(n.referenceImage ?? ""));
    const x = typeof series === "string" && on ? open.find((y) => y.series === series && y.scan === on.scan) : undefined;
    if (!x) {
      // Taken out by the person: out of the scene. Not opened: as it was.
      if (typeof series === "string" && removed.some((r) => r.series === series)) delete holds[key];
      continue;
    }
    matched.add(x.segmentation);
    keys.set(x.segmentation, key);
    const now = segs.stateOf(x.segmentation), opening = opened.get(x.segmentation);
    // A SEQUENCE'S MEMBER (step 7 piece 6): its switches as the file says them, not as it was opened. Version 1 saved the
    // members not on screen hidden, and the Sequences module shows each as its frame comes (the hand-over), so a member on
    // screen at a save is written shown, one never shown stays as it was (the critic of piece 6, finding 1: the member on
    // screen after a step was saved hidden).
    const then = opening && n.sequence ? { ...opening, visible: n.visible !== false, visible3D: (n.visible3D ?? n.visible) !== false } : opening;
    if (now) states.set(x.segmentation, now);
    if (now && then) pairs.push({ key, node: n, now, then, segmentation: x.segmentation, scan: x.scan });
  }
  // THE DRAWING ORDER: when one of a scan's moved, each of that scan's is written with its place (the module reads the
  // scene's order only when every segmentation of the scan has one). A series in time is one scan in it, its frames together
  // (step 7 piece 7; the critic of piece 7, finding 1: a drag on one phase was written for that phase's only, and came back
  // by size).
  const orderGroup = (scan: string) => {
    const s = scans.find((x) => x.scan === scan);
    // Frames of a series in time share one drawing order; a pass or a localizer is a volume of its own (stage 1; the
    // critic of piece 3, finding 3).
    return s && frameInTime(s) && sequencesRunning() ? `series ${s.series}` : scan;
  };
  const moved = new Set(pairs.filter((p) => p.now.order !== p.then.order).map((p) => orderGroup(p.scan)));
  for (const p of pairs) {
    const w = written(p.node, p.then, p.now, moved.has(orderGroup(p.scan)));
    // A SEQUENCE'S MEMBER: its look written as it is now, whatever it was at the opening (the critic of 2026-11-28, finding
    // 3: a member that took the look on screen at the opening, or at a step, kept the file's old one at a save, and the
    // next opening showed the old). Its switches are set by the scene's look after (scene-look.ts, version 1's shape).
    if (p.node.sequence) holds[p.key] = withLook(w ?? structuredClone(p.node), p.now);
    else if (w) holds[p.key] = w;
  }
  // ONE OPEN THAT THE SCENE DOES NOT HOLD (opened from the database window, step 6 piece 5b): a node of its own, in version
  // 1's shape (logic/scene/write.ts at the branch v1, :174-195), when it names its DICOM series and lies on a scan whose
  // image the scene holds; written from how it is shown now, and remembered with the rest after the save.
  const imageOf = new Map([...byImage].map(([img, s]) => [s.scan, img]));
  // A key no node of either part has (a scene's ids are one set across what it holds and what it shows).
  const used = new Set([...Object.keys(parts.holds), ...Object.keys(parts.shown?.nodes ?? {})]);
  const freshKey = () => { let k = used.size + 1; while (used.has(`n${k}`)) k++; used.add(`n${k}`); return `n${k}`; };
  const left: typeof open = [];
  const madeOn = new Set<string>();
  for (const x of open.filter((y) => !matched.has(y.segmentation))) {
    const img = imageOf.get(x.scan), now = segs.stateOf(x.segmentation);
    const dicom = x.kept.dicom as Record<string, unknown> | undefined;
    if (!img || !now || typeof dicom?.seriesInstanceUID !== "string") { left.push(x); continue; }
    const key = freshKey();
    holds[key] = nodeOf(key, img, now);
    states.set(x.segmentation, now);
    keys.set(x.segmentation, key);
    madeOn.add(orderGroup(x.scan));
  }
  // A NEW ONE ON A SCAN: every segmentation node of that scan takes its place in the drawing order, which the module reads
  // only when all of a scan's have one (critic 2026-11-22, piece 5b-2b, finding 2: the new node had none and the order came
  // back by size).
  if (madeOn.size) {
    for (const [k, n] of Object.entries(holds)) {
      if (n.type !== "segmentation" || (n.sequence && !sequencesRunning())) continue;
      const scan = byImage.get(String(n.referenceImage ?? ""))?.scan;
      if (!scan || !madeOn.has(orderGroup(scan))) continue;
      const series = (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID;
      const x = open.find((y) => y.series === series && y.scan === scan);
      const st = x ? segs.stateOf(x.segmentation) : undefined;
      if (st && n.zOrder !== st.order) holds[k] = { ...(holds[k] === parts.holds[k] ? structuredClone(n) : n), zOrder: st.order };
    }
  }
  const missed: string[] = [];
  // Every other open one of this database the scene does not hold, on its scans or on scans the save adds (critic
  // 2026-11-22, piece 5a, finding 6): said.
  const outside = left;
  if (outside.length) missed.push(`${outside.length === 1 ? "a segmentation" : `${outside.length} segmentations`} not kept in this scene (one not in the database yet, or on a scan the scene does not hold)`);
  return { holds, missed, states, keys };
}

/** A NEW NODE for one the scene did not hold, as version 1 wrote a segmentation (write.ts :174-195): its DICOM identity, its
 *  model and its image; its name, switches and opacity; what the module keeps of it (its color scheme, folded groups,
 *  Named in); each segment with an id, its number, name, color (RGBA), visibility, opacity and kept fields, the file's color
 *  left out as version 1 left it. */
function nodeOf(key: string, image: string, now: SegmentationState): SceneNode {
  // Version 1 kept a segmentation's origin out of the scene file (write.ts DROP: "origin"). What another scene's node said of
  // its own place (its id, type, image) is that scene's, not this one's (critic 2026-11-22, piece 5b-2b, finding 1: the old
  // id overwrote the new key and the save was refused).
  const { fileColor: _a, zOrder: _z, origin: _o, id: _i, type: _t, referenceImage: _r, ...kept } = now.kept as Record<string, unknown>;
  return {
    ...structuredClone(kept), id: key, type: "segmentation", name: now.name, referenceImage: image,
    visible: now.visible, visible3D: now.visible3D, opacity: now.opacity,
    segments: now.structures.map((s) => {
      // The network's own name (step 6 piece 4c-1) is the file's, read again from it; version 1's node had none.
      const { fileColor: _c, networkName: _n, ...rest } = s.kept;
      return { id: `s${s.value}`, ...structuredClone(rest), labelValue: s.value, name: s.name, color: [s.color[0], s.color[1], s.color[2], 1], visible: s.visible, ...switchesOf(s), opacity: s.opacity };
    }),
  } as SceneNode;
}

/** A structure's own switches in the slices and in 3D as a new node writes them: only the ones that are off. */
const switchesOf = (s: { visible2D?: boolean; visible3D?: boolean }) => ({ ...(s.visible2D === false ? { visible2D: false } : {}), ...(s.visible3D === false ? { visible3D: false } : {}) });

/** A copy of `node` (already a copy) with the look `now` has: its switches, opacity, and each structure's color (the
 *  node's alpha kept), visibility and opacity, and its folded groups. */
function withLook(node: SceneNode, now: SegmentationState): SceneNode {
  node.visible = now.visible; node.visible3D = now.visible3D; node.opacity = now.opacity;
  // Its folded groups too, as the module keeps them now (handed over at a step as well).
  if ("mergedGroups" in now.kept) node.mergedGroups = structuredClone(now.kept.mergedGroups); else delete node.mergedGroups;
  const segs: Record<string, unknown>[] = Array.isArray(node.segments) ? node.segments as Record<string, unknown>[] : [];
  for (const s of now.structures) {
    let seg = segs.find((x) => x.labelValue === s.value);
    if (!seg) { seg = { labelValue: s.value, name: s.name }; segs.push(seg); }
    const a = Array.isArray(seg.color) && seg.color.length >= 4 ? seg.color[3] : 1;
    seg.color = [s.color[0], s.color[1], s.color[2], a]; seg.visible = s.visible; seg.opacity = s.opacity;
    // Its own switches in the slices and in 3D: off written, on taken away (none is on).
    if (s.visible2D === false) seg.visible2D = false; else delete seg.visible2D;
    if (s.visible3D === false) seg.visible3D = false; else delete seg.visible3D;
  }
  if (segs.length) node.segments = segs;
  return node;
}

/** A node with what changed between `then` and `now` written into a copy of it; undefined when nothing changed. */
function written(node: SceneNode, then: SegmentationState, now: SegmentationState, order: boolean): SceneNode | undefined {
  const out: SceneNode = structuredClone(node);
  let changed = false;
  const set = (k: string, v: unknown) => { out[k] = structuredClone(v); changed = true; };
  if (now.name !== then.name) set("name", now.name);
  // The 2D and 3D switches written together: a scene that does not say 3D has it follow 2D at the opening (version 1's
  // rule), so 2D alone written would turn 3D with it (critic 2026-11-22, piece 5a, finding 1).
  if (now.visible !== then.visible || now.visible3D !== then.visible3D) { set("visible", now.visible); set("visible3D", now.visible3D); }
  if (now.opacity !== then.opacity) set("opacity", now.opacity);
  if (order && (now.order !== then.order || out.zOrder !== now.order)) set("zOrder", now.order);
  // What the module keeps of the whole: each field that differs, written or taken away.
  for (const k of new Set([...Object.keys(then.kept), ...Object.keys(now.kept)])) {
    if (k === "zOrder" || same(then.kept[k], now.kept[k])) continue;
    if (k in now.kept) set(k, now.kept[k]);
    else { delete out[k]; changed = true; }
  }
  // Each segment, by its number.
  const segs: Record<string, unknown>[] = Array.isArray(out.segments) ? (out.segments as Record<string, unknown>[]) : [];
  for (const s1 of now.structures) {
    const s0 = then.structures.find((x) => x.value === s1.value);
    const diff: Record<string, unknown> = {};
    const gone: string[] = [];
    if (!s0 || s1.name !== s0.name) diff.name = s1.name;
    if (!s0 || !same(s1.color, s0.color)) diff.color = s1.color;
    if (!s0 || s1.visible !== s0.visible) diff.visible = s1.visible;
    // Its own switches in the slices and in 3D (none said: on), written when they changed.
    if ((s1.visible2D !== false) !== (s0?.visible2D !== false)) diff.visible2D = s1.visible2D !== false;
    if ((s1.visible3D !== false) !== (s0?.visible3D !== false)) diff.visible3D = s1.visible3D !== false;
    if (!s0 || s1.opacity !== s0.opacity) diff.opacity = s1.opacity;
    for (const k of new Set([...Object.keys(s0?.kept ?? {}), ...Object.keys(s1.kept)])) {
      if (same(s0?.kept[k], s1.kept[k])) continue;
      if (k in s1.kept) diff[k] = s1.kept[k];
      else gone.push(k);
    }
    if (!Object.keys(diff).length && !gone.length) continue;
    changed = true;
    let seg = segs.find((x) => x.labelValue === s1.value);
    if (!seg) { seg = { labelValue: s1.value }; segs.push(seg); }
    for (const [k, v] of Object.entries(diff)) {
      // A color in the form the node had: four numbers when it had four (its alpha kept), else version 1's RGBA (write.ts:
      // `[...c, 1]`).
      if (k === "color") { const c = v as number[]; const a = Array.isArray(seg.color) && seg.color.length >= 4 ? seg.color[3] : 1; seg.color = [c[0], c[1], c[2], a]; }
      else seg[k] = structuredClone(v);
    }
    for (const k of gone) delete seg[k];
  }
  if (changed && segs.length) out.segments = segs;
  return changed ? out : undefined;
}
