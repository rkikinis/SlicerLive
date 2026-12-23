// A NETWORK'S STRUCTURES NAMED, COLORED AND CODED AS ALBULA DOES IT, ONE PLACE FOR THE PAGE AND THE SERVER
// (AI-AT-IMPORT-PLAN.md in version 2's folder, build step 3, service 6; its critic, finding 18). Until 2026-12-16 these steps
// lived only in the page's list of open segmentations (open-segmentations.ts: `#namedFromFile`, `useAlbulaColors`,
// `toSave` with `codesOf`). The import job makes results on the server with no page open, and its saves must be what a
// page save of the same result writes, name for name, color for color, code for code; so the steps are here, plain
// functions of what they are handed, and the page's methods call them.
//
// THE STEPS, as a result opened in the AI segmentations panel and then saved goes through them:
//   1. NAMED FROM ITS FILE (version 1's naming at a load, render/demos/load-panel.ts at the branch v1, :870-925): each
//      structure by what the catalog knows it to be, by its file's label, FreeSurfer's table first when the model numbers
//      as FreeSurfer does; the catalog's name, else the file's label; the catalog's key kept (`structure`).
//   2. ALBULA'S COLORS (version 1's useCurrentColors): the color scheme's color for every structure it knows, where it
//      differs to the eye from the file's; the others keep the file's color (gray when the file gives none).
//   3. CODED FOR A SAVE (version 1's codesFromCatalogueOrFile, render/demos/slicer-app.ts at the branch v1, :681-693): the
//      catalog's codes by the structure's key, else its name, in its terminology; else the type, modifier and category its
//      file carried; else none. The network's own name for each kept (`networkName`); the code tables of the network's
//      naming (`codeTablesFor`); the network as the algorithm, AUTOMATIC.
// The color scheme is the one in use where they run: the page's, or the one asked (`atPaletteVersion`).

import { type SchemeSegment, SAME, schemeColors } from "./anatomy/scheme-colors.ts";
import { deltaE } from "./anatomy/segment-colours.ts";
import type { Terminologies } from "./anatomy/terminology.ts";
import { codesFor, codeTablesFor, freesurferStructureByName, lookupStructure, usesFreesurferNumbering } from "./anatomy/segment-naming.ts";

type Rgb = [number, number, number];

/** Step 1: a structure of a network's (or a file's) result named as Albula names it: the catalog's name and key for its
 *  file's `label`, the label itself when the catalog does not know it. `model`: the network, which says whether it numbers
 *  as FreeSurfer does. */
export function nameFromFile(label: string, model: string, terms?: Terminologies): { name: string; key?: string } {
  const byValue = model ? usesFreesurferNumbering(model) : false;
  const known = byValue ? (freesurferStructureByName(label) ?? lookupStructure(label, undefined, terms)) : lookupStructure(label, undefined, terms);
  return { name: known?.name ?? label, ...(known?.key ? { key: known.key } : {}) };
}

/** A color from 0 to 1 as 0 to 255, as the scheme compares them. */
const to255 = (c: readonly number[]): Rgb => [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)];

/** Step 2: the structures whose color Albula's scheme changes, with the scheme's color: those it knows, where the color now
 *  differs from it to the eye (`SAME`). The others are left as they are. */
export function albulaColorChanges(segs: readonly SchemeSegment[], terms?: Terminologies, context?: string): { value: number; color: Rgb }[] {
  const want = schemeColors(segs, terms, context);
  return segs.flatMap((x, i) => want[i] && deltaE(to255(x.color), to255(want[i]!)) >= SAME ? [{ value: x.labelValue, color: want[i]! }] : []);
}

/** Step 3: a structure's codes for a save: the catalog's for `label` (a structure's key or name) in `context`; else the
 *  type, modifier and category its file carried (`fileCodes`); else none. */
export function codesOf(label: string, context: string | undefined, terms: Terminologies | undefined, fileCodes: unknown): { code?: string; type?: string; mod?: string; category?: string } {
  const c = codesFor(label, context, terms);
  if (c.code) return c;
  const f = (fileCodes && typeof fileCodes === "object" ? fileCodes : {}) as Record<string, { scheme?: string; value?: string; meaning?: string } | undefined>;
  if (!f.type?.scheme || !f.type.value) return c;
  return {
    code: `${f.type.scheme}:${f.type.value}`,
    ...(f.type.meaning ? { type: f.type.meaning } : {}),
    ...(f.modifier?.meaning ? { mod: f.modifier.meaning } : {}),
    ...(f.category?.meaning ? { category: f.category.meaning } : {}),
  };
}

/** One structure as a save writes it. */
export interface StructureForSave { labelValue: number; name: string; color: Rgb; code?: string; type?: string; mod?: string; category?: string; networkName?: string }

/** Step 3 for one structure: its number, name, color, its codes (by its catalog key, else its name; else its file's), and
 *  the network's own name for it when a network made it. */
export function structureForSave(x: { value: number; name: string; color: Rgb; kept: Record<string, unknown> }, context: string | undefined, terms: Terminologies | undefined): StructureForSave {
  const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const networkName = text(x.kept.networkName);
  return { labelValue: x.value, name: x.name, color: x.color, ...codesOf(text(x.kept.structure) ?? x.name, context, terms, x.kept.fileCodes), ...(networkName ? { networkName } : {}) };
}

/** The code tables of a network's naming, for a save (none: the writer's generic code). */
export function codeTablesOf(task: string | undefined): string[] {
  return codeTablesFor(task);
}

/** A network's structures as its result file gives them: each one's number in the label map, its label there, and its color
 *  (0 to 1) when the file gives one. */
export interface NetworkStructure { value: number; name: string; color?: Rgb }

/** A network's result made ready to save: its structures named, colored and coded; the network as the algorithm; the code
 *  tables. */
export interface NetworkResultForSave { structures: StructureForSave[]; algorithmName: string; algorithmType: "AUTOMATIC"; codeTables?: string[] }

/**
 * ALL THREE STEPS for a network's result, as the AI segmentations panel opens it (ai-segmentations/page/open-result.ts: each
 * structure's file label and network name its label, its file's color or gray) and a page save then writes it, with Albula's
 * colors applied as the opening applies them: in the color scheme in use, with the built-in terminologies (`terms`: any
 * others loaded).
 */
export function networkResultForSave(network: string, structures: readonly NetworkStructure[], terms?: Terminologies): NetworkResultForSave {
  const named = structures.map((s) => {
    const n = nameFromFile(s.name, network, terms);
    return { value: s.value, name: n.name, color: (s.color ?? [0.5, 0.5, 0.5]) as Rgb, kept: { fileLabel: s.name, networkName: s.name, ...(n.key ? { structure: n.key } : {}) } as Record<string, unknown> };
  });
  const changes = new Map(albulaColorChanges(named.map((x) => ({
    labelValue: x.value, name: x.name, color: x.color,
    ...(typeof x.kept.structure === "string" ? { structure: x.kept.structure } : {}), fileLabel: x.kept.fileLabel as string,
  })), terms).map((c) => [c.value, c.color]));
  const tables = codeTablesOf(network);
  return {
    structures: named.map((x) => structureForSave({ ...x, color: changes.get(x.value) ?? x.color }, undefined, terms)),
    algorithmName: network, algorithmType: "AUTOMATIC", ...(tables.length ? { codeTables: tables } : {}),
  };
}
