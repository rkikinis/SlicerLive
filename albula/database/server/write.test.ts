// Step 2's tests of writing through the module (STEP-2.md item 7, "Each writing function does what it does today, by
// its effect on a throwaway copy of a database"; "One writer"). On a throwaway copy of the version 1 database kept for
// the tests (ALBULA_VERSION1_FIXTURE), moved first.

import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert";
import { DatabaseSync } from "node:sqlite";
import { openRecord, RECORD_FILE } from "./record.ts";
import { moveAll, SHARED_FILE } from "./move.ts";
import { copyState } from "./copies.ts";
import { addSeries, cohorts, deleteCohort, type FileMeta, setAttribute, setCohortMembers } from "./write.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

async function moved(): Promise<{ db: string; done: () => Promise<void> }> {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula write " });
  await Deno.mkdir(`${top}/databases`);
  for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
  await moveAll(`${top}/databases`);
  return { db: `${top}/databases/Test Data`, done: () => Deno.remove(top, { recursive: true }) };
}

const sha = async (p: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", await Deno.readFile(p)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const one = <T>(db: string, sql: string, ...a: (string | number)[]) => {
  const r = openRecord(db);
  try {
    return r.prepare(sql).get(...a) as T;
  } finally {
    r.close();
  }
};

/** Where a series added by a test came from (stage 1, piece 6: every way in says it). */
const TEST_SOURCE = { how: "a test" };

