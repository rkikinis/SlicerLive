// A SEGMENTATION'S WORKING COPY, ON A REAL SAVED FILE (database/server/label-copy.ts with the I/O module's reader; here,
// outside both modules, as a test that uses two; LABELS-COPY-PLAN.md step 1): FastSurfer's brain parts of ds000113 sub-01
// (the file the reader's own test reads, read only, from the databases the build gives the tests) read onto its scan's
// grid, kept as a label copy in a temporary folder and read back: voxel for voxel, structure for structure, note for note
// what today's reading gives; fewer pieces than the grid has; judged valid for that file and grid.

import { assert, assertEquals } from "jsr:@std/assert";
import { DatabaseSync } from "node:sqlite";
import { readDicomSeg } from "./io/server/read-dicom-seg.ts";
import { labelCopyState, labelSource, readLabelCopy, writeLabelCopy } from "./database/server/label-copy.ts";

const TEST_DATABASES = Deno.env.get("ALBULA_TEST_DATABASES");
if (!TEST_DATABASES) throw new Error("ALBULA_TEST_DATABASES is not set: the databases folder the build gives the tests (build.ts --test sets it).");
const DB = Deno.realPathSync(`${TEST_DATABASES}/SlicerAlbulaMain`);
const SEG = "2.25.626356207957164629638824286815024830347";
const GRID = {
  dims: [230, 321, 250] as [number, number, number],
  ijkToRAS: [-0.6932803392410218, 0.04502234980461785, -0.07984750997749754, 86.845076433292, 0.03229822590943327, 0.6558801531791552, 0.11540934251372852, -105.992403949788, 0.09065778553485582, 0.11062861233949212, -0.6517280945341579, 54.4773909276657, 0, 0, 0, 1],
};

Deno.test("label copy of a real saved segmentation: read back, it is what today's reading of the DICOM file gives, and it is judged valid", async () => {
  const db = new DatabaseSync(`${DB}/albula.sqlite`, { readOnly: true });
  let files: string[];
  try { files = (db.prepare("SELECT file FROM images WHERE series = ? AND file IS NOT NULL ORDER BY file").all(SEG) as { file: string }[]).map((r) => r.file); } finally { db.close(); }
  assert(files.length > 0, "the segmentation's file is in the record");
  // The file's stamp and checksum before it is read.
  const source = await labelSource(DB, files);
  const r = await readDicomSeg(files[0].startsWith("/") ? files[0] : `${DB}/${files[0]}`, GRID);
  assert(r.ok, JSON.stringify(r));
  const out = await Deno.makeTempDir({ prefix: "albula-label-copy-real-" });
  try {
    const { ok: _ok, ms: _ms, layers, structures, notes, ...from } = r;
    const w = await writeLabelCopy(out, SEG, { grid: GRID, reader: "dicom-seg-test-1", layers, structures, notes, ...from }, source);
    assert(w.pieces > 0 && w.pieces < w.piecesInGrid, `${w.pieces} of ${w.piecesInGrid} pieces`);
    const back = await readLabelCopy(`${out}/${SEG}.zarr`);
    assertEquals(back.layers.length, layers.length);
    for (const [l, map] of layers.entries()) {
      assertEquals(back.layers[l].length, map.length);
      let differ = -1;
      for (let i = 0; i < map.length; i++) if (back.layers[l][i] !== map[i]) { differ = i; break; }
      assertEquals(differ, -1, `label map ${l} differs at voxel ${differ}`);
    }
    assertEquals(back.structures, structures);
    assertEquals(back.notes, notes);
    assertEquals([back.algorithmName, back.referencedSeriesUID, back.writtenBy, back.sopClassUID, back.sopInstanceUID], [r.algorithmName, r.referencedSeriesUID, r.writtenBy, r.sopClassUID, r.sopInstanceUID]);
    assertEquals(await labelCopyState(DB, SEG, files, { grid: GRID, reader: "dicom-seg-test-1", deep: true, dir: `${out}/${SEG}.zarr` }), { valid: true });
  } finally {
    await Deno.remove(out, { recursive: true });
  }
});

