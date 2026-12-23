// THE WELCOME PANEL (page/welcome.ts; Ron, 2026-11-19), tested without a window: "What you can do" lists an item only when
// every module it needs runs, in version 1's words and order; the Keyboard shortcuts window gathers every place's lines
// under its heading. (Its face in WebKit: tools/webkit-face.ts.)

import { assert, assertEquals } from "../core/testing.testing.ts";
import { Keys } from "../core/keys.ts";
import { CAN_DO, canDo, notYet, placeTitle, shortcutsHtml } from "./welcome.ts";

Deno.test("Welcome: what you can do lists only what the modules that run can do; all of version 1's items when all run", () => {
  // The probe is the core's: said whatever runs.
  assertEquals(canDo(new Set(["welcome"])).map((h) => h.slice(0, 26)), ["<b>Point at anything</b> a"]);
  const today = canDo(new Set(["welcome", "add-data", "data", "volumes"]));
  assertEquals(today.length, 3);
  assert(today[0].startsWith("<b>Open a case</b>") && today[2].startsWith("<b>Keep it</b>"), today.join(" | "));
  const all = new Set(CAN_DO.flatMap((c) => c.needs));
  assertEquals(canDo(all).length, 8); // version 1's eight
});

Deno.test("Welcome: the Keyboard shortcuts window gathers every place's lines under its heading; none yet says so", () => {
  const k = new Keys();
  assert(shortcutsHtml(k, false).includes("None yet."));
  k.add("slice views", "the slice views", [{ keys: "Ctrl+Alt with a drag", does: "turn the other planes", tip: "t" }]);
  k.add("Window / Level", "the Window / Level module", [{ keys: "Left-drag", does: "window and level", tip: "t" }]);
  const html = shortcutsHtml(k, true);
  assertEquals([...html.matchAll(/<div class="sl-ix-head">([^<]*)<\/div>/g)].map((m) => m[1]), ["Slice views", "Window / Level"]);
  assert(html.includes("Command+Option with a drag"), "the Mac's words");
  assertEquals(placeTitle("3D views"), "3D views");
});

Deno.test("Welcome: a part version 2 cannot do yet is left out; today's items read as true sentences", () => {
  assertEquals(notYet(`a <span data-later="with scenes">b <i>c</i></span> d`), "a  d");
  // The modules that run at the end of step 7 (the review of 2026-11-28: the marks of steps 5 and 6 had outlived them).
  const words = (h: string) => h.replace(/<[^>]+>/g, "").replace(/&mdash;/g, "—").replace(/\s+/g, " ").trim();
  const today = canDo(new Set(["add-data", "data", "volumes", "segmentations", "ai-segmentations", "sequences"])).map(words);
  assertEquals(today, [
    "Open a case from a DICOM database (Load / Save). Scans from a disc, a USB stick or an export go into a database in one step. NRRD and NIfTI files open too, and so does a scene packaged on another computer (Files…).",
    "Segment it automatically — TotalSegmentator, MOOSE and others (AI Segmentations).",
    "Read the result: every structure named and grouped by anatomy, following Terminologia Anatomica, so a 111-structure body scan is a tree you can open rather than a list you have to search.",
    "See it in 3D: the anatomy solid, as an illustration or realistic, straight from its segmentation.",
    "Point at anything and the probe names it, in the slices and in 3D, with the image value at that point.",
    "Play a time series: a gated cardiac CT as a beating heart (Sequences).",
    "Keep it: save to the DICOM database — segmentations recorded as made from the scan they came from — or as files; save the scene, so a case comes back as it was on screen; package a scene to take it to another computer.",
  ]);
  // With Volume Rendering (2026-12-16): the scan itself in 3D too.
  assertEquals(canDo(new Set(["segmentations", "volume-rendering"])).map(words)[1], "See it in 3D: the anatomy solid, as an illustration or realistic, straight from its segmentation; the scan itself as a volume rendering (Volume Rendering).");
});

Deno.test("Welcome: the Keyboard shortcuts window's lists are one grid, so their columns line up", () => {
  const k = new Keys();
  k.add("Albula", "the frame", [{ keys: "Ctrl+A", does: "select", tip: "t" }]);
  k.add("slice views", "the slice views", [{ keys: "Wheel", does: "the next slice", tip: "t" }]);
  const html = shortcutsHtml(k, false);
  assert(html.startsWith('<div class="sl-keys-all"><div class="sl-ix-head">Albula</div>'), html);
  // ONE grid, every place's heading inside it (the review of 2026-11-28, tests, finding 4: a second grid per place passed).
  assertEquals(html.split('class="sl-keys-all"').length - 1, 1);
  const grid = html.slice(0, html.indexOf('<p class="sl-hint">'));
  assertEquals([...grid.matchAll(/<div class="sl-ix-head">([^<]*)<\/div>/g)].map((m) => m[1]), ["Albula", "Slice views"]);
  // The grid's own closing comes after the last place's lines: nothing closes it between them.
  const depth = (h: string) => (h.match(/<div\b/g) ?? []).length - (h.match(/<\/div>/g) ?? []).length;
  assertEquals(depth(grid.slice(0, grid.lastIndexOf('<div class="sl-ix-head">'))), 1, "the grid is still open at the last heading");
});
