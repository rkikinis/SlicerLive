// PARTS OF A SCAN LEFT OUT OF ITS PROJECTION, WHERE A SEGMENTATION'S LABELS LIE (Albula version 2, 2026-12-16; Ron: "Would a
// TS:total allow to mask out those reversibly to allow more focus on the pathology?"; PET-CT-PLAN.md piece 10, second draft;
// TRACKING-LIST 112). Page code, the core's, and nothing medical: for a scan drawn as its brightest value along each line of
// sight (max-look.ts), the module that knows what the scan and the segmentation are may say "leave out where segmentation S's
// labels L lie, grown by k of this scan's voxels". The core makes the mask on the scan's own grid and the projection draws
// from a copy of the scan of its own with those voxels at nothing (max-look.ts maskedTexture); the scan itself, its other
// views and every value read from it are unchanged. The mask's border (hidden voxels beside kept ones) is marked, and the
// projection draws a thin line where a line of sight grazes it: the outline of what is left out (scene-renderer.ts).
//
// One writer per scan: the module that opened it. Kept per core (a WeakMap: gone with the core); those watching are told
// when it changes. The same pattern as max-range.ts.

import type { Core } from "../core.ts";

/** What a module asks: leave out where the label map `labelMap` (a core entry of layers of labels on a grid) has labels `labels`, grown by `grow` of the scan's
 *  voxels along each axis. */
export interface MaximumMask {
  labelMap: string; labels: readonly number[]; grow: number;
  /** Labels the growth does not reach into (Ron, 2026-12-16: the bladder's margin "stop it at the prostate"); a voxel of
   *  these is left out only where `labels` themselves are. */
  keep?: readonly number[];
  /** A WIDER ZONE FOR FAINT VALUES (Ron, 2026-12-16: "add the faint uptake zone"): beyond `grow`, out to `faint.grow` voxels,
   *  a voxel is left out only where the scan's value is below `faint.below` (in the scan's own values); a brighter one stays. */
  faint?: { grow: number; below: number };
  /** THE BLUR OF THE LEFT-OUT PARTS' OWN VALUES (Ron, 2026-12-16: "build the spill-over hiding"): beyond `grow`, out to
   *  `spill.grow` voxels, a voxel is left out where its value is not above `times` times what the blur predicts there: the
   *  scan's values inside `labels` (not grown) blurred by a Gaussian of `sigma` mm, plus the scan's background (the median of
   *  the values of at least `floor` outside that zone). A spot brighter than the blur of its bright neighbor stays. */
  spill?: { grow: number; sigma: number; times: number; floor: number };
}

const byCore = new WeakMap<Core, { masks: Map<string, MaximumMask>; watchers: Set<() => void> }>();
const of = (core: Core) => {
  let r = byCore.get(core);
  if (!r) byCore.set(core, r = { masks: new Map(), watchers: new Set() });
  return r;
};

/** The key a mask is told apart by (the same ask, the same key). */
export const maskKey = (m: MaximumMask | undefined): string =>
  m ? `${m.labelMap}|${[...m.labels].sort((a, b) => a - b).join(",")}|${m.grow}|${[...(m.keep ?? [])].sort((a, b) => a - b).join(",")}|${m.faint ? `${m.faint.grow}<${m.faint.below}` : ""}|${m.spill ? `${m.spill.grow},${m.spill.sigma},${m.spill.times},${m.spill.floor}` : ""}` : "";

/** Gives (or, with none or no labels, takes away) what is left out of scan `scan`'s projection. */
export function setMaximumMask(core: Core, scan: string, m: MaximumMask | undefined): void {
  const r = of(core);
  const next = m && m.labels.length && Number.isInteger(m.grow) && m.grow >= 0 ? { labelMap: m.labelMap, labels: [...m.labels], grow: m.grow, ...(m.keep?.length ? { keep: [...m.keep] } : {}), ...(m.faint && m.faint.grow > m.grow && Number.isFinite(m.faint.below) ? { faint: { ...m.faint } } : {}), ...(m.spill && Number.isInteger(m.spill.grow) && m.spill.grow > m.grow && m.spill.sigma > 0 && m.spill.times > 0 && Number.isFinite(m.spill.floor) ? { spill: { ...m.spill } } : {}) } : undefined;
  if (maskKey(r.masks.get(scan)) === maskKey(next)) return;
  if (next) r.masks.set(scan, next); else r.masks.delete(scan);
  for (const f of [...r.watchers]) f();
}

