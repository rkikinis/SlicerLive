// ONE GRID, TWO NUMBERINGS (core/lattice.ts; step 6 piece 4d): a grid and the same grid with its slices numbered from the
// other end (as DICOM's readers give back a file whose slices ran the other way), with two axes swapped and reversed, are
// found to be the same lattice, and a map renumbered from one to the other keeps each value in its place in the world;
// another grid (moved half a voxel, another step) is not.

import { assert, assertEquals } from "./testing.testing.ts";
import { renumber, sameLattice, slicesMoveBy } from "./lattice.ts";

const from = { dims: [4, 3, 5], ijkToRAS: [0.9, 0, 0, -10, 0, 0.9, 0, 20, 0, 0, -2, 40, 0, 0, 0, 1] };
const world = (g: { ijkToRAS: readonly number[] }, i: number, j: number, k: number) => [0, 1, 2].map((r) => g.ijkToRAS[r * 4] * i + g.ijkToRAS[r * 4 + 1] * j + g.ijkToRAS[r * 4 + 2] * k + g.ijkToRAS[r * 4 + 3]);

/** `from` seen with its axes in another order and direction: `to`'s axis a is `from`'s axis axis[a], reversed when flip[a]. */
function seen(axis: number[], flip: boolean[]) {
  const dims = axis.map((b) => from.dims[b]);
  const at = [0, 0, 0];
  for (let a = 0; a < 3; a++) at[axis[a]] = flip[a] ? from.dims[axis[a]] - 1 : 0;
  const o = world(from, at[0], at[1], at[2]);
  const m = [0, 0, 0, o[0], 0, 0, 0, o[1], 0, 0, 0, o[2], 0, 0, 0, 1];
  for (let a = 0; a < 3; a++) for (let r = 0; r < 3; r++) m[r * 4 + a] = (flip[a] ? -1 : 1) * from.ijkToRAS[r * 4 + axis[a]];
  return { dims, ijkToRAS: m };
}

Deno.test("the same lattice numbered two ways: found, and a map renumbered keeps every value where it was in the world", () => {
  assertEquals(sameLattice(from, from), { same: true });
  const values = Uint16Array.from({ length: 60 }, (_, i) => i * 7 + 1);
  for (const [axis, flip] of [[[0, 1, 2], [false, false, true]], [[1, 0, 2], [true, false, false]], [[2, 0, 1], [false, true, true]]] as [number[], boolean[]][]) {
    const to = seen(axis, flip);
    const r = sameLattice(from, to);
    assert("renumber" in r, JSON.stringify(r));
    assertEquals(r.renumber, { axis, flip });
    const out = renumber(values, from.dims, r.renumber);
    // Each voxel of `to` holds the value of the `from` voxel at the same place.
    for (let k = 0; k < to.dims[2]; k++) for (let j = 0; j < to.dims[1]; j++) for (let i = 0; i < to.dims[0]; i++) {
      const p = world(to, i, j, k);
      const fi = Math.round((p[0] + 10) / 0.9), fj = Math.round((p[1] - 20) / 0.9), fk = Math.round((p[2] - 40) / -2);
      assertEquals(out[i + to.dims[0] * (j + to.dims[1] * k)], values[fi + 4 * (fj + 3 * fk)], `${axis} ${flip}: ${i},${j},${k}`);
    }
  }
});

Deno.test("not the same lattice: moved half a voxel, another step, another size; said in words", () => {
  const moved = { dims: from.dims, ijkToRAS: from.ijkToRAS.map((x, i) => i === 3 ? x + 0.45 : x) };
  assert(/first voxel lies 0\.45 mm/.test((sameLattice(from, moved) as { why: string }).why));
  const step = { dims: from.dims, ijkToRAS: from.ijkToRAS.map((x, i) => i === 0 ? 1 : x) };
  assert(/axis i \(4 voxels\) is no axis/.test((sameLattice(from, step) as { why: string }).why));
  assert("why" in sameLattice(from, { dims: [4, 3, 6], ijkToRAS: from.ijkToRAS }));
});

Deno.test("slices tilted off the plane's normal (a gantry tilt kept in a file) would move in a database; square or reversed ones would not", () => {
  assertEquals(slicesMoveBy(from), undefined);
  assertEquals(slicesMoveBy({ dims: [4, 3, 5], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1] }), undefined);
  // 0.5 degree over 4 steps of 2 mm: 8 mm * sin(0.5 deg) = 0.07 mm.
  const t = 0.5 * Math.PI / 180;
  const moved = slicesMoveBy({ dims: [4, 3, 5], ijkToRAS: [1, 0, 0, 0, 0, 1, 2 * Math.sin(t), 0, 0, 0, 2 * Math.cos(t), 0, 0, 0, 0, 1] });
  assert(moved !== undefined && Math.abs(moved - 8 * Math.sin(t)) < 1e-9, String(moved));
  assertEquals(slicesMoveBy({ dims: [4, 3, 1], ijkToRAS: [1, 0, 0, 0, 0, 1, 0.5, 0, 0, 0, 1, 0, 0, 0, 0, 1] }), undefined);
});
