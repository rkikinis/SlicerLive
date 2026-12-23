// A SLICE VIEW'S RIGHT-CLICK MENU (core/view-menu.ts; step 4 part 3; Ron, 2026-11-17, 13:56, "A"): the modules' lines
// through the core, only the listed modules, each within what it is listed for, all within the ceiling. Every module
// that adds lines is counted in page/view-menu-modules.test.ts; Window / Level's line in volumes/page/menu.test.ts.

import { assertEquals } from "./testing.testing.ts";
import { CEILING, overCeiling, type ViewMenuAt, ViewMenu } from "./view-menu.ts";

const AT: ViewMenuAt = { cell: "Red", ras: [0, 0, 0], images: [{ scan: "scan-1", name: "CT", layer: "B" }] };
const line = (label: string) => ({ label, run: () => {} });
const labels = (m: ViewMenu) => m.at(AT).map((s) => s.map((x) => "label" in x ? x.label : ""));

/** Runs `fn` with the console's warnings caught; gives them back. */
function warnings(fn: () => void): string[] {
  const said: string[] = [];
  const warn = console.warn;
  console.warn = (s: string) => said.push(s);
  try { fn(); } finally { console.warn = warn; }
  return said;
}

Deno.test("view menu: the list is checked against the ceiling, in words for a module's writer", () => {
  assertEquals(overCeiling([{ owner: "A", most: 3 }, { owner: "B", most: CEILING - 3 }]), undefined);
  assertEquals(overCeiling([{ owner: "A", most: 3 }, { owner: "B", most: CEILING - 2 }]), `The modules add ${CEILING + 1} lines to a view's menu, more than its ${CEILING}: put more in a submenu.`);
  assertEquals(overCeiling([{ owner: "A", most: 0 }]), "A must say how many lines it adds to a view's menu, at least 1.");
  assertEquals(overCeiling([{ owner: "A", most: 1 }, { owner: "A", most: 1 }]), "A is listed twice for a view's menu.");
});

Deno.test("view menu: only listed modules add, as many lines as listed; past the ceiling Albula still starts, the rest left out and said", () => {
  let m!: ViewMenu;
  const said = warnings(() => {
    m = new ViewMenu([{ owner: "A", most: 3 }, { owner: "B", most: CEILING - 4 }, { owner: "C", most: 2 }]);
    m.add("A", () => [line("a1"), line("a2")]);
    m.add("B", () => [line("b1")]);
    m.add("C", () => [line("c1")]); // listed past the ceiling: left out
    m.add("Unlisted", () => [line("u1")]);
    m.add("A", () => [line("again")]);
  });
  assertEquals(m.lines(), CEILING - 1);
  assertEquals(labels(m), [["a1", "a2"], ["b1"]]);
  assertEquals(said.length, 4, said.join(" | "));
  assertEquals(said[0], `A view's menu leaves out C: The modules add ${CEILING + 1} lines to a view's menu, more than its ${CEILING}: put more in a submenu.`);
  assertEquals(said[2], "Unlisted is not listed for a view's menu (page/view-menu-modules.ts): its lines are left out.");
});

Deno.test("view menu: a module giving more than listed is cut; one whose lines fail is left out; each said once; nothing under the pointer, no section", () => {
  const m = new ViewMenu([{ owner: "Greedy", most: 1 }, { owner: "Broken", most: 1 }, { owner: "Quiet", most: 1 }, { owner: "Heading only", most: 1 }]);
  const said = warnings(() => {
    m.add("Broken", () => { throw new Error("its fault"); });
    m.add("Greedy", () => [line("g1"), line("g2"), line("g3")]);
    m.add("Quiet", () => []);
    m.add("Heading only", () => [{ heading: "nothing to do" }]);
    // In the list's order, whatever order they were added in.
    assertEquals(labels(m), [["g1"]]);
    m.at(AT);
  });
  assertEquals(said.length, 2, said.join(" | "));
  const off = m.add("Quiet", () => []); // added twice: refused
  off();
});
