// A SAVED SCENE AS ONE FILE (scene-file.ts; step 5 piece 8b), on a throwaway copy of the test database: the file holds the
// scene file whole, every piece of every scan identical to its working copy's piece once both are unpacked, and each
// segmentation as label maps identical to version 1's reader's; nothing left out; the temporary place emptied by its remover.

import { assert, assertEquals } from "jsr:@std/assert";
import { remakeAllCopies } from "./current-copies.testing.ts";
import * as zlib from "node:zlib";
import { openRecord } from "./record.ts";
import { moveAll, SHARED_FILE } from "./move.ts";
import { COPY_FOLDER } from "./copies.ts";
import { dropSceneFile, writeSceneFile } from "./scene-file.ts";
import { momentOf } from "../../core/local-time.ts";
import { useLabelCopyAsks } from "./label-copies.ts";

// THE READING A SCENE'S SEGMENTATIONS ARE READ WITH (since 2026-12-13 the I/O module's, as the server gives it: the critic
// of the comma and the SEG reader, finding 6), stood in for by version 1's reader, layered, as this module's tests may not
// reach the I/O module (the build's halves check); its own refusal is tested with the real reader in
// albula/scene-file-reading.test.ts. For files on their scan's voxels the two give the same label maps.
useLabelCopyAsks({
  read: async (file, grid) => {
    const io = await import(`${SL}logic/dicom-io.ts`), dj = await import(`${SL}logic/dcmjs.ts`);
    io.setDicomLibrary(dj.default);
    const { decodeSegmentation } = await import(`${SL}logic/readers/dicom-seg.ts`);
    const b = await Deno.readFile(file);
    const all = await decodeSegmentation(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { dims: grid.dims, ijkToRAS: grid.ijkToRAS }, undefined, { layered: true });
    const notes: string[] = [];
    if (all.framesOutside > 0) notes.push(`${all.framesOutside} of its slices lie outside its scan and are not shown`);
    return { ok: true, layers: all.layers ?? [all.lab], structures: [], notes, ms: 0 };
  },
  reader: () => "dicom-seg-test-1",
  drawnOn: () => Promise.resolve({}),
});

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");
const SL = new URL("../../../", import.meta.url).href;
// deno-lint-ignore no-explicit-any
type Any = any;

