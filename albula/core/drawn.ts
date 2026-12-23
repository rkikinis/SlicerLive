// What a view drew, compared with the voxels shown through the window and level: drawn, read back, and each pixel
// inside the volume compared with the gray it should have. Used by the tests in Deno (view.test.ts) and in WebKit
// (page/release-webkit.ts), so the same check runs where the app runs. Page code: no Deno.

import type { DisplayData, ScanData } from "./kinds.ts";
import type { SliceView } from "./slice-view.ts";
import { halfBits } from "./core.ts";

/** The number a half-float's 16 bits hold. */
function halfValue(h: number): number {
  const sign = h & 0x8000 ? -1 : 1, exp = (h >>> 10) & 0x1f, man = h & 0x3ff;
  if (exp === 0) return sign * man * 2 ** -24;
  if (exp === 0x1f) return man ? NaN : sign * Infinity;
  return sign * (1 + man / 1024) * 2 ** (exp - 15);
}

/** Trilinear sample at normalized texture coordinates, as the graphics card samples the scan's 3D texture: each voxel
 *  as the card holds it, a half-float (core.ts halfBits; whole numbers above 2048 become the nearest even one). */
function sample(d: ScanData, t: number[]): number {
  const [nx, ny, nz] = d.dims;
  const c = (v: number, n: number) => Math.min(Math.max(v * n - 0.5, 0), n - 1);
  const x = c(t[0], nx), y = c(t[1], ny), z = c(t[2], nz);
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const x1 = Math.min(x0 + 1, nx - 1), y1 = Math.min(y0 + 1, ny - 1), z1 = Math.min(z0 + 1, nz - 1);
  const fx = x - x0, fy = y - y0, fz = z - z0;
  const v = (i: number, j: number, k: number) => halfValue(halfBits(d.voxels[(k * ny + j) * nx + i]));
  const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
  return lerp(
    lerp(lerp(v(x0, y0, z0), v(x1, y0, z0), fx), lerp(v(x0, y1, z0), v(x1, y1, z0), fx), fy),
    lerp(lerp(v(x0, y0, z1), v(x1, y0, z1), fx), lerp(v(x0, y1, z1), v(x1, y1, z1), fx), fy),
    fz,
  );
}

/** How near a threshold's end a value is left out of the comparison, in the scan's own units. */
export const EDGE = 3;

/** Draws, reads back, and compares each pixel inside the volume with the expected gray. With a threshold on
 *  (`wl.thresholdOn`, step 4 part 5b), a value outside its range is expected as the view's background (black): `hidden`
 *  counts those. A pixel whose value lies within `EDGE` of either end is left out (`edge`): the card blends neighboring
 *  voxels with weights of limited precision (WebGPU's linear filtering), so its value there can differ from this one's by
 *  a value or two and fall on the other side. */
export async function drawnMatches(view: SliceView, d: ScanData, wl: DisplayData, w = 160, h = 128) {
  const px = await view.renderToRGBA(w, h);
  let inside = 0, worst = 0, lit = 0, hidden = 0, edge = 0;
  const on = wl.thresholdOn === 1, lo = wl.thresholdLower ?? -Infinity, hi = wl.thresholdUpper ?? Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = view.viewToTex((x + 0.5) / w, (y + 0.5) / h);
      if (t.some((c) => c < 0 || c > 1)) continue;
      const v = sample(d, t);
      if (on && (Math.abs(v - lo) < EDGE || Math.abs(v - hi) < EDGE)) { edge++; continue; }
      const out = on && (v < lo || v > hi);
      const g = out ? 0 : Math.min(Math.max((v - (wl.level - wl.window / 2)) / wl.window, 0), 1);
      const got = px[(y * w + x) * 4];
      worst = Math.max(worst, Math.abs(got - g * 255));
      inside++;
      if (out) hidden++;
      if (got > 0) lit++;
    }
  }
  return { inside, worst, lit, hidden, edge };
}

/** The value the card samples under pixel (x, y) of a w by h drawing (for checks that need it pixel by pixel). */
export function drawnValue(view: SliceView, d: ScanData, x: number, y: number, w = 160, h = 128): number {
  return sample(d, view.viewToTex((x + 0.5) / w, (y + 0.5) / h));
}
