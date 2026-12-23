// THE SOLID LOOK IN THE 3D VIEW (step 6 piece 3a; core/solid/solid-look.ts, version 1's updateSolid and solid pass): a
// segmentation shown in 3D is drawn as solid shapes in its structures' colors; a structure hidden is not drawn and what is
// behind it shows; the scan's In 3D Off draws none of it; a third voxel grid is left out and said; closing lets go of
// everything. Read back from the graphics card (Deno's WebGPU).

import { initDevice } from "../../steve/render/device.ts";
import { Core } from "../core.ts";
import { DISPLAY, SCAN, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData, standardRegistry } from "../kinds.ts";
import { ThreeDView } from "../views/three-d.ts";
import { assert, assertEquals } from "../testing.testing.ts";
import { SolidLook } from "./solid-look.ts";
import { pickSolid } from "./solid-pick.ts";
import { voxelAt } from "../probe.ts";

const gpu = await initDevice();
type V3 = [number, number, number];
const grid = (dims: V3, mm: number, origin: V3) => ({ dims, ijkToRAS: [mm, 0, 0, origin[0], 0, mm, 0, origin[1], 0, 0, mm, origin[2], 0, 0, 0, 1] });

/** A 32-voxel cube scan at 1 mm around the origin, its display (In 3D `look3D`), and a segmentation on its grid: 1 red, a
 *  cube 16 voxels wide in the middle; 2 green, a slab behind it (posterior). */
function world(look3D = 0) {
  const core = new Core(standardRegistry());
  const G = grid([32, 32, 32], 1, [-15.5, -15.5, -15.5]);
  const disp = core.add(DISPLAY.name, { window: 100, level: 50, look3D }, "test");
  assert(disp.ok);
  const scan = core.add(SCAN.name, { voxels: new Int16Array(32 ** 3), ...G }, "test", { dims: G.dims, ijkToRAS: G.ijkToRAS, refs: { display: [disp.id] } }, "scan");
  assert(scan.ok);
  const L = new Uint8Array(32 ** 3);
  for (let k = 0; k < 32; k++) for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
    const at = (k * 32 + j) * 32 + i;
    if (i >= 8 && i < 24 && j >= 12 && j < 28 && k >= 8 && k < 24) L[at] = 1;
    else if (i >= 4 && i < 28 && j >= 2 && j < 8 && k >= 4 && k < 28) L[at] = 2;
  }
  const add = (labels: Uint8Array, g: ReturnType<typeof grid>, name: string) => {
    const structures = [{ value: 1, name: "red" }, { value: 2, name: "green" }];
    const s = core.add(SEGMENTATION.name, { voxels: labels, layers: [labels], ...g, scan: scan.id, structures } satisfies SegmentationData, "test", {}, name);
    const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [1, 0, 0, 0, 1, 0], structureVisible: [1, 1], structureOpacity: [1, 1] } satisfies SegmentationDisplayData, "test");
    assert(s.ok && d.ok);
    return { segmentation: s.id, display: d.id };
  };
  return { core, G, L, add, seg: add(L, G, "A"), display: disp.id };
}

