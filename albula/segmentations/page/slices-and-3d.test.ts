// [2D] AND [3D] ON EVERY ROW OF ALL STRUCTURES (slices-and-3d.ts; DECISIONS.md, 2026-12-13), on the real list and core: a
// group's state over every segmentation holding its structures (lit, unlit, half-lit), a click on a group, the structures'
// own switches through restyle into the core and what the slices and the 3D look then draw, the eye and the switches
// agreeing, and Link segmentations carrying the switches.

import { Core, type Hold } from "../../core/core.ts";
import { SCAN, type SegmentationData, type SegmentationDisplayData, standardRegistry, structureIn2D, structureIn3D } from "../../core/kinds.ts";
import { assert, assertEquals } from "../../core/testing.testing.ts";
import { slicePalette } from "../../core/slice-view.ts";
import type { SegmentationToOpen } from "./declaration.ts";
import { OpenSegmentations } from "./open-segmentations.ts";
import { byStructure, placesBySegmentation, shownIn } from "./by-structure.ts";
import { drawnIn, eyeOpened, switchView, type View } from "./slices-and-3d.ts";
import { counterpartsOf, switchesFor } from "./link-rows.ts";

const dims: [number, number, number] = [6, 5, 4];
const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const n = dims[0] * dims[1] * dims[2];

/** Two studies' scans (the two rows of Two Studies), and on each a lymph node segmentation shown in the slices and in 3D, and
 *  an organs segmentation in 3D only (Ron's rule of 2026-12-12 for one opened from its file). */
function world() {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const holds: Hold[] = [];
  const scans = [0, 1].map((i) => {
    const a = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, `CT ${i}`);
    if (!a.ok) throw new Error(a.reason);
    holds.push(a.hold);
    return a.id;
  });
  const labels = new Uint8Array(n);
  labels[0] = 1; labels[1] = 2; labels[2] = 3;
  const handed = (scan: string, name: string, structures: string[], visible: boolean, model: string): SegmentationToOpen => ({
    scan, name, layers: [labels.slice()], visible, visible3D: true, opacity: 1, database: "DB", series: `${name}-${scan}`,
    structures: structures.map((s, i) => ({ value: i + 1, name: s, color: [0.2, 0.3, 0.4], visible: true, opacity: 1, kept: {} })),
    kept: { model },
  });
  const ids: Record<string, string> = {};
  for (const [k, scan] of scans.entries()) {
    const ln = segs.open(handed(scan, `nodes ${k}`, ["Mediastinal lymph node", "Axillary lymph node"], true, "lnq:mediastinal"));
    const org = segs.open(handed(scan, `organs ${k}`, ["Liver", "Spleen", "Axillary lymph node"], false, "ts:total"));
    assert(ln.ok && org.ok);
    ids[`nodes ${k}`] = ln.open.segmentation;
    ids[`organs ${k}`] = org.open.segmentation;
  }
  const lookOf = (id: string) => segs.lookOf(id)!;
  const labelsOf = (id: string) => { const h = core.use<SegmentationData>(id, "test")!; core.release(h.hold); return h.data; };
  return { core, segs, ids, lookOf, labelsOf };
}

/** The All structures list as the panel makes it, and a row's state in a view (panel.ts showAndAllStructures). */
function list(w: ReturnType<typeof world>) {
  const all = w.segs.list().map((s) => ({ segmentation: s.segmentation, structures: w.segs.stateOf(s.segmentation)!.structures.map((x) => ({ labelValue: x.value, name: x.name, visible: x.visible })) }));
  const l = byStructure(all);
  const numberOf = (name: string) => l.segments.find((x) => x.name === name)!.labelValue;
  const drawnAt = (p: { segmentation: string; value: number }, view: View) => {
    const st = w.segs.stateOf(p.segmentation)!;
    return drawnIn(st, st.structures.find((x) => x.value === p.value)!, view);
  };
  const state = (names: string[], view: View) => shownIn(names.flatMap((nm) => l.places.get(numberOf(nm)) ?? []), (p) => drawnAt(p, view));
  /** A click on [2D] or [3D] of a row holding `names`, as the panel's switchAll makes it. */
  const click = (names: string[], view: View) => {
    const on = state(names, view) !== "all";
    for (const [id, values] of placesBySegmentation(l, names.map(numberOf))) assert(w.segs.restyle(id, switchView(w.segs.stateOf(id)!, values, view, on)).ok);
  };
  return { state, click };
}

