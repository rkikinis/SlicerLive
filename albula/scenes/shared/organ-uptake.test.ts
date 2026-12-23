// ORGAN UPTAKE: THE TRACER AND ITS ORGANS (organ-uptake.ts; PET-CT-PLAN.md piece 10): the tracer from inside the
// radiopharmaceutical sequence by its text and nuclide (the PSMA study's header as its copy keeps it: top-level "Other",
// "PSMA" and gallium-68 inside); a fluorine-18 "PSMA" not known; PSMA-1007 and FDG; the organs' labels by TotalSegmentator's
// names.

import { assertEquals } from "../../core/testing.testing.ts";
import { holdsOrgans, keyOf, labelsOf, LISTS, tracerOf } from "./organ-uptake.ts";
import type { KeptHeader } from "./suv.ts";

const header = (text: string, nuclide: string, top = "Other"): KeptHeader => ({
  tags: { Radiopharmaceutical: top, RadiopharmaceuticalInformationSequence: [{ Radiopharmaceutical: text, RadionuclideCodeSequence: [{ CodeValue: "C-131A3", CodingSchemeDesignator: "SCT", CodeMeaning: nuclide }] }] },
  slices: [],
});

Deno.test("organ uptake: the tracer from inside the sequence, by its text and nuclide", () => {
  // The PSMA study (its copy's header, read by the plan's critic): top-level "Other", "PSMA" and ^68^Gallium inside.
  const psma = tracerOf(header("PSMA", "^68^Gallium"));
  assertEquals(psma.tracer, "psma-kidneys");
  assertEquals(psma.said, "The PET's header: gallium-68, “PSMA”.");
  const f18 = tracerOf(header("PSMA", "^18^Fluorine"));
  assertEquals(f18.tracer, undefined, "fluorine-18 with a bare PSMA: not known");
  assertEquals(f18.said.startsWith("The PET's header: fluorine-18, “PSMA”."), true, `the nuclide read: ${f18.said}`);
  assertEquals(tracerOf(header("PSMA", "Ga-68")).tracer, "psma-kidneys");
  assertEquals(tracerOf(header("PSMA", "18F")).said.includes("fluorine-18"), true);
  assertEquals(tracerOf(header("[18F]PSMA-1007", "^18^Fluorine")).tracer, "psma-liver");
  assertEquals(tracerOf(header("DCFPyL", "^18^Fluorine")).tracer, "psma-kidneys");
  assertEquals(tracerOf(header("Fluorodeoxyglucose", "^18^Fluorine")).tracer, "fdg");
  assertEquals(tracerOf(header("", "", "FDG -- fluorodeoxyglucose")).tracer, "fdg", "the top-level field when it names one");
  assertEquals(tracerOf(header("", "")).tracer, undefined);
  assertEquals(tracerOf(undefined).tracer, undefined);
});

Deno.test("organ uptake: the organs' labels by TotalSegmentator's names; a list's missing organs said; a segmentation with the liver and a kidney holds the organs", () => {
  const total = [{ value: 1, name: "spleen" }, { value: 2, name: "kidney_right" }, { value: 3, name: "kidney_left" }, { value: 4, name: "gallbladder" }, { value: 5, name: "liver" },
    { value: 18, name: "small_bowel" }, { value: 19, name: "duodenum" }, { value: 20, name: "colon" }, { value: 21, name: "urinary_bladder" }, { value: 22, name: "prostate" }];
  const r = labelsOf(total, LISTS["psma-kidneys"].out);
  assertEquals(r.labels.sort((a, b) => a - b), [1, 2, 3, 4, 5, 18, 19, 20, 21]);
  assertEquals(r.missing, []);
  assertEquals(labelsOf(total, ["salivary", "liver"]).missing, ["salivary"]);
  assertEquals(holdsOrgans(total), true);
  assertEquals(holdsOrgans([{ name: "Tumor lesions" }]), false);
});

Deno.test("organ uptake: a result opened in Albula carries display names (\"Kidney, right\"); they are matched to the keys by their words", async () => {
  const { keyOf, labelsOf, holdsOrgans } = await import("./organ-uptake.ts");
  assertEquals([keyOf("Kidney, right"), keyOf("Spleen"), keyOf("Urinary bladder"), keyOf("Small intestine"), keyOf("Small bowel"), keyOf("Prostate"), keyOf("Parotid gland, left")],
    ["kidney_right", "spleen", "urinary_bladder", "small_bowel", "small_bowel", "prostate", "parotid_gland_left"]);
  const shown = [{ value: 1, name: "Spleen" }, { value: 2, name: "Kidney, right" }, { value: 3, name: "Kidney, left" }, { value: 5, name: "Liver" }];
  assertEquals(holdsOrgans(shown), true);
  assertEquals(labelsOf(shown, ["kidneys", "liver"]).labels.sort(), [2, 3, 5]);
});

Deno.test("organ uptake kept in a scene (Ron, 2026-12-16: \"make the scene keep the organ uptake choice\"): the choice as four numbers and back; the header's tracer and the list's organs when nothing was chosen", async () => {
  const { choiceFromNumbers, numbersFromChoice, LISTS } = await import("./organ-uptake.ts");
  // Nothing chosen: off, the header's tracer, its list's organs, the margin 2.
  const none = choiceFromNumbers({}, "psma-kidneys");
  assertEquals([none.out, none.tracer, [...none.organsOut].sort(), none.margin], [false, "psma-kidneys", [...LISTS["psma-kidneys"].out].sort(), 2]);
  // Some left out, FDG chosen by hand, three organs, margin 0: the numbers, and back.
  const c = { out: true, tracer: "fdg" as const, tracerChosen: true, organsOut: new Set(["brain", "kidneys", "bladder"]), margin: 0 };
  const n = numbersFromChoice(c);
  const back = choiceFromNumbers(n, "psma-kidneys");
  assertEquals([back.out, back.tracer, [...back.organsOut].sort(), back.margin], [true, "fdg", ["bladder", "brain", "kidneys"], 0]);
  // The list's organs, not chosen: no organs written (the list stays the list); the margin 2 written as 0 (the default).
  assertEquals(numbersFromChoice({ out: true, tracer: "psma-kidneys", tracerChosen: false, margin: 2 }), { leaveOut: 1, leaveOutChoice: 0, leaveOutSet: 0, leaveOutGrow: 0 });
});

Deno.test("organ uptake: the stored result's name for the small bowel (\"Jejunum and ileum\") is the small bowel (2026-12-16: it was never left out)", () => {
  assertEquals(keyOf("Jejunum and ileum"), "small_bowel");
  assertEquals(labelsOf([{ value: 18, name: "Jejunum and ileum" }, { value: 19, name: "Duodenum" }], ["small"]).labels, [18, 19]);
});
