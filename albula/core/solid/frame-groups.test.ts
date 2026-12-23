// A SERIES IN TIME IN 3D (Albula version 2, step 7 piece 5, 2026-11-27; core/solid/frame-switch.ts and the frames kept
// ready in core/solid/solid-look.ts; the critic of piece 5's probes, made tests: qa/2026-11-27-step-7-piece-5-critic.md).
// A series of N frames on one grid, one segmentation in time with a member a frame; the views' order of calls is
// views.ts refreshSolid's. A step to another frame shows that frame's own field (never a merge of two frames), only
// rebinds when the shader is the same, and builds nothing; frames kept ready are let go as soon as the series is drawn
// otherwise, and at most one a frame of the series (at most 32) is kept. Read back from the graphics card (Deno's WebGPU).

import { initDevice } from "../../steve/render/device.ts";
import { Core } from "../core.ts";
import { DISPLAY, SCAN, SEGMENTATION, SEGMENTATION_DISPLAY, SERIES_INFO, SERIES_PLAYER, type SegmentationData, type SegmentationDisplayData, standardRegistry } from "../kinds.ts";
import { ThreeDView } from "../views/three-d.ts";
import { SceneRenderer } from "../scene-renderer.ts";
import { assert, assertEquals } from "../testing.testing.ts";
import { SolidLook, type SolidInput } from "./solid-look.ts";

const gpu = await initDevice();
let builds = 0;
const origBuild = SceneRenderer.prototype.build;
SceneRenderer.prototype.build = function (this: SceneRenderer, f: Parameters<typeof origBuild>[0]) { builds++; return origBuild.call(this, f); };

type V3 = [number, number, number];
function series(n: number, side = 32, cube = (k: number) => (i: number, j: number, kk: number) => i >= 2 + (k % 4) * 7 && i < 8 + (k % 4) * 7 && j >= 12 && j < 28 && kk >= 8 && kk < 24) {
  const core = new Core(standardRegistry());
  const mm = 32 / side;
  const g = { dims: [side, side, side] as V3, ijkToRAS: [mm, 0, 0, -15.5, 0, mm, 0, -15.5, 0, 0, mm, -15.5, 0, 0, 0, 1] };
  const scans: string[] = [], members: SolidInput[] = [];
  let firstDisp = "";
  for (let k = 0; k < n; k++) {
    const d = core.add(DISPLAY.name, { window: 100, level: 50, look3D: 0 }, "test");
    assert(d.ok);
    if (!firstDisp) firstDisp = d.id;
    const s = core.add(SCAN.name, { voxels: new Int16Array(side ** 3), ...g }, "test", { dims: g.dims, ijkToRAS: g.ijkToRAS, refs: { display: [d.id] } }, `frame ${k}`);
    assert(s.ok);
    scans.push(s.id);
    const L = new Uint8Array(side ** 3);
    const f = cube(k);
    for (let z = 0; z < side; z++) for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (f(x, y, z)) L[(z * side + y) * side + x] = 1;
    const sg = core.add(SEGMENTATION.name, { voxels: L, layers: [L], ...g, scan: s.id, structures: [{ value: 1, name: "red" }] } satisfies SegmentationData, "test", { scan: s.id }, "heart");
    const sd = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [1, 0, 0], structureVisible: [1], structureOpacity: [1] } satisfies SegmentationDisplayData, "test");
    assert(sg.ok && sd.ok);
    members.push({ segmentation: sg.id, display: sd.id });
  }
  const p = core.add(SERIES_PLAYER.name, { frame: 0, frames: n, playing: 0, speed: 4, realTime: 0, looped: 1, offered: 1 }, "test", {}, "player");
  assert(p.ok);
  const iv = scans.map((_, k) => String(100 * k));
  const info = core.add(SERIES_INFO.name, { frames: scans, indexValues: iv, times: scans.map(() => null), indexName: "time", indexUnit: "ms", indexType: "numeric", companions: [{ name: "heart", members: members.map((m, k) => ({ index: iv[k], segmentation: m.segmentation })) }], documents: [], player: p.id }, "test", {}, "series");
  assert(info.ok, (info as { reason?: string }).reason);
  return { core, scans, members, firstDisp, voxels: side ** 3 };
}

const W = 64, H = 64, bpr = Math.ceil(W * 4 / 256) * 256;
async function redCentroid(view: ThreeDView, tex: GPUTexture): Promise<number> {
  for (let n = 0; n < 2; n++) {
    view.draw(tex.createView(), W, H, [], { posR: 0, posA: 80, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 });
    await gpu.device.queue.onSubmittedWorkDone();
    await new Promise((r) => setTimeout(r, 0));
  }
  const buf = gpu.device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = gpu.device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
  gpu.device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const px = new Uint8Array(buf.getMappedRange().slice(0));
  buf.unmap(); buf.destroy();
  let sx = 0, c = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const r = px[y * bpr + x * 4], g = px[y * bpr + x * 4 + 1], b = px[y * bpr + x * 4 + 2]; if (r > 100 && r > 2 * g && r > 2 * b) { sx += x; c++; } }
  return c ? sx / c : -1;
}

