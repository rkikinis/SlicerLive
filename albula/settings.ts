// The new app's settings: one small JSON file in a folder of its own. Runs in Deno (the server side), not in the page.
//
// Where: the folder named by the environment variable ALBULA_SETTINGS_DIR if it is set (tests point it at a temporary
// folder, so they never touch the real one; set but empty is an error, never the real folder), otherwise
// ~/.config/albula/ (where Slicer keeps its settings on the Mac). This module never reads or writes anywhere else: it
// names no other app's settings folder, and every file it writes is inside the settings folder. Where the folder is, and
// how a place written in the settings becomes a full path, is the core's (core/server/settings-folder.ts: the session
// log and the start link use it too); this file is the WRITER, used only by each module's own server/settings.ts and by
// tests (the build's check; critic 2026-11-17, qa/2026-11-17-settings-by-module.md finding 3: the core could re-export
// it to a module). (The folder of the scratch places, named here until 2026-11-17, is core/server/temporary.ts.)
//
// EACH MODULE OWNS ITS PART, EACH PART ITS OWN VERSION (Ron, 2026-11-17 morning, v2 DECISIONS, "Each module owns its part
// of the settings file" and "Each module's part of the settings file carries its own version"; Slicer's precedent: one
// settings file grouped by part, `settings.beginGroup("MainWindow")`, Base/QTApp/qSlicerMainWindow.cxx:1641). The file
// holds one part per module, under the module's name ("database", "load-save"), each with its version:
//   { "database": { "version": 2, "databases": "~/AlbulaDatabases", "current": "Brain tumor test cases" }, "load-save": { "version": 1 } }
// This file is the core's: the one writer of the file (one change at a time, below), knowing no module's entries. Each
// module says its own entries, their defaults and their checks in its own server half (database/server/settings.ts,
// load-save/server/settings.ts), declares its part's shape in its declaration, and keeps every version's shape for the
// type check. Before 2026-11-17 the entries sat at the top of the file, all named here: each module carries its own
// forward at the server's start (its `carry…Forward`), and the top entries it carried are taken out.
//
// A write changes only the part it is given (and the old top entries its step names). Every other entry in the file,
// including ones this code does not know (written by a later version or another module), is kept exactly as it was.
//
// Imports in the new code are relative ("./x.ts"). The bare name "albula" in the repository's deno.jsonc is version 1's
// add-on interface (sdk/albula.ts), not this folder.

import { FILE_NAME, settingsFile, settingsFolder } from "./core/server/settings-folder.ts";

/** The file as stored, every entry kept; {} when there is no file. A file that cannot be read as settings is an error,
 *  never silently replaced (a later write would lose what was in it). */
export async function readStored(): Promise<Record<string, unknown>> {
  const path = settingsFile();
  let text: string;
  try {
    text = await Deno.readTextFile(path);
  } catch (e) {
    if (e instanceof Deno.errors.NotFound) return {};
    throw e;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Albula's settings file (${path}) could not be read: it is not written as settings. It was left as it is.`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Albula's settings file (${path}) does not hold settings. It was left as it is.`);
  }
  return parsed as Record<string, unknown>;
}

/** A module's part as stored: its entries, with the version they were written as. */
export type Part = { version: number } & Record<string, unknown>;

/** A module's part of the file, or undefined when the file has none. A part that is not one (no whole-number version) is
 *  an error naming it, the file left as it is. */
export async function readPart(name: string, label = `"${name}"`): Promise<Part | undefined> {
  return partOf(await readStored(), name, label);
}

/** `label`: the part in the person's words ("for databases"), for the message. */
function partOf(stored: Record<string, unknown>, name: string, label = `"${name}"`): Part | undefined {
  const p = stored[name];
  if (p === undefined) return undefined;
  if (p === null || typeof p !== "object" || Array.isArray(p) || !Number.isInteger((p as { version?: unknown }).version)) {
    throw new Error(`Albula's settings ${label} could not be read: they have no version. They were left as they are.`);
  }
  return p as Part;
}

/** ONE CHANGE TO THE SETTINGS AT A TIME (version 1's rule, CONSTRAINTS.md "The settings file has more than one writer";
 *  critic 2026-11-15 night, finding 11): the server answers several requests at once, and a change made as "read the
 *  list, change it, write it" lost another change written between the read and the write. Every change runs after the
 *  one before it has finished. (Within this server; version 2 has one server writing the settings.) */
let settingsTurn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = settingsTurn.then(work, work);
  settingsTurn = mine.catch(() => {});
  return mine;
}

/** Changes one module's part from what it is at the moment of the change, with no other change in between: `change`
 *  gets the part as stored (or undefined) and the whole file as stored (for a step that carries old top entries
 *  forward), and returns the part to write whole, with the top entries to take out (`drop`), or nothing to change.
 *  Written into a temporary file inside the settings folder first, then renamed over the old one, so a crash never
 *  leaves half a file. Returns the part as now stored. */
export function changePart(name: string, change: (now: Part | undefined, stored: Readonly<Record<string, unknown>>) => { part: Part; drop?: string[] } | undefined, label?: string): Promise<Part | undefined> {
  return inTurn(async () => {
    const stored = await readStored();
    const c = change(partOf(stored, name, label), stored);
    if (!c) return partOf(stored, name, label);
    const next: Record<string, unknown> = { ...stored, [name]: c.part };
    for (const k of c.drop ?? []) if (k !== name) delete next[k];
    const folder = settingsFolder();
    await Deno.mkdir(folder, { recursive: true });
    const tmp = `${folder}/${FILE_NAME}.${crypto.randomUUID()}.tmp`;
    await Deno.writeTextFile(tmp, JSON.stringify(next, null, 2) + "\n");
    try {
      await Deno.rename(tmp, `${folder}/${FILE_NAME}`);
    } catch (e) {
      await Deno.remove(tmp).catch(() => {});
      throw e;
    }
    return c.part;
  });
}
