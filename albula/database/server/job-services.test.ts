// THE IMPORT JOB'S SERVICES OF THE DATABASE MODULE (AI-AT-IMPORT-PLAN.md in version 2's folder, services 1 to 5; the critic
// of step 2, qa/2026-12-16-import-step-2-critic.md), on a throwaway database made here, each test reading back the effect
// it names (finding 11):
//   - the series made ready since a look: by study, with every series of the study and its facts; a first look from a time,
//     the next from the record's count; a copy made again keeps its first date, one older than the events ("recorded") is
//     not new, one removed and made again is new; a copy not read at the look is said, and comes again new when asked from
//     before its first event; the modality filters; the database module's jobs running in it are named, short holds not;
//   - what was made from a series: its volume from a single-volume scan, or from the images its file names, or why not; the
//     jobs' outcomes, each said not current once its volume holds other images; refused for a volume the copy lacks;
//   - a claim: renewed (its time read back), refused to this Albula a second time and to another's standing claim, taken over
//     when its time is up (the old row gone), a renewal after a takeover says so, no computer's name.
// A save inside the asker's job (service 3) is tested with the I/O module's writer, beside the other saves
// (albula/save-segmentation.test.ts: a module's tests reach another module's code only from outside the modules).

import { assert, assertEquals, assertMatch } from "jsr:@std/assert";
import { createRecord, openRecord } from "./record.ts";
import { oneStep } from "./write.ts";
import { removeCopyRows, writeCopyRow } from "./provenance.ts";
import { madeFromSeries, seriesReadySince } from "./series-ready.ts";
import { claimSeries, claimsOn, outcomesOf, rememberOutcome, removeJobRows } from "./job-records.ts";
import { databaseJob, useDatabase, usedFor } from "./busy.ts";
import { localStamp } from "../../core/local-time.ts";

const OLD = "2026-01-01T00:00:00.000-05:00";
const CT_IMAGE = "1.2.840.10008.5.1.4.1.1.2";
const AXIAL = [0.7, 0, 0, -180, 0, 0.7, 0, -180, 0, 0, 1.25, -300, 0, 0, 0, 1];

async function database(): Promise<{ top: string; db: string }> {
  const top = await Deno.makeTempDir({ prefix: "albula job services " });
  const db = `${top}/A db`;
  await Deno.mkdir(db);
  const rec = createRecord(`${db}/albula.sqlite`);
  rec.exec("INSERT INTO patients (id, name, patient_id) VALUES (1, 'Test', 'T1')");
  for (const st of ["1.1", "1.2", "1.3"]) rec.prepare("INSERT INTO studies (uid, patient) VALUES (?, 1)").run(st);
  const series: [string, string, string, string][] = [
    // uid, study, modality, description
    ["2.1", "1.1", "CT", "CT old"], ["2.2", "1.1", "CT", "CT new, two volumes"], ["2.3", "1.2", "CT", "CT other study, old"],
    ["2.4", "1.3", "MR", "MR new"], ["2.5", "1.1", "SEG", "ts.v2:total of CT old"], ["2.6", "1.2", "CT", "CT later"],
    ["2.7", "1.2", "CT", "CT older than the events"], ["2.8", "1.3", "CT", "CT whose copy is not there yet"], ["2.9", "1.1", "SEG", "ts.v2:total of CT new"],
  ];
  for (const [uid, study, modality, description] of series) {
    rec.prepare("INSERT INTO series (uid, study, number, description, modality, frame_of_reference) VALUES (?,?,?,?,?,?)").run(uid, study, Number(uid.split(".")[1]), description, modality, "9.9");
  }
  rec.prepare("INSERT INTO made_from (child, parent, kind, label, created_at) VALUES ('2.2', '2.1', 'algorithm', 'a copy', ?)").run(OLD);
  rec.prepare("INSERT INTO made_from (child, parent, kind, label, created_at) VALUES ('2.5', '2.1', 'algorithm', 'segmentation', ?)").run(OLD);
  rec.prepare("INSERT INTO made_from (child, parent, kind, label, created_at) VALUES ('2.9', '2.2', 'algorithm', 'segmentation', ?)").run(OLD);
  rec.prepare("INSERT INTO attributes (series, key, value, source, recorded) VALUES ('2.5', 'run', '{\"task\":\"ts.v2:total\"}', 'haversack', ?)").run(OLD);
  for (const s of ["2.5", "2.9"]) rec.prepare("INSERT INTO images (sop, series, file) VALUES (?, ?, ?)").run(`${s}.1`, s, `SlicerAlbula-SEG/${s}.dcm`);
  rec.close();
  for (const uid of ["2.1", "2.2", "2.3", "2.4", "2.6", "2.7"]) await copy(db, uid, uid === "2.2" ? 2 : 1);
  return { top, db };
}

