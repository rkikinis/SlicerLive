// A CT-LIKE VOLUME DRAWN WITH THE MODULE'S PRESETS, READ BACK FROM THE GRAPHICS CARD (2026-12-16; VOLUME-RENDERING-PORT.md):
// air at -1000, a body of 40 and a bone of 700 inside it. Put in Volume with nothing set, it starts with Albula's Soft
// Tissue (the module's starting curve through the core): the body drawn opaque in flesh colors, the air not at all. Shift
// by 500 makes the body see-through and leaves the bone; CT Bone draws the bone in its own colors. Deno's WebGPU, as
// core/volume/max-look.test.ts, the card and the read-back the core's (core/volume/gpu.testing.ts).

import { Core } from "../../core/core.ts";
import { DISPLAY, SCAN, standardRegistry } from "../../core/kinds.ts";
import { ThreeDView } from "../../core/views/three-d.ts";
import { assert, assertEquals } from "../../core/testing.testing.ts";
import { IN3D_VOLUME, TransferLook } from "../../core/volume/transfer-look.ts";
import { setStartingTransfer } from "../../core/volume/transfer-start.ts";
import { gpu, picture, target } from "../../core/volume/gpu.testing.ts";
import { presetOf } from "./presets.ts";
import { patchOf, presetCurve, shifted, startingFor } from "./transfer.ts";

const N = 32;
const G = { dims: [N, N, N] as [number, number, number], ijkToRAS: [1, 0, 0, -15.5, 0, 1, 0, -15.5, 0, 0, 1, -15.5, 0, 0, 0, 1] };
const at = (i: number, j: number, k: number) => (k * N + j) * N + i;
const cube = (v: Int16Array, lo: number, hi: number, value: number) => {
  for (let k = lo; k <= hi; k++) for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) v[at(i, j, k)] = value;
};

Deno.test("Volume Rendering on a CT-like volume: Soft Tissue to start (the body opaque in flesh colors, the air clear); shifted by 500 the body clears and the bone stays; CT Bone draws the bone in its colors", async () => {
  const v = new Int16Array(N ** 3).fill(-1000);
  cube(v, 6, 25, 40);   // the body: R -9.5 to 9.5 mm
  cube(v, 13, 18, 700); // the bone inside it: R -2.5 to 2.5 mm
  const core = new Core(standardRegistry());
  const disp = core.add(DISPLAY.name, { window: 400, level: 40, look3D: IN3D_VOLUME }, "test");
  assert(disp.ok);
  const scan = core.add(SCAN.name, { voxels: v, ...G, range: [-1000, 700] }, "test", { dims: G.dims, ijkToRAS: G.ijkToRAS, refs: { display: [disp.id] } }, "CT");
  assert(scan.ok);
  setStartingTransfer(core, () => startingFor(true)); // as register.ts gives it for a CT
  const look = new TransferLook(core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  view.setBackground("white");
  const tex = target();
  const list = [{ scan: scan.id, display: disp.id }];
  const BODY = [21, 32] as const, BONE = [32, 32] as const, AIR = [2, 32] as const;
  try {
    assert(await look.update(list));
    view.setFields(look.fields());
    let p = await picture(view, tex);
    console.log(`Soft Tissue: body ${p(...BODY)}, bone ${p(...BONE)}, air ${p(...AIR)}`);
    assertEquals(p(...AIR), [255, 255, 255], "the air is drawn");
    const [r, g, b] = p(...BODY);
    assert(r > g && g > b && r - b > 40 && r < 250, `the body is drawn ${p(...BODY)}, not in flesh colors`);
    // Shift by 500 (the step from -160 to 340): the body (40) clears; the bone (700) stays.
    assert(core.setAppearance(disp.id, patchOf(shifted(presetCurve(presetOf(12)!), 500)), "test").ok);
    assertEquals(await look.update(list), false);
    p = await picture(view, tex);
    console.log(`Shifted: body ${p(...BODY)}, bone ${p(...BONE)}`);
    assert(p(...BODY).every((x) => x >= 250), `the body is still drawn ${p(...BODY)} after the shift`);
    assert(p(...BONE).some((x) => x < 230), `the bone is gone ${p(...BONE)} after the shift`);
    // CT Bone: the bone in its own colors (from red-brown at -16 to ivory at 641 and above), the body faint at most.
    assert(core.setAppearance(disp.id, patchOf(presetCurve(presetOf(2)!)), "test").ok);
    assertEquals(await look.update(list), false);
    p = await picture(view, tex);
    console.log(`CT Bone: body ${p(...BODY)}, bone ${p(...BONE)}`);
    const bone = p(...BONE);
    assert(bone[0] > bone[2] && bone[0] < 250, `the bone is drawn ${bone}, not in CT Bone's colors`);
  } finally {
    view.close(); look.close(); tex.destroy();
  }
});
