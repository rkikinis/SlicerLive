// WHERE A SCAN'S FILES PUT ITS SLICES, when its working copy straightened them (the critic of 2026-12-13, comma and SEG
// reader, finding 1). A scan's working copy steps along the plane's normal (logic/readers/dicom-series.ts reconstructSeries;
// core/lattice.ts slicesMoveBy): a gantry-tilted series is kept straightened, each file's image whole as one slice, and an
// unevenly spaced one with its first-to-last spacing. A DICOM segmentation drawn on it gives each frame its image's own
// position (Albula's writer, io/server/dicom-seg.ts, as DICOM asks), so the I/O module's reading needs to know where each
// slice's image lies to put the frames back on the copy's slices (its "read a DICOM segmentation onto a scan's grid",
// version 2, `slices`). Read here from the copy's header file (header-file.ts: every file's header as written, kept since
// converter 2), each slice's Image Position (0020,0032) by its SOP Instance UID, in the copy's slice order (its volume's
// `meta.sopInstanceUIDs`).
//
// NOTHING IS GIVEN when every slice lies where the grid says within what the reading itself takes as there (a thousandth
// of a voxel along each of the grid's axes: dicom-seg-read.ts onScanSlices) and what the file's own decimals can say (the
// critic of 2026-12-13, morning fixes, finding 6: 13 straight oblique MR series of SlicerAlbulaMain were returned for
// 0.001-0.002 mm; measured after, read only: 7 of SlicerAlbulaMain's 769 volumes still lie 1.2 to 2.2 thousandths of a
// voxel off a straight line beyond what their decimals can say, and get their slices, which change no voxel the reading
// places). The files' decimals: the precision the series is written with (roundingOf, below). Nothing either when the
// copy has no header file (said in the
// server's log: the reading then judges against the straightened grid alone), or for a multi-frame file (whose frames'
// positions are in a sequence the header reader does not walk). A scan whose files are unevenly spaced (a three-image
// series with gaps of 117 and 208 mm) or tilted gets its slices; no CT in the six databases is tilted (the critic of
// 2026-12-13, comma and SEG reader, read every CT series).
//
// ITS COST (finding 6: 231 ms on a five-phase CT, every one of the 2665 headers parsed to place one volume's 533): only the
// headers of the volume asked for are parsed, and the answer is kept for the copy's header file as it is on disk (its
// size and time), so the next reading of a segmentation on that volume asks nothing again. Measured after, read only, on
// that CT: 62 ms the first time, 5 ms after; 8.1 s for all 769 volumes of SlicerAlbulaMain (11.5 s before).
//
// Runs in Deno only (the app's server and the program that makes segmentations' working copies).

import { copyPath } from "./copies.ts";
import { readDicomHead } from "./dicom-head.ts";
import { HEADERS_FILE, readHeaderFile } from "./header-file.ts";
import { openRecord, realFolder } from "./record.ts";

/** A grid as the reading takes it. */
interface Grid { dims: [number, number, number]; ijkToRAS: number[] }

