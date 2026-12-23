// WHERE EACH SERIES CAME FROM, AND EVERY TIME ITS COPY WAS MADE (provenance.ts; stage 1 of the single copy, piece 6;
// ONE-COPY-STAGE-1.md section 4 and "How it is checked"): no `copies` row is written or removed outside the one writer; the
// tables are made at a first write and read as empty when missing; a database moved from version 1 gets its sources from
// the backfill; scans taken in from a folder say so; a copy remade keeps its old date as an event; a transfer carries
// the rows and adds its own; Check's backfill fills a database that has none; a deleted series takes its sources along.

import { assert, assertEquals } from "jsr:@std/assert";
import { moveAll, SHARED_FILE } from "./move.ts";
import { createRecord, hasTable, openRecord, RECORD_FILE } from "./record.ts";
import { copyEventsOf, sourcesOf } from "./provenance.ts";
import { importFiles } from "./import.ts";
import { transferSeries } from "./transfer.ts";
import { checkDatabase } from "./check.ts";
import { deleteSeries } from "./write.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

Deno.test("provenance: no copies, series_source or copy_events row is written, removed or changed outside the one writer (provenance.ts)", async () => {
  const offenders: string[] = [];
  const walk = async (dir: string) => {
    for await (const e of Deno.readDir(dir)) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory && e.name !== "vendor") await walk(p);
      else if (e.isFile && p.endsWith(".ts") && !/\.test\.ts$|\.testing\.ts$/.test(p) && !p.endsWith("/provenance.ts")) {
        const text = await Deno.readTextFile(p);
        // The three tables, written, removed or changed in any form (quoted, qualified), or dropped or altered (the critic of
        // piece 6, finding 9).
        if (/(INTO|DELETE\s+FROM|UPDATE|DROP\s+TABLE(\s+IF\s+EXISTS)?|ALTER\s+TABLE|REPLACE\s+INTO)\s+(\w+\.)?["'`\[]?(copies|series_source|copy_events)\b/i.test(text)) offenders.push(p);
      }
    }
  };
  await walk(decodeURIComponent(new URL("../../", import.meta.url).pathname).replace(/\/$/, ""));
  assertEquals(offenders, []);
});

async function fixture(prefix: string) {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix });
  await Deno.mkdir(`${top}/databases`);
  for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
  await moveAll(`${top}/databases`);
  return { top, db: `${top}/databases/Test Data` };
}
const q = <T,>(f: string, fn: (d: ReturnType<typeof openRecord>) => T): T => { const d = openRecord(f); try { return fn(d); } finally { d.close(); } };

