// A SCAN DRAWN AS THE BRIGHTEST VALUE ALONG EACH LINE OF SIGHT (core/volume/max-look.ts, max-field.ts and the renderer's
// block "a volume drawn as a maximum along the ray"; 2026-12-15, night): the range from the scan's own values (0 to its
// 99.9th percentile, exactly); the picture is the maximum along each ray in inverted gray; a solid shape in front of the
// brightest point is drawn over it, and so is one behind it (since 2026-12-16 the projection lies behind every shape: Ron,
// "the segmentations are barely visible"; until then, as Slicer's, one behind was darkened by what lay in front); values
// past the card's 65,504 drawn right. Read back from the graphics card (Deno's WebGPU).

import { initDevice } from "../../steve/render/device.ts";
import { Core } from "../core.ts";
import { DISPLAY, SCAN, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData, standardRegistry } from "../kinds.ts";
import { ThreeDView } from "../views/three-d.ts";
import { assert, assertEquals } from "../testing.testing.ts";
import { SolidLook } from "../solid/solid-look.ts";
import { IN3D_MAXIMUM, MaxLook, rangeForMaximum, valueAtFraction } from "./max-look.ts";
import { maximumRangeOf, onMaximumRange, setMaximumRange } from "./max-range.ts";

const gpu = await initDevice();
const N = 32;
const G = { dims: [N, N, N] as [number, number, number], ijkToRAS: [1, 0, 0, -15.5, 0, 1, 0, -15.5, 0, 0, 1, -15.5, 0, 0, 0, 1] };
const at = (i: number, j: number, k: number) => (k * N + j) * N + i;
type Box = [[number, number], [number, number], [number, number]]; // i, j, k ranges, ends included
const fill = (v: Float32Array | Uint8Array, b: Box, value: number) => {
  for (let k = b[2][0]; k <= b[2][1]; k++) for (let j = b[1][0]; j <= b[1][1]; j++) for (let i = b[0][0]; i <= b[0][1]; i++) v[at(i, j, k)] = value;
};

/** A 32-voxel cube scan at 1 mm around the origin (A = j - 15.5), its display at `look3D`, and optionally a segmentation of
 *  one red cube on its grid. */
function world(voxels: Float32Array, look3D: number, lesion?: Box, opacity = 1) {
  const core = new Core(standardRegistry());
  const disp = core.add(DISPLAY.name, { window: 100, level: 50, look3D }, "test");
  assert(disp.ok);
  const scan = core.add(SCAN.name, { voxels, ...G }, "test", { dims: G.dims, ijkToRAS: G.ijkToRAS, refs: { display: [disp.id] } }, "scan");
  assert(scan.ok);
  const segs: { segmentation: string; display: string }[] = [];
  if (lesion) {
    const L = new Uint8Array(N ** 3);
    fill(L, lesion, 1);
    const s = core.add(SEGMENTATION.name, { voxels: L, layers: [L], ...G, scan: scan.id, structures: [{ value: 1, name: "red" }] } satisfies SegmentationData, "test", {}, "lesions");
    const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [1, 0, 0], structureVisible: [1], structureOpacity: [opacity] } satisfies SegmentationDisplayData, "test");
    assert(s.ok && d.ok);
    segs.push({ segmentation: s.id, display: d.id });
  }
  return { core, scan: scan.id, scanHold: scan.hold, display: disp.id, segs };
}

const W = 64, H = 64;
const bpr = Math.ceil(W * 4 / 256) * 256;
/** The picture from in front (anterior, looking posterior, superior up), 80 mm away, on a white background. */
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

/** The scan's fields drawn (the solid look's, then the projection's), as the views give them. */
async function draw(w: ReturnType<typeof world>) {
  const solid = new SolidLook(w.core, gpu.device), max = new MaxLook(w.core, gpu.device);
  await solid.update(w.segs);
  await max.update([{ scan: w.scan, display: w.display }]);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  view.setBackground("white");
  view.setFields([...solid.fields(), ...max.fields()]);
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const p = await picture(view, tex);
  return { p, solid, max, view, tex, close: () => { view.close(); solid.close(); max.close(); tex.destroy(); } };
}

