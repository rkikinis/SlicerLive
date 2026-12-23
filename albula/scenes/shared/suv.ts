// A PET SCAN'S SUV FACTOR FROM THE HEADER ALBULA KEEPS (PET-CT-PLAN.md piece 1, minimal; done 2026-12-16 for the nightly
// critic of 2026-12-15, finding 3: Ron's answer of 2026-12-15, 22:48, "3 b", is SUV 0 to 5, and the projection drew 0 to
// the scan's 99.9th percentile). Shared code of the Scenes module, which offers a PET scan's In 3D Volume today; it moves to
// the PET module when that is made (PET-CT-PLAN.md, "Where it lives").
//
// STEVE'S CODE DOES THE ARITHMETIC, UNCHANGED (steve/logic/pet/suv.ts, his QIBA vendor-neutral method, which refuses rather
// than guesses): this file only turns what Albula's copy keeps into his fields, and his reasons into sentences.
// - What the copy keeps (core/zarr-copy.ts `kept`): the attributes every slice shares, and each slice's own (its acquisition
//   time). The radiopharmaceutical's dose, half-life and start time are inside the Radiopharmaceutical Information Sequence
//   (0054,0016); its first item is lifted to the top, as his fields want them.
// - Not read yet (the plan's piece 1 in full): GE's private post-injection time (0009,100d, creator GEMS_PETD_01) and
//   Philips's private scale factors (7053,1000 and 7053,1009): the copy's attributes do not keep private ones; they are in
//   the kept files' headers, which the server reads. Without them his code refuses where it needs them, said in words.
//
// The factor turns the scan's own values (Bq/mL for Units BQML) into SUV by body weight (g/mL): SUV = value x factor.

import { type PetInstanceMeta, petDisplayUnits, seriesSuvFactor } from "../../steve/logic/pet/suv.ts";

/** The SUV factor, or why there is none, in words for the person. */
/** `unit`: without SUV, the unit of the scan's own values as Steve's petDisplayUnits names it ("Bq/mL" for a NAC stored in
 *  BQML; PET-CT-PLAN.md piece 4: "otherwise the unit Steve's code gives"); none when the header was not kept. */
export type SuvOf = { factor: number } | { why: string; unit?: string };

/** What a copy keeps of a scan's header (core/zarr-copy.ts): the attributes its slices share, and each slice's own, by
 *  keyword, as the copy holds them (each slice's under its format's name, `dicom`). */
export interface KeptHeader {
  tags: Record<string, unknown>;
  slices: Record<string, unknown>[];
}

