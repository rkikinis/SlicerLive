// The settings module writes only inside its own folder, and never into another app's settings folder.
//
// Each case runs the module in a separate Deno process with a temporary HOME (and a temporary Deno cache outside it),
// with Deno's permissions limited to the new app's folder, then lists EVERY file under the temporary HOME and compares
// it with what was there before. Deno's permission audit (DENO_AUDIT_PERMISSIONS) records every file the child asked to
// read or write, refused or not, so a read elsewhere is caught even if the code swallows the refusal. The temporary
// folders' names hold a space, so paths with spaces are exercised too. The real home folder is never used.

import { assert, assertEquals } from "jsr:@std/assert";

const SETTINGS_MODULE = new URL("./settings.ts", import.meta.url).href; // an href: %20 stays encoded, as an import needs
// Each module's own part (Ron, 2026-11-17 morning: "Each module owns its part of the settings file").
const DATABASE_SETTINGS = new URL("./database/server/settings.ts", import.meta.url).href;
const LOAD_SAVE_SETTINGS = new URL("./load-save/server/settings.ts", import.meta.url).href;
const SETTINGS_FOLDER = new URL("./core/server/settings-folder.ts", import.meta.url).href;
// Another app's settings folder, put in the temporary home as a trap. Spelled in pieces so this file does not name it.
const OTHER_APP = ["slicer", "live"].join("");

type Listing = Map<string, { size: number; mtime: number; bytes: string }>;

async function listAll(root: string): Promise<Listing> {
  const out: Listing = new Map();
  async function walk(dir: string) {
    for await (const e of Deno.readDir(dir)) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory) { out.set(`${p.slice(root.length + 1)}/`, { size: 0, mtime: 0, bytes: "" }); await walk(p); }
      else {
        const st = await Deno.stat(p);
        out.set(p.slice(root.length + 1), {
          size: st.size, mtime: st.mtime?.getTime() ?? 0, bytes: await Deno.readTextFile(p),
        });
      }
    }
  }
  await walk(root);
  return out;
}

/** Runs `body` (code using the settings module as `s`) in its own process; returns its printed lines. */
async function runChild(tmp: string, env: Record<string, string>, readable: string[], writable: string[], body: string) {
  const driver = `${tmp}/driver.ts`;
  const audit = `${tmp}/audit.jsonl`;
  await Deno.writeTextFile(driver, `import * as s from ${JSON.stringify(SETTINGS_MODULE)};\nimport * as db from ${JSON.stringify(DATABASE_SETTINGS)};\nimport * as ls from ${JSON.stringify(LOAD_SAVE_SETTINGS)};\nimport * as f from ${JSON.stringify(SETTINGS_FOLDER)};\n${body}\n`);
  const r = await new Deno.Command(Deno.execPath(), {
    args: [
      "run", "--no-config", "--no-lock", "--no-remote",
      `--allow-env=HOME,ALBULA_SETTINGS_DIR`,
      `--allow-read=${readable.join(",")}`,
      `--allow-write=${writable.join(",")}`,
      driver,
    ],
    cwd: tmp,
    clearEnv: true,
    env: { ...env, DENO_DIR: `${tmp}/deno-cache`, DENO_AUDIT_PERMISSIONS: audit, PATH: Deno.env.get("PATH") ?? "" },
    stdout: "piped",
    stderr: "piped",
  }).output();
  const dec = new TextDecoder();
  const stdout = dec.decode(r.stdout), stderr = dec.decode(r.stderr);
  assert(r.success, `the child failed:\n${stdout}\n${stderr}`);
  await Deno.remove(driver);
  // Every file the child asked for, allowed or refused, must be inside the folders it was given.
  let asked: { permission: string; value: string | null }[] = [];
  try {
    asked = (await Deno.readTextFile(audit)).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
    await Deno.remove(audit);
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) throw e;
  }
  const allowed = [...readable, ...writable];
  const outside = asked.filter((a) => (a.permission === "read" || a.permission === "write") &&
    !allowed.some((f) => a.value === f || (a.value ?? "").startsWith(`${f}/`)));
  assertEquals(outside, [], "the child asked for files outside its own folder");
  return stdout.trim().split("\n");
}

