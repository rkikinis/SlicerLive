// THE IMAGE CHECK: A SECOND PROGRAM'S READING OF THE FILES AGAINST ALBULA'S COPY (stage 1 of the single copy, piece 5;
// ONE-COPY-STAGE-1.md section 3; Ron, 2026-12-05, 14:52: "A, build the image check").
//
// dcm2niix, its maker's ready-made program shipped with Albula (programs.ts; albula/vendor/dcm2niix), reads the series'
// files and writes NIfTI files into a scratch folder that is removed after. Exactly the series' files: their folder when
// it holds nothing else, else copies of them. Then:
//   - each volume of the copy against a volume of dcm2niix's output: the two grids the same (every voxel centre within
//     0.05 voxel, axes in any order and direction; in the slice direction 0.05 voxel plus dcm2niix's measured spacing
//     error, 0.00005 mm per slice from the first, found on the heart CT on 2026-12-05) and every voxel's value the same
//     (dcm2niix's stored numbers with the file's scale applied, compared as 32-bit floats as the trial did). Each dcm2niix
//     volume used once.
//   - the other way: every volume dcm2niix wrote is matched, or named: one of dcm2niix's own extra kinds (a file name
//     with _ROI, _Tilt, _Eq or _ADC), or images Albula records as left out of the copy. Anything else is "differs".
// The answer: agrees / differs (which volumes, the nearest one's share of voxels that differ) / not read by dcm2niix
// (nothing written, an error, "Too many NIFTI images", past the time limit, or no program for this computer). A "not
// read" whose cause may pass (the time limit while the computer is busy, the program refused or not started, nothing
// written, a check that failed) is marked to be tried again: Check makes the copy again for it, three tries in all (the
// critic of stage 1 as a whole, finding 5).
//
// Runs in the converter's own program (convert.ts), after the copy is written and before it is put in place; the
// copy is read back from disk with the core's own reader (core/zarr-copy.ts), as everything that opens it reads it.
// A wrong reading of the files' scale would be on both sides (Albula's reader and dcm2niix both apply it); said in the
// answer's words.

import { readCopyVolume } from "../../core/zarr-copy.ts";
import { DCM2NIIX, DCM2NIIX_VERSION } from "../../programs.ts";

export const IMAGE_CHECK_TIME_LIMIT_MS = 120_000;
const GRID = 0.05;
const SPACING_ERROR_MM_PER_SLICE = 0.00005;
/** dcm2niix's own extra kinds, as it names them: a suffix at the end of the file's name, before ".nii" (a protocol name
 *  holding "_ADC" is not one: the critic of the image check, finding 6). */
const EXTRA_KINDS = /_(ROI\d+|Tilt|Eq|ADC)(_\d+)?\.nii$/;
/** CRC-32 (IEEE), as dcm2niix numbers a series for `-n` (not used by the check since 2026-12-10, evening; kept for the
 *  probes that ask dcm2niix for one series). */
