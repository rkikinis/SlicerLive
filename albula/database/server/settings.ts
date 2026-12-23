// THE DATABASE MODULE'S PART OF THE SETTINGS FILE (Ron, 2026-11-17 morning, v2 DECISIONS: "Each module owns its part of the
// settings file", "Each module's part of the settings file carries its own version"). Stored under "database"; its shape
// is declared in declaration.ts (DatabaseSettings) and every version kept in service-versions.ts. The core's settings.ts
// writes the file, one change at a time; this module alone says what its entries are, their defaults and their checks,
// and only this file of the module reads or writes them: no other file of a module may use its settings.ts, and only a
// module's settings.ts may use the core's writer (the build's check, tools/build-lib.ts halvesProblems; critic 2026-11-17,
// qa/2026-11-17-service-versions.md finding 1: a guard on three functions let a fallback to the settings back in). The
// server makes the module's one state here (`stateFromSettings`) and hands it to the module, which keeps every change to
// the lists through it (`keepInSettings`).
//
// ONE VIEW OF THE ENTRIES (critic 2026-11-17, qa/2026-11-17-settings-by-module.md finding 2): what is read is what a change
// starts from. While the file still has the entries of before 2026-11-17 at its top and no part, both the reader and every
// writer take those entries, and the first write carries them into the part and takes them out of the top in the same
// step; so no change can hide the others. Entries of the part this code does not know (a later version's, a person's)
// are kept as they are (finding 8).

import { fullPath, settingsFile } from "../../core/server/settings-folder.ts";
import { changePart, type Part, readPart, readStored } from "../../settings.ts";
import type { DatabaseSettings } from "./declaration.ts";
import type { DatabaseSettingsKept } from "./service-versions.ts";
import type { DatabaseLists, DatabaseState } from "./state.ts";

/** The part's name in the settings file. */
export const PART = "database";

/** The part in the person's words, for the messages. */
const LABEL = "for databases";

/** The version of the part this code writes and reads. */
export const VERSION: DatabaseSettings["version"] = 2;

/** Where the databases are when the settings name no folder: one name, with no version in it (Ron, 2026-11-29:
 *  "unversioned is ok"). Slicer's precedent (Modules/Scripted/DICOM/DICOM.py:343-358): a plain folder name; the version
 *  is inside the database (here each record file's RECORD_FORMAT, database/server/record.ts). In the home folder, not in
 *  Documents as Slicer's: Documents is often kept in iCloud Drive or OneDrive, which databases of gigabytes must not be. */
export const DEFAULT_DATABASES = "~/AlbulaDatabases";

/** What a missing "databases" meant in version 1 of the part (2026-11-11 to 11-29): the pointer to the current
 *  databases in Ron's workspace. The step to version 2 writes it in, so a Mac that used it keeps it. The only place the
 *  name is written (names.test.ts). */
export const VERSION_1_DEFAULT = "~/SlicerAlbulaDatabases-latest";

/** The entries that sat at the top of the file before 2026-11-17. */
const BEFORE_PARTS = ["databases", "current", "otherDatabases", "notInUse"] as const;

/** THE STEPS FROM EACH OLDER VERSION OF THE PART TO THE NEXT (critic 2026-11-17, finding 5): the type requires one for every
 *  version kept in service-versions.ts other than the current one, so a raised version cannot be built without the step
 *  that carries the old entries forward. */
const STEPS: { [V in Exclude<keyof DatabaseSettingsKept, DatabaseSettings["version"]>]: (old: DatabaseSettingsKept[V]) => Record<string, unknown> } = {
  // 1 to 2 (2026-11-29): the folder version 1 used when none was named is now named, so the new default changes nothing
  // where Albula ran before; every other entry kept, those this code does not know included.
  // (A "databases" there but not a folder is left for the check to refuse, as version 1 refused it.)
  1: (old): DatabaseSettingsKept[2] & Record<string, unknown> => ({ ...old, ...("databases" in old ? {} : { databases: VERSION_1_DEFAULT }), version: 2 }),
};

/** The part's known entries checked, in plain words naming what is wrong; the file is never changed by a read. */
function checked(p: Record<string, unknown>, where: string): Omit<DatabaseSettings, "version"> {
  const bad = (what: string) => new Error(`Albula's settings ${LABEL} (${where}) could not be read: ${what}. They were left as they are.`);
  if ("databases" in p && (typeof p.databases !== "string" || p.databases === "")) throw bad(`"databases" is not a folder`);
  if ("current" in p && (typeof p.current !== "string" || p.current === "")) throw bad(`"current" is not a database's name`);
  const list = (k: string) => k in p && (!Array.isArray(p[k]) || !(p[k] as unknown[]).every((x) => typeof x === "string" && x !== ""));
  if (list("otherDatabases")) throw bad(`"otherDatabases" is not a list of folders`);
  if (list("notInUse")) throw bad(`"notInUse" is not a list of database names`);
  return {
    ...(typeof p.databases === "string" ? { databases: p.databases } : {}),
    ...(typeof p.current === "string" ? { current: p.current } : {}),
    ...(Array.isArray(p.otherDatabases) ? { otherDatabases: [...p.otherDatabases as string[]] } : {}),
    ...(Array.isArray(p.notInUse) ? { notInUse: [...p.notInUse as string[]] } : {}),
  };
}

/** The part as this version reads it: carried forward through the steps when it is older, refused in words when it is
 *  newer, or of a version no Albula wrote. */
