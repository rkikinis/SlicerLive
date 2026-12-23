// THE FORMAT REPOSITORY'S DICOM MODULE (dicom-io.ts; SCORES-PLAN.md piece 4, part 0). Version 1's tests of the code copied
// (logic/dicom-io.test.ts at the branch v1, 2f03a08) ported: the library loaded here, not injected; "no other file reaches
// dcmjs" is the build's rule now (tools/build-lib.ts, tested in tools/build.test.ts). Then version 2's own: colors written
// against D50 and read back as written (Ron, 2026-11-21), version 1's D65 reading kept for the files version 1 wrote.

import { assert, assertEquals } from "../../core/testing.testing.ts";
// @ts-types="../../vendor/dcmjs/dcmjs.d.ts"
import dcmjs from "../../vendor/dcmjs/dcmjs.es.js";
import { dicomIO, dsString } from "./dicom-io.ts";

Deno.test("DicomIO: a dataset written and read back is the same", async () => {
  const io = dicomIO();
  const sop = io.newUid();
  const file = io.toFile({
    _meta: { TransferSyntaxUID: { vr: "UI", Value: ["1.2.840.10008.1.2.1"] }, MediaStorageSOPInstanceUID: { vr: "UI", Value: [sop] } },
    SOPClassUID: "1.2.840.10008.5.1.4.1.1.7", SOPInstanceUID: sop, PatientName: "TEST^IO", Modality: "OT",
  });
  const back = io.naturalize(io.readFile(file.write()).dict);
  assertEquals(back.SOPInstanceUID, sop);
  assertEquals((back.PatientName as { Alphabetic?: string }[] | string | undefined) !== undefined, true);
  assertEquals(io.denaturalize({ Modality: "OT" })["00080060"].Value, ["OT"]);
  assertEquals(io.dicomLabToRgb([65535, 32896, 32896]).map((v) => Math.round(v * 100) / 100), [1, 1, 1]);
});

// DECIMALS KEEP THEIR EXPONENT. dcmjs 0.41 cut "3.5163338899999997e-10" to "3.51633388999999" -- an orientation
// component of 3.5 where the value is zero but for rounding -- found by dciodvfy on the first BIDS import, 2026-09-28.
// logic/dicom-io.ts formats every DS number itself (dsString) before dcmjs sees it.
Deno.test("DS numbers: at most 16 characters, exponent kept, value within the last digit", async () => {
  
  for (const x of [3.5163338899999997e-10, -1.4210854715202004e-14, 1.0000000088506624, -86.02871704101562, 0.30000000000000004, 1e21, -0.0000123456789, 0, -0]) {
    const s = dsString(x);
    assertEquals(s.length <= 16, true, `${x} -> "${s}" is ${s.length} characters`);
    assertEquals(/^[-+0-9.eE]+$/.test(s), true, `${s} holds a character DS does not allow`);
    const rel = x === 0 ? Math.abs(Number(s)) : Math.abs(Number(s) - x) / Math.abs(x);
    assertEquals(rel < 1e-9, true, `${x} -> ${s} (relative error ${rel})`);
  }
  // And through a whole write: the orientation read back is the one written.
  const io = dicomIO();
  const iop = [-0.9988157109931, 0.0454132697, -0.017458820386, -0.0454201933143, -0.9989679704772, 3.5163338899999997e-10];
  const bytes = io.toFile({
    SOPClassUID: "1.2.840.10008.5.1.4.1.1.4", SOPInstanceUID: io.newUid(), ImageOrientationPatient: iop, PixelSpacing: [1.0000000077603204, 1],
    _meta: { TransferSyntaxUID: { Value: ["1.2.840.10008.1.2.1"], vr: "UI" }, MediaStorageSOPClassUID: { Value: ["1.2.840.10008.5.1.4.1.1.4"], vr: "UI" }, MediaStorageSOPInstanceUID: { Value: ["1.2.3"], vr: "UI" } },
  }).write();
  const back = io.naturalize(io.readFile(bytes).dict) as { ImageOrientationPatient: number[] };
  back.ImageOrientationPatient.forEach((v, i) => assertEquals(Math.abs(Number(v) - iop[i]) < 1e-12, true, `IOP[${i}]: wrote ${iop[i]}, read ${v}`));
});

