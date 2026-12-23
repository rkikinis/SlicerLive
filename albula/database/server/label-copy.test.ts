// A SEGMENTATION'S WORKING COPY (label-copy.ts; LABELS-COPY-PLAN.md step 1): label maps written in pieces and read back
// voxel for voxel, with their structures, notes and where the file says it came from; empty pieces not written; a grid
// that is no multiple of the piece; a second label map; the copy judged valid for its file and grid, stale when the file
// changes, when its form is an earlier one or when it is of another segmentation; a piece that is not what its record
// names refused. All in a temporary folder.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import * as zlib from "node:zlib";
import { LABEL_COPY, labelCopyState, type LabelMaps, labelSource, piecesOf, readLabelCopy, sameGrid, writeLabelCopy } from "./label-copy.ts";

const READER = "dicom-seg-test-1";
const sourceStamp = labelSource;

const dims: [number, number, number] = [200, 150, 70]; // 2 x 2 x 2 pieces, none whole at the far edges
const ijkToRAS = [-0.7, 0, 0, 90, 0, -0.7, 0, 60, 0, 0, 2.5, -40, 0, 0, 0, 1];
const n = dims[0] * dims[1] * dims[2];
const at = (i: number, j: number, k: number) => i + dims[0] * (j + dims[1] * k);

function maps(): LabelMaps {
  const first = new Uint8Array(n), second = new Uint8Array(n);
  // A block in the first piece, one voxel in the last (the far corner of the grid), one row across two pieces.
  for (let k = 2; k < 9; k++) for (let j = 5; j < 20; j++) for (let i = 10; i < 30; i++) first[at(i, j, k)] = 3;
  first[at(199, 149, 69)] = 7;
  for (let i = 120; i < 140; i++) first[at(i, 10, 3)] = 9;
  // Where structures overlap: a further map, in one piece only.
  for (let j = 5; j < 9; j++) second[at(12, j, 4)] = 4;
  return {
    grid: { dims, ijkToRAS }, scanSeries: "1.2.3.4", scanVolume: 0, reader: READER, layers: [first, second],
    structures: [
      { value: 3, label: "Liver", codes: { type: { scheme: "SCT", value: "10200004", meaning: "Liver" } }, color: [0.8, 0.3, 0.2], empty: false, networkName: "liver" },
      { value: 4, label: "Tumor", codes: {}, color: [0.1, 0.9, 0.1], empty: false },
      { value: 7, label: "Corner", codes: {}, color: [0.5, 0.5, 0.5], empty: false },
      { value: 9, label: "Row", codes: {}, color: [0.2, 0.2, 0.9], empty: false },
      { value: 11, label: "Listed, no voxel", codes: {}, color: [1, 1, 1], empty: true },
    ],
    notes: ["2 of its slices lie outside its scan and are not shown"],
    algorithmName: "ts.v2:total", referencedSeriesUID: "1.2.3.4", writtenBy: "Albula 2", sopClassUID: "1.2.840.10008.5.1.4.1.1.66.4", sopInstanceUID: "2.25.1",
  };
}

