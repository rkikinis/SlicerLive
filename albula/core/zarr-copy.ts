// Reads one volume of a series' Zarr working copy: its description and its pieces, nothing else. Runs in the page
// (an http: address from the new app's server) and in Deno's tests (a file: address).
//
// A copy is Zarr version 3: a group (`zarr.json`) naming its volumes ("frames"), and per volume an array
// (`<frame>/zarr.json`) whose pieces are `<frame>/c/<k>/<j>/<i>`, each one zstd frame. The array's description carries
// Albula's own record (`attributes.duckn.extensions.albula`): the volume (name, dims, ijkToRAS, dtype), its display
// (window, level) and each piece's sha256. The record must list every piece of the grid, each once (a copy that lists
// fewer would leave voxels at zero); every piece is unpacked and checked against its sha256 before it is used; a piece
// that does not match ends the read with an error, never with wrong voxels.
// THE STARTING WINDOW (made true 2026-12-12, CORE-DESIGN-PLAN.md, seventh draft, piece C2; the slim-core review, finding 7:
// this said it never picked a window for one kind of scan): the DICOM files' first window when they give one, else the
// copy's own record, else the voxels' full range; EXCEPT a projection picture (one slice of a volume of its own, a
// localizer, seen from the front or the side: a scout), whose files' window washes it out or is missing: that one starts
// with the window its own histogram gives, fitted to the reference scout Ron chose (picture-window.ts; Ron, 2026-12-11).
// Display only. Where this rule belongs (the database module, Window / Level, or here) is a question for Ron (the plan's
// Q3); until he answers it stays here.
//
// What this does NOT do (the database's work, step 2): check the copy against the series' DICOM files or the code that
// made it. This and its helper threads (unpack-worker.ts) are the places in albula/ that fetch a copy's data
// (albula/names.test.ts checks it).

// @ts-types="../vendor/zstddec/zstddec.d.mts"
import { ZSTDDecoder } from "../vendor/zstddec/zstddec.mjs";
import type { Unpacker } from "./unpack.ts";
import { pictureWindow, WASHED_OUT, washedOut } from "./picture-window.ts";
import { facing } from "./plane.ts";

type Voxels = Int16Array | Uint16Array | Uint8Array | Int8Array | Float32Array | Int32Array | Uint32Array;
type VoxelCtor = { new (b: ArrayBufferLike): Voxels; BYTES_PER_ELEMENT: number };

const TYPES: Record<string, { ctor: VoxelCtor; zarr: string }> = {
  "<i2": { ctor: Int16Array, zarr: "int16" },
  "<u2": { ctor: Uint16Array, zarr: "uint16" },
  "|u1": { ctor: Uint8Array, zarr: "uint8" },
  "|i1": { ctor: Int8Array, zarr: "int8" },
  "<f4": { ctor: Float32Array, zarr: "float32" },
  "<i4": { ctor: Int32Array, zarr: "int32" },
  "<u4": { ctor: Uint32Array, zarr: "uint32" },
};

/** WHEN A VOLUME IS, AS THE SCANNER SAID IT (step 7 piece 1; STEP-7.md, "What the core adds"): the working copy keeps it
 *  per volume as the database's converter read it from the DICOM headers (database/server/convert.ts, version 1's
 *  FrameTiming): its place and count in the series, its label, and when known the heart rate, the delay after the R-wave
 *  and the clock time. Plain numbers and words, no meaning here; the Sequences module makes the series' information
 *  from them. */
export interface CopyTiming {
  index: number;
  count: number;
  label: string;
  bpm?: number;
  delayMs?: number;
  timeSec?: number;
  /** A part of a series (stage 1 of the single copy, TRACKING-LIST 58; the converter's reader, logic/readers/
   *  dicom-series.ts partsOf; Ron, 2026-12-10, 11:43): "acquisition", one pass of several, its own volume; "localizer", a
   *  single image apart from the stack, or the localizer images of one orientation (converters 3 and 4), its own volume; "frame", one image of a series in time within the series, named
   *  by `group`. Absent for the frames of a series in time as before. */
  kind?: "acquisition" | "localizer" | "frame";
  group?: string;
}

