// AN AI SEGMENTATION RUN, ON THE SERVER (piece 3a, 2026-11-22; SCORES-PLAN.md "Piece 3a, the run on the server"; Ron,
// 21:07: "For all of task 3: v1 was fine. The primary objective is full adaptation to the new core architecture"): version
// 1's run (render/demos/ai-seg-panel.ts, logic/haversack.ts at the branch v1) on version 2's core. A scan's working copy
// sent to haversack as NRRD (the Format repository), the network's labels (its exact voxels, Ron, 15:02), fetched into the
// core's temporary place (its scores, asked 2026-11-22 to 11-27, are no longer: SCORES-PLAN.md, "Taken out");
// one of the core's jobs, with Stop at every step; one run after another. Version 1 sent the scan from the page; here the
// server sends it from the working copy, so a 300 MB CT never crosses into the page and back.
//
// HELD TO TIME (critic 2026-11-22, qa/2026-11-22-ai-run-server.md, findings 1-3, 8, 11): every request to haversack has a
// limit; Stop is watched apart from the requests and aborts the one under way; haversack's password is read again at every
// request (a haversack started again makes a new one); a short loss of connection is waited out, a long one said; no change
// for 10 minutes is said (version 1's STALL_MS), the run going on.

import { type Looked, lookedWords, looksInItsRegion } from "../shared/lymph-node-regions.ts";
import { filesMissing } from "../shared/model-files.ts";
import { scratchTop } from "../../core/server/temporary.ts";
import { jobOf, type Running, startJob } from "../../core/server/jobs.ts";
import { HAVERSACK_API, haversackPassword, haversackPort } from "./haversack.ts";
import type { Ask } from "./asks.ts";
import { type RunRecord, regionOf, runRecordOf } from "./run-record.ts";

/** What the page asks for: the scan (its database, series and volume, and its name for the job's line), the network, and
 *  the Field of view (version 1's: the whole scan, or the body and 20 mm or 5 mm around it, where the network takes it). */
export interface RunAsked { database: string; series: string; volume: number; network: string; scanName?: string; envelopeMm?: 5 | 20 }

/** A run as the page reads it: where it stands, and once done, what came back. */
export interface RunFacts {
  run: string; job: string; network: string; database: string; series: string; volume: number; scanName: string;
  state: "waiting" | "running" | "done" | "failed" | "stopped";
  /** When it was asked for (ms since 1970): the panel's time, also on a page loaded again (piece 3c's critic, finding 2). */
  started: number;
  /** Said in words: why it failed. */
  why?: string;
  /** What kind of failure (a background job's outcome; the panel says the words alone). */
  kind?: FailureKind;
  /** What to know, in words (computed before). */
  notes: string[];
  /** A lymph node network's: where it looked. */
  looked?: Looked;
  /** Once done: the labels' file (in the core's temporary place). */
  labels?: string;
  /** haversack had the result already (version 1's "Already computed on this volume"). */
  cached?: boolean;
  /** What ran, as a saved segmentation keeps it (version 1's run record, without folders or computer names: run-record.ts);
   *  haversack's own account, which names folders of this computer, is not kept (piece 4c-1). */
  record?: RunRecord;
}

const runs = new Map<string, RunFacts>();
// Each run's place in it ends when it AND those before it have ended: one stopped while waiting lets none through early.
let queue: Promise<unknown> = Promise.resolve();

/** Where this Albula's results go: a folder of its own, named after its process (critic 2026-11-22,
 *  qa/2026-11-22-ai-result-opened.md, finding 1: one folder for every Albula on the Mac, emptied by any that started or
 *  quit, and by a test). */
export function resultsFolder(): string { return `${scratchTop()}/ai-segmentations/${Deno.pid}`; }

/** Removes this Albula's results (at its end), and those of an Albula no longer running (at a start). */
export function removeResults(): void {
  const top = `${scratchTop()}/ai-segmentations`;
  let entries: Deno.DirEntry[] = [];
  try { entries = [...Deno.readDirSync(top)]; } catch { return; }
  for (const e of entries) {
    const pid = Number(e.name);
    let alive = false;
    // Alive unless the system says there is no such process (a refusal to signal it is not "gone").
    if (Number.isInteger(pid) && pid > 0 && pid !== Deno.pid) { try { Deno.kill(pid, "SIGCONT"); alive = true; } catch (e) { alive = !(e instanceof Deno.errors.NotFound) && !/ESRCH|No such process/i.test(String((e as Error).message)); } }
    if (!alive) { try { Deno.removeSync(`${top}/${e.name}`, { recursive: true }); } catch { /* left */ } }
  }
}

