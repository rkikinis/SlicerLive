// A SEGMENTATION'S WORKING COPY: ITS LABEL MAPS KEPT AS A SCAN'S COPY IS (Albula version 2, 2026-11-24; LABELS-COPY-PLAN.md,
// step 1; Ron: "They just want the data on the screen. FAST!"; "doing dramatic reorganization inside is ok"; "yes, build
// the label copy, step 1"). Version 1 kept decoded segmentations in the page (render/seg-cache.ts, built-seg-cache.ts);
// version 2 read the DICOM file again at every opening, which costs about 1.1 s a segmentation on the largest CT whatever
// the file holds (the library unpacks its frames to the whole grid, then they are placed). The same label maps kept in
// pieces read back in 0.02 to 0.13 s (measured, LABELS-COPY-PLAN.md).
//
// THE FORM is the scans' (convert.ts): a zarr version 3 group, `<series>.zarr`, one array per label map (`0`, the first;
// `1`, … where the file's structures overlap), shape k, j, i, one byte a voxel, pieces of 64 x 128 x 128 packed with zstd
// level 3 under `c/<k>/<j>/<i>`, each named in the array's record by the SHA-256 of its unpacked bytes. WHAT DIFFERS: a
// piece that is all empty is not written and not listed; zarr's own rule fills it with the fill value, 0 (most of a label
// map is empty: 11 to 131 of 432 pieces hold anything on the largest CT). And the group's record holds everything the page
// needs to open the segmentation without the DICOM file: the grid, the structures as the file gives them, the notes of
// the reading, where the file says it came from.
//
// WHAT ELSE DIFFERS FROM A SCAN'S COPY, each with its reason (the step's critic, qa/2026-11-24-label-copy-step-1.md, finding 3):
//   - Albula's record of an array is under `attributes.albula`, not under a duckn description (`attributes.duckn.
//     extensions.albula`): there is no duckn description of a label map. Its `zarr` part (shape, chunks, chunkGrid, dtype,
//     bytes, chunkHashes with `sha256-…` names) is the scans', so the page's helpers that fetch, unpack and check a piece
//     (core/unpack-worker.ts) serve both; the page's reader of label copies is its own (step 2), since pieces may be absent.
//   - Whether a copy is valid is decided from the copy's own record (labelCopyState), not from a table of the database's
//     record file as for scans (copies.ts). Step 3 decides whether the record file keeps it.
//
// THE DICOM FILE STAYS WHAT THE SEGMENTATION IS. THE COPY IS MADE FROM A READING OF IT, never from label maps held
// elsewhere (at Save the page's map is not what the written file gives back: the writer leaves out structures with no voxel;
// finding 1), and can always be made again. Its record keeps the file's stamp taken BEFORE the reading (copies.ts
// sourceStamp: size, time, fingerprint: what every opening compares), the checksum of the file's bytes (compared when
// asked, `deep`: Check this database), the name of the reader that read it, and the number of the copy's form; so a copy
// of another file, by an earlier reader or of an older form is known as stale.
//
// ONE GRID: the copy lies on the grid of the scan it was read onto, named in its record. Asked for another grid (the same
// segmentation opened on another scan), it is not valid for that grid and is NOT rewritten for it: the DICOM file is read
// for that opening (finding 6).
//
// ONE WRITER: the Databases module (this file), one write of a segmentation's copy at a time. Who asks for one:
// segmentation.ts, after an opening read the file (step 2); Save, taking in and the job that starts by itself come with
// step 3.
//
// Runs in Deno only (the app's server).

import * as zlib from "node:zlib";
import { createHash } from "node:crypto";
import { type SourceStamp, sourceStamp } from "./copies.ts";
import { copyVolumes, volumeImagesDigest } from "./scan-slices.ts";
import { type FileStructure, type Grid, isGrid } from "./segmentation.ts";
import { localStamp } from "../../core/local-time.ts";
import { fromOf, LABEL_CODE, LABEL_COPY, LABEL_PIECE, type LabelRecord, listDigest, pieceName, piecesOf, placeLabelPiece, readLabelPieces, readLabelRecord, sameGrid, sha256Hex } from "../shared/label-copy-form.ts";

// The form's number, its pieces and the test of two grids are in shared/label-copy-form.ts, with the page half's reader.
export { LABEL_COPY, LABEL_PIECE, piecesOf, sameGrid };

