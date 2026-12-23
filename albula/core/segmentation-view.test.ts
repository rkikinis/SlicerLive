// SEGMENTATIONS IN THE SLICE VIEWS (step 6 piece 2): a slice view draws every segmentation it is given over its scan,
// each through its own grid, the first with the drawing and each further one blended over it (version 1's overlay pass),
// fill at half the segmentation's opacity and outline at its whole (version 1's slice2DOpacities); a structure switched
// off is not drawn; the labels are on the card once, one byte a voxel, and let go with the segmentation. Read back from
// the graphics card (Deno's WebGPU) and compared with what each pixel's point should show.

import { initDevice } from "../steve/render/device.ts";
import { Core } from "./core.ts";
import { DISPLAY, SCAN, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData, standardRegistry } from "./kinds.ts";
import { SliceView, sliceOpacities, slicePalette } from "./slice-view.ts";
import { assert, assertEquals } from "./testing.testing.ts";

const gpu = await initDevice();
type V3 = [number, number, number];

/** A grid: size and ijkToRAS (axis-aligned, `mm` a voxel, `origin` the first voxel's center). */
const grid = (dims: V3, mm: number, origin: V3) => ({ dims, ijkToRAS: [mm, 0, 0, origin[0], 0, mm, 0, origin[1], 0, 0, mm, origin[2], 0, 0, 0, 1] });
/** The voxel of a grid at a point, or nothing outside it. */
const voxel = (g: ReturnType<typeof grid>, ras: number[]) => {
  const m = g.ijkToRAS, out: number[] = [];
  for (let a = 0; a < 3; a++) { const i = Math.round((ras[a] - m[a * 4 + 3]) / m[a * 5]); if (i < 0 || i >= g.dims[a]) return undefined; out.push(i); }
  return out as V3;
};

/** A dark scan; segmentation A on its grid (1 red: i 4-13, j 4-27; 2 green: i 18-27, j 4-13); segmentation B on a
 *  coarser grid of its own (2 mm), 1 blue where A has nothing (y from 2 mm on). */
function world() {
  const core = new Core(standardRegistry());
  const S = grid([32, 32, 8], 1, [-16, -16, -4]);
  const scan = core.add(SCAN.name, { voxels: new Int16Array(32 * 32 * 8), ...S }, "test", { dims: S.dims, ijkToRAS: S.ijkToRAS }, "dark scan");
  const disp = core.add(DISPLAY.name, { window: 100, level: 50 }, "test");
  assert(scan.ok && disp.ok);
  const A = new Uint8Array(32 * 32 * 8);
  for (let k = 0; k < 8; k++) for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
    const at = (k * 32 + j) * 32 + i;
    if (i >= 4 && i < 14 && j >= 4 && j < 28) A[at] = 1;
    if (i >= 18 && i < 28 && j >= 4 && j < 14) A[at] = 2;
  }
  const BG = grid([8, 8, 4], 2, [2, 2, -3]);
  const B = new Uint8Array(8 * 8 * 4);
  for (let k = 0; k < 4; k++) for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) B[(k * 8 + j) * 8 + i] = 1;
  const seg = (labels: Uint8Array, g: ReturnType<typeof grid>, structures: { value: number; name: string }[], colors: number[], name: string) => {
    const s = core.add(SEGMENTATION.name, { voxels: labels, layers: [labels], ...g, scan: scan.ok ? scan.id : "", structures } satisfies SegmentationData, "test", {}, name);
    const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors, structureVisible: structures.map(() => 1), structureOpacity: structures.map(() => 1) } satisfies SegmentationDisplayData, "test");
    assert(s.ok && d.ok);
    return { segmentation: s.id, display: d.id, holds: [s.hold, d.hold] };
  };
  const a = seg(A, S, [{ value: 1, name: "red" }, { value: 2, name: "green" }], [1, 0, 0, 0, 1, 0], "A");
  const b = seg(B, BG, [{ value: 1, name: "blue" }], [0, 0, 1], "B");
  return { core, scan: scan.ok ? scan.id : "", display: disp.ok ? disp.id : "", a, b, S, BG, A, B };
}

/** What each region shows, read back: for every pixel whose point is two voxels or more inside one region of one grid
 *  (so no outline), its red, green and blue by the region it is in. */
