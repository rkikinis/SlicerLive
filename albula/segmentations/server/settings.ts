// THE SEGMENTATIONS MODULE'S PART OF THE SETTINGS FILE (Ron, 2026-11-17 morning: "Each module owns its part of the settings
// file", "Each module's part of the settings file carries its own version"). Stored under "segmentations"; its shape is
// declared in declaration.ts and every version kept in versions.ts. The core's settings.ts writes the file, one change at a
// time; this module alone says what its entry is, its default and its check. Entries this code does not know are kept.

import { changePart, type Part, readPart } from "../../settings.ts";
import type { SegmentationsSettings } from "./declaration.ts";
import type { SegmentationsSettingsKept } from "./versions.ts";

/** The part's name in the settings file. */
export const PART = "segmentations";

/** The part in the person's words, for the messages. */
const LABEL = "on segmentations' colors";

/** The version of the part this code writes and reads. */
export const VERSION: SegmentationsSettings["version"] = 1;

/** The steps from each older version to the next: none yet. */
const STEPS: { [V in Exclude<keyof SegmentationsSettingsKept, SegmentationsSettings["version"]>]: (old: SegmentationsSettingsKept[V]) => Record<string, unknown> } = {};

/** A color scheme is a whole number from 1; anything else is not one: left out when read (the newest shown), refused when
 *  written. Whether this Albula has it is the page's to say (shared/anatomy/palettes.ts schemeAtStart: a newer Albula's
 *  is left as it is, a picture's goes back to the newest). */
function checked(p: Record<string, unknown>): Omit<SegmentationsSettings, "version"> {
  return Number.isInteger(p.colorScheme) && (p.colorScheme as number) >= 1 ? { colorScheme: p.colorScheme as number } : {};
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

/** The module's settings as stored; none stored: the newest scheme. */
export async function readSegmentationsSettings(): Promise<SegmentationsSettings> {
  const p = await readPart(PART, LABEL);
  return { version: VERSION, ...(p ? checked(known(p)) : {}) };
}

/** The color scheme chosen, kept for the next start; the part's other entries kept. */
export async function writeColorScheme(scheme: number): Promise<SegmentationsSettings> {
  if (!Number.isInteger(scheme) || scheme < 1) throw new Error("That is not one of the color schemes; nothing was changed.");
  await changePart(PART, (now) => {
    const base = now ? { ...known(now) } : {};
    return { part: { ...base, colorScheme: scheme, version: VERSION } };
  }, LABEL);
  return await readSegmentationsSettings();
}
