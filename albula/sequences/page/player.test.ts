// PLAYING A SERIES (player.ts; step 7 piece 2): version 1's player, its steps written in the core as version 2 records them.
// A play is one line in the record, Play to Pause, a change of speed while it plays inside it; a scrub one line; a step one
// line, the number wrapping; the speed set while paused one line (− or +; version 1's slider); another writer of the player stops the play, which then
// says playing 0; the series let go while it plays stops it; only series offered are driven. A core of the app's, frames
// as plain entries; the timer real, at a speed of 30 a second.

import { Core } from "../../core/core.ts";
import { SCAN, SERIES_INFO, SERIES_PLAYER, type SeriesPlayerData, standardRegistry } from "../../core/kinds.ts";
import { assert, assertEquals } from "../../core/testing.testing.ts";
import { SeriesPlayer } from "./player.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function world(frames = 5, speed = 30) {
  const core = new Core(standardRegistry());
  const scans = Array.from({ length: frames }, (_, v) => {
    const s = core.add(SCAN.name, { voxels: new Int16Array(8), dims: [2, 2, 2], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, "test", {}, `v${v}`);
    assert(s.ok);
    return s.id;
  });
  const p = core.add(SERIES_PLAYER.name, { frame: 0, frames, playing: 0, speed, realTime: 0, looped: 1, offered: 1 } satisfies SeriesPlayerData, "test", {}, "a player");
  assert(p.ok);
  const i = core.add(SERIES_INFO.name, { frames: scans, indexValues: scans.map((_, k) => String(k * 100)), times: scans.map((_, k) => k * 0.1), indexName: "delay after R-wave", indexUnit: "ms", indexType: "numeric", bpm: 60, companions: [], documents: [], player: p.id }, "test", {}, "CT HEART");
  assert(i.ok);
  const lines = () => core.record().filter((r) => r.id === p.id && r.what === "appearance changed");
  const v = () => core.peek<SeriesPlayerData>(p.id)!;
  return { core, player: p.id, info: i, infoId: i.id, lines, v };
}

Deno.test("a play: one line from Play to Pause; frames move meanwhile; a change of speed while playing inside the same line", async () => {
  const w = world();
  const pl = new SeriesPlayer(w.core);
  assertEquals(pl.current, w.infoId);
  // Counted, not looked at after a wait: at 30 a second a five-frame play wraps every 167 ms, so where it stands after a
  // wait is chance (the critic of piece 2, finding 9).
  let steps = 0;
  w.core.watchAppearance((id) => { if (id === w.player) steps++; });
  pl.play();
  assertEquals(w.v().playing, 1);
  await sleep(150);
  assert(steps >= 3, `it stepped (${steps})`);
  // The speed while it plays: written as the slider moves, the play going on; taken at the release (finding 8).
  pl.setSpeed(20);
  const before = steps;
  await sleep(120);
  assert(steps > before, "still playing while the slider moves");
  pl.speedEnd();
  assertEquals(w.lines().length, 0, "nothing recorded while it plays");
  pl.stop();
  assertEquals([w.v().playing, w.v().speed], [0, 20]);
  assertEquals(w.lines().length, 1);
  const line = w.lines()[0] as { before: SeriesPlayerData; after: SeriesPlayerData };
  assertEquals([line.before.playing, line.before.speed, line.after.playing, line.after.speed], [0, 30, 0, 20]);
});

Deno.test("a step: stops the play, one line, the number wrapping; a scrub: one line from its first move to its release; the speed while paused: one line", async () => {
  const w = world();
  const pl = new SeriesPlayer(w.core);
  pl.step(-1);
  assertEquals(w.v().frame, 4, "Previous from the first is the last");
  pl.step(7);
  assertEquals(w.v().frame, 2);
  assertEquals(w.lines().length, 2);
  pl.play();
  await sleep(80);
  pl.step(2);
  const n = w.lines().length;
  // A scrub from frame 2: one line from its first move to its release, wherever the play had stood.
  pl.scrub(1);
  assertEquals([w.v().playing, w.v().frame], [0, 1]);
  pl.scrub(3);
  pl.scrub(0);
  pl.scrubEnd();
  assertEquals([w.v().frame, w.lines().length], [0, n + 1]);
  pl.setSpeed(5);
  pl.setSpeed(8);
  pl.speedEnd();
  assertEquals([w.v().speed, w.lines().length], [8, n + 2]);
});

Deno.test("another writer of the player stops the play, which says playing 0; the series let go stops it; a series not offered is not driven", async () => {
  const w = world();
  const pl = new SeriesPlayer(w.core);
  pl.play();
  await sleep(80);
  assert(w.core.setAppearance(w.player, { frame: 2 }, "a scene opened").ok);
  await sleep(120);
  assertEquals([pl.isPlaying, w.v().playing, w.v().frame], [false, 0, 2]);
  pl.play();
  await sleep(50);
  w.core.release(w.info.hold);
  await sleep(50);
  assertEquals(pl.isPlaying, false);
  const x = world();
  const px = new SeriesPlayer(x.core);
  assert(x.core.setAppearance(x.player, { offered: 0 }, "the diffusion module").ok);
  // Not offered in the player, still listed and chosen in the panel (version 1's: the panel listed every series).
  assertEquals([px.offered().length, px.all().length, px.current], [0, 1, x.infoId]);
});

Deno.test("real time: the scanner's times decide the frame; on and off while playing inside the play's line", async () => {
  const w = world(5, 4);
  const pl = new SeriesPlayer(w.core);
  pl.setRealTime(true);
  assertEquals([w.v().realTime, w.lines().length], [1, 1]);
  pl.play();
  // 0.1 s a frame in a beat of 1 s at 60 bpm: within 0.25 s it has moved past the first.
  await sleep(250);
  assert(w.v().frame >= 1, `frame ${w.v().frame}`);
  pl.setRealTime(false);
  pl.stop();
  assertEquals([w.v().realTime, w.lines().length], [0, 2]);
});

Deno.test("Pause right after another writer ended the play, before a tick saw it: playing 0 written (the critic of piece 2, finding 7)", async () => {
  const w = world(5, 1);
  const pl = new SeriesPlayer(w.core);
  pl.play();
  assert(w.core.setAppearance(w.player, { frame: 3 }, "a scene opened").ok);
  pl.stop();
  assertEquals([pl.isPlaying, w.v().playing, w.v().frame], [false, 0, 3]);
  await sleep(20);
});
