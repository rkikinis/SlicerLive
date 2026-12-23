// The core, tests 1 and 3 of step 1 and the bookkeeping half of test 2 (the memory half runs in a process of its own: release.solo.ts).
// Written once over every kind the registry knows; a test that applies only to some kinds asks the kind. Real data:
// both volumes of a small two-volume series, read from its working copy (read only).

import { LiveScene } from "../steve/render/livescene.ts";
import { Core, type Hold } from "./core.ts";
import { copyVolumes } from "./zarr-copy.ts";
import { planeFields, preset, rotatePlane } from "./plane.ts";
import { CAMERA, type CameraData, VIEW_3D, type View3DData, DISPLAY, type DisplayData, type Kind, Registry, SCAN, type ScanData, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData, SERIES_INFO, SERIES_PLAYER, type SeriesInfoData, type SeriesPlayerData, standardRegistry, undeclared, VIEW_PLACE, type ViewPlaceData } from "./kinds.ts";
import { assert, assertEquals, assertThrows, copyOf, pieceHash, seriesByPrint, sha256Hex, SMALL, TEST_RECORD, type TestRecord } from "./testing.testing.ts";

function registry(): Registry {
  const r = standardRegistry();
  r.register(TEST_RECORD);
  return r;
}

/** One sample of every kind the registry knows, added to the core by `user`; returns their holds by kind. */
async function samples(core: Core, user: string): Promise<Map<string, Hold[]>> {
  const holds = new Map<string, Hold[]>();
  const put = (k: string, h: Hold) => holds.set(k, [...(holds.get(k) ?? []), h]);
  for (let f = 0; f < SMALL.volumes; f++) {
    const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), f, user);
    if ("ok" in r) throw new Error(r.reason);
    put(SCAN.name, r.scan);
    put(DISPLAY.name, r.display);
  }
  const t = core.add(TEST_RECORD.name, { note: "first", values: [1, 2, 3] } satisfies TestRecord, user);
  assert(t.ok, JSON.stringify(t));
  put(TEST_RECORD.name, t.hold);
  const p = core.add(VIEW_PLACE.name, { fitted: 0, centerR: 1, centerA: 2, centerS: 3, fieldOfView: 200 } satisfies ViewPlaceData, user);
  assert(p.ok, JSON.stringify(p));
  put(VIEW_PLACE.name, p.hold);
  const cam = core.add(CAMERA.name, { fitted: 1, posR: 0, posA: 500, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 } satisfies CameraData, user);
  assert(cam.ok, JSON.stringify(cam));
  put(CAMERA.name, cam.hold);
  const v3 = core.add(VIEW_3D.name, { drawing: 1, background: 0, marker: 0 } satisfies View3DData, user);
  assert(v3.ok, JSON.stringify(v3));
  put(VIEW_3D.name, v3.hold);
  // A segmentation on the first scan: two structures, a voxel each (step 6 piece 1).
  const on = holds.get(SCAN.name)![0].id, scan = core.use<ScanData>(on, user)!;
  const n = scan.data.dims[0] * scan.data.dims[1] * scan.data.dims[2], labels = new Uint8Array(n);
  labels[0] = 1; labels[n - 1] = 2;
  core.release(scan.hold);
  const seg = core.add(SEGMENTATION.name, { voxels: labels, layers: [labels], dims: scan.data.dims, ijkToRAS: scan.data.ijkToRAS, scan: on, structures: [{ value: 1, name: "one" }, { value: 2, name: "two" }] } satisfies SegmentationData, user, { dims: scan.data.dims, ijkToRAS: scan.data.ijkToRAS, scan: on }, "a segmentation");
  assert(seg.ok, JSON.stringify(seg));
  put(SEGMENTATION.name, seg.hold);
  const sd = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [1, 0, 0, 0, 1, 0], structureVisible: [1, 1], structureOpacity: [1, 0.5] } satisfies SegmentationDisplayData, user, {}, "a segmentation display");
  assert(sd.ok, JSON.stringify(sd));
  put(SEGMENTATION_DISPLAY.name, sd.hold);
  // A series' information over the two volumes, and its player (step 7 piece 1).
  const pl = core.add(SERIES_PLAYER.name, { frame: 0, frames: 2, playing: 0, speed: 4, realTime: 0, looped: 1, offered: 1 } satisfies SeriesPlayerData, user, {}, "a player");
  assert(pl.ok, JSON.stringify(pl));
  put(SERIES_PLAYER.name, pl.hold);
  const frames = holds.get(SCAN.name)!.map((h) => h.id);
  const si = core.add(SERIES_INFO.name, { frames, indexValues: ["0", "1"], times: [0, null], indexName: "frame", indexUnit: "", indexType: "numeric", companions: [], documents: [], player: pl.id } satisfies SeriesInfoData, user, {}, "a series");
  assert(si.ok, JSON.stringify(si));
  put(SERIES_INFO.name, si.hold);
  return holds;
}

Deno.test("kinds: every kind declares everything, and a kind that leaves something out is refused", () => {
  for (const k of registry().all()) assertEquals(undeclared(k), [], `kind ${k.name}`);
  const r = new Registry();
  const half = { name: "half", sharing: "copy", changeable: true, bytes: () => 0 } as unknown as Kind;
  const e = assertThrows(() => r.register(half));
  assert(/does not declare: appearance, appearanceFields, appearanceLists, appearanceProblem, appearanceListProblem, drawable/.test(e.message), e.message);
  assertEquals(r.all().length, 0);
});

