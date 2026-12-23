// A SEGMENTATION SAVED ON A GANTRY-TILTED OR UNEVENLY SPACED CT OPENS AGAIN WHERE IT WAS DRAWN (database/server/scan-slices.ts,
// with the I/O module's reader and writer; here, outside both modules, as a test that uses two; the critic of
// 2026-12-13, comma and SEG reader, finding 1). A database of its own in a temporary folder: a record file naming a CT and a
// segmentation made from it, the CT's working copy as the converter describes it (its volume's grid, straightened, and its
// images in slice order) with the header file of its files, and the segmentation as Albula's writer writes it (each frame at
// its image's own position). The opening's reading and the working copy's are the I/O module's own. No CT in the six
// databases has a gantry tilt, so the scans here are made by the test.

import { assert, assertEquals, assertMatch } from "jsr:@std/assert";
import { createRecord } from "./database/server/record.ts";
import { makeHeaderFile } from "./database/server/header-file.ts";
import { scanSlices, slicesOfCopy } from "./database/server/scan-slices.ts";
import { labelCopiesMade, readSegmentation } from "./database/server/segmentation.ts";
import { readLabelCopy } from "./database/server/label-copy.ts";
import { readDicomSeg } from "./io/server/read-dicom-seg.ts";
import { segmentationToDicomSeg } from "./io/server/dicom-seg.ts";

// deno-lint-ignore no-explicit-any
const v1 = (p: string): Promise<any> => import(new URL(`../logic/${p}`, import.meta.url).href);
const { makeCtSeries } = await v1("test-dicom.ts");
const series = await v1("readers/dicom-series.ts");
series.setDcmjs((await v1("dcmjs.ts")).default);
const { dicomIO } = await v1("dicom-io.ts");

const DIMS: [number, number, number] = [8, 6, 6];
const SEG = "2.25.9100";

/** A CT whose slice k's first pixel is `place(k)` (LPS), its files, and its copy's straightened volume. */
async function ct(place: (k: number) => number[]) {
  const dcm = await dicomIO();
  const made = await makeCtSeries(DIMS[0], DIMS[1], DIMS[2], { spacing: 0.5, sliceThickness: 2.5 });
  const files: Uint8Array[] = made.instances.map((b: ArrayBuffer, k: number) => {
    const f = dcm.readFile(b);
    const ds = dcm.naturalize(f.dict) as Record<string, unknown>;
    ds._meta = dcm.naturalize(f.meta);
    ds.ImagePositionPatient = place(k);
    return new Uint8Array(dcm.toFile(ds).write());
  });
  const vol = series.reconstructSeries(await series.parseInstances(files.map((b) => b.buffer.slice(0) as ArrayBuffer)));
  return { uid: made.seriesInstanceUID as string, files, vol, grid: { dims: vol.dims as [number, number, number], ijkToRAS: vol.ijkToRAS as number[] } };
}

/** A database holding the CT (its copy and header file) and a segmentation of `lab` saved on it, made from it. */
async function database<T>(scan: Awaited<ReturnType<typeof ct>>, lab: Uint8Array, fn: (root: string) => Promise<T>): Promise<T> {
  const root = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula scan slices " }));
  try {
    const copy = `${root}/SlicerAlbula-Zarr/${scan.uid}.zarr`;
    await Deno.mkdir(`${copy}/0`, { recursive: true });
    await Deno.writeTextFile(`${copy}/zarr.json`, JSON.stringify({ attributes: { albula: { frames: ["0"] } } }));
    await Deno.writeTextFile(`${copy}/0/zarr.json`, JSON.stringify({ attributes: { duckn: { extensions: { albula: { volume: { dims: scan.vol.dims, ijkToRAS: scan.vol.ijkToRAS, meta: scan.vol.meta } } } } } }));
    const h = await makeHeaderFile(scan.uid, scan.files.map((bytes, k) => ({ name: `ct/${k}.dcm`, bytes })));
    await Deno.writeFile(`${copy}/dicom-headers.zst`, h.packed);
    const out = await segmentationToDicomSeg(lab, DIMS, [{ labelValue: 1, name: "one" }, { labelValue: 2, name: "two" }], scan.files.map((b) => b.buffer.slice(0) as ArrayBuffer));
    await Deno.mkdir(`${root}/SlicerAlbula-SEG`);
    await Deno.writeFile(`${root}/SlicerAlbula-SEG/${SEG}.dcm`, out.bytes as Uint8Array);
    const db = createRecord(`${root}/albula.sqlite`);
    try {
      db.prepare("INSERT INTO patients (id, name) VALUES (1, 'Test')").run();
      db.prepare("INSERT INTO studies (uid, patient) VALUES ('1.2', 1)").run();
      db.prepare("INSERT INTO series (uid, study, modality) VALUES (?, '1.2', 'CT')").run(scan.uid);
      db.prepare("INSERT INTO series (uid, study, modality) VALUES (?, '1.2', 'SEG')").run(SEG);
      db.prepare("INSERT INTO images (sop, series, file) VALUES ('2.25.91000', ?, ?)").run(SEG, `SlicerAlbula-SEG/${SEG}.dcm`);
      db.prepare("INSERT INTO made_from (child, parent, kind, label, created_at) VALUES (?, ?, 'segmentation', 'test', '2026-12-13')").run(SEG, scan.uid);
    } finally { db.close(); }
    return await fn(root);
  } finally {
    await labelCopiesMade();
    await Deno.remove(root, { recursive: true });
  }
}

