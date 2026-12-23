// A STRUCTURE'S VOLUME UNDER THE PROBE (structure-volume.ts; Ron, 2026-12-12).

import { assertEquals } from "../../core/testing.testing.ts";
import { countsOf, milliliters, pieceAt, voxelMilliliters, volumeSaid } from "./structure-volume.ts";

const dims: [number, number, number] = [10, 8, 6];
const at = (x: number, y: number, z: number) => (z * dims[1] + y) * dims[0] + x;
// 2 mm voxels: 8 mm³ each, 0.008 mL.
const grid = [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1];

Deno.test("a structure's volume: counted from its grid, in milliliters", () => {
  assertEquals(voxelMilliliters(grid), 0.008);
  assertEquals(Math.abs(voxelMilliliters([0, -0.9, 0, 5, 0.9, 0, 0, 1, 0, 0, 2.5, 3, 0, 0, 0, 1]) - 0.002025) < 1e-12, true);
  const map = new Uint8Array(dims[0] * dims[1] * dims[2]);
  for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) for (let z = 0; z < 4; z++) map[at(x, y, z)] = 3; // 100 voxels
  assertEquals(countsOf(map)[3], 100);
  assertEquals(pieceAt(map, dims, at(2, 2, 2)), 100);
  assertEquals(volumeSaid([map], dims, grid, at(1, 1, 1), 3), "0.80 mL");
  assertEquals(volumeSaid([map], dims, grid, at(9, 7, 5), 0), undefined);
});

Deno.test("a structure in pieces: the piece under the pointer and the whole; corners do not join", () => {
  const map = new Uint8Array(dims[0] * dims[1] * dims[2]);
  map[at(0, 0, 0)] = 5; map[at(1, 0, 0)] = 5;          // a piece of 2
  map[at(2, 1, 0)] = 5;                                // touches the first only at an edge: its own piece
  for (let x = 5; x < 9; x++) map[at(x, 5, 3)] = 5;    // a piece of 4
  map[at(4, 5, 3)] = 7;                                // another number beside it, not joined
  assertEquals(pieceAt(map, dims, at(0, 0, 0)), 2);
  assertEquals(pieceAt(map, dims, at(2, 1, 0)), 1);
  assertEquals(pieceAt(map, dims, at(6, 5, 3)), 4);
  assertEquals(pieceAt(map, dims, at(8, 5, 3)), 4); // found again from what was kept
  assertEquals(volumeSaid([map], dims, grid, at(6, 5, 3), 5), "this piece 0.03 mL · all 0.06 mL");
});

Deno.test("volumes said for people", () => {
  assertEquals(milliliters(1784.8), "1,785 mL");
  assertEquals(milliliters(41.04), "41.0 mL");
  assertEquals(milliliters(0.4), "0.40 mL");
  assertEquals(milliliters(0.0024), "2 mm³");
});

Deno.test("a structure overlapping another: its voxels in a second layer are counted and joined (code critic, finding 3)", () => {
  const a = new Uint8Array(dims[0] * dims[1] * dims[2]), b = new Uint8Array(a.length);
  a[at(0, 0, 0)] = 4; a[at(1, 0, 0)] = 4; b[at(2, 0, 0)] = 4; // three in a row, the last in the second layer
  a[at(2, 0, 0)] = 9;                                          // where another structure lies in the first
  assertEquals(volumeSaid([a, b], dims, grid, at(0, 0, 0), 4), "0.02 mL");
  assertEquals(pieceAt(a, dims, at(2, 0, 0), 4, [a, b]), 3);
});