/** One run, as it is now. */
export function runOf(run: string): RunFacts | undefined { const r = runs.get(run); return r ? { ...r, notes: [...r.notes] } : undefined; }

/** A run as the page gets it: without the file's path, which names a folder of this computer (the page reads a result
 *  through the module's address, by run; the 4c-1 critic, finding 6). */
export function forPage<T extends RunFacts>(r: T): Omit<T, "labels"> {
  const { labels: _l, ...rest } = r;
  return rest;
}

/** The runs of this session, newest last, each with its job's line and count while it runs (the panel's bar, piece 3c). */
export function listRuns(): (RunFacts & { line?: string; done?: number; of?: number })[] {
  return [...runs.values()].map((r) => {
    const j = r.job ? jobOf(r.job) : undefined;
    return { ...r, notes: [...r.notes], ...(j ? { line: j.line, done: j.done, of: j.of } : {}) };
  });
}

const NAME = /^[A-Za-z0-9._:-]+$/;
/** A series: a DICOM UID, or a volume file's id ("file-<uuid>"; finding 4). */
const SERIES = /^[A-Za-z0-9._-]+$/;

/** Starts a run (it waits for the one before). Refused in words when what was asked is not a run. */
export function startRun(asked: unknown, ask: Ask): { ok: true; run: RunFacts } | { ok: false; why: string } {
  const a = asked as Partial<RunAsked> | null;
  if (!a || typeof a.database !== "string" || typeof a.series !== "string" || !SERIES.test(a.series) ||
    !Number.isInteger(a.volume) || (a.volume as number) < 0 || typeof a.network !== "string" || !NAME.test(a.network) ||
    (a.envelopeMm !== undefined && a.envelopeMm !== 5 && a.envelopeMm !== 20)) {
    return { ok: false, why: "That is not a scan and a network to run." };
  }
  const r: RunFacts = {
    run: crypto.randomUUID(), job: "", network: a.network, database: a.database, series: a.series, volume: a.volume as number,
    scanName: typeof a.scanName === "string" ? a.scanName.replace(/[\u0000-\u001f]/g, " ").slice(0, 120) : "the scan", state: "waiting", notes: [],
    started: Date.now(),
  };
  runs.set(r.run, r);
  const job = startJob({ owner: "the AI segmentations module", what: `AI segmentation: ${r.network} on ${r.scanName}`, canStop: true,
    stoppedIf: () => r.state === "stopped" }, async (j) => {
    // STOP, WATCHED APART FROM THE WORK (finding 11): it aborts whatever request is under way, and a run still waiting
    // ends at once.
    const stop = new AbortController();
    const watch = setInterval(() => { if (j.stopAsked) stop.abort(); }, 250);
    try {
      j.say({ line: "Waiting for the run before it" });
      const before = queue;
      const mine = (async () => {
        await Promise.race([before, new Promise((ok) => stop.signal.addEventListener("abort", ok))]);
        return await work(r, a.envelopeMm, ask, j, stop.signal);
      })();
      queue = Promise.allSettled([before, mine]);
      return await mine;
    } finally {
      clearInterval(watch);
    }
  });
  r.job = job.id;
  job.done.catch(() => {});
  return { ok: true, run: r };
}

/** WHAT A BACKGROUND JOB RUNS (AI-AT-IMPORT-PLAN.md step 4; the plan's critic, findings 6, 11, 16, 17): the scan, the
 *  network, its name for the lines, and the Field of view the panel would send. */
export interface JobRunAsked { database: string; series: string; volume: number; network: string; scanName: string; envelopeMm?: 5 | 20 }

/** How a background job's run ended: done, with its labels' file and what ran; stopped; or one of the failures, by kind, in
 *  words. */
export type JobRunEnded =
  | { state: "done"; labels: string; record?: RunRecord; cached: boolean; notes: string[] }
  | { state: "stopped" }
  | { state: "failed"; kind: FailureKind; why: string };