Deno.test("1. in through the core: every kind's sample is in the ledger with its kind and size; each volume is itself", async () => {
  const core = new Core(registry());
  const holds = await samples(core, "loader");
  for (const k of registry().all()) assert((holds.get(k.name) ?? []).length > 0, `no sample of kind ${k.name}`);
  const rows = core.ledger();
  for (const [kind, list] of holds) {
    for (const h of list) {
      const row = rows.find((r) => r.id === h.id);
      assert(row, `${h.id} is not in the ledger`);
      assertEquals(row.kind, kind);
      assert(row.bytes.page > 0, `${h.id} has no size`);
    }
  }
  // A scan's size is its voxel bytes, exactly; one entry per volume of the series; and volume N is volume N: its voxels
  // are the bytes of its own piece (each volume of this series is one piece), and the two volumes differ.
  const scans = holds.get(SCAN.name)!;
  assertEquals(scans.length, SMALL.volumes);
  const sums: string[] = [];
  for (let f = 0; f < scans.length; f++) {
    const h = core.read<ScanData>(scans[f])!;
    assertEquals(core.ledger().find((r) => r.id === h.id)!.bytes.page, SMALL.bytes);
    assertEquals(h.data.dims, SMALL.dims);
    const sum = await sha256Hex(h.data.voxels);
    assertEquals(`sha256-${sum}`, await pieceHash(SMALL.database, SMALL.series, f, "0.0.0"), `volume ${f} is not its own piece`);
    sums.push(sum);
  }
  assert(sums[0] !== sums[1], "the two volumes have the same voxels");
});

Deno.test("1. data is reachable only through the core: nothing for an entry that is not there, no scene to reach", async () => {
  const core = new Core(registry());
  await samples(core, "loader");
  assertEquals(core.use("scan-999", "someone"), undefined);
  assertEquals(await core.texture({ id: "scan-999", user: "someone" }, {} as GPUDevice), undefined);
  // The core's own fields are private: nothing on the object leads to the scene or the entries.
  assertEquals(Object.keys(core), []);
  for (const name of Object.getOwnPropertyNames(Object.getPrototypeOf(core))) {
    assert(!/scene|entries|nodes/i.test(name), `the core shows ${name}`);
  }
  // A copy that is not there is refused, and nothing is added.
  const before = core.ledger().length;
  const r = await core.loadScan(await copyOf(SMALL.database, "no-such-series"), 0, "loader");
  assert("ok" in r && !r.ok, "a missing copy was not refused");
  assertEquals(core.ledger().length, before);
});

Deno.test("2. kept track of: what, where, which version, who holds it; only a hold lets go; released at the last", async () => {
  const core = new Core(registry());
  const holds = await samples(core, "loader");
  for (const k of registry().all()) {
    const loader = holds.get(k.name)![0];
    const viewer = core.use(loader.id, "viewer")!.hold;
    let row = core.ledger().find((r) => r.id === loader.id)!;
    assertEquals(row.users, ["loader", "viewer"]);
    assertEquals(row.where, ["page"]);
    assertEquals(row.version, 1);
    // A name is not a hold: someone else cannot let go for the viewer.
    assert(!core.release({ id: loader.id, user: "viewer" }).ok, "a made-up hold let go");
    assertEquals(core.ledger().find((r) => r.id === loader.id)!.users, ["loader", "viewer"]);
    assert(core.release(loader).ok);
    row = core.ledger().find((r) => r.id === loader.id)!;
    assertEquals(row.users, ["viewer"]);
    assert(core.release(viewer).ok);
    assertEquals(core.ledger().find((r) => r.id === loader.id), undefined, `${k.name} not released`);
    assertEquals(core.use(loader.id, "late"), undefined);
    assert(!core.release(viewer).ok, "a second release was not refused");
  }
  assertEquals(core.record().filter((r) => r.what === "released").length, registry().all().length);
});

Deno.test("3. a change through the core makes a new version, in the scene and the record; the old one kept while held", () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  // The kinds whose data is a record of their own (a segmentation's change, its names with the same labels: its own test).
  for (const k of registry().all().filter((k) => k.changeable && k.sharing === "copy")) {
    const a = core.add(k.name, { note: "first", values: [1] }, "author");
    assert(a.ok);
    const old = core.use<TestRecord>(a.id, "holder")!;
    const c = core.change(a.id, { note: "second", values: [2] }, "editor");
    assert(c.ok && c.version === 2, JSON.stringify(c));
    // The scene holds the change itself, not only its number.
    const node = scene.nodes.get(a.id) as Record<string, unknown>;
    assertEquals([node.note, node.values, node.version], ["second", [2], 2]);
    const now = core.use<TestRecord>(a.id, "reader")!;
    assertEquals(now.data.note, "second");
    assertEquals(old.data.note, "first");
    assertEquals(core.ledger().find((r) => r.id === a.id)!.versionsKept, [1, 2]);
    assertEquals(core.record().filter((r) => r.id === a.id && r.what === "changed").map((r) => [r.by, r.version]), [["editor", 2]]);
    // The holder lets go; the author still holds version 1 (it added it), so it stays until the author moves on.
    core.release(old.hold);
    assertEquals(core.ledger().find((r) => r.id === a.id)!.versionsKept, [1, 2]);
    core.read(a.hold);
    assertEquals(core.ledger().find((r) => r.id === a.id)!.versionsKept, [2]);
  }
  // Kinds that cannot be changed refuse, and nothing is recorded.
  for (const k of registry().all().filter((k) => !k.changeable)) {
    const a = core.add(k.name, k.name === SCAN.name ? { voxels: new Int16Array(1), dims: [1, 1, 1], ijkToRAS: [] }
      : k.name === SEGMENTATION.name ? { voxels: new Uint8Array(1), layers: [], dims: [1, 1, 1], ijkToRAS: [], scan: "", structures: [] }
      : { window: 1, level: 0 }, "author");
    assert(a.ok);
    assert(!core.change(a.id, {}, "editor").ok, `${k.name} was changed`);
    assertEquals(core.record().filter((r) => r.id === a.id && r.what === "changed").length, 0);
  }
});

