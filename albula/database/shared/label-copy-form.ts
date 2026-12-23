// THE FORM OF A SEGMENTATION'S WORKING COPY, SHARED BY ITS WRITER AND ITS TWO READERS (Albula version 2, 2026-11-24;
// LABELS-COPY-PLAN.md, step 2): the Databases module's server half writes and reads label copies (server/label-copy.ts,
// which says what the form is and why), its page half reads them (page/label-copy-read.ts). What a record must hold, and
// whether a list of pieces is the one written, is judged here once, for both. THE DATABASES MODULE'S, NOT THE CORE'S
// (the step's critic, finding 10: it held a segmentation's structures and codes, and CORE-IN-OUT.md keeps everything
// medical out of the core): the core lends only its helper threads (core/unpack.ts), which unpack any copy's pieces.
// Plain code: no page, no Deno.

/** The label copy's current form. Moves by hand, with the reason, when what is written can change. */
export const LABEL_COPY = 1;
export const LABEL_COPIES: Record<number, { since: string; why: string }> = {
  1: { since: "2026-11-24", why: "The first: one array a label map, pieces of 64 x 128 x 128 (k, j, i), zstd level 3, empty pieces left out; the grid, the structures, the notes, the file's stamp and checksum and the reader's name in the group's record; each label map's number of pieces and the checksum of their list." },
};
export const LABEL_CODE = `albula-labels-${LABEL_COPY}`;

/** A piece's size in voxels: k, j, i, as the scans' copies. */
export const LABEL_PIECE: readonly [number, number, number] = [64, 128, 128];

/** A grid: the size in voxels and where each voxel is (4x4, row by row), as the core holds a scan's. */
export interface LabelGrid { dims: [number, number, number]; ijkToRAS: number[] }

/** What the file says of one structure (the server half's FileStructure, the same shape). */
export interface LabelStructure { value: number; label: string; codes: Record<string, { scheme: string; value: string; meaning?: string }>; color: number[]; empty: boolean; networkName?: string }

