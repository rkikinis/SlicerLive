// THE IMPORT JOB (AI-AT-IMPORT-PLAN.md in version 2's folder, build step 6, 2026-12-17 night; Ron, 2026-12-16: "at import,
// plus the button for older studies"; "Should the first import job run only TotalSegmentator (plus the glands when the head
// is in the scan)? yes"; "run every reconstruction"; the neck "by C1-C3"; one switch for all databases). When CT scans are
// added to a database, TotalSegmentator `total` runs on each new CT acquisition volume in the background, then the gland
// network where `total` found the head; each result is saved under the volume it was made from, as the panel's Save saves
// it. Version 1's FastSurfer job (logic/import-jobs/brain-structures.ts at the branch v1) is the reference.
//
// HOW IT RUNS ("How it runs" in the plan):
//   - Every 30 s it asks the database module, for each database on the list, for the CT series made ready since its last
//     look (service 1). A database where scans are still being added (one of the database module's jobs runs in it), or
//     where a new series is younger than 15 s, is left for the next look, so several imports make one batch (version 1's
//     15 s).
//   - The rule (choose.ts) decides each study's volumes together. What each chosen volume still needs is decided before any
//     job starts, so nothing goes on the list when nothing is to do: `total` unless a result of it is there (any version,
//     version 1's and the panel's way; IDC's own TotalSegmentator 1.5.6 results do not count, Ron 2026-12-17) or this job
//     kept an outcome for it (made, failed, nothing found: a result the person removed is not made again under the same
//     rules); the glands where this job's own `total` is there and found the head, and they are not there or decided.
//   - One job on the jobs list per database batch, "Finding the organs in <n> CT scans", its count and last line; its runs
//     and saves are steps inside it. Stoppable between steps; a stop keeps every saved result and leaves the rest for
//     Albula's next start. The job names no database folder: the run and the save hold the database for their own
//     moments, so the person may rename, switch off or remove it between them, which ends that part, said as such.
//   - Each series is claimed for the job while it is worked on (service 5, renewed every 5 minutes), so a second Albula
//     sharing the database does not do it too. The runs go through the AI module's one queue (run.ts runForJob), so a run
//     the person starts in the panel goes ahead of the job's next one, and a run the panel asks for a volume the job is
//     running waits behind it and then finds haversack's result already made (cached), not run twice.
//   - Outcomes, as version 1's: made (kept with whether the head is in the scan); already there; waiting (the segmentation
//     server not answering or busy, a run with no progress for 10 minutes, memory, the disk, a copy not there now, a
//     claim held elsewhere: not kept; the volume tried again after 5, 15, then 60 minutes, and left for the next start
//     after its fifth wait; the database's look not moved past it); cannot be made here (a network's model files not on
//     this computer: that network is not run again until Albula starts again, named in the log); failed and nothing found
//     (kept in the database with the rules' version, service 4: tried again only when the rules change, or by the button;
//     a missing image of the scan is failed, not waiting).
//   - What it says: counts and states, never a patient's or a scan's name (version 1's rule), in the job's lines and in the
//     log.
//
// Not here: when it is switched on and where its first look starts (the switch and the start's catch-up, step 7); the
// button (step 8).

import { startJob, type Running } from "../../core/server/jobs.ts";
import { momentOf } from "../../core/local-time.ts";
import type { Catalog } from "../../catalog.ts";
import { chooseInStudy, CHOOSING_RULES, type SeriesFacts } from "./choose.ts";
import { type JobRunAsked, type JobRunEnded, runForJob } from "./run.ts";
import type { Ask } from "./asks.ts";

/** The networks: TotalSegmentator's `total`, then the gland network where `total` found the head. */
export const TOTAL = "ts.v2:total";
export const HEAD = "ts.v2:head_glands_cavities";
/** What in `total`'s result says the head is in the scan (Ron, 2026-12-16 night: the neck "by C1-C3"). */
export const HEAD_FOUND = new Set(["skull", "brain", "vertebrae_C1", "vertebrae_C2", "vertebrae_C3"]);
/** The job's name in its claims, and in its outcomes with the network. */
export const JOB = "the import job";
export const outcomeJob = (network: string) => `${JOB}: ${network}`;

