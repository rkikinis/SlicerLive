// THE MODULES READ AT START, AND WHICH RUN (core/server/modules.ts; Ron, 2026-11-10/11 and 2026-11-17, "A": a module
// switched off at the next start, those needing it with it, after the person is shown which).

import { assert, assertEquals, assertRejects } from "jsr:@std/assert";
import { type ModulesFile, modulesAnswer, needing, offProblem, readModules, whatRuns } from "./modules.ts";
import { readCoreSettings, writeBackground3D, writeIconSize, writeLayout, writeLogDays, writeSplit, writeStartModule, writeSwitchedOff } from "./settings.ts";

const mod = (id: string, title: string, needs: string[] = []) => ({ id, title, halves: ["page" as const], offers: {}, asks: {}, needs });
const FILE: ModulesFile = { version: 1, modules: [
  mod("database", "Databases"), mod("load-save", "Load / Save", ["database", "scenes"]), mod("scenes", "Scenes", ["database"]),
] };

Deno.test("modules: every module runs when none is switched off", () => {
  assertEquals(whatRuns(FILE, []), { on: ["database", "load-save", "scenes"], notRunning: [], unknown: [] });
});

Deno.test("modules: a module switched off takes those needing it down with it, each with its reason in words", () => {
  const r = whatRuns(FILE, ["database"]);
  assertEquals(r.on, []);
  assertEquals(r.notRunning, [
    { id: "database", title: "Databases", why: "it is switched off in Settings" },
    { id: "load-save", title: "Load / Save", why: "it needs Databases and Scenes, which do not run" },
    { id: "scenes", title: "Scenes", why: "it needs Databases, which does not run" },
  ]);
  assertEquals(whatRuns(FILE, ["load-save"]).on, ["database", "scenes"], "switching off a module needed by none leaves the rest");
});

Deno.test("modules: a module always on (the I/O module; Ron, 2026-11-22, 19:32, \"Always on, no switch\") runs whatever the settings name, and a list switching it off is refused in words", () => {
  const file: ModulesFile = { version: 1, modules: [
    { id: "io", title: "Format repository", halves: ["server"], offers: { server: { "read a ranked store": 1 } }, asks: {}, needs: [], alwaysOn: true },
    { id: "database", title: "Databases", halves: ["server", "page"], offers: {}, asks: { server: { "read a ranked store": 1 } }, needs: ["io"] },
  ] };
  assertEquals(whatRuns(file, ["io"]), { on: ["io", "database"], notRunning: [], unknown: [] });
  assertEquals(offProblem(file, ["io", "database"]), "Format repository is always on: every module may need it.");
  assertEquals(offProblem(file, ["database"]), undefined);
});

Deno.test("modules: a module this Albula lacks, named in the settings, is kept aside", () => {
  const r = whatRuns(FILE, ["diffusion"]);
  assertEquals(r.on, ["database", "load-save", "scenes"]);
  assertEquals(r.unknown, ["diffusion"]);
});

Deno.test("modules: the modules needing one, down the chain; a list to switch off is refused unless it holds them all", () => {
  assertEquals(needing(FILE, "database"), ["load-save", "scenes"]);
  assertEquals(needing(FILE, "scenes"), ["load-save"]);
  assertEquals(needing(FILE, "load-save"), []);
  assertEquals(offProblem(FILE, ["database"]), "Load / Save and Scenes need Databases: switching off Databases switches them off too.");
  assertEquals(offProblem(FILE, ["database", "scenes", "load-save"]), undefined);
  assertEquals(offProblem(FILE, ["nonesuch"]), "This Albula has no module “nonesuch”.");
});