function known(p: Part): Record<string, unknown> {
  if (p.version === VERSION) return p;
  if (p.version > VERSION) {
    throw new Error(`Albula's settings ${LABEL} were written by a newer Albula (their version ${p.version}; this one reads up to version ${VERSION}). They were left as they are.`);
  }
  let at: Record<string, unknown> = p, v = p.version;
  while (v < VERSION) {
    const step = (STEPS as Record<number, ((old: never) => Record<string, unknown>) | undefined>)[v];
    if (!step) throw new Error(`Albula's settings ${LABEL} have a version no Albula wrote (version ${p.version}). They were left as they are.`);
    at = step(at as never);
    v++;
  }
  return at;
}

/** The part as it stands, and what changes start from: the part, or before 2026-11-17's top entries when there is none. */
function asStored(now: Part | undefined, stored: Readonly<Record<string, unknown>>): { entries: Record<string, unknown>; known: Omit<DatabaseSettings, "version">; drop: string[] } {
  if (now) {
    const p = known(now);
    return { entries: p, known: checked(p, "the settings file"), drop: [] };
  }
  const old = BEFORE_PARTS.filter((k) => k in stored);
  // No part and nothing of before: with no settings file, a new site: the default. With a settings file, a Mac where
  // Albula ran before 2026-11-29 and never wrote this part (since then the first start writes it: carryDatabaseSettingsForward),
  // whose default was VERSION_1_DEFAULT: that folder (the default folder's critic, finding 2). Only the settings folder is
  // looked at (settings.test.ts: the settings read nothing else).
  if (!old.length) {
    const entries = settingsFileThere() ? { databases: VERSION_1_DEFAULT } : {};
    return { entries, known: entries, drop: [] };
  }
  // The entries of before 2026-11-17 mean what version 1 of the part means (a missing folder: version 1's default).
  const top = Object.fromEntries(old.map((k) => [k, stored[k]]));
  checked(top, "the top of the settings file, as written before 2026-11-17");
  const entries = known({ ...top, version: 1 } as Part);
  delete entries.version;
  return { entries, known: checked(entries, "the top of the settings file, as written before 2026-11-17"), drop: [...old] };
}

/** Is there a settings file? Any failure to look is "no". */
function settingsFileThere(): boolean {
  try { return Deno.statSync(settingsFile()).isFile; } catch { return false; }
}

/** The module's settings as stored (each entry missing has its default where it is used). */
export async function readDatabaseSettings(): Promise<DatabaseSettings> {
  const now = await readPart(PART, LABEL);
  return { version: VERSION, ...asStored(now, now ? {} : await readStored()).known };
}

/** The databases folder as a full path: the setting, else the default. */
export async function databasesFolder(): Promise<string> {
  return fullPath((await readDatabaseSettings()).databases ?? DEFAULT_DATABASES);
}

/** Changes the given entries of the module's part, keeping the others (those this code does not know included).
 *  `undefined` for an entry takes it out. */
export async function writeDatabaseSettings(changes: Partial<Omit<DatabaseSettings, "version">>): Promise<DatabaseSettings> {
  if ("databases" in changes && changes.databases !== undefined && (typeof changes.databases !== "string" || changes.databases === "")) {
    throw new Error(`The databases folder must be named.`);
  }
  await changePart(PART, (now, stored) => {
    const s = asStored(now, stored);
    const next: Record<string, unknown> = { ...s.entries, ...s.known, ...changes };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    return { part: { ...next, version: VERSION }, drop: s.drop };
  }, LABEL);
  return await readDatabaseSettings();
}

/** THE STEPS AT THE START: the module's four entries at the top of the file (before 2026-11-17) carried into its part,
 *  and taken out of the top, in one write; a part of an older version written as this version (its steps, `STEPS`);
 *  with no part at all, the folder in use written in (Slicer's way). Run at the server's start (server.ts); the first
 *  write does the same. Nothing done when the part is there at this version, or at a newer one (left as it is; reading it
 *  refuses, in words, and the server stops before this runs); the top entries, if any, are then left: a later Albula's
 *  part is never overwritten. An entry that is not what it should be stops the step in words before anything is written. */
export async function carryDatabaseSettingsForward(): Promise<void> {
  await changePart(PART, (now, stored) => {
    if (now && now.version >= VERSION) return undefined;
    if (now) {
      const p = known(now);
      checked(p, "the settings file");
      return { part: { ...p, version: VERSION }, drop: [] };
    }
    // THE FOLDER WRITTEN AT THE FIRST START (Slicer's precedent, DICOM.py:346-350, which writes its default folder into its
    // settings the first time; the default folder's critic, finding 2): so a later change of the default moves no one.
    const s = asStored(undefined, stored);
    return { part: { ...s.entries, ...s.known, databases: s.known.databases ?? DEFAULT_DATABASES, version: VERSION }, drop: s.drop };
  }, LABEL);
}

/** The state as the settings give it, for the databases folder `top`, its changes kept in the settings. */
export async function stateFromSettings(top: string): Promise<DatabaseState> {
  const s = await readDatabaseSettings();
  return { top, others: s.otherDatabases, current: s.current, notInUse: s.notInUse, keep: keepInSettings };
}

/** A change to the lists in the settings' own words (the settings call the databases listed from elsewhere
 *  `otherDatabases`). */
export function inSettingsWords(c: DatabaseLists): Partial<Omit<DatabaseSettings, "version">> {
  return {
    ...("current" in c ? { current: c.current } : {}),
    ...("others" in c ? { otherDatabases: c.others } : {}),
    ...("notInUse" in c ? { notInUse: c.notInUse } : {}),
  };
}

/** Keeps a change to the lists in the module's part of the settings (the app's `keep`). */
export async function keepInSettings(c: DatabaseLists): Promise<void> {
  await writeDatabaseSettings(inSettingsWords(c));
}