Deno.test("3. a change around the core, over every kind: refused where it can be, found where it cannot", async () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const holds = await samples(core, "loader");
  for (const k of registry().all()) {
    const h = core.read<Record<string, unknown>>(holds.get(k.name)![0])!;
    // The handle and every plain part of the data are frozen.
    assertThrows(() => { (h as { version: number }).version = 7; }, `${k.name}: a handle was changed`);
    const d = h.data;
    for (const key of Object.keys(d)) {
      assertThrows(() => { d[key] = null; }, `${k.name}: its ${key} was replaced`);
      const v = d[key];
      if (Array.isArray(v)) assertThrows(() => { (v as unknown[])[0] = -99; }, `${k.name}: its ${key} was changed in place`);
    }
  }
  assertEquals(await core.verify(), []);
  // A scan's voxels cannot be frozen; changing them in place is found by the core's check, and recorded once.
  const scan = core.read<ScanData>(holds.get(SCAN.name)![0])!;
  scan.data.voxels.fill(0, 0, 50000);
  assertEquals(await core.verify(), [`${scan.id}: its voxels were changed around the core`]);
  await core.verify();
  assertEquals(core.record().filter((r) => r.what === "changed around the core").length, 1);
  // Code that holds the scene (this test plays it) changes a node directly, then writes a node through the scene.
  const t = holds.get(TEST_RECORD.name)![0];
  (scene.nodes.get(t.id) as Record<string, unknown>).version = 99;
  assert((await core.verify()).includes(`${t.id} in the scene is not what the core wrote`));
  scene.write({ op: "put", id: "intruder", node: { type: "x", id: "intruder" } });
  assert(core.record().some((r) => r.what === "changed around the core" && r.id === "intruder"), "a write around the core was not recorded");
  assert((await core.verify()).includes("intruder is in the scene, and the core did not put it there"));
});

Deno.test("3. a write the scene does not take is reported as refused, and nothing changes", () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const a = core.add(TEST_RECORD.name, { note: "first", values: [1] }, "author");
  assert(a.ok);
  // The scene drops every write from now on, behind the core's back.
  (scene as unknown as { write: () => void }).write = () => {};
  const c = core.change(a.id, { note: "second", values: [2] }, "editor");
  assert(!c.ok && /did not take/.test(c.reason), JSON.stringify(c));
  assertEquals(core.ledger().find((r) => r.id === a.id)!.version, 1);
  assertEquals(core.use<TestRecord>(a.id, "reader")!.data.note, "first");
  assertEquals(core.record().filter((r) => r.what === "changed").length, 0);
});

Deno.test("3. window and level are appearance: only they, as numbers; recorded with before and after; no new version", async () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  const voxels = core.read<ScanData>(r.scan)!.data.voxels;
  const before = await sha256Hex(voxels);
  // The display settings' fields here; where a slice view looks has its own test below. A new appearance kind fails here
  // until it has a test of its own (critic 2026-11-18, qa/2026-11-18-step-4-part-4.md finding 11).
  assertEquals(registry().all().filter((k) => k.appearance).map((k) => k.name).sort(), [CAMERA.name, DISPLAY.name, SEGMENTATION_DISPLAY.name, SERIES_PLAYER.name, VIEW_3D.name, VIEW_PLACE.name].sort());
  for (const k of registry().all().filter((k) => k.name === DISPLAY.name)) {
    const id = r.display.id;
    const was = core.read<DisplayData>(r.display)!.data;
    // Anything but the kind's appearance fields, as numbers, is refused, and nothing reaches the scene or the record.
    const nodeBefore = JSON.stringify(scene.nodes.get(id));
    for (const bad of [{ id: "hijack" }, { type: "image" }, { version: 42 }, { voxels: [1, 2, 3] }, { window: "wide" }, { window: NaN }, {},
      { window: 300, type: "image" },
      // Numbers outside what each field means (critic 2026-11-17, part 2, finding 5).
      { window: 0 }, { window: -50 }, { interpolate: 0.5 }, { interpolate: 7 }, { colorTable: 99 }, { colorTable: -3 }, { colorTable: 2.5 }]) {
      assert(!core.setAppearance(id, bad, "intruder").ok, `accepted ${JSON.stringify(bad)}`);
    }
    assertEquals(JSON.stringify(scene.nodes.get(id)), nodeBefore);
    assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 0);
    const c = core.setAppearance(id, { window: 400, level: 40 }, "radiologist");
    assert(c.ok && c.version === 1, JSON.stringify(c));
    assertEquals(core.read<DisplayData>(r.display)!.data, { window: 400, level: 40 });
    const node = scene.nodes.get(id) as Record<string, unknown>;
    assertEquals([node.window, node.level], [400, 40]);
    const rec = core.record().filter((x) => x.what === "appearance changed");
    assertEquals(rec.map((x) => [x.by, x.id, x.version, x.before, x.after]), [["radiologist", id, 1, was, { window: 400, level: 40 }]]);
    assertEquals(core.ledger().find((x) => x.id === r.scan.id)!.version, 1);
    // The same values again change nothing and add no line (critic 2026-11-17, part 2, finding 10).
    assert(core.setAppearance(id, { window: 400, level: 40 }, "radiologist").ok);
    assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 1);
    // Interpolate and a color table that exist are taken.
    assert(core.setAppearance(id, { interpolate: 0, colorTable: 1 }, "radiologist").ok);
    assertEquals(core.read<DisplayData>(r.display)!.data, { window: 400, level: 40, interpolate: 0, colorTable: 1 });
    // A threshold whose lower end is above its upper end is refused, set at once or one end after the other (critic
    // 2026-11-18, part 5ab, finding 11).
    assert(!core.setAppearance(id, { thresholdOn: 1, thresholdLower: 300, thresholdUpper: 100 }, "x").ok);
    assert(core.setAppearance(id, { thresholdLower: 100, thresholdUpper: 300 }, "x").ok);
    assert(!core.setAppearance(id, { thresholdLower: 400 }, "x").ok);
    assert(core.setAppearance(id, { thresholdLower: 300 }, "x").ok);
    assertEquals(await core.verify(), []);
  }
  assertEquals(await sha256Hex(voxels), before);
  assert(!core.change(r.display.id, { window: 1, level: 1 }, "x").ok);
  assert(!core.setAppearance(r.scan.id, { window: 1 }, "x").ok);
});

