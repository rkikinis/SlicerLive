// WHICH SCAN A SEGMENTATION FROM THE DATABASE WINDOW GOES ON (step 6 piece 5b; segmentation-scan.ts): version 1's rule.

import { assertEquals } from "../../core/testing.testing.ts";
import { drawnOnCandidates, namedAmong, notOpenedLines, replaceOn, scanName, scanToTryAgain } from "./segmentation-scan.ts";

const rows = [
  { seriesInstanceUID: "CT", studyInstanceUID: "S1", modality: "CT" },
  { seriesInstanceUID: "MR", studyInstanceUID: "S1", modality: "MR" },
  { seriesInstanceUID: "CROP", studyInstanceUID: "S1", modality: "CT" },
  { seriesInstanceUID: "SEG", studyInstanceUID: "S1", modality: "SEG" },
  { seriesInstanceUID: "SR", studyInstanceUID: "S1", modality: "SR" },
  { seriesInstanceUID: "OTHER", studyInstanceUID: "S2", modality: "CT" },
];

Deno.test("segmentation's scan: the series it was made from; else its study's scans, those open first, a derived one left out; else none (version 1's rule)", () => {
  const none = () => false;
  assertEquals(drawnOnCandidates(rows[3], rows, new Map([["SEG", "MR"]]), none), ["MR"]);
  const parents = new Map([["CROP", "CT"]]);
  assertEquals(drawnOnCandidates(rows[3], rows, parents, none), ["CT", "MR"]);
  assertEquals(drawnOnCandidates(rows[3], rows, parents, (s) => s === "MR"), ["MR", "CT"]);
  assertEquals(drawnOnCandidates({ seriesInstanceUID: "SEG" }, rows, parents, none), []);
});

Deno.test("segmentation's scan: placed again on the series the file names, when it is another the database holds", () => {
  assertEquals(replaceOn({ referencedSeriesUID: "MR" }, "CT", rows), "MR");
  assertEquals(replaceOn({ referencedSeriesUID: "CT" }, "CT", rows), undefined);
  assertEquals(replaceOn({ referencedSeriesUID: "ELSEWHERE" }, "CT", rows), undefined);
  assertEquals(replaceOn({}, "CT", rows), undefined);
});

Deno.test("a segmentation file (.seg.nrrd) not opened: every scan tried is named with its own refusal; a reason every scan gave is said once (critic 2026-12-13, finding 4)", () => {
  // A damaged file that lies on the newest scan, tried on an older scan too: both said, each with its scan.
  const damaged = "The file is shorter than its size says: it is damaged.";
  const grid = "It does not lie on the scan's voxels (its axes are turned, mirrored or of another size): Albula does not move a segmentation's voxels, so it was not opened.";
  assertEquals(notOpenedLines([{ scan: "CT abdomen", why: damaged }, { scan: "MR brain · b 1000", why: grid }]), [`CT abdomen: ${damaged}`, `MR brain · b 1000: ${grid}`]);
  // The same reason on every scan (one about the file itself, or the same grid): said once, the scans named.
  assertEquals(notOpenedLines([{ scan: "CT", why: "The file is not an NRRD file." }, { scan: "MR", why: "The file is not an NRRD file." }]), ["The file is not an NRRD file.", "Tried on: CT, MR."]);
  assertEquals(notOpenedLines([{ scan: "CT", why: grid }]), [grid, "Tried on: CT."]);
  // No scan could be tried.
  assertEquals(notOpenedLines([]), ["It lies on none of the open scans' voxels. Open the scan it was drawn on, then open the file again."]);
  // A scan's name: the series' name, and the volume's label for one of many.
  assertEquals([scanName({ seriesName: "CT", label: "" }), scanName({ seriesName: "MR", label: "b 1000" }), scanName({ seriesName: "", label: "" })], ["CT", "MR · b 1000", "a scan without a name"]);
});

Deno.test("segmentation's scan: when the guess (its study's first scan) is refused, the study's other scans are asked whether the file names their images, the likeliest first; the guess is not asked again (2026-12-13)", async () => {
  const asked: string[] = [];
  const names = (yes: string[]) => (s: string) => { asked.push(s); return Promise.resolve(yes.includes(s)); };
  assertEquals(await namedAmong(["CT", "MR", "CROP"], "CT", names(["CROP", "MR"])), "MR");
  assertEquals(asked, ["MR"]);
  assertEquals(await namedAmong(["CT", "MR"], "CT", names([])), undefined);
  assertEquals(await namedAmong(["CT"], "CT", names(["CT"])), undefined);
});

