// A SAVED SCENE AS ONE FILE, TO SHARE (Albula version 2, step 5 piece 8b; STEP-5-PIECE-8BC.md, Ron, 2026-11-20: "1 yes 2 A
// 3 A 4 A"; the format, 2026-11-19: "Steve's MRCOM object", in its single-file mode). One DICOM file: Steve Pieper's MRCOM
// bundle in embed mode, the scene file inside it (as in its copy in DICOM, scene-copy.ts) and its scans' and segmentations'
// voxels as his pieces. A scan's pieces come from its working copy, repacked the way his reader reads them (repack-worker.ts),
// on eight threads (decision 1). Private fields stay in the archive and do not travel (Ron, 2026-10-29): no DICOM file of a
// scan goes in. What is written is the scene's newest saved version, as version 1's Package… wrote; unsaved work stays home.
//
// THE SEGMENTATIONS (decision 2, "A": they travel, lossless): each DICOM SEG file placed onto its scan's grid in one pass and
// packed the same way, on a helper thread (seg-worker.ts). Where segments overlap, the voxels claimed a second time are in
// further label maps, carried in the node's `blobs` (Albula's names "albula-labels-2" and on), which Steve's writer walks
// and embeds (logic/bulk.ts), beside his `zarr`. A segmentation node is given its scan's `dims` and `ijkToRAS`, which his
// viewer places it by (albula/steve/render/livescene.ts:692). The fields added to a node are listed in its `packedFields`, so
// opening the file (8c) gives the scene back as it was saved.
//
// WHAT OPENING THE FILE NEEDS, CARRIED (critic 2026-11-20, piece 8c, findings 3 and 8; Ron, 2026-11-20, 17:10, on the
// segmentations: "Carry them"):
//   - each segmentation's own DICOM SEG file, deflated, as one more of its pieces (`blobs["albula-dicom-1"]`), with what its
//     database's catalog says of it (its series row and what it was made from: `albulaSeg`), so a database that does not hold
//     it yet takes it in under its own identifiers, as Slicer takes in an MRB's segmentations unchanged;
//   - each scan's record from its working copy (`albulaCopy`: its name, grid, the facts its reader kept, which volume of its
//     series it is and that volume's label, its window and level), so a scan opened only to look at is shown as at home.
// The pieces a node's `blobs` gained are listed in its `packedBlobs`, so opening takes off exactly those.
//
// WHAT DOES NOT GO IN IS SAID (`leftOut`): a tract set an add-on's state names (tracts travel with step 9; the file still
// names its series, as the scene's copy in DICOM does), a segmentation that cannot be read, what a segmentation's reader could
// not place.
//
// MEMORY (decision 3): his writer builds the whole file at once. Measured on the heart's scene: this whole job peaked at 8.1 GB
// for a 0.95 GB file (2026-11-20, 13:20), about 8.5 times its pieces. Before anything is repacked, 9 times the pieces' raw size
// (an upper bound: packed pieces are smaller) is compared with the Mac's free memory less what packages already running were
// given; when there is not enough, nothing is done and the words say so.
//
// The file is written into the core's temporary place and its path given back; Load / Save copies it into Downloads with its
// own writer (the only one the Mac's sandbox lets write there) and asks for the temporary file to be removed; one left by a
// server that stopped is removed at the next start (scratch.ts).

import { segmentationReading } from "./label-copies.ts";
import { scanSlices } from "./scan-slices.ts";
import { openRecord, realFolder } from "./record.ts";
import { COPY_FOLDER, copyState } from "./copies.ts";
import { sopClassOf } from "./scene-copy.ts";
import { scratchTop } from "../../core/server/temporary.ts";
import { gb, reserveMemory } from "./memory.ts";

type Obj = Record<string, unknown>;

/** Threads that repack the pieces (decision 1: eight). */
const THREADS = 8;
/** Memory needed while the file is made, as a multiple of its pieces' size (measured 2026-11-20 on the heart's scene: 8.5,
 *  so 9 with a margin). */
const MEMORY_PER_BYTE = 9;
/** Where the files are made, under the core's temporary place. */
export const SCENE_FILES = "scene-files";
/** The name a segmentation's own DICOM file is carried under in its node's `blobs`. */
export const SEG_FILE_BLOB = "albula-dicom-1";

