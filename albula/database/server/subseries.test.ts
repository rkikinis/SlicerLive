// WHICH PARTS OF A SERIES BECOME VOLUMES OF THEIR OWN (the DICOM reader's partsOf; stage 1 of the single copy, piece 3;
// TRACKING-LIST 58; Ron, 2026-12-10, 11:43), on images made here, one test per case of his rule: passes that overlap, one
// volume each, named by the time they were scanned; parts that only follow one another (step and shoot, passes that just
// touch), one volume; a localizer, its own one-slice volume; bolus images at one table position, a series in time of
// their own; a dynamic series with an image missing, one volume as before; and what must not change (the gated heart
// CT's phases, a bolus series of its own, multi-frame files). The real series, read only:
// qa/ in version 2's folder, 2026-12-10-subseries-trial/RESULT.md.
//
// The reader is version 1's (logic/readers/dicom-series.ts), loaded at run time as the converter loads it (convert.ts
// v1()): it does not pass the new code's type check.

import { assert, assertEquals } from "jsr:@std/assert";

// deno-lint-ignore no-explicit-any
type Any = any;
const reader: Any = await import(new URL("../../../logic/readers/dicom-series.ts", import.meta.url).href);

let sop = 0;
/** One image: a 2 x 2 axial slice at height z, with the given acquisition number, time and instance number. */
function img(z: number, o: { acq?: string; time?: string; inst?: number; type?: string; frame?: number; iop?: number[] } = {}): Any {
  return {
    sopInstanceUID: `1.2.3.${++sop}`, seriesInstanceUID: "1.2.3", rows: 2, columns: 2, pixelSpacing: [1, 1],
    imageOrientationPatient: o.iop ?? [1, 0, 0, 0, 1, 0], imagePositionPatient: [0, 0, z],
    instanceNumber: o.inst ?? sop, pixels: new Int16Array(4), modality: "CT",
    ...(o.acq !== undefined ? { acquisitionNumber: o.acq } : {}),
    ...(o.time !== undefined ? { acquisitionTime: o.time } : {}),
    ...(o.type !== undefined ? { imageType: o.type } : {}),
    ...(o.frame !== undefined ? { frameNumber: o.frame } : {}),
  };
}
const range = (a: number, b: number, step = 2.5) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, k) => a + k * step);
const summary = (gs: Any[]) => gs.map((g) => [g.seriesInstanceUID.slice(5), g.instances.length, g.temporal?.label, g.temporal?.kind]);

Deno.test("subseries: overlapping acquisitions become one volume each, in scanning order, named by their time", () => {
  // As the lung case's first visit: a chest pass and an abdomen pass overlapping, then two short delayed passes, each
  // with its own acquisition number; listed out of order.
  const passes = [
    { acq: "3", time: "101223", z: range(-462, -322) },
    { acq: "1", time: "100934", z: range(-362, 0) },
    { acq: "4", time: "101527", z: range(-632, -502) },
    { acq: "2", time: "101010", z: range(-687, -237) },
  ];
  const all = passes.flatMap((p) => p.z.map((z) => img(z, { acq: p.acq, time: p.time })));
  const groups = reader.groupSeries(all);
  assertEquals(summary(groups), [
    ["#a0", 146, "10:09:34", "acquisition"], ["#a1", 181, "10:10:10", "acquisition"],
    ["#a2", 57, "10:12:23", "acquisition"], ["#a3", 53, "10:15:27", "acquisition"],
  ]);
  assertEquals(groups.map((g: Any) => g.temporal.splitBy), ["1", "2", "3", "4"].map((value) => ({ tag: "acquisitionNumber", value })));
  // And as the converter takes them: four volumes, nothing left out.
  const v = reader.volumesOfSeries(all);
  assertEquals([v.frames.length, v.labels, v.leftOut], [4, ["10:09:34", "10:10:10", "10:12:23", "10:15:27"], []]);
  assertEquals(v.timing.map((t: Any) => t.kind), ["acquisition", "acquisition", "acquisition", "acquisition"]);
});

