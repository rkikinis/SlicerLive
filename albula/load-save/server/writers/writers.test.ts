// The NIfTI writer (As a file…, step 3b): a scan written and read back holds the same voxels and the same place; the small
// series from the databases' copy (read only). The NRRD writer's test moved with it to the I/O module (io/server/nrrd.test.ts).

import { readCopyVolume } from "../../../core/zarr-copy.ts";
import { assert, assertEquals, copyOf, SMALL } from "../../../core/testing.testing.ts";
import { writeNifti } from "./nifti.ts";

async function scan() {
  const v = await readCopyVolume(await copyOf(SMALL.database, SMALL.series), 0);
  assert(v.dtype === "<u2" || v.dtype === "<i2", v.dtype); // an MR: 16-bit whole numbers
  return { dims: v.dims, ijkToRAS: v.ijkToRAS, data: v.voxels as Uint16Array, dtype: v.dtype };
}

const sameBytes = (a: ArrayBufferView, b: ArrayBufferView) => {
  const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

Deno.test("writers: a scan as NIfTI reads back the same voxels, size and place", async () => {
  const v = await scan();
  const bytes = writeNifti(v), dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assertEquals([dv.getInt32(0, true), dv.getInt16(42, true), dv.getInt16(44, true), dv.getInt16(46, true), dv.getInt16(70, true), dv.getInt16(254, true)],
    [348, ...v.dims, v.dtype === "<u2" ? 512 : 4, 1]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) assert(Math.abs(dv.getFloat32(280 + r * 16 + c * 4, true) - Math.fround(v.ijkToRAS[r * 4 + c])) < 1e-6, `srow ${r},${c}`);
  assert(sameBytes(bytes.subarray(352), v.data), "the voxels are not the scan's");
});
