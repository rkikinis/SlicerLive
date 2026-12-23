// THE SEGMENTATIONS OPEN NOW (segmentations/page/open-segmentations.ts; step 6 piece 1), tested on scans put into the core
// here (as the Scenes module's list puts them, which this module may not use), with label maps made on their grid.

import { Core, type Hold } from "../../core/core.ts";
import { SCAN, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData, standardRegistry } from "../../core/kinds.ts";
import { assert, assertEquals } from "../../core/testing.testing.ts";
import type { SegmentationToOpen } from "./declaration.ts";
import { MOST_STRUCTURES, OpenSegmentations } from "./open-segmentations.ts";
import { setShadingVersion } from "../shared/anatomy/shading-versions.ts";
import { LATEST_PALETTE, setPaletteVersion } from "../shared/anatomy/palettes.ts";
import { addTerm, newTerminology } from "../shared/anatomy/terminology.ts";

const users = (core: Core, id: string) => core.ledger().find((r) => r.id === id)?.users ?? [];

/** Two scans of one grid, each held as the Scenes module's list holds one; `close` lets go of a scan as that list does. */
function scansIn(core: Core) {
  const dims: [number, number, number] = [16, 12, 10];
  const ijkToRAS = [0.9, 0, 0, -7, 0, 0.9, 0, -5, 0, 0, 1.2, 3, 0, 0, 0, 1];
  const holds = new Map<string, Hold>();
  for (let i = 0; i < 2; i++) {
    const a = core.add(SCAN.name, { voxels: new Int16Array(dims[0] * dims[1] * dims[2]), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, `scan ${i}`);
    assert(a.ok, JSON.stringify(a));
    holds.set(a.id, a.hold);
  }
  return { ids: [...holds.keys()], dims, close: (id: string) => core.release(holds.get(id)!) };
}

function setup() {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const scans = scansIn(core);
  const scan = scans.ids[0];
  const n = scans.dims[0] * scans.dims[1] * scans.dims[2];
  const labels = new Uint8Array(n);
  labels[0] = 1; labels[1] = 2; labels[n - 1] = 2;
  const handed = (o: Partial<SegmentationToOpen> = {}): SegmentationToOpen => ({
    scan, name: "two structures", layers: [labels.slice()], visible: true, visible3D: false, opacity: 0.8, database: "Test", series: "2.25.seg",
    structures: [
      { value: 1, name: "Liver", color: [1, 0, 0], visible: true, opacity: 1, kept: { fileCodes: { type: { scheme: "SCT", value: "10200004" } } } },
      { value: 2, name: "Spleen", color: [0, 0.5, 1], visible: false, opacity: 0.4, kept: {} },
    ],
    kept: { model: "ts:total", referenceImage: "n6" },
    ...o,
  });
  return { core, scans, segs, scan, n, labels, handed };
}

Deno.test("segmentations open: one is put into the core on its scan, its labels and names as plain data, how it is shown as appearance, held by the list; what is medical stays in the list", () => {
  const { core, segs, scan, labels, handed } = setup();
  let changes = 0;
  segs.onChange(() => changes++);
  const r = segs.open(handed());
  assert(r.ok, JSON.stringify(r));
  assertEquals(changes, 1);
  const g = core.use<SegmentationData>(r.open.segmentation, "test")!, d = core.use<SegmentationDisplayData>(r.open.display, "test")!;
  assertEquals([g.kind, d.kind], [SEGMENTATION.name, SEGMENTATION_DISPLAY.name]);
  assertEquals(g.data.voxels, labels);
  // The same label map handed again is copied, so closing one leaves the other's labels whole.
  const same = handed(), first = segs.open(same), second = segs.open({ ...same, series: "2.25.again" });
  assert(first.ok && second.ok);
  segs.close(first.open.segmentation);
  const left = core.use<SegmentationData>(second.open.segmentation, "test")!;
  assertEquals(left.data.voxels, labels);
  core.release(left.hold);
  assertEquals([g.data.scan, g.data.structures], [scan, [{ value: 1, name: "Liver" }, { value: 2, name: "Spleen" }]]);
  // Each structure's finish under the shading version in use, Per tissue (version 1's default): the liver and the spleen,
  // Michael Halle's organ capsule (step 6 piece 3b).
  assertEquals(d.data, { visible: 1, visible3D: 0, opacity: 0.8, colors: [1, 0, 0, 0, 0.5, 1], structureVisible: [1, 0], structureOpacity: [1, 0.4], order: 0, foldColors: [-1, -1, -1, -1, -1, -1], finishes: [0.42, 1.4, 0.8, 0.08, 0, 0.45, 0, 0.42, 1.4, 0.8, 0.08, 0, 0.45, 0] });
  // Nothing medical in the core: no codes, no model.
  assert(!JSON.stringify(core.ledger()).includes("10200004") && !JSON.stringify(g.data.structures).includes("SCT"));
  assertEquals(segs.list()[0].structures[0].kept, { fileCodes: { type: { scheme: "SCT", value: "10200004" } } });
  assertEquals(segs.list()[0].kept, { model: "ts:total", referenceImage: "n6" });
  assertEquals(segs.nameOf(r.open.segmentation), "two structures");
  core.release(g.hold); core.release(d.hold);
  assertEquals(users(core, r.open.segmentation), ["the Segmentations module"]);
});

Deno.test("segmentations open: any number, on one scan or several; refused in plain words when its labels do not fit its scan, its scan is not open, its numbers repeat or it has more structures than version 1 showed", () => {
  const { segs, scans, handed, n } = setup();
  for (let i = 0; i < 4; i++) assert(segs.open(handed({ series: `2.25.seg${i}` })).ok);
  const other = scans.ids[1]; // a second scan, the same grid
  assert(segs.open(handed({ scan: other })).ok);
  assertEquals(segs.list().length, 5);
  const no = (o: Partial<SegmentationToOpen>) => { const r = segs.open(handed(o)); assert(!r.ok); return r.why; };
  assertEquals(no({ layers: [new Uint8Array(n - 1)] }), "Its labels do not fit the scan it was drawn on");
  assertEquals(no({ layers: [] }), "Its labels do not fit the scan it was drawn on");
  assertEquals(no({ scan: "scan-999" }), "The scan it was drawn on is not open");
  assertEquals(no({ structures: [{ value: 3, name: "a", color: [0, 0, 0], visible: true, opacity: 1, kept: {} }, { value: 3, name: "b", color: [0, 0, 0], visible: true, opacity: 1, kept: {} }] }),
    "Its file is damaged: a structure is numbered twice, or outside 1 to 255");
  const many = Array.from({ length: MOST_STRUCTURES + 1 }, (_, i) => ({ value: (i % 255) + 1, name: `s${i}`, color: [0, 0, 0] as [number, number, number], visible: true, opacity: 1, kept: {} }));
  assert(/at most 255/.test(no({ structures: many })));
  assertEquals(segs.list().length, 5);
});

Deno.test("segmentations open: a close tells whoever shows it first, then lets go; a segmentation goes when its scan does, and the others stay", () => {
  const { core, segs, scans, handed } = setup();
  const a = segs.open(handed()), b = segs.open(handed({ scan: scans.ids[1], series: "2.25.other" }));
  assert(a.ok && b.ok);
  const told: string[] = [];
  segs.onClosing((s) => told.push(`${s} ${core.nameOf(s) ? "still held" : "gone"}`));
  assert(segs.close(a.open.segmentation).ok);
  assertEquals(told, [`${a.open.segmentation} still held`]);
  assert(!core.ledger().some((r) => r.id === a.open.segmentation || r.id === a.open.display));
  assert(!segs.close(a.open.segmentation).ok);
  const c = segs.open(handed());
  assert(c.ok);
  // The first volume closed: its segmentation goes with it; the one on the second volume stays.
  scans.close(scans.ids[0]);
  assertEquals(segs.list().map((s) => s.segmentation), [b.open.segmentation]);
  assert(!core.ledger().some((r) => r.id === c.open.segmentation));
});

Deno.test("segmentations open: the data probe names the structure under the pointer in each segmentation shown, with its color, voxel and number; a structure switched off, or a segmentation not shown, reads as nothing; what is not there is one line (version 1's probe)", () => {
  const { core, segs, handed } = setup();
  const a = segs.open(handed());
  assert(a.ok);
  // Voxel 0 is structure 1 (Liver); the scan's first voxel's center is at (-7, -5, 3).
  const at0: [number, number, number] = [-7, -5, 3];
  const rows = segs.probeRows(at0);
  assertEquals(rows.map((r) => [r.text, r.source, r.ijk]), [["Liver · 1 mm³", "two structures · label 1", [0, 0, 0]]]);
  assertEquals(rows[0].color, [1, 0, 0]);
  // On a solid structure in 3D (step 6 piece 3a): only the segmentations the solid look drew there are named, whether or
  // not they are shown in the slices; a structure fully see-through is not drawn in 3D and reads as nothing there.
  const shown = segs.list()[0];
  const look = core.use<SegmentationDisplayData>(shown.display, "test")!;
  assertEquals(segs.probeRows(at0, []), []);
  assert(core.setAppearance(shown.display, { visible: 0 }, "test").ok);
  assertEquals(segs.probeRows(at0, [shown.segmentation]).map((r) => r.text), ["Liver · 1 mm³"]);
  assertEquals(segs.probeRows(at0), []);
  assert(core.setAppearance(shown.display, { visible: 1, structureOpacity: look.data.structureOpacity.map((x, i) => i === 0 ? 0 : x) }, "test").ok);
  assertEquals(segs.probeRows(at0, [shown.segmentation]).map((r) => r.text), ["no structure here"]);
  assertEquals(segs.probeRows(at0).map((r) => r.text), ["Liver · 1 mm³"]);
  assert(core.setAppearance(shown.display, { structureOpacity: look.data.structureOpacity.map(() => 1) }, "test").ok);
  core.release(look.hold);
  // Voxel 1 is Spleen, switched off in the handed look: nothing there.
  const at1: [number, number, number] = [-7 + 0.9, -5, 3];
  assertEquals(segs.probeRows(at1).map((r) => [r.text, r.source]), [["no structure here", "1 segmentation looked at"]]);
  // A second segmentation: one found, one with nothing there.
  const b = segs.open(handed({ series: "2.25.other", layers: [new Uint8Array(16 * 12 * 10)] }));
  assert(b.ok);
  assertEquals(segs.probeRows(at0).map((r) => r.text), ["Liver · 1 mm³", "no other structure here"]);
  assertEquals(segs.probeRows(at1).map((r) => [r.text, r.source, r.none]), [["no structure here", "2 segmentations looked at", true]]);
  // Outside their grids: none looked at, nothing said (version 1).
  assertEquals(segs.probeRows([100, 100, 100]), []);
  // Not shown in the slices: not looked at.
  assert(core.setAppearance(b.open.display, { visible: 0 }, "test").ok);
  assert(core.setAppearance(a.open.display, { visible: 0 }, "test").ok);
  assertEquals(segs.probeRows(at0), []);
});

Deno.test("segmentations open: drawn in version 1's order: by the scan they lie on, the one with more labeled voxels behind, equal ones as opened", () => {
  const { segs, scans, handed, n } = setup();
  const filled = (k: number) => { const l = new Uint8Array(n); for (let i = 0; i < k * 7; i += 7) l[i] = 1; return [l]; };
  const small = segs.open(handed({ series: "small", layers: filled(3) }));
  const other = segs.open(handed({ series: "other scan", scan: scans.ids[1], layers: filled(50) }));
  const big = segs.open(handed({ series: "big", layers: filled(40) }));
  const small2 = segs.open(handed({ series: "small too", layers: filled(3) }));
  assert(small.ok && other.ok && big.ok && small2.ok);
  assertEquals(segs.inDrawOrder().map((s) => s.series), ["big", "small", "small too", "other scan"]);
});

Deno.test("segmentations open: the drawing order is put in the core, where the Scenes list reads it and a drag there changes it; a scene's own order wins where every segmentation of the scan has one (version 1's zOrder)", () => {
  const { core, segs, handed, n } = setup();
  const filled = (k: number) => { const l = new Uint8Array(n); for (let i = 0; i < k * 7; i += 7) l[i] = 1; return [l]; };
  const small = segs.open(handed({ series: "small", layers: filled(3) }));
  const big = segs.open(handed({ series: "big", layers: filled(40) }));
  assert(small.ok && big.ok);
  const orderOf = (id: string) => segs.lookOf(id)?.order;
  assertEquals([orderOf(big.open.segmentation), orderOf(small.open.segmentation)], [0, 1]);
  // A drag in the Scenes list sets the places in the core, asking no module: the list follows and says so.
  let told = 0;
  segs.onChange(() => told++);
  assert(core.setAppearance(big.open.display, { order: 1 }, "the Scenes module").ok);
  assert(core.setAppearance(small.open.display, { order: 0 }, "the Scenes module").ok);
  assertEquals(segs.inDrawOrder().map((s) => s.series), ["small", "big"]);
  assertEquals(told, 2);
  // A scene that gives every one of a scan its zOrder: that order, whatever their sizes.
  const fresh = setup();
  const a = fresh.segs.open(fresh.handed({ series: "a", layers: filled(40), kept: { zOrder: 1 } }));
  const b = fresh.segs.open(fresh.handed({ series: "b", layers: filled(3), kept: { zOrder: 0 } }));
  assert(a.ok && b.ok);
  assertEquals(fresh.segs.inDrawOrder().map((s) => s.series), ["b", "a"]);
  // One without: in front of every larger one, the scene's order of the others kept (step 7 piece 7; version 1 put all in
  // size order again, ["a", "c", "b"], undoing the scene's: the critic of piece 7, finding 1).
  assert(fresh.segs.open(fresh.handed({ series: "c", layers: filled(10) })).ok);
  assertEquals(fresh.segs.inDrawOrder().map((s) => s.series), ["b", "a", "c"]);
  // Opened one after another without an order: by size, as before.
  const plain = setup();
  for (const [series, k] of [["m", 10], ["s", 3], ["l", 40]] as const) assert(plain.segs.open(plain.handed({ series, layers: filled(k) })).ok);
  assertEquals(plain.segs.inDrawOrder().map((s) => s.series), ["l", "m", "s"]);
});

Deno.test("segmentations open: a scene's folded groups are drawn in one color each (version 1's mergedGroups), the structure keeping its own; the panel's folding replaces them and is kept for saving", () => {
  const { segs, handed } = setup();
  const r = segs.open(handed({ kept: { mergedGroups: [{ labels: [1, 2], color: [0.5, 0.25, 0] }] } }));
  assert(r.ok);
  const id = r.open.segmentation;
  assertEquals(segs.lookOf(id)?.foldColors, [0.5, 0.25, 0, 0.5, 0.25, 0]);
  assertEquals(segs.lookOf(id)?.colors, [1, 0, 0, 0, 0.5, 1]);
  // A color written from 0 to 255 is read as such; a group that holds a number not here leaves it out.
  assert(segs.setFolds(id, [{ labels: [2, 9], color: [255, 0, 51] }]).ok);
  assertEquals(segs.lookOf(id)?.foldColors, [-1, -1, -1, 1, 0, 0.2]);
  assertEquals(segs.list()[0].kept.mergedGroups, [{ labels: [2, 9], color: [255, 0, 51] }]);
  assert(segs.setFolds(id, []).ok);
  assertEquals(segs.lookOf(id)?.foldColors, [-1, -1, -1, -1, -1, -1]);
  // Another version of the scene opened over it puts its groups back.
  assert(segs.restyle(id, { structures: [], kept: { mergedGroups: [{ labels: [1], color: [0, 1, 0] }] } }).ok);
  assertEquals(segs.lookOf(id)?.foldColors, [0, 1, 0, -1, -1, -1]);
});

Deno.test("segmentations open: the panel's eye hides one in the slices and 3D and shows it again with 3D as it was (version 1); renamed in the core, said to whoever lists them", () => {
  const { core, segs, handed } = setup();
  const r = segs.open(handed({ visible3D: true }));
  assert(r.ok);
  const id = r.open.segmentation;
  assert(segs.setShown(id, false).ok);
  assertEquals([segs.lookOf(id)?.visible, segs.lookOf(id)?.visible3D], [0, 0]);
  assert(segs.setShown(id, true).ok);
  assertEquals([segs.lookOf(id)?.visible, segs.lookOf(id)?.visible3D], [1, 1]);
  // Shown in the slices only: stays so.
  assert(core.setAppearance(r.open.display, { visible3D: 0 }, "the Scenes module").ok);
  assert(segs.setShown(id, false).ok && segs.setShown(id, true).ok);
  assertEquals([segs.lookOf(id)?.visible, segs.lookOf(id)?.visible3D], [1, 0]);
  // Shown in 3D only (as one opened in Two Studies starts): hidden, then shown in 3D only again (the UI critic of
  // 2026-12-11, finding 1).
  assert(core.setAppearance(r.open.display, { visible: 0, visible3D: 1 }, "the test").ok);
  assert(segs.setShown(id, false).ok);
  assertEquals([segs.lookOf(id)?.visible, segs.lookOf(id)?.visible3D], [0, 0]);
  assert(segs.setShown(id, true).ok);
  assertEquals([segs.lookOf(id)?.visible, segs.lookOf(id)?.visible3D], [0, 1]);
  let told = 0;
  segs.onChange(() => told++);
  assert(segs.rename(id, "  my liver  ").ok);
  assertEquals([core.nameOf(id), told], ["my liver", 1]);
  assert(!segs.rename(id, "   ").ok);
  // Renamed in the core by the Scenes list: said too.
  assert(core.rename(id, "the liver", "the Scenes module").ok);
  assertEquals([segs.nameOf(id), told], ["the liver", 2]);
});

Deno.test("segmentations open: the panel's eye on one a scene saved hidden everywhere shows it in 3D, in the slices too only when the scene does not say (Ron, 2026-12-12: off in the slices by default; Ron, 2026-12-21, an open eye and nothing in 3D: \"something is rotten\"; it had stayed out of 3D when the scene said 3D off); one saved in the slices only stays so", () => {
  const { core, segs, handed } = setup();
  const off = segs.open(handed({ series: "off", visible: false, visible3D: false }));
  const unsaid = segs.open(handed({ series: "unsaid", visible: false, visible3D: undefined }));
  assert(off.ok && unsaid.ok);
  assertEquals(segs.lookOf(unsaid.open.segmentation)?.visible3D, 0);
  assert(segs.setShown(off.open.segmentation, true).ok && segs.setShown(unsaid.open.segmentation, true).ok);
  assertEquals([segs.lookOf(off.open.segmentation)?.visible3D, segs.lookOf(unsaid.open.segmentation)?.visible3D], [1, 1]);
  assertEquals([segs.lookOf(off.open.segmentation)?.visible, segs.lookOf(unsaid.open.segmentation)?.visible], [0, 1]);
  // Shown and hidden by another list, the eye's memory is over: last seen in 3D, it comes back there (the critic of
  // 2026-12-21, finding 4).
  const other = segs.open(handed({ series: "other", visible: true, visible3D: false }));
  assert(other.ok && segs.setShown(other.open.segmentation, false).ok);
  for (const on of [1, 0]) assert(core.setAppearance(other.open.display, { visible3D: on }, "the Scenes module").ok);
  assert(segs.setShown(other.open.segmentation, true).ok);
  assertEquals(segs.lookOf(other.open.segmentation)?.visible3D, 1);
  const slices = segs.open(handed({ series: "slices", visible: true, visible3D: false }));
  assert(slices.ok && segs.setShown(slices.open.segmentation, false).ok && segs.setShown(slices.open.segmentation, false).ok && segs.setShown(slices.open.segmentation, true).ok);
  assertEquals([segs.lookOf(slices.open.segmentation)?.visible, segs.lookOf(slices.open.segmentation)?.visible3D], [1, 0], "hidden twice, its memory kept");
  // A structure's color changed leaves 3D as it is (2026-12-21: it turned 3D on).
  assert(segs.restyle(slices.open.segmentation, { structures: [{ value: segs.stateOf(slices.open.segmentation)!.structures[0].value, color: [0, 1, 0] }] }).ok);
  assertEquals(segs.lookOf(slices.open.segmentation)?.visible3D, 0);
  // Shown with 3D not said, hidden with the eye and shown again: 3D on, as version 1.
  const shown = segs.open(handed({ series: "shown", visible: true, visible3D: undefined }));
  assert(shown.ok && segs.setShown(shown.open.segmentation, false).ok && segs.setShown(shown.open.segmentation, true).ok);
  assertEquals(segs.lookOf(shown.open.segmentation)?.visible3D, 1);
});

Deno.test("segmentations open: colors other than Albula's are found, and Use Albula's colors brings them to the scheme, the segmentation then following it (version 1's useCurrentColors)", async () => {
  const { segs, handed } = setup();
  const { paletteVersion } = await import("../shared/anatomy/palettes.ts");
  // A liver in pure blue and a structure no scheme knows: the liver differs; the unknown keeps its color.
  const r = segs.open(handed({ structures: [
    { value: 1, name: "Liver", color: [0, 0, 1], visible: true, opacity: 1, kept: { structure: "liver" } },
    { value: 2, name: "Something of ours", color: [0.2, 0.3, 0.4], visible: true, opacity: 1, kept: {} },
  ] }));
  assert(r.ok);
  const off = segs.offScheme();
  assertEquals(off.map((o) => [o.segmentation, o.differ]), [[r.open.segmentation, 1]]);
  assertEquals(segs.useAlbulaColors(r.open.segmentation), 1);
  assertEquals(segs.offScheme(), []);
  assertEquals(segs.lookOf(r.open.segmentation)?.colors.slice(3), [0.2, 0.3, 0.4], "a structure the scheme does not know keeps its color");
  assertEquals(segs.list()[0].kept.colorScheme, paletteVersion());
});

Deno.test("segmentations open: Use Albula's colors undone puts back what it changed and the scheme mark; a structure recolored since is left alone; nothing to undo once the segmentation is closed (Ron, 2026-11-24)", () => {
  const { segs, handed } = setup();
  const two = () => segs.open(handed({ structures: [
    { value: 1, name: "Liver", color: [0, 0, 1], visible: true, opacity: 1, kept: { structure: "liver" } },
    { value: 2, name: "Spleen", color: [1, 1, 0], visible: true, opacity: 1, kept: { structure: "spleen" } },
  ] }));
  const r = two();
  assert(r.ok);
  const id = r.open.segmentation;
  assertEquals(segs.colorsToPutBack(), 0);
  // Without `undoable` (an opening bringing Albula's own file to the scheme) nothing is kept for an undo.
  assertEquals(segs.useAlbulaColors(id, true), 2);
  assertEquals(segs.colorsToPutBack(), 2);
  // The spleen recolored by hand since: only the liver is put back.
  assert(segs.restyle(id, { structures: [{ value: 2, color: [0.3, 0.3, 0.3] }] }).ok);
  assertEquals(segs.colorsToPutBack(), 1);
  assertEquals(segs.putColorsBack(), 1);
  assertEquals(segs.lookOf(id)?.colors, [0, 0, 1, 0.3, 0.3, 0.3]);
  assertEquals("colorScheme" in segs.list()[0].kept, false, "the scheme mark as it was");
  assertEquals([segs.colorsToPutBack(), segs.putColorsBack()], [0, 0]);
  // Closed after Use: nothing left to undo.
  assertEquals(segs.useAlbulaColors(id, true), 2);
  assert(segs.close(id).ok);
  assertEquals(segs.colorsToPutBack(), 0);
});

Deno.test("segmentations open: Named in reads a segmentation in a terminology loaded; New term… names chosen structures in the core, with the term's color and key (version 1's)", async () => {
  const { core, segs, handed } = setup();
  const { newTerminology, addTerm } = await import("../shared/anatomy/terminology.ts");
  const r = segs.open(handed());
  assert(r.ok);
  const id = r.open.segmentation;
  assert(!segs.setNamedIn(id, "nothing-loaded").ok);
  const src = newTerminology("terminology-user-test", "Your terms");
  const entry = addTerm(src, { name: "My lesion", category: "Lesions", rgb: [200, 30, 40] });
  segs.terms.register(src);
  assert(segs.setNamedIn(id, src.id).ok);
  assertEquals(segs.namedIn(id), src.id);
  assert(segs.nameStructures(id, [2], { name: entry.name, color: [200 / 255, 30 / 255, 40 / 255], structure: entry.key }).ok);
  const g = core.use<SegmentationData>(id, "test")!;
  assertEquals(g.data.structures.map((x) => x.name), ["Liver", "My lesion"]);
  core.release(g.hold);
  assertEquals(segs.list()[0].structures[1].kept.structure, entry.key);
  assertEquals(segs.lookOf(id)?.colors.slice(3).map((c) => Math.round(c * 255)), [200, 30, 40]);
  assert(!segs.nameStructures(id, [9], { name: "x", color: [0, 0, 0], structure: "x" }).ok, "a structure it does not have");
  assert(segs.setNamedIn(id, undefined).ok);
  assertEquals(segs.namedIn(id), undefined);
});

Deno.test("segmentations open: a structure named with a term of the person's own is in Albula's colors when it has the term's color (version 1 consulted the terms loaded)", async () => {
  const { segs, handed } = setup();
  const { newTerminology, addTerm } = await import("../shared/anatomy/terminology.ts");
  const r = segs.open(handed({ structures: [{ value: 1, name: "Liver", color: [0.6, 0.3, 0.2], visible: true, opacity: 1, kept: { structure: "liver", fileLabel: "liver" } }] }));
  assert(r.ok);
  const src = newTerminology("terminology-user-colors", "Your terms");
  const e = addTerm(src, { name: "Odd lobe", category: "Liver", rgb: [10, 200, 30] });
  segs.terms.register(src);
  assert(segs.nameStructures(r.open.segmentation, [1], { name: e.name, color: [10 / 255, 200 / 255, 30 / 255], structure: e.key }).ok);
  assertEquals(segs.offScheme(), []);
});

Deno.test("segmentations open: each structure's finish follows the shading version, Uniform none, Per tissue its tissue's; a structure the tables do not know has none; a terminology registered reads every open one again (step 6 piece 3b; version 1's shading versions)", () => {
  const { core, segs, handed } = setup();
  const r = segs.open(handed({ structures: [
    { value: 1, name: "Liver", color: [1, 0, 0], visible: true, opacity: 1, kept: {} },
    { value: 2, name: "Something nobody named", color: [0, 0.5, 1], visible: true, opacity: 1, kept: {} },
  ] }));
  assert(r.ok);
  const look = core.use<SegmentationDisplayData>(r.open.display, "test")!;
  const now = () => core.read<SegmentationDisplayData>(look.hold)!.data.finishes;
  const none = [-1, -1, -1, -1, -1, -1, -1];
  assertEquals(now(), [0.42, 1.4, 0.8, 0.08, 0, 0.45, 0, ...none]);
  setShadingVersion(1);
  assertEquals(now(), [...none, ...none]);
  setShadingVersion(2);
  assertEquals(now()?.slice(0, 7), [0.42, 1.4, 0.8, 0.08, 0, 0.45, 0]);
  // The finish follows the shading version's table, whatever color scheme is in use (version 1's; critic 2026-11-22, piece
  // 3b-1a, finding 4: under scheme 1, the scheme's own table has no finishes).
  setPaletteVersion(1);
  segs.registerTerms(newTerminology("terminology-nothing", "Nothing"));
  assertEquals(now()?.slice(0, 7), [0.42, 1.4, 0.8, 0.08, 0, 0.45, 0]);
  setPaletteVersion(LATEST_PALETTE);
  // A terminology registered that names a structure otherwise (New term…; the critic's case): every open segmentation's
  // finishes are read again, not only the one renamed (finding 1). The lung lobe's finish (spongy) goes, the person's own
  // term having none.
  const lung = { value: 1, name: "Upper lobe of lung, left", color: [1, 0, 0] as [number, number, number], visible: true, opacity: 1, kept: {} };
  const other = segs.open(handed({ series: "2.25.other", structures: [lung, { ...lung, value: 2, name: "Liver" }] }));
  assert(other.ok);
  const lungLook = core.use<SegmentationDisplayData>(other.open.display, "test")!;
  assertEquals(lungLook.data.finishes?.slice(0, 7), [0.7, 1.38, 0.4, 0.2, 0, 0.55, 0]);
  const src = newTerminology("terminology-user-lung", "Your terms");
  addTerm(src, { name: "Upper lobe of lung, left", category: "Mine", rgb: [10, 20, 30] });
  segs.registerTerms(src);
  assertEquals(core.read<SegmentationDisplayData>(lungLook.hold)!.data.finishes?.slice(0, 7), none);
  core.release(lungLook.hold);
  core.release(look.hold);
});

Deno.test("segmentations open: one opened alone that Albula wrote in an earlier color scheme takes the scheme in use; another program's file, or a scene's, keeps its colors (step 6 piece 5b; version 1's followAlbulaColors)", async () => {
  const { schemeColors } = await import("../shared/anatomy/scheme-colors.ts");
  const { atPaletteVersion, LATEST_PALETTE: latest } = await import("../shared/anatomy/palettes.ts");
  // A structure whose color an earlier scheme gave otherwise than the scheme in use, found from the schemes themselves.
  const names = ["CSF", "Left-Lateral-Ventricle", "Right-Lateral-Ventricle", "3rd-Ventricle", "4th-Ventricle", "Brain-Stem", "Liver", "Spleen", "Aorta", "Heart"];
  let found: { name: string; then: number[]; now: number[] } | undefined;
  for (let v = 1; v < latest && !found; v++) {
    for (const name of names) {
      const seg = [{ labelValue: 1, name, color: [0, 0, 0] as [number, number, number] }];
      const then = atPaletteVersion(v, () => schemeColors(seg))[0], now = schemeColors(seg)[0];
      if (then && now && then.some((c, k) => Math.abs(c - now[k]) > 0.05)) { found = { name, then, now }; break; }
    }
  }
  assert(found, "no structure changed color between the schemes");
  const { core, segs, handed } = setup();
  const one = (followAlbulaColors: boolean, writtenBy: string | undefined, series: string) => {
    const r = segs.open({
      ...handed({ series, structures: [{ value: 1, name: found!.name, color: found!.then as [number, number, number], visible: true, opacity: 1, kept: {} }] }),
      kept: { colorScheme: "file", ...(writtenBy ? { origin: { writtenBy } } : {}) }, fromFile: followAlbulaColors,
    });
    assert(r.ok);
    return segs.lookOf(r.open.segmentation)!.colors.slice(0, 3);
  };
  const near = (a: number[], b: number[]) => a.every((c, k) => Math.abs(c - b[k]) < 0.02);
  assert(near(one(true, "SlicerAlbula", "2.25.a"), found.now), "Albula's own file did not take the scheme in use");
  assert(near(one(true, "Another program", "2.25.b"), found.then), "another program's colors were changed");
  assert(near(one(false, "SlicerAlbula", "2.25.c"), found.then), "a scene's colors were changed");
  void core;
});

Deno.test("segmentations open: a file opened alone is named as version 1 named a load: FreeSurfer's table first for a FreeSurfer model (its brainstem in the brain), the catalog's name, the key kept; a scene's names stay (critic 2026-11-22, piece 5b, finding 1)", async () => {
  const { freesurferStructureByName, lookupStructure } = await import("../shared/anatomy/segment-naming.ts");
  const fs = freesurferStructureByName("Brain-Stem"), plain = lookupStructure("Brain-Stem");
  assert(fs?.key, "FreeSurfer's table names Brain-Stem");
  const { segs, handed } = setup();
  const open = (fromFile: boolean, model: string, series: string) => {
    const r = segs.open({ ...handed({ series, structures: [{ value: 1, name: "Brain-Stem", color: [1, 1, 1], visible: true, opacity: 1, kept: { fileLabel: "Brain-Stem" } }] }), kept: { model }, fromFile });
    assert(r.ok);
    return segs.list().find((x) => x.segmentation === r.open.segmentation)!.structures[0];
  };
  const a = open(true, "fastsurfer:asegdkt", "2.25.fs");
  assertEquals([a.name, a.kept.structure], [fs!.name, fs!.key]);
  // Another model: the catalog's own answer (which may be another structure for the same name).
  const b = open(true, "ts:total", "2.25.ts");
  assertEquals(b.kept.structure, plain?.key);
  // A scene's: the name it was saved with, no key added.
  const c = open(false, "fastsurfer:asegdkt", "2.25.scene");
  assertEquals([c.name, "structure" in c.kept], ["Brain-Stem", false]);
});

Deno.test("segmentations open, version 9: one with no series is unsaved and said as unsaved work; toSave gives it as a save writes it (its codes as version 1 gave them, the network's names, a copy of its labels, what made it); savedAs makes it the database's", async () => {
  const { core, segs, scan, labels, handed } = setup();
  const { unsavedWork } = await import("../../core/unsaved-work.ts");
  const run = { server: "haversack", task: "ts:total", engine: "nnunetv2", job: "j1" };
  const opened = segs.open(handed({
    name: "ts:total of CT", series: "",
    structures: [
      // Known to the catalog by its name: the catalog's codes, not its file's.
      { value: 1, name: "Liver", color: [1, 0, 0], visible: true, opacity: 1, kept: { fileLabel: "liver", networkName: "liver", fileCodes: { type: { scheme: "XX", value: "1" } } } },
      // Unknown: its file's codes, version 1's way.
      { value: 2, name: "Blob", color: [0, 0.5, 1], visible: true, opacity: 1, kept: { fileLabel: "blob", networkName: "blob", fileCodes: { type: { scheme: "SCT", value: "123", meaning: "Blob thing" }, modifier: { scheme: "SCT", value: "7771000", meaning: "Left" }, category: { scheme: "SCT", value: "1", meaning: "Tissue" } } } },
    ],
    kept: { model: "ts:total", origin: { madeBy: "haversack", aiRun: "r1", task: "ts:total", algorithmType: "AUTOMATIC", run } },
  }));
  assert(opened.ok, JSON.stringify(opened));
  const id = opened.open.segmentation;
  // A second one, from a database: saved.
  const other = segs.open(handed());
  assert(other.ok);
  assertEquals(segs.unsaved().map((x) => x.segmentation), [id]);
  assert(unsavedWork().some((w) => w.includes("“ts:total of CT”, a segmentation not saved in a database (it cannot be saved while Load / Save is switched off)")), JSON.stringify(unsavedWork()));
  const t = segs.toSave(id);
  assert(t.ok, JSON.stringify(t));
  const save = t.save;
  assertEquals([save.scan, save.name, save.dims], [scan, "ts:total of CT", [16, 12, 10]]);
  assertEquals(save.labels, labels);
  // A copy: the core's own memory is not handed out.
  const g = core.use<SegmentationData>(id, "test")!;
  assert(save.labels.buffer !== g.data.layers[0].buffer);
  core.release(g.hold);
  assertEquals([save.algorithmName, save.algorithmType, save.run], ["ts:total", "AUTOMATIC", run]);
  assert(save.codeTables?.length, "the code tables of the network's naming");
  const [liver, blob] = save.structures;
  assertEquals([liver.labelValue, liver.name, liver.color, liver.networkName], [1, "Liver", [1, 0, 0], "liver"]);
  assert(liver.code && !liver.code.startsWith("XX"), `the catalog's code for the liver: ${liver.code}`);
  assertEquals(blob, { labelValue: 2, name: "Blob", color: [0, 0.5, 1], code: "SCT:123", type: "Blob thing", mod: "Left", category: "Tissue", networkName: "blob" });
  // Overlapping structures (a second label map): not yet.
  const two = segs.open(handed({ series: "", layers: [labels.slice(), labels.slice()] }));
  assert(two.ok);
  const refused = segs.toSave(two.open.segmentation);
  assert(!refused.ok && /overlap/.test(refused.why));
  segs.close(two.open.segmentation);
  // Saved: the database's series, its DICOM identity, its name as stored; no longer unsaved.
  assert(!segs.savedAs(id, { database: "Main", series: "not a uid", study: "1.2", sop: "1.3", sopClass: "1.2.840.10008.5.1.4.1.1.66.4", name: "x" }).ok);
  const r = segs.savedAs(id, { database: "Main", series: "2.25.11", study: "2.25.12", sop: "2.25.13", sopClass: "1.2.840.10008.5.1.4.1.1.66.4", name: "ts:total of CT (2)" });
  assert(r.ok, JSON.stringify(r));
  const now = segs.list().find((x) => x.segmentation === id)!;
  assertEquals(now.database, "Main");
  assertEquals([now.series, segs.nameOf(id), now.kept.dicom], ["2.25.11", "ts:total of CT (2)", { kind: "dicom-seg", seriesInstanceUID: "2.25.11", studyInstanceUID: "2.25.12", sopClassUID: "1.2.840.10008.5.1.4.1.1.66.4", instances: ["2.25.13"] }]);
  assertEquals(segs.unsaved(), []);
  assert(!unsavedWork().some((w) => w.includes("ts:total of CT")));
  // Its structures as the written file holds them: the name written as the file's label; the opened file's codes gone;
  // the network's name kept (the critic, finding 5).
  assertEquals(segs.stateOf(id)!.structures.map((x) => x.kept), [{ networkName: "liver", fileLabel: "Liver" }, { networkName: "blob", fileLabel: "Blob" }]);
  // THE SAVE THE UNSAVED WORK OFFERS (finding 8): Load / Save's, given and taken back; the words stay one entry.
  const { canSaveUnsavedWork } = await import("../../core/unsaved-work.ts");
  const again = segs.open(handed({ name: "unsaved again", series: "" }));
  assert(again.ok);
  segs.saveUnsavedWith(() => Promise.resolve(true));
  assert(canSaveUnsavedWork());
  // With a Save given, the words no longer say it cannot be saved (piece 4c-2).
  assertEquals(unsavedWork().filter((w) => w.includes("“unsaved again”")), ["“unsaved again”, a segmentation not saved in a database"]);
  segs.saveUnsavedWith(undefined);
  assertEquals(unsavedWork().filter((w) => w.includes("“unsaved again”")), ["“unsaved again”, a segmentation not saved in a database (it cannot be saved while Load / Save is switched off)"]);
  segs.closeAll();
});


Deno.test("segmentations open: from its file alone while the page says so (Two Studies), it starts off in the slices and on in 3D; a scene's opens as saved (Ron, 2026-12-11)", () => {
  const { core, segs, handed } = setup();
  segs.slicesOffAtOpen = () => true;
  const look = (id: string) => core.use<SegmentationDisplayData>(id, "test")!.data;
  const fromFile = segs.open(handed({ fromFile: true, visible: true, visible3D: undefined }));
  assert(fromFile.ok);
  assertEquals([look(fromFile.open.display).visible, look(fromFile.open.display).visible3D], [0, 1]);
  const scenes = segs.open(handed({ visible: true, visible3D: true, series: "2.25.scene" }));
  assert(scenes.ok);
  assertEquals([look(scenes.open.display).visible, look(scenes.open.display).visible3D], [1, 1]);
  segs.slicesOffAtOpen = () => false;
  const other = segs.open(handed({ fromFile: true, visible: true, visible3D: undefined, series: "2.25.other" }));
  assert(other.ok);
  assertEquals(look(other.open.display).visible, 1);
});

Deno.test("segmentations open: from its file, off in the slices in every layout; a lymph node network's stays in them (Ron, 2026-12-12)", () => {
  const { core, segs, handed } = setup();
  const look = (id: string) => core.use<SegmentationDisplayData>(id, "test")!.data;
  const organs = segs.open(handed({ fromFile: true, visible: true, visible3D: undefined }));
  assert(organs.ok);
  assertEquals([look(organs.open.display).visible, look(organs.open.display).visible3D], [0, 1]);
  const h = handed({ fromFile: true, visible: true, visible3D: undefined, series: "2.25.nodes" });
  const nodes = segs.open({ ...h, kept: { ...h.kept, model: "lnq:mediastinal" } });
  assert(nodes.ok);
  assertEquals(look(nodes.open.display).visible, 1);
});

Deno.test("segmentations open: an eye's click that shows always shows something: with every structure's eye closed they open; the eye of All structures brings a hidden one back with what was asked for alone (2026-12-21)", () => {
  const { segs, handed } = setup();
  const r = segs.open(handed({ visible: true, visible3D: true }));
  assert(r.ok);
  const id = r.open.segmentation, values = segs.stateOf(id)!.structures.map((x) => x.value);
  assert(values.length > 1);
  segs.restyle(id, { structures: values.map((value) => ({ value, visible: false })) });
  assert(segs.setShown(id, true).ok);
  assertEquals([segs.lookOf(id)?.visible, segs.lookOf(id)?.visible3D, segs.stateOf(id)!.structures.every((x) => x.visible)], [1, 1, true]);
  segs.setShown(id, false);
  assert(segs.showStructures(id, [values[0]]).ok);
  assertEquals([segs.lookOf(id)?.visible, segs.lookOf(id)?.visible3D, segs.stateOf(id)!.structures.map((x) => x.visible)], [1, 1, values.map((_v, i) => i === 0)]);
});
