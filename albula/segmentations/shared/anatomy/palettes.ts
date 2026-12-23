// VERSION 2'S COPY (step 6 piece 4, second part, 2026-11-21; Ron: "Version 2 needs to be selfcontained. What you need from
// v1 you take and copy"), of version 1's logic/anatomy/palettes.ts at commit e79c74d (version 1's code as kept in logic/; the branch v1 holds the same, but for comments in segment-naming.ts). Changed: two comments reworded (they named version 1's workspace and versions in a form version 2's code may not
// use: names.test.ts).
// Version 1's header follows.
//
// THE COLOR SCHEMES, BY VERSION. Ron, 2026-09-25: "All of these settings should be versioned. That makes it easier to
// get back to a particular state. Our current colors are v1 and Mike's scheme is v2 and so on."
//
// v1 is what Albula did until 2026-09-25: the catalog's published color, the oxygenation rule for vessels and heart
// chambers (vessel-colour.ts), the asserted overrides (overrides.ts), and the resolver that moves colors a viewer
// cannot tell apart (segment-colours.ts). It has no table of its own -- it IS those rules -- so choosing v1 simply
// turns every later table off.
//
// v2 is Michael Halle's tissue palettes (illustration style, 2026-09-24): each structure is a tissue, each tissue a
// color, neighbors of one tissue told apart by shade. Ron: "Let's go with his. He has a better eye for this kind of
// things." With Albula's corrections for structures that touch (version 1's palette tool: larger steps, a ladder
// of its own for pale tissues, ribs warmer than vertebrae, a few ladder moves), measured on 97 touching pairs: 54
// below the "cannot tell apart" line before, 3 just under it (8.4-8.5) after. A structure v2 does not know keeps its
// v1 color. A new version is a new table and a new entry below; the old ones stay, so any state can be got back.
//
// v3 is v2 with the spine in v1's colors (Ron, 2026-09-26, for a picture: "temporarily the spine in the colors that we
// had before adopting Mikes scheme"). The spine is the vertebral column as TA2 has it -- every vertebra, the sacrum, the
// coccyx -- and the intervertebral discs; v3 leaves them out of v2's table, so v1's rules color them, and keeps v2's
// finishes for everything. A variant for a picture, not a successor: it is not the default (`forPictures`).
//
// v4 is v2 with FreeSurfer's cerebrospinal fluid in light blue (Ron, 2026-10-20: "I would prefer light blue for the
// csf"): FreeSurfer's CSF is 60/60/60, a dark gray that cannot be seen on Albula's dark background; Slicer's own anatomy
// table gives CSF this blue (GenericAnatomyColors, CSF_space 85/188/255). The FreeSurfer table (freesurfer.json) keeps
// FreeSurfer's own colors, so versions 1 to 3 give the gray they always gave, and Settings can choose them back (critic
// 2026-10-20, finding 11: the blue had been written into the FreeSurfer table, every version at once).
import v2 from "./palette-v2.json" with { type: "json" };

export interface PaletteVersion { version: number; name: string; date: string; forPictures?: boolean }

export const PALETTES: readonly PaletteVersion[] = [
  { version: 1, name: "Albula's first colors (catalog, oxygenation, separated)", date: "2026-09-24" },
  { version: v2.version, name: v2.name, date: v2.date },
  { version: 3, name: "v2 with the spine in v1's colors (for a picture; back to the newest at the next start)", date: "2026-09-26", forPictures: true },
  { version: 4, name: "v2 with the cerebrospinal fluid in light blue", date: "2026-10-20" },
];

/** The newest scheme meant for everyday use: the default. A variant for pictures is never it. */
export const LATEST_PALETTE = PALETTES.filter((p) => !p.forPictures).at(-1)!.version;

/** The spine as v3 takes it back to v1: vertebrae (either spelling), sacrum, coccyx, intervertebral discs. */
const SPINE = /^(vertebra|vertebrae)(_|$)|^(sacrum|coccyx|intervertebral_discs?)$/;
const withoutSpine = <T>(t: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(t).filter(([k]) => !SPINE.test(k)));

/** v4's changes to v2, by the structure's key (FreeSurfer's own name for a FreeSurfer structure). */
const V4_CHANGES: Record<string, number[]> = { CSF: [85, 188, 255] };

const TABLES: Record<number, Record<string, number[]>> = {
  [v2.version]: v2.colors as Record<string, number[]>,
  3: withoutSpine(v2.colors as Record<string, number[]>),
  4: { ...(v2.colors as Record<string, number[]>), ...V4_CHANGES },
};

let current = LATEST_PALETTE;

/** The version new colors come from. Set from Settings at start; a test may set it. */
export function paletteVersion(): number { return current; }
export function setPaletteVersion(v: number): void {
  const was = current;
  current = PALETTES.some((p) => p.version === v) ? v : LATEST_PALETTE;
  // Panels that show the scheme ("Use Albula's colors") redraw when it changes (Ron, 2026-09-26, choosing v3 in
  // Settings: "Nothing happens" -- the Segmentations panel kept its old view until something else redrew it).
  if (current !== was) globalThis.dispatchEvent?.(new Event("sl-palette-changed"));
}

