// ORGAN UPTAKE LEFT OUT OF A PET'S PROJECTION: THE TRACER AND ITS ORGANS (Albula version 2, 2026-12-16; PET-CT-PLAN.md piece
// 10, second draft; Ron: "In PSMA, Liver spleen kidney bladder and bowel are also avid but not pathology ... The non patho
// positives change with the agent"; the mockup mockups/normal-uptake-2026-12-16.html, approved). Shared code of the Scenes
// module, which offers a PET's projection today; it moves to the PET module when that is made, with the SUV (suv.ts).
//
// THE TRACER, from inside the radiopharmaceutical sequence (its free text and its nuclide; the top-level field may say
// "Other", as the PSMA study's does: the critic of the plan, finding 11): "1007" first (PSMA-1007, cleared by the liver);
// gallium-68 with "PSMA", PSMA-11, PSMA-I&T; DCFPyL; rhPSMA (cleared by the kidneys); fluorine-18 with a bare "PSMA": not known
// (PSMA-1007 or DCFPyL); FDG; else not known.
//
// THE LISTS, each organ by TotalSegmentator's own names (ts.v2:total; the salivary glands from head_glands_cavities), from
// the guidelines (the mockup's critic, findings 1 and 7): PSMA, EANM procedure guideline / SNMMI procedure standard 2.0
// (Fendler et al., Eur J Nucl Med Mol Imaging 2023), its normal uptake and its Table 3 (the way out of the body by tracer);
// FDG, EANM procedure guidelines for tumour imaging 2.0 (Boellaard et al., Eur J Nucl Med Mol Imaging 2015;42:328).

import type { KeptHeader } from "./suv.ts";

/** The lists' version, said with them (a change of a list is a new version). */
export const ORGAN_LISTS_VERSION = 1;

export type Tracer = "psma-kidneys" | "psma-liver" | "fdg";

export const TRACERS: Record<Tracer, { label: string; guideline: string }> = {
  "psma-kidneys": { label: "PSMA, cleared by the kidneys (PSMA-11, PSMA-I&T, DCFPyL, rhPSMA-7.3)", guideline: "EANM/SNMMI PSMA guideline 2.0 (Fendler 2023)" },
  "psma-liver": { label: "PSMA, cleared by the liver (PSMA-1007)", guideline: "EANM/SNMMI PSMA guideline 2.0 (Fendler 2023), Table 3" },
  "fdg": { label: "FDG", guideline: "EANM FDG guideline 2.0 (Boellaard 2015)" },
};

/** An organ of the lists: its name for people, its structures by TotalSegmentator's names. */
export interface Organ { name: string; keys: readonly string[] }

export const ORGANS: Record<string, Organ> = {
  salivary: { name: "Salivary glands", keys: ["parotid_gland_left", "parotid_gland_right", "submandibular_gland_left", "submandibular_gland_right"] },
  liver: { name: "Liver", keys: ["liver"] },
  gallbladder: { name: "Gallbladder", keys: ["gallbladder"] },
  spleen: { name: "Spleen", keys: ["spleen"] },
  kidneys: { name: "Kidneys", keys: ["kidney_left", "kidney_right", "kidney_cyst_left", "kidney_cyst_right"] },
  bladder: { name: "Urinary bladder", keys: ["urinary_bladder"] },
  small: { name: "Small intestine", keys: ["small_bowel", "duodenum"] },
  colon: { name: "Colon", keys: ["colon"] },
  stomach: { name: "Stomach", keys: ["stomach"] },
  brain: { name: "Brain", keys: ["brain"] },
  heart: { name: "Heart", keys: ["heart", "heart_myocardium", "heart_atrium_left", "heart_atrium_right", "heart_ventricle_left", "heart_ventricle_right"] },
};

/** HOW A SAVED SCENE KEEPS THE CHOICE (core/kinds.ts leaveOut and the rest; Ron, 2026-12-16: "make the scene keep the organ
 *  uptake choice"): the tracer by its place in TRACER_ORDER plus 1 (0: the header's); the organs one bit each by their place
 *  in ORGAN_ORDER, with CHOSEN set (0: the tracer's list as it starts); the margin plus 1 (0: the default, 2). Both orders
 *  only ever grow at their ends, so an older scene keeps its meaning. */
export const TRACER_ORDER: readonly Tracer[] = ["psma-kidneys", "psma-liver", "fdg"];
export const ORGAN_ORDER: readonly string[] = ["salivary", "liver", "gallbladder", "spleen", "kidneys", "bladder", "small", "colon", "stomach", "brain", "heart"];
export const CHOSEN = 1 << 28;
export const DEFAULT_MARGIN = 2;

