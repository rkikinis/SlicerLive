// The NRRD writer (the I/O module; moved from Load / Save's writers.test.ts, 2026-11-22): a scan written and read back holds
// the same voxels and the same place, raw and packed; the small series from the databases' copy (read only).

import { readCopyVolume } from "../../core/zarr-copy.ts";
import { assert, copyOf, SMALL } from "../../core/testing.testing.ts";
import { writeNrrd } from "./nrrd.ts";

async function scan() {
  const v = await readCopyVolume(await copyOf(SMALL.database, SMALL.series), 0);
  assert(v.dtype === "<u2" || v.dtype === "<i2", v.dtype); // an MR: 16-bit whole numbers
  return { dims: v.dims, ijkToRAS: v.ijkToRAS, data: v.voxels as Uint16Array, dtype: v.dtype };
}

const sameBytes = (a: ArrayBufferView, b: ArrayBufferView) => {
  const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

Deno.test("writers: a scan as NRRD, raw and packed, reads back the same voxels, size and place", async () => {
  const v = await scan();
  for (const encoding of ["raw", "gzip"] as const) {
    const bytes = await writeNrrd(v, { encoding });
    const end = new Uint8Array(bytes).findIndex((b, i) => b === 10 && bytes[i + 1] === 10);
    const header = new TextDecoder().decode(bytes.subarray(0, end));
    assert(header.includes(`sizes: ${v.dims.join(" ")}`) && header.includes(`type: ${v.dtype === "<u2" ? "ushort" : "short"}`) && header.includes(`encoding: ${encoding}`), header);
    assert(header.includes("space: right-anterior-superior"), header);
    // The place: the columns of ijkToRAS as the space directions, its last column as the origin.
    const col = (c: number) => [v.ijkToRAS[c], v.ijkToRAS[4 + c], v.ijkToRAS[8 + c]];
    const dirs = /space directions: (.*)/.exec(header)![1].match(/\(([^)]*)\)/g)!.map((p) => p.slice(1, -1).split(",").map(Number));
    for (let c = 0; c < 3; c++) dirs[c].forEach((x, i) => assert(Math.abs(x - col(c)[i]) < 1e-9, `direction ${c}`));
    const origin = /space origin: \(([^)]*)\)/.exec(header)![1].split(",").map(Number);
    origin.forEach((x, i) => assert(Math.abs(x - v.ijkToRAS[i * 4 + 3]) < 1e-9, "origin"));
    let body = bytes.subarray(end + 2);
    if (encoding === "gzip") body = new Uint8Array(await new Response(new Response(body as Uint8Array<ArrayBuffer>).body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    assert(sameBytes(body, v.data), `the ${encoding} voxels are not the scan's`);
  }
});
