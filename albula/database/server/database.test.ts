// Step 2's tests of the move from version 1, the working copies' recipes, the maintenance function, the daily copies
// and the retiring of the replaced pieces (STEP-2.md, "How it is tested"). Each runs on a throwaway copy of a version 1
// database kept for the tests (its folder is given by ALBULA_VERSION1_FIXTURE; the build sets it): the small "Test Data"
// database and version 1's shared file, as they were on 2026-11-12 before the move. Each checks the effect: what the
// record file holds, what is on disk, what went to the (test's own) Trash.

import { assert, assertEquals, assertRejects } from "jsr:@std/assert";
import { remakeCopies } from "./current-copies.testing.ts";
import { DatabaseSync } from "node:sqlite";
import { CATALOG, type CatalogTable, columnsOf, openRecord, RECORD_FILE } from "./record.ts";
import { ARCHIVE_LIST, FROM_SLICER, moveAll, NOT_CARRIED, SHARED_FILE, SLICER_CATALOG } from "./move.ts";
import { copyState, COPY_FOLDER } from "./copies.ts";
import { checkDatabase } from "./check.ts";
import { retireDatabase, retireShared, type Trash } from "./retire.ts";
import { backupNow, backups, restoreBackup } from "./backup.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");
const NAME = "Test Data";

async function clone(): Promise<{ top: string; db: string; trashed: string; trash: Trash; done: () => Promise<void> }> {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula database " });
  const dbs = `${top}/databases`, trashed = `${top}/trash`;
  await Deno.mkdir(dbs);
  await Deno.mkdir(trashed);
  for (const n of [NAME, SHARED_FILE]) {
    const r = await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${dbs}/`] }).output();
    assert(r.success, `could not copy the fixture's ${n}`);
  }
  let k = 0;
  const trash: Trash = async (p) => { await Deno.rename(p, `${trashed}/${++k} ${p.split("/").pop()}`); };
  return { top, db: `${dbs}/${NAME}`, trashed, trash, done: () => Deno.remove(top, { recursive: true }) };
}

/** Every file under a folder, with its sha256 (relative names). */
async function checksums(folder: string, skip: (rel: string) => boolean = () => false): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  async function walk(d: string, rel: string) {
    for await (const e of Deno.readDir(d)) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (skip(r)) continue;
      if (e.isDirectory) await walk(`${d}/${e.name}`, r);
      else if (e.isFile) {
        const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await Deno.readFile(`${d}/${e.name}`)));
        out.set(r, [...h].map((b) => b.toString(16).padStart(2, "0")).join(""));
      }
    }
  }
  await walk(folder, "");
  return out;
}

const changedFiles = (a: Map<string, string>, b: Map<string, string>) =>
  [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).sort();

