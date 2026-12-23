// THE SEGMENTATIONS PANEL'S RULES (segmentations/page/panel.ts; step 6 piece 4), on version 1's own tree (copied into the module: shared/anatomy/): what
// folds at arrival, which groups draw in one color, what a search leaves, what Show / Hide all says and does. The panel's
// drawing is checked in the app (the face check and by eye); these are the decisions, which need no page.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { buildSegmentTree, leaves } from "../shared/anatomy/hierarchy.ts";
import { addRemoveFromScene, arrivalClosed, closedFromGroups, foldedGroups, matchingLeaves, overviewOf, sceneGroups, showHideAllState } from "./panel.ts";
import { actionsFor, ScanActions } from "../../core/scan-actions.ts";

const segs = ["rib_left_1", "rib_left_2", "rib_right_1", "liver", "kidney_left"].map((structure, i) => ({ labelValue: i + 1, structure, color: [0.1 * i, 0.2, 0.3], visible: true }));
const tree = buildSegmentTree(segs);
const find = (name: string) => {
  const walk = (ns: typeof tree): (typeof tree)[number] | undefined => { for (const n of ns) { if (n.name === name) return n; const c = walk(n.children); if (c) return c; } };
  return walk(tree)!;
};

Deno.test("segmentations panel: folded to the systems is every group below the top; the outermost folded group with more than one structure draws in its color, none while a search is typed", () => {
  const over = overviewOf(tree);
  for (const name of ["Rib cage", "Ribs", "Left ribs", "Right ribs"]) assert(over.has(find(name).id), name);
  assert(!over.has(find("Skeletal system").id));
  const groups = foldedGroups(tree, over, false);
  // Rib cage holds the other rib groups: one group, its three ribs, in its own color.
  assertEquals(groups.map((g) => g.labels.sort()), [[1, 2, 3]]);
  assertEquals(groups[0].color, [...find("Rib cage").color!]);
  assertEquals(foldedGroups(tree, over, true), []);
  // A group of one structure (Right ribs) is not a folded group: it keeps the structure's own color.
  assertEquals(foldedGroups(tree, new Set([find("Right ribs").id]), false), []);
  assertEquals(foldedGroups(tree, new Set([find("Left ribs").id]), false).map((g) => g.labels), [[1, 2]]);
});

Deno.test("segmentations panel: a scene's folded groups are read back as the branches they were (version 1's closedFromGroups); none read back is no folding", () => {
  const closed = closedFromGroups(tree, [{ labels: [2, 1] }]);
  assertEquals([...closed ?? []], [find("Left ribs").id]);
  assertEquals(closedFromGroups(tree, []), null);
  assertEquals(closedFromGroups(tree, [{ labels: [1, 4] }]), null);
});

Deno.test("segmentations panel: a search is every word anywhere on the row's path, any case, any order (Ron, 2026-09-21); Show / Hide all acts on what it leaves and says so", () => {
  const names = (f: string) => matchingLeaves(tree, f).map((n) => n.labelValue).sort();
  assertEquals(names("rib"), [1, 2, 3]);
  assertEquals(names("LEFT second"), [2]);
  assertEquals(names("left"), [1, 2, 5]);
  assertEquals(names(""), [1, 2, 3, 4, 5]);
  assertEquals(names("zzz"), []);
  const all = showHideAllState(leaves(tree), false);
  assertEquals([all.label, all.show, all.labels.length], ["Hide all", false, 5]);
  const these = showHideAllState(matchingLeaves(tree, "rib"), true);
  assertEquals([these.label, these.show], ["Hide these 3", false]);
  const hidden = showHideAllState(matchingLeaves(tree, "rib").map((n) => ({ ...n, visible: false })), true);
  assertEquals([hidden.label, hidden.show], ["Show these 3", true]);
});

Deno.test("segmentations panel: what is folded on arrival: the scene's groups read back; else open with 20 structures or fewer or a brain; else folded to the systems; an empty list is no groups (version 1)", () => {
  // Five structures: open.
  assertEquals(arrivalClosed(tree, undefined, false).size, 0);
  // The scene's own groups win.
  assertEquals([...arrivalClosed(tree, [{ labels: [1, 2], color: [1, 0, 0] }], false)], [find("Left ribs").id]);
  // More than 20 structures: folded to the systems, unless a brain.
  const big = Array.from({ length: 21 }, (_, i) => ({ labelValue: i + 1, structure: ["rib_left_1", "rib_left_2", "rib_right_1", "liver", "kidney_left", "spleen", "stomach"][i % 7], color: [0.2, 0.2, 0.2], visible: true }));
  const bigTree = buildSegmentTree(big);
  assertEquals(arrivalClosed(bigTree, undefined, false), overviewOf(bigTree));
  assertEquals(arrivalClosed(bigTree, undefined, true).size, 0);
  assertEquals([sceneGroups({}), sceneGroups({ mergedGroups: [] }), sceneGroups({ mergedGroups: "x" })], [undefined, undefined, undefined]);
  assertEquals(sceneGroups({ mergedGroups: [{ labels: [1], color: [0, 0, 0] }] }), [{ labels: [1], color: [0, 0, 0] }]);
});

Deno.test("segmentations panel: Remove from scene is the module's own registration -- listed once the panel registers it, it runs the panel's remove for each segmentation chosen; not listed where the module did not register it (piece B3)", async () => {
  // Where the Segmentations module does not run, page/main.ts registers no panel: the list stays without it.
  assertEquals(new ScanActions("segmentations").list().length, 0);
  const actions = new ScanActions("segmentations");
  const removed: string[] = [];
  addRemoveFromScene(actions, (id) => { removed.push(id); return Promise.resolve(); });
  const listed = actions.list();
  assertEquals(listed.map((a) => [a.owner, a.label]), [["the Segmentations module", "Remove from scene"]]);
  assertEquals(actions.for("any segmentation").map((a) => a.label), ["Remove from scene"]);
  await listed[0].run(["seg-1", "seg-2"]);
  assertEquals(removed, ["seg-1", "seg-2"]);
  // Registered twice (a second panel): refused, as the list refuses one label from two places.
  let refused = "";
  try { addRemoveFromScene(actions, () => Promise.resolve()); } catch (e) { refused = (e as Error).message; }
  assert(refused.includes("Remove from scene"), refused);
  // (Were the page to add it too, the list would refuse the second at the start, as above, and Albula would not start: the
  // WebKit checks start it.)
});

Deno.test("a row's actions: one that says every frame runs on each frame's it applies to, offered even when only another frame's needs it; any other on the one on screen (2026-12-21)", async () => {
  const actions = new ScanActions("segmentations");
  const ran: string[] = [];
  actions.add("Load / Save", { label: "Save to DICOM", title: "", everyFrame: true, appliesTo: (id) => id !== "f0", run: (ids) => { ran.push(`save ${ids}`); } });
  actions.add("Load / Save", { label: "Save as file…", title: "", run: (ids) => { ran.push(`file ${ids}`); } });
  let onScreen = "f0";
  const listed = actionsFor(actions, () => onScreen, ["f0", "f1", "f2"]);
  onScreen = "f2"; // the heart stepped while the menu was open: the one on screen at the click
  for (const a of listed) await a.run();
  assertEquals(ran.sort(), ["file f2", "save f1,f2"]);
  assertEquals(actionsFor(undefined, () => "f0", ["f0"]), []);
});
