// EVERY MODULE'S LINES ON A SLICE VIEW'S RIGHT-CLICK MENU, COUNTED IN THE BUILD'S TESTS (page/view-menu-modules.ts;
// step 4 part 3; Ron, 2026-11-17, 13:56: "a module going past it refused when Albula is built").

import { assert, assertEquals } from "../core/testing.testing.ts";
import { CEILING, overCeiling, type ViewMenuAt, ViewMenu } from "../core/view-menu.ts";
import { VIEW_MENU_MODULES } from "./view-menu-modules.ts";

const AT: ViewMenuAt = { cell: "Red", ras: [0, 0, 0], images: [{ scan: "scan-1", name: "CT", layer: "B" }] };

Deno.test("view menu: the modules listed fit the ceiling, each gives no more than listed, and the page makes its one menu with the list", async () => {
  assertEquals(overCeiling(VIEW_MENU_MODULES), undefined);
  const m = new ViewMenu(VIEW_MENU_MODULES);
  for (const x of VIEW_MENU_MODULES) {
    const lines = x.sample()(AT);
    assert(lines.length >= 1 && lines.length <= x.most, `${x.owner} gave ${lines.length} lines, listed for ${x.most}`);
    m.add(x.owner, x.sample());
  }
  assert(m.lines() <= CEILING);
  assertEquals(m.at(AT).length, VIEW_MENU_MODULES.length);
  // THE PAGE'S ONE MENU IS MADE WITH THE LIST, and no other file makes one: the menu takes lines from listed modules
  // alone, so a module not listed adds nothing, wherever it calls from (critic 2026-11-18, finding 3).
  const mainPath = new URL("./main.ts", import.meta.url).pathname;
  const main = await Deno.readTextFile(mainPath);
  assertEquals((main.match(/new ViewMenu\(/g) ?? []).length, 1, "page/main.ts makes one view menu");
  assert(/new ViewMenu\(VIEW_MENU_MODULES\)/.test(main), "page/main.ts makes its view menu with page/view-menu-modules.ts's list");
  const root = new URL("../", import.meta.url).pathname;
  for await (const f of walk(new URL("../", import.meta.url))) {
    if (f === mainPath || f.endsWith(".test.ts") || f.includes("/steve/") || f.includes("/vendor/")) continue;
    const t = await Deno.readTextFile(f);
    assert(!/new ViewMenu\(/.test(t), `${f} makes a view menu of its own`);
    // A module's code that gives lines for the menu is a module listed (its folder is the module's id).
    const mod = /^([^/]+)\/page\//.exec(f.slice(root.length))?.[1];
    if (mod && mod !== "core" && /from "[^"]*core\/view-menu\.ts"/.test(t)) {
      assert(VIEW_MENU_MODULES.some((x) => x.module === mod), `${f} gives lines for a view's menu, and its module ${mod} is not listed in page/view-menu-modules.ts`);
    }
  }
});

async function* walk(dir: URL): AsyncGenerator<string> {
  for await (const e of Deno.readDir(dir)) {
    const u = new URL(e.name + (e.isDirectory ? "/" : ""), dir);
    if (e.isDirectory) { if (e.name !== "node_modules") yield* walk(u); } else if (e.name.endsWith(".ts")) yield u.pathname;
  }
}