const W = 64, H = 64;
const bpr = Math.ceil(W * 4 / 256) * 256;
/** The picture from in front (anterior, looking posterior, superior up), 80 mm away: its pixels' red, green and blue. */
async function picture(view: ThreeDView, tex: GPUTexture) {
  // Twice, a turn apart: the smoothed copy and the labels it agrees with are made on the first drawing's turn.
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
const isRed = ([r, g, b]: number[]) => r > 100 && r > 2 * g && r > 2 * b;
const isGreen = ([r, g, b]: number[]) => g > 100 && g > 2 * r && g > 2 * b;

Deno.test("the solid look: a segmentation shown in 3D is drawn in its colors; a structure hidden shows what is behind it; In 3D Off draws none of it; closing lets go", async () => {
  const w = world();
  const solid = new SolidLook(w.core, gpu.device);
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const bare = await picture(view, tex);
  assert(await solid.update([w.seg]), "the first update makes a field");
  assertEquals(solid.fields().length, 1);
  assertEquals([...solid.groups()[0].names.entries()], [[1, "red"], [2, "green"]]);
  view.setFields(solid.fields());
  // From in front, the red cube in the middle; at the picture's edge, the background as before.
  let p = await picture(view, tex);
  assert(isRed(p(32, 32)), `the middle is ${p(32, 32)}, not red`);
  assertEquals(p(1, 1), bare(1, 1));
  // THE DRAWING LOOK (Illustration, on by default; piece 3b-1b), against Realistic: the cube's OUTLINE darkened (version
  // 1's dark line where the distance jumps), much more than its face; and the face lit otherwise (the solid look's own matte
  // light, no highlight). Critic 2026-11-22, piece 3b-1b, finding 5: darker pixels anywhere passed with the outline gone.
  view.setDrawingLook(false);
  const realistic = await picture(view, tex);
  view.setDrawingLook(true);
  const drawn = await picture(view, tex);
  const sum = (c: number[]) => c[0] + c[1] + c[2];
  // The cube's shape: where Realistic differs from the empty background.
  const red = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && Math.abs(sum(realistic(x, y)) - sum(bare(x, y))) > 10;
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const edgePx: [number, number][] = [], facePx: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!red(x, y)) continue;
    if (nb.some(([a, b]) => !red(x + a, y + b))) edgePx.push([x, y]);
    else if ([1, 2, 3].every((k) => nb.every(([a, b]) => red(x + k * a, y + k * b)))) facePx.push([x, y]);
  }
  const mean = (pic: typeof drawn, px: [number, number][]) => px.reduce((n, [x, y]) => n + sum(pic(x, y)), 0) / Math.max(1, px.length);
  // The outline's brightness against the face's, in each picture: in Illustration the dark line takes most of it away
  // (version 1's 0.85 of the light at a silhouette), in Realistic only the grazing light does.
  const ratioDrawn = mean(drawn, edgePx) / mean(drawn, facePx), ratioReal = mean(realistic, edgePx) / mean(realistic, facePx);
  const faceChange = facePx.reduce((n, [x, y]) => n + Math.abs(sum(drawn(x, y)) - sum(realistic(x, y))), 0) / Math.max(1, facePx.length);
  console.log(`drawing look: the outline at ${(100 * ratioDrawn).toFixed(0)} % of the face (Realistic ${(100 * ratioReal).toFixed(0)} %); the face changed by ${faceChange.toFixed(1)}; ${edgePx.length} outline, ${facePx.length} face pixels`);
  assert(edgePx.length > 20 && facePx.length > 20, `${edgePx.length} outline and ${facePx.length} face pixels`);
  assert(ratioDrawn < 0.45 && ratioDrawn < ratioReal - 0.1, `the outline at ${(100 * ratioDrawn).toFixed(0)} % of the face, Realistic ${(100 * ratioReal).toFixed(0)} %`);
  assert(faceChange > 3, `the face changed by only ${faceChange.toFixed(1)}: the matte light not on`);
  assertEquals(drawn(1, 1), bare(1, 1)); // the background untouched
  p = drawn;
  // A clean shape: the middle row is red from one edge of the cube to the other, with no hole.
  const row = Array.from({ length: W }, (_, x) => isRed(p(x, 32)));
  const first = row.indexOf(true), last = row.lastIndexOf(true);
  assert(first > 0 && last < W - 1 && row.slice(first, last + 1).every(Boolean), `the middle row: ${row.map((x) => x ? "r" : ".").join("")}`);
  // THE PICK (second part): the label ray from in front meets the red cube's front face (A 12: voxel j 27's far side) and
  // names it; with red hidden, the green slab behind (A -8: j 7's far side). A step of a quarter voxel: within it.
  const ray = async () => await solid.firstAlong([0, 80, 0], [0, -1, 0], 0.25);
  let hit = await ray();
  assert(hit && hit.name === "red" && Math.abs(hit.ras[1] - 12) <= 0.5, JSON.stringify(hit));
  assertEquals(solid.voxel(), 1);
  // A FINISH (piece 3b): seven numbers a structure on the display reach the field's finish rows (version 1's packing: the
  // last byte 255 = has one); none, zeros. A finish of the wrong length, or out of range, is refused by the core.
  const none = [-1, -1, -1, -1, -1, -1, -1];
  assert(!w.core.setAppearance(w.seg.display, { finishes: [0.4, 1.4, 0.8] }, "test").ok);
  assert(!w.core.setAppearance(w.seg.display, { finishes: [0.4, 9, 0.8, 0.1, 0, 0.4, 0, ...none] }, "test").ok);
  assert(w.core.setAppearance(w.seg.display, { finishes: [0.42, 1.4, 0.8, 0.08, 0, 0.45, 0, ...none] }, "test").ok);
  await solid.update([w.seg]);
  const material = (solid.groups()[0].field as unknown as { material: Uint8Array }).material;
  assertEquals([material[1024 + 4 * 1 + 3], material[1024 + 4 * 2 + 3]], [255, 0]);
  assertEquals(material[4 * 1], Math.round(0.42 * 255));
  // By the structure's number, not its place: with red hidden, green is merged as 1 and takes the second structure's finish.
  assert(w.core.setAppearance(w.seg.display, { structureVisible: [0, 1], finishes: [...none, 0.9, 1.5, 0, 0.1, 0, 0, 0] }, "test").ok);
  await solid.update([w.seg]);
  assertEquals([material[1024 + 4 * 1 + 3], material[4 * 1]], [255, Math.round(0.9 * 255)]);
  // The finish reaches the picture: the slab drawn with and without it differs.
  const withFinish = await picture(view, tex);
  assert(w.core.setAppearance(w.seg.display, { finishes: [...none, ...none] }, "test").ok);
  await solid.update([w.seg]);
  const without = await picture(view, tex);
  let differ = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (withFinish(x, y).some((v, k) => v !== without(x, y)[k])) differ++;
  assert(differ > 50, `a finish changed ${differ} pixels`);
  assert(w.core.setAppearance(w.seg.display, { structureVisible: [1, 1], finishes: [0.42, 1.4, 0.8, 0.08, 0, 0.45, 0, ...none] }, "test").ok);
  await solid.update([w.seg]);
  // The red structure hidden: the green slab behind it shows in the middle.
  assert(w.core.setAppearance(w.seg.display, { structureVisible: [0, 1] }, "test").ok);
  await solid.update([w.seg]);
  p = await picture(view, tex);
  assert(isGreen(p(32, 32)), `with red hidden the middle is ${p(32, 32)}, not green`);
  hit = await ray();
  assert(hit && hit.name === "green" && Math.abs(hit.ras[1] + 8) <= 0.5, JSON.stringify(hit));
  // The red structure shown but its own 3D switch off (2026-12-13, kinds.ts structureVisible3D): the same picture.
  assert(w.core.setAppearance(w.seg.display, { structureVisible: [1, 1], structureVisible3D: [0, 1] }, "test").ok);
  await solid.update([w.seg]);
  p = await picture(view, tex);
  assert(isGreen(p(32, 32)), `with red's 3D off the middle is ${p(32, 32)}, not green`);
  assert(w.core.setAppearance(w.seg.display, { structureVisible: [0, 1], structureVisible3D: [1, 1] }, "test").ok);
  // A ray that meets nothing: null.
  assertEquals(await solid.firstAlong([30, 80, 30], [0, -1, 0], 0.25), null);
  // The segmentation's 3D off: nothing drawn, no field; the one taken away is not destroyed while the views may draw it
  // (critic 2026-11-22, piece 3a, finding 3b): it waits to be filled again (2026-12-22), then goes.
  const old = solid.fields()[0] as unknown as { destroyed: boolean };
  assert(w.core.setAppearance(w.seg.display, { structureVisible: [1, 1], visible3D: 0 }, "test").ok);
  assert(await solid.update([w.seg]), "switching 3D off drops the field");
  assertEquals(solid.fields().length, 0);
  assertEquals(old.destroyed, false);
  view.setFields(solid.fields());
  solid.settle();
  assertEquals(old.destroyed, false);
  solid.dropSpares();
  assertEquals(old.destroyed, true);
  p = await picture(view, tex);
  assertEquals(p(32, 32), bare(32, 32));
  // The scan's In 3D Off (its display's look3D 1): none of it, though the segmentation is shown in 3D; Solid (3): drawn.
  assert(w.core.setAppearance(w.seg.display, { visible3D: 1 }, "test").ok);
  assert(w.core.setAppearance(w.display, { look3D: 1 }, "test").ok);
  await solid.update([w.seg]);
  assertEquals(solid.fields().length, 0);
  assert(w.core.setAppearance(w.display, { look3D: 3 }, "test").ok);
  await solid.update([w.seg]);
  assertEquals(solid.fields().length, 1);
  assert(solid.bytes() > 0);
  // A segmentation being closed is let go of at once: the core frees it when its own holds go.
  const users = () => w.core.ledger().find((x) => x.id === w.seg.segmentation)?.users;
  assert(users()?.includes("the solid look"), JSON.stringify(users()));
  solid.forget(w.seg.segmentation);
  assertEquals(users()?.includes("the solid look"), false);
  const kept = solid.fields()[0] as unknown as { destroyed: boolean };
  solid.close();
  assertEquals(solid.fields().length, 0);
  assertEquals(solid.bytes(), 0);
  assertEquals(kept.destroyed, true, "closing destroys the field");
  view.close();
  tex.destroy();
});

