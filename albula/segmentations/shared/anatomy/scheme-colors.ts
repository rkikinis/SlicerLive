// VERSION 2'S COPY (step 6 piece 4, second part, 2026-11-21; Ron: "Version 2 needs to be selfcontained. What you need from
// v1 you take and copy"), of version 1's logic/scheme-colors.ts at commit e79c74d (version 1's code as kept in logic/; the branch v1 holds the same, but for comments in segment-naming.ts). Changed: the three functions that read and wrote version 1's scene left out (the Segmentations module's own in version 2, page/open-segmentations.ts); schemeColors handed the terminologies loaded and the segmentation's own (`terms`, `context`; version 1 read its global list, with no context); SAME exported. differsFromScheme and albulaVersionOf are version 1's, unchanged (they call schemeColors without terminologies, as version 1 did; the Segmentations module calls them when a file opened alone may follow Albula's colors, step 6 piece 5b).
// Version 1's header follows.
//
// A SEGMENTATION'S COLORS AGAINST THE COLOR SCHEME IN USE (logic/anatomy/palettes.ts).
//
// Ron, 2026-09-24/25: "When data arrives with its own colors, it would be good to not automatically change them. The
// user could say that they want to update, we do not want to ask this at each load" -- and, asked whether keeping them
// is the default: "yes as default so people do not need to click on it for that scenario." So a segmentation loaded
// from the database keeps the colors its file carries, a scene keeps the colors it was saved with, and a fresh result
// takes the scheme's. Where the two differ, one button -- "Use Albula's colors" (once "Use the current colors") --
// brings a segmentation to the scheme; nothing asks. EXCEPT ALBULA'S OWN COLORS (Ron, 2026-10-20: "programmatically
// change to v4 so I dont have to do it manually for every case"): a segmentation Albula wrote whose colors are exactly
// an earlier version of the scheme was colored by Albula, and follows the version in force on load (followAlbulaColors).
//
// `colorScheme` on the segmentation node says where its colors came from: a version number (the scheme's), or "file"
// (kept as they arrived). It travels with a saved scene like any other field of the node.
import { coloursFor, deltaE, type LookedUp } from "./segment-colours.ts";
import { lookupStructure } from "./segment-naming.ts";
import { atPaletteVersion, PALETTES } from "./palettes.ts";
import type { Terminologies } from "./terminology.ts";

export interface SchemeSegment { labelValue: number; structure?: string; name?: string; fileLabel?: string; color: number[] }

const to255 = (c: number[]): [number, number, number] => [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)];

/** Each segment's color under the current scheme (0-1), or undefined where the scheme knows nothing about it. The
 *  stored catalog key comes first; a name only when there is no key. The same resolver every arrival uses. */
/** `terms`, `context`: the terminologies loaded and the segmentation's own (version 2: handed by the Segmentations module;
 *  version 1 read its global list): a term the person made gives its own color. */
export function schemeColors(segs: readonly SchemeSegment[], terms?: Terminologies, context?: string): ([number, number, number] | undefined)[] {
  const looked = segs.map((s) => (s.structure ? lookupStructure(s.structure, context, terms) : null) ?? lookupStructure(s.fileLabel ?? s.name, context, terms));
  const { resolved } = coloursFor(looked.map((known, i) => ({
    known: (known ?? undefined) as LookedUp | undefined, name: segs[i].name, fallback: to255(segs[i].color),
  })));
  return segs.map((_, i) => looked[i]?.rgb ? [resolved[i][0] / 255, resolved[i][1] / 255, resolved[i][2] / 255] : undefined);
}

/** Below this the two colors are the same to the eye; a file's CIELab round trip moves a color by about 1. */
export const SAME = 3;

/** How many segments are drawn in a color other than the scheme's. */
export function differsFromScheme(segs: readonly SchemeSegment[]): number {
  const want = schemeColors(segs);
  return segs.reduce((n, s, i) => n + (want[i] && deltaE(to255(s.color), to255(want[i]!)) >= SAME ? 1 : 0), 0);
}


/**
 * ALBULA'S OWN COLORS FOLLOW ALBULA'S VERSION (Ron, 2026-10-20, on the light-blue CSF: "programmatically change to v4 so
 * I dont have to do it manually for every case"). A segmentation whose every known segment has the color some version
 * of Albula's scheme gives it was colored by Albula, not by a person: it is shown in the scheme in force. Colors a
 * person or another program chose (any segment off every version) are kept, as Ron's rule of 2026-09-25 says. Returns
 * the version the colors match, newest first, or undefined.
 */
export function albulaVersionOf(segs: readonly SchemeSegment[]): number | undefined {
  for (const { version } of [...PALETTES].reverse()) {
    const want = atPaletteVersion(version, () => schemeColors(segs));
    if (!want.some((w) => w)) return undefined;   // the scheme knows none of them: not Albula's colors
    if (segs.every((s, i) => !want[i] || deltaE(to255(s.color), to255(want[i]!)) < SAME)) return version;
  }
  return undefined;
}