Deno.test("scene file: the test database's scene as one file: the scene whole, every scan piece as its working copy's, the segmentation as version 1's reader places it, nothing left out", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula scene file " });
  const scratch = await Deno.makeTempDir({ prefix: "albula scratch " });
  const before = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SCRATCH_DIR", scratch);
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`); // converter 2: the fixture's copies remade (current-copies.testing.ts)
    const db = `${top}/databases/Test Data`;
    const d = openRecord(db);
    const row = d.prepare("SELECT uid, document, produced_at FROM scenes LIMIT 1").get() as { uid: string; document: Uint8Array; produced_at: string };
    const segFile = (sop: string) => (d.prepare("SELECT file FROM images WHERE sop = ?").get(sop) as { file: string }).file;
    const doc = JSON.parse(new TextDecoder().decode(row.document));
    const segNode = Object.values(doc.nodes as Record<string, Any>).find((n) => n.type === "segmentation");
    const segPath = `${db}/${segFile(segNode.dicom.instances[0])}`;
    d.close();

    const r = await writeSceneFile(db, row.uid, "Albula version 2, build test");
    assert(r.ok, JSON.stringify(r));
    assertEquals(r.leftOut, []);

    const io = await import(`${SL}logic/dicom-io.ts`), dj = await import(`${SL}logic/dcmjs.ts`);
    io.setDicomLibrary(dj.default);
    // DATED BY THE SCENE'S SAVE, in local time, as its copy is (the time rule, 2026-11-21; its critic, finding 5).
    {
      const ds = dj.default.data.DicomMessage.readFile((await Deno.readFile(r.path)).buffer).dict;
      const at = new Date(momentOf(row.produced_at)), p = (n: number) => String(n).padStart(2, "0");
      assertEquals([ds["00080021"]?.Value?.[0], ds["00080031"]?.Value?.[0]],
        [`${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}`, `${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`], "the save, in local time");
    }
    const { readMrcomBundle } = await import(`${SL}logic/mrcom/read.ts`);
    const { nodesToScene } = await import(`${SL}logic/scene/mrcom-scene.ts`);
    const b = await readMrcomBundle(await Deno.readFile(r.path), { screenshot: false });
    const back = nodesToScene(b.nodes) as Any;
    // The scene whole: every field, the nodes without the fields the file added to them (each node's `packedFields`).
    const strip = (x: Any) => JSON.stringify({ ...x, nodes: Object.fromEntries(Object.entries(x.nodes).map(([k, n]: [string, Any]) => {
      const rest = { ...n };
      for (const f of n.packedFields ?? []) delete rest[f];
      delete rest.packedFields;
      return [k, rest];
    })) });
    assertEquals(strip(back), strip({ ...doc, uid: row.uid }));
    const inflate = (x: Uint8Array) => new Uint8Array(zlib.inflateSync(x));
    const unzstd = (x: Uint8Array) => new Uint8Array((zlib as Any).zstdDecompressSync(x));
    // Every scan piece, unpacked, as its working copy's piece.
    let scanPieces = 0;
    for (const n of Object.values(back.nodes as Record<string, Any>)) {
      if (n.type !== "image" || !n.zarr) continue;
      const copy = `${db}/${COPY_FOLDER}/${n.dicom.seriesInstanceUID}.zarr`;
      const frames = JSON.parse(await Deno.readTextFile(`${copy}/zarr.json`)).attributes.albula.frames as string[];
      const frame = typeof n.frameIndex === "number" ? n.frameIndex : 0;
      for (const [key, hash] of Object.entries(n.zarr.chunkHashes as Record<string, string>)) {
        const [k, j, i] = key.split(".");
        const mine = inflate(b.blobs.get(hash) ?? b.blobs.get(hash.replace(/^sha256-/, ""))!);
        const theirs = unzstd(await Deno.readFile(`${copy}/${frames[frame]}/c/${k}/${j}/${i}`));
        assertEquals(mine.length, theirs.length);
        assert(mine.every((v, q) => v === theirs[q]), `piece ${key} differs`);
        scanPieces++;
      }
    }
    assert(scanPieces > 0);
    // The segmentation: its label map, assembled from the file's pieces, as version 1's reader places the SEG file.
    const seg = Object.values(back.nodes as Record<string, Any>).find((n) => n.type === "segmentation");
    const ref = back.nodes[seg.referenceImage];
    const { decodeSegmentation } = await import(`${SL}logic/readers/dicom-seg.ts`);
    const sb = await Deno.readFile(segPath);
    const want = (await decodeSegmentation(sb.buffer.slice(sb.byteOffset, sb.byteOffset + sb.byteLength), { dims: ref.dims, ijkToRAS: ref.ijkToRAS })).lab as Uint8Array;
    const [nx, ny, nz] = ref.dims as number[];
    const got = new Uint8Array(nx * ny * nz);
    const [cz, cy, cx] = seg.zarr.chunks as number[];
    for (const [key, hash] of Object.entries(seg.zarr.chunkHashes as Record<string, string>)) {
      const [k, j, i] = key.split(".").map(Number);
      const c = inflate(b.blobs.get(hash) ?? b.blobs.get(hash.replace(/^sha256-/, ""))!);
      for (let z = 0; z < cz && k * cz + z < nz; z++) for (let y = 0; y < cy && j * cy + y < ny; y++) for (let x = 0; x < cx && i * cx + x < nx; x++) {
        got[(k * cz + z) * nx * ny + (j * cy + y) * nx + (i * cx + x)] = c[(z * cy + y) * cx + x];
      }
    }
    assertEquals(Object.keys(seg.blobs ?? {}).filter((k) => /^albula-labels-/.test(k)), [], "the test database's segmentation does not overlap: one label map");
    // Its own DICOM file carried, byte for byte (Ron, 2026-11-20: "Carry them"), with its catalog row.
    const carried = b.blobs.get(seg.blobs["albula-dicom-1"]) ?? b.blobs.get(String(seg.blobs["albula-dicom-1"]).replace(/^sha256-/, ""));
    assert(carried, "the segmentation's own file is in the scene's file");
    assertEquals(inflate(carried), sb);
    assertEquals(seg.albulaSeg.sop, segNode.dicom.instances[0]);
    assertEquals(seg.albulaSeg.series.uid, segNode.dicom.seriesInstanceUID);
    assert(seg.packedBlobs.includes("albula-dicom-1") && seg.packedFields.includes("albulaSeg"));
    assertEquals(seg.ijkToRAS, ref.ijkToRAS, "the segmentation carries its scan's place, for Steve's viewer");
    assert(got.every((v, q) => v === want[q]), "the segmentation's label map differs");
    // The temporary place emptied.
    await dropSceneFile(r.path);
    assertEquals(await Deno.stat(r.path).then(() => true, () => false), false);
  } finally {
    if (before === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR"); else Deno.env.set("ALBULA_SCRATCH_DIR", before);
    await Deno.remove(top, { recursive: true });
    await Deno.remove(scratch, { recursive: true }).catch(() => {});
  }
});

Deno.test("scene file: overlapping segments travel lossless (critic 2026-11-20, piece 8b, finding 1): every segment's every voxel is in one of the file's label maps", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula scene file " });
  const scratch = await Deno.makeTempDir({ prefix: "albula scratch " });
  const before = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SCRATCH_DIR", scratch);
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`); // converter 2: the fixture's copies remade (current-copies.testing.ts)
    const db = `${top}/databases/Test Data`;
    const io = await import(`${SL}logic/dicom-io.ts`), dj = await import(`${SL}logic/dcmjs.ts`);
    io.setDicomLibrary(dj.default);
    const dcmjs = dj.default as Any;
    const { decodeSegmentation } = await import(`${SL}logic/readers/dicom-seg.ts`);
    const { segmentationToDicomSeg } = await import(`${SL}logic/export-dicom-seg.ts`);
    const d = openRecord(db);
    const row = d.prepare("SELECT uid, document FROM scenes LIMIT 1").get() as { uid: string; document: Uint8Array };
    const doc = JSON.parse(new TextDecoder().decode(row.document));
    const segId = Object.entries(doc.nodes as Record<string, Any>).find(([, n]) => n.type === "segmentation")![0];
    const segNode = doc.nodes[segId], img = doc.nodes[segNode.referenceImage];
    const fileOf = (sop: string) => (d.prepare("SELECT file FROM images WHERE sop = ?").get(sop) as { file: string }).file;
    const segPath = `${db}/${fileOf(segNode.dicom.instances[0])}`;
    const srcFiles = (img.dicom.instances as string[]).map((x) => `${db}/${fileOf(x)}`);
    d.close();
    const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    const ref = { dims: img.dims, ijkToRAS: img.ijkToRAS };
    // The fixture's label-map SEG rewritten as a binary SEG, then one segment's bits ORed into another's frames on the slices
    // both occupy (the critic's construction).
    const orig = await decodeSegmentation(ab(await Deno.readFile(segPath)), ref);
    const segments = Object.entries(orig.names).map(([v, name]) => ({ labelValue: Number(v), name: String(name) }));
    const sources = await Promise.all(srcFiles.map(async (f) => ab(await Deno.readFile(f))));
    const bin = await segmentationToDicomSeg(orig.lab, img.dims, segments, sources, { form: "binary", compress: false });
    const dict = dcmjs.data.DicomMessage.readFile(ab(bin.bytes));
    const ds = dcmjs.data.DicomMetaDictionary.naturalizeDataset(dict.dict);
    const frameBits = ds.Rows * ds.Columns;
    const px = new Uint8Array(dict.dict["7FE00010"].Value[0]);
    const pf = ds.PerFrameFunctionalGroupsSequence as Any[];
    const key = (f: Any) => JSON.stringify(f.PlanePositionSequence[0].ImagePositionPatient);
    const segOf = (f: Any) => Number(f.SegmentIdentificationSequence[0].ReferencedSegmentNumber);
    const bySeg = new Map<number, Map<string, number>>();
    pf.forEach((f, i) => { const m = bySeg.get(segOf(f)) ?? new Map(); m.set(key(f), i); bySeg.set(segOf(f), m); });
    let best: [number, number, number] = [0, 0, 0];
    const nums = [...bySeg.keys()].sort((a, z) => a - z);
    for (const y of nums) for (const x of nums) if (x > y) { let n = 0; for (const k of bySeg.get(y)!.keys()) if (bySeg.get(x)!.has(k)) n++; if (n > best[2]) best = [x, y, n]; }
    const [X, Y] = best;
    const bit = (f: number, p: number) => { const b = f * frameBits + p; return (px[Math.floor(b / 8)] >> (b & 7)) & 1; };
    for (const [k, fy] of bySeg.get(Y)!) {
      const fx = bySeg.get(X)!.get(k);
      if (fx === undefined) continue;
      for (let p = 0; p < frameBits; p++) if (bit(fy, p)) { const b = fx * frameBits + p; px[Math.floor(b / 8)] |= 1 << (b & 7); }
    }
    dict.dict["7FE00010"].Value = [px.buffer];
    await Deno.writeFile(segPath, new Uint8Array(dict.write()));
    // The truth, from the file's own bits: how many voxels each segment's frames set.
    const want = new Map<number, number>();
    pf.forEach((f, i) => { let n = 0; for (let p = 0; p < frameBits; p++) n += bit(i, p); want.set(segOf(f), (want.get(segOf(f)) ?? 0) + n); });
    assert((await decodeSegmentation(ab(await Deno.readFile(segPath)), ref)).overlapVoxels > 0, "the made file overlaps");

    const r = await writeSceneFile(db, row.uid, "Albula version 2, build test");
    assert(r.ok, JSON.stringify(r));
    assertEquals(r.leftOut, []);
    const { readMrcomBundle } = await import(`${SL}logic/mrcom/read.ts`);
    const b = await readMrcomBundle(await Deno.readFile(r.path), { screenshot: false });
    const sn = b.nodes[segId] as Any;
    const maps = [sn.zarr, ...Object.entries((sn.blobs ?? {}) as Record<string, Any>).filter(([k]) => /^albula-labels-/.test(k)).map(([, z]) => z)];
    assert(maps.length >= 2, "more than one label map");
    const got = new Map<number, number>();
    for (const z of maps) {
      for (const h of Object.values(z.chunkHashes as Record<string, string>)) assert(b.blobs.get(h) ?? b.blobs.get(h.replace(/^sha256-/, "")), "every piece of every label map is in the file");
      // The chunks hold only the real voxels' values plus zero padding, so counting each value over the pieces counts voxels.
      for (const h of Object.values(z.chunkHashes as Record<string, string>)) {
        const c = new Uint8Array(zlib.inflateSync(b.blobs.get(h) ?? b.blobs.get(h.replace(/^sha256-/, ""))!));
        for (const v of c) if (v) got.set(v, (got.get(v) ?? 0) + 1);
      }
    }
    for (const [s, n] of want) assertEquals(got.get(s) ?? 0, n, `segment ${s}`);
    await dropSceneFile(r.path);
  } finally {
    if (before === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR"); else Deno.env.set("ALBULA_SCRATCH_DIR", before);
    await Deno.remove(top, { recursive: true });
    await Deno.remove(scratch, { recursive: true }).catch(() => {});
  }
});

