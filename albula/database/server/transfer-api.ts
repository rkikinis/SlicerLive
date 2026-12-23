// TRANSFER BETWEEN DATABASES, THE SERVER'S ANSWERS (step 3b, STEP-3.md item 8; version 1's /_db/_transfer routes in
// desktop/db-serve.ts): a transfer runs in the background as a job in the core's one list (since 2026-11-17), which the
// page follows here; a move that has copied and checked
// waits for the person's second press -- remove from the first database, or keep it in both -- and is listed until then
// (while this server runs). The work is the database module's (transfer.ts); the core's table of addresses (core/server/addresses.ts, door.ts)
// lets a request that changes something through only from the app's own page with its key.
//
//   GET  /api/transfer                         the moves waiting for their second press
//   POST /api/transfer   {from, to, series, move, scenes, by}   a transfer begun: {job}
//   GET  /api/transfer/<job>                   where it is: {progress, result, error, move, kept}
//   POST /api/transfer/<job>/remove            a waiting move finished: its series taken out of the first database
//   POST /api/transfer/<job>/keep              a waiting move kept in both (said in both records)
//   GET  /api/transfer/record?name=            a database's record of transfers, newest first

import { addBusyAnswer, databaseJob, sameDatabase, whyBusy } from "./busy.ts";
import { listDatabases } from "./database.ts";
import { openRecord } from "./record.ts";
import { describe, readTransfers, recordKept, removeTransferred, type RemoveResult, type TransferProgress, type TransferResult, transferSeries, type TransferSide } from "./transfer.ts";
import { macTrash } from "./retire.ts";
import type { Where } from "./manage-api.ts";
import { localStamp } from "../../core/local-time.ts";

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });

interface Job { from: TransferSide; to: TransferSide; move: boolean; progress?: TransferProgress; result?: TransferResult & { removed?: RemoveResult }; error?: string; kept?: boolean; at: string; waiting?: boolean }
const jobs = new Map<string, Job>();

/** WHAT A DATABASE IS BUSY WITH, in words, or nothing (critic 2026-11-14, 3b finding 1: a database moved to the Trash while a
 *  transfer wrote into it; version 1 refused, desktop/db-serve.ts busyWith): a move waiting for its second press. A
 *  transfer running, and the removal after the second press, are jobs in the core's one list since 2026-11-17 (Ron, "One
 *  job service in the core"), and "is it busy" reads them there (busy.ts); a move waiting runs nothing, so it is said here. */
export function transferBusy(name: string | undefined, folder?: string): string | undefined {
  const mine = (s: TransferSide) => s.name === name || (folder !== undefined && sameDatabase(s.folder, folder));
  for (const j of jobs.values()) {
    if (!mine(j.from) && !mine(j.to)) continue;
    if (j.waiting) return `a move between ${j.from.name} and ${j.to.name} waits for your second press (Transfer between databases…)`;
  }
  return undefined;
}

const UID = /^[0-9][0-9.]{0,63}$/;

/** THE MOVES WAITING FOR THEIR SECOND PRESS SURVIVE A START OF THE SERVER (critic 2026-11-14, 3b finding 7: they were
 *  lost, and both records kept saying the move waits): read once from each database's record of transfers -- a "copied
 *  out" that waits, with no later "moved out" or "kept in both" to the same database for those series. The second press
 *  checks every image again before anything is removed (transfer.ts removeTransferred), as for a move of this run. */