Deno.test("database: the move carries every row and column of Slicer's catalog, and names what it leaves out", async () => {
  const c = await clone();
  try {
    const before = await checksums(c.db);
    const [r] = await moveAll(`${c.top}/databases`);
    assertEquals(r.database, NAME);
    // Every table and column of Slicer's catalog is either carried or named as left out.
    const slicer = new DatabaseSync(`${c.db}/${SLICER_CATALOG}`, { readOnly: true });
    const rec = openRecord(c.db);
    try {
      const carried = new Set(Object.values(FROM_SLICER).flatMap((m) => Object.values(m.columns).map((col) => `${m.table}.${col}`)));
      const tables = (slicer.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
      for (const t of tables) {
        if (NOT_CARRIED[t]) continue;
        for (const col of (slicer.prepare(`PRAGMA table_info("${t}")`).all() as { name: string }[]).map((x) => x.name)) {
          assert(carried.has(`${t}.${col}`) || NOT_CARRIED[`${t}.${col}`], `${t}.${col} is neither carried nor named as left out`);
        }
      }
      // Row for row, every column the record file keeps, read here with SQL of its own (not the move's functions).
      for (const t of Object.keys(CATALOG) as CatalogTable[]) {
        const m = FROM_SLICER[t];
        const cols = columnsOf(t);
        const a = slicer.prepare(`SELECT ${cols.map((x) => `"${m.columns[x]}"`).join(", ")} FROM "${m.table}"`).all() as Record<string, unknown>[];
        const b = rec.prepare(`SELECT ${cols.map((x) => `"${x}"`).join(", ")} FROM "${t}"`).all() as Record<string, unknown>[];
        const key = (row: Record<string, unknown>) => JSON.stringify(Object.values(row).map((v) => [typeof v, v]));
        assertEquals(b.map(key).sort(), a.map(key).sort(), `${t} differ`);
        assert(a.length > 0, `${t}: the fixture has rows`);
      }
    } finally {
      slicer.close();
      rec.close();
    }
    // The move changed nothing that was there: only the record file is new.
    const after = await checksums(c.db);
    assertEquals(changedFiles(before, after), [RECORD_FILE]);
  } finally {
    await c.done();
  }
});

Deno.test("database: nothing of the shared file is lost; every scene byte for byte; the description as its text", async () => {
  const c = await clone();
  try {
    await moveAll(`${c.top}/databases`);
    const shared = new DatabaseSync(`${c.top}/databases/${SHARED_FILE}`, { readOnly: true });
    const rec = openRecord(c.db);
    try {
      const series = new Set((rec.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid));
      const edges = (shared.prepare("SELECT * FROM ProvenanceEdges").all() as Record<string, unknown>[]).filter((e) => series.has(String(e.child_series_uid)));
      assert(edges.length > 0, "the fixture has made-from records for its series");
      for (const e of edges) {
        const r = rec.prepare("SELECT * FROM made_from WHERE id = ?").get(e.id as number) as Record<string, unknown> | undefined;
        assert(r, `made-from ${e.id} is missing`);
        assertEquals([r.child, r.parent, r.kind, r.label, r.detail, r.author, r.created_at],
          [e.child_series_uid, e.parent_series_uid, e.kind, e.label, e.detail, e.author, e.created_at]);
      }
      const attrs = (shared.prepare("SELECT * FROM SeriesAttributes").all() as Record<string, unknown>[]).filter((a) => series.has(String(a.SeriesInstanceUID)));
      assert(attrs.length > 0, "the fixture has attributes for its series");
      for (const a of attrs) {
        const r = rec.prepare("SELECT value, source, recorded FROM attributes WHERE series = ? AND key = ?").get(String(a.SeriesInstanceUID), String(a.Key)) as Record<string, unknown> | undefined;
        assertEquals(r && [r.value, r.source, r.recorded], [a.Value, a.Source, a.Recorded]);
      }
      const scenes = rec.prepare("SELECT uid, document FROM scenes").all() as { uid: string; document: Uint8Array }[];
      assert(scenes.length > 0, "the fixture has a scene");
      for (const s of scenes) assertEquals(s.document, await Deno.readFile(`${c.db}/SlicerAlbula-Scenes/${s.uid}.mrson.json`));
      assertEquals((rec.prepare("SELECT value FROM meta WHERE key = 'description'").get() as { value: string }).value,
        await Deno.readTextFile(`${c.db}/albula-database.json`));
    } finally {
      shared.close();
      rec.close();
    }
  } finally {
    await c.done();
  }
});

Deno.test("database: a move stopped halfway leaves nothing, and a second move never writes over a record file", async () => {
  const c = await clone();
  try {
    // A scene file that does not match the shared file's size stops the move, after most of the catalog is written.
    const scene = (await Array.fromAsync(Deno.readDir(`${c.db}/SlicerAlbula-Scenes`))).find((e) => e.name.endsWith(".mrson.json"))!;
    const path = `${c.db}/SlicerAlbula-Scenes/${scene.name}`;
    const was = await Deno.readFile(path);
    await Deno.writeFile(path, new Uint8Array([...was, 0x20]));
    await assertRejects(() => moveAll(`${c.top}/databases`));
    const left = (await Array.fromAsync(Deno.readDir(c.db))).map((e) => e.name).filter((n) => n.startsWith(RECORD_FILE));
    assertEquals(left, []);
    await Deno.writeFile(path, was);
    await moveAll(`${c.top}/databases`);
    assertEquals(await moveAll(`${c.top}/databases`), []); // nothing moved twice
  } finally {
    await c.done();
  }
});

Deno.test("database: the copies on disk are taken in with their converter, stale once the converter moved, made again; a copy whose source changed is stale and is made again", async () => {
  const c = await clone();
  try {
    const [r] = await moveAll(`${c.top}/databases`);
    assertEquals(r.copiesNotTaken, []);
    let rec = openRecord(c.db);
    const copies = (rec.prepare("SELECT series FROM copies").all() as { series: string }[]).map((x) => x.series);
    assert(copies.length > 0, "the fixture has a working copy");
    // Made by converter 1 (version 1's): stale since stage 1 moved the number to 2, and made again (the remake).
    for (const s of copies) { const st = await copyState(rec, c.db, s); assert(!st.valid && /earlier converter/.test(st.why), JSON.stringify(st)); }
    rec.close();
    assertEquals(await remakeCopies(c.db), copies.length);
    rec = openRecord(c.db);
    for (const s of copies) assertEquals(await copyState(rec, c.db, s), { valid: true });
    // A source file's time moved: the copy is stale, and says why.
    const s = copies[0];
    const file = (rec.prepare("SELECT file FROM images WHERE series = ? LIMIT 1").get(s) as { file: string }).file;
    rec.close();
    await Deno.utime(`${c.db}/${file}`, new Date(), new Date(2020, 0, 1));
    rec = openRecord(c.db);
    const st = await copyState(rec, c.db, s);
    rec.close();
    assert(!st.valid && /changed/.test(st.why), JSON.stringify(st));
    const report = await checkDatabase(c.db, { fix: true });
    assertEquals(report.made.map((m) => m.series).includes(s), true, JSON.stringify(report.problems));
    rec = openRecord(c.db);
    assertEquals(await copyState(rec, c.db, s), { valid: true });
    rec.close();
  } finally {
    await c.done();
  }
});

Deno.test("database: Check reads every piece of every working copy against its checksum; a damaged copy is made again, said so", async () => {
  // Ron, 2026-11-15: "A, add it to Check" (the copy's recipe held, so a damaged piece was found only when the scan was read).
  const c = await clone();
  try {
    await moveAll(`${c.top}/databases`);
    await backupNow(c.db); // a daily copy, so the last check below has nothing else to say
    await checkDatabase(c.db, { fix: true }); // settles the series that are not scans
    let rec = openRecord(c.db);
    const s = (rec.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    assertEquals(await copyState(rec, c.db, s), { valid: true });
    rec.close();
    // One byte in the middle of the first piece of its first volume changed: the recipe still holds.
    const piece = `${c.db}/${COPY_FOLDER}/${s}.zarr/0/c/0/0/0`;
    const p = await Deno.readFile(piece);
    p[p.length >> 1] ^= 0xff;
    await Deno.writeFile(piece, p);
    rec = openRecord(c.db);
    assertEquals(await copyState(rec, c.db, s), { valid: true }, "the recipe alone cannot see it");
    rec.close();
    const report = await checkDatabase(c.db, { fix: true });
    assert(report.made.map((m) => m.series).includes(s), JSON.stringify(report.problems));
    assert(report.problems.some((x) => x.action === "fixed" && x.examples.some((e) => e.includes(s))), JSON.stringify(report.problems));
    // Made again: the next check finds nothing.
    const clean = await checkDatabase(c.db, { fix: true });
    assertEquals(clean.problems, [], JSON.stringify(clean.problems));
  } finally {
    await c.done();
  }
});

Deno.test("database: the maintenance function fixes derived pieces, reports what touches originals, and changes nothing else", async () => {
  const c = await clone();
  try {
    await moveAll(`${c.top}/databases`);
    await backupNow(c.db);
    // The first run settles the series the converter finds are not scans (recorded, not tried again).
    await checkDatabase(c.db, { fix: true });
    const clean = await checkDatabase(c.db, { fix: true });
    assertEquals(clean.problems, [], JSON.stringify(clean.problems));
    assert(clean.ok);

    // Problems put in on purpose.
    let w = openRecord(c.db, true);
    const copySeries = (w.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    const gone = (w.prepare("SELECT sop, file FROM images WHERE series != ? ORDER BY sop LIMIT 2").all(copySeries) as { sop: string; file: string }[]);
    w.prepare("DELETE FROM images WHERE sop = ?").run(gone[0].sop); // a catalog row removed: its file is on disk, unnamed
    w.prepare("INSERT INTO attributes (series, key, value, source, recorded) VALUES ('1.2.3.4', 'k', 'v', 'test', 'now')").run(); // points at nothing
    w.close();
    await Deno.remove(`${c.db}/${COPY_FOLDER}/${copySeries}.zarr`, { recursive: true }); // a working copy deleted
    const fileGone = gone[1].file;
    const fileBytes = await Deno.readFile(`${c.db}/${fileGone}`);
    await Deno.remove(`${c.db}/${fileGone}`); // a file the catalog names, gone
    const before = await checksums(c.db, (r) => r === RECORD_FILE || r.startsWith(`${COPY_FOLDER}/${copySeries}.zarr`));

    const report = await checkDatabase(c.db, { fix: true });
    const by = (a: string) => report.problems.filter((p) => p.action === a);
    assertEquals(by("fixed").flatMap((p) => p.examples).sort(), [copySeries, gone[0].file].sort());
    assert(by("fixed").some((p) => p.examples.includes(gone[0].file)), "the unnamed DICOM file is added from its header");
    const decide = by("for you to decide").flatMap((p) => p.examples);
    assert(decide.includes(fileGone), "the missing file is reported");
    assert(decide.some((e) => e.startsWith("1.2.3.4")), "the record pointing at nothing is reported");
    assertEquals(report.ok, false);
    // Originals left as they were: the stray record is still there; nothing but the remade copy and the record file changed.
    w = openRecord(c.db);
    assert(w.prepare("SELECT 1 FROM attributes WHERE series = '1.2.3.4'").get());
    assertEquals(await copyState(w, c.db, copySeries), { valid: true });
    w.close();
    const after = await checksums(c.db, (r) => r === RECORD_FILE || r.startsWith(`${COPY_FOLDER}/${copySeries}.zarr`));
    assertEquals(changedFiles(before, after), []);
    // With the person's word: the stray record and the missing file's row go, each kept in the reports.
    const { removeStrayRecords, removeRowsOfMissingFiles } = await import("./check.ts");
    assertEquals(removeStrayRecords(c.db), { madeFrom: 0, attributes: 1 });
    const seriesBefore = (() => { const r = openRecord(c.db); try { return [(r.prepare("SELECT COUNT(*) AS n FROM series").get() as { n: number }).n, (r.prepare("SELECT COUNT(*) AS n FROM made_from").get() as { n: number }).n]; } finally { r.close(); } })();
    assertEquals((await removeRowsOfMissingFiles(c.db)).images, 1);
    // Only the rows of the missing files go: the series and their "made from" records stay (critic 2026-11-14, 3b finding 2).
    const seriesAfter = (() => { const r = openRecord(c.db); try { return [(r.prepare("SELECT COUNT(*) AS n FROM series").get() as { n: number }).n, (r.prepare("SELECT COUNT(*) AS n FROM made_from").get() as { n: number }).n]; } finally { r.close(); } })();
    assertEquals(seriesAfter, seriesBefore);
    const again = await checkDatabase(c.db, { fix: true });
    assertEquals(again.problems.filter((p) => p.action !== "fixed"), [], JSON.stringify(again.problems));
    await Deno.writeFile(`${c.db}/${fileGone}`, fileBytes);
  } finally {
    await c.done();
  }
});

Deno.test("database: the replaced pieces go to the Trash only when the record file holds them; none of Slicer's catalog is left", async () => {
  const c = await clone();
  try {
    await moveAll(`${c.top}/databases`);
    const before = await checksums(c.db);
    // Not while a scene in the record file differs from its file.
    let w = openRecord(c.db, true);
    const uid = (w.prepare("SELECT uid FROM scenes LIMIT 1").get() as { uid: string }).uid;
    const doc = (w.prepare("SELECT document FROM scenes WHERE uid = ?").get(uid) as { document: Uint8Array }).document;
    w.prepare("UPDATE scenes SET document = ? WHERE uid = ?").run(new Uint8Array([1, 2, 3]), uid);
    w.close();
    await assertRejects(() => retireDatabase(c.db, c.trash));
    assertEquals((await Array.fromAsync(Deno.readDir(c.trashed))).length, 0);
    w = openRecord(c.db, true);
    w.prepare("UPDATE scenes SET document = ? WHERE uid = ?").run(doc, uid);
    w.close();

    const r = await retireDatabase(c.db, c.trash);
    const names = r.removed.map((x) => x.path);
    assert(names.includes(SLICER_CATALOG) && names.includes("albula-database.json") && names.includes(ARCHIVE_LIST) && names.some((n) => n.endsWith(".mrson.json")), names.join(", "));
    // The archive's list is in the record file, and says the description moved into it.
    {
      const rec = openRecord(c.db);
      const arc = rec.prepare("SELECT op, path, note FROM archive ORDER BY seq").all() as { op: string; path: string; note: string }[];
      rec.close();
      const listed = (await Deno.readTextFile(`${FIXTURE}/${NAME}/${ARCHIVE_LIST}`)).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
      assertEquals(arc.slice(0, listed.length).map((a) => [a.op, a.path]), listed.map((e: { op: string; path: string }) => [e.op, e.path]));
      const last = arc.filter((a) => a.path === "albula-database.json").pop()!;
      assertEquals(last.op, "remove");
      assert(/record file/.test(last.note), last.note);
    }
    const slicerPrefix = SLICER_CATALOG.replace(/\.sql$/, ""); // the catalog, its old copies and the tag cache
    assertEquals((await Array.fromAsync(Deno.readDir(c.db))).filter((e) => e.name.startsWith(slicerPrefix)).length, 0);
    // Found in the Trash byte for byte, and listed in the record file.
    const inTrash = await checksums(c.trashed);
    for (const p of names) assert([...inTrash.values()].includes(before.get(p)!), `${p} is not in the Trash as it was`);
    const rec = openRecord(c.db);
    assertEquals((rec.prepare("SELECT path FROM removed ORDER BY path").all() as { path: string }[]).map((x) => x.path), [...names].sort());
    rec.close();
    // Everything else as it was.
    const after = await checksums(c.db);
    assertEquals(changedFiles(before, after).filter((f) => f !== RECORD_FILE).sort(), [...names].sort());

    // The shared file goes when every database under it is moved; its other databases' rows are counted by kind only.
    const s = await retireShared(`${c.top}/databases`, c.trash);
    assert(s, "the shared file was retired");
    assertEquals(await Deno.stat(`${c.top}/databases/${SHARED_FILE}`).then(() => true, () => false), false);
    const counted = JSON.stringify(s.leftOut);
    assert(!/\d+\.\d+\.\d+\.\d+/.test(counted), `no series identifiers in the count: ${counted}`);
  } finally {
    await c.done();
  }
});

Deno.test("database: a daily copy of the record file is taken, kept seven at most, and put back", async () => {
  const c = await clone();
  try {
    await moveAll(`${c.top}/databases`);
    const first = await backupNow(c.db);
    for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 2)); await backupNow(c.db); }
    assertEquals((await backups(c.db)).length, 1, "one a day: today's newest");
    // Copies of earlier days are kept, one per day, seven days.
    const dir = `${await Deno.realPath(c.db)}/SlicerAlbula-Backups`;
    const today = (await backups(c.db))[0].file;
    for (let d = 1; d <= 9; d++) {
      const day = new Date(Date.now() - d * 86400_000).toISOString().replace(/[:.]/g, "-");
      for (const t of ["T01-00-00-000Z", "T02-00-00-000Z"]) await Deno.copyFile(`${dir}/${today}`, `${dir}/albula-${day.slice(0, 10)}${t}.sqlite`);
    }
    await backupNow(c.db);
    const kept = await backups(c.db);
    assertEquals(kept.length, 7);
    assertEquals(new Set(kept.map((k) => k.at.toISOString().slice(0, 10))).size, 7);
    assert(kept.slice(1).every((k) => k.file.includes("T02-00-00-000Z")), "the newest of each day");
    // A change, then the newest copy put back: the change is gone, the listing as before.
    const rec0 = openRecord(c.db);
    const series0 = (rec0.prepare("SELECT COUNT(*) AS n FROM series").get() as { n: number }).n;
    rec0.close();
    const w = openRecord(c.db, true);
    w.prepare("DELETE FROM series").run();
    w.close();
    await restoreBackup(c.db, (await backups(c.db))[0].file, c.trash);
    const rec = openRecord(c.db);
    assertEquals((rec.prepare("SELECT COUNT(*) AS n FROM series").get() as { n: number }).n, series0);
    rec.close();
    assert(first.startsWith("albula-"));
    // Named by local time with its offset (the time rule, 2026-11-21); one taken east of UTC (Berlin, "+01-00") is read at
    // its moment and can be put back (its critic, finding 2: the name check had no "+").
    assert(/^albula-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}[+-]\d\d-\d\d\.sqlite$/.test(first), first);
    const berlin = "albula-2026-11-21T10-00-00-000+01-00.sqlite";
    await Deno.copyFile(`${dir}/${first}`, `${dir}/${berlin}`).catch(async () => await Deno.copyFile(`${dir}/${(await backups(c.db))[0].file}`, `${dir}/${berlin}`));
    assertEquals((await backups(c.db)).find((b) => b.file === berlin)?.at.toISOString(), "2026-11-21T09:00:00.000Z");
    await restoreBackup(c.db, berlin, c.trash);
  } finally {
    await c.done();
  }
});