/**
 * A RUN FOR A BACKGROUND JOB (the import job, step 6): the panel's run (`work`), in the same queue, one after another, so a
 * run the person starts in the panel goes ahead of the job's next one; but a step of the asker's own job (`j`: its lines,
 * its Stop through `stop`), not a job of its own; never listed among the panel's runs (`listRuns`), so the panel never
 * follows, opens or tells of it; and never getting model files (`neverDownload`: "cannot be made here"). Its labels' file
 * is in this Albula's results folder; the asker removes it when done with it.
 */
export async function runForJob(asked: JobRunAsked, ask: Ask, j: Running, stop: AbortSignal): Promise<JobRunEnded> {
  if (typeof asked.database !== "string" || !SERIES.test(asked.series) || !Number.isInteger(asked.volume) || asked.volume < 0 || !NAME.test(asked.network) ||
    (asked.envelopeMm !== undefined && asked.envelopeMm !== 5 && asked.envelopeMm !== 20)) {
    return { state: "failed", kind: "failed", why: "That is not a scan and a network to run." };
  }
  const r: RunFacts = {
    run: crypto.randomUUID(), job: j.id, network: asked.network, database: asked.database, series: asked.series, volume: asked.volume,
    scanName: asked.scanName.replace(/[\u0000-\u001f]/g, " ").slice(0, 120), state: "waiting", notes: [], started: Date.now(),
  };
  const before = queue;
  const mine = (async () => {
    await Promise.race([before, new Promise((ok) => stop.addEventListener("abort", ok))]);
    return await work(r, asked.envelopeMm, ask, j, stop, { neverDownload: true, giveUpStalled: true });
  })();
  queue = Promise.allSettled([before, mine]);
  try {
    await mine;
  } catch {
    // Said in `r` (work's catch).
  }
  if (r.state === "done" && r.labels) return { state: "done", labels: r.labels, ...(r.record ? { record: r.record } : {}), cached: !!r.cached, notes: [...r.notes] };
  if (r.state === "stopped" || (r.state !== "failed" && stop.aborted)) return { state: "stopped" };
  return { state: "failed", kind: r.kind ?? "waiting", why: r.why ?? "The run did not end." };
}

/** DOES THE SEGMENTATION SERVER ANSWER NOW (the import job asks before a batch, so no job is started while it does not):
 *  haversack's health on its port, within 3 s; never on Albula's own port (`ownPort`: a haversack looked for there is
 *  Albula itself). */
export async function segmentationServerAnswers(ownPort?: number): Promise<boolean> {
  const port = haversackPort();
  if (port === ownPort) return false;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/${HAVERSACK_API}/health`, { signal: AbortSignal.timeout(3000) });
    return (await r.json().catch(() => ({})) as { name?: unknown }).name === "haversack";
  } catch {
    return false;
  }
}

/** haversack's address and its password as it is now (read at every request: finding 2). */
async function haversack(): Promise<{ base: string; headers: () => Promise<Record<string, string>> }> {
  const port = haversackPort();
  const base = `http://127.0.0.1:${port}/${HAVERSACK_API}/`;
  const headers = async () => {
    const pw = await haversackPassword(port);
    if (!pw.token) throw new Words("The segmentation server is running, but its password was not found. Quit Albula and start it again.", "waiting");
    return { authorization: `Bearer ${pw.token}` };
  };
  return { base, headers };
}

/** WHAT KIND OF FAILURE, for a background job (AI-AT-IMPORT-PLAN.md "Outcomes", step 4): `waiting`, tried again at the job's
 *  next look (the segmentation server not running, not answering or busy; the database or the working copy not there now);
 *  `cannot`, cannot be made on this computer (the network not offered, its model files not here); `failed`, the network
 *  ran and failed on this scan, or its result could not be had. The panel says the words alone. */
export type FailureKind = "waiting" | "cannot" | "failed";

/** A failure said to the resident as it is (plain words), with its kind; anything else is said plainly, its own words in
 *  the log. */
class Words extends Error {
  constructor(message: string, readonly kind: FailureKind = "failed") { super(message); }
}
const STOPPED = new Words("stopped");

/** A request to haversack, within `ms` and Stop. */
async function ask1(url: string, init: RequestInit, ms: number, stop: AbortSignal): Promise<Response> {
  return await fetch(url, { ...init, signal: AbortSignal.any([AbortSignal.timeout(ms), stop]) });
}

/** The options a network takes, from its record (version 1's acceptedParameters: an engine refuses any it does not list). */
/** How often a run asks haversack how its job goes: once a second; a test asks more often, so its stand-in's few polls
 *  do not cost a second each (the review of 2026-11-28, tests, finding 8: 15 s of waiting). */
