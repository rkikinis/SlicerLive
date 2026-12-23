// WHAT THE SEGMENTATIONS MODULE'S SERVER HALF OFFERS OTHER MODULES, posted in the core's catalog of services (declaration.ts
// says what each takes and gives back, its version and its sentence). AI-AT-IMPORT-PLAN.md in version 2's folder, service 6.

import type { Poster } from "../../catalog.ts";
import type { SegmentationsServerOffers } from "./declaration.ts";
import { atPaletteVersion, LATEST_PALETTE, schemeAtStart } from "../shared/anatomy/palettes.ts";
import { networkResultForSave } from "../shared/network-structures.ts";

/** Posts every service the module's server half offers. `scheme`: the color scheme chosen in Settings, as kept (none: the
 *  newest), read at each ask, so a change in Settings counts at once. */
export function offerSegmentations(post: Poster<SegmentationsServerOffers>, scheme: () => Promise<number | undefined>): ReturnType<Poster<SegmentationsServerOffers>> {
  return post({
    "name, color and code a network's structures": { version: 1, what: "A network's structures as the reader of its result file gives them (those with voxels, in its numbering and order: the colors are settled over them together), named, colored and coded as the page names, colors and codes a result it opens and saves (Albula's names in the built-in terminologies, the color scheme kept in Settings as the page takes it at its start, the catalog's codes), with the network as the algorithm and the code tables of its naming; refused in words for what the page refuses.", run: async (network, structures) => {
      // What the page refuses, refused in words (the critic of step 3, finding 6): a number given twice, one outside 1 to
      // 255, more than 255 structures, a color outside 0 to 1.
      const why = refusal(structures);
      if (why) throw new Error(why);
      const v = await schemeInUse(scheme);
      return { ...atPaletteVersion(v, () => networkResultForSave(network, structures)), colorScheme: v };
    } },
  });
}

/** Why the structures handed are not a result the page would open, or nothing. */
function refusal(structures: readonly { value: number; name: string; color?: readonly number[] }[]): string | undefined {
  if (!Array.isArray(structures)) return "That is not a list of structures.";
  if (structures.length > 255) return `It has ${structures.length} structures; a segmentation holds at most 255.`;
  const seen = new Set<number>();
  for (const x of structures) {
    if (!Number.isInteger(x?.value) || x.value < 1 || x.value > 255 || seen.has(x.value)) return "A structure is numbered twice, or outside 1 to 255.";
    seen.add(x.value);
    if (typeof x.name !== "string") return "A structure has no name.";
    if (x.color !== undefined && (!Array.isArray(x.color) || x.color.length !== 3 || x.color.some((c: unknown) => typeof c !== "number" || !(c >= 0 && c <= 1)))) return "A structure's color is not three numbers from 0 to 1.";
  }
  return undefined;
}

/** THE SCHEME THE PAGE USES AT ITS START with the same setting (scheme.ts startScheme): the one kept; one made for a
 *  picture, or one this Albula does not know, the newest; none kept, the newest. A page where the person chose a scheme for
 *  a picture this session draws in it until the next start; a save on the server uses the scheme of the start (the critic of
 *  step 3, finding 3). */
export async function schemeInUse(scheme: () => Promise<number | undefined>): Promise<number> {
  const saved = await scheme();
  return saved === undefined ? LATEST_PALETTE : schemeAtStart(saved).version;
}
