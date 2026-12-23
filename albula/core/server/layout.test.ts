// THE VIEWS' LAYOUT'S ADDRESS (core/server/layout.ts; step 5 piece 4d): read, kept, a value that is not a layout refused.

import { assertEquals } from "jsr:@std/assert";
import { layoutAnswer } from "./layout.ts";

Deno.test("layout: the address reads what is kept, keeps a layout, refuses what is not one, says a store's failure in words", async () => {
  let kept: number | undefined;
  const a = layoutAnswer({ read: () => Promise.resolve(kept), write: (l) => { kept = l; return Promise.resolve(); } });
  const u = new URL("http://x/api/layout");
  const post = (body: unknown) => a(new Request(u, { method: "POST", body: JSON.stringify(body) }), u, []);
  assertEquals(await (await a(new Request(u), u, [])).json(), {});
  assertEquals((await post({ layout: 16 })).status, 200);
  assertEquals([kept, await (await a(new Request(u), u, [])).json()], [16, { layout: 16 }]);
  assertEquals((await post({ layout: "Four-Up" })).status, 400);
  assertEquals((await post({ layout: -1 })).status, 400);
  assertEquals(kept, 16, "nothing changed by a refusal");
  const broken = layoutAnswer({ read: () => Promise.reject(new Error("could not be read")), write: () => Promise.reject(new Error("could not be written")) });
  const r = await broken(new Request(u, { method: "POST", body: JSON.stringify({ layout: 3 }) }), u, []);
  assertEquals([r.status, (await r.json()).why], [409, "could not be written"]);
});

Deno.test("layout: the dragged boundary between the views, per layout: read beside the layout, kept, given back, a place outside 0.1 to 0.9 refused (2026-11-21)", async () => {
  let kept: number | undefined = 16;
  const splits: Record<string, number> = {};
  const a = layoutAnswer({
    read: () => Promise.resolve(kept), write: (l) => { kept = l; return Promise.resolve(); },
    readSplits: () => Promise.resolve({ ...splits }),
    writeSplit: (l, at) => { if (at === undefined) delete splits[String(l)]; else splits[String(l)] = at; return Promise.resolve(); },
  });
  const u = new URL("http://x/api/layout");
  const post = (body: unknown) => a(new Request(u, { method: "POST", body: JSON.stringify(body) }), u, []);
  assertEquals((await post({ split: { layout: 16, at: 0.6 } })).status, 200);
  assertEquals(await (await a(new Request(u), u, [])).json(), { layout: 16, splits: { "16": 0.6 } });
  assertEquals((await post({ split: { layout: 16, at: 0.95 } })).status, 400);
  assertEquals((await post({ split: { layout: "x", at: 0.5 } })).status, 400);
  assertEquals(splits, { "16": 0.6 }, "nothing changed by a refusal");
  assertEquals((await post({ split: { layout: 16 } })).status, 200);
  assertEquals(await (await a(new Request(u), u, [])).json(), { layout: 16 });
  // A server whose store keeps no boundaries says so as "not here", as for an address it does not answer.
  const plain = layoutAnswer({ read: () => Promise.resolve(undefined), write: () => Promise.resolve() });
  assertEquals((await plain(new Request(u, { method: "POST", body: JSON.stringify({ split: { layout: 3, at: 0.5 } }) }), u, [])).status, 404);
});