/**
 * THE SCHEME AT START: a version made for a picture is temporary (Ron, 2026-09-26: "temporarily the spine in the colors
 * that we …"), so a setting left on one returns to the newest regular version at the next start (Ron, 2026-10-20, left
 * on v3 when v4 brought the light-blue CSF: "programmatically change to v4"). `moved` says the setting is to be written.
 * A VERSION THIS BUILD DOES NOT KNOW (a newer build's, critic 2026-10-20, section 11) is not one for a picture: this
 * build draws with its newest and leaves the setting as it is, for the build that wrote it (`unknown`).
 */
export function schemeAtStart(saved: number): { version: number; moved: boolean; unknown?: true } {
  const p = PALETTES.find((x) => x.version === saved);
  if (!p) return { version: LATEST_PALETTE, moved: false, unknown: true };
  return p.forPictures ? { version: LATEST_PALETTE, moved: true } : { version: saved, moved: false };
}

/** Run `fn` with colors taken from version `v`, without telling the panels (a comparison, not a change of scheme). */
export function atPaletteVersion<T>(v: number, fn: () => T): T {
  const was = current; current = v;
  try { return fn(); } finally { current = was; }
}

/** The same structure under the names the tables use: our catalog says vertebra_T5 / clavicle_left where
 *  TotalSegmentator's class map (and so Mike's table) says vertebrae_T5 / clavicula_left. */
function spellings(key: string): string[] {
  return [key, key.replace(/^vertebra_/, "vertebrae_"), key.replace(/^clavicle_/, "clavicula_"), ...(WHOLE[key] ? [WHOLE[key]] : [])];
}
/** A LABEL THE TABLE HAS UNDER ANOTHER NAME takes that color: several of its structures as one (MOOSE's clin_ct_all_bones,
 *  catalogue.ts ADDED -- both clavicles, both scapulae, the ribs (the color of all but the first), the vertebrae), or
 *  the same tissue as another model calls it (CADS's head tissues, below). */
const WHOLE: Record<string, string> = {
  clavicle: "clavicula_left", scapula: "scapula_left", ribcage: "rib_left_5", spine: "vertebrae",
  // CADS's head tissues (cads:head, 2026-10-31) where the table has the same tissue under another model's name: the eyeballs,
  // the head's muscles as skeletal muscle, compact bone as the bone of the skull, the CSF as FreeSurfer's (light blue from
  // v4). White and gray matter, spongy bone, scalp and blood have no tissue of their own in the table: they keep the
  // workbook's colors until Mike gives them one.
  "eye balls": "eyeball_left", "head muscles": "skeletal_muscle", "compact bone": "skull", csf: "CSF",
};

/** The color a palette version gives a structure, 0-255, or undefined where it gives none (v1: always; the rules
 *  in segment-naming.ts decide). */
export function paletteRgb(key: string | undefined, version = current): [number, number, number] | undefined {
  if (!key) return undefined;
  const t = TABLES[version];
  if (!t) return undefined;
  for (const k of spellings(key)) {
    const c = t[k];
    if (c) return [c[0], c[1], c[2]];
  }
  return undefined;
}

/**
 * A STRUCTURE'S FINISH: how its surface takes the light, from Michael Halle's tissue palettes (materials.yaml ›
 * finishes, 2026-09-24). Mike, 2026-09-25: "consider using a physically based rendering shader and the shader styles
 * that were chosen by Claude for the palette." Ron: "Mikes shading yes, if there is no significant slowdown."
 * Physically based: roughness (0 mirror, 1 chalk), the index of refraction (how much a surface reflects head-on), a
 * clear coat (the wet film on living tissue) with its own roughness, sheen (the satin of muscle), subsurface (light
 * that goes in and comes out softened), metallic (implants). Undefined where the version has no finishes (v1) or does
 * not name the structure.
 */
export interface Finish { name: string; roughness: number; ior: number; coat: number; coatRoughness: number; sheen: number; subsurface: number; metallic: number }
const FINISHES: Record<number, { finish: Record<string, string>; finishes: Record<string, Record<string, number>> }> = {
  [v2.version]: { finish: v2.finish as Record<string, string>, finishes: v2.finishes as Record<string, Record<string, number>> },
  3: { finish: v2.finish as Record<string, string>, finishes: v2.finishes as Record<string, Record<string, number>> },
  4: { finish: v2.finish as Record<string, string>, finishes: v2.finishes as Record<string, Record<string, number>> },
};
export function paletteFinish(key: string | undefined, version = current): Finish | undefined {
  if (!key) return undefined;
  const t = FINISHES[version];
  if (!t) return undefined;
  for (const k of spellings(key)) {
    const name = t.finish[k];
    const p = name ? t.finishes[name] : undefined;
    if (p) return { name, roughness: p.roughness ?? 0.5, ior: p.ior ?? 1.4, coat: p.coat ?? 0, coatRoughness: p.coat_roughness ?? 0.1, sheen: p.sheen ?? 0, subsurface: p.subsurface ?? 0, metallic: p.metallic ?? 0 };
  }
  return undefined;
}
