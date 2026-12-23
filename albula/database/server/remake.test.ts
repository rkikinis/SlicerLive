// THE REMAKE AT THE CONVERTER'S MOVE, as the critic of stage 1 as a whole found it could go wrong (qa/2026-12-10-stage-1-whole-
// critic.md in version 2's folder): an opening whose new copy cannot be made shows the old one (finding 1); an old copy with
// work on its series is kept when the new one would have another number of volumes (finding 3, R10); Check on a folder
// that cannot be written says so before reading anything (finding 4); a copy stopped part way, or moved aside, is cleared or
// put back (finding 6); an image check that did not run is tried again, three times in all (finding 5). Each on a
// throwaway copy of the version 1 fixture (ALBULA_VERSION1_FIXTURE), whose copies the move records with converter 1.

import { assert, assertEquals } from "jsr:@std/assert";
import { openRecord } from "./record.ts";
import { moveAll, SHARED_FILE } from "./move.ts";
import { addsAfter, CONVERTER, COPIES_TO_COMPARE, COPY_FOLDER, copyPath, copyState, sameUnderNow, sameUnderNowWhy } from "./copies.ts";
import { hasOtherCopies, otherCopiesWords } from "./background.ts";
import { checkDatabase } from "./check.ts";
import { openSeries } from "./database.ts";
import { conversionUnderWay } from "./convert.ts";
import { memoryGiven } from "./memory.ts";
import { copyEventsOf, recordCopyEvent } from "./provenance.ts";
import { remakeCopies } from "./current-copies.testing.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");
const NAME = "Test Data";

async function moved(): Promise<{ db: string; series: string[]; done: () => Promise<void> }> {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula remake " });
  await Deno.mkdir(`${top}/databases`);
  for (const n of [NAME, SHARED_FILE]) {
    const r = await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output();
    assert(r.success, `could not copy the fixture's ${n}`);
  }
  await moveAll(`${top}/databases`);
  const db = `${top}/databases/${NAME}`;
  const rec = openRecord(db);
  const series = (rec.prepare("SELECT series FROM copies ORDER BY series").all() as { series: string }[]).map((x) => x.series);
  rec.close();
  assert(series.length > 0, "the fixture has a working copy");
  const done = async () => {
    await Deno.chmod(db, 0o755).catch(() => {});
    await Deno.chmod(`${db}/${COPY_FOLDER}`, 0o755).catch(() => {});
    await Deno.remove(top, { recursive: true });
  };
  return { db, series, done };
}

const groupOf = async (db: string, s: string) => JSON.parse(await Deno.readTextFile(`${db}/${copyPath(s)}/zarr.json`)).attributes.albula;

