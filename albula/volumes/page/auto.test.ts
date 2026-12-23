// AUTO (volumes/page/auto.ts): known answers on made values whose percentiles are known. The function's body is version
// 1's (logic/window-level.ts), names apart, diffed by the critic 2026-11-17; this test does not call version 1's.

import { assertEquals } from "../../core/testing.testing.ts";
import { autoWindowLevel, histogramPercentiles } from "./auto.ts";

Deno.test("auto: the 0.1% and 99.9% points of whole-number values, unit bins; a flat volume; floats in 1000 bins", () => {
  // 0..9999, each once: the 0.1% point is 9, the 99.9% point 9989 (the first bin whose count reaches the target).
  const a = new Int16Array(10000).map((_, i) => i);
  assertEquals(histogramPercentiles(a), [9, 9989]);
  assertEquals(autoWindowLevel(a), { window: 9980, level: 4999 });
  assertEquals(histogramPercentiles(new Uint8Array(100).fill(7)), [7, 7]);
  const f = new Float32Array(1000).map((_, i) => i / 999);
  const [lo, hi] = histogramPercentiles(f);
  assertEquals([Math.round(lo * 1000), Math.round(hi * 1000)], [0, 999]);
});
