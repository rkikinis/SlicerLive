// THE SCOUT'S BARS (scout-bars.ts; Two Studies, 2026-12-11).
import { afterFirst, BAR, barAt, barsIn, countedName, firstPass, overlapsOf, secondsAfter, showsOverlap, shownFirst, sRange } from "./scout-bars.ts";
import { facing } from "../plane.ts"; // moved there (piece C2)
import { assertEquals } from "../testing.testing.ts";

Deno.test("scout bars: each pass's stretch along the body, side by side from the left, the click finds its bar; none in a view across the body (Two Studies, 2026-12-11)", () => {
  // A grid of 10 slices 5 mm apart from S = -100 (k along S), and one turned (S down the rows, j).
  assertEquals(sRange([4, 4, 10], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 5, -100, 0, 0, 0, 1]), [-100, -55]);
  assertEquals(sRange([4, 10, 1], [1, 0, 0, 0, 0, 0, 1, 0, 0, -5, 0, 0, 0, 0, 0, 1]), [-45, 0]);
  // A coronal view 200 px tall from S = 0 at its top to S = -400 at its bottom: dSv = -400; 100 px wide.
  const chest = { scan: "a", display: "da", name: "CT · 17:15:07", label: "17:15:07", lo: -300, hi: -50 };
  const belly = { scan: "b", display: "db", name: "CT · 17:15:41", label: "17:15:41", lo: -380, hi: -240 };
  const bars = barsIn([chest, belly], 0, 0, -400, 100, 200);
  assertEquals(bars.map((b) => [b.x, b.y, b.w, b.h]), [[BAR.left, 25, BAR.width, 125], [BAR.left + BAR.width + BAR.gap, 120, BAR.width, 70]]);
  assertEquals(barAt(bars, BAR.left + 2, 100)?.pass.scan, "a");
  assertEquals(barAt(bars, BAR.left + BAR.width + BAR.gap + 2, 180)?.pass.scan, "b");
  assertEquals(barAt(bars, 80, 100), undefined);
  // An axial view: S does not change across it.
  assertEquals(barsIn([chest], -100, 0, 0, 100, 200), []);
});

Deno.test("times from the first pass: the first of two or more timed passes, and the words", () => {
  const p = (label: string, timeSec?: number) => ({ label, ...(timeSec !== undefined ? { timeSec } : {}) });
  // 2007-06-18's four passes (their copies' clock times).
  const passes = [p("10:09:34", 36574.93), p("10:10:10", 36610.35), p("10:12:23", 36743.25), p("10:15:27", 36927.23)];
  assertEquals(firstPass(passes)?.label, "10:09:34");
  assertEquals(firstPass([passes[2], passes[0]])?.label, "10:09:34"); // by time, not by order
  assertEquals(firstPass([passes[0]]), undefined); // one pass: nothing to count between
  assertEquals(firstPass([p("a"), p("b")]), undefined); // no clock times
  assertEquals(passes.map((x) => afterFirst(secondsAfter(x.timeSec!, 36574.93))), ["+0 s", "+35 s", "+2 min 48 s", "+5 min 52 s"]); // subtracted, then rounded (TRACKING-LIST 70)
  // Across midnight: 23:59:40 then 00:00:15 is 35 s, not minus a day; and back the other way.
  assertEquals(secondsAfter(15, 86380), 35);
  assertEquals(secondsAfter(86380, 15), -35);
  // The clock time in a name replaced where it is; a renamed one keeps its name, the time after it.
  assertEquals(countedName("CT · ST+ · 10:10:10", "10:10:10", "+36 s"), "CT · ST+ · +36 s");
  assertEquals(countedName("CT · 10:09:34, 1 of 3", "10:09:34", "+0 s"), "CT · +0 s, 1 of 3");
  assertEquals(countedName("Abdomen", "10:10:10", "+36 s"), "Abdomen · +36 s");
  assertEquals(afterFirst(180), "+3 min");
  assertEquals(afterFirst(-128), "−2 min 8 s");
  assertEquals(afterFirst(-0.4), "+0 s");
});

Deno.test("a stack's overlaps: top down, the pass shown there, one shared slice not counted", () => {
  // Study 2 of PD-1-Lung-00011: chest -315 to -10, abdomen -475 to -190, pelvis -725 to -475, 2.5 mm slices.
  const chest = { name: "chest", lo: -315, hi: -10, step: 2.5 }, abdomen = { name: "abdomen", lo: -475, hi: -190, step: 2.5 };
  const pelvis = { name: "pelvis", lo: -725, hi: -475, step: 2.5 };
  const lower = overlapsOf([pelvis, chest, abdomen], "lower");
  assertEquals(lower.length, 1);
  assertEquals([lower[0].lo, lower[0].hi, lower[0].shown.name, lower[0].other.name], [-315, -190, "abdomen", "chest"]);
  assertEquals(overlapsOf([chest, abdomen], "upper")[0].shown.name, "chest");
  // Two slices shared is an overlap.
  assertEquals(overlapsOf([abdomen, { ...pelvis, hi: -472.5 }], "lower").length, 1);
  // Which views show it: study 2's axial at -367.5 does not; a coronal from -725 to -10 does; an axial at -190 does.
  assertEquals([showsOverlap(-367.5, -367.5, lower[0]), showsOverlap(-725, -10, lower[0]), showsOverlap(-190, -190, lower[0])], [false, true, true]);
});

Deno.test("a series of scouts opened: the frontal one shown, whichever comes first (Ron, 2026-12-11)", () => {
  // Row-major 4 x 4: columns i, j, k. Frontal: the one slice along A (j of one slice, j along A; or k along A).
  const frontal = { name: "frontal", dims: [512, 1, 888], ijkToRAS: [-0.7, 0, 0, 250, 0, 1, 0, -100, 0, 0, -0.7, 50, 0, 0, 0, 1] };
  const front2 = { name: "frontal, one slice in k", dims: [512, 888, 1], ijkToRAS: [-0.7, 0, 0, 250, 0, 0, 1, -100, 0, -0.7, 0, 50, 0, 0, 0, 1] };
  const lateral = { name: "lateral", dims: [512, 888, 1], ijkToRAS: [0, 0, 1, 0, -0.7, 0, 0, 250, 0, -0.7, 0, 50, 0, 0, 0, 1] };
  assertEquals([facing(frontal.dims, frontal.ijkToRAS), facing(lateral.dims, lateral.ijkToRAS), facing(front2.dims, front2.ijkToRAS)], ["frontal", "lateral", "frontal"]);
  assertEquals(shownFirst([lateral, frontal])?.name, "frontal");
  assertEquals(shownFirst([frontal, lateral])?.name, "frontal");
  assertEquals(shownFirst([lateral])?.name, "lateral", "a lateral alone is shown");
  const ct = { name: "ct", dims: [512, 512, 120], ijkToRAS: [0.7, 0, 0, 0, 0, 0.7, 0, 0, 0, 0, 2.5, 0, 0, 0, 0, 1] };
  assertEquals(shownFirst([ct, frontal])?.name, "ct", "not when the scans are not all pictures");
});