/** A working copy's descriptions as the converter writes them (the parts read here); `images`: a mark in the images' UIDs. */
async function copy(db: string, uid: string, volumes: number, images = "a"): Promise<void> {
  const dir = `${db}/SlicerAlbula-Zarr/${uid}.zarr`;
  await Deno.mkdir(dir, { recursive: true });
  const frames = Array.from({ length: volumes }, (_, i) => String(i));
  await Deno.writeTextFile(`${dir}/zarr.json`, JSON.stringify({ attributes: { albula: { frames, labels: frames.map((f) => `volume ${f}`) } } }));
  for (const f of frames) {
    await Deno.mkdir(`${dir}/${f}`, { recursive: true });
    await Deno.writeTextFile(`${dir}/${f}/zarr.json`, JSON.stringify({ attributes: { duckn: { extensions: {
      albula: { volume: { dims: [512, 512, 3], ijkToRAS: AXIAL, meta: { sopInstanceUIDs: [1, 2, 3].map((k) => `${uid}.${images}.${f}.${k}`) } },
        frame: { timing: { kind: volumes > 1 ? "frame" : "acquisition", ...(volumes > 1 ? { timeSec: Number(f) * 30 } : {}) } } },
      dicom: { tags: { ImageType: ["ORIGINAL", "PRIMARY", "AXIAL"], SOPClassUID: CT_IMAGE, SliceThickness: 1.25, Items: [{ a: 1 }] } },
    } } } }));
  }
}

const row = (series: string, madeAt?: string) => ({ series, converter: 5, files: 3, bytes: 1, newestMs: 1, fingerprint: "f", frames: 1, ...(madeAt ? { madeAt } : {}) });
const write = (db: string, series: string, madeAt?: string) => oneStep(db, (d) => writeCopyRow(d, row(series, madeAt), "converter 5, as the series came in"));
const newOnes = (a: Awaited<ReturnType<typeof seriesReadySince>>) => {
  assert(a.ok, JSON.stringify(a));
  return a.studies.map((s) => [s.study, s.series.map((x) => [x.uid, x.isNew])]);
};

