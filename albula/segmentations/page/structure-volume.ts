// A STRUCTURE'S VOLUME UNDER THE PROBE (Ron, 2026-12-12, about 04:15: "if the probe hits a segmented structure, give the
// volume"). Page code; plain functions, tested in structure-volume.test.ts.
//
// The volume is counted in voxels and said in milliliters from the label map's own grid (its voxel's size, the determinant
// of ijkToRAS). A clinical measurement stays in the data's units (MODULE-DESIGN-RULES, "Any scale", the clinical
// exception); CT grids are in millimeters, so 1000 mm³ is 1 mL.
//
// THE PIECE UNDER THE POINTER: a structure of several separate pieces under one name (LNQ writes every lymph node as one
// structure) is also said piece by piece: the voxels of the same number joined to the one under the pointer through a face
// (six neighbors, as Slicer's Islands effect joins them: SegmentEditorIslandsEffect.py:155, SetFullyConnected(False)). A
// structure in one piece says one volume.
//
// COST: each label map is counted once (one pass over its voxels, every number at once) and kept while the map is alive
// (WeakMap: a map put away takes its counts with it). A piece is found once, by filling from the voxel under the pointer,
// and kept, its voxels sorted, so the next look at it is a binary search; the pieces kept are limited (MOST_KEPT voxels in
// all, the oldest let go first), so a pointer passing over many organs does not grow without end. A label map changed in
// place would keep old counts: no tool changes one in place yet (the Segment Editor is step 8); it must call `forget`.

/** Voxels of every number in a label map, counted once. */
const counted = new WeakMap<ArrayLike<number>, Uint32Array>();

/** How many voxels carry each number (0..255) in `map`. */
export function countsOf(map: Uint8Array): Uint32Array {
  let c = counted.get(map);
  if (c) return c;
  c = new Uint32Array(256);
  for (let i = 0; i < map.length; i++) c[map[i]]++;
  counted.set(map, c);
  return c;
}

/** A piece found: its voxels, sorted. */
interface Piece { voxels: Uint32Array }
/** The pieces kept, by map, then by number; and the order they were found in, to let the oldest go. */
const pieces = new WeakMap<ArrayLike<number>, Map<number, Piece[]>>();
const keptOrder: { map: WeakRef<Uint8Array>; value: number; piece: Piece }[] = [];
let keptVoxels = 0;
/** At most this many voxels kept in pieces, in all (4 bytes each: 32 MB). */
export const MOST_KEPT = 8_000_000;

/** Lets go of what was counted for `map` (for a tool that changes a label map in place). */
export function forget(map: Uint8Array): void {
  counted.delete(map);
  pieces.delete(map);
}

function has(sorted: Uint32Array, x: number): boolean {
  let lo = 0, hi = sorted.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1, v = sorted[mid];
    if (v === x) return true;
    if (v < x) lo = mid + 1; else hi = mid - 1;
  }
  return false;
}

/** The number of voxels in the piece of `value` that holds voxel `at` (joined through faces), over every layer of the
 *  label maps (a structure overlapping another has some of its voxels in a second layer: the code critic of 2026-12-12,
 *  finding 3). `map` is the first layer, the key of what is kept. */
