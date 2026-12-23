// The core's one list of jobs (Ron, 2026-11-17, "One job service in the core"; core/server/jobs.ts): a job is listed while
// it runs and after it ends, with how far it came and how it ended; a stop is asked only of a job that can stop, and the
// work decides when; the addresses answer the list and the stop.

import { assert, assertEquals } from "jsr:@std/assert";
import { askStop, forgetAllJobs, jobOf, jobsAnswer, listJobs, runningJobs, startJob } from "./jobs.ts";

Deno.test("jobs: listed while running with their progress in words; done, failed with the reason, or stopped at the work's own point", async () => {
  forgetAllJobs();
  let release!: () => void;
  const gate = new Promise<void>((r) => release = r);
  const a = startJob({ owner: "a test", what: "Adding scans to Pilot", uses: ["/db/Pilot"], canStop: true }, async (job) => {
    job.say({ done: 1, of: 3, line: "Reading files: 1 of 3" });
    await gate;
    if (job.stopAsked) return "stopped early";
    return "all";
  });
  const b = startJob({ owner: "a test", what: "Checking Pilot", uses: ["/db/Pilot"], alone: true }, () => Promise.reject(new Error("The record file could not be read.")));
  await b.done.catch(() => {});
  assertEquals(runningJobs().map((j) => [j.what, j.done, j.of, j.line, j.uses]), [["Adding scans to Pilot", 1, 3, "Reading files: 1 of 3", ["/db/Pilot"]]]);
  assertEquals([jobOf(b.id)?.state, jobOf(b.id)?.why], ["failed", "The record file could not be read."]);
  assertEquals(askStop(b.id), "it has ended");
  assertEquals(askStop("nothing"), "no such job");
  assertEquals(askStop(a.id), "asked");
  release();
  assertEquals(await a.done, "stopped early");
  assertEquals([jobOf(a.id)?.state, jobOf(a.id)?.result, jobOf(a.id)?.lines], ["stopped", "stopped early", ["Reading files: 1 of 3"]]);
  // Both still listed (for an hour), oldest first.
  assertEquals(listJobs().map((j) => j.what), ["Adding scans to Pilot", "Checking Pilot"]);
  forgetAllJobs();
});

Deno.test("jobs: a job that cannot be stopped is not, and says so; a done job ends as done", async () => {
  forgetAllJobs();
  let release!: () => void;
  const gate = new Promise<void>((r) => release = r);
  const c = startJob({ owner: "a test", what: "Taking the daily copy of Pilot's record" }, async () => { await gate; return 7; });
  assertEquals(askStop(c.id), "it cannot be stopped");
  release();
  assertEquals(await c.done, 7);
  assertEquals(jobOf(c.id)?.state, "done");
  forgetAllJobs();
});

Deno.test("jobs: the addresses answer the list and the stop, and nothing else", async () => {
  forgetAllJobs();
  let release!: () => void;
  const gate = new Promise<void>((r) => release = r);
  const a = startJob({ owner: "a test", what: "Making working copies in Pilot", canStop: true }, async () => { await gate; });
  const u = new URL("http://127.0.0.1:1/api/jobs");
  const list = await (await jobsAnswer(new Request(u), u, [])).json();
  assertEquals(list.jobs.map((j: { what: string; state: string }) => [j.what, j.state]), [["Making working copies in Pilot", "running"]]);
  const stop = await jobsAnswer(new Request(u, { method: "POST" }), u, [a.id, "stop"]);
  assertEquals([stop.status, await stop.json()], [200, { ok: true }]);
  const none = await jobsAnswer(new Request(u, { method: "POST" }), u, ["nothing", "stop"]);
  assertEquals(none.status, 404);
  assert(((await none.json()).why as string).startsWith("It was not stopped"));
  assertEquals((await jobsAnswer(new Request(u, { method: "DELETE" }), u, [])).status, 404);
  release();
  await a.done;
  forgetAllJobs();
});
