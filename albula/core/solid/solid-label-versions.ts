// VERSION 2'S COPY (step 6 piece 3a, 2026-11-22; Ron: "V1 is your reference"; "Version 2 needs to be selfcontained"), of version
// 1's render/solid-label-versions.ts at the tip of the branch v1 (2f03a08). Changed: one comment names version 1's document without its workspace path (names.test.ts). Version 1's
// header follows. SINCE 2026-11-25 THE NEWEST IS NOT NECESSARILY WHAT ALBULA STARTS WITH (START_SOLID_LABELS below: Fast,
// v3 then v7, from 2026-11-25; Smooth, v8, from 2026-11-27, about 16:00; Fast, v7, again and alone since that evening),
// whatever the header's last sentence says.
//
// WHICH LABELS THE SOLID LOOK DRAWS WITH, BY VERSION. Ron, 2026-09-25: "Please make sure that this and everything else
// is as modular as possible and also versioned." Like the shading (shading-versions.ts): each version is a number, the
// old ones stay, the newest is the default.
//
//   v1  the labels as painted, 2026-09-23. The solid look finds a structure where the blurred copy of its labels crosses
//       one half, but near an edge it also reads the labels themselves (a structure too thin for the blur, the structure
//       under or just ahead); where the two disagree the edge shows short dark dashes and slivers ("ants").
//   v2  labels that agree with the blurred copy, 2026-11-01: inside the blurred surface each voxel draws as the
//       structure painted there, or the nearest painted one within 2 voxels; outside it, as nothing
//       (solid-smooth.ts AGREE_WGSL). The labels themselves are not changed; the 3D view draws from a copy. Ron, on the
//       three columns (3d-ants-plan-2026-10-31.md): "Middle column". Bone thinner than the blur keeps is not drawn: on the
//       0.25 mm CBCT 2.0 % of the labeled bone, on the 0.977 mm Prisma CT 7.6 % (about a quarter in the orbits).
//       SO ONLY WHERE LITTLE IS LOST (Ron, 2026-11-01: "For now your recommendation"): each field counts the visible
//       painted voxels outside its smoothed copy, and above MAX_LOST of them draws the labels as painted (v1) instead.
//       The share is over the whole segmentation: a mostly thick skull could pass while its thinnest walls still go.
//   v3  ONE RULE FOR EVERYTHING, 2026-11-01 (Ron: "If possible I would like to have one rule set for everything"; on the
//       blur's width, "Blurr 1-1-1 looks best"; "3.5 pixel size is anisotropy"; "Yes"): agreeing labels for every field,
//       no 5 % switch, and the blur chosen from the voxels' anisotropy (slice spacing over pixel spacing): one five-tap
//       pass across the slices and (anisotropy / 2)^2 passes, rounded, at least one, along each finer axis. Near-cubic
//       voxels get 1-1-1 (the CBCT, the Prisma CT, FastSurfer, C3N-01524), anisotropy 3.5 today's 3-3-1, 4.4 5-5-1. What
//       the wide blur dropped (C3N-01524's airways and lung vessels alone 16.5 %, 7.0 % with 1-1-1; the Prisma orbits 25
//       %, 8.4 %) mostly comes back. WHAT GOES IS MORE THAN "ONE VOXEL THICK" (critic 2026-11-06, findings 1, 2; the table in
//       version 1's docs/SOLID-LOOK.md): anything one slice deep, however wide; a 2 x 2 rod on cubic voxels; a ball of radius 3 mm on
//       0.68 / 3 mm voxels, of 5 mm on 0.625 / 5 mm. Said per structure on the status line (livescene.ts sayNotDrawn).
//   v4  BORDERS FROM THE NETWORK'S SCORES, 2026-11-22 (version 2; Ron: "Scores only"; SCORES-PLAN.md in version 2's
//       folder): as v3, and where a segmentation has a ranked store (Mike Halle's, haversack's), the solid look places the
//       border between two of its structures on the outer surface by the store's junction (its renderer rule 9, without
//       its filtering at one pixel's width: a hard switch), not by the nearest voxel's label (colorize-field.ts
//       score_side). A segmentation without one draws as v3; so do walls between two shown structures.
//   v5  OUTER SURFACES FROM THE NETWORK'S SCORES, 2026-11-22 (version 2; Ron, 15:02: the network's exact voxels kept as the
//       data, the smooth look from the scores; 17:57, "yes", after the picture qa/pictures/2026-11-22-outlines-*.png in
//       version 2's folder): as v4, and where the store has the distance to the nearest surface, a structure of that
//       segmentation meets what is not it where the distance, signed by the network's winner (its own, on its grid; critic
//       2026-11-22, qa/2026-11-22-solid-v5.md, finding 1), crosses zero (between the voxels;
//       colorize-field.ts score_phi, score_class_at), instead of where the smoothed copy of the labels crosses one half. LIT
//       AS v4, by the smoothed copy's normal (Ron, 2026-11-22: "C"; lit by the distance's own slope, thin vessels showed
//       bumps: qa/pictures/2026-11-22-v5-lung-vessels-compare.png in version 2's folder). Walls between two shown
//       structures, and segmentations without a store or without the distance, draw as v4.