Deno.test("provenance: a database moved from version 1 has a source for every series, and its copies' dates as events", async () => {
  const { top, db } = await fixture("albula provenance move ");
  try {
    const series = q(db, (d) => (d.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid));
    for (const s of series) assert(q(db, (d) => sourcesOf(d, s)).length === 1, `${s}: one source`);
    const copied = q(db, (d) => d.prepare("SELECT series, made_at FROM copies").all() as { series: string; made_at: string }[]);
    assert(copied.length > 0);
    for (const c of copied) assertEquals(q(db, (d) => copyEventsOf(d, c.series).map((e) => [e.what, e.at])), [["recorded", c.made_at]]);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("provenance: scans taken in say the folder they came from; a copy remade keeps its old date; a transfer carries the rows and adds its own; a delete takes them along", async () => {
  const { top, db } = await fixture("albula provenance ways ");
  try {
    // A new database, scans taken in from a folder (the fixture's own files, copied out).
    await Deno.mkdir(`${top}/databases/Second`);
    createRecord(`${top}/databases/Second/${RECORD_FILE}`).close();
    const second = `${top}/databases/Second`;
    const scan = q(db, (d) => (d.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series);
    const files = q(db, (d) => (d.prepare("SELECT file FROM images WHERE series = ?").all(scan) as { file: string }[]).map((r) => r.file));
    await Deno.mkdir(`${top}/outside/disc`, { recursive: true });
    for (const [i, f] of files.entries()) await Deno.copyFile(`${db}/${f}`, `${top}/outside/disc/f${i}.dcm`);
    const imp = await importFiles(second, files.map((_, i) => `${top}/outside/disc/f${i}.dcm`));
    assertEquals(imp.series.map((s) => s.uid), [scan]);
    const real = `${top}/outside/disc`; // as the folder was named
    assertEquals(q(second, (d) => sourcesOf(d, scan).map((s) => [s.how, s.from])), [["taken in from a folder", real]]);
    const ev = q(second, (d) => copyEventsOf(d, scan));
    assertEquals(ev.map((e) => e.what), ["made"]);
    assert(ev[0].group_sha256 && ev[0].headers_sha256 && ev[0].image_check && JSON.parse(ev[0].image_check).answer === "agrees", JSON.stringify(ev[0]));

    // In the first database: Check remakes a copy whose files' times changed; its old date stays as the first event.
    const old = q(db, (d) => (d.prepare("SELECT made_at FROM copies WHERE series = ?").get(scan) as { made_at: string }).made_at);
    const t = new Date(Date.now() - 3_600_000);
    await Deno.utime(`${db}/${files[0]}`, t, t);
    await checkDatabase(db, { fix: true, pieces: false });
    assertEquals(q(db, (d) => copyEventsOf(d, scan).map((e) => [e.what, e.what === "recorded" ? e.at : ""])), [["recorded", old], ["remade", ""]]);

    // A transfer into a third database: the first's rows carried, then the transfer's own.
    await Deno.mkdir(`${top}/databases/Third`);
    createRecord(`${top}/databases/Third/${RECORD_FILE}`).close();
    const third = `${top}/databases/Third`;
    await transferSeries({ name: "Second", folder: second }, { name: "Third", folder: third }, [scan]);
    assertEquals(q(third, (d) => sourcesOf(d, scan).map((s) => [s.how, s.from])), [["taken in from a folder", real], ["transfer", "Second"]]);

    // A delete: its sources go with it; its copy's removal is an event.
    await deleteSeries(third, [scan], { trash: async (p) => { await Deno.remove(p, { recursive: true }); } });
    assertEquals(q(third, (d) => sourcesOf(d, scan)), []);
    assertEquals(q(third, (d) => copyEventsOf(d, scan).map((e) => e.what)), ["made", "removed"]);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("provenance: a database without the tables reads them as empty; Check's backfill records every series", async () => {
  const { top, db } = await fixture("albula provenance backfill ");
  try {
    const w = openRecord(db, true);
    w.exec("DROP TABLE series_source; DROP TABLE copy_events;");
    w.close();
    assertEquals(q(db, (d) => [hasTable(d, "series_source"), sourcesOf(d, "x"), copyEventsOf(d, "x")]), [false, [], []]);
    const before = await checkDatabase(db, { fix: false, pieces: false });
    assert(before.problems.some((p) => /no record of where they came from/.test(p.what) && p.action === "to fix"));
    const after = await checkDatabase(db, { fix: true, pieces: false });
    assert(after.problems.some((p) => /recorded from what the database holds/.test(p.what) && p.action === "fixed"), JSON.stringify(after.problems));
    const n = q(db, (d) => (d.prepare("SELECT COUNT(*) AS n FROM series WHERE uid NOT IN (SELECT series FROM series_source)").get() as { n: number }).n);
    assertEquals(n, 0);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("provenance: the backfill -- made from another series before anything else, IDC only when IDC's download set it, dated by when the images came in; a transfer out of a database without the tables keeps the first way in; a round trip adds nothing false (the critic of piece 6, findings 1-3, 5)", async () => {
  const { top, db } = await fixture("albula provenance backfill 2 ");
  try {
    const w = openRecord(db, true);
    w.exec("DROP TABLE series_source; DROP TABLE copy_events;");
    // A series made from another, its collection set by a person; another whose collection IDC's download set.
    // The test database's segmentation (made by an algorithm from its MR), and the MR, its own "made from" (a crop of a
    // series not here) taken out so that it is a plain series.
    const made = (w.prepare("SELECT child FROM made_from WHERE kind = 'algorithm' LIMIT 1").get() as { child: string }).child;
    const plain = (w.prepare("SELECT uid FROM series WHERE modality = 'MR' LIMIT 1").get() as { uid: string }).uid;
    w.prepare("DELETE FROM made_from WHERE child = ?").run(plain);
    w.prepare("INSERT OR REPLACE INTO attributes (series, key, value, source, recorded) VALUES (?, 'collection', 'someone''s label', 'user', 'now')").run(made);
    w.prepare("INSERT OR REPLACE INTO attributes (series, key, value, source, recorded) VALUES (?, 'collection', 'anti_pd_1_lung', 'idc', 'now')").run(plain);
    w.close();
    // Out to a new database before any Check: the first way in goes with it.
    await Deno.mkdir(`${top}/databases/Second`);
    createRecord(`${top}/databases/Second/${RECORD_FILE}`).close();
    const second = `${top}/databases/Second`;
    await transferSeries({ name: "Test Data", folder: db }, { name: "Second", folder: second }, [made, plain]);
    const firstOf = (f: string, s: string) => q(f, (d) => sourcesOf(d, s)).map((r) => [r.how, r.from]);
    assertEquals(firstOf(second, made)[0][0], "made from another series");
    assertEquals(firstOf(second, plain), [["downloaded from IDC", "anti_pd_1_lung"], ["transfer", "Test Data"]]);
    // Dated by when its images came in.
    const added = q(db, (d) => (d.prepare("SELECT added FROM images WHERE series = ? ORDER BY julianday(added) LIMIT 1").get(plain) as { added: string }).added);
    assertEquals(q(db, (d) => sourcesOf(d, plain))[0].at, added);
    // Back again (a round trip): nothing that says it came from where it is; no row twice.
    const before = q(db, (d) => sourcesOf(d, plain)).length;
    await transferSeries({ name: "Second", folder: second }, { name: "Test Data", folder: db }, [plain]);
    const after = q(db, (d) => sourcesOf(d, plain));
    assertEquals(after.length, before, JSON.stringify(after));
    assert(!after.some((r) => r.how === "transfer" && r.from === "Test Data"), "not from itself");
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});