let POLL_MS = 1000;
export function pollForTest(ms: number, stallMs?: number): void { POLL_MS = ms; if (stallMs !== undefined) STALL_MS = stallMs; }

async function optionsFor(hv: Awaited<ReturnType<typeof haversack>>, network: string, envelopeMm: number | undefined, stop: AbortSignal): Promise<{ options: Record<string, unknown>; missingWeights: boolean }> {
  const rec = await ask1(`${hv.base}tasks/${encodeURIComponent(network)}`, { headers: await hv.headers() }, 30_000, stop).then((x) => x.ok ? x.json() : undefined) as { parameters?: Record<string, { properties?: Record<string, unknown> }>; weights_installed?: { installed?: boolean }[] } | undefined;
  if (!rec) throw new Words(`The segmentation server does not offer the network ${network}.`, "cannot");
  const missingWeights = filesMissing(rec);
  const takes = new Set(Object.values(rec.parameters ?? {}).flatMap((p) => Object.keys(p?.properties ?? {})));
  return { missingWeights, options: {
    // SMOOTH RESULTS, AS VERSION 1 MADE THEM (Ron, 2026-11-27, about 20:20: "v2 is piling nearest neighbor and smoothing
    // artefacts. I like the v1 version better, both conceptually and by looks"; "yes. go back to v1"; "Smooth always, no
    // row"): the server blends the network's scores from its grid onto the scan's and takes the winner at each voxel
    // ("linear": sub-voxel boundaries), instead of copying each of the network's voxels into a block ("nearest", 2026-11-22
    // to 11-27). Only where it takes the option (FastSurfer refuses it).
    ...(takes.has("interp") ? { interp: "linear" } : {}),
    ...(envelopeMm !== undefined && takes.has("envelope_mm") ? { envelope_mm: envelopeMm } : {}),
  } };
}

type HvJob = { state: string; cached?: boolean; error?: string; input?: string; inputs?: string[]; provenance?: Record<string, unknown>; timings?: Record<string, number>; stage?: string; fraction?: number };

/** Phase timings as haversack gives them: names and numbers only. */
function timingsOf(t: unknown): Record<string, number> | undefined {
  if (!t || typeof t !== "object" || Array.isArray(t)) return undefined;
  const out = Object.fromEntries(Object.entries(t as Record<string, unknown>).filter(([, n]) => typeof n === "number" && Number.isFinite(n))) as Record<string, number>;
  return Object.keys(out).length ? out : undefined;
}

/** haversack's stage in the resident's words (finding 9). */
function stageWords(stage: string | undefined, state: string): string {
  const s = (stage ?? state).toLowerCase();
  if (/queue|pending|wait/.test(s)) return "waiting for the segmentation server";
  if (/fetch|load|read|prepare|preprocess|resample|crop/.test(s)) return "reading the scan";
  if (/predict|infer|run|segment/.test(s)) return "running the network";
  if (/post|write|save|restore|export/.test(s)) return "writing the result";
  return "working";
}

const DONE = new Set(["done", "succeeded", "success", "completed"]), FAILED = new Set(["failed", "error"]), CANCELLED = new Set(["cancelled", "canceled"]);
const LOST_MS = 30_000;
let STALL_MS = 10 * 60_000;

/** Follows one of haversack's jobs to its end, saying its stage and how far; Stop deletes it; a short loss of connection is
 *  waited out (30 s), a job haversack no longer knows is said (finding 2). */