/** Where a database keeps them, beside the scans' copies (COPY_FOLDER): a folder of their own, since what is in it is of
 *  another kind and judged by another record. */
export const LABELS_FOLDER = "SlicerAlbula-Labels";
export const labelCopyPath = (series: string) => `${LABELS_FOLDER}/${series}.zarr`;

const ZSTD_LEVEL = 3;

/** What a reading of the file gave, and the copy gives back: the label maps on `grid` (x fastest, then y, then z, a byte a
 *  voxel), the structures, the notes; where the file says it came from. */
export interface LabelMaps {
  grid: Grid;
  /** The series of the scan whose grid this is, when known, and which of its volumes (a series may hold several: the
   *  step's critic, finding 12). */
  scanSeries?: string;
  scanVolume?: number;
  /** That volume's images when the copy was made (scan-slices.ts volumeImagesDigest). */
  scanImages?: string;
  /** Which reader read the file, by its name and number ("albula-dicom-seg-4", the I/O module's): a copy by another is stale. */
  reader: string;
  layers: Uint8Array[];
  structures: FileStructure[];
  notes: string[];
  algorithmName?: string;
  referencedSeriesUID?: string;
  writtenBy?: string;
  sopClassUID?: string;
  sopInstanceUID?: string;
}

type GroupRecord = LabelRecord;

/** The segmentation's files as they are on disk: the scans' stamp, and the checksum of their bytes. */
export interface LabelSource extends SourceStamp { sha256: string }
export interface LabelCopyWritten { series: string; layers: number; pieces: number; piecesInGrid: number; bytes: number; ms: number; source: LabelSource }

const zstd = (b: Uint8Array) =>
  new Uint8Array((zlib as unknown as { zstdCompressSync(b: Uint8Array, o: unknown): Uint8Array }).zstdCompressSync(b, { params: { [(zlib.constants as Record<string, number>).ZSTD_c_compressionLevel]: ZSTD_LEVEL } }));
const unzstd = (b: Uint8Array, max: number) => new Uint8Array((zlib as unknown as { zstdDecompressSync(b: Uint8Array, o: unknown): Uint8Array }).zstdDecompressSync(b, { maxOutputLength: max }));
const sha256 = sha256Hex;
/** A series' name as a folder's: letters, digits, dots, dashes and underscores, as the record file's are (finding 9). */
const plainSeries = (s: string) => /^[0-9A-Za-z][0-9A-Za-z._-]*$/.test(s) && !s.includes("..");
/** A turn for whatever else the server has to do, at most every 50 ms of this work (finding 7: a nearly empty map of the
 *  largest CT held the thread 0.46 s). */
let lastTurn = 0;
const giveWay = async () => { if (performance.now() - lastTurn > 50) { await new Promise((r) => setTimeout(r, 0)); lastTurn = performance.now(); } };
/** A failure of the disk said in plain words, no paths (finding 14); the system's own sentence goes to the log. */
function plainly(what: string, e: unknown): Error {
  const m = (e as Error)?.message ?? String(e);
  if (/^The working copy|^This segmentation|label map|^It has no/.test(m)) return e as Error;
  console.error(`label copy: ${what}: ${m}`);
  const why = /No space left|ENOSPC|os error 28/i.test(m) ? "the disk is full"
    : /Permission denied|EACCES|EPERM|Operation not permitted|os error 13\b/i.test(m) ? "this computer did not allow writing there"
    : /Read-only|EROFS|os error 30/i.test(m) ? "that disk can only be read"
    : "its files could not be written";
  return new Error(`The working copy of this segmentation was not made: ${why}.`);
}

/** A file's SHA-256, READ A PIECE AT A TIME, never whole (the step 3 critic, finding 6: Check this database read every
 *  segmentation's file whole in the server for this, 2.97 GB at the most for the main database's 202 files, and the
 *  process kept 2.85 GB of it). The same checksum as of the whole file; undefined when the file cannot be read. */
async function fileSha256(path: string): Promise<string | undefined> {
  let f: Deno.FsFile;
  try { f = await Deno.open(path); } catch { return undefined; }
  try {
    const h = createHash("sha256"), buf = new Uint8Array(1 << 20);
    for (;;) {
      const n = await f.read(buf);
      if (n === null) break;
      h.update(buf.subarray(0, n));
    }
    return h.digest("hex");
  } catch {
    return undefined;
  } finally {
    f.close();
  }
}