Deno.test("subseries: step and shoot, passes that only touch, a stray image, an image alone: one volume, as before (Ron's cases 2 and 5)", () => {
  const whole = (list: Any[]) => assertEquals(summary(reader.groupSeries(list)), [["", list.length, undefined, undefined]]);
  // An axial head CT, 4 images per rotation, one acquisition number per rotation, two zones of different spacing.
  whole([0, 1, 2, 3, 4, 5, 6].map((r) => (r < 3 ? range(r * 10, r * 10 + 7.5) : range(30 + (r - 3) * 20, 30 + (r - 3) * 20 + 15, 5)).map((z) => img(z, { acq: String(r + 1), time: `10001${r}` }))).flat());
  // One image per rotation, each numbered, one image lost (the second critic, finding 2: 24 "localizers").
  whole(range(0, 125, 5).filter((_, k) => k !== 9).map((z, k) => img(z, { acq: String(k + 1), time: "100000" })));
  // Four images per rotation, the last rotation of one image: its image stays with the head.
  whole([...[0, 1, 2].flatMap((r) => range(r * 10, r * 10 + 7.5).map((z) => img(z, { acq: String(r + 1) }))), img(37.5, { acq: "4" })]);
  // Two passes that only touch, the join 0.02 mm off; and the same with one stray image of the second inside the first.
  const touch = [...range(0, 50).map((z) => img(z, { acq: "1" })), ...range(52.52, 100).map((z) => img(z, { acq: "2" }))];
  whole(touch);
  whole([...touch, img(25.3, { acq: "2" })]);
  // A two-image "localizer" that does not say it is one, inside a stack.
  whole([...range(0, 50).map((z) => img(z, { acq: "2" })), img(17, { acq: "1" }), img(33, { acq: "1" })]);
});

Deno.test("subseries: a localizer -- an image whose type says LOCALIZER -- is its own one-slice volume; the stack stays one (Ron's case 3)", () => {
  const stack = range(0, 50).map((z) => img(z, { acq: "2", time: "100000" }));
  const loc = img(17, { acq: "1", time: "095900", type: "ORIGINAL\\PRIMARY\\LOCALIZER" });
  const g = reader.groupSeries([loc, ...stack]);
  assertEquals(summary(g), [["#a0", 21, "10:00:00", "acquisition"], ["#a1", 1, "09:59:00", "localizer"]]);
  // Carrying the pass's own acquisition number, between two passes (the second critic, finding 4 N): taken out all the same.
  const passes = [...range(0, 50).map((z) => img(z, { acq: "1", time: "100000" })), ...range(25, 75).map((z) => img(z, { acq: "2", time: "100100" }))];
  const g2 = reader.groupSeries([...passes, img(12.3, { acq: "1", type: "ORIGINAL\\PRIMARY\\LOCALIZER" })]);
  assertEquals(g2.map((x: Any) => [x.instances.length, x.temporal.kind]), [[21, "acquisition"], [21, "acquisition"], [1, "localizer"]]);
});

Deno.test("subseries: bolus images, each numbered as scanners number them, at one table position are a series in time of their own; at two levels, two (Ron's case 4)", () => {
  const pass = range(0, 97.5).map((z) => img(z, { acq: "5", time: "171507" }));
  const bolus = ["171412", "171449", "171451", "171430"].map((t, k) => img(50, { acq: String(k + 1), time: t }));
  const g = reader.groupSeries([...bolus, ...pass]);
  assertEquals(summary(g), [
    ["#a0", 40, "17:15:07", "acquisition"],
    ["#a1", 1, "1 of 4", "frame"], ["#a2", 1, "2 of 4", "frame"], ["#a3", 1, "3 of 4", "frame"], ["#a4", 1, "4 of 4", "frame"],
  ]);
  assertEquals(new Set(g.slice(1).map((x: Any) => x.temporal.group)).size, 1, "one series in time");
  // In the order they were taken, each with its time for playing (17:14:12, :30, :49, :51).
  assertEquals(g.slice(1).map((x: Any) => x.temporal.timeSec - 61980), [72, 90, 109, 111]);
  // Two levels: two series in time, each image where it was taken.
  const two = [...[50, 80].flatMap((z, l) => [0, 1, 2].map((k) => img(z, { acq: String(10 + 3 * l + k), time: `17141${k}` }))), ...pass];
  const g2 = reader.groupSeries(two);
  assertEquals([g2.length, new Set(g2.filter((x: Any) => x.temporal.kind === "frame").map((x: Any) => x.temporal.group)).size], [7, 2]);
  assert(g2.every((x: Any) => x.temporal.kind !== "frame" || x.instances.length === 1), "one image per frame");
});

