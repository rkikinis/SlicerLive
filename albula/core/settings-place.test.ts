// MODULES' ROWS AND PAGES IN SETTINGS, THROUGH THE CORE (core/settings-place.ts; step 6 piece 4): rows by page in the order
// added; a module's own page; the same page title twice refused, naming both modules.

import { assertEquals, assertThrows } from "./testing.testing.ts";
import { SettingsPlace } from "./settings-place.ts";

Deno.test("settings place: rows by page, pages of modules' own in the order added, one title once", () => {
  const p = new SettingsPlace();
  const el = () => ({}) as HTMLElement;
  p.add("a module", "appearance", el);
  p.add("b module", "view3d", el);
  p.add("c module", "appearance", el);
  assertEquals(p.rows("appearance").map((r) => r.owner), ["a module", "c module"]);
  assertEquals(p.rows("view3d").map((r) => r.owner), ["b module"]);
  p.addPage("the Segmentations module", "Segmentations", el);
  assertEquals(p.pages().map((x) => [x.owner, x.title]), [["the Segmentations module", "Segmentations"]]);
  const e = assertThrows(() => p.addPage("another module", "Segmentations", el));
  assertEquals(e.message, "Two modules add the Settings page “Segmentations”: the Segmentations module and another module.");
});
