// "READ A DICOM SEGMENTATION ONTO A SCAN'S GRID" (read-dicom-seg.ts; SCORES-PLAN.md piece 4b): the Databases module's test of
// step 6 piece 1, moved with the reading, on the same real saved file (read only, from the databases the build gives the
// tests; found through the record, opened read only); and version 2's own: a file version 2 writes reads back with its colors
// as written (D50) and its network names; a file version 1 wrote is read against D65, as written.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { DatabaseSync } from "node:sqlite";
import { readDicomSeg } from "./read-dicom-seg.ts";
import { segmentationToDicomSeg } from "./dicom-seg.ts";

const TEST_DATABASES = Deno.env.get("ALBULA_TEST_DATABASES");
if (!TEST_DATABASES) throw new Error("ALBULA_TEST_DATABASES is not set: the databases folder the build gives the tests (build.ts --test sets it).");
// By its real path: the suite names the databases through a link, which its sandbox does not open.
const DB = Deno.realPathSync(`${TEST_DATABASES}/SlicerAlbulaMain`);
// FastSurfer's brain parts of ds000113 sub-01 on its cropped T1 (the scene "MR ds000113-sub-01 · MR T1w 3D TFE 0.67 mm ·
// 2026-09-06 (cropped)", its node n10 on n6): the T1's grid as the scene keeps it.
const SEG = "2.25.626356207957164629638824286815024830347";
const GRID = {
  dims: [230, 321, 250] as [number, number, number],
  ijkToRAS: [-0.6932803392410218, 0.04502234980461785, -0.07984750997749754, 86.845076433292, 0.03229822590943327, 0.6558801531791552, 0.11540934251372852, -105.992403949788, 0.09065778553485582, 0.11062861233949212, -0.6517280945341579, 54.4773909276657, 0, 0, 0, 1],
};


/** The file of a series, as the record names it (read only). */
function fileOf(series: string): string {
  const db = new DatabaseSync(`${DB}/albula.sqlite`, { readOnly: true });
  try {
    const row = db.prepare("SELECT file FROM images WHERE series = ? AND file IS NOT NULL ORDER BY file LIMIT 1").get(series) as { file: string } | undefined;
    if (!row) throw new Error(`no file for ${series}`);
    return row.file.startsWith("/") ? row.file : `${DB}/${row.file}`;
  } finally {
    db.close();
  }
}

Deno.test("io: a saved segmentation read onto its scan's grid: one label map the grid's size, each structure's number, label, codes and color as the file says", async () => {
  const r = await readDicomSeg(fileOf(SEG), GRID);
  assert(r.ok, JSON.stringify(r));
  const n = GRID.dims[0] * GRID.dims[1] * GRID.dims[2];
  assertEquals(r.layers.map((l) => l.length), [n]);
  const present = new Set<number>();
  for (const v of r.layers[0]) present.add(v);
  present.delete(0);
  assert(r.structures.length > 50, `${r.structures.length} structures`);
  for (const v of present) assert(r.structures.some((s) => s.value === v), `label ${v} not listed`);
  for (const s of r.structures.filter((s) => !s.empty)) assert(present.has(s.value), `${s.label} (${s.value}) has no voxel`);
  const wm = r.structures.find((s) => s.value === 1)!;
  assertEquals(wm.codes.type?.value, "68523003");
  assert(wm.color.length === 3 && wm.color.every((c) => c >= 0 && c <= 1));
  assertEquals(r.writtenBy, "SlicerAlbula");
  assert(!r.structures.some((s) => s.networkName), "a file version 1 wrote has no network names");
  const missing = await readDicomSeg(`${DB}/no such file.dcm`, GRID);
  assertEquals(missing, { ok: false, why: "Its file is missing from the database's folder." });
});

