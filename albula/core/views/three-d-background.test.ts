// THE 3D VIEWS' BACKGROUND AT THE START (core/views/three-d-background.ts; CORE-DESIGN-PLAN.md, seventh draft, piece A9):
// the settings file's choice wins; a choice this browser remembered from before is used and taken into the settings file
// once, when the file holds none; nothing anywhere is Light blue (Slicer's).

import { assertEquals } from "../testing.testing.ts";
import { backgroundAtStart } from "./three-d-background.ts";

Deno.test("3D background at the start: the settings file's choice wins; a browser's old choice is taken into the file once; none is Light blue (piece A9)", () => {
  assertEquals(backgroundAtStart("black", "white"), { use: "black" });
  assertEquals(backgroundAtStart(undefined, "white"), { use: "white", keep: "white" });
  // Taken once: the next start finds it in the file and writes nothing.
  assertEquals(backgroundAtStart("white", "white"), { use: "white" });
  assertEquals(backgroundAtStart(undefined, null), { use: "light blue" });
  // Not one of the three, in either place: not used, not kept.
  assertEquals(backgroundAtStart("purple", "toString"), { use: "light blue" });
  assertEquals(backgroundAtStart("purple", "black"), { use: "black", keep: "black" });
});