export function crc32(b: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < b.length; i++) { c ^= b[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (~c) >>> 0;
}
/** A folder's file URL on any system (a Windows path with its drive letter and backslashes too: the critic of the image
 *  check, finding 2). */
export function fileUrl(path: string, folder = false): URL {
  let p = path.replace(/\\/g, "/");
  if (/^[A-Za-z]:/.test(p)) p = `/${p}`;
  return new URL(`file://${p.split("/").map((x, i) => (i === 1 && /^[A-Za-z]:$/.test(x) ? x : encodeURIComponent(x))).join("/")}${folder ? "/" : ""}`);
}
/** The longest the comparison may take, past dcm2niix's own limit (the critic of the image check, finding 3: 488
 *  volumes that each differ took 71 s). */
export const COMPARE_TIME_LIMIT_MS = 300_000;

export interface ImageCheck {
  program: "dcm2niix";
  version: string;
  answer: "agrees" | "differs" | "not read";
  /** The copy's volumes, and how many were matched. */
  volumes: number;
  matched: number;
  /** dcm2niix's volumes, and how many of them were named rather than matched. */
  theirs: number;
  named: number;
  /** In plain words. */
  words: string;
  /** The files were written by Albula's own DICOM writer: the check then compares Albula's writer and reader with each
   *  other, through dcm2niix (ONE-COPY-STAGE-1.md, "What was measured"). */
  writtenByAlbula: boolean;
  ms: number;
  /** A "not read" whose cause may pass: worth trying again. */
  again?: boolean;
  /** Which try a "not read" to be tried again was (1 to 3). */
  tries?: number;
}

/** dcm2niix programs running now in this program, so they can be stopped with it (convert.ts, when the server quits). */
const running = new Set<Deno.ChildProcess>();
export function stopChecks(): void {
  for (const c of running) { try { c.kill("SIGKILL"); } catch { /* gone */ } }
  running.clear();
}

/** A scale for stored numbers: value = stored x slope + intercept. */
export interface Scale { slope: number; inter: number }
export interface Nifti {
  name: string; dims: number[]; affine: number[][]; spacing: number[];
  /** Volume t's values, its stored numbers with `scale` applied when given (the files' own, as Albula read them: the
   *  critic of the image check, finding 1), else with the NIfTI's own (32-bit, as dcm2niix rounded it); into `into` when
   *  given (reused). */
  values(t: number, into?: Float32Array, scale?: Scale): Float32Array;
}

/** A NIfTI-1 file (as dcm2niix writes it, uncompressed): its grid and its volumes' values with its scale applied. Given
 *  its bytes, or a path: then only its header is read now and each volume when asked for, so a 4D file of several
 *  hundred MB is never held whole (the Prisma fMRI's conversion peaked at 6.1 GB reading it whole, 2026-12-10). */
export function readNifti(name: string, source: Uint8Array | string): Nifti {
  let size: number;
  let read: (offset: number, length: number) => Uint8Array;
  if (typeof source === "string") {
    size = Deno.statSync(source).size;
    read = (offset, length) => {
      const f = Deno.openSync(source);
      try {
        f.seekSync(offset, Deno.SeekMode.Start);
        const out = new Uint8Array(length);
        let n = 0;
        while (n < length) { const r = f.readSync(out.subarray(n)); if (r === null) break; n += r; }
        if (n < length) throw new Error(`${name}: shorter than its header says`);
        return out;
      } finally {
        f.close();
      }
    };
  } else {
    size = source.byteLength;
    read = (offset, length) => source.subarray(offset, offset + length);
  }
  const b = read(0, Math.min(352, size));
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let le = true;
  if (dv.getInt32(0, true) !== 348) { if (dv.getInt32(0, false) === 348) le = false; else throw new Error(`${name}: not a NIfTI-1 file`); }
  const i16 = (o: number) => dv.getInt16(o, le), f32 = (o: number) => dv.getFloat32(o, le);
  const nd = i16(40);
  const dims = [1, 2, 3, 4].map((k) => (k <= nd ? i16(40 + 2 * k) : 1));
  const datatype = i16(70);
  const voxOffset = Math.round(f32(108));
  let slope = f32(112), inter = f32(116);
  if (!slope || !Number.isFinite(slope)) { slope = 1; inter = 0; }
  if (!Number.isFinite(inter)) inter = 0;
  const pixdim = [1, 2, 3].map((k) => f32(76 + 4 * k));
  let affine: number[][];
  if (i16(254) > 0) {
    affine = [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => f32(280 + 16 * r + 4 * c)));
  } else {
    // The quaternion (qform), PS: nifti1.h.
    const qb = f32(256), qc = f32(260), qd = f32(264);
    const qa = Math.sqrt(Math.max(0, 1 - (qb * qb + qc * qc + qd * qd)));
    const qfac = f32(76) < 0 ? -1 : 1;
    const R = [
      [qa * qa + qb * qb - qc * qc - qd * qd, 2 * (qb * qc - qa * qd), 2 * (qb * qd + qa * qc)],
      [2 * (qb * qc + qa * qd), qa * qa + qc * qc - qb * qb - qd * qd, 2 * (qc * qd - qa * qb)],
      [2 * (qb * qd - qa * qc), 2 * (qc * qd + qa * qb), qa * qa + qd * qd - qb * qb - qc * qc],
    ];
    affine = [0, 1, 2].map((r) => [R[r][0] * pixdim[0], R[r][1] * pixdim[1], R[r][2] * pixdim[2] * qfac, f32(268 + 4 * r)]);
  }
  const kinds: Record<number, [number, (d: DataView, o: number) => number]> = {
    2: [1, (d, o) => d.getUint8(o)], 256: [1, (d, o) => d.getInt8(o)], 4: [2, (d, o) => d.getInt16(o, le)], 512: [2, (d, o) => d.getUint16(o, le)],
    8: [4, (d, o) => d.getInt32(o, le)], 768: [4, (d, o) => d.getUint32(o, le)], 16: [4, (d, o) => d.getFloat32(o, le)], 64: [8, (d, o) => d.getFloat64(o, le)],
  };
  const k = kinds[datatype];
  if (!k) throw new Error(`${name}: data type ${datatype} is not one the check reads`);
  const [bpv, get] = k;
  const per = dims[0] * dims[1] * dims[2];
  if (voxOffset + per * dims[3] * bpv > size) throw new Error(`${name}: shorter than its header says`);
  return {
    name, dims, affine, spacing: pixdim.map(Math.abs),
    values(t: number, into?: Float32Array, scale?: Scale) {
      const sl = scale ? scale.slope : slope, ic = scale ? scale.inter : inter;
      const vb = read(voxOffset + t * per * bpv, per * bpv);
      const vdv = new DataView(vb.buffer, vb.byteOffset, vb.byteLength);
      const out = into && into.length === per ? into : new Float32Array(per);
      // Little endian, aligned: the values as a typed array, not one accessor call per voxel.
      const Typed = { 2: Uint8Array, 256: Int8Array, 4: Int16Array, 512: Uint16Array, 8: Int32Array, 768: Uint32Array, 16: Float32Array, 64: Float64Array }[datatype as 2];
      if (le && Typed && vb.byteOffset % bpv === 0) {
        const arr = new Typed(vb.buffer, vb.byteOffset, per) as ArrayLike<number>;
        for (let v = 0; v < per; v++) out[v] = arr[v] * sl + ic;
        return out;
      }
      for (let v = 0; v < per; v++) out[v] = get(vdv, v * bpv) * sl + ic;
      return out;
    },
  };
}

