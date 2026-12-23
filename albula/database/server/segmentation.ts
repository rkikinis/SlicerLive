// A SEGMENTATION FILE OF A DATABASE READ ONTO A SCAN'S GRID (Albula version 2, step 6 piece 1; STEP-6.md, "Where segmentations
// live in the code"). Since 2026-11-23 (piece 4b) the file is found here and read by the Format repository, which any module
// may ask (Ron, 2026-11-22, "Yes D").
// The requester (Load / Save) hands the grid of the scan the segmentation lies on, as the core holds it; the file is found
// by its series in the record file and read by the Format repository (since piece 4b). Version 1's in-page caches of decoded
// segmentations (render/seg-cache.ts, built-seg-cache.ts) are not carried. SINCE 2026-11-24 A SEGMENTATION HAS A WORKING
// COPY, as a scan has (label-copy.ts; LABELS-COPY-PLAN.md): the page is told here whether there is a valid one for its
// grid (labelCopyFor) and reads it itself; a reading of the file here notes that a copy is wanted, and the copies wanted
// are made once the opening is over (wantLabelCopy, below).

import { openRecord, realFolder } from "./record.ts";
import { isScratchFolder } from "./scratch.ts";
import type { Catalog } from "../../catalog.ts";
import { sourceStamp } from "./copies.ts";
import { whileUsing } from "./busy.ts";
import { labelCopyPath, labelCopyPlace, labelCopyState, LABELS_FOLDER, labelSource, writeLabelCopy } from "./label-copy.ts";
import { copyVolumes, scanSlices, volumeImagesDigest } from "./scan-slices.ts";

/** What the file says of one structure. `codes`: its category, type and modifier as the file gives them; `color`: red, green
 *  and blue, 0 to 1, from its recommended CIELab; `empty`: listed in the file with no voxel placed; `networkName`: the network's own name for it, where Albula wrote one (version 3 of the page's service, piece 4c-1). */
export interface FileStructure { value: number; label: string; codes: Record<string, { scheme: string; value: string; meaning?: string }>; color: number[]; empty: boolean; networkName?: string }

/** A segmentation read: its label maps (the first, then any for overlaps), its structures, what could not be placed, and the
 *  facts the file gives of where it came from. */
export type SegmentationRead =
  | { ok: true; layers: Uint8Array[]; structures: FileStructure[]; notes: string[]; algorithmName?: string; referencedSeriesUID?: string; writtenBy?: string; sopClassUID?: string; sopInstanceUID?: string; ms: number }
  | { ok: false; why: string };

/** A grid: the size in voxels and where each voxel is (4x4, row by row), as the core holds a scan's. */
export interface Grid { dims: [number, number, number]; ijkToRAS: number[] }
/** A grid as the reading takes it: with where the scan's files put its slices, when its copy straightened them
 *  (scan-slices.ts; the I/O module's reading, version 2). */
export type ReadGrid = Grid & { slices?: number[][] };

/** Is this a grid the reader can place onto? */
export function isGrid(g: unknown): g is Grid {
  const x = g as Grid | undefined;
  return !!x && Array.isArray(x.dims) && x.dims.length === 3 && x.dims.every((n) => Number.isInteger(n) && n > 0 && n <= 4096) &&
    Array.isArray(x.ijkToRAS) && x.ijkToRAS.length === 16 && x.ijkToRAS.every((n) => typeof n === "number" && Number.isFinite(n));
}

/** Reads the segmentation of series `series` in the database at `folder` onto `grid`, the file found here and read by the
 *  Format repository (`read`, its "read a DICOM segmentation onto a scan's grid"; piece 4b, 2026-11-23: moved there from this
 *  module's helper thread, which loaded version 1's reader). Says why not, in plain words. */
