// The page's reading of a segmentation answer (database/page/requests.ts readSegmentation; critic 2026-11-21, step 6 piece 1,
// finding 9): the bytes as the server sends them (database/server/segmentation.ts segmentationStream), a refusal, and an answer
// cut short. The server's side of the same bytes: database/server/segmentation.test.ts.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { readSegmentation } from "./requests.ts";

const grid = { dims: [2, 2, 2] as [number, number, number], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };

function answer(head: Record<string, unknown>, maps: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const h = new TextEncoder().encode(JSON.stringify(head));
  const out = new Uint8Array(4 + h.length + maps.reduce((n, m) => n + m.length, 0));
  new DataView(out.buffer).setUint32(0, h.length, true);
  out.set(h, 4);
  let at = 4 + h.length;
  for (const m of maps) { out.set(m, at); at += m.length; }
  return out;
}

async function withServer<T>(reply: () => Response, work: () => Promise<T>): Promise<{ got: T; asked: Request[] }> {
  const g = globalThis as unknown as { fetch: typeof fetch };
  const was = g.fetch, place = Object.getOwnPropertyDescriptor(globalThis, "location");
  const asked: Request[] = [];
  g.fetch = ((input: RequestInfo | URL, init?: RequestInit) => { asked.push(new Request(input, init)); return Promise.resolve(reply()); }) as typeof fetch;
  Object.defineProperty(globalThis, "location", { value: new URL("http://127.0.0.1:1/x/"), configurable: true });
  try {
    return { got: await work(), asked };
  } finally {
    g.fetch = was;
    if (place) Object.defineProperty(globalThis, "location", place);
    else delete (globalThis as Record<string, unknown>).location;
  }
}

Deno.test("a segmentation's answer read on the page: its head and each label map, each its own copy; the grid sent", async () => {
  const a = new Uint8Array([0, 1, 1, 0, 2, 0, 0, 1]), b = new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0]);
  const head = { ok: true, layers: 2, structures: [{ value: 1, label: "liver", codes: {}, color: [1, 0, 0], empty: false }], notes: [], ms: 3 };
  const { got, asked } = await withServer(() => new Response(answer(head, [a, b]), { headers: { "content-type": "application/octet-stream" } }), () => readSegmentation("Test Data", "2.25.9", grid));
  assert(got.ok, JSON.stringify(got));
  assertEquals(got.layers, [a, b]);
  assert(got.layers[0].buffer !== got.layers[1].buffer);
  assertEquals(got.structures[0].label, "liver");
  assertEquals(new URL(asked[0].url).pathname, "/x/api/databases/Test%20Data/segmentation/2.25.9");
  assertEquals(await asked[0].json(), grid);
});

Deno.test("a refusal is said as the module said it; an answer cut short or unreadable is said in plain words", async () => {
  const refused = await withServer(() => Response.json({ ok: false, why: "This series is not a segmentation." }, { status: 422 }), () => readSegmentation("D", "s", grid));
  assertEquals(refused.got, { ok: false, why: "This series is not a segmentation." });
  const short = answer({ ok: true, layers: 1, structures: [], notes: [], ms: 1 }, [new Uint8Array(7)]);
  const cut = await withServer(() => new Response(short, { headers: { "content-type": "application/octet-stream" } }), () => readSegmentation("D", "s", grid));
  assertEquals(cut.got, { ok: false, why: "The segmentation did not arrive whole; open the scene again." });
  const junk = await withServer(() => new Response(new Uint8Array([3, 0, 0, 0, 1, 2, 3]), { headers: { "content-type": "application/octet-stream" } }), () => readSegmentation("D", "s", grid));
  assertEquals(junk.got, { ok: false, why: "The segmentation did not arrive whole; open the scene again." });
});