Deno.test("the projection's range: the value at 99.9 % of the voxels in order, exactly (as a sort gives it), values that are not numbers left out; 0 to it, or the lowest to the highest where it is 0 or below", () => {
  const v = new Float32Array(100_003);
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < v.length; i++) v[i] = i % 5 === 0 ? 0 : Math.round(rnd() * 1e5) / 7 - 1000;
  v[17] = NaN; v[99] = NaN;
  const sorted = Float32Array.from(v.filter((x) => x === x)).sort();
  for (const f of [0.5, 0.9, 0.999, 0.99999, 0]) {
    assertEquals(valueAtFraction(v, f).value, sorted[Math.floor(f * sorted.length)], `at ${f}`);
  }
  assertEquals([valueAtFraction(v, 0.999).lowest, valueAtFraction(v, 0.999).highest], [sorted[0], sorted[sorted.length - 1]]);
  assertEquals(rangeForMaximum(v).range, [0, sorted[Math.floor(0.999 * sorted.length)]]);
  // Nearly all zero (99.95 %): the 99.9th percentile is 0, so the lowest to the highest.
  const sparse = new Float32Array(20_000);
  for (let i = 0; i < 10; i++) sparse[i * 100] = 50 + i;
  assertEquals(rangeForMaximum(sparse).range, [0, 59]);
  // All one value: a range of width 1 from it.
  assertEquals(rangeForMaximum(new Float32Array(10).fill(-3)).range, [-3, -2]);
});

Deno.test("the projection: each pixel the brightest value along its ray, black ink on white from 0 to the 99.9th percentile; a few brighter voxels do not set the scale; only a scan whose In 3D is the maximum is drawn", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, [[6, 25], [0, 31], [6, 25]], 200);            // a column, front to back
  fill(v, [[13, 18], [24, 27], [13, 18]], 800);         // its brightest part, in front (A 8.5 to 11.5): 144 voxels
  fill(v, [[0, 3], [0, 0], [0, 3]], 5000);              // 16 brighter voxels in a corner: fewer than 0.1 %
  const w = world(v, IN3D_MAXIMUM);
  const d = await draw(w);
  try {
    assertEquals(d.max.fields().length, 1);
    assertEquals(d.max.rangeOf(w.scan)?.range, [0, 800]);
    const gray = (c: number[]) => (c[0] + c[1] + c[2]) / 3;
    console.log(`the middle ${d.p(32, 32)}, the column ${d.p(40, 32)} and ${d.p(24, 32)}, outside ${d.p(1, 32)}`);
    assert(gray(d.p(32, 32)) <= 3, `the brightest (800 of 800) is drawn ${d.p(32, 32)}, not black`);
    // 200 of 800: a quarter of the way to black, 255 x 3/4 = 191 on the screen.
    for (const x of [40, 24]) assert(Math.abs(gray(d.p(x, 32)) - 191) <= 3, `the column (200 of 800) is drawn ${d.p(x, 32)}, not 191`);
    assertEquals(d.p(32, 1), [255, 255, 255]); // above the scan: the background
    // In 3D Off: the field is let go of (update says so), nothing is drawn.
    assert(w.core.setAppearance(w.display, { look3D: 1 }, "test").ok);
    assert(await d.max.update([{ scan: w.scan, display: w.display }]));
    assertEquals(d.max.fields().length, 0);
    d.view.setFields([]);
    d.max.settle();
    assertEquals((await picture(d.view, d.tex))(32, 32), [255, 255, 255]);
  } finally {
    d.close();
  }
});