/** What is left out of scan `scan`'s projection, if anything. */
export function maximumMaskOf(core: Core, scan: string): MaximumMask | undefined {
  return byCore.get(core)?.masks.get(scan);
}

/** Told whenever what is left out of any scan's projection changes; gives the way to stop. */
export function onMaximumMask(core: Core, f: () => void): () => void {
  const r = of(core);
  r.watchers.add(f);
  return () => r.watchers.delete(f);
}

/** A voxel of the mask: kept, left out, or left out at its border (beside a kept voxel). */
export const KEPT = 0, HIDDEN = 1, EDGE = 2;

/** The inverse of a row-major 4 x 4 affine (its last row 0 0 0 1). */
function invertAffine(m: ArrayLike<number>): number[] {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const A = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det,
    (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  const t = [m[3], m[7], m[11]];
  return [A[0], A[1], A[2], -(A[0] * t[0] + A[1] * t[1] + A[2] * t[2]), A[3], A[4], A[5], -(A[3] * t[0] + A[4] * t[1] + A[5] * t[2]),
    A[6], A[7], A[8], -(A[6] * t[0] + A[7] * t[1] + A[8] * t[2]), 0, 0, 0, 1];
}

/**
 * The mask on the scan's grid (`dims`, `ijkToRAS`): a scan voxel is left out when any voxel of the segmentation (its label
 * maps `layers` on its own grid) carrying a label of `labels` falls inside it, so a part thinner than the scan's voxel is not
 * missed (each segmentation voxel's center taken to the scan voxel it falls in); then grown by `grow` voxels along each axis
 * (a box); then each left-out voxel beside a kept one (its six neighbors) marked as the border. One byte a voxel.
 */
export function maskOnGrid(dims: readonly [number, number, number], ijkToRAS: ArrayLike<number>,
  seg: { dims: readonly [number, number, number]; ijkToRAS: ArrayLike<number>; layers: readonly Uint8Array[] }, labels: readonly number[], grow: number, keep: readonly number[] = []): Uint8Array {
  return markEdges(dims, hiddenOnGrid(dims, ijkToRAS, seg, labels, [grow], keep)[0]);
}

/** As maskOnGrid, without the border, for each of `grows` (the same labels found once): 0 kept, HIDDEN left out. */
export function hiddenOnGrid(dims: readonly [number, number, number], ijkToRAS: ArrayLike<number>,
  seg: { dims: readonly [number, number, number]; ijkToRAS: ArrayLike<number>; layers: readonly Uint8Array[] }, labels: readonly number[], grows: readonly number[], keep: readonly number[] = []): Uint8Array[] {
  const [nx, ny, nz] = dims, per = nx * ny;
  const out = new Uint8Array(per * nz);
  const want = new Uint8Array(256);
  for (const l of labels) if (l > 0 && l < 256) want[l] = 1;
  for (const l of keep) if (l > 0 && l < 256 && !want[l]) want[l] = 2; // the growth's stop
  const stop = keep.length && grows.some((g) => g > 0) ? new Uint8Array(per * nz) : undefined;
  // Segmentation voxel -> scan voxel: inverse(scan) x seg.
  const inv = invertAffine(ijkToRAS), s = seg.ijkToRAS;
  const M = new Array(12);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    M[r * 4 + c] = inv[r * 4] * s[c] + inv[r * 4 + 1] * s[4 + c] + inv[r * 4 + 2] * s[8 + c] + (c === 3 ? inv[r * 4 + 3] : 0);
  }
  const [sx, sy, sz] = seg.dims;
  // EACH SEGMENTATION VOXEL ACROSS ITS WHOLE EXTENT (the build's critic, finding 5: a CT of slices thicker than the scan's
  // left scan slices between its centers unmarked): sampled at points no farther apart than a scan voxel along each of its
  // axes. An axis of the segmentation voxel spans |M column| scan voxels; that many points (at least one) across it.
  const n = [0, 1, 2].map((c) => Math.max(1, Math.ceil(Math.max(Math.abs(M[c]), Math.abs(M[4 + c]), Math.abs(M[8 + c])))));
  const offs: [number, number, number][] = [];
  for (let c = 0; c < n[2]; c++) for (let b = 0; b < n[1]; b++) for (let a = 0; a < n[0]; a++) {
    const u = (a + 0.5) / n[0] - 0.5, v = (b + 0.5) / n[1] - 0.5, w = (c + 0.5) / n[2] - 0.5;
    offs.push([M[0] * u + M[1] * v + M[2] * w, M[4] * u + M[5] * v + M[6] * w, M[8] * u + M[9] * v + M[10] * w]);
  }
  for (const layer of seg.layers) {
    for (let k = 0; k < sz; k++) for (let j = 0; j < sy; j++) {
      const row = (k * sy + j) * sx;
      // The row's first voxel in scan coordinates; each next voxel one column (M's first column) further.
      let x = M[1] * j + M[2] * k + M[3], y = M[5] * j + M[6] * k + M[7], z = M[9] * j + M[10] * k + M[11];
      for (let i = 0; i < sx; i++, x += M[0], y += M[4], z += M[8]) {
        const w = want[layer[row + i]];
        if (!w) continue;
        for (const o of offs) {
          const X = Math.round(x + o[0]), Y = Math.round(y + o[1]), Z = Math.round(z + o[2]);
          if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
          if (w === 1) out[Z * per + Y * nx + X] = HIDDEN; else if (stop) stop[Z * per + Y * nx + X] = 1;
        }
      }
    }
  }
  // Grown by `grow` voxels along each axis, one axis at a time (a box of side 2 grow + 1). A voxel of a label the growth
  // stops at (`keep`) is not entered and not passed through: each sweep along a line starts again beyond it.
  const found = out;
  return grows.map((grow) => {
  const out = found.slice();
  if (grow > 0) {
    const orig = stop ? out.slice() : undefined;
    const blocked = (i: number) => !!stop && stop[i] === 1 && !orig![i];
    const tmp = new Uint8Array(out.length);
    const pass = (from: Uint8Array, to: Uint8Array, stride: number, n: number, lines: (f: (start: number) => void) => void) => {
      lines((start) => {
        let prev = -Infinity;
        for (let a = 0; a < n; a++) {
          const i = start + a * stride;
          if (blocked(i)) { prev = -Infinity; to[i] = 0; continue; }
          if (from[i]) prev = a;
          to[i] = a - prev <= grow ? HIDDEN : 0;
        }
        let next = Infinity;
        for (let a = n - 1; a >= 0; a--) {
          const i = start + a * stride;
          if (blocked(i)) { next = Infinity; continue; }
          if (from[i]) next = a;
          if (next - a <= grow) to[i] = HIDDEN;
        }
      });
    };
    pass(out, tmp, 1, nx, (f) => { for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) f(z * per + y * nx); });
    pass(tmp, out, nx, ny, (f) => { for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) f(z * per + x); });
    pass(out, tmp, per, nz, (f) => { for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) f(y * nx + x); });
    out.set(tmp);
  }
  return out;
  });
}