Deno.test("4. the core's one drag: each move shown at once and not recorded; the release one line from start to end; Escape back to the start, nothing recorded (step 4; Ron, 11-11/12, 11-17 13:50)", async () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  const id = r.display.id;
  const was = core.read<DisplayData>(r.display)!.data;
  const lines = () => core.record().filter((x) => x.what === "appearance changed");
  const node = () => { const n = scene.nodes.get(id) as Record<string, unknown>; return [n.window, n.level]; };

  // A drag with moves: the scene follows each move at once; nothing recorded until the release; then one line.
  const d = core.beginDrag(id, "Window / Level");
  if (!d.ok) throw new Error(d.reason);
  assertEquals(d.start, { window: was.window, level: was.level });
  assert(!core.beginDrag(id, "someone else").ok, "one drag at a time on an entry");
  for (const w of [500, 600, 700]) assert(d.move({ window: w, level: 50 }).ok);
  assertEquals(node(), [700, 50], "the screen follows each move");
  assertEquals(lines().length, 0, "nothing recorded while dragging");
  assert(!d.move({ voxels: [1] }).ok, "a drag changes appearance only");
  assert(d.end().ok);
  assertEquals(lines().map((x) => [x.by, x.before, x.after]), [["Window / Level", was, { window: 700, level: 50 }]], "one line per drag, from where it began");
  assert(!d.move({ window: 1 }).ok && !d.end().ok, "an ended drag takes nothing more");

  // Escape: back to where it began, nothing recorded.
  const e = core.beginDrag(id, "Window / Level");
  if (!e.ok) throw new Error(e.reason);
  e.move({ window: 9000, level: -500 });
  assertEquals(node(), [9000, -500]);
  e.cancel();
  assertEquals(node(), [700, 50]);
  assertEquals(core.read<DisplayData>(r.display)!.data, { window: 700, level: 50 });
  assertEquals(lines().length, 1, "a cancelled drag leaves no line");

  // A press and release without a move: nothing recorded.
  const f = core.beginDrag(id, "Window / Level");
  if (!f.ok) throw new Error(f.reason);
  f.end();
  assertEquals(lines().length, 1);
  // A scan has no appearance to drag.
  assert(!core.beginDrag(r.scan.id, "x").ok);

  // A drag back to where it began: nothing recorded (critic 2026-11-17, step 4 part 1, finding 6b).
  const g = core.beginDrag(id, "Window / Level");
  if (!g.ok) throw new Error(g.reason);
  g.move({ window: 1234, level: 5 });
  g.move({ window: 700, level: 50 });
  g.end();
  assertEquals(lines().length, 1, "back where it began: no line");

  // A change from elsewhere mid-drag (a preset) ends the drag first, its line recorded; the drag's Escape after it does
  // nothing (finding 2: the screen showed the start while the record said the preset).
  const h = core.beginDrag(id, "Window / Level");
  if (!h.ok) throw new Error(h.reason);
  h.move({ window: 800, level: 60 });
  assert(core.setAppearance(id, { window: 400, level: 40 }, "a preset").ok);
  h.cancel();
  assertEquals(node(), [400, 40], "the preset stays on screen");
  assertEquals(lines().slice(1).map((x) => [x.by, x.before, x.after]), [
    ["Window / Level", { window: 700, level: 50 }, { window: 800, level: 60 }],
    ["a preset", { window: 800, level: 60 }, { window: 400, level: 40 }],
  ], "the record says what the screen shows");
  assert(core.beginDrag(id, "Window / Level").ok, "the entry is free for a new drag");
  assertEquals(await core.verify(), []);
});