Deno.test("the projection on every background: the view is drawn on white while a projection is in it (Black, Light blue and White alike; the nightly critic of 2026-12-15, finding 2), one value one gray at every height; the chosen background back once none is drawn", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, [[6, 25], [0, 31], [0, 31]], 200);            // a column, front to back and top to bottom
  fill(v, [[13, 18], [24, 27], [13, 18]], 800);         // its brightest part
  const w = world(v, IN3D_MAXIMUM);
  const d = await draw(w);
  const gray = (c: number[]) => (c[0] + c[1] + c[2]) / 3;
  try {
    for (const bg of ["black", "light blue", "white"] as const) {
      d.view.setBackground(bg);
      assertEquals(d.view.backgroundDrawn(), "white");
      const p = await picture(d.view, d.tex);
      console.log(`${bg}: outside ${p(1, 32)}, the column high ${p(40, 12)} and low ${p(40, 52)}, the brightest ${p(32, 32)}`);
      assertEquals(p(1, 32), [255, 255, 255], `${bg}: beside the scan`);
      assertEquals(p(1, 2), [255, 255, 255], `${bg}: at the top`);
      for (const y of [12, 32, 52]) assert(Math.abs(gray(p(40, y)) - 191) <= 3, `${bg}: 200 of 800 at height ${y} is drawn ${p(40, y)}, not 191`);
      assert(gray(p(32, 32)) <= 3, `${bg}: the brightest is drawn ${p(32, 32)}`);
    }
    // No projection: the background chosen (black).
    d.view.setBackground("black");
    d.view.setFields([]);
    assertEquals(d.view.backgroundDrawn(), "black");
    assertEquals((await picture(d.view, d.tex))(1, 32), [0, 0, 0]);
  } finally {
    d.close();
  }
});

Deno.test("the projection and solid shapes: a shape in front of the brightest point is drawn over it, and one behind it too (the projection lies behind every shape, 2026-12-16); beside the bright part the shape is as drawn alone", async () => {
  const solidOnly = async (v: Float32Array, lesion: Box) => {
    const w = world(v, 3, lesion);
    const d = await draw(w);
    try { return [d.p(32, 32), d.p(37, 32)]; } finally { d.close(); }
  };
  const withMax = async (v: Float32Array, lesion: Box) => {
    const w = world(v, IN3D_MAXIMUM, lesion);
    const d = await draw(w);
    try {
      assertEquals([d.solid.fields().length, d.max.fields().length], [1, 1], "the shape drawn solid within the projection");
      return [d.p(32, 32), d.p(37, 32)];
    } finally { d.close(); }
  };
  const lesionBox = (j: [number, number]): Box => [[10, 21], j, [10, 21]];
  const close = (a: number[], b: number[], tol = 6) => a.every((x, i) => Math.abs(x - b[i]) <= tol);
  // IN FRONT: the shape at A 2.5 to 9.5, the brightest part behind it at A -11.5 to -8.5 (narrower than the shape).
  const behind = new Float32Array(N ** 3);
  fill(behind, [[14, 17], [4, 7], [14, 17]], 800);
  const front = lesionBox([18, 25]);
  const [alone, aloneSide] = await solidOnly(behind, front);
  const [shown, shownSide] = await withMax(behind, front);
  console.log(`shape in front: alone ${alone}, with the projection ${shown}`);
  assert(alone[0] > 100 && alone[0] > 2 * alone[1], `the shape alone is ${alone}, not red`);
  assert(close(shown, alone), `the shape in front of the brightest point is drawn ${shown}, alone ${alone}`);
  assert(close(shownSide, aloneSide), `beside it: ${shownSide}, alone ${aloneSide}`);
  // BEHIND: the shape at A -9.5 to -2.5, the brightest part in front of it at A 6.5 to 9.5: the shape drawn as alone there
  // too (Ron, 2026-12-16: lesions inside or behind a bright organ were drawn black), and beside it.
  const inFront = new Float32Array(N ** 3);
  fill(inFront, [[14, 17], [22, 25], [14, 17]], 800);
  const back = lesionBox([6, 13]);
  const [alone2, aloneSide2] = await solidOnly(inFront, back);
  const [shown2, shownSide2] = await withMax(inFront, back);
  console.log(`shape behind: alone ${alone2}, with the projection ${shown2}; beside ${shownSide2} (alone ${aloneSide2})`);
  assert(alone2[0] > 100, `the shape alone is ${alone2}, not red`);
  assert(close(shown2, alone2), `the shape behind the brightest point is drawn ${shown2}, alone ${alone2}: the projection was laid over it`);
  assert(close(shownSide2, aloneSide2), `beside it: ${shownSide2}, alone ${aloneSide2}`);
});