/** What a database's catalog says of a carried segmentation, so another database can take it in as it was. */
export interface CarriedSeg {
  sop: string; file: string;
  series: { uid: string; study: string; number: unknown; date: string | null; time: string | null; description: string | null; modality: string; frameOfReference: string | null };
  madeFrom?: { parent: string; kind: string; label: string };
}

export type SceneFile =
  | { ok: true; path: string; name: string; bytes: number; ms: number; pieces: number; leftOut: string[] }
  | { ok: false; why: string };

/** One piece to repack: the node it belongs to, its place in the grid, its file and the name of its raw bytes. */
interface PieceJob { node: string; key: string; file: string; rawHash: string }

/** Repacks the pieces on `THREADS` helper threads; the new name and bytes of each, in the order given. */
async function repack(jobs: PieceJob[]): Promise<{ hash: string; bytes: Uint8Array; raw: number }[]> {
  const out: { hash: string; bytes: Uint8Array; raw: number }[] = new Array(jobs.length);
  let next = 0, failure: string | undefined;
  const one = () => new Promise<void>((done) => {
    const w = new Worker(new URL("./repack-worker.ts", import.meta.url), { type: "module" });
    const send = () => {
      if (failure || next >= jobs.length) { w.terminate(); done(); return; }
      const id = next++;
      w.postMessage({ id, file: jobs[id].file, rawHash: jobs[id].rawHash });
    };
    w.onmessage = (e: MessageEvent<{ id: number; hash?: string; bytes?: Uint8Array; raw?: number; error?: string }>) => {
      if (e.data.error) failure ??= e.data.error;
      else out[e.data.id] = { hash: e.data.hash!, bytes: e.data.bytes!, raw: e.data.raw! };
      send();
    };
    w.onerror = (e) => { failure ??= e.message; e.preventDefault(); w.terminate(); done(); };
    send();
  });
  await Promise.all(Array.from({ length: Math.min(THREADS, jobs.length) }, one));
  if (failure) throw new Error(failure);
  return out;
}

/** A failure in plain words for the resident; what went wrong goes to the server's log (Steve's writer speaks to developers). */
const said = (uid: string, e: unknown) => {
  console.error(`scene ${uid}: its file: ${String((e as Error)?.message ?? e)}`);
  return "The scene's file could not be made. Nothing was written; the scene is as it was.";
};

/** WRITES THE SCENE `uid` OF THE DATABASE IN `folder` AS ONE FILE, into the core's temporary place. `producer`: the build that
 *  writes it. Says why not, in plain words. */
