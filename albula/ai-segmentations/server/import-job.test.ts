// THE IMPORT JOB (import-job.ts; AI-AT-IMPORT-PLAN.md step 6), against stand-ins for the services it asks and for the run:
// a new CT is chosen, run, read, named and saved under its volume, the gland network after it where `total` found the head;
// what is already there, a localizer and a reformat are not run; a series still settling or a database still adding scans
// waits; outcomes kept and honored; waiting keeps the look where it was; "cannot" stops the looks; a claim held elsewhere is
// left and waits; the job's Stop keeps what was saved; one job on the list per batch, with counts, never a name; and the
// critic of steps 4-7: the glands after a batch broken off, a removed result not made again, no job when nothing is to do,
// one network that cannot run stops only itself, a wait backs off, an unreadable copy holds back only its study.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { askStop, jobOf, listJobs } from "../../core/server/jobs.ts";
import { localStamp } from "../../core/local-time.ts";
import type { Ask } from "./asks.ts";
import type { JobRunAsked, JobRunEnded } from "./run.ts";
import { HEAD, HEAD_IN_SCAN, madeAlready, NO_HEAD, outcomeJob, scanLabel, startImportJob, TOTAL, unversioned } from "./import-job.ts";

const AXIAL = [0.7, 0, 0, -180, 0, 0.7, 0, -180, 0, 0, 1.25, -400, 0, 0, 0, 1];
const CORONAL = [0.7, 0, 0, -180, 0, 0, 1.25, -180, 0, 0.7, 0, -400, 0, 0, 0, 1];
const old = localStamp(new Date(Date.now() - 60_000));

type Vol = { label: string; dims: [number, number, number]; ijkToRAS: number[]; kind?: "acquisition" | "localizer" | "frame"; tags: Record<string, string> };
const vol = (o: Partial<Vol> = {}): Vol => ({ label: "", dims: [512, 512, 200], ijkToRAS: AXIAL, kind: "acquisition", tags: { ImageType: "ORIGINAL\\PRIMARY\\AXIAL", SOPClassUID: "1.2.840.10008.5.1.4.1.1.2" }, ...o });
const series = (uid: string, o: Record<string, unknown> = {}) => ({
  uid, study: "1.9", modality: "CT", description: `scan ${uid}`, frameOfReference: "1.8", madeFrom: [], readyAt: old, readyEvent: 5, isNew: true,
  volumes: [vol()], firstFile: { ImageType: "ORIGINAL\\PRIMARY\\AXIAL", SOPClassUID: "1.2.840.10008.5.1.4.1.1.2" }, ...o,
});