type SeriesReady = Extract<Awaited<ReturnType<Catalog["list the series made ready since a time"]["run"]>>, { ok: true }>["studies"][number]["series"][number];
type MadeFrom = Extract<Awaited<ReturnType<Catalog["list what was made from a series"]["run"]>>, { ok: true }>;

/** What the job asks besides the AI module's own (asks.ts): run a network for it (run.ts runForJob; a test gives its
 *  stand-in), and whether the segmentation server answers now (no batch is started while it does not). */
export interface ImportJobOptions {
  ask: Ask;
  /** Where a database's first look starts, by its folder: a time ("since the switch was first on", step 7) or a look. */
  firstLook: (folder: string) => string | Promise<string>;
  run?: (asked: JobRunAsked, ask: Ask, j: Running, stop: AbortSignal) => Promise<JobRunEnded>;
  serverAnswers?: () => Promise<boolean>;
  lookMs?: number;
  /** The first look this long after the start (the server's start: 30 s; a test: at once). */
  startAfterMs?: number;
  settleMs?: number;
  now?: () => number;
  /** Only databases whose folder is inside this one (a test's own place, import-switch.ts). */
  within?: string;
  /** Where the job's own lines go besides the jobs list (Albula's log); counts and states only. */
  log?: (line: string) => void;
}

/** The task without its version: `ts.v2:total` and a later `ts.v3:total` are the same task (the panel's `unversioned`). */
export const unversioned = (task: string) => task.replace(/^([a-z0-9]+)\.v\d+:/i, "$1:");

/** Is a result of this network already on this volume: a segmentation made from the series whose recorded run names the
 *  task (any version), or whose name begins "<task> of" (version 1's and the panel's names). A segmentation whose volume is
 *  not known counts, on every volume of the series: a needless skip costs the button, a second result costs the person. */
export function madeAlready(m: MadeFrom, volume: number, network: string): boolean {
  const task = unversioned(network);
  return m.made.some((x) => {
    if (x.modality !== "SEG" || (x.volume !== undefined && x.volume !== volume)) return false;
    let ran: string | undefined;
    try { const r = x.run ? JSON.parse(x.run) as { task?: unknown } : undefined; ran = typeof r?.task === "string" ? r.task : undefined; } catch { /* not ours */ }
    return (ran !== undefined && unversioned(ran) === task) || unversioned(x.description ?? "").startsWith(`${task} of `);
  });
}

/** A run's wait in the job's words, from the run's own (run.ts): never the panel's "Quit Albula and start it again". */
export function waitReason(why: string): string {
  if (/busy/i.test(why)) return "the segmentation server is busy";
  if (/no progress/i.test(why)) return "the segmentation server made no progress";
  if (/working copy/i.test(why)) return "its working copy is not there now";
  if (/database/i.test(why)) return "its database is not on the list now";
  if (/could not be read/i.test(why)) return "its working copy could not be read just now";
  return "the segmentation server does not answer";
}

/** A series as the rule takes it (choose.ts), from what the database module says of it. */
export function factsOf(s: SeriesReady): SeriesFacts {
  return {
    modality: s.modality, uid: s.uid, madeFrom: s.madeFrom.map((m) => m.parent),
    ...(s.frameOfReference ? { frameOfReference: s.frameOfReference } : {}),
    ...(s.firstFile.ImageType ? { imageType: s.firstFile.ImageType } : {}), ...(s.firstFile.SOPClassUID ? { sopClass: s.firstFile.SOPClassUID } : {}),
    volumes: s.volumes.map((v) => ({
      dims: v.dims, ijkToRAS: v.ijkToRAS, ...(v.kind ? { kind: v.kind } : {}),
      ...(v.timing && (v.timing.bpm !== undefined || v.timing.delayMs !== undefined) ? { heart: true } : {}),
      ...(v.tags.ImageType ? { imageType: v.tags.ImageType } : {}), ...(v.tags.SOPClassUID ? { sopClass: v.tags.SOPClassUID } : {}),
    })),
  };
}

