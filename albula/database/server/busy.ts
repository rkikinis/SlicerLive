// WHAT IS USING A DATABASE, AND A RENAME THAT WAITS FOR NOTHING (2026-11-15; critic qa/2026-11-15-rename.md, findings 1
// and 2: the rename asked once whether a database was busy, then four awaits later moved its folder, while a background
// check, a check from Manage databases, an import, the early-copy queue or an opening went on reading a folder that was
// gone: the server stopped once, an import was lost and left an orphan folder).
//
// The one place that knows: every piece of work that reads or writes a database's folder for longer than a moment
// registers here for as long as it runs (useDatabase / whileUsing), by the folder's real path. A rename (beginRename) is
// refused in plain words while anything is registered, and while a rename runs, anything that would start on that
// database is refused in plain words instead of starting.
//
// ONE ANSWER (2026-11-16; critic qa/2026-11-16-server-core.md, findings 4 to 6): `whyBusy` is the one answer to "may this
// database be renamed, switched off, taken off the list, moved to the Trash, have a daily copy put back, or a transfer
// start on it now?", asked by each of them. It knows what is registered here (short holds: a series opened, a scan saved),
// the jobs running in the core's one list (since 2026-11-17: adding scans, working copies, daily copies, checks, a
// transfer and its removal; `databaseJob`), a change of the folder itself, and what work that keeps its own account adds
// (`addBusyAnswer`: a move waiting for its second press, a working copy being made). Before, each guard asked a different
// few of four answers, and a database went to the Trash while scans were being added to it.

import { realFolder } from "./record.ts";
import { type Running, runningJobs, startJob } from "../../core/server/jobs.ts";

/** What uses each database now: for each piece of work, its words and whether it wants the database to itself. */
const uses = new Map<string, Map<symbol, { what: string; alone: boolean }>>();
/** A database whose folder itself is being changed (renamed, moved to the Trash, its record file put back): what is
 *  happening ("it is being renamed"), and the sentence for work refused meanwhile. */
const changing = new Map<string, { what: string; words: string }>();

const key = (folder: string) => {
  try {
    return realFolder(folder);
  } catch {
    return folder.replace(/\/+$/, "");
  }
};

/** The words for work refused because the database is being renamed. */
export const RENAMING = "This database is being renamed just now. Try again in a moment.";
/** The words for work refused because the database is being moved to the Trash. */
export const TRASHING = "This database is being moved to the Trash just now, so nothing more can be done in it.";
/** The words for work refused because a daily copy of its record file is being put back. */
export const PUTTING_BACK = "A daily copy of this database's record is being put back just now. Try again in a moment.";

/** Registers `what` (said to the person: "it is being checked") as using the database in `folder`; returns the release.
 *  Throws with plain words while the database is being renamed. `alone`: work that other long work must wait for (a
 *  check, cleaning up the catalog): a transfer or a check is not begun meanwhile, nor is this begun while one runs
 *  (`whyBusy(d, { aloneOnly: true })`). Everything registered keeps the folder itself from being changed. */
export function useDatabase(folder: string, what: string, opts: { alone?: boolean } = {}): () => void {
  const k = key(folder);
  const c = changing.get(k);
  if (c) throw new Error(c.words);
  const m = uses.get(k) ?? new Map<symbol, { what: string; alone: boolean }>();
  uses.set(k, m);
  const id = Symbol(what);
  m.set(id, { what, alone: !!opts.alone });
  return () => {
    m.delete(id);
    if (!m.size && uses.get(k) === m) uses.delete(k);
  };
}

/** THE DATABASE MODULE'S JOBS (Ron, 2026-11-17 morning, "One job service in the core"; v2 JOBS.md): long work in one or
 *  more databases' folders, started as a job in the core's one list (core/server/jobs.ts), where the person can see it
 *  and, when `canStop`, stop it. Refused in plain words, before it starts, while one of its databases' folders is being
 *  changed (renamed, moved to the Trash, its record put back), as `useDatabase` is. `what`: the job's title, said to the
 *  person ("Adding scans to Pilot cases"); `busy`: what `whyBusy` says of the database meanwhile ("scans are being added
 *  to it"). A job using a database keeps its folder from being changed, as anything registered here does. */
export function databaseJob<R>(o: { what: string; busy: string; folders: string[]; alone?: boolean; canStop?: boolean; stoppedIf?: (result: R) => boolean }, work: (job: Running) => Promise<R>): { id: string; done: Promise<R> } {
  const keys = o.folders.map(key);
  for (const k of keys) {
    const c = changing.get(k);
    if (c) throw new Error(c.words);
  }
  const started = startJob({ owner: "the database module", what: o.what, uses: keys, alone: o.alone, canStop: o.canStop, stoppedIf: o.stoppedIf }, async (job) => {
    try {
      return await work(job);
    } catch (e) {
      throw inPlainWords(e);
    }
  });
  jobWords.set(started.id, o.busy);
  started.done.finally(() => jobWords.delete(started.id)).catch(() => {});
  return started;
}

/** A failure in words the person can read (critic 2026-11-17, qa/2026-11-17-jobs.md finding 6: the system's own message, a
 *  full path in it, reached the job list): the system's errors said by what happened; the module's own messages, already
 *  plain, as they are. */