/** The scans a segmentation was made from, as its record says (the made-from links). */
function madeFrom(root: string, segmentation: string): string[] {
  try {
    const db = openRecord(root);
    try {
      return (db.prepare("SELECT parent FROM made_from WHERE child = ? AND parent IS NOT NULL").all(segmentation) as { parent: string }[]).map((r) => r.parent);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

/** The same grid, voxel for voxel (sizes equal; every number of the 4 x 4 within a millionth of a millimeter or of a step). */
const sameGrid = (a: Grid, b: Grid) => a.dims.every((n, i) => n === b.dims[i]) && a.ijkToRAS.every((v, i) => Math.abs(v - b.ijkToRAS[i]) <= 1e-6 * Math.max(1, Math.abs(v)));

/** A volume of a scan's working copy as its description gives it: its grid, and its images slice for slice. */
export interface CopyVolume { dims: [number, number, number]; ijkToRAS: number[]; uids?: string[]; frameNumbers?: number[] }

/** THE VOLUMES OF THE WORKING COPY OF THE SCAN SERIES `scan` in the database at `folder`, from the copy's descriptions
 *  (its group's `frames`, each volume's Albula record); none when it has no copy or the copy cannot be read. */
export async function copyVolumes(folder: string, scan: string): Promise<CopyVolume[]> {
  const dir = `${realFolder(folder)}/${copyPath(scan)}`;
  const json = async (p: string) => JSON.parse(await Deno.readTextFile(p)) as Record<string, unknown>;
  let frames: unknown[];
  try {
    const group = await json(`${dir}/zarr.json`);
    frames = ((group.attributes as Record<string, Record<string, unknown>> | undefined)?.albula?.frames as unknown[] | undefined) ?? ["0"];
  } catch {
    return [];
  }
  const out: CopyVolume[] = [];
  for (const f of frames) {
    try {
      const arr = await json(`${dir}/${String(f)}/zarr.json`);
      const a = (((arr.attributes as Record<string, unknown>)?.duckn as Record<string, unknown>)?.extensions as Record<string, unknown>)?.albula as Record<string, unknown>;
      const vol = a?.volume as { dims?: number[]; ijkToRAS?: number[]; meta?: Record<string, unknown> } | undefined;
      if (!vol?.dims || vol.dims.length !== 3 || vol.ijkToRAS?.length !== 16) return [];
      const u = vol.meta?.sopInstanceUIDs, fn = vol.meta?.frameNumbers;
      out.push({ dims: vol.dims as [number, number, number], ijkToRAS: vol.ijkToRAS,
        ...(Array.isArray(u) && u.every((x) => typeof x === "string") ? { uids: u as string[] } : {}),
        ...(Array.isArray(fn) ? { frameNumbers: fn as number[] } : {}) });
    } catch {
      return [];
    }
  }
  return out;
}

/** THE IMAGES OF A VOLUME, AS ONE CHECKSUM: its images' SOP Instance UIDs slice for slice, with each one's frame number
 *  for a multi-frame file. A segmentation's working copy keeps it for the volume it lies on (label-copy.ts), so a volume
 *  renumbered or regrouped since (a series' copy made again by a later converter) is known (the critic of 2026-12-13,
 *  morning fixes, finding 8: the volume a copy records was used by nothing). */
export async function volumeImagesDigest(v: CopyVolume): Promise<string> {
  const lines = (v.uids ?? []).map((u, k) => (v.frameNumbers ? `${u}\t${v.frameNumbers[k]}` : u));
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lines.join("\n"))));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The answers of slicesOfCopy kept, by the copy's header file as it is on disk and the volume and grid asked (the newest
 *  KEPT_ANSWERS; a few numbers a slice each). */
const answers = new Map<string, number[][] | undefined>();
const KEPT_ANSWERS = 64;

/** How many decimals a DICOM decimal string keeps ("-120.53" keeps 2). */
const decimalsOf = (x: string) => { const m = /\.(\d+)/.exec(x.trim().replace(/[eE].*$/, "")); return m ? m[1].length : 0; };
/** WHAT A SERIES' ROUNDING CAN HAVE MOVED ONE NUMBER: half its last decimal, the precision its files are written with (the
 *  most decimals any of them keeps: a writer that keeps two writes 2.5 as "2.5" and 4.6666 as "4.67"). Nothing when they
 *  keep one decimal or none: such numbers are taken as written (positions 2.5 mm apart, an orientation of 1, 0 and 0). */
const roundingOf = (decimals: number) => decimals >= 2 ? 0.5 * 10 ** -decimals : 0;

/** WHERE THE FILES OF THE SCAN SERIES `scan` PUT THE SLICES OF `grid`, in the database at `folder`: each slice's Image
 *  Position (LPS), slice for slice; undefined when its copy has no volume on that grid, no header file, a slice whose
 *  position is not read, or slices that lie where the grid says (within the reading's own thousandth of a voxel and what
 *  the files' decimals can say). `volume`: which volume of the copy, when the asker knows it (volumes of one series can
 *  share a grid); else the first on that grid. */
export async function slicesOfCopy(folder: string, scan: string, grid: Grid, volume?: number): Promise<number[][] | undefined> {
  const dir = `${realFolder(folder)}/${copyPath(scan)}`;
  const vols = await copyVolumes(folder, scan);
  const on = (v: CopyVolume | undefined) => !!v && sameGrid(v, grid);
  const at = volume !== undefined ? (on(vols[volume]) ? volume : -1) : vols.findIndex(on);
  const vol = vols[at];
  if (!vol || vol.frameNumbers) return undefined;
  const uids = vol.uids?.length === grid.dims[2] ? vol.uids : undefined;
  if (!uids) return undefined;
  const st = await Deno.stat(`${dir}/${HEADERS_FILE}`).catch(() => undefined);
  if (!st) { console.error(`scan ${scan}: its working copy has no header file, so where its files put its slices is not known; a segmentation on it is judged against its straightened grid`); return undefined; }
  const key = `${dir}\u0000${st.size}\u0000${st.mtime?.getTime()}\u0000${at}\u0000${JSON.stringify(grid)}`;
  if (answers.has(key)) {
    const a = answers.get(key);
    answers.delete(key);
    answers.set(key, a);
    return a;
  }
  const a = await slicesNow(dir, scan, uids, grid);
  answers.set(key, a);
  if (answers.size > KEPT_ANSWERS) answers.delete(answers.keys().next().value!);
  return a;
}

