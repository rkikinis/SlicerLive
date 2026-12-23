// WHAT THE DATABASE MODULE DOES BY ITSELF while the app runs (step 2, STEP-2.md items 2 and 4):
//   - a daily copy of each database's record file: when the app starts if the newest is a day old, once a day while it
//     runs, and when it quits (backup.ts);
//   - the maintenance function, in the background, after an update that changes the converter's version (the resident
//     need not know it exists): a database whose last check was made with another converter is checked again, with its
//     fixes; one at a time, so the app stays usable.
//   - the working copies of the segmentations that have none or a stale one, every database in turn (label-copies.ts;
//     Ron, 2026-11-24: "start by itself"): the first start after working copies of segmentations came is the batch for the
//     databases as they are; a later start finds nothing to make.
// Started by the app's server (albula/server.ts). Nothing here asks the person anything; what it finds is kept in the
// record file's reports, where the button "Check this database" shows it.

import { listDatabases } from "./database.ts";
import { backupIfDue, backupNow } from "./backup.ts";
import { checkDatabase } from "./check.ts";
import { stopConverters } from "./convert.ts";
import { canWriteFolder, CONVERTER, converterOfCode, COPIES_TO_COMPARE, copyPath, hasMadeBy } from "./copies.ts";
import { openRecord } from "./record.ts";
import { databaseJob } from "./busy.ts";
import { labelCopiesSoon, labelCopyAsksGiven } from "./label-copies.ts";

type Places = Parameters<typeof listDatabases>[0]; // required (Ron, 2026-11-17 morning)

/** The converter version of the database's last check, or undefined if it was never checked. */
function lastCheckedWith(folder: string): number | undefined {
  const db = openRecord(folder);
  try {
    const r = db.prepare("SELECT report FROM reports WHERE kind = 'check' ORDER BY rowid DESC LIMIT 1").get() as { report: string } | undefined;
    return r ? (JSON.parse(r.report).converter ?? 1) : undefined;
  } finally {
    db.close();
  }
}

/** Does the database hold working copies of another converter still to be made? Left out: old copies this converter kept
 *  because work lies on them (check.ts, R10) or could not make (its last event "failed": an opening or Check tries again),
 *  and series it found are not scans. (A database moved from version 1, a package opened, a new database: no check report
 *  says so; a remake stopped part way: critic of stage 1 as a whole, finding 8; second round, finding 8.) And copies taken
 *  as they are before their rows kept the converter that wrote them (their newest event "accepted", no `made_by`): made
 *  again to compare (copies.ts copyState `compare`; Ron, 2026-12-13: "A"). */
export function hasOtherCopies(folder: string): boolean {
  const db = openRecord(folder);
  try {
    const events = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'copy_events'").get();
    if (events && takenBefore(db)) return true;
    return !!db.prepare(`SELECT 1 FROM copies c WHERE converter <> ?
      AND c.series NOT IN (SELECT series FROM not_copied WHERE converter = ?)${events ? ` AND NOT EXISTS (SELECT 1 FROM copy_events e WHERE e.series = c.series
      AND e.id = (SELECT MAX(id) FROM copy_events WHERE series = c.series) AND e.what IN ('kept', 'failed') AND e.by = 'converter ' || ?)` : ""} LIMIT 1`)
      // The event's "by" is text ("converter 4"): the number given as text, or SQLite writes it "4.0" and nothing matches
      // (the critic of converter 3, finding 4: every database was checked again at every start).
      .get(...(events ? [CONVERTER, CONVERTER, String(CONVERTER)] : [CONVERTER, CONVERTER]));
  } finally {
    db.close();
  }
}

/** Is a copy of the current converter's row taken as it is before rows kept `made_by` (its newest event "accepted" and no
 *  `made_by`)? copyState decides each one by its own label; this only says whether to look. */
function takenBefore(db: ReturnType<typeof openRecord>): boolean {
  return takenBeforeSeries(db, 1).length > 0;
}
function takenBeforeSeries(db: ReturnType<typeof openRecord>, limit = -1): string[] {
  const madeBy = hasMadeBy(db);
  return (db.prepare(`SELECT c.series AS series FROM copies c WHERE c.converter = ?${madeBy ? " AND c.made_by IS NULL" : ""}
    AND (SELECT what FROM copy_events e WHERE e.series = c.series ORDER BY e.id DESC LIMIT 1) = 'accepted' LIMIT ?`).all(CONVERTER, limit) as { series: string }[]).map((r) => r.series);
}

/** WHY THE START CHECKS A DATABASE whose last check was made with this converter, in the log's words (the critic of the
 *  afternoon fixes, 2026-12-13, finding 8: the log said "working copies of an earlier converter are left to make" of the 64
 *  copies recorded as the current converter and made again only to compare them). The copies taken as they are, by the
 *  converter their own label names, each old copy set aside to be compared; then copies of another converter, if any. */