Deno.test("3. a name for people changes through the core: in the scene, recorded before and after, data and version kept (step 3a)", async () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const copy = await copyOf(SMALL.database, SMALL.series);
  // Every volume of a series can be asked for: the copy says how many it holds.
  assertEquals((await copyVolumes(copy)).length, SMALL.volumes);
  const r = await core.loadScan(copy, 1, "loader");
  if ("ok" in r) throw new Error(r.reason);
  const was = core.nameOf(r.scan.id)!;
  const nodeBefore = scene.nodes.get(r.scan.id) as Record<string, unknown>;
  const c = core.rename(r.scan.id, "T1 before contrast", "scenes list");
  assert(c.ok && c.version === 1, JSON.stringify(c));
  assertEquals(core.nameOf(r.scan.id), "T1 before contrast");
  const node = scene.nodes.get(r.scan.id) as Record<string, unknown>;
  assertEquals({ ...node, name: was }, nodeBefore);
  assertEquals(core.record().filter((x) => x.what === "renamed").map((x) => [x.by, x.id, x.before, x.after]),
    [["scenes list", r.scan.id, was, "T1 before contrast"]]);
  assertEquals(await core.verify(), []);
  assert(!core.rename("nothing", "x", "x").ok);
});

Deno.test("1. a copy whose slices are unevenly spaced says so through the core (step 3a: today's notice)", async () => {
  // A three-slice CT of SlicerAlbulaMain whose reader found slice 2 45.2 mm off a regular grid (read from its copy).
  const core = new Core(registry());
  const r = await core.loadScan(await copyOf("SlicerAlbulaMain", await seriesByPrint("SlicerAlbulaMain", "8ba735699f1ae678")), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  assertEquals(r.irregularSpacing?.atSlice, 1);
  assert(Math.abs(r.irregularSpacing!.worstMm - 45.2) < 0.01);
  const even = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in even) throw new Error(even.reason);
  assertEquals(even.irregularSpacing, undefined);
});

Deno.test("2. a scan whose voxels are in memory shared with the helper threads is released, its memory kept as a spare and read into again (critic 2026-11-14: every close threw)", async () => {
  const core = new Core(standardRegistry());
  const shared = new Int16Array(new SharedArrayBuffer(8 * 8 * 8 * 2));
  shared.fill(7);
  const a = core.add(SCAN.name, { voxels: shared, dims: [8, 8, 8], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, "loader");
  assert(a.ok);
  const r = core.release(a.hold);
  assertEquals(r.ok, true, JSON.stringify(r));
  const rows = core.ledger();
  assertEquals(rows.filter((x) => x.kind === "spare").length, 1, JSON.stringify(rows));
  assertEquals(rows.filter((x) => x.kind !== "spare").length, 0, "the scan is still in the ledger");
});

Deno.test("3. where a slice view looks is appearance: fitted or its center and field of view in mm; a pan or zoom drag is one line, Escape puts it back", () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const p = core.add(VIEW_PLACE.name, { fitted: 1, centerR: 0, centerA: 0, centerS: 0, fieldOfView: 1 } satisfies ViewPlaceData, "view Red", {}, "Red view");
  assert(p.ok, JSON.stringify(p));
  const nodeBefore = JSON.stringify(scene.nodes.get(p.id));
  for (const bad of [{ fitted: 2 }, { fitted: 0.5 }, { fieldOfView: 0 }, { fieldOfView: -10 }, { window: 400 }, { centerR: NaN }, { centerR: "left" }]) {
    assert(!core.setAppearance(p.id, bad, "intruder").ok, `accepted ${JSON.stringify(bad)}`);
  }
  assertEquals(JSON.stringify(scene.nodes.get(p.id)), nodeBefore);
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 0);
  // Where the drag began as the screen showed it (a fitted view: its numbers follow its scan and size) is the record's
  // "before"; only the kind's fields, as numbers (finding 3).
  assert(!core.beginDrag(p.id, "x", { window: 3 }).ok);
  assert(!core.beginDrag(p.id, "x", { centerR: NaN }).ok);
  const s0 = core.beginDrag(p.id, "Red view: pan", { fitted: 1, centerR: 1, centerA: 2, centerS: 3, fieldOfView: 262 });
  assert(s0.ok);
  assert(s0.move({ fitted: 0, centerR: 6, centerA: 2, centerS: 3, fieldOfView: 262 }).ok);
  assert(s0.end().ok);
  const first = core.record().filter((x) => x.what === "appearance changed");
  assertEquals(first.map((x) => [x.by, x.before, x.after]), [["Red view: pan", { fitted: 1, centerR: 1, centerA: 2, centerS: 3, fieldOfView: 262 }, { fitted: 0, centerR: 6, centerA: 2, centerS: 3, fieldOfView: 262 }]]);
  // Back to fitted for the rest, its numbers with it.
  assert(core.setAppearance(p.id, { fitted: 1, centerR: 1, centerA: 2, centerS: 3, fieldOfView: 262 }, "Red view: Fit").ok);
  const already = core.record().filter((x) => x.what === "appearance changed").length;
  // A zoom drag: three moves, one line at the release, from where it began to where it ended.
  const g = core.beginDrag(p.id, "Red view: zoom");
  assert(g.ok, JSON.stringify(g));
  for (const fov of [250, 220, 200]) assert(g.move({ fitted: 0, centerR: 5, centerA: -3, centerS: 12, fieldOfView: fov }).ok);
  assert(g.end().ok);
  const lines = core.record().filter((x) => x.what === "appearance changed").slice(already);
  assertEquals(lines.map((x) => [x.by, (x.before as ViewPlaceData).fitted, (x.before as ViewPlaceData).fieldOfView, (x.after as ViewPlaceData).fieldOfView]), [["Red view: zoom", 1, 262, 200]]);
  // A pan cancelled: back to where it began, nothing recorded.
  const h = core.beginDrag(p.id, "Red view: pan");
  assert(h.ok);
  assert(h.move({ centerR: 40 }).ok);
  h.cancel();
  assertEquals(core.read<ViewPlaceData>(p.hold)!.data, { fitted: 0, centerR: 5, centerA: -3, centerS: 12, fieldOfView: 200 });
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, already + 1);
  // Fit: one change; again, nothing.
  assert(core.setAppearance(p.id, { fitted: 1, centerR: 1, centerA: 2, centerS: 3, fieldOfView: 262 }, "Red view: Fit").ok);
  assert(core.setAppearance(p.id, { fitted: 1, centerR: 1, centerA: 2, centerS: 3, fieldOfView: 262 }, "Red view: Fit").ok);
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, already + 2);
  assertEquals((scene.nodes.get(p.id) as Record<string, unknown>).fitted, 1);
});