let restored = false;
/** For the tests: forget every job, as a new start of the server does. */
export function forgetJobs() { jobs.clear(); restored = false; }
export async function restoreWaiting(where: Where) {
  if (restored) return;
  restored = true;
  for (const d of await listDatabases(where, { counts: false }).catch(() => [])) {
    let rows;
    try { rows = readTransfers(d.folder, 200); } catch { continue; }
    rows.forEach((r, i) => {
      if (r.direction !== "copied out" || !r.what.waiting) return;
      const uids = ((r.what.series as { uid: string }[] | undefined) ?? []).map((s) => s.uid);
      const later = rows.slice(0, i).some((x) => x.other.name === r.other.name && (x.direction === "moved out" || x.direction.startsWith("move not finished")) &&
        ((x.what.series as { uid: string }[] | undefined) ?? []).some((s) => uids.includes(s.uid)));
      if (later || !uids.length) return;
      const series = describe(d.folder, uids);
      if (!series.length) return; // nothing of it left in the first database
      // The first database's scenes the second holds too, which a move takes along (transfer.ts scenesThere).
      const scenesOf = (folder: string) => { const db = openRecord(folder); try { return new Set((db.prepare("SELECT uid FROM scenes").all() as { uid: string }[]).map((x) => x.uid)); } finally { db.close(); } };
      let scenesThere: string[] = [];
      try { const there = scenesOf(r.other.folder); scenesThere = [...scenesOf(d.folder)].filter((u) => there.has(u)); } catch { /* the second not reachable: none */ }
      jobs.set(`recorded-${crypto.randomUUID()}`, {
        from: { name: d.name, folder: d.folder }, to: { name: r.other.name, folder: r.other.folder }, move: true, waiting: true, at: r.at,
        progress: { phase: "ready", series: series.length, seriesDone: series.length },
        result: { series, withTheirScans: 0, added: 0, instances: 0, already: 0, identical: series.map((s) => s.uid), differ: [], failed: [], madeFrom: 0, attributes: 0, scenes: 0, scenesThere, notes: ["This move was begun before Albula was started again; its images are checked again before anything is removed."], ms: 0 },
      });
    });
  }
}

// A transfer running, or a move waiting for its second press, keeps its databases busy, and wants them to itself (busy.ts
// whyBusy, the one answer).
addBusyAnswer((d) => transferBusy(d.name, d.folder), { alone: true });

