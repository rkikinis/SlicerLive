// A NEW DATABASE, ITS DESCRIPTION, TAKING ONE OFF THE LIST OR TO THE TRASH, FINDING ONES NOT LISTED, SHOWING ONE IN THE
// FINDER (step 2, STEP-2.md item 7). Moved from version 1's desktop/db-create.ts, db-remove.ts and the routes of
// db-serve.ts that use them; the rules are version 1's:
//   - Ron, 2026-10-01: "Albula has to be selfcontained": a person without Claude makes a database from the app.
//   - The description (Ron: "sounds good option to edit might be nice"): what it is called, what it holds, whether it is
//     public data (Ron, 2026-10-02: "keep it simple: Public data or not"), under which approval, whom to ask. It is
//     kept in the record file now, not a file of its own; an edit keeps the earlier text in the record file's reports.
//   - Removing (Ron, 2026-10-26: "remove should offer the option to remove from the app or remove and delete"): off the
//     list (its folder untouched), or its folder to the macOS Trash (Put Back works). Never the home folder, the folder
//     that holds every database, or a folder holding or inside another listed database.
//   - A new database goes under the databases folder unless the person chooses another place (STEP-2.md item 6); not on
//     the Desktop or in Documents without a word: a cloud service may copy those off this Mac.

import { PROGRAMS } from "../../programs.ts";
import { createRecord, formatRefusal, hasRecord, meta, openRecord, RECORD_FILE, realFolder } from "./record.ts";
import { listDatabases, listedByName } from "./database.ts";
import { oneStep } from "./write.ts";
import { SLICER_CATALOG } from "./move.ts";
import { change, type DatabaseLists, type DatabaseState } from "./state.ts";
import { localStamp } from "../../core/local-time.ts";

// WHERE THE DATABASES ARE: the database module's one state (state.ts), as Manage databases' addresses pass it
// (manage-api.ts), read from it and changed through its one writer (state.ts change). REQUIRED (Ron, 2026-11-17 morning,
// DECISIONS "Manage databases' functions require the module's state"): until then a function given no state read and
// wrote the settings themselves, so a new caller that forgot the state compiled and changed the real lists behind the
// module's back (critic 2026-11-16 overnight, finding 11); the module's tests now make a state of their own. Before
// 2026-11-16 night these functions read and wrote the settings always (completeness review 2026-11-16, finding 10).
type Where = DatabaseState;

/** What a database says about itself. `patientData`: true = not public data, false = public data (the field keeps
 *  version 1's name so no description written before changes meaning). */
export interface DbDescription { name: string; holds?: string; patientData?: boolean; approval?: string; contact?: string; source?: string }

const LIMITS: Record<keyof DbDescription, number> = { name: 80, holds: 1000, patientData: 0, approval: 120, contact: 200, source: 300 };

/** A description as given by a page, checked: known fields, text of sensible length, a name. Version 1's. */
export function cleanDescription(raw: unknown): DbDescription {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(LIMITS) as (keyof DbDescription)[]) {
    const v = r[k];
    if (v === undefined || v === null || v === "") continue;
    if (k === "patientData") {
      if (v === true || v === "true") out[k] = true;
      else if (v === false || v === "false") out[k] = false;
      else throw new Error("Public data or not must be yes or no.");
      continue;
    }
    const s = (k === "name" ? String(v).replace(/[\u0000-\u001f\u007f]+/g, " ") : String(v)).trim();
    if (s.length > LIMITS[k]) throw new Error(`The ${k} is longer than ${LIMITS[k]} characters.`);
    if (s) out[k] = s;
  }
  if (!out.name) throw new Error("A database needs a name.");
  return out as unknown as DbDescription;
}

export function readDescription(folder: string): DbDescription | undefined {
  const db = openRecord(folder);
  try {
    const t = meta(db, "description");
    return t === undefined ? undefined : cleanDescription(JSON.parse(t));
  } catch {
    return undefined;
  } finally {
    db.close();
  }
}

/** Writes the description, keeping the earlier text in the record file's reports. */
export function writeDescription(folder: string, d: DbDescription): void {
  const text = JSON.stringify(cleanDescription(d), null, 2) + "\n";
  oneStep(realFolder(folder), (db) => {
    const was = meta(db, "description");
    if (was !== undefined) db.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'description replaced', ?)").run(localStamp(), was);
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('description', ?)").run(text);
  });
}

