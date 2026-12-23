// HOW ALBULA LOOKS, ITS ADDRESS (core/server/appearance.ts; Ron, 2026-11-20: the pictures' size a setting): read, kept, a
// size not offered refused, a store's failure said in words.

import { assertEquals } from "jsr:@std/assert";
import { appearanceAnswer } from "./appearance.ts";

Deno.test("appearance: the address reads the pictures' size kept, keeps one offered, refuses one not offered, says a store's failure in words", async () => {
  let kept: number | undefined;
  let start: "last" | { id: string; title: string } | undefined;
  let bg: string | undefined;
  const a = appearanceAnswer({ read: () => Promise.resolve(kept), write: (n) => { kept = n; return Promise.resolve(); }, readStart: () => Promise.resolve(start), writeStart: (v) => { start = v; return Promise.resolve(); },
    readBackground: () => Promise.resolve(bg), writeBackground: (n) => { bg = n; return Promise.resolve(); } });
  const u = new URL("http://x/api/appearance");
  const post = (body: unknown) => a(new Request(u, { method: "POST", body: JSON.stringify(body) }), u, []);
  assertEquals(await (await a(new Request(u), u, [])).json(), {});
  assertEquals((await post({ iconSize: 32 })).status, 200);
  assertEquals([kept, await (await a(new Request(u), u, [])).json()], [32, { iconSize: 32 }]);
  assertEquals((await post({ iconSize: 20 })).status, 400);
  assertEquals((await post({ iconSize: 16 })).status, 200, "the small size kept");
  assertEquals((await post({ iconSize: 32 })).status, 200);
  assertEquals((await post({ iconSize: "32" })).status, 400);
  assertEquals(kept, 32, "nothing changed by a refusal");
  // THE MODULE ALBULA STARTS IN (2026-11-25), beside the size: the one used last, a module with its name, none again (null);
  // one that is not a module refused; the size untouched by it.
  assertEquals((await post({ startModule: "last" })).status, 200);
  assertEquals(await (await a(new Request(u), u, [])).json(), { iconSize: 32, startModule: "last" });
  assertEquals((await post({ startModule: { id: "add-data", title: "Load / Save" } })).status, 200);
  assertEquals(start, { id: "add-data", title: "Load / Save" });
  assertEquals((await post({ startModule: "welcome" })).status, 400);
  assertEquals((await post({ startModule: { id: "<b>", title: "x" } })).status, 400);
  assertEquals(start, { id: "add-data", title: "Load / Save" }, "nothing changed by a refusal");
  assertEquals((await post({ startModule: null })).status, 200);
  assertEquals([start, kept, await (await a(new Request(u), u, [])).json()], [undefined, 32, { iconSize: 32 }]);
  // THE 3D VIEWS' BACKGROUND (CORE-DESIGN-PLAN.md, seventh draft, piece A9): kept and read back beside the rest; one that is
  // not of the three refused, nothing changed.
  assertEquals((await post({ background3d: "black" })).status, 200);
  assertEquals([bg, await (await a(new Request(u), u, [])).json()], ["black", { iconSize: 32, background3d: "black" }]);
  assertEquals((await post({ background3d: "purple" })).status, 400);
  assertEquals((await post({ background3d: 1 })).status, 400);
  assertEquals([bg, kept], ["black", 32], "nothing changed by a refusal");
  const broken = appearanceAnswer({ read: () => Promise.reject(new Error("could not be read")), write: () => Promise.reject(new Error("could not be written")), readStart: () => Promise.reject(new Error("could not be read")), writeStart: () => Promise.reject(new Error("could not be written")),
    readBackground: () => Promise.reject(new Error("could not be read")), writeBackground: () => Promise.reject(new Error("could not be written")) });
  const r = await broken(new Request(u, { method: "POST", body: JSON.stringify({ iconSize: 24 }) }), u, []);
  assertEquals([r.status, (await r.json()).why], [409, "could not be written"]);
  const r2 = await broken(new Request(u, { method: "POST", body: JSON.stringify({ startModule: "last" }) }), u, []);
  assertEquals([r2.status, (await r2.json()).why], [409, "could not be written"]);
  const r3 = await broken(new Request(u, { method: "POST", body: JSON.stringify({ background3d: "white" }) }), u, []);
  assertEquals([r3.status, (await r3.json()).why], [409, "could not be written"]);
});