// ...and inside a one-item sequence given as a plain object, the form dcmjs's normalizer builds (critic 2026-09-28,
// finding 7: those were passed through untouched and dcmjs still cut them).
Deno.test("DS numbers inside an object-form sequence keep their exponent too", async () => {
  const io = dicomIO();
  const bytes = io.toFile({
    SOPClassUID: "1.2.840.10008.5.1.4.1.1.4.1", SOPInstanceUID: io.newUid(),
    SharedFunctionalGroupsSequence: { PixelMeasuresSequence: { SliceThickness: 3.5163338899999997e-10, PixelSpacing: [1, 1] } },
    _meta: { TransferSyntaxUID: { Value: ["1.2.840.10008.1.2.1"], vr: "UI" }, MediaStorageSOPClassUID: { Value: ["1.2.840.10008.5.1.4.1.1.4.1"], vr: "UI" }, MediaStorageSOPInstanceUID: { Value: ["1.2.3"], vr: "UI" } },
  }).write();
  const back = io.naturalize(io.readFile(bytes).dict) as { SharedFunctionalGroupsSequence: unknown };
  const sq = back.SharedFunctionalGroupsSequence as { PixelMeasuresSequence: { SliceThickness: number } | { SliceThickness: number }[] } | { PixelMeasuresSequence: { SliceThickness: number } }[];
  const item = Array.isArray(sq) ? sq[0] : sq;
  const pm = Array.isArray(item.PixelMeasuresSequence) ? item.PixelMeasuresSequence[0] : item.PixelMeasuresSequence;
  assertEquals(Math.abs(Number(pm.SliceThickness) - 3.5163338899999997e-10) < 1e-18, true, `read ${pm.SliceThickness}`);
});

// PRIVATE TAGS IN THE ODD REPEATING GROUPS KEEP THEIR NUMBER (logic/dicom-io.ts, naturalizeKeepingOdd; 2026-10-28). dcmjs
// from 0.50 names (6001,0010) and (6000,0010) both OverlayRows, so one value was lost, and GE's (7FD1,0010) became
// RETIRED_VariablePixelData, written back as (7F00,0010).
Deno.test("odd groups in the curve, overlay and pixel-data ranges keep their number; the real overlay keeps its value", async () => {
  const io = dicomIO();
  const nat = io.naturalize({
    "00080060": { vr: "CS", Value: ["CT"] }, "60000010": { vr: "US", Value: [512] }, "60010010": { vr: "LO", Value: ["VENDOR B"] },
    "50010010": { vr: "LO", Value: ["VENDOR A"] }, "7FD10010": { vr: "LO", Value: ["GEIIS"] },
    "00081115": { vr: "SQ", Value: [{ "0020000E": { vr: "UI", Value: ["1.2.3"] }, "7FD10010": { vr: "LO", Value: ["IN AN ITEM"] } }] },
  });
  assertEquals(nat.OverlayRows, 512, "the real overlay's value");
  assertEquals([nat["60010010"], nat["50010010"], nat["7FD10010"]], ["VENDOR B", "VENDOR A", "GEIIS"]);
  assertEquals(Object.keys(nat).some((k) => /^RETIRED_(NumberOfPoints|VariablePixelData)$/.test(k)), false);
  const item = (Array.isArray(nat.ReferencedSeriesSequence) ? nat.ReferencedSeriesSequence[0] : nat.ReferencedSeriesSequence) as Record<string, unknown>;
  assertEquals([item.SeriesInstanceUID, item["7FD10010"]], ["1.2.3", "IN AN ITEM"]);
  // Written back: the numbered keys are left out, as 0.41 left them; nothing lands in group 7F00.
  assertEquals(Object.keys(io.denaturalize(nat)).filter((t) => t.startsWith("7F") || t.startsWith("5001") || t.startsWith("6001")), []);
});

