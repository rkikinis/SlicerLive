// What the database module does by itself (background.ts), and a series asked for while a check is making copies (step
// 2's loose ends, STEP-3.md item 9): after a change of the converter's version, a database is checked again in the
// background and its new report names the current converter; a series opened while the check is making its copy gets
// that copy (made once), not one made beside it. On a copy of the version 1 fixture, never the real databases.

import { assert, assertEquals } from "jsr:@std/assert";
import { remakeAllCopies } from "./current-copies.testing.ts";
import { moveAll } from "./move.ts";
import { openRecord } from "./record.ts";
import { CONVERTER, COPY_FOLDER } from "./copies.ts";
import { hasOtherCopies, startBackground } from "./background.ts";
import { checkDatabase } from "./check.ts";
import { openSeries } from "./database.ts";
import { oneStep } from "./write.ts";

async function fixture(): Promise<{ tmp: string; dbs: string; db: string }> {
  const from = Deno.env.get("ALBULA_VERSION1_FIXTURE");
  if (!from) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const tmp = await Deno.makeTempDir({ prefix: "albula background " });
  const dbs = `${tmp}/databases`;
  await Deno.mkdir(dbs);
  for (const n of ["Test Data", "provenance.sqlite"]) assert((await new Deno.Command("cp", { args: ["-cR", `${from}/${n}`, `${dbs}/`] }).output()).success);
  await moveAll(dbs);
  await remakeAllCopies(dbs); // converter 2: the fixture's copies remade (current-copies.testing.ts)
  return { tmp, dbs, db: `${dbs}/Test Data` };
}

const lastCheck = (db: string) => {
  const r = openRecord(db);
  try {
    return (r.prepare("SELECT report FROM reports WHERE kind = 'check' ORDER BY rowid DESC LIMIT 1").get() as { report: string } | undefined)?.report;
  } finally {
    r.close();
  }
};

Deno.test("background: after the converter's version changed, the database is checked again by itself, and the new report names the current converter", async () => {
  const { tmp, dbs, db } = await fixture();
  try {
    // The last check as if made by an earlier converter.
    oneStep(db, (r) => { r.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'check', ?)").run(new Date().toISOString(), JSON.stringify({ converter: CONVERTER - 1, problems: [] })); });
    const lines: string[] = [];
    const stop = startBackground({ top: dbs }, (l) => lines.push(l));
    for (let i = 0; i < 600 && !lines.some((l) => /checked in/.test(l)); i++) await new Promise((r) => setTimeout(r, 100));
    await stop();
    assert(lines.some((l) => /checking Test Data in the background: the converter changed/.test(l)), lines.join("\n"));
    assert(lines.some((l) => /Test Data: checked in/.test(l)), lines.join("\n"));
    assertEquals(JSON.parse(lastCheck(db)!).converter, CONVERTER);
    // Checked once: started again with the converter the same, nothing is checked.
    const again: string[] = [];
    const stop2 = startBackground({ top: dbs }, (l) => again.push(l));
    await new Promise((r) => setTimeout(r, 500));
    await stop2();
    assert(!again.some((l) => /checking/.test(l)), again.join("\n"));
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("background: a series opened while a check is making its working copy gets that copy, made once", async () => {
  const { tmp, db } = await fixture();
  try {
    const r = openRecord(db);
    let series: string;
    try {
      series = (r.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    } finally {
      r.close();
    }
    // Its copy gone: the check makes it again; opening it meanwhile must not make a second one.
    await Deno.remove(`${db}/${COPY_FOLDER}/${series}.zarr`, { recursive: true });
    const check = checkDatabase(db, { fix: true });
    await new Promise((r) => setTimeout(r, 50));
    const opened = await openSeries(db, series);
    const report = await check;
    assertEquals(opened.ok, true, JSON.stringify(opened));
    const made = report.made.filter((m) => m.series === series).length + (opened.ok && opened.notice ? 1 : 0);
    assertEquals(made, 1, `made ${made} times: the check's ${JSON.stringify(report.made)}, the opening's notice ${opened.ok ? opened.notice : ""}`);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("background: a series opened before the check reaches it gets one copy; the check keeps it (critic 2026-11-14, 3b finding 6)", async () => {
  const { tmp, db } = await fixture();
  try {
    const r = openRecord(db);
    let series: string;
    try {
      series = (r.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    } finally {
      r.close();
    }
    await Deno.remove(`${db}/${COPY_FOLDER}/${series}.zarr`, { recursive: true });
    const opening = openSeries(db, series);
    await new Promise((r) => setTimeout(r, 50));
    const report = await checkDatabase(db, { fix: true });
    const opened = await opening;
    assertEquals(opened.ok, true, JSON.stringify(opened));
    assertEquals(report.made.filter((m) => m.series === series).length, 0, `the check made it again: ${JSON.stringify(report.made)}`);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("background: a database listed from elsewhere during the session gets its record file copied when Albula quits (the module's one state)", async () => {
  // Completeness review 2026-11-16, finding 9: the background work kept the list read at start, so a database added from
  // elsewhere meanwhile (Manage databases, which updates the one state) got no copy at quit.
  const { createRecord } = await import("./record.ts");
  const { BACKUP_FOLDER } = await import("./backup.ts");
  const tmp = await Deno.makeTempDir({ prefix: "albula background state " });
  try {
    await Deno.mkdir(`${tmp}/databases`);
    await Deno.mkdir(`${tmp}/elsewhere/Later`, { recursive: true });
    createRecord(`${tmp}/elsewhere/Later/albula.sqlite`).close();
    const state: { top: string; others?: string[] } = { top: `${tmp}/databases` };
    const stop = startBackground(state, () => {});
    state.others = [`${tmp}/elsewhere/Later`]; // as Manage databases' "Add from elsewhere" keeps it (manage-api.ts reread)
    await stop();
    const copies = await Array.fromAsync(Deno.readDir(`${tmp}/elsewhere/Later/${BACKUP_FOLDER}`)).catch(() => []);
    assertEquals(copies.length, 1, "one copy of the record file taken at quit");
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("background: a copy of an earlier converter kept or failed by this one is not a reason to check again; one of another's event is (the critic of converter 3, finding 4: the event's text never matched)", async () => {
  const f = await fixture();
  try {
    assertEquals(hasOtherCopies(f.db), false);
    const w = openRecord(f.db, true);
    const s = (w.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    w.prepare("UPDATE copies SET converter = ? WHERE series = ?").run(CONVERTER - 1, s);
    const event = (by: string) => w.prepare("INSERT INTO copy_events (series, at, what, by) VALUES (?,?,?,?)").run(s, new Date().toISOString(), "kept", by);
    event(`converter ${CONVERTER - 1}`);
    w.close();
    assertEquals(hasOtherCopies(f.db), true, "kept by an earlier converter: still to make");
    const w2 = openRecord(f.db, true);
    w2.prepare("INSERT INTO copy_events (series, at, what, by) VALUES (?,?,?,?)").run(s, new Date().toISOString(), "kept", `converter ${CONVERTER}`);
    w2.close();
    assertEquals(hasOtherCopies(f.db), false, "kept by this converter: not checked again at every start");
  } finally {
    await Deno.remove(f.tmp, { recursive: true });
  }
});