const inv4 = (m: number[][]): number[][] => {
  // m is 3x4 (an affine); its inverse as 3x4.
  const [a, b, c] = m;
  const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  const r = [
    [(b[1] * c[2] - b[2] * c[1]) / det, (a[2] * c[1] - a[1] * c[2]) / det, (a[1] * b[2] - a[2] * b[1]) / det],
    [(b[2] * c[0] - b[0] * c[2]) / det, (a[0] * c[2] - a[2] * c[0]) / det, (a[2] * b[0] - a[0] * b[2]) / det],
    [(b[0] * c[1] - b[1] * c[0]) / det, (a[1] * c[0] - a[0] * c[1]) / det, (a[0] * b[1] - a[1] * b[0]) / det],
  ];
  return r.map((row) => [...row, -(row[0] * a[3] + row[1] * b[3] + row[2] * c[3])]);
};
const mul = (m: number[][], p: number[]) => m.map((row) => row[0] * p[0] + row[1] * p[1] + row[2] * p[2] + row[3]);

/**
 * How the copy's grid lies in dcm2niix's: for each of our axes, which of theirs and which way, and the offset; or why
 * not. Every voxel centre within the allowance, checked at the grid's eight corners (the map is affine, so the worst is
 * at a corner).
 */
export function gridMap(ourDims: number[], ourIjkToRas: number[], theirs: Nifti): { perm: number[]; sign: number[]; off: number[]; worst: number } | { why: string } {
  const A = [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => ourIjkToRas[4 * r + c]));
  const N = inv4(theirs.affine);
  // M: our voxel index -> their voxel index.
  const M = [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => N[r][0] * A[0][c] + N[r][1] * A[1][c] + N[r][2] * A[2][c] + (c === 3 ? N[r][3] : 0)));
  const perm: number[] = [], sign: number[] = [];
  for (let c = 0; c < 3; c++) {
    const col = [0, 1, 2].map((r) => M[r][c]);
    const r = col.map((x) => Math.abs(x)).indexOf(Math.max(...col.map((x) => Math.abs(x))));
    perm.push(r);
    sign.push(Math.sign(col[r]) || 1);
  }
  if (new Set(perm).size !== 3) return { why: "the axes do not correspond" };
  const off = [0, 1, 2].map((r) => Math.round(M[r][3]));
  // Their slice axis (the one our k maps to) gets the spacing allowance.
  const sliceAxis = perm[2];
  let worst = 0;
  for (const ci of [0, ourDims[0] - 1]) for (const cj of [0, ourDims[1] - 1]) for (const ck of [0, ourDims[2] - 1]) {
    const p = [ci, cj, ck];
    const exact = mul(M, p);
    for (let r = 0; r < 3; r++) {
      const c = perm.indexOf(r);
      const want = sign[c] * p[c] + off[r];
      const err = Math.abs(exact[r] - want);
      // The drift over the stack's length, wherever dcm2niix anchors it: on the heart CT it places the LAST slice where the
      // files do and the first 0.026 mm off (2026-12-10). The design said "the slice's distance from the first"; the
      // stack's length is the same bound at its far end and holds at both.
      const allowed = GRID + (r === sliceAxis ? SPACING_ERROR_MM_PER_SLICE * (ourDims[2] - 1) / Math.max(theirs.spacing[r], 1e-6) : 0);
      if (err > allowed) return { why: `voxel centres ${err.toFixed(3)} voxel apart at a corner (allowed ${allowed.toFixed(3)})` };
      worst = Math.max(worst, err);
    }
  }
  // Their grid holds ours exactly.
  for (let c = 0; c < 3; c++) {
    const r = perm[c];
    const lo = sign[c] > 0 ? off[r] : off[r] - (ourDims[c] - 1);
    if (lo !== 0 || ourDims[c] !== theirs.dims[r]) return { why: `the grids differ in size (${ourDims.join("x")} against ${theirs.dims.slice(0, 3).join("x")})` };
  }
  return { perm, sign, off, worst };
}