async function regions(view: SliceView, w: ReturnType<typeof world>) {
  const W = 128, H = 128;
  const px = await view.renderToRGBA(W, H);
  const out = new Map<string, number[][]>();
  const inside = (labels: Uint8Array, g: ReturnType<typeof grid>, ras: number[], want: number) => {
    for (const dx of [-2, 0, 2]) for (const dy of [-2, 0, 2]) {
      const v = voxel(g, [ras[0] + dx * g.ijkToRAS[0], ras[1] + dy * g.ijkToRAS[5], ras[2]]);
      if (!v || labels[(v[2] * g.dims[1] + v[1]) * g.dims[0] + v[0]] !== want) return false;
    }
    return true;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ras = view.viewToRas((x + 0.5) / W, (y + 0.5) / H);
    const key = inside(w.A, w.S, ras, 1) ? "A red" : inside(w.A, w.S, ras, 2) ? "A green" : inside(w.B, w.BG, ras, 1) ? "B blue"
      : inside(w.A, w.S, ras, 0) && !voxel(w.BG, ras) ? "nothing" : undefined;
    if (!key) continue;
    const at = (y * W + x) * 4;
    out.set(key, [...out.get(key) ?? [], [px[at], px[at + 1], px[at + 2]]]);
  }
  const mean = (k: string) => { const r = out.get(k) ?? []; return r.length ? [0, 1, 2].map((c) => Math.round(r.reduce((n, p) => n + p[c], 0) / r.length)) : undefined; };
  return { mean, count: (k: string) => out.get(k)?.length ?? 0, px };
}

const near = (got: number[] | undefined, want: number[], what: string) => {
  assert(got, `${what}: no pixel there`);
  assert(got.every((v, i) => Math.abs(v - want[i]) <= 3), `${what}: ${got} where ${want} was expected`);
};

Deno.test("segmentations in a slice view: each through its own grid, the first with the drawing and the next blended over it, fill at half, outline at the whole; a structure or a segmentation switched off is not drawn", async () => {
  const w = world();
  const view = (await SliceView.open(w.core, gpu, w.scan, w.display, "view R"))!;
  view.setPlane("axial", 0.5);
  // None yet: the scan alone, dark.
  let r = await regions(view, w);
  near(r.mean("A red"), [0, 0, 0], "no segmentation");
  assert(await view.setSegmentations([w.a, w.b]));
  r = await regions(view, w);
  assert(r.count("A red") > 200 && r.count("A green") > 100 && r.count("B blue") > 50, `too few pixels: ${["A red", "A green", "B blue"].map((k) => r.count(k))}`);
  // Half the color over black (version 1: fill 0.5), the second segmentation as the first.
  near(r.mean("A red"), [128, 0, 0], "A's first structure");
  near(r.mean("A green"), [0, 128, 0], "A's second structure");
  near(r.mean("B blue"), [0, 0, 128], "B, on its own grid, in the pass over the first");
  near(r.mean("nothing"), [0, 0, 0], "outside every structure");
  // The outline: pixels at the full color, along the edges.
  let full = 0;
  for (let i = 0; i < r.px.length; i += 4) if (r.px[i] > 240 && r.px[i + 1] < 20) full++;
  assert(full > 50, `only ${full} pixels of the red outline`);
  // A structure switched off through the core: not drawn; its neighbor still is.
  assert(w.core.setAppearance(w.a.display, { structureVisible: [1, 0] }, "test").ok);
  view.refreshSegmentations();
  r = await regions(view, w);
  near(r.mean("A green"), [0, 0, 0], "a structure switched off");
  near(r.mean("A red"), [128, 0, 0], "its neighbor");
  // The segmentation's opacity halves its fill (and its outline).
  assert(w.core.setAppearance(w.b.display, { opacity: 0.5 }, "test").ok);
  view.refreshSegmentations();
  r = await regions(view, w);
  near(r.mean("B blue"), [0, 0, 64], "B at half its opacity");
  // A segmentation not shown in the slices: not drawn.
  assert(w.core.setAppearance(w.a.display, { visible: 0 }, "test").ok);
  view.refreshSegmentations();
  r = await regions(view, w);
  near(r.mean("A red"), [0, 0, 0], "a segmentation switched off");
  near(r.mean("B blue"), [0, 0, 64], "the other, still drawn (now the first)");
  view.close();
});