Deno.test("2D and 3D: a structure's own switches go through restyle into the core, and the slices and the 3D look draw by them; none in the core is every one on, as before", () => {
  const w = world();
  const id = w.ids["nodes 0"];
  // Opened with no switch said: nothing new in the core.
  assert(!("structureVisible2D" in w.lookOf(id)) && !("structureVisible3D" in w.lookOf(id)));
  assert(structureIn2D(w.lookOf(id), 0) && structureIn3D(w.lookOf(id), 0));
  assert(w.segs.restyle(id, { structures: [{ value: 1, visible2D: false }, { value: 2, visible3D: false }] }).ok);
  const d = w.lookOf(id);
  assertEquals([d.structureVisible2D, d.structureVisible3D, d.structureVisible], [[0, 1], [1, 0], [1, 1]]);
  assertEquals([structureIn2D(d, 0), structureIn3D(d, 0), structureIn2D(d, 1), structureIn3D(d, 1)], [false, true, true, false]);
  // The slices: the first out of the palette (transparent), the second drawn.
  const pal = slicePalette(w.labelsOf(id), d);
  assertEquals([pal[(256 + 1) * 4 + 3], pal[(256 + 2) * 4 + 3]], [0, 255]);
  // Said by stateOf only when off; on again, the core holds them all on.
  assertEquals(w.segs.stateOf(id)!.structures.map((x) => [x.visible2D, x.visible3D]), [[false, undefined], [undefined, false]]);
  assert(w.segs.restyle(id, { structures: [{ value: 1, visible2D: true }, { value: 2, visible3D: true }] }).ok);
  assertEquals([w.lookOf(id).structureVisible2D, w.lookOf(id).structureVisible3D], [[1, 1], [1, 1]]);
  // A structure opened with one off (a scene that saved it so).
  const w2 = world();
  const labels = new Uint8Array(n); labels[0] = 1;
  const r = w2.segs.open({ scan: w2.segs.list()[0].scan, name: "x", layers: [labels], visible: true, visible3D: true, opacity: 1, database: "DB", series: "X", kept: {},
    structures: [{ value: 1, name: "Liver", color: [1, 0, 0], visible: true, visible3D: false, opacity: 1, kept: {} }] });
  assert(r.ok);
  assertEquals([w2.lookOf(r.open.segmentation).structureVisible3D, "structureVisible2D" in w2.lookOf(r.open.segmentation)], [[0], false]);
  // The core refuses a switch that is not 1 or 0, or a list of the wrong length.
  assert(!w.core.setAppearance(w.segs.list()[0].display, { structureVisible2D: [1, 0.5] }, "test").ok);
  assert(!w.core.setAppearance(w.segs.list()[0].display, { structureVisible3D: [1] }, "test").ok);
});

Deno.test("2D and 3D on All structures: a group is lit, unlit or half-lit over every segmentation holding its structures (both rows); a click on it acts on everything under it, in every segmentation", () => {
  const w = world();
  const l = list(w);
  const nodes = ["Mediastinal lymph node", "Axillary lymph node"];
  // The lymph node segmentations are in the slices; the organs one, which also holds an axillary node, is in 3D only.
  assertEquals([l.state(nodes, "3D"), l.state(nodes, "2D"), l.state(["Liver"], "2D"), l.state(["Liver"], "3D")], ["all", "some", "none", "all"]);
  // A click on the half-lit group's 2D: every lymph node in the slices, in every segmentation (both rows, the organs too).
  l.click(nodes, "2D");
  assertEquals(l.state(nodes, "2D"), "all");
  // ...and nothing else came into the slices: the organs segmentation is now on there, its liver and spleen are not.
  const org = w.ids["organs 1"];
  assertEquals([w.lookOf(org).visible, w.lookOf(org).structureVisible2D], [1, [0, 0, 1]]);
  assertEquals([l.state(["Liver", "Spleen"], "2D"), l.state(["Liver", "Spleen"], "3D")], ["none", "all"]);
  // Lit: a click takes all of it out of the slices; 3D stays.
  l.click(nodes, "2D");
  assertEquals([l.state(nodes, "2D"), l.state(nodes, "3D")], ["none", "all"]);
  // One structure alone: the liver into the slices, in both rows' organs, and nothing else there.
  l.click(["Liver"], "2D");
  assertEquals([l.state(["Liver"], "2D"), l.state(["Spleen"], "2D"), l.state(nodes, "2D")], ["all", "none", "none"]);
  // The group above them (every structure): half-lit in the slices, a click puts all of it there.
  const every = ["Liver", "Spleen", ...nodes];
  assertEquals(l.state(every, "2D"), "some");
  l.click(every, "2D");
  assertEquals(l.state(every, "2D"), "all");
  // Each segmentation's other switch left as it was: the organs still in 3D, nothing turned on with the slices.
  for (const k of [0, 1]) assertEquals(w.lookOf(w.ids[`organs ${k}`]).visible3D, 1);
});