/** For each of our voxels in order, the index of the same voxel in their volume. Walked, not stored. */
function theirIndex(map: { perm: number[]; sign: number[]; off: number[] }, ourDims: number[], theirDims: number[]) {
  const [nx, ny, nz] = ourDims;
  const stride = [1, theirDims[0], theirDims[0] * theirDims[1]];
  const s = [0, 1, 2].map((c) => map.sign[c] * stride[map.perm[c]]);
  const base = [0, 1, 2].reduce((acc, r) => acc + map.off[r] * stride[r], 0);
  return function* () {
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
      let t = base + j * s[1] + k * s[2];
      for (let i = 0; i < nx; i++, t += s[0]) yield t;
    }
  };
}

/** A fingerprint of values taken as 32-bit floats, in the order given (FNV-1a over their bits, two lanes): the volumes
 *  are compared by it without copying them, and a match is then confirmed voxel by voxel. */
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** The same fingerprint of values in their own order, in one plain loop (the usual case: the grids lie the same way). */
function fingerprintOf(values: ArrayLike<number>): string {
  const n = values.length;
  let a = 0x811c9dc5, b = 0x01000193 ^ n;
  for (let q = 0; q < n; q++) {
    f32[0] = values[q];
    const x = u32[0];
    a = Math.imul(a ^ x, 0x01000193) >>> 0;
    b = Math.imul(b ^ ((x >>> 16) | (x << 16)), 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16)}-${b.toString(16)}`;
}
/** Are our values, as 32-bit floats, theirs, in the same order? */
function sameValues(ours: ArrayLike<number>, theirs: Float32Array): boolean {
  const n = ours.length;
  for (let q = 0; q < n; q++) { f32[0] = ours[q]; if (f32[0] !== theirs[q] && !(f32[0] !== f32[0] && theirs[q] !== theirs[q])) return false; }
  return true;
}
function fingerprint(count: number, value: (q: number) => number): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ count;
  for (let q = 0; q < count; q++) {
    f32[0] = value(q);
    const x = u32[0];
    a = Math.imul(a ^ x, 0x01000193) >>> 0;
    b = Math.imul(b ^ ((x >>> 16) | (x << 16)), 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16)}-${b.toString(16)}`;
}