Deno.test("modules: the build's list is read, and one that is missing, odd or naming an unlisted need is refused in words", async () => {
  const dir = await Deno.makeTempDir({ prefix: "albula modules " });
  try {
    await assertRejects(() => readModules(dir), Error, "the build left no list of its modules");
    await Deno.writeTextFile(`${dir}/modules.json`, "{");
    await assertRejects(() => readModules(dir), Error, "cannot be read; build Albula again");
    await Deno.writeTextFile(`${dir}/modules.json`, JSON.stringify({ version: 2, modules: [] }));
    await assertRejects(() => readModules(dir), Error, "is not one this Albula reads");
    await Deno.writeTextFile(`${dir}/modules.json`, JSON.stringify({ version: 1, modules: [mod("scenes", "Scenes", ["database"])] }));
    await assertRejects(() => readModules(dir), Error, "Scenes needs a module it does not list (database)");
    // Exactly what the build writes (critic 2026-11-17, finding 11): one module twice, or its services not a list of names
    // with versions, refused.
    await Deno.writeTextFile(`${dir}/modules.json`, JSON.stringify({ version: 1, modules: [mod("scenes", "Scenes"), mod("scenes", "Scenes again")] }));
    await assertRejects(() => readModules(dir), Error, "names a module twice");
    for (const bad of [{ offers: null }, { asks: { page: { "x": "1" } } }, { offers: { elsewhere: {} } }]) {
      await Deno.writeTextFile(`${dir}/modules.json`, JSON.stringify({ version: 1, modules: [{ ...mod("scenes", "Scenes"), ...bad }] }));
      await assertRejects(() => readModules(dir), Error, "is not one this Albula reads", JSON.stringify(bad));
    }
    await Deno.writeTextFile(`${dir}/modules.json`, JSON.stringify(FILE));
    assertEquals(await readModules(dir), FILE);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("modules: the core's part of the settings keeps the modules switched off, with its version, and refuses a part it cannot read", async () => {
  const dir = Deno.env.get("ALBULA_SETTINGS_DIR");
  assert(dir, "the tests run with a settings folder of their own (ALBULA_SETTINGS_DIR)");
  const file = `${dir}/settings.json`;
  const before = await Deno.readTextFile(file).catch(() => undefined);
  try {
    await Deno.writeTextFile(file, JSON.stringify({ "load-save": { version: 1, downloads: "~/x" }, core: { version: 1, later: "kept" } }));
    assertEquals(await readCoreSettings(), { version: 7 }, "version 1 read as version 7: no layout, no size, no boundary, no startup module stored");
    await writeSwitchedOff(["load-save", "load-save"]);
    const stored = JSON.parse(await Deno.readTextFile(file));
    assertEquals(stored.core, { version: 7, later: "kept", off: ["load-save"] }, "an entry this code does not know is kept; written as version 7");
    assertEquals(stored["load-save"], { version: 1, downloads: "~/x" }, "another module's part is left as it is");
    await writeSwitchedOff([]);
    assertEquals(JSON.parse(await Deno.readTextFile(file)).core, { version: 7, later: "kept" });
    // THE LAYOUT (version 2, step 5 piece 4d): kept beside the modules switched off; one that is not a layout not read.
    await writeSwitchedOff(["load-save"]);
    assertEquals(await writeLayout(16), { version: 7, off: ["load-save"], layout: 16 });
    assertEquals(JSON.parse(await Deno.readTextFile(file)).core, { version: 7, later: "kept", off: ["load-save"], layout: 16 });
    await assertRejects(() => writeLayout(-1), Error, "not one of the layouts");
    // THE PICTURES' SIZE (version 3, Ron, 2026-11-20): kept beside the rest; a size not offered refused, and not read.
    assertEquals(await writeIconSize(32), { version: 7, off: ["load-save"], layout: 16, iconSize: 32 });
    await assertRejects(() => writeIconSize(20), Error, "not one of the sizes");
    assertEquals((await writeIconSize(16)).iconSize, 16, "the small size kept");
    await writeIconSize(32);
    assertEquals((await readCoreSettings()).iconSize, 32, "nothing changed by a refusal");
    // THE 3D VIEWS' BACKGROUND (version 7, CORE-DESIGN-PLAN.md piece A9): kept beside the rest and read back; one not of the
    // three refused, and left out when read.
    assertEquals((await writeBackground3D("black")).background3d, "black");
    assertEquals(JSON.parse(await Deno.readTextFile(file)).core.background3d, "black");
    await assertRejects(() => writeBackground3D("purple"), Error, "not one of the backgrounds");
    assertEquals((await readCoreSettings()).background3d, "black", "nothing changed by a refusal");
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 6, layout: 16, background3d: "purple" } }));
    assertEquals(await readCoreSettings(), { version: 7, layout: 16 }, "version 6 read as version 7; a background not of the three left out");
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 2, layout: 16 } }));
    assertEquals(await readCoreSettings(), { version: 7, layout: 16 }, "version 2 read as version 7, its layout kept");
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 3, layout: "Four-Up", iconSize: 20 } }));
    assertEquals(await readCoreSettings(), { version: 7 });
    // THE DRAGGED BOUNDARY BETWEEN THE VIEWS (version 4, 2026-11-21): per layout, beside the rest; given back, gone; a place
    // outside 0.1 to 0.9, or a layout that is not a number, refused when written and left out when read.
    await writeLayout(16);
    assertEquals((await writeSplit(16, 0.62)).splits, { "16": 0.62 });
    assertEquals((await writeSplit(3, 0.3)).splits, { "16": 0.62, "3": 0.3 });
    assertEquals((await readCoreSettings()).layout, 16, "the layout kept beside");
    assertEquals((await writeSplit(16, undefined)).splits, { "3": 0.3 });
    await assertRejects(() => writeSplit(3, 0.95), Error, "not a place between the views");
    await assertRejects(() => writeSplit(-2, 0.5), Error, "not one of the layouts");
    assertEquals((await writeSplit(3, undefined)).splits, undefined, "none left: the entry goes");
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 4, splits: { "16": 0.5, "x": 0.5, "3": 2 } } }));
    assertEquals((await readCoreSettings()).splits, { "16": 0.5 });
    // THE MODULE ALBULA STARTS IN (version 5, Ron, 2026-11-25): the one used last, or one by its panel with the name it
    // had; none again; one that is not a module refused when written and left out when read; a version 4 file read as 5.
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 4, layout: 16, splits: { "16": 0.5 } } }));
    assertEquals(await readCoreSettings(), { version: 7, layout: 16, splits: { "16": 0.5 } }, "version 4 read as version 7, nothing lost");
    assertEquals((await writeStartModule("last")).startModule, "last");
    assertEquals((await writeStartModule({ id: "add-data", title: "Load / Save" })).startModule, { id: "add-data", title: "Load / Save" });
    assertEquals((await readCoreSettings()).layout, 16, "the layout kept beside");
    await assertRejects(() => writeStartModule({ id: "not a panel!", title: "x" }), Error, "not a module to start in");
    assertEquals((await readCoreSettings()).startModule, { id: "add-data", title: "Load / Save" }, "nothing changed by a refusal");
    assertEquals((await writeStartModule(undefined)).startModule, undefined, "none again: the entry goes");
    assertEquals("startModule" in JSON.parse(await Deno.readTextFile(file)).core, false);
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 5, startModule: { id: "", title: "x" } } }));
    assertEquals(await readCoreSettings(), { version: 7 }, "one that is not a module is left out, the rest read");
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 5, startModule: { id: "data" } } }));
    assertEquals((await readCoreSettings()).startModule, { id: "data", title: "data" }, "without a name, its id stands for it");
    // THE DAYS THE LOG KEEPS (version 6, Ron, 2026-11-26: "User can change the duration"): kept, refused out of 1 to 90,
    // a stored one that is not a day count left out.
    assertEquals((await writeLogDays(30)).logDays, 30);
    await assertRejects(() => writeLogDays(0), Error, "from 1 to 90 days");
    assertEquals((await readCoreSettings()).logDays, 30, "nothing changed by a refusal");
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 7, logDays: 400 } }));
    assertEquals(await readCoreSettings(), { version: 7 });
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 8, off: [] } }));
    await assertRejects(() => readCoreSettings(), Error, "written by a newer Albula");
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 1, off: "load-save" } }));
    await assertRejects(() => readCoreSettings(), Error, "\"off\" is not a list of modules");
  } finally {
    if (before === undefined) await Deno.remove(file).catch(() => {});
    else await Deno.writeTextFile(file, before);
  }
});