/** The scan's short label, as the panel names a result ("<network> of CT CTPA (40% ASIR)", a volume's label after a dot
 *  when the series holds several): the modality and the series' description (scenes/page/open-scans.ts seriesName without
 *  the patient and the day; panel.ts shortLabel); a volume's label as the page gives it (open-scans.ts distinctLabels: a
 *  label several volumes share gets ", 2 of 3", an empty one "volume 2 of 3"). Not yet as the page: a series without a
 *  description, which the page calls "series <number>" (service 1 does not give the number; the critic of steps 4-7,
 *  finding 10). */
export function scanLabel(s: SeriesReady, volume: number): string {
  const raw = (s.description ?? "").trim();
  const desc = /^(=?\s*none\s*=?|n\/?a|unknown|\^|-+)$/i.test(raw) ? "" : raw;
  const base = [s.modality, desc].filter(Boolean).join(" ") || "DICOM series";
  const n = s.volumes.length;
  if (n < 2) return base;
  const labels = s.volumes.map((v) => v.label ?? "");
  const l = labels[volume] ?? "";
  const shared = l && labels.filter((x) => x === l).length > 1;
  return `${base} · ${shared ? `${l}, ${volume + 1} of ${n}` : l || `volume ${volume + 1} of ${n}`}`;
}

/** One volume the job will run on, and the networks it still needs, in order. */
interface Candidate { series: SeriesReady; volume: number; nets: string[] }

/** How a batch ended, for its job and the next look. */
interface BatchEnd { made: number; there: number; waiting: number; elsewhere: number; failed: number; nothing: number; stopped: boolean }

/** Why `total` was kept as made, so the gland network can follow later (a batch broken off between the two): the head
 *  in the scan, or not. */
export const HEAD_IN_SCAN = "The head is in the scan.";
export const NO_HEAD = "TotalSegmentator found no skull, brain or vertebrae C1 to C3 in this scan.";

/** How long a volume that waited is left before it is tried again: 5 minutes, then 15, then an hour (the critic of steps
 *  4-7, finding 7: a wait that does not go away ran the network again every 30 s). */
const BACK_OFF_MS = [5 * 60_000, 15 * 60_000, 60 * 60_000];
/** After this many waits, the next one leaves a volume for Albula's next start (the second critic, finding 7: a CT too
 *  large for this Mac's memory ran once an hour for as long as Albula ran). */
const GIVE_UP_AFTER = 4;
/** A claim is renewed this often while its series is worked on (finding 8: it ran out under a long run). */
const RENEW_MS = 5 * 60_000;

/**
 * THE IMPORT JOB STARTED: it looks every 30 s (the first look `startAfterMs` after the start) until stopped. `lookNow`
 * looks at once (a test; the button later), waiting for a look already going.
 */