Deno.test("database: a series in two databases is marked in both; the shared file stays while a database is not moved", async () => {
  const c = await clone();
  try {
    // A second version 1 database holding the same series (a copy of the first), beside it, sharing the shared file.
    assert((await new Deno.Command("cp", { args: ["-cR", c.db, `${c.top}/databases/Twin`] }).output()).success);
    const { moveDatabase, seriesOfSlicerCatalog } = await import("./move.ts");
    const twin = seriesOfSlicerCatalog(`${c.top}/databases/Twin`);
    await moveDatabase(c.db, NAME, new Map([["Twin", twin]]));
    // Not yet: Twin is not moved, so the shared file stays.
    await assertRejects(() => retireShared(`${c.top}/databases`, c.trash), Error, "not moved yet");
    await moveDatabase(`${c.top}/databases/Twin`, "Twin", new Map([[NAME, seriesOfSlicerCatalog(c.db)]]));
    for (const [db, other] of [[c.db, "Twin"], [`${c.top}/databases/Twin`, NAME]]) {
      const rec = openRecord(db);
      const marks = rec.prepare("SELECT DISTINCT also_in FROM made_from UNION SELECT DISTINCT also_in FROM attributes").all() as { also_in: string | null }[];
      rec.close();
      assertEquals(marks.map((m) => m.also_in), [JSON.stringify([other])]);
    }
  } finally {
    await c.done();
  }
});

Deno.test("database: the retiring refuses when the record file's catalog or archive list is not the file's", async () => {
  const c = await clone();
  try {
    await moveAll(`${c.top}/databases`);
    for (const sql of [
      "UPDATE series SET description = 'changed' WHERE rowid = (SELECT MIN(rowid) FROM series)",
      "UPDATE archive SET path = 'elsewhere' WHERE seq = (SELECT MIN(seq) FROM archive)",
    ]) {
      const c2 = await clone();
      try {
        await moveAll(`${c2.top}/databases`);
        const w = openRecord(c2.db, true);
        w.exec(sql);
        w.close();
        await assertRejects(() => retireDatabase(c2.db, c2.trash), Error, "nothing was put in the Trash");
        assertEquals((await Array.fromAsync(Deno.readDir(c2.trashed))).length, 0);
      } finally {
        await c2.done();
      }
    }
  } finally {
    await c.done();
  }
});