/** THE FILES' STAMP AND CHECKSUM, taken before they are read (finding 11: a file replaced while it was read would
 *  otherwise be stamped as the one that was read). `files`: the catalog's names, relative to `folder`. */
export async function labelSource(folder: string, files: string[]): Promise<LabelSource> {
  const stamp = await sourceStamp(folder, files);
  const root = folder.replace(/\/+$/, "");
  const parts: string[] = [];
  for (const f of [...files].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) parts.push(await fileSha256(f.startsWith("/") ? f : `${root}/${f}`) ?? "missing");
  return { ...stamp, sha256: await sha256(new TextEncoder().encode(parts.join("\n"))) };
}

/** One piece cut out of a label map (whole size, the part past the grid's edge empty, as zarr keeps edge pieces), or
 *  undefined when every voxel of it is empty. */
function cutPiece(map: Uint8Array, dims: readonly [number, number, number], kk: number, jj: number, ii: number): Uint8Array | undefined {
  const [nx, ny, nz] = dims, [ck, cj, ci] = LABEL_PIECE;
  const k0 = kk * ck, j0 = jj * cj, i0 = ii * ci, w = Math.min(nx, i0 + ci) - i0;
  let raw: Uint8Array | undefined;
  for (let k = k0; k < Math.min(nz, k0 + ck); k++) for (let j = j0; j < Math.min(ny, j0 + cj); j++) {
    const at = i0 + nx * (j + ny * k);
    const row = map.subarray(at, at + w);
    if (!raw) {
      let any = false;
      for (let x = 0; x < w; x++) if (row[x]) { any = true; break; }
      if (!any) continue;
      raw = new Uint8Array(ck * cj * ci);
    }
    raw.set(row, ci * ((j - j0) + cj * (k - k0)));
  }
  return raw;
}

/** WRITES (or rewrites) the label copy of segmentation `series` under `outDir` (`<outDir>/<series>.zarr`), from a reading
 *  of its file: every piece read back from disk, unpacked and compared before the copy is put in place under its name, an
 *  older copy moved aside first (convert.ts's steps). `source`: the file's stamp when it was read. */
export async function writeLabelCopy(outDir: string, series: string, maps: LabelMaps, source: LabelSource): Promise<LabelCopyWritten> {
  // What cannot be a copy is refused before anything is written (finding 9).
  if (!plainSeries(series)) throw new Error("This segmentation's series is not named as a database names one; no working copy was made.");
  if (!isGrid(maps.grid)) throw new Error("This segmentation's grid is not one a scan can have; no working copy was made.");
  if (!source.files || source.missing || !source.sha256) throw new Error("This segmentation's file is not on disk; no working copy was made.");
  if (typeof maps.reader !== "string" || !maps.reader) throw new Error("This segmentation's reading does not say what read it; no working copy was made.");
  const { dims } = maps.grid;
  const n = dims[0] * dims[1] * dims[2];
  if (!maps.layers.length) throw new Error("It has no label map to keep; no working copy was made.");
  for (const [l, map] of maps.layers.entries()) if (map.length !== n) throw new Error(`Its label map ${l} holds ${map.length} voxels, its grid ${n}; no working copy was made.`);
  // ONE WRITE OF A SEGMENTATION'S COPY AT A TIME (finding 5: three at once left whole earlier copies behind and failed with
  // the system's rename error); a second waits for the first (convert.ts's rule for scans).
  const key = `${outDir.replace(/\/+$/, "")}\u0000${series}`;
  const before = writing.get(key);
  let done!: () => void;
  const mine = new Promise<void>((r) => (done = r));
  writing.set(key, mine);
  await before?.catch(() => {});
  try {
    return await writeNow(outDir, series, maps, source);
  } catch (e) {
    throw plainly(series, e);
  } finally {
    done();
    if (writing.get(key) === mine) writing.delete(key);
  }
}
const writing = new Map<string, Promise<void>>();