/** One of the copy's volumes, as the comparison needs it: its grid, and its values as 32-bit floats in its own order. */
export interface OurVolume { dims: [number, number, number]; ijkToRAS: number[]; voxels: ArrayLike<number>; /** The files' own scale for this volume, when one holds for all its images. */ scale?: Scale }

/**
 * THE COMPARISON, apart from reading files (so it can be tested on volumes made for the test): each of our volumes
 * against dcm2niix's, each of theirs used once; then every one of theirs matched or named.
 */
export async function compareVolumes(count: number, ours: (i: number) => Promise<OurVolume>, niftis: Nifti[], leftOut: number, limitMs = COMPARE_TIME_LIMIT_MS): Promise<{ matched: number; named: number; missed: string[]; unexplained: string[]; late?: boolean }> {
  const start = performance.now();
  const used = new Set<string>();
  const hashes = new Map<string, Map<string, number[]>>(); // nifti and grid -> fingerprint -> volume numbers
  const tables = new Map<string, Uint32Array>(); // nifti and grid -> their index of each of our voxels
  let buffer: Float32Array | undefined; // one volume of theirs at a time, reused
  let matched = 0;
  const missed: string[] = [];
  for (let fi = 0; fi < count; fi++) {
    if (performance.now() - start > limitMs) return { matched, named: 0, missed, unexplained: [], late: true };
    const v = await ours(fi);
    const n0 = v.voxels.length;
    let h: string | undefined;
    let found = false, why = "no volume of dcm2niix's lies on its grid";
    let nearest: { frac: number; name: string } | undefined;
    for (const n of niftis) {
      const map = gridMap(v.dims, v.ijkToRAS, n);
      if ("why" in map) { why = map.why; continue; }
      const order = theirIndex(map, v.dims, n.dims);
      // Their voxel for each of ours: the same place when the grids lie the same way (the usual case: no table); else an
      // index table for this grid, kept with the fingerprints.
      const key0 = `${n.name}|${map.perm}|${map.sign}|${map.off}|${v.scale ? `${v.scale.slope},${v.scale.inter}` : "nifti"}`;
      const same = map.perm.join() === "0,1,2" && map.sign.every((x) => x > 0) && map.off.every((x) => x === 0);
      let idx = same ? undefined : tables.get(key0);
      if (!same && !idx) {
        idx = new Uint32Array(n0);
        let q = 0;
        for (const t of order()) idx[q++] = t;
        tables.set(key0, idx);
      }
      const table = idx;
      const inOurs = (theirs: Float32Array) => table ? (q2: number) => theirs[table[q2]] : (q2: number) => theirs[q2];
      // The usual case first: our volume N is their volume N (one pass, stopping at the first difference).
      if (fi < n.dims[3] && !used.has(`${n.name}#${fi}`)) {
        buffer = n.values(fi, buffer, v.scale);
        let alike = true;
        if (!table) alike = sameValues(v.voxels, buffer);
        else { const at = inOurs(buffer); for (let q = 0; q < n0 && alike; q++) { f32[0] = v.voxels[q]; alike = f32[0] === at(q); } }
        if (alike) { used.add(`${n.name}#${fi}`); found = true; break; }
      }
      h ??= fingerprintOf(v.voxels);
      let hs = hashes.get(key0);
      if (!hs) {
        hs = new Map();
        for (let t = 0; t < n.dims[3]; t++) {
          buffer = n.values(t, buffer, v.scale);
          const key = table ? fingerprint(n0, inOurs(buffer)) : fingerprintOf(buffer);
          hs.set(key, [...(hs.get(key) ?? []), t]);
        }
        hashes.set(key0, hs);
      }
      for (const t of hs.get(h) ?? []) {
        if (used.has(`${n.name}#${t}`)) continue;
        // Confirmed voxel by voxel.
        buffer = n.values(t, buffer, v.scale);
        const at = inOurs(buffer);
        let alike = true;
        if (!table) alike = sameValues(v.voxels, buffer);
        else for (let q = 0; q < n0 && alike; q++) { f32[0] = v.voxels[q]; alike = f32[0] === at(q); }
        if (alike) { used.add(`${n.name}#${t}`); found = true; break; }
      }
      if (found) break;
      // The nearest, for the words (for the first three volumes that match nothing): the share of voxels that differ, its
      // volume of the same place first, then at most 20 others.
      if (missed.length >= 3) { why = "matches no volume of dcm2niix's"; continue; }
      for (const x of [...new Set([fi, ...Array.from({ length: Math.min(n.dims[3], 20) }, (_, k) => k)])].filter((k) => k < n.dims[3])) {
        buffer = n.values(x, buffer, v.scale);
        const at = inOurs(buffer);
        let d = 0;
        for (let q = 0; q < n0; q++) { f32[0] = v.voxels[q]; if (f32[0] !== at(q)) d++; }
        const frac = d / n0;
        if (!nearest || frac < nearest.frac) nearest = { frac, name: n.name };
      }
      why = nearest ? `the nearest volume (${nearest.name}) differs in ${(100 * nearest.frac).toPrecision(3)}% of its voxels` : why;
    }
    if (found) matched++; else missed.push(`volume ${fi + 1}: ${why}`);
  }
  // The other way: every volume of dcm2niix's matched, or named.
  let named = 0;
  const unexplained: string[] = [];
  let leftOutBudget = leftOut;
  for (const n of niftis) for (let t = 0; t < n.dims[3]; t++) {
    if (used.has(`${n.name}#${t}`)) continue;
    if (EXTRA_KINDS.test(n.name)) { named++; continue; }
    // Images Albula leaves out of the copy may make a volume of dcm2niix's that matches none: excused only as many images
    // as Albula left out, counted in images, not volumes (the critic of the image check, finding 6).
    if (leftOutBudget >= n.dims[2]) { named++; leftOutBudget -= n.dims[2]; continue; }
    unexplained.push(n.dims[3] > 1 ? `${n.name} volume ${t + 1}` : n.name);
  }
  return { matched, named, missed, unexplained };
}

