// MERGE ON VERSION 2'S CORE (merge-window.ts; step 6 piece 6, 2026-11-26): what the window lists, the labels read from the
// core and never changed, a segmentation with overlapping structures refused, the result opened as a new segmentation not
// saved in a database, named and recorded as version 1 did, and saved as merged; the review's "claimed by both" never
// unsaved work. The window and the review themselves are checked in the app; version 1's rules in merge.test.ts.

import { Core } from "../../core/core.ts";
import { SCAN, type SegmentationData, standardRegistry } from "../../core/kinds.ts";
import { assert, assertEquals, assertThrows } from "../../core/testing.testing.ts";
import type { SegmentationToOpen } from "./declaration.ts";
import { OpenSegmentations } from "./open-segmentations.ts";
import { findOverlaps, mergeLabelmaps, overlapKey } from "./merge.ts";
import { mergeInputs, mergeRoots, openMerged } from "./merge-window.ts";
import { rasBoxOf } from "./merge-review.ts";
import { lendScreen, screenLent } from "../../core/screen-lent.ts";

function setup() {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const dims: [number, number, number] = [4, 2, 1], ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1];
  const scan = core.add(SCAN.name, { voxels: new Int16Array(8), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "CT chest");
  assert(scan.ok);
  const seg = (name: string, labels: number[][], structures: { value: number; name: string; structure?: string }[], o: Partial<SegmentationToOpen> = {}) => {
    const r = segs.open({
      scan: scan.id, name, layers: labels.map((l) => new Uint8Array(l)), visible: true, opacity: 1, database: "Test", series: `2.25.${name.length}`,
      structures: structures.map((s, i) => ({ value: s.value, name: s.name, color: [i / 4, 0.5, 1], visible: true, opacity: 1, kept: s.structure ? { structure: s.structure } : {} })),
      kept: { origin: { task: `net:${name}` } }, ...o,
    });
    assert(r.ok, JSON.stringify(r));
    return r.open.segmentation;
  };
  return { core, segs, seg };
}

Deno.test("Merge: the open ones listed with their scan, structures, colors and catalog keys; the labels read from the core, unchanged; overlapping structures refused", () => {
  const { segs, seg } = setup();
  const a = seg("organs of CT chest", [[1, 1, 1, 1, 2, 2, 0, 0]], [{ value: 1, name: "Liver", structure: "liver" }, { value: 2, name: "Aorta", structure: "aorta" }]);
  const b = seg("heart", [[0, 0, 0, 7, 7, 7, 7, 0]], [{ value: 7, name: "Aorta", structure: "aorta" }]);
  const roots = mergeRoots(segs);
  assertEquals(roots.map((r) => [r.name, r.segments.map((s) => [s.labelValue, s.name, s.structure])]), [
    ["organs of CT chest", [[1, "Liver", "liver"], [2, "Aorta", "aorta"]]],
    ["heart", [[7, "Aorta", "aorta"]]],
  ]);
  assertEquals(roots[0].sourceId, roots[1].sourceId);
  const inputs = mergeInputs(segs, roots, [b, a]);
  assertEquals(inputs.map((i) => [i.name, i.task, [...i.labelmap]]), [["heart", "net:heart", [0, 0, 0, 7, 7, 7, 7, 0]], ["organs of CT chest", "net:organs of CT chest", [1, 1, 1, 1, 2, 2, 0, 0]]]);
  // Two maps: structures that overlap one another, which version 1 could not hold.
  const c = seg("overlapping", [[3, 0, 0, 0, 0, 0, 0, 0], [4, 0, 0, 0, 0, 0, 0, 0]], [{ value: 3, name: "Kidney" }, { value: 4, name: "Cyst" }]);
  assert(assertThrows(() => mergeInputs(segs, mergeRoots(segs), [a, c])).message.includes("overlap one another"));
  segs.close(b);
  assert(assertThrows(() => mergeInputs(segs, roots, [a, b])).message.includes("no longer open"));
});

Deno.test("Merge: the result opened on the first one's scan, not saved in a database, named and recorded as version 1 did; structures with no voxels left out; saved as merged; the inputs unchanged", () => {
  const { core, segs, seg } = setup();
  const a = seg("organs of CT chest", [[1, 1, 1, 1, 2, 2, 0, 0]], [{ value: 1, name: "Liver", structure: "liver" }, { value: 2, name: "Aorta", structure: "aorta" }]);
  const b = seg("heart", [[0, 0, 0, 7, 7, 7, 7, 0]], [{ value: 7, name: "Aorta", structure: "aorta" }, { value: 9, name: "Pericardium" }]);
  const inputs = mergeInputs(segs, mergeRoots(segs), [a, b]);
  const o = findOverlaps(inputs);
  const decisions = new Map([[overlapKey(o.find((x) => x.a.label === 2)!), "b" as const]]);
  const leaveOut = new Set<string>();
  const r = mergeLabelmaps(inputs, decisions, leaveOut);
  const m = openMerged(segs, inputs, r, decisions, leaveOut, (scan) => scan === segs.list()[0].scan ? "CT chest" : "");
  assert(m.ok, JSON.stringify(m));
  assertEquals(m.name, "merged: organs + heart of CT chest");
  const st = segs.stateOf(m.id)!;
  // Pericardium has no voxel, and the organs' aorta gave all of its voxels to the heart's: neither is listed (version 1's
  // createSegmentationFromLabelmap); the numbers are not changed.
  assertEquals(st.structures.map((s) => [s.value, s.name, s.kept.structure]), [[1, "Liver", "liver"], [3, "Aorta", "aorta"]]);
  assertEquals((core.read<SegmentationData>(core.use<SegmentationData>(m.id, "test")!.hold)!.data.voxels as Uint8Array).join(), "1,1,1,1,3,3,3,0");
  const opened = segs.list().find((s) => s.segmentation === m.id)!;
  assertEquals([opened.scan, opened.database, opened.series], [segs.list()[0].scan, "Test", ""]);
  assertEquals(segs.unsaved().map((s) => s.segmentation), [m.id]);
  const origin = st.kept.origin as Record<string, unknown>;
  assertEquals(origin.merged, [{ name: "organs of CT chest", series: "2.25.18" }, { name: "heart", series: "2.25.5" }]);
  assertEquals([origin.contested, origin.task, origin.decisions], [3, "net:organs of CT chest + net:heart", Object.fromEntries(decisions)]);
  const save = segs.toSave(m.id);
  assert(save.ok);
  assertEquals([save.save.merged, save.save.algorithmName], [true, "net:organs of CT chest + net:heart"]);
  // The inputs as they were.
  assertEquals([...segs.labelsOf(a)!.layers[0]].join(), "1,1,1,1,2,2,0,0");
  assertEquals([...segs.labelsOf(b)!.layers[0]].join(), "0,0,0,7,7,7,7,0");
});