async function writeNow(outDir: string, series: string, maps: LabelMaps, source: LabelSource): Promise<LabelCopyWritten> {
  const t0 = performance.now();
  const { dims } = maps.grid;
  const n = dims[0] * dims[1] * dims[2];
  const final = `${outDir}/${series}.zarr`;
  const tmp = `${outDir}/${series}.zarr.part-${crypto.randomUUID().slice(0, 8)}`;
  // WHAT AN EARLIER WRITE OF THIS COPY LEFT BEHIND (a server stopped in the middle: a part folder, or a copy set aside) is
  // removed first: this is the one write of this copy now (the step 2 critic, finding 2).
  for await (const e of await Deno.stat(outDir).then(() => Deno.readDir(outDir), () => [] as Deno.DirEntry[])) {
    if (e.name.startsWith(`${series}.zarr.part-`) || e.name.startsWith(`${series}.zarr.old-`)) await Deno.remove(`${outDir}/${e.name}`, { recursive: true }).catch(() => {});
  }
  await Deno.mkdir(tmp, { recursive: true });
  const [gk, gj, gi] = piecesOf(dims);
  let pieces = 0, bytes = 0;
  const layers: GroupRecord["layers"] = [];
  try {
    for (const [l, map] of maps.layers.entries()) {
      const arr = `${tmp}/${l}`;
      const chunkHashes: Record<string, string> = {};
      for (let kk = 0; kk < gk; kk++) for (let jj = 0; jj < gj; jj++) for (let ii = 0; ii < gi; ii++) {
        await giveWay();
        const raw = cutPiece(map, dims, kk, jj, ii);
        if (!raw) continue;
        const enc = zstd(raw), hash = await pieceName(raw), file = `${arr}/c/${kk}/${jj}/${ii}`;
        await Deno.mkdir(`${arr}/c/${kk}/${jj}`, { recursive: true });
        await Deno.writeFile(file, enc);
        // Read back from disk and unpacked, the piece is what was cut, under its name.
        const back = unzstd(await Deno.readFile(file), raw.byteLength);
        if (back.byteLength !== raw.byteLength) throw new Error(`${file}: ${back.byteLength} bytes back, ${raw.byteLength} written`);
        for (let x = 0; x < back.length; x++) if (back[x] !== raw[x]) throw new Error(`${file}: differs at byte ${x}`);
        if (await pieceName(back) !== hash) throw new Error(`${file}: does not hash to ${hash}`);
        chunkHashes[`${kk}.${jj}.${ii}`] = hash;
        pieces++;
        bytes += enc.byteLength;
      }
      await Deno.mkdir(arr, { recursive: true });
      await Deno.writeTextFile(`${arr}/zarr.json`, JSON.stringify({
        zarr_format: 3,
        node_type: "array",
        shape: [dims[2], dims[1], dims[0]],
        data_type: "uint8",
        chunk_grid: { name: "regular", configuration: { chunk_shape: [...LABEL_PIECE] } },
        chunk_key_encoding: { name: "default", configuration: { separator: "/" } },
        fill_value: 0,
        codecs: [{ name: "bytes", configuration: { endian: "little" } }, { name: "zstd", configuration: { level: ZSTD_LEVEL, checksum: false } }],
        dimension_names: ["k", "j", "i"],
        attributes: { albula: { zarr: { shape: [dims[2], dims[1], dims[0]], chunks: [...LABEL_PIECE], chunkGrid: [gk, gj, gi], dtype: "|u1", bytes: n, chunkHashes } } },
      }));
      layers.push({ name: String(l), pieces: Object.keys(chunkHashes).length, digest: await listDigest(chunkHashes) });
    }
    // The group, written last: a copy without it is not a copy.
    const record: GroupRecord = {
      kind: "labels",
      code: LABEL_CODE,
      seriesInstanceUID: series,
      ...(maps.scanSeries ? { scanSeries: maps.scanSeries } : {}),
      ...(Number.isInteger(maps.scanVolume) ? { scanVolume: maps.scanVolume } : {}),
      ...(maps.scanImages ? { scanImages: maps.scanImages } : {}),
      reader: maps.reader,
      source: { files: source.files, bytes: source.bytes, mtimeMs: source.newestMs, digest: source.fingerprint, sha256: source.sha256 },
      grid: { dims: [...dims] as [number, number, number], ijkToRAS: [...maps.grid.ijkToRAS] },
      layers,
      structures: maps.structures,
      notes: maps.notes,
      from: {
        ...(maps.algorithmName ? { algorithmName: maps.algorithmName } : {}), ...(maps.referencedSeriesUID ? { referencedSeriesUID: maps.referencedSeriesUID } : {}),
        ...(maps.writtenBy ? { writtenBy: maps.writtenBy } : {}), ...(maps.sopClassUID ? { sopClassUID: maps.sopClassUID } : {}), ...(maps.sopInstanceUID ? { sopInstanceUID: maps.sopInstanceUID } : {}),
      },
      writtenAt: localStamp(),
    };
    await Deno.writeTextFile(`${tmp}/zarr.json`, JSON.stringify({ zarr_format: 3, node_type: "group", attributes: { albula: record } }));
    const old = `${final}.old-${crypto.randomUUID().slice(0, 8)}`;
    const hadOld = await Deno.stat(final).then(() => true, () => false);
    if (hadOld) await Deno.rename(final, old);
    await Deno.rename(tmp, final);
    if (hadOld) await Deno.remove(old, { recursive: true });
  } catch (e) {
    await Deno.remove(tmp, { recursive: true }).catch(() => {});
    throw e;
  }
  return { series, layers: maps.layers.length, pieces, piecesInGrid: gk * gj * gi * maps.layers.length, bytes, ms: Math.round(performance.now() - t0), source };
}

