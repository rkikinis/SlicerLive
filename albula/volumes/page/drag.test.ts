// WINDOW AND LEVEL WITH THE MOUSE (volumes/page/drag.ts; Ron, 2026-11-17, 13:17 "A", 13:50 "B"): on a real core with the
// small MR, a slice view's plain left-drag stood in for: Slicer's arithmetic, one line per drag, Escape back to the start.

import { Core } from "../../core/core.ts";
import { type DisplayData, type ScanData, standardRegistry } from "../../core/kinds.ts";
import { assert, assertEquals, copyOf, SMALL } from "../../core/testing.testing.ts";
import type { LeftDragTaker, Views } from "../../core/views/views.ts";
import { takeWindowLevelDrag } from "./drag.ts";

Deno.test("window and level drag: Slicer's gain (the scan's range over the view's smaller side), right widens, up raises; one line per drag; Escape back, nothing recorded; held only while dragging", async () => {
  const core = new Core(standardRegistry());
  const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  let taker: LeftDragTaker | undefined;
  const views = { takeLeftDrag: (t: LeftDragTaker) => { taker = t; return () => { taker = undefined; }; } } as unknown as Views;
  const letGo = takeWindowLevelDrag(core, views);
  assert(taker?.owner === "Window / Level");
  const image = { scan: r.scan.id, display: r.display.id, name: "MR" };
  const range = core.read<ScanData>(r.scan)!.data.range!;
  assertEquals(range, [0, 3858], "the reader's range of the small MR");
  const start = core.read<DisplayData>(r.display)!.data;
  const users = () => core.ledger().find((x) => x.id === r.scan.id)!.users;

  const d = taker!.begin({ name: "Red", image })!;
  assert(users().includes("window and level drag"), "held while dragging");
  const size = { w: 400, h: 300 };
  d.move(30, 0, size); // 30 pixels right: the window widens by 30 x range / 300
  d.move(0, 15, size); // 15 up: the level rises by 15 x range / 300
  const gain = (range[1] - range[0]) / 300;
  const now = core.read<DisplayData>(r.display)!.data;
  assert(Math.abs(now.window - (start.window + 30 * gain)) < 1e-9, JSON.stringify(now));
  assert(Math.abs(now.level - (start.level + 15 * gain)) < 1e-9, JSON.stringify(now));
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 0, "nothing recorded while dragging");
  d.end();
  const lines = core.record().filter((x) => x.what === "appearance changed");
  assertEquals(lines.map((x) => [x.by, x.before, x.after]), [["Window / Level", start, now]]);
  assert(!users().includes("window and level drag"), "let go at the release");

  // Far left and down: the window never below zero, the level kept near the range.
  const e = taker!.begin({ name: "Red", image })!;
  e.move(-100000, -100000, size);
  const low = core.read<DisplayData>(r.display)!.data;
  assert(low.window > 0, `window ${low.window}`);
  assert(low.level >= range[0] - low.window / 2 - 1e-9, `level ${low.level}`);
  e.cancel();
  assertEquals(core.read<DisplayData>(r.display)!.data, now, "Escape: back to where the drag began");
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 1, "and nothing recorded");
  assert(!users().includes("window and level drag"));
  letGo();
  assertEquals(taker, undefined);
});