/** The views' refreshSolid body (views.ts:329-338), for the views given. */
async function viewsStep(solid: SolidLook, views: ThreeDView[], list: SolidInput[]) {
  await solid.update(list);
  const fs = solid.fields(), how = solid.takeSwitch();
  for (const v of views) { if (!v.setFields(fs)) { if (how === "rebind") v.rebind(); else if (how === "rebuild") v.rebuild(); } }
  solid.settle();
  return how;
}


const onCard = (solid: SolidLook, voxels: number) => solid.bytes() / (3 * voxels);

Deno.test("series in 3D: a step shows the frame's own field, rebinds only, builds nothing; a frame shown again is the one kept", async () => {
  const w = series(3);
  const solid = new SolidLook(w.core, gpu.device);
  const views = [new ThreeDView(gpu, "rgba8unorm-srgb"), new ThreeDView(gpu, "rgba8unorm-srgb")];
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const firstField: unknown[] = [], firstAt: number[] = [];
  for (const [n, k] of [0, 1, 2, 0, 1].entries()) {
    builds = 0;
    const how = await viewsStep(solid, views, [w.members[k]]);
    const field = solid.groups()[0]?.field;
    assert(field, `frame ${k}: a field drawn`);
    const at = [await redCentroid(views[0], tex), await redCentroid(views[1], tex)];
    assertEquals(at[0], at[1], `frame ${k}: both views draw the same frame`);
    assert(at[0] >= 0, `frame ${k}: the red cube is drawn`);
    if (n === 0) { assertEquals(how, "rebuild", "the first frame: the views built"); assertEquals(builds, 2, "the first frame: one build a view (the critic of piece 5, finding 6)"); }
    else { assertEquals(how, "rebind", `frame ${k}: a step only rebinds`); assertEquals(builds, 0, `frame ${k}: nothing built on a step`); }
    if (firstField[k] === undefined) { firstField[k] = field; firstAt[k] = at[0]; } else {
      assert(field === firstField[k], `frame ${k}: the field kept is the one shown again`);
      assertEquals(at[0], firstAt[k], `frame ${k}: drawn where it was`);
    }
    assertEquals(onCard(solid, w.voxels), Math.min(n + 1, 3), "one field a frame on the card");
  }
  // Each frame's own cube (they sit apart along left-right): three different places.
  assertEquals(new Set(firstAt).size, 3, "three frames, three places");
  tex.destroy();
  solid.close();
});

Deno.test("series in 3D: the frames kept are let go when the series is drawn otherwise (3D off, In 3D Off, nothing drawn)", async () => {
  for (const how of ["member 3D off", "In 3D Off", "nothing drawn"] as const) {
    const w = series(3);
    const solid = new SolidLook(w.core, gpu.device);
    const view = new ThreeDView(gpu, "rgba8unorm-srgb");
    for (const k of [0, 1, 2]) await viewsStep(solid, [view], [w.members[k]]);
    assertEquals(onCard(solid, w.voxels), 3, `${how}: three frames kept after a pass`);
    if (how === "member 3D off") w.core.setAppearance(w.members[2].display, { visible3D: 0 }, "test");
    if (how === "In 3D Off") w.core.setAppearance(w.firstDisp, { look3D: 1 }, "test");
    await viewsStep(solid, [view], how === "nothing drawn" ? [] : [w.members[2]]);
    assertEquals(solid.fields().length, 0, `${how}: nothing drawn`);
    // Their images wait to be filled again (2026-12-22: freed at once, WebKit held them until its collection); then go.
    assertEquals(onCard(solid, w.voxels), 3, `${how}: no more than there were`);
    solid.dropSpares();
    assertEquals(onCard(solid, w.voxels), 0, `${how}: nothing left on the card`);
    solid.close();
  }
});

Deno.test("series in 3D: at most 32 frames kept ready beside the one shown, the one shown longest ago let go first", async () => {
  const w = series(40, 8, (k) => (i, j, kk) => i === (k % 8) && j >= 2 && j < 6 && kk >= 2 && kk < 6);
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  const fieldOf: unknown[] = [];
  for (let k = 0; k < 40; k++) { await viewsStep(solid, [view], [w.members[k]]); fieldOf[k] = solid.groups()[0].field; }
  assertEquals(onCard(solid, w.voxels), 33, "32 kept and the one shown");
  // Back to frame 39, 38, ... 7: all still kept (the 33 shown last), nothing made again.
  for (let k = 39; k >= 7; k--) { await viewsStep(solid, [view], [w.members[k]]); assert(solid.groups()[0].field === fieldOf[k], `frame ${k} kept`); }
  // Frame 0 was shown longest ago: let go, made again.
  await viewsStep(solid, [view], [w.members[0]]);
  assert(solid.groups()[0].field !== fieldOf[0], "frame 0 made again");
  assertEquals(onCard(solid, w.voxels), 33, "still 33");
  solid.close();
});