Deno.test("3. Escape puts back exactly what was there at the press, a field the drag added taken away; a reversed threshold is refused when added (critic 2026-11-18, part 5c, findings 8, 10)", () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const p = core.add(VIEW_PLACE.name, { fitted: 1, centerR: 0, centerA: 0, centerS: 0, fieldOfView: 1 } satisfies ViewPlaceData, "view Red");
  assert(p.ok);
  const g = core.beginDrag(p.id, "Red view: slice");
  assert(g.ok);
  assert(g.move({ sliceMm: 12.5, ...planeFields(preset("axial")) }).ok);
  g.cancel();
  assertEquals(core.read<ViewPlaceData>(p.hold)!.data, { fitted: 1, centerR: 0, centerA: 0, centerS: 0, fieldOfView: 1 });
  assertEquals("sliceMm" in (scene.nodes.get(p.id) as Record<string, unknown>), false);
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 0);
  const bad = core.add(DISPLAY.name, { window: 100, level: 50, thresholdOn: 1, thresholdLower: 300, thresholdUpper: 100 }, "scene");
  assert(!bad.ok && /lower end must not be above its upper end/.test(bad.reason), JSON.stringify(bad));
  assert(!core.add(VIEW_PLACE.name, { fitted: 3 }, "scene").ok);
});

Deno.test("3. where a 3D view looks from is appearance: fitted, or a camera; a camera at the point it looks at, or with no up, is refused; a drag is one line (step 4 part 5e)", () => {
  const core = new Core(registry());
  const c = core.add(CAMERA.name, { fitted: 1, posR: 0, posA: 500, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 } satisfies CameraData, "view 3D 1");
  assert(c.ok);
  // Up along the direction looked in (from anterior, looking posterior: up along A) is refused (part 5e, finding 10).
  for (const bad of [{ fitted: 2 }, { upR: 0, upA: 0, upS: 0 }, { posR: 0, posA: 0, posS: 0 }, { posA: "far" }, { upR: 0, upA: 1, upS: 0 }]) {
    assert(!core.setAppearance(c.id, bad, "x").ok, `accepted ${JSON.stringify(bad)}`);
  }
  assert(!core.add(CAMERA.name, { fitted: 0, posR: 1, posA: 1, posS: 1, focR: 1, focA: 1, focS: 1, upR: 0, upA: 0, upS: 1 }, "scene").ok);
  const g = core.beginDrag(c.id, "3D view: camera", { fitted: 1, posR: 0, posA: 400, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 });
  assert(g.ok);
  assert(g.move({ fitted: 0, posR: 100, posA: 300, posS: 0 }).ok);
  assert(g.end().ok);
  const lines = core.record().filter((x) => x.what === "appearance changed");
  assertEquals(lines.map((x) => [x.by, (x.before as CameraData).posA, (x.after as CameraData).posR]), [["3D view: camera", 400, 100]]);
});

Deno.test("3. how a 3D view shows what it shows is appearance: its look, its background and its orientation marker, each one of its choices; a change is one line (step 6 pieces 3b-2a and 3b-2c)", () => {
  const core = new Core(registry());
  const v = core.add(VIEW_3D.name, { drawing: 1, background: 0, marker: 0 } satisfies View3DData, "view 3D 1");
  assert(v.ok);
  for (const bad of [{ drawing: 2 }, { drawing: 0.5 }, { background: 3 }, { background: -1 }, { drawing: "yes" }, { marker: 2 }, { lens: 1 }]) {
    assert(!core.setAppearance(v.id, bad, "x").ok, `accepted ${JSON.stringify(bad)}`);
  }
  assert(!core.add(VIEW_3D.name, { drawing: 1, background: 7, marker: 0 }, "scene").ok);
  assert(core.setAppearance(v.id, { marker: 1 }, "3D view: Orientation marker on").ok);
  assert(core.setAppearance(v.id, { drawing: 0 }, "3D view: Look Realistic").ok);
  assert(core.setAppearance(v.id, { background: 2 }, "3D view: White background").ok);
  const lines = core.record().filter((x) => x.what === "appearance changed");
  assertEquals(lines.map((x) => [x.by, (x.after as View3DData).drawing, (x.after as View3DData).background]), [["3D view: Orientation marker on", 1, 0], ["3D view: Look Realistic", 0, 0], ["3D view: White background", 0, 2]]);
});