Deno.test("segmentations in a slice view: the labels on the card once, one byte a voxel, shared by the views; let go with the segmentation, never kept as a spare; a view lets go of one being closed", async () => {
  const w = world();
  const row = (id: string) => w.core.ledger().find((x) => x.id === id);
  const one = (await SliceView.open(w.core, gpu, w.scan, w.display, "view R"))!;
  const two = (await SliceView.open(w.core, gpu, w.scan, w.display, "view Y"))!;
  assert(await one.setSegmentations([w.a, w.b]) && await two.setSegmentations([w.a]));
  assertEquals(row(w.a.segmentation)!.bytes.card, 32 * 32 * 8);
  assertEquals(row(w.b.segmentation)!.bytes.card, 8 * 8 * 4);
  assertEquals(row(w.a.segmentation)!.users, ["segmentations of view R", "segmentations of view Y", "test"]);
  // Another list: B dropped from the first view; the order given is the order kept.
  assert(await one.setSegmentations([w.b, w.a]));
  assertEquals(one.segmentations().map((s) => s.segmentation), [w.b.segmentation, w.a.segmentation]);
  assert(await one.setSegmentations([w.a]));
  assertEquals(row(w.b.segmentation)!.users, ["test"]);
  // One being closed: the views let go at once; when its last hold goes, its labels go, and no spare is kept.
  one.forgetSegmentation(w.a.segmentation);
  two.forgetSegmentation(w.a.segmentation);
  for (const h of w.a.holds) w.core.release(h);
  assert(!row(w.a.segmentation), "the segmentation was kept");
  assert(!w.core.ledger().some((x) => x.kind === "spare" && /r8uint/.test(x.name)), "its labels were kept as a spare");
  // A closed view lets go of what it drew.
  two.close();
  one.close();
  assertEquals(row(w.b.segmentation)!.users, ["test"]);
});

Deno.test("segmentations in a slice view: version 1's palette and 2D opacities", () => {
  const g = { voxels: new Uint8Array(1), layers: [], dims: [1, 1, 1], ijkToRAS: [], scan: "s", structures: [{ value: 3, name: "x" }, { value: 7, name: "y" }] } as unknown as SegmentationData;
  const d: SegmentationDisplayData = { visible: 1, visible3D: 1, opacity: 0.8, colors: [1, 0.5, 0, 0, 0, 1], structureVisible: [1, 0], structureOpacity: [1, 1] };
  const p = slicePalette(g, d);
  assertEquals([...p.subarray(256 * 4 + 3 * 4, 256 * 4 + 3 * 4 + 4)], [255, 128, 0, 255]);
  assertEquals([...p.subarray(256 * 4 + 7 * 4, 256 * 4 + 7 * 4 + 4)], [0, 0, 0, 0], "a structure switched off is transparent");
  assertEquals([...p.subarray(0, 4)], [0, 0, 0, 0], "nothing at 0");
  assertEquals(sliceOpacities(d), { fill: 0.4, outline: 0.8 });
  // A folded group's one color over the structure's own (step 6 piece 4; version 1's mergedColours), a hidden one staying hidden.
  const folded = slicePalette(g, { ...d, structureVisible: [1, 1], foldColors: [0, 1, 0, -1, -1, -1] });
  assertEquals([...folded.subarray(256 * 4 + 3 * 4, 256 * 4 + 3 * 4 + 4)], [0, 255, 0, 255]);
  assertEquals([...folded.subarray(256 * 4 + 7 * 4, 256 * 4 + 7 * 4 + 4)], [0, 0, 255, 255]);
  assertEquals([...slicePalette(g, { ...d, foldColors: [-1, -1, -1, 0, 1, 0] }).subarray(256 * 4 + 7 * 4, 256 * 4 + 7 * 4 + 4)], [0, 0, 0, 0]);
  assertEquals(sliceOpacities({ ...d, visible: 0 }), { fill: 0, outline: 0 });
});

