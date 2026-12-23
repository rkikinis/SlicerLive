// ONE GRID OF VOXELS, INDEXED TWO WAYS (step 6 piece 4d). A volume file whose slices run against the direction DICOM's
// readers stack them in (a NIfTI stored "radiological", an NRRD with a negative slice step) is read back from the DICOM
// written for it with its slices in the other order: the same voxels in the same places, numbered from the other end. A
// label map drawn on the file's numbering must be renumbered before it is written against the DICOM scan, or it lands on
// the wrong voxels. This file says whether two grids are the same lattice (each axis of one is an axis of the other,
// perhaps reversed, the same size and step, the first voxel where the other's numbering puts it) and renumbers a map.
// Used by the database module (database/server/file-scan.ts) and by Load / Save (load-save/page/save-segmentations.ts).

/** A grid: its size and the 4 x 4 matrix (row by row) from voxel index to millimeters. */
export interface Grid { dims: readonly number[]; ijkToRAS: readonly number[] }

/** How the axes of grid `to` are axes of grid `from`: `axis[a]`, the `from` axis that `to`'s axis `a` runs along; `flip[a]`,
 *  whether it runs the other way. */
export interface Renumbering { axis: [number, number, number]; flip: [boolean, boolean, boolean] }

const col = (m: readonly number[], c: number) => [m[c], m[4 + c], m[8 + c]];
const near = (a: number[], b: number[], tol: number) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol;

/**
 * The same lattice? `{ same: true }` when the two numberings are one; `{ renumber }` when they differ only in the order and
 * direction of the axes; otherwise why not, in words. `mm`: how far a voxel may be from its place (the writer keeps six
 * decimals; a hundredth of a millimeter by default).
 */
export function sameLattice(from: Grid, to: Grid, mm = 0.01): { same: true } | { renumber: Renumbering } | { why: string } {
  const axis: number[] = [], flip: boolean[] = [];
  for (let a = 0; a < 3; a++) {
    const v = col(to.ijkToRAS, a);
    let found = -1, back = false;
    for (let b = 0; b < 3 && found < 0; b++) {
      if (axis.includes(b) || to.dims[a] !== from.dims[b]) continue;
      const w = col(from.ijkToRAS, b);
      // A step's own length times the grid's size is where a small difference shows: compared over the whole axis.
      const n = Math.max(1, to.dims[a] - 1);
      if (near(v.map((x) => x * n), w.map((x) => x * n), mm)) found = b;
      else if (near(v.map((x) => x * n), w.map((x) => -x * n), mm)) { found = b; back = true; }
    }
    if (found < 0) return { why: `its axis ${"ijk"[a]} (${to.dims[a]} voxels) is no axis of the other grid` };
    axis.push(found);
    flip.push(back);
  }
  // Where `to`'s first voxel is in `from`'s numbering, and that both put it in the same place.
  const at = [0, 0, 0];
  for (let a = 0; a < 3; a++) at[axis[a]] = flip[a] ? from.dims[axis[a]] - 1 : 0;
  const p = [0, 1, 2].map((r) => from.ijkToRAS[r * 4] * at[0] + from.ijkToRAS[r * 4 + 1] * at[1] + from.ijkToRAS[r * 4 + 2] * at[2] + from.ijkToRAS[r * 4 + 3]);
  const q = [to.ijkToRAS[3], to.ijkToRAS[7], to.ijkToRAS[11]];
  if (!near(p, q, mm)) return { why: `its first voxel lies ${Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]).toFixed(2)} mm from where the other grid puts it` };
  if (axis.every((b, a) => b === a) && flip.every((f) => !f)) return { same: true };
  return { renumber: { axis: axis as Renumbering["axis"], flip: flip as Renumbering["flip"] } };
}

/** A map on grid `from` (x fastest), renumbered onto grid `to` as `sameLattice` said. */
export function renumber<T extends Uint8Array | Uint16Array | Int16Array | Float32Array>(map: T, fromDims: readonly number[], r: Renumbering): T {
  const stride = [1, fromDims[0], fromDims[0] * fromDims[1]];
  const toDims = r.axis.map((b) => fromDims[b]);
  const step = [0, 1, 2].map((a) => (r.flip[a] ? -1 : 1) * stride[r.axis[a]]);
  let base = 0;
  for (let a = 0; a < 3; a++) if (r.flip[a]) base += (fromDims[r.axis[a]] - 1) * stride[r.axis[a]];
  const out = new (map.constructor as new (n: number) => T)(map.length);
  let o = 0;
  for (let k = 0; k < toDims[2]; k++) {
    const sk = base + k * step[2];
    for (let j = 0; j < toDims[1]; j++) {
      let s = sk + j * step[1];
      for (let i = 0; i < toDims[0]; i++, s += step[0]) out[o++] = map[s];
    }
  }
  return out;
}

/** CAN A DATABASE HOLD THIS GRID AS IT IS? (step 6 piece 4d; its critic, finding 2): DICOM's readers rebuild the slice step
 *  along the plane's normal (logic/readers/dicom-series.ts), so slices tilted off the normal (a gantry tilt kept in a
 *  file) come back straightened, their voxels moved. Nothing when the farthest slice stays within `mm`; otherwise how far
 *  it would move, in millimeters. */
export function slicesMoveBy(g: Grid, mm = 0.01): number | undefined {
  const i = col(g.ijkToRAS, 0), j = col(g.ijkToRAS, 1), k = col(g.ijkToRAS, 2);
  const n = [i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0]];
  const ln = Math.hypot(n[0], n[1], n[2]);
  if (!(ln > 0) || g.dims[2] < 2) return undefined;
  const along = (k[0] * n[0] + k[1] * n[1] + k[2] * n[2]) / ln;
  const off = Math.hypot(k[0] - along * n[0] / ln, k[1] - along * n[1] / ln, k[2] - along * n[2] / ln) * (g.dims[2] - 1);
  return off > mm ? off : undefined;
}
