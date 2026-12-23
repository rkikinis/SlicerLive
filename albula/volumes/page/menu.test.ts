// THE WINDOW / LEVEL LINE ON A SLICE VIEW'S RIGHT-CLICK MENU (volumes/page/menu.ts; step 4 part 3): Slicer's
// "Window/level presets" submenu with version 1's presets.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import type { ViewMenuAt } from "../../core/view-menu.ts";
import { windowLevelMenu } from "./menu.ts";
import { presets } from "./presets.ts";

const AT: ViewMenuAt = { cell: "Red", ras: [0, 0, 0], images: [{ scan: "scan-1", name: "CT", layer: "B" }] };

Deno.test("Window / Level's menu line: Slicer's presets submenu, Automatic first, the one in use ticked; it acts on the scan under the pointer", () => {
  const did: string[] = [];
  let now: { window: number; level: number; auto: boolean } | undefined = { window: 1800, level: 400, auto: false };
  const lines = windowLevelMenu({ now: (s) => s === "scan-1" ? now : undefined, automatic: (s) => did.push(`auto ${s}`), preset: (s, i) => did.push(`${i} ${s}`) });
  const [top] = lines(AT);
  assert(top && "submenu" in top, "one line opening a submenu");
  assertEquals(top.label, "Window / level presets");
  const sub = top.submenu as { label: string; checked?: boolean; run(): void }[];
  assertEquals(sub.map((x) => x.label), ["Automatic", ...presets().map((p) => p.name)]);
  assertEquals(sub.filter((x) => x.checked).map((x) => x.label), ["CT Bone"]);
  sub[2].run();
  sub[0].run();
  assertEquals(did, ["1 scan-1", "auto scan-1"]);
  now = { window: 1800, level: 400, auto: true };
  assertEquals((lines(AT)[0] as { submenu: { label: string; checked?: boolean }[] }).submenu.filter((x) => x.checked).map((x) => x.label), ["Automatic"]);
  // Nothing drawn there, or not a volume the module sets: no line.
  assertEquals(lines({ ...AT, images: [] }), []);
  now = undefined;
  assertEquals(lines(AT), []);
});