async function follow(hv: Awaited<ReturnType<typeof haversack>>, id: string, what: string, j: Running, stop: AbortSignal, giveUpStalled = false): Promise<HvJob> {
  let lostSince: number | undefined, last = "", lastChange = Date.now();
  for (;;) {
    if (stop.aborted) {
      await fetch(`${hv.base}jobs/${encodeURIComponent(id)}`, { method: "DELETE", headers: await hv.headers().catch(() => ({})), signal: AbortSignal.timeout(10_000) }).then((x) => x.body?.cancel()).catch(() => {});
      throw STOPPED;
    }
    let v: Record<string, unknown> | undefined;
    try {
      const x = await ask1(`${hv.base}jobs/${encodeURIComponent(id)}`, { headers: await hv.headers() }, 15_000, stop);
      if (x.status === 404) throw new Words("The segmentation server no longer knows this run (it was started again). Run it again.", "waiting");
      if (x.ok) v = await x.json();
      else await x.body?.cancel();
    } catch (e) {
      if (e instanceof Words || stop.aborted) { if (stop.aborted) continue; throw e; }
    }
    if (!v) {
      lostSince ??= Date.now();
      if (Date.now() - lostSince > LOST_MS) throw new Words("The segmentation server stopped answering. Quit Albula and start it again, then run again.", "waiting");
      await new Promise((ok) => setTimeout(ok, POLL_MS));
      continue;
    }
    lostSince = undefined;
    const p = v.progress && typeof v.progress === "object" ? v.progress as Record<string, unknown> : {};
    const ident = Array.isArray(v.input_identity) ? v.input_identity[0] : undefined;
    const s: HvJob = {
      state: String(v.state ?? v.status ?? "").toLowerCase(), cached: v.cached === true,
      error: typeof v.error === "string" ? v.error : typeof (v.error as { message?: unknown })?.message === "string" ? (v.error as { message: string }).message : undefined,
      input: typeof ident === "string" ? ident : undefined,
      // Every digest and the phases' times, for the run's record (version 1's logic/haversack.ts at the branch v1, :304-306).
      inputs: Array.isArray(v.input_identity) ? v.input_identity.filter((x): x is string => typeof x === "string") : undefined,
      provenance: (v.result as { provenance?: Record<string, unknown> } | undefined)?.provenance,
      timings: timingsOf((v.result as { timings?: unknown } | undefined)?.timings),
      stage: typeof p.stage === "string" ? p.stage : undefined, fraction: typeof p.fraction === "number" ? p.fraction : undefined,
    };
    if (DONE.has(s.state) || FAILED.has(s.state) || CANCELLED.has(s.state)) return s;
    const now = `${s.state}|${s.stage}|${s.fraction}`;
    if (now !== last) { last = now; lastChange = Date.now(); }
    const stalled = Date.now() - lastChange > STALL_MS;
    // A BACKGROUND JOB'S RUN GIVES UP (the critic of the import job's steps 4-7, finding 8): nobody reads its line, so a run
    // with no change for 10 minutes is deleted at haversack and waits, instead of holding its claim and queue for ever.
    if (stalled && giveUpStalled) {
      await fetch(`${hv.base}jobs/${encodeURIComponent(id)}`, { method: "DELETE", headers: await hv.headers().catch(() => ({})), signal: AbortSignal.timeout(10_000) }).then((x) => x.body?.cancel()).catch(() => {});
      throw new Words("The segmentation server made no progress for 10 minutes.", "waiting");
    }
    // The count is this pass's alone (finding 16).
    j.say({ line: stalled ? `${what}: no change for 10 minutes; the segmentation server may be stuck. Stop, then run again.` : `${what}: ${stageWords(s.stage, s.state)}`,
      done: s.fraction !== undefined ? Math.round(s.fraction * 100) : 0, of: 100 });
    await new Promise((ok) => setTimeout(ok, POLL_MS));
  }
}

/** A multipart form whose file part is a stream (the scan is never held whole), and its length when the scan's is known
 *  (finding 14). */
