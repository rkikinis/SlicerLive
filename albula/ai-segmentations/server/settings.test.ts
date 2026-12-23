// THE AI SEGMENTATIONS MODULE'S PART OF THE SETTINGS FILE AND THE IMPORT JOB'S SWITCH (AI-AT-IMPORT-PLAN.md step 7): the
// switch and its first time kept, with the part's version, refused when not one of them; other entries and parts kept; the
// switch off where Albula is tested unless asked, on or off as kept, its default otherwise; the first time written once.

import { assert, assertEquals, assertRejects } from "jsr:@std/assert";
import { readAiSegmentationsSettings, writeAiSegmentationsSettings } from "./settings.ts";
import { importJobSwitch, ON_BY_DEFAULT, startImportJobIfOn, testPlace } from "./import-switch.ts";
import type { AiSegmentationsSettings } from "./declaration.ts";
import type { Ask } from "./asks.ts";

Deno.test("ai segmentations settings: the import job's switch and first time kept in the module's part; refused when not one; others kept", async () => {
  const dir = Deno.env.get("ALBULA_SETTINGS_DIR");
  assert(dir, "the tests run with a settings folder of their own (ALBULA_SETTINGS_DIR)");
  const file = `${dir}/settings.json`;
  const before = await Deno.readTextFile(file).catch(() => undefined);
  try {
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 5, layout: 16 }, "ai-segmentations": { version: 1, later: "kept" } }));
    assertEquals(await readAiSegmentationsSettings(), { version: 1 });
    assertEquals(await writeAiSegmentationsSettings({ importJob: "on", importJobSince: "2026-12-17T22:30:00.000-05:00" }), { version: 1, importJob: "on", importJobSince: "2026-12-17T22:30:00.000-05:00" });
    const stored = JSON.parse(await Deno.readTextFile(file));
    assertEquals(stored["ai-segmentations"], { version: 1, later: "kept", importJob: "on", importJobSince: "2026-12-17T22:30:00.000-05:00" });
    assertEquals(stored.core, { version: 5, layout: 16 }, "another part left as it is");
    await assertRejects(() => writeAiSegmentationsSettings({ importJob: "maybe" as never }), Error, "switched on or off");
    await assertRejects(() => writeAiSegmentationsSettings({ importJobSince: "yesterday" }), Error, "not a time");
    await Deno.writeTextFile(file, JSON.stringify({ "ai-segmentations": { version: 1, importJob: true, importJobSince: "now" } }));
    assertEquals(await readAiSegmentationsSettings(), { version: 1 }, "not one of its values: left out");
    await Deno.writeTextFile(file, JSON.stringify({ "ai-segmentations": { version: 2 } }));
    await assertRejects(() => readAiSegmentationsSettings(), Error, "written by a newer Albula");
  } finally {
    if (before === undefined) await Deno.remove(file).catch(() => {});
    else await Deno.writeTextFile(file, before);
  }
});

Deno.test("the import job's switch: off where Albula is tested unless asked; as kept in Settings; its default; the first time written once", async () => {
  const was = { env: Deno.env.get("ALBULA_IMPORT_JOBS"), dir: Deno.env.get("ALBULA_SETTINGS_DIR") };
  let kept: AiSegmentationsSettings = { version: 1 };
  const writes: unknown[] = [];
  const settings = { read: async () => kept, write: async (c: Partial<AiSegmentationsSettings>) => {
    writes.push(c);
    kept = Object.fromEntries(Object.entries({ ...kept, ...c }).filter(([, v]) => v !== undefined)) as unknown as AiSegmentationsSettings;
    return kept;
  } };
  try {
    Deno.env.delete("ALBULA_IMPORT_JOBS");
    assertEquals(await importJobSwitch(settings), { on: false, why: "a settings folder of its own (a test)" });
    Deno.env.set("ALBULA_IMPORT_JOBS", "off");
    kept = { version: 1, importJob: "on" };
    assertEquals((await importJobSwitch(settings)).on, false);
    Deno.env.delete("ALBULA_IMPORT_JOBS");
    Deno.env.delete("ALBULA_SETTINGS_DIR");
    assertEquals(await importJobSwitch(settings), { on: true, why: "switched on in Settings" });
    kept = { version: 1, importJob: "off" };
    assertEquals(await importJobSwitch(settings), { on: false, why: "switched off in Settings" });
    kept = { version: 1 };
    assertEquals((await importJobSwitch(settings)).on, ON_BY_DEFAULT);
    // Off in Settings: its first time goes (the critic of steps 4-7, finding 4).
    kept = { version: 1, importJob: "off", importJobSince: "2026-12-01T00:00:00.000-05:00" };
    assertEquals(await startImportJobIfOn((() => async () => []) as unknown as Ask, settings, 1), undefined);
    assertEquals(kept, { version: 1, importJob: "off" });
    writes.length = 0;
    kept = { version: 1 };
    // A test's "on" runs only on databases in its own place, beside its settings folder (finding 13).
    const place = await Deno.makeTempDir({ prefix: "albula test place " });
    await Deno.mkdir(`${place}/settings`);
    await Deno.mkdir(`${place}/databases`);
    const elsewhere = await Deno.makeTempDir({ prefix: "albula databases " });
    Deno.env.set("ALBULA_SETTINGS_DIR", `${place}/settings`);
    Deno.env.set("ALBULA_IMPORT_JOBS", "on");
    assertEquals(await importJobSwitch(settings, elsewhere), { on: false, why: "ALBULA_IMPORT_JOBS=on, but this test's databases are not in its own place" });
    assertEquals(await importJobSwitch(settings, undefined), { on: false, why: "ALBULA_IMPORT_JOBS=on, but this test's databases are not in its own place" });
    assertEquals(await importJobSwitch(settings, `${place}/databases`), { on: true, why: "ALBULA_IMPORT_JOBS=on" });
    // A place outside this computer's temporary space (a settings folder in the home folder, say) is not a test's own.
    assertEquals(testPlace("/usr/settings", "/usr/bin"), undefined);
    await Deno.remove(place, { recursive: true });
    await Deno.remove(elsewhere);
    Deno.env.delete("ALBULA_SETTINGS_DIR");
    // Asked for: on; the first time written once, then kept.
    const ask = (() => async () => []) as unknown as Ask;
    const a = await startImportJobIfOn(ask, settings, 1);
    assert(a);
    a.stop();
    assertEquals(writes.length, 1);
    assert(typeof kept.importJobSince === "string");
    const b = await startImportJobIfOn(ask, settings, 1);
    b!.stop();
    assertEquals(writes.length, 1);
  } finally {
    if (was.env === undefined) Deno.env.delete("ALBULA_IMPORT_JOBS"); else Deno.env.set("ALBULA_IMPORT_JOBS", was.env);
    if (was.dir === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR"); else Deno.env.set("ALBULA_SETTINGS_DIR", was.dir);
  }
});