async function homeWithTrap(tmp: string): Promise<string> {
  const home = `${tmp}/home`;
  await Deno.mkdir(`${home}/.config/${OTHER_APP}`, { recursive: true });
  await Deno.writeTextFile(`${home}/.config/${OTHER_APP}/settings.ini`, "[Database]\nthe-other-app=keep-me\n");
  return home;
}

function changed(before: Listing, after: Listing): string[] {
  const names = new Set([...before.keys(), ...after.keys()]);
  return [...names].filter((n) => {
    const a = before.get(n), b = after.get(n);
    return !a || !b || a.size !== b.size || a.mtime !== b.mtime || a.bytes !== b.bytes;
  }).sort();
}

Deno.test("settings: by default, writes only ~/.config/albula/settings.json, and the other app's folder is untouched", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const own = `${home}/.config/albula`;
    const before = await listAll(home);
    // Reading may only touch the new app's folder: a read anywhere else in the home folder is refused by Deno.
    const lines = await runChild(tmp, { HOME: home }, [own], [own], `
      console.log(await db.databasesFolder());
      await db.writeDatabaseSettings({ databases: "~/elsewhere" });
      console.log(JSON.stringify(await db.readDatabaseSettings()));
      console.log(await db.databasesFolder());
      console.log(f.settingsFile());
    `);
    const after = await listAll(home);
    assertEquals(changed(before, after), [".config/albula/", ".config/albula/settings.json"]);
    // The database module's part, under its name, with its version.
    assertEquals(JSON.parse(after.get(".config/albula/settings.json")!.bytes), { database: { databases: "~/elsewhere", version: 2 } });
    assertEquals(after.get(`.config/${OTHER_APP}/settings.ini`)!.bytes, "[Database]\nthe-other-app=keep-me\n");
    assertEquals(JSON.parse(lines[1]), { version: 2, databases: "~/elsewhere" });
    assertEquals(lines[2], `${home}/elsewhere`);
    assertEquals(lines[3], `${own}/settings.json`);
    // Before anything was written: the default, in the home folder, with no version in its name (Ron, 2026-11-29), read
    // without writing.
    assertEquals(lines[0], `${home}/AlbulaDatabases`);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: with ALBULA_SETTINGS_DIR set, nothing at all is written in the home folder", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    const before = await listAll(home);
    await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect], [redirect], `
      await db.writeDatabaseSettings({ databases: "/somewhere/else" });
      console.log(await db.databasesFolder());
    `);
    assertEquals(changed(before, await listAll(home)), []);
    const written = await listAll(redirect);
    assertEquals([...written.keys()], ["settings.json"]);
    assertEquals(JSON.parse(written.get("settings.json")!.bytes), { database: { databases: "/somewhere/else", version: 2 } });
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: a missing file gives the default databases folder and writes nothing", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    const before = await listAll(home);
    const lines = await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect], [redirect], `
      console.log(await db.databasesFolder());
      console.log(db.DEFAULT_DATABASES);
    `);
    const def = lines[1];
    assert(def.startsWith("~/"), `the default is in the home folder: ${def}`);
    assertEquals(lines[0], `${home}/${def.slice(2)}`);
    assertEquals(changed(before, await listAll(home)), []);
    await assertNotExists(redirect);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: a damaged file is reported and left as it is, never replaced by the defaults", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    await Deno.mkdir(redirect);
    await Deno.writeTextFile(`${redirect}/settings.json`, "{ not json");
    const lines = await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect], [redirect], `
      try { await db.writeDatabaseSettings({ databases: "/x" }); console.log("written"); }
      catch (e) { console.log("refused: " + (e as Error).message); }
    `);
    assert(lines[0].startsWith("refused: "), lines[0]);
    assertEquals(await Deno.readTextFile(`${redirect}/settings.json`), "{ not json");
    assertEquals([...(await listAll(redirect)).keys()], ["settings.json"]);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

async function assertNotExists(p: string) {
  try {
    await Deno.stat(p);
  } catch (e) {
    if (e instanceof Deno.errors.NotFound) return;
    throw e;
  }
  throw new Error(`${p} exists, and nothing should have made it`);
}

