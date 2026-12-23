// A PET SCAN'S SUV FACTOR FROM THE HEADER ALBULA KEEPS (suv.ts; PET-CT-PLAN.md piece 1, minimal, 2026-12-16): the PSMA
// study's PET gives Steve's factor 7.892067793757008e-4 (PET-CT-PLAN.md, "On the PSMA study's PET"; the same from the real
// copy's header, checked 2026-12-16 with this adapter: 0.0007892067793757008); a missing weight, dose or time gives no SUV,
// said in words; every reason of Steve's code has a sentence.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { type KeptHeader, petInstances, suvOf, suvReasonInWords } from "./suv.ts";

/** The PSMA study's PET as its copy keeps it (SlicerAlbulaMain, series 1.3.6.1.4.1.14519.5.2.1.2645...6582, its
 *  0/zarr.json): the attributes SUV needs, as kept, and the six acquisition times its 227 slices hold (the first and the
 *  last slice's, and four between). */
function psma(): KeptHeader {
  return {
    tags: {
      Modality: "PT", SeriesDate: "19990907", SeriesTime: "123603", AcquisitionDate: "19990907",
      PatientSex: "M", PatientSize: 1.65, PatientWeight: 67,
      CorrectedImage: ["DECY", "ATTN", "SCAT", "DTIM", "RANSNG", "DCAL", "SLSENS", "NORM"],
      Units: "BQML", DecayCorrection: "START", ActualFrameDuration: 150000, RadiopharmaceuticalStartTime: "105500.00",
      RadiopharmaceuticalInformationSequence: [{
        Radiopharmaceutical: "PSMA", RadiopharmaceuticalVolume: 0, RadiopharmaceuticalStartTime: "105500.00",
        RadionuclideTotalDose: 238530000, RadionuclideHalfLife: 4068, RadionuclidePositronFraction: 0.89999997615814,
      }],
    },
    slices: ["123603", "123851", "124119", "124346", "124614", "124842"].map((t, i) => ({ dicom: { AcquisitionTime: t, InstanceNumber: 227 - i, FrameReferenceTime: 0 } })),
  };
}

const without = (k: KeptHeader, ...names: string[]): KeptHeader => {
  const tags = { ...k.tags };
  for (const n of names) delete tags[n];
  return { tags, slices: k.slices };
};
const withoutInSequence = (k: KeptHeader, name: string): KeptHeader => {
  const item = { ...(k.tags.RadiopharmaceuticalInformationSequence as Record<string, unknown>[])[0] };
  delete item[name];
  return { tags: { ...k.tags, RadiopharmaceuticalInformationSequence: [item] }, slices: k.slices };
};

Deno.test("SUV: the PSMA study's PET gives Steve's factor, 7.892067793757008e-4 (to 1e-9, relative), each slice's own time over the shared ones", () => {
  const r = suvOf(psma());
  assert("factor" in r, JSON.stringify(r));
  assert(Math.abs(r.factor / 7.892067793757008e-4 - 1) < 1e-9, String(r.factor));
  const inst = petInstances(psma());
  assertEquals(inst.length, 6);
  assertEquals([inst[0].AcquisitionTime, inst[5].AcquisitionTime, inst[0].RadionuclideTotalDose, inst[0].RadionuclideHalfLife], ["123603", "124842", 238530000, 4068]);
  // Numbers kept as text (DS, IS) are read too.
  const asText = psma();
  asText.tags.PatientWeight = "67";
  const t = suvOf(asText);
  assert("factor" in t && Math.abs(t.factor / 7.892067793757008e-4 - 1) < 1e-9);
});

Deno.test("SUV: a missing weight, dose or time gives no SUV, said in words", () => {
  const cases: [KeptHeader, string][] = [
    [without(psma(), "PatientWeight"), "No SUV: the scan does not record the patient's weight."],
    [withoutInSequence(psma(), "RadionuclideTotalDose"), "No SUV: the scan does not record the dose injected."],
    [withoutInSequence(withoutInSequence(without(psma(), "RadiopharmaceuticalStartTime"), "RadiopharmaceuticalStartTime"), "RadiopharmaceuticalStartDateTime"), "No SUV: the scan does not record when the tracer was injected."],
    [{ ...without(psma(), "SeriesTime", "SeriesDate", "AcquisitionDate"), slices: [] }, "No SUV: the scan does not record when it was acquired."],
    [withoutInSequence(psma(), "RadionuclideHalfLife"), "No SUV: the scan does not record the tracer's half-life."],
    [{ ...psma(), tags: { ...psma().tags, CorrectedImage: ["DECY", "SCAT"] } }, "No SUV: the scan is not corrected for attenuation (a NAC scan)."],
    [{ ...psma(), tags: { ...psma().tags, Units: "PROPCPS" } }, "No SUV: the scan's values are in a unit that does not convert to SUV (PROPCPS)."],
  ];
  for (const [k, words] of cases) {
    const r = suvOf(k);
    assert("why" in r, `${words}: got a factor`);
    assertEquals(r.why, words);
  }
  assertEquals(suvOf(undefined), { why: "No SUV: Albula did not keep this scan's PET details (weight, dose, times)." });
});

Deno.test("SUV: every reason Steve's code gives has a sentence of its own (none falls back to his words)", async () => {
  const src = await Deno.readTextFile(new URL("../../steve/logic/pet/suv.ts", import.meta.url));
  // His reasons: the strings given to fail(...) and decayFailure, and his last one.
  const reasons = [...src.matchAll(/(?:fail\(|decayFailure = )(?:`([^`]+)`|"([^"]+)")/g)].map((m) => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, "X"));
  assert(reasons.length >= 10, String(reasons.length));
  for (const r of [...reasons, "no instances"]) {
    const s = suvReasonInWords(r);
    assert(s.startsWith("No SUV: ") && !s.includes("(" + r + ")"), `no sentence for "${r}": ${s}`);
  }
});

Deno.test("SUV: a NAC (decay-corrected, not for attenuation) is told only what is missing, with its unit, Bq/mL (the SUV critic of 2026-12-16, findings 1 and 2; PET-CT-PLAN piece 4: \"a NAC shows its unit and the reason\")", () => {
  const nac = { tags: { ...psma().tags, CorrectedImage: ["DECY", "RADL", "DTIM", "NORM"] }, slices: psma().slices };
  assertEquals(suvOf(nac), { why: "No SUV: the scan is not corrected for attenuation (a NAC scan).", unit: "Bq/mL" });
  const noDecay = { tags: { ...psma().tags, CorrectedImage: ["ATTN", "RADL", "DTIM", "NORM"] }, slices: psma().slices };
  assertEquals(suvOf(noDecay), { why: "No SUV: the scan is not corrected for decay.", unit: "Bq/mL" });
  const neither = { tags: { ...psma().tags, CorrectedImage: ["NORM"] }, slices: psma().slices };
  assertEquals((suvOf(neither) as { why: string }).why, "No SUV: the scan is not corrected for attenuation or decay.");
  // No header kept: said in words a resident reads, no unit guessed.
  assertEquals(suvOf(undefined), { why: "No SUV: Albula did not keep this scan's PET details (weight, dose, times)." });
});