Deno.test("remake: an opening whose new copy cannot be made shows the old one, said in plain words, and it is made later (finding 1)", async () => {
  const c = await moved();
  try {
    const s = c.series[0];
    await Deno.chmod(`${c.db}/${COPY_FOLDER}`, 0o555); // the copies' folder may only be read
    const r = await openSeries(c.db, s);
    assert(r.ok, JSON.stringify(r));
    assertEquals(r.ok && r.copy, copyPath(s));
    assert(r.ok && /could not be made now \(the database's folder cannot be written\); the earlier one is shown/.test(r.notice ?? ""), JSON.stringify(r));
    assert(r.ok && !/os error|mkdir|\//.test(r.notice!.replace(/could not be made now/, "")), `no system words or paths: ${r.ok && r.notice}`);
    await Deno.chmod(`${c.db}/${COPY_FOLDER}`, 0o755);
    // Then it is made, at the next opening.
    const again = await openSeries(c.db, s);
    assert(again.ok && /out of date; one was made now/.test(again.notice ?? ""), JSON.stringify(again));
  } finally {
    await c.done();
  }
});

Deno.test("remake: a series with work on it keeps its old copy when the new one would have another number of volumes, at opening and in Check; listed by Check (finding 3, R10)", async () => {
  const c = await moved();
  try {
    const s = c.series[0];
    // Work on it (a segmentation made from it), and an old copy recorded with one volume more than the new one will have.
    let w = openRecord(c.db, true);
    w.prepare("INSERT INTO made_from (child, parent, kind, label, created_at) VALUES ('2.25.1', ?, 'algorithm', 'test', '2026-12-10')").run(s);
    w.prepare("UPDATE copies SET frames = frames + 1 WHERE series = ?").run(s);
    const before = (w.prepare("SELECT frames, converter FROM copies WHERE series = ?").get(s) as { frames: number; converter: number });
    w.close();
    // The copy's own record says its volumes (the guard reads them there): one more too.
    const gfile = `${c.db}/${copyPath(s)}/zarr.json`;
    const g0 = JSON.parse(await Deno.readTextFile(gfile));
    g0.attributes.albula.frames = [...g0.attributes.albula.frames, "x"];
    await Deno.writeTextFile(gfile, JSON.stringify(g0));
    const group = await Deno.readTextFile(gfile);
    const r = await openSeries(c.db, s);
    // (The fixture's series already has work on it: segmentations made from it and a saved scene.)
    assert(r.ok && /instead of \d+, and there is work on it \(\d+ series made from it[^)]*\), so it is shown as before\. Check this database lists it/.test(r.notice ?? ""), JSON.stringify(r));
    assertEquals(await Deno.readTextFile(`${c.db}/${copyPath(s)}/zarr.json`), group, "the old copy as it was");
    let rec = openRecord(c.db);
    assertEquals(rec.prepare("SELECT frames, converter FROM copies WHERE series = ?").get(s), before);
    assertEquals(copyEventsOf(rec, s).at(-1)?.what, "kept");
    rec.close();
    // Opened again: not converted again (no time spent), the same words.
    const t0 = performance.now();
    const r2 = await openSeries(c.db, s);
    assert(r2.ok && /shown as before/.test(r2.notice ?? "") && performance.now() - t0 < 2000, JSON.stringify(r2));
    // Check: the others made again, this one kept and listed for the person.
    const report = await checkDatabase(c.db, { fix: true });
    assert(!report.made.some((m) => m.series === s), "not made again by Check");
    const p = report.problems.find((x) => x.action === "for you to decide" && /another number of volumes/.test(x.what));
    assert(p && p.examples.some((e) => e.startsWith(s)), JSON.stringify(report.problems));
    rec = openRecord(c.db);
    assertEquals((rec.prepare("SELECT converter FROM copies WHERE series = ?").get(s) as { converter: number }).converter, before.converter);
    rec.close();
    // The work gone: Check makes it as any other.
    w = openRecord(c.db, true);
    w.prepare("DELETE FROM made_from WHERE parent = ?").run(s);
    w.prepare("DELETE FROM scenes WHERE instr(CAST(document AS TEXT), ?) > 0").run(s);
    try { w.prepare("DELETE FROM scene_work WHERE instr(CAST(document AS TEXT), ?) > 0").run(s); } catch { /* no unsaved work kept */ }
    w.close();
    const after = await checkDatabase(c.db, { fix: true });
    assert(after.made.some((m) => m.series === s), JSON.stringify(after.problems));
  } finally {
    await c.done();
  }
});

Deno.test("remake: Check with fixes on a database whose folder cannot be written checks and reports, tries no copy and keeps no report (finding 4; second round, finding 7)", async () => {
  const c = await moved();
  try {
    const rec = openRecord(c.db);
    const reports = (rec.prepare("SELECT COUNT(*) AS n FROM reports").get() as { n: number }).n;
    rec.close();
    await Deno.chmod(c.db, 0o555);
    const r = await checkDatabase(c.db, { fix: true });
    assertEquals(r.made, []);
    assert(r.problems.some((p) => p.action === "failed" && /cannot be written .*fixes nothing/.test(p.what)), JSON.stringify(r.problems));
    assert(r.problems.some((p) => p.action === "to fix" && /without a valid working copy/.test(p.what)), "what it found is still reported");
    await Deno.chmod(c.db, 0o755);
    const after = openRecord(c.db);
    assertEquals((after.prepare("SELECT COUNT(*) AS n FROM reports").get() as { n: number }).n, reports);
    after.close();
  } finally {
    await c.done();
  }
});

Deno.test("remake: the guard holds when the series' files changed too: the copy there is kept and shown, the new one not made (second round, finding 1)", async () => {
  const c = await moved();
  try {
    const s = c.series[0];
    const w = openRecord(c.db, true);
    w.prepare("UPDATE copies SET frames = frames + 1 WHERE series = ?").run(s);
    const file = (w.prepare("SELECT file FROM images WHERE series = ? LIMIT 1").get(s) as { file: string }).file;
    const before = w.prepare("SELECT * FROM copies WHERE series = ?").get(s);
    w.close();
    // The copy's own record says its volumes: the guard reads them there, so make the copy say one more too.
    const gfile = `${c.db}/${copyPath(s)}/zarr.json`;
    const g = JSON.parse(await Deno.readTextFile(gfile));
    g.attributes.albula.frames = [...g.attributes.albula.frames, "x"];
    await Deno.writeTextFile(gfile, JSON.stringify(g));
    await Deno.utime(`${c.db}/${file}`, new Date(), new Date(2021, 0, 1));
    const r = await openSeries(c.db, s);
    assert(r.ok && /there is work on it .*shown as before \(its files changed since that copy was made\)/.test(r.notice ?? ""), JSON.stringify(r));
    const rec = openRecord(c.db);
    assertEquals(rec.prepare("SELECT * FROM copies WHERE series = ?").get(s), before);
    rec.close();
  } finally {
    await c.done();
  }
});

Deno.test("remake: a copy on disk whose row was never written is not taken for the old one (second round, finding 5)", async () => {
  const c = await moved();
  try {
    await remakeCopies(c.db);
    const s = c.series[0];
    const w = openRecord(c.db, true);
    w.prepare("UPDATE copies SET converter = 1 WHERE series = ?").run(s); // the row as before the remake; the copy is the new one
    w.close();
    const rec = openRecord(c.db);
    const st = await copyState(rec, c.db, s);
    rec.close();
    assert(!st.valid && !st.older && /not the one recorded/.test(st.why), JSON.stringify(st));
  } finally {
    await c.done();
  }
});

Deno.test("remake: why a copy could not be made, in words: a file that cannot be read is not a folder that cannot be written; paths and the system's words go to the log (second round, finding 9)", async () => {
  const { inWords } = await import("./convert.ts");
  assertEquals(inWords(new Error("Permission denied (os error 13): readfile '/a/b.dcm'")), "a file of the series cannot be read (Albula is not allowed to)");
  assertEquals(inWords(new Error("Permission denied (os error 13): mkdir '/a/SlicerAlbula-Zarr/x.zarr.part-1'")), "the database's folder cannot be written");
  assertEquals(inWords(new Error("No space left on device (os error 28)")), "the disk is full");
  const was = console.error;
  console.error = () => {};
  try {
    assertEquals(inWords(new Error("the converter stopped without an answer: error: Uncaught at file:///x/convert.ts:1:1")), "the converter failed (the details are in Albula's log)");
  } finally {
    console.error = was;
  }
  assertEquals(inWords(new Error("Not enough free memory")), "Not enough free memory");
});

Deno.test("remake: Check clears a copy stopped part way and puts back an old copy moved aside when its new one never came (finding 6)", async () => {
  const c = await moved();
  try {
    await remakeCopies(c.db);
    const s = c.series[0];
    const dir = `${c.db}/${COPY_FOLDER}`;
    await Deno.mkdir(`${dir}/${s}.zarr.part-0badc0de/0`, { recursive: true });
    await Deno.rename(`${dir}/${s}.zarr`, `${dir}/${s}.zarr.old-0ddba11a`); // stopped between the two renames
    const report = await checkDatabase(c.db, { fix: true });
    const left = (await Array.fromAsync(Deno.readDir(dir))).map((e) => e.name).filter((n) => /\.(part|old)-/.test(n));
    assertEquals(left, []);
    const rec = openRecord(c.db);
    assertEquals(await copyState(rec, c.db, s), { valid: true });
    rec.close();
    assert(!report.made.some((m) => m.series === s), "put back, not made again");
  } finally {
    await c.done();
  }
});

Deno.test("remake: an image check that did not run for a cause that may pass is tried again by Check, three tries in all (finding 5)", async () => {
  const c = await moved();
  try {
    await remakeCopies(c.db);
    const s = c.series[0];
    const file = `${c.db}/${copyPath(s)}/zarr.json`;
    const setCheck = async (check: Record<string, unknown>) => {
      const g = JSON.parse(await Deno.readTextFile(file));
      g.attributes.albula.imageCheck = check;
      await Deno.writeTextFile(file, JSON.stringify(g));
    };
    const notRun = { program: "dcm2niix", version: "", answer: "not read", volumes: 1, matched: 0, theirs: 0, named: 0, words: "dcm2niix did not finish within 120 s", writtenByAlbula: false, ms: 0, again: true };
    await setCheck({ ...notRun, tries: 1 });
    const r = await checkDatabase(c.db, { fix: true, pieces: false });
    assert(r.made.some((m) => m.series === s), JSON.stringify(r.problems));
    const check = (await groupOf(c.db, s)).imageCheck;
    assert(check.answer !== "not read" || (check.again && check.tries === 2), JSON.stringify(check));
    // A third try was the last: not tried again.
    await setCheck({ ...notRun, tries: 3 });
    const r3 = await checkDatabase(c.db, { fix: true, pieces: false });
    assert(!r3.made.some((m) => m.series === s), "not tried a fourth time");
    // A cause that does not pass (no program for this computer) is not tried again.
    await setCheck({ ...notRun, again: undefined, words: "no dcm2niix program for this computer" });
    const r4 = await checkDatabase(c.db, { fix: true, pieces: false });
    assert(!r4.made.some((m) => m.series === s));
    assertEquals(CONVERTER, 5);
  } finally {
    await c.done();
  }
});

Deno.test("converters 3 and 4: a copy of converter 2 that left out no image in another orientation is taken as it is; one that did, and any of converter 3, is made again, the volumes kept at their places (TRACKING-LIST 72)", () => {
  assertEquals(sameUnderNow(2, []), true);
  assertEquals(sameUnderNow(2, ["2 images whose slices are not evenly spaced"]), true);
  assertEquals(sameUnderNow(2, ["1 image in another orientation"]), false);
  assertEquals(sameUnderNow(2, undefined), false, "a record without the list is not taken on trust");
  assertEquals(sameUnderNow(3, []), false, "a copy of converter 3 is made again");
  assertEquals(sameUnderNow(1, []), false, "a copy of converter 1 is made again");
  assertEquals([addsAfter(2), addsAfter(3), addsAfter(1), addsAfter(undefined)], [true, true, false, false]);
});

Deno.test("converter 5: a copy of converter 4 is taken as it is, but for the two series it groups otherwise (PD-1-Lung-00016's GE passes), which are made again (Ron, 2026-12-12)", () => {
  assertEquals(sameUnderNow(4, []), true);
  assertEquals(sameUnderNow(4, [], "2.25.any"), true);
  assertEquals(sameUnderNow(4, [], "1.3.6.1.4.1.14519.5.2.1.3098.5025.250693792562564048472081327018"), false);
  assertEquals(sameUnderNow(2, [], "1.3.6.1.4.1.14519.5.2.1.3098.5025.248424528012625759221034190618"), false);
  assertEquals(addsAfter(4), false);
});

Deno.test("a copy taken as it is: Check writes the current converter into its row, once, with its own event; it is not then counted as left to make, and its damage is still repaired (the critic of converter 3, findings 4 and 5)", async () => {
  const c = await moved();
  try {
    await remakeCopies(c.db);
    const s = c.series[0];
    const file = `${c.db}/${copyPath(s)}/zarr.json`;
    // As a copy of converter 2 that left nothing out in another orientation: its own record and its row say 2.
    const g = JSON.parse(await Deno.readTextFile(file));
    g.attributes.albula.code = "albula-converter-2";
    g.attributes.albula.leftOut = [];
    await Deno.writeTextFile(file, JSON.stringify(g));
    const w = openRecord(c.db, true);
    w.prepare("UPDATE copies SET converter = 2 WHERE series = ?").run(s);
    w.close();
    const count = (sql: string, ...args: (string | number)[]) => { const r = openRecord(c.db); try { return (r.prepare(sql).get(...args) as { n: number }).n; } finally { r.close(); } };
    const st = async () => { const r = openRecord(c.db); try { return await copyState(r, c.db, s); } finally { r.close(); } };
    assertEquals(await st(), { valid: true, accepted: 2, acceptedWhy: sameUnderNowWhy(2, []) });
    const r1 = await checkDatabase(c.db, { fix: true, pieces: false });
    assert(!r1.made.some((m) => m.series === s), "not made again");
    assertEquals(count("SELECT converter AS n FROM copies WHERE series = ?", s), CONVERTER);
    // BOTH NUMBERS KEPT (the versioning critic of 2026-12-13, findings 1 and 2): the converter it counts as, and the one
    // that wrote it, which the copy's own label says; the note gives the reason the current converter's check gave.
    assertEquals(count("SELECT made_by AS n FROM copies WHERE series = ?", s), 2);
    assertEquals(await st(), { valid: true });
    const ev = (() => { const r = openRecord(c.db); try { return copyEventsOf(r, s); } finally { r.close(); } })();
    assertEquals([ev.at(-1)!.what, ev.at(-1)!.by], ["accepted", `converter ${CONVERTER}`]);
    assertEquals(ev.at(-1)!.note, `taken as it is: made by converter 2; converter ${CONVERTER} makes it the same: ${sameUnderNowWhy(2, [])}`);
    assert(!hasOtherCopies(c.db), "nothing for the background to look at");
    // Nothing left of another converter: the background's and the build's counts.
    assertEquals(count("SELECT COUNT(*) AS n FROM copies WHERE converter <> ?", CONVERTER), 0);
    // A second Check writes nothing more for it.
    await checkDatabase(c.db, { fix: true, pieces: false });
    assertEquals((() => { const r = openRecord(c.db); try { return copyEventsOf(r, s).length; } finally { r.close(); } })(), ev.length);
    // One that did leave out an image in another orientation is made again.
    g.attributes.albula.leftOut = ["1 image in another orientation"];
    await Deno.writeTextFile(file, JSON.stringify(g));
    const w2 = openRecord(c.db, true);
    w2.prepare("UPDATE copies SET converter = 2 WHERE series = ?").run(s);
    w2.close();
    assertEquals((await st()).valid, false);
    const r2 = await checkDatabase(c.db, { fix: true, pieces: false });
    assert(r2.made.some((m) => m.series === s), JSON.stringify(r2.problems));
    assertEquals((await groupOf(c.db, s)).code, `albula-converter-${CONVERTER}`);
  } finally {
    await c.done();
  }
});

// THE COPIES TAKEN AS THEY ARE BEFORE THE ROW KEPT BOTH NUMBERS (Ron, 2026-12-13, question 3 of the versioning review: "A"):
// 62 in SlicerAlbulaMain and 2 in Martinos Prisma, labeled converter 4, their rows saying 5 and nothing else. Albula's own
// path makes them again under converter 5 at its next start (the background's look, then Check), each old copy kept aside
// until tools/compare-remade-copies.ts has compared it with the new one, image by image.
Deno.test("a copy taken as it is before its row kept the converter that wrote it is made again by Check, its old copy kept aside to compare; the background looks for such copies; once made, nothing more", async () => {
  const c = await moved();
  try {
    await remakeCopies(c.db);
    const s = c.series[0];
    const file = `${c.db}/${copyPath(s)}/zarr.json`;
    // As the 64 are: their own label converter 4, their row the current converter, their newest event "accepted".
    const g = JSON.parse(await Deno.readTextFile(file));
    g.attributes.albula.code = "albula-converter-4";
    g.attributes.albula.leftOut = [];
    await Deno.writeTextFile(file, JSON.stringify(g));
    const w = openRecord(c.db, true);
    recordCopyEvent(w, s, "accepted", `converter ${CONVERTER}`, {}, "taken as it is: converter 5 makes the copy of converter 4 the same (it left out no image in another orientation)");
    w.close();
    const st = async () => { const r = openRecord(c.db); try { return await copyState(r, c.db, s); } finally { r.close(); } };
    const before = await st();
    assertEquals([before.valid, !before.valid && before.compare, !before.valid && before.why], [false, true, `it was taken as it is from converter 4 by converter ${CONVERTER} without its images compared; made again to compare them (Ron, 2026-12-13: "A")`]);
    assert(hasOtherCopies(c.db), "the background looks at this database at the next start");
    // The start's log says why, and that the old copy is set aside (the critic of the afternoon fixes, finding 8: it said
    // "working copies of an earlier converter are left to make").
    assertEquals(await otherCopiesWords(c.db), `1 working copy taken as it is from converter 4 by converter ${CONVERTER} without its images compared is made again to compare them (Ron, 2026-12-13: "A"), its old copy set aside in ${COPIES_TO_COMPARE}`);
    const r = await checkDatabase(c.db, { fix: true, pieces: false });
    assert(r.made.some((m) => m.series === s), JSON.stringify(r.problems));
    assertEquals((await groupOf(c.db, s)).code, `albula-converter-${CONVERTER}`);
    const aside = JSON.parse(await Deno.readTextFile(`${c.db}/${COPIES_TO_COMPARE}/${s}.zarr/zarr.json`)).attributes.albula;
    assertEquals(aside.code, "albula-converter-4", "the old copy, kept aside");
    assertEquals(await st(), { valid: true });
    assert(!hasOtherCopies(c.db));
    const ev = (() => { const rr = openRecord(c.db); try { return copyEventsOf(rr, s); } finally { rr.close(); } })();
    assertEquals(ev.at(-1)!.what, "remade");
    // Its own record says where the old copy went, and why (finding 8).
    assertEquals(ev.at(-1)!.note, `its old copy set aside in ${COPIES_TO_COMPARE}, to be compared with this one image by image (tools/compare-remade-copies.ts), then put in the Trash: it was taken as it is from converter 4 by converter ${CONVERTER} without its images compared; made again to compare them (Ron, 2026-12-13: "A")`);
    // Check again: nothing made, the old copy still aside; Check's look for files the catalog does not name passes it by.
    const r2 = await checkDatabase(c.db, { fix: true, pieces: false });
    assert(!r2.made.some((m) => m.series === s));
    assert(!r2.problems.some((p) => JSON.stringify(p).includes(COPIES_TO_COMPARE)), JSON.stringify(r2.problems));
    assert(await Deno.stat(`${c.db}/${COPIES_TO_COMPARE}/${s}.zarr/zarr.json`).then(() => true, () => false));
  } finally {
    await c.done();
  }
});

// A FAILED MOVE ASIDE FREES THE SERIES (the critic of the afternoon fixes, 2026-12-13, finding 1). The move of the old copy
// into SlicerAlbula-Zarr-Old stood before the conversion's `try`: when it threw, the series' lock never ended and the memory
// reserved for it was never given back, so every later opening of the series waited for as long as the server ran. Here the
// move fails because a file holds the name SlicerAlbula-Zarr-Old (as a folder another program holds open does on Windows).
Deno.test("a copy made again to compare whose old copy cannot be moved aside: the opening shows the old copy, says why in words, and leaves the series free (its lock ended, its memory given back)", async () => {
  const c = await moved();
  try {
    await remakeCopies(c.db);
    const s = c.series[0];
    const file = `${c.db}/${copyPath(s)}/zarr.json`;
    const g = JSON.parse(await Deno.readTextFile(file));
    g.attributes.albula.code = "albula-converter-4";
    g.attributes.albula.leftOut = [];
    await Deno.writeTextFile(file, JSON.stringify(g));
    await Deno.writeTextFile(`${c.db}/${COPIES_TO_COMPARE}`, "not a folder");
    const given = memoryGiven();
    const r = await openSeries(c.db, s);
    assert(r.ok, JSON.stringify(r));
    assertEquals(r.ok && r.copy, copyPath(s));
    assertEquals(r.ok && r.notice, `A new working copy of this scan could not be made now (its earlier working copy could not be moved aside to be compared with the new one: something else in the database's folder already has the name ${COPIES_TO_COMPARE}. It stays where it was); the earlier one is shown. It is made again later.`);
    assertEquals(conversionUnderWay(c.db, s), undefined, "the series' lock ended");
    assertEquals(memoryGiven(), given, "its memory given back");
    assertEquals((await groupOf(c.db, s)).code, "albula-converter-4", "the old copy where it was");
    // The next try is not held up: with the name free, the copy is made and the old one kept aside.
    await Deno.remove(`${c.db}/${COPIES_TO_COMPARE}`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = await Promise.race([openSeries(c.db, s), new Promise<"waiting">((ok) => { timer = setTimeout(() => ok("waiting"), 60_000); })]);
    clearTimeout(timer);
    assert(again !== "waiting" && again.ok, JSON.stringify(again));
    assertEquals((await groupOf(c.db, s)).code, `albula-converter-${CONVERTER}`);
    assertEquals(JSON.parse(await Deno.readTextFile(`${c.db}/${COPIES_TO_COMPARE}/${s}.zarr/zarr.json`)).attributes.albula.code, "albula-converter-4");
    // The opening's "remade" event says where the old copy went (the critic of the afternoon fixes, finding 8).
    const last = (() => { const rr = openRecord(c.db); try { return copyEventsOf(rr, s).at(-1)!; } finally { rr.close(); } })();
    assertEquals(last.what, "remade");
    assert(last.note?.startsWith(`its old copy set aside in ${COPIES_TO_COMPARE}, to be compared with this one image by image`), JSON.stringify(last));
  } finally {
    await c.done();
  }
});
