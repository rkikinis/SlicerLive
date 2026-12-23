// THE SEGMENTATIONS MODULE'S PART OF THE SETTINGS FILE AND ITS ADDRESS (step 6 piece 4, third part): the color scheme kept,
// read back, refused when it is not one; the address reads and writes it; the part's other entries and other parts kept.

import { assert, assertEquals, assertRejects } from "jsr:@std/assert";
import { readSegmentationsSettings, writeColorScheme } from "./settings.ts";
import { claimSegmentations } from "./addresses.ts";
import { Addresses } from "../../core/server/addresses.ts";

Deno.test("segmentations settings: the color scheme kept in the module's part, with its version; refused when not a scheme; others kept", async () => {
  const dir = Deno.env.get("ALBULA_SETTINGS_DIR");
  assert(dir, "the tests run with a settings folder of their own (ALBULA_SETTINGS_DIR)");
  const file = `${dir}/settings.json`;
  const before = await Deno.readTextFile(file).catch(() => undefined);
  try {
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 5, layout: 16 }, segmentations: { version: 1, later: "kept" } }));
    assertEquals(await readSegmentationsSettings(), { version: 1 });
    assertEquals(await writeColorScheme(2), { version: 1, colorScheme: 2 });
    const stored = JSON.parse(await Deno.readTextFile(file));
    assertEquals(stored.segmentations, { version: 1, later: "kept", colorScheme: 2 });
    assertEquals(stored.core, { version: 5, layout: 16 }, "another part left as it is");
    await assertRejects(() => writeColorScheme(0), Error, "not one of the color schemes");
    await Deno.writeTextFile(file, JSON.stringify({ segmentations: { version: 1, colorScheme: "v4" } }));
    assertEquals(await readSegmentationsSettings(), { version: 1 }, "not a scheme: left out");
    await Deno.writeTextFile(file, JSON.stringify({ segmentations: { version: 2 } }));
    await assertRejects(() => readSegmentationsSettings(), Error, "written by a newer Albula");
  } finally {
    if (before === undefined) await Deno.remove(file).catch(() => {});
    else await Deno.writeTextFile(file, before);
  }
});

Deno.test("segmentations address: api/segmentations/colors reads what is kept, keeps a scheme, refuses what is not one", async () => {
  let kept: number | undefined;
  const t = new Addresses();
  claimSegmentations(t, { read: () => Promise.resolve(kept), write: (n) => { kept = n; return Promise.resolve(); } });
  const found = t.find(["api", "segmentations", "colors"])!;
  const answer = found.claim.answer;
  const u = new URL("http://x/api/segmentations/colors");
  assertEquals(await (await answer(new Request(u), u, ["colors"])).json(), {});
  assertEquals((await answer(new Request(u, { method: "POST", body: JSON.stringify({ scheme: 3 }) }), u, ["colors"])).status, 200);
  assertEquals([kept, await (await answer(new Request(u), u, ["colors"])).json()], [3, { scheme: 3 }]);
  assertEquals((await answer(new Request(u, { method: "POST", body: JSON.stringify({ scheme: "v4" }) }), u, ["colors"])).status, 400);
  assertEquals((await answer(new Request(u), u, ["other"])).status, 404);
});