export async function readSegmentation(folder: string, series: string, grid: Grid, read: (file: string, grid: ReadGrid) => Promise<DicomRead>,
  copy?: { reader: string; again?: boolean }): Promise<SegmentationRead> {
  const t0 = performance.now();
  const root = realFolder(folder);
  const found = filesOfSegmentation(root, series);
  if ("why" in found) return { ok: false, why: found.why };
  const file = found.files[0].startsWith("/") ? found.files[0] : `${root}/${found.files[0]}`;
  if (copy) { asking++; labelCopiesWait(); }
  let r: DicomRead;
  try {
    // On a gantry-tilted or unevenly spaced scan, where its files put each slice (critic 2026-12-13, finding 1).
    const slices = await scanSlices(root, series, grid);
    r = await read(file, slices ? { ...grid, slices } : grid);
  } finally { if (copy) { asking--; labelCopiesWait(); } }
  if (!r.ok) return r;
  // ITS WORKING COPY IS MADE LATER, WHEN THE OPENING IS OVER (LABELS-COPY-PLAN.md step 2): wanted now, made once no
  // segmentation has been asked for during a moment (wantLabelCopy below).
  if (copy) wantLabelCopy({ root, series, grid, reader: copy.reader, again: !!copy.again, read });
  // Each structure's network name goes to the page (its service's version 3, step 6 piece 4c-1).
  const structures = r.structures;
  return { ok: true, layers: r.layers, structures, notes: r.notes, algorithmName: r.algorithmName, referencedSeriesUID: r.referencedSeriesUID, writtenBy: r.writtenBy, ...(r.sopClassUID ? { sopClassUID: r.sopClassUID } : {}), ...(r.sopInstanceUID ? { sopInstanceUID: r.sopInstanceUID } : {}), ms: performance.now() - t0 };
}

/** What the Format repository's reading gives (its declaration's DicomSegRead, written out here: a module names another's
 *  types only through the catalog). */
type DicomRead = Awaited<ReturnType<Catalog["read a DICOM segmentation onto a scan's grid"]["run"]>>;

/** THE ANSWER'S BYTES: the length of a JSON head (4 bytes, little-endian), the head (everything but the label maps, and the
 *  number of maps), then the maps one after another, each the grid's voxel count long. One answer, no second request; sent
 *  as it is read, so the maps are never copied into one buffer (a map of the largest CT is 418 MB). */
export function segmentationStream(r: Extract<SegmentationRead, { ok: true }>): ReadableStream<Uint8Array> {
  const { layers, ...rest } = r;
  const head = new TextEncoder().encode(JSON.stringify({ ...rest, ok: true, layers: layers.length }));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, head.byteLength, true);
  const parts: Uint8Array[] = [len, head, ...layers];
  return new ReadableStream<Uint8Array>({
    pull(c) {
      const next = parts.shift();
      if (next) c.enqueue(next);
      else c.close();
    },
  });
}

/** A segmentation's files as the record lists them (relative to the database's folder); or why it cannot be read. */
function filesOfSegmentation(root: string, series: string): { files: string[] } | { why: string } {
  const db = openRecord(root);
  try {
    const rows = db.prepare("SELECT i.file AS file, s.modality AS modality FROM images i JOIN series s ON s.uid = i.series WHERE i.series = ? AND i.file IS NOT NULL ORDER BY i.file").all(series) as { file: string; modality: string | null }[];
    // In the scratch place, a scene's file opened to look at: its segmentation could not be taken out of the file
    // (scene-file-open.ts takeSegmentationsToLook; the critic of 2026-12-03, finding 2: "not in the database" said of a
    // scene in no database).
    if (!rows.length) return { why: isScratchFolder(root) ? "This segmentation could not be taken out of the scene's file." : "This segmentation is not in the database (its file is not listed)." };
    if (rows[0].modality !== "SEG") return { why: "This series is not a segmentation." };
    return { files: rows.map((x) => x.file) };
  } finally {
    db.close();
  }
}

/** IS THERE A WORKING COPY THE PAGE CAN READ INSTEAD OF THE FILE (LABELS-COPY-PLAN.md step 2)? Valid for the
 *  segmentation's file as it is now, for the reader in use and for `grid`: its place in the database's folder; else why
 *  not, in words (none yet, stale, another grid, damaged), and the page reads the file as before. */
export async function labelCopyFor(folder: string, series: string, grid: Grid, reader: string): Promise<{ ok: true; copy: string } | { ok: false; why: string; absent?: boolean }> {
  const root = realFolder(folder);
  const found = filesOfSegmentation(root, series);
  if ("why" in found) return { ok: false, why: found.why };
  const st = await labelCopyState(root, series, found.files, { grid, reader });
  return st.valid ? { ok: true, copy: labelCopyPath(series) } : { ok: false, why: st.why, ...(st.absent ? { absent: true } : {}) };
}

/** WHERE A SEGMENTATION'S VALID WORKING COPY SAYS IT LIES (label-copy.ts labelCopyPlace): its scan, the volume its file
 *  names and the series it names; nothing without one. The database window's "drawn-on" asks it before reading the file. */