Deno.test("2D and 3D agree with the eye: the eye closed, both read off; turning one on opens the eye in that view only; turning off the last view closes the eye and keeps the switches, so the eye gives back what was", () => {
  const w = world();
  const id = w.ids["nodes 0"], st = () => w.segs.stateOf(id)!;
  const at = (v: number) => st().structures.find((x) => x.value === v)!;
  const where = (v: number) => [drawnIn(st(), at(v), "2D"), drawnIn(st(), at(v), "3D")];
  // Eye closed: both off.
  assert(w.segs.restyle(id, { structures: [{ value: 1, visible: false }] }).ok);
  assertEquals(where(1), [false, false]);
  // [3D] on: the eye opens, in 3D only (it was drawn nowhere).
  assert(w.segs.restyle(id, switchView(st(), [1], "3D", true)).ok);
  assertEquals([at(1).visible, ...where(1)], [true, false, true]);
  // [3D] off again, the last view: the eye closes, the 3D switch kept on, so the eye gives back 3D only.
  assert(w.segs.restyle(id, switchView(st(), [1], "3D", false)).ok);
  assertEquals([at(1).visible, at(1).visible2D, at(1).visible3D], [false, false, undefined]);
  assert(w.segs.restyle(id, { structures: [eyeOpened(at(1))] }).ok);
  assertEquals(where(1), [false, true]);
  // [2D] off where 3D still draws it: only the slices' switch, the eye stays open.
  assertEquals(where(2), [true, true]);
  assert(w.segs.restyle(id, switchView(st(), [2], "2D", false)).ok);
  assertEquals([at(2).visible, ...where(2)], [true, false, true]);
  // Both switches off (left so by a segmentation switched on in a view): the eye opened shows it in both.
  assertEquals(eyeOpened({ value: 2, visible2D: false, visible3D: false }), { value: 2, visible: true, visible2D: true, visible3D: true });
  assertEquals(eyeOpened({ value: 2, visible3D: false }), { value: 2, visible: true });
  // A segmentation hidden by its own eye: [2D] on one structure shows that one in the slices, the rest stay hidden there,
  // and 3D stays off.
  const org = w.ids["organs 0"];
  assert(w.segs.setShown(org, false).ok);
  assertEquals([w.lookOf(org).visible, w.lookOf(org).visible3D], [0, 0]);
  assert(w.segs.restyle(org, switchView(w.segs.stateOf(org)!, [1], "2D", true)).ok);
  assertEquals([w.lookOf(org).visible, w.lookOf(org).visible3D, w.lookOf(org).structureVisible2D], [1, 0, [1, 0, 0]]);
});

Deno.test("2D and 3D: Link segmentations carries a structure's own switches with its visibility to the same structure of the other row", () => {
  const w = world();
  const a = w.ids["organs 0"], b = w.ids["organs 1"];
  assert(w.segs.restyle(a, { structures: [{ value: 1, visible2D: false }] }).ok); // the liver out of the slices in row 1
  const all = w.segs.list().map((s) => ({ segmentation: s.segmentation, network: s.kept.model as string, structures: s.structures }));
  const c = counterpartsOf(all, a, [1]);
  assertEquals(c, [{ segmentation: b, values: [1] }]);
  const from = w.segs.stateOf(a)!.structures;
  const to = w.segs.list().find((x) => x.segmentation === b)!.structures;
  // As panel.ts setVisible hands it to the counterpart.
  const change = { value: 1, visible: true, ...switchesFor(from, to, 1) };
  assertEquals(change, { value: 1, visible: true, visible2D: false, visible3D: true });
  assert(w.segs.restyle(b, { structures: [change] }).ok);
  assertEquals(w.lookOf(b).structureVisible2D, [0, 1, 1]);
  // A name the changed segmentation does not have: nothing carried.
  assertEquals(switchesFor(from, [{ value: 9, name: "Kidney" }], 9), {});
});