async function inTemp<T>(fn: (dir: string, file: string) => Promise<T>): Promise<T> {
  const dir = await Deno.makeTempDir({ prefix: "albula-label-copy-" });
  try {
    await Deno.mkdir(`${dir}/SlicerAlbula-SEG`);
    await Deno.writeFile(`${dir}/SlicerAlbula-SEG/2.25.9.dcm`, new Uint8Array(1000).fill(7));
    return await fn(dir, "SlicerAlbula-SEG/2.25.9.dcm");
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
}
const piecesOnDisk = async (dir: string): Promise<string[]> => {
  const out: string[] = [];
  const walk = async (d: string, rel: string) => { for await (const e of Deno.readDir(d)) { if (e.isDirectory) await walk(`${d}/${e.name}`, `${rel}${e.name}/`); else if (e.name !== "zarr.json") out.push(`${rel}${e.name}`); } };
  await walk(dir, "");
  return out.sort();
};

Deno.test("label copy: written in pieces and read back voxel for voxel, with structures, notes and where it came from; empty pieces not written", async () => {
  await inTemp(async (dir, file) => {
    const m = maps();
    assertEquals(piecesOf(dims), [2, 2, 2]);
    const w = await writeLabelCopy(`${dir}/SlicerAlbula-Labels`, "2.25.9", m, await sourceStamp(dir, [file]));
    // The first map: the first piece (the block), the piece beside it along i (the row's end), the last piece (the corner);
    // the second map: one piece. 4 of 16.
    assertEquals([w.layers, w.pieces, w.piecesInGrid], [2, 4, 16]);
    assertEquals(await piecesOnDisk(`${dir}/SlicerAlbula-Labels/2.25.9.zarr`), ["0/c/0/0/0", "0/c/0/0/1", "0/c/1/1/1", "1/c/0/0/0"]);
    const back = await readLabelCopy(`${dir}/SlicerAlbula-Labels/2.25.9.zarr`);
    assertEquals([back.series, back.scanSeries, back.scanVolume, back.reader], ["2.25.9", "1.2.3.4", 0, READER]);
    assertEquals(back.grid, m.grid);
    assertEquals(back.layers.length, 2);
    for (const l of [0, 1]) assertEquals(back.layers[l], m.layers[l], `label map ${l}`);
    assertEquals(back.structures, m.structures);
    assertEquals(back.notes, m.notes);
    assertEquals([back.algorithmName, back.referencedSeriesUID, back.writtenBy, back.sopClassUID, back.sopInstanceUID], [m.algorithmName, m.referencedSeriesUID, m.writtenBy, m.sopClassUID, m.sopInstanceUID]);
    // No part folder left beside it.
    assertEquals([...Deno.readDirSync(`${dir}/SlicerAlbula-Labels`)].map((e) => e.name), ["2.25.9.zarr"]);
  });
});

Deno.test("label copy: a map with nothing in it keeps no piece and reads back empty; written again, the copy is replaced whole", async () => {
  await inTemp(async (dir, file) => {
    const out = `${dir}/SlicerAlbula-Labels`, stamp = await sourceStamp(dir, [file]);
    const empty: LabelMaps = { grid: { dims, ijkToRAS }, reader: READER, layers: [new Uint8Array(n)], structures: [], notes: [] };
    const w = await writeLabelCopy(out, "2.25.9", empty, stamp);
    assertEquals([w.pieces, w.bytes], [0, 0]);
    const back = await readLabelCopy(`${out}/2.25.9.zarr`);
    assert(back.layers[0].every((v) => v === 0) && back.layers[0].length === n);
    assertEquals(back.algorithmName, undefined);
    // Written again with the two maps: the one-map copy is gone, not mixed in.
    await writeLabelCopy(out, "2.25.9", maps(), stamp);
    assertEquals((await readLabelCopy(`${out}/2.25.9.zarr`)).layers.length, 2);
    assertEquals([...Deno.readDirSync(out)].map((e) => e.name), ["2.25.9.zarr"]);
  });
});

Deno.test("label copy: valid for its file, reader and grid; none yet, an earlier form, another reader, another segmentation's, another grid, and each way the file changed are said", async () => {
  await inTemp(async (dir, file) => {
    const out = `${dir}/SlicerAlbula-Labels`, grid = { dims, ijkToRAS }, is = (o: Record<string, unknown> = {}) => labelCopyState(dir, "2.25.9", [file], { grid, reader: READER, ...o });
    assertEquals(await is(), { valid: false, why: "this segmentation has no working copy yet", absent: true });
    await writeLabelCopy(out, "2.25.9", maps(), await sourceStamp(dir, [file]));
    assertEquals(await is(), { valid: true });
    assertEquals(await is({ grid: undefined }), { valid: true });
    assertEquals(await is({ deep: true }), { valid: true });
    // Another reader of the file than the one that made the copy.
    assertEquals(await is({ reader: "dicom-seg-test-2" }), { valid: false, why: "its working copy was made by another reader of the file (dicom-seg-test-1; now dicom-seg-test-2)" });
    // Another grid: the scan moved by a voxel.
    assertEquals(await is({ grid: { dims, ijkToRAS: ijkToRAS.map((v, i) => i === 3 ? v + 0.7 : v) } }), { valid: false, why: "its working copy lies on another grid than the scan asked for" });
    // An earlier form, and a copy of another segmentation under this name.
    const record = `${out}/2.25.9.zarr/zarr.json`, g = JSON.parse(await Deno.readTextFile(record));
    await Deno.writeTextFile(record, JSON.stringify({ ...g, attributes: { albula: { ...g.attributes.albula, code: "albula-labels-0" } } }));
    assertEquals(await is(), { valid: false, why: `its working copy has an earlier form (albula-labels-0; now albula-labels-${LABEL_COPY})` });
    await Deno.writeTextFile(record, JSON.stringify({ ...g, attributes: { albula: { ...g.attributes.albula, seriesInstanceUID: "2.25.8" } } }));
    assertEquals(await is(), { valid: false, why: "its working copy is of another segmentation" });
    await Deno.writeTextFile(record, JSON.stringify(g));
    assertEquals(await is(), { valid: true });
    // The file's time alone; then its bytes with the same size and time (seen only when asked to read them); then its size; then gone.
    const path = `${dir}/${file}`, st = await Deno.stat(path), was = st.mtime!;
    await Deno.utime(path, was, new Date(was.getTime() + 5000));
    assertEquals(await is(), { valid: false, why: "the segmentation's file changed since its working copy was made (a file's time changed)" });
    await Deno.writeFile(path, new Uint8Array(1000).fill(8));
    await Deno.utime(path, was, was);
    assertEquals(await is(), { valid: true }, "the same size and time: the stamp does not see it");
    assertEquals(await is({ deep: true }), { valid: false, why: "the segmentation's file changed since its working copy was made (its bytes changed, though its size and time did not)" });
    await Deno.writeFile(path, new Uint8Array(1001));
    assertEquals(await is(), { valid: false, why: "the segmentation's file changed since its working copy was made (1000 bytes then, 1001 now)" });
    await Deno.remove(path);
    assertEquals(await is(), { valid: false, why: "the segmentation's file changed since its working copy was made (1 of its files are missing)" });
  });
});

Deno.test("label copy: the same grid is judged in voxels: 32-bit rounding of a real grid is the same; a voxel's shift is not, however small the voxels", () => {
  const grid = { dims, ijkToRAS };
  assert(sameGrid(grid, { dims, ijkToRAS: ijkToRAS.map((v) => Math.fround(v)) }));
  assert(!sameGrid(grid, { dims, ijkToRAS: ijkToRAS.map((v, i) => i === 3 ? v + 0.7 : v) }), "one voxel along i");
  assert(!sameGrid(grid, { dims: [200, 150, 71], ijkToRAS }));
  // Voxels of half a micrometer: a whole voxel's shift is 0.0005 mm, and is not the same grid.
  const tiny = { dims, ijkToRAS: [0.0005, 0, 0, 0, 0, 0.0005, 0, 0, 0, 0, 0.0005, 0, 0, 0, 0, 1] };
  assert(!sameGrid(tiny, { dims, ijkToRAS: tiny.ijkToRAS.map((v, i) => i === 3 ? v + 0.0005 : v) }));
  assert(sameGrid(tiny, { dims, ijkToRAS: tiny.ijkToRAS.map((v, i) => i === 3 ? v + 0.000001 : v) }));
  // A step a little longer shows over the whole axis: 0.1 % of 199 steps is a fifth of a voxel.
  assert(!sameGrid(grid, { dims, ijkToRAS: ijkToRAS.map((v, i) => i === 0 ? v * 1.001 : v) }));
});

Deno.test("label copy: a standard zarr reading (the array's own fields, a missing piece the fill value) gives the same label map as Albula's reader", async () => {
  await inTemp(async (dir, file) => {
    const out = `${dir}/SlicerAlbula-Labels`, m = maps();
    await writeLabelCopy(out, "2.25.9", m, await sourceStamp(dir, [file]));
    const z = zlib as unknown as { zstdDecompressSync(b: Uint8Array): Uint8Array };
    for (const l of [0, 1]) {
      const a = JSON.parse(await Deno.readTextFile(`${out}/2.25.9.zarr/${l}/zarr.json`));
      // Only what zarr version 3 itself defines is used here.
      assertEquals([a.zarr_format, a.node_type, a.data_type, a.fill_value, a.chunk_key_encoding.name, a.chunk_key_encoding.configuration.separator], [3, "array", "uint8", 0, "default", "/"]);
      assertEquals(a.codecs.map((c: { name: string }) => c.name), ["bytes", "zstd"]);
      const [nz, ny, nx] = a.shape as number[], [ck, cj, ci] = a.chunk_grid.configuration.chunk_shape as number[];
      const map = new Uint8Array(nx * ny * nz).fill(a.fill_value);
      for (let kk = 0; kk * ck < nz; kk++) for (let jj = 0; jj * cj < ny; jj++) for (let ii = 0; ii * ci < nx; ii++) {
        const packed = await Deno.readFile(`${out}/2.25.9.zarr/${l}/c/${kk}/${jj}/${ii}`).catch(() => undefined);
        if (!packed) continue; // a missing piece is the fill value
        const raw = z.zstdDecompressSync(packed);
        for (let k = kk * ck; k < Math.min(nz, kk * ck + ck); k++) for (let j = jj * cj; j < Math.min(ny, jj * cj + cj); j++) for (let i = ii * ci; i < Math.min(nx, ii * ci + ci); i++) {
          map[i + nx * (j + ny * k)] = raw[(i - ii * ci) + ci * ((j - jj * cj) + cj * (k - kk * ck))];
        }
      }
      assertEquals(map, m.layers[l], `label map ${l}`);
    }
  });
});

Deno.test("label copy: what cannot be a copy is refused before anything is written, in plain words; two writes of one copy at once leave one whole copy and nothing beside it", async () => {
  await inTemp(async (dir, file) => {
    const out = `${dir}/SlicerAlbula-Labels`, stamp = await sourceStamp(dir, [file]);
    const refused = async (series: string, m: LabelMaps, st = stamp) => { try { await writeLabelCopy(out, series, m, st); return ""; } catch (e) { return (e as Error).message; } };
    assert(/not named as a database names one/.test(await refused("../escaped", maps())));
    assert(/grid is not one a scan can have/.test(await refused("2.25.9", { ...maps(), grid: { dims: [0, 150, 70], ijkToRAS } })));
    assert(/grid is not one a scan can have/.test(await refused("2.25.9", { ...maps(), grid: { dims: [1.5, 150, 70] as [number, number, number], ijkToRAS } })));
    assert(/file is not on disk/.test(await refused("2.25.9", maps(), await sourceStamp(dir, ["SlicerAlbula-SEG/none.dcm"]))));
    assert(/does not say what read it/.test(await refused("2.25.9", { ...maps(), reader: "" })));
    assert(/holds 5 voxels/.test(await refused("2.25.9", { ...maps(), layers: [new Uint8Array(5)] })));
    assertEquals(await Deno.stat(out).then(() => true, () => false), false, "nothing was written for any of them");
    // Six writes of the same copy at once: each waits for the one before; one copy, no part or old folder left.
    const all = await Promise.allSettled(Array.from({ length: 6 }, () => writeLabelCopy(out, "2.25.9", maps(), stamp)));
    assertEquals(all.map((r) => r.status), Array(6).fill("fulfilled"));
    assertEquals([...Deno.readDirSync(out)].map((e) => e.name), ["2.25.9.zarr"]);
    assertEquals((await readLabelCopy(`${out}/2.25.9.zarr`)).layers[0], maps().layers[0]);
  });
});

Deno.test("label copy: a damaged copy is said, never read as empty or judged valid: a wrong piece, a missing one, a piece taken off the list, a label map gone, a record with a part missing, a label map named outside the copy", async () => {
  await inTemp(async (dir, file) => {
    const out = `${dir}/SlicerAlbula-Labels`, copy = `${out}/2.25.9.zarr`, grid = { dims, ijkToRAS };
    const fresh = async () => { await writeLabelCopy(out, "2.25.9", maps(), await sourceStamp(dir, [file])); };
    const read = async () => { try { await readLabelCopy(copy); return ""; } catch (e) { return (e as Error).message; } };
    const state = () => labelCopyState(dir, "2.25.9", [file], { grid, reader: READER });
    await fresh();
    // A piece replaced by another: not the piece its name says.
    await Deno.writeFile(`${copy}/0/c/0/0/0`, await Deno.readFile(`${copy}/0/c/1/1/1`));
    assert(/piece 0\.0\.0 of its label map 0 is not the piece its name says/.test(await read()), await read());
    // A listed piece missing.
    await Deno.remove(`${copy}/0/c/0/0/0`);
    assert(/piece 0\.0\.0 of its label map 0 is missing/.test(await read()), await read());
    assert(!/\//.test(await read()), "no path in the words");
    // A piece taken off the array's list (its file may stay): the list is not the one written.
    await fresh();
    const arr = `${copy}/0/zarr.json`, a = JSON.parse(await Deno.readTextFile(arr));
    delete a.attributes.albula.zarr.chunkHashes["1.1.1"];
    await Deno.writeTextFile(arr, JSON.stringify(a));
    assert(/list of pieces of its label map 0 is not the one the copy was written with/.test(await read()), await read());
    assertEquals(await state(), { valid: false, why: "its working copy is damaged (the list of pieces of its label map 0 is not the one the copy was written with)" });
    // A label map's folder gone.
    await fresh();
    await Deno.remove(`${copy}/1`, { recursive: true });
    assertEquals(await state(), { valid: false, why: "its working copy is damaged (the record of its label map 1 is missing or cannot be read)" });
    // The group's record with a part missing, with no label map, and with one named outside the copy: said, not thrown.
    await fresh();
    const rec = `${copy}/zarr.json`, g = JSON.parse(await Deno.readTextFile(rec));
    for (const broken of [{ ...g.attributes.albula, source: undefined }, { ...g.attributes.albula, grid: { dims } }, { ...g.attributes.albula, layers: [] }, { ...g.attributes.albula, layers: [{ name: "../other.zarr/0", pieces: 0, digest: "x" }] }]) {
      await Deno.writeTextFile(rec, JSON.stringify({ ...g, attributes: { albula: broken } }));
      assertEquals(await state(), { valid: false, why: "its working copy is damaged (its record is not complete)" });
      assert(/damaged \(its record is not complete\)/.test(await read()), await read());
    }
    await Deno.writeTextFile(rec, "{ not json");
    assertEquals(await state(), { valid: false, why: "its working copy is damaged (its record cannot be read)" });
  });
});
