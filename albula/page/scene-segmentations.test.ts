// A SCENE'S SEGMENTATIONS OPENED BY LOAD / SAVE INTO THE SEGMENTATIONS MODULE'S LIST (step 6 piece 1; critic 2026-11-21,
// qa/2026-11-21-step-6-piece-1.md finding 9: no test drove the opening). Here because it crosses modules, as the page puts them
// together: Load / Save's opening (load-save/page/scene-open.ts) with the real list and core, the database's read stood in
// for (its own test reads a real file: database/server/segmentation.test.ts).

import { Core, type Hold } from "../core/core.ts";
import { SCAN, type SegmentationData, type SegmentationDisplayData, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { askWith } from "../load-save/page/asks.ts";
import { openSceneSegmentations } from "../load-save/page/scene-open.ts";
import type { SceneParts } from "../load-save/shared/scene-form.ts";

const dims: [number, number, number] = [8, 8, 4];
const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const n = dims[0] * dims[1] * dims[2];

/** One CT open, as the Scenes module's list holds it; the database's read stood in for: two structures, 1 and 2. */
function world() {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const a = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "CT");
  if (!a.ok) throw new Error(a.reason);
  const scanHold: Hold = a.hold;
  const scanList = [{ scan: a.id, display: "d", database: "DB", series: "CT-SERIES", volume: 0, volumes: 1, label: "", patient: "", seriesName: "CT" }];
  const open = { list: () => scanList, nameOf: () => "CT", volumeOf: (s: string) => s === a.id ? { dims, ijkToRAS, data: new Int16Array(n), dtype: "<i2", name: "CT" } : undefined };
  let reads = 0, fail = false, segsOff = false, refuse: string | undefined;
  const file = [
    { value: 1, label: "liver", codes: { type: { scheme: "SCT", value: "10200004", meaning: "Liver" } }, color: [0.5, 0.2, 0.1], empty: false },
    { value: 2, label: "spleen", codes: { type: { scheme: "SCT", value: "78961009", meaning: "Spleen" } }, color: [0.1, 0.2, 0.5], empty: false },
  ];
  // deno-lint-ignore no-explicit-any
  askWith(((name: string) => {
    // Not started: the catalog's own words (core/services.ts notStarted, ask).
    if (name === "the segmentations open now") return () => { if (segsOff) throw new Error("“the segmentations open now” is not offered now: the Segmentations module does not run (it is switched off in Settings)."); return segs; };
    if (name === "read a segmentation onto a scan's grid") {
      return () => {
        reads++;
        if (fail) return Promise.reject(new Error("the network went away"));
        if (refuse) return Promise.resolve({ ok: false, why: refuse });
        const l = new Uint8Array(n);
        l[0] = 1; l[1] = 2;
        return Promise.resolve({ ok: true, layers: [l], structures: file, notes: [], ms: 1 });
      };
    }
    // The database holds no scores for this file (Albula starts with Smooth since 2026-11-27, so they are asked at opening).
    if (name === "read a segmentation's scores") return () => Promise.resolve({ ok: true, none: true });
    throw new Error(`not stood in for: ${name}`);
  }) as any);
  // deno-lint-ignore no-explicit-any
  const openIt = (p: SceneParts) => openSceneSegmentations(open as any, "DB", p);
  return { core, segs, scan: a.id, scanHold, openIt, reads: () => reads, failReads: () => { fail = true; }, refuseReads: (why: string) => { refuse = why; }, segmentationsOff: () => { segsOff = true; } };
}

