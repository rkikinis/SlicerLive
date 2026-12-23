// PLAYING IS LOOKING, WITHOUT LOSING A CHANGE (Ron, 2026-11-28: "just looking"): the critic's probes of that day
// (qa/2026-11-28-playing-is-looking-critic.md, findings 1-4), each a test of what should happen. Probe C as the save writes
// since its fix (each member's look as it is now).
import { assert, assertEquals } from "../../core/testing.testing.ts";
import { placeFromSaved, signatureOf } from "../shared/scene-look.ts";
import type { SceneNode, SceneParts } from "../shared/scene-form.ts";
import { setSequencesRunning } from "./sequences-run.ts";
import { rememberStates, segmentationNodes } from "./segmentation-nodes.ts";

const frame = (id: string, k: number) => ({ id, type: "image", frameIndex: k, dicom: { seriesInstanceUID: "2.25.20" }, refs: { display: [`d${id}`] } });
const member = (id: string, image: string, shown: boolean, color = [1, 0, 0, 1]) =>
  ({ id, type: "segmentation", referenceImage: image, sequence: "sq2", dicom: { seriesInstanceUID: `SEG-${id}` }, visible: shown, ...(shown ? {} : { visible3D: false }), segments: [{ id: "s1", labelValue: 1, name: "heart", color }] });
const place = { ...placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], [300, 200])!.place };

function world(overlayOnly = false) {
  const holds: Record<string, unknown> = {
    f0: frame("f0", 0), f1: frame("f1", 1),
    g0: member("g0", "f0", true), g1: member("g1", "f1", false),
    sq1: { id: "sq1", type: "sequence", items: [{ index: "0", node: "f0" }, { index: "1", node: "f1" }] },
    sq2: { id: "sq2", type: "sequence", companionOf: "sq1", items: [{ index: "0", node: "g0" }, { index: "1", node: "g1" }] },
  };
  if (overlayOnly) holds.ct = { id: "ct", type: "image", dicom: { seriesInstanceUID: "2.25.30" }, refs: { display: ["dct"] } };
  const parts = {
    holds,
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 16 },
      V: { id: "V", type: "view", kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], fieldOfView: [300, 200, 1] },
      C: { id: "C", type: "sliceComposite", layoutName: "Red", refs: overlayOnly ? { background: ["ct"], foreground: ["f0"] } : { background: ["f0"] } },
      df0: { id: "df0", type: "scalarVolumeDisplay", window: 400, level: 40 }, df1: { id: "df1", type: "scalarVolumeDisplay", window: 400, level: 40 },
      ...(overlayOnly ? { dct: { id: "dct", type: "scalarVolumeDisplay", window: 400, level: 40 } } : {}),
      B: { id: "B", type: "sequenceBrowser", sequences: [{ sequence: "sq1", playback: true, proxy: "f0" }, { sequence: "sq2", playback: true, proxy: "g0" }], selectedItemNumber: 0, playbackRateFps: 4, playbackLooped: true },
    } },
  } as unknown as SceneParts;
  const open = [
    ...[0, 1].map((v) => ({ scan: `s${v}`, display: "x", name: "CT", series: "2.25.20", volume: v, volumes: 2, label: "" })),
    ...(overlayOnly ? [{ scan: "sct", display: "xct", name: "CT", series: "2.25.30", volume: 0, volumes: 1, label: "" }] : []),
  ];
  const screen = (k: number) => ({
    layout: 16,
    views: [overlayOnly ? { cell: "Red", background: "sct", overlay: `s${k}`, place, aspect: 1.5 } : { cell: "Red", background: `s${k}`, place, aspect: 1.5 }],
    displays: [{ display: "x", data: { window: 400, level: 40 } }, ...(overlayOnly ? [{ display: "xct", data: { window: 400, level: 40 } }] : [])],
    cameras: [], players: [{ scans: ["s0", "s1"], speed: 4, looped: 1, realTime: 0 }],
  }) as never;
  return { parts, open, screen };
}
const node = (n: unknown) => n as SceneNode;

