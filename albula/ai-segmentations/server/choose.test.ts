// The import job's choosing rule (choose.ts): cases from the vendors' series measured in SlicerAlbulaMain (critic 3 of
// AI-AT-IMPORT-PLAN.md).
import { assertEquals } from "../../core/testing.testing.ts";
import { chooseInStudy, chooseVolumes, type SeriesFacts, stackPlane, type VolumeFacts } from "./choose.ts";

const CT = "1.2.840.10008.5.1.4.1.1.2";
const axial: number[] = [0.98, 0, 0, -250, 0, 0.98, 0, -250, 0, 0, 2.5, -400, 0, 0, 0, 1];
// Columns i = R, j = S (rows down the patient), slices along A: a coronal stack.
const coronal: number[] = [0.8, 0, 0, -200, 0, 0, 3, -100, 0, 0.8, 0, -300, 0, 0, 0, 1];
// Columns i = A, j = S, slices along R: a sagittal stack.
const sagittal: number[] = [0, 0, 3, -100, 0.8, 0, 0, -200, 0, 0.8, 0, -300, 0, 0, 0, 1];
// An axial stack tilted 20 degrees about R (gantry tilt) stays axial.
const c = Math.cos(20 * Math.PI / 180), s = Math.sin(20 * Math.PI / 180);
const tilted: number[] = [1, 0, 0, 0, 0, c, -s * 2.5, 0, 0, s, c * 2.5, 0, 0, 0, 0, 1];

const vol = (ijkToRAS = axial, slices = 297, kind?: VolumeFacts["kind"]): VolumeFacts => ({ dims: [512, 512, slices], ijkToRAS, ...(kind ? { kind } : {}) });
const series = (imageType: string, volumes: VolumeFacts[] = [vol()], extra: Partial<SeriesFacts> = {}): SeriesFacts =>
  ({ modality: "CT", imageType, sopClass: CT, volumes, ...extra });
const reasons = (s: SeriesFacts) => chooseVolumes(s).map((x) => x.chosen ? "taken" : x.reason);

Deno.test("the plane of a stack, from its grid", () => {
  assertEquals(stackPlane(axial), "axial");
  assertEquals(stackPlane(coronal), "coronal");
  assertEquals(stackPlane(sagittal), "sagittal");
  assertEquals(stackPlane(tilted), "axial");
  assertEquals(stackPlane([]), undefined);
});

Deno.test("an axial acquisition is taken; DERIVED\\SECONDARY axial is taken and marked", () => {
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL")), ["taken"]);
  assertEquals(reasons(series("DERIVED\\PRIMARY\\AXIAL\\CT_SOM5 SPI")), ["taken"]);
  const d = chooseVolumes(series("DERIVED\\SECONDARY\\AXIAL"))[0];
  assertEquals(d.chosen && d.derived, true);
});

Deno.test("GE reformats and Siemens renderings are skipped (critic 3)", () => {
  assertEquals(reasons(series("DERIVED\\SECONDARY\\REFORMATTED\\AVERAGE")), ["reformat or rendering"]);
  assertEquals(reasons(series("DERIVED\\SECONDARY\\REFORMATTED")), ["reformat or rendering"]);
  assertEquals(reasons(series("DERIVED\\SECONDARY\\\\VRT\\CSAMANIPULATED")), ["reformat or rendering"]);
  assertEquals(reasons(series("DERIVED\\SECONDARY\\MPR")), ["reformat or rendering"]);
  assertEquals(reasons(series("DERIVED\\SECONDARY\\MIP")), ["reformat or rendering"]);
  // Siemens: the word inside a value.
  assertEquals(reasons(series("DERIVED\\SECONDARY\\AXIAL\\MIP THIN\\PARALLEL")), ["reformat or rendering"]);
  assertEquals(reasons(series("DERIVED\\PRIMARY\\AXIAL\\CT_SOM5 MPR")), ["reformat or rendering"]);
  // ...but not a word that merely starts like one.
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL\\GSI MONO")), ["taken"]);
});

Deno.test("a DERIVED\\SECONDARY axial stack is skipped as a copy of an acquisition on its very grid, taken otherwise", () => {
  const original = series("ORIGINAL\\PRIMARY\\AXIAL", [vol()], { uid: "a", frameOfReference: "1.2.3" });
  const suppressed = series("DERIVED\\SECONDARY\\C2001", [vol()], { uid: "b", frameOfReference: "1.2.3" });
  // Expiration, known only as a workstation's derived copy, on the visit's one frame of reference: another grid, taken (critic 3).
  const expiration = series("DERIVED\\SECONDARY\\AXIAL", [{ ...vol(), ijkToRAS: axial.map((x, i) => i === 11 ? x + 37 : x) }], { uid: "c", frameOfReference: "1.2.3" });
  const r = chooseInStudy([original, suppressed, expiration]).map((cs) => cs.map((x) => x.chosen ? "taken" : x.reason));
  assertEquals(r, [["taken"], ["made from an acquisition"], ["taken"]]);
  assertEquals(chooseInStudy([suppressed]).map((cs) => cs.map((x) => x.chosen)), [[true]]);
});

