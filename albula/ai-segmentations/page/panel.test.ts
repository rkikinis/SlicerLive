// THE AI SEGMENTATIONS PANEL'S DECISIONS (ai-segmentations/page/panel.ts; piece 3c, 2026-11-22): the network preset for a
// scan, the scan's short name, when the terms are asked, the field of view sent. The panel's drawing is checked in the app
// (the trial, by eye); these are the decisions, which need no page.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { asksTerms, chooseNetwork, fieldOfView, plainTask, runWhereWords, scanWords, shortLabel, webLink } from "./panel.ts";
import { runManyLabel } from "./network-browser.ts";

const offered = ["cads:organs", "ts.v2:lung_vessels", "ts.v2:total", "ts.v2:total_mr", "ts.v2:tissue_types", "ts.v2:face"];

Deno.test("AI panel: the network for a scan is the last chosen for its modality, else its preset (TotalSegmentator for a CT, its MR network for an MR), the CT preset when the modality is not known; one not offered is never chosen", () => {
  assertEquals(chooseNetwork(offered, "CT", undefined), "ts.v2:total");
  assertEquals(chooseNetwork(offered, "MR", undefined), "ts.v2:total_mr");
  assertEquals(chooseNetwork(offered, "", undefined), "ts.v2:total");
  assertEquals(chooseNetwork(offered, "PT", undefined), "ts.v2:total");
  assertEquals(chooseNetwork(offered, "CT", "ts.v2:lung_vessels"), "ts.v2:lung_vessels");
  // Kept but no longer offered (another haversack): the preset.
  assertEquals(chooseNetwork(offered, "CT", "moose:clin_ct_organs"), "ts.v2:total");
  // No preset offered: the first one.
  assertEquals(chooseNetwork(["cads:organs", "cads:ribs"], "MR", undefined), "cads:organs");
  assertEquals(chooseNetwork([], "CT", undefined), undefined);
});

Deno.test("AI panel: a scan's short name leaves out the patient and the day (version 1's name for a result); a volume of many keeps its label", () => {
  assertEquals(shortLabel({ seriesName: "C3N-00704 · CT CTPA (40% ASIR) · 2001-04-10", label: "", patient: "C3N-00704" }), "CT CTPA (40% ASIR)");
  assertEquals(shortLabel({ seriesName: "CT series 2 · 2001-04-10", label: "", patient: "" }), "CT series 2");
  assertEquals(shortLabel({ seriesName: "S1 · MR DWI · 2026-01-02", label: "b 1000", patient: "S1" }), "MR DWI · b 1000");
  // A volume file's name, as it is.
  assertEquals(shortLabel({ seriesName: "head.nrrd", label: "", patient: "" }), "head.nrrd");
  // Nothing but a patient and a day: the whole name rather than nothing.
  assertEquals(shortLabel({ seriesName: "P1 · 2001-04-10", label: "", patient: "P1" }), "P1 · 2001-04-10");
});

Deno.test("AI panel: the terms are asked at Segment once a session for a network that needs them, every time where its results are restricted, never for a free one (version 1's acceptLicense)", () => {
  // Free TotalSegmentator networks and other projects: never (licenseFor says nothing of them).
  assert(!asksTerms("ts.v2:total", new Set()));
  assert(!asksTerms("ts.v2:lung_vessels", new Set()));
  assert(!asksTerms("cads:organs", new Set()));
  // A network whose results are restricted: every time, even once agreed.
  assert(asksTerms("ts.v2:tissue_types", new Set()));
  assert(asksTerms("ts.v2:tissue_types", new Set(["TotalSegmentator"])));
  // A key needed, results free: once a session.
  assert(asksTerms("ts.v2:coronary_arteries", new Set()));
  assert(!asksTerms("ts.v2:coronary_arteries", new Set(["TotalSegmentator"])));
});

Deno.test("AI panel: the field of view sent is the body and 20 mm on a CT unless another is chosen, the whole scan otherwise; none where the network does not take it", () => {
  assertEquals(fieldOfView(true, "CT", undefined), 20);
  assertEquals(fieldOfView(true, "MR", undefined), 0);
  assertEquals(fieldOfView(true, undefined, undefined), 0);
  assertEquals(fieldOfView(true, "CT", 5), 5);
  assertEquals(fieldOfView(true, "CT", 0), 0);
  assertEquals(fieldOfView(false, "CT", 5), 0);
});

Deno.test("AI panel: a network in words (version 1's plainTask): the project where its terms are known, else its family", () => {
  assertEquals(plainTask("ts.v2:tissue_types"), "TotalSegmentator: tissue types");
  assertEquals(plainTask("ts.v2:total"), "ts: total");
  assertEquals(plainTask("cads:organs"), "cads: organs");
});

Deno.test("AI panel: a link from the server's record is kept only when it is a web address (the critic, finding 10)", () => {
  assertEquals(webLink("https://github.com/wasserth/TotalSegmentator"), "https://github.com/wasserth/TotalSegmentator");
  assertEquals(webLink("http://example.org/x"), "http://example.org/x");
  assertEquals([webLink("javascript:alert(1)"), webLink("data:text/html,x"), webLink("not a link"), webLink(42), webLink(undefined)], [undefined, undefined, undefined, undefined, undefined]);
});

Deno.test("Run the ticked names its scan with the day, so two studies of one patient are told apart (Ron 2026-12-12, question 7)", () => {
  const a = { seriesName: "PD-1-Lung-00016 · CT CHEST W CONTRAST · 2019-03-02", label: "", patient: "PD-1-Lung-00016" };
  const b = { ...a, seriesName: "PD-1-Lung-00016 · CT CHEST W CONTRAST · 2019-06-11" };
  assertEquals(scanWords(a), "CT CHEST W CONTRAST · 2019-03-02");
  assert(scanWords(a) !== scanWords(b));
  assertEquals(scanWords({ ...a, label: "pass 2" }), "CT CHEST W CONTRAST · 2019-03-02 · pass 2");
  assertEquals(scanWords(undefined), "the scan in view");
});

Deno.test("Run the ticked says where the click runs, asked when it is painted: the scan chosen now, or every frame of its series (critic 2026-12-13, finding 8)", () => {
  const a = { seriesName: "PD-1-Lung-00016 · CT CHEST W CONTRAST · 2019-03-02", label: "", patient: "PD-1-Lung-00016" };
  const b = { ...a, seriesName: "PD-1-Lung-00016 · CT CHEST W CONTRAST · 2019-06-11" };
  // The window's label asks the panel each time it paints: a chooser changed while the window is open is said.
  let chosen = a, frames: number | undefined;
  const where = () => runWhereWords(chosen, frames);
  assertEquals(runManyLabel(2, where()), "Run the 2 ticked on “CT CHEST W CONTRAST · 2019-03-02”");
  chosen = b;
  assertEquals(runManyLabel(2, where()), "Run the 2 ticked on “CT CHEST W CONTRAST · 2019-06-11”");
  frames = 5;
  assertEquals(runManyLabel(1, where()), "Run the 1 ticked on every frame (5) of “CT CHEST W CONTRAST · 2019-06-11”");
  assertEquals(runManyLabel(0, where()), "Run the ticked");
});