Deno.test("the projection and see-through shapes (◐, 40 %): one in front of the brightest point stays drawn over it, tinting it, and one behind it too (the projection lies behind every shape, 2026-12-16); slices and pick unchanged: such a shape is no surface", async () => {
  const at = async (v: Float32Array, lesion: Box, look3D: number) => {
    const w = world(v, look3D, lesion, 0.4);
    const d = await draw(w);
    try { return [d.p(32, 32), d.p(37, 32)]; } finally { d.close(); }
  };
  const lesionBox = (j: [number, number]): Box => [[10, 21], j, [10, 21]];
  const red = (c: number[]) => c[0] - (c[1] + c[2]) / 2;
  // IN FRONT: the shape at A 2.5 to 9.5, the brightest part behind it.
  const behind = new Float32Array(N ** 3);
  fill(behind, [[14, 17], [4, 7], [14, 17]], 800);
  const [alone] = await at(behind, lesionBox([18, 25]), 3);
  const [front] = await at(behind, lesionBox([18, 25]), IN3D_MAXIMUM);
  console.log(`see-through in front: alone ${alone}, with the projection ${front}`);
  assert(red(alone) > 20, `the shape alone is ${alone}, not reddish`);
  assert(red(front) > 50 && front[0] > 60, `the see-through shape in front of the brightest point is drawn ${front}: not seen over the black`);
  // BEHIND: the shape at A -9.5 to -2.5, the brightest part in front of it: the shape still over it, tinting it.
  const inFront = new Float32Array(N ** 3);
  fill(inFront, [[14, 17], [22, 25], [14, 17]], 800);
  const [back] = await at(inFront, lesionBox([6, 13]), IN3D_MAXIMUM);
  console.log(`see-through behind: with the projection ${back}`);
  assert(red(back) > 50 && back[0] > 60, `the see-through shape behind the brightest point is drawn ${back}: the projection was laid over it`);
  // A DIM SPOT IN FRONT, the see-through shape, a bright spot behind it (the critic's second probe): the bright one is
  // drawn behind the shape, tinted by it, not over it.
  const both = new Float32Array(N ** 3);
  fill(both, [[14, 17], [26, 28], [14, 17]], 400);
  fill(both, [[14, 17], [4, 7], [14, 17]], 800);
  const [mixed] = await at(both, lesionBox([18, 25]), IN3D_MAXIMUM);
  console.log(`dim in front, see-through shape, bright behind: ${mixed}`);
  assert(red(mixed) > 50, `the shape between a dim and a bright spot is drawn ${mixed}: the bright spot behind it was laid over it`);
});

Deno.test("the projection past the card's 65,504: the scan's values put on the card divided by its top, in a texture of the look's own, said once; drawn as the exact values give it", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, [[6, 25], [0, 31], [6, 25]], 70_000);
  fill(v, [[13, 18], [24, 27], [13, 18]], 90_000);
  const w = world(v, IN3D_MAXIMUM);
  const said: number[] = [];
  const solid = new SolidLook(w.core, gpu.device), max = new MaxLook(w.core, gpu.device);
  max.onScaled = (_scan, top) => said.push(top);
  await max.update([{ scan: w.scan, display: w.display }]);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  view.setBackground("white");
  view.setFields(max.fields());
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  try {
    const p = await picture(view, tex);
    assertEquals(said, [90_000]);
    // Its own texture counted (the nightly critic of 2026-12-15, finding 12): two bytes a voxel; none once closed.
    assertEquals(max.bytes(), N ** 3 * 2);
    const gray = (c: number[]) => (c[0] + c[1] + c[2]) / 3;
    console.log(`past the card: the middle ${p(32, 32)} (held at 65,504 it would be 69), the column ${p(40, 32)} (255 x 2/9 = 57; held, 69)`);
    assert(gray(p(32, 32)) <= 3, `the brightest (90,000 of 90,000) is drawn ${p(32, 32)}`);
    assert(Math.abs(gray(p(40, 32)) - 57) <= 3, `70,000 of 90,000 is drawn ${p(40, 32)}, not 57`);
  } finally {
    view.close(); solid.close(); max.close(); tex.destroy();
    assertEquals(max.bytes(), 0);
  }
});

