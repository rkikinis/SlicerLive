// AN AI SEGMENTATION RUN (run.ts; piece 3a), against a stand-in haversack on a free port of this Mac: the scan sent once as
// NRRD with the network and only the options it takes; its result fetched; "Already computed" said; Stop deletes
// haversack's job. From
// piece 3c: a network used here for the first time gets its model files in the same run; a running run lists its line and
// count (the panel's bar); Stop through the module's address.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { askStop, jobOf } from "../../core/server/jobs.ts";
import { forPage, listRuns, pollForTest, removeResults, startRun } from "./run.ts";
import { Addresses } from "../../core/server/addresses.ts";
import { claimAiSegmentations } from "./addresses.ts";
import { HAVERSACK_API } from "./haversack.ts";
import type { Ask } from "./asks.ts";

Deno.test("ai segmentations: a run sends the scan once, with only the options its network takes; its result fetched; Stop deletes haversack's job", async () => {
  // Polled every 20 ms, not every second: the stand-in answers "running" to a job's first two polls (finding 8).
  pollForTest(20);
  const sent: { kind: string; task: string; options: string; source?: string; bytes: number }[] = [];
  const deleted: string[] = [];
  const prepared: string[] = [];
  let n = 0;
  const jobs = new Map<string, { kind: string; polls: number; hold?: boolean; task?: string }>();
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: () => {} }, async (req) => {
    const u = new URL(req.url), p = u.pathname.replace(`/${HAVERSACK_API}/`, "/api/");
    if (p === "/api/health") return Response.json({ name: "haversack", version: "0.16.0" });
    if (req.headers.get("authorization") !== "Bearer pw") return new Response("no", { status: 401 });
    // A network's model files got (haversack's prepare): a job of its own.
    const prep = /^\/api\/tasks\/([^/]+)\/prepare$/.exec(p);
    if (prep && req.method === "POST") {
      const net = decodeURIComponent(prep[1]);
      // A model TotalSegmentator gives only to its license holders: haversack's prepare fails with its words (2026-11-27).
      if (net === "gated:net") { jobs.set("prepg", { kind: "gated", polls: 0 }); return Response.json({ id: "prepg" }, { status: 202 }); }
      prepared.push(net); jobs.set("prep1", { kind: "prepare", polls: 0 }); return Response.json({ id: "prep1" }, { status: 202 });
    }
    if (p.startsWith("/api/tasks/")) {
      const name = decodeURIComponent(p.slice(11));
      return Response.json({ name, parameters: name === "fastsurfer:asegdkt" ? { algorithm: { properties: {} } } : { algorithm: { properties: { interp: {} } } },
        ...(name === "new:net" ? { weights_installed: [{ id: "w", installed: prepared.includes(name) }] } : name === "later:net" ? (prepared.includes(name) ? {} : { materialized: false }) : name === "gated:net" ? { weights_installed: [{ id: "g", installed: false }] } : {}) });
    }
    if (p === "/api/jobs" && req.method === "POST") {
      const f = await req.formData();
      const file = f.get("file");
      const kind = String(f.get("kind") ?? "segment");
      sent.push({ kind, task: String(f.get("task")), options: String(f.get("options") ?? ""), source: f.get("source") ? String(f.get("source")) : undefined, bytes: file instanceof File ? file.size : 0 });
      const id = `hv${++n}`;
      jobs.set(id, { kind, polls: 0, hold: String(f.get("task")) === "slow:net", task: String(f.get("task")) });
      return Response.json({ id }, { status: 202 });
    }
    const m = /^\/api\/jobs\/([^/]+)(\/result)?$/.exec(p);
    if (m && req.method === "DELETE") { deleted.push(m[1]); return Response.json({ id: m[1], deleted: true }); }
    if (m && m[2]) return new Response("NRRD0004 labels");
    if (m && jobs.get(m[1])?.task === "lost:net") return new Response("not found", { status: 404 });
    if (m) {
      const j = jobs.get(m[1])!;
      j.polls++;
      if (j.kind === "gated") return Response.json({ state: "failed", error: "ModelNotFound: Dataset509 (coronary_arteries) is not a public TotalSegmentator release asset - it is served from TotalSegmentator's licensed backend. Obtain a license from totalsegmentator.com, run `totalseg_set_license`, and let TotalSegmentator download it into the weights root; haversack will then find it." });
      if (j.hold) return Response.json({ state: "running", progress: { stage: "predict", fraction: 0.5 } });
      return Response.json({ state: j.polls < 2 ? "running" : "done", progress: { stage: "predict", fraction: 0.5 }, input_identity: ["sha256:abc"], cached: false, result: { provenance: { task: "x", device: "mps", models: [{ folder: "/Users/someone/models/Dataset291", version: "unknown", folds: [0] }] }, timings: { predict: 1.5, write: "slow" } } });
    }
    return new Response("?", { status: 404 });
  });
  const tmp = await Deno.makeTempDir({ prefix: "albula run " });
  const was = { p: Deno.env.get("ALBULA_HAVERSACK_PORT"), t: Deno.env.get("ALBULA_HAVERSACK_TOKENS"), s: Deno.env.get("ALBULA_SCRATCH_DIR") };
  try {
    await Deno.writeTextFile(`${tmp}/${server.addr.port}.token`, JSON.stringify({ token: "pw", port: server.addr.port }));
    Deno.env.set("ALBULA_HAVERSACK_PORT", String(server.addr.port));
    Deno.env.set("ALBULA_HAVERSACK_TOKENS", tmp);
    Deno.env.set("ALBULA_SCRATCH_DIR", `${tmp}/scratch`);
    const scan = new TextEncoder().encode("NRRD0004 the scan");
    const held: string[] = [];
    const ask = ((name: string) => ({
      "find a database's folder by its name": async () => "/db",
      "find a series' working copy": async () => "/db/copy.zarr",
      "hold a database in use": (_f: string, what: string) => { held.push(what); return () => held.push("let go"); },
      "write a scan's working copy as an NRRD file": async () => ({ ok: true, name: "scan", length: scan.length, stream: ReadableStream.from([scan]) }),
    } as Record<string, unknown>)[name]) as unknown as Ask;
    const until = async (run: string) => { for (let i = 0; i < 100; i++) { const r = listRuns().find((x) => x.run === run)!; if (["done", "failed", "stopped"].includes(r.state)) return r; await new Promise((ok) => setTimeout(ok, 100)); } throw new Error("did not end"); };
    // SINCE 2026-11-27, EVENING (Ron: "go back to v1"): a run asks for no scores; smooth results from the server (linear).
    const z = startRun({ database: "db", series: "1.2.3.9", volume: 0, network: "ts.v2:lung_vessels", scanName: "CT" }, ask);
    assert(z.ok);
    if (!z.ok) return;
    const rz = await until(z.run.run);
    assertEquals([rz.state, sent.map((x) => x.kind), sent.at(-1)?.options, rz.notes], ["done", ["segment"], '{"interp":"linear"}', []], rz.why);
    sent.length = 0;
    held.length = 0;
    // TotalSegmentator: smooth results asked; the labels fetched.
    const before = Date.now();
    const a = startRun({ database: "db", series: "1.2.3.4", volume: 0, network: "ts.v2:lung_vessels", scanName: "CT" }, ask);
    assert(a.ok);
    if (!a.ok) return;
    // When it was asked for: the panel's time, also on a page loaded again (piece 3c's critic, finding 2).
    assert(a.run.started >= before && a.run.started <= Date.now());
    const ra = await until(a.run.run);
    assertEquals(ra.state, "done", ra.why);
    assertEquals(sent.map((s) => [s.kind, s.task, s.options, s.source, s.bytes]), [["segment", "ts.v2:lung_vessels", '{"interp":"linear"}', undefined, scan.length]]);
    assertEquals(await Deno.readTextFile(ra.labels!), "NRRD0004 labels");
    // WHAT RAN, as a saved segmentation keeps it (piece 4c-1; version 1's run record): no folder of this computer, and
    // haversack's own account not passed on.
    const { at, ...record } = ra.record ?? {};
    assert(typeof at === "string" && !Number.isNaN(Date.parse(at)));
    // haversack's own shapes (hv/pipeline.py:340-395 in haversack 0.16): folds as numbers, kept as their digits ("folds 0",
    // as version 1's files read); "unknown" kept as version 1 kept it; haversack's version from its health answer, the
    // account having none (the 4c-1 critic, findings 1 to 4).
    assertEquals(record, { server: "haversack", haversack: "0.16.0", task: "ts.v2:lung_vessels", device: "mps", cached: false, models: [{ folder: "Dataset291", version: "unknown", folds: ["0"] }], input: ["sha256:abc"], timings: { predict: 1.5 }, job: record.job });
    assert(typeof record.job === "string" && record.job.length > 0);
    assert(!("provenance" in ra));
    // AS THE PAGE GETS IT (finding 6): no path of a file on this computer at all.
    const page = JSON.stringify(forPage(ra));
    assert(!/"labels"/.test(page) && !page.includes(tmp) && !/"\/(Users|private|var|tmp)\//.test(page), page);
    assertEquals(held, ["an AI segmentation reads a scan of it", "let go"]);
    // ITS RESULT THROUGH THE MODULE'S ADDRESS (piece 3b; the result's critic, finding 7), read by the Format repository
    // (stood in for: its own tests are io/server/*.test.ts): the labels onto the grid given.
    const table = new Addresses();
    const read: string[] = [];
    const askIo = ((name: string) => name === "read a segmentation file onto a scan's grid"
      ? async (file: string) => { read.push(file); return { ok: true, layers: [new Uint8Array([0, 1])], structures: [{ value: 1, fileValue: 7, name: "lung_arteries", layer: 0 }], notes: ["a note"], ms: 1 }; }
      : (ask as unknown as (n: string) => unknown)(name)) as unknown as Ask;
    claimAiSegmentations(table, undefined, askIo);
    const call = async (method: string, path: string, body?: string) => {
      const url = new URL(`http://127.0.0.1/api/ai-segmentations/${path}`);
      const f = table.find(url.pathname.split("/").filter(Boolean))!;
      return await f.claim.answer(new Request(url, { method, body }), url, f.rest);
    };
    const res = await call("POST", `result/${ra.run}`, JSON.stringify({ dims: [2, 1, 1], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }));
    assertEquals([res.status, res.headers.get("content-type")], [200, "application/octet-stream"]);
    const body = new Uint8Array(await res.arrayBuffer());
    const len = new DataView(body.buffer).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(body.subarray(4, 4 + len)));
    assertEquals([head.count, head.network, head.structures[0].name, Array.from(body.subarray(4 + len))], [1, "ts.v2:lung_vessels", "lung_arteries", [0, 1]]);
    assertEquals(read, [ra.labels]);
    assertEquals((await call("POST", `result/${ra.run}`, "{}")).status, 400);
    assertEquals((await call("POST", "result/no-such-run", "{}")).status, 404);
    // FastSurfer: no options.
    const b = startRun({ database: "db", series: "1.2.3", volume: 0, network: "fastsurfer:asegdkt" }, ask);
    assert(b.ok);
    if (!b.ok) return;
    const rb = await until(b.run.run);
    assertEquals([rb.state, sent.at(-1)?.options], ["done", "{}"]);
    // A NETWORK USED HERE FOR THE FIRST TIME (piece 3c): its model files got first, in the same run; then the scan sent.
    const g = startRun({ database: "db", series: "1.2.3", volume: 0, network: "new:net" }, ask);
    assert(g.ok);
    if (!g.ok) return;
    const rg = await until(g.run.run);
    assertEquals([rg.state, prepared, sent.at(-1)?.task], ["done", ["new:net"], "new:net"], rg.why);
    // A MODEL GIVEN ONLY TO LICENSE HOLDERS, not here (2026-11-27, ts.v2:coronary_arteries): said as that, not as the internet.
    const gg = startRun({ database: "db", series: "1.2.3", volume: 0, network: "gated:net" }, ask);
    assert(gg.ok);
    if (!gg.ok) return;
    const rgg = await until(gg.run.run);
    assert(rgg.state === "failed" && /TotalSegmentator license/.test(rgg.why ?? "") && !/internet/.test(rgg.why ?? ""), `${rgg.state}: ${rgg.why}`);
    // Now here: not got again.
    const g2 = startRun({ database: "db", series: "1.2.4", volume: 0, network: "new:net" }, ask);
    assert(g2.ok);
    if (!g2.ok) return;
    assertEquals([(await until(g2.run.run)).state, prepared.length], ["done", 1]);
    // Stop: haversack's job deleted, the run stopped.
    const c = startRun({ database: "db", series: "1.2.3", volume: 0, network: "slow:net" }, ask);
    assert(c.ok);
    if (!c.ok) return;
    await new Promise((ok) => setTimeout(ok, 1500));
    // While it runs: its job's line and count, for the panel's bar.
    const live = listRuns().find((x) => x.run === c.run.run)!;
    assert(typeof live.line === "string" && live.of === 100 && live.done === 50, JSON.stringify(live));
    // Stopped through the module's address (the panel's Stop); a run it does not know, refused.
    const st = await call("POST", `stop/${c.run.run}`);
    assertEquals([st.status, (await st.json()).said], [200, "asked"]);
    assertEquals((await call("POST", "stop/no-such-run")).status, 404);
    const rc = await until(c.run.run);
    assertEquals(rc.state, "stopped");
    assertEquals(deleted.length, 1);
    for (let i = 0; i < 20 && jobOf(c.run.job)?.state === "running"; i++) await new Promise((ok) => setTimeout(ok, 100));
    assertEquals(jobOf(c.run.job)?.state, "stopped");
    // A run waiting behind another, stopped: it ends at once, the one before still running (the run's critic, finding 11).
    const d = startRun({ database: "db", series: "1.2.3", volume: 0, network: "slow:net" }, ask);
    const e = startRun({ database: "db", series: "1.2.3", volume: 0, network: "ts.v2:lung_vessels" }, ask);
    assert(d.ok && e.ok);
    if (!d.ok || !e.ok) return;
    await new Promise((ok) => setTimeout(ok, 800));
    assertEquals(askStop(e.run.job), "asked");
    const re = await until(e.run.run);
    assertEquals([re.state, listRuns().find((x) => x.run === d.run.run)?.state], ["stopped", "running"]);
    // One asked for after that still waits for the one running (2026-12-22: the stopped one had let it through, and two
    // networks ran at once); the one before ended, it runs.
    const after = startRun({ database: "db", series: "1.2.3", volume: 0, network: "ts.v2:lung_vessels" }, ask);
    assert(after.ok);
    if (!after.ok) return;
    await new Promise((ok) => setTimeout(ok, 500));
    assertEquals([listRuns().find((x) => x.run === after.run.run)?.state, listRuns().find((x) => x.run === d.run.run)?.state], ["waiting", "running"]);
    askStop(d.run.job);
    await until(d.run.run);
    assertEquals((await until(after.run.run)).state, "done");
    // A job haversack no longer knows (started again): said in words, not followed for ever (finding 2).
    const f = startRun({ database: "db", series: "1.2.3", volume: 0, network: "lost:net" }, ask);
    assert(f.ok);
    if (!f.ok) return;
    const rf = await until(f.run.run);
    assert(rf.state === "failed" && /no longer knows this run/.test(rf.why ?? ""), JSON.stringify(rf));
    // A scan only looked at (the scratch place's): the run done.
    const h = startRun({ database: "~scratch", series: "file-1a2b", volume: 0, network: "ts.v2:lung_vessels" }, ask);
    assert(h.ok);
    if (!h.ok) return;
    const rh = await until(h.run.run);
    assertEquals(rh.state, "done");
    // EACH ALBULA ITS OWN RESULTS (the result's critic, finding 1): a running Albula's folder kept (here process 1, which
    // this one may not signal), a gone one's removed.
    const top = `${tmp}/scratch/ai-segmentations`;
    await Deno.mkdir(`${top}/1`, { recursive: true });
    await Deno.mkdir(`${top}/999999`, { recursive: true });
    removeResults();
    assertEquals([(await Deno.stat(`${top}/1`).catch(() => null))?.isDirectory, await Deno.stat(`${top}/999999`).catch(() => null)], [true, null]);
    // Not a run: refused in words.
    assert(!startRun({ database: "db", series: "../x", volume: 0, network: "a" }, ask).ok);
  } finally {
    pollForTest(1000);
    await server.shutdown();
    for (const [k, v] of [["ALBULA_HAVERSACK_PORT", was.p], ["ALBULA_HAVERSACK_TOKENS", was.t], ["ALBULA_SCRATCH_DIR", was.s]] as const) { if (v === undefined) Deno.env.delete(k); else Deno.env.set(k, v); }
    await Deno.remove(tmp, { recursive: true });
  }
});