Deno.test("3. a slice view's plane is any plane, kept in the core: refused when not all nine numbers, not of length 1 or not at right angles; a turned plane is one line in the record (step 4 part 6)", () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const p = core.add(VIEW_PLACE.name, { fitted: 1, centerR: 0, centerA: 0, centerS: 0, fieldOfView: 100, sliceMm: 0, ...planeFields(preset("axial")) } satisfies ViewPlaceData, "view Red");
  assert(p.ok, JSON.stringify(p));
  // A plane turned 30 degrees about the anterior direction: accepted, one line.
  const tilted = rotatePlane(preset("axial"), [0, 1, 0], Math.PI / 6);
  const before = core.record().filter((x) => x.what === "appearance changed").length;
  const g = core.beginDrag(p.id, "Red view: turned");
  assert(g.ok);
  assert(g.move(planeFields(tilted)).ok);
  assert(g.move(planeFields(rotatePlane(preset("axial"), [0, 1, 0], Math.PI / 4))).ok);
  g.end();
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, before + 1);
  // Not of length 1, not at right angles, or part of a plane: refused, said once.
  const long = core.setAppearance(p.id, { rightR: -2 }, "test");
  assert(!long.ok && /length 1, at right angles/.test(long.reason), JSON.stringify(long));
  assertEquals((long as { reason: string }).reason.split("length 1").length, 2, "said once");
  const skew = core.setAppearance(p.id, { ...planeFields(preset("axial")), upR: 0.6, upA: 0.8 }, "test");
  assert(!skew.ok, "an up not at right angles to the right is refused");
  const part = core.add(VIEW_PLACE.name, { fitted: 1, centerR: 0, centerA: 0, centerS: 0, fieldOfView: 1, rightR: -1 }, "view Yellow");
  assert(!part.ok && /all nine numbers/.test(part.reason), JSON.stringify(part));
});

Deno.test("3. how a segmentation is shown is appearance: a number for the whole, a list for its structures, checked; recorded with before and after; the caller's list not kept (step 6 piece 1)", () => {
  const scene = new LiveScene("http://localhost/", []);
  const core = new Core(registry(), { scene });
  const start: SegmentationDisplayData = { visible: 1, visible3D: 1, opacity: 1, colors: [1, 0, 0, 0, 1, 0], structureVisible: [1, 1], structureOpacity: [1, 1] };
  // Refused when added: lists that do not agree, a color out of range, a list that is not numbers.
  for (const bad of [{ ...start, colors: [1, 0, 0] }, { ...start, colors: [2, 0, 0, 0, 1, 0] }, { ...start, structureVisible: [1, 0.5] }, { ...start, structureOpacity: ["a", 1] }]) {
    assert(!core.add(SEGMENTATION_DISPLAY.name, bad, "loader").ok, `added ${JSON.stringify(bad)}`);
  }
  const a = core.add(SEGMENTATION_DISPLAY.name, start, "loader");
  assert(a.ok, JSON.stringify(a));
  const id = a.id;
  // Refused when set: a list where a number goes, a number where a list goes, a list of another length, numbers out of range.
  for (const bad of [{ visible: [1] }, { colors: 1 }, { structureOpacity: [1] }, { structureVisible: [1, 2] }, { opacity: 1.5 }, { colors: [1, 0, 0, 0, 1, Infinity] }, { names: [1, 2] }]) {
    assert(!core.setAppearance(id, bad, "intruder").ok, `accepted ${JSON.stringify(bad)}`);
  }
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 0);
  const hide = [1, 0];
  const c = core.setAppearance(id, { structureVisible: hide, opacity: 0.5 }, "resident");
  assert(c.ok && c.version === 1, JSON.stringify(c));
  hide[0] = 0; // the caller's list changed afterwards: the core's is its own
  const now = core.use<SegmentationDisplayData>(id, "reader")!;
  assertEquals([now.data.structureVisible, now.data.opacity], [[1, 0], 0.5]);
  assertEquals((scene.nodes.get(id) as Record<string, unknown>).structureVisible, [1, 0]);
  const rec = core.record().filter((x) => x.what === "appearance changed");
  assertEquals(rec.map((x) => [x.by, x.version, (x.before as SegmentationDisplayData).structureVisible, (x.after as SegmentationDisplayData).structureVisible]), [["resident", 1, [1, 1], [1, 0]]]);
  // The same list again changes nothing and adds no line.
  assert(core.setAppearance(id, { structureVisible: [1, 0] }, "resident").ok);
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 1);
  // A drag on a structure's opacity: one line from start to end; back to where it began, none.
  const d = core.beginDrag(id, "resident");
  assert("move" in d);
  d.move({ structureOpacity: [0.2, 1] });
  d.move({ structureOpacity: [1, 1] });
  d.end();
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 1);
  const d2 = core.beginDrag(id, "resident");
  assert("move" in d2);
  d2.move({ structureOpacity: [0.3, 1] });
  d2.end();
  assertEquals(core.record().filter((x) => x.what === "appearance changed").length, 2);
});