/** Is this volume one of its own (a pass, a localizer), not a frame of a series in time? */
export function ownVolume(t: { kind?: string } | undefined): boolean {
  return t?.kind === "acquisition" || t?.kind === "localizer";
}
/** Is this volume, of a series of several, a frame of a series in time (as before stage 1, or a bolus frame)? */
export function frameInTime(s: { volumes: number; timing?: { kind?: string } }): boolean {
  return s.volumes > 1 && !ownVolume(s.timing);
}

/** The timing as the copy holds it, if it is one (a copy written before timing was kept, or a scene file's scan whose home
 *  copy did not match, has none). */
function timingOf(t: unknown): CopyTiming | undefined {
  const x = t as Partial<CopyTiming> | undefined;
  if (!x || typeof x !== "object" || typeof x.index !== "number" || typeof x.count !== "number") return undefined;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : undefined;
  const bpm = num(x.bpm), delayMs = num(x.delayMs), timeSec = num(x.timeSec);
  return { index: x.index, count: x.count, label: typeof x.label === "string" ? x.label : "",
    ...(x.kind === "acquisition" || x.kind === "localizer" || x.kind === "frame" ? { kind: x.kind } : {}),
    ...(x.kind === "frame" && typeof x.group === "string" ? { group: x.group } : {}),
    ...(bpm !== undefined ? { bpm } : {}), ...(delayMs !== undefined ? { delayMs } : {}), ...(timeSec !== undefined ? { timeSec } : {}) };
}

export interface CopyVolume {
  name: string;
  /** Which volume of the series (its index in the copy's frames) and its label. */
  frame: number;
  label: string;
  dims: [number, number, number];
  ijkToRAS: number[];
  dtype: string;
  voxels: Voxels;
  display: { window: number; level: number };
  /** The lowest and highest voxel value (step 4: what a window and level drag is scaled by), gathered while placing. */
  range: [number, number];
  /** How the read went: pieces, packed bytes, milliseconds. */
  stats: { pieces: number; packedBytes: number; ms: number };
  /** The reader found the slices unevenly spaced (a gap or an overlap): the worst slice and how far off a regular grid,
   *  in mm. The volume is on a regular grid anyway, so this is said to the person (step 3a, today's notice). */
  irregularSpacing?: { worstMm: number; atSlice: number };
  /** When it is, as the copy keeps it (above); nothing when the copy keeps none. */
  timing?: CopyTiming;
  /** WHAT THE COPY KEEPS OF THE FILES' HEADER (2026-12-16; for the module that reads a scan's units from it, PET-CT-PLAN.md
   *  piece 1): the attributes its slices share, by keyword, and each slice's own record as the copy holds it (its
   *  `metadata`, by format), in the order of its slices; nothing when the copy keeps none. Read from the description already
   *  read; the core does not look inside. */
  kept?: { tags: Record<string, unknown>; slices: Record<string, unknown>[] };
}

interface AlbulaArray {
  volume: { name: string; dims: [number, number, number]; ijkToRAS: number[]; dtype: string; meta?: { irregularSpacing?: { worstMm: number; atSlice: number } } };
  display?: { window: number; level: number };
  frame?: { label?: string; timing?: CopyTiming };
  zarr: { shape: [number, number, number]; chunks: [number, number, number]; dtype: string; chunkHashes: Record<string, string> };
}

let decoder: ZSTDDecoder | undefined;
async function zstd(): Promise<ZSTDDecoder> {
  if (!decoder) {
    const d = new ZSTDDecoder();
    await d.init();
    decoder = d;
  }
  return decoder;
}

