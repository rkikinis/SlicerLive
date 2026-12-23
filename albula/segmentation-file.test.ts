// SAVE AS… FOR SEGMENTATIONS, THE SERVER'S HALF (load-save/server/segmentation-file.ts with the I/O module's writers; step 6 piece 5d; here, outside both modules, as a test that uses two): the request read and checked; a
// .seg.nrrd, an STL and an OBJ written at the top of a Downloads folder (a temporary one here) by the I/O module's writers,
// never over a file there; a request that is not one refused in words.

import { assert, assertEquals } from "jsr:@std/assert";
import { makeSegmentationFile, readRequest, saveSegmentationFile } from "./load-save/server/segmentation-file.ts";
import { writeSegNrrd } from "./io/server/seg-nrrd-write.ts";
import { writeSurfaces } from "./io/server/surfaces.ts";

const dims = [8, 8, 6], n = 8 * 8 * 6;
const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1];
function request(format: string, o: Record<string, unknown> = {}): Uint8Array {
  const l = new Uint8Array(n);
  for (let k = 1; k < 5; k++) for (let j = 2; j < 6; j++) for (let i = 2; i < 6; i++) l[i + 8 * (j + 8 * k)] = 3;
  const h = new TextEncoder().encode(JSON.stringify({ format, name: "AI result of CT", closed: true, parts: [{ dims, ijkToRAS, structures: [{ labelValue: 3, name: "Liver", color: [0.8, 0.2, 0.1] }] }], ...o }));
  const out = new Uint8Array(4 + h.length + n);
  new DataView(out.buffer).setUint32(0, h.length, true);
  out.set(h, 4);
  out.set(l, 4 + h.length);
  return out;
}
const w = { segNrrd: writeSegNrrd, surfaces: writeSurfaces };

Deno.test("a segmentation's file: .seg.nrrd, STL and OBJ written at the top of Downloads, never over a file; a name in another alphabet called Segmentation; Stop; a request that is not one refused", async () => {
  const dl = await Deno.makeTempDir({ prefix: "albula downloads " });
  try {
    const a = await saveSegmentationFile(dl, request("seg-nrrd"), w);
    assert(!("error" in a), JSON.stringify(a));
    assertEquals([a.name, a.note], ["AI_result_of_CT.seg.nrrd", "1 structure"]);
    const b = await saveSegmentationFile(dl, request("seg-nrrd"), w);
    assert(!("error" in b) && b.name !== a.name, JSON.stringify(b));
    const s = await saveSegmentationFile(dl, request("stl"), w);
    assert(!("error" in s) && s.name === "AI_result_of_CT.stl" && s.note === "1 structure, closed for 3D printing", JSON.stringify(s));
    const o = await saveSegmentationFile(dl, request("obj", { closed: false }), w);
    assert(!("error" in o) && o.name === "AI_result_of_CT.obj" && !/closed/.test(o.note), JSON.stringify(o));
    assert((await Deno.readTextFile(`${dl}/AI_result_of_CT.obj`)).includes("Liver"));
    assertEquals(await saveSegmentationFile(dl, request("png"), w), { error: "The segmentation sent could not be read; nothing was saved." });
    // A name in another alphabet: "Segmentation", not "Volume" (the 5d-1 critic, finding 6).
    const jp = await saveSegmentationFile(dl, request("seg-nrrd", { name: "肝臓セグメント" }), w);
    assert(!("error" in jp) && jp.name === "Segmentation.seg.nrrd", JSON.stringify(jp));
    // Stopped before it began: nothing written.
    const stop = new AbortController();
    stop.abort();
    assertEquals(await saveSegmentationFile(dl, request("stl"), w, stop.signal), { error: "Cancelled; nothing was saved." });
    assertEquals(readRequest(request("seg-nrrd").slice(0, -1)), { why: "The segmentation sent could not be read; nothing was saved." });
  } finally {
    await Deno.remove(dl, { recursive: true });
  }
});

Deno.test("a segmentation's file made for the system's Save panel (piece 5e): the same bytes as the file written in Downloads, its name and note; Cancel before it is made", async () => {
  const dl = await Deno.makeTempDir({ prefix: "albula downloads " });
  try {
    for (const [format, file] of [["seg-nrrd", "AI_result_of_CT.seg.nrrd"], ["seg-nrrd-gz", "AI_result_of_CT.seg.nrrd"], ["obj", "AI_result_of_CT.obj"]]) {
      const made = await makeSegmentationFile(request(format), w);
      assert(!("error" in made), JSON.stringify(made));
      assertEquals(made.file, file);
      const all = new Uint8Array(made.bytes);
      let at = 0;
      for (const c of made.chunks) { all.set(c, at); at += c.length; }
      assertEquals(at, made.bytes);
      const saved = await saveSegmentationFile(dl, request(format), w);
      assert(!("error" in saved), JSON.stringify(saved));
      assertEquals(saved.note, made.note);
      // The .seg.nrrd packed differs only where gzip stamps nothing: the bytes are the same.
      assertEquals(all, await Deno.readFile(`${dl}/${saved.name}`), format);
    }
    const stop = new AbortController();
    stop.abort();
    assertEquals(await makeSegmentationFile(request("seg-nrrd"), w, stop.signal), { error: "Cancelled; nothing was saved." });
  } finally {
    await Deno.remove(dl, { recursive: true });
  }
});