Deno.test("series in 3D: a short series keeps one a frame at most (a five-phase heart: five on the card)", async () => {
  const w = series(5);
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  for (let pass = 0; pass < 3; pass++) for (let k = 0; k < 5; k++) await viewsStep(solid, [view], [w.members[k]]);
  assertEquals(onCard(solid, w.voxels), 5);
  solid.close();
});

Deno.test("series in 3D: a second segmentation drawn with every frame lets the frames as they were go", async () => {
  const w = series(3);
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  for (const k of [0, 1, 2]) await viewsStep(solid, [view], [w.members[k]]);
  assertEquals(onCard(solid, w.voxels), 3);
  const extra = w.members.map((_, k) => {
    const L = new Uint8Array(w.voxels); for (let i = 0; i < 100; i++) L[i * 7] = 1;
    const sg = w.core.add(SEGMENTATION.name, { voxels: L, layers: [L], dims: [32, 32, 32], ijkToRAS: [1, 0, 0, -15.5, 0, 1, 0, -15.5, 0, 0, 1, -15.5, 0, 0, 0, 1], scan: w.scans[k], structures: [{ value: 1, name: "dots" }] } satisfies SegmentationData, "test", { scan: w.scans[k] }, "dots");
    const sd = w.core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [0, 0, 1], structureVisible: [1], structureOpacity: [1] } satisfies SegmentationDisplayData, "test");
    assert(sg.ok && sd.ok);
    return { segmentation: sg.id, display: sd.id };
  });
  for (const k of [0, 1, 2]) await viewsStep(solid, [view], [w.members[k], extra[k]]);
  // Each frame drawn with a segmentation of its own that is not part of the series: no frame drawn the same way as another.
  assertEquals(onCard(solid, w.voxels), 3, "the images of the frames as they were, waiting to be filled again");
  solid.dropSpares();
  assertEquals(onCard(solid, w.voxels), 1);
  solid.close();
});

Deno.test("series in 3D: one segmentation switched off and another on, again and again, makes no new image: the ones taken away are filled again (Ron, 2026-12-22: \"graphics crashed\", the page ended at 16 GB)", async () => {
  const w = series(3);
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  let made = 0;
  const make = gpu.device.createTexture.bind(gpu.device);
  gpu.device.createTexture = (d: GPUTextureDescriptor) => { const s = d.size as number[]; if (Array.isArray(s) && s[0] === 32 && s[2] === 32) made++; return make(d); };
  try {
    for (const k of [0, 1, 2]) await viewsStep(solid, [view], [w.members[k]]);
    const first = made;
    assert(first > 0);
    for (let round = 0; round < 4; round++) {
      await viewsStep(solid, [view], []);                                          // its eye off: nothing drawn
      for (const k of [0, 1, 2]) await viewsStep(solid, [view], [w.members[k]]);   // and on again, every frame
    }
    assertEquals(made, first, "no image made after the first round");
    assertEquals(onCard(solid, w.voxels), 3);
  } finally {
    gpu.device.createTexture = make;
    solid.close();
  }
  assertEquals(onCard(solid, w.voxels), 0);
});

Deno.test("series in 3D: a frame recolored while another is shown is drawn in its new color when it comes back", async () => {
  const w = series(2);
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  await viewsStep(solid, [view], [w.members[0]]);
  assert(await redCentroid(view, tex) >= 0, "red at first");
  await viewsStep(solid, [view], [w.members[1]]);
  w.core.setAppearance(w.members[0].display, { colors: [0, 0, 1] }, "test");
  await viewsStep(solid, [view], [w.members[0]]);
  assertEquals(await redCentroid(view, tex), -1, "no red left: drawn blue");
  tex.destroy();
  solid.close();
});