async function json(url: URL): Promise<Record<string, unknown>> {
  const r = await fetch(url);
  // Named from copies/ on: the address before it is this start's door (core/server/door.ts doorOf), never put in a message.
  if (!r.ok) throw new Error(`The copy's description ${url.pathname.replace(/^.*?\/copies\//, "copies/")} could not be read (${r.status}).`);
  return await r.json();
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** ONE PIECE OF A COPY FETCHED, UNPACKED AND CHECKED AGAINST ITS NAME ON THIS THREAD: what a helper thread does
 *  (unpack-worker.ts), for a reader of copies that has no helpers or whose helpers stopped (the Databases module's reader
 *  of segmentations' copies, 2026-11-24: a module's page half may not use the unpacking library itself). The same refusals
 *  in the same words. */
export const unpackHere: Unpacker = async (url, rawSize, hash) => {
  const r = await fetch(url);
  const where = url.pathname.split("/c/").pop();
  if (!r.ok) throw new Error(`A piece of the copy (${where}) could not be read (${r.status}).`);
  const packed = new Uint8Array(await r.arrayBuffer());
  const raw = (await zstd()).decode(packed, rawSize);
  if (raw.byteLength !== rawSize) throw new Error(`A piece of the copy unpacked to ${raw.byteLength} bytes, not ${rawSize}.`);
  if ("sha256-" + hex(await crypto.subtle.digest("SHA-256", raw as Uint8Array<ArrayBuffer>)) !== hash) throw new Error(`A piece of the copy (${where}) is not the piece its name says (damaged or replaced).`);
  return { raw, packed: packed.byteLength };
};

/** The volumes a copy holds, by label (a series of one volume: one, its label often empty). Step 3a: every volume of a
 *  series opens, not only the first. */
export async function copyVolumes(copy: URL): Promise<string[]> {
  const group = await json(new URL("zarr.json", copy));
  const albula = (group.attributes as Record<string, Record<string, unknown>> | undefined)?.albula;
  const frames = (albula?.frames ?? []) as string[];
  const labels = (albula?.labels ?? []) as string[];
  return frames.map((_, i) => labels[i] ?? "");
}

/** One volume's description, read and checked against itself before a byte of it is read (shared by the readers). */
async function describeVolume(copy: URL, frame: number) {
  const group = await json(new URL("zarr.json", copy));
  const frames = ((group.attributes as Record<string, Record<string, unknown>> | undefined)?.albula?.frames ?? []) as string[];
  const labels = ((group.attributes as Record<string, Record<string, unknown>> | undefined)?.albula?.labels ?? []) as string[];
  if (!frames[frame]) throw new Error(`The copy has no volume ${frame} (it has ${frames.length}).`);
  const base = new URL(`${frames[frame]}/`, copy);
  const arr = await json(new URL("zarr.json", base));
  const a = ((arr.attributes as Record<string, Record<string, Record<string, unknown>>>)?.duckn?.extensions?.albula) as
    unknown as AlbulaArray | undefined;
  // THE WINDOW THE DICOM FILES CARRY, as the copy keeps their tags (Ron, 2026-12-11, "yes, use the DICOM window"; Slicer's
  // DICOM scalar volume plugin sets the first Window Center and Width of the files): preferred to Albula's own.
  const tags = (arr.attributes as Record<string, Record<string, Record<string, Record<string, unknown>>>>)?.duckn?.extensions?.dicom?.tags as Record<string, unknown> | undefined;
  const fileWindow = dicomWindow(tags);
  if (!a?.volume || !a.zarr?.chunkHashes) throw new Error("The copy's description has no Albula record of the volume.");
  const t = TYPES[a.zarr.dtype];
  if (!t) throw new Error(`The copy holds ${a.zarr.dtype}, which this reader does not read.`);
  const shape = arr.shape as number[];
  const codecs = (arr.codecs as { name: string; configuration?: { endian?: string } }[]).map((c) => c.name).join(",");
  const [nx, ny, nz] = a.volume.dims;
  const problems = [
    JSON.stringify(shape) !== JSON.stringify(a.zarr.shape) && "the array's shape is not Albula's record",
    JSON.stringify([nz, ny, nx]) !== JSON.stringify(a.zarr.shape) && "the volume's size is not the array's shape",
    arr.data_type !== t.zarr && "the array's type is not Albula's record",
    a.volume.dtype !== a.zarr.dtype && "the volume's type is not the array's",
    codecs !== "bytes,zstd" && `the pieces are packed as ${codecs}, not zstd`,
    (arr.codecs as { configuration?: { endian?: string } }[])[0]?.configuration?.endian !== "little" && "the bytes are not little-endian",
  ].filter(Boolean);
  if (problems.length) throw new Error(`The copy's description disagrees with itself: ${problems.join("; ")}.`);
  // Each slice's own record, as the copy keeps it along its slices' axis (the first: k), when it has one per slice.
  const axis = ((arr.attributes as Record<string, Record<string, unknown>>)?.duckn?.axes as { samples?: { metadata?: Record<string, unknown> }[] }[] | undefined)?.[0];
  const slices = axis?.samples?.length === nz ? axis.samples.map((x) => x.metadata ?? {}) : [];
  const kept = tags ? { tags, slices } : undefined;
  return { a, base, t, labels, dims: [nx, ny, nz] as [number, number, number], fileWindow, kept };
}

/** What a volume is (name, label, size, place, type), from its description alone: what a file's header needs before its
 *  voxels (the server's Save as…). */
export async function copyVolumeInfo(copy: URL, frame: number): Promise<{ name: string; label: string; dims: [number, number, number]; ijkToRAS: number[]; dtype: string }> {
  const { a, labels, dims } = await describeVolume(copy, frame);
  return { name: a.volume.name, label: labels[frame] ?? a.frame?.label ?? "", dims, ijkToRAS: [...a.volume.ijkToRAS], dtype: a.volume.dtype };
}

/**
 * READS A VOLUME SLAB BY SLAB, for the server's Save as… (2026-11-15, Ron approving mockups/save-rename-2026-11-15.html:
 * written on the server, never holding a whole scan): one row of pieces along z at a time, each piece unpacked and
 * checked against its sha256 as readCopyVolume does, handed to `slab` in order (x fastest, then y, then z, the order a
 * file holds them) and let go before the next. Memory: the slab being handed on (on the 836 MB CT, 768 x 768 x the pieces' depth). Returns the
 * volume's description (name, dims, ijkToRAS, dtype).
 */
export async function readCopySlabs(copy: URL, frame: number, slab: (voxels: Voxels, z0: number) => Promise<void>): Promise<{ name: string; label: string; dims: [number, number, number]; ijkToRAS: number[]; dtype: string }> {
  const { a, base, t, labels, dims: [nx, ny, nz] } = await describeVolume(copy, frame);
  const [cz, cy, cx] = a.zarr.chunks;
  const grid = [Math.ceil(nz / cz), Math.ceil(ny / cy), Math.ceil(nx / cx)];
  const rawSize = cz * cy * cx * t.ctor.BYTES_PER_ELEMENT;
  // The pieces listed must be exactly the grid, as readCopyVolume requires.
  if (Object.keys(a.zarr.chunkHashes).length !== grid[0] * grid[1] * grid[2]) {
    throw new Error(`The copy's record does not list its pieces as the grid has them (${grid.join(" x ")}).`);
  }
  const zd = await zstd();
  for (let kk = 0; kk < grid[0]; kk++) {
    const depth = Math.min(cz, nz - kk * cz);
    const voxels = new t.ctor(new ArrayBuffer(nx * ny * depth * t.ctor.BYTES_PER_ELEMENT));
    for (let jj = 0; jj < grid[1]; jj++) {
      for (let ii = 0; ii < grid[2]; ii++) {
        const hash = a.zarr.chunkHashes[`${kk}.${jj}.${ii}`];
        if (!hash) throw new Error(`The copy's record does not list the piece ${kk}/${jj}/${ii}.`);
        const r = await fetch(new URL(`c/${kk}/${jj}/${ii}`, base));
        if (!r.ok) throw new Error(`A piece of the copy (${kk}/${jj}/${ii}) could not be read (${r.status}).`);
        const raw = zd.decode(new Uint8Array(await r.arrayBuffer()), rawSize);
        if (raw.byteLength !== rawSize) throw new Error(`A piece of the copy unpacked to ${raw.byteLength} bytes, not ${rawSize}.`);
        const got = "sha256-" + hex(await crypto.subtle.digest("SHA-256", raw as Uint8Array<ArrayBuffer>));
        if (got !== hash) throw new Error(`A piece of the copy (${kk}/${jj}/${ii}) is not the piece its name says (damaged or replaced).`);
        place(voxels, new t.ctor(raw.buffer as ArrayBuffer), [nx, ny, depth], [cx, cy, cz], [ii * cx, jj * cy, 0]);
      }
    }
    await slab(voxels, kk * cz);
  }
  return { name: a.volume.name, label: labels[frame] ?? a.frame?.label ?? "", dims: [nx, ny, nz], ijkToRAS: [...a.volume.ijkToRAS], dtype: a.volume.dtype };
}

/** Reads volume `frame` of the copy at `copy` (the address of the series' `.zarr` folder, ending in "/"). */
/** `buffer`, if given, may hand the reader memory to fill (a spare of exactly the bytes asked, kept by the core for
 *  reuse); every voxel is written, since the pieces must cover the whole grid. */
/** `unpack`: helper threads that fetch, unpack and check each piece (unpack.ts); without it, all is done on this thread. */
/** `buffer`: a spare of that size to reuse (shared or not, as asked), if there is one. With helper threads and the page
 *  isolated from other sites (core/server/answers.ts ISOLATED), the volume is in memory the helpers share, and each helper puts its pieces in
 *  place itself (2026-11-14: 0.55-0.64 s of the 836 MB CT on the page's own thread before). */
export async function readCopyVolume(copy: URL, frame = 0, lanes = 8, buffer?: (bytes: number, shared: boolean) => ArrayBufferLike | undefined, unpack?: Unpacker): Promise<CopyVolume> {
  const t0 = performance.now();
  const { a, base, t, labels, dims: [nx, ny, nz], fileWindow, kept } = await describeVolume(copy, frame);
  const need = nx * ny * nz * t.ctor.BYTES_PER_ELEMENT;
  const shared = !!unpack && (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true && typeof SharedArrayBuffer === "function";
  const voxels = new t.ctor(buffer?.(need, shared) ?? (shared ? new SharedArrayBuffer(need) : new ArrayBuffer(need)));
  const [cz, cy, cx] = a.zarr.chunks;
  const rawSize = cz * cy * cx * t.ctor.BYTES_PER_ELEMENT;
  // The pieces listed must be exactly the grid: ceil(shape / chunks) in each direction, each once.
  const grid = [Math.ceil(nz / cz), Math.ceil(ny / cy), Math.ceil(nx / cx)];
  const want = new Set<string>();
  for (let k = 0; k < grid[0]; k++) for (let j = 0; j < grid[1]; j++) for (let i = 0; i < grid[2]; i++) want.add(`${k}.${j}.${i}`);
  const listed = Object.keys(a.zarr.chunkHashes);
  const missing = [...want].filter((k) => !(k in a.zarr.chunkHashes));
  const extra = listed.filter((k) => !want.has(k));
  if (missing.length || extra.length) {
    throw new Error(`The copy's record does not list its pieces as the grid has them (${grid.join(" x ")}): ` +
      `${missing.length} missing, ${extra.length} not in the grid.`);
  }
  const jobs = Object.entries(a.zarr.chunkHashes).map(([key, hash]) => ({ at: key.split(".").map(Number), hash }));
  let zd = unpack ? undefined : await zstd();
  let helpersGone = false;
  let next = 0, packedBytes = 0;
  // THE VALUE RANGE, gathered piece by piece while each is placed (by a helper or here); a piece placed without one
  // (none expected) leaves it to one pass at the end.
  let lo = Infinity, hi = -Infinity, rangeWhole = true;
  // HOW LONG EACH PART TOOK, summed over the pieces (the lanes overlap, so a sum can exceed the whole): read in the
  // browser's performance record as "albula: read the copy" (2026-11-14, tracing version 2's open against the frozen app).
  const spent = { fetch: 0, unpack: 0, check: 0, place: 0, helpers: 0 };

  const lane = async () => {
    // Each lane its own clock (the lanes wait on each other's turns).
    let ts = 0;
    const lap = (k: keyof typeof spent) => { const n = performance.now(); spent[k] += n - ts; ts = n; };
    while (next < jobs.length) {
      const job = jobs[next++];
      const [kk, jj, ii] = job.at;
      let raw: Uint8Array | undefined;
      if (unpack && !helpersGone) {
        ts = performance.now();
        const into = shared ? { buffer: voxels.buffer as SharedArrayBuffer, dtype: a.zarr.dtype, dims: [nx, ny, nz], chunk: [cx, cy, cz], at: [ii * cx, jj * cy, kk * cz] } : undefined;
        try {
          const got = await unpack(new URL(`c/${kk}/${jj}/${ii}`, base), rawSize, job.hash, into);
          packedBytes += got.packed;
          lap("helpers");
          if (!got.raw) { // put in place by the helper
            if (got.lo === undefined || got.hi === undefined) rangeWhole = false;
            else { if (got.lo < lo) lo = got.lo; if (got.hi > hi) hi = got.hi; }
            continue;
          }
          raw = got.raw;
        } catch (e) {
          // HELPERS THAT CANNOT RUN (critic 2026-11-14, finding 2: their program missing, nothing opened): this piece and
          // the rest are done here instead. A piece refused for what it is stays refused.
          if (!/unpacking helper stopped/.test((e as Error).message)) throw e;
          helpersGone = true;
        }
      }
      if (!raw) {
        zd ??= await zstd();
        ts = performance.now();
        const r = await fetch(new URL(`c/${kk}/${jj}/${ii}`, base));
        if (!r.ok) throw new Error(`A piece of the copy (${kk}/${jj}/${ii}) could not be read (${r.status}).`);
        const packed = new Uint8Array(await r.arrayBuffer());
        packedBytes += packed.byteLength;
        lap("fetch");
        raw = zd.decode(packed, rawSize);
        lap("unpack");
        if (raw.byteLength !== rawSize) throw new Error(`A piece of the copy unpacked to ${raw.byteLength} bytes, not ${rawSize}.`);
        ts = performance.now();
        const got = "sha256-" + hex(await crypto.subtle.digest("SHA-256", raw as Uint8Array<ArrayBuffer>));
        lap("check");
        if (got !== job.hash) throw new Error(`A piece of the copy (${kk}/${jj}/${ii}) is not the piece its name says (damaged or replaced).`);
      }
      ts = performance.now();
      const [plo, phi] = place(voxels, new t.ctor(raw.buffer as ArrayBuffer), [nx, ny, nz], [cx, cy, cz], [ii * cx, jj * cy, kk * cz]);
      if (plo < lo) lo = plo;
      if (phi > hi) hi = phi;
      lap("place");
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, lanes) }, lane));
  performance.measure?.("albula: read the copy", { start: t0, end: performance.now(),
    detail: { shared, pieces: jobs.length, packedMB: Math.round(packedBytes / 1e6), bytesMB: Math.round(need / 1e6), dtype: a.zarr.dtype,
      ...Object.fromEntries(Object.entries(spent).map(([k, v]) => [`${k}Ms`, Math.round(v)])) } });

  const range: [number, number] = rangeWhole && Number.isFinite(lo) ? [lo, hi] : rangeOf(voxels);
  const kindNow = timingOf(a.frame?.timing)?.kind;
  // A scout: one slice, a volume of its own, seen from the front or the side (a single axial slice is a scan's slice, and
  // keeps the files' window: the UI critic of 2026-12-11, finding 3).
  const scoutPicture = [nx, ny, nz].some((d) => d === 1) && (kindNow === "localizer" || (kindNow === undefined && labels.length <= 1))
    && facing([nx, ny, nz], a.volume.ijkToRAS) !== "axial";
  // Its own window only where the files' fails: none in the files, or one that washes the picture out.
  const ownWindow = scoutPicture && (!fileWindow || washedOut(voxels as ArrayLike<number>, fileWindow.window, fileWindow.level) > WASHED_OUT)
    ? pictureWindow(voxels as ArrayLike<number>) : undefined;
  return {
    name: a.volume.name, frame, label: labels[frame] ?? a.frame?.label ?? "", dims: [nx, ny, nz],
    ijkToRAS: [...a.volume.ijkToRAS], dtype: a.volume.dtype, voxels,
    ...(a.volume.meta?.irregularSpacing ? { irregularSpacing: { worstMm: Number(a.volume.meta.irregularSpacing.worstMm), atSlice: Number(a.volume.meta.irregularSpacing.atSlice) } } : {}),
    // A SCOUT PICTURE whose files' window washes it out starts with the window its own histogram gives (picture-window.ts;
    // Ron, 2026-12-11): a scanner's scout is in units of its own, and the files' window does not always follow them.
    display: ownWindow ?? fileWindow ?? (a.display && Number.isFinite(a.display.window) && Number.isFinite(a.display.level)
      ? { window: a.display.window, level: a.display.level }
      : fullRange(range)),
    range,
    stats: { pieces: jobs.length, packedBytes, ms: performance.now() - t0 },
    ...(timingOf(a.frame?.timing) ? { timing: timingOf(a.frame?.timing) } : {}),
    ...(kept ? { kept } : {}),
  };
}