export function pieceAt(map: Uint8Array, dims: readonly [number, number, number], at: number, value = map[at], layers: readonly Uint8Array[] = [map]): number {
  const isIt = layers.length === 1 ? (i: number) => map[i] === value : (i: number) => layers.some((l) => l[i] === value);
  if (!value || !isIt(at)) return 0;
  let byValue = pieces.get(map);
  const known = byValue?.get(value)?.find((p) => has(p.voxels, at));
  if (known) return known.voxels.length;
  const [nx, ny, nz] = dims, plane = nx * ny;
  // Filled with a stack of voxel numbers; `seen` marks the voxels taken, one bit each.
  const seen = new Uint8Array((map.length + 7) >>> 3);
  const mark = (i: number) => { seen[i >>> 3] |= 1 << (i & 7); };
  const marked = (i: number) => (seen[i >>> 3] & (1 << (i & 7))) !== 0;
  let stack = new Uint32Array(1024), top = 0;
  const found: number[] = [];
  const push = (i: number) => {
    if (marked(i) || !isIt(i)) return;
    mark(i);
    if (top === stack.length) { const s = new Uint32Array(stack.length * 2); s.set(stack); stack = s; }
    stack[top++] = i;
  };
  push(at);
  while (top) {
    const i = stack[--top];
    found.push(i);
    const x = i % nx, y = ((i - x) / nx) % ny, z = (i - x - y * nx) / plane;
    if (x > 0) push(i - 1);
    if (x < nx - 1) push(i + 1);
    if (y > 0) push(i - nx);
    if (y < ny - 1) push(i + nx);
    if (z > 0) push(i - plane);
    if (z < nz - 1) push(i + plane);
  }
  const piece: Piece = { voxels: Uint32Array.from(found).sort() };
  if (!byValue) { byValue = new Map(); pieces.set(map, byValue); }
  byValue.set(value, [...(byValue.get(value) ?? []), piece]);
  keptOrder.push({ map: new WeakRef(map), value, piece });
  keptVoxels += piece.voxels.length;
  while (keptVoxels > MOST_KEPT && keptOrder.length > 1) {
    const old = keptOrder.shift()!;
    keptVoxels -= old.piece.voxels.length;
    const m = old.map.deref(), list = m && pieces.get(m)?.get(old.value);
    if (list) pieces.get(m!)!.set(old.value, list.filter((p) => p !== old.piece));
  }
  return piece.voxels.length;
}

/** The size of one voxel of a grid, in milliliters (its ijkToRAS in millimeters, row by row, 4 by 4). */
export function voxelMilliliters(ijkToRAS: readonly number[]): number {
  const [a, b, c, , d, e, f, , g, h, i] = ijkToRAS;
  return Math.abs(a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)) / 1000;
}

/** A volume for people: whole milliliters from 100 up (with a thousands separator), one decimal from 1, two from 0.01;
 *  below that in cubic millimeters, so a few voxels never read "0.00 mL". */
export function milliliters(ml: number): string {
  if (ml >= 100) return `${Math.round(ml).toLocaleString("en-US")} mL`;
  if (ml >= 1) return `${ml.toFixed(1)} mL`;
  if (ml >= 0.01) return `${ml.toFixed(2)} mL`;
  return `${Math.max(1, Math.round(ml * 1000))} mm³`;
}

/** Above this many voxels a structure's piece is not looked for: an organ is one piece, and filling one the size of a
 *  lung took about 0.3 s and the body 2-3 s as the pointer moved (the code critic of 2026-12-12, finding 7). A lymph node
 *  is far below it (a node of 10 mL is about 8,000 voxels of 1.2 mm³). */
export const MOST_FOR_PIECES = 200_000;

/** What the probe says of the volume of structure `value` at voxel `at`: the whole structure's over every layer, and, when
 *  it is in several pieces, the piece under the pointer first ("this piece 2.4 mL · all 41.0 mL"). */
export function volumeSaid(layers: readonly Uint8Array[], dims: readonly [number, number, number], ijkToRAS: readonly number[], at: number, value: number): string | undefined {
  if (!value || !layers.length) return undefined;
  const ml = voxelMilliliters(ijkToRAS);
  const all = layers.reduce((n, l) => n + countsOf(l)[value], 0);
  if (!all) return undefined;
  if (all > MOST_FOR_PIECES) return milliliters(all * ml);
  const here = pieceAt(layers[0], dims, at, value, layers);
  return here === all || !here ? milliliters(all * ml) : `this piece ${milliliters(here * ml)} · all ${milliliters(all * ml)}`;
}