Deno.test("series in 3D: frames made ahead (step 7 piece 7) are kept, not drawn: the frame on screen stays what is drawn, picked and warned about; a step then finds its frame made", async () => {
  const w = series(3);
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const told: string[][] = [];
  solid.onMissing = (m) => told.push(m.left);
  await viewsStep(solid, [view], [w.members[0]]);
  const at0 = await redCentroid(view, tex);
  const shown = solid.groups().map((g) => g.field);
  const drawn = solid.drawnSegmentations();
  const toldBefore = told.length;
  for (const k of [1, 2]) await solid.update([w.members[k]], true);
  assertEquals(solid.frameCount(), 3, "every frame made");
  assertEquals(solid.groups().map((g) => g.field), shown, "the frame on screen is still the one drawn");
  assertEquals(solid.drawnSegmentations(), drawn, "the pick and the probe read the frame on screen");
  assertEquals(told.length, toldBefore, "nothing said of a frame not on screen");
  assertEquals(await redCentroid(view, tex), at0, "drawn as before");
  // Steps: each frame found made, nothing merged or built again.
  for (const k of [1, 2, 0]) {
    builds = 0;
    const before = solid.frameCount();
    assertEquals(await viewsStep(solid, [view], [w.members[k]]), "rebind", `frame ${k}: a rebind`);
    assertEquals([builds, solid.frameCount()], [0, before], `frame ${k}: nothing made`);
  }
  tex.destroy();
  solid.close();
});

Deno.test("series in 3D: with little room, fewer frames are kept ready, and none is made ahead; the frame shown always (TRACKING-LIST 37)", async () => {
  const w = series(5);
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  solid.room = () => 2 * 3 * w.voxels;
  for (let k = 0; k < 5; k++) await viewsStep(solid, [view], [w.members[k]]);
  assertEquals(onCard(solid, w.voxels), 2, "the one shown and one kept");
  assertEquals(solid.roomForAnother(), false);
  solid.room = () => -1;
  await viewsStep(solid, [view], [w.members[0]]);
  solid.dropSpares();
  assertEquals([solid.fields().length, onCard(solid, w.voxels)], [1, 1]);
  solid.room = () => 100 * w.voxels;
  assertEquals(solid.roomForAnother(), true);
  solid.close();
});

/** A segmentation in no series on the frames' grid. */
function alone(w: ReturnType<typeof series>): SolidInput {
  const L = new Uint8Array(w.voxels); for (let i = 0; i < 100; i++) L[i * 7] = 1;
  const sg = w.core.add(SEGMENTATION.name, { voxels: L, layers: [L], dims: [32, 32, 32], ijkToRAS: [1, 0, 0, -15.5, 0, 1, 0, -15.5, 0, 0, 1, -15.5, 0, 0, 0, 1], scan: w.scans[0], structures: [{ value: 1, name: "dots" }] } satisfies SegmentationData, "test", { scan: w.scans[0] }, "dots");
  const sd = w.core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [0, 0, 1], structureVisible: [1], structureOpacity: [1] } satisfies SegmentationDisplayData, "test");
  assert(sg.ok && sd.ok);
  return { segmentation: sg.id, display: sd.id };
}

Deno.test("the images kept to be filled again (the critic of 2026-12-22, findings 1, 2, 3 and 9): each goes ten seconds after it was taken away, whatever else goes on; switching to a segmentation in no series and back makes none; all grids share one room; one still on screen is neither filled again nor let go", async () => {
  const w = series(3), one = alone(w);
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  const all = async () => { for (const k of [0, 1, 2]) await viewsStep(solid, [view], [w.members[k]]); };
  await all();
  await viewsStep(solid, [view], [one]);
  let made = 0;
  const make = gpu.device.createTexture.bind(gpu.device);
  gpu.device.createTexture = (d: GPUTextureDescriptor) => { const s = d.size as number[]; if (Array.isArray(s) && s[0] === 32 && s[2] === 32) made++; return make(d); };
  const clock = performance.now.bind(performance);
  try {
    for (let i = 0; i < 3; i++) { await all(); await viewsStep(solid, [view], [one]); }
    assertEquals(made, 0, "back and forth, no image made");
    // Eleven seconds later, updates going on all the while: only what is drawn.
    performance.now = () => clock() + 11_000;
    await viewsStep(solid, [view], [one]);
    assertEquals(onCard(solid, w.voxels), 1);
    performance.now = clock;
    await all();
    // One on screen, taken away, the views not yet told: it stays, and is not filled again.
    const shown = solid.fields()[0], drawn = solid.groups()[0].field as unknown as { destroyed: boolean };
    assert(shown);
    await solid.update([one]);
    solid.dropSpares();
    assertEquals(drawn.destroyed, false);
    assert(solid.groups()[0].field as unknown !== drawn, "not filled again while on screen");
    view.setFields(solid.fields());
    solid.settle();
    assertEquals(drawn.destroyed, true);
    // One room for all: two looks' worth, the frames of the series and what else there is together.
    solid.room = () => 2 * 3 * w.voxels;
    await all();
    assertEquals(onCard(solid, w.voxels), 2);
  } finally { gpu.device.createTexture = make; performance.now = clock; solid.close(); }
});
