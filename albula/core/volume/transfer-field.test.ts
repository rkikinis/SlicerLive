// A SCAN DRAWN SEE-THROUGH THROUGH ITS TRANSFER FUNCTION (core/volume/transfer-field.ts, transfer-look.ts, transfer.ts;
// 2026-12-16, version 1's volume rendering in version 2): the field's program and numbers are Steve's ImageField's; the
// curve is the display's, else the starting one a module gives, else version 1's ramp from the window and level; a scan
// whose In 3D is Volume is drawn, its curve followed in place, and let go of when it is no longer Volume. Read back from the
// graphics card (Deno's WebGPU), as max-look.test.ts.

import { initDevice } from "../../steve/render/device.ts";
import { ImageField } from "../../steve/render/fields.ts";
import { Core } from "../core.ts";
import { DISPLAY, type DisplayData, SCAN, type ScanData, standardRegistry } from "../kinds.ts";
import { ThreeDView } from "../views/three-d.ts";
import { assert, assertEquals } from "../testing.testing.ts";
import { TransferField } from "./transfer-field.ts";
import { IN3D_VOLUME, TransferLook } from "./transfer-look.ts";
import { lutOf, opacityUnit, RAMP_MID, RAMP_PEAK, RAMP_START, STANDARD_LIGHT, transferOf, valuesOf, windowRamp } from "./transfer.ts";
import { onStartingTransfer, setStartingTransfer, startingTransferOf } from "./transfer-start.ts";

const gpu = await initDevice();
const N = 32;
const G = { dims: [N, N, N] as [number, number, number], ijkToRAS: [1, 0, 0, -15.5, 0, 1, 0, -15.5, 0, 0, 1, -15.5, 0, 0, 0, 1] };
const at = (i: number, j: number, k: number) => (k * N + j) * N + i;
const fill = (v: Float32Array, lo: number, hi: number, value: number) => {
  for (let k = lo; k <= hi; k++) for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) v[at(i, j, k)] = value;
};

