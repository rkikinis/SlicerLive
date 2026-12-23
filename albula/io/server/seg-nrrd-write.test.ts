// A SEGMENTATION WRITTEN AS A .seg.nrrd, AND ITS SURFACES AS STL AND OBJ (seg-nrrd-write.ts, surfaces.ts; step 6 piece 5d):
// the file read back by the I/O module's own reader gives the same label map and names; Slicer's keys as its reader needs
// them (segments in order, layer 0, extents); a gap in the label values loses nothing. The surfaces: a sphere and a cube
// give triangles; the OBJ names and colors each structure; closed adds the caps where the scan cuts a structure off.

import { assert, assertEquals } from "jsr:@std/assert";
import { writeSegNrrd } from "./seg-nrrd-write.ts";
import { readSegNrrdHere } from "./seg-nrrd.ts";
import { writeSurfaces } from "./surfaces.ts";

const dims: [number, number, number] = [12, 10, 8];
const ijkToRAS = [0.8, 0, 0, -5, 0, 0.8, 0, 3, 0, 0, 1.5, 7, 0, 0, 0, 1];
function labels(): Uint8Array {
  const l = new Uint8Array(12 * 10 * 8);
  for (let k = 0; k < 8; k++) for (let j = 0; j < 10; j++) for (let i = 0; i < 12; i++) {
    const o = i + 12 * (j + 10 * k);
    if (Math.hypot(i - 4, j - 5, k - 4) < 3) l[o] = 1;
    if (i >= 8 && j >= 2 && j < 8 && k >= 0 && k < 6) l[o] = 7;
  }
  return l;
}
const structures = [{ labelValue: 1, name: "Liver", color: [0.8, 0.3, 0.2] as [number, number, number] }, { labelValue: 7, name: "Kidney, left", color: [0.2, 0.5, 0.9] as [number, number, number] }];

Deno.test(".seg.nrrd: written, read back the same, raw and packed; Slicer's keys in order with layer and extent", async () => {
  const top = await Deno.makeTempDir({ prefix: "albula seg nrrd " });
  try {
    for (const packed of [false, true]) {
      const parts = await writeSegNrrd({ labels: labels(), dims, ijkToRAS, structures }, packed);
      const file = `${top}/x${packed ? "-gz" : ""}.seg.nrrd`;
      await Deno.writeFile(file, new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer()));
      const head = new TextDecoder().decode(parts[0]);
      for (const k of ["Segment0_ID:=Segment_1", "Segment0_Layer:=0", "Segment1_LabelValue:=7", "Segment1_Name:=Kidney, left", "Segment1_Extent:=8 11 2 7 0 5", `encoding: ${packed ? "gzip" : "raw"}`]) assert(head.includes(k), k);
      const r = await readSegNrrdHere(file, { dims, ijkToRAS });
      assert(r.ok, JSON.stringify(r));
      assertEquals(r.structures.map((s) => [s.name, s.fileValue]), [["Liver", 1], ["Kidney, left", 7]]);
      // The reader numbers the values in its table's order (1, 2): the same voxels.
      const back = r.layers[0], want = labels();
      assert(back.every((v, i) => (v === 0) === (want[i] === 0) && (v === 0 || (v === 1) === (want[i] === 1))));
    }
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("surfaces: STL and OBJ of two structures; the OBJ names and colors each; closed caps the cube cut off at the scan's edge", async () => {
  const s = structures.map((x) => ({ label: x.labelValue, name: x.name, color: [...x.color] }));
  const stl = await writeSurfaces([{ labels: labels(), dims, ijkToRAS, structures: s }], { format: "stl", name: "test", closed: false });
  assert(stl.ok && stl.structures === 2 && stl.triangles > 50, JSON.stringify(stl.ok ? { s: stl.structures, t: stl.triangles } : stl));
  const bytes = new Uint8Array(await new Blob(stl.chunks as BlobPart[]).arrayBuffer());
  assertEquals(new DataView(bytes.buffer).getUint32(80, true), stl.triangles);
  assertEquals(bytes.byteLength, 84 + 50 * stl.triangles);
  const closed = await writeSurfaces([{ labels: labels(), dims, ijkToRAS, structures: s }], { format: "stl", name: "test", closed: true });
  assert(closed.ok && closed.triangles > stl.triangles, "the cube touching the scan's edge gets its cap");
  const obj = await writeSurfaces([{ labels: labels(), dims, ijkToRAS, structures: s, prefix: "AI result" }], { format: "obj", name: "test", closed: true });
  assert(obj.ok);
  const text = new TextDecoder().decode(new Uint8Array(await new Blob(obj.chunks as BlobPart[]).arrayBuffer()));
  const names = [...text.matchAll(/^o (.*)$/gm)].map((m) => m[1]);
  assertEquals(names.length, 2, names.join(" | "));
  assert(names[0].includes("Liver") && names[0].includes("AI result") && names[1].includes("Kidney"), names.join(" | "));
  const none = await writeSurfaces([{ labels: new Uint8Array(12 * 10 * 8), dims, ijkToRAS, structures: s }], { format: "stl", name: "x", closed: false });
  assertEquals(none, { ok: false, why: "The structures chosen have no voxels, so there are no surfaces to save." });
});