export function inPlainWords(e: unknown): Error {
  if (e instanceof Deno.errors.NotFound) return new Error("A file or folder it needed is no longer there (a disk disconnected?).");
  if (e instanceof Deno.errors.PermissionDenied || e instanceof Deno.errors.NotCapable) return new Error("Albula may not read or write a place it needed.");
  return e instanceof Error ? e : new Error(String(e));
}

/** What `whyBusy` says of a database while each running job of this module uses it. */
const jobWords = new Map<string, string>();

/** THE DATABASE MODULE'S JOBS RUNNING IN A DATABASE NOW, each in the words `whyBusy` says of it ("scans are being added to
 *  it", "its working copies are being made", a transfer, a check, a save the person asked for): the facts a background job
 *  waits on (AI-AT-IMPORT-PLAN.md service 1; the critic of step 2, finding 6: `whyBusy` gave the first of everything,
 *  short holds and the asker's own hold included, as one sentence). Short holds (a series opened, a scene's work kept)
 *  and other modules' jobs are not among them. */
export function databaseJobsIn(folder: string): string[] {
  const k = key(folder);
  return runningJobs().filter((j) => j.owner === "the database module" && j.uses.includes(k)).map((j) => jobWords.get(j.id) ?? j.what);
}

/** Runs `work` while registered as using the database. */
export async function whileUsing<T>(folder: string, what: string, work: () => Promise<T>, opts: { alone?: boolean } = {}): Promise<T> {
  const release = useDatabase(folder, what, opts);
  try {
    return await work();
  } finally {
    release();
  }
}

/** What is using the database now (the first registered; with `aloneOnly`, the first that wants it to itself), or nothing. */
export function usedFor(folder: string, aloneOnly = false): string | undefined {
  for (const u of uses.get(key(folder))?.values() ?? []) if (!aloneOnly || u.alone) return u.what;
  // The jobs running in it (core/server/jobs.ts), in this module's words for each (databaseJob).
  const k = key(folder);
  for (const j of runningJobs()) if (j.uses.includes(k) && (!aloneOnly || j.alone)) return jobWords.get(j.id) ?? j.what;
  return undefined;
}

/** Are the two folders the same database (by their real paths)? */
export const sameDatabase = (a: string, b: string) => key(a) === key(b);

/** Is the database's folder being changed now? What is happening ("it is being renamed"), or nothing. */
export const beingChanged = (folder: string) => changing.get(key(folder))?.what;

/** Marks the database as being renamed, or throws with plain words if anything uses it; returns the end of the mark. */
export const beginRename = (folder: string) => beginChange(folder, "it is being renamed", RENAMING);

/** Marks the database as being moved to the Trash (2026-11-16: it went to the Trash while scans were being added to it,
 *  opened or saved, and while the background check ran; the guard asked only about transfers and Manage's checks). */
export const beginTrash = (folder: string) => beginChange(folder, MOVING_TO_TRASH, TRASHING);
/** What `whyBusy` says while the database goes to the Trash (a refusal then says so, with no "try again"). */
export const MOVING_TO_TRASH = "it is being moved to the Trash";

/** Marks the database as having a daily copy of its record file put back (critic 2026-11-16, finding 4: put back while
 *  scans were being added, the live record went to the Trash under the import). */
export const beginPutBack = (folder: string) => beginChange(folder, "a daily copy of its record is being put back", PUTTING_BACK);

function beginChange(folder: string, what: string, words: string): () => void {
  const k = key(folder);
  const why = whyBusy({ folder });
  if (why) throw new Error(`It cannot be done now: ${why}. Try again when that is done.`);
  changing.set(k, { what, words });
  return () => { changing.delete(k); };
}

type Answer = (d: { name?: string; folder: string }) => string | undefined;
const answers: { answer: Answer; alone: boolean }[] = [];

/** Work that keeps its own account of what it is doing adds its answer here, so `whyBusy` stays the one answer: a
 *  transfer and a move waiting for its second press, and Manage's check (`alone`: they want the database to themselves),
 *  a working copy being made (not). */
export function addBusyAnswer(answer: Answer, opts: { alone?: boolean } = {}): void {
  answers.push({ answer, alone: !!opts.alone });
}

/** WHY THE DATABASE IS BUSY JUST NOW, in words for the resident ("scans are being added to it"), or nothing.
 *  Everything counts for changing its folder (rename, Trash, put back a daily copy, switch off, off the list, clean up
 *  the catalog). `aloneOnly`, for beginning a transfer or a check: only a change of its folder, and the work that wants
 *  the database to itself (another transfer, a check, cleaning up), as before 2026-11-16 (version 1 let a transfer go on
 *  beside openings, imports and copies; critic 2026-11-16, second round, finding 4). */
export function whyBusy(d: { name?: string; folder: string }, opts: { aloneOnly?: boolean } = {}): string | undefined {
  const changingNow = beingChanged(d.folder);
  if (changingNow) return changingNow;
  // WHAT WAITS FOR THE PERSON FIRST (a move waiting for its second press: the answers below), then the work that ends by
  // itself (critic 2026-11-24, qa/2026-11-24-label-copy-step-3.md, finding 3: while a database's segmentations' copies
  // were made, every refusal named that job, also when a waiting move was the reason that would still be there after).
  for (const a of answers) {
    if (opts.aloneOnly && !a.alone) continue;
    const w = a.answer(d);
    if (w) return w;
  }
  return usedFor(d.folder, !!opts.aloneOnly);
}
