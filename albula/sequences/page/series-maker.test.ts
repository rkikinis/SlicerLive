// THE INFORMATION ABOUT A SERIES IN TIME, MADE (series-maker.ts; step 7 piece 1, STEP-7.md "The order at an opening"):
// version 1's fields from the volumes' labels and timings; made once, for a whole series none of whose scans is yet a frame,
// in the first notice with every volume open; never for part of a series; nothing for a database renamed; let go with the
// first frame released; by the series' own identifier, so a database renamed while it opens changes nothing; renamed
// with the series. The core's reader (core/series-info.ts) gives the
// frame chosen, the display a frame is drawn with, and version 1's member for a frame. The list of open scans is a
// stand-in (its notice and its list), the core the app's; a real opening is page/series-open.test.ts.

import { makeFramesReady } from "./series-maker.ts";
import { Core } from "../../core/core.ts";
import { DISPLAY, SCAN, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData, SERIES_INFO, SERIES_PLAYER, type SeriesPlayerData, standardRegistry } from "../../core/kinds.ts";
import { drawnWith, frameChosen, memberAt, memberOf, memberShown, ownDisplay, seriesOf, seriesPlays, shownMember } from "../../core/series-info.ts";
import { assert, assertEquals } from "../../core/testing.testing.ts";
import { firstPlayer, seriesInfo, SeriesMaker } from "./series-maker.ts";

Deno.test("series information: version 1's fields from the labels and timings, the heart's phases; a diffusion scan's labels indexed as text", () => {
  const vols = [0, 250, 500].map((ms, i) => ({ scan: `s${i}`, label: `x, ${i + 1} of 3`, copyLabel: `${ms} ms`, timing: { index: i, count: 3, label: `${ms} ms`, bpm: 86, delayMs: ms } }));
  const info = seriesInfo(vols, "p");
  assertEquals([info.frames, info.indexValues, info.times], [["s0", "s1", "s2"], ["0", "250", "500"], [0, 0.25, 0.5]]);
  assertEquals([info.indexName, info.indexUnit, info.indexType, info.bpm, info.player], ["delay after R-wave", "ms", "numeric", 86, "p"]);
  const dwi = seriesInfo([{ scan: "a", label: "b 0", copyLabel: "b 0" }, { scan: "b", label: "b 1000 · 0.71, 0.71, 0.00" }], "q");
  assertEquals([dwi.indexValues, dwi.indexUnit, dwi.times, "bpm" in dwi], [["0", "1000"], "", [null, null], false]);
  const named = seriesInfo([{ scan: "a", label: "AP" }, { scan: "b", label: "LAT" }], "q");
  assertEquals([named.indexValues, named.indexType, named.indexName], [["0", "1"], "text", "frame"]);
  assertEquals(firstPlayer(5), { frame: 0, frames: 5, playing: 0, speed: 4, realTime: 0, looped: 1, offered: 1 });
});