/** A stand-in database: what service 1 answers, what was made (saves add to it), outcomes kept, claims. */
function world() {
  const w = {
    studies: [{ study: "1.9", series: [series("1.1"), series("1.2", { volumes: [vol({ kind: "localizer", dims: [512, 512, 1] })] }), series("1.3", { volumes: [vol({ ijkToRAS: CORONAL, tags: { ImageType: "DERIVED\\SECONDARY\\REFORMATTED" } })] }), series("1.4")] }],
    jobs: [] as string[], next: "event 9",
    made: new Map<string, { uid: string; kind: string; label: string; modality: string; description?: string; run?: string; volume?: number }[]>([["1.4", [{ uid: "9.1", kind: "algorithm", label: "", modality: "SEG", description: "TotalSegmentator of 1.4", run: JSON.stringify({ task: "ts.v1:total" }), volume: 0 }]]]),
    outcomes: [] as { series: string; volume: number; job: string; rules: number; outcome: string; why?: string; at: string; current: boolean }[],
    saved: [] as { series: string; volume: number; name: string; structures: { name: string }[]; algorithmName?: string; run?: Record<string, unknown> }[],
    asked: [] as string[], claimedBy: undefined as string | undefined, released: 0, held: 0, folder: "/db",
    refusal: undefined as { reason?: string; why: string } | undefined, inUse: true,
    structures: [{ value: 1, fileValue: 1, name: "liver", layer: 0 }, { value: 2, fileValue: 2, name: "skull", layer: 0 }] as { value: number; fileValue: number; name: string; layer: number; color?: [number, number, number] }[],
  };
  const ask = ((name: string) => ({
    "list the databases": async () => [{ name: "Main", folder: w.folder, current: true, inUse: w.inUse, counts: {} }, { name: "Off", folder: "/off", current: false, inUse: false, counts: {} }],
    "find a database's folder by its name": async (n: string) => n === "Main" ? w.folder : undefined,
    "list the series made ready since a time": async (folder: string, since: string) => { w.asked.push(`${folder} ${since}`); return { ok: true, next: w.next, jobs: w.jobs, studies: w.studies }; },
    "list what was made from a series": async (_f: string, s: string) => ({ ok: true, parents: [], made: w.made.get(s) ?? [], outcomes: w.outcomes.filter((o) => o.series === s) }),
    "hold a database in use": () => { w.held++; return () => { w.held--; }; },
    "claim a series for a job": () => w.claimedBy ? { ok: false, by: w.claimedBy, since: old } : { ok: true, renew: () => true, release: () => { w.released++; } },
    "remember a job's outcome for a series": async (_f: string, o: { series: string; volume: number; job: string; rules: number; outcome: string; why?: string }) => {
      w.outcomes = w.outcomes.filter((x) => !(x.series === o.series && x.volume === o.volume && x.job === o.job));
      w.outcomes.push({ ...o, at: localStamp(), current: true });
    },
    "read a segmentation file onto a scan's grid": async (file: string) => {
      assertEquals(await Deno.readTextFile(file), "labels");
      return { ok: true, layers: w.structures.length ? [new Uint8Array(8)] : [], structures: w.structures, notes: [], ms: 1 };
    },
    "name, color and code a network's structures": async (network: string, s: { value: number; name: string }[]) => ({
      structures: s.map((x) => ({ labelValue: x.value, name: `Albula's ${x.name}`, color: [1, 0, 0], networkName: x.name })), algorithmName: network, algorithmType: "AUTOMATIC", codeTables: ["SCT"], colorScheme: 4,
    }),
    "save a segmentation under its scan": async (seg: { series: string; volume: number; name: string; structures: { name: string }[]; algorithmName?: string; run?: Record<string, unknown> }, database: string, o: { inJob?: boolean }) => {
      assertEquals([database, o.inJob], ["Main", true]);
      if (w.refusal) return { ok: false, ...w.refusal };
      w.saved.push(seg);
      w.made.set(seg.series, [...w.made.get(seg.series) ?? [], { uid: `9.${w.saved.length + 5}`, kind: "algorithm", label: "", modality: "SEG", description: seg.name, run: JSON.stringify(seg.run ?? {}), volume: seg.volume }]);
      return { ok: true, name: seg.name, series: "9.9", study: "1.9", sop: "9.9.1", sopClass: "1.2.840.10008.5.1.4.1.1.66.4", file: "x.dcm", segments: seg.structures.length, unlistedVoxels: 0, ms: 1 };
    },
  } as Record<string, unknown>)[name]) as unknown as Ask;
  return { w, ask };
}

/** A stand-in run: each asks what to answer; labels written to a folder of their own, which the job removes. */
async function stubRun(tmp: string, answer: (a: JobRunAsked) => JobRunEnded | "wait") {
  const ran: JobRunAsked[] = [];
  const folders: string[] = [];
  const run = async (a: JobRunAsked, _ask: Ask, j: { say: (p: { line?: string; done?: number; of?: number }) => void }, stop: AbortSignal): Promise<JobRunEnded> => {
    ran.push(a);
    j.say({ line: "Labels: running the network", done: 50, of: 100 });
    const r = answer(a);
    if (r === "wait") { await new Promise((ok) => stop.addEventListener("abort", ok)); return { state: "stopped" }; }
    if (r.state !== "done") return r;
    const dir = `${tmp}/run-${ran.length}`;
    await Deno.mkdir(dir);
    folders.push(dir);
    await Deno.writeTextFile(`${dir}/labels.seg.nrrd`, "labels");
    return { ...r, labels: `${dir}/labels.seg.nrrd` };
  };
  return { run, ran, folders };
}
const done: JobRunEnded = { state: "done", labels: "", record: { task: "ts.v2:total", device: "mps" } as never, cached: false, notes: [] };
const clock = () => { let t = Date.now(); return { now: () => t, pass: (ms: number) => { t += ms; } }; };
const opts = (ask: Ask, run: unknown, more: Record<string, unknown> = {}) => ({ ask, run: run as never, lookMs: 0, firstLook: () => "event 0", log: () => {}, ...more });

