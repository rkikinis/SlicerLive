// PUTTING A SCENE'S LOOK BACK, THE FRAME FIRST (core/views/look.ts applyLook; step 7 piece 1; its critic, findings 1 and 7),
// tested with a stand-in for the views: a view the scene shows a frame of a series in sets the series' player to that frame
// before the views are asked to show anything, so every view asked for a frame of the series shows it; the first view
// decides; an overlay alone names it; a scan of one volume changes nothing.

import { Core } from "../core.ts";
import { DISPLAY, SCAN, SERIES_INFO, SERIES_PLAYER, type SeriesPlayerData, standardRegistry } from "../kinds.ts";
import { assert, assertEquals } from "../testing.testing.ts";
import { applyLook } from "./look.ts";
import type { Views } from "./views.ts";

function world() {
  const core = new Core(standardRegistry());
  const scans = [0, 1, 2].map((v) => {
    const d = core.add(DISPLAY.name, { window: 100, level: 50 }, "test", {}, `d${v}`);
    assert(d.ok);
    const s = core.add(SCAN.name, { voxels: new Int16Array(8), dims: [2, 2, 2], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, "test", { refs: { display: [d.id] } }, `v${v}`);
    assert(s.ok);
    return s.id;
  });
  const p = core.add(SERIES_PLAYER.name, { frame: 0, frames: 3, playing: 0, speed: 4, realTime: 0, looped: 1, offered: 1 }, "test");
  assert(p.ok);
  const i = core.add(SERIES_INFO.name, { frames: scans, indexValues: ["0", "1", "2"], times: [null, null, null], indexName: "frame", indexUnit: "", indexType: "numeric", companions: [], documents: [], player: p.id }, "test");
  assert(i.ok);
  const asked: string[] = [];
  const frameAtAsk: number[] = [];
  const views = {
    setLayout: () => {}, linkViews: () => undefined, cells: () => [{ name: "Red", kind: "slice" }, { name: "Yellow", kind: "slice" }],
    show: (_c: string, img: { scan: string }) => { asked.push(img.scan); frameAtAsk.push(core.peek<SeriesPlayerData>(p.id)!.frame); return Promise.resolve(true); },
    showOver: () => Promise.resolve(true), restorePlace: () => true, refresh: () => {}, restoreCamera: () => true, restoreSettings3D: () => true, threeDViews: () => [],
  } as unknown as Views;
  const images = scans.map((scan) => ({ scan, display: "x", name: scan }));
  return { core, scans, player: p.id, views, images, asked, frameAtAsk };
}

Deno.test("a scene's look put back: the frame the first view names set before any view is asked; an overlay alone names it", async () => {
  const w = world();
  const missed = await applyLook(w.views, w.core, { views: [{ cell: "Red", background: w.scans[2] }, { cell: "Yellow", background: w.scans[1] }], displays: [], cameras: [] }, w.images, "a scene opened");
  assertEquals(missed, []);
  assertEquals(w.core.peek<SeriesPlayerData>(w.player)!.frame, 2, "the first view decides");
  assertEquals(w.frameAtAsk, [2, 2], "set before the views were asked");
  const v = world();
  await applyLook(v.views, v.core, { views: [{ cell: "Red", overlay: v.scans[1] }], displays: [], cameras: [] }, v.images, "a scene opened");
  assertEquals(v.core.peek<SeriesPlayerData>(v.player)!.frame, 1, "an overlay alone names the frame");
});

Deno.test("a scene saved in Two Studies, Simple keeps the views it hides (its scout, coronal and sagittal views; TRACKING-LIST 107)", async () => {
  const { captureLook } = await import("./look.ts");
  const { cellsKept, LAYOUTS } = await import("./layouts.ts");
  // The pair: each layout keeps the other's views; a layout of none keeps its own.
  assertEquals(LAYOUTS[501].pair, 502);
  assertEquals(LAYOUTS[502].pair, 501);
  const kept = (id: number) => cellsKept(id).map((c) => c.view).sort();
  assertEquals(kept(502), kept(501));
  assertEquals(kept(502), ["1", "1+", "Green", "Green+", "Red", "Red+", "Scout", "Scout+", "Yellow", "Yellow+"]);
  assertEquals(kept(3), LAYOUTS[3].cells.map((c) => c.view).sort());
  // The views as made in the simple layout: its four shown; the rest of Two Studies hidden, each with a place.
  const core = new Core(standardRegistry());
  const made = ["Red", "Yellow", "Green", "Scout", "Scout+", "Red+", "Green+", "Yellow+"];
  const views = {
    layout: () => 502,
    cells: () => [{ name: "3D", kind: "3d" }, { name: "Red", kind: "slice" }, { name: "3D-1+", kind: "3d", group: 1 }, { name: "Red+", kind: "slice", group: 1 }],
    place: (c: string) => made.includes(c) ? { sliceMm: made.indexOf(c) } : undefined,
    shown: (c: string) => made.includes(c) ? `scan of ${c}` : undefined,
    overlay: () => undefined, shape: () => ({}), threeDViews: () => [], camera: () => undefined, settings3D: () => undefined,
  } as unknown as Views;
  const look = captureLook(views, core, []);
  assertEquals(look.layout, 502);
  assertEquals(look.views.map((v) => v.cell).sort(), [...made].sort());
  assertEquals(look.views.find((v) => v.cell === "Green+")?.background, "scan of Green+");
});