Deno.test("2. the core says when an entry goes, with its kind, once its last hold is let go, and not before (step 6 piece 1: a segmentation goes with its scan)", () => {
  const core = new Core(registry());
  const gone: [string, string][] = [];
  const stop = core.onReleased((id, kind) => gone.push([id, kind]));
  const a = core.add(SCAN.name, { voxels: new Int16Array(8), dims: [2, 2, 2], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, "scenes");
  assert(a.ok);
  const view = core.use(a.id, "a view")!;
  core.release(view.hold);
  assertEquals(gone, []);
  core.release(a.hold);
  assertEquals(gone, [[a.id, SCAN.name]]);
  stop();
  const b = core.add(TEST_RECORD.name, { note: "x", values: [] }, "t");
  assert(b.ok);
  core.release(b.hold);
  assertEquals(gone.length, 1);
});

Deno.test("core: the entries of one kind in the order they came, each with its name and what describes it; told when one is added, renamed or released (step 6 piece 4: the Scenes list's segmentations)", () => {
  const core = new Core(standardRegistry());
  const told: string[] = [];
  core.onListChange((id, kind) => told.push(`${kind} ${id}`));
  const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [1, 0, 0], structureVisible: [1], structureOpacity: [1] }, "test");
  assert(d.ok);
  const g = core.add(SEGMENTATION.name, { voxels: new Uint8Array(1), layers: [new Uint8Array(1)], dims: [1, 1, 1], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], scan: "s", structures: [{ value: 1, name: "x" }] }, "test", { scan: "s", refs: { display: [d.id] } }, "first");
  assert(g.ok);
  assertEquals(core.listOf(SEGMENTATION.name), [{ id: g.id, name: "first", describe: { scan: "s", refs: { display: [d.id] } } }]);
  assert(Object.isFrozen(core.listOf(SEGMENTATION.name)[0].describe));
  assert(core.rename(g.id, "second", "test").ok);
  assertEquals(core.listOf(SEGMENTATION.name)[0].name, "second");
  core.release(g.hold);
  assertEquals(core.listOf(SEGMENTATION.name), []);
  assertEquals(told, [`${SEGMENTATION_DISPLAY.name} ${d.id}`, `${SEGMENTATION.name} ${g.id}`, `${SEGMENTATION.name} ${g.id}`, `${SEGMENTATION.name} ${g.id}`]);
});

Deno.test("core: a segmentation's place in the drawing order, its folded groups' colors and a scan's In 3D are appearance, checked (step 6 piece 4; the maximum along the line of sight, 4, since 2026-12-15)", () => {
  const core = new Core(standardRegistry());
  const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [1, 0, 0, 0, 1, 0], structureVisible: [1, 1], structureOpacity: [1, 1] }, "test");
  assert(d.ok);
  assert(core.setAppearance(d.id, { order: 3, foldColors: [0.5, 0.5, 0.5, -1, -1, -1] }, "test").ok);
  const no = (patch: Record<string, unknown>) => { const r = core.setAppearance(d.id, patch, "test"); assert(!r.ok); return r.reason; };
  assert(/whole number/.test(no({ order: 1.5 })));
  assert(/three numbers for each structure/.test(no({ foldColors: [0.5, 0.5, 0.5] })));
  assert(/from 0 to 1, or -1/.test(no({ foldColors: [0.5, -1, 0.5, -1, -1, -1] })));
  const s = core.add(DISPLAY.name, { window: 100, level: 0 }, "test");
  assert(s.ok);
  assert(core.setAppearance(s.id, { look3D: 3 }, "test").ok);
  // 4: the brightest value along each line of sight (a PET scan's Volume, core/volume/max-look.ts; 2026-12-15).
  assert(core.setAppearance(s.id, { look3D: 4 }, "test").ok);
  const r = core.setAppearance(s.id, { look3D: 5 }, "test");
  assert(!r.ok && /Solid \(3\)/.test(r.reason) && /line of sight \(4\)/.test(r.reason));
});

Deno.test("core: a segmentation's names changed make a new version, its labels shared, what describes it kept and its names in it; other labels refused until the editor (step 6 piece 4; critic 2026-11-21, piece 4b, finding 1)", () => {
  const core = new Core(standardRegistry());
  const labels = new Uint8Array(8).fill(1);
  const data = { voxels: labels, layers: [labels], dims: [2, 2, 2] as [number, number, number], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], scan: "s", structures: [{ value: 1, name: "x" }] };
  const g = core.add(SEGMENTATION.name, data, "test", { scan: "s", refs: { display: ["d"] }, structures: data.structures }, "seg");
  assert(g.ok);
  const renamed = { ...data, structures: [{ value: 1, name: "Liver" }] };
  const early = core.use(g.id, "an old holder")!; // holds version 1 through the change
  const c = core.change(g.id, renamed, "test", { structures: renamed.structures });
  assert(c.ok && c.version === 2, JSON.stringify(c));
  const now = core.read<SegmentationData>(g.hold)!;
  assertEquals([now.data.structures[0].name, now.data.voxels === labels], ["Liver", true]);
  assertEquals(core.listOf(SEGMENTATION.name)[0].describe, { scan: "s", refs: { display: ["d"] }, structures: [{ value: 1, name: "Liver" }] });
  // Held at both versions, the labels counted once.
  assertEquals(core.ledger().find((x) => x.id === g.id)!.versionsKept, [1, 2]);
  assertEquals(core.ledger().find((x) => x.id === g.id)!.bytes.page, SEGMENTATION.bytes(now.data));
  core.release(early.hold);
  const other = new Uint8Array(8);
  const r = core.change(g.id, { ...renamed, voxels: other, layers: [other] }, "test");
  assert(!r.ok && /voxels cannot be changed yet/.test(r.reason), JSON.stringify(r));
  assertEquals(core.read<SegmentationData>(g.hold)!.data.voxels, labels, "nothing changed by the refusal");
});
