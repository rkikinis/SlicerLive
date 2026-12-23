// Step 2's tests of "what is this folder?" and of taking in a whole database folder (STEP-2.md item 7): a version 1
// database brought from elsewhere arrives in the databases folder, moved to its record file with its records from the
// shared file beside where it was; the original is copied, not touched, when copying is asked.

import { assert, assertEquals } from "jsr:@std/assert";
import { SHARED_FILE } from "./move.ts";
import { databasesFolder } from "./settings.ts";
import { stateFromSettings } from "./settings.ts";

/** The module's state as this test's own settings now say it (Manage databases' functions require the state, Ron,
 *  2026-11-17 morning; a test may write its settings between calls, so the state is read again at each). */
const fromSettings = async () => stateFromSettings(await databasesFolder());

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

Deno.test("package: a version 1 database folder from elsewhere is copied in and moved, with its records; a package is recognized", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula package " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings } = await import("./settings.ts");
    await writeDatabaseSettings({ databases: `${top}/databases` });
    await Deno.mkdir(`${top}/databases`);
    await Deno.mkdir(`${top}/elsewhere`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/elsewhere/`] }).output()).success);
    const { bringDatabase, inspectFolder } = await import("./package.ts");
    const { openRecord } = await import("./record.ts");
    const { listDatabases } = await import("./database.ts");

    assertEquals((await inspectFolder(`${top}/elsewhere/Test Data`, await fromSettings())).kind, "database");
    assertEquals((await inspectFolder(`${top}/elsewhere`, await fromSettings())).kind, "neither");
    const r = await bringDatabase(`${top}/elsewhere/Test Data`, "Test Data", false, { where: await fromSettings() });
    assertEquals(r.folder, `${top}/databases/Test Data`);
    assert(r.moved && r.moved.counts.made_from > 0 && r.moved.counts.scenes > 0, JSON.stringify(r.moved?.counts));
    assertEquals((await listDatabases(await fromSettings())).map((d) => d.name), ["Test Data"]);
    // The original is untouched (a copy was asked).
    assert(await Deno.stat(`${top}/elsewhere/Test Data/albula.sqlite`).then(() => false, () => true), "no record file written in the original");
    const db = openRecord(r.folder);
    assert((db.prepare("SELECT COUNT(*) AS n FROM series").get() as { n: number }).n > 0);
    db.close();
    // Brought again: beside it, under another name, never over it.
    const again = await bringDatabase(`${top}/elsewhere/Test Data`, "Test Data", false, { where: await fromSettings() });
    assertEquals(again.folder, `${top}/databases/Test Data 2`);

    // A packaged scene is recognized (its opening comes with the scene module).
    await Deno.mkdir(`${top}/p.albula/dicom/2.25.1`, { recursive: true });
    await Deno.writeTextFile(`${top}/p.albula/scene.mrson.json`, JSON.stringify({ uid: "2.25.9", v: 3, name: "A scene", nodes: { a: { dicom: { seriesInstanceUID: "2.25.1" } } } }));
    const p = await inspectFolder(`${top}/p.albula`, await fromSettings());
    assertEquals(p.kind === "package" && [p.name, p.sceneV, p.sceneSeries, p.series], ["A scene", 3, ["2.25.1"], ["2.25.1"]]);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("package: moved in under the served app's own permissions (writing only in the databases and settings folders): copied, read back, the original to the Trash", async () => {
  // Critic 2026-11-13 (the step 3a decisions' premises, item 3): the default answer "Move it" always failed as served,
  // since a folder elsewhere cannot be renamed without writing there; the tests ran with every permission and never saw
  // it. Run here in a program of its own with the flags build.ts --serve gives the server; the Trash is a stand-in that
  // only lists what it is given (the real one would get the test's copy).
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.realPath(await Deno.makeTempDir({ prefix: "albula package served " }));
  try {
    for (const d of ["settings", "databases", "elsewhere"]) await Deno.mkdir(`${top}/${d}`);
    await Deno.writeTextFile(`${top}/settings/settings.json`, JSON.stringify({ databases: `${top}/databases` }));
    assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/Test Data`, `${top}/elsewhere/Teaching`] }).output()).success);
    assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/Test Data`, `${top}/elsewhere/Kept`] }).output()).success);
    const code = `const { bringDatabase } = await import(${JSON.stringify(new URL("./package.ts", import.meta.url).href)});
      const trashed = [];
      try {
        const r = await bringDatabase(${JSON.stringify(`${top}/elsewhere/Teaching`)}, "Teaching", true, { where: { top: ${JSON.stringify(`${top}/databases`)} }, trash: async (p) => { trashed.push(p); } });
        // A Trash that refuses (as the Mac's sandbox does for a folder the server may not write in): the copy stands, and
        // the result says the original stayed (critic 2026-11-13 night, finding 6).
        const k = await bringDatabase(${JSON.stringify(`${top}/elsewhere/Kept`)}, "Kept", true, { where: { top: ${JSON.stringify(`${top}/databases`)} }, trash: async () => { throw new Error("refused"); } });
        console.log(JSON.stringify({ ok: true, folder: r.folder, series: r.moved?.counts?.series, trashed, stays: r.originalStays ?? false, kept: [k.folder, k.originalStays] }));
      } catch (e) { console.log(JSON.stringify({ ok: false, why: e.message })); }`;
    const p = new Deno.Command(Deno.execPath(), {
      args: ["run", "--no-config", "--no-lock", "--no-remote", "--allow-env", "--allow-read", `--allow-write=${top}/databases,${top}/settings`, "--allow-run=/usr/bin/trash", "-"],
      env: { ALBULA_SETTINGS_DIR: `${top}/settings` }, stdin: "piped", stdout: "piped", stderr: "piped",
    }).spawn();
    const w = p.stdin.getWriter();
    await w.write(new TextEncoder().encode(code));
    await w.close();
    const out = await p.output();
    const said = new TextDecoder().decode(out.stdout).trim().split("\n").pop() ?? "";
    assert(out.success, new TextDecoder().decode(out.stderr));
    assertEquals(JSON.parse(said), { ok: true, folder: `${top}/databases/Teaching`, series: 3, trashed: [`${top}/elsewhere/Teaching`], stays: false, kept: [`${top}/databases/Kept`, true] }, said);
    assert(await Deno.stat(`${top}/elsewhere/Kept`).then(() => true, () => false), "the original of the refused move is still there");
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});
