// WHICH CT VOLUMES THE IMPORT JOB TAKES (AI-AT-IMPORT-PLAN.md in version 2's folder, "Which scans", build step 1; Ron,
// 2026-12-16: "Should the first import job run only TotalSegmentator (plus the glands when the head is in the scan)? yes",
// then "go ahead with the import job plan"). One rule, used by the job and, later, by the button for older studies.
// Checked by a critic (qa/2026-12-16-import-choosing-rule-critic.md) and against every CT in the databases
// (research/import-choice-list-2026-12-16.md).
//
// Chosen per VOLUME, not per series (critic 4 of the plan: 29 of 163 CT series in SlicerAlbulaMain hold 2 to 10). A volume
// is taken when:
//   - the series is CT and its files are CT images (not a secondary capture, such as a dose report);
//   - the volume is an acquisition: not a localizer, not a frame of a series in time (heart phases, bolus tracking, several
//     passes over one place);
//   - its ImageType names no reformat or rendering, as a value or as a word inside one (Siemens writes "MIP THIN",
//     "MPR THICK", "CT_SOM5 MPR"): REFORMATTED, MPR, CURVED, VRT, MIP, MINIP, PROJECTION, and the Enhanced CT's value 4
//     terms for a computed picture (DICOM PS3.3 2026c, "Image Type and Frame Type Value 4 Common": MAXIMUM, MINIMUM, MEAN,
//     RESAMPLED, STD_DEVIATION, SUBTRACTION). Not VOLUME: in an Enhanced CT it means "Set of Frames that define a regularly
//     sampled volume" (C.8.16.1.3), an ordinary acquisition, and Albula's own Enhanced CT save writes it;
//   - its ImageType names no multi-energy map (PS3.3 C.8.2.1.1.1, value 4: MAT_SPECIFIC, MAT_REMOVED, MAT_FRACTIONAL,
//     EFF_ATOMIC_NUM, ELECTRON_DENSITY, MAT_MODIFIED, MAT_VALUE_BASED, BASIS, NOISE_MAP): an iodine map or an effective
//     atomic number is not in Hounsfield units, and the network was not trained on it. A virtual monoenergetic image (VMI)
//     is in Hounsfield units and is taken;
//   - its stack is axial, read from the volume's own grid (a coronal or sagittal stack is a reformat, whatever its
//     ImageType says);
//   - it has at least 20 slices, counted from the working copy (an Enhanced CT is one file; critic 25 of the plan).
// The volume's own attributes (the working copy keeps per volume what its files share) win over the series' first file,
// which may be a scout; the first file's ImageType is used only for a volume the copy gives no kind.
//
// A DERIVED\SECONDARY volume that passes every test is taken, unless its study holds what it was made from
// (chooseInStudy): a taken acquisition on exactly the same grid (a processed copy, such as Riverain's vessel-suppressed
// series), or a taken acquisition the database records it as made from (a crop). The frame of reference alone does not
// decide: one frame of reference covers a whole visit (inspiration and expiration, the passes of a contrast study; critic
// 3). Alone, it is taken (the PSMA study's only CT in SlicerAlbulaMain is DERIVED\SECONDARY\AXIAL). When in doubt the rule
// takes: a needless run costs minutes, a missing result costs the person the organs.
//
// What it does not decide: whether the volume was already made, queued or failed (the job's own records), and which of
// two reconstructions of one acquisition to take (a question for Ron). Plain facts in, a reason in words out; nothing read
// here, so the same rule runs over a database's index or over what a service hands it.

/** The rule's version: moves when what it takes changes, so a scan remembered as failed is tried again (version 1's way). */
export const CHOOSING_RULES = 1;

/** The least slices a volume must have. */
export const MIN_SLICES = 20;

/** ImageType words that mark a reformat, a rendering or a computed picture, never an acquisition. */
export const NOT_ACQUIRED = ["REFORMATTED", "MPR", "CURVED", "VRT", "MIP", "MINIP", "PROJECTION", "MAXIMUM", "MINIMUM", "MEAN", "RESAMPLED", "STD_DEVIATION", "SUBTRACTION"] as const;