Deno.test("scene file opened (step 5 piece 8c): into the database that holds its series, the same scene found and not added twice; into one that does not, to look at: every scan a copy in the scratch place with its working copy's very pieces, the document readable", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula scene file " });
  const scratch = await Deno.makeTempDir({ prefix: "albula scratch " });
  const before = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SCRATCH_DIR", scratch);
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`); // converter 2: the fixture's copies remade (current-copies.testing.ts)
    const db = `${top}/databases/Test Data`;
    const { createRecord, RECORD_FILE } = await import("./record.ts");
    await Deno.mkdir(`${top}/databases/Empty`);
    createRecord(`${top}/databases/Empty/${RECORD_FILE}`).close();
    const d = openRecord(db);
    const row = d.prepare("SELECT uid FROM scenes LIMIT 1").get() as { uid: string };
    const scenesBefore = (d.prepare("SELECT count(*) AS n FROM scenes").get() as { n: number }).n;
    d.close();
    const made = await writeSceneFile(db, row.uid, "Albula version 2, build test");
    assert(made.ok, JSON.stringify(made));
    const { openSceneFile, isSceneFile } = await import("./scene-file-open.ts");
    assert(await isSceneFile(made.path), "told apart from other DICOM");
    // Into the database that holds every series: the very scene, found there.
    const here = await openSceneFile(made.path, db, `${scratch}/look`, "test");
    assert(here.ok && here.kind === "database" && here.uid === row.uid && !here.added, JSON.stringify(here));
    const d2 = openRecord(db);
    assertEquals((d2.prepare("SELECT count(*) AS n FROM scenes").get() as { n: number }).n, scenesBefore);
    d2.close();
    // Into one that does not: to look at. (The scratch place has its record file, as database/server/scratch.ts makes it.)
    await Deno.mkdir(`${scratch}/look/${COPY_FOLDER}`, { recursive: true });
    createRecord(`${scratch}/look/${RECORD_FILE}`).close();
    const look = await openSceneFile(made.path, `${top}/databases/Empty`, `${scratch}/look`, "test");
    assert(look.ok && look.kind === "look", JSON.stringify(look));
    // Every place the document named the scan's series names its copy now (the parts' roles too: the scene's checker holds
    // them to the series the scene holds; Load / Save reads the document, scene-form.ts).
    const text = JSON.stringify(look.document);
    const nodes = Object.values((look.document as Any).nodes as Record<string, Any>);
    for (const s of look.scans) {
      assert(nodes.some((n) => n.type === "image" && n.dicom?.seriesInstanceUID === s.id), "an image node names the copy");
      const arr = JSON.parse(await Deno.readTextFile(`${scratch}/look/${COPY_FOLDER}/${s.id}.zarr/0/zarr.json`)).attributes.duckn.extensions.albula;
      // The same pieces as the database's own working copy of that scan (the raw bytes' names).
      const orig = JSON.parse(new TextDecoder().decode((() => { const x = openRecord(db); try { return (x.prepare("SELECT document FROM scenes WHERE uid = ?").get(row.uid) as { document: Uint8Array }).document; } finally { x.close(); } })()));
      const series = (Object.values(orig.nodes) as Any[]).find((n) => n.type === "image").dicom.seriesInstanceUID;
      const g = JSON.parse(await Deno.readTextFile(`${db}/${COPY_FOLDER}/${series}.zarr/zarr.json`)).attributes.albula.frames[0];
      const mine = JSON.parse(await Deno.readTextFile(`${db}/${COPY_FOLDER}/${series}.zarr/${g}/zarr.json`)).attributes.duckn.extensions.albula;
      assertEquals(arr.zarr.chunkHashes, mine.zarr.chunkHashes);
      assertEquals(arr.volume.dims, mine.volume.dims);
      assertEquals(arr.volume.ijkToRAS, mine.volume.ijkToRAS);
      assertEquals(text.includes(`"${series}"`), false, "the old series identifier is gone from the document");
      // The record its copy had at home: its label, its window and level (critic 2026-11-20, piece 8c, finding 8).
      assertEquals(arr.display, mine.display);
      assertEquals(arr.frame.label, mine.frame.label);
    }
    // ITS SEGMENTATIONS, IN THE SCRATCH PLACE (TRACKING-LIST 44; the whole-system review of 2026-11-28, finding 3): each
    // one the scene names entered in the scratch place's record under its own series, its file the very bytes the
    // database holds, so the page's opening reads it as for a saved scene.
    const segSeries = nodes.filter((n) => n.type === "segmentation").map((n) => String(n.dicom?.seriesInstanceUID));
    assert(segSeries.length > 0, "the test scene has a segmentation");
    const sc = openRecord(`${scratch}/look`), home = openRecord(db);
    const segRows = () => (sc.prepare("SELECT s.uid AS series, i.file AS file FROM series s JOIN images i ON i.series = s.uid WHERE s.modality = 'SEG' ORDER BY s.uid").all() as { series: string; file: string }[]);
    try {
      const rows = segRows();
      assertEquals(rows.map((r) => r.series), [...new Set(segSeries)].sort());
      for (const r of rows) {
        const mine = home.prepare("SELECT file FROM images WHERE series = ?").get(r.series) as { file: string };
        const at = (root: string, f: string) => f.startsWith("/") ? f : `${root}/${f}`;
        assertEquals(await Deno.readFile(at(`${scratch}/look`, r.file)), await Deno.readFile(at(db, mine.file)), "the database's own file, byte for byte");
      }
    } finally {
      home.close();
    }
    // Opened again: the same copies, used again (critic 2026-11-20, piece 8c, finding 9); its segmentations not written again.
    const again = await openSceneFile(made.path, `${top}/databases/Empty`, `${scratch}/look`, "test");
    assert(again.ok && again.kind === "look");
    assertEquals(again.scans.map((s) => s.id), look.scans.map((s) => s.id));
    try {
      assertEquals(segRows().length, new Set(segSeries).size);
      assertEquals([...Deno.readDirSync(`${scratch}/look/SlicerAlbula-SEG`)].length, new Set(segSeries).size, "no second file");
    } finally {
      sc.close();
    }
    await dropSceneFile(made.path);
  } finally {
    if (before === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR"); else Deno.env.set("ALBULA_SCRATCH_DIR", before);
    await Deno.remove(top, { recursive: true });
    await Deno.remove(scratch, { recursive: true }).catch(() => {});
  }
});

Deno.test("scene file opened into a database without the scene (step 5 piece 8c; critic 2026-11-20, findings 2 and 3; Ron, 2026-11-20: \"Carry them\"): the scene added under its own identifier, its segmentation taken in from the file under its own identifiers with what it was made from; the same file, the scene renamed, and an earlier version each found, not added again", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula scene file " });
  const scratch = await Deno.makeTempDir({ prefix: "albula scratch " });
  const before = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SCRATCH_DIR", scratch);
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`); // converter 2: the fixture's copies remade (current-copies.testing.ts)
    const db = `${top}/databases/Test Data`, other = `${top}/databases/Other`;
    assert((await new Deno.Command("cp", { args: ["-cR", db, other] }).output()).success);
    const d = openRecord(db);
    const row = d.prepare("SELECT uid, name, document FROM scenes LIMIT 1").get() as { uid: string; name: string; document: Uint8Array };
    const doc = JSON.parse(new TextDecoder().decode(row.document));
    const segNode = Object.values(doc.nodes as Record<string, Any>).find((n) => n.type === "segmentation");
    const segSeries = segNode.dicom.seriesInstanceUID as string;
    const segRow = d.prepare("SELECT file FROM images WHERE series = ?").get(segSeries) as { file: string };
    const segBytes = await Deno.readFile(`${db}/${segRow.file}`);
    const madeFrom = d.prepare("SELECT parent, kind, label FROM made_from WHERE child = ? AND parent IS NOT NULL").get(segSeries) as Any;
    const seriesRow = d.prepare("SELECT number, description, modality, frame_of_reference FROM series WHERE uid = ?").get(segSeries) as Any;
    d.close();
    // The other database: the scans, without the scene and without its segmentation.
    const { oneStep } = await import("./write.ts");
    oneStep(other, (o) => {
      o.prepare("DELETE FROM scenes").run();
      for (const t of ["scene_versions", "scene_work", "scene_pictures"]) if (o.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(t)) o.prepare(`DELETE FROM ${t}`).run();
      o.prepare("DELETE FROM images WHERE series = ?").run(segSeries);
      o.prepare("DELETE FROM made_from WHERE child = ?").run(segSeries);
      o.prepare("DELETE FROM series WHERE uid = ?").run(segSeries);
    });
    await Deno.remove(`${other}/${segRow.file}`);

    const made = await writeSceneFile(db, row.uid, "Albula version 2, build test");
    assert(made.ok, JSON.stringify(made));
    const { openSceneFile } = await import("./scene-file-open.ts");
    const added = await openSceneFile(made.path, other, `${scratch}/look`, "test");
    assert(added.ok && added.kind === "database" && added.added && added.uid === row.uid && added.segmentations === 1, JSON.stringify(added));
    const o2 = openRecord(other);
    try {
      const s = o2.prepare("SELECT name, v, origin, document FROM scenes WHERE uid = ?").get(row.uid) as Any;
      assertEquals(s.name, row.name);
      assertEquals(s.v, 1);
      assert(String(s.origin).startsWith("file:"), s.origin);
      const back = JSON.parse(new TextDecoder().decode(s.document));
      assertEquals(back.nodes, doc.nodes, "the scene's nodes as saved, nothing the file added");
      // The segmentation taken in as it was: its file byte for byte, its series row, what it was made from.
      const img = o2.prepare("SELECT sop, file FROM images WHERE series = ?").get(segSeries) as Any;
      assertEquals(img.sop, segNode.dicom.instances[0]);
      assertEquals(await Deno.readFile(`${other}/${img.file}`), segBytes);
      const se = o2.prepare("SELECT number, description, modality, frame_of_reference FROM series WHERE uid = ?").get(segSeries) as Any;
      assertEquals({ ...se }, { ...seriesRow });
      assertEquals({ ...(o2.prepare("SELECT parent, kind, label FROM made_from WHERE child = ? AND parent IS NOT NULL").get(segSeries) as Any) }, { ...madeFrom });
    } finally {
      o2.close();
    }
    const count = () => { const x = openRecord(other); try { return (x.prepare("SELECT count(*) AS n FROM scenes").get() as { n: number }).n; } finally { x.close(); } };
    // The same file again: found.
    const same = await openSceneFile(made.path, other, `${scratch}/look`, "test");
    assert(same.ok && same.kind === "database" && !same.added && same.uid === row.uid, JSON.stringify(same));
    // The scene renamed there, then saved as a next version with a change: the file's is its earlier version, found as that.
    const { renameScene, saveScene } = await import("./scenes.ts");
    assert(renameScene(other, row.uid, "Renamed at home").ok);
    const renamed = await openSceneFile(made.path, other, `${scratch}/look`, "test");
    assert(renamed.ok && renamed.kind === "database" && !renamed.added && renamed.uid === row.uid && !renamed.version, JSON.stringify(renamed));
    const study = String(doc.study?.studyInstanceUID ?? doc.studies?.[0]);
    assert(saveScene(other, { uid: row.uid, fromV: 1, name: "Renamed at home", study, document: { ...doc, extensions: { ...(doc.extensions ?? {}), testChange: 1 } }, producer: "test", origin: "test" }).ok);
    const earlier = await openSceneFile(made.path, other, `${scratch}/look`, "test");
    assert(earlier.ok && earlier.kind === "database" && !earlier.added && earlier.uid === row.uid && earlier.version === 1, JSON.stringify(earlier));
    assertEquals(count(), 1, "nothing added again");
    await dropSceneFile(made.path);
  } finally {
    if (before === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR"); else Deno.env.set("ALBULA_SCRATCH_DIR", before);
    await Deno.remove(top, { recursive: true });
    await Deno.remove(scratch, { recursive: true }).catch(() => {});
  }
});

