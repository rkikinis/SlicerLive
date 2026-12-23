// The volume the NIfTI writer takes (step 3b: As a file…; the NRRD writer moved to the I/O module on 2026-11-22, io/server/nrrd.ts, with its own copy of this type; version 1's logic/readers/nifti.ts Volume, the
// fields the writers read).

/** What the writers take: a volume's voxels (C order: x fastest), its size, its place (ijkToRAS, 16 values, row by row),
 *  its type (the copy's dtype string, "<i2" and the like), and its name. */
export interface Volume {
  dims: [number, number, number];
  ijkToRAS: number[];
  data: Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array | Float64Array;
  dtype: string;
  name?: string;
}