/** Said when a folder is one a cloud service may copy off this Mac (version 1's `icloudWarning`). Not refused. */
export function cloudWarning(folder: string): string | undefined {
  const home = Deno.env.get("HOME");
  if (!home) return undefined;
  const d = folder.replace(/^\/System\/Volumes\/Data(?=\/)/, "");
  const rel = d.startsWith(home + "/") ? d.slice(home.length + 1) : "";
  if (/^(Desktop|Documents|Library\/Mobile Documents|Library\/CloudStorage)(\/|$)/.test(rel)) {
    return "This folder is one a cloud service can copy to the internet (Desktop, Documents, iCloud Drive, or a Dropbox, OneDrive, Google Drive or Box folder). For scans that are not public, choose a folder outside them.";
  }
  return undefined;
}

/** A folder name from a database's name: no slashes or control characters, not hidden. */
export function folderNameFor(name: string): string {
  // Not beginning with "." (hidden) or "~" (the server's name for the scratch place: critic 2026-11-14, 3b finding 4).
  const n = name.replace(/[\/\\:\u0000-\u001f\u007f]+/g, " ").replace(/^[.~\s]+/, "").trim().slice(0, 80);
  if (!n) throw new Error("A database needs a name.");
  return n;
}

/**
 * Makes an empty database: a folder (under the databases folder unless `place` is given) with its record file and
 * description. Refuses a folder that already holds a database. A database elsewhere is added to the list.
 */
export async function createDatabase(d: DbDescription, place: string | undefined, where: Where): Promise<{ folder: string; warning?: string }> {
  const desc = cleanDescription(d);
  const folder = (place ?? `${where.top}/${folderNameFor(desc.name)}`).replace(/\/+$/, "");
  if (hasRecord(folder)) throw new Error("That folder already holds a database; add it as an existing one instead.");
  // One database per name (listDatabases): a new one never takes the name of one listed (it would hide it).
  const taken = await listedByName(folder.split("/").pop()!, where);
  if (taken) throw new Error(`There is already a database named “${folder.split("/").pop()}” (at ${taken}). Choose another name.`);
  if (await Deno.stat(`${folder}/${SLICER_CATALOG}`).then(() => true, () => false)) {
    throw new Error("That folder holds a database in the older form; it is moved first (Check this database), not made again.");
  }
  await Deno.mkdir(folder, { recursive: true });
  const db = createRecord(`${realFolder(folder)}/${RECORD_FILE}`);
  try {
    db.prepare("INSERT INTO meta (key, value) VALUES ('name', ?), ('made_at', ?), ('description', ?)")
      .run(folder.split("/").pop()!, localStamp(), JSON.stringify(desc, null, 2) + "\n");
  } finally {
    db.close();
  }
  if (place) await addToList(folder, where);
  return { folder, warning: cloudWarning(folder) };
}

/** The record's own name and the description's, so a database has one name (critic 2026-11-14, 3b finding 15): after a
 *  rename, and after a copy-in under a new name (critic 2026-11-15 night, finding 3: the copy kept the other's name inside). */
