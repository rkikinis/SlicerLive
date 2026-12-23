// Step 2's tests of making, describing, listing and removing databases (STEP-2.md item 7), each in a settings folder and
// a databases folder of the test's own (ALBULA_SETTINGS_DIR), so the real ones are never touched.

import { assert, assertEquals, assertRejects } from "jsr:@std/assert";
import { databasesFolder } from "./settings.ts";
import { keepInSettings, stateFromSettings } from "./settings.ts";

/** The module's state as this test's own settings now say it (Manage databases' functions require the state, Ron,
 *  2026-11-17 morning; a test may write its settings between calls, so the state is read again at each). */
const fromSettings = async () => stateFromSettings(await databasesFolder());

Deno.test("manage: a new database, its description, off the list and back, to the Trash, and the refusals", async () => {
  const top = await Deno.makeTempDir({ prefix: "albula manage " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings } = await import("./settings.ts");
    await writeDatabaseSettings({ databases: `${top}/databases` });
    await Deno.mkdir(`${top}/databases`);
    const m = await import("./manage.ts");
    const { listDatabases } = await import("./database.ts");

    const a = await m.createDatabase({ name: "Pilot cases", holds: "Ten scans", patientData: false }, undefined, await fromSettings());
    assertEquals(a.folder, `${top}/databases/Pilot cases`);
    await assertRejects(async () => m.createDatabase({ name: "Pilot cases" }, undefined, await fromSettings()), Error, "already holds a database");
    await assertRejects(async () => m.createDatabase({ name: "  " }, undefined, await fromSettings()), Error, "needs a name");
    // Elsewhere: listed by its place.
    const b = await m.createDatabase({ name: "Elsewhere" }, `${top}/other/Elsewhere db`, await fromSettings());
    let list = await listDatabases(await fromSettings());
    assertEquals(list.map((d) => [d.name, d.current, d.inUse]), [["Elsewhere db", true, true], ["Pilot cases", false, true]]);
    assertEquals(b.folder, `${top}/other/Elsewhere db`);

    // The description, edited; the earlier text kept.
    assertEquals(m.readDescription(a.folder), { name: "Pilot cases", holds: "Ten scans", patientData: false });
    m.writeDescription(a.folder, { name: "Pilot cases", holds: "Twelve scans", patientData: false, contact: "the lab" });
    assertEquals(m.readDescription(a.folder)?.holds, "Twelve scans");

    // Off the list and back; the current one moves to one in use.
    await m.removeDatabase("Elsewhere db", { where: await fromSettings() });
    list = await listDatabases(await fromSettings());
    assertEquals(list.map((d) => [d.name, d.current, d.inUse]), [["Elsewhere db", false, false], ["Pilot cases", true, true]]);
    assert(await Deno.stat(b.folder).then(() => true, () => false), "its folder stays");
    await m.setInUse("Elsewhere db", true, await fromSettings());

    // To the Trash: never the databases folder or a folder holding another database.
    const trashed: string[] = [];
    await m.removeDatabase("Pilot cases", { where: await fromSettings(), trash: true, trashFn: async (p) => { trashed.push(p); await Deno.rename(p, `${top}/trashed`); } });
    assertEquals(trashed, [`${Deno.realPathSync(top)}/databases/Pilot cases`]); // its real path, every link followed
    assertEquals((await listDatabases(await fromSettings())).map((d) => d.name), ["Elsewhere db"]);
    assertEquals(await m.trashRefusal("Nothing", false, await fromSettings()), "There is no database by that name.");
    assertEquals(m.cloudWarning(`${Deno.env.get("HOME")}/Documents/x`)?.startsWith("This folder is one a cloud service"), true);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: one database per name -- a second of a name is not listed, said, never made or added, never taken by a database brought in, and the Trash takes the listed one", async () => {
  // Ron, 2026-11-15: "A" (critic qa/2026-11-14-step-3b.md, finding 5: two databases named "Work", and the Trash pressed on
  // the empty one's row moved the other).
  const top = await Deno.makeTempDir({ prefix: "albula one name " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings, readDatabaseSettings } = await import("./settings.ts");
    await writeDatabaseSettings({ databases: `${top}/databases` });
    await Deno.mkdir(`${top}/databases`);
    const m = await import("./manage.ts");
    const { listDatabases, sameNameDatabases } = await import("./database.ts");
    const { createRecord } = await import("./record.ts");
    const { whereItWouldGo } = await import("./package.ts");
    // "Work" in the databases folder, with something in it; a second "work" elsewhere (letter case aside), listed by hand
    // in the settings, as the critic's settings file did.
    const here = (await m.createDatabase({ name: "Work" }, undefined, await fromSettings())).folder;
    await Deno.writeTextFile(`${here}/keep.txt`, "the listed one");
    await Deno.mkdir(`${top}/elsewhere/work`, { recursive: true });
    createRecord(`${top}/elsewhere/work/albula.sqlite`).close();
    await writeDatabaseSettings({ otherDatabases: [`${top}/elsewhere/work`] });
    const real = Deno.realPathSync(top), hereReal = `${real}/databases/Work`;
    const list = await listDatabases(await fromSettings());
    assertEquals(list.map((d) => [d.name, d.folder]), [["Work", hereReal]], "one row for the name, the databases folder's");
    assertEquals(await sameNameDatabases(await fromSettings()), [{ name: "work", folder: `${top}/elsewhere/work`, listed: hereReal }]);
    // The Trash pressed on "Work" takes the listed one, the only one there is a row for.
    const trashed: string[] = [];
    await m.removeDatabase("Work", { where: await fromSettings(), trash: true, trashFn: async (p) => { trashed.push(p); await Deno.rename(p, `${top}/trashed`); } });
    assertEquals(trashed, [hereReal]);
    assert(await Deno.stat(`${top}/elsewhere/work/albula.sqlite`).then(() => true, () => false), "the other one untouched");
    // With the first gone, the second is listed; and now neither a new database nor one added may take its name.
    assertEquals((await listDatabases(await fromSettings())).map((d) => d.name), ["work"]);
    await assertRejects(async () => m.createDatabase({ name: "WORK" }, undefined, await fromSettings()), Error, "There is already a database named “WORK”");
    await Deno.mkdir(`${top}/third/Work`, { recursive: true });
    createRecord(`${top}/third/Work/albula.sqlite`).close();
    await assertRejects(async () => m.addToList(`${top}/third/Work`, await fromSettings()), Error, "Rename one of the two folders first");
    assertEquals((await readDatabaseSettings()).otherDatabases, [`${top}/elsewhere/work`]);
    // A database brought in whole gets the next free name, not the listed one's.
    assertEquals(await whereItWouldGo("Work", await fromSettings()), `${top}/databases/Work 2`);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: a database renamed -- its folder, its record's and description's name, the settings that name it; refused in words when the name is taken, a folder is in the way, or it is kept elsewhere", async () => {
  // 2026-11-15, Ron approving mockups/save-rename-2026-11-15.html: "The interface should provide the capability".
  const top = await Deno.makeTempDir({ prefix: "albula rename db " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings, readDatabaseSettings } = await import("./settings.ts");
    await writeDatabaseSettings({ databases: `${top}/databases` });
    await Deno.mkdir(`${top}/databases`);
    const m = await import("./manage.ts");
    const { listDatabases } = await import("./database.ts");
    const { meta, openRecord } = await import("./record.ts");
    const { manageApi } = await import("./manage-api.ts");
    const real = Deno.realPathSync(top);
    await m.createDatabase({ name: "Pilot", holds: "Ten scans", patientData: false }, undefined, await fromSettings());
    await m.createDatabase({ name: "Other" }, undefined, await fromSettings());
    await writeDatabaseSettings({ current: "Pilot", notInUse: ["Other"] });
    // Renamed: the folder, the record's name, the description's name (its earlier text kept), the settings.
    assertEquals(await m.renameDatabase("Pilot", "Pilot cases", await fromSettings()), "Pilot cases");
    assert(!(await Deno.stat(`${real}/databases/Pilot`).then(() => true, () => false)));
    const db = openRecord(`${real}/databases/Pilot cases`);
    try { assertEquals(meta(db, "name"), "Pilot cases"); } finally { db.close(); }
    assertEquals(m.readDescription(`${real}/databases/Pilot cases`), { name: "Pilot cases", holds: "Ten scans", patientData: false });
    assertEquals((await readDatabaseSettings()).current, "Pilot cases");
    assertEquals(await m.renameDatabase("Other", "Others", await fromSettings()), "Others");
    assertEquals((await readDatabaseSettings()).notInUse, ["Others"]);
    assertEquals((await listDatabases(await fromSettings())).map((d) => [d.name, d.current, d.inUse]), [["Others", false, false], ["Pilot cases", true, true]]);
    // Only the letter case: allowed (it is the same name to everything else).
    assertEquals(await m.renameDatabase("Others", "others", await fromSettings()), "others");
    // Refused, nothing changed: a name taken (letter case aside); a plain folder in the way; one kept elsewhere; none.
    await assertRejects(async () => m.renameDatabase("others", "PILOT CASES", await fromSettings()), Error, "There is already a database named “PILOT CASES”");
    await Deno.mkdir(`${top}/databases/Stuff`);
    await assertRejects(async () => m.renameDatabase("others", "Stuff", await fromSettings()), Error, "A folder named “Stuff” is already in the databases folder");
    await m.createDatabase({ name: "Away" }, `${top}/elsewhere/Away`, await fromSettings());
    await assertRejects(async () => m.renameDatabase("Away", "Far", await fromSettings()), Error, "is kept outside the databases folder");
    await assertRejects(async () => m.renameDatabase("Nothing", "x", await fromSettings()), Error, "There is no database by that name");
    assertEquals((await listDatabases(await fromSettings())).map((d) => d.name), ["Away", "others", "Pilot cases"]);
    // Through the server's answer: from the app's own page only; the refusal comes back as words.
    const where = { keep: keepInSettings, top: `${top}/databases`, others: (await readDatabaseSettings()).otherDatabases, current: "Pilot cases" };
    const post = (body: unknown) => manageApi(new Request("http://127.0.0.1:1/api/manage/rename", { method: "POST", body: JSON.stringify(body) }), new URL("http://127.0.0.1:1/api/manage/rename"), ["rename"], where);
    // (A request not from Albula's own page is refused by the core before this answer runs: server.test.ts, the table.)
    const no = await post({ name: "Pilot cases", to: "others" });
    assertEquals([no.status, (await no.json()).why], [409, "There is already a database named “others”. Choose another name."]);
    const yes = await post({ name: "Pilot cases", to: "Pilots" });
    assertEquals(await yes.json(), { ok: true, name: "Pilots" });
    assertEquals(where.current, "Pilots", "the server's own idea of the current database follows");
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: a rename is a lock, not a moment -- refused in words while anything uses the database, and nothing starts on it while it is renamed; the database Albula opens stays it; a step that fails puts everything back; Describe…'s name renames", async () => {
  // Critic qa/2026-11-15-rename.md, findings 2, 3, 5 and 8.
  const top = await Deno.makeTempDir({ prefix: "albula rename lock " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings, readDatabaseSettings } = await import("./settings.ts");
    await writeDatabaseSettings({ databases: `${top}/databases` });
    await Deno.mkdir(`${top}/databases`);
    const m = await import("./manage.ts");
    const { listDatabases, openSeries } = await import("./database.ts");
    const { importFiles } = await import("./import.ts");
    const { manageApi } = await import("./manage-api.ts");
    const busy = await import("./busy.ts");
    const real = Deno.realPathSync(top);
    await m.createDatabase({ name: "Alpha" }, undefined, await fromSettings());
    await m.createDatabase({ name: "Beta" }, undefined, await fromSettings());
    const where = { keep: keepInSettings, top: `${top}/databases`, others: [] as string[], current: undefined as string | undefined };
    const post = async (what: string, body: unknown) => {
      const r = await manageApi(new Request(`http://127.0.0.1:1/api/manage/${what}`, { method: "POST", body: JSON.stringify(body) }), new URL(`http://127.0.0.1:1/api/manage/${what}`), [what], where);
      return { status: r.status, body: await r.json() };
    };
    // Something uses Alpha (an import, a check, an opening, a save: each registers so): the rename is refused, in words.
    const release = busy.useDatabase(`${real}/databases/Alpha`, "scans are being added to it");
    const no = await post("rename", { name: "Alpha", to: "Zeta" });
    assertEquals([no.status, no.body.why], [409, "Alpha cannot be renamed now: scans are being added to it. Try again when that is done."]);
    release();
    // While a rename runs, nothing starts on it: an import, an opening, a check, a use.
    const done = busy.beginRename(`${real}/databases/Alpha`);
    await assertRejects(() => importFiles(`${real}/databases/Alpha`, []), Error, busy.RENAMING);
    assertEquals(await openSeries(`${real}/databases/Alpha`, "1.2.3"), { ok: false, why: busy.RENAMING });
    assertEquals((await post("check", { name: "Alpha" })).body.why, "Alpha cannot be checked now: it is being renamed. Try again when that is done.");
    done();
    // No database named in the settings: Alpha, first by name, is the one Albula opens; renamed, it stays it.
    assertEquals((await readDatabaseSettings()).current, undefined);
    assertEquals((await listDatabases(await fromSettings())).find((d) => d.current)?.name, "Alpha");
    assertEquals((await post("rename", { name: "Alpha", to: "Zeta" })).body, { ok: true, name: "Zeta" });
    assertEquals([(await readDatabaseSettings()).current, (await listDatabases(await fromSettings())).find((d) => d.current)?.name], ["Zeta", "Zeta"]);
    // A step after the move fails (the settings cannot be written): everything is put back, and said so.
    await Deno.chmod(`${top}/settings`, 0o500);
    try {
      await assertRejects(async () => m.renameDatabase("Zeta", "Omega", await fromSettings()), Error, "everything is as it was");
    } finally {
      await Deno.chmod(`${top}/settings`, 0o700);
    }
    assertEquals((await listDatabases(await fromSettings())).map((d) => d.name), ["Beta", "Zeta"]);
    assertEquals((await readDatabaseSettings()).current, "Zeta");
    // Describe…'s name renames (one name for a database): the folder, and the description under the new name.
    assertEquals((await post("describe", { name: "Beta", description: { name: "Beta cases", holds: "Two scans" } })).body, { ok: true, name: "Beta cases" });
    assertEquals(m.readDescription(`${real}/databases/Beta cases`)?.name, "Beta cases");
    assertEquals((await listDatabases(await fromSettings())).map((d) => d.name), ["Beta cases", "Zeta"]);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.chmod(`${top}/settings`, 0o700).catch(() => {});
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: two databases of one name -- the line proposes a free name and says what copying in takes; the second copied in under the new name, its own folder untouched, the settings no longer listing it; a taken name refused", async () => {
  // Ron, 2026-11-15: "How about asking the user?"; "It should also ask what name the user wants, posssibly proposing a
  // name and an option to over ride."
  const top = await Deno.makeTempDir({ prefix: "albula two names " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings, readDatabaseSettings } = await import("./settings.ts");
    await writeDatabaseSettings({ databases: `${top}/databases` });
    await Deno.mkdir(`${top}/databases`);
    const m = await import("./manage.ts");
    const { listDatabases } = await import("./database.ts");
    const { createRecord } = await import("./record.ts");
    const { manageApi } = await import("./manage-api.ts");
    await m.createDatabase({ name: "Work" }, undefined, await fromSettings());
    await Deno.mkdir(`${top}/elsewhere/Work`, { recursive: true });
    createRecord(`${top}/elsewhere/Work/albula.sqlite`).close();
    await Deno.writeTextFile(`${top}/elsewhere/Work/note.txt`, "kept");
    await writeDatabaseSettings({ otherDatabases: [`${top}/elsewhere/Work`] });
    const where = { keep: keepInSettings, top: `${top}/databases`, others: (await readDatabaseSettings()).otherDatabases };
    const call = async (what: string, body?: unknown) => {
      const url = new URL(`http://127.0.0.1:1/api/manage${what ? `/${what}` : ""}`);
      const r = await manageApi(new Request(url, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }), url, what ? [what] : [], where);
      return { status: r.status, body: await r.json() };
    };
    const found = (await call("")).body.found.find((f: { folder: string }) => f.folder === `${top}/elsewhere/Work`);
    assertEquals([found.name, found.proposed], ["Work", "Work 2"]);
    assert(found.bytes > 0 && found.listed.endsWith("/databases/Work"), JSON.stringify(found));
    // A name taken: refused, nothing changed.
    const no = await call("copy-in", { folder: `${top}/elsewhere/Work`, to: "work" });
    assertEquals([no.status, no.body.why], [409, "There is already a database named “work”. Choose another name."]);
    // Copied in under the name chosen.
    const yes = await call("copy-in", { folder: `${top}/elsewhere/Work`, to: "Work elsewhere" });
    assertEquals(yes.body, { ok: true, name: "Work elsewhere" });
    assertEquals((await listDatabases(await fromSettings())).map((d) => d.name), ["Work", "Work elsewhere"]);
    assertEquals(await Deno.readTextFile(`${top}/databases/Work elsewhere/note.txt`), "kept");
    assertEquals(await Deno.readTextFile(`${top}/elsewhere/Work/note.txt`), "kept", "its own folder untouched");
    assertEquals((await readDatabaseSettings()).otherDatabases ?? [], [], "the settings no longer list it");
    // Not the second database of a listed name any more: refused.
    assertEquals((await call("copy-in", { folder: `${top}/elsewhere/Work`, to: "Again" })).status, 404);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: a copy-in and a rename to one new name at once never lose a database; the copy is listed only when whole, under exactly the name given, with that name inside; the proposal skips a plain folder", async () => {
  // Critic 2026-11-15 night (qa/2026-11-15-night-code.md, findings 1, 2, 3, 5): the failed copy's clean-up removed the
  // folder under the new name whoever had made it -- the listed database, renamed there a moment earlier, lost for good
  // (5 of 5 runs); the half-made copy was listed; the copy kept the other's name inside; "Work." became "Work 2".
  const top = await Deno.makeTempDir({ prefix: "albula copy race " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings, readDatabaseSettings } = await import("./settings.ts");
    const m = await import("./manage.ts");
    const { listDatabases } = await import("./database.ts");
    const { manageApi } = await import("./manage-api.ts");
    const { openRecord, meta } = await import("./record.ts");
    let n = 0;
    const pair = async (files = 0) => {
      const t = `${top}/case-${++n}`;
      await Deno.mkdir(`${t}/databases`, { recursive: true });
      await writeDatabaseSettings({ databases: `${t}/databases`, otherDatabases: [], current: undefined, notInUse: [] });
      await m.createDatabase({ name: "Work", holds: "the other one's scans" }, `${t}/elsewhere/Work`, await fromSettings());
      await writeDatabaseSettings({ otherDatabases: [] });
      await m.createDatabase({ name: "Work", holds: "the listed one's scans" }, undefined, await fromSettings());
      await Deno.writeTextFile(`${t}/databases/Work/listed.txt`, "the listed one");
      for (let i = 0; i < files; i++) {
        if (i % 100 === 0) await Deno.mkdir(`${t}/elsewhere/Work/originals/${i}`, { recursive: true });
        await Deno.writeTextFile(`${t}/elsewhere/Work/originals/${i - i % 100}/f${i}.dcm`, "x".repeat(2000));
      }
      await writeDatabaseSettings({ otherDatabases: [`${t}/elsewhere/Work`] });
      const where = { keep: keepInSettings, top: `${t}/databases`, others: (await readDatabaseSettings()).otherDatabases };
      const call = async (what: string, body?: unknown) => {
        const url = new URL(`http://127.0.0.1:1/api/manage${what ? `/${what}` : ""}`);
        const r = await manageApi(new Request(url, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }), url, what ? [what] : [], where);
        return { status: r.status, body: await r.json() };
      };
      return { t, call };
    };
    // THE RACE, as the critic made it (its script, case G): the rename first, the copy-in a few event-loop turns later,
    // across delays; with the old clean-up the listed database was lost within ten tries. Whichever finishes second is
    // refused; the listed one's file is always under a listed name; the other's own folder is untouched; nothing hidden
    // is left behind.
    for (let delay = 0; delay < 30; delay++) {
      const p = await pair(5);
      const rename = p.call("rename", { name: "Work", to: "Same" });
      for (let i = 0; i < delay; i++) await Promise.resolve();
      const copyIn = p.call("copy-in", { folder: `${p.t}/elsewhere/Work`, to: "Same" });
      const [a, b] = await Promise.all([rename, copyIn]);
      const listed = (await listDatabases(await fromSettings())).map((d) => d.folder);
      const keeps = await Promise.all(listed.map((f) => Deno.stat(`${f}/listed.txt`).then(() => true, () => false)));
      assert(keeps.includes(true), `delay ${delay}: the listed database is gone (rename ${JSON.stringify(a.body)}, copy-in ${JSON.stringify(b.body)}; listed ${listed})`);
      assert(await Deno.stat(`${p.t}/elsewhere/Work/originals/0/f0.dcm`).then(() => true, () => false), `delay ${delay}: the other's folder`);
      const hidden = (await Array.fromAsync(Deno.readDir(`${p.t}/databases`))).filter((e) => e.name.startsWith(".albula-copying"));
      assertEquals(hidden, [], `delay ${delay}: a hidden copy left behind`);
    }
    // Exactly the name given, with that name inside (record and description); a name whose folder is there: refused.
    const p = await pair();
    assertEquals((await p.call("copy-in", { folder: `${p.t}/elsewhere/Work`, to: "Work." })).body, { ok: true, name: "Work." });
    const db = openRecord(`${p.t}/databases/Work.`);
    assertEquals([meta(db, "name"), m.readDescription(`${p.t}/databases/Work.`)?.name], ["Work.", "Work."]);
    db.close();
    const q = await pair();
    await Deno.mkdir(`${q.t}/databases/Work 2`);
    const found = (await q.call("")).body.found.find((f: { folder: string }) => f.folder === `${q.t}/elsewhere/Work`);
    assertEquals(found.proposed, "Work 3", "the proposal skips the plain folder Work 2");
    assertEquals((await q.call("copy-in", { folder: `${q.t}/elsewhere/Work`, to: "Work 2" })).body, { ok: false, why: "A folder named “Work 2” is already in the databases folder. Choose another name." });
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: changes to the lists made at once are all kept (one change at a time: state.ts change, then settings.ts)", async () => {
  // Critic 2026-11-15 night (qa/2026-11-15-night-code.md, finding 11; version 1's rule, CONSTRAINTS.md): "read the list,
  // change it, write it" lost a change written in between.
  const top = await Deno.makeTempDir({ prefix: "albula settings turn " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { readDatabaseSettings } = await import("./settings.ts");
    const { setInUse } = await import("./manage.ts");
    const names = Array.from({ length: 40 }, (_, i) => `Db ${i}`);
    const where = await fromSettings(); // one state, as the server has: its one writer takes the changes one at a time
    await Promise.all(names.map((n) => setInUse(n, false, where)));
    assertEquals(((await readDatabaseSettings()).notInUse ?? []).length, 40, "every one switched off is kept");
    await Promise.all(names.slice(0, 20).map((n) => setInUse(n, true, where)));
    assertEquals(((await readDatabaseSettings()).notInUse ?? []).sort(), names.slice(20).sort());
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: one answer to “is it busy” -- a database is not moved to the Trash, switched off, taken off the list, given back a daily copy, cleaned up or begun a transfer on while anything uses it, refused in one plain sentence with what to do, the folder and record kept; the daily copy registers; nothing starts on it while it goes to the Trash", async () => {
  // 2026-11-16: the Trash and the switch asked only about transfers and Manage's checks; a database went to the Trash
  // while scans were being added to it, a series opened, a scan saved, and while the background check ran.
  const top = await Deno.makeTempDir({ prefix: "albula trash lock " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings } = await import("./settings.ts");
    await writeDatabaseSettings({ databases: `${top}/databases` });
    await Deno.mkdir(`${top}/databases`);
    const m = await import("./manage.ts");
    const { openSeries } = await import("./database.ts");
    const { manageApi } = await import("./manage-api.ts");
    const busy = await import("./busy.ts");
    const real = Deno.realPathSync(top);
    await m.createDatabase({ name: "Alpha" }, undefined, await fromSettings());
    let during: unknown;
    const where = { keep: keepInSettings, top: `${top}/databases`, others: [] as string[], trash: async (p: string) => {
      // While it goes to the Trash, nothing starts on it.
      during = await openSeries(p, "1.2.3");
      await Deno.rename(p, `${top}/trashed`);
    } };
    const post = async (what: string, body: unknown) => {
      const r = await manageApi(new Request(`http://127.0.0.1:1/api/manage/${what}`, { method: "POST", body: JSON.stringify(body) }), new URL(`http://127.0.0.1:1/api/manage/${what}`), [what], where);
      return { status: r.status, body: await r.json() };
    };
    for (const what of ["scans are being added to it", "a series of it is being opened", "a scan of it is being saved", "it is being checked in the background"]) {
      const release = busy.useDatabase(`${real}/databases/Alpha`, what);
      try {
        assertEquals(await post("remove", { name: "Alpha", trash: true }), { status: 409, body: { ok: false, why: `Alpha cannot be removed now: ${what}. Try again when that is done.` } });
        assertEquals(await post("remove", { name: "Alpha", trash: false }), { status: 409, body: { ok: false, why: `Alpha cannot be removed now: ${what}. Try again when that is done.` } });
        assertEquals(await post("in-use", { name: "Alpha", inUse: false }), { status: 409, body: { ok: false, why: `Alpha cannot be switched off now: ${what}. Try again when that is done.` } });
        assertEquals(await Deno.stat(`${real}/databases/Alpha`).then(() => true, () => false), true);
      } finally {
        release();
      }
    }
    // Put back a daily copy, and cleaning up the record: refused too, the record file untouched (critic 2026-11-16,
    // finding 4); the daily copy itself registers while it runs.
    const { backupNow } = await import("./backup.ts");
    const copy = await backupNow(`${real}/databases/Alpha`);
    const record = () => Deno.stat(`${real}/databases/Alpha/albula.sqlite`).then((x) => x.ino);
    const ino = await record();
    {
      const release = busy.useDatabase(`${real}/databases/Alpha`, "scans are being added to it");
      try {
        assertEquals(await post("put-back", { name: "Alpha", file: copy }), { status: 409, body: { ok: false, why: "Alpha cannot have a daily copy of its record put back now: scans are being added to it. Try again when that is done." } });
        assertEquals(await post("originals", { name: "Alpha", what: "missing files" }), { status: 409, body: { ok: false, why: "Alpha cannot have its catalog cleaned up now: scans are being added to it. Try again when that is done." } });
        assertEquals(await record(), ino);
      } finally {
        release();
      }
      const taking = backupNow(`${real}/databases/Alpha`);
      const copying = busy.whyBusy({ folder: `${real}/databases/Alpha` });
      await taking;
      assertEquals(copying, "a daily copy of its record is being taken");
    }
    // A transfer or a check is not begun while the catalog is cleaned up (work that wants the database to itself), but goes
    // on beside an opening, as before (critic 2026-11-16, second round, finding 4).
    {
      await m.createDatabase({ name: "Beta" }, undefined, await fromSettings());
      const { transferApi } = await import("./transfer-api.ts");
      const opening = busy.useDatabase(`${real}/databases/Alpha`, "a series of it is being opened");
      assertEquals(busy.whyBusy({ name: "Alpha", folder: `${real}/databases/Alpha` }, { aloneOnly: true }), undefined);
      opening();
      const release = busy.useDatabase(`${real}/databases/Alpha`, "its catalog is being cleaned up", { alone: true });
      try {
        const u = new URL("http://127.0.0.1:1/api/transfer");
        const r = await transferApi(new Request(u, { method: "POST", body: JSON.stringify({ from: "Beta", to: "Alpha", series: ["1.2.3"] }) }), u, [], where);
        assertEquals([r.status, (await r.json()).error], [409, "Alpha is busy: its catalog is being cleaned up. Try again when it has finished."]);
        assertEquals((await post("check", { name: "Alpha" })).body.why, "Alpha cannot be checked now: its catalog is being cleaned up. Try again when that is done.");
      } finally {
        release();
      }
    }
    // While its folder is being renamed, the refusals say so once, in one sentence (critic 2026-11-16, finding 6).
    {
      const done = busy.beginRename(`${real}/databases/Alpha`);
      try {
        assertEquals((await post("remove", { name: "Alpha", trash: true })).body.why, "Alpha cannot be removed now: it is being renamed. Try again when that is done.");
        assertEquals((await post("rename", { name: "Alpha", to: "Gamma" })).body.why, "Alpha cannot be renamed now: it is being renamed. Try again when that is done.");
        assertEquals((await post("in-use", { name: "Alpha", inUse: false })).body.why, "Alpha cannot be switched off now: it is being renamed. Try again when that is done.");
        await assertRejects(() => backupNow(`${real}/databases/Alpha`), Error, busy.RENAMING);
        assertEquals((await post("describe", { name: "Alpha", description: { name: "Alpha", holds: "changed" } })).body.why, "Alpha cannot be described now: it is being renamed. Try again when that is done.");
      } finally {
        done();
      }
    }
    // While it goes to the Trash, a refusal says only that, with no "try again".
    {
      const done = busy.beginTrash(`${real}/databases/Alpha`);
      try {
        assertEquals((await post("in-use", { name: "Alpha", inUse: false })).body.why, "Alpha is being moved to the Trash just now, so nothing more can be done in it.");
      } finally {
        done();
      }
    }
    assertEquals((await post("remove", { name: "Alpha", trash: true })).body, { ok: true });
    assertEquals(during, { ok: false, why: busy.TRASHING });
    assertEquals(await Deno.stat(`${top}/trashed`).then(() => true, () => false), true);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: Manage databases works in the databases folder and lists the server was given, never the settings' -- a new database made there, renamed there, a version 1 folder found there, one switched off and on, the Trash's refusals and removal there; every change through the state's one writer, the lists kept, the settings file untouched (completeness review 2026-11-16, finding 10; critic 2026-11-16 overnight, findings 1 and 2)", async () => {
  const top = await Deno.makeTempDir({ prefix: "albula manage given " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { writeDatabaseSettings, readDatabaseSettings } = await import("./settings.ts");
    // The settings name one folder and nothing elsewhere; the server is given another folder, and a database elsewhere.
    await writeDatabaseSettings({ databases: `${top}/settings-folder` });
    const settingsBefore = await Deno.readTextFile(`${top}/settings/settings.json`).catch(async () => JSON.stringify(await readDatabaseSettings()));
    await Deno.mkdir(`${top}/settings-folder`);
    await Deno.mkdir(`${top}/given/Old one`, { recursive: true });
    const { SLICER_CATALOG } = await import("./move.ts");
    await Deno.writeTextFile(`${top}/given/Old one/${SLICER_CATALOG}`, "");
    const { createRecord } = await import("./record.ts");
    await Deno.mkdir(`${top}/elsewhere/Far`, { recursive: true });
    createRecord(`${top}/elsewhere/Far/albula.sqlite`).close();
    const { manageApi } = await import("./manage-api.ts");
    const trashed: string[] = [], kept: unknown[] = [];
    const where: import("./state.ts").DatabaseState = {
      top: `${top}/given`, others: [`${top}/elsewhere/Far`], current: "Far",
      keep: async (c) => { kept.push(c); },
      trash: async (p: string) => { trashed.push(p); await Deno.remove(p, { recursive: true }); },
    };
    const call = async (method: string, parts: string[], body?: unknown) => {
      const url = new URL(`http://x/manage/${parts.join("/")}`);
      const r = await manageApi(new Request(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), url, parts, where);
      return await r.json();
    };
    const names = async () => (await call("GET", [])).databases.map((d: { name: string; inUse: boolean; current: boolean }) => [d.name, d.inUse, d.current]);
    assertEquals((await call("POST", ["new"], { description: { name: "Pilot" } })).ok, true);
    assert(await Deno.stat(`${top}/given/Pilot`).then(() => true, () => false), "made in the folder given");
    assertEquals([...Deno.readDirSync(`${top}/settings-folder`)].length, 0, "nothing made in the settings' folder");
    assertEquals(await names(), [["Far", true, true], ["Pilot", true, false]]);
    assertEquals((await call("POST", ["rename"], { name: "Pilot", to: "Pilot cases" })).name, "Pilot cases");
    assert(await Deno.stat(`${top}/given/Pilot cases`).then(() => true, () => false), "renamed in the folder given");
    // Switched off and on: the database from elsewhere stays listed (it was lost here before: the settings' lists were
    // read back over the state's).
    assertEquals((await call("POST", ["in-use"], { name: "Pilot cases", inUse: false })).ok, true);
    assertEquals(await names(), [["Far", true, true], ["Pilot cases", false, false]]);
    assertEquals([where.others, where.notInUse], [[`${top}/elsewhere/Far`], ["Pilot cases"]]);
    assertEquals((await call("POST", ["in-use"], { name: "Pilot cases", inUse: true })).ok, true);
    const listed = await call("GET", []);
    assertEquals(listed.folder, `${top}/given`);
    assertEquals(listed.found.map((d: { name: string }) => d.name), ["Old one"], "the version 1 folder found in the folder given");
    assertEquals((await call("POST", ["remove"], { name: "Pilot cases", trash: true })).ok, true);
    assertEquals(trashed.length, 1);
    assert(trashed[0].endsWith("/given/Pilot cases"));
    assertEquals(await names(), [["Far", true, true]]);
    // Every change went through the state's one writer, and only there: the settings file is as it was.
    assertEquals(kept, [{ notInUse: ["Pilot cases"] }, { notInUse: [] }, { others: [`${top}/elsewhere/Far`], notInUse: [] }]);
    assertEquals(await Deno.readTextFile(`${top}/settings/settings.json`).catch(async () => JSON.stringify(await readDatabaseSettings())), settingsBefore);
    assertEquals([...Deno.readDirSync(`${top}/settings-folder`)].length, 0, "the settings' folder untouched throughout");
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("manage: no database is listed under a name beginning with “~” (the scratch place's name begins so) -- one brought in whole gets a plain name, one from elsewhere is refused in words, one made by hand in the databases folder is left off the list and said (critic 2026-11-16 overnight, finding 5)", async () => {
  const top = await Deno.makeTempDir({ prefix: "albula manage tilde " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { createRecord } = await import("./record.ts");
    const { whereItWouldGo } = await import("./package.ts");
    const { listDatabases } = await import("./database.ts");
    const m = await import("./manage.ts");
    const where = { top: `${top}/databases`, keep: async () => {} };
    await Deno.mkdir(`${top}/databases/~scratch`, { recursive: true });
    createRecord(`${top}/databases/~scratch/albula.sqlite`).close();
    await Deno.mkdir(`${top}/elsewhere/~mine`, { recursive: true });
    createRecord(`${top}/elsewhere/~mine/albula.sqlite`).close();
    assertEquals(await whereItWouldGo("~scratch", where), `${top}/databases/scratch`);
    await assertRejects(() => m.addToList(`${top}/elsewhere/~mine`, where), Error, "Albula keeps names beginning with “~” for its own use");
    assertEquals((await listDatabases({ ...where, others: [`${top}/elsewhere/~mine`] })).map((d) => d.name), []);
    assertEquals((await m.notListed(where)).map((d) => [d.name, d.why.startsWith("a database whose folder's name begins with “~”")]), [["~scratch", true]]);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});

// THE STATE IS REQUIRED (Ron, 2026-11-17 morning, DECISIONS "Manage databases' functions require the module's state"):
// a call that gives none does not compile, so no function of the module reads or writes the real settings by itself. Each
// line below is refused by the type check today; if a fallback came back, the line would compile and the build would stop
// on the unused "@ts-expect-error".
type ManageFns = typeof import("./manage.ts");
type ListingFns = typeof import("./database.ts");
type PackageFns = typeof import("./package.ts");
// @ts-expect-error -- switching a database off without the state
export const _noStateSwitch: (name: string, inUse: boolean) => Promise<void> = null as unknown as ManageFns["setInUse"];
// @ts-expect-error -- listing the databases without the state
export const _noStateList: () => ReturnType<ListingFns["listDatabases"]> = null as unknown as ListingFns["listDatabases"];
// @ts-expect-error -- where a database would go, without the state
export const _noStateWhere: (name: string) => Promise<string> = null as unknown as PackageFns["whereItWouldGo"];

Deno.test("manage: a database whose record file is of a newer format, or of none Albula knows, is not listed, not opened, said in Manage databases, and left as it is (as Slicer does with a schema not its own; the default folder's critic of 2026-11-29, finding 1)", async () => {
  const top = await Deno.makeTempDir({ prefix: "albula manage format " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${top}/settings`);
  try {
    const { createRecord, openRecord, RECORD_FORMAT } = await import("./record.ts");
    const { listDatabases } = await import("./database.ts");
    const m = await import("./manage.ts");
    const where = { top: `${top}/databases`, keep: async () => {} };
    for (const [name, format] of [["Now", String(RECORD_FORMAT)], ["Newer", String(RECORD_FORMAT + 98)], ["Odd", "x"]] as const) {
      await Deno.mkdir(`${top}/databases/${name}`, { recursive: true });
      const db = createRecord(`${top}/databases/${name}/albula.sqlite`);
      db.prepare("UPDATE meta SET value = ? WHERE key = 'format'").run(format);
      db.close();
    }
    const before = await Deno.readFile(`${top}/databases/Newer/albula.sqlite`);
    assertEquals((await listDatabases(where)).map((d) => d.name), ["Now"]);
    assertEquals((await listDatabases(where, { counts: false })).map((d) => d.name), ["Now"]);
    const said = await m.notListed(where);
    assertEquals(said.map((d) => d.name).sort(), ["Newer", "Odd"]);
    assert(said.find((d) => d.name === "Newer")!.why.includes(`written by a newer Albula (its format ${RECORD_FORMAT + 98}`), said[0].why);
    for (const name of ["Newer", "Odd"]) {
      let why = "";
      try { openRecord(`${top}/databases/${name}`).close(); } catch (e) { why = (e as Error).message; }
      assert(why.includes("left as it is"), `${name}: ${why}`);
    }
    assertEquals(await Deno.readFile(`${top}/databases/Newer/albula.sqlite`), before, "left as it is");
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await Deno.remove(top, { recursive: true });
  }
});