Deno.test("a crop recorded as made from a taken acquisition is skipped; one made from a derived volume is not", () => {
  const original = series("ORIGINAL\\PRIMARY\\AXIAL", [vol()], { uid: "a", frameOfReference: "1.2.3" });
  const crop = series("DERIVED\\SECONDARY", [vol(axial, 900)], { uid: "b", frameOfReference: "7.7", madeFrom: ["a"] });
  assertEquals(chooseInStudy([original, crop]).map((cs) => cs.map((x) => x.chosen ? "taken" : x.reason)), [["taken"], ["made from an acquisition"]]);
  const derivedOnly = series("DERIVED\\SECONDARY\\AXIAL", [vol()], { uid: "a" });
  assertEquals(chooseInStudy([derivedOnly, crop]).map((cs) => cs.map((x) => x.chosen)), [[true], [true]]);
});

Deno.test("an Enhanced CT acquisition is taken (VOLUME is an acquired volume); its computed pictures are skipped", () => {
  const enhanced = "1.2.840.10008.5.1.4.1.1.2.1";
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\VOLUME\\NONE", [vol()], { sopClass: enhanced })), ["taken"]);
  // Albula's own Enhanced CT save (load-save/server/dicom-enhanced.ts).
  assertEquals(reasons(series("DERIVED\\PRIMARY\\VOLUME\\NONE", [vol()], { sopClass: enhanced })), ["taken"]);
  assertEquals(reasons(series("DERIVED\\PRIMARY\\VOLUME\\MAXIMUM", [vol()], { sopClass: enhanced })), ["reformat or rendering"]);
  assertEquals(reasons(series("DERIVED\\PRIMARY\\VOLUME\\RESAMPLED", [vol()], { sopClass: enhanced })), ["reformat or rendering"]);
});

Deno.test("multi-energy maps are skipped; a virtual monoenergetic image is taken", () => {
  for (const map of ["MAT_SPECIFIC", "MAT_REMOVED", "EFF_ATOMIC_NUM", "ELECTRON_DENSITY", "MAT_FRACTIONAL", "BASIS"]) {
    assertEquals(reasons(series(`DERIVED\\PRIMARY\\AXIAL\\${map}`)), ["multi-energy map"]);
  }
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL\\VMI\\CT_SOM10 DEMEP\\ME67KEV\\COUNT_2SRC")), ["taken"]);
});

Deno.test("frames in time say which kind they are; a grid that cannot be read is not called a plane", () => {
  const whys = chooseVolumes(series("ORIGINAL\\PRIMARY\\AXIAL", [{ ...vol(), kind: "frame", heart: true }, vol(axial, 1, "frame"), vol(axial, 135, "frame")]))
    .map((c) => c.why);
  assertEquals(whys[0].startsWith("A heart phase"), true);
  assertEquals(whys[1].startsWith("A frame of bolus tracking"), true);
  assertEquals(whys[2].startsWith("One of several passes"), true);
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL", [vol([])])), ["no grid"]);
});

Deno.test("a coronal or sagittal stack is skipped whatever its ImageType says", () => {
  assertEquals(reasons(series("ORIGINAL\\PRIMARY", [vol(coronal, 120)])), ["not axial"]);
  assertEquals(reasons(series("DERIVED\\SECONDARY", [vol(sagittal, 90)])), ["not axial"]);
});

Deno.test("localizers, frames in time, short stacks, other modalities and screen captures are skipped", () => {
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\LOCALIZER", [vol(axial, 2)])), ["localizer"]);
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL", [vol(axial, 300, "acquisition"), vol(axial, 1, "localizer")])), ["taken", "localizer"]);
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL", [vol(axial, 64, "frame"), vol(axial, 64, "frame")])), ["series in time", "series in time"]);
  // Several volumes written before the copy kept their kind: frames, as core/zarr-copy.ts frameInTime reads them.
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL", [vol(), vol()])), ["series in time", "series in time"]);
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL", [vol(axial, 19)])), ["too few slices"]);
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL", [vol(axial, 20)])), ["taken"]);
  assertEquals(reasons(series("ORIGINAL\\PRIMARY", [vol()], { modality: "PT" })), ["not CT"]);
  assertEquals(reasons(series("DERIVED\\SECONDARY", [vol(axial, 1)], { sopClass: "1.2.840.10008.5.1.4.1.1.7" })), ["not images"]);
});

Deno.test("a volume's own ImageType wins over the series' first file", () => {
  // A copy's acquisition with no ImageType of its own is not called a scout because the first file was one (finding 8).
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\LOCALIZER", [vol(axial, 1, "localizer"), vol(axial, 300, "acquisition")])), ["localizer", "taken"]);
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\LOCALIZER", [{ ...vol(), imageType: "ORIGINAL\\PRIMARY\\AXIAL" }, { ...vol(), kind: "acquisition", imageType: "DERIVED\\SECONDARY\\REFORMATTED" }].map((v) => ({ ...v, kind: "acquisition" as const })))),
    ["taken", "reformat or rendering"]);
});

Deno.test("several acquisitions in one series: each volume decided on its own", () => {
  assertEquals(reasons(series("ORIGINAL\\PRIMARY\\AXIAL", [vol(axial, 300, "acquisition"), vol(axial, 12, "acquisition"), vol(coronal, 200, "acquisition")])),
    ["taken", "too few slices", "not axial"]);
});
