// A SERIES IN TIME IS ONE SCAN IN THE DRAWING ORDER (Albula version 2, step 7 piece 7, 2026-11-28). Measured on the heart: a
// segmentation made on one phase went behind every companion's member at the first step (the order was kept per frame's
// scan, and each frame is a scan of its own), so the slices drew it under what it had been over, and the 3D look made each
// frame again in the new order. The page's parts as page/main.ts wires them: the core, the Segmentations module's list, the
// Sequences module's series maker.

import { Core } from "../core/core.ts";
import { DISPLAY, SCAN, SERIES_INFO, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { SeriesMaker } from "../sequences/page/series-maker.ts";

const GRID = { dims: [2, 2, 2] as [number, number, number], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };

function world(n: number) {
  const core = new Core(standardRegistry());
  const scans = Array.from({ length: n }, (_, v) => {
    const d = core.add(DISPLAY.name, { window: 100, level: 50 }, "test", {}, `d${v}`);
    const s = core.add(SCAN.name, { voxels: new Int16Array(8), ...GRID }, "test", { ...GRID, refs: { display: [d.ok ? d.id : ""] } }, `v${v}`);
    if (!d.ok || !s.ok) throw new Error("scan");
    return { scan: s.id, display: d.id, database: "DB", series: "S", patient: "p", volume: v, volumes: n, seriesName: "ZF", label: `${200 + v * 50} ms`, copyLabel: `${200 + v * 50} ms`, timing: { index: v, count: n, label: `${200 + v * 50} ms`, delayMs: 200 + v * 50 } };
  });
  const fns = new Set<() => void>();
  const open = { list: () => scans.map((s) => ({ ...s })), onChange: (f: () => void) => { fns.add(f); return () => fns.delete(f); } };
  const segs = new OpenSegmentations(core);
  const maker = new SeriesMaker(core, open as never, undefined, undefined, segs as never);
  for (const f of fns) f();
  const info = core.listOf(SERIES_INFO.name)[0].id;
  // `large`: every voxel labeled; else one (the module counts every seventh voxel).
  const openOn = (frame: number, name: string, large: boolean) => {
    const L = new Uint8Array(8);
    if (large) L.fill(1); else L[1] = 1;
    const r = segs.open({
      scan: scans[frame].scan, name, layers: [L], visible: true, opacity: 1,
      structures: [{ value: 1, name, color: [1, 0, 0], visible: true, opacity: 1, kept: {} }], database: "DB", series: "", kept: {},
    });
    if (!r.ok) throw new Error(r.why);
    return r.open.segmentation as string;
  };
  const step = (to: number) => {
    maker.beforeFrame(info, to);
    const r = core.setAppearance(core.peek<{ player: string }>(info)!.player, { frame: to }, "the player");
    if (!r.ok) throw new Error(r.reason);
  };
  return { core, segs, openOn, step };
}

const opts = { sanitizeOps: false, sanitizeResources: false };

Deno.test({ name: "a segmentation made on one phase keeps its place among a segmentation in time's members on every frame (the larger behind, as on one scan)", ...opts, fn: async () => {
  const w = world(3);
  // Opened first, so its frame's scan came first in the list: the order the old rule fell back on.
  const vessels = w.openOn(0, "vessels", false);
  const hearts = [0, 1, 2].map((f) => w.openOn(f, "heart", true));
  await Promise.resolve();
  const names = () => w.segs.inDrawOrder().map((s) => `${s.segmentation === vessels ? "vessels" : `heart ${hearts.indexOf(s.segmentation)}`}`);
  assertEquals(names(), ["heart 0", "vessels"], "frame 0: the larger behind");
  for (const f of [1, 2, 0, 2]) {
    w.step(f);
    await Promise.resolve();
    assertEquals(names(), [`heart ${f}`, "vessels"], `frame ${f}`);
  }
  // Moved in front on a frame (Merge's review's "claimed by both"): in front among the series', not among its frame's only.
  w.step(1);
  assert(w.segs.drawInFront(hearts[1]).ok);
  assertEquals(names(), ["vessels", "heart 1"]);
  // ONE OPENED ON ANOTHER PHASE TAKES ITS PLACE, THE OTHERS KEEP THEIRS (the critic of piece 7, finding 1b: every phase was
  // renumbered by size and the place set was undone): a small one on phase 2, then the frame shown again.
  const dots = w.openOn(2, "dots", false);
  await Promise.resolve();
  w.step(2);
  await Promise.resolve();
  const n2 = w.segs.inDrawOrder().map((s) => s.segmentation === dots ? "dots" : s.segmentation === vessels ? "vessels" : `heart ${hearts.indexOf(s.segmentation)}`);
  assertEquals(n2.filter((x) => x !== "dots"), ["vessels", "heart 2"], "the place set on phase 1 holds on phase 2");
} });