Deno.test("subseries: a series in time with images missing stays one volume, whatever is missing (Ron's case 5; the second critic, finding 3)", () => {
  const dyn = (tps: number, missing: [number, number][]) => Array.from({ length: tps }, (_, t) => range(0, 22.5).filter((_, k) => !missing.some(([mt, mk]) => mt === t && mk === k)).map((z) => img(z, { acq: String(t + 1), time: `10000${t}` }))).flat();
  for (const [tps, missing] of [[2, [[1, 4]]], [3, [[0, 2], [2, 7]]], [8, [[7, 4]]]] as [number, [number, number][]][]) {
    const list = dyn(tps, missing);
    assertEquals(summary(reader.groupSeries(list)), [["", list.length, undefined, undefined]], `${tps} time points, ${missing.length} missing`);
  }
});

Deno.test("subseries: two passes over nearly the same range that share no position are passes, one volume each (Ron's case 1; the critic of stage 1 as a whole, finding 7); an even stack stays whole (second round, finding 4)", () => {
  // Interleaved exactly, one even stack at 2.5 mm together: whole, as in Slicer and dcm2niix (an MR in two concatenations
  // has this shape).
  const a = range(0, 200, 5).map((z) => img(z, { acq: "1", time: "100000" }));
  const b = range(2.5, 202.5, 5).map((z) => img(z, { acq: "2", time: "100300" }));
  assertEquals(summary(reader.groupSeries([...b, ...a])), [["", 82, undefined, undefined]]);
  // Step and shoot whose blocks overlap by three slices: one volume (case 2).
  const blocks = [0, 1, 2, 3].flatMap((k) => range(k * 117.5, k * 117.5 + 122.5).map((z) => img(z, { acq: String(k + 1), time: `10000${k}` })));
  assertEquals(reader.groupSeries(blocks).length, 1);
  // Nearly the same range, unevenly spaced together.
  const c = range(0, 400, 5).map((z) => img(z, { acq: "1", time: "100000" }));
  const d = range(41, 401, 5).map((z) => img(z, { acq: "2", time: "100300" }));
  assertEquals(summary(reader.groupSeries([...c, ...d])), [["#a0", 81, "10:00:00", "acquisition"], ["#a1", 73, "10:03:00", "acquisition"]]);
  // And a plain even stack whose acquisition number changes once (step and shoot) stays one volume.
  const e = [...range(0, 50).map((z) => img(z, { acq: "1", time: "100000" })), ...range(52.5, 100).map((z) => img(z, { acq: "2", time: "100010" }))];
  assertEquals(summary(reader.groupSeries(e)), [["", 41, undefined, undefined]]);
});

Deno.test("subseries: a series of localizer images alone stays as it was, one volume (Ron's case 3 is an image apart from a stack; the critic of stage 1 as a whole, finding 7)", () => {
  const locs = [0, 3, 11, 12.5].map((z, k) => img(z, { acq: String(k + 1), time: `09590${k}`, type: "ORIGINAL\\PRIMARY\\LOCALIZER" }));
  assertEquals(summary(reader.groupSeries(locs)), [["", 4, undefined, undefined]]);
});

