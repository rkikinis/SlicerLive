// A SAVED SCENE IN TWO PARTS (scene-form.ts; step 5 piece 1), tested: a version 1 scene (form 2) read into what it holds
// and how it is shown, Steve's protocol made from its views, written as form 3 with every node unchanged, read back the
// same; what version 2 cannot show yet said in words; a newer or damaged scene refused in words. On a scene shaped like the
// 26 saved ones (Conventional Widescreen, a segmentation, a volume rendering) and on the test database's own scene file.

import { assert, assertEquals, assertThrows } from "../../core/testing.testing.ts";
import { FORM_PROFILES, notShownYet, readScene, SCENE_PROTOCOL_LABEL, SceneRefused, writeScene } from "./scene-form.ts";
import { validateProtocol } from "../../steve/logic/hanging-protocol.ts";

/** A scene shaped like the saved ones (counted 2026-11-19 over the 26: each has a camera, a 3D view, three slice views,
 *  their composites, a layout, images with their displays). */
function sample(): Record<string, unknown> {
  const n = (id: string, type: string, f: Record<string, unknown> = {}) => [id, { id, type, ...f }] as const;
  return {
    mrson: 0, extensionsUsed: ["albula-scene/2", "albula-diffusion/1"],
    source: { producer: "SlicerAlbula test", producedAt: "2026-10-29T12:00:00Z", origin: "local" },
    v: 4, name: "CT test", uid: "2.25.1", study: { studyInstanceUID: "2.25.2" }, studies: ["2.25.2"],
    nodes: Object.fromEntries([
      n("n1", "camera", { position: [0, 500, 0], focalPoint: [0, 0, 0], viewUp: [0, 0, 1], viewAngle: 30 }),
      n("n2", "view", { kind: "3d", name: "3D", layoutName: "3D", refs: { camera: ["n1"] } }),
      n("n3", "view", { kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 12, 0, 0, 0, 1], fieldOfView: [300, 300, 1] }),
      n("n4", "view", { kind: "slice", layoutName: "Green", orientation: "Coronal" }),
      n("n5", "view", { kind: "slice", layoutName: "Yellow", orientation: "short-axis", sliceToRAS: [0.8, 0.5, 0.33, 0, 0.6, -0.6, -0.53, 0, 0, 0.62, -0.78, 0, 0, 0, 0, 1] }),
      n("n6", "image", { dims: [4, 4, 4], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], dicom: { kind: "dicom-series", seriesInstanceUID: "2.25.10", instances: ["2.25.100"] }, refs: { display: ["n7"] } }),
      n("n7", "scalarVolumeDisplay", { window: 400, level: 40 }),
      n("n8", "image", { dims: [4, 4, 4], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], dicom: { kind: "dicom-series", seriesInstanceUID: "2.25.11", instances: ["2.25.110"] } }),
      n("n9", "volumeRenderingDisplay", { visible: true, refs: { volume: ["n6"] } }),
      n("n10", "segmentation", { referenceImage: "n6", segments: [{ id: "s1", labelValue: 1 }], dicom: { seriesInstanceUID: "2.25.12" } }),
      n("n11", "sliceComposite", { layoutName: "Red", refs: { background: ["n6"], foreground: ["n8"] }, foregroundOpacity: 0.5 }),
      n("n12", "sliceComposite", { layoutName: "Green", refs: { background: ["n8"] } }),
      n("n13", "sliceComposite", { layoutName: "Yellow", refs: { background: ["n6"] } }),
      n("n14", "layout", { arrangement: 16 }),
    ]),
    extensions: { "albula-diffusion": { v: 1, state: { scans: [{ series: "2.25.11", tracts: "2.25.13" }] } } },
  };
}

Deno.test("scene form: a version 1 scene read into what it holds and how it is shown; every node in one part", () => {
  const doc = sample();
  const p = readScene(doc);
  assertEquals(p.readFrom, 2);
  assertEquals(Object.keys(p.holds).sort(), ["n10", "n6", "n8"]);
  assertEquals(Object.keys(p.shown.nodes).sort(), ["n1", "n11", "n12", "n13", "n14", "n2", "n3", "n4", "n5", "n7", "n9"]);
  assertEquals(Object.keys(p.holds).length + Object.keys(p.shown.nodes).length, Object.keys(doc.nodes as object).length);
  assertEquals(p.otherProfiles, ["albula-diffusion/1"]);
});