Deno.test("io: a file version 2 writes reads back with its colors as written (D50) and its network names; a file version 1 wrote, against D65", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula seg read " });
  try {
    // A small scan of the test helper (version 1's, as the writer's tests use it), loaded while running.
    // deno-lint-ignore no-explicit-any
    const v1 = (p: string): Promise<any> => import(new URL(`../../../logic/${p}`, import.meta.url).href);
    const { makeCtSeries } = await v1("test-dicom.ts");
    const dcmjs = (await v1("dcmjs.ts")).default;
    (await v1("readers/dicom-series.ts")).setDcmjs(dcmjs);
    const series = await makeCtSeries(8, 8, 4);
    const labels = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < 40; i++) labels[i + 64] = 1;
    for (let i = 0; i < 40; i++) labels[i + 160] = 2;
    // 8-bit colors, as every writer starts from (the white point check needs them).
    const blue = [51, 102, 230].map((c) => c / 255) as [number, number, number], red = [230, 51, 26].map((c) => c / 255) as [number, number, number];
    const segs = [{ labelValue: 1, name: "A", color: blue, networkName: "a_net" }, { labelValue: 2, name: "B", color: red, networkName: "b_net" }];
    const out = await segmentationToDicomSeg(labels, [8, 8, 4], segs, series.instances);
    await Deno.writeFile(`${tmp}/v2.dcm`, out.bytes);
    const r = await readDicomSeg(`${tmp}/v2.dcm`, { dims: [8, 8, 4], ijkToRAS: series.ijkToRAS });
    assert(r.ok, JSON.stringify(r));
    for (const [v, want, net] of [[1, blue, "a_net"], [2, red, "b_net"]] as const) {
      const s = r.structures.find((x) => x.value === v)!;
      assert(s.color.every((c, i) => Math.abs(c - want[i]) < 0.002), `${s.label}: ${s.color}`);
      assertEquals(s.networkName, net);
    }
    // The same file with version 1's mark (layout 1, no facts): read against D65, as version 1 wrote its files.
    // Written plain (not deflated), so it can be changed and written again.
    const plain = await segmentationToDicomSeg(labels, [8, 8, 4], segs, series.instances, { compress: false });
    const dict = dcmjs.data.DicomMessage.readFile(plain.bytes.buffer.slice(plain.bytes.byteOffset, plain.bytes.byteOffset + plain.bytes.byteLength));
    dict.dict["00770010"] = { vr: "LO", Value: ["SlicerAlbula provenance 1"] };
    delete dict.dict["00771002"];
    await Deno.writeFile(`${tmp}/v1.dcm`, new Uint8Array(dict.write()));
    const old = await readDicomSeg(`${tmp}/v1.dcm`, { dims: [8, 8, 4], ijkToRAS: series.ijkToRAS });
    assert(old.ok);
    // Exactly as version 1 read it (its own D65 conversion, dicom-lab.ts, the critic's finding 5).
    const { dicomIO } = await import("./dicom-io.ts");
    const dcm = dicomIO();
    const labOf = (d: { dict: Record<string, unknown> }, v: number) => (dcmjs.data.DicomMetaDictionary.naturalizeDataset(d.dict).SegmentSequence as { SegmentNumber: number; RecommendedDisplayCIELabValue: number[] }[]).find((x) => Number(x.SegmentNumber) === v)!.RecommendedDisplayCIELabValue;
    for (const v of [1, 2]) assertEquals(old.structures.find((x) => x.value === v)!.color, dcm.dicomLabToRgb([...labOf(dict, v)]));
    assert(!old.structures.find((x) => x.value === 1)!.networkName);
    // The same D50 file with no mark of anyone's (another program's, written as DICOM now says): the check finds D50.
    const bare = dcmjs.data.DicomMessage.readFile(plain.bytes.buffer.slice(plain.bytes.byteOffset, plain.bytes.byteOffset + plain.bytes.byteLength));
    for (const k of Object.keys(bare.dict)) if (k.startsWith("0077")) delete bare.dict[k];
    bare.dict["00181020"] = { vr: "LO", Value: ["another program 1.0"] };
    await Deno.writeFile(`${tmp}/other.dcm`, new Uint8Array(bare.write()));
    const other = await readDicomSeg(`${tmp}/other.dcm`, { dims: [8, 8, 4], ijkToRAS: series.ijkToRAS });
    assert(other.ok);
    for (const v of [1, 2]) assertEquals(other.structures.find((x) => x.value === v)!.color, dcm.dicomLabToRgbD50([...labOf(bare, v)]));
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("io: each file's colors read with the white point it was written with (Ron, 2026-11-23, \"Check each file\"): other programs' files and version 1's unmarked ones as version 1 read them", async () => {
  // Real files of the databases (read only, headers only), one per writer the 4b-1 critic found written with D65's arithmetic:
  // dcmqi (one structure whose D50 reading lands 0.19 of a level from whole by chance), Slicer 5.12, version 1 before its mark.
  const { dicomIO } = await import("./dicom-io.ts");
  const { writtenWhitePoint, offWhole } = await import("./dicom-seg-read.ts");
  const dcmjs = (await import("../../vendor/dcmjs/dcmjs.es.js")).default;
  const dcm = dicomIO();
  const files = [
    `${Deno.realPathSync(TEST_DATABASES!)}/Mediastinal lymph nodes/dicom/11bc8349/08e7f70e/5724572bb8699369d361ce52f6c47ec0.dcm`, // dcmqi 1922a09
    `${DB}/IDCLocal/0/1.3.6.1.4.1.14519.5.2.1.9203.8273.137725913559871949054811984458/images/7bf34779-8610-409c-9b46-17b34ceef5eb.dcm`, // dcmqi ac7d0fe
    `${DB}/SlicerAlbula-SEG/2.25.318492308488100658016649767295337191548.dcm`, // version 1, haversack 0.12.0, before its mark
  ];
  for (const f of files) {
    const b = await Deno.readFile(f);
    const ds = dcmjs.data.DicomMetaDictionary.naturalizeDataset(dcmjs.data.DicomMessage.readFile(b.buffer, { untilTag: "7FE00010" }).dict);
    const labs = (ds.SegmentSequence as { RecommendedDisplayCIELabValue?: number[] }[]).map((x) => x.RecommendedDisplayCIELabValue).filter((l): l is number[] => Array.isArray(l));
    assertEquals(writtenWhitePoint(labs, dcm.dicomLabToRgb, dcm.dicomLabToRgbD50), "D65", f);
    const whole = (to: (l: number[]) => number[]) => labs.filter((l) => offWhole(to([...l])) < 0.1).length;
    assert(whole(dcm.dicomLabToRgb) > whole(dcm.dicomLabToRgbD50), `${f}: ${whole(dcm.dicomLabToRgb)} and ${whole(dcm.dicomLabToRgbD50)} of ${labs.length} whole`);
  }
  // Slicer's vein blue (0, 151, 206), as the critic found it in the second file: read D65, it is itself again.
  const hepatic = [38399, 29410, 23264];
  assertEquals(dcm.dicomLabToRgb(hepatic).map((c) => Math.round(c * 255)), [0, 151, 206]);
  assertEquals(writtenWhitePoint([], dcm.dicomLabToRgb, dcm.dicomLabToRgbD50), "D50", "no colors: DICOM's own");
});