Deno.test("settings: writing one module's setting keeps every other entry in the file, known or not, and the module's other entries", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    await Deno.mkdir(redirect);
    const stored = { database: { version: 1, databases: "~/first", current: "Work" }, "load-save": { version: 1, downloads: "~/D" }, layout: "four-up", later: { version: 3, list: [1, 2] } };
    await Deno.writeTextFile(`${redirect}/settings.json`, JSON.stringify(stored));
    await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect], [redirect], `
      await db.writeDatabaseSettings({ databases: "/elsewhere" });
    `);
    assertEquals(JSON.parse(await Deno.readTextFile(`${redirect}/settings.json`)),
      { database: { version: 2, databases: "/elsewhere", current: "Work" }, "load-save": { version: 1, downloads: "~/D" }, layout: "four-up", later: { version: 3, list: [1, 2] } });
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: ALBULA_SETTINGS_DIR set but empty is refused, and nothing is written in the home folder", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const before = await listAll(home);
    const lines = await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: "" }, [`${home}/.config/albula`],
      [`${home}/.config/albula`], `
      try { await db.writeDatabaseSettings({ databases: "/x" }); console.log("written"); }
      catch (e) { console.log("refused: " + (e as Error).message); }
    `);
    assert(lines[0].startsWith("refused: "), lines[0]);
    assertEquals(changed(before, await listAll(home)), []);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: a file of before 2026-11-17 is read as it was and carried into each module's part once, its top entries taken out, everything else kept", async () => {
  // Ron, 2026-11-17 morning: each module owns its part, each part its own version; each raised version brings a step that
  // carries the old entries forward (the flat file of before is the step before version 1).
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    await Deno.mkdir(redirect);
    const flat = { databases: "~/dbs", current: "Work", otherDatabases: ["/far/Away"], notInUse: ["Old"], downloads: "~/D", layout: "four-up" };
    await Deno.writeTextFile(`${redirect}/settings.json`, JSON.stringify(flat));
    const read = `console.log(JSON.stringify([await db.readDatabaseSettings(), await ls.readLoadSaveSettings(), await db.databasesFolder(), await ls.downloadsFolder()]));`;
    const lines = await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect, home], [redirect], `
      ${read}
      await db.carryDatabaseSettingsForward();
      await ls.carryLoadSaveSettingsForward();
      ${read}
    `);
    // Read the same before and after the step.
    assertEquals(lines[0], lines[1]);
    assertEquals(JSON.parse(lines[0]), [{ version: 2, databases: "~/dbs", current: "Work", otherDatabases: ["/far/Away"], notInUse: ["Old"] }, { version: 1, downloads: "~/D" }, `${home}/dbs`, `${home}/D`]);
    const after = await Deno.readTextFile(`${redirect}/settings.json`);
    assertEquals(JSON.parse(after), { layout: "four-up", database: { databases: "~/dbs", current: "Work", otherDatabases: ["/far/Away"], notInUse: ["Old"], version: 2 }, "load-save": { downloads: "~/D", version: 1 } });
    // Once only: run again, the file is not touched.
    await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect], [redirect], `await db.carryDatabaseSettingsForward(); await ls.carryLoadSaveSettingsForward();`);
    assertEquals(await Deno.readTextFile(`${redirect}/settings.json`), after);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: a module's part written by a newer Albula, or without a version, is refused in words and left as it is", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    await Deno.mkdir(redirect);
    for (const part of [{ version: 3, databases: "~/new" }, { databases: "~/none" }]) {
      const text = JSON.stringify({ database: part, databases: "~/old top entry" });
      await Deno.writeTextFile(`${redirect}/settings.json`, text);
      const lines = await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect], [redirect], `
        for (const f of [() => db.readDatabaseSettings(), () => db.writeDatabaseSettings({ current: "x" }), () => db.carryDatabaseSettingsForward()]) {
          try { await f(); console.log("done"); } catch (e) { console.log("refused: " + (e as Error).message); }
        }
      `);
      if (part.version === 3) {
        assertEquals(lines.slice(0, 2).map((l) => l.startsWith("refused: ") && l.includes("newer Albula")), [true, true], lines.join("\n"));
        assertEquals(lines[2], "done", "the step leaves a part that is there alone");
      } else {
        assert(lines.every((l) => l.startsWith("refused: ") && l.includes("no version")), lines.join("\n"));
      }
      assertEquals(await Deno.readTextFile(`${redirect}/settings.json`), text, "left as it is");
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: the database part's version 2 (2026-11-29): a version 1 part that names no folder keeps version 1's default, written in at the start; one that names a folder keeps it; a new site gets the unversioned default, written at its first start; a Mac that ran before keeps version 1's folder", async () => {
  const { VERSION_1_DEFAULT, DEFAULT_DATABASES } = await import(DATABASE_SETTINGS);
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    await Deno.mkdir(redirect);
    const file = `${redirect}/settings.json`;
    const run = (body: string) => runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect, home], [redirect], body);
    const read = `console.log(JSON.stringify([await db.readDatabaseSettings(), await db.databasesFolder()]));`;
    // Ron's Macs on 2026-11-29: a version 1 part with the current database and no folder.
    const v1 = { database: { version: 1, current: "Main", later: 7 }, "load-save": { version: 1 } };
    await Deno.writeTextFile(file, JSON.stringify(v1));
    const lines = await run(`${read} await db.carryDatabaseSettingsForward(); ${read}`);
    assertEquals(lines[0], lines[1], "read the same before and after the step");
    assertEquals(JSON.parse(lines[0]), [{ version: 2, current: "Main", databases: VERSION_1_DEFAULT }, `${home}/${VERSION_1_DEFAULT.slice(2)}`]);
    const after = await Deno.readTextFile(file);
    assertEquals(JSON.parse(after), { database: { version: 2, current: "Main", databases: VERSION_1_DEFAULT, later: 7 }, "load-save": { version: 1 } });
    await run(`await db.carryDatabaseSettingsForward();`);
    assertEquals(await Deno.readTextFile(file), after, "once only");
    // A version 1 part that names its folder keeps it.
    await Deno.writeTextFile(file, JSON.stringify({ database: { version: 1, databases: "/Volumes/Big/dbs" } }));
    await run(`await db.carryDatabaseSettingsForward();`);
    assertEquals(JSON.parse(await Deno.readTextFile(file)), { database: { version: 2, databases: "/Volumes/Big/dbs" } });
    // A version 1 part whose "databases" is not a folder is refused, as version 1 refused it, not given the old default.
    await Deno.writeTextFile(file, JSON.stringify({ database: { version: 1, databases: null } }));
    const nul = await run(`try { ${read} } catch (e) { console.log("refused: " + (e as Error).message); }`);
    assert(nul[0].startsWith("refused: ") && nul[0].includes("not a folder"), nul[0]);
    // No settings file (a new site): the new default, written at the first start (Slicer's way).
    await Deno.remove(file);
    const fresh = await run(`${read} await db.carryDatabaseSettingsForward(); ${read}`);
    assertEquals(JSON.parse(fresh[0])[1], JSON.parse(fresh[1])[1], "the same folder before and after its first start");
    assertEquals(JSON.parse(fresh[0])[1], `${home}/${DEFAULT_DATABASES.slice(2)}`);
    assertEquals(JSON.parse(await Deno.readTextFile(file)), { database: { version: 2, databases: DEFAULT_DATABASES } });
    // A settings file with no database part (a Mac where Albula ran before 2026-11-29 and never wrote the part, as only
    // the first start writes it since): version 1's folder, written in; the new folder not made.
    await Deno.writeTextFile(file, JSON.stringify({ core: { version: 1 } }));
    const before = await run(`${read} await db.carryDatabaseSettingsForward(); ${read}`);
    assertEquals(before[0], before[1]);
    assertEquals(JSON.parse(before[0])[1], `${home}/${VERSION_1_DEFAULT.slice(2)}`);
    assertEquals(JSON.parse(await Deno.readTextFile(file)), { core: { version: 1 }, database: { version: 2, databases: VERSION_1_DEFAULT } });
    await assertNotExists(`${home}/${DEFAULT_DATABASES.slice(2)}`);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: the critic's cases (2026-11-17, settings by module): an old file with an empty Downloads starts as before; a change before the move keeps the others; an older version is named as such; entries a part does not know are kept", async () => {
  const { VERSION_1_DEFAULT } = await import(DATABASE_SETTINGS);
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    await Deno.mkdir(redirect);
    const file = `${redirect}/settings.json`;
    const run = (body: string) => runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect, home], [redirect], body);
    // Finding 1: "downloads" empty, as the code of before allowed: read as not set, as then; carried as nothing, left.
    for (const odd of ["", null, 7]) {
      await Deno.writeTextFile(file, JSON.stringify({ current: "A", downloads: odd }));
      const lines = await run(`console.log(JSON.stringify(await ls.readLoadSaveSettings())); await db.carryDatabaseSettingsForward(); await ls.carryLoadSaveSettingsForward(); console.log(JSON.stringify(await ls.readLoadSaveSettings()));`);
      assertEquals(lines, ['{"version":1}', '{"version":1}'], `downloads ${JSON.stringify(odd)}`);
      // The entries of before 2026-11-17 mean version 1's: no folder named was version 1's default, now written in.
      assertEquals(JSON.parse(await Deno.readTextFile(file)), { downloads: odd, database: { current: "A", databases: VERSION_1_DEFAULT, version: 2 } });
    }
    // Finding 2: a change before the move starts from what is read; the others are carried with it, not hidden.
    await Deno.writeTextFile(file, JSON.stringify({ databases: "/somewhere/dbs", current: "A", otherDatabases: ["/x/B"] }));
    const kept = await run(`await db.keepInSettings({ notInUse: ["C"] }); console.log(JSON.stringify(await db.readDatabaseSettings()));`);
    assertEquals(JSON.parse(kept[0]), { version: 2, databases: "/somewhere/dbs", current: "A", otherDatabases: ["/x/B"], notInUse: ["C"] });
    assertEquals(JSON.parse(await Deno.readTextFile(file)), { database: { databases: "/somewhere/dbs", current: "A", otherDatabases: ["/x/B"], notInUse: ["C"], version: 2 } });
    // Finding 5: a version no Albula wrote is said so, not "newer".
    await Deno.writeTextFile(file, JSON.stringify({ database: { version: 0 } }));
    const old = await run(`try { await db.readDatabaseSettings(); } catch (e) { console.log((e as Error).message); }`);
    assert(old[0].includes("a version no Albula wrote (version 0)"), old[0]);
    // Finding 8: entries of the part this code does not know are kept through a write.
    await Deno.writeTextFile(file, JSON.stringify({ database: { version: 1, current: "A", windowWidth: 640 } }));
    await run(`await db.writeDatabaseSettings({ current: "B" });`);
    // A part of version 1 (2026-11-17 to 11-29) carried to version 2 by the write: its folder, none named, is version 1's default.
    assertEquals(JSON.parse(await Deno.readTextFile(file)), { database: { version: 2, current: "B", databases: VERSION_1_DEFAULT, windowWidth: 640 } });
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: a part Albula cannot read stops the server before anything is begun, in plain words with what to do (critic 2026-11-17, settings by module, finding 6)", async () => {
  const tmp = await Deno.realPath(await Deno.makeTempDir({ prefix: "albula settings start " }));
  try {
    const settings = `${tmp}/settings`;
    await Deno.mkdir(settings);
    await Deno.mkdir(`${tmp}/dbs`);
    await Deno.mkdir(`${tmp}/page`);
    // The build's list of modules beside the page (core/server/modules.ts), Load / Save among them, so its part is read.
    await Deno.writeTextFile(`${tmp}/page/modules.json`, JSON.stringify({ version: 1, modules: [
      { id: "database", title: "Databases", halves: ["server"], offers: {}, asks: {}, needs: [] },
      { id: "load-save", title: "Load / Save", halves: ["server"], offers: {}, asks: {}, needs: ["database"] },
    ] }));
    const text = JSON.stringify({ database: { version: 1, databases: `${tmp}/dbs` }, "load-save": { version: 2 } });
    await Deno.writeTextFile(`${settings}/settings.json`, text);
    const r = await new Deno.Command(Deno.execPath(), {
      args: ["run", "-A", "--no-lock", new URL("./server.ts", import.meta.url).pathname, "--page", `${tmp}/page`, "--port", "8899"],
      env: { ALBULA_SETTINGS_DIR: settings, ALBULA_SCRATCH_DIR: `${tmp}/scratch`, NO_COLOR: "1" }, stdout: "piped", stderr: "piped",
    }).output();
    const err = new TextDecoder().decode(r.stderr);
    assertEquals(r.code, 1, err);
    assert(err.startsWith("Albula cannot start. Albula's settings for saving files were written by a newer Albula"), err);
    assert(err.includes("move the settings file") && !err.includes("    at "), `plain words, with what to do, no trace: ${err}`);
    assertEquals([...(await Array.fromAsync(Deno.readDir(settings))).map((e) => e.name)], ["settings.json"], "nothing else made: no key, no start link, no log");
    assertEquals(await Deno.readTextFile(`${settings}/settings.json`), text, "left as it is");
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("settings: the scratch places go in the Mac's temporary folder ($TMPDIR/albula), not the settings folder; ALBULA_SCRATCH_DIR moves them; set but empty is an error", async () => {
  const { settingsFolder } = await import(SETTINGS_FOLDER);
  const { scratchTop } = await import(new URL("./core/server/temporary.ts", import.meta.url).href);
  const before = { tmp: Deno.env.get("TMPDIR"), scratch: Deno.env.get("ALBULA_SCRATCH_DIR") };
  const put = (k: string, v: string | undefined) => v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v);
  try {
    Deno.env.delete("ALBULA_SCRATCH_DIR");
    Deno.env.set("TMPDIR", "/var/folders/xy/T/");
    assertEquals(scratchTop(), "/var/folders/xy/T/albula");
    assert(!scratchTop().startsWith(settingsFolder()));
    Deno.env.delete("TMPDIR");
    assertEquals(scratchTop(), "/tmp/albula");
    Deno.env.set("ALBULA_SCRATCH_DIR", "/elsewhere/s/");
    assertEquals(scratchTop(), "/elsewhere/s");
    Deno.env.set("ALBULA_SCRATCH_DIR", "");
    let threw = false;
    try { scratchTop(); } catch { threw = true; }
    assert(threw, "set but empty must not fall back to a real folder");
  } finally {
    put("TMPDIR", before.tmp);
    put("ALBULA_SCRATCH_DIR", before.scratch);
  }
});