/** The choice as the PET's display settings keep it, read back. */
export function choiceFromNumbers(d: { leaveOut?: number; leaveOutChoice?: number; leaveOutSet?: number; leaveOutGrow?: number }, fromHeader: Tracer | undefined):
  { out: boolean; tracer?: Tracer; organsOut: Set<string>; margin: number } {
  const tracer = d.leaveOutChoice ? TRACER_ORDER[d.leaveOutChoice - 1] : fromHeader;
  const set = d.leaveOutSet ?? 0;
  const organsOut = set & CHOSEN ? new Set(ORGAN_ORDER.filter((_, i) => set & (1 << i))) : new Set(tracer ? LISTS[tracer].out : []);
  return { out: d.leaveOut === 1, tracer, organsOut, margin: d.leaveOutGrow ? d.leaveOutGrow - 1 : DEFAULT_MARGIN };
}

/** The numbers for the display settings: `tracer` chosen by hand (else 0, the header's), `organs` chosen (else 0, the list's). */
export function numbersFromChoice(c: { out: boolean; tracer?: Tracer; tracerChosen: boolean; organsOut?: ReadonlySet<string>; margin: number }):
  { leaveOut: number; leaveOutChoice: number; leaveOutSet: number; leaveOutGrow: number } {
  const set = c.organsOut ? ORGAN_ORDER.reduce((n, o, i) => (c.organsOut!.has(o) ? n | (1 << i) : n), CHOSEN) : 0;
  return { leaveOut: c.out ? 1 : 0, leaveOutChoice: c.tracerChosen && c.tracer ? TRACER_ORDER.indexOf(c.tracer) + 1 : 0, leaveOutSet: set, leaveOutGrow: c.margin === DEFAULT_MARGIN ? 0 : c.margin + 1 };
}

/** Where the bladder's margin stops (Ron, 2026-12-16: "stop it at the prostate and keep the warning"). */
export const MARGIN_STOPS: readonly string[] = ["prostate"];

/** For each tracer: the organs listed, which are left out at first, and the guideline's reference organs (uptake is graded
 *  against them: hiding them hides the yardstick). */
export const LISTS: Record<Tracer, { organs: readonly string[]; out: readonly string[]; reference: readonly string[] }> = {
  "psma-kidneys": { organs: ["liver", "gallbladder", "spleen", "kidneys", "bladder", "small", "colon", "salivary"], out: ["liver", "gallbladder", "spleen", "kidneys", "bladder", "small", "colon"], reference: ["liver", "salivary"] },
  "psma-liver": { organs: ["liver", "gallbladder", "spleen", "kidneys", "small", "colon", "bladder", "salivary"], out: ["liver", "gallbladder", "spleen", "kidneys", "small", "colon"], reference: ["spleen", "salivary"] },
  "fdg": { organs: ["brain", "heart", "kidneys", "bladder", "liver", "small", "colon", "stomach"], out: ["brain", "heart", "kidneys", "bladder"], reference: ["liver"] },
};

/** THE FAINT ZONE BY TRACER (Ron, 2026-12-16: "yes, add the faint uptake zone for PSMA"; research/organ-uptake-halo-2026-
 *  12-16.md in version 2's folder): beyond the margin, out to `grow` PET voxels, uptake below SUV `belowSuv` is left out too
 *  (the blur and the bowel's movement put uptake beyond TotalSegmentator's outline); a brighter spot stays. On the PSMA study:
 *  four fifths of the halo gone, no lesion's peak hidden. None for FDG yet (its own level to be found). */
export const FAINT: Partial<Record<Tracer, { grow: number; belowSuv: number }>> = {
  "psma-kidneys": { grow: 6, belowSuv: 4 },
  "psma-liver": { grow: 6, belowSuv: 4 },
};

/** THE SPILL-OVER BY TRACER (Ron, 2026-12-16: "yes, build the spill-over hiding for PSMA"; research/organ-uptake-halo-2026-
 *  12-16.md): the PET's blur spreads a bright organ (a kidney at SUV 66) 1-1.5 cm around it, concentrically, beyond the faint
 *  zone's level. Beyond the margin, out to `grow` PET voxels, uptake not above `times` x the organs' own uptake blurred by a
 *  Gaussian of `sigmaMm` (fitted to the halo on the PSMA study: 7 mm, FWHM 16 mm) plus the background is left out too.
 *  Background: the median uptake of at least SUV `floorSuv` (the body, not the air) outside that zone. On the PSMA study:
 *  black spots by the kidneys 109 -> 10 voxels, no lesion's peak hidden. */
export const SPILL: Partial<Record<Tracer, { grow: number; sigmaMm: number; times: number; floorSuv: number }>> = {
  "psma-kidneys": { grow: 8, sigmaMm: 7, times: 1.5, floorSuv: 0.2 },
  "psma-liver": { grow: 8, sigmaMm: 7, times: 1.5, floorSuv: 0.2 },
};

