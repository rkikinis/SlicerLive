// SMALL STRUCTURES WHOLE (solid-label-versions.ts v7, v8; Ron, 2026-11-26: "a", then "yes" on the pictures of case_0164's
// lymph nodes), with a graphics card and no window: a node 8 mm across on 0.88 x 0.88 x 2.5 mm voxels, the size of the
// inguinal nodes, is drawn as large as painted on the very first picture (decided on the card, not after a count comes
// back: the critic of 2026-11-26, finding 2), and stays so after another structure is hidden, which renumbers the others
// (finding 1). The fast way of before (v3) draws it smaller.
import { assert } from "../testing.testing.ts";
import { initDevice } from "../../steve/render/device.ts";
import { Core } from "../core.ts";
import { DISPLAY, SCAN, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData, standardRegistry } from "../kinds.ts";
import { SolidLook } from "./solid-look.ts";
import { ThreeDView } from "../views/three-d.ts";
import { START_SOLID_LABELS, setSolidLabelsVersion } from "./solid-label-versions.ts";

const gpu = await initDevice();
const D: [number, number, number] = [64, 64, 24], PX = 0.882812, SL = 2.5;
const ijkToRAS = [PX, 0, 0, -31.5 * PX, 0, PX, 0, -31.5 * PX, 0, 0, SL, -11.5 * SL, 0, 0, 0, 1];
const N = 256, row = Math.ceil(N * 4 / 256) * 256;

/** Structure 1, a slab behind (green); 2, the node (red, radius 4 mm); 3, a second node (red, radius 3.5 mm) beside it. */
function labels(): Uint8Array {
  const L = new Uint8Array(D[0] * D[1] * D[2]);
  for (let k = 0; k < D[2]; k++) for (let j = 0; j < D[1]; j++) for (let i = 0; i < D[0]; i++) {
    const x = (i - 31.5) * PX, y = (j - 31.5) * PX, z = (k - 11.5) * SL, at = (k * D[1] + j) * D[0] + i;
    if (y > 18 && y < 26 && Math.abs(x) < 25 && Math.abs(z) < 25) L[at] = 1;
    if (Math.hypot(x + 8, y, z) <= 4) L[at] = 2;
    if (Math.hypot(x - 10, y, z - 2) <= 3.5) L[at] = 3;
  }
  return L;
}

/** The red pixels of the first picture from behind the slab (posterior: the nodes in front of it). */
async function firstPicture(version: number, visible: number[]): Promise<number> {
  setSolidLabelsVersion(version);
  const core = new Core(standardRegistry());
  const disp = core.add(DISPLAY.name, { window: 100, level: 50, look3D: 0 }, "t");
  assert(disp.ok);
  const scan = core.add(SCAN.name, { voxels: new Int16Array(D[0] * D[1] * D[2]), dims: D, ijkToRAS }, "t", { dims: D, ijkToRAS, refs: { display: [disp.id] } }, "scan");
  assert(scan.ok);
  const L = labels();
  const structures = [{ value: 1, name: "slab" }, { value: 2, name: "node" }, { value: 3, name: "node 2" }];
  const s = core.add(SEGMENTATION.name, { voxels: L, layers: [L], dims: D, ijkToRAS, scan: scan.id, structures } satisfies SegmentationData, "t", {}, "nodes");
  const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [0, 1, 0, 1, 0, 0, 1, 0, 0], structureVisible: [1, 1, 1], structureOpacity: [1, 1, 1] } satisfies SegmentationDisplayData, "t");
  assert(s.ok && d.ok);
  const solid = new SolidLook(core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  const tex = gpu.device.createTexture({ size: [N, N], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const cam = { posR: 0, posA: -160, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 };
  const picture = async () => {
    // The first drawing makes the smoothed copy and the labels; the second is the first picture with them.
    for (let n = 0; n < 2; n++) { view.draw(tex.createView(), N, N, [], cam); await gpu.device.queue.onSubmittedWorkDone(); }
    const buf = gpu.device.createBuffer({ size: row * N, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = gpu.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: row }, [N, N]);
    gpu.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const px = new Uint8Array(buf.getMappedRange().slice(0));
    buf.unmap(); buf.destroy();
    let red = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = y * row + x * 4; if (px[a] > 90 && px[a] > 2 * px[a + 1] && px[a] > 2 * px[a + 2]) red++; }
    return red;
  };
  await solid.update([{ segmentation: s.id, display: d.id }]);
  view.setFields(solid.fields());
  let red = await picture();
  if (visible.join() !== "1,1,1") {
    // Hidden after the first picture: the others are renumbered on the same field; the next first picture is counted.
    core.setAppearance(d.id, { structureVisible: visible }, "t");
    await solid.update([{ segmentation: s.id, display: d.id }]);
    view.setFields(solid.fields());
    red = await picture();
  }
  solid.close();
  tex.destroy();
  return red;
}

Deno.test("small structures whole: a node on thick slices is drawn as large as painted on the first picture, and after a hide; the fast way of before drew it smaller", async () => {
  try {
    const painted = await firstPicture(1, [1, 1, 1]);
    const before = await firstPicture(3, [1, 1, 1]);
    const fast = await firstPicture(7, [1, 1, 1]);
    const hidden = await firstPicture(7, [0, 1, 1]);
    // Against the background instead of the slab, a node's edge pixels blend otherwise: compared with as painted, hidden too.
    const paintedHidden = await firstPicture(1, [0, 1, 1]);
    console.log(`small structures whole: red pixels as painted ${painted}, v3 ${before}, v7 ${fast}; the slab hidden: v7 ${hidden}, as painted ${paintedHidden}`);
    assert(painted > 500, `the nodes drew ${painted} red pixels as painted`);
    assert(before < 0.85 * painted, `v3 drew ${before}, as painted ${painted}: the test no longer shows the shrinking`);
    for (const [what, n, ref] of [["v7", fast, painted], ["v7 after a hide", hidden, paintedHidden]] as const) {
      assert(n > 0.95 * ref && n < 1.05 * ref, `${what}: ${n} red pixels, as painted ${ref}`);
    }
  } finally {
    setSolidLabelsVersion(START_SOLID_LABELS);
  }
});