export async function placedByCopy(folder: string, series: string, reader: string): Promise<Awaited<ReturnType<typeof labelCopyPlace>>> {
  const root = realFolder(folder);
  const found = filesOfSegmentation(root, series);
  return "why" in found ? undefined : await labelCopyPlace(root, series, found.files, reader);
}

/** THE COPIES WANTED, MADE WHEN THE OPENING IS OVER. A first try made each copy right after its reading, from the maps
 *  just read: on the largest CT the four readings of a scene then took 2.4 to 2.5 s each instead of 1.9 s, and the opening
 *  7.4 s instead of 5.7 s (the trial, 2026-11-24, 10:42): cutting and packing a map is the server's own thread's work, and
 *  the next reading waited on it. So a reading only notes that a copy is wanted (not its maps: four maps of the largest CT
 *  are 1.7 GB), and once no segmentation has been asked for during QUIET_MS the copies are made one after the other, each
 *  from a reading of its own (the I/O module's, on its helper thread). A segmentation asked for meanwhile is answered
 *  first: the making waits again. */
export interface Wanted {
  root: string; series: string; grid: Grid; reader: string; again: boolean; read: (file: string, grid: ReadGrid) => Promise<DicomRead>;
  /** The scan the grid is of, when whoever wants the copy knows it (Save, the job: label-copies.ts); written into the copy. */
  scanSeries?: string; scanVolume?: number;
  /** Said with the copy at every opening, beside the reading's notes (the job: placed on the first volume of its scan, its
   *  file naming none of that scan's images). */
  note?: string;
}
/** No segmentation is being read for an opening, nor was one asked for during the last moment: copies may be made. */
export const openingsQuiet = (): boolean => asking === 0 && performance.now() - lastAsked >= QUIET_MS;
const wanted = new Map<string, Wanted>();
const QUIET_MS = 2000;
let quiet: ReturnType<typeof setTimeout> | undefined, lastAsked = 0, making: Promise<void> | undefined;
/** Readings for an opening under way now: no copy is begun while there is one (the step's critic, finding 5: the rule
 *  counted when a reading began and ended, and a copy began 2 s into a reading of 3.5 s). */
let asking = 0;
/** What the making did, for the tests (the newest 100); each also goes to the server's log (finding 7). */
const said: string[] = [];
/** A DATABASE WHERE A COPY COULD NOT BE WRITTEN (it can only be read, its disk is full): not tried again for that
 *  segmentation while this server runs, and said once in the log (finding 3: every opening read every file twice, for
 *  ever, and said nothing). */
const refused = new Set<string>();

/** A segmentation is being asked for: the making of copies waits. */
function labelCopiesWait(): void {
  lastAsked = performance.now();
  if (wanted.size) arm();
}
function arm(): void {
  clearTimeout(quiet);
  quiet = setTimeout(() => void makeWanted(), QUIET_MS);
}
function wantLabelCopy(w: Wanted): void {
  const key = `${w.root}\u0000${w.series}`;
  if (refused.has(key)) return;
  // ONE WANT A SEGMENTATION: the first grid asked stays (one grid a copy), and "the page could not read the one there"
  // is kept when a plain want follows it (finding 4: it was lost, and the damaged copy stayed).
  const before = wanted.get(key);
  wanted.set(key, before ? { ...before, again: before.again || w.again } : w);
  lastAsked = performance.now();
  arm();
}
/** Where the making goes when the module has a maker's program (label-copies.ts sets it): the database's job, whose maker
 *  reads and writes, so no map is read in this process for a copy (the step 3 critic, finding 6b). */
let through: ((w: Wanted) => Promise<string>) | undefined;
export function makeWantedThrough(f: ((w: Wanted) => Promise<string>) | undefined): void { through = f; }
function makeWanted(now = false): Promise<void> {
  clearTimeout(quiet);
  quiet = undefined;
  return making ??= (async () => {
    for (;;) {
      const next = wanted.entries().next().value as [string, Wanted] | undefined;
      if (!next) return;
      // A segmentation is being read for an opening, or was asked for since: its answer first.
      if (!now && (asking > 0 || performance.now() - lastAsked < QUIET_MS)) { arm(); return; }
      wanted.delete(next[0]);
      const did = through ? await through(next[1]).catch((e) => `not made: ${(e as Error).message}`) : await keepLabelCopy(next[1]);
      if (/^not made: The working copy of this segmentation was not made/.test(did)) refused.add(next[0]);
      if (!/^kept/.test(did)) console.log(`Working copy of the segmentation ${next[1].series}: ${did}${refused.has(next[0]) ? " Not tried again until Albula is started again." : ""}`);
      said.push(`${next[1].series}: ${did}`);
      if (said.length > 100) said.splice(0, said.length - 100);
    }
  })().finally(() => { making = undefined; });
}
/** For the tests and whoever must know: the copies wanted now are made at once; what each did, in a word. */
export async function labelCopiesMade(): Promise<string[]> {
  await making;
  await makeWanted(true);
  return said.splice(0);
}