Deno.test("modules: the page's addresses say which run and which will at the next start, and keep a change only when it holds every module needing one switched off", async () => {
  let off: string[] = ["diffusion"]; // a module of a newer build, kept
  const running = whatRuns(FILE, off);
  const answer = modulesAnswer(FILE, running, { read: () => Promise.resolve(off), write: (o) => { off = o; return Promise.resolve(); } });
  const get = async () => await (await answer(new Request("http://x/api/modules"), new URL("http://x/api/modules"), [])).json();
  const post = (body: unknown) => answer(new Request("http://x/api/modules", { method: "POST", body: JSON.stringify(body) }), new URL("http://x/api/modules"), []);
  let now = await get();
  assertEquals(now.pending, false);
  assertEquals(now.modules.map((m: { id: string; runs: boolean; next: boolean }) => [m.id, m.runs, m.next]), [["database", true, true], ["load-save", true, true], ["scenes", true, true]]);
  assertEquals(now.restartable, false, "no restart offered unless the program that started Albula starts it again");
  const refused = await post({ off: ["scenes"] });
  assertEquals(refused.status, 409);
  assertEquals((await refused.json()).why, "Load / Save needs Scenes: switching off Scenes switches it off too.");
  assertEquals(off, ["diffusion"], "nothing kept on a refusal");
  const ok = await post({ off: ["scenes", "load-save"] });
  assertEquals(ok.status, 200);
  assertEquals(off, ["diffusion", "scenes", "load-save"]);
  now = await get();
  assertEquals(now.pending, true);
  assertEquals(now.modules.filter((m: { next: boolean }) => !m.next).map((m: { id: string }) => m.id), ["load-save", "scenes"]);
  assertEquals(now.modules.every((m: { runs: boolean }) => m.runs), true, "they run until the next start");
});

Deno.test("modules: a part of the settings that cannot be read or written is said in its words, nothing changed, never as a server error (critic 2026-11-17, finding 1)", async () => {
  const words = "Albula's settings on which modules are switched off were written by a newer Albula (their version 2; this one reads up to version 1). They were left as they are.";
  const answer = modulesAnswer(FILE, whatRuns(FILE, []), { read: () => Promise.reject(new Error(words)), write: () => Promise.reject(new Error("not to be written")) }, { restartable: true });
  const get = await answer(new Request("http://x/api/modules"), new URL("http://x/api/modules"), []);
  assertEquals([get.status, (await get.json()).why], [409, words]);
  const post = await answer(new Request("http://x/api/modules", { method: "POST", body: JSON.stringify({ off: ["load-save"] }) }), new URL("http://x/api/modules"), []);
  assertEquals([post.status, (await post.json()).why], [409, words]);
});