Deno.test("settings: Downloads is iCloud Drive's when this Mac has it, else ~/Downloads; the setting `downloads` overrides both; nothing is written", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula settings " });
  try {
    const home = await homeWithTrap(tmp);
    const redirect = `${tmp}/redirected`;
    const ask = async () => (await runChild(tmp, { HOME: home, ALBULA_SETTINGS_DIR: redirect }, [redirect, home], [redirect], `console.log(await ls.downloadsFolder());`))[0];
    // Neither there: ~/Downloads (made when the first file is saved).
    assertEquals(await ask(), `${home}/Downloads`);
    const icloud = `${home}/Library/Mobile Documents/com~apple~CloudDocs/Downloads`;
    await Deno.mkdir(icloud, { recursive: true });
    await Deno.mkdir(`${home}/Downloads`);
    const before = await listAll(home);
    assertEquals(await ask(), icloud);
    // Set by hand in the settings file: that place.
    await Deno.mkdir(redirect);
    await Deno.writeTextFile(`${redirect}/settings.json`, JSON.stringify({ "load-save": { version: 1, downloads: "~/Downloads" } }));
    assertEquals(await ask(), `${home}/Downloads`);
    // As the file of before 2026-11-17 had it, not yet carried forward: the same.
    await Deno.writeTextFile(`${redirect}/settings.json`, JSON.stringify({ downloads: "~/Downloads" }));
    assertEquals(await ask(), `${home}/Downloads`);
    assertEquals(changed(before, await listAll(home)), []);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});