//   v6  LIT BY THE NETWORK'S SCORES, 2026-11-24 (version 2; Ron, about 15:00, on qa/pictures/2026-11-24-nephrogenic-total-
//       four-ways.jpg in version 2's folder: "#4 is by far the best looking rendering"): as v5, and a surface placed by the
//       scores' distance is also lit by it, not by the smoothed copy. v5 lit a surface placed by the scores with the normal
//       of the smoothed labels, which is another surface: on large structures that drew ripples over bone, muscle and
//       bladder (the picture's 2). The distance's slope at the point alone (the picture's 3; "B" of 11-22) shows the
//       scores' grid and bumps on thin vessels. THE NORMAL (colorize-field.ts score_nrm): the difference, over a width
//       either side of the point along each axis, of the distance OUTSIDE EVERYTHING THE FIELD DRAWS (nothing inside a
//       shown structure; the store's distance elsewhere). The store's distance is to the nearest surface of the whole
//       label map, the borders between shown structures included: taken inside them too, the light drew a groove along
//       the border of two touching structures (critic 2026-11-24, qa/2026-11-24-solid-v6.md in version 2's folder,
//       finding 1; the experiment Ron chose from had it). THE WIDTH: a voxel and a half of the scores' largest spacing,
//       at most four fifths of the distance's truncation (haversack: twice the smallest spacing, so on unequal spacings
//       the truncation decides). WHERE THAT DIFFERENCE IS SMALL against the width (a pit narrower than it; the last two
//       millimeters of the scores' grid), the smoothed copy's normal, v5's light, takes over by degrees. Known: a scored
//       structure beside one without scores shows the two kinds of light on one surface; a hidden structure thinner than
//       the width, lying against a shown one, bends the light there (its far border is within the width).
//   v7  SMALL STRUCTURES WHOLE, 2026-11-26 (version 2; Ron, on case_0164's inguinal lymph nodes, which v3 drew a third to
//       three quarters smaller and of which it dropped the two smallest, while v1 and v2 drew all twelve whole: "a"; version
//       2's DECISIONS.md, TRACKING-LIST item 26, qa/2026-11-26-lymph-nodes-3d/): as v3, and each structure whose visible
//       painted voxels lie outside the smoothed copy by more than MAX_LOST is drawn as painted at its own voxels (v2's
//       rule, but per structure, not per segmentation; solid-smooth.ts AGREE_WGSL `keep`). The others keep their clean
//       edges. Dashes are possible along the edges of a structure drawn as painted. The fast way since that day.
//   v8  as v6, with v7's rule for the structures v6 draws from their voxels: the smooth way since that day.
//   RETIRED, 2026-11-28 (Ron: "decision A", the AI model's scores taken out; version 2's SCORES-PLAN.md, "Taken out"): v4,
//       v5, v6 and v8, the versions drawn from the scores. They stay listed here for the record; none can be chosen, and
//       the newest that can is v7.

export interface SolidLabelsVersion { version: number; date: string; label: string; what: string; /** Taken out, and why: it cannot be chosen. */ retired?: string }
export const SOLID_LABELS: readonly SolidLabelsVersion[] = [
  { version: 1, date: "2026-09-23", label: "As painted", what: "As painted: every painted voxel can show, thin bone included, with dashes along some edges." },
  { version: 2, date: "2026-11-01", label: "Clean edges where little is lost", what: "Clean edges where they cost little of the structure; as painted elsewhere." },
  { version: 3, date: "2026-11-01", label: "Clean edges", what: "Clean edges everywhere: no dashes along the edges. What is thin or small against the voxels is not drawn, more on thick slices." },
  { version: 4, date: "2026-11-22", label: "Borders from the network's scores", what: "As v3; where a segmentation has the network's scores (Mike Halle's ranked store), the border between two of its structures on the surface is where the network placed it, between the voxels, instead of on the voxels' faces.", retired: "2026-11-28: drawn from the AI model's scores, which were taken out" },
  { version: 5, date: "2026-11-22", label: "Surfaces from the network's scores", what: "As v4; where a segmentation's scores hold the distance to the nearest surface, its structures' outer surfaces are where the network placed them, between the voxels, instead of where a smoothed copy of the voxels puts them; lit as v4.", retired: "2026-11-28: drawn from the AI model's scores, which were taken out" },
  { version: 6, date: "2026-11-24", label: "Lit by the network's scores", what: "As v5; a surface the network's scores place is also lit by them, instead of by the smoothed labels: no ripples on large structures, no groove where two structures touch.", retired: "2026-11-28: drawn from the AI model's scores, which were taken out" },
  { version: 7, date: "2026-11-26", label: "Clean edges, small structures whole", what: "As v3; a structure the clean edges would cut by more than 5 % of its voxels is drawn as painted, so small structures (lymph nodes) are not drawn smaller than they are; dashes are possible along their edges." },
  { version: 8, date: "2026-11-26", label: "Smooth, small structures whole", what: "As v6, and v7's rule for the structures it draws from their voxels.", retired: "2026-11-28: drawn from the AI model's scores, which were taken out" },
];
export const LATEST_SOLID_LABELS = SOLID_LABELS.filter((s) => !s.retired).at(-1)!.version;