Deno.test("scene form: Steve's protocol made from the views in the layout's own order; one role per series; the 3D view's the rendered series; a tilted plane named by its nearest starting plane", () => {
  const protocol = readScene(sample()).shown.protocol!;
  assertEquals(protocol.version, 1);
  assertEquals(protocol.roles, { "series 1": "2.25.10", "series 2": "2.25.11" });
  // Conventional Widescreen (16): the 3D view on the left, the slices stacked on the right, Red, Green, Yellow from the top
  // as in Slicer (core/views/layouts.ts), read row by row.
  assertEquals(protocol.protocol.viewports.map((v) => [v.label, v.source, v.overlay ?? "", v.view]), [
    ["3D", "series 1", "", "3d"], // its visible volume rendering shows series 1
    ["Red", "series 1", "series 2", "axial"],
    ["Green", "series 2", "", "coronal"],
    ["Yellow", "series 1", "", "axial"], // "short-axis", tilted: the starting plane it lies closest to; the view node keeps the exact plane
  ]);
  validateProtocol(protocol.protocol); // his own check passes
});

Deno.test("scene form: Four-Up read row by row (Red, 3D, Yellow, Green); two phases of one series one role; an overlay of the same series and a view showing nothing left out; no name refused, as version 1's checker refuses it", () => {
  const doc = sample();
  const nodes = doc.nodes as Record<string, Record<string, unknown>>;
  nodes.n14.arrangement = 3;
  nodes.n8.dicom = { kind: "dicom-series", seriesInstanceUID: "2.25.10", instances: ["2.25.101"] }; // a second phase of series 1
  nodes.n12.refs = {}; // Green shows nothing
  const p = readScene(doc).shown.protocol!;
  assertEquals(p.roles, { "series 1": "2.25.10" });
  assertEquals(p.protocol.viewports.map((v) => [v.label, v.overlay ?? ""]), [["Red", ""], ["3D", ""], ["Yellow", ""]]);
  const back = readScene(writeScene(readScene(doc)));
  assertEquals(back.shown.protocol, p); // written and read back: no longer refused (critic, finding 2)
  { const e = assertThrows(() => readScene({ ...doc, name: "" })) as SceneRefused; assert(e.problems.some((x) => x.includes("name")), JSON.stringify(e.problems)); }
});

Deno.test("scene form: written as form 3, every node unchanged and the add-on's block carried; read back the same", () => {
  const doc = sample();
  const once = writeScene(readScene(doc));
  assertEquals((once.extensionsUsed as string[])[0], FORM_PROFILES[3]);
  assertEquals(once.nodes, doc.nodes);
  assertEquals(once.extensions, doc.extensions);
  const again = readScene(once);
  assertEquals(again.readFrom, 3);
  const { readFrom: _a, ...a } = readScene(doc);
  const { readFrom: _b, ...b } = again;
  assertEquals(b, a);
  assertEquals(writeScene(again), once);
});