Deno.test("dcmjs's piece lookup: the same bytes as dcmjs's own scan, and time growing with the size, not its square", async () => {
  const io = dicomIO();
  // A Tractography-like dataset of n tracks of 60 points: the shape that took 945 s to write at 370,000 (2026-10-30).
  const file = (n: number) => io.toFile({
    SOPClassUID: "1.2.840.10008.5.1.4.1.1.66.6", SOPInstanceUID: "2.25.1",
    TrackSetSequence: Array.from({ length: 10 }, (_, i) => ({ TrackSetNumber: i + 1, TrackSetLabel: `set ${i}`,
      TrackSequence: Array.from({ length: n / 10 }, (_, k) => ({ PointCoordinatesData: Float32Array.from({ length: 180 }, (_, j) => (k * 7 + j) % 100).buffer })) })),
    _meta: { MediaStorageSOPClassUID: { Value: ["1.2.840.10008.5.1.4.1.1.66.6"], vr: "UI" }, MediaStorageSOPInstanceUID: { Value: ["2.25.1"], vr: "UI" }, TransferSyntaxUID: { Value: ["1.2.840.10008.1.2.1"], vr: "UI" } },
  });
  const timed = (n: number) => { const f = file(n), t0 = performance.now(), b = new Uint8Array(f.write()); return { b, s: (performance.now() - t0) / 1000 }; };
  // The patched lookup against dcmjs's own scan on the same dataset: the bytes must be identical.
  const proto = Object.getPrototypeOf(new (dcmjs as unknown as { data: { WriteBufferStream: new (n: number) => { view: object } } }).data.WriteBufferStream(16).view) as Record<string | symbol, unknown>;
  const own = proto[Symbol.for("albula.dcmjs.binaryFindStart")] as (() => number) | undefined;
  assertEquals(typeof own, "function", "the binary search is installed and dcmjs's own scan kept beside it");
  const fast = timed(10_000).b, ours = proto.findStart;
  proto.findStart = own!;
  try { assertEquals(timed(10_000).b, fast); } finally { proto.findStart = ours; }
  // Linear, not quadratic: 8 times the tracks may take at most 16 times as long (dcmjs's own scan on this dataset: about
  // 38 times, 0.45 -> 17 s on an M1 Max under load; the critic, 2026-10-30). A floor of 0.05 s keeps a very fast first run
  // from deciding it.
  const small = timed(10_000).s, big = timed(80_000).s;
  if (big > 16 * Math.max(small, 0.05)) throw new Error(`80,000 tracks took ${big.toFixed(2)} s against ${small.toFixed(2)} s for 10,000`);
});

Deno.test("dcmjs's piece lookup: a position that is not a number is refused as dcmjs's own scan refuses it", async () => {
  dicomIO();
  const view = new (dcmjs as unknown as { data: { WriteBufferStream: new (n: number) => { view: { checkSize(n: number): void; findStart(s: number): number | undefined } } } }).data.WriteBufferStream(16).view;
  view.checkSize(100);
  assertEquals(view.findStart(NaN), undefined);
  assertEquals(view.findStart(40), 2);
});


Deno.test("io dicom: colors written against D50 read back as written with the D50 reading; version 1's D65 reading of them is off; out-of-range colors clamped", () => {
  const io = dicomIO();
  for (const rgb of [[0.9, 0.2, 0.1], [0.2, 0.4, 0.9], [0.5, 0.5, 0.5], [1, 1, 1], [0, 0, 0]]) {
    const lab = io.rgbToDicomLab(rgb);
    assert(lab.every((v) => Number.isInteger(v) && v >= 0 && v <= 65535), String(lab));
    const back = io.dicomLabToRgbD50(lab);
    assert(back.every((v, i) => Math.abs(v - rgb[i]) < 0.002), `${rgb} -> ${back}`);
  }
  // Blue read with version 1's D65 loses its red (the critic's finding 1): the reason the two readings stay apart.
  const v1 = io.dicomLabToRgb(io.rgbToDicomLab([0.2, 0.4, 0.9]));
  assert(Math.abs(v1[0] - 0.2) > 0.05, String(v1));
  // A color past 1 (or below 0) is written as the nearest in range, never wrapped (finding 6: 1.03 became near-black).
  assertEquals(io.rgbToDicomLab([1.03, 1, 1]), io.rgbToDicomLab([1, 1, 1]));
  assertEquals(io.rgbToDicomLab([-0.2, 0, 0]), io.rgbToDicomLab([0, 0, 0]));
});

Deno.test("io dicom: decimals: the value dcmjs alone would cut is written whole (version 1's dsString)", () => {
  const cut = "3.51633388999999";
  const raw = (dcmjs as unknown as { data: { DicomMetaDictionary: { denaturalizeDataset(d: unknown): Record<string, { Value: unknown[] }> } } })
    .data.DicomMetaDictionary.denaturalizeDataset({ SliceThickness: String(3.5163338899999997e-10) })["00180050"].Value[0];
  assert(String(raw).length > 16 || String(raw) === cut, String(raw));
  const ours = dsString(3.5163338899999997e-10);
  assert(ours.length <= 16 && ours !== cut && /e-10$/.test(ours), ours);
  assert(Math.abs(Number(ours) - 3.5163338899999997e-10) < 1e-24, ours);
});