/** What no network finds, said on the fold. */
export const CANNOT = "lacrimal glands, ureters, nerve ganglia";

const textOf = (v: unknown): string => Array.isArray(v) ? v.map(String).join(" ") : v === undefined || v === null ? "" : String(v);

/** The tracer from a PET's kept header, and what the header says that it was read from (for the fold's line). */
export function tracerOf(kept: KeptHeader | undefined): { tracer?: Tracer; said: string } {
  const seq = kept?.tags.RadiopharmaceuticalInformationSequence;
  const item = (Array.isArray(seq) && seq[0] && typeof seq[0] === "object" ? seq[0] : {}) as Record<string, unknown>;
  const text = [textOf(item.Radiopharmaceutical), textOf(kept?.tags.Radiopharmaceutical)].filter((t) => t && !/^other$/i.test(t)).join(" ");
  const codes = item.RadionuclideCodeSequence, code = (Array.isArray(codes) && codes[0] && typeof codes[0] === "object" ? codes[0] : {}) as Record<string, unknown>;
  const nuclideText = `${textOf(code.CodeMeaning)} ${textOf(code.CodeValue)} ${textOf(item.Radionuclide)}`;
  // "^68^Gallium", "Ga-68", "68Ga"; "^18^Fluorine", "F-18", "18F" (the build's critic, finding 7: "^18^Fluorine" was missed).
  const nuclide = /gallium\W*68|68\W*gallium|\bga\W*68|68\W*ga\b/i.test(nuclideText) ? "gallium-68"
    : /fluorine\W*18|18\W*fluorine|\bf\W*18|18\W*f\b/i.test(nuclideText) ? "fluorine-18" : "";
  const said = `The PET's header: ${[nuclide, text ? `“${text}”` : ""].filter(Boolean).join(", ") || "no tracer named"}.`;
  const t = text.toLowerCase();
  if (/1007/.test(t)) return { tracer: "psma-liver", said };
  if (/dcfpyl|rhpsma|psma\W*11|i\s*&\s*t|i\W*and\W*t/.test(t)) return { tracer: "psma-kidneys", said };
  if (/psma/.test(t)) return nuclide === "gallium-68" ? { tracer: "psma-kidneys", said } : { said: `${said} With ${nuclide || "this nuclide"}, a PSMA tracer may be cleared by the liver or the kidneys: choose.` };
  if (/fdg|fluorodeoxyglucose|deoxyglucose/.test(t)) return { tracer: "fdg", said };
  return { said };
}

/** Names a structure may carry for a key, beside its own words (the catalog's display names: TA2's "small intestine"). */
// "Jejunum and ileum": the name the stored TotalSegmentator result carries for small_bowel (2026-12-16: unmatched, the small
// bowel was never left out; Ron: "not all of the bowel has been masked out").
const SYNONYMS: Record<string, readonly string[]> = { small_bowel: ["small intestine", "jejunum and ileum"], urinary_bladder: ["bladder"], heart: ["heart"] };

/** The words of a name or key, lowercase, in no order ("Kidney, right" and kidney_right alike). */
const words = (t: string) => t.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(" ");

/** The TotalSegmentator key a structure's name stands for: its words as the key's (or a synonym's), in any order; or the name
 *  itself when it is a key. The structures of a result opened in Albula carry the catalog's display names ("Kidney, right"),
 *  the keys staying with the Segmentations module. */
export function keyOf(name: string): string {
  const w = words(name);
  for (const o of Object.values(ORGANS)) for (const k of o.keys) if (words(k) === w || (SYNONYMS[k] ?? []).some((x) => words(x) === w)) return k;
  for (const k of MARGIN_STOPS) if (words(k) === w) return k;
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

/** The label values of `organs` in a segmentation of TotalSegmentator's organs (by key or display name), and those it lacks. */
export function labelsOf(structures: readonly { value: number; name: string }[], organs: readonly string[]): { labels: number[]; missing: string[] } {
  const byName = new Map(structures.map((s) => [keyOf(s.name), s.value]));
  const labels: number[] = [], missing: string[] = [];
  for (const o of organs) {
    const found = (ORGANS[o]?.keys ?? []).map((k) => byName.get(k)).filter((v): v is number => v !== undefined);
    if (found.length) labels.push(...found); else missing.push(o);
  }
  return { labels, missing };
}

/** Does this segmentation hold TotalSegmentator's organs (at least the liver and a kidney)? */
export function holdsOrgans(structures: readonly { name: string }[]): boolean {
  const n = new Set(structures.map((s) => keyOf(s.name)));
  return n.has("liver") && (n.has("kidney_left") || n.has("kidney_right"));
}