Deno.test("scene form: what version 2 cannot show yet, in words; a newer scene and a damaged one refused in words", () => {
  assertEquals(notShownYet(readScene(sample())), ["a segmentation", "the diffusion module's tracts"]);
  { const e = assertThrows(() => readScene({ ...sample(), extensionsUsed: ["albula-scene/1"] })); assert(e.message.includes("an older form (albula-scene/1)"), e.message); }
  /** Refused for the person in one sentence; the problem, for the record, among its problems. */
  const refused = (doc: Record<string, unknown>, problem: string) => {
    const e = assertThrows(() => readScene(doc)) as SceneRefused;
    assert(e.message === "This scene cannot be opened: part of it is damaged. Its scans are still in the database: open them with Load / Save › Database….", e.message);
    assert(e.problems.some((x) => x.includes(problem)), `${problem} not in ${JSON.stringify(e.problems)}`);
  };
  refused({ mrson: 0, extensionsUsed: ["albula-scene/2"] }, "nodes is missing");
  { const e = assertThrows(() => readScene({ ...sample(), extensionsUsed: ["albula-scene/abc"] })); assert(e.message.includes("not a saved scene of Albula's"), e.message); }
  // A form 3 whose parts were tampered with, or whose presentation names what it does not hold.
  const w = writeScene(readScene(sample())) as { parts: { holds: string[]; shown: { protocol: { roles: Record<string, string> } } } };
  const moved = structuredClone(w); moved.parts.holds.push("n1");
  refused(moved, "node n1: is not where its kind belongs");
  const stray = structuredClone(w); stray.parts.shown.protocol.roles["series 1"] = "2.25.999";
  refused(stray, "a series the scene does not hold");
  const gone = structuredClone(w) as unknown as { parts: { shown: { protocol: unknown } } }; gone.parts.shown.protocol = null;
  refused(gone as unknown as Record<string, unknown>, "the presentation is missing");
  { const e = assertThrows(() => readScene({ ...sample(), extensionsUsed: ["albula-scene/4"] })); assert(e.message.includes("saved by a newer Albula (albula-scene/4)"), e.message); }
  const damaged = sample();
  (damaged.nodes as Record<string, unknown>).n3 = { id: "other", type: "view" };
  refused(damaged, "node n3");
  { const e = assertThrows(() => readScene({ nodes: {} })); assert(e.message.includes("not a saved scene"), e.message); }
});

Deno.test("scene form: the test database's own saved scene (version 1's file) reads, writes and reads back unchanged", async () => {
  const fixture = Deno.env.get("ALBULA_VERSION1_FIXTURE");
  if (!fixture) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const dir = `${fixture}/Test Data/SlicerAlbula-Scenes`;
  const files = [...Deno.readDirSync(dir)].filter((e) => e.name.endsWith(".mrson.json"));
  assert(files.length > 0, "the test database has a saved scene");
  for (const f of files) {
    const doc = JSON.parse(await Deno.readTextFile(`${dir}/${f.name}`));
    const p = readScene(doc);
    const written = writeScene(p);
    assertEquals(written.nodes, doc.nodes);
    const { readFrom: _a, ...a } = p;
    const { readFrom: _b, ...b } = readScene(written);
    assertEquals(b, a);
  }
});

Deno.test("scene form: version 1's checker, carried over, refuses what it refused (critic 2026-11-19, piece 1, rerun R2)", () => {
  const broken: [string, (d: Record<string, Record<string, Record<string, unknown>>>) => void, string][] = [
    ["an image with no place in the patient", (d) => { delete d.nodes.n6.ijkToRAS; }, "ijkToRAS is missing"],
    ["a view's plane of 15 numbers", (d) => { d.nodes.n3.sliceToRAS = Array(15).fill(0); }, "sliceToRAS"],
    ["an add-on's block not { v, state }", (d) => { (d as unknown as Record<string, unknown>).extensions = { "albula-diffusion": { state: {} } }; }, "is not { v, state }"],
    ["no study", (d) => { delete (d as unknown as Record<string, unknown>).study; }, "study is missing"],
    ["an image naming no instances", (d) => { (d.nodes.n6.dicom as Record<string, unknown>).instances = []; }, "instances is empty"],
    ["a segment with no label value", (d) => { (d.nodes.n10.segments as Record<string, unknown>[])[0] = { id: "s1" }; }, "has no labelValue"],
  ];
  for (const [what, spoil, problem] of broken) {
    const d = sample() as unknown as Record<string, Record<string, Record<string, unknown>>>;
    spoil(d);
    const e = assertThrows(() => readScene(d as unknown as Record<string, unknown>), what) as SceneRefused;
    assert(e.problems.some((x) => x.includes(problem)), `${what}: ${problem} not in ${JSON.stringify(e.problems)}`);
  }
});

Deno.test("scene form: a scene's own protocol does not carry the scene's name, so a rename leaves no stale copy (piece 4b, finding 4)", () => {
  const p = readScene(sample());
  p.name = "Renamed";
  const back = readScene(writeScene(p));
  assertEquals(back.name, "Renamed");
  assertEquals([back.shown.protocol!.name, back.shown.protocol!.protocol.label], [SCENE_PROTOCOL_LABEL, SCENE_PROTOCOL_LABEL]);
  assert(!JSON.stringify(back.shown.protocol).includes("Renamed"));
});
