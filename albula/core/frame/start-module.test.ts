// THE MODULE ALBULA STARTS IN (core/frame/start-module.ts), without a window.

import { assertEquals } from "../testing.testing.ts";
import { choiceOfValue, moduleAtStart, readChoice, startMenu, writeChoice } from "./start-module.ts";

// The module picker's modules, by their panels' ids (Load / Save's is "add-data", Scenes' is "data").
const PANELS = [{ id: "welcome", title: "Welcome" }, { id: "add-data", title: "Load / Save" }, { id: "data", title: "Scenes" }, { id: "segmentations", title: "Segmentations" }];

Deno.test("startup module: nothing chosen is Welcome (the first module), whatever module was used last; Ron, 2026-11-25", () => {
  assertEquals(readChoice(null), { kind: "first" });
  assertEquals(readChoice(undefined), { kind: "first" });
  assertEquals(readChoice("something else"), { kind: "first" });
  assertEquals(readChoice({ id: "" }), { kind: "first" });
  assertEquals(moduleAtStart(readChoice(null), "segmentations"), null);
});

Deno.test("startup module: the module used last, when that was chosen (version 1's way); a module chosen by name; each is kept and read back as it was", () => {
  assertEquals(moduleAtStart({ kind: "last" }, "segmentations"), "segmentations");
  assertEquals(moduleAtStart({ kind: "last" }, null), null);
  assertEquals(moduleAtStart({ kind: "module", id: "add-data", title: "Load / Save" }, "segmentations"), "add-data");
  for (const c of [{ kind: "first" }, { kind: "last" }, { kind: "module", id: "add-data", title: "Load / Save" }, { kind: "module", id: "last", title: "A module named last" }] as const) assertEquals(readChoice(writeChoice(c)), c);
  assertEquals(readChoice({ id: "data" }), { kind: "module", id: "data", title: "data" }, "kept without a name: its id stands for it");
});

Deno.test("startup module: the menu lists the picker's modules in the picker's order, the first one first, then \"The module used last\", with the choice in force marked", () => {
  const m = startMenu(PANELS, { kind: "first" });
  assertEquals(m.options.map((o) => o.words), ["Welcome", "Load / Save", "Scenes", "Segmentations", "The module used last"]);
  assertEquals(m.options.filter((o) => o.chosen).map((o) => o.words), ["Welcome"]);
  assertEquals(startMenu(PANELS, { kind: "last" }).options.filter((o) => o.chosen).map((o) => o.words), ["The module used last"]);
  assertEquals(startMenu(PANELS, { kind: "module", id: "data", title: "Scenes" }).options.filter((o) => o.chosen).map((o) => o.words), ["Scenes"]);
  assertEquals(startMenu(PANELS, { kind: "module", id: "welcome", title: "Welcome" }).options.filter((o) => o.chosen).map((o) => o.words), ["Welcome"]);
  assertEquals(startMenu([], { kind: "last" }).options, [], "no module yet: no menu");
});

Deno.test("startup module: a module chosen and then switched off is shown by the name it had, not by its code name (the second critic of 2026-11-25, finding 6: \"add-data (not running)\")", () => {
  const without = PANELS.filter((p) => p.id !== "add-data");
  const m = startMenu(without, { kind: "module", id: "add-data", title: "Load / Save" });
  assertEquals(m.gone, "Load / Save");
  assertEquals(m.options.filter((o) => o.chosen).map((o) => o.words), ["Load / Save (not running)"]);
  assertEquals(m.options.some((o) => /add-data/.test(o.words)), false);
});

Deno.test("startup module: a line of the menu read back as a choice carries the module's name", () => {
  assertEquals(choiceOfValue("", PANELS, { kind: "last" }), { kind: "first" });
  assertEquals(choiceOfValue("last", PANELS, { kind: "first" }), { kind: "last" });
  assertEquals(choiceOfValue("module:data", PANELS, { kind: "first" }), { kind: "module", id: "data", title: "Scenes" });
  // The line of a module that no longer runs, chosen again: its name is kept.
  assertEquals(choiceOfValue("module:gone", PANELS, { kind: "module", id: "gone", title: "Gone module" }), { kind: "module", id: "gone", title: "Gone module" });
});