export async function transferApi(req: Request, url: URL, parts: string[], where: Where): Promise<Response> {
  const side = async (name: unknown): Promise<TransferSide | undefined> => {
    if (typeof name !== "string") return undefined;
    const d = (await listDatabases(where, { counts: false })).find((x) => x.name === name);
    return d ? { name: d.name, folder: d.folder } : undefined;
  };
  await restoreWaiting(where);
  try {
    if (req.method === "GET") {
      if (parts.length === 0) {
        return json({ waiting: [...jobs].filter(([, j]) => j.waiting).map(([job, j]) => ({ job, from: j.from.name, fromName: j.from.name, to: j.to.name, toName: j.to.name, scans: j.result?.identical.length ?? 0, at: j.at })) });
      }
      if (parts[0] === "record" && parts.length === 1) {
        const d = await side(url.searchParams.get("name"));
        return d ? json(readTransfers(d.folder, Math.min(200, Number(url.searchParams.get("limit") ?? 50) || 50))) : json({ error: "There is no database by that name." }, 404);
      }
      const j = jobs.get(parts[0]);
      if (!j || parts.length !== 1) return json({ error: "Albula does not know this transfer (it was started before Albula was started again?)." }, 404);
      return json({ progress: j.progress, result: j.result, error: j.error, move: j.move, kept: j.kept });
    }
    if (req.method !== "POST") return json({ error: "Not here." }, 404);
    if (parts.length === 0) {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const from = await side(body?.from), to = await side(body?.to);
      const series = Array.isArray(body?.series) ? (body!.series as unknown[]).filter((u): u is string => typeof u === "string" && UID.test(u)) : [];
      if (!from || !to) return json({ error: "Choose both databases." }, 400);
      if (from.name === to.name) return json({ error: "The two databases are the same." }, 400);
      if (!series.length) return json({ error: "Nothing was chosen." }, 400);
      // ONE TRANSFER PER DATABASE AT A TIME: a second is refused in words until the first is done (version 1 queued it).
      // Refused also while a check or a clean-up runs, or its folder is being changed; not for openings, imports, copies
      // or saves, which a transfer goes on beside, as before (busy.ts whyBusy with aloneOnly).
      for (const d of [from, to]) {
        const busy = whyBusy(d, { aloneOnly: true });
        if (busy) return json({ error: `${d.name} is busy: ${busy}. Try again when it has finished.` }, 409);
      }
      const j: Job = { from, to, move: body?.move === true, at: localStamp() };
      // A JOB in the core's one list while it runs (Ron, 2026-11-17, "One job service in the core"; busy.ts databaseJob):
      // seen by the person, wanting both databases to itself, refused in words while either's folder is being changed.
      let started: { id: string; done: Promise<TransferResult> };
      try {
        // Words as the Transfer window's ("scans"); a move's first part is a copy, and says so (critic 2026-11-17,
        // qa/2026-11-17-jobs.md findings 4 and 6: "Moving … done" while nothing had left the first database).
        const scans = `${series.length} ${series.length === 1 ? "scan" : "scans"}`;
        started = databaseJob({ what: j.move ? `Copying ${scans} from ${from.name} to ${to.name}, to move them` : `Copying ${scans} from ${from.name} to ${to.name}`, busy: `a transfer between ${from.name} and ${to.name} is running`, folders: [from.folder, to.folder], alone: true },
          async (job) => {
            const r = await transferSeries(from, to, series, { move: j.move, trash: where.trash ?? macTrash, scenes: body?.scenes !== false, by: typeof body?.by === "string" ? body.by.slice(0, 80) : "Albula", onProgress: (p) => {
              j.progress = p;
              const step = p.phase === "reading" ? "Reading" : p.phase === "checking" ? "Checking the copies" : p.phase === "carrying" ? "Carrying the scenes" : "Copying";
              job.say(p.phase === "reading" ? { line: `${step}` } : { done: p.seriesDone, of: p.series, line: `${step}: ${p.seriesDone} of ${p.series}` });
            } });
            if (j.move && r.identical.length) job.say({ line: `Copied and checked; nothing is taken out of ${from.name} until your second press in Transfer between databases` });
            return r;
          });
      } catch (e) {
        return json({ error: `The transfer cannot begin now: ${(e as Error).message}` }, 409);
      }
      const job = started.id;
      jobs.set(job, j);
      void started.done
        .then((r) => {
          j.result = r;
          // A move waits for the second press when something arrived whole and identical; else it is done.
          if (j.move && r.identical.length) { j.waiting = true; j.progress = { ...(j.progress ?? { series: r.series.length, seriesDone: r.series.length }), phase: "ready" }; }
          else j.progress = { ...(j.progress ?? { series: r.series.length, seriesDone: r.series.length }), phase: "done" };
        }, (e) => { j.error = (e as Error).message; });
      return json({ ok: true, job });
    }
    const j = jobs.get(parts[0]);
    if (!j || parts.length !== 2) return json({ error: "Albula does not know this transfer." }, 404);
    if (!j.waiting || !j.result) return json({ error: "This transfer does not wait for a second press." }, 409);
    if (parts[1] === "remove") {
      // Not while the first database is checked, cleaned up or its folder changed (critic 2026-11-16, second round,
      // finding 5: the second press removed series asking nothing). This move's own waiting is not counted.
      j.waiting = false;
      const b = whyBusy(j.from, { aloneOnly: true });
      if (b) {
        j.waiting = true;
        return json({ error: `The moved series cannot be taken out of ${j.from.name} now: ${b}. Try again when that is done.` }, 409);
      }
      let removal: Promise<RemoveResult>;
      try {
        // Said the same of either database (critic 2026-11-17, jobs, finding 5: said of the second, it named the wrong one).
        removal = databaseJob({ what: `Taking the moved scans out of ${j.from.name}`, busy: `the scans moved from ${j.from.name} to ${j.to.name} are being taken out of ${j.from.name}`, folders: [j.from.folder, j.to.folder], alone: true },
          () => removeTransferred(j.from, j.to, j.result!, { trash: where.trash ?? macTrash })).done;
      } catch (e) {
        j.waiting = true;
        return json({ error: `The moved series cannot be taken out of ${j.from.name} now: ${(e as Error).message}` }, 409);
      }
      j.progress = { phase: "removing", series: j.result.identical.length, seriesDone: 0 }; // only once it has begun (finding 5)
      void removal
        .then((r) => { j.result!.removed = r; j.progress = { phase: "done", series: r.series, seriesDone: r.series }; }, (e) => { j.error = (e as Error).message; });
      return json({ ok: true });
    }
    if (parts[1] === "keep") {
      j.waiting = false;
      j.kept = true;
      recordKept(j.from, j.to, j.result);
      return json({ ok: true });
    }
    return json({ error: "Not here." }, 404);
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 409);
  }
}