function form(fields: Record<string, string>, file: ReadableStream<Uint8Array>, fileLength?: number): { body: ReadableStream<Uint8Array>; type: string; length?: number } {
  const boundary = `albula-${crypto.randomUUID()}`;
  const enc = new TextEncoder();
  const head = enc.encode(Object.entries(fields).map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join("") +
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="input.nrrd"\r\nContent-Type: application/octet-stream\r\n\r\n`);
  const tail = enc.encode(`\r\n--${boundary}--\r\n`);
  async function* all() { yield head; for await (const c of file) yield c; yield tail; }
  return { body: ReadableStream.from(all()), type: `multipart/form-data; boundary=${boundary}`, ...(fileLength !== undefined ? { length: head.length + fileLength + tail.length } : {}) };
}

/** Fetches a finished job's result into `file`. */
async function fetchResult(hv: Awaited<ReturnType<typeof haversack>>, id: string, file: string, stop: AbortSignal): Promise<void> {
  const r = await ask1(`${hv.base}jobs/${encodeURIComponent(id)}/result`, { headers: await hv.headers() }, 600_000, stop);
  if (!r.ok || !r.body) { await r.body?.cancel(); throw new Words("The segmentation server did not hand back its result. Run it again.", "waiting"); }
  await Deno.writeFile(file, r.body, { mode: 0o600 });
}

/** haversack's refusal, its own words for the log. */
async function refusal(x: Response): Promise<{ code?: string; text: string }> {
  const b = await x.json().catch(() => ({})) as { detail?: unknown };
  const d = b.detail as { code?: unknown; message?: unknown } | string | undefined;
  return typeof d === "string" ? { text: d } : { code: typeof d?.code === "string" ? d.code : undefined, text: typeof d?.message === "string" ? d.message : JSON.stringify(b) };
}

async function work(r: RunFacts, envelopeMm: number | undefined, ask: Ask, j: Running, stop: AbortSignal, o: { neverDownload?: boolean; giveUpStalled?: boolean } = {}): Promise<RunFacts> {
  if (stop.aborted) { r.state = "stopped"; return r; }
  r.state = "running";
  let labelsDone = false;
  try {
    j.say({ line: "Checking the segmentation server" });
    const hv = await haversack();
    // Never the scan or the password to whatever answers on the port (the plan's critic, finding 13).
    const health = await ask1(`${hv.base}health`, {}, 10_000, stop).then((x) => x.json()).catch(() => undefined) as { name?: unknown; version?: unknown } | undefined;
    if (stop.aborted) throw STOPPED;
    if (health?.name !== "haversack") throw new Words("The segmentation server is not running. Quit Albula and start it again.", "waiting");
    const { options, missingWeights } = await optionsFor(hv, r.network, envelopeMm, stop);
    // NEVER A DOWNLOAD FOR A BACKGROUND JOB (AI-AT-IMPORT-PLAN.md, critic 16): getting model files is the person's choice,
    // asked where they look; the job says the files are not here.
    if (missingWeights && o.neverDownload) throw new Words("The network's model files are not on this computer.", "cannot");
    // THE MODEL FILES FIRST, IN THE SAME RUN (piece 3c; Ron, 22:09, the simpler panel: no separate button): a network used
    // here for the first time gets them from its project once (haversack's prepare, version 1's "Download the model files").
    if (missingWeights) {
      j.say({ line: "Getting the model files (first time only)", done: 0, of: 100 });
      // Not cut short by Stop (piece 3c's critic, finding 9): a Stop while this is out would leave haversack's download with
      // no id to delete; its answer is waited for, and the follow below, seeing Stop, deletes the job at once.
      const p = await ask1(`${hv.base}tasks/${encodeURIComponent(r.network)}/prepare`, { method: "POST", headers: await hv.headers() }, 60_000, new AbortController().signal);
      const pj = await p.json().catch(() => ({})) as { id?: unknown };
      if (!p.ok || !pj.id) throw new Words("The network's model files could not be got. Check the internet, then run again.", "cannot");
      const got = await follow(hv, String(pj.id), "Model files (first time only)", j, stop);
      if (!DONE.has(got.state)) {
        console.error(`AI segmentation ${r.network}: model files ${got.state}: ${got.error ?? ""}`);
        // A NETWORK TOTALSEGMENTATOR GIVES ONLY TO ITS LICENSE HOLDERS (haversack's LICENSE_GATED: the chambers in high
        // resolution, the coronary arteries, ...), not on this computer: said as that, not as the internet (seen 2026-11-27,
        // Ron: "could not download the model", for ts.v2:coronary_arteries).
        if (/licensed backend|totalseg_set_license/i.test(String(got.error ?? ""))) {
          throw new Words("Its model files are given only to holders of a TotalSegmentator license (totalsegmentator.com), and they are not on this computer. Whoever looks after this computer can put them here with the license; then run again.", "cannot");
        }
        throw new Words("The network's model files could not be got. Check the internet, then run again.", "cannot");
      }
    }
    // THE SCAN, from its working copy (held in use while it is read).
    const folder = await ask("find a database's folder by its name", 1)(r.database);
    if (!folder) throw new Words("Its database is not on the list.", "waiting");
    const copy = await ask("find a series' working copy", 1)(folder, r.series);
    if (!copy) throw new Words("Its working copy was not found. Open the scan again, then run again.", "waiting");
    const release = ask("hold a database in use", 1)(folder, "an AI segmentation reads a scan of it");
    let labelsJob: string;
    try {
      const nrrd = await ask("write a scan's working copy as an NRRD file", 1)(copy, r.volume);
      // A copy that cannot be read just now (being made again) is tried again; one an NRRD file cannot hold never will be.
      if (!nrrd.ok) throw new Words(nrrd.why, /could not be read/i.test(nrrd.why) ? "waiting" : "failed");
      j.say({ line: "Sending the scan" });
      const f = form({ task: r.network, options: JSON.stringify(options), deliverables: "[]" }, nrrd.stream, nrrd.length);
      // The upload within Stop and an hour (a stalled server ends it: finding 1); the database let go in any case.
      const sent = await ask1(`${hv.base}jobs`, { method: "POST", headers: { ...await hv.headers(), "content-type": f.type, ...(f.length !== undefined ? { "content-length": String(f.length) } : {}) }, body: f.body, duplex: "half" } as RequestInit, 3_600_000, stop);
      if (!sent.ok) {
        const why = await refusal(sent);
        console.error(`AI segmentation ${r.network}: haversack refused the run (${sent.status}): ${why.text}`);
        throw sent.status === 429 ? new Words("The segmentation server is busy. Run it again in a while.", "waiting") : new Words("The segmentation server refused the run. Its own words are in Albula's log.");
      }
      const said = await sent.json().catch(() => ({})) as { id?: unknown; job_id?: unknown };
      labelsJob = String(said.id ?? said.job_id ?? "");
      if (!labelsJob) throw new Words("The segmentation server took the run but did not say where to follow it. Run it again.", "waiting");
    } finally {
      release();
    }
    const labels = await follow(hv, labelsJob, "Labels", j, stop, !!o.giveUpStalled);
    if (!DONE.has(labels.state)) {
      console.error(`AI segmentation ${r.network}: labels ${labels.state}: ${labels.error ?? ""}`);
      throw CANCELLED.has(labels.state) ? new Words("The segmentation server cancelled the run.", "waiting") : new Words("The network did not finish. Its own words are in Albula's log.");
    }
    r.cached = labels.cached;
    if (labels.cached) r.notes.push("Already computed on this scan: the segmentation server had the result.");
    // A LYMPH NODE NETWORK LOOKS ONLY WHERE ITS NODES ARE (lymph_node_regions.py; Ron, 2026-12-22: "region limit: yes"): said
    // with every result, an empty one too (page/open-result.ts), since nothing outside is marked.
    // A server that says nothing of it (not started by Albula, or its start file refused) looked at the whole body.
    const region = regionOf(labels.provenance, envelopeMm === 20 && looksInItsRegion(r.network), labels.cached);
    if (region) {
      r.looked = lookedWords(region.limited, region.limited ? "" : region.why);
      r.notes.push(r.looked.words);
    }
    // haversack's version from its health answer where its account has none (FastSurfer's; the 4c-1 critic, finding 2).
    r.record = runRecordOf(r.network, labels.provenance, { id: labelsJob, cached: labels.cached, inputs: labels.inputs, timings: labels.timings, region, haversack: typeof health.version === "string" ? health.version : undefined });
    const dir = `${resultsFolder()}/${r.run}`;
    await Deno.mkdir(dir, { recursive: true, mode: 0o700 });
    await fetchResult(hv, labelsJob, `${dir}/labels.seg.nrrd`, stop);
    r.labels = `${dir}/labels.seg.nrrd`;
    labelsDone = true;
    // NO SCORES (2026-11-22 to 11-27 a run also asked for the network's scores, its ranked store; Ron, 11-27 evening, "go
    // back to v1", and 11-28, "decision A": the path taken out, SCORES-PLAN.md, "Taken out"). The result is made smooth by
    // the server itself (`interp: linear` above), as version 1's was.
    r.state = "done";
    j.say({ line: "Done", done: 100, of: 100 });
    return r;
  } catch (e) {
    // STOPPED: a stop after the labels were fetched keeps them (finding 12).
    if (e === STOPPED || (stop.aborted && !(e instanceof Words && e !== STOPPED))) {
      if (labelsDone) { r.state = "done"; return r; }
      r.state = "stopped";
      return r;
    }
    r.state = "failed";
    if (e instanceof Words) { r.why = e.message; r.kind = e.kind; }
    else {
      console.error(`AI segmentation ${r.network}: ${(e as Error).message}`);
      r.why = "The segmentation server could not be reached. Quit Albula and start it again, then run again.";
      r.kind = "waiting";
    }
    throw new Error(r.why);
  }
}