Deno.test("load / save: a segmentation refused on the scan first tried is read again on the scan its file names, record or not, derived or in another study; one the database does not hold is said; with no series named, the study's scans are asked by images (critic 2026-12-13, finding 3)", async () => {
  const rows = [
    { seriesInstanceUID: "CT", studyInstanceUID: "S1", modality: "CT" },
    { seriesInstanceUID: "CROP", studyInstanceUID: "S1", modality: "CT" },
    { seriesInstanceUID: "MR2", studyInstanceUID: "S2", modality: "MR" },
    { seriesInstanceUID: "SEG", studyInstanceUID: "S1", modality: "SEG" },
  ];
  const never = () => Promise.resolve(false);
  // a. Its record names CT, its file CROP (a crop of the same study, derived): CROP.
  assertEquals(await scanToTryAgain("CROP", "CT", rows, ["CT"], never), { series: "CROP" });
  // b. Its file names a scan of another study: that one.
  assertEquals(await scanToTryAgain("MR2", "CT", rows, ["CT", "CROP"], never), { series: "MR2" });
  // Its file names the scan that refused it: nothing else is tried.
  assertEquals(await scanToTryAgain("CT", "CT", rows, ["CT", "CROP"], () => Promise.resolve(true)), undefined);
  // Its file names a scan the database does not hold: said.
  assertEquals(await scanToTryAgain("ELSEWHERE", "CT", rows, ["CT", "CROP"], never), { notHere: "ELSEWHERE" });
  // c. Its file names no series: the study's scans by images (the crop among them).
  assertEquals(await scanToTryAgain(undefined, "CT", rows, ["CT", "CROP"], (c) => Promise.resolve(c === "CROP")), { series: "CROP" });
  assertEquals(await scanToTryAgain(undefined, "CT", rows, ["CT", "CROP"], never), undefined);
  // The candidates without the record (as the window asks): derived scans of the study too.
  assertEquals(drawnOnCandidates(rows[3], rows, new Map(), () => false), ["CT", "CROP"]);
});

// THE PASS A SEGMENTATION GOES ON (passFor, otherPasses; the critic of 2026-12-13, morning fixes, findings 2 and 3).
Deno.test("load-save: a segmentation goes on the pass its file names, which is opened when it is not; a tie and a file naming none are said with the pass used", async () => {
  const { passFor, otherPasses } = await import("./segmentation-scan.ts");
  const pass = (volume: number) => ({ scan: `s${volume}`, volume, seriesName: "CT", label: `phase ${volume + 1}` });
  // Only the first pass open (the others closed), the file names the third: the third is opened, not the first used.
  assertEquals(passFor({ ok: true, volume: 2 }, [pass(0)], 4), { open: 2 });
  assertEquals(passFor({ ok: true, volume: 2 }, [pass(0), pass(2)], 4), { pass: pass(2) });
  // Only the third pass open, the file names none: the third, said as the third (not "the first volume").
  assertEquals(passFor({ ok: true }, [pass(2)], 4), { pass: pass(2), notice: "placed on CT · phase 3: its file names none of the series' images" });
  assertEquals(passFor({ ok: false, why: "it could not be read" }, [pass(3), pass(1)], 4), { pass: pass(1), notice: "placed on CT · phase 2: it could not be read" });
  // A tie: the first of the tied volumes open, said; one not open is opened first.
  assertEquals(passFor({ ok: true, tied: [1, 2, 3] }, [pass(0), pass(2), pass(3)], 4), { pass: pass(2), notice: "placed on CT · phase 3: its file names images that volumes 2 to 4 of 4 hold alike, and not which of them it was drawn on" });
  assertEquals(passFor({ ok: true, tied: [1, 2] }, [pass(0)], 4), { open: 1 });
  assertEquals(passFor({ ok: true, volume: 1 }, [], 4), undefined);
  // Refused on one pass: the tied ones first, then the rest, never one tried.
  assertEquals(otherPasses(["s2"], [pass(0), pass(1), pass(2), pass(3)], [2, 3]).map((p) => p.volume), [3, 0, 1]);
  assertEquals(otherPasses(["s0", "s1"], [pass(1), pass(0), pass(2)]).map((p) => p.volume), [2]);
});

Deno.test("load-save: a segmentation on a closed pass opens the series' closed passes only, not the passes open already (the critic of the afternoon fixes, 2026-12-13, finding 4)", async () => {
  const { closedPasses } = await import("./segmentation-scan.ts");
  const pass = (volume: number) => ({ scan: `s${volume}`, volume, seriesName: "CT", label: `phase ${volume + 1}` });
  // Four of five passes open, the fifth closed: the fifth alone.
  assertEquals(closedPasses([pass(0), pass(1), pass(2), pass(3)], 5), [4]);
  assertEquals(closedPasses([pass(3), pass(1)], 5), [0, 2, 4]);
  assertEquals(closedPasses([], 2), [0, 1]);
  assertEquals(closedPasses([pass(0), pass(1)], 2), []);
});
