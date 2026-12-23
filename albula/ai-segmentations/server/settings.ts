// THE AI SEGMENTATIONS MODULE'S PART OF THE SETTINGS FILE (AI-AT-IMPORT-PLAN.md step 7, 2026-12-17 night; Ron, 2026-11-17
// morning: "Each module owns its part of the settings file", "Each module's part of the settings file carries its own
// version"). Stored under "ai-segmentations"; its shape is declared in declaration.ts and every version kept in versions.ts.
// The core's settings.ts writes the file, one change at a time; this module alone says what its entries are, their
// defaults and their checks. Entries this code does not know are kept.

import { changePart, type Part, readPart } from "../../settings.ts";
import { STORED_TIME } from "../../core/local-time.ts";
import type { AiSegmentationsSettings } from "./declaration.ts";
import type { AiSegmentationsSettingsKept } from "./versions.ts";

/** The part's name in the settings file. */
export const PART = "ai-segmentations";

/** The part in the person's words, for the messages. */
const LABEL = "on AI segmentations";

/** The version of the part this code writes and reads. */
export const VERSION: AiSegmentationsSettings["version"] = 1;

/** The steps from each older version to the next: none yet. */
const STEPS: { [V in Exclude<keyof AiSegmentationsSettingsKept, AiSegmentationsSettings["version"]>]: (old: AiSegmentationsSettingsKept[V]) => Record<string, unknown> } = {};

/** What is not one of its values is left out when read (the default shown), refused when written. */
function checked(p: Record<string, unknown>): Omit<AiSegmentationsSettings, "version"> {
  return {
    ...(p.importJob === "on" || p.importJob === "off" ? { importJob: p.importJob } : {}),
    ...(typeof p.importJobSince === "string" && STORED_TIME.test(p.importJobSince) ? { importJobSince: p.importJobSince } : {}),
  };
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

/** The module's settings as stored; none stored: the defaults. */
export async function readAiSegmentationsSettings(): Promise<AiSegmentationsSettings> {
  const p = await readPart(PART, LABEL);
  return { version: VERSION, ...(p ? checked(known(p)) : {}) };
}

/** Entries changed, the part's others kept (those this code does not know included); `undefined` takes one out. */
export async function writeAiSegmentationsSettings(changes: Partial<Omit<AiSegmentationsSettings, "version">>): Promise<AiSegmentationsSettings> {
  if ("importJob" in changes && changes.importJob !== undefined && changes.importJob !== "on" && changes.importJob !== "off") throw new Error("The import job is switched on or off; nothing was changed.");
  if ("importJobSince" in changes && changes.importJobSince !== undefined && !STORED_TIME.test(changes.importJobSince)) throw new Error("That is not a time; nothing was changed.");
  await changePart(PART, (now) => {
    const next: Record<string, unknown> = { ...(now ? known(now) : {}), ...changes };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    return { part: { ...next, version: VERSION } as Part };
  }, LABEL);
  return await readAiSegmentationsSettings();
}
