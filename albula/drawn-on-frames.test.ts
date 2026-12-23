// WHICH VOLUME OF A MULTI-FRAME SCAN A SEGMENTATION WAS DRAWN ON (database/server/drawn-on.ts with the I/O module's writer
// and its "say what a DICOM segmentation was drawn on", version 2; here, outside both modules, as a test that uses two;
// the critic of 2026-12-13, morning fixes, finding 2). An Enhanced MR file holding two echoes is one image and two volumes:
// every volume lists the same one image, so by images the two tie, and before the tie went to the first without a word.
// Albula's writer names each source frame by its number; read back, the frames tell the volumes apart.

import { assert, assertEquals } from "jsr:@std/assert";
import { segmentationToDicomSeg } from "./io/server/dicom-seg.ts";
import { segmentationReferences } from "./io/server/seg-refs.ts";
import { tiedWords, volumeNamed, volumesInWords } from "./database/server/drawn-on.ts";
import { volumesInWords as pageWords } from "./load-save/page/segmentation-scan.ts";

// deno-lint-ignore no-explicit-any
const v1 = (p: string): Promise<any> => import(new URL(`../logic/${p}`, import.meta.url).href);
const dcmjs = (await v1("dcmjs.ts")).default;
const { parseInstances, setDcmjs, volumesOfSeries } = await v1("readers/dicom-series.ts");
setDcmjs(dcmjs);

const ENHANCED_MR = "1.2.840.10008.5.1.4.1.1.4.1";
const NX = 6, NY = 5;

/** One Enhanced MR file of two echoes at z 0, 2, 4 (frames interleaved), as dicom-seg.multiframe.test.ts makes it. */
function twoEchoes(): ArrayBuffer {
  const frames = [0, 2, 4].flatMap((z) => [{ z, te: 2 }, { z, te: 4 }]);
  const px = new Uint16Array(NX * NY * frames.length).fill(100);
  const sop = "2.25.71000001";
  const ds: Record<string, unknown> = {
    SOPClassUID: ENHANCED_MR, SOPInstanceUID: sop, StudyInstanceUID: "2.25.71000002", SeriesInstanceUID: "2.25.71000003", FrameOfReferenceUID: "2.25.71000004",
    Modality: "MR", PatientName: "TEST^MULTIFRAME", PatientID: "TEST-MF", SeriesDescription: "synthetic", InstanceNumber: 1,
    Rows: NY, Columns: NX, NumberOfFrames: frames.length, BitsAllocated: 16, BitsStored: 12, HighBit: 11, PixelRepresentation: 0,
    SamplesPerPixel: 1, PhotometricInterpretation: "MONOCHROME2",
    SharedFunctionalGroupsSequence: [{ PlaneOrientationSequence: [{ ImageOrientationPatient: [1, 0, 0, 0, 1, 0] }], PixelMeasuresSequence: [{ PixelSpacing: [0.8, 0.5], SliceThickness: 2 }] }],
    PerFrameFunctionalGroupsSequence: frames.map((f) => ({ PlanePositionSequence: [{ ImagePositionPatient: [0, 0, f.z] }], FrameContentSequence: [{ FrameAcquisitionDateTime: "20260101120000.000000" }], MREchoSequence: [{ EffectiveEchoTime: f.te }] })),
    PixelData: [px.buffer],
    _meta: { MediaStorageSOPClassUID: { Value: [ENHANCED_MR], vr: "UI" }, MediaStorageSOPInstanceUID: { Value: [sop], vr: "UI" }, TransferSyntaxUID: { Value: ["1.2.840.10008.1.2.1"], vr: "UI" } },
  };
  return (dcmjs.data as unknown as { datasetToDict(d: unknown): { write(): ArrayBuffer } }).datasetToDict(ds).write();
}

Deno.test("drawn on: a segmentation of the second echo of a multi-frame MR is said to lie on the second volume, by frame; by image alone the two are said to tie", async () => {
  const buf = twoEchoes();
  const { frames: vols } = volumesOfSeries(await parseInstances([buf]));
  assertEquals(vols.length, 2);
  const images = vols.map((v: { meta: { sopInstanceUIDs: string[]; frameNumbers: number[] } }) => ({ uids: v.meta.sopInstanceUIDs, frameNumbers: v.meta.frameNumbers }));
  const tmp = await Deno.makeTempDir({ prefix: "albula drawn on " });
  try {
    for (const form of ["labelmap", "binary"] as const) {
      const lab = new Uint8Array(NX * NY * 3).fill(1, NX + 1, NX + 4);
      const out = await segmentationToDicomSeg(lab, vols[1].dims, [{ labelValue: 1, name: "one" }], [buf], { sopInstanceUIDs: images[1].uids, frameNumbers: images[1].frameNumbers, form });
      await Deno.writeFile(`${tmp}/${form}.dcm`, out.bytes as Uint8Array);
      const named = await segmentationReferences(`${tmp}/${form}.dcm`);
      assertEquals(volumeNamed(images, named), { volume: 1 }, form);
      // The same file read as version 1 of the service gave it, images only: the volumes tie, and that is said.
      assertEquals(volumeNamed(images, { instances: named.instances }), { tied: [0, 1] }, form);
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
  assertEquals(tiedWords([0, 1], 2), "its file names images that volumes 1 and 2 of 2 hold alike, and not which of them it was drawn on");
  assertEquals(volumeNamed([{ uids: ["a", "b"] }, { uids: ["c"] }], { instances: ["x"] }), undefined);
  assertEquals(volumeNamed([{ uids: ["a", "b"] }, { uids: ["b", "c", "d"] }], { instances: ["b", "c"] }), { volume: 1 });
});

// A TIE IN FEW WORDS (the critic of the afternoon fixes, 2026-12-13, finding 5): on the 194 multi-frame series of several
// volumes, read by images alone, 8,948 of 11,301 volumes tie, and the longest sentence listed 141 volumes in 710
// characters. Runs of three or more are said as "a to b"; more than four parts, the count and the first three. The page's
// copy of the rule (Load / Save) says the same words.
Deno.test("a tie is said in few words, the same on the server and on the page: runs as \"a to b\", a long scattered list by its count", () => {
  const all = Array.from({ length: 141 }, (_, v) => v);
  const cases: [number[], number, string][] = [
    [[0, 1], 2, "volumes 1 and 2 of 2"],
    [[1, 2, 3], 4, "volumes 2 to 4 of 4"],
    [all, 141, "volumes 1 to 141 of 141"],
    [[0, 2, 3, 4, 5, 9], 10, "volumes 1, 3 to 6 and 10 of 10"],
    [[1, 3, 5, 7, 9, 11], 141, "6 of the 141 volumes (2, 4, 6 and others)"],
    [[4], 5, "volume 5 of 5"],
  ];
  for (const [v, of, words] of cases) {
    assertEquals(volumesInWords(v, of), words);
    assertEquals(pageWords(v, of), words, "the page says the same");
  }
  const long = tiedWords(all, 141);
  assertEquals(long, "its file names images that volumes 1 to 141 of 141 hold alike, and not which of them it was drawn on");
  assert(long.length < 120, `${long.length} characters`);
});