export function nameInside(folder: string, name: string, desc = readDescription(folder)): void {
  oneStep(folder, (db) => db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('name', ?)").run(name));
  if (desc && desc.name !== name) writeDescription(folder, { ...desc, name });
}

/**
 * RENAMES A DATABASE (2026-11-15, Ron approving mockups/save-rename-2026-11-15.html: "The interface should provide the
 * capability"): its folder, the record's name and its description's name, and the settings that name it (the one
 * Albula opens, those switched off). A database is known by its folder's name everywhere (one database per name,
 * database.ts listDatabases), so the new name must be free, letter case aside. Refused in plain words, nothing changed:
 * a name taken; a folder of that name already in the databases folder; a database kept outside the databases folder
 * (the server may change only what is inside that folder and inside the databases themselves, so it may not rename the
 * folder that holds one elsewhere: tools/server-limits.ts). Returns the new name. The caller refuses it while the
 * database is busy (a transfer, a check, a move waiting).
 */
export async function renameDatabase(name: string, wanted: string, where: Where): Promise<string> {
  const all = await listDatabases(where);
  const d = all.find((x) => x.name === name);
  if (!d) throw new Error("There is no database by that name.");
  const next = folderNameFor(wanted);
  if (next === name) return name;
  const top = realFolder(where.top);
  const real = realFolder(d.folder);
  if (!real.startsWith(`${top}/`)) {
    const home = Deno.env.get("HOME") ?? "";
    const shown = home && d.folder.startsWith(`${home}/`) ? `~${d.folder.slice(home.length)}` : d.folder;
    throw new Error(`“${name}” is kept outside the databases folder (at ${shown}), and Albula may change only what is inside that folder, so it cannot rename this one. Renaming its folder in the Finder makes Albula lose it from the list.`);
  }
  const taken = await listedByName(next, where);
  if (taken && realFolder(taken) !== real) throw new Error(`There is already a database named “${next}”. Choose another name.`);
  const to = `${top}/${next}`;
  if (next.toLowerCase() !== name.toLowerCase() && await Deno.lstat(to).then(() => true, () => false)) {
    throw new Error(`A folder named “${next}” is already in the databases folder. Choose another name.`);
  }
  // The database Albula opens stays it (critic 2026-11-15 rename, finding 3: with none named in the settings, the one
  // first by name was it, and a rename could hand that to another): kept as the choice when it is this one.
  const isCurrent = d.current || where.current === name;
  try {
    await Deno.rename(real, to);
  } catch (e) {
    // A folder of that name made a moment ago (a copy-in to the same name: critic 2026-11-15 night, finding 1), or the
    // folder busy: said plainly, nothing changed; the system's words to the log.
    console.error(`Renaming the database ${name}: ${(e as Error).message}`);
    throw new Error(await Deno.lstat(to).then(() => true, () => false)
      ? `A folder named “${next}” is already in the databases folder (made a moment ago). Choose another name.`
      : `It was not renamed: the folder could not be moved (is another program, such as Slicer, using it?). Nothing was changed.`);
  }
  // EVERYTHING AFTER THE MOVE, OR NOTHING (critic 2026-11-15 rename, finding 8): a step that fails moves the folder back
  // and puts the record's name back, so a refusal means nothing changed.
  const desc = readDescription(to);
  try {
    nameInside(to, next, desc);
    await change(where, (now) => {
      const c: DatabaseLists = {};
      if (isCurrent) c.current = next;
      if (now.notInUse.includes(name)) c.notInUse = now.notInUse.map((n) => n === name ? next : n);
      return c;
    });
  } catch (e) {
    try {
      oneStep(to, (db) => db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('name', ?)").run(name));
      if (desc && desc.name !== next) writeDescription(to, desc);
    } catch { /* the record as it was is what matters least; the folder below matters most */ }
    await Deno.rename(to, real);
    throw new Error(`It was not renamed (${(e as Error).message}); everything is as it was.`);
  }
  return next;
}

/** Adds a database kept elsewhere to the list (the folder must hold a record file). */
export async function addToList(folder: string, where: Where): Promise<void> {
  if (!hasRecord(folder)) throw new Error("That folder holds no database.");
  const top = realFolder(where.top);
  const real = realFolder(folder);
  if (real.startsWith(`${top}/`)) return; // in the databases folder: listed already
  // A name beginning with "~" is never a database's (the scratch place's begins so: database/shared/scratch-name.ts).
  if (folder.replace(/\/+$/, "").split("/").pop()!.startsWith("~")) throw new Error("Albula keeps names beginning with “~” for its own use. Rename the folder in the Finder first, then add it.");
  if ((where.others ?? []).some((o) => { try { return realFolder(o) === real; } catch { return false; } })) return;
  // One database per name (listDatabases): one named like a listed database is not added (it would not be listed).
  const taken = await listedByName(folder.replace(/\/+$/, "").split("/").pop()!, where);
  if (taken) throw new Error(`There is already a database named “${folder.replace(/\/+$/, "").split("/").pop()}” (at ${taken}). Rename one of the two folders first.`);
  await change(where, (now) => now.others.some((o) => { try { return realFolder(o) === real; } catch { return false; } }) ? undefined : { others: [...now.others, folder] });
}

/** The folders in the databases folder that are not listed as databases: a version 1 database not moved yet (it is moved
 *  by the maintenance function's first run), or one whose record file is of a format this Albula does not read. */
export async function notListed(where: Where): Promise<{ name: string; folder: string; why: string }[]> {
  const top = realFolder(where.top);
  const out: { name: string; folder: string; why: string }[] = [];
  for await (const e of Deno.readDir(top)) {
    if (!e.isDirectory || e.name.startsWith(".")) continue;
    const f = `${top}/${e.name}`;
    if (hasRecord(f)) {
      if (e.name.startsWith("~")) out.push({ name: e.name, folder: f, why: "a database whose folder's name begins with “~”, which Albula keeps for its own use; rename the folder in the Finder to list it" });
      else {
        const refused = formatRefusal(f);
        if (refused) out.push({ name: e.name, folder: f, why: `a database that ${refused.replace(/\.$/, "")}` });
      }
      continue;
    }
    if (await Deno.stat(`${f}/${SLICER_CATALOG}`).then(() => true, () => false)) out.push({ name: e.name, folder: f, why: "a database in the older form, not moved yet" });
  }
  return out;
}

/** Takes a database off the list without touching its folder (version 1's "In use" switch, off), or back on. */
export async function setInUse(name: string, inUse: boolean, where: Where): Promise<void> {
  await change(where, (now) => {
    const off = new Set(now.notInUse);
    if (inUse) off.delete(name);
    else off.add(name);
    return { notInUse: [...off].sort() };
  });
}

/** Why this database's folder may NOT go to the Trash, or undefined when it may (version 1's `trashRefusal`). */
export async function trashRefusal(name: string, trashGiven: boolean, where: Where): Promise<string | undefined> {
  const all = await listDatabases(where);
  const d = all.find((x) => x.name === name);
  if (!d) return "There is no database by that name.";
  if (!trashGiven && (Deno.build.os !== "darwin" || !(await Deno.stat(PROGRAMS.trash).then((x) => x.isFile, () => false)))) return "This computer has no Trash Albula can use, so it can only be taken off the list.";
  let real: string;
  try {
    real = realFolder(d.folder);
  } catch {
    return "Its folder cannot be reached (a disk not connected?), so it can only be taken off the list.";
  }
  const home = Deno.env.get("HOME") ?? "/";
  for (const g of [home, where.top]) {
    const rg = (() => { try { return realFolder(g); } catch { return g; } })();
    if (rg === real || rg.startsWith(`${real}/`)) return "That folder is not a database's own folder.";
  }
  for (const o of all) {
    if (o.name === name) continue;
    const ro = (() => { try { return realFolder(o.folder); } catch { return o.folder; } })();
    if (ro === real) return `The same folder is also listed as “${o.name}”.`;
    if (ro.startsWith(`${real}/`)) return `The database “${o.name}” is inside that folder; remove that one first.`;
    if (real.startsWith(`${ro}/`)) return `That folder is inside the database “${o.name}”, so it can only be taken off the list.`;
  }
  return undefined;
}

/** Removes a database: off the list, or with `trash` its folder to the macOS Trash (Put Back works). */
export async function removeDatabase(name: string, opts: { trash?: boolean; trashFn?: (path: string) => Promise<void>; where: Where }): Promise<void> {
  const d = (await listDatabases(opts.where)).find((x) => x.name === name);
  if (!d) throw new Error("There is no database by that name.");
  if (opts.trash) {
    // Every refusal is asked, whoever empties the Trash (critic 2026-11-12, build, finding 13); only "this computer has
    // no Trash" does not apply when a Trash is given.
    const why = await trashRefusal(name, !!opts.trashFn, opts.where);
    if (why) throw new Error(why);
    const real = realFolder(d.folder);
    await (opts.trashFn ?? (await import("./retire.ts")).macTrash)(real);
    await change(opts.where, (now) => ({ others: now.others.filter((o) => o.replace(/\/+$/, "") !== d.folder), notInUse: now.notInUse.filter((n) => n !== name) }));
    return;
  }
  await setInUse(name, false, opts.where);
}

/** The Finder shows a database's folder (macOS). NOT REACHABLE FROM THE SERVER (2026-11-13 night): the system's `open` is
 *  not among the programs the server may start (programs.ts says why); when a window of version 2's own shows the
 *  Manage Databases section, "Show in Finder" belongs to that window's own program, as the link opener does. */
export async function revealInFinder(folder: string): Promise<void> {
  const r = await new Deno.Command("/usr/bin/open", { args: ["-R", realFolder(folder)] }).output();
  if (!r.success) throw new Error("The Finder could not show it.");
}
