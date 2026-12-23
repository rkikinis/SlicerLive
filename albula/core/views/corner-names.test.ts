// THE NAMES IN A SLICE VIEW'S CORNER (core/views/corner-names.ts), without a window.

import { assertEquals } from "../testing.testing.ts";
import { bottomLine, CORNER, cornerLines, cornerTop, fitText } from "./corner-names.ts";

Deno.test("corner names: one line for each image a view draws, the scan underneath first, as version 1 wrote them; an image without a name gets no line", () => {
  assertEquals(cornerLines([{ name: "case_0164 CT", layer: "B" }]), ["B: case_0164 CT"]);
  assertEquals(cornerLines([{ name: "T1", layer: "B" }, { name: " FLAIR ", layer: "F" }]), ["B: T1", "F: FLAIR"]);
  assertEquals(cornerLines([{ name: "  ", layer: "B" }]), []);
  assertEquals(cornerLines([]), []);
});

Deno.test("corner names: a name wider than the view is cut with … so that it fits; one that fits is left alone; no room, nothing", () => {
  const width = (t: string) => t.length * 10; // every letter 10 wide
  assertEquals(fitText("B: short", 200, width), "B: short");
  const cut = fitText("B: a very long series description", 120, width);
  assertEquals(cut, "B: a very l…");
  assertEquals(width(cut) <= 120, true);
  assertEquals(fitText("B: name with space", 60, width), "B: na…");
  assertEquals(fitText("B: x", 5, width), "");
});

Deno.test("corner names: the cut never leaves half a character, and never a line that names nothing (the critic of 2026-11-25, finding 13)", () => {
  const width = (t: string) => Array.from(t).length * 10;
  // An emoji is two code units: the cut falls before it or after it, not inside.
  const cut = fitText("B: ab😀cdefgh", 70, width);
  assertEquals(cut, "B: ab😀…");
  assertEquals(/[\ud800-\udbff]…/.test(cut), false);
  // Room for "B…" or "B:…" only: nothing is written.
  assertEquals(fitText("B: a long name", 20, width), "");
  assertEquals(fitText("B: a long name", 30, width), "");
  assertEquals(fitText("B: a long name", 50, width), "B: a…");
  // A name that begins with spaces does not pass as letters kept (the second critic, finding 14).
  assertEquals(fitText("B:    long name", 50, width), "B: l…");
  assertEquals(fitText("B:    long name", 30, width), "");
  // The bottom line keeps its two spaces.
  assertEquals(fitText("R: -0.0 mm  W:1673 L:-188", 1000, width), "R: -0.0 mm  W:1673 L:-188");
});

Deno.test("corner names: the first line starts just under the view's band, whatever the pictures' size makes its height; without a band, at version 1's place (the critic, finding 1: it was written under the band)", () => {
  assertEquals(cornerTop(33), 33 + CORNER.gap);   // the usual pictures: the band ends at 3 + 24 + 6
  assertEquals(cornerTop(41), 41 + CORNER.gap);   // large pictures
  assertEquals(cornerTop(24.4), 25 + CORNER.gap);
  assertEquals(cornerTop(undefined), CORNER.top);
  assertEquals(cornerTop(0), CORNER.top);
});

Deno.test("corner names: the bottom line says where the slice is and the window and level, as version 1's (Ron's picture of the frozen app: \"R: -0.0 mm W:1673 L:-188\"); a turned plane has no letter; nothing known, nothing written", () => {
  assertEquals(bottomLine("sagittal", -0.04, { window: 1673.2, level: -188.4 }), "R: -0.0 mm  W:1673 L:-188");
  assertEquals(bottomLine("axial", 12.46, { window: 400, level: 40 }), "S: 12.5 mm  W:400 L:40");
  assertEquals(bottomLine("coronal", -53.5, { window: 350, level: 50 }), "A: -53.5 mm  W:350 L:50");
  assertEquals(bottomLine("reformat", 7, { window: 400, level: 40 }), "7.0 mm  W:400 L:40");
  assertEquals(bottomLine("axial", 3, undefined), "S: 3.0 mm");
  assertEquals(bottomLine("axial", undefined, undefined), "");
  assertEquals(bottomLine("axial", Number.NaN, { window: Number.NaN, level: 1 }), "");
});

Deno.test("corner names: the bottom line in a module's unit (core/shown-unit.ts; a PET's window in SUV): the values times its factor, one digit, the unit after them; the scan's own, whole, without", async () => {
  const { bottomLine } = await import("./corner-names.ts");
  assertEquals(bottomLine("axial", 12.34, { window: 6335.6, level: 3167.8 }, { factor: 7.892067793757008e-4, unit: "SUV" }), "S: 12.3 mm  W:5.0 L:2.5 SUV");
  assertEquals(bottomLine("axial", 12.34, { window: 400, level: 40 }), "S: 12.3 mm  W:400 L:40");
  assertEquals(bottomLine("axial", 12.34, { window: 400, level: 40 }, { factor: 0, unit: "SUV" }), "S: 12.3 mm  W:400 L:40");
});

Deno.test("the shown unit: given, read, changed and taken away, those watching told each time; a factor that is not positive, or no unit, is not kept", async () => {
  const { Core } = await import("../core.ts");
  const { standardRegistry } = await import("../kinds.ts");
  const { onShownUnit, setShownUnit, shownUnitOf } = await import("../shown-unit.ts");
  const core = new Core(standardRegistry());
  let told = 0;
  const stop = onShownUnit(core, () => told++);
  setShownUnit(core, "s1", { factor: 0.5, unit: "SUV" });
  assertEquals(shownUnitOf(core, "s1"), { factor: 0.5, unit: "SUV" });
  setShownUnit(core, "s1", { factor: 0.5, unit: "SUV" }); // the same: nobody told
  setShownUnit(core, "s1", { factor: -1, unit: "SUV" });
  assertEquals(shownUnitOf(core, "s1"), undefined);
  setShownUnit(core, "s2", { factor: 2, unit: " " });
  assertEquals(shownUnitOf(core, "s2"), undefined);
  assertEquals(told, 2);
  stop();
  setShownUnit(core, "s1", { factor: 1, unit: "x" });
  assertEquals(told, 2);
});