/** ImageType values of a multi-energy map that is not an ordinary CT picture (PS3.3 C.8.2.1.1.1, value 4). */
export const ENERGY_MAPS = ["MAT_SPECIFIC", "MAT_REMOVED", "MAT_FRACTIONAL", "EFF_ATOMIC_NUM", "ELECTRON_DENSITY", "MAT_MODIFIED", "MAT_VALUE_BASED", "BASIS", "NOISE_MAP"] as const;

/** SOP classes whose files are images the job can take: CT, Enhanced CT, Legacy Converted Enhanced CT. */
const CT_IMAGES = new Set(["1.2.840.10008.5.1.4.1.1.2", "1.2.840.10008.5.1.4.1.1.2.1", "1.2.840.10008.5.1.4.1.1.2.2"]);

export interface VolumeFacts {
  /** As the working copy keeps it (core/zarr-copy.ts CopyTiming.kind); absent on a series of one volume written before. */
  kind?: "acquisition" | "localizer" | "frame";
  dims: [number, number, number];
  /** Row-major 4 x 4, as the working copy keeps it. */
  ijkToRAS: number[];
  /** This volume's own ImageType and SOP class when its files share them (the working copy keeps per volume the
   *  attributes its slices share); they win over the series' first file. */
  imageType?: string;
  sopClass?: string;
  /** A frame of a series in time that the copy times by the heart (a heart rate or a delay after the R-wave). */
  heart?: boolean;
}

export interface SeriesFacts {
  modality: string;
  /** The first file's ImageType, as written ("ORIGINAL\PRIMARY\AXIAL"); absent when unknown. */
  imageType?: string;
  /** The first file's SOP Class UID; absent when unknown. */
  sopClass?: string;
  /** Its Frame of Reference UID: which volumes of a study share one space (chooseInStudy). */
  frameOfReference?: string;
  /** Its Series Instance UID, and the series the database records it as made from (chooseInStudy). */
  uid?: string;
  madeFrom?: string[];
  volumes: VolumeFacts[];
}

export type SkipReason = "not CT" | "not images" | "localizer" | "series in time" | "reformat or rendering" | "multi-energy map" | "not axial" | "no grid" | "too few slices" | "made from an acquisition";

export type Choice =
  | { chosen: true; derived: boolean; plane: "axial"; why: string }
  | { chosen: false; reason: SkipReason; why: string };

/** The plane a stack is cut in, from its grid: the axis its slices' normal points along most. */
export function stackPlane(ijkToRAS: number[]): "axial" | "coronal" | "sagittal" | undefined {
  if (ijkToRAS.length < 12) return undefined;
  const i = [ijkToRAS[0], ijkToRAS[4], ijkToRAS[8]], j = [ijkToRAS[1], ijkToRAS[5], ijkToRAS[9]];
  const n = [i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0]].map(Math.abs);
  if (!n.some((x) => x > 0) || n.some((x) => !Number.isFinite(x))) return undefined;
  const top = Math.max(...n);
  return n[2] === top ? "axial" : n[1] === top ? "coronal" : "sagittal";
}

/** The ImageType's values, upper case. */
const valuesOf = (imageType: string | undefined) => (imageType ?? "").toUpperCase().split("\\").map((w) => w.trim()).filter(Boolean);

/** Why a frame of a series in time is skipped, in words. */
function inTimeWhy(v: VolumeFacts): string {
  if (v.heart) return "A heart phase of a cardiac series.";
  if (v.dims[2] < MIN_SLICES) return "A frame of bolus tracking or test bolus.";
  return "One of several passes over the same place at different times, as contrast phases are; which one to take is not decided yet.";
}