Deno.test("the field's program, its uniform block and its numbers are Steve's ImageField's, taken from his class", () => {
  const v = new Float32Array(N ** 3);
  const lut = new Uint8Array(256 * 4).map((_, i) => i % 251);
  const span: [number, number] = [-1000, 1600], light: [number, number, number, number] = [0.35, 0.7, 0.05, 10];
  const unit = opacityUnit(G.ijkToRAS);
  const his = new ImageField(gpu.device, v, G.dims, [1, 1, 1], lut, { clim: span, ijkToRAS: G.ijkToRAS, shade: light, opacityUnitDistance: unit });
  const tex = gpu.device.createTexture({ size: G.dims, dimension: "3d", format: "r16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  const ours = new TransferField(gpu.device, { texture: tex, dims: G.dims, ijkToRAS: G.ijkToRAS, lut, span, light, unit });
  try {
    assertEquals(ours.kind, his.kind);
    assertEquals(ours.bindingCount, his.bindingCount);
    assertEquals(ours.uniformFloats(), his.uniformFloats());
    for (const s of [0, 2]) {
      assertEquals(ours.structMembers(s), his.structMembers(s));
      assertEquals(ours.declareBindings(s, 5), his.declareBindings(s, 5));
      assertEquals(ours.samplingWGSL(s), his.samplingWGSL(s));
    }
    assertEquals(ours.aabb(), his.aabb());
    assertEquals(ours.sampleStep(), his.sampleStep());
    const a = new Float32Array(his.uniformFloats()), b = new Float32Array(his.uniformFloats());
    his.fillUniforms(a, 0);
    ours.fillUniforms(b, 0);
    assertEquals([...b], [...a]);
    // A new curve and light change the numbers as his setClim and setShade would.
    ours.setTransfer(lut, [0, 100]); his.setClim(0, 100);
    ours.setLight([0.4, 0.7, 0, 1]); his.setShade([0.4, 0.7, 0, 1]);
    his.fillUniforms(a, 0); ours.fillUniforms(b, 0);
    assertEquals([...b], [...a]);
  } finally {
    his.destroy(); ours.destroy(); tex.destroy();
  }
});

Deno.test("the curve drawn: the display's lists; else what a module gives to start with; else version 1's ramp from the window and level, with the Standard light, over the scan's own values", () => {
  // Version 1's windowLevelPreset (render/window-level-preset.ts at the branch v1), its numbers.
  assertEquals([RAMP_START, RAMP_MID, RAMP_PEAK], [0.25, 0.15, 0.85]);
  assertEquals(windowRamp(400, 200), { colors: [0, 0, 0, 0, 400, 1, 1, 1], opacities: [0, 0, 100, 0, 200, 0.15, 400, 0.85] });
  assertEquals([...STANDARD_LIGHT], [0.35, 0.7, 0.05, 10]);
  const core = new Core(standardRegistry());
  const v = new Float32Array([3, -7, 12, 5]);
  const scan: ScanData = { voxels: v, dims: [4, 1, 1], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
  assertEquals(valuesOf(scan), [-7, 12]);
  assertEquals(valuesOf({ ...scan, range: [-100, 100] }), [-100, 100]);
  const display: DisplayData = { window: 400, level: 200, look3D: IN3D_VOLUME };
  const ramp = transferOf(core, "s", scan, display);
  assertEquals(ramp, { ...windowRamp(400, 200), light: [0.35, 0.7, 0.05, 10], span: [-7, 12], preset: 0, kept: false });
  // A module gives a starting curve and its span: used where the display has none; the watchers told.
  let told = 0;
  const stop = onStartingTransfer(core, () => told++);
  setStartingTransfer(core, (s) => s === "s" ? { colors: [0, 1, 0, 0, 10, 1, 1, 1], opacities: [0, 0, 10, 1], light: [0.1, 0.9, 0.2, 10], span: [-1000, 1600], preset: 7 } : undefined);
  assertEquals(told, 1);
  assertEquals(startingTransferOf(core, "other"), undefined);
  assertEquals(transferOf(core, "s", scan, display), { colors: [0, 1, 0, 0, 10, 1, 1, 1], opacities: [0, 0, 10, 1], light: [0.1, 0.9, 0.2, 10], span: [-1000, 1600], preset: 7, kept: false });
  // The display's own lists win, each on its own; the span stays the module's; the preset is the display's.
  const kept = transferOf(core, "s", scan, { ...display, transferOpacities: [0, 0, 5, 0.5], transferPreset: 3 });
  assertEquals([kept.colors, kept.opacities, kept.span, kept.preset, kept.kept], [[0, 1, 0, 0, 10, 1, 1, 1], [0, 0, 5, 0.5], [-1000, 1600], 3, true]);
  // An empty list is none.
  assertEquals(transferOf(core, "s", scan, { ...display, transferColors: [] }).kept, false);
  // No curve of its own and the preset 0 (as a saved scene's opening writes it): the starting curve's number (compliance
  // check 2026-12-16, finding 2).
  assertEquals(transferOf(core, "s", scan, { ...display, transferColors: [], transferOpacities: [], transferLight: [], transferPreset: 0 }).preset, 7);
  setStartingTransfer(core, undefined);
  assertEquals(told, 2);
  stop();
  // The 256 colors: Steve's lookup over the span (both ends included).
  const lut = lutOf({ colors: [0, 0, 0, 0, 255, 1, 1, 1], opacities: [0, 0, 255, 1], span: [0, 255] });
  assertEquals([...lut.slice(0, 4)], [0, 0, 0, 0]);
  assertEquals([...lut.slice(128 * 4, 128 * 4 + 4)], [128, 128, 128, 128]);
  assertEquals([...lut.slice(255 * 4)], [255, 255, 255, 255]);
  // The opacity's unit: version 1's 1 mm, held between a quarter of a voxel and four voxels.
  assertEquals(opacityUnit([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1]), 1);
  assertEquals(opacityUnit([0.1, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 1]), 0.4);
  assertEquals(opacityUnit([8, 0, 0, 0, 0, 8, 0, 0, 0, 0, 8, 0, 0, 0, 0, 1]), 2);
});

const W = 64, H = 64;
const bpr = Math.ceil(W * 4 / 256) * 256;
/** The picture from in front, 80 mm away, on a white background. */
async function picture(view: ThreeDView, tex: GPUTexture) {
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
  buf.unmap();
  buf.destroy();
  return (x: number, y: number) => [px[y * bpr + x * 4], px[y * bpr + x * 4 + 1], px[y * bpr + x * 4 + 2]];
}

Deno.test("a scan whose In 3D is Volume is drawn through its curve; a new curve is sent in place (no new field) and the picture follows it; Off lets it go", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, 8, 23, 100); // a cube of 100 in a scan of 0
  const core = new Core(standardRegistry());
  const disp = core.add(DISPLAY.name, { window: 200, level: 100, look3D: IN3D_VOLUME, transferColors: [0, 1, 0, 0, 200, 1, 0, 0], transferOpacities: [0, 0, 50, 0, 60, 1, 200, 1] }, "test");
  assert(disp.ok);
  const scan = core.add(SCAN.name, { voxels: v, ...G }, "test", { dims: G.dims, ijkToRAS: G.ijkToRAS, refs: { display: [disp.id] } }, "scan");
  assert(scan.ok);
  const look = new TransferLook(core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  view.setBackground("white");
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const list = [{ scan: scan.id, display: disp.id }];
  try {
    assert(await look.update(list));
    assertEquals(look.fields().length, 1);
    assertEquals(look.scanOf(look.fields()[0]), scan.id);
    assertEquals(look.bytes(), 1024);
    view.setFields(look.fields());
    let p = await picture(view, tex);
    console.log(`red: the cube ${p(32, 32)}, outside ${p(2, 32)}`);
    assertEquals(p(2, 32), [255, 255, 255]);
    const [r, g, b] = p(32, 32);
    assert(r > 120 && g < 40 && b < 40, `the cube is drawn ${p(32, 32)}, not red`);
    // The cube's values made see-through: the same field, and the picture is the background.
    assert(core.setAppearance(disp.id, { transferOpacities: [0, 0, 150, 0, 160, 1, 200, 1] }, "test").ok);
    const field = look.fields()[0];
    assertEquals(await look.update(list), false);
    assert(look.fields()[0] === field, "a new field was made for a new curve");
    p = await picture(view, tex);
    assertEquals(p(32, 32), [255, 255, 255], "the cube is still drawn under a curve that makes it see-through");
    // Green, opaque again: followed.
    assert(core.setAppearance(disp.id, { transferColors: [0, 0, 1, 0, 200, 0, 1, 0], transferOpacities: [0, 0, 50, 0, 60, 1, 200, 1] }, "test").ok);
    assertEquals(await look.update(list), false);
    p = await picture(view, tex);
    const c = p(32, 32);
    assert(c[1] > 120 && c[0] < 40 && c[2] < 40, `the cube is drawn ${c}, not green`);
    // In 3D Off: let go of; nothing drawn.
    assert(core.setAppearance(disp.id, { look3D: 1 }, "test").ok);
    assert(await look.update(list));
    assertEquals(look.fields().length, 0);
    view.setFields([]);
    look.settle();
    assertEquals((await picture(view, tex))(32, 32), [255, 255, 255]);
    // Volume again, then the scan closed: forget lets it go at once.
    assert(core.setAppearance(disp.id, { look3D: IN3D_VOLUME }, "test").ok);
    assert(await look.update(list));
    assert(look.forget(scan.id));
    assertEquals(look.fields().length, 0);
  } finally {
    view.close(); look.close(); tex.destroy();
  }
});

Deno.test("the stored curve is checked by the core: points of four and two numbers, in the order of their values, colors and opacities from 0 to 1, at least two points or none; the light's four numbers", () => {
  const core = new Core(standardRegistry());
  const d = core.add(DISPLAY.name, { window: 1, level: 0 }, "test");
  assert(d.ok);
  const set = (patch: Record<string, unknown>) => core.setAppearance(d.id, patch, "test");
  assert(set({ transferColors: [0, 0, 0, 0, 10, 1, 1, 1], transferOpacities: [0, 0, 10, 1], transferLight: [0.2, 1, 0, 1], transferPreset: 4 }).ok);
  assert(set({ transferColors: [] }).ok, "an empty list is none");
  assert(!set({ transferColors: [0, 0, 0] }).ok, "three numbers");
  assert(!set({ transferColors: [0, 0, 0, 0] }).ok, "one point");
  assert(!set({ transferOpacities: [10, 0, 0, 1] }).ok, "falling values");
  assert(!set({ transferOpacities: [0, 0, 10, 1.5] }).ok, "an opacity above 1");
  assert(!set({ transferColors: [0, 0, 0, -1, 10, 1, 1, 1] }).ok, "a color below 0");
  assert(!set({ transferLight: [0.2, 1, 0] }).ok, "three numbers of light");
  assert(!set({ transferLight: [0.2, 1, 0, 0] }).ok, "shininess below 1");
  assert(!set({ transferPreset: 1.5 }).ok, "a preset is a whole number");
});

Deno.test("a picture through another curve (Review presets…, core/volume/transfer-preview.ts): showFor draws the scan through it without writing anything, restore puts the display's curve back", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, 8, 23, 100);
  const core = new Core(standardRegistry());
  const disp = core.add(DISPLAY.name, { window: 200, level: 100, look3D: IN3D_VOLUME, transferColors: [0, 1, 0, 0, 200, 1, 0, 0], transferOpacities: [0, 0, 50, 0, 60, 1, 200, 1] }, "test");
  assert(disp.ok);
  const scan = core.add(SCAN.name, { voxels: v, ...G }, "test", { dims: G.dims, ijkToRAS: G.ijkToRAS, refs: { display: [disp.id] } }, "scan");
  assert(scan.ok);
  const look = new TransferLook(core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  view.setBackground("white");
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const list = [{ scan: scan.id, display: disp.id }];
  try {
    assert(await look.update(list));
    view.setFields(look.fields());
    const before = core.record().length;
    const green = { colors: [0, 0, 1, 0, 200, 0, 1, 0], opacities: [0, 0, 50, 0, 60, 1, 200, 1], light: [0.35, 0.7, 0.05, 10] as [number, number, number, number], span: [0, 200] as [number, number] };
    assert(look.showFor(scan.id, green));
    let c = (await picture(view, tex))(32, 32);
    assert(c[1] > 120 && c[0] < 40, `drawn through the other curve: ${c}, not green`);
    assertEquals(core.record().length, before, "nothing written for a picture");
    look.restore(scan.id, core.peek(disp.id)!);
    c = (await picture(view, tex))(32, 32);
    assert(c[0] > 120 && c[1] < 40, `its own curve again: ${c}, not red`);
    assertEquals(look.showFor("not a scan", green), false);
  } finally {
    view.close(); look.close(); tex.destroy();
  }
});

Deno.test("a scan past the card's 65,504 (a PET in Bq/mL): drawn from a texture of the field's own, its values brought down by one factor, the span with them; a cube of 90,000 under a curve opaque from 80,000 is drawn (the core's copy holds it at 65,504, where the curve is clear); the texture counted and let go with the field (the compliance check of 2026-12-16, finding 6)", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, 8, 23, 90000);
  const core = new Core(standardRegistry());
  const disp = core.add(DISPLAY.name, { window: 100000, level: 50000, look3D: IN3D_VOLUME, transferColors: [0, 1, 0, 0, 100000, 1, 0, 0], transferOpacities: [0, 0, 79000, 0, 80000, 1, 100000, 1] }, "test");
  assert(disp.ok);
  const scan = core.add(SCAN.name, { voxels: v, ...G }, "test", { dims: G.dims, ijkToRAS: G.ijkToRAS, refs: { display: [disp.id] } }, "scan");
  assert(scan.ok);
  const look = new TransferLook(core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  view.setBackground("white");
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  try {
    assert(await look.update([{ scan: scan.id, display: disp.id }]));
    assertEquals(look.bytes(), 1024 + N ** 3 * 2, "its own texture counted");
    view.setFields(look.fields());
    const c = (await picture(view, tex))(32, 32);
    assert(c[0] > 120 && c[1] < 40, `the cube of 90,000 is drawn ${c}: held at 65,504, it would be clear`);
  } finally {
    view.close(); look.close(); tex.destroy();
  }
});