Deno.test("the projection lets go: a scan forgotten (being closed) or the look closed releases its hold, so the scan's entry goes when its opener lets go", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, [[13, 18], [24, 27], [13, 18]], 800);
  const w = world(v, IN3D_MAXIMUM);
  const max = new MaxLook(w.core, gpu.device);
  await max.update([{ scan: w.scan, display: w.display }]);
  assertEquals(max.fields().length, 1);
  assert(max.forget(w.scan));
  assertEquals(max.fields().length, 0);
  assert(!max.forget(w.scan));
  max.settle();
  await max.update([{ scan: w.scan, display: w.display }]);
  max.close();
  assertEquals(max.fields().length, 0);
});

Deno.test("the projection of a scan closed while its texture is being made is not published, and the scan leaves the core once its opener lets go (the order open-scans.ts closes in; the nightly critic of 2026-12-15, finding 5)", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, [[13, 18], [24, 27], [13, 18]], 800);
  const w = world(v, IN3D_MAXIMUM);
  const max = new MaxLook(w.core, gpu.device);
  // 1. The update starts (its texture being made) and is not waited for; 2. the scan is forgotten: the 3D look is to be
  // taken again; 3. the opener lets go; 4. the update ends.
  const pending = max.update([{ scan: w.scan, display: w.display }]);
  assert(max.forget(w.scan), "forget answers that the 3D look must be taken again");
  w.core.release(w.scanHold);
  await pending;
  assertEquals(max.fields().length, 0);
  assertEquals(w.core.listOf(SCAN.name).length, 0, "the closed scan is still in the core, held by the projection");
  max.close();
  // Forgotten while being made, then asked again in a later update: drawn (the forgetting is not carried over).
  const v2 = new Float32Array(N ** 3); // (the first scan's voxels went with it)
  fill(v2, [[13, 18], [24, 27], [13, 18]], 800);
  const w2 = world(v2, IN3D_MAXIMUM);
  const max2 = new MaxLook(w2.core, gpu.device);
  const p2 = max2.update([{ scan: w2.scan, display: w2.display }]);
  max2.forget(w2.scan);
  await p2;
  await max2.update([{ scan: w2.scan, display: w2.display }]);
  assertEquals(max2.fields().length, 1);
  max2.close();
});

Deno.test("the projection on a range a module gives (max-range.ts: a PET scan's SUV 0 to 5, in its own values; the nightly critic of 2026-12-15, finding 3): drawn on it, drawn again when it changes, back on the scan's own when it is taken away; what is said is kept per core", async () => {
  const v = new Float32Array(N ** 3);
  fill(v, [[6, 25], [0, 31], [6, 25]], 200);
  fill(v, [[13, 18], [24, 27], [13, 18]], 800);
  const w = world(v, IN3D_MAXIMUM);
  let told = 0;
  const stop = onMaximumRange(w.core, () => told++);
  setMaximumRange(w.core, w.scan, { range: [0, 400], said: "units 0 to 400" });
  setMaximumRange(w.core, w.scan, { range: [0, 400], said: "units 0 to 400" }); // the same again: no one told
  assertEquals(told, 1);
  const d = await draw(w);
  const gray = (c: number[]) => (c[0] + c[1] + c[2]) / 3;
  try {
    assertEquals(d.max.rangeOf(w.scan), { range: [0, 400], given: true });
    // 200 of 400: half way to black (255 x 1/2 = 128), the brightest (800) fully black.
    assert(Math.abs(gray(d.p(40, 32)) - 128) <= 3, `200 of 400 is drawn ${d.p(40, 32)}, not 128`);
    assert(gray(d.p(32, 32)) <= 3);
    // Changed: drawn again on the new range.
    setMaximumRange(w.core, w.scan, { range: [0, 1600] });
    assert(await d.max.update([{ scan: w.scan, display: w.display }]), "a changed range draws the scan again");
    d.view.setFields(d.max.fields()); d.max.settle();
    let p = await picture(d.view, d.tex);
    assert(Math.abs(gray(p(40, 32)) - 223) <= 3, `200 of 1600 is drawn ${p(40, 32)}, not 223`);
    // Taken away, with why: the scan's own range (0 to 800), and the why kept for the warnings.
    setMaximumRange(w.core, w.scan, { why: "No range: the test says why." });
    assert(await d.max.update([{ scan: w.scan, display: w.display }]));
    d.view.setFields(d.max.fields()); d.max.settle();
    p = await picture(d.view, d.tex);
    assertEquals(d.max.rangeOf(w.scan)?.range, [0, 800]);
    assertEquals(d.max.rangeOf(w.scan)?.given, false);
    assertEquals(maximumRangeOf(w.core, w.scan)?.why, "No range: the test says why.");
    assert(Math.abs(gray(p(40, 32)) - 191) <= 3);
    // A range that is not one is not kept; another core knows nothing of this one's.
    setMaximumRange(w.core, w.scan, { range: [5, 5] });
    assertEquals(maximumRangeOf(w.core, w.scan), undefined);
    assertEquals(maximumRangeOf(world(new Float32Array(N ** 3), 1).core, w.scan), undefined);
    assertEquals(told, 4);
  } finally {
    stop();
    d.close();
  }
});