/** Each left-out voxel with a kept one among its six neighbors marked as the border (EDGE); `out` changed and given back. */
export function markEdges(dims: readonly [number, number, number], out: Uint8Array): Uint8Array {
  const [nx, ny, nz] = dims, per = nx * ny;
  // The border: left out, with a kept voxel among its six neighbors (the scan's own edge does not count).
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const at = z * per + y * nx + x;
    if (!out[at]) continue;
    if ((x > 0 && !out[at - 1]) || (x < nx - 1 && !out[at + 1]) || (y > 0 && !out[at - nx]) || (y < ny - 1 && !out[at + nx]) ||
      (z > 0 && !out[at - per]) || (z < nz - 1 && !out[at + per])) out[at] = EDGE;
  }
  return out;
}

/** The blur's part of a mask (MaximumMask spill): where `zone` holds and `out` does not, `out` set to HIDDEN when the value
 *  is not above `times` x (the values inside `own` blurred by a Gaussian of `sigma` mm + the background). Worked only in the
 *  box around `own` that the zone and the blur reach. `out` changed in place. */
export function hideSpill(dims: readonly [number, number, number], ijkToRAS: ArrayLike<number>, values: ArrayLike<number>,
  own: Uint8Array, zone: Uint8Array, out: Uint8Array, spill: { grow: number; sigma: number; times: number; floor: number }): void {
  const [nx, ny, nz] = dims, per = nx * ny, n = per * nz;
  const spacing = [0, 1, 2].map((c) => Math.hypot(ijkToRAS[c], ijkToRAS[4 + c], ijkToRAS[8 + c]) || 1);
  const reach = spacing.map((s) => Math.ceil(3 * spill.sigma / s));
  // The box: own's extent, widened by the zone and the blur's reach.
  const lo = [nx, ny, nz], hi = [-1, -1, -1];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (!own[z * per + y * nx + x]) continue;
    if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x; if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y; if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z;
  }
  if (hi[0] < 0) return;
  for (let a = 0; a < 3; a++) { lo[a] = Math.max(0, lo[a] - spill.grow - reach[a]); hi[a] = Math.min(dims[a] - 1, hi[a] + spill.grow + reach[a]); }
  const bx = hi[0] - lo[0] + 1, by = hi[1] - lo[1] + 1, bz = hi[2] - lo[2] + 1, bper = bx * by, bn = bper * bz;
  let a = new Float32Array(bn), b = new Float32Array(bn);
  for (let z = 0; z < bz; z++) for (let y = 0; y < by; y++) for (let x = 0; x < bx; x++) {
    const v = (z + lo[2]) * per + (y + lo[1]) * nx + x + lo[0];
    if (own[v]) a[z * bper + y * bx + x] = values[v];
  }
  // The Gaussian, one axis at a time.
  const len = [bx, by, bz], stride = [1, bx, bper];
  for (let ax = 0; ax < 3; ax++) {
    const s = spill.sigma / spacing[ax], r = reach[ax], w = new Float32Array(2 * r + 1);
    let sum = 0; for (let d = -r; d <= r; d++) { w[d + r] = Math.exp(-d * d / (2 * s * s)); sum += w[d + r]; }
    for (let i = 0; i < w.length; i++) w[i] /= sum;
    const st = stride[ax], L = len[ax];
    // Past the scan's own edge nothing is known: the weight lost there is made up (the box's edges inside the scan lose only
    // zeros, nothing to make up). Without this an organ cut by the scan's edge, or a scan one voxel thick, predicts too little.
    const cum = new Float32Array(w.length + 1); for (let i = 0; i < w.length; i++) cum[i + 1] = cum[i] + w[i];
    const atLo = lo[ax] === 0, atHi = hi[ax] === dims[ax] - 1;
    for (let v = 0; v < bn; v++) {
      const c = Math.floor(v / st) % L, d0 = Math.max(-r, -c), d1 = Math.min(r, L - 1 - c);
      let acc = 0;
      for (let d = d0; d <= d1; d++) acc += w[d + r] * a[v + d * st];
      const kept = 1 - (atLo ? cum[d0 + r] : 0) - (atHi ? 1 - cum[d1 + r + 1] : 0);
      b[v] = kept > 1e-6 ? acc / kept : acc;
    }
    [a, b] = [b, a];
  }
  // The background: the median of the values of at least `floor` outside the zone (sampled).
  const bg: number[] = [];
  for (let v = 0; v < n; v += 13) if (!zone[v] && values[v] >= spill.floor) bg.push(values[v]);
  const back = bg.length ? Float64Array.from(bg).sort()[bg.length >> 1] : 0;
  for (let z = 0; z < bz; z++) for (let y = 0; y < by; y++) for (let x = 0; x < bx; x++) {
    const v = (z + lo[2]) * per + (y + lo[1]) * nx + x + lo[0];
    if (zone[v] && !out[v] && values[v] <= spill.times * (a[z * bper + y * bx + x] + back)) out[v] = HIDDEN;
  }
}
