// "SELECT REGION" (volumes/page/region.ts): VTK's auto range (vtkImageHistogramStatistics.cxx:60-144), the 1st and 99th
// percentiles widened by 10% of their span at each end, kept within the lowest and highest value.

import { assertEquals } from "../../core/testing.testing.ts";
import { autoRange, boxUnder } from "./region.ts";

Deno.test("select region: the 1st and 99th percentiles widened by 10% each way, within the values' own lowest and highest", () => {
  // 0..999: the 1st percentile 10, the 99th 990; widened by 98 each way: 0 (kept at the lowest) and 999 (kept at the highest).
  assertEquals(autoRange(Array.from({ length: 1000 }, (_, i) => i)), [0, 999]);
  // Mostly 100..200 with a few far outliers: the outliers are left out, the range widened by a tenth of the span.
  const v = [...Array.from({ length: 1000 }, (_, i) => 100 + (i % 101)), -5000, 9000];
  const r = autoRange(v)!;
  assertEquals([r[0] < 100, r[0] > 80, r[1] > 200, r[1] < 220], [true, true, true, true]);
  assertEquals(autoRange([]), undefined);
  assertEquals(autoRange([NaN, NaN]), undefined);
});

Deno.test("select region: the voxel box around the rectangle's corners, as Slicer's (floored, clamped, empty when outside)", () => {
  // Corners on an axial slice through voxel 4 (k = 4 exactly): one slice, i 2..7, j 3..5.
  assertEquals(boxUnder([[2.2, 3.1, 4], [7.9, 3.1, 4], [7.9, 5.6, 4], [2.2, 5.6, 4]], [10, 10, 10]), [2, 7, 3, 5, 4, 4]);
  // Past the scan's edges: clamped.
  assertEquals(boxUnder([[-3, -3, 0], [20, -3, 0], [20, 20, 9.4], [-3, 20, 9.4]], [10, 10, 10]), [0, 9, 0, 9, 0, 9]);
  // Wholly outside: nothing.
  assertEquals(boxUnder([[12, 1, 1], [15, 1, 1], [15, 2, 1], [12, 2, 1]], [10, 10, 10]), undefined);
});
