// PARTS OF A SCAN LEFT OUT OF ITS PROJECTION (max-mask.ts; PET-CT-PLAN.md piece 10): the mask on the scan's grid from a
// segmentation on another, finer grid; a part thinner than a scan voxel found; grown by voxels; its border marked.

import { assertEquals } from "../testing.testing.ts";
import { EDGE, HIDDEN, KEPT, maskKey, maskOnGrid } from "./max-mask.ts";

Deno.test("max mask: a segmentation voxel half the scan's size marks the scan voxel it falls in; grown by one voxel a box of three; the border beside kept voxels marked, the middle not; other labels and other layers' labels as asked", () => {
  // The scan: 6 x 6 x 6 at 1 mm, voxel centers at 0..5. The segmentation: 12 x 12 x 12 at 0.5 mm, centers at -0.25 + 0.5 i.
  const scan = { dims: [6, 6, 6] as [number, number, number], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
  const sd: [number, number, number] = [12, 12, 12];
  const segIjk = [0.5, 0, 0, -0.25, 0, 0.5, 0, -0.25, 0, 0, 0.5, -0.25, 0, 0, 0, 1];
  const L = new Uint8Array(12 ** 3), L2 = new Uint8Array(12 ** 3);
  const si = (i: number, j: number, k: number) => (k * 12 + j) * 12 + i;
  L[si(5, 5, 5)] = 3;   // one small voxel at 2.25 mm: inside scan voxel (2, 2, 2)
  L[si(11, 0, 0)] = 7;  // another label, not asked
  L2[si(1, 9, 1)] = 3;  // the asked label in a second layer: at (0.25, 4.25, 0.25), scan voxel (0, 4, 0)
  const at = (i: number, j: number, k: number) => (k * 6 + j) * 6 + i;
  const m0 = maskOnGrid(scan.dims, scan.ijkToRAS, { dims: sd, ijkToRAS: segIjk, layers: [L, L2] }, [3], 0);
  assertEquals([m0[at(2, 2, 2)], m0[at(0, 4, 0)], m0[at(5, 0, 0)], m0.filter((x) => x).length], [EDGE, EDGE, KEPT, 2]);
  const m1 = maskOnGrid(scan.dims, scan.ijkToRAS, { dims: sd, ijkToRAS: segIjk, layers: [L] }, [3], 1);
  // A box of three around (2, 2, 2): 27 voxels, its middle not on the border.
  assertEquals(m1.filter((x) => x).length, 27);
  assertEquals([m1[at(2, 2, 2)], m1[at(1, 1, 1)], m1[at(3, 2, 2)], m1[at(4, 2, 2)]], [HIDDEN, EDGE, EDGE, KEPT]);
  assertEquals(maskKey({ labelMap: "s", labels: [5, 2], grow: 1 }), maskKey({ labelMap: "s", labels: [2, 5], grow: 1 }));
});

Deno.test("max mask: the growth stops at a label it must not reach (Ron, 2026-12-16: the bladder's margin \"stop it at the prostate\")", async () => {
  const { maskOnGrid } = await import("./max-mask.ts");
  const dims: [number, number, number] = [7, 1, 1], I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const L = new Uint8Array(7);
  L[2] = 21; L[3] = 21; L[4] = 22; // the bladder at 2-3, the prostate at 4
  const grown = maskOnGrid(dims, I, { dims, ijkToRAS: I, layers: [L] }, [21], 2);
  const stopped = maskOnGrid(dims, I, { dims, ijkToRAS: I, layers: [L] }, [21], 2, [22]);
  assertEquals([...grown].map((x) => x ? 1 : 0), [1, 1, 1, 1, 1, 1, 0]);
  assertEquals([...stopped].map((x) => x ? 1 : 0), [1, 1, 1, 1, 0, 0, 0], "not into the prostate, nor through it");
});

Deno.test("max mask: a segmentation of slices thicker than the scan's marks every scan slice its voxel spans (the build's critic, finding 5)", async () => {
  const { maskOnGrid } = await import("./max-mask.ts");
  // The scan: 1 x 1 x 6 at 1 mm. The segmentation: one voxel 4 mm thick, centered at z = 2.5 (spans 0.5 to 4.5).
  const scan: [number, number, number] = [1, 1, 6], I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const L = new Uint8Array([4]);
  const m = maskOnGrid(scan, I, { dims: [1, 1, 1], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 4, 2.5, 0, 0, 0, 1], layers: [L] }, [4], 0);
  assertEquals([...m].map((x) => x ? 1 : 0), [0, 1, 1, 1, 1, 0]);
});

Deno.test("max mask: two growths from one finding (the faint zone, Ron 2026-12-16), each its own; the border marked on what is left out in the end", async () => {
  const { hiddenOnGrid, markEdges, EDGE, HIDDEN } = await import("./max-mask.ts");
  const dims: [number, number, number] = [9, 1, 1], I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const L = new Uint8Array(9); L[4] = 1;
  const [inner, outer] = hiddenOnGrid(dims, I, { dims, ijkToRAS: I, layers: [L] }, [1], [1, 3]);
  assertEquals([...inner].map((x) => x ? 1 : 0), [0, 0, 0, 1, 1, 1, 0, 0, 0]);
  assertEquals([...outer].map((x) => x ? 1 : 0), [0, 1, 1, 1, 1, 1, 1, 1, 0]);
  // Faint values: the zone's voxels below a level join; a bright one (at 2) stays out of it.
  const values = [0, 1, 9, 0, 0, 0, 1, 1, 0], below = 5;
  for (let i = 0; i < 9; i++) if (!inner[i] && outer[i] && values[i] < below) inner[i] = HIDDEN;
  assertEquals([...markEdges(dims, inner)], [0, EDGE, 0, EDGE, HIDDEN, HIDDEN, HIDDEN, EDGE, 0]);
});

Deno.test("max mask: the blur of the left-out part's own values (Ron 2026-12-16, spill-over): its halo left out, a brighter spot in it kept", async () => {
  const { hideSpill, hiddenOnGrid, HIDDEN } = await import("./max-mask.ts");
  // One line of 40 voxels, 1 mm: a bright part (100) at 15..24, blurred by sigma 2 mm into its neighbors; a spot of 30 at 29.
  const n = 40, dims: [number, number, number] = [n, 1, 1], I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const L = new Uint8Array(n); for (let i = 15; i < 25; i++) L[i] = 1;
  const g = (x: number) => Math.exp(-x * x / 8);
  const values = Array.from({ length: n }, (_, i) => { let s = 0, w = 0; for (let j = -6; j <= 6; j++) { w += g(j); if (i + j >= 15 && i + j < 25) s += 100 * g(j); } return s / w + 1; });
  values[29] = 30;
  const [inner, own, zone] = hiddenOnGrid(dims, I, { dims, ijkToRAS: I, layers: [L] }, [1], [1, 0, 8]);
  const out = inner.slice();
  // The values inside are themselves blurred at their edge, so the blur asked is wider than the scan's (as the fit on the PSMA
  // study chose: 7 mm).
  hideSpill(dims, I, values, own, zone, out, { grow: 8, sigma: 3, times: 1.5, floor: 0.5 });
  // The halo next to the part (13, 26, 27) left out; the brighter spot (29) kept; beyond the zone (5, 34) kept.
  for (const i of [13, 26, 27]) assertEquals(out[i], HIDDEN, `voxel ${i}`);
  for (const i of [29, 5, 34]) assertEquals(out[i], 0, `voxel ${i}`);
});