Deno.test("the solid look: at most two voxel grids at once, a third left out and said (version 1's limit)", async () => {
  const w = world();
  const b = w.add(w.L.slice(0, 16 ** 3), grid([16, 16, 16], 2, [-15, -15, -15]), "B");
  const c = w.add(w.L.slice(0, 8 ** 3), grid([8, 8, 8], 4, [-14, -14, -14]), "C");
  const solid = new SolidLook(w.core, gpu.device);
  // Told as what the 3D picture does not show (the warnings icon, 2026-11-25); the status line's hook is gone (the night
  // critic of 2026-11-26, finding 10).
  const missing: string[][] = [];
  solid.onMissing = (m) => missing.push(m.left);
  await solid.update([w.seg, b, c]);
  assertEquals(solid.fields().length, 2);
  assert(missing.some((l) => l.some((t) => /^C \(made on a third scan/.test(t))), JSON.stringify(missing));
  // Told once, not again at the next update with the same result; told empty when C is no longer asked for.
  await solid.update([w.seg, b, c]);
  assertEquals(missing.filter((l) => l.length).length, 1);
  await solid.update([w.seg, b]);
  assertEquals(missing.at(-1), []);
  solid.close();
});

Deno.test("the solid look: the two-grid limit holds for every row's 3D view, a grid drawn in every row counting in each; two studies on one grid stay apart; each row's view draws without an error from the card (Two Studies; the code critic of 2026-12-11, findings 1 and 2)", async () => {
  const { fitsRows } = await import("./solid-look.ts");
  // The rule alone: a grid of row 0 and one of every row fill row 0; row 1 has room for one more.
  assertEquals(fitsRows([{ rows: [0] }, {}], [0], 2), false);
  assertEquals(fitsRows([{ rows: [0] }, {}], [1], 2), true);
  assertEquals(fitsRows([{ rows: [0] }, { rows: [1] }], undefined, 2), true);
  assertEquals(fitsRows([{ rows: [0] }, { rows: [0] }], undefined, 2), false);
  assertEquals(fitsRows([{}, {}], [1], 2), false);
  const w = world();
  const b = w.add(w.L.slice(0, 16 ** 3), grid([16, 16, 16], 2, [-15, -15, -15]), "B");
  const c = w.add(w.L.slice(0, 8 ** 3), grid([8, 8, 8], 4, [-14, -14, -14]), "C");
  const d = w.add(w.L.slice(0, 12 ** 3), grid([12, 12, 12], 2, [-11, -11, -11]), "D");
  const solid = new SolidLook(w.core, gpu.device);
  const missing: string[][] = [];
  solid.onMissing = (m) => missing.push(m.left);
  // A and B in row 0, C in every row, D in row 1: C would make row 0's third, so it is left out; D goes into row 1.
  const rowsOf = new Map<string, readonly number[] | undefined>([[w.seg.segmentation, [0]], [b.segmentation, [0]], [c.segmentation, undefined], [d.segmentation, [1]]]);
  await solid.update([w.seg, b, c, d].map((x) => ({ ...x, ...(rowsOf.get(x.segmentation) ? { rows: rowsOf.get(x.segmentation)! } : {}) })));
  const fs = solid.fields();
  assert(missing.some((l) => l.some((t) => /^C \(made on a third scan/.test(t))), JSON.stringify(missing));
  // Each row's 3D view is given at most two grids, and draws without an error from the card.
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  for (const row of [0, 1]) {
    const mine = fs.filter((f) => solid.segmentationsOf(f).some((s) => { const r = rowsOf.get(s); return !r || r.includes(row); }));
    assert(mine.length <= 2, `row ${row}: ${mine.length} grids`);
    const view = new ThreeDView(gpu, "rgba8unorm-srgb");
    gpu.device.pushErrorScope("validation");
    view.setFields(mine);
    view.draw(tex.createView(), W, H, [], { posR: 0, posA: 80, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 });
    await gpu.device.queue.onSubmittedWorkDone();
    const err = await gpu.device.popErrorScope();
    assertEquals(err?.message, undefined, `row ${row}`);
    view.close();
  }
  tex.destroy();
  // Two studies' segmentations on one grid, one each row: two fields, each its own study's.
  const twin = w.add(w.L, w.G, "A's twin");
  await solid.update([{ ...w.seg, rows: [0] }, { ...twin, rows: [1] }]);
  assertEquals(solid.fields().map((f) => solid.segmentationsOf(f)), [[w.seg.segmentation], [twin.segmentation]]);
  solid.close();
});

Deno.test("the solid look: updates asked at once run one after another and the latest wins; one waiting across a close stops before it merges (critic 2026-11-22, piece 3a, findings 2 and 3)", async () => {
  const w = world();
  const solid = new SolidLook(w.core, gpu.device);
  // Shown, then In 3D Off, asked without waiting: the second, run last, leaves nothing drawn.
  const first = solid.update([w.seg]);
  assert(w.core.setAppearance(w.display, { look3D: 1 }, "test").ok);
  const second = solid.update([w.seg]);
  await Promise.all([first, second]);
  assertEquals(solid.fields().length, 0);
  assertEquals(w.core.ledger().find((x) => x.id === w.seg.segmentation)?.users?.includes("the solid look"), false);
  // An update waiting for the labels when the segmentation is let go of makes nothing; the next one, asked by the close,
  // draws what is left (here: nothing, the list is empty).
  assert(w.core.setAppearance(w.display, { look3D: 3 }, "test").ok);
  const waiting = solid.update([w.seg]);
  solid.forget(w.seg.segmentation);
  assertEquals(await waiting, false);
  assertEquals(solid.fields().length, 0);
  await solid.update([]);
  assertEquals(solid.fields().length, 0);
  // Asked after closing: nothing.
  solid.close();
  assertEquals(await solid.update([w.seg]), false);
  assertEquals(solid.fields().length, 0);
});

Deno.test("the solid look's pick: the first structure drawn on the ray, unless a slice in 3D is nearer; a structure at its grid's face is found inside it; one too thin to draw is skipped (critic 2026-11-22, piece 3a pick, findings 1 to 4)", async () => {
  const w = world();
  const solid = new SolidLook(w.core, gpu.device);
  await solid.update([w.seg]);
  const front = { origin: [0, 80, 0] as [number, number, number], dir: [0, -1, 0] as [number, number, number] };
  // No slice: red, its front face at A 12, 68 mm along the ray; the segmentations drawn given for the probe.
  let hit = await pickSolid(solid, front);
  assert(hit && Math.abs(hit.ras[1] - 12) <= 0.5, JSON.stringify(hit));
  assertEquals(hit!.drawn, [w.seg.segmentation]);
  // A slice a millimeter in front of the face: the slice wins. A slice behind the face: red.
  assertEquals(await pickSolid(solid, front, 67), null);
  hit = await pickSolid(solid, front, 75);
  assert(hit && Math.abs(hit.ras[1] - 12) <= 0.5, JSON.stringify(hit));
  // See-through red is still drawn, so still named (the label ray, not the opacity: version 1's).
  assert(w.core.setAppearance(w.seg.display, { structureOpacity: [0.3, 1] }, "test").ok);
  await solid.update([w.seg]);
  hit = await pickSolid(solid, front);
  assert(hit && Math.abs(hit.ras[1] - 12) <= 0.5, JSON.stringify(hit));
  // A structure too thin to draw (as the field counts it; here set by hand) is skipped: the slab behind.
  const g = solid.groups()[0];
  const painted = new Uint32Array(256), drawn = new Uint32Array(256);
  painted[1] = 100; painted[2] = 100; drawn[2] = 100;
  (g.field as unknown as { solidDrawn: unknown }).solidDrawn = { painted, drawn };
  const behind = await solid.firstAlong(front.origin, front.dir, 0.25);
  assert(behind && behind.name === "green", JSON.stringify(behind));
  solid.close();
  // At the grid's face: a block filling the top four slices, seen from above, is found inside its grid, where the probe
  // reads its voxel.
  const top = new Uint8Array(32 ** 3);
  top.fill(1, 28 * 32 * 32);
  const t = w.add(top, w.G, "top");
  const solid2 = new SolidLook(w.core, gpu.device);
  await solid2.update([t]);
  for (const [r, a] of [[0, 0], [7.3, -11.9], [-15.2, 15.4]]) {
    const h = await pickSolid(solid2, { origin: [r, a, 80], dir: [0, 0, -1] });
    assert(h && voxelAt(w.G.ijkToRAS, w.G.dims, h.ras)?.[2] === 31, `at R ${r} A ${a}: ${JSON.stringify(h)}`);
  }
  solid2.close();
});

// (The tests of the 3D look drawn from an AI model's scores, versions 4 to 6 and 8, were taken out with the scores on
// 2026-11-28: Ron, "decision A"; version 2's SCORES-PLAN.md, "Taken out".)

Deno.test("the solid look: two passes' segmentations put onto their stack's grid are one field, a structure that spans both drawn whole (STACK-PLAN.md)", async () => {
  const w = world();
  // Two passes of the cube's grid, k up the body: the lower half (S -15.5 to -0.5) and the upper (S 0.5 to 15.5); the red
  // cube spans both. Their stack's grid runs down the body from S 15.5: the lower pass's slice kp is the stack's 31 - kp,
  // the upper's 15 - kp.
  const half = (k0: number) => w.L.slice(k0 * 32 * 32, (k0 + 16) * 32 * 32);
  const lower = w.add(half(0), grid([32, 32, 16], 1, [-15.5, -15.5, -15.5]), "lower");
  const upper = w.add(half(16), grid([32, 32, 16], 1, [-15.5, -15.5, 0.5]), "upper");
  const stack = { dims: [32, 32, 32] as V3, ijkToRAS: [1, 0, 0, -15.5, 0, 1, 0, -15.5, 0, 0, -1, 15.5, 0, 0, 0, 1] };
  const solid = new SolidLook(w.core, gpu.device);
  await solid.update([{ ...lower, onto: { stack: "s", ...stack, k0: 31, up: true, zlo: 16, zhi: 31 } }, { ...upper, onto: { stack: "s", ...stack, k0: 15, up: true, zlo: 0, zhi: 15 } }]);
  const fs = solid.fields();
  assertEquals(fs.map((f) => solid.segmentationsOf(f)), [[upper.segmentation, lower.segmentation]], "one field, one grid, merged from the upper pass down");
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  view.setFields(fs);
  const px = await picture(view, tex);
  // Red above and below the middle (the cube's two halves, from the two passes), at the cube's middle across.
  for (const y of [H / 2 - 5, H / 2 + 5]) assert(isRed(px(W / 2, y)), `y ${y}: ${px(W / 2, y)}`);
  view.close();
  tex.destroy();
  solid.close();
});

Deno.test("the solid look: where two passes overlap, the lower pass's structures lie over the upper's; with the lower one not drawn, the upper is drawn whole, not cut at the seam (code critic of 2026-12-11, finding 1)", async () => {
  const w = world();
  // The upper pass S -7.5 to 15.5 (24 slices: the cube's grid's k 8 to 31), the lower S -15.5 to 0.5 (17 slices: k 0 to
  // 16); they overlap from -7.5 to 0.5. Their stack runs down the body from S 15.5 (32 slices).
  const upper = w.add(w.L.slice(8 * 32 * 32), grid([32, 32, 24], 1, [-15.5, -15.5, -7.5]), "upper");
  const lowerLabels = w.L.slice(0, 17 * 32 * 32);
  const lower = w.add(lowerLabels, grid([32, 32, 17], 1, [-15.5, -15.5, -15.5]), "lower");
  const stack = { stack: "s", dims: [32, 32, 32] as V3, ijkToRAS: [1, 0, 0, -15.5, 0, 1, 0, -15.5, 0, 0, -1, 15.5, 0, 0, 0, 1] };
  const onUpper = { ...upper, onto: { ...stack, k0: 23, up: true, zlo: 0, zhi: 23 } };
  const onLower = { ...lower, onto: { ...stack, k0: 31, up: true, zlo: 15, zhi: 31 } };
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  // The lower pass alone: the cube's lower part only (S -7.5 to 0.5), nothing above the pass's top.
  // The upper alone (the lower not drawn): the whole cube, S -7.5 to 7.5, through the overlap.
  for (const [inputs, red] of [[[onLower, onUpper], [true, true]], [[onUpper], [true, true]], [[onLower], [false, true]]] as const) {
    const solid = new SolidLook(w.core, gpu.device);
    await solid.update([...inputs]);
    assertEquals(solid.fields().length, 1);
    const view = new ThreeDView(gpu, "rgba8unorm-srgb");
    view.setFields(solid.fields());
    const px = await picture(view, tex);
    // y above the middle is S above 0 (the upper part of the cube), below it S below 0.
    assertEquals([isRed(px(W / 2, H / 2 - 5)), isRed(px(W / 2, H / 2 + 5))], [...red], `${inputs.map((x) => w.core.nameOf(x.segmentation)).join(", ")}`);
    view.close();
    solid.close();
  }
  tex.destroy();
});