Deno.test("playing is looking, A: a series in time shown only as the overlay: recoloring the member on screen after a step counts", () => {
  const { parts, open, screen } = world(true);
  const base = signatureOf(parts, screen(0), open, [["g0", node(member("g0", "f0", true))], ["g1", node(member("g1", "f1", false))]]);
  // Stepped to frame 1 (the hand-over shows g1, g0 left as it was), then the person recolors g1, the member on screen.
  const after = signatureOf(parts, screen(1), open, [["g0", node(member("g0", "f0", true))], ["g1", node({ ...member("g1", "f1", true, [0, 0, 1, 1]), visible3D: true })]]);
  assert(after !== base, "recoloring the member on screen was not counted (the overlay-only series)");
});

Deno.test("playing is looking, B: the member on screen removed (Remove from scene), then Next: still a change", () => {
  const { parts, open, screen } = world();
  const base = signatureOf(parts, screen(0), open, [["g0", node(member("g0", "f0", true))], ["g1", node(member("g1", "f1", false))]]);
  // Removed: segmentation-nodes.ts drops g0's node from what a save writes; the scene's parts still hold it.
  const atZero = signatureOf(parts, screen(0), open, [["g1", node({ ...member("g1", "f1", true), visible3D: true })]]);
  assert(atZero !== base, "removal at frame 0 not counted");
  const atOne = signatureOf(parts, screen(1), open, [["g1", node({ ...member("g1", "f1", true), visible3D: true })]]);
  assert(atOne !== base, "the removal was forgotten after one step: the button turns plain though Save would drop the member");
});

Deno.test("playing is looking, C: members whose saved nodes differ (a member saved with its own colors): a bare step is no change", () => {
  const { parts, open, screen } = world();
  // As segmentation-nodes.ts writes them after a reopening: g1's then is the joined look (g0's), now the handed-over look
  // (g0's): no difference, so g1's node is its file's, with its own color, apart from the switches.
  const base = signatureOf(parts, screen(0), open, [["g0", node(member("g0", "f0", true, [0, 0, 1, 1]))], ["g1", node(member("g1", "f1", false, [1, 0, 0, 1]))]]);
  // A save writes each member's look as it is now (segmentation-nodes.ts withLook): g1 shown with the look handed to it.
  const step = signatureOf(parts, screen(1), open, [["g0", node(member("g0", "f0", true, [0, 0, 1, 1]))], ["g1", node({ ...member("g1", "f1", true, [0, 0, 1, 1]), visible3D: true })]]);
  assert(step === base, "a bare step counted as a change (members saved with different colors)");
});

Deno.test("playing is looking, E: members listing the same structures in another order (the hand-over is by name for this): a bare step is no change", () => {
  const { parts, open, screen } = world();
  const two = (id: string, img: string, shown: boolean, flip: boolean) => {
    const segs = [{ id: "s1", labelValue: 1, name: "aorta", color: [1, 0, 0, 1] }, { id: "s2", labelValue: 2, name: "heart", color: [0, 1, 0, 1] }];
    return { ...member(id, img, shown), segments: flip ? [...segs].reverse() : segs, ...(shown ? { visible3D: true } : {}) };
  };
  const base = signatureOf(parts, screen(0), open, [["g0", node(two("g0", "f0", true, false))], ["g1", node(two("g1", "f1", false, true))]]);
  const step = signatureOf(parts, screen(1), open, [["g0", node(two("g0", "f0", true, false))], ["g1", node(two("g1", "f1", true, true))]]);
  assert(step === base, "a bare step counted as a change (structures listed in another order)");
});