/** THE FIRST WINDOW THE DICOM FILES GIVE (Window Center 0028,1050 and Window Width 0028,1051, in the image's own units after
 *  its rescale; several are written "55\\400" or as a list), when the copy keeps one for the whole volume; nothing
 *  otherwise, or for a width not above 0. */
export function dicomWindow(tags: Record<string, unknown> | undefined): { window: number; level: number } | undefined {
  const first = (v: unknown): number => {
    const x = Array.isArray(v) ? v[0] : typeof v === "string" ? v.split("\\")[0] : v;
    const n = typeof x === "string" ? Number(x.trim()) : typeof x === "number" ? x : NaN;
    return Number.isFinite(n) ? n : NaN;
  };
  const level = first(tags?.WindowCenter), window = first(tags?.WindowWidth);
  return Number.isFinite(level) && Number.isFinite(window) && window > 0 ? { window, level } : undefined;
}

/** Copies one piece (full chunk size, padded at the volume's edges) into its place, row by row; gives back the lowest
 *  and highest value placed (the padding left out). */
function place(dst: Voxels, piece: Voxels, dims: number[], chunk: number[], at: number[]): [number, number] {
  const [nx, ny, nz] = dims, [cx, cy, cz] = chunk, [x0, y0, z0] = at;
  const w = Math.min(cx, nx - x0), h = Math.min(cy, ny - y0), d = Math.min(cz, nz - z0);
  let lo = Infinity, hi = -Infinity;
  for (let z = 0; z < d; z++) {
    for (let y = 0; y < h; y++) {
      const src = (z * cy + y) * cx;
      dst.set(piece.subarray(src, src + w) as never, ((z0 + z) * ny + (y0 + y)) * nx + x0);
      for (let i = src; i < src + w; i++) { const v = piece[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    }
  }
  return [lo, hi];
}

/** The lowest and highest voxel value, in one pass (only when the pieces did not give it). */
function rangeOf(v: Voxels): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  return [lo, hi];
}

/** Window and level spanning the voxels' whole range. */
function fullRange([lo, hi]: [number, number]): { window: number; level: number } {
  if (!Number.isFinite(lo)) return { window: 1, level: 0 };
  return { window: Math.max(hi - lo, 1), level: (hi + lo) / 2 };
}