Deno.test("parts left out (max-mask.ts; PET-CT-PLAN piece 10): a bright cube inside a left-out label is gone from the projection, the one beside it stays, a gray outline where the rays graze the left-out part's border, none across its middle; taken away: both drawn again", async () => {
  const { setMaximumMask } = await import("./max-mask.ts");
  const v = new Float32Array(N ** 3);
  fill(v, [[4, 13], [10, 21], [10, 21]], 100);   // cube A, i 4..13
  fill(v, [[18, 27], [10, 21], [10, 21]], 100);  // cube B, i 18..27
  const w = world(v, IN3D_MAXIMUM);
  const L = new Uint8Array(N ** 3);
  fill(L, [[4, 13], [8, 23], [10, 21]], 1);      // the label over cube A (and a little in front and behind it)
  const s = w.core.add(SEGMENTATION.name, { voxels: L, layers: [L], ...G, scan: w.scan, structures: [{ value: 1, name: "organ" }] } satisfies SegmentationData, "test", {}, "organs");
  assert(s.ok);
  const gray = (c: number[]) => (c[0] + c[1] + c[2]) / 3;
  const row = (p: (x: number, y: number) => number[]) => Array.from({ length: W }, (_, x) => Math.round(gray(p(x, 32))));
  const whole = await draw(w);
  const before = row(whole.p);
  whole.close();
  // Which side of the picture each cube is on (the view's left is the patient's right or left): the darkest columns.
  const darkA = before.slice(0, 32).filter((g) => g < 40).length, darkB = before.slice(32).filter((g) => g < 40).length;
  assert(darkA > 4 && darkB > 4, `both cubes drawn black at first: ${before.join(" ")}`);
  setMaximumMask(w.core, w.scan, { labelMap: s.id, labels: [1], grow: 0 });
  const masked = await draw(w);
  const after = row(masked.p);
  console.log(`left out, row 32: ${after.join(" ")}`);
  // Exactly one half lost its black cube; the other kept it.
  const blackL = after.slice(0, 32).filter((g) => g < 40).length, blackR = after.slice(32).filter((g) => g < 40).length;
  assert((blackL === 0) !== (blackR === 0), `one cube gone, the other kept: left ${blackL} black, right ${blackR}`);
  const gone = blackL === 0 ? after.slice(0, 32) : after.slice(32);
  // The outline: gray pixels (the line, about 0.45 under 0.85) at the left-out part's sides; white across its middle.
  const lined = gone.filter((g) => g > 70 && g < 200).length;
  assert(lined >= 2, `an outline at the left-out cube's sides: ${gone.join(" ")}`);
  const mid = gone.indexOf(Math.max(...gone));
  assert(gone[mid] > 240, `white across the left-out part's middle: ${gone.join(" ")}`);
  masked.close();
  setMaximumMask(w.core, w.scan, undefined);
  const again = await draw(w);
  assertEquals(row(again.p), before, "taken away: as before");
  again.close();
});