export async function writeSceneFile(folder: string, uid: string, producer: string): Promise<SceneFile> {
  const t0 = performance.now();
  let release = () => {};
  try {
    const root = realFolder(folder);
    const abs = (f: string) => f.startsWith("/") ? f : `${root}/${f}`;
    // WHAT IS READ, while the record file is open: the scene; each scan's name (its series' description), its working copy's
    // state, and its first file (its SOP class); its first scan's first file (the patient's and study's context); each
    // segmentation's file.
    const db = openRecord(root);
    let row: { name: string; document: Uint8Array; produced_at: string } | undefined, refFile: string | undefined;
    const firstFiles = new Map<string, string | undefined>(), segFiles = new Map<string, string | undefined>(), segRows = new Map<string, CarriedSeg>();
    const names = new Map<string, string>(), stale = new Map<string, string>();
    try {
      row = db.prepare("SELECT name, document, produced_at FROM scenes WHERE uid = ?").get(uid) as typeof row;
      if (!row) return { ok: false, why: "This scene is no longer in the database." };
      const doc0 = JSON.parse(new TextDecoder().decode(row.document)) as Obj;
      for (const n of Object.values((doc0.nodes as Record<string, Obj> | undefined) ?? {})) {
        const s = (n.dicom as Obj | undefined)?.seriesInstanceUID as string | undefined;
        if (s && !firstFiles.has(s)) {
          firstFiles.set(s, (db.prepare("SELECT file FROM images WHERE series = ? AND file IS NOT NULL ORDER BY file LIMIT 1").get(s) as { file: string } | undefined)?.file);
          const se = db.prepare("SELECT description, modality FROM series WHERE uid = ?").get(s) as { description: string | null; modality: string | null } | undefined;
          names.set(s, se?.description?.trim() || se?.modality || "a scan");
          if (n.type === "image") { const st = await copyState(db, root, s); if (!st.valid) stale.set(s, st.why); }
        }
        const first = ((n.dicom as Obj | undefined)?.instances as string[] | undefined)?.[0];
        if (n.type === "segmentation") {
          const file = first ? (db.prepare("SELECT file FROM images WHERE sop = ?").get(first) as { file: string | null } | undefined)?.file ?? undefined : undefined;
          segFiles.set(String(n.id), file);
          const se = s ? db.prepare("SELECT uid, study, number, date, time, description, modality, frame_of_reference AS frameOfReference FROM series WHERE uid = ?").get(s) as CarriedSeg["series"] | undefined : undefined;
          const mf = s ? db.prepare("SELECT parent, kind, label FROM made_from WHERE child = ? AND parent IS NOT NULL AND kind <> 'note' ORDER BY id DESC LIMIT 1").get(s) as CarriedSeg["madeFrom"] | undefined : undefined;
          if (file && first && se) segRows.set(String(n.id), { sop: first, file: file.split("/").pop()!, series: se, ...(mf ? { madeFrom: mf } : {}) });
        }
        if (!refFile && n.type === "image" && first) refFile = (db.prepare("SELECT file FROM images WHERE sop = ?").get(first) as { file: string | null } | undefined)?.file ?? undefined;
      }
    } finally {
      db.close();
    }
    if (!refFile) return { ok: false, why: "The scene's first scan is not in this database any more, so its file cannot be made." };
    // A WORKING COPY THE DATABASE CALLS NOT VALID is not shared (critic 2026-11-20, piece 8b, finding 4): the database check
    // makes it again (load-save's damagedCopy advice).
    for (const [s, why] of stale) {
      console.error(`scene ${uid}: the working copy of ${s}: ${why}`);
      return { ok: false, why: `Albula's stored copy of the scan “${names.get(s)}” is ${/no working copy/.test(why) ? "not there" : "out of date"}, so the scene's file was not made. Check this database, under Manage databases, makes the copy again from the original files if they are still there; then package the scene again.` };
    }
    const doc = JSON.parse(new TextDecoder().decode(row.document)) as Obj;
    const nodes = (doc.nodes as Record<string, Obj> | undefined) ?? {};
    const scanName = (n: Obj) => names.get(String((n.dicom as Obj | undefined)?.seriesInstanceUID ?? "")) ?? "a scan";
    const leftOut: string[] = [];

    // EACH SCAN'S PIECES, from its working copy: the volume of its series the node names (its place in the series, else
    // the volume whose instances begin with the node's first instance, else the only one).
    const jobs: PieceJob[] = [];
    const grids = new Map<string, { shape: number[]; chunks: number[]; dtype: string; record: Obj }>();
    let rawTotal = 0;
    for (const [id, n] of Object.entries(nodes)) {
      const d = n.dicom as Obj | undefined;
      if (n.type !== "image" || !d?.seriesInstanceUID) continue;
      const series = d.seriesInstanceUID as string;
      const copy = `${root}/${COPY_FOLDER}/${series}.zarr`;
      const group = await Deno.readTextFile(`${copy}/zarr.json`).then((t) => JSON.parse(t), () => undefined);
      const frames = (group?.attributes?.albula?.frames ?? []) as string[];
      if (!frames.length) return { ok: false, why: `Albula's stored copy of the scan “${scanName(n)}” is not there, so the scene's file was not made. Check this database, under Manage databases, makes it from the original files; then package the scene again.` };
      let frame = typeof n.frameIndex === "number" && frames[n.frameIndex] ? n.frameIndex : frames.length === 1 ? 0 : -1;
      const arrays: Obj[] = [];
      for (let i = 0; i < frames.length; i++) arrays.push(JSON.parse(await Deno.readTextFile(`${copy}/${frames[i]}/zarr.json`)));
      // The array's Albula record (core/zarr-copy.ts: attributes.duckn.extensions.albula).
      const albula = (a: Obj) => ((((a.attributes as Obj | undefined)?.duckn as Obj | undefined)?.extensions as Obj | undefined)?.albula as Obj | undefined);
      if (frame < 0) {
        const first = (d.instances as string[] | undefined)?.[0];
        frame = arrays.findIndex((a) => ((((albula(a)?.volume as Obj | undefined)?.meta as Obj | undefined)?.sopInstanceUIDs as string[] | undefined) ?? []).includes(first ?? ""));
      }
      if (frame < 0) return { ok: false, why: `A volume of the scan “${scanName(n)}” could not be found in Albula's stored copy of it, so the scene's file was not made.` };
      const z = albula(arrays[frame])?.zarr as { shape: number[]; chunks: number[]; dtype: string; chunkHashes: Record<string, string> } | undefined;
      if (!z?.chunkHashes) return { ok: false, why: `Albula's stored copy of the scan “${scanName(n)}” has no record of its pieces, so the scene's file was not made.` };
      // The copy's record without its pieces' list (which the file's own `zarr` replaces), and how many volumes its series has.
      const { zarr: _z, version: _v, ...record } = albula(arrays[frame]) as Obj;
      grids.set(id, { shape: z.shape, chunks: z.chunks, dtype: z.dtype, record: { ...record, volumes: frames.length } });
      const pieceBytes = z.chunks.reduce((a, b) => a * b, 1) * (/[248]$/.test(z.dtype) ? Number(z.dtype.slice(-1)) : 1);
      for (const [key, rawHash] of Object.entries(z.chunkHashes)) {
        const [k, j, i] = key.split(".");
        jobs.push({ node: id, key, file: `${copy}/${frames[frame]}/c/${k}/${j}/${i}`, rawHash });
        rawTotal += pieceBytes;
      }
    }
    if (!jobs.length) return { ok: false, why: "The scene names no scan this database holds." };
    // The segmentations counted too (critic 2026-11-20, piece 8c, finding 10). They are placed one at a time: the largest one's
    // room while it is placed (its file and four times its label map: the map, its layers, its packed pieces), and every
    // segmentation's file twice, as it is carried until the file is written.
    let segMost = 0, segFilesTotal = 0;
    for (const [id, f] of segFiles) {
      const dims = nodes[String(nodes[id]?.referenceImage ?? "")]?.dims as number[] | undefined;
      const size = f ? (await Deno.stat(abs(f)).catch(() => undefined))?.size ?? 0 : 0;
      segFilesTotal += size;
      segMost = Math.max(segMost, size + 4 * (Array.isArray(dims) ? dims.reduce((a, b) => a * b, 1) : 0));
    }

    // THE MEMORY (decision 3), BEFORE THE WORK (critic 2026-11-20, piece 8b, finding 5): 9 times the raw pieces and the
    // segmentations' room, less what the jobs running now were given (memory.ts, one account with opening a scene's file);
    // when the Mac has less free, nothing is done.
    const need = rawTotal * MEMORY_PER_BYTE + segMost + 2 * segFilesTotal;
    const m = reserveMemory(need, `scene ${uid}: its file`);
    if (!m.ok) return { ok: false, why: `Making this scene's file needs about ${gb(need)} of free memory, and the Mac has ${gb(m.free)} free now${m.others ? " (another scene's file is being made or opened)" : ""}. Close other programs, or wait, then try again.` };
    release = m.release;

    // THE PIECES REPACKED (decision 1), then each scan node told where its pieces are (Steve's `zarr` field).
    let packed;
    try {
      packed = await repack(jobs);
    } catch (e) {
      // A DAMAGED PIECE: the database check makes the copy again (load-save's damagedCopy advice; critic, finding 4).
      if (!/^DAMAGED/.test((e as Error).message)) throw e;
      console.error(`scene ${uid}: ${(e as Error).message}`);
      return { ok: false, why: "Albula's stored copy of a scan of this scene is damaged, so the scene's file was not made. Check this database, under Manage databases, makes the copy again from the original files if they are still there; then package the scene again." };
    }
    const blobs = new Map<string, Uint8Array>();
    const hashes = new Map<string, Record<string, string>>();
    let total = 0;
    packed.forEach((p, i) => {
      const j = jobs[i];
      const h = hashes.get(j.node) ?? {};
      h[j.key] = p.hash;
      hashes.set(j.node, h);
      if (!blobs.has(p.hash)) { blobs.set(p.hash, p.bytes); total += p.bytes.byteLength; }
    });
    for (const [id, g] of grids) {
      const chunkGrid = g.shape.map((s, a) => Math.ceil(s / g.chunks[a]));
      nodes[id] = { ...nodes[id], zarr: { shape: g.shape, chunks: g.chunks, chunkGrid, dtype: g.dtype, chunkHashes: hashes.get(id) }, albulaCopy: g.record, packedFields: ["zarr", "albulaCopy"] };
    }
    // THE SEGMENTATIONS, each on its scan's grid (the node's `referenceImage`), one at a time.
    for (const [id, n] of Object.entries(nodes)) {
      if (n.type !== "segmentation") continue;
      const label = `the segmentation “${String(n.name ?? id)}”`;
      const file = segFiles.get(id);
      const ref = nodes[String(n.referenceImage ?? "")];
      if (!file || !Array.isArray(ref?.dims) || !Array.isArray(ref?.ijkToRAS)) { leftOut.push(`${label} (its file or its scan is not in this database)`); continue; }
      // READ BY THE I/O MODULE'S READER, AS AN OPENING READS IT (the critic of 2026-12-13, comma and SEG reader, finding 6:
      // version 1's reader ran here and folded a file off its scan's voxels into the shared file, where an opening refuses
      // it): refused in the same words, and on a gantry-tilted or unevenly spaced scan where the scan's files put its slices.
      const read = segmentationReading();
      if (!read) { leftOut.push(`${label} (its file could not be read now)`); continue; }
      const grid = { dims: ref.dims as [number, number, number], ijkToRAS: ref.ijkToRAS as number[] };
      const segSeries = (n.dicom as Obj | undefined)?.seriesInstanceUID as string | undefined;
      const scanSeries = (ref.dicom as Obj | undefined)?.seriesInstanceUID as string | undefined;
      const slices = await scanSlices(root, segSeries ?? "", grid, scanSeries);
      const got = await read(abs(file), slices ? { ...grid, slices } : grid);
      if (!got.ok) { leftOut.push(`${label} (${got.why.replace(/\.$/, "")})`); continue; }
      // Packed on a helper thread (seg-worker.ts), its label maps handed over.
      const r = await new Promise<{ layers?: { zarr: Obj; blobs: [string, Uint8Array][] }[]; dicom?: { hash: string; bytes: Uint8Array }; error?: string }>((resolve) => {
        const w = new Worker(new URL("./seg-worker.ts", import.meta.url), { type: "module" });
        w.onmessage = (e) => { w.terminate(); resolve(e.data); };
        w.onerror = (e) => { e.preventDefault(); w.terminate(); resolve({ error: e.message }); };
        w.postMessage({ file: abs(file), dims: grid.dims, layers: got.layers }, [...new Set(got.layers.map((l) => l.buffer as ArrayBuffer))]);
      });
      if (r.error || !r.layers?.length) {
        console.error(`scene ${uid}: ${label}: ${r.error ?? "nothing in it"}`);
        leftOut.push(`${label} (its file could not be read)`);
        continue;
      }
      for (const note of got.notes) leftOut.push(`of ${label}: ${note}`);
      for (const l of r.layers) for (const [h, b] of l.blobs) if (!blobs.has(h)) { blobs.set(h, b); total += b.byteLength; }
      // Its own DICOM file, carried (Ron: "Carry them"), with its catalog row.
      const carried = segRows.get(id);
      if (r.dicom && carried && !blobs.has(r.dicom.hash)) { blobs.set(r.dicom.hash, r.dicom.bytes); total += r.dicom.bytes.byteLength; }
      const more: Obj = Object.fromEntries(r.layers.slice(1).map((l, i) => [`albula-labels-${i + 2}`, l.zarr]));
      if (r.dicom && carried) more[SEG_FILE_BLOB] = r.dicom.hash;
      const own = (n.blobs as Obj | undefined) ?? {};
      const newBlobs = Object.keys(more).filter((k) => !(k in own));
      const added = ["zarr", ...("dims" in n ? [] : ["dims"]), ...("ijkToRAS" in n ? [] : ["ijkToRAS"]), ...(r.dicom && carried ? ["albulaSeg"] : []), ...(newBlobs.length ? ["packedBlobs", ...("blobs" in n ? [] : ["blobs"])] : [])];
      nodes[id] = { ...n, dims: n.dims ?? ref.dims, ijkToRAS: n.ijkToRAS ?? ref.ijkToRAS, zarr: r.layers[0].zarr, ...(newBlobs.length ? { blobs: { ...own, ...more }, packedBlobs: newBlobs } : {}),
        ...(r.dicom && carried ? { albulaSeg: carried } : {}), packedFields: added };
    }
    // A TRACT SET (or any series) AN ADD-ON'S STATE NAMES does not travel yet (tracts: step 9); it is said, and the file names
    // its series as the scene's copy in DICOM does (critic, finding 3).
    const extensions = JSON.stringify(doc.extensions ?? {});
    const db2 = openRecord(root);
    const extra: { seriesInstanceUID: string; sopClassUID?: string; instances: string[] }[] = [];
    try {
      const named = new Set(Object.values(nodes).map((n) => (n.dicom as Obj | undefined)?.seriesInstanceUID as string | undefined));
      for (const s of new Set(extensions.match(/[0-9]+(\.[0-9]+){2,}/g) ?? [])) {
        if (named.has(s) || s.length > 64) continue;
        const rows = db2.prepare("SELECT sop, file FROM images WHERE series = ? ORDER BY sop").all(s) as { sop: string; file: string | null }[];
        if (!rows.length) continue;
        const se = db2.prepare("SELECT description, modality FROM series WHERE uid = ?").get(s) as { description: string | null; modality: string | null } | undefined;
        leftOut.push(`“${se?.description?.trim() || se?.modality || "a series"}” (tracts travel in a later version)`);
        extra.push({ seriesInstanceUID: s, sopClassUID: rows[0].file ? await sopClassOf(abs(rows[0].file)) : undefined, instances: rows.map((x) => x.sop) });
      }
    } finally {
      db2.close();
    }

    // THE FILE, built on a helper thread (bundle-worker.ts), written into the core's temporary place.
    const classes: Record<string, string> = {};
    for (const [s, f] of firstFiles) { const c = f ? await sopClassOf(abs(f)) : undefined; if (c) classes[s] = c; }
    const dir = `${scratchTop()}/${SCENE_FILES}`;
    await Deno.mkdir(dir, { recursive: true });
    const out = `${dir}/${uid}-${crypto.randomUUID().slice(0, 8)}.dcm`;
    const version = producer.replace(/^Albula version \d+,\s*/, "").replace(/\s*·.*$/, "").slice(0, 64);
    // Everything the thread needs is read first, so nothing can fail once it runs and leave it running (found 2026-11-20:
    // the reference file unreadable after the thread had started kept it alive).
    const reference = await Deno.readFile(abs(refFile));
    const list = [...blobs];
    blobs.clear();
    const built = await new Promise<{ bytes?: number; pieces?: number; error?: string }>((resolve) => {
      const w = new Worker(new URL("./bundle-worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e) => { w.terminate(); resolve(e.data); };
      w.onerror = (e) => { e.preventDefault(); w.terminate(); resolve({ error: e.message }); };
      try {
        w.postMessage({ doc: { ...doc, nodes }, uid, reference, classes, extra, blobs: list, seriesDescription: `Scene: ${row!.name}`, savedAt: row!.produced_at,
          producerVersion: version, maxBytes: Math.max(512 * 2 ** 20, Math.ceil(total * 1.2)), out }, [...new Set(list.map(([, b]) => b.buffer as ArrayBuffer))]);
      } catch (e) {
        w.terminate();
        resolve({ error: (e as Error).message });
      }
    });
    if (built.error) {
      await Deno.remove(out).catch(() => {});
      return { ok: false, why: said(uid, built.error) };
    }
    return { ok: true, path: out, name: row.name, bytes: built.bytes!, ms: Math.round(performance.now() - t0), pieces: built.pieces!, leftOut };
  } catch (e) {
    return { ok: false, why: said(uid, e) };
  } finally {
    release();
  }
}

/** Removes a file this module made in the core's temporary place (Load / Save, once it has copied it into Downloads). */
export async function dropSceneFile(path: string): Promise<void> {
  const dir = `${scratchTop()}/${SCENE_FILES}/`;
  if (path.startsWith(dir) && !path.slice(dir.length).includes("/")) await Deno.remove(path).catch(() => {});
}