Deno.test("Merge's review: its \"claimed by both\" is never unsaved work; a voxel box's patient box is half a voxel out on every side", () => {
  const { segs, seg } = setup();
  seg("claimed by both (merge review)", [[1, 0, 0, 0, 0, 0, 0, 0]], [{ value: 1, name: "claimed by both: Liver / Aorta" }], { series: "", kept: { origin: { local: true, review: true } } });
  assertEquals(segs.unsaved(), []);
  assertEquals(rasBoxOf([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1], [1, 0, 0, 2, 1, 0]), [[0.5, -0.5, -1], [2.5, 1.5, 1]]);
});

Deno.test("Merge's review: \"claimed by both\" drawn in front of the others on its scan; a place in the drawing order put back; a folded group's one color off and on, the folding itself unchanged", () => {
  const { core, segs, seg } = setup();
  const a = seg("organs", [[1, 1, 1, 1, 2, 2, 0, 0]], [{ value: 1, name: "Liver" }, { value: 2, name: "Aorta" }], { kept: { mergedGroups: [{ labels: [1, 2], color: [0.9, 0.1, 0.1] }] } });
  const b = seg("heart", [[0, 0, 0, 7, 7, 7, 7, 0]], [{ value: 7, name: "Aorta" }]);
  // Read before "claimed by both" opens, which renumbers the scan's order (the critic of Merge, finding 8).
  const before = [segs.orderOf(a), segs.orderOf(b)];
  const shared = seg("claimed by both (merge review)", [[0, 0, 0, 1, 1, 0, 0, 0]], [{ value: 1, name: "claimed by both" }], { series: "", kept: { origin: { local: true, review: true } } });
  assert(segs.drawInFront(shared).ok);
  assert(segs.orderOf(shared)! > Math.max(segs.orderOf(a)!, segs.orderOf(b)!), "in front");
  assert(segs.setOrder(a, 7).ok);
  assertEquals(segs.orderOf(a), 7);
  assert(segs.setOrder(a, before[0]!).ok);
  assert(segs.setOrder(b, before[1]!).ok);
  assertEquals([segs.orderOf(a), segs.orderOf(b)], before);
  const folds = () => (core.read(core.use(segs.list().find((s) => s.segmentation === a)!.display, "test")!.hold)!.data as { foldColors?: number[] }).foldColors;
  const grouped = folds();
  assert(grouped && grouped.some((v) => v >= 0), "the group drawn in its color at first");
  assert(segs.drawFolds(a, false).ok);
  assert((folds() ?? []).every((v) => v < 0), "each structure in its own color");
  assert(segs.drawFolds(a, true).ok);
  assertEquals(folds(), grouped);
  assertEquals((segs.stateOf(a)!.kept.mergedGroups as unknown[]).length, 1, "the folding itself unchanged");
});

Deno.test("Merge: an input's network from its model when it was opened from the database or a scene, so the merged file is not written as drawn by hand; an input closed after Find overlaps refused at Merge", () => {
  const { segs, seg } = setup();
  const a = seg("total", [[1, 1, 0, 0, 0, 0, 0, 0]], [{ value: 1, name: "Liver" }], { kept: { model: "ts.v2:total" } });
  const b = seg("vessels", [[0, 0, 2, 2, 0, 0, 0, 0]], [{ value: 2, name: "Portal vein" }], { kept: { model: "ts.v2:liver_vessels" } });
  const inputs = mergeInputs(segs, mergeRoots(segs), [a, b]);
  assertEquals(inputs.map((i) => i.task), ["ts.v2:total", "ts.v2:liver_vessels"]);
  const r = mergeLabelmaps(inputs, new Map());
  const m = openMerged(segs, inputs, r, new Map(), new Set(), () => "CT chest");
  assert(m.ok);
  const save = segs.toSave(m.id);
  assert(save.ok);
  assertEquals([save.save.merged, save.save.algorithmName], [true, "ts.v2:total + ts.v2:liver_vessels"]);
  segs.close(b);
  const again = openMerged(segs, inputs, r, new Map(), new Set(), () => "");
  assert(!again.ok && again.why.includes("find them again"), JSON.stringify(again));
});

Deno.test("the screen lent: said while lent, in the lender's words; given back once", () => {
  assertEquals(screenLent(), undefined);
  const back = lendScreen("Merge's review is on the screen.");
  assertEquals(screenLent(), "Merge's review is on the screen.");
  back();
  back();
  assertEquals(screenLent(), undefined);
});