const str = (v: unknown): string => Array.isArray(v) ? String(v[0] ?? "") : v === undefined || v === null ? "" : String(v);
const num = (v: unknown): number | undefined => {
  const x = Array.isArray(v) ? v[0] : v;
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const list = (v: unknown): string[] => Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split("\\") : [];

/** Steve's fields for each slice, from what the copy keeps: the slice's own attributes over the shared ones, the
 *  radiopharmaceutical's first item lifted to the top. */
export function petInstances(kept: KeptHeader): PetInstanceMeta[] {
  const seq = kept.tags.RadiopharmaceuticalInformationSequence;
  const rp = (Array.isArray(seq) && seq[0] && typeof seq[0] === "object" ? seq[0] : {}) as Record<string, unknown>;
  const slices = kept.slices.length ? kept.slices : [{}];
  return slices.map((own) => {
    const sl = (own && typeof own === "object" && "dicom" in own ? (own as { dicom: Record<string, unknown> }).dicom : own) ?? {};
    const t: Record<string, unknown> = { ...kept.tags, ...rp, ...sl };
    const m: PetInstanceMeta = {
      CorrectedImage: list(t.CorrectedImage),
      Units: str(t.Units),
      DecayCorrection: str(t.DecayCorrection),
      RadionuclideHalfLife: num(t.RadionuclideHalfLife) ?? NaN,
      RadionuclideTotalDose: num(t.RadionuclideTotalDose) ?? NaN,
      SeriesDate: str(t.SeriesDate),
      SeriesTime: str(t.SeriesTime),
      AcquisitionDate: str(t.AcquisitionDate),
      AcquisitionTime: str(t.AcquisitionTime),
    };
    const weight = num(t.PatientWeight), size = num(t.PatientSize);
    if (weight !== undefined && weight > 0) m.PatientWeight = weight;
    if (size !== undefined && size > 0) m.PatientSize = size;
    if (str(t.PatientSex)) m.PatientSex = str(t.PatientSex);
    if (str(t.RadiopharmaceuticalStartTime)) m.RadiopharmaceuticalStartTime = str(t.RadiopharmaceuticalStartTime);
    if (str(t.RadiopharmaceuticalStartDateTime)) m.RadiopharmaceuticalStartDateTime = str(t.RadiopharmaceuticalStartDateTime);
    if (str(t.SUVType)) m.SUVType = str(t.SUVType);
    const frt = num(t.FrameReferenceTime), afd = num(t.ActualFrameDuration);
    if (frt !== undefined) m.FrameReferenceTime = frt;
    if (afd !== undefined) m.ActualFrameDuration = afd;
    return m;
  });
}

/** Each of Steve's reasons as a sentence a resident reads ("No SUV: ..."), by its words in suv.ts; one not known here is
 *  said with his words. */
export function suvReasonInWords(reason: string): string {
  const say = (s: string) => `No SUV: ${s}.`;
  // NAMING ONLY THE CORRECTION MISSING (the SUV critic of 2026-12-16, finding 1: a NAC, decay-corrected and not for
  // attenuation, was told it was corrected for neither). His reason lists the scan's corrections.
  const corr = /not attenuation- and decay-corrected \(CorrectedImage = (.*)\)/.exec(reason);
  if (corr) {
    const has = corr[1].split(",").map((x) => x.trim());
    const attn = has.includes("ATTN"), decy = has.includes("DECY");
    return say(!attn && decy ? "the scan is not corrected for attenuation (a NAC scan)" : attn && !decy ? "the scan is not corrected for decay" : "the scan is not corrected for attenuation or decay");
  }
  if (/^DecayCorrection is/.test(reason)) return say("the scan's values are not decay-corrected to the start of the scan");
  if (/PatientWeight is missing/.test(reason)) return say("the scan does not record the patient's weight");
  if (/no usable scan time/.test(reason)) return say("the scan does not record when it was acquired");
  if (/no usable radiopharmaceutical start time/.test(reason)) return say("the scan does not record when the tracer was injected");
  if (/RadionuclideHalfLife/.test(reason)) return say("the scan does not record the tracer's half-life");
  if (/RadionuclideTotalDose/.test(reason)) return say("the scan does not record the dose injected");
  if (/decay time is negative/.test(reason)) return say("the injection time recorded is after the scan (often a study that crosses midnight)");
  if (/Philips private group/.test(reason)) return say("this scanner stores counts, and Albula cannot convert them yet");
  if (/SUV Type/.test(reason)) return say("the scan's own SUV is not by body weight");
  const units = /^Units "(.*)" are not convertible/.exec(reason);
  if (units) return say(units[1] ? `the scan's values are in a unit that does not convert to SUV (${units[1]})` : "the scan does not say what unit its values are in");
  if (reason === "no instances") return say("the scan holds no slices");
  return say(`the scan's header does not allow it (${reason})`);
}

/** The scan's SUV factor (by body weight, g/mL per unit of its values), or why there is none, from Steve's code. */
export function suvOf(kept: KeptHeader | undefined): SuvOf {
  if (!kept) return { why: "No SUV: Albula did not keep this scan's PET details (weight, dose, times)." };
  const inst = petInstances(kept);
  const r = seriesSuvFactor(inst);
  if (r.ok && Number.isFinite(r.suvbw) && r.suvbw > 0) return { factor: r.suvbw };
  const label = petDisplayUnits(inst).label;
  return { why: suvReasonInWords(r.ok ? "the factor is not a positive number" : r.reason), ...(label && label !== "value" ? { unit: label } : {}) };
}

/** THE PROJECTION'S RANGE OF A PET SCAN (Ron's answer 3 of 2026-12-15: "SUV 0 to 5"): SUV 0 to 5 in
 *  the scan's own values. */
export const SUV_DRAWN: readonly [number, number] = [0, 5];

/** A value in SUV as the readout says it: two digits after the point, "4.21 SUV (body weight)" (PET-CT-PLAN.md piece 4). */
export function suvReading(suv: number): string {
  return `${Number.isFinite(suv) ? suv.toFixed(2) : "?"} SUV (body weight)`;
}
