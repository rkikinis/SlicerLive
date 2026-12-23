// LOAD / SAVE'S PART OF THE SETTINGS FILE (Ron, 2026-11-17 morning, v2 DECISIONS: "Each module owns its part of the
// settings file", "Each module's part of the settings file carries its own version"). Stored under "load-save"; its shape
// is declared in declaration.ts (LoadSaveSettings) and every version kept in versions.ts. The core's settings.ts writes
// the file, one change at a time; this module alone says what its entry is, its default and its check. As in the database
// module's: what is read is what a change starts from, and entries this code does not know are kept (critic 2026-11-17,
// qa/2026-11-17-settings-by-module.md findings 2 and 8).

import { fullPath } from "../../core/server/settings-folder.ts";
import { changePart, type Part, readPart, readStored } from "../../settings.ts";
import type { LoadSaveSettings } from "./declaration.ts";
import type { LoadSaveSettingsKept } from "./versions.ts";

/** The part's name in the settings file. */
export const PART = "load-save";

/** The part in the person's words, for the messages. */
const LABEL = "for saving files";

/** The version of the part this code writes and reads. */
export const VERSION: LoadSaveSettings["version"] = 1;

/** Where files saved for the person go when the settings name no place: the top of Downloads in iCloud Drive when this
 *  Mac has it, else the top of Downloads (Ron, 2026-09-20: "Please use the icloud downloads", version 1's
 *  desktop/pictures.ts; for version 2, 2026-11-14: "add my iCloud Downloads folder to the places the server may write"). */
export const DEFAULT_DOWNLOADS: readonly string[] = Object.freeze(["~/Library/Mobile Documents/com~apple~CloudDocs/Downloads", "~/Downloads"]);

/** The steps from each older version of the part to the next: one is required by the type for every version kept in
 *  versions.ts other than the current one (critic 2026-11-17, finding 5). None today. */
const STEPS: { [V in Exclude<keyof LoadSaveSettingsKept, LoadSaveSettings["version"]>]: (old: LoadSaveSettingsKept[V]) => Record<string, unknown> } = {};

function checked(p: Record<string, unknown>): Omit<LoadSaveSettings, "version"> {
  if ("downloads" in p && (typeof p.downloads !== "string" || p.downloads === "")) {
    throw new Error(`Albula's settings ${LABEL} could not be read: "downloads" is not a folder. They were left as they are.`);
  }
  return typeof p.downloads === "string" ? { downloads: p.downloads } : {};
}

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

/** Before 2026-11-17's top entry, read as the code of then read it: a "downloads" that is not a folder's name (empty, or
 *  not text) was taken as not set, and still is; it is then not carried, and left where it is (critic 2026-11-17,
 *  finding 1: refusing it stopped the server, the file half moved). */
const before = (stored: Readonly<Record<string, unknown>>) =>
  typeof stored.downloads === "string" && stored.downloads ? { downloads: stored.downloads } : {};

/** Load / Save's settings as stored. A file of before 2026-11-17 not yet carried forward is read from its top entry, as the
 *  code of then read it (reading never writes). */
export async function readLoadSaveSettings(): Promise<LoadSaveSettings> {
  const p = await readPart(PART, LABEL);
  if (p) return { version: VERSION, ...checked(known(p)) };
  return { version: VERSION, ...before(await readStored()) };
}

/** Changes Load / Save's settings, keeping its other entries (those this code does not know included); `undefined` takes
 *  an entry out. The first write carries the top entry of before 2026-11-17 into the part, as the step does. */
export async function writeLoadSaveSettings(changes: Partial<Omit<LoadSaveSettings, "version">>): Promise<LoadSaveSettings> {
  checked(changes);
  await changePart(PART, (now, stored) => {
    const base = now ? { ...known(now), ...checked(known(now)) } : before(stored);
    const next: Record<string, unknown> = { ...base, ...changes };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    return { part: { ...next, version: VERSION }, drop: !now && "downloads" in base ? ["downloads"] : [] };
  }, LABEL);
  return await readLoadSaveSettings();
}

/** Where files saved for the person go, as a full path: the setting, else the first of DEFAULT_DOWNLOADS that is a
 *  folder, else the last of them. */
export async function downloadsFolder(): Promise<string> {
  const set = (await readLoadSaveSettings()).downloads;
  if (set) return fullPath(set);
  for (const d of DEFAULT_DOWNLOADS) {
    const p = fullPath(d);
    if (await Deno.stat(p).then((s) => s.isDirectory, () => false)) return p;
  }
  return fullPath(DEFAULT_DOWNLOADS[DEFAULT_DOWNLOADS.length - 1]);
}

/** THE STEP FROM THE FILE OF BEFORE 2026-11-17: the entry "downloads" at the top of the file carried into Load / Save's
 *  part, version 1, and taken out of the top, in one write. Run at the server's start (server.ts). Nothing done when the
 *  part is there already, or when there is no folder's name to carry. */
export async function carryLoadSaveSettingsForward(): Promise<void> {
  await changePart(PART, (now, stored) => {
    const b = before(stored);
    if (now || !("downloads" in b)) return undefined;
    return { part: { ...b, version: VERSION }, drop: ["downloads"] };
  }, LABEL);
}