/** The copy's record: read and checked whole, so nothing after it meets a record with a part missing (finding 8).
 *  `absent`: no record there at all; `damaged`: there, and not one of Albula's label copies as this form writes them. */
async function recordOf(dir: string): Promise<{ record: GroupRecord } | { absent: true } | { damaged: string }> {
  let text: string;
  try { text = await Deno.readTextFile(`${dir}/zarr.json`); } catch { return { absent: true }; }
  return readLabelRecord(text);
}

/** A label map's list of pieces, from its array's record, checked against the group's (their number, the list's
 *  checksum, each key in the grid); why not, in words. */
async function piecesOf1(dir: string, g: GroupRecord, l: GroupRecord["layers"][number]): Promise<{ hashes: Record<string, string> } | { damaged: string }> {
  let text: string;
  try { text = await Deno.readTextFile(`${dir}/${l.name}/zarr.json`); } catch { return { damaged: `the record of its label map ${l.name} is missing or cannot be read` }; }
  return await readLabelPieces(text, g, l);
}

export type LabelCopyState = { valid: true } | { valid: false; why: string; absent?: boolean };

/** IS THE COPY VALID for the segmentation's files as they are on disk now (`files`: the catalog's names, relative to the
 *  database's folder), for the reader in use (`reader`) and for `grid`, the scan's as the page holds it? Says why not, in
 *  plain words (as copies.ts copyState); never throws for a copy that is damaged. `deep` (Check this database): the files'
 *  bytes are read and their checksum compared too (a file replaced by one of the same size and time; finding 11), and
 *  every piece of the copy is read, unpacked and compared with its name (a piece damaged on disk). A
 *  copy on another grid is not this scan's: the DICOM file is read for that opening, and the copy is left as it is. */