/** A core with `n` scans and their displays, and a stand-in for the list of open scans (its list and notice). */
function world(n: number) {
  const core = new Core(standardRegistry());
  const scans = Array.from({ length: n }, (_, v) => {
    const d = core.add(DISPLAY.name, { window: 100 + v, level: 50 }, "test", {}, `d${v}`);
    assert(d.ok);
    const s = core.add(SCAN.name, { voxels: new Int16Array(8), dims: [2, 2, 2], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, "test", { refs: { display: [d.id] } }, `v${v}`);
    assert(s.ok);
    return { hold: s.hold, display: d.id, open: { scan: s.id, display: d.id, database: "DB", series: "S", patient: "p", volume: v, volumes: n, seriesName: "CT HEART", label: `${v * 250} ms`, copyLabel: `${v * 250} ms`, timing: { index: v, count: n, label: `${v * 250} ms`, delayMs: v * 250 } } };
  });
  let shown: (typeof scans)[number]["open"][] = [];
  const fns = new Set<() => void>();
  const open = { list: () => shown.map((s) => ({ ...s })), onChange: (f: () => void) => { fns.add(f); return () => fns.delete(f); } };
  const all = () => scans.map((s) => s.open);
  const tell = (list = all()) => { shown = list; for (const f of fns) f(); };
  return { core, scans, open, tell };
}

Deno.test("series information: made once when every volume is open, never for part of a series; nothing more for a database renamed; let go with the first frame released, made again when opened again", () => {
  const w = world(3);
  // A notice while the opening still reads: two of three open.
  const maker = new SeriesMaker(w.core, w.open as never);
  w.tell(w.scans.slice(0, 2).map((s) => s.open));
  assertEquals(w.core.listOf(SERIES_INFO.name).length, 0, "part of a series makes nothing");
  w.tell(w.scans.map((s) => s.open));
  assertEquals(w.core.listOf(SERIES_INFO.name).length, 1);
  w.tell();
  assertEquals(w.core.listOf(SERIES_INFO.name).length, 1, "once");
  // The database renamed: the same scans under another name make nothing more.
  w.tell(w.scans.map((s) => ({ ...s.open, database: "DB2" })));
  assertEquals(w.core.listOf(SERIES_INFO.name).length, 1, "by the core's entries");
  const s = seriesOf(w.core, w.scans[1].open.scan)!;
  assertEquals([s.at, s.info.frames.length, s.player?.frames, s.player?.frame], [1, 3, 3, 0]);
  assertEquals(w.core.listOf(SERIES_PLAYER.name).map((p) => p.name), ["CT HEART player"]);
  // The first frame released (a series closed volume by volume): information and player go with it.
  w.core.release(w.scans[0].hold);
  assertEquals([w.core.listOf(SERIES_INFO.name).length, w.core.listOf(SERIES_PLAYER.name).length], [0, 0]);
  assertEquals(seriesOf(w.core, w.scans[1].open.scan), undefined);
  // What is left is part of a series: nothing made again.
  w.tell(w.scans.slice(1).map((s) => s.open));
  assertEquals(w.core.listOf(SERIES_INFO.name).length, 0);
  maker.close();
});

Deno.test("the core's reader: the frame chosen for any frame; every frame drawn with the first frame's display, a scan of one volume with its own; a frame beyond the series refused by the player", () => {
  const w = world(3);
  const maker = new SeriesMaker(w.core, w.open as never);
  w.tell();
  const [a, b, c] = w.scans.map((s) => s.open.scan);
  assertEquals([frameChosen(w.core, b), frameChosen(w.core, c)], [a, a]);
  assertEquals([drawnWith(w.core, a), drawnWith(w.core, b), drawnWith(w.core, c)], [w.scans[0].display, w.scans[0].display, w.scans[0].display]);
  assertEquals(ownDisplay(w.core, c), w.scans[2].display, "each frame's own display is kept");
  const player = seriesOf(w.core, a)!.info.player;
  assert(w.core.setAppearance(player, { frame: 2 }, "test").ok);
  assertEquals(frameChosen(w.core, a), c);
  const r = w.core.setAppearance(player, { frame: 3 }, "test");
  assert(!r.ok && /one of the series' 3 frames/.test(r.reason), JSON.stringify(r));
  assertEquals(w.core.peek<SeriesPlayerData>(player)!.frame, 2);
  maker.close();
  // With no information (the Sequences module switched off): every scan its own.
  assertEquals([frameChosen(w.core, b), drawnWith(w.core, b)], [b, w.scans[1].display]);
});

Deno.test("version 1's member for a frame: the same index value, else the latest earlier, else the first", () => {
  const idx = ["0", "250", "500", "750"];
  const m = [{ index: "250", id: "x" }, { index: "750", id: "y" }];
  assertEquals([0, 1, 2, 3].map((k) => memberAt(m, idx, k)?.id), ["x", "x", "x", "y"]);
  assertEquals(memberAt([], idx, 1), undefined);
  assertEquals(memberAt([{ index: "999", id: "z" }], idx, 1), undefined, "a member of no frame of the series");
});

Deno.test("series information: a database renamed while the series opens (its later volumes under the new name) still makes one; the series renamed renames its information (the critic of piece 1, findings 2 and 12)", () => {
  const w = world(3);
  const maker = new SeriesMaker(w.core, w.open as never);
  w.tell(w.scans.slice(0, 1).map((s) => s.open));
  w.tell([w.scans[0].open, ...w.scans.slice(1).map((s) => ({ ...s.open, database: "DB2" }))]);
  assertEquals(w.core.listOf(SERIES_INFO.name).map((e) => e.name), ["CT HEART"]);
  w.tell(w.scans.map((s) => ({ ...s.open, seriesName: "the heart" })));
  assertEquals(w.core.listOf(SERIES_INFO.name).map((e) => e.name), ["the heart"]);
  maker.close();
});

Deno.test("the scanner's pictures (piece 3): asked once the series is held; kept and named in the information; a failure and what was skipped said; an answer after the series closed changes nothing (its critic, finding 10)", async () => {
  const w = world(2);
  const said: string[] = [];
  let answer: (v: unknown) => void = () => {};
  const asked: string[] = [];
  const read = (db: string, series: string) => { asked.push(`${db}/${series}`); return new Promise((r) => { answer = r; }); };
  const maker = new SeriesMaker(w.core, w.open as never, read as never, (t) => said.push(t));
  w.tell(w.scans.map((s) => s.open));
  assertEquals(asked, ["DB/S"]);
  const id = w.core.listOf(SERIES_INFO.name)[0].id;
  answer({ ok: true, skipped: ["ECG: 16-bit samples (only 8-bit pictures are read)"], documents: [{ series: "E1", name: "ECG CT HEART", images: [{ dataUrl: "data:,", width: 2, height: 2, caption: "1 of 1" }] }] });
  await new Promise((r) => setTimeout(r, 0));
  assertEquals(maker.documentsOf(id).map((d) => d.name), ["ECG CT HEART"]);
  assertEquals(w.core.peek<{ documents: unknown }>(id)?.documents, [{ series: "E1", name: "ECG CT HEART" }]);
  assert(said.some((t) => /1 of its scanner's pictures not read/.test(t)), JSON.stringify(said));
  maker.close();
  // A failure said; an answer after the series is let go changes nothing.
  const v = world(2);
  const said2: string[] = [];
  let answer2: (x: unknown) => void = () => {};
  const m2 = new SeriesMaker(v.core, v.open as never, (() => new Promise((r) => { answer2 = r; })) as never, (t) => said2.push(t));
  v.tell(v.scans.map((s) => s.open));
  v.core.release(v.scans[0].hold);
  answer2({ ok: true, skipped: [], documents: [{ series: "E", name: "ECG", images: [] }] });
  await new Promise((r) => setTimeout(r, 0));
  assertEquals(v.core.listOf(SERIES_INFO.name).length, 0);
  m2.close();
  const x = world(2);
  const said3: string[] = [];
  const m3 = new SeriesMaker(x.core, x.open as never, (() => Promise.resolve({ ok: false, why: "the record could not be read" })) as never, (t) => said3.push(t));
  x.tell(x.scans.map((s) => s.open));
  await new Promise((r) => setTimeout(r, 0));
  assert(said3.some((t) => /not read: the record could not be read/.test(t)), JSON.stringify(said3));
  m3.close();
});

/** A segmentation of the core on scan `scan`, with its display; structures named in the order given. */
function addSeg(core: Core, scan: string, name: string, names: string[], visible: number[] = names.map(() => 1)) {
  const n = names.length;
  const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: names.flatMap((_, i) => [i / 10, 0.5, 0.5]), structureVisible: visible, structureOpacity: names.map(() => 1) } satisfies SegmentationDisplayData, "test", {}, `${name} display`);
  assert(d.ok, JSON.stringify(d));
  const labels = new Uint8Array(8);
  const g = core.add(SEGMENTATION.name, { voxels: labels, layers: [labels], dims: [2, 2, 2], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], scan, structures: names.map((nm, i) => ({ value: i + 1, name: nm })) } satisfies SegmentationData, "test", { scan, refs: { display: [d.id] } }, name);
  assert(g.ok, JSON.stringify(g));
  return { id: g.id, display: d.id, hold: g.hold };
}

Deno.test("segmentations in time (piece 4): a segmentation on a frame joins the companion named as it; the member for a frame by version 1's rule; a newer one at a frame replaces the older; the look handed over at a step by structure name; a member removed leaves its look to the next", () => {
  const w = world(3);
  const maker = new SeriesMaker(w.core, w.open as never);
  w.tell(w.scans.map((s) => s.open));
  const [f0, f1] = w.scans.map((s) => s.open.scan);
  const info = w.core.listOf(SERIES_INFO.name)[0].id;
  const a = addSeg(w.core, f0, "chambers", ["LV", "RV", "aorta"]);
  // The second phase lists the structures in another order: matched by name, not number (R3-3).
  const b = addSeg(w.core, f1, "chambers", ["aorta", "LV", "RV"]);
  const c = addSeg(w.core, f0, "coronaries", ["LAD"]);
  const comps = () => w.core.peek<{ companions: { name: string; members: { index: string; segmentation: string }[] }[] }>(info)!.companions;
  assertEquals(comps().map((x) => [x.name, x.members.map((m) => m.segmentation)]), [["chambers", [a.id, b.id]], ["coronaries", [c.id]]]);
  // Frame 0: a and c drawn; b not. Frame 2 has no member: the latest earlier (b) for chambers, c for coronaries (the first).
  assertEquals([memberShown(w.core, a.id), memberShown(w.core, b.id), memberShown(w.core, c.id)], [true, false, true]);
  // The aorta switched off on the member shown, then a step to frame 1: off on b too, by name.
  const sv = (id: string) => w.core.peek<SegmentationDisplayData>(id)!.structureVisible;
  assert(w.core.setAppearance(a.display, { structureVisible: [1, 1, 0] }, "the person").ok);
  maker.beforeFrame(info, 1);
  assert(w.core.setAppearance(w.core.peek<{ player: string }>(info)!.player, { frame: 1 }, "the player").ok);
  assertEquals(sv(b.display), [0, 1, 1], "the aorta (b's first) off");
  // No structure's own switch said on either: none handed over (2026-12-13).
  assert(!("structureVisible2D" in w.core.peek<SegmentationDisplayData>(b.display)!), "a switch list made where there was none");
  assertEquals([memberShown(w.core, a.id), memberShown(w.core, b.id), shownMember(w.core, a.id)], [false, true, b.id]);
  // A newer one on frame 1 replaces b, which becomes ordinary again (drawn on its own); it takes the look of b, on screen.
  const b2 = addSeg(w.core, f1, "chambers", ["LV", "RV", "aorta"]);
  assertEquals(comps()[0].members.map((m) => m.segmentation), [a.id, b2.id]);
  assertEquals([memberShown(w.core, b.id), sv(b2.display)], [true, [1, 1, 0]]);
  // EACH STRUCTURE'S OWN SWITCH IN THE SLICES handed over by name too (2026-12-13): the LV out of the slices on b2, a step
  // back to frame 0 puts it out of them on a (a's first).
  assert(w.core.setAppearance(b2.display, { structureVisible2D: [0, 1, 1] }, "the person").ok);
  maker.beforeFrame(info, 0);
  assert(w.core.setAppearance(w.core.peek<{ player: string }>(info)!.player, { frame: 0 }, "the player").ok);
  assertEquals(w.core.peek<SegmentationDisplayData>(a.display)!.structureVisible2D, [0, 1, 1]);
  maker.beforeFrame(info, 1);
  assert(w.core.setAppearance(w.core.peek<{ player: string }>(info)!.player, { frame: 1 }, "the player").ok);
  // b2, shown, removed: out of its companion; the member now shown (a, frame 0 the latest earlier) takes its last look.
  assert(w.core.setAppearance(b2.display, { structureVisible: [0, 1, 0] }, "the person").ok);
  w.core.release(b2.hold);
  assertEquals(comps()[0].members.map((m) => m.segmentation), [a.id]);
  assertEquals(sv(a.display), [0, 1, 0]);
  maker.close();
});

Deno.test("a companion emptied does not hand its look to another: looks are kept by the companion's name (the critic of piece 4, finding 1)", () => {
  const w = world(2);
  const maker = new SeriesMaker(w.core, w.open as never);
  w.tell(w.scans.map((s) => s.open));
  const f0 = w.scans[0].open.scan;
  const a = addSeg(w.core, f0, "chambers", ["LV"]);
  const c = addSeg(w.core, f0, "coronaries", ["LAD"]);
  assert(w.core.setAppearance(c.display, { visible: 0 }, "the person").ok);
  w.core.release(a.hold);
  const n = addSeg(w.core, f0, "aorta", ["aorta"]);
  assertEquals(w.core.peek<SegmentationDisplayData>(n.display)!.visible, 1, "the new companion takes no other's look");
  maker.close();
});

Deno.test("the phases of a heartbeat (AI segmentations' default, Every frame), and each frame its own index value though labels repeat (the critic of AI every frame, findings 1 and 2)", async () => {
  const { heartbeatPhases } = await import("../../core/series-info.ts");
  const heart = seriesInfo([0, 250, 500].map((ms, i) => ({ scan: `s${i}`, label: `${ms} ms`, timing: { index: i, count: 3, label: `${ms} ms`, bpm: 86, delayMs: ms } })), "p");
  assertEquals(heartbeatPhases(heart), true);
  // A diffusion scan's "t 1 · b 0" read as numbers rising by version 1's rule: not a heartbeat.
  const dwi = seriesInfo([1, 2, 3].map((t, i) => ({ scan: `d${i}`, label: `t ${t} · b 0` })), "q");
  assertEquals(heartbeatPhases(dwi), false);
  // Two frames labeled "213 ms": each its own index value, so a segmentation of the second does not take the first's place.
  const six = seriesInfo(["213 ms", "213 ms", "300 ms"].map((l, i) => ({ scan: `h${i}`, label: l })), "r");
  assertEquals(six.indexValues, ["213", "213 #2", "300"]);
  assertEquals(heartbeatPhases(six), true);
});

Deno.test("one grouping on every frame (Ron, 2026-11-27, \"Yes\"): a member arriving at a step, or joining, is folded as the member on screen is (the Segmentations module's foldLike); one being opened is asked once it is listed", async () => {
  const w = world(3);
  const listed = new Set<string>();
  const asked: [string, string][] = [];
  const segs = { list: () => [...listed].map((segmentation) => ({ segmentation })), foldLike: (id: string, like: string) => { asked.push([id, like]); } };
  const maker = new SeriesMaker(w.core, w.open as never, undefined, undefined, segs as never);
  w.tell(w.scans.map((s) => s.open));
  const [f0, f1, f2] = w.scans.map((s) => s.open.scan);
  const info = w.core.listOf(SERIES_INFO.name)[0].id;
  const a = addSeg(w.core, f0, "chambers", ["LV", "RV", "aorta"]);
  listed.add(a.id);
  const b = addSeg(w.core, f1, "chambers", ["aorta", "LV", "RV"]);
  listed.add(b.id);
  await Promise.resolve();
  // b joined while a was on screen: folded as a, once listed.
  assertEquals(asked, [[b.id, a.id]]);
  asked.length = 0;
  maker.beforeFrame(info, 1);
  assertEquals(asked, [[b.id, a.id]]);
  assert(w.core.setAppearance(w.core.peek<{ player: string }>(info)!.player, { frame: 1 }, "the player").ok);
  // A member joining on frame 2, listed after the core has it (as an opening does): asked once it is listed, as b.
  asked.length = 0;
  const c = addSeg(w.core, f2, "chambers", ["RV", "aorta", "LV"]);
  assertEquals(asked, []);
  listed.add(c.id);
  await Promise.resolve();
  assertEquals(asked, [[c.id, b.id]]);
  maker.close();
});

Deno.test("a scene's segmentations join as the scene placed them (TRACKING-LIST 34): by the sequence their nodes name, whatever their names; one the scene holds outside any sequence stays ordinary; one made here joins by name", async () => {
  const w = world(3);
  const kept = new Map<string, Record<string, unknown>>();
  const segs = { list: () => [...kept].map(([segmentation, k]) => ({ segmentation, kept: k })), foldLike: () => {} };
  const maker = new SeriesMaker(w.core, w.open as never, undefined, undefined, segs as never);
  w.tell(w.scans.map((s) => s.open));
  const [f0, f1, f2] = w.scans.map((s) => s.open.scan);
  const info = w.core.listOf(SERIES_INFO.name)[0].id;
  const comps = () => w.core.peek<{ companions: { name: string; members: { segmentation: string }[] }[] }>(info)!.companions.map((c) => c.members.map((m) => m.segmentation));
  const fromScene = (scan: string, name: string, sequence?: string) => {
    const g = addSeg(w.core, scan, name, ["body"]);
    kept.set(g.id, { type: "segmentation", referenceImage: "n1", ...(sequence ? { sequence } : {}) });
    return g;
  };
  // The scene's family n43: one member named "X (2)" after a rerun on its frame; the earlier result there, "X", outside.
  const a = fromScene(f0, "X", "n43"), b = fromScene(f1, "X (2)", "n43"), old = fromScene(f1, "X");
  const c = fromScene(f2, "X", "n43");
  await Promise.resolve(); await Promise.resolve();
  assertEquals(comps(), [[a.id, b.id, c.id]], "the family as the scene placed it; the earlier one not in it");
  assertEquals(memberOf(w.core, old.id), undefined);
  // A family of another sequence with the same members' name stays apart.
  const d = fromScene(f0, "X", "n50");
  await Promise.resolve(); await Promise.resolve();
  assertEquals(comps(), [[a.id, b.id, c.id], [d.id]]);
  // Made here (no scene node): joins by its name, the family named "X".
  const e = addSeg(w.core, f2, "X", ["body"]);
  kept.set(e.id, {});
  await Promise.resolve(); await Promise.resolve();
  assertEquals(comps()[0], [a.id, b.id, e.id]);
  maker.close();
});

Deno.test("a series that plays (its frames made ready ahead, piece 7): times in ms rising frame by frame; not a diffusion scan, a resting-state fMRI, names or one frame", () => {
  const heart = seriesInfo([213, 250, 300, 350, 400].map((ms, i) => ({ scan: `s${i}`, label: `${ms} ms`, copyLabel: `${ms} ms` })), "p");
  assertEquals(seriesPlays(heart), true);
  const dwi = seriesInfo(["b 0", "b 1000 · 0.71, 0.71, 0.00", "b 1000 · 0.00, 0.71, 0.71"].map((l, i) => ({ scan: `d${i}`, label: l })), "q");
  assertEquals(seriesPlays(dwi), false, "repeated b-values");
  // The labels the 2026-11-27 critic recorded (a diffusion scan with its volumes' places first; a resting-state fMRI; two
  // b-values): their first numbers rise, but none is a time (the critic of piece 7, finding 4).
  for (const labels of [["t 1 · b 0", "t 2 · b 0", "t 3 · b 1500 · 0.71, 0.71, 0.00"], ["1 of 488", "2 of 488", "3 of 488"], ["b 1500", "b 3000"]]) {
    assertEquals(seriesPlays(seriesInfo(labels.map((l, i) => ({ scan: `m${i}`, label: l })), "q")), false, labels[0]);
  }
  const twice = seriesInfo(["213 ms", "250 ms", "213 ms"].map((l, i) => ({ scan: `t${i}`, label: l })), "r");
  assertEquals([twice.indexValues[2], seriesPlays(twice)], ["213 #3", false]);
  assertEquals(seriesPlays(seriesInfo([{ scan: "a", label: "AP" }, { scan: "b", label: "LAT" }], "q")), false, "names");
  assertEquals(seriesPlays(seriesInfo([{ scan: "a", label: "100 ms" }], "q")), false, "one frame");
});

Deno.test("several scans of one series, not frames in time (stage 1, TRACKING-LIST 58): no series in time is made of them", () => {
  // The lung case's multi-pass CT: four acquisitions of one series, each its own volume, as Slicer loads them.
  const w = world(4);
  const maker = new SeriesMaker(w.core, w.open as never);
  const times = ["10:09:34", "10:10:10", "10:12:23", "10:15:27"];
  // (The stand-in list's own type has a heart's timing; the list of open scans gives this kind since version 5.)
  w.tell(w.scans.map((s, i) => ({ ...s.open, label: times[i], copyLabel: times[i], timing: { index: i, count: 4, label: times[i], kind: "acquisition" } })) as never);
  assertEquals([w.core.listOf(SERIES_INFO.name).length, w.core.listOf(SERIES_PLAYER.name).length], [0, 0]);
  assertEquals(w.scans.map((s) => seriesOf(w.core, s.open.scan)), [undefined, undefined, undefined, undefined]);
  maker.close();
});

Deno.test("a series of parts (stage 1; Ron, 2026-12-10, 11:43): its bolus frames make a series in time of their own; the pass and the localizer stay volumes", () => {
  // One pass, one localizer, three bolus images at one table position, all of one series.
  const w = world(5);
  const maker = new SeriesMaker(w.core, w.open as never);
  const t = [{ kind: "acquisition", label: "" }, { kind: "localizer", label: "09:59:00" }, ...[1, 2, 3].map((k) => ({ kind: "frame", group: "acquisitionNumber 1", label: `${k} of 3`, timeSec: 61000 + k }))];
  w.tell(w.scans.map((s, i) => ({ ...s.open, label: t[i].label, copyLabel: t[i].label, timing: { index: i, count: 5, ...t[i] } })) as never);
  const infos = w.core.listOf(SERIES_INFO.name);
  assertEquals(infos.length, 1);
  const s = seriesOf(w.core, w.scans[3].open.scan)!;
  assertEquals([s.info.frames, s.info.indexValues], [[2, 3, 4].map((i) => w.scans[i].open.scan), ["1", "2", "3"]]);
  assertEquals([seriesOf(w.core, w.scans[0].open.scan), seriesOf(w.core, w.scans[1].open.scan)], [undefined, undefined]);
  maker.close();
});

Deno.test("frames made ready, by the Sequences module: once for a series that plays, from the frame chosen; never for a series that does not play; the status line's words as before (CORE-DESIGN-PLAN.md, seventh draft, piece B4)", async () => {
  // A stand-in for the core (its notice of the list, its peek and names) and for the views' prepare and the status line.
  const data = new Map<string, unknown>();
  let told: ((id: string, kind: string) => void) | undefined;
  const core = { onListChange: (fn: (id: string, kind: string) => void) => { told = fn; return () => { told = undefined; }; }, peek: <D>(id: string) => data.get(id) as D | undefined, nameOf: (id: string) => (id === "heart" ? "Cine heart" : undefined) };
  const asked: string[][] = [];
  const said: string[] = [];
  const stop = makeFramesReady(core as never, (frames, step) => { asked.push([...frames]); for (let i = 0; i < frames.length; i++) step(i, frames.length); return Promise.resolve(frames.length); }, (t) => said.push(t));
  const info = (indexType: string, indexUnit: string, values: string[]) => ({ frames: values.map((_, i) => `f${i}`), indexValues: values, times: values.map(() => null), indexName: "time", indexUnit, indexType, companions: [], documents: [], player: "player" });
  data.set("player", { frame: 1 });
  // A series that plays (a time rising frame by frame, in ms): prepared once, from the frame chosen (1).
  data.set("heart", info("numeric", "ms", ["0", "40", "80"]));
  told!("heart", SERIES_INFO.name);
  await new Promise((r) => setTimeout(r, 0));
  assertEquals(asked, [["f1", "f2", "f0"]]);
  assertEquals(said.slice(0, 3), ["Cine heart: preparing frame 1 of 3…", "Cine heart: preparing frame 2 of 3…", "Cine heart: preparing frame 3 of 3…"]);
  assert(/^Cine heart: 3 frames ready \(\d+\.\d s\)$/.test(said[3]), said[3]);
  // Told again of the same series, or of another kind: nothing more.
  told!("heart", SERIES_INFO.name);
  told!("heart", "scan");
  // A series that does not play (a diffusion scan's frames, by b-value): not prepared; its frames are made when first shown.
  data.set("dwi", info("numeric", "s/mm2", ["0", "1000", "1000"]));
  told!("dwi", SERIES_INFO.name);
  await new Promise((r) => setTimeout(r, 0));
  assertEquals(asked.length, 1);
  assertEquals(said.length, 4);
  stop();
  assertEquals(told, undefined);
});
