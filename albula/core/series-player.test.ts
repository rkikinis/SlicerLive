// A SERIES' PLAYER'S FRAMES (core/kinds.ts SERIES_PLAYER; the review of 2026-11-28, core, finding 13): a frame beyond the
// frames is refused, and so are fewer frames than the frame shown needs; both together, when they agree, are taken.
import { Core } from "./core.ts";
import { SERIES_PLAYER, type SeriesPlayerData, standardRegistry } from "./kinds.ts";
import { assert, assertEquals } from "./testing.testing.ts";

Deno.test("a series' player: no frame beyond its frames, and no fewer frames than the frame shown needs", () => {
  const core = new Core(standardRegistry());
  const p = core.add(SERIES_PLAYER.name, { frame: 7, frames: 10, playing: 0, speed: 4, realTime: 0, looped: 1, offered: 1 } satisfies SeriesPlayerData, "test");
  assert(p.ok);
  assert(!core.setAppearance(p.id, { frame: 10 }, "test").ok, "frame 10 of 10");
  assert(!core.setAppearance(p.id, { frames: 2 }, "test").ok, "2 frames while frame 7 is shown");
  assert(core.setAppearance(p.id, { frame: 1, frames: 2 }, "test").ok, "both together");
  assertEquals([core.peek<SeriesPlayerData>(p.id)!.frame, core.peek<SeriesPlayerData>(p.id)!.frames], [1, 2]);
});