const LAB = (() => {
  const [nx, ny, nz] = DIMS, lab = new Uint8Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) lab[k * nx * ny + j * nx + i] = (i + 2 * j + k) % 4 === 0 ? 1 : i === 5 && j === k % ny ? 2 : 0;
  return lab;
})();
const tan15 = Math.tan(15 * Math.PI / 180);

Deno.test("database: a segmentation saved on a gantry-tilted or unevenly spaced CT opens where it was drawn, and its working copy holds the same (critic 2026-12-13, finding 1)", async () => {
  for (const [name, place] of [
    ["a 15 degree tilt", (k: number) => [0, k * 2.5 * tan15, k * 2.5]],
    ["a tilt of exactly one voxel a slice", (k: number) => [0, k * 0.5, k * 2.5]],
    ["one slice 0.1 mm off its place", (k: number) => [0, 0, k * 2.5 + (k === 3 ? 0.1 : 0)]],
  ] as const) {
    const scan = await ct(place);
    await database(scan, LAB, async (root) => {
      // Where the files put the slices, from the copy's header file, in its slice order.
      const slices = await slicesOfCopy(root, scan.uid, scan.grid);
      assertEquals(slices?.map((p) => p.map((x) => Math.round(x * 1e6) / 1e6)), Array.from({ length: DIMS[2] }, (_, k) => place(k).map((x) => Math.round(x * 1e6) / 1e6)), name);
      // The reading alone, not told: refused, in words that say what is wrong.
      const bare = await readDicomSeg(`${root}/SlicerAlbula-SEG/${SEG}.dcm`, scan.grid);
      assert(!bare.ok, name);
      assertMatch(bare.why, /shifted sideways|spaced unevenly/, name);
      // The opening through the database: told, read where it was drawn.
      const r = await readSegmentation(root, SEG, scan.grid, readDicomSeg, { reader: "albula-dicom-seg-test" });
      assert(r.ok, `${name}: ${JSON.stringify(r)}`);
      assertEquals(r.layers[0], LAB, name);
      // Its working copy, made afterwards from a reading of its own: the same voxels, on the grid the page holds.
      const made = await labelCopiesMade();
      assert(made.length === 1 && /: made:/.test(made[0]), `${name}: ${made.join("; ")}`);
      const back = await readLabelCopy(`${root}/SlicerAlbula-Labels/${SEG}.zarr`);
      assertEquals(back.layers[0], LAB, name);
      assertEquals(back.grid, scan.grid, name);
    });
  }
});

Deno.test("database: a straight scan's slices are where its grid says, so nothing is added to the reading; another grid, or a copy without a header file, says nothing", async () => {
  const scan = await ct((k) => [0, 0, k * 2.5]);
  await database(scan, LAB, async (root) => {
    assertEquals(await slicesOfCopy(root, scan.uid, scan.grid), undefined);
    assertEquals(await scanSlices(root, SEG, scan.grid), undefined);
    const r = await readSegmentation(root, SEG, scan.grid, readDicomSeg);
    assert(r.ok);
    assertEquals(r.layers[0], LAB);
  });
  const tilted = await ct((k) => [0, k * 0.5, k * 2.5]);
  await database(tilted, LAB, async (root) => {
    assert(await scanSlices(root, SEG, tilted.grid), "found through the made-from record");
    assertEquals(await slicesOfCopy(root, tilted.uid, { dims: tilted.grid.dims, ijkToRAS: tilted.grid.ijkToRAS.map((v, i) => i === 3 ? v + 1 : v) }), undefined);
    await Deno.remove(`${root}/SlicerAlbula-Zarr/${tilted.uid}.zarr/dicom-headers.zst`);
    assertEquals(await slicesOfCopy(root, tilted.uid, tilted.grid), undefined);
  });
});

// THE TOLERANCE IS THE FILES' OWN DECIMALS AND THE READING'S THOUSANDTH OF A VOXEL (the critic of 2026-12-13, morning fixes,
// finding 6: straight scans whose positions keep a few decimals were returned, which the reading then set aside), AND THE
// ANSWER IS KEPT for the copy's header file as it is on disk.
Deno.test("database: a straight scan whose files keep two decimals of each position gives nothing; an answer is kept until the copy's header file changes", async () => {
  // 2.3333 mm apart, each position written with two decimals: up to 0.005 mm off a straight line, a hundredth of a voxel
  // across the slices, and all of it the files' rounding.
  const rounded = await ct((k) => [0, 0, Math.round(k * 2.3333 * 100) / 100]);
  await database(rounded, LAB, async (root) => {
    assertEquals(await slicesOfCopy(root, rounded.uid, rounded.grid), undefined);
  });
  const tilted = await ct((k) => [0, k * 0.5, k * 2.5]);
  const straight = await ct((k) => [0, 0, k * 2.5]);
  await database(tilted, LAB, async (root) => {
    const first = await slicesOfCopy(root, tilted.uid, tilted.grid);
    assert(first);
    assert(await slicesOfCopy(root, tilted.uid, tilted.grid) === first, "the kept answer");
    // The header file made again with other positions (as a remade copy writes it): asked again, not the kept answer.
    const h = await makeHeaderFile(tilted.uid, straight.files.map((bytes, k) => ({ name: `ct/${k}.dcm`, bytes })));
    await new Promise((r) => setTimeout(r, 5));
    await Deno.writeFile(`${root}/SlicerAlbula-Zarr/${tilted.uid}.zarr/dicom-headers.zst`, h.packed);
    const again = await slicesOfCopy(root, tilted.uid, tilted.grid);
    assert(again !== first);
  });
});
