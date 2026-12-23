// "WRITE A SEGMENTATION AS DICOM" (write-dicom-seg.ts; SCORES-PLAN.md piece 4a): the service as the Databases module will ask
// it: the scan's own files named, the writing on a helper thread, the file and its record's row back; refusals in words.
// Version 1's reader checks the file (tests may compare with version 1).

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { writeDicomSeg } from "./write-dicom-seg.ts";
// VERSION 1'S CODE, LOADED BY A PATH MADE WHILE RUNNING: tests may compare with version 1 (self-contained.test.ts), and
// version 1's files are not written to version 2's type check, which does not follow such a path.
// deno-lint-ignore no-explicit-any
const v1 = (p: string): Promise<any> => import(new URL(`../../../logic/${p}`, import.meta.url).href);
const { makeCtSeries } = await v1("test-dicom.ts");
const { decodeSegmentation } = await v1("readers/dicom-seg.ts");
const dcmjs = (await v1("dcmjs.ts")).default;
const { setDcmjs } = await v1("readers/dicom-series.ts");
setDcmjs(dcmjs);

Deno.test("io: a segmentation written as DICOM on a helper thread, from the scan's files on disk; read back the same; refusals in words", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula seg write " });
  const scratchWas = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SCRATCH_DIR", `${tmp}/scratch`);
  try {
    const [nx, ny, nz] = [16, 12, 6];
    const series = await makeCtSeries(nx, ny, nz);
    const files: string[] = [];
    for (const [i, b] of series.instances.entries()) { const f = `${tmp}/${i}.dcm`; await Deno.writeFile(f, new Uint8Array(b)); files.push(f); }
    const labels = new Uint8Array(nx * ny * nz);
    for (let k = 1; k < 4; k++) for (let j = 2; j < 8; j++) for (let i = 3; i < 10; i++) labels[k * nx * ny + j * nx + i] = 1;
    const want = labels.reduce((n, v) => n + (v ? 1 : 0), 0);
    const r = await writeDicomSeg({ sourceFiles: files.reverse(), labels, dims: [nx, ny, nz], name: "ts.v2:liver of CT test",
      segments: [{ labelValue: 1, name: "Liver", color: [0.6, 0.3, 0.2], code: "SCT:10200004", type: "Liver", networkName: "liver" }],
      algorithmName: "ts.v2:liver", codeTables: ["segmentation-comparison 0a1b2c3d"] });
    assert(r.ok, r.ok ? "" : r.why);
    if (!r.ok) return;
    assertEquals([r.segments, r.unlistedVoxels, r.index.modality, r.index.seriesDescription], [1, 0, "SEG", "ts.v2:liver of CT test"]);
    // The caller's label map is read, never taken (the 4a critic, finding 7); the hand-over folder is gone after.
    assertEquals(labels.reduce((n, v) => n + (v ? 1 : 0), 0), want);
    assertEquals([...Deno.readDirSync(`${tmp}/scratch`)].length, 0);
    assert(r.index.derivedFrom?.parentSeriesUID, "the record's row names the scan it was made on");
    const back = await decodeSegmentation(r.bytes.buffer.slice(r.bytes.byteOffset, r.bytes.byteOffset + r.bytes.byteLength) as ArrayBuffer, { dims: [nx, ny, nz], ijkToRAS: series.ijkToRAS });
    assertEquals(back.lab.reduce((n: number, v: number) => n + (v === 1 ? 1 : 0), 0), want);
    // Refused in words: no files; a label map not on the grid; a file missing.
    for (const [seg, re] of [
      [{ sourceFiles: [], labels: new Uint8Array(nx * ny * nz), dims: [nx, ny, nz], name: "x", segments: [] }, /own DICOM files were not found/],
      [{ sourceFiles: files, labels: new Uint8Array(5), dims: [nx, ny, nz], name: "x", segments: [] }, /not on its scan's grid/],
      [{ sourceFiles: [...files, `${tmp}/gone.dcm`], labels: new Uint8Array(nx * ny * nz), dims: [nx, ny, nz], name: "x", segments: [] }, /could not be read; nothing was written/],
      [{ sourceFiles: files, labels: new Uint8Array(nx * ny * nz), dims: [nx, ny, nz], name: "x", segments: [{ labelValue: 1, name: "L" }] }, /empty: nothing to write/],
      [{ sourceFiles: files, labels: labels, dims: [nx, ny, nz], name: " ", segments: [{ labelValue: 1, name: "L" }] }, /no name/],
    ] as const) {
      const x = await writeDicomSeg(seg as never);
      assert(!x.ok && re.test(x.why), JSON.stringify(x));
    }
    // Files of two series (finding 6): refused.
    const other = await makeCtSeries(nx, ny, nz);
    const mixed: string[] = [...files.slice(0, 3)];
    for (const [i, b] of other.instances.slice(3).entries()) { const f = `${tmp}/o${i}.dcm`; await Deno.writeFile(f, new Uint8Array(b)); mixed.push(f); }
    const two = await writeDicomSeg({ sourceFiles: mixed, labels, dims: [nx, ny, nz], name: "x", segments: [{ labelValue: 1, name: "L" }] });
    assert(!two.ok && /more than one series/.test(two.why), JSON.stringify(two));
  } finally {
    if (scratchWas === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR"); else Deno.env.set("ALBULA_SCRATCH_DIR", scratchWas);
    await Deno.remove(tmp, { recursive: true });
  }
});