/** A COPY KEPT: made when the segmentation has no valid one (none, stale, damaged, or `again`: the page could not read the
 *  one there), never when a valid copy lies on another grid (one grid a copy), from a reading of the file, and only when
 *  the file is, after the reading, still the file stamped before it. Says what it did, in a word, for the log and the
 *  tests; the database's folder is held in use meanwhile (not renamed or moved under the writer). */
export async function keepLabelCopy(w: Wanted): Promise<string> {
  const { root, series, grid, reader } = w;
  try {
    return await whileUsing(root, "a segmentation's working copy is being made", async () => {
      const found = filesOfSegmentation(root, series);
      if ("why" in found) return "not made: it is no longer in the database";
      if (!w.again) {
        const st = await labelCopyState(root, series, found.files, { reader });
        if (st.valid) return (await labelCopyState(root, series, found.files, { reader, grid })).valid ? "kept: valid" : "kept: on another grid";
      }
      // The file's stamp before it is read; its stamp and checksum after: a copy only of a file that did not change between.
      const before = await sourceStamp(root, found.files);
      // On a gantry-tilted or unevenly spaced scan, where its files put each slice (critic 2026-12-13, finding 1); the copy
      // keeps the grid as the page holds it.
      const slices = await scanSlices(root, series, grid, w.scanSeries, w.scanVolume);
      const r = await w.read(found.files[0].startsWith("/") ? found.files[0] : `${root}/${found.files[0]}`, slices ? { ...grid, slices } : grid);
      if (!r.ok) return `not made: ${r.why}`;
      const source = await labelSource(root, found.files);
      if (source.missing || source.files !== before.files || source.bytes !== before.bytes || source.newestMs !== before.newestMs || source.fingerprint !== before.fingerprint) return "not made: the file changed while it was read";
      const { ok: _ok, ms: _ms, layers, structures, notes, ...from } = r;
      // The images of the volume it lies on, kept with the copy (the critic of 2026-12-13, morning fixes, finding 8).
      const vol = w.scanSeries && Number.isInteger(w.scanVolume) ? (await copyVolumes(root, w.scanSeries))[w.scanVolume!] : undefined;
      const made = await writeLabelCopy(`${root}/${LABELS_FOLDER}`, series, {
        grid, reader, layers, structures, notes: [...notes, ...(w.note ? [w.note] : [])], ...from,
        ...(w.scanSeries ? { scanSeries: w.scanSeries } : {}), ...(Number.isInteger(w.scanVolume) ? { scanVolume: w.scanVolume } : {}),
        ...(vol ? { scanImages: await volumeImagesDigest(vol) } : {}),
      }, source);
      // THE MAPS LET GO AT ONCE (the step 2 critic, finding 6: the copies' own readings took the server's process to about
      // 3 GB): each map's memory is given back now, not when the engine next collects.
      for (const l of layers) { try { (l.buffer as ArrayBuffer & { transfer?: (n: number) => ArrayBuffer }).transfer?.(0); } catch { /* shared or already gone */ } }
      // DELETED WHILE ITS COPY WAS WRITTEN (finding 2): Delete… removed what was there then; the copy that arrived after is
      // taken away again, so no copy stays for a segmentation the record no longer holds.
      if ("why" in filesOfSegmentation(root, series)) {
        await Deno.remove(`${root}/${labelCopyPath(series)}`, { recursive: true }).catch(() => {});
        return "not made: it was deleted meanwhile";
      }
      return `made: ${made.pieces} of ${made.piecesInGrid} pieces in ${made.ms} ms`;
    });
  } catch (e) {
    // Never the opening's failure: the segmentation was read and answered; the next opening reads the file again.
    console.error(`label copy of ${series}: ${(e as Error).message}`);
    return `not made: ${(e as Error).message}`;
  }
}
