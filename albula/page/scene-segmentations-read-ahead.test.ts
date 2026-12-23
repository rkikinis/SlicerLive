// A SCENE'S SEGMENTATIONS READ ONE AHEAD (load-save/page/scene-open.ts openSceneSegmentations; Ron, 2026-11-24: "They just
// want the data on the screen. FAST!"): while one is added, the next is read; never more than two reads at once; they are
// added in the scene's order; one listed twice is read once (the critic of 2026-11-24, finding 12). The Segmentations
// module is real; the scans open and the database's reader are stood in for, the reader answering after a moment.

import { Core } from "../core/core.ts";
import { SCAN, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { askWith } from "../load-save/page/asks.ts";
import { openSceneSegmentations } from "../load-save/page/scene-open.ts";
import type { SceneParts } from "../load-save/shared/scene-form.ts";

const dims: [number, number, number] = [8, 8, 4], ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], n = 256;
function world(delayMs: number) {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const a = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "CT");
  if (!a.ok) throw new Error(a.reason);
  const scanList = [{ scan: a.id, display: "d", database: "DB", series: "CT-SERIES", volume: 0, volumes: 1, label: "", patient: "", seriesName: "CT" }];
  const open = { list: () => scanList, nameOf: () => "CT", volumeOf: (s: string) => s === a.id ? { dims, ijkToRAS, data: new Int16Array(n), dtype: "<i2", name: "CT" } : undefined };
  const log: string[] = [];
  let running = 0, most = 0;
  // deno-lint-ignore no-explicit-any
  askWith(((name: string) => {
    if (name === "the segmentations open now") return () => segs;
    if (name === "read a segmentation onto a scan's grid") {
      return (_db: string, series: string) => {
        log.push(`start ${series}`);
        most = Math.max(most, ++running);
        const l = new Uint8Array(n);
        l[0] = 1;
        return new Promise((res) => setTimeout(() => { running--; log.push(`end ${series}`); res({ ok: true, layers: [l], structures: [{ value: 1, label: "liver", codes: {}, color: [0.5, 0.2, 0.1], empty: false }], notes: [], ms: 1 }); }, delayMs));
      };
    }
    if (name === "read a segmentation's scores") return () => Promise.resolve({ ok: false, why: "none" });
    throw new Error(`not stood in for: ${name}`);
  }) as any);
  // deno-lint-ignore no-explicit-any
  return { segs, log, most: () => most, openIt: (p: unknown) => openSceneSegmentations(open as any, "DB", p as SceneParts) };
}
const seg = (id: string, series: string) => ({ id, type: "segmentation", name: id, referenceImage: "n1", dicom: { seriesInstanceUID: series }, segments: [{ labelValue: 1, name: "Liver" }], visible: true });
const scene = (...s: ReturnType<typeof seg>[]) => ({ holds: { n1: { id: "n1", type: "image", dicom: { seriesInstanceUID: "CT-SERIES" } }, ...Object.fromEntries(s.map((x) => [x.id, x])) }, shown: { nodes: {} } });

Deno.test("a scene's segmentations read one ahead: at most two reads at once, the next begun before the one before is added, added in the scene's order", async () => {
  const w = world(15);
  const r = await w.openIt(scene(seg("a", "S1"), seg("b", "S2"), seg("c", "S3"), seg("d", "S4")));
  assertEquals([r.opened, r.notOpened], [4, []]);
  assertEquals(w.most(), 2);
  // The second read begins before the first ends: read ahead.
  assert(w.log.indexOf("start S2") < w.log.indexOf("end S1"), w.log.join(", "));
  assertEquals(w.log.filter((x) => x.startsWith("start")), ["start S1", "start S2", "start S3", "start S4"]);
  assertEquals(w.segs.list().map((x) => x.series), ["S1", "S2", "S3", "S4"]);
});

Deno.test("a scene's segmentations read one ahead: one the scene lists twice is read once, and nothing is still being read when the opening is over", async () => {
  const w = world(5);
  const r = await w.openIt(scene(seg("a", "S1"), seg("b", "S1")));
  assertEquals(w.log, ["start S1", "end S1"]);
  assertEquals([r.opened, w.segs.list().length], [1, 1]);
});