Deno.test("scene file: told apart however far back its marker is (the critic of 2026-12-03, finding 1: past 64 KB, behind the list of every image of a large scene, it was missed), across a step's edge too; a DICOM file whose pixel data comes first, or that is not DICOM, is not one", async () => {
  const { isSceneFile } = await import("./scene-file-open.ts");
  const dir = await Deno.makeTempDir({ prefix: "albula scene marker " });
  try {
    const enc = (t: string) => new TextEncoder().encode(t);
    const file = async (name: string, ...parts: Uint8Array[]) => {
      const all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
      let at = 0;
      for (const p of parts) { all.set(p, at); at += p.length; }
      await Deno.writeFile(`${dir}/${name}`, all);
      return `${dir}/${name}`;
    };
    const head = new Uint8Array(132); head.set(enc("DICM"), 128);
    const uids = (n: number) => enc("1.2.840.10008.5.1.4.1.1.2\0".repeat(Math.ceil(n / 26)).slice(0, n));
    const marker = enc("MRCOM.MRSON.1");
    const pixels = new Uint8Array([0xe0, 0x7f, 0x10, 0x00, 0x4f, 0x42, 0, 0, 0, 0, 0, 0]);
    // The heart's of 2026-12-03: the marker at byte 307,154.
    assert(await isSceneFile(await file("far.dcm", head, uids(307_154 - 132), marker, pixels)));
    // Across the edge of a step (1 MB).
    assert(await isSceneFile(await file("edge.dcm", head, uids(1024 * 1024 - 132 - 6), marker, pixels)));
    // The pixel data first: no marker can follow it.
    assertEquals(await isSceneFile(await file("plain.dcm", head, uids(70_000), pixels, marker)), false);
    // Not DICOM.
    assertEquals(await isSceneFile(await file("not.dcm", uids(500), marker)), false);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

