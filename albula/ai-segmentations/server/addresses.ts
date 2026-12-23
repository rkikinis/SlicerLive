// THE AI SEGMENTATIONS MODULE'S ADDRESS (Albula version 2, 2026-11-22; SCORES-PLAN.md, piece 2):
//    GET    /api/ai-segmentations/status   is haversack running, which release, is its password there (version 1's
//                                          _status), always 200: {ok, running, port, release?, tested?, password?, note?,
//                                          starting?, why?, start?} (start: the terminal line, only where Albula cannot
//                                          start haversack itself)
//    POST   /api/ai-segmentations/run      a run started (run.ts; piece 3a): {database, series, volume, network, scanName?,
//                                          envelopeMm?} -> {ok, run} or {ok: false, why}
//    GET    /api/ai-segmentations/runs     this session's runs and how each ended (a page loaded again finds a result)
//    POST   /api/ai-segmentations/stop/<run>  a run stopped (the core's Stop of its job), piece 3c
//    POST   /api/ai-segmentations/result/<run>  its labels read onto the scan's grid ({dims, ijkToRAS}), piece 3b
//    <method> /api/ai-segmentations/<what> passed on to haversack's own address for <what> (its API's first edition), with
//                                          its password (haversack.ts passedOn); a request that changes anything only
//                                          from Albula's own page with its key (the core's door)
// A passed-on request haversack does not answer: {"ok": false, "why": …}, 503.

import type { Addresses } from "../../core/server/addresses.ts";
import { HAVERSACK_API, haversackPassword, haversackPort, haversackState, passedOn, startCommand, TESTED_RELEASE } from "./haversack.ts";
import { forPage, listRuns, removeResults, resultsFolder, runOf, startRun } from "./run.ts";
import type { Ask } from "./asks.ts";
import { askStop } from "../../core/server/jobs.ts";

/** How long haversack may take to begin its answer (an upload's answer included) before it is said not to answer
 *  (critic 2026-11-22, qa/2026-11-22-haversack-connection.md, finding 4: no limit). */
const ANSWER_WITHIN_MS = 120_000;

/** `ownPort`: the port Albula itself listens on (a haversack on the same port is Albula; finding 2). `ask`: what the run asks
 *  other modules for (asks.ts; piece 3a); without it, no run. */