export async function labelCopyState(folder: string, series: string, files: string[], o: { grid?: Grid; reader: string; deep?: boolean; dir?: string }): Promise<LabelCopyState> {
  const dir = o.dir ?? `${folder.replace(/\/+$/, "")}/${labelCopyPath(series)}`;
  const r = await recordOf(dir);
  if ("absent" in r) return { valid: false, why: "this segmentation has no working copy yet", absent: true };
  if ("damaged" in r) return { valid: false, why: `its working copy is damaged (${r.damaged})` };
  const g = r.record;
  if (g.seriesInstanceUID !== series) return { valid: false, why: "its working copy is of another segmentation" };
  if (g.code !== LABEL_CODE) return { valid: false, why: `its working copy has an earlier form (${g.code}; now ${LABEL_CODE})` };
  if (g.reader !== o.reader) return { valid: false, why: `its working copy was made by another reader of the file (${g.reader}; now ${o.reader})` };
  const now = o.deep ? await labelSource(folder, files) : await sourceStamp(folder, files);
  const changed = now.missing ? `${now.missing} of its files are missing`
    : now.files !== g.source.files ? `${g.source.files} files then, ${now.files} now`
    : now.bytes !== g.source.bytes ? `${g.source.bytes} bytes then, ${now.bytes} now`
    : now.newestMs !== g.source.mtimeMs ? "a file's time changed"
    : now.fingerprint !== g.source.digest ? "a file's size or time changed, though the totals did not"
    : "sha256" in now && now.sha256 !== g.source.sha256 ? "its bytes changed, though its size and time did not"
    : null;
  if (changed) return { valid: false, why: `the segmentation's file changed since its working copy was made (${changed})` };
  // Every label map's record there, and its list of pieces the one written (finding 8: a copy whose map was gone was valid).
  const [ck, cj, ci] = LABEL_PIECE;
  for (const l of g.layers) {
    const p = await piecesOf1(dir, g, l);
    if ("damaged" in p) return { valid: false, why: `its working copy is damaged (${p.damaged})` };
    if (!o.deep) continue;
    // EVERY PIECE AGAINST ITS NAME (Check this database, as it reads every piece of a scan's copy: check.ts copyDamage):
    // one piece at a time, never a whole map in memory.
    for (const [key, hash] of Object.entries(p.hashes)) {
      await giveWay();
      const [kk, jj, ii] = key.split(".").map(Number);
      let raw: Uint8Array;
      try { raw = unzstd(await Deno.readFile(`${dir}/${l.name}/c/${kk}/${jj}/${ii}`), ck * cj * ci); } catch { return { valid: false, why: `its working copy is damaged (piece ${key} of its label map ${l.name} is missing or does not unpack to its size)` }; }
      if (raw.byteLength !== ck * cj * ci || await pieceName(raw) !== hash) return { valid: false, why: `its working copy is damaged (piece ${key} of its label map ${l.name} is not the piece its name says)` };
    }
  }
  if (o.grid && !sameGrid(g.grid, o.grid)) return { valid: false, why: "its working copy lies on another grid than the scan asked for" };
  const onVolume = await volumeState(folder, g);
  if (onVolume) return { valid: false, why: onVolume };
  return { valid: true };
}

/** IS THE COPY ON THE VOLUME OF ITS SCAN IT SAYS, AND DOES IT SAY ONE (the critic of 2026-12-13, morning fixes, findings 1
 *  and 8)? On a scan of several volumes a copy must name its volume, lie on that volume's grid, and (where it kept them)
 *  find that volume's images as they were. Before, validity was by reader, file and grid alone: 26 copies in
 *  SlicerAlbulaMain, made at the 09:21 start of 2026-12-13 on volume 0 while their files name volume 1 to 4, were valid
 *  and served cut short ("130 of its slices lie outside its scan"), and nothing would ever make them again. A copy whose
 *  scan has no working copy that can be read is not judged here (Check reports the scan). Why not, in words; nothing when
 *  it holds. */
async function volumeState(folder: string, g: GroupRecord): Promise<string | undefined> {
  if (!g.scanSeries) return undefined;
  const vols = await copyVolumes(folder.replace(/\/+$/, ""), g.scanSeries);
  if (!vols.length) return undefined;
  const v = Number.isInteger(g.scanVolume) ? g.scanVolume! : undefined;
  if (v === undefined) return vols.length > 1 ? `its working copy does not say which of its scan's ${vols.length} volumes it lies on` : undefined;
  const vol = vols[v];
  if (!vol) return `its working copy lies on volume ${v + 1} of its scan, which has ${vols.length} now`;
  if (!sameGrid(g.grid, vol)) return `its working copy lies on another grid than volume ${v + 1} of its scan`;
  if (g.scanImages && g.scanImages !== await volumeImagesDigest(vol)) return `volume ${v + 1} of its scan holds other images than when its working copy was made`;
  return undefined;
}

/** WHERE A VALID COPY SAYS THE SEGMENTATION LIES: its scan and the volume its file names, and the series the file names
 *  (the critic of 2026-12-13, morning fixes, finding 8: the volume a copy records is the one used); nothing when there is
 *  no valid copy, or its volume was not named by its file (the first, taken when the file names none). For the database
 *  window's "drawn-on", which then reads no file. */
export async function labelCopyPlace(folder: string, series: string, files: string[], reader: string): Promise<{ scanSeries: string; scanVolume: number; series?: string } | undefined> {
  const st = await labelCopyState(folder, series, files, { reader });
  if (!st.valid) return undefined;
  const r = await recordOf(`${folder.replace(/\/+$/, "")}/${labelCopyPath(series)}`);
  if (!("record" in r)) return undefined;
  const g = r.record;
  if (!g.scanSeries || !Number.isInteger(g.scanVolume) || g.notes.some((n) => n.startsWith("placed on the first of its scan's"))) return undefined;
  return { scanSeries: g.scanSeries, scanVolume: g.scanVolume!, ...(g.from.referencedSeriesUID ? { series: g.from.referencedSeriesUID } : {}) };
}