Deno.test("the series made ready since a look: by study with its facts; from a time, then from the record's count; made again, older than the events, removed and made again; a copy not read comes again; the module's jobs named", async () => {
  const { top, db } = await database();
  try {
    for (const s of ["2.1", "2.3"]) write(db, s, OLD);
    write(db, "2.4");
    const since = localStamp();
    await new Promise((ok) => setTimeout(ok, 5));
    write(db, "2.2");

    // A FIRST LOOK, FROM A TIME: study 1.1 only (2.3's study has nothing new; the MR left out), its old series beside the
    // new one; the segmentation has no copy.
    const a = await seriesReadySince(db, since, { modality: "CT", keywords: ["ImageType", "Manufacturer", "NotATag"] });
    assertEquals(newOnes(a), [["1.1", [["2.1", false], ["2.2", true]]]]);
    assert(a.ok);
    assertMatch(a.next, /^event \d+$/);
    assertEquals(a.jobs, []);
    const [old, fresh] = a.studies[0].series;
    assertEquals(old.readyAt, OLD);
    assertEquals([fresh.modality, fresh.description, fresh.frameOfReference, fresh.unreadable], ["CT", "CT new, two volumes", "9.9", undefined]);
    assertEquals(fresh.madeFrom, [{ parent: "2.1", kind: "algorithm", label: "a copy" }]);
    assertEquals(fresh.volumes.length, 2);
    assertEquals(fresh.volumes[1], { label: "volume 1", dims: [512, 512, 3], ijkToRAS: AXIAL, kind: "frame", timing: { timeSec: 30 },
      // Plain values only: a value of several parts joined, a sequence left out.
      tags: { ImageType: "ORIGINAL\\PRIMARY\\AXIAL", SOPClassUID: CT_IMAGE, SliceThickness: "1.25" } });
    assertEquals(old.volumes.map((v) => v.kind), ["acquisition"]);
    // No header file in these copies: the first file's values are empty, not a failure.
    assertEquals(fresh.firstFile, {});
    // Without a modality the MR's study comes too.
    assertEquals(newOnes(await seriesReadySince(db, OLD)).map(([s]) => s).sort(), ["1.1", "1.2", "1.3"]);

    // THE NEXT LOOK, FROM THE COUNT: nothing new until a copy is first made.
    assertEquals(newOnes(await seriesReadySince(db, a.next, { modality: "CT" })), []);
    write(db, "2.6");
    const b = await seriesReadySince(db, a.next, { modality: "CT" });
    assertEquals(newOnes(b), [["1.2", [["2.3", false], ["2.6", true]]]]);
    assert(b.ok);
    // A copy made again by a later converter keeps its first date: not new.
    oneStep(db, (d) => writeCopyRow(d, row("2.3"), "converter 6, when the series was asked for"));
    assertEquals(newOnes(await seriesReadySince(db, b.next, { modality: "CT" })), []);
    // A copy older than the events (its row written before them, as a version 1 database brought in) made again: its first
    // event is "recorded", with its own old date: not new from a count, nor from a time after it.
    const rec = openRecord(db, true);
    rec.prepare("INSERT INTO copies (series, converter, files, bytes, newest_ms, fingerprint, frames, made_at) VALUES ('2.7', 4, 3, 1, 1, 'f', 1, ?)").run(OLD);
    rec.close();
    oneStep(db, (d) => writeCopyRow(d, row("2.7"), "converter 5, when the series was asked for"));
    assertEquals(newOnes(await seriesReadySince(db, b.next, { modality: "CT" })), []);
    const fromTime = await seriesReadySince(db, since, { modality: "CT" });
    assert(fromTime.ok);
    assertEquals(fromTime.studies.flatMap((s) => s.series).filter((x) => x.uid === "2.7").map((x) => x.isNew), [false]);
    // A copy removed and made again is new from then.
    const c0 = await seriesReadySince(db, b.next, { modality: "CT" });
    assert(c0.ok);
    oneStep(db, (d) => removeCopyRows(d, ["2.3"], "delete", "a test"));
    oneStep(db, (d) => writeCopyRow(d, row("2.3"), "converter 6, when the series was asked for"));
    assertEquals(newOnes(await seriesReadySince(db, c0.next, { modality: "CT" })), [["1.2", [["2.3", true], ["2.6", false], ["2.7", false]]]]);

    // A COPY NOT READ AT THE LOOK (finding 1): its row is there, its folder not yet. Said, with no volumes, and its event.
    const d0 = await seriesReadySince(db, c0.next, { modality: "CT" });
    assert(d0.ok);
    write(db, "2.8");
    const d1 = await seriesReadySince(db, d0.next, { modality: "CT" });
    assert(d1.ok);
    const missed = d1.studies.find((s) => s.study === "1.3")!.series[0];
    assertEquals([missed.uid, missed.isNew, missed.volumes, missed.firstFile], ["2.8", true, [], {}]);
    assertMatch(missed.unreadable!, /could not be read just now/);
    // Its copy made again (folder in place): from the asker's next look it is not new; asked from before its first event, it is.
    await copy(db, "2.8", 1);
    oneStep(db, (d) => writeCopyRow(d, row("2.8"), "converter 5, made again"));
    assertEquals(newOnes(await seriesReadySince(db, d1.next, { modality: "CT" })), []);
    const again = await seriesReadySince(db, `event ${missed.readyEvent! - 1}`, { modality: "CT" });
    assert(again.ok);
    const back = again.studies.find((s) => s.study === "1.3")!.series[0];
    assertEquals([back.uid, back.isNew, back.volumes.length, back.unreadable], ["2.8", true, 1, undefined]);

    // WHAT HOLDS THE DATABASE (finding 6): the module's jobs in it, named; a short hold (a series opened) not.
    const hold = useDatabase(db, "a series is being opened");
    let end!: () => void;
    const job = databaseJob({ what: "Adding scans to A db", busy: "scans are being added to it", folders: [db] }, () => new Promise<void>((ok) => { end = ok; }));
    try {
      const e = await seriesReadySince(db, d1.next);
      assert(e.ok);
      assertEquals(e.jobs, ["scans are being added to it"]);
      assertEquals(usedFor(db), "a series is being opened");
    } finally {
      hold();
      end();
      await job.done;
    }
    // Refusals in words.
    assertEquals(await seriesReadySince(`${top}/none`, OLD), { ok: false, why: "That database was not found." });
    assertEquals(await seriesReadySince(db, "yesterday"), { ok: false, why: "That is not a time, nor a look's “event” number." });
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("what was made from a series: each with its kind, name, run and volume (a scan of one volume; else the images its file names; else why not); the jobs' outcomes, not current once the volume holds other images", async () => {
  const { top, db } = await database();
  try {
    const drawnOn = async (file: string) => {
      if (file.endsWith("/2.9.dcm")) return { instances: ["2.2.a.1.1", "2.2.a.1.2"] };
      throw new Error("not a file this test knows");
    };
    // No label copies here: on 2.1 (one volume) the segmentation lies on volume 0; on 2.2 (two volumes) its file names volume 1's images.
    const m = await madeFromSeries(db, "2.1", "reader 1", drawnOn);
    assert(m.ok, JSON.stringify(m));
    assertEquals(m.made, [
      { uid: "2.2", kind: "algorithm", label: "a copy", modality: "CT", description: "CT new, two volumes" },
      { uid: "2.5", kind: "algorithm", label: "segmentation", modality: "SEG", description: "ts.v2:total of CT old", run: "{\"task\":\"ts.v2:total\"}", volume: 0 },
    ]);
    assertEquals([m.parents, m.outcomes], [[], []]);
    const n = await madeFromSeries(db, "2.2", "reader 1", drawnOn);
    assert(n.ok);
    assertEquals(n.parents, [{ parent: "2.1", kind: "algorithm", label: "a copy" }]);
    assertEquals(n.made.map((x) => [x.uid, x.volume, x.volumeWhy]), [["2.9", 1, undefined]]);
    // Its file not read: why, in words.
    const o = await madeFromSeries(db, "2.2", "reader 1");
    assert(o.ok);
    assertEquals(o.made.map((x) => [x.volume, x.volumeWhy]), [[undefined, "its file was not read"]]);
    const p = await madeFromSeries(db, "2.2", "reader 1", () => Promise.reject(new Error("unreadable")));
    assert(p.ok);
    assertEquals(p.made.map((x) => x.volumeWhy), ["its file could not be read"]);

    // OUTCOMES (finding 3): the last per volume and job; refused for a volume the copy lacks; not current once that volume
    // holds other images (a later converter numbering the series another way).
    await rememberOutcome(db, { series: "2.1", volume: 0, job: "ts.v2:total at import", rules: 1, outcome: "failed", why: "the network stopped", at: OLD });
    await rememberOutcome(db, { series: "2.1", volume: 0, job: "ts.v2:total at import", rules: 2, outcome: "failed", why: "again" });
    let said = "";
    try { await rememberOutcome(db, { series: "2.1", volume: 7, job: "j", rules: 1, outcome: "failed" }); } catch (e) { said = (e as Error).message; }
    assertEquals(said, "That is not a volume of the series as its working copy holds it.");
    try { await rememberOutcome(db, { series: "2.99", volume: 0, job: "j", rules: 1, outcome: "failed" }); } catch (e) { said = (e as Error).message; }
    assertEquals(said, "There is no such series in this database.");
    const q = await madeFromSeries(db, "2.1", "reader 1", drawnOn);
    assert(q.ok);
    assertEquals(q.outcomes.map((x) => [x.volume, x.rules, x.outcome, x.why, x.current]), [[0, 2, "failed", "again", true]]);
    await copy(db, "2.1", 1, "b");
    const r = await madeFromSeries(db, "2.1", "reader 1", drawnOn);
    assert(r.ok);
    assertEquals(r.outcomes.map((x) => x.current), [false]);
    // A deleted series takes its outcomes along (write.ts deleteSeries calls this in its step).
    oneStep(db, (d) => removeJobRows(d, ["2.1"]));
    const rec = openRecord(db);
    try { assertEquals(outcomesOf(rec, "2.1", []), []); } finally { rec.close(); }

    assertEquals(await madeFromSeries(db, "2.99", "reader 1"), { ok: false, why: "There is no such series in this database." });
    assertEquals(await madeFromSeries(db, "x", "reader 1"), { ok: false, why: "That is not a series." });
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("a series claimed for a job: renewed; refused to this Albula a second time and to another's standing claim; taken over when its time is up; a renewal after a takeover says so; no computer's name", async () => {
  const { top, db } = await database();
  try {
    const a = claimSeries(db, "2.1", "ts.v2:total at import", 1);
    assert(a.ok);
    const [first] = claimsOn(db, "2.1");
    assertEquals([first.job, first.mine], ["ts.v2:total at import", true]);
    // No computer's name: when this Albula started and a random mark (finding 12).
    assertMatch(first.holder, /^an Albula started \d{4}-\d\d-\d\dT[^ ]+ \(\w{8}\), claim \w{8}$/);
    assert(!first.holder.includes(Deno.hostname()));
    // Asked again by the same Albula: refused, its own claim named (finding 4).
    const twice = claimSeries(db, "2.1", "ts.v2:total at import");
    assert(!twice.ok);
    assertEquals(twice.by, "this Albula");
    // Renewed: its time moves on.
    await new Promise((ok) => setTimeout(ok, 5));
    assert(a.renew());
    assert(claimsOn(db, "2.1")[0].untilMs > first.untilMs);
    // Another job on the same series is not refused by it.
    const other = claimSeries(db, "2.1", "another job");
    assert(other.ok);
    other.release();
    // Its time up (an Albula that slept), another Albula takes it over: the renewal says it is lost.
    oneStep(db, (d) => { d.prepare("UPDATE job_claims SET until_ms = ? WHERE job = 'ts.v2:total at import'").run(Date.now() - 1); });
    oneStep(db, (d) => {
      d.prepare("DELETE FROM job_claims WHERE until_ms <= ?").run(Date.now());
      d.prepare("INSERT INTO job_claims (series, job, holder, at, until_ms) VALUES ('2.1', 'ts.v2:total at import', 'an Albula started 2026-12-16T20:00:00.000-05:00 (abcd1234), claim 99999999', ?, ?)").run(OLD, Date.now() + 600_000);
    });
    assertEquals(a.renew(), false);
    a.release();
    assertEquals(claimSeries(db, "2.1", "ts.v2:total at import"), { ok: false, by: "an Albula started 2026-12-16T20:00:00.000-05:00 (abcd1234)", since: OLD });
    // Its time up: taken over, the old row gone.
    oneStep(db, (d) => { d.prepare("UPDATE job_claims SET until_ms = ?").run(Date.now() - 1); });
    const b = claimSeries(db, "2.1", "ts.v2:total at import", 5);
    assert(b.ok);
    const rec = openRecord(db);
    try { assertEquals((rec.prepare("SELECT COUNT(*) AS n FROM job_claims").get() as { n: number }).n, 1); } finally { rec.close(); }
    b.release();
    b.release(); // a second release does nothing
    assertEquals(claimsOn(db, "2.1"), []);
    let said = "";
    try { claimSeries(db, "2.1", "j", Number("x")); } catch (e) { said = (e as Error).message; }
    assertEquals(said, "A claim's length is a number of minutes.");
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});