/**
 * The image check of the copy at `copyDir` (its volumes `frames`), against dcm2niix's reading of `files` (full paths).
 * `scratch`: a folder the program may write in, made and removed here. `leftOut`: how many images Albula records as left
 * out of the copy (its group's leftOut and notHeld), which may explain dcm2niix volumes that match nothing.
 */
export async function imageCheck(copyDir: string, frames: string[], files: string[], scratch: string, o: { leftOut: number; writtenByAlbula: boolean; series?: string; scales?: (Scale | undefined)[]; timeLimitMs?: number; /** Tests only: another program in dcm2niix's place. */ program?: string }): Promise<ImageCheck> {
  const t0 = performance.now();
  const result = (answer: ImageCheck["answer"], words: string, x: Partial<ImageCheck> = {}): ImageCheck => ({
    program: "dcm2niix", version: DCM2NIIX_VERSION, answer, volumes: frames.length, matched: 0, theirs: 0, named: 0, words,
    writtenByAlbula: o.writtenByAlbula, ms: Math.round(performance.now() - t0), ...x,
  });
  const program = o.program ?? DCM2NIIX;
  if (!program) return result("not read", `no dcm2niix program for this computer (${Deno.build.os}, ${Deno.build.arch})`);
  const passing = (words: string, x: Partial<ImageCheck> = {}) => result("not read", words, { ...x, again: true });
  await Deno.mkdir(`${scratch}/out`, { recursive: true });
  try {
    // EXACTLY THE SERIES' FILES (critic 4 of the design, finding 1): the folder they lie in, not its subfolders, when it
    // holds nothing else; else copies of them in the scratch folder (links need a permission the converter's program does
    // not have: the critic of the image check, finding 4). Not dcm2niix's one-series option (`-n`): given it, dcm2niix
    // converts only the first part of a series it splits (one echo of the Prisma's four-echo T1, found by the remake of
    // 2026-12-10), and it reads files of the same series that the record does not list.
    const unique = [...new Set(files)];
    const dirOf = (f: string) => f.replace(/[\\/][^\\/]*$/, "");
    const folders = new Set(unique.map(dirOf));
    let input: string | undefined;
    const only: string[] = [];
    if (folders.size === 1) {
      const dir = [...folders][0];
      const mine = new Set(unique.map((f) => f.slice(dir.length + 1)));
      let others = 0;
      for (const e of Deno.readDirSync(dir)) if (!e.name.startsWith(".") && !mine.has(e.name)) others++;
      if (!others) { input = dir; only.push("-d", "0"); }
    }
    if (!input) {
      input = `${scratch}/in`;
      await Deno.mkdir(input, { recursive: true });
      for (const [i, f] of unique.entries()) await Deno.copyFile(f, `${input}/f${String(i).padStart(6, "0")}.dcm`);
    }
    // THE TIME LIMIT: past it the program is killed and not waited for (a program that started others could keep its
    // output open after it is killed).
    let out: Deno.CommandOutput;
    let child: Deno.ChildProcess;
    try {
      child = new Deno.Command(program, { args: ["-z", "n", "-b", "n", ...only, "-f", "%s_%j_%p", "-o", `${scratch}/out`, input], stdout: "piped", stderr: "piped" }).spawn();
      running.add(child);
    } catch (e) {
      return passing(`dcm2niix could not be started: ${(e as Error).message}`);
    }
    const limit = o.timeLimitMs ?? IMAGE_CHECK_TIME_LIMIT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">((r) => { timer = setTimeout(() => r("late"), limit); });
    const done = await Promise.race([child.output(), late]);
    clearTimeout(timer);
    if (done === "late") {
      try { child.kill("SIGKILL"); } catch { /* gone */ }
      running.delete(child);
      return passing(`dcm2niix did not finish within ${limit / 1000} s`);
    }
    running.delete(child);
    out = done;
    const said = new TextDecoder().decode(out.stdout) + new TextDecoder().decode(out.stderr);
    if (/Too many NIFTI images/i.test(said)) return result("not read", "dcm2niix: too many NIfTI images");
    const names = [...Deno.readDirSync(`${scratch}/out`)].map((e) => e.name).filter((n) => n.endsWith(".nii")).sort();
    if (!names.length) return passing(`dcm2niix wrote nothing${said.trim() ? `: ${said.trim().split("\n").filter((l) => /error|warning/i.test(l)).slice(0, 2).join("; ")}` : ""}`);
    const niftis: Nifti[] = [];
    for (const n of names) {
      try { niftis.push(readNifti(n, `${scratch}/out/${n}`)); } catch (e) { return passing((e as Error).message); }
    }
    const theirsCount = niftis.reduce((s, n) => s + n.dims[3], 0);
    const copy = fileUrl(copyDir, true);
    const { matched, named, missed, unexplained, late: tooLong } = await compareVolumes(frames.length, async (fi) => {
      const v = await readCopyVolume(copy, fi);
      return { dims: v.dims, ijkToRAS: v.ijkToRAS, voxels: v.voxels as ArrayLike<number>, ...(o.scales?.[fi] ? { scale: o.scales[fi] } : {}) };
    }, niftis, o.leftOut);
    if (tooLong) return passing(`the comparison did not finish within ${COMPARE_TIME_LIMIT_MS / 1000} s`, { matched });
    const scale = o.scales?.some((x) => x) ? " (dcm2niix's stored numbers with the files' own scale, as Albula read it; a wrong reading of that scale would be on both sides)" : "";
    if (!missed.length && !unexplained.length) {
      return result("agrees", `every one of the copy's ${frames.length} volume${frames.length === 1 ? "" : "s"} equals a volume dcm2niix read from the files, in position and in every voxel${named ? `; ${named} more of dcm2niix's ${named === 1 ? "is" : "are"} its own extra kinds or images Albula leaves out` : ""}${scale}`, { matched, theirs: theirsCount, named });
    }
    return result("differs", [...missed, ...unexplained.map((u) => `dcm2niix's ${u} matches nothing in the copy`)].slice(0, 6).join("; "), { matched, theirs: theirsCount, named });
  } finally {
    await Deno.remove(scratch, { recursive: true }).catch(() => {});
  }
}