Deno.test("write: a series Albula wrote enters the database in one step, with its made-from record and its working copy", async () => {
  const c = await moved();
  try {
    const rec = openRecord(c.db);
    const scan = rec.prepare("SELECT s.uid, s.study FROM series s JOIN copies c ON c.series = s.uid LIMIT 1").get() as { uid: string; study: string };
    const files = (rec.prepare("SELECT file FROM images WHERE series = ? ORDER BY file").all(scan.uid) as { file: string }[]).map((r) => r.file);
    rec.close();
    // The same images, written again as a derived series in a folder of their own (as a saving module would).
    await Deno.mkdir(`${c.db}/derived-test`);
    const newUid = "2.25.111122223333444455556666777788889999";
    const metas: { file: string; meta: FileMeta }[] = [];
    for (const [i, f] of files.entries()) {
      await Deno.copyFile(`${c.db}/${f}`, `${c.db}/derived-test/${i}.dcm`);
      metas.push({ file: `derived-test/${i}.dcm`, meta: { sopInstanceUID: `${newUid}.${i + 1}`, seriesInstanceUID: newUid, studyInstanceUID: scan.study,
        modality: "MR", seriesNumber: "901", seriesDate: "20261112", seriesDescription: "derived for the test", derivedFrom: { parentSeriesUID: scan.uid, kind: "algorithm", label: "test" } } });
    }
    const r = await addSeries(c.db, metas, { source: TEST_SOURCE });
    assertEquals(r.instances, files.length);
    assert(r.copy.made, JSON.stringify(r.copy));
    const row = one<{ number: number; date: string; description: string }>(c.db, "SELECT number, date, description FROM series WHERE uid = ?", newUid);
    assertEquals(row, { number: 901, date: "2026-11-12", description: "derived for the test" });
    assertEquals(one<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM images WHERE series = ?", newUid).n, files.length);
    assertEquals(one<{ parent: string; label: string }>(c.db, "SELECT parent, label FROM made_from WHERE child = ?", newUid), { parent: scan.uid, label: "test" });
    const db = openRecord(c.db);
    assertEquals(await copyState(db, c.db, newUid), { valid: true });
    db.close();
    // Saved again: one made-from record, not two.
    await addSeries(c.db, metas, { source: TEST_SOURCE });
    assertEquals(one<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM made_from WHERE child = ?", newUid).n, 1);
  } finally {
    await c.done();
  }
});

Deno.test("write: a volume from a file gets its patient and study; the patient is reused by its Patient ID", async () => {
  const c = await moved();
  try {
    const seg = one<{ file: string; series: string }>(c.db, "SELECT i.file, i.series FROM images i JOIN series s ON s.uid = i.series WHERE s.modality = 'SEG' LIMIT 1");
    const ns = { patientName: "Test^Patient", patientID: "TEST-1", studyDescription: "from a file" };
    const r = await addSeries(c.db, [{ file: seg.file, meta: { sopInstanceUID: "2.25.5551", seriesInstanceUID: "2.25.5552", studyInstanceUID: "2.25.5553", modality: "SEG", newStudy: ns } }], { source: TEST_SOURCE });
    assertEquals(r.copy, { made: false, why: "not an image (SEG)" });
    const p = one<{ id: number }>(c.db, "SELECT id FROM patients WHERE patient_id = 'TEST-1'");
    assertEquals(one<{ patient: number; description: string }>(c.db, "SELECT patient, description FROM studies WHERE uid = '2.25.5553'"), { patient: p.id, description: "from a file" });
    await addSeries(c.db, [{ file: seg.file, meta: { sopInstanceUID: "2.25.6661", seriesInstanceUID: "2.25.6662", studyInstanceUID: "2.25.6663", modality: "SEG", newStudy: ns } }], { source: TEST_SOURCE });
    assertEquals(one<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM patients WHERE patient_id = 'TEST-1'").n, 1);
  } finally {
    await c.done();
  }
});

Deno.test("write: what is refused changes nothing -- a file outside, a missing file, two series, a bad identifier, no study", async () => {
  const c = await moved();
  try {
    const seg = one<{ file: string; study: string }>(c.db, "SELECT i.file, s.study FROM images i JOIN series s ON s.uid = i.series WHERE s.modality = 'SEG' LIMIT 1");
    const before = await sha(`${c.db}/${RECORD_FILE}`);
    const m = (o: Partial<FileMeta> = {}): FileMeta => ({ sopInstanceUID: "2.25.71", seriesInstanceUID: "2.25.72", studyInstanceUID: seg.study, modality: "SEG", ...o });
    await assertRejects(() => addSeries(c.db, [{ file: "../outside.dcm", meta: m() }], { source: TEST_SOURCE }), Error, "Not a place inside");
    await assertRejects(() => addSeries(c.db, [{ file: "nothing/here.dcm", meta: m() }], { source: TEST_SOURCE }), Error, "No such file");
    await assertRejects(() => addSeries(c.db, [{ file: seg.file, meta: m() }, { file: seg.file, meta: m({ seriesInstanceUID: "2.25.73" }) }], { source: TEST_SOURCE }), Error, "more than one");
    await assertRejects(() => addSeries(c.db, [{ file: seg.file, meta: m({ sopInstanceUID: "1.2.x" }) }], { source: TEST_SOURCE }), Error, "Not a DICOM identifier");
    await assertRejects(() => addSeries(c.db, [{ file: seg.file, meta: m({ studyInstanceUID: "2.25.74" }) }], { source: TEST_SOURCE }), Error, "nothing to attach it to");
    assertEquals(await sha(`${c.db}/${RECORD_FILE}`), before);
  } finally {
    await c.done();
  }
});

Deno.test("write: attributes and cohorts; one writer -- a write while another program writes is refused, nothing interleaved", async () => {
  const c = await moved();
  try {
    const s = one<{ uid: string }>(c.db, "SELECT uid FROM series LIMIT 1").uid;
    setAttribute(c.db, s, "collection", "Test");
    assertEquals(one<{ value: string; source: string }>(c.db, "SELECT value, source FROM attributes WHERE series = ? AND key = 'collection'", s), { value: "Test", source: "user" });
    setAttribute(c.db, s, "collection", " ");
    assertEquals(one(c.db, "SELECT 1 FROM attributes WHERE series = ? AND key = 'collection'", s), undefined);
    assertThrows(() => setAttribute(c.db, s, "not a name", "x"));
    assertThrows(() => setAttribute(c.db, "2.25.0", "k", "x"), Error, "not in the database");

    const pid = one<{ patient_id: string }>(c.db, "SELECT patient_id FROM patients LIMIT 1").patient_id;
    setCohortMembers(c.db, " Pilot ", [{ level: "patient", uid: pid }]);
    assertEquals(cohorts(c.db).map((x) => [x.name, x.patients]), [["Pilot", [pid]]]);
    setCohortMembers(c.db, "Pilot", [], [{ level: "patient", uid: pid }]);
    assertEquals(cohorts(c.db)[0].patients, []);
    deleteCohort(c.db, "Pilot");
    assertEquals(cohorts(c.db), []);

    // Another program holds the write lock: the write waits two seconds, then is refused in plain words.
    const other = new DatabaseSync(`${await Deno.realPath(c.db)}/${RECORD_FILE}`);
    other.exec("BEGIN IMMEDIATE;");
    const t = performance.now();
    assertThrows(() => setAttribute(c.db, s, "collection", "Second"), Error, "Another program is writing");
    assert(performance.now() - t >= 1500, "it waited before refusing");
    other.exec("ROLLBACK;");
    other.close();
    assertEquals(one(c.db, "SELECT 1 FROM attributes WHERE series = ? AND key = 'collection'", s), undefined);
  } finally {
    await c.done();
  }
});

Deno.test("write: deleting a series -- a scene's series stays, the archive is never deleted from, files go to the Trash, the rest stays", async () => {
  const c = await moved();
  const trashed: string[] = [];
  const trash = async (p: string) => { trashed.push(p); await Deno.remove(p); };
  try {
    const rec = openRecord(c.db);
    const scene = rec.prepare("SELECT name, document FROM scenes LIMIT 1").get() as { name: string; document: Uint8Array };
    const all0 = (rec.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid);
    const { seriesNamedByScene } = await import("./write.ts");
    const used = seriesNamedByScene(JSON.parse(new TextDecoder().decode(scene.document)), (u) => all0.includes(u));
    const all = (rec.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid);
    rec.close();
    assert(used.length > 0, "the fixture's scene names a series");
    const before = await sha(`${c.db}/${RECORD_FILE}`);
    const { deleteSeries } = await import("./write.ts");
    await assertRejects(() => deleteSeries(c.db, [used[0]], { trash }), Error, `the scene “${scene.name}”`);
    assertEquals(await sha(`${c.db}/${RECORD_FILE}`), before);
    assertEquals(trashed, []);

    // A series no scene uses: its rows, records, attributes, copy go; its files to the Trash.
    const free = all.find((u) => !used.includes(u))!;
    setAttribute(c.db, free, "collection", "x");
    const files = (() => { const r = openRecord(c.db); try { return (r.prepare("SELECT file FROM images WHERE series = ?").all(free) as { file: string }[]).map((x) => x.file); } finally { r.close(); } })();
    // Not while the archive lists one of its files.
    const w = openRecord(c.db, true);
    w.prepare("INSERT INTO archive (op, path, kind) VALUES ('add', ?, 'received')").run(files[0]);
    w.close();
    await assertRejects(() => deleteSeries(c.db, [free], { trash }), Error, "in the archive");
    assertEquals(trashed, []);
    const w2 = openRecord(c.db, true);
    w2.prepare("INSERT INTO archive (op, path, kind) VALUES ('remove', ?, NULL)").run(files[0]);
    w2.close();
    const attrs = one<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM attributes WHERE series = ?", free).n;
    const r = await deleteSeries(c.db, [free], { trash });
    assertEquals(r.series, 1);
    assertEquals(r.images, files.length);
    assertEquals([...r.files].sort(), [...files].sort());
    assertEquals(r.attributes, attrs); // the one set above and any it had
    assertEquals(trashed.length, new Set(files).size);
    assertEquals(one(c.db, "SELECT 1 FROM series WHERE uid = ?", free), undefined);
    assertEquals(one(c.db, "SELECT 1 FROM attributes WHERE series = ?", free), undefined);
    assertEquals(one(c.db, "SELECT 1 FROM made_from WHERE child = ? OR parent = ?", free, free), undefined);
    assertEquals(await Deno.stat(`${c.db}/SlicerAlbula-Zarr/${free}.zarr`).then(() => true, () => false), false);
    // The other series are all still there, with their files.
    for (const u of all.filter((x) => x !== free)) assert(one(c.db, "SELECT 1 FROM series WHERE uid = ?", u), `${u} went too`);
    await assertRejects(() => deleteSeries(c.db, [free], { trash }), Error, "no such series");
  } finally {
    await c.done();
  }
});

Deno.test("write: deleting keeps a file another series names, leaves a file outside the folder, and removes only its own copy", async () => {
  const c = await moved();
  const trashed: string[] = [];
  const trash = async (p: string) => { trashed.push(p); await Deno.remove(p); };
  try {
    const { deleteSeries } = await import("./write.ts");
    const scan = one<{ series: string }>(c.db, "SELECT series FROM copies LIMIT 1").series;
    const files = (() => { const r = openRecord(c.db); try { return (r.prepare("SELECT file FROM images WHERE series = ? ORDER BY file").all(scan) as { file: string }[]).map((x) => x.file); } finally { r.close(); } })();
    // A second series naming one of its files, and one of its rows naming a file outside the database folder.
    const outside = await Deno.makeTempFile({ prefix: "albula outside " });
    const w = openRecord(c.db, true);
    const study = (w.prepare("SELECT study FROM series WHERE uid = ?").get(scan) as { study: string }).study;
    w.prepare("INSERT INTO series (uid, study, modality, added) VALUES ('2.25.42', ?, 'MR', 'now')").run(study);
    w.prepare("INSERT INTO images (sop, series, file, added) VALUES ('2.25.42.1', '2.25.42', ?, 'now')").run(files[0]);
    w.prepare("UPDATE images SET file = ? WHERE series = ? AND file = ?").run(outside, scan, files[1]);
    w.close();
    // A working copy of another series, which must stay.
    await Deno.mkdir(`${c.db}/SlicerAlbula-Zarr/2.25.42.zarr`, { recursive: true });
    const r = await deleteSeries(c.db, [scan], { leaving: (() => { const x = openRecord(c.db); try { return (x.prepare("SELECT uid FROM scenes").all() as { uid: string }[]).map((s) => s.uid); } finally { x.close(); } })(), trash });
    assert(!r.files.includes(files[0]), "the file another series names stays");
    assert(await Deno.stat(`${c.db}/${files[0]}`).then(() => true, () => false));
    assertEquals(r.leftInPlace, [outside]);
    assert(await Deno.stat(outside).then(() => true, () => false), "the file outside stays");
    assert(await Deno.stat(`${c.db}/SlicerAlbula-Zarr/2.25.42.zarr`).then(() => true, () => false), "another series' copy stays");
    assertEquals(await Deno.stat(`${c.db}/SlicerAlbula-Zarr/${scan}.zarr`).then(() => true, () => false), false);
    assertEquals(trashed.length, files.length - 2);
    await Deno.remove(outside);
  } finally {
    await c.done();
  }
});

Deno.test("write: a series an add-on's block of a scene names (the diffusion module's tract set) stays, as one its nodes name", async () => {
  const c = await moved();
  const trashed: string[] = [];
  const trash = async (p: string) => { trashed.push(p); await Deno.remove(p); };
  try {
    const { seriesNamedByScene, deleteSeries } = await import("./write.ts");
    const rec = openRecord(c.db, true);
    const named = new Set<string>();
    const known = new Set((rec.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid));
    for (const r of rec.prepare("SELECT document FROM scenes").all() as { document: Uint8Array }[]) {
      for (const u of seriesNamedByScene(JSON.parse(new TextDecoder().decode(r.document)), (x) => known.has(x))) named.add(u);
    }
    const free = (rec.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid).find((u) => !named.has(u))!;
    assert(free, "a series no scene names");
    // The Prisma scene's shape (2026-11-19): its tract set named only under the diffusion module's own words.
    const doc = { mrson: 0, nodes: {}, extensions: { "albula-diffusion": { v: 1, state: { scans: [{ series: "2.25.1", tracts: free, rows: [{ tract: "CST", side: -1 }] }] } } } };
    rec.prepare("INSERT INTO scenes (uid, study, name, producer, produced_at, v, origin, document) VALUES (?,?,?,?,?,?,?,?)")
      .run("2.25.99", "2.25.98", "tracts test", "test", "2026-11-19T00:00:00Z", 1, "local", new TextEncoder().encode(JSON.stringify(doc)));
    rec.close();
    const isFree = (u: string) => u === free;
    assertEquals(seriesNamedByScene(doc as unknown as Record<string, unknown>, isFree), [free]);
    // In a block, only a real series counts: not a version "0.2.0", a decimal "1.5", a word or a number.
    assertEquals(seriesNamedByScene({ nodes: {}, extensions: { x: { v: 1, n: "1", label: "CST", version: "0.2.0", o: "1.5" } } }, isFree), []);
    assertEquals(seriesNamedByScene(doc as unknown as Record<string, unknown>, () => false), [], "a caller with no list of series reads no block");
    const before = await sha(`${c.db}/${RECORD_FILE}`);
    await assertRejects(() => deleteSeries(c.db, [free], { trash }), Error, "the scene “tracts test”");
    assertEquals(await sha(`${c.db}/${RECORD_FILE}`), before);
    assertEquals(trashed, []);
  } finally {
    await c.done();
  }
});