export function startImportJob(o: ImportJobOptions): { stop: () => void; lookNow: () => Promise<void>; looks: () => Map<string, string> } {
  const now = o.now ?? Date.now;
  const settle = o.settleMs ?? 15_000;
  const run = o.run ?? runForJob;
  const log = o.log ?? ((line: string) => console.error(`The import job: ${line}`));
  const looks = new Map<string, string>();
  /** Networks that cannot run on this computer (their model files not here), with why: not tried again this session. */
  const cannot = new Map<string, string>();
  /** Volumes and networks that waited: not before when, and how often they waited. */
  const backOff = new Map<string, { until: number; times: number }>();
  /** Volumes and networks left for Albula's next start: those the person's Stop left, and those that waited too often. */
  const leftForNextStart = new Set<string>();
  const key = (folder: string, series: string, volume: number, net: string) => `${folder}\n${series}\n${volume}\n${net}`;
  let stopped = false;
  let going: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const waited = (k: string) => {
    const b = backOff.get(k);
    const times = (b?.times ?? 0) + 1;
    if (times > GIVE_UP_AFTER) {
      backOff.delete(k);
      leftForNextStart.add(k);
      log("a CT scan waited five times (5 minutes to an hour apart); not tried again until Albula starts again");
      return;
    }
    backOff.set(k, { until: now() + BACK_OFF_MS[Math.min(times, BACK_OFF_MS.length) - 1], times });
  };

  const lookAll = async () => {
    if (stopped || cannot.has(TOTAL)) return;
    let dbs: { name: string; folder: string; inUse: boolean }[];
    try { dbs = await o.ask("list the databases", 2)(); } catch { return; }
    for (const d of dbs) {
      if (stopped || cannot.has(TOTAL)) return;
      if (!d.inUse) continue;
      if (o.within) { let f: string; try { f = Deno.realPathSync(d.folder); } catch { continue; } if (!f.startsWith(`${o.within}/`)) continue; }
      try { await lookAt(d.name, d.folder); } catch (e) { log(`a look at a database ended: ${(e as Error).message}`); }
    }
  };

  /** What a volume still needs: `total` unless it is there, failed or found nothing before, or this job made it before (a
   *  result the person removed is not made again: finding 3); the glands where this job's `total` found the head and they
   *  are not there or decided; nothing of a network that cannot run here, or that waits. `wait`: something of it waits. */
  const needs = (folder: string, c: { series: SeriesReady; volume: number }, m: MadeFrom): { nets: string[]; wait: boolean } => {
    const kept = (net: string) => m.outcomes.find((x) => x.job === outcomeJob(net) && x.volume === c.volume && x.current && x.rules === CHOOSING_RULES);
    const out: string[] = [];
    let wait = false;
    const want = (net: string) => {
      const k = key(folder, c.series.uid, c.volume, net);
      // Left by the person's Stop, or given up after five waits: not this session (the second critic, findings 3, 7).
      if (cannot.has(net) || leftForNextStart.has(k)) return;
      const b = backOff.get(k);
      if (b && b.until > now()) { wait = true; return; }
      out.push(net);
    };
    const total = kept(TOTAL);
    const totalThere = madeAlready(m, c.volume, TOTAL);
    if (!totalThere && !total) want(TOTAL);
    // The glands: only after this job's own `total` found the head (now, or in an earlier batch broken off: finding 1).
    else if (totalThere && total?.outcome === "made" && total.why === HEAD_IN_SCAN && !madeAlready(m, c.volume, HEAD) && !kept(HEAD)) want(HEAD);
    return { nets: out, wait };
  };

  /** One database's look: its new CT series, chosen, what each still needs; then one batch, when anything does. */
  const lookAt = async (name: string, folder: string) => {
    const since = looks.get(folder) ?? await o.firstLook(folder);
    const a = await o.ask("list the series made ready since a time", 1)(folder, since, { modality: "CT", keywords: ["ImageType", "SOPClassUID"] });
    if (!a.ok) return;
    // Scans still being added, or one added a moment ago: the next look (several imports make one batch).
    if (a.jobs.length) return;
    const fresh = a.studies.flatMap((st) => st.series.filter((s) => s.isNew));
    if (!fresh.length) { looks.set(folder, a.next); return; }
    if (fresh.some((s) => now() - momentOf(s.readyAt) < settle)) return;
    // A copy not readable just now (being made again) waits; the others go on (finding 5).
    let waiting = fresh.some((s) => s.unreadable);
    const todo: Candidate[] = [];
    for (const st of a.studies) {
      if (st.series.some((s) => s.isNew && s.unreadable)) continue;
      const choices = chooseInStudy(st.series.map(factsOf));
      for (const [i, s] of st.series.entries()) {
        if (!s.isNew) continue;
        const chosen = choices[i].flatMap((ch, k) => ch.chosen ? [k] : []);
        if (!chosen.length) continue;
        const m = await o.ask("list what was made from a series", 1)(folder, s.uid);
        if (!m.ok) { waiting = true; continue; }
        for (const k of chosen) {
          const n = needs(folder, { series: s, volume: k }, m);
          if (n.wait) waiting = true;
          if (n.nets.length) todo.push({ series: s, volume: k, nets: n.nets });
        }
      }
    }
    if (todo.length) {
      if (o.serverAnswers && !await o.serverAnswers()) return;
      const end = await batch(name, folder, todo);
      if (end.waiting || end.elsewhere) waiting = true;
    }
    // The look moves on unless something waits (tried again later; what was made is found made then).
    if (!waiting) looks.set(folder, a.next);
  };

  /** One batch on one database: one job on the list, the volumes one after another. */
  const batch = async (name: string, folder: string, todo: Candidate[]): Promise<BatchEnd> => {
    const n = todo.length;
    const ctl = new AbortController();
    const started = startJob<BatchEnd>({ owner: "the AI segmentations module", what: `Finding the organs in ${n} CT scan${n === 1 ? "" : "s"}`, uses: [], canStop: true, stoppedIf: (r) => r.stopped }, async (j) => {
      const e: BatchEnd = { made: 0, there: 0, waiting: 0, elsewhere: 0, failed: 0, nothing: 0, stopped: false };
      const counts = () => [e.made && `${e.made} result${e.made === 1 ? "" : "s"} saved`, e.there && `${e.there} already there`, e.nothing && `${e.nothing} with nothing found`, e.elsewhere && `${e.elsewhere} claimed by another Albula`, e.waiting && `${e.waiting} waiting`, e.failed && `${e.failed} failed`].filter(Boolean).join(", ");
      // The job's Stop reaches the run (the core's Stop is a flag; the run listens to a signal).
      const watch = setInterval(() => { if (j.stopAsked) ctl.abort(); }, 250);
      try {
        // NOT HELD FOR THE WHOLE BATCH (finding 9): the job names no folder (a job's folders count as a hold, busy.ts; the
        // second critic, finding 2); the run holds the database while it reads the scan, the save while it writes; between
        // them the person may rename, switch off or remove it, and this part then ends, said as such.
        for (let i = 0; i < n; i++) {
          if (ctl.signal.aborted || j.stopAsked) { e.stopped = true; break; }
          // Renamed, moved, switched off or taken off the list meanwhile: this part ends, said as such.
          const still = (await o.ask("list the databases", 2)().catch(() => [])).find((d) => d.name === name && d.folder === folder && d.inUse);
          if (!still) {
            e.waiting += n - i;
            j.say({ line: "Its database was renamed, moved, switched off or taken off the list; the rest is done when it is there again." });
            break;
          }
          j.say({ done: i, of: n, line: `CT scan ${i + 1} of ${n}` });
          const one = await volume(j, i, n, name, folder, todo[i], ctl.signal, e);
          if (one === "stopped") {
            e.stopped = true;
            // What the Stop left is left for Albula's next start, as its line says, not taken at the next look.
            for (const c of todo.slice(i)) for (const net of [...c.nets, HEAD]) leftForNextStart.add(key(folder, c.series.uid, c.volume, net));
            break;
          }
        }
      } finally {
        clearInterval(watch);
      }
      const said = `${e.stopped ? "Stopped" : "Done"}: ${counts() || "nothing to do"}.` + (e.stopped ? " What was saved stays; the rest is done at Albula's next start." : "");
      j.say({ done: e.stopped ? undefined : n, of: n, line: said });
      log(`${n} CT scan${n === 1 ? "" : "s"} in one database: ${counts() || "nothing to do"}${e.stopped ? " (stopped)" : ""}`);
      return e;
    });
    return await started.done.catch((x) => {
      log(`a batch failed: ${(x as Error).message}`);
      return { made: 0, there: 0, waiting: n, elsewhere: 0, failed: 0, nothing: 0, stopped: false };
    });
  };

  /** One volume: claimed (renewed while it is worked on), then its networks: `total`, then the gland network where `total`
   *  found the head. */
  const volume = async (j: Running, i: number, n: number, name: string, folder: string, c: Candidate, stop: AbortSignal, e: BatchEnd): Promise<"ok" | "stopped"> => {
    const claim = o.ask("claim a series for a job", 1)(folder, c.series.uid, JOB, 30);
    if (!claim.ok) {
      // Another Albula sharing the database (or one that quit, until its claim ends) has it: it waits, and is taken when
      // the claim ends (finding 6).
      e.elsewhere++;
      for (const net of c.nets) waited(key(folder, c.series.uid, c.volume, net));
      j.say({ line: `CT scan ${i + 1} of ${n}: claimed by another Albula, or by one that quit` });
      return "ok";
    }
    // A renewal that cannot be made (the database moved, its record busy) is let be: the claim then ends at its time; a throw
    // out of a timer would end the whole server (the second critic, finding 1).
    const renew = setInterval(() => { try { claim.renew(); } catch { /* the claim ends at its time */ } }, RENEW_MS);
    try {
      const nets = [...c.nets];
      while (nets.length) {
        const net = nets.shift()!;
        if (cannot.has(net)) continue;
        const r = await network(j, i, n, name, folder, c, net, stop, e);
        if (r.end === "stopped") return "stopped";
        if (net === TOTAL && r.found) {
          if ([...r.found].some((x) => HEAD_FOUND.has(x))) nets.push(HEAD);
          else await remember(folder, c, HEAD, "not taken", NO_HEAD);
        }
      }
      return "ok";
    } finally {
      clearInterval(renew);
      claim.release();
    }
  };

  const remember = (folder: string, c: Candidate, network: string, outcome: string, why?: string) =>
    o.ask("remember a job's outcome for a series", 1)(folder, { series: c.series.uid, volume: c.volume, job: outcomeJob(network), rules: CHOOSING_RULES, outcome, ...(why ? { why } : {}) })
      .catch((x) => log(`an outcome was not kept: ${(x as Error).message}`));

  /** One network on one volume, to its saved result; what `total` found (the structures with voxels), when this run made it.
   *  What the job says is its own: the run's and the save's words go into the outcome kept, never a file's name into a line
   *  (finding 16). */
  const network = async (j: Running, i: number, n: number, name: string, folder: string, c: Candidate, net: string, stop: AbortSignal, e: BatchEnd): Promise<{ end: "ok" | "stopped"; found?: Set<string> }> => {
    const what = `CT scan ${i + 1} of ${n}, ${net === TOTAL ? "the organs" : "the glands"}`;
    const k = key(folder, c.series.uid, c.volume, net);
    const wait = (why: string) => { e.waiting++; waited(k); j.say({ line: `${what}: waiting (${why}); tried again in a while` }); return { end: "ok" as const }; };
    const fail = async (why: string) => { e.failed++; await remember(folder, c, net, "failed", why); j.say({ line: `${what}: failed` }); return { end: "ok" as const }; };
    // The step's lines inside the job's, under the scan's number; the run's own count is not the job's; its stalled line
    // is not said (the job gives up on a stalled run itself).
    const step: Running = { id: j.id, get stopAsked() { return j.stopAsked; }, say: (p) => { if (p.line !== undefined && !/no change for/.test(p.line)) j.say({ line: `${what}: ${p.line}` }); } };
    const v = c.series.volumes[c.volume];
    const ended = await run({ database: name, series: c.series.uid, volume: c.volume, network: net, scanName: scanLabel(c.series, c.volume), envelopeMm: 20 }, o.ask, step, stop);
    if (ended.state === "stopped") return { end: "stopped" };
    if (ended.state === "failed") {
      if (ended.kind === "cannot") {
        // This network alone is not run again this session; the others go on (finding 2).
        cannot.set(net, ended.why);
        log(`${net === TOTAL ? "TotalSegmentator's organs" : "the gland network"} (${net}) cannot run on this computer until Albula starts again: ${ended.why}`);
        j.say({ line: `${what}: cannot be made on this computer` });
        return { end: "ok" };
      }
      if (ended.kind === "waiting") return wait(waitReason(ended.why));
      return await fail(ended.why);
    }
    try {
      const read = await o.ask("read a segmentation file onto a scan's grid", 1)(ended.labels, { dims: v.dims, ijkToRAS: v.ijkToRAS });
      if (!read.ok) return await fail(read.why);
      if (!read.structures.length) {
        e.nothing++;
        await remember(folder, c, net, "nothing found");
        j.say({ line: `${what}: the network found nothing` });
        return { end: "ok", found: new Set() };
      }
      if (read.layers.length !== 1) return await fail("Some of its structures overlap; a segmentation with overlapping structures cannot be saved yet.");
      // Named, colored and coded as the panel's Save does (the Segmentations module's service: the reader's structures, in
      // its order).
      let named: Awaited<ReturnType<Catalog["name, color and code a network's structures"]["run"]>>;
      try {
        named = await o.ask("name, color and code a network's structures", 1)(net, read.structures.map((s) => ({ value: s.value, name: s.name, ...(s.color ? { color: s.color } : {}) })));
      } catch (x) {
        return await fail((x as Error).message);
      }
      j.say({ line: `${what}: saving` });
      const saved = await o.ask("save a segmentation under its scan", 1)({
        folder, series: c.series.uid, volume: c.volume, labels: read.layers[0], dims: v.dims, ijkToRAS: v.ijkToRAS,
        structures: named.structures, name: `${net} of ${scanLabel(c.series, c.volume)}`,
        algorithmName: named.algorithmName, algorithmType: named.algorithmType, ...(named.codeTables?.length ? { codeTables: named.codeTables } : {}),
        ...(ended.record ? { run: { ...ended.record, rules: `${JOB}, rules ${CHOOSING_RULES}` } } : {}),
      }, name, { inJob: true });
      if (!saved.ok) {
        // An image of the scan missing waits on the person, not on time: kept as failed, tried again by the button (finding
        // 7). Memory, the disk, the working copy not there now: waits, tried again in a while.
        if (saved.reason && saved.reason !== "file-missing") return wait(saved.reason === "memory" ? "not enough free memory now" : saved.reason === "disk-full" ? "the disk is almost full" : "its working copy is not there now");
        return await fail(saved.why);
      }
      e.made++;
      const found = new Set(read.structures.map((s) => s.name));
      await remember(folder, c, net, "made", net === TOTAL ? ([...found].some((x) => HEAD_FOUND.has(x)) ? HEAD_IN_SCAN : NO_HEAD) : undefined);
      j.say({ line: `${what}: saved` });
      return { end: "ok", found };
    } finally {
      // The labels' file is the asker's to remove (run.ts runForJob), with its run's folder.
      const dir = ended.labels.replace(/\/[^/]+$/, "");
      await Deno.remove(dir, { recursive: true }).catch(() => {});
    }
  };

  const tick = () => {
    going = going.then(lookAll, lookAll);
    going.finally(() => { if (!stopped) timer = setTimeout(tick, o.lookMs ?? 30_000); });
  };
  if ((o.lookMs ?? 30_000) > 0) timer = setTimeout(tick, o.startAfterMs ?? 0);
  return {
    stop: () => { stopped = true; if (timer !== undefined) clearTimeout(timer); },
    lookNow: () => { going = going.then(lookAll, lookAll); return going; },
    looks: () => new Map(looks),
  };
}