Deno.test("subseries: what must not change -- frames in time, a bolus series of its own, a plain stack, multi-frame", () => {
  // The gated heart CT: every position k times, acquisition numbers varying: Albula's time split stays.
  const heart = [0, 1, 2, 3, 4].flatMap((ph) => range(0, 20, 0.5).map((z, k) => img(z, { acq: String(1 + (k % 4)), inst: ph * 100 + k })));
  const h = reader.groupSeries(heart);
  assertEquals([h.length, h.every((g: Any) => g.temporal && g.temporal.kind === undefined)], [5, true]);
  // A bolus-tracking series of its own, each image numbered: one frame per image, as before.
  const bolus = Array.from({ length: 10 }, (_, k) => img(0, { acq: String(401 + k), time: `1714${String(10 + k).padStart(2, "0")}` }));
  const b = reader.groupSeries(bolus);
  assertEquals([b.length, b.every((g: Any) => g.temporal?.kind === undefined && g.instances.length === 1)], [10, true]);
  // A plain stack with two acquisition numbers but even spacing: whole.
  assertEquals(summary(reader.groupSeries(range(0, 50).map((z, k) => img(z, { acq: k < 10 ? "1" : "2" })))), [["", 21, undefined, undefined]]);
  // Multi-frame (a frame number on every image): untouched by this rule.
  const mf = [...range(0, 50).map((z, k) => img(z, { acq: "1", frame: k + 1 })), ...range(25, 75).map((z, k) => img(z, { acq: "2", frame: k + 1 }))];
  assertEquals(reader.groupSeries(mf).some((g: Any) => g.temporal?.kind), false);
});

Deno.test("subseries: without scan times, passes are ordered by acquisition number as numbers (critic of piece 3, finding 8)", () => {
  const passes = Array.from({ length: 11 }, (_, p) => range(p * 10, p * 10 + 20).map((z) => img(z, { acq: String(p + 1) })));
  const g = reader.groupSeries(passes.flat());
  assertEquals(g.map((x: Any) => x.temporal.label), Array.from({ length: 11 }, (_, p) => `acquisition ${p + 1}`));
});

Deno.test("subseries: Slicer's spacing test -- within 0.01 mm is even, beyond is a warning", () => {
  const even = range(0, 20, 1).map((z, k) => img(z + (k === 7 ? 0.009 : 0)));
  const uneven = range(0, 20, 1).map((z, k) => img(z + (k === 7 ? 0.02 : 0)));
  assertEquals([reader.sortingWarns(even), reader.sortingWarns(uneven), reader.sortingWarns([img(0)]), reader.sortingWarns([img(0), img(0), img(0)])], [false, true, false, false]);
});

Deno.test("volumes of a series: a localizer in another orientation is a volume of its own, after the others (Ron, 2026-12-11, \"frontal/coronal for both, if available\"; TRACKING-LIST 72, converters 3 and 4)", () => {
  const L = "ORIGINAL\\PRIMARY\\LOCALIZER";
  // PD-1-Lung-00011's scout series: image 1 lateral (rows along A, columns along S), image 2 frontal (along R and S).
  const lateral = img(0, { acq: "1", time: "171153", type: L, iop: [0, -1, 0, 0, 0, -1] });
  const frontal = img(0, { acq: "2", time: "171227", type: L, iop: [1, 0, 0, 0, 0, -1] });
  const v = reader.volumesOfSeries([lateral, frontal]);
  assertEquals(v.frames.length, 2, v.leftOut.join("; "));
  assertEquals(v.leftOut, []);
  assertEquals(v.labels, ["17:11:53", "17:12:27"]);
  assertEquals(v.timing.map((t: Any) => [t.index, t.count, t.kind]), [[0, 2, "localizer"], [1, 2, "localizer"]]);
  // A stack with a localizer in another orientation: the stack first, as before, the localizer after it.
  const stack = range(0, 50).map((z) => img(z, { acq: "2", time: "100000" }));
  const v2 = reader.volumesOfSeries([...stack, img(0, { acq: "1", time: "095900", type: L, iop: [1, 0, 0, 0, 0, -1] })]);
  assertEquals([v2.frames.length, v2.frames[0].dims[2], v2.timing[1].kind, v2.leftOut], [2, 21, "localizer", []]);
  // The stack is a volume of its own, named by its time, not a frame "1 of 2" of a series in time (the critic of
  // converter 3, finding 1).
  assertEquals(v2.timing.map((t: Any) => [t.index, t.count, t.kind, t.label]), [[0, 2, "acquisition", "10:00:00"], [1, 2, "localizer", "09:59:00"]]);
  // An image in another orientation that is not a localizer: left out, as before.
  const v3 = reader.volumesOfSeries([...stack, img(0, { acq: "1", time: "095900", iop: [1, 0, 0, 0, 0, -1] })]);
  assertEquals([v3.frames.length, v3.leftOut], [1, ["1 image in another orientation"]]);
});