Deno.test("segmentations in a slice view: two in one pass read alike over a gray image, and a third, in a pass of its own, over black (version 1's pairs; critic 2026-11-21, piece 2, finding 3)", async () => {
  const w = world();
  // A mid-gray scan underneath: the second segmentation's fill must mix as the first's.
  assert(w.core.setAppearance(w.display, { window: 100, level: 0 }, "test").ok);
  const view = (await SliceView.open(w.core, gpu, w.scan, w.display, "view R"))!;
  view.setPlane("axial", 0.5);
  assert(await view.setSegmentations([w.a, w.b]));
  let r = await regions(view, w);
  const gray = r.mean("nothing")!;
  assert(gray[0] > 100 && gray[0] < 160, `the scan is not mid-gray: ${gray}`);
  const g = gray[0];
  near(r.mean("A red"), [Math.round(g / 2 + 127.5), Math.round(g / 2), Math.round(g / 2)], "the first, over gray");
  near(r.mean("B blue"), [Math.round(g / 2), Math.round(g / 2), Math.round(g / 2 + 127.5)], "the second, in the same pass, over gray");
  // Three: A and B in the first pass, a copy of A's labels as a third, in a pass of its own (over black, as version 1).
  assert(w.core.setAppearance(w.display, { window: 100, level: 50 }, "test").ok);
  view.refresh();
  const c = w.core.add(SEGMENTATION.name, { voxels: w.A.slice(), layers: [w.A.slice()], ...w.S, scan: w.scan, structures: [{ value: 1, name: "red" }, { value: 2, name: "green" }] } satisfies SegmentationData, "test", {}, "C");
  const cd = w.core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [0, 0, 1, 0, 0, 1], structureVisible: [1, 1], structureOpacity: [1, 1] } satisfies SegmentationDisplayData, "test");
  assert(c.ok && cd.ok);
  assert(await view.setSegmentations([w.b, w.a, { segmentation: c.id, display: cd.id }]));
  r = await regions(view, w);
  // A red, then C's blue at half over it: in sRGB, red 64, blue 128 (version 1's pass formula over the first pair).
  const red = r.mean("A red")!;
  assert(red[2] > 100 && red[0] > 30 && red[0] < 100, `the third over the first pair: ${red}`);
  near(r.mean("B blue"), [0, 0, 128], "B, alone where C has nothing");
  view.close();
});

Deno.test("segmentations in a slice view: label maps deeper than the card allows keep the first and say so, and the view still draws (critic 2026-11-21, piece 2, finding 1)", async () => {
  const core = new Core(standardRegistry());
  const limit = gpu.device.limits.maxTextureDimension3D;
  const nz = Math.floor(limit / 2) + 76; // two maps would be deeper than the card allows
  const G = grid([4, 4, nz], 1, [-2, -2, -nz / 2]);
  const scan = core.add(SCAN.name, { voxels: new Int16Array(16 * nz).fill(100), ...G }, "test", { dims: G.dims, ijkToRAS: G.ijkToRAS }, "deep scan");
  const disp = core.add(DISPLAY.name, { window: 100, level: 50 }, "test");
  assert(scan.ok && disp.ok);
  const one = new Uint8Array(16 * nz).fill(1), two = new Uint8Array(16 * nz);
  const s = core.add(SEGMENTATION.name, { voxels: one, layers: [one, two], ...G, scan: scan.id, structures: [{ value: 1, name: "x" }] } satisfies SegmentationData, "test", {}, "deep");
  const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: [1, 0, 0], structureVisible: [1], structureOpacity: [1] } satisfies SegmentationDisplayData, "test");
  assert(s.ok && d.ok);
  const view = (await SliceView.open(core, gpu, scan.id, disp.id, "view R"))!;
  assert(await view.setSegmentations([{ segmentation: s.id, display: d.id }]));
  assertEquals(view.cutShort(), [s.id]);
  assertEquals(core.ledger().find((x) => x.id === s.id)!.bytes.card, 16 * nz);
  view.setPlane("axial", 0.5);
  const px = await view.renderToRGBA(32, 32);
  const mid = (16 * 32 + 16) * 4;
  assert(px[mid] > 200, `the view is not drawn: ${[...px.subarray(mid, mid + 4)]}`);
  view.close();
});
