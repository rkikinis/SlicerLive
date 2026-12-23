import { localStamp } from "../local-time.ts";
// THE ONE LIST OF JOBS, the server's core (Albula version 2; Ron, 2026-11-17 morning, v2 DECISIONS, "One job service in
// the core for all long background work": "A, your recommendation"; v2 JOBS.md). Runs in Deno, never in the page.
// Nothing medical here: a module starts a job with the work to run and the words that say what it is; the core keeps the
// list, how far each job has come, and how it ended.
//
// Before, five kinds of long work each kept their own account (Transfer its list of jobs, Manage its checks, the
// background work and the daily copies none, the working copies' queue its own, adding scans none), and the one shared
// thing was the answer to "is this database busy". Now each is a job here, and that answer reads this list
// (database/server/busy.ts).
//
// The place on screen (Ron's idea: a distinctive icon that changes color while work runs, a click for more) reads
// `GET /api/jobs`; it comes as a mockup first.

/** How far a job has come: a count of a total, and its latest line in words. */
export interface JobProgress { done?: number; of?: number; line?: string }

/** A job as any reader sees it. */
export interface JobFacts {
  id: string;
  /** The module that runs it ("the database module"). */
  owner: string;
  /** What it is, in plain words for the resident ("Adding scans to Pilot cases"). */
  what: string;
  /** The folders it works in (a database's), by their real paths; empty for none. */
  uses: string[];
  /** It needs its folders to itself (a check, a clean-up): other such work waits for it. */
  alone: boolean;
  /** It can be stopped at the person's word, and whether that was asked. */
  canStop: boolean;
  stopAsked: boolean;
  began: string;
  state: "running" | "done" | "failed" | "stopped";
  done?: number;
  of?: number;
  line?: string;
  ended?: string;
  /** Why it failed, in words. */
  why?: string;
}

/** What the work is handed: where to say its progress, and whether a stop was asked. */
export interface Running {
  readonly id: string;
  /** Says how far it has come; a line is also kept in the job's last lines (at most 200). */
  say(p: JobProgress): void;
  readonly stopAsked: boolean;
}

interface Job extends JobFacts { lines: string[]; result?: unknown }

const jobs = new Map<string, Job>();

/** How long an ended job stays on the list, so a page can read how it ended (as Manage's checks did): an hour. */
const KEPT_MS = 3600_000;

function forgetOld(): void {
  const now = Date.now();
  for (const [id, j] of jobs) if (j.ended && now - Date.parse(j.ended) > KEPT_MS) jobs.delete(id);
}

/** Starts a job: `work` runs now, with the job handed to it. Returns its id and the work's own promise (which fails as the
 *  work fails). The job ends as "failed" with the error's words when it throws; as "stopped" when a stop was asked and
 *  the work says it stopped (`stoppedIf`, given what it gave back: critic 2026-11-17, qa/2026-11-17-jobs.md finding 3, a
 *  stop that came too late read "stopped" though all was done); "done" otherwise. */
export function startJob<R>(o: { owner: string; what: string; uses?: string[]; alone?: boolean; canStop?: boolean; stoppedIf?: (result: R) => boolean }, work: (job: Running) => Promise<R>): { id: string; done: Promise<R> } {
  forgetOld();
  const id = crypto.randomUUID();
  const j: Job = { id, owner: o.owner, what: o.what, uses: [...(o.uses ?? [])], alone: !!o.alone, canStop: !!o.canStop, stopAsked: false, began: localStamp(), state: "running", lines: [] };
  jobs.set(id, j);
  const running: Running = {
    id,
    say(p) {
      if (j.state !== "running") return;
      if (p.done !== undefined) j.done = p.done;
      if (p.of !== undefined) j.of = p.of;
      if (p.line !== undefined) {
        j.line = p.line;
        j.lines.push(p.line);
        if (j.lines.length > 200) j.lines.shift();
      }
    },
    get stopAsked() { return j.stopAsked; },
  };
  const done = (async () => await work(running))();
  done.then((r) => {
    j.result = r;
    j.state = j.stopAsked && (o.stoppedIf ? o.stoppedIf(r) : true) ? "stopped" : "done";
    j.ended = localStamp();
  }, (e) => {
    j.state = "failed";
    j.why = (e as Error)?.message ?? String(e);
    j.ended = localStamp();
  });
  return { id, done };
}

const facts = (j: Job): JobFacts => {
  const { lines: _l, result: _r, ...f } = j;
  return { ...f, uses: [...f.uses] };
};

/** Every job on the list, oldest first: those running and those ended within the hour. */
export function listJobs(): JobFacts[] {
  forgetOld();
  return [...jobs.values()].map(facts);
}

/** The jobs running now. */
export function runningJobs(): JobFacts[] {
  return [...jobs.values()].filter((j) => j.state === "running").map(facts);
}

/** One job with its last lines and, once ended, what its work gave back; or nothing. */
export function jobOf(id: string): (JobFacts & { lines: string[]; result?: unknown }) | undefined {
  const j = jobs.get(id);
  return j ? { ...facts(j), lines: [...j.lines], result: j.result } : undefined;
}

/** Asks a job to stop: it stops at its next safe point (the work reads `stopAsked`). */
export function askStop(id: string): "asked" | "it cannot be stopped" | "it has ended" | "no such job" {
  const j = jobs.get(id);
  if (!j) return "no such job";
  if (j.state !== "running") return "it has ended";
  if (!j.canStop) return "it cannot be stopped";
  j.stopAsked = true;
  return "asked";
}

/** For the tests: forget every job, as a new start of the server does. */
export function forgetAllJobs(): void {
  jobs.clear();
}

/** The core's addresses for the list (claimed in the table of addresses by server.ts):
 *    GET  /api/jobs              every job on the list
 *    POST /api/jobs/<id>/stop    a stop asked (only from Albula's own page with its key: the core's door) */
export function jobsAnswer(req: Request, _url: URL, rest: string[]): Promise<Response> {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });
  const parts = rest.filter((p) => p !== "");
  if (req.method === "GET" && parts.length === 0) return Promise.resolve(json({ jobs: listJobs() }));
  if (req.method === "POST" && parts.length === 2 && parts[1] === "stop") {
    const r = askStop(parts[0]);
    return Promise.resolve(r === "asked" ? json({ ok: true }) : json({ ok: false, why: `It was not stopped: ${r}.` }, r === "no such job" ? 404 : 409));
  }
  return Promise.resolve(json({ error: "Not here." }, 404));
}
