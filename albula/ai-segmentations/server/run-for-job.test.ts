// A RUN FOR A BACKGROUND JOB (run.ts runForJob; AI-AT-IMPORT-PLAN.md step 4), against a stand-in haversack on a free port of
// this Mac: done, with its labels and what ran, a step of the asker's job and never among the panel's runs; model files never
// got ("cannot"); the server busy, gone or the working copy missing ("waiting"); the network failing ("failed"); stopped,
// haversack's job deleted; and the one queue: a run the person starts in the panel goes ahead of the job's next one.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import type { Running } from "../../core/server/jobs.ts";
import { listRuns, pollForTest, runForJob, startRun } from "./run.ts";
import { HAVERSACK_API } from "./haversack.ts";
import type { Ask } from "./asks.ts";

Deno.test("ai segmentations: a run for a background job: done as a step of the job, not listed; never a download; each failure by its kind; stopped; the panel's run goes ahead of the job's next one", async () => {
  pollForTest(20);
  const sent: string[] = [], deleted: string[] = [], prepared: string[] = [];
  let n = 0, healthy = true, release!: () => void;
  const slowDone = new Promise<void>((ok) => { release = ok; });
  let slowReleased = false;
  slowDone.then(() => { slowReleased = true; });
  const jobs = new Map<string, { task: string; polls: number }>();
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: () => {} }, async (req) => {
    const p = new URL(req.url).pathname.replace(`/${HAVERSACK_API}/`, "/api/");
    if (p === "/api/health") return Response.json(healthy ? { name: "haversack", version: "0.16.0" } : { name: "something else" });
    if (req.headers.get("authorization") !== "Bearer pw") return new Response("no", { status: 401 });
    if (/\/prepare$/.test(p)) { prepared.push(p); return Response.json({ id: "prep" }, { status: 202 }); }
    if (p.startsWith("/api/tasks/")) {
      const name = decodeURIComponent(p.slice(11));
      return Response.json({ name, parameters: { algorithm: { properties: { interp: {}, envelope_mm: {} } } }, ...(name === "new:net" ? { weights_installed: [{ id: "w", installed: false }] } : {}) });
    }
    if (p === "/api/jobs" && req.method === "POST") {
      const f = await req.formData();
      const task = String(f.get("task"));
      sent.push(task);
      if (task === "busy:net") return Response.json({ detail: "busy" }, { status: 429 });
      const id = `hv${++n}`;
      jobs.set(id, { task, polls: 0 });
      return Response.json({ id }, { status: 202 });
    }
    const m = /^\/api\/jobs\/([^/]+)(\/result)?$/.exec(p);
    if (m && req.method === "DELETE") { deleted.push(m[1]); return Response.json({ deleted: true }); }
    if (m && m[2]) return new Response(`labels of ${jobs.get(m[1])?.task}`);
    if (m) {
      const j = jobs.get(m[1])!;
      j.polls++;
      if (j.task === "bad:net") return Response.json({ state: "failed", error: "the network broke" });
      if (j.task === "slow:net" && !slowReleased) return Response.json({ state: "running", progress: { stage: "predict", fraction: 0.5 } });
      if (j.task === "hold:net") return Response.json({ state: "running", progress: { stage: "predict", fraction: 0.1 } });
      return Response.json({ state: j.polls < 2 ? "running" : "done", input_identity: ["sha256:abc"], cached: false, result: { provenance: { task: j.task, device: "mps" }, timings: { predict: 1 } } });
    }
    return new Response("?", { status: 404 });
  });
  const tmp = await Deno.makeTempDir({ prefix: "albula run for job " });
  const was = { p: Deno.env.get("ALBULA_HAVERSACK_PORT"), t: Deno.env.get("ALBULA_HAVERSACK_TOKENS"), s: Deno.env.get("ALBULA_SCRATCH_DIR") };
  try {
    await Deno.writeTextFile(`${tmp}/${server.addr.port}.token`, JSON.stringify({ token: "pw", port: server.addr.port }));
    Deno.env.set("ALBULA_HAVERSACK_PORT", String(server.addr.port));
    Deno.env.set("ALBULA_HAVERSACK_TOKENS", tmp);
    Deno.env.set("ALBULA_SCRATCH_DIR", `${tmp}/scratch`);
    let copyThere = true;
    const ask = ((name: string) => ({
      "find a database's folder by its name": async () => "/db",
      "find a series' working copy": async () => copyThere ? "/db/copy.zarr" : undefined,
      "hold a database in use": () => () => {},
      "write a scan's working copy as an NRRD file": async () => ({ ok: true, name: "scan", length: 4, stream: ReadableStream.from([new Uint8Array([1, 2, 3, 4])]) }),
    } as Record<string, unknown>)[name]) as unknown as Ask;
    const lines: string[] = [];
    const j: Running = { id: "the import job", say: (x) => { if (x.line) lines.push(x.line); }, stopAsked: false };
    const asked = (network: string, series = "1.2.3") => ({ database: "db", series, volume: 0, network, scanName: "CT HI-RES", envelopeMm: 20 as const });
    const go = (network: string, stop = new AbortController().signal) => runForJob(asked(network), ask, j, stop);
    const listedBefore = listRuns().length;

    // DONE: its labels and what ran; a step of the job (its lines), never among the panel's runs.
    const done = await go("ts.v2:total");
    assert(done.state === "done", JSON.stringify(done));
    assertEquals(await Deno.readTextFile(done.labels), "labels of ts.v2:total");
    assertEquals([done.record?.task, done.cached], ["ts.v2:total", false]);
    assert(lines.includes("Done") && lines.includes("Sending the scan"), JSON.stringify(lines));
    assertEquals(listRuns().length, listedBefore);
    // NEVER A DOWNLOAD: the model files not here is "cannot", and nothing was asked of haversack's prepare.
    assertEquals(await go("new:net"), { state: "failed", kind: "cannot", why: "The network's model files are not on this computer." });
    assertEquals(prepared, []);
    // WAITING: busy; the server gone; the working copy not there now.
    assertEquals(await go("busy:net"), { state: "failed", kind: "waiting", why: "The segmentation server is busy. Run it again in a while." });
    healthy = false;
    assertEquals(await go("ts.v2:total"), { state: "failed", kind: "waiting", why: "The segmentation server is not running. Quit Albula and start it again." });
    healthy = true;
    copyThere = false;
    assertEquals(await go("ts.v2:total"), { state: "failed", kind: "waiting", why: "Its working copy was not found. Open the scan again, then run again." });
    copyThere = true;
    // FAILED: the network ran and failed on this scan.
    assertEquals(await go("bad:net"), { state: "failed", kind: "failed", why: "The network did not finish. Its own words are in Albula's log." });
    // STOPPED: haversack's job deleted.
    const stop = new AbortController();
    const held = go("hold:net", stop.signal);
    await new Promise((ok) => setTimeout(ok, 200));
    stop.abort();
    assertEquals(await held, { state: "stopped" });
    assert(deleted.length === 1, JSON.stringify(deleted));
    assertEquals(listRuns().length, listedBefore);

    // THE ONE QUEUE: the job's run under way; the person starts one in the panel; the job's next waits for the person's.
    sent.length = 0;
    const first = go("slow:net");
    await new Promise((ok) => setTimeout(ok, 100));
    const panel = startRun({ database: "db", series: "1.2.4", volume: 0, network: "ts.v2:lung_vessels", scanName: "CT" }, ask);
    assert(panel.ok);
    const next = go("ts.v2:total", new AbortController().signal);
    await new Promise((ok) => setTimeout(ok, 200));
    assertEquals(sent, ["slow:net"]);
    release();
    await first;
    await next;
    assertEquals(sent, ["slow:net", "ts.v2:lung_vessels", "ts.v2:total"]);
    assertEquals(listRuns().length, listedBefore + 1);
    // A RUN WITH NO PROGRESS GIVES UP (the critic of steps 4-7, finding 8): haversack's job deleted, the run waits.
    pollForTest(20, 150);
    const stuck = deleted.length;
    assertEquals(await go("hold:net"), { state: "failed", kind: "waiting", why: "The segmentation server made no progress for 10 minutes." });
    assertEquals(deleted.length, stuck + 1);
  } finally {
    pollForTest(20, 10 * 60_000);
    for (const [k, v] of [["ALBULA_HAVERSACK_PORT", was.p], ["ALBULA_HAVERSACK_TOKENS", was.t], ["ALBULA_SCRATCH_DIR", was.s]] as const) {
      if (v === undefined) Deno.env.delete(k); else Deno.env.set(k, v);
    }
    await server.shutdown();
    await Deno.remove(tmp, { recursive: true });
  }
});
