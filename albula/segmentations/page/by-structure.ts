// SEGMENTATIONS BY STRUCTURE (Ron, 2026-12-12, about 04:20: "managing segmentations right now is overwhelming. We have
// multiple tasks per volume, multiple volumes and multiple time points. We need to come up with a more user friendly way to
// manage visibility of segmentations"; the mockup mockups/segmentation-visibility-2026-12-12.html, "yes, that's the
// direction"; "when ready, build it"). Page code; plain functions, tested in by-structure.test.ts.
//
// ONE LIST OF STRUCTURES, whatever made them: every open segmentation's structures put together by what each structure is
// (its catalog key, else its name), so one eye reaches the liver of every network, acquisition and study at once. Each
// structure of the list remembers where it is: which segmentation, which number there. Its [2D] and [3D] (2026-12-13) reach
// the same places (slices-and-3d.ts).
//
// NOT BUILT HERE, AND WHY: the mockup's choice of one acquisition per structure (whole or cut) gave wrong results on this
// patient (its critic, qa/2026-12-12-segmentation-visibility-mockup-critic.md, findings 1-4); the views already draw each
// acquisition's outline only where the row shows that acquisition, and that stays. The question goes back to Ron.
//
// TUMOR FOLLOW-UP (Ron, 2026-12-12, about 04:10 and 04:2x; DECISIONS.md): the lymph nodes, with reference structures:
// "Vessels and muscles are typically good reference structures. In the lung the bronchus. The vessels obstruct too much"
// ("I meant lung vessels"). "keep the spine and surrounding muscles, but turn off the shoulder blades" ("rib cage off").
// "Abdomen: keep the kidney, muscles and large vessels. Pelvis keep the muscles, hipbones and femurs and the large vessels."
// The chest's large vessels and the heart stay ("I meant lung vessels"); the portal and splenic vein are left shown ("leave
// for now"); the pulmonary veins count as lung vessels (seen on screen 2026-12-12: they fill the lungs in 3D); the clavicles go with the shoulder blades (read so; to be confirmed). A lung nodule is a tumor, and is shown.
// Named "Tumor follow-up", not "Follow-up", which means the later study (critic, finding 11).

import type { SceneSegment } from "../shared/anatomy/hierarchy.ts";

/** One open segmentation's structures, as the panel reads them. */
export interface StructuresOf {
  segmentation: string;
  structures: readonly (SceneSegment & { structure?: string })[];
}

/** Where one structure of the list is: in which segmentation, under which number. */
export interface Place { segmentation: string; value: number }

/** The list: one segment per structure (numbered 1, 2, … for the tree), and where each one is. */
export interface ByStructure {
  segments: (SceneSegment & { structure?: string })[];
  places: Map<number, Place[]>;
}

/** What a structure is, for putting it together with the same one elsewhere: its catalog key, else its name. */
export const sameAs = (s: { structure?: string; name?: string; labelValue: number }) => s.structure || s.name || `#${s.labelValue}`;

/** Every open segmentation's structures, put together by what each one is. A structure is shown in the list when it is
 *  shown anywhere (its eye then reads mixed through `shownIn`). */
export function byStructure(all: readonly StructuresOf[]): ByStructure {
  const index = new Map<string, number>();
  const segments: ByStructure["segments"] = [];
  const places = new Map<number, Place[]>();
  for (const seg of all) {
    for (const s of seg.structures) {
      const key = sameAs(s);
      let n = index.get(key);
      if (n === undefined) {
        n = segments.length + 1;
        index.set(key, n);
        segments.push({ ...s, labelValue: n });
        places.set(n, []);
      } else if (s.visible) segments[n - 1] = { ...segments[n - 1], visible: true };
      places.get(n)!.push({ segmentation: seg.segmentation, value: s.labelValue });
    }
  }
  return { segments, places };
}

/** How many of a structure's places show it: all, none or some. */
export function shownIn(places: readonly Place[], visible: (p: Place) => boolean): "all" | "none" | "some" {
  const on = places.filter(visible).length;
  return on === 0 ? "none" : on === places.length ? "all" : "some";
}

/** By segmentation, the numbers of `keys`' structures (the list's numbers), to change them there in one go. */
export function placesBySegmentation(list: ByStructure, numbers: readonly number[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const n of numbers) for (const p of list.places.get(n) ?? []) out.set(p.segmentation, [...(out.get(p.segmentation) ?? []), p.value]);
  return out;
}

// Read against both a structure's key and its name, each spelling a network or a database gives it ("vertebrae_T10" from a
// fresh run, "vertebra_T10" and "T10 vertebra" from a database: the code critic of 2026-12-12, finding 1, the spine hidden).
const SHOWN_IN_FOLLOW_UP: RegExp[] = [
  /^((mediastinal|axillary|inguinal)_ln|retro)$/i, /lymph[ _]node/i,                    // the lymph nodes
  /tumou?r|lesion|nodule/i,                                                              // a tumor, a nodule (critic, finding 2)
  /^(trachea|lung_trachea_bronchia|lung_airways)$/i, /^trachea\b|bronch/i,              // the trachea and bronchi
  /vertebra|^sacrum$|spinal[ _]cord/i,                                                   // the spine
  /^(autochthon|erector[ _]spinae|transversospinalis|quadratus[ _]lumborum|deep[ _]muscle[ _]of[ _]back)/i, // along the spine
  /^(iliopsoas|psoas|gluteus)/i,                                                         // the hips' muscles
  /^kidney(_left|_right|, left|, right|s)?$/i,                                           // the kidneys
  /^(heart|aorta|superior[ _]vena[ _]cava|inferior[ _]vena[ _]cava|atrial[ _]appendage|auricular[ _]appendage|brachiocephalic|common[ _]carotid|subclavian|pulmonary[ _]artery|(common[ _])?iliac[ _](artery|arteries|vena|vein)|portal[ _]vein)/i, // heart, large vessels
  /^(hip|femur)(_left|_right|, left|, right)?$/i,                                        // hip bones, femurs
];
const HIDDEN_IN_FOLLOW_UP = /pulmonary[ _]vein|lung[ _]vessel|^blood vessel$/i; // the lung's vessels (Ron: "I meant lung vessels")

/** Shown in Tumor follow-up: the lymph nodes, a tumor, and the reference structures Ron named; everything else hidden. */
export function inTumorFollowUp(s: { structure?: string; name?: string }): boolean {
  const said = [s.structure ?? "", s.name ?? ""].filter((x) => x);
  if (said.some((x) => HIDDEN_IN_FOLLOW_UP.test(x))) return false;
  return SHOWN_IN_FOLLOW_UP.some((r) => said.some((x) => r.test(x)));
}

/** The choices of what to show, as the Show menu lists them. */
export const SHOW_CHOICES = ["Tumor follow-up", "All structures", "Nothing"] as const;
export type ShowChoice = typeof SHOW_CHOICES[number];

/** Whether a structure is shown under `choice`. */
export function shownUnder(choice: ShowChoice, s: { structure?: string; name?: string }): boolean {
  return choice === "All structures" ? true : choice === "Nothing" ? false : inTumorFollowUp(s);
}
