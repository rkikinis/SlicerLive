// A SEGMENTATION READ BY THE PAGE: ITS WORKING COPY FIRST, ITS FILE AS THE WAY BACK (database/page/requests.ts
// readSegmentation; LABELS-COPY-PLAN.md step 2). The server and the core's reader of copies are stood in for: with a
// valid copy the file is not asked for and what comes back is a reading's shape; with none, the file as before; a copy
// the reader cannot read is said to the server with the fallback ("copy=again"); without a reader of copies the page
// asks for the file at once.

import { assert, assertEquals } from "../core/testing.testing.ts";
import { readSegmentation, useLabelCopies } from "../database/page/requests.ts";

const dims: [number, number, number] = [4, 3, 2], n = 24;
const grid = { dims, ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
const structures = [{ value: 1, label: "Liver", codes: {}, color: [1, 0, 0], empty: false }];

function server(copy: { ok: boolean; copy?: string; why?: string }): { asked: string[]; gone(): void } {
  const asked: string[] = [];
  const before = globalThis.fetch, hadLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { value: { href: "http://albula.test/door/" }, configurable: true });
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    asked.push(url.pathname.replace("/door/api/databases/", "") + url.search);
    if (url.pathname.includes("/segmentation-copy/")) return Promise.resolve(Response.json(copy));
    if (url.pathname.includes("/segmentation/")) {
      const head = new TextEncoder().encode(JSON.stringify({ ok: true, layers: 1, structures, notes: [], ms: 5 }));
      const out = new Uint8Array(4 + head.length + n);
      new DataView(out.buffer).setUint32(0, head.length, true);
      out.set(head, 4);
      out[4 + head.length + 3] = 1;
      return Promise.resolve(new Response(out, { headers: { "content-type": "application/octet-stream" } }));
    }
    return Promise.resolve(new Response("not stood in for", { status: 404 }));
  }) as typeof fetch;
  return { asked, gone: () => {
    globalThis.fetch = before;
    useLabelCopies(undefined);
    if (hadLocation) Object.defineProperty(globalThis, "location", hadLocation); else delete (globalThis as { location?: unknown }).location;
  } };
}

Deno.test("a segmentation read by the page: a valid working copy is read and the file is not asked for; what comes back is a reading's", async () => {
  const s = server({ ok: true, copy: "label-copies/Main/2.25.7.zarr/" });
  try {
    const read: string[] = [];
    const map = new Uint8Array(n);
    map[5] = 1;
    useLabelCopies((copy) => { read.push(copy.href); return Promise.resolve({ layers: [map], structures, notes: ["n"], writtenBy: "Albula 2", stats: { ms: 3 } }); });
    const r = await readSegmentation("Main", "2.25.7", grid);
    assert(r.ok, JSON.stringify(r));
    assertEquals(s.asked, ["Main/segmentation-copy/2.25.7"]);
    assertEquals(read, ["http://albula.test/door/label-copies/Main/2.25.7.zarr/"]);
    assertEquals([r.layers[0], r.structures, r.notes, r.writtenBy], [map, structures, ["n"], "Albula 2"]);
    assert(typeof r.ms === "number" && !("stats" in r));
  } finally { s.gone(); }
});

Deno.test("a segmentation read by the page: with no valid copy the file is read as before; a copy that cannot be read is said to the server with the fallback; with no reader of copies only the file is asked for", async () => {
  // None valid (none yet, stale, another grid): the file, with no word about the copy.
  let s = server({ ok: false, why: "this segmentation has no working copy yet" });
  try {
    useLabelCopies(() => Promise.reject(new Error("never asked")));
    const r = await readSegmentation("Main", "2.25.7", grid);
    assert(r.ok && r.layers[0][3] === 1);
    assertEquals(s.asked, ["Main/segmentation-copy/2.25.7", "Main/segmentation/2.25.7"]);
  } finally { s.gone(); }
  // A copy the reader cannot read: the file, and the server is told to make the copy again.
  s = server({ ok: true, copy: "label-copies/Main/2.25.7.zarr/" });
  const warn = console.warn;
  const warned: string[] = [];
  console.warn = (...a: unknown[]) => { warned.push(a.join(" ")); };
  try {
    useLabelCopies(() => Promise.reject(new Error("This segmentation's working copy is damaged (piece 0.0.0 of its label map 0 is missing).")));
    const r = await readSegmentation("Main", "2.25.7", grid);
    assert(r.ok && r.layers[0][3] === 1);
    assertEquals(s.asked, ["Main/segmentation-copy/2.25.7", "Main/segmentation/2.25.7?copy=again"]);
    assert(warned.length === 1 && /could not be read, its file is read instead/.test(warned[0]), warned.join("; "));
  } finally { console.warn = warn; s.gone(); }
  // No reader of copies (a page without the core's): the file at once.
  s = server({ ok: true, copy: "label-copies/Main/2.25.7.zarr/" });
  try {
    const r = await readSegmentation("Main", "2.25.7", grid);
    assert(r.ok);
    assertEquals(s.asked, ["Main/segmentation/2.25.7"]);
  } finally { s.gone(); }
});