async function slicesNow(dir: string, scan: string, uids: string[], grid: Grid): Promise<number[][] | undefined> {
  let packed: Uint8Array;
  try { packed = await Deno.readFile(`${dir}/${HEADERS_FILE}`); } catch { return undefined; }
  const wanted = new Set(uids);
  const pos = new Map<string, number[]>();
  let ippDecimals = 0, iopDecimals = 0;
  try {
    const h = readHeaderFile(packed);
    for (const e of h.index.files) {
      if (!e.kept || !e.sop || !wanted.has(e.sop)) continue;
      const b = h.part(e.kept);
      const head = readDicomHead(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
      const ipp = head.get("00200032")?.split("\\") ?? [], iop = head.get("00200037")?.split("\\") ?? [];
      const p = ipp.map(Number);
      if (p.length !== 3 || !p.every(Number.isFinite)) continue;
      pos.set(e.sop, p);
      ippDecimals = Math.max(ippDecimals, ...ipp.map(decimalsOf));
      iopDecimals = Math.max(iopDecimals, ...iop.map(decimalsOf));
    }
  } catch (e) {
    console.error(`scan ${scan}: its working copy's header file could not be read (${(e as Error).message}); a segmentation on it is judged against its straightened grid`);
    return undefined;
  }
  const slices = uids.map((u) => pos.get(u));
  if (slices.some((p) => !p)) return undefined;
  // Where the grid says each slice lies (its first pixel, LPS), and the grid's axes, to measure a difference in voxels.
  const M = grid.ijkToRAS;
  const there = (k: number) => [-(M[2] * k + M[3]), -(M[6] * k + M[7]), M[10] * k + M[11]];
  const axes = [0, 1, 2].map((c) => [-M[c], -M[4 + c], M[8 + c]]); // each in LPS
  const inv = invert3(axes);
  if (!inv) return undefined;
  const first = slices[0]!, ipp = roundingOf(ippDecimals), iop = roundingOf(iopDecimals);
  const off = slices.some((s, k) => {
    const q = there(k), d = [s![0] - q[0], s![1] - q[1], s![2] - q[2]];
    // What the files' decimals can say: half the last decimal kept, for each of the three numbers of this slice's position
    // and of the first's (the grid starts there); and each of the orientation's six, over the distance from the first slice.
    const far = Math.hypot(s![0] - first[0], s![1] - first[1], s![2] - first[2]);
    const rounding = 2 * 3 * ipp + far * 6 * iop;
    return [0, 1, 2].some((c) => {
      const vox = inv[c][0] * d[0] + inv[c][1] * d[1] + inv[c][2] * d[2];
      return Math.abs(vox) > 1e-3 + rounding / Math.hypot(...axes[c]);
    });
  });
  return off ? slices as number[][] : undefined;
}

/** The inverse of the 3 x 3 whose columns are `cols` (rows of the answer: one voxel coordinate each); none when flat. */
function invert3(cols: number[][]): number[][] | undefined {
  const [a, b, c] = cols;
  const r0 = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
  const r1 = [c[1] * a[2] - c[2] * a[1], c[2] * a[0] - c[0] * a[2], c[0] * a[1] - c[1] * a[0]];
  const r2 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const det = a[0] * r0[0] + a[1] * r0[1] + a[2] * r0[2];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return undefined;
  return [r0, r1, r2].map((r) => r.map((x) => x / det));
}

/** WHERE THE SCAN'S FILES PUT THE SLICES OF `grid`, for the segmentation `segmentation` read onto it: from the copy of the
 *  scan named (`scan`, and its `volume`, when the asker knows them), else of a scan the record says it was made from. */
export async function scanSlices(folder: string, segmentation: string, grid: Grid, scan?: string, volume?: number): Promise<number[][] | undefined> {
  for (const s of [...new Set([...(scan ? [scan] : []), ...madeFrom(realFolder(folder), segmentation)])]) {
    const found = await slicesOfCopy(folder, s, grid, s === scan ? volume : undefined);
    if (found) return found;
  }
  return undefined;
}