export async function otherCopiesWords(folder: string): Promise<string> {
  const db = openRecord(folder);
  try {
    const events = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'copy_events'").get();
    const byLabel = new Map<number, number>();
    for (const s of events ? takenBeforeSeries(db) : []) {
      const code = await Deno.readTextFile(`${folder}/${copyPath(s)}/zarr.json`).then((t) => JSON.parse(t)?.attributes?.albula?.code as string | undefined, () => undefined);
      const from = converterOfCode(code);
      if (from !== undefined && from !== CONVERTER) byLabel.set(from, (byLabel.get(from) ?? 0) + 1);
    }
    const parts = [...byLabel].sort((a, b) => a[0] - b[0]).map(([from, n]) =>
      `${n} working ${n === 1 ? "copy" : "copies"} taken as ${n === 1 ? "it is" : "they are"} from converter ${from} by converter ${CONVERTER} without ${n === 1 ? "its" : "their"} images compared ${n === 1 ? "is" : "are"} made again to compare them (Ron, 2026-12-13: "A"), ${n === 1 ? "its" : "each"} old copy set aside in ${COPIES_TO_COMPARE}`);
    const other = !!db.prepare("SELECT 1 FROM copies WHERE converter <> ? AND series NOT IN (SELECT series FROM not_copied WHERE converter = ?) LIMIT 1").get(CONVERTER, CONVERTER);
    if (other || !parts.length) parts.push("working copies of an earlier converter are left to make");
    return parts.join("; ");
  } finally {
    db.close();
  }
}

/** Starts the background work; returns a function to call when the app quits (it takes the daily copies). */
export function startBackground(places: Places, log: (line: string) => void = console.log): () => Promise<void> {
  let stopped = false;
  const daily = async () => {
    for (const d of await listDatabases(places).catch(() => [])) {
      try {
        const b = await backupIfDue(d.folder);
        if (b) log(`daily copy of ${d.name}'s record file: ${b}`);
      } catch (e) {
        log(`no daily copy of ${d.name}'s record file: ${(e as Error).message}`);
      }
    }
  };
  // NOTHING HERE MAY STOP THE SERVER (critic 2026-11-15 rename, finding 1: a database renamed meanwhile made this throw,
  // uncaught, and the process ended): each database's step is caught and said in the log; while a database is checked
  // it is registered as in use (busy.ts), so it is not renamed under the check.
  (async () => {
    await daily().catch((e) => log(`daily copies: ${(e as Error).message}`));
    for (const d of await listDatabases(places).catch(() => [])) {
      if (stopped) return;
      try {
        const was = lastCheckedWith(d.folder);
        // Checked again when its last check was made with another converter, or when it holds copies of another one
        // (stopped part way, or a database with no check report: finding 8).
        if ((was !== undefined && was !== CONVERTER) || hasOtherCopies(d.folder)) {
          // Not when its folder cannot be written: said once each start, nothing read (finding 4).
          if (!(await canWriteFolder(d.folder))) { log(`${d.name}: its folder cannot be written, so its working copies are not made again (they are shown as they are)`); continue; }
          log(`checking ${d.name} in the background: ${was !== undefined && was !== CONVERTER ? `the converter changed (version ${was} to ${CONVERTER})` : await otherCopiesWords(d.folder)}`);
          // A job (Ron, 2026-11-17, "One job service in the core"): on the list the person sees while it runs.
          // Wanting the database to itself, as Manage's check does: both run the same repair (critic 2026-11-17, jobs, finding 7).
          // It can be stopped (finding 8): the copies not yet made are made at the next start.
          let stop = false;
          const r = await databaseJob({ what: `Checking ${d.name} (the way working copies are made has changed)`, busy: "it is being checked in the background", folders: [d.folder], alone: true, canStop: true, stoppedIf: () => stop },
            // Every piece read only when the converter changed since its last check; copies left over from a remake that
            // stopped or failed are made without reading the rest again.
            (job) => checkDatabase(d.folder, { fix: true, pieces: was !== CONVERTER, progress: (line) => job.say({ line }), stopped: () => (stop ||= job.stopAsked) || stopped })).done;
          log(`${d.name}: checked in ${Math.round(r.ms / 1000)} s, ${r.made.length} working copies made${stop ? " (stopped)" : ""}`);
        }
      } catch (e) {
        log(`${d.name}: not checked in the background: ${(e as Error).message}`);
      }
    }
    // SEGMENTATIONS' WORKING COPIES, by itself (label-copies.ts): each database in turn, a job on the list the person sees
    // while there is something to make; it gives way to openings.
    // Not before the module can ask for readings (it is given that when it claims its addresses, after this work begins).
    await labelCopyAsksGiven();
    for (const d of await listDatabases(places).catch(() => [])) {
      if (stopped) return;
      const r = await labelCopiesSoon(d.folder, "all").catch(() => undefined);
      if (r && (r.made.length || r.none.length || r.failed.length)) {
        log(`${d.name}: segmentations' working copies: ${r.made.length} made${r.none.length ? `, ${r.none.length} with no scan to lie on` : ""}${r.failed.length ? `, ${r.failed.length} not made` : ""}${r.stopped ? " (stopped)" : ""}`);
      }
    }
  })().catch((e) => log(`the background check stopped: ${(e as Error).message}`));
  const timer = setInterval(() => { daily(); }, 24 * 3600 * 1000);
  Deno.unrefTimer(timer);
  return async () => {
    stopped = true;
    // The converter's programs end with the server, not after it (critic of stage 1 as a whole, finding 6); what they left
    // part way is removed by Check.
    stopConverters();
    clearInterval(timer);
    for (const d of await listDatabases(places).catch(() => [])) await backupNow(d.folder).catch(() => {});
  };
}