/** Each volume of a series: taken or not, and why, in words. */
export function chooseVolumes(s: SeriesFacts): Choice[] {
  const skip = (reason: SkipReason, why: string): Choice => ({ chosen: false, reason, why });
  if ((s.modality ?? "").toUpperCase() !== "CT") return s.volumes.map(() => skip("not CT", `The series is ${s.modality || "of no modality"}, not CT.`));
  const several = s.volumes.length > 1;
  return s.volumes.map((v) => {
    const sop = v.sopClass ?? s.sopClass;
    if (sop && !CT_IMAGES.has(sop)) return skip("not images", "Its files are not CT images (a screen capture or a report).");
    // The series' first file stands in only where the copy says nothing of the volume (finding 8: it may be a scout).
    const values = valuesOf(v.imageType ?? (v.kind ? undefined : s.imageType));
    const words = values.flatMap((x) => x.split(/[\s_]+/));
    const has = (w: string) => values.includes(w) || words.includes(w);
    if (v.kind === "localizer" || has("LOCALIZER")) return skip("localizer", "A scout image, used to plan the scan.");
    if (v.kind === "frame" || (several && !v.kind)) return skip("series in time", inTimeWhy(v));
    const marked = NOT_ACQUIRED.find(has);
    if (marked) return skip("reformat or rendering", `Made from other images (ImageType says ${marked}).`);
    const map = ENERGY_MAPS.find((w) => values.includes(w));
    if (map) return skip("multi-energy map", `A multi-energy map (ImageType says ${map}), not in Hounsfield units as the network expects.`);
    const plane = stackPlane(v.ijkToRAS);
    // The database says a copy it could not read (service 1's `unreadable`), and the job keeps that series waiting; a grid
    // read but degenerate is skipped (the critic of step 2, finding 1).
    if (!plane) return skip("no grid", "Its working copy gives no usable grid.");
    if (plane !== "axial") return skip("not axial", `A ${plane} stack, made from the axial images.`);
    if (v.dims[2] < MIN_SLICES) return skip("too few slices", `${v.dims[2]} slice${v.dims[2] === 1 ? "" : "s"}, fewer than ${MIN_SLICES}.`);
    const derived = values[0] === "DERIVED" && values[1] === "SECONDARY";
    return { chosen: true, derived, plane, why: derived ? "Taken: an axial stack, though its ImageType says DERIVED\\SECONDARY." : "Taken: an axial acquisition." };
  });
}

/** Two grids the same, to a hundredth of a millimeter. */
const sameGrid = (a: VolumeFacts, b: VolumeFacts) =>
  a.dims.every((n, i) => n === b.dims[i]) && a.ijkToRAS.length === b.ijkToRAS.length && a.ijkToRAS.every((x, i) => Math.abs(x - b.ijkToRAS[i]) < 0.01);

/** Every volume of a study's series, decided together: each series by chooseVolumes, then a DERIVED\SECONDARY volume
 *  skipped where the study holds a taken acquisition (not itself derived) on exactly its grid, or one the database records
 *  it as made from. Otherwise it stands alone and is taken. */
export function chooseInStudy(study: SeriesFacts[]): Choice[][] {
  const each = study.map(chooseVolumes);
  const acquired: { series?: string; volume: VolumeFacts }[] = [];
  study.forEach((s, i) => each[i].forEach((c, k) => { if (c.chosen && !c.derived) acquired.push({ series: s.uid, volume: s.volumes[k] }); }));
  return each.map((cs, i) => cs.map((c, k): Choice => {
    if (!c.chosen || !c.derived) return c;
    const s = study[i], v = s.volumes[k];
    if (acquired.some((a) => sameGrid(a.volume, v))) return { chosen: false, reason: "made from an acquisition", why: "A processed copy: an acquisition of this study on exactly the same grid is taken." };
    if (s.madeFrom?.some((p) => acquired.some((a) => a.series === p))) return { chosen: false, reason: "made from an acquisition", why: "The database records it as made from a series of this study whose acquisition is taken." };
    return c;
  }));
}