export function claimAiSegmentations(table: Addresses, ownPort?: number, ask?: Ask): void {
  // Results of an Albula no longer running removed now, this one's at its end (the run's critic, finding 5); never another
  // running Albula's (the result's critic, finding 1).
  removeResults();
  globalThis.addEventListener("unload", () => { try { Deno.removeSync(resultsFolder(), { recursive: true }); } catch { /* none */ } });
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  // NOT ANSWERING: what Albula's start is doing about it, as the start leaves it (haversack.ts haversackState; critic
  // 2026-11-22, qa/2026-11-22-haversack-start.md, finding 2: a flag set once said "starting" for ever). Installing or
  // starting: starting. Ended or not started: why, in the start's plain words. No word from the start (Albula started
  // without it, or on Windows): not running, with the terminal line.
  const notAnswering = async (port: number) => {
    const s = await haversackState(port);
    if (s?.state === "installing") return { ok: false, running: false, starting: true, port, why: "The segmentation server (haversack) is being installed. This happens once, needs the internet, and can take some minutes." };
    if (s?.state === "starting") return { ok: false, running: false, starting: true, port, why: "The segmentation server (haversack) is starting." };
    if (s?.state === "running") return { ok: false, running: false, port, why: "The segmentation server (haversack) does not answer just now." };
    if ((s?.state === "ended" || s?.state === "not-started") && s.why) return { ok: false, running: false, port, why: s.why };
    return { ok: false, running: false, port, why: "The segmentation server (haversack) is not running on this computer.", start: startCommand(port) };
  };
  const notRunning = async (port: number) => json(await notAnswering(port), 503);
  /** A JSON head's length (4 bytes, little-endian), the head, then the byte volumes. */
  const bytes = (head: Record<string, unknown>, volumes: Uint8Array[]) => {
    const h = new TextEncoder().encode(JSON.stringify({ ...head, ok: true, count: volumes.length }));
    const len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, h.byteLength, true);
    const parts: Uint8Array[] = [len, h, ...volumes];
    return new Response(new ReadableStream<Uint8Array>({ pull(c) { const next = parts.shift(); if (next) c.enqueue(next); else c.close(); } }), { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
  };
  const sameAsAlbula = (port: number, status = 503) => json({ ok: false, running: false, why: `Albula itself is using port ${port}, where haversack is looked for. Start Albula on another port (the Dock's Albula uses 8792), or haversack on another.`, port }, status);
  table.claim("the AI segmentations module", "api/ai-segmentations", async (req, url, rest) => {
    const parts = rest.filter((p) => p !== "");
    const port = haversackPort();
    if (parts.length === 1 && parts[0] === "status" && req.method === "GET") {
      if (port === ownPort) return sameAsAlbula(port, 200);
      const pw = await haversackPassword(port);
      try {
        const r = await fetch(`http://127.0.0.1:${port}/${HAVERSACK_API}/health`, { signal: AbortSignal.timeout(3000) });
        const h = await r.json().catch(() => ({})) as { name?: unknown; version?: unknown };
        if (h.name !== "haversack") return json({ ok: false, running: false, why: `Another program answers on port ${port}, where haversack is looked for.`, port });
        const release = String(h.version ?? "");
        return json({
          ok: true, running: true, release, tested: TESTED_RELEASE, port, password: pw.reason,
          ...(release !== TESTED_RELEASE ? { note: `haversack ${release} has not yet been tested with Albula (tested: ${TESTED_RELEASE}).` } : {}),
          ...(pw.reason !== "ok" ? { why: "haversack is running, but its password was not found: segmentations cannot be run. Start haversack again without --token, so it leaves its password for Albula." } : {}),
        });
      } catch {
        return json(await notAnswering(port));
      }
    }
    // A RUN (piece 3a): POST run (the core's door lets only Albula's own page with its key through), GET runs.
    if (parts.length === 1 && parts[0] === "run" && req.method === "POST") {
      if (!ask) return json({ ok: false, why: "Runs are not possible here." }, 503);
      const r = startRun(await req.json().catch(() => null), ask);
      return json(r.ok ? { ...r, run: forPage(r.run) } : r, r.ok ? 200 : 400);
    }
    if (parts.length === 1 && parts[0] === "runs" && req.method === "GET") return json({ ok: true, runs: listRuns().map(forPage) });
    // A run stopped (the panel's Stop; piece 3c): the core's Stop of its job.
    if (parts.length === 2 && parts[0] === "stop" && req.method === "POST") {
      const r = runOf(parts[1]);
      if (!r?.job) return json({ ok: false, why: "No such run." }, 404);
      return json({ ok: true, said: askStop(r.job) });
    }
    // A RUN'S RESULT (piece 3b), read by the Format repository: its labels onto the scan's grid (the page gives the grid),
    // as a JSON head's length, the head, then the byte volumes (as the Databases module's answers).
    if (parts.length === 2 && parts[0] === "result") {
      if (!ask) return json({ ok: false, why: "Results are not read here." }, 503);
      const r = runOf(parts[1]);
      if (!r || r.state !== "done" || !r.labels) return json({ ok: false, why: "That result is not here (Albula was started again since, or the run did not finish)." }, 404);
      if (parts[0] === "result" && req.method === "POST") {
        const g = await req.json().catch(() => null) as { dims?: unknown; ijkToRAS?: unknown } | null;
        const ok = Array.isArray(g?.dims) && g!.dims.length === 3 && (g!.dims as unknown[]).every((x) => Number.isInteger(x) && (x as number) > 0) &&
          Array.isArray(g?.ijkToRAS) && g!.ijkToRAS.length === 16 && (g!.ijkToRAS as unknown[]).every((x) => typeof x === "number" && Number.isFinite(x));
        if (!ok) return json({ ok: false, why: "Albula could not say where the scan lies." }, 400);
        const read = await ask("read a segmentation file onto a scan's grid", 1)(r.labels, { dims: g!.dims as [number, number, number], ijkToRAS: g!.ijkToRAS as number[] });
        if (!read.ok) return json(read, 422);
        const { layers, ...rest } = read;
        return bytes({ ...rest, network: r.network, notes: [...r.notes, ...read.notes] }, layers);
      }
    }
    // THE PASS-THROUGH, NARROWED (the plan's critic, finding 13; the run's critic, finding 13): no job submitted or deleted
    // past the run (Stop is the core's).
    if (!passedOn(req.method, parts)) return json({ ok: false, why: "Not here." }, 404);
    if (port === ownPort) return sameAsAlbula(port);
    const headers = new Headers();
    for (const h of ["content-type", "accept", "range"]) { const v = req.headers.get(h); if (v) headers.set(h, v); }
    const pw = await haversackPassword(port);
    if (pw.token) headers.set("authorization", `Bearer ${pw.token}`);
    const target = `http://127.0.0.1:${port}/${HAVERSACK_API}/${parts.join("/")}${url.search}`;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), ANSWER_WITHIN_MS);
    try {
      const up = await fetch(target, { method: req.method, headers, signal: stop.signal, body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body, ...(req.body ? { duplex: "half" } : {}) } as RequestInit);
      clearTimeout(timer); // the answer has begun: a long one (a job's events) runs as long as it runs
      // The answer passed through as it comes (a result is megabytes); haversack's own headers that the panel reads, never
      // the password; no length (an answer unpacked on the way would be cut at it: finding 10).
      const out = new Headers();
      for (const h of ["content-type", "content-disposition", "etag", "last-modified", "retry-after"]) { const v = up.headers.get(h); if (v) out.set(h, v); }
      out.set("cache-control", "no-store");
      return new Response(up.body, { status: up.status, headers: out });
    } catch {
      clearTimeout(timer);
      return notRunning(port);
    }
  });
}