/** The group's record (`zarr.json`, `attributes.albula`). */
export interface LabelRecord {
  kind: "labels";
  code: string;
  seriesInstanceUID: string;
  scanSeries?: string;
  scanVolume?: number;
  /** The images of that volume when the copy was made (volumeImagesDigest, database/server/scan-slices.ts): a volume of
   *  the scan renumbered or regrouped since is known (the critic of 2026-12-13, morning fixes, finding 8). */
  scanImages?: string;
  reader: string;
  source: { files: number; bytes: number; mtimeMs: number; digest: string; sha256: string };
  grid: LabelGrid;
  /** Each label map: its array's name, how many pieces it keeps, and the checksum of their list. */
  layers: { name: string; pieces: number; digest: string }[];
  structures: LabelStructure[];
  notes: string[];
  from: { algorithmName?: string; referencedSeriesUID?: string; writtenBy?: string; sopClassUID?: string; sopInstanceUID?: string };
  writtenAt: string;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha256Hex = async (b: Uint8Array) => hex(await crypto.subtle.digest("SHA-256", b as BufferSource));
/** A piece's name, as the scans' copies name theirs. */
export const pieceName = async (raw: Uint8Array) => `sha256-${await sha256Hex(raw)}`;
/** The checksum of a label map's list of pieces. */
export const listDigest = (hashes: Record<string, string>) => sha256Hex(new TextEncoder().encode(Object.keys(hashes).sort().map((k) => `${k} ${hashes[k]}`).join("\n")));

/** Is this a grid a scan can have? (The Databases module's isGrid, the same test.) */
export function isLabelGrid(g: unknown): g is LabelGrid {
  const x = g as LabelGrid | undefined;
  return !!x && Array.isArray(x.dims) && x.dims.length === 3 && x.dims.every((n) => Number.isInteger(n) && n > 0 && n <= 4096) &&
    Array.isArray(x.ijkToRAS) && x.ijkToRAS.length === 16 && x.ijkToRAS.every((n) => typeof n === "number" && Number.isFinite(n));
}

/** The pieces of a grid: how many along k, j and i. */
export function piecesOf(dims: readonly [number, number, number]): [number, number, number] {
  return [Math.ceil(dims[2] / LABEL_PIECE[0]), Math.ceil(dims[1] / LABEL_PIECE[1]), Math.ceil(dims[0] / LABEL_PIECE[2])];
}

/** Is this a structure as a reading gives one? */
function isStructure(x: unknown): x is LabelStructure {
  const s = x as LabelStructure | undefined;
  return !!s && Number.isInteger(s.value) && s.value >= 0 && s.value <= 255 && typeof s.label === "string" && !!s.codes && typeof s.codes === "object" &&
    Array.isArray(s.color) && s.color.length === 3 && s.color.every((c) => typeof c === "number" && Number.isFinite(c)) && typeof s.empty === "boolean" &&
    (s.networkName === undefined || typeof s.networkName === "string");
}

/** Where the file says it came from: the five facts a reading gives, each only when the record holds it as text (a record
 *  cannot put anything else into an answer through them: finding 11). */
export function fromOf(g: LabelRecord): LabelRecord["from"] {
  const out: LabelRecord["from"] = {};
  for (const k of ["algorithmName", "referencedSeriesUID", "writtenBy", "sopClassUID", "sopInstanceUID"] as const) if (typeof g.from[k] === "string") out[k] = g.from[k];
  return out;
}

/** THE GROUP'S RECORD FROM ITS TEXT, checked whole, so nothing after it meets a record with a part missing: `damaged`
 *  says what is wrong, in words. */
export function readLabelRecord(text: string): { record: LabelRecord } | { damaged: string } {
  let g: LabelRecord | undefined;
  try { g = JSON.parse(text)?.attributes?.albula as LabelRecord | undefined; } catch { return { damaged: "its record cannot be read" }; }
  const str = (x: unknown) => typeof x === "string" && x !== "";
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  if (!g || g.kind !== "labels") return { damaged: "its record is not a label copy's" };
  const ok = str(g.code) && str(g.seriesInstanceUID) && str(g.reader) && isLabelGrid(g.grid) &&
    !!g.source && num(g.source.files) && num(g.source.bytes) && num(g.source.mtimeMs) && str(g.source.digest) && str(g.source.sha256) &&
    Array.isArray(g.layers) && g.layers.length > 0 && g.layers.every((l, i) => l && l.name === String(i) && Number.isInteger(l.pieces) && l.pieces >= 0 && str(l.digest)) &&
    Array.isArray(g.structures) && g.structures.every(isStructure) && Array.isArray(g.notes) && g.notes.every((x) => typeof x === "string") &&
    !!g.from && typeof g.from === "object" && !Array.isArray(g.from) && Object.values(g.from).every((x) => typeof x === "string");
  return ok ? { record: g } : { damaged: "its record is not complete" };
}

/** A LABEL MAP'S LIST OF PIECES, from its array's record's text, checked against the group's: the array a label map of
 *  the copy's grid, every key in the grid and every name a checksum's, their number and the list's checksum the ones the
 *  copy was written with. Why not, in words. */
export async function readLabelPieces(text: string, g: LabelRecord, l: LabelRecord["layers"][number]): Promise<{ hashes: Record<string, string> } | { damaged: string }> {
  const [nx, ny, nz] = g.grid.dims, [gk, gj, gi] = piecesOf(g.grid.dims);
  let a: Record<string, unknown>;
  try { a = JSON.parse(text); } catch { return { damaged: `the record of its label map ${l.name} cannot be read` }; }
  const z = (a?.attributes as { albula?: { zarr?: { chunks?: number[]; chunkHashes?: Record<string, string> } } } | undefined)?.albula?.zarr;
  if (!z?.chunkHashes || typeof z.chunkHashes !== "object" || a.data_type !== "uint8" || JSON.stringify(a.shape) !== JSON.stringify([nz, ny, nx]) || JSON.stringify(z.chunks) !== JSON.stringify([...LABEL_PIECE])) {
    return { damaged: `the record of its label map ${l.name} is not a label map of this copy's grid` };
  }
  const keys = Object.keys(z.chunkHashes);
  for (const key of keys) {
    const [kk, jj, ii] = key.split(".").map(Number);
    if (!/^\d+\.\d+\.\d+$/.test(key) || kk >= gk || jj >= gj || ii >= gi || !/^sha256-[0-9a-f]{64}$/.test(String(z.chunkHashes[key]))) return { damaged: `piece ${key} of its label map ${l.name} is not one of its grid` };
  }
  if (keys.length !== l.pieces || await listDigest(z.chunkHashes) !== l.digest) return { damaged: `the list of pieces of its label map ${l.name} is not the one the copy was written with` };
  return { hashes: z.chunkHashes };
}

/** A piece put in its place in a label map (x fastest, then y, then z): the part of it inside the grid. */
export function placeLabelPiece(map: Uint8Array, dims: readonly [number, number, number], key: string, raw: Uint8Array): void {
  const [nx, ny, nz] = dims, [ck, cj, ci] = LABEL_PIECE;
  const [kk, jj, ii] = key.split(".").map(Number);
  const k0 = kk * ck, j0 = jj * cj, i0 = ii * ci, w = Math.min(nx, i0 + ci) - i0;
  for (let k = k0; k < Math.min(nz, k0 + ck); k++) for (let j = j0; j < Math.min(ny, j0 + cj); j++) {
    const from = ci * ((j - j0) + cj * (k - k0));
    map.set(raw.subarray(from, from + w), i0 + nx * (j + ny * k));
  }
}

/** THE SAME GRID, IN VOXELS (Ron's rule: work in voxels): the same size, and no voxel of the grid more than a hundredth
 *  of a voxel from where the other puts it, the first voxel's place and each axis's step over the whole axis counted
 *  together, each measured in `a`'s own voxel along that axis (the smallest for the first voxel's place). */
export function sameGrid(a: LabelGrid, b: LabelGrid, voxels = 0.01): boolean {
  if (a.dims.some((d, i) => d !== b.dims[i])) return false;
  const step = [0, 1, 2].map((c) => Math.hypot(a.ijkToRAS[c], a.ijkToRAS[4 + c], a.ijkToRAS[8 + c]));
  if (step.some((v) => !(v > 0))) return false;
  let off = Math.hypot(a.ijkToRAS[3] - b.ijkToRAS[3], a.ijkToRAS[7] - b.ijkToRAS[7], a.ijkToRAS[11] - b.ijkToRAS[11]) / Math.min(...step);
  for (let c = 0; c < 3; c++) {
    off += Math.hypot(a.ijkToRAS[c] - b.ijkToRAS[c], a.ijkToRAS[4 + c] - b.ijkToRAS[4 + c], a.ijkToRAS[8 + c] - b.ijkToRAS[8 + c]) * Math.max(1, a.dims[c] - 1) / step[c];
  }
  return off <= voxels;
}
