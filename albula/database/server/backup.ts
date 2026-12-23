// THE DAILY COPIES OF THE RECORD FILE (step 2, STEP-2.md item 2). The record file holds originals (when a file was
// added, where it came from, the scenes, the "made from" records), and everything is in this one file, so it must be
// recoverable. Albula takes a copy of it with SQLite's own backup, which is safe while the file is in use: when the app
// quits and once a day, keeping the newest copy of each of the last seven days, and can put one back. No copy before
// every write.
//
// New in version 2: in version 1 only Slicer's catalog had copies, made by hand before risky changes.
//
// Where: `SlicerAlbula-Backups/albula-<date and time>.sqlite` in the database's folder. A copy older than the newest
// seven is removed (they are copies of a file that exists; the Trash would fill with one a day).

import { backup, DatabaseSync } from "node:sqlite";
import { RECORD_FILE, realFolder } from "./record.ts";
import { databaseJob } from "./busy.ts";
import { localDay, localStamp } from "../../core/local-time.ts";

export const BACKUP_FOLDER = "SlicerAlbula-Backups";
export const KEEP = 7;
const DAY_MS = 24 * 3600 * 1000;

// A copy's file is named by its local time and offset, "albula-2026-11-21T10-08-00-000-05-00.sqlite" (the time rule,
// 2026-11-21); copies named before then end in UTC's "Z" and are read too.
const stamp = (d: Date) => localStamp(d).replace(/[:.]/g, "-");

/** The database's daily copies, newest first: file name and when it was taken. */
export async function backups(folder: string): Promise<{ file: string; at: Date; bytes: number }[]> {
  const dir = `${realFolder(folder)}/${BACKUP_FOLDER}`;
  const out: { file: string; at: Date; bytes: number }[] = [];
  try {
    for await (const e of Deno.readDir(dir)) {
      const m = /^albula-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})(Z|[+-]\d\d-\d\d)\.sqlite$/.exec(e.name);
      if (!e.isFile || !m) continue;
      const at = new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}${m[6] === "Z" ? "Z" : `${m[6].slice(0, 3)}:${m[6].slice(4)}`}`);
      out.push({ file: e.name, at, bytes: (await Deno.stat(`${dir}/${e.name}`)).size });
    }
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) throw e;
  }
  return out.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Takes a copy of the record file now, then keeps the newest seven. Returns the new copy's name. Registered as using
 *  the database while it runs (critic 2026-11-16, finding 4: it registered nothing, and the database could be renamed or
 *  moved to the Trash under it); refused in words while the database's folder is being changed. */
export function backupNow(folder: string): Promise<string> {
  // A job (Ron, 2026-11-17, "One job service in the core"): on the list the person sees while it runs.
  try {
    return databaseJob({ what: `Taking the daily copy of ${folder.replace(/\/+$/, "").split("/").pop()}'s record`, busy: "a daily copy of its record is being taken", folders: [folder] }, () => takeCopy(folder)).done;
  } catch (e) {
    return Promise.reject(e);
  }
}

async function takeCopy(folder: string): Promise<string> {
  const root = realFolder(folder);
  const dir = `${root}/${BACKUP_FOLDER}`;
  await Deno.mkdir(dir, { recursive: true });
  const name = `albula-${stamp(new Date())}.sqlite`;
  const part = `${dir}/${name}.part`;
  const src = new DatabaseSync(`${root}/${RECORD_FILE}`, { readOnly: true });
  try {
    await backup(src, part);
  } finally {
    src.close();
  }
  // The copy is checked before it counts: SQLite's own check of the new file.
  const c = new DatabaseSync(part, { readOnly: true });
  const ok = (c.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check === "ok";
  c.close();
  if (!ok) {
    await Deno.remove(part).catch(() => {});
    throw new Error("The copy of the record file did not pass SQLite's check; it was not kept.");
  }
  await Deno.rename(part, `${dir}/${name}`);
  // ONE PER DAY, SEVEN DAYS (critic 2026-11-12, build, finding 10: the seven newest, with one taken at every quit, let a
  // few restarts drop every copy from before a mistake): the newest copy of each of the last seven days is kept.
  const byDay = new Map<string, { file: string }[]>();
  for (const b of await backups(root)) {
    const day = localDay(b.at); // the local day (a copy at 20:00 in Boston is that day's, not the next)
    byDay.set(day, [...(byDay.get(day) ?? []), b]);
  }
  const days = [...byDay.keys()].sort().reverse();
  for (const [i, day] of days.entries()) {
    const list = byDay.get(day)!; // newest first
    for (const old of i < KEEP ? list.slice(1) : list) await Deno.remove(`${dir}/${old.file}`);
  }
  return name;
}

/** Takes a copy if the newest is older than a day (or there is none). Returns its name, or undefined. */
export async function backupIfDue(folder: string): Promise<string | undefined> {
  const b = await backups(folder);
  if (b.length && Date.now() - b[0].at.getTime() < DAY_MS) return undefined;
  return await backupNow(folder);
}

/** For the maintenance function: undefined when the copies are as they should be, else what is wrong, in plain words. */
export async function backupState(folder: string): Promise<string | undefined> {
  const b = await backups(folder);
  if (!b.length) return "The record file has no daily copy yet. One is taken when the app quits, and once a day.";
  const age = Date.now() - b[0].at.getTime();
  if (age > 2 * DAY_MS) return `The newest daily copy of the record file is ${Math.floor(age / DAY_MS)} days old.`;
  return undefined;
}

/** Puts a daily copy back: the record file as it is now goes to the Trash first (Put Back works), then the copy takes
 *  its place (the copy itself stays among the daily copies). */
export async function restoreBackup(folder: string, file: string, trash: (path: string) => Promise<void>): Promise<void> {
  const root = realFolder(folder);
  const from = `${root}/${BACKUP_FOLDER}/${file}`;
  // "+": a copy taken east of UTC, named by its local time (critic 2026-11-21, local time, finding 2).
  if (!/^albula-[\dTZ+-]+\.sqlite$/.test(file)) throw new Error(`${file} is not a daily copy's name.`);
  await Deno.stat(from);
  const part = `${root}/${RECORD_FILE}.restore-${crypto.randomUUID().slice(0, 8)}`;
  await Deno.copyFile(from, part);
  await trash(`${root}/${RECORD_FILE}`);
  await Deno.rename(part, `${root}/${RECORD_FILE}`);
}