// THE PAGE'S READER (core/label-copy-read.ts; step 2) reads what the server's writer wrote: on its own thread, and with
// helper threads stood in for; pieces not listed stay empty; a damaged copy ends in words, never in an empty place.
import { readLabelCopy as readOnPage } from "./database/page/label-copy-read.ts";
import type { Unpacker } from "./core/unpack.ts";
import { unpackHere } from "./core/zarr-copy.ts";

Deno.test("label copy: the page's reader gives the label maps the server's writer was given, with and without helper threads; a damaged copy is said", async () => {
  const dir = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula-label-copy-page-" }));
  try {
    await Deno.writeFile(`${dir}/seg.dcm`, new Uint8Array(100).fill(1));
    const dims: [number, number, number] = [200, 150, 70], n = dims[0] * dims[1] * dims[2];
    const first = new Uint8Array(n), second = new Uint8Array(n);
    for (let i = 0; i < 4000; i++) first[(i * 7919) % n] = 1 + (i % 250);
    first[n - 1] = 255;
    second[12345] = 9;
    const grid = { dims, ijkToRAS: [-0.7, 0, 0, 90, 0, -0.7, 0, 60, 0, 0, 2.5, -40, 0, 0, 0, 1] };
    const structures = [{ value: 9, label: "Tumor", codes: {}, color: [0.1, 0.9, 0.1], empty: false, networkName: "tumor" }];
    await writeLabelCopy(dir, "2.25.5", { grid, reader: "dicom-seg-test-1", layers: [first, second], structures, notes: ["a note"], writtenBy: "Albula 2" }, await labelSource(dir, ["seg.dcm"]));
    const copy = new URL(`file://${dir}/2.25.5.zarr/`);
    const plain = await readOnPage(copy);
    assertEquals([plain.layers.length, plain.grid, plain.structures, plain.notes, plain.writtenBy], [2, grid, structures, ["a note"], "Albula 2"]);
    assertEquals(plain.layers[0], first);
    assertEquals(plain.layers[1], second);
    assert(plain.stats.pieces > 0 && plain.stats.pieces < 16, `${plain.stats.pieces} pieces`);
    // Helper threads stood in for: each piece fetched, unpacked and handed back, as core/unpack-worker.ts does.
    let asked = 0;
    const unpack: Unpacker = (url, rawSize, hash) => { asked++; return unpackHere(url, rawSize, hash); };
    const helped = await readOnPage(copy, unpack, 4);
    assertEquals(asked, plain.stats.pieces);
    assertEquals(helped.layers[0], first);
    assertEquals(helped.layers[1], second);
    // A piece the helpers refuse (not the piece its name says): the copy is damaged, said without a path.
    const refuse: Unpacker = () => Promise.reject(new Error("A piece of the copy (0/0/0) is not the piece its name says (damaged or replaced)."));
    let said = "";
    try { await readOnPage(copy, refuse); } catch (e) { said = (e as Error).message; }
    assert(/^This segmentation's working copy is damaged \(piece \d+\.\d+\.\d+ of its label map \d is missing or not the piece its name says\)\.$/.test(said), said);
    // A listed piece gone, read without helpers.
    const listed = Object.keys(JSON.parse(await Deno.readTextFile(`${dir}/2.25.5.zarr/1/zarr.json`)).attributes.albula.zarr.chunkHashes)[0].split(".");
    await Deno.remove(`${dir}/2.25.5.zarr/1/c/${listed.join("/")}`);
    said = "";
    try { await readOnPage(copy); } catch (e) { said = (e as Error).message; }
    assert(/damaged \(piece .* of its label map 1 is missing or not the piece its name says\)/.test(said), said);
    // No record at all.
    said = "";
    try { await readOnPage(new URL(`file://${dir}/none.zarr/`)); } catch (e) { said = (e as Error).message; }
    assert(/damaged \(its record could not be read\)/.test(said), said);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