/** WHERE A VALID COPY SAYS THE SEGMENTATION LIES, FOR A JOB (AI-AT-IMPORT-PLAN.md service 2): its scan, and the volume of
 *  it when the copy names one its file named (as labelCopyPlace); on a scan of one volume, that volume (a copy of a scan of
 *  one volume need not name it). Nothing when there is no valid copy. `files`: the catalog's names, relative to the
 *  database's folder, as labelCopyState compares them. */
export async function labelCopyVolume(folder: string, series: string, files: string[], reader: string): Promise<{ scanSeries: string; scanVolume?: number } | undefined> {
  const st = await labelCopyState(folder, series, files, { reader });
  if (!st.valid) return undefined;
  const r = await recordOf(`${folder.replace(/\/+$/, "")}/${labelCopyPath(series)}`);
  if (!("record" in r) || !r.record.scanSeries) return undefined;
  const g = r.record;
  const named = Number.isInteger(g.scanVolume) && !g.notes.some((n) => n.startsWith("placed on the first of its scan's"));
  if (named) return { scanSeries: g.scanSeries!, scanVolume: g.scanVolume! };
  const vols = await copyVolumes(folder.replace(/\/+$/, ""), g.scanSeries!);
  return vols.length === 1 ? { scanSeries: g.scanSeries!, scanVolume: 0 } : { scanSeries: g.scanSeries! };
}

/** READS A LABEL COPY BACK WHOLE (the server's reader: the tests, and whoever needs the maps in Deno; the page reads the
 *  pieces itself, step 2): every piece listed unpacked, checked against its name and placed; the pieces not listed stay
 *  empty. Throws, in plain words, when the copy is damaged: its record, a list of pieces that is not the one written, a
 *  piece missing, one that does not unpack to its size, one that is not the piece its name says. */
export async function readLabelCopy(dir: string): Promise<LabelMaps & { series: string }> {
  const r = await recordOf(dir);
  if ("absent" in r) throw new Error("This segmentation has no working copy there.");
  if ("damaged" in r) throw new Error(`This segmentation's working copy is damaged (${r.damaged}).`);
  const g = r.record;
  const dims = g.grid.dims, [nx, ny, nz] = dims, [ck, cj, ci] = LABEL_PIECE;
  const layers: Uint8Array[] = [];
  for (const l of g.layers) {
    const p = await piecesOf1(dir, g, l);
    if ("damaged" in p) throw new Error(`This segmentation's working copy is damaged (${p.damaged}).`);
    let map: Uint8Array;
    try { map = new Uint8Array(nx * ny * nz); } catch { throw new Error(`This segmentation's label map (${nx} x ${ny} x ${nz} voxels) is too large to hold in memory here.`); }
    for (const [key, hash] of Object.entries(p.hashes)) {
      await giveWay();
      const [kk, jj, ii] = key.split(".").map(Number);
      let raw: Uint8Array;
      try { raw = unzstd(await Deno.readFile(`${dir}/${l.name}/c/${kk}/${jj}/${ii}`), ck * cj * ci); } catch (e) {
        console.error(`label copy ${dir}, label map ${l.name}, piece ${key}: ${(e as Error).message}`);
        throw new Error(`This segmentation's working copy is damaged (piece ${key} of its label map ${l.name} is missing or does not unpack to its size).`);
      }
      if (raw.byteLength !== ck * cj * ci) throw new Error(`This segmentation's working copy is damaged (piece ${key} of its label map ${l.name} unpacks to ${raw.byteLength} bytes).`);
      if (await pieceName(raw) !== hash) throw new Error(`This segmentation's working copy is damaged (piece ${key} of its label map ${l.name} is not the piece its name says).`);
      placeLabelPiece(map, dims, key, raw);
    }
    layers.push(map);
  }
  return { series: g.seriesInstanceUID, grid: g.grid, ...(g.scanSeries ? { scanSeries: g.scanSeries } : {}), ...(Number.isInteger(g.scanVolume) ? { scanVolume: g.scanVolume } : {}), reader: g.reader, layers, structures: g.structures, notes: g.notes, ...fromOf(g) };
}
