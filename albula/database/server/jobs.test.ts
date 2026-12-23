// THE DATABASE MODULE'S WORK AS JOBS (Ron, 2026-11-17, "One job service in the core"; busy.ts databaseJob): a job using a
// database makes it busy in the job's own words and keeps it from being renamed; a job is refused in words while its
// database is being renamed; adding scans is listed, with its progress, and stops when asked.

import { assert, assertEquals, assertThrows } from "jsr:@std/assert";
import { askStop, forgetAllJobs, jobOf, listJobs, runningJobs } from "../../core/server/jobs.ts";
import { beginRename, databaseJob, RENAMING, whyBusy } from "./busy.ts";
import { createRecord } from "./record.ts";
import { importFiles } from "./import.ts";

Deno.test("database jobs: a running job makes its database busy in its own words and blocks a rename; a job is refused while its database is renamed", async () => {
  forgetAllJobs();
  const top = await Deno.realPath(await Deno.makeTempDir({ prefix: "albula db jobs " }));
  try {
    const db = `${top}/Pilot`;
    await Deno.mkdir(db);
    let release!: () => void;
    const gate = new Promise<void>((r) => release = r);
    const j = databaseJob({ what: "Checking Pilot", busy: "it is being checked", folders: [db], alone: true }, async () => { await gate; });
    assertEquals(whyBusy({ folder: db }), "it is being checked");
    assertEquals(whyBusy({ folder: db }, { aloneOnly: true }), "it is being checked");
    assertThrows(() => beginRename(db), Error, "it is being checked");
    assertEquals(listJobs().map((x) => [x.what, x.owner, x.state]), [["Checking Pilot", "the database module", "running"]]);
    release();
    await j.done;
    assertEquals(whyBusy({ folder: db }), undefined, "free once the job has ended");
    // While it is renamed, no job begins on it.
    const end = beginRename(db);
    assertThrows(() => databaseJob({ what: "Making working copies in Pilot", busy: "x", folders: [db] }, () => Promise.resolve()), Error, RENAMING);
    end();
  } finally {
    forgetAllJobs();
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("database jobs: adding scans is a job on the list with its progress, and stops when the person asks", async () => {
  forgetAllJobs();
  const top = await Deno.realPath(await Deno.makeTempDir({ prefix: "albula db import job " }));
  try {
    const db = `${top}/Pilot`;
    await Deno.mkdir(db);
    createRecord(`${db}/albula.sqlite`).close();
    const files: string[] = [];
    for (let i = 0; i < 400; i++) {
      const f = `${top}/in/f${i}.txt`;
      if (i === 0) await Deno.mkdir(`${top}/in`);
      await Deno.writeTextFile(f, "not a scan");
      files.push(f);
    }
    const run = importFiles(db, files);
    const listed = runningJobs();
    assertEquals(listed.map((x) => [x.what, x.canStop]), [["Adding scans to Pilot", true]]);
    assertEquals(whyBusy({ folder: db }), "scans are being added to it");
    assertEquals(askStop(listed[0].id), "asked");
    const r = await run;
    assert(r.stopped, "the import stopped when asked");
    assertEquals(jobOf(listed[0].id)?.state, "stopped");
    assertEquals(whyBusy({ folder: db }), undefined);
  } finally {
    forgetAllJobs();
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("database jobs: a stop after the first of two series keeps that series whole, with its files, and takes back only what was not yet in (critic 2026-11-17, qa/2026-11-17-jobs.md finding 1)", async () => {
  const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  forgetAllJobs();
  const top = await Deno.realPath(await Deno.makeTempDir({ prefix: "albula db stop " }));
  try {
    const { head } = await import("./import.ts");
    const { openRecord } = await import("./record.ts");
    const db = `${top}/Pilot`;
    await Deno.mkdir(db);
    createRecord(`${db}/albula.sqlite`).close();
    // Two series: the fixture's MR as it is (a-), and the same with its series' and images' identifiers changed by one
    // digit (b-), staged as a page's dropped files are (moved in).
    const enc = new TextEncoder();
    const swap = (buf: Uint8Array, from: string, to: string) => {
      const a = enc.encode(from), b = enc.encode(to);
      outer: for (let i = 0; i + a.length <= buf.length; i++) {
        for (let k = 0; k < a.length; k++) if (buf[i + k] !== a[k]) continue outer;
        buf.set(b, i);
      }
    };
    const bump = (uid: string) => uid.slice(0, -1) + (uid.endsWith("9") ? "8" : String(Number(uid.slice(-1)) + 1));
    const dir = `${FIXTURE}/Test Data/dicom/3c6b2008/150b0460`;
    await Deno.mkdir(`${top}/staging`);
    const files: string[] = [];
    for await (const f of Deno.readDir(dir)) {
      const a = `${top}/staging/a-${f.name}`, b = `${top}/staging/b-${f.name}`;
      await Deno.copyFile(`${dir}/${f.name}`, a);
      const { h } = await head(a);
      const buf = await Deno.readFile(a);
      swap(buf, h.get("0020000E")!, bump(h.get("0020000E")!));
      swap(buf, h.get("00080018")!, bump(h.get("00080018")!));
      await Deno.writeFile(b, buf);
      files.push(a, b);
    }
    files.sort();
    let id = "";
    const run = importFiles(db, files, {
      move: true, copies: false,
      onProgress: (p) => { if (p.phase === "adding" && p.seriesDone === 1) askStop(id); },
    });
    id = runningJobs()[0].id;
    const r = await run;
    assert(r.stopped);
    assertEquals(r.series.length, 1);
    assertEquals(r.notes, ["Stopped: 1 series was added before the stop; the rest was not."]);
    assertEquals(jobOf(id)?.state, "stopped");
    // In the catalog: that one series, every image's file there.
    const rec = openRecord(db);
    const rows = rec.prepare("SELECT series, file FROM images").all() as { series: string; file: string }[];
    rec.close();
    assertEquals(new Set(rows.map((x) => x.series)).size, 1);
    assertEquals(rows.length, 250);
    const present = await Promise.all(rows.map((x) => Deno.stat(`${db}/${x.file}`).then(() => true, () => false)));
    assertEquals(present.filter(Boolean).length, 250, "every image of the kept series has its file");
    // The staged files of the series not added are still there, to be added again.
    const left = (await Array.fromAsync(Deno.readDir(`${top}/staging`))).length;
    assertEquals(left, 250);
  } finally {
    forgetAllJobs();
    await Deno.remove(top, { recursive: true });
  }
});