Deno.test("playing is looking, F: a structure of the member on screen renamed, then Next (a name is not handed over): still a change", () => {
  const { parts, open, screen } = world();
  const base = signatureOf(parts, screen(0), open, [["g0", node(member("g0", "f0", true))], ["g1", node(member("g1", "f1", false))]]);
  const renamed = { ...member("g0", "f0", true), segments: [{ id: "s1", labelValue: 1, name: "left ventricle", color: [1, 0, 0, 1] }] };
  assert(signatureOf(parts, screen(0), open, [["g0", node(renamed)], ["g1", node(member("g1", "f1", false))]]) !== base, "the rename not counted at frame 0");
  const step = signatureOf(parts, screen(1), open, [["g0", node(renamed)], ["g1", node({ ...member("g1", "f1", true), visible3D: true })]]);
  assert(step !== base, "the rename on frame 0 forgotten after one step: plain button, Close does not ask, Save would write it");
});

Deno.test("playing is looking, D: after a reopening and a step, the member on screen is written with the color shown, not its file's", () => {
  setSequencesRunning(true);
  const frame = (id: string, k: number) => ({ id, type: "image", frameIndex: k, dicom: { seriesInstanceUID: "2.25.20" } });
  const member = (id: string, img: string, shown: boolean, color: number[]) => ({ id, type: "segmentation", referenceImage: img, sequence: "sq2", dicom: { seriesInstanceUID: `SEG-${id}` }, visible: shown, ...(shown ? {} : { visible3D: false }), segments: [{ id: "s1", labelValue: 1, name: "heart", color }] });
  // As a version 2 save at frame 0 left it, after the person recolored the heart blue on frame 0.
  const parts = { holds: { f0: frame("f0", 0), f1: frame("f1", 1), g0: member("g0", "f0", true, [0, 0, 1, 1]), g1: member("g1", "f1", false, [1, 0, 0, 1]) }, shown: { protocol: null, nodes: {} } } as never;
  const scans = [0, 1].map((v) => ({ scan: `s${v}`, display: "x", name: "CT", series: "2.25.20", volume: v, volumes: 2, label: "" }));
  const st = (visible: boolean, color: [number, number, number]) => ({ name: "heart", visible, visible3D: visible, opacity: 1, order: 0, kept: {}, structures: [{ value: 1, name: "heart", color, visible: true, opacity: 1, kept: {} }] });
  // Reopened: g0 first (blue); g1 joins and takes g0's look (series-maker.ts #join, #apply); remembered after all are open
  // (scene-open.ts:217).
  rememberStates(new Map([["G0", st(true, [0, 0, 1])], ["G1", st(true, [0, 0, 1])]]));
  // One step: g1 handed g0's look (blue, shown); g0 left as it was.
  const now = new Map([["G0", st(true, [0, 0, 1])], ["G1", st(true, [0, 0, 1])]]);
  const segs = {
    list: () => [{ segmentation: "G0", database: "DB", series: "SEG-g0", scan: "s0", kept: {} }, { segmentation: "G1", database: "DB", series: "SEG-g1", scan: "s1", kept: {} }],
    removed: () => [], stateOf: (id: string) => now.get(id),
  } as never;
  const out = segmentationNodes(parts, "DB", scans, segs);
  const g1 = out.holds.g1 as unknown as { visible: boolean; segments: { color: number[] }[] };
  assertEquals([g1.visible, g1.segments[0].color], [true, [0, 0, 1, 1]], "the member on screen is written with a color other than the one shown");
  setSequencesRunning(false);
});

Deno.test("playing is looking, finding 5: a sequence no browser lists is compared whole (its member's look counts)", () => {
  const { parts, open, screen } = world();
  const nodes = { ...(parts.shown.nodes as Record<string, unknown>) };
  delete nodes.B;
  const bare = { ...parts, shown: { ...parts.shown, nodes } } as unknown as SceneParts;
  const base = signatureOf(bare, screen(0), open, [["g0", node(member("g0", "f0", true))], ["g1", node(member("g1", "f1", false))]]);
  assert(signatureOf(bare, screen(0), open, [["g0", node(member("g0", "f0", true))], ["g1", node(member("g1", "f1", false, [0, 0, 1, 1]))]]) !== base, "a member of an unlisted sequence recolored did not count");
});