/** THE VERSION FROM THE VOXELS (once "Fast", the 3D view's settings, Anatomy in 3D; that choice is gone): v7 since 2026-11-26 (v3 with small
 *  structures whole; above), v3 before. It was the version Albula started with from 2026-11-25 to 2026-11-27 (Ron,
 *  2026-11-25: on a lymph node case "it is slower to a point that it is useless ... 7fps", the frozen app 25; measured the
 *  same day in the Dock app's engine: drawing a whole-body segmentation from its scores takes four times as long as from
 *  its voxels, 122 ms against 32 zoomed in, v6 against v3; version 2's qa/2026-11-25-0164-slow.md). */
export const FAST_SOLID_LABELS = 7;

/** THE VERSION ALBULA STARTS WITH, AND THE ONLY ONE SINCE 2026-11-27, EVENING: v7, clean edges, small structures whole
 *  (Ron, 2026-11-26). Ron, about 20:20, on the heart's chambers drawn from the network's blocks beside its coronaries
 *  drawn from its scores: "v2 is piling nearest neighbor and smoothing artefacts. I like the v1 version better, both
 *  conceptually and by looks"; "yes. go back to v1". AI results are made smooth by the segmentation server again
 *  (ai-segmentations/server/run.ts, `interp: linear`), as version 1's were, and every segmentation is drawn one way, as
 *  version 1 drew them (its v3, with v7's rule for small structures). Smooth (the scores, v8) is no longer offered, and
 *  since 2026-11-28 retired; it was the start from 11-27, about 16:00, Fast (v7) from 11-25. */
export const START_SOLID_LABELS = FAST_SOLID_LABELS;
let current = START_SOLID_LABELS;
const watchers = new Set<() => void>();
/** The version a field reads when it makes its solid-look textures. */
export function solidLabelsVersion(): number { return current; }
/** Whether a version draws a structure the clean edges would cut by more than MAX_LOST as painted (v7; v8, retired). */
export function paintedWhereLost(version = current): boolean { return version >= 7; }
/** Takes effect for fields made after the change; those told (onSolidLabelsVersion) make theirs again. */
export function setSolidLabelsVersion(v: number): void {
  // A version that does not exist, or a retired one: the one Albula starts with (the critic of 2026-11-25; of 2026-11-27,
  // piece 5, finding 9; 2026-11-28, the scores' versions retired).
  const next = SOLID_LABELS.some((s) => s.version === v && !s.retired) ? v : START_SOLID_LABELS;
  if (next === current) return;
  current = next;
  for (const w of [...watchers]) w();
}
/** Told when the version in use changes; returns the stop. */
export function onSolidLabelsVersion(f: () => void): () => void { watchers.add(f); return () => { watchers.delete(f); }; }

/** v2 is used for a field only when at most this share of its visible painted voxels lies outside the smoothed copy. */
export const MAX_LOST = 0.05;
/** Whether a field with these counts draws with agreeing labels or the labels as painted: v2 by MAX_LOST, v3 always. */
export function agreeKept(painted: number, outside: number, version = current): boolean {
  if (version >= 3) return true;
  return painted > 0 && outside / painted <= MAX_LOST;
}

/** v3: no more than this many passes along one axis (anisotropy about 8, e.g. 5 mm slices of 0.6 mm pixels). */
export const MAX_PASSES = 16;
/**
 * How many five-tap passes the smoothed copy takes along each of the field's axes (i, j, k), for this version and these
 * voxel spacings. v1 and v2: `fixed` (solid-smooth.ts smoothPasses, 3-3-1). v3: one along the coarsest axis; along each
 * other, (coarsest / its spacing / 2)^2, rounded, at least one.
 */
export function solidBlurPasses(spacing: readonly [number, number, number], fixed: readonly [number, number, number], version = current): [number, number, number] {
  if (version < 3 || !spacing.every((sp) => sp > 0 && Number.isFinite(sp))) return [fixed[0], fixed[1], fixed[2]];   // a spacing that is no spacing: the fixed blur (critic 2026-11-06, finding 11)
  const big = Math.max(...spacing);
  return spacing.map((sp) => sp >= big * 0.99 ? 1 : Math.min(MAX_PASSES, Math.max(1, Math.round((big / sp / 2) ** 2)))) as [number, number, number];
}