Deno.test("the import job: a new CT run, read, named and saved under its volume, the glands after it; what is there, a localizer and a reformat not run; one job with counts; no job when nothing is to do", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula import job " });
  try {
    const { w, ask } = world();
    const { run, ran, folders } = await stubRun(tmp, () => done);
    const logged: string[] = [];
    const before = listJobs().length;
    const job = startImportJob({ ask, run, lookMs: 0, firstLook: () => "2026-12-17T00:00:00.000-05:00", serverAnswers: async () => true, log: (l) => logged.push(l) });
    await job.lookNow();
    // Asked from the first look, only of the database on the list in use.
    assertEquals(w.asked, ["/db 2026-12-17T00:00:00.000-05:00"]);
    // `total` on the new acquisition, then the gland network (the skull found); nothing on the localizer, the reformat, or
    // the scan whose earlier version's `total` is there.
    assertEquals(ran.map((a) => [a.series, a.volume, a.network, a.scanName, a.database, a.envelopeMm]), [["1.1", 0, TOTAL, "CT scan 1.1", "Main", 20], ["1.1", 0, HEAD, "CT scan 1.1", "Main", 20]]);
    // Saved as the panel's Save names it, with Albula's names, the network as the algorithm, what ran and the rules.
    assertEquals(w.saved.map((s) => [s.series, s.volume, s.name, s.algorithmName, s.structures[0].name]), [["1.1", 0, `${TOTAL} of CT scan 1.1`, TOTAL, "Albula's liver"], ["1.1", 0, `${HEAD} of CT scan 1.1`, HEAD, "Albula's liver"]]);
    assertEquals([w.saved[0].run?.device, w.saved[0].run?.rules], ["mps", "the import job, rules 1"]);
    // Outcomes kept (total's with whether the head is in the scan); the labels' folders removed; the claim let go; the
    // database not held for the batch (the run and the save hold it); the look moved on.
    assertEquals(w.outcomes.map((o) => [o.series, o.job, o.outcome, o.why]), [["1.1", outcomeJob(TOTAL), "made", HEAD_IN_SCAN], ["1.1", outcomeJob(HEAD), "made", undefined]]);
    for (const f of folders) assert(!(await Deno.stat(f).then(() => true, () => false)), f);
    assertEquals([w.released, w.held], [1, 0]);
    assertEquals(job.looks().get("/db"), "event 9");
    // One job, its counts, no scan's name in its lines or the log.
    const mine = listJobs().slice(before);
    assertEquals(mine.map((j) => [j.what, j.state, j.line, j.done, j.of]), [["Finding the organs in 1 CT scan", "done", "Done: 2 results saved.", 1, 1]]);
    const lines = jobOf(mine[0].id)!.lines;
    assert(lines.includes("CT scan 1 of 1, the organs: Labels: running the network"), JSON.stringify(lines));
    assert(![...lines, ...logged].some((l) => /scan 1\.1|1\.1\b/.test(l)), JSON.stringify([...lines, ...logged]));
    assertEquals(logged, ["1 CT scan in one database: 2 results saved"]);
    // The next look, and a new start looking from the first time again: all decided, no run, no job on the list
    // (the critic of steps 4-7, finding 3).
    await job.lookNow();
    assertEquals(w.asked.at(-1), "/db event 9");
    job.stop();
    const again = startImportJob(opts(ask, run, { firstLook: () => "2026-12-17T00:00:00.000-05:00" }));
    await again.lookNow();
    assertEquals([ran.length, listJobs().length], [2, before + 1]);
    // A result the job made, removed by the person: not made again (finding 3).
    w.made.set("1.1", []);
    await again.lookNow();
    assertEquals([ran.length, listJobs().length], [2, before + 1]);
    again.stop();
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("the import job: waits while scans are still being added, a series is younger than 15 s, or the segmentation server does not answer; then goes", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula import job " });
  try {
    const { w, ask } = world();
    const { run, ran } = await stubRun(tmp, () => done);
    let answers = false;
    const job = startImportJob(opts(ask, run, { serverAnswers: async () => answers }));
    w.jobs = ["Adding scans to Main"];
    await job.lookNow();
    w.jobs = [];
    w.studies[0].series[0].readyAt = localStamp();
    await job.lookNow();
    w.studies[0].series[0].readyAt = old;
    await job.lookNow();
    assertEquals([ran.length, job.looks().has("/db")], [0, false]);
    assertEquals(w.asked, ["/db event 0", "/db event 0", "/db event 0"]);
    answers = true;
    await job.lookNow();
    assertEquals(ran.length, 2);
    job.stop();
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("the import job: outcomes by kind: waiting backs off and keeps the look; failed and nothing found kept and not tried again; no head, the glands not taken; a network that cannot run stops only itself", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula import job " });
  try {
    // WAITING: nothing kept, the look not moved; not tried again for 5 minutes (finding 7), then taken.
    {
      const { w, ask } = world();
      let busy = true;
      const c = clock();
      const { run, ran } = await stubRun(tmp, () => busy ? { state: "failed", kind: "waiting", why: "The segmentation server is busy. Run it again in a while." } : done);
      const job = startImportJob(opts(ask, run, { now: c.now }));
      await job.lookNow();
      assertEquals([ran.length, w.outcomes.length, job.looks().has("/db")], [1, 0, false]);
      const id = listJobs().at(-1)!.id;
      assertEquals(jobOf(id)!.line, "Done: 1 waiting.");
      assert(jobOf(id)!.lines.includes("CT scan 1 of 1, the organs: waiting (the segmentation server is busy); tried again in a while"), JSON.stringify(jobOf(id)!.lines));
      const jobs = listJobs().length;
      await job.lookNow();
      assertEquals([ran.length, listJobs().length, job.looks().has("/db")], [1, jobs, false]);
      busy = false;
      c.pass(6 * 60_000);
      await job.lookNow();
      assertEquals([ran.length, w.saved.length, job.looks().get("/db")], [3, 2, "event 9"]);
      job.stop();
    }
    // FAILED: kept with the rules' version; a new start does not try it again, and puts no job on the list.
    {
      const { w, ask } = world();
      const { run, ran } = await stubRun(tmp, () => ({ state: "failed", kind: "failed", why: "The network did not finish. Its own words are in Albula's log." }));
      const job = startImportJob(opts(ask, run));
      await job.lookNow();
      assertEquals(w.outcomes.map((o) => [o.job, o.outcome, o.rules, o.why]), [[outcomeJob(TOTAL), "failed", 1, "The network did not finish. Its own words are in Albula's log."]]);
      job.stop();
      const jobs = listJobs().length;
      const again = startImportJob(opts(ask, run));
      await again.lookNow();
      assertEquals([ran.length, listJobs().length], [1, jobs]);
      again.stop();
    }
    // AN IMAGE OF THE SCAN MISSING: the save's refusal kept as failed, its words in the outcome, not in a line (findings 7,
    // 16).
    {
      const { w, ask } = world();
      w.refusal = { reason: "file-missing", why: "One of the scan's images is missing: dicom/ab/cd.dcm. Nothing was saved." };
      const { run, ran } = await stubRun(tmp, () => done);
      const job = startImportJob(opts(ask, run));
      await job.lookNow();
      await job.lookNow();
      assertEquals([ran.length, w.outcomes.map((o) => [o.outcome, o.why])], [1, [["failed", "One of the scan's images is missing: dicom/ab/cd.dcm. Nothing was saved."]]]);
      assert(!jobOf(listJobs().at(-1)!.id)!.lines.some((l) => /dcm/.test(l)));
      job.stop();
    }
    // NOTHING FOUND, and NO HEAD: kept; no gland run, nothing saved.
    {
      const { w, ask } = world();
      w.structures = [];
      const { run, ran } = await stubRun(tmp, () => done);
      const job = startImportJob(opts(ask, run));
      await job.lookNow();
      assertEquals([ran.length, w.saved.length], [1, 0]);
      assertEquals(w.outcomes.map((o) => [o.job, o.outcome]), [[outcomeJob(TOTAL), "nothing found"], [outcomeJob(HEAD), "not taken"]]);
      job.stop();
      const { w: w2, ask: ask2 } = world();
      w2.structures = [{ value: 1, fileValue: 1, name: "liver", layer: 0 }];
      const second = await stubRun(tmp, () => done);
      const job2 = startImportJob(opts(ask2, second.run));
      await job2.lookNow();
      assertEquals(second.ran.map((a) => a.network), [TOTAL]);
      assertEquals(w2.outcomes.map((o) => [o.job, o.outcome, o.why]), [[outcomeJob(TOTAL), "made", NO_HEAD], [outcomeJob(HEAD), "not taken", NO_HEAD]]);
      job2.stop();
    }
    // CANNOT, the gland network's files not here: total goes on, on every new CT; the glands not run this session, said in
    // the log by name; at the next start, with the files, the glands follow the total made before (findings 1, 2).
    {
      const { w, ask } = world();
      w.studies[0].series.push(series("1.5"));
      const logged: string[] = [];
      let headFiles = false;
      const { run, ran } = await stubRun(tmp, (a) => a.network === HEAD && !headFiles ? { state: "failed", kind: "cannot", why: "The network's model files are not on this computer." } : done);
      const job = startImportJob(opts(ask, run, { log: (l: string) => logged.push(l) }));
      await job.lookNow();
      assertEquals(ran.map((a) => [a.series, a.network]), [["1.1", TOTAL], ["1.1", HEAD], ["1.5", TOTAL]]);
      assertEquals(w.saved.map((s) => s.series), ["1.1", "1.5"]);
      assertEquals(logged[0], "the gland network (ts.v2:head_glands_cavities) cannot run on this computer until Albula starts again: The network's model files are not on this computer.");
      job.stop();
      headFiles = true;
      const next = startImportJob(opts(ask, run));
      await next.lookNow();
      assertEquals(ran.slice(3).map((a) => [a.series, a.network]), [["1.1", HEAD], ["1.5", HEAD]]);
      next.stop();
    }
    // CANNOT, total's own files not here: the job stops looking until Albula starts again.
    {
      const { w, ask } = world();
      const logged: string[] = [];
      const { run, ran } = await stubRun(tmp, () => ({ state: "failed", kind: "cannot", why: "The network's model files are not on this computer." }));
      const job = startImportJob(opts(ask, run, { log: (l: string) => logged.push(l) }));
      await job.lookNow();
      await job.lookNow();
      assertEquals([ran.length, w.asked.length, w.outcomes.length], [1, 1, 0]);
      assertEquals(logged[0], "TotalSegmentator's organs (ts.v2:total) cannot run on this computer until Albula starts again: The network's model files are not on this computer.");
      job.stop();
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("the import job: the glands after a batch broken off; a series claimed elsewhere waits; an unreadable copy holds back only its study; the job's Stop keeps what was saved and moves the look on", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula import job " });
  try {
    // THE GLANDS AFTER A BATCH BROKEN OFF (finding 1): total made by the job with the head in the scan, the glands not.
    {
      const { w, ask } = world();
      w.made.set("1.1", [{ uid: "9.2", kind: "algorithm", label: "", modality: "SEG", description: `${TOTAL} of CT scan 1.1`, run: JSON.stringify({ task: TOTAL }), volume: 0 }]);
      w.outcomes.push({ series: "1.1", volume: 0, job: outcomeJob(TOTAL), rules: 1, outcome: "made", why: HEAD_IN_SCAN, at: old, current: true });
      const { run, ran } = await stubRun(tmp, () => done);
      const job = startImportJob(opts(ask, run));
      await job.lookNow();
      assertEquals(ran.map((a) => [a.series, a.network]), [["1.1", HEAD]]);
      job.stop();
    }
    // CLAIMED ELSEWHERE (finding 6): waits, said and counted, the look kept; taken when the claim has ended.
    {
      const { w, ask } = world();
      w.claimedBy = "an Albula started 2026-12-17T21:00:00.000-05:00 (abc), claim def";
      const c = clock();
      const { run, ran } = await stubRun(tmp, () => done);
      const job = startImportJob(opts(ask, run, { now: c.now }));
      await job.lookNow();
      assertEquals([ran.length, job.looks().has("/db"), jobOf(listJobs().at(-1)!.id)!.line], [0, false, "Done: 1 claimed by another Albula."]);
      w.claimedBy = undefined;
      c.pass(6 * 60_000);
      await job.lookNow();
      assertEquals([ran.length, job.looks().get("/db")], [2, "event 9"]);
      job.stop();
    }
    // AN UNREADABLE COPY (finding 5): its study waits; another study's new CT goes on; the look is kept.
    {
      const { w, ask } = world();
      w.studies[0].series[0] = series("1.1", { unreadable: "being made again" });
      w.studies.push({ study: "2.9", series: [series("2.1", { study: "2.9" })] });
      const { run, ran } = await stubRun(tmp, () => done);
      const job = startImportJob(opts(ask, run));
      await job.lookNow();
      assertEquals([ran.map((a) => a.series), job.looks().has("/db")], [["2.1", "2.1"], false]);
      job.stop();
    }
    // STOP: the first scan made, the second held until the job's Stop.
    {
      const { w, ask } = world();
      w.studies[0].series.push(series("1.5"));
      const { run, ran } = await stubRun(tmp, (a) => a.series === "1.5" ? "wait" : done);
      const job = startImportJob(opts(ask, run));
      const look = job.lookNow();
      for (let i = 0; i < 100 && ran.length < 3; i++) await new Promise((ok) => setTimeout(ok, 20));
      const id = listJobs().at(-1)!.id;
      assertEquals(askStop(id), "asked");
      await look;
      assertEquals(jobOf(id)!.state, "stopped");
      assertEquals(jobOf(id)!.line, "Stopped: 2 results saved. What was saved stays; the rest is done at Albula's next start.");
      assertEquals([w.saved.length, w.released, w.held, job.looks().get("/db")], [2, 2, 0, "event 9"]);
      job.stop();
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("the import job, after its second critic: a Stop stays stopped while another scan waits; five waits and a scan is left for the next start; no glands where the person removed the organs; a database switched off ends the batch; not on the database's busy list", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula import job " });
  try {
    // STOP while another study's scan waits: the next look does not take the stopped scans again (finding 3).
    {
      const { w, ask } = world();
      w.studies[0].series.push(series("1.5"));
      w.studies.push({ study: "2.9", series: [series("2.1", { study: "2.9", unreadable: "being made again" })] });
      const { run, ran } = await stubRun(tmp, (a) => a.series === "1.5" ? "wait" : done);
      const job = startImportJob(opts(ask, run));
      const look = job.lookNow();
      for (let i = 0; i < 100 && ran.length < 3; i++) await new Promise((ok) => setTimeout(ok, 20));
      const id = listJobs().at(-1)!.id;
      // Not listed as using the database (a job's folders count as a hold: finding 2).
      assertEquals(jobOf(id)!.uses, []);
      askStop(id);
      await look;
      const n = ran.length, jobs = listJobs().length;
      await job.lookNow();
      assertEquals([ran.length, listJobs().length, job.looks().has("/db")], [n, jobs, false]);
      job.stop();
    }
    // FIVE WAITS: then left for the next start, said once in the log (finding 7).
    {
      const { ask } = world();
      const c = clock();
      const logged: string[] = [];
      const { run, ran } = await stubRun(tmp, () => ({ state: "failed", kind: "waiting", why: "The segmentation server is busy. Run it again in a while." }));
      const job = startImportJob(opts(ask, run, { now: c.now, log: (l: string) => logged.push(l) }));
      for (let i = 0; i < 7; i++) { await job.lookNow(); c.pass(61 * 60_000); }
      assertEquals(ran.length, 5);
      assert(logged.includes("a CT scan waited five times (5 minutes to an hour apart); not tried again until Albula starts again"), JSON.stringify(logged));
      assertEquals(job.looks().get("/db"), "event 9");
      job.stop();
    }
    // THE ORGANS REMOVED BY THE PERSON: no glands made on that volume (finding 10).
    {
      const { w, ask } = world();
      w.outcomes.push({ series: "1.1", volume: 0, job: outcomeJob(TOTAL), rules: 1, outcome: "made", why: HEAD_IN_SCAN, at: old, current: true });
      const { run, ran } = await stubRun(tmp, () => done);
      const job = startImportJob(opts(ask, run));
      await job.lookNow();
      assertEquals(ran.length, 0);
      job.stop();
    }
    // SWITCHED OFF DURING A BATCH: the rest waits, said (finding 2).
    {
      const { w, ask } = world();
      w.studies[0].series.push(series("1.5"));
      const { run, ran } = await stubRun(tmp, (a) => { if (a.network === HEAD) w.inUse = false; return done; });
      const job = startImportJob(opts(ask, run));
      await job.lookNow();
      assertEquals(ran.map((a) => a.series), ["1.1", "1.1"]);
      assertEquals(jobOf(listJobs().at(-1)!.id)!.line, "Done: 2 results saved, 1 waiting.");
      job.stop();
    }
    // A TEST'S OWN PLACE: databases outside it are not looked at (finding 5).
    {
      const { w, ask } = world();
      const { run, ran } = await stubRun(tmp, () => done);
      const job = startImportJob(opts(ask, run, { within: tmp }));
      await job.lookNow();
      assertEquals([ran.length, w.asked.length], [0, 0]);
      job.stop();
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("the import job: what counts as made, and the scan's label", () => {
  const m = (made: { description?: string; run?: string; volume?: number; modality?: string }[]) => ({ ok: true as const, parents: [], outcomes: [], made: made.map((x, i) => ({ uid: `9.${i}`, kind: "algorithm", label: "", modality: "SEG", ...x })) });
  assertEquals(unversioned("ts.v2:total"), "ts:total");
  assert(madeAlready(m([{ run: JSON.stringify({ task: "ts.v3:total" }), volume: 0 }]), 0, TOTAL));
  assert(madeAlready(m([{ description: "ts.v2:total of CT HI-RES (2)", volume: 0 }]), 0, TOTAL));
  assert(!madeAlready(m([{ description: "ts.v2:total of CT HI-RES", volume: 1 }]), 0, TOTAL));
  // Its volume not known: made on every volume.
  assert(madeAlready(m([{ description: "ts.v2:total of CT" }]), 3, TOTAL));
  // IDC's own TotalSegmentator 1.5.6 results do not count (Ron, 2026-12-17), nor another network, nor what is not a SEG.
  assert(!madeAlready(m([{ description: "TotalSegmentator(v1.5.6) Segmentation of Series 2", volume: 0 }]), 0, TOTAL));
  assert(!madeAlready(m([{ description: "ts.v2:total_mr of MR", volume: 0 }, { description: "ts.v2:lung_vessels of CT", volume: 0 }]), 0, TOTAL));
  assert(!madeAlready(m([{ description: "ts.v2:total of CT", volume: 0, modality: "RTSTRUCT" }]), 0, TOTAL));
  // The page's names (open-scans.ts): a volume's own label; a shared one with its place; an empty one by its place.
  const s = series("1.7", { description: "CH AX 3 PV", volumes: [vol({ label: "10:09:53" }), vol({ label: "10:10:35" })] }) as Parameters<typeof scanLabel>[0];
  assertEquals([scanLabel(s, 1), scanLabel({ ...s, volumes: [s.volumes[0]] }, 0), scanLabel({ ...s, description: "none" }, 0)], ["CT CH AX 3 PV · 10:10:35", "CT CH AX 3 PV", "CT · 10:09:53"]);
  const b0 = { ...s, volumes: [vol({ label: "b 0" }), vol({ label: "b 0" }), vol({ label: "" })] } as Parameters<typeof scanLabel>[0];
  assertEquals([0, 1, 2].map((k) => scanLabel(b0, k)), ["CT CH AX 3 PV · b 0, 1 of 3", "CT CH AX 3 PV · b 0, 2 of 3", "CT CH AX 3 PV · volume 3 of 3"]);
});