const parts = (segments: Record<string, unknown>[], extra: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({
  holds: {
    n1: { id: "n1", type: "image", dicom: { seriesInstanceUID: "CT-SERIES" } },
    n2: { id: "n2", type: "segmentation", name: "organs", referenceImage: "n1", model: "ts:total", dicom: { seriesInstanceUID: "SEG-SERIES" }, segments, visible: true, ...extra },
    ...more,
  },
  shown: { nodes: {} },
}) as unknown as SceneParts;

const look = (w: ReturnType<typeof world>, i = 0) => {
  const s = w.segs.list()[i];
  const d = w.core.use<SegmentationDisplayData>(s.display, "test")!, g = w.core.use<SegmentationData>(s.segmentation, "test")!;
  const out = { display: d.data, structures: g.data.structures, kept: s.structures.map((x) => x.kept), node: s.kept };
  w.core.release(d.hold); w.core.release(g.hold);
  return out;
};

Deno.test("a scene's segmentation opened as version 1 merged it: the file's structures, the scene's name, color, visibility and opacity by number; a number the file lacks left out, one listed twice taken the first time; the file's codes kept", async () => {
  const w = world();
  const r = await w.openIt(parts([
    { labelValue: 1, name: "Liver", color: [1, 0, 0, 1], visible: true, opacity: 0.5, structure: "liver" },
    { labelValue: 1, name: "Liver again", color: [0, 1, 0, 1] },
    { labelValue: 7, name: "Ghost" },
  ], { opacity: 0.8 }));
  // Which it opened, by id (the scene-opened card counts only these: step 6 piece 5b-2a).
  assertEquals(r, { opened: 1, shown: 1, notOpened: [], notes: [], ids: [w.segs.list()[0].segmentation] });
  const x = look(w);
  assertEquals(x.structures, [{ value: 1, name: "Liver" }, { value: 2, name: "spleen" }]);
  // The finishes, Per tissue (step 6 piece 3b): the liver's and the spleen's, Michael Halle's organ capsule.
  const capsule = [0.42, 1.4, 0.8, 0.08, 0, 0.45, 0];
  assertEquals(x.display, { visible: 1, visible3D: 1, opacity: 0.8, colors: [1, 0, 0, 0.1, 0.2, 0.5], structureVisible: [1, 1], structureOpacity: [0.5, 1], order: 0, foldColors: [-1, -1, -1, -1, -1, -1], finishes: [...capsule, ...capsule] });
  // The file's color kept too (step 6 piece 5a: a reopening puts it back where a version says nothing).
  assertEquals(x.kept[0], { fileCodes: { type: { scheme: "SCT", value: "10200004", meaning: "Liver" } }, fileLabel: "liver", fileColor: [0.5, 0.2, 0.1], structure: "liver" });
  assertEquals(x.kept[1].fileLabel, "spleen");
  assertEquals(x.node.model, "ts:total");
  assert(!("segments" in x.node) && !("opacity" in x.node));
});

Deno.test("the scene opened again (another version): the segmentation open is given its look, not read again; one it no longer lists is closed; another name reads it again", async () => {
  const w = world();
  await w.openIt(parts([{ labelValue: 1, name: "Liver", color: [1, 0, 0], visible: true }]));
  assertEquals(w.reads(), 1);
  // The other version: the liver hidden and see-through, the whole at 0.3, the 3D switch not saved (and on before: it stays).
  await w.openIt(parts([{ labelValue: 1, name: "Liver", color: [1, 0, 0], visible: false, opacity: 0.2 }], { opacity: 0.3 }));
  assertEquals(w.reads(), 1);
  assertEquals(w.segs.list().length, 1);
  const x = look(w);
  assertEquals([x.display.structureVisible, x.display.structureOpacity, x.display.opacity, x.display.visible3D], [[0, 1], [0.2, 1], 0.3, 1]);
  // A version that renames the liver: read again, one open.
  await w.openIt(parts([{ labelValue: 1, name: "Hepar" }]));
  assertEquals([w.reads(), w.segs.list().length, look(w).structures[0].name], [2, 1, "Hepar"]);
  // A version without the segmentation: it goes.
  const without = { holds: { n1: { id: "n1", type: "image", dicom: { seriesInstanceUID: "CT-SERIES" } } }, shown: { nodes: {} } } as unknown as SceneParts;
  await w.openIt(without);
  assertEquals(w.segs.list().length, 0);
});

Deno.test("a database renamed: the segmentations open from it say so, and the scene opened again under the new name adds no second copy", async () => {
  const w = world();
  await w.openIt(parts([{ labelValue: 1, name: "Liver" }]));
  w.segs.databaseRenamed("DB", "DB2");
  assertEquals(w.segs.list()[0].database, "DB2");
  w.segs.databaseRenamed("DB2", "DB");
  await w.openIt(parts([{ labelValue: 1, name: "Liver" }]));
  assertEquals(w.segs.list().length, 1);
});

Deno.test("one that cannot be read is said in plain words and the others still open; its scan not open is said; it goes when its scan does, its memory not kept as a scan's spare", async () => {
  const w = world();
  const two = parts([{ labelValue: 1, name: "Liver" }], {}, {
    n3: { id: "n3", type: "segmentation", name: "lost", referenceImage: "n9", dicom: { seriesInstanceUID: "OTHER" }, segments: [] },
  });
  const r = await w.openIt(two);
  assertEquals([r.opened, r.notOpened], [1, ["“lost” (the scan it was drawn on is not open)"]]);
  w.segs.closeAll();
  w.failReads();
  const r2 = await w.openIt(parts([{ labelValue: 1, name: "Liver" }]));
  assertEquals(r2.notOpened, ["“organs” (it could not be read; open the scene again)"]);
  w.segs.closeAll();
  // Refused by the reader (a file not on its scan's voxels, 2026-12-13): its words, and the scan it was read on, by name.
  const refused = world();
  refused.refuseReads("It does not lie on the scan's voxels (its voxels are 1 × 1 × 1 mm, the scan's 2 × 2 × 2.5 mm): Albula does not move a segmentation's voxels, so it was not opened.");
  const r3 = await refused.openIt(parts([{ labelValue: 1, name: "Liver" }]));
  assertEquals([r3.opened, r3.notOpened], [0, ["“organs” on “CT” (It does not lie on the scan's voxels (its voxels are 1 × 1 × 1 mm, the scan's 2 × 2 × 2.5 mm): Albula does not move a segmentation's voxels, so it was not opened)"]]);
  // Opened, then its scan closed: it goes, and leaves no spare.
  const ok = world();
  await ok.openIt(parts([{ labelValue: 1, name: "Liver" }]));
  ok.core.release(ok.scanHold);
  assertEquals(ok.segs.list().length, 0);
  assertEquals(ok.core.ledger().filter((x) => x.kind === "segmentation").length, 0);
  assertEquals(ok.core.ledger().filter((x) => x.id.startsWith("spare-")).map((x) => x.bytes.page), [n * 2]); // the scan's alone
});

Deno.test("scene segmentations: with the Segmentations module not running, Load / Save still opens the scene's scans, reads nothing, and says its segmentations were not opened, with what to do (Ron, 2026-11-21, \"B\"; critic 2026-11-21, optional asks, finding 3)", async () => {
  const w = world();
  w.segmentationsOff();
  const r = await w.openIt(parts([{ labelValue: 1, name: "Liver" }]));
  assertEquals(r.opened, 0);
  assertEquals(r.notRunning, true);
  assertEquals(w.reads(), 0);
  assertEquals(r.notOpened, ["its segmentation (Segmentations is not running; switch it on in Settings › Modules and restart Albula)"]);
  assertEquals(w.segs.list().length, 0);
  // A scene without segmentations says nothing.
  const none = await w.openIt({ holds: {}, shown: { nodes: {} } } as unknown as SceneParts);
  assertEquals(none.notOpened, []);
});

// A SCENE'S SEGMENTATIONS AS A SAVE WRITES THEM (step 6 piece 5a; load-save/page/segmentation-nodes.ts): only what changed
// since the opening, into a copy of the node; what the person took out leaves; what was not opened stays.
const scansOf = (w: ReturnType<typeof world>) => [{ scan: w.scan, display: "d", name: "CT", series: "CT-SERIES", volume: 0, volumes: 1, label: "" }];

Deno.test("a scene's segmentations saved: an untouched one is written exactly as the scene holds it; a change writes only that field, in the node's own form; Open all takes the folded groups away", async () => {
  const { segmentationNodes } = await import("../load-save/page/segmentation-nodes.ts");
  const w = world();
  const segments = [{ labelValue: 1, name: "Liver", color: [1, 0, 0, 0.5], visible: true }];
  const p = parts(segments, { mergedGroups: [{ labels: [1, 2], color: [0.2, 0.2, 0.2] }] });
  await w.openIt(p);
  const s = w.segs.list()[0].segmentation;
  // Untouched: the scene's own node, not even a copy.
  let out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assert(out.holds.n2 === p.holds.n2, "an untouched node was rewritten");
  assertEquals(out.missed, []);
  // A color changed: that segment's color only, its alpha kept; the scene's node itself untouched.
  assert(w.segs.restyle(s, { structures: [{ value: 1, color: [0, 1, 0] }] }).ok);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  const n2 = out.holds.n2 as Record<string, unknown>;
  assertEquals(n2.segments, [{ labelValue: 1, name: "Liver", color: [0, 1, 0, 0.5], visible: true }]);
  assertEquals((p.holds.n2 as Record<string, unknown>).segments, segments);
  assertEquals([n2.name, n2.visible, "visible3D" in n2, "opacity" in n2, "zOrder" in n2], ["organs", true, false, false, false]);
  // A structure the scene did not list (2, the spleen), hidden: written as a new segment, version 1's RGBA.
  assert(w.segs.restyle(s, { structures: [{ value: 2, visible: false }] }).ok);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assertEquals(((out.holds.n2 as Record<string, unknown>).segments as Record<string, unknown>[])[1], { labelValue: 2, visible: false });
  // Renamed, and every group opened: the name written, the folded groups taken away.
  assert(w.segs.rename(s, "my organs").ok);
  assert(w.segs.setFolds(s, []).ok);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assertEquals([(out.holds.n2 as Record<string, unknown>).name, "mergedGroups" in (out.holds.n2 as Record<string, unknown>)], ["my organs", false]);
});

Deno.test("a scene's segmentations saved: one the person took out leaves the scene; one closed otherwise, or never opened, stays as it was; one open the scene does not hold is said", async () => {
  const { segmentationNodes } = await import("../load-save/page/segmentation-nodes.ts");
  const w = world();
  const p = parts([{ labelValue: 1, name: "Liver" }], {}, { n3: { id: "n3", type: "segmentation", name: "a sequence's", referenceImage: "n1", sequence: "s1", dicom: { seriesInstanceUID: "SEG-2" } } });
  await w.openIt(p);
  const s = w.segs.list()[0].segmentation;
  // Closed by Load / Save (another scene opening): it stays.
  w.segs.close(s);
  let out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assert(out.holds.n2 === p.holds.n2 && out.holds.n3 === p.holds.n3);
  // Opened again and taken out by the person: it leaves; the sequence's stays.
  await w.openIt(p);
  w.segs.close(w.segs.list()[0].segmentation, true);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assertEquals(["n2" in out.holds, out.holds.n3 === p.holds.n3], [false, true]);
  // The next scene opening forgets it.
  await w.openIt(p);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assert("n2" in out.holds);
  // One open on the scene's scans that the scene does not hold: a node of its own when it names its DICOM series (step 6
  // piece 5b); said when it does not (Merge's result, piece 6).
  const other = { holds: { n1: p.holds.n1 }, shown: { nodes: {} } } as unknown as SceneParts;
  out = segmentationNodes(other, "DB", scansOf(w), w.segs);
  assertEquals([out.missed, Object.values(out.holds).filter((x) => x.type === "segmentation").length], [[], 1]);
  const bare = w.segs.open({ scan: w.scan, name: "merged", layers: [new Uint8Array(n)], visible: true, opacity: 1, database: "DB", series: "", structures: [{ value: 1, name: "x", color: [1, 0, 0], visible: true, opacity: 1, kept: {} }], kept: {} });
  assert(bare.ok);
  out = segmentationNodes(other, "DB", scansOf(w), w.segs);
  assertEquals(out.missed, ["a segmentation not kept in this scene (one not in the database yet, or on a scan the scene does not hold)"]);
  void s;
});

// THE CRITIC OF 5a (qa/2026-11-22-step-6-piece-5a.md): its cases.
const twoOnOne = (extra: Record<string, unknown> = {}) => parts([{ labelValue: 1, name: "Liver" }], extra, {
  n4: { id: "n4", type: "segmentation", name: "more organs", referenceImage: "n1", dicom: { seriesInstanceUID: "SEG-B" }, segments: [{ labelValue: 1, name: "Liver" }], visible: true },
});

Deno.test("a scene's segmentations saved, the critic's cases: two on one scan untouched stay as they were (no order written); the 2D switch writes 3D with it; a reopening puts back the name, the opacity and the folds; a scan removed takes its segmentation out", async () => {
  const { segmentationNodes } = await import("../load-save/page/segmentation-nodes.ts");
  // Two on one scan, untouched: both the scene's own nodes (finding 3).
  const w = world();
  const p = twoOnOne();
  await w.openIt(p);
  assertEquals(w.segs.list().length, 2);
  let out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assert(out.holds.n2 === p.holds.n2 && out.holds.n4 === p.holds.n4, "an untouched save rewrote a node");
  // 2D off in the Scenes list (the core, as the list sets it): 2D and 3D written together (finding 1).
  const first = w.segs.list().find((x) => x.series === "SEG-SERIES")!;
  assert(w.core.setAppearance(first.display, { visible: 0 }, "the Scenes module").ok);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assertEquals([(out.holds.n2 as Record<string, unknown>).visible, (out.holds.n2 as Record<string, unknown>).visible3D], [false, true]);
  // A reopening (Discard, another version, the same scene again) puts back what this version says, the file's where it
  // says nothing (finding 2), and its folds or none (finding 5); then an untouched save writes nothing.
  assert(w.segs.rename(first.segmentation, "renamed").ok);
  assert(w.segs.restyle(first.segmentation, { structures: [{ value: 2, opacity: 0.3 }] }).ok);
  assert(w.segs.setFolds(first.segmentation, [{ labels: [1, 2], color: [0.2, 0.2, 0.2] }]).ok);
  await w.openIt(p);
  const st = w.segs.stateOf(first.segmentation)!;
  assertEquals([st.name, st.visible, st.structures[1].opacity, st.structures[1].color, "mergedGroups" in st.kept], ["organs", true, 1, [0.1, 0.2, 0.5], false]);
  const d = w.core.use<SegmentationDisplayData>(first.display, "test")!;
  assertEquals(d.data.foldColors, [-1, -1, -1, -1, -1, -1]);
  w.core.release(d.hold);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assert(out.holds.n2 === p.holds.n2 && out.holds.n4 === p.holds.n4, "a save after the reopening rewrote a node");
  // The scan removed (the core lets it go): its segmentations taken out by the person.
  w.core.release(w.scanHold);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assertEquals(["n2" in out.holds, "n4" in out.holds], [false, false]);
  assertEquals(w.segs.removed().map((x) => x.database), ["DB", "DB"]);
});

Deno.test("a scene's segmentations saved: one opened beside the scene from its file gets a node of its own, version 1's shape, and an untouched save after it writes nothing new (step 6 piece 5b)", async () => {
  const { segmentationNodes, rememberStates } = await import("../load-save/page/segmentation-nodes.ts");
  const w = world();
  // The scene shows a view whose id is the next free one among what it holds (n3): the new node must take neither.
  const p = { ...parts([{ labelValue: 1, name: "Liver" }]), shown: { nodes: { n3: { id: "n3", type: "layout" } } } } as unknown as SceneParts;
  await w.openIt(p);
  // One opened from the database window beside it: its DICOM identity kept, as the window keeps it.
  const l = new Uint8Array(n); l[3] = 1;
  const r = w.segs.open({
    scan: w.scan, name: "liver of CT", layers: [l], visible: true, opacity: 1, database: "DB", series: "SEG-NEW",
    structures: [{ value: 1, name: "liver", color: [0.6, 0.2, 0.1], visible: true, opacity: 1, kept: { fileLabel: "liver", fileColor: [0.6, 0.2, 0.1] } }],
    kept: { colorScheme: "file", model: "ts:total", origin: { writtenBy: "SlicerAlbula" }, dicom: { kind: "dicom-seg", seriesInstanceUID: "SEG-NEW", studyInstanceUID: "ST", sopClassUID: "1.2.840.10008.5.1.4.1.1.66.4", instances: ["I1"] } },
    fromFile: true,
  });
  assert(r.ok);
  const out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assertEquals(out.missed, []);
  const made = Object.values(out.holds).find((x) => x.type === "segmentation" && (x.dicom as Record<string, unknown>)?.seriesInstanceUID === "SEG-NEW") as Record<string, unknown>;
  assert(made, "no node made");
  assert(!(made.id as string in p.shown.nodes) && !(made.id as string in p.holds), `the new node took a key in use: ${made.id}`);
  // Off in the slices: a segmentation opened from its file is shown in 3D only (Ron, 2026-12-12), and saved so.
  assertEquals([made.referenceImage, made.model, made.colorScheme, "origin" in made, made.visible, made.name], ["n1", "ts:total", "file", false, false, "liver of CT"]);
  const seg = (made.segments as Record<string, unknown>[])[0];
  assertEquals([seg.id, seg.labelValue, seg.color, "fileColor" in seg, seg.fileLabel], ["s1", 1, [0.6, 0.2, 0.1, 1], false, "liver"]);
  // The node is now the scene's: saved again with nothing changed, it stays.
  const next = { ...p, holds: out.holds } as SceneParts;
  rememberStates(out.states);
  const again = segmentationNodes(next, "DB", scansOf(w), w.segs);
  assert(Object.keys(again.holds).every((k) => again.holds[k] === next.holds[k]), "an untouched save after it rewrote a node");
});

Deno.test("a scene's segmentations saved, the critic of 5b-2b: one carried over from another scene gets this scene's key, not the old id; a scan that gains a node writes every segmentation's place in the drawing order", async () => {
  const { segmentationNodes } = await import("../load-save/page/segmentation-nodes.ts");
  const w = world();
  const p = parts([{ labelValue: 1, name: "Liver" }]);
  await w.openIt(p);
  // Carried over: its kept fields hold the other scene's node id, type and image (as the opening keeps a scene's node).
  const l = new Uint8Array(n); l[5] = 1; l[6] = 1;
  const r = w.segs.open({
    scan: w.scan, name: "from scene A", layers: [l], visible: true, opacity: 1, database: "DB", series: "SEG-A",
    structures: [{ value: 1, name: "Liver", color: [1, 0, 0], visible: true, opacity: 1, kept: {} }],
    kept: { id: "n99", type: "segmentation", referenceImage: "n42", dicom: { kind: "dicom-seg", seriesInstanceUID: "SEG-A" } },
  });
  assert(r.ok);
  const out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  const [key, made] = Object.entries(out.holds).find(([, x]) => (x.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID === "SEG-A")!;
  assertEquals([made.id, made.type, made.referenceImage], [key, "segmentation", "n1"]);
  // Both segmentations of the scan carry their place in the drawing order, as the module reads them.
  const orders = Object.values(out.holds).filter((x) => x.type === "segmentation").map((x) => x.zOrder);
  assert(orders.length === 2 && orders.every((z) => typeof z === "number") && new Set(orders).size === 2, JSON.stringify(orders));
});

Deno.test("a scene's sequence member (version 1's segmentation in time, on its frame) is opened when the Sequences module runs, and left as it was when it does not (step 7 piece 6)", async () => {
  const { setSequencesRunning } = await import("../load-save/page/sequences-run.ts");
  const member = { n3: { id: "n3", type: "segmentation", name: "organs", referenceImage: "n1", sequence: "s1", visible: true, dicom: { seriesInstanceUID: "SEG-2" } } };
  try {
    const off = world();
    const a = await off.openIt(parts([{ labelValue: 1, name: "Liver" }], {}, member));
    assertEquals(a.opened, 1, "the plain one only");
    setSequencesRunning(true);
    const on = world();
    const b = await on.openIt(parts([{ labelValue: 1, name: "Liver" }], {}, member));
    assertEquals(b.opened, 2, "the member too");
  } finally {
    setSequencesRunning(false);
  }
});

Deno.test("a scene's segmentations: each structure's own switches in the slices and in 3D (2026-12-13) open from its segment's visible2D and visible3D, are written back only when they change, and taken away when on again; a scene without them opens and saves exactly as before", async () => {
  const { segmentationNodes, rememberStates } = await import("../load-save/page/segmentation-nodes.ts");
  const w = world();
  // A scene saved before: no switch on any segment. Nothing new in the core, and an untouched save rewrites nothing.
  const p = parts([{ labelValue: 1, name: "Liver", visible: true }, { labelValue: 2, name: "Spleen", visible: true }]);
  await w.openIt(p);
  let x = look(w);
  assert(!("structureVisible2D" in x.display) && !("structureVisible3D" in x.display), "a scene saved before gained switches");
  let out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  assert(out.holds.n2 === p.holds.n2, "an untouched scene saved before was rewritten");
  // The liver taken out of 3D (as [3D] does): the core holds it, the save writes it on the liver's segment alone.
  const s = w.segs.list()[0];
  assert(w.segs.restyle(s.segmentation, { structures: [{ value: 1, visible3D: false }] }).ok);
  x = look(w);
  assertEquals([x.display.structureVisible2D, x.display.structureVisible3D], [undefined, [0, 1]]);
  out = segmentationNodes(p, "DB", scansOf(w), w.segs);
  const written = () => ((out.holds.n2 as Record<string, unknown>).segments as Record<string, unknown>[]).map((g) => [g.labelValue, g.visible2D, g.visible3D]);
  assertEquals(written(), [[1, undefined, false], [2, undefined, undefined]]);
  // That scene opened again elsewhere: the switch comes back, and a save of it untouched writes nothing.
  const saved = { ...p, holds: out.holds } as SceneParts;
  const w2 = world();
  await w2.openIt(saved);
  assertEquals(look(w2).display.structureVisible3D, [0, 1]);
  assertEquals(w2.segs.stateOf(w2.segs.list()[0].segmentation)!.structures.map((g) => [g.visible2D, g.visible3D]), [[undefined, false], [undefined, undefined]]);
  rememberStates(new Map([[w2.segs.list()[0].segmentation, w2.segs.stateOf(w2.segs.list()[0].segmentation)!]]));
  out = segmentationNodes(saved, "DB", scansOf(w2), w2.segs);
  assert(out.holds.n2 === saved.holds.n2, "an untouched save of the switches rewrote the node");
  // On again: written as on.
  assert(w2.segs.restyle(w2.segs.list()[0].segmentation, { structures: [{ value: 1, visible3D: true }] }).ok);
  out = segmentationNodes(saved, "DB", scansOf(w2), w2.segs);
  assertEquals(written(), [[1, undefined, true], [2, undefined, undefined]]);
  // Another version of the scene put back over it (the segmentation already open): the switches as that version says.
  await w2.openIt(saved);
  assertEquals(look(w2).display.structureVisible3D, [0, 1]);
  await w2.openIt(p);
  assertEquals(look(w2).display.structureVisible3D, [1, 1]);
});