Deno.test("volumes of a series: localizers in another orientation that cannot be made one volume are left out, and the series is still read; a scout taken twice in one orientation keeps the other orientation too (the critic of converter 3, findings 2 and 7)", () => {
  const L = "ORIGINAL\\PRIMARY\\LOCALIZER";
  const stack = range(0, 50).map((z) => img(z, { acq: "2", time: "100000" }));
  // Two frontal localizers of two sizes: no volume can be made of them.
  const f1 = img(0, { acq: "1", time: "095900", type: L, iop: [1, 0, 0, 0, 0, -1] });
  const f2 = { ...img(0, { acq: "1", time: "095930", type: L, iop: [1, 0, 0, 0, 0, -1] }), imagePositionPatient: [0, 5, 0], rows: 3, pixels: new Int16Array(6) };
  const v = reader.volumesOfSeries([...stack, f1, f2]);
  assertEquals([v.frames.length, v.frames[0].dims[2], v.labels], [1, 21, ["1 of 1"]]);
  assertEquals(v.leftOut.length, 1);
  assert(v.leftOut[0].startsWith("2 images in another orientation ("), v.leftOut[0]);
  assertEquals(v.leftOutImages.length, 2);
  // Two laterals at one place (taken twice) and a frontal: three pictures, each a localizer by its time.
  const lat = (time: string) => img(0, { acq: "1", time, type: L, iop: [0, -1, 0, 0, 0, -1] });
  const v2 = reader.volumesOfSeries([lat("171153"), lat("171200"), img(0, { acq: "2", time: "171227", type: L, iop: [1, 0, 0, 0, 0, -1] })]);
  assertEquals(v2.leftOut, []);
  assertEquals(v2.timing.map((t: Any) => [t.kind, t.label]), [["localizer", "17:11:53"], ["localizer", "17:12:00"], ["localizer", "17:12:27"]]);
});

Deno.test("converter 5: a part repeated over the same range beside a part reaching elsewhere is a pass, each its own volume (Ron, 2026-12-12, PD-1-Lung-00016's GE series)", () => {
  // As the GE series: a chest pass, an abdomen-pelvis pass 35 s later, and 2 min 14 s after that a repeat of the abdomen
  // and pelvis over nearly its range and on its positions. Before: one volume with a gap.
  const passes = [
    { acq: "1", time: "114801", z: range(-343, -13) },
    { acq: "2", time: "114836", z: range(-688, -188) },
    { acq: "3", time: "115050", z: range(-688, -283) },
  ];
  const all = passes.flatMap((p) => p.z.map((z) => img(z, { acq: p.acq, time: p.time })));
  assertEquals(summary(reader.groupSeries(all)).map((x) => x.slice(1)), [[133, "11:48:01", "acquisition"], [201, "11:48:36", "acquisition"], [163, "11:50:50", "acquisition"]]);
  // Every part over the same range is still a series in time with something missing: one volume (unchanged).
  const twice = [range(-688, -188), range(-688, -283)].flatMap((z, i) => z.map((v) => img(v, { acq: String(i + 1), time: i ? "115050" : "114836" })));
  assertEquals(reader.groupSeries(twice).length, 1);
});
