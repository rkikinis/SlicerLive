// A DICOM SEG ON ITS SCAN'S VOXELS, OR REFUSED IN WORDS (dicom-seg-read.ts offScanVoxels; SEGMENTATION-OWN-GRID-PLAN.md
// piece 2; its critic, qa/2026-12-13-own-grid-plan-critic.md, finding 1, whose two cases are built here as its script built
// them). Before, a SEG on a grid of its own was put voxel by voxel on the nearest of the scan's: a finer one folded under
// an untrue note that its slices overlap, a coarser one came back with holes and no note. Now both are refused, saying
// why; a SEG on the same voxels, flipped or with its rows and columns swapped, is read as before, voxel for voxel.

import { assert, assertEquals, assertMatch, assertRejects } from "jsr:@std/assert";
import { decodeSegmentation, NotOnScanVoxels } from "./dicom-seg-read.ts";
import { readDicomSeg } from "./read-dicom-seg.ts";
import { segmentationToDicomSeg } from "./dicom-seg.ts";

// A small scan of the test helper (version 1's, as the writer's tests use it), loaded while running.
// deno-lint-ignore no-explicit-any
const v1 = (p: string): Promise<any> => import(new URL(`../../../logic/${p}`, import.meta.url).href);
const { makeCtSeries } = await v1("test-dicom.ts");
(await v1("readers/dicom-series.ts")).setDcmjs((await v1("dcmjs.ts")).default);

type Grid = { dims: [number, number, number]; ijkToRAS: number[] };
const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const count = (lab: ArrayLike<number>) => { const h: Record<number, number> = {}; for (let i = 0; i < lab.length; i++) if (lab[i]) h[lab[i]] = (h[lab[i]] ?? 0) + 1; return h; };

/** A SEG written on a scan of `dims` (spacing `sp` within a slice, `dz` between slices), its labels from `fill`. */
async function segOn(dims: [number, number, number], sp: number, dz: number, fill: (i: number, j: number, k: number) => number) {
  const [nx, ny, nz] = dims;
  const series = await makeCtSeries(nx, ny, nz, { spacing: sp, sliceThickness: dz });
  const lab = new Uint8Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) lab[k * nx * ny + j * nx + i] = fill(i, j, k);
  const out = await segmentationToDicomSeg(lab, dims, [{ labelValue: 1, name: "one" }, { labelValue: 2, name: "two" }], series.instances);
  return { lab, bytes: out.bytes as Uint8Array, grid: { dims, ijkToRAS: series.ijkToRAS } as Grid };
}

Deno.test("io: a DICOM SEG on a grid of its own is refused in words, both ways (the critic's cases A and B); the slices-overlap note is gone with the folding", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula seg grid " });
  try {
    // A. Finer (1 x 1 x 1 mm, 16 x 16 x 20) read onto a coarser scan (2 x 2 x 2.5 mm, 8 x 8 x 8), the same outer edges. Before:
    // a one-slice structure took a whole coarse slice, "its file's slices overlap (16 voxels)".
    const a = await segOn([16, 16, 20], 1, 1, (i, j, k) => k === 9 && i >= 4 && i < 12 && j >= 4 && j < 12 ? 2 : k >= 4 && k < 16 && i >= 4 && i < 12 && j >= 4 && j < 12 ? 1 : 0);
    await Deno.writeFile(`${tmp}/a.dcm`, a.bytes);
    const coarse: Grid = { dims: [8, 8, 8], ijkToRAS: [-2, 0, 0, -0.5, 0, -2, 0, -0.5, 0, 0, 2.5, 0.75, 0, 0, 0, 1] };
    const ra = await readDicomSeg(`${tmp}/a.dcm`, coarse);
    assertEquals(ra, { ok: false, why: "It does not lie on the scan's voxels (its voxels are 1 × 1 × 1 mm, the scan's 2 × 2 × 2.5 mm): Albula does not move a segmentation's voxels, so it was not opened." });
    // B. Coarser (2 x 2 x 2.5 mm, 8 x 8 x 8) read onto a finer scan (1 x 1 x 1 mm). Before: 64 voxels where about 640 belong,
    // no note.
    const b = await segOn([8, 8, 8], 2, 2.5, (i, j, k) => i >= 2 && i < 6 && j >= 2 && j < 6 && k >= 2 && k < 6 ? 1 : 0);
    await Deno.writeFile(`${tmp}/b.dcm`, b.bytes);
    const fine: Grid = { dims: [16, 16, 20], ijkToRAS: [-1, 0, 0, 0.5, 0, -1, 0, 0.5, 0, 0, 1, -0.75, 0, 0, 0, 1] };
    const rb = await readDicomSeg(`${tmp}/b.dcm`, fine);
    assertEquals(rb, { ok: false, why: "It does not lie on the scan's voxels (its voxels are 2 × 2 × 2.5 mm, the scan's 1 × 1 × 1 mm): Albula does not move a segmentation's voxels, so it was not opened." });
    // Each on its own scan: read whole, every voxel where it was written, and no note.
    for (const [f, s] of [["a.dcm", a], ["b.dcm", b]] as const) {
      const r = await readDicomSeg(`${tmp}/${f}`, s.grid);
      assert(r.ok, JSON.stringify(r));
      assertEquals(r.layers.length, 1);
      assertEquals(count(r.layers[0]), count(s.lab));
      assertEquals(r.layers[0], s.lab);
      assertEquals(r.notes, []);
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("io: a DICOM SEG on the same voxels is read voxel for voxel when the scan's grid is flipped, has its rows and columns swapped, or is cut short; slices finer than the scan's, or a grid shifted by half a voxel, are refused saying so", async () => {
  // 8 x 6 x 5, 2 mm within a slice, 2.5 mm between: a pattern no flip or swap leaves the same.
  const [nx, ny, nz] = [8, 6, 5];
  const s = await segOn([nx, ny, nz], 2, 2.5, (i, j, k) => (i + 2 * j + 3 * k) % 7 === 0 ? 1 : (i * j + k) % 5 === 1 ? 2 : 0);
  const read = (g: Grid) => decodeSegmentation(ab(s.bytes), g, undefined, { layered: true });
  const M = s.grid.ijkToRAS;
  const at = (i: number, j: number, k: number) => s.lab[k * nx * ny + j * nx + i];
  // The scan's own grid.
  assertEquals((await read(s.grid)).lab, s.lab);
  // Flipped along i: the same voxels counted from the other end.
  const flipI: Grid = { dims: [nx, ny, nz], ijkToRAS: [-M[0], M[1], M[2], M[3] + M[0] * (nx - 1), M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], 0, 0, 0, 1] };
  const fi = (await read(flipI)).lab;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) assertEquals(fi[k * nx * ny + j * nx + i], at(nx - 1 - i, j, k));
  // Flipped along k (the slices counted from the top).
  const flipK: Grid = { dims: [nx, ny, nz], ijkToRAS: [M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], -M[10], M[11] + M[10] * (nz - 1), 0, 0, 0, 1] };
  const fk = (await read(flipK)).lab;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) assertEquals(fk[k * nx * ny + j * nx + i], at(i, j, nz - 1 - k));
  // Rows and columns swapped: i of the grid is j of the file.
  const swap: Grid = { dims: [ny, nx, nz], ijkToRAS: [M[1], M[0], M[2], M[3], M[5], M[4], M[6], M[7], M[9], M[8], M[10], M[11], 0, 0, 0, 1] };
  const sw = (await read(swap)).lab;
  for (let k = 0; k < nz; k++) for (let j = 0; j < nx; j++) for (let i = 0; i < ny; i++) assertEquals(sw[k * nx * ny + j * ny + i], at(j, i, k));
  // A scan one slice shorter: still its voxels; the slice beyond is said, as before, not refused.
  const short = await read({ dims: [nx, ny, nz - 1], ijkToRAS: M });
  assert(short.framesOutside > 0);
  // Shifted by half a voxel between slices: refused.
  const half: Grid = { dims: [nx, ny, nz], ijkToRAS: [...M.slice(0, 11), M[11] + M[10] / 2, 0, 0, 0, 1] };
  await assertRejects(() => read(half), NotOnScanVoxels, "(it lies between the scan's slices, shifted by part of a slice)");
  // The scan's slices twice as far apart as the file's (the same spacing within a slice): refused, saying both.
  const thick: Grid = { dims: [nx, ny, 3], ijkToRAS: [...M.slice(0, 10), M[10] * 2, M[11], 0, 0, 0, 1] };
  const e = await assertRejects(() => read(thick), NotOnScanVoxels);
  assertMatch(e.message, /\(its slices are 2\.5 mm apart, the scan's 5 mm\)/);
  // Turned 10 degrees within the slice: refused as turned.
  const c = Math.cos(Math.PI / 18), sn = Math.sin(Math.PI / 18);
  const turned: Grid = { dims: [nx, ny, nz], ijkToRAS: [M[0] * c, -M[5] * sn, 0, M[3], M[0] * sn, M[5] * c, 0, M[7], 0, 0, M[10], M[11], 0, 0, 0, 1] };
  await assertRejects(() => read(turned), NotOnScanVoxels, "(its slices are turned against the scan's)");
});

// A GANTRY-TILTED OR UNEVENLY SPACED SCAN (the critic of 2026-12-13, comma and SEG reader, finding 1). The working copy
// straightens such a scan (logic/readers/dicom-series.ts reconstructSeries: one file's image a slice, the slices stepped along
// the normal); Albula's writer gives each frame its image's own position. Read against the straightened grid alone, every
// frame lay a little further off it each slice: refused as "between the scan's voxels" (untrue), and where the shift was a
// whole voxel a slice, accepted and placed sheared. Now: refused saying what is wrong when the reading is not told where the
// files put the slices; read where it was drawn, voxel for voxel, when it is (`slices`, as the Databases module gives them).
const { parseInstances, reconstructSeries } = await v1("readers/dicom-series.ts");
const { dicomIO: v1DicomIO } = await v1("dicom-io.ts");

/** A CT of `dims`, `sp` mm within a slice, whose slice k's first pixel the test places (LPS); the copy's straightened grid,
 *  and the files' own positions in the copy's slice order. */
async function scanWithSlices(dims: [number, number, number], sp: number, dz: number, place: (k: number) => number[]) {
  const [nx, ny, nz] = dims;
  const dcm = await v1DicomIO();
  const made = await makeCtSeries(nx, ny, nz, { spacing: sp, sliceThickness: dz });
  const instances: ArrayBuffer[] = made.instances.map((b: ArrayBuffer, k: number) => {
    const f = dcm.readFile(b);
    const ds = dcm.naturalize(f.dict) as Record<string, unknown>;
    ds._meta = dcm.naturalize(f.meta);
    ds.ImagePositionPatient = place(k);
    return dcm.toFile(ds).write();
  });
  const vol = reconstructSeries(await parseInstances(instances));
  return { instances, grid: { dims: vol.dims, ijkToRAS: vol.ijkToRAS } as Grid, slices: Array.from({ length: nz }, (_, k) => place(k)) };
}

Deno.test("io: a segmentation saved on a gantry-tilted or unevenly spaced CT opens where it was drawn when the reading is told where the files put the slices, and is refused in true words when not (critic 2026-12-13, finding 1)", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula seg tilt " });
  try {
    const dims: [number, number, number] = [8, 6, 6];
    const tan15 = Math.tan(15 * Math.PI / 180);
    const cases: [string, (k: number) => number[], RegExp][] = [
      // The critic's probe: a 15 degree tilt on a 0.5 x 0.5 x 2.5 mm CT (0.67 mm, 1.34 voxels, sideways a slice).
      ["15 degrees", (k) => [0, k * 2.5 * tan15, k * 2.5], /\(its slices are shifted sideways against the scan's, more from one slice to the next \(as with a gantry tilt\)\)/],
      // Exactly one voxel sideways a slice: before, accepted and placed sheared, one voxel further each slice, without a word.
      ["one voxel a slice", (k) => [0, k * 0.5, k * 2.5], /\(its slices are shifted sideways against the scan's, more from one slice to the next \(as with a gantry tilt\)\)/],
      // One slice 0.1 mm off its place (the copy keeps the first-to-last spacing).
      ["one slice 0.1 mm off", (k) => [0, 0, k * 2.5 + (k === 3 ? 0.1 : 0)], /\(its slices are spaced unevenly against the scan's\)/],
    ];
    for (const [name, place, words] of cases) {
      const s = await scanWithSlices(dims, 0.5, 2.5, place);
      const [nx, ny, nz] = dims;
      const lab = new Uint8Array(nx * ny * nz);
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) lab[k * nx * ny + j * nx + i] = (i + j + k) % 3 === 0 ? 1 : i === 2 && j === k % ny ? 2 : 0;
      const out = await segmentationToDicomSeg(lab, dims, [{ labelValue: 1, name: "one" }, { labelValue: 2, name: "two" }], s.instances);
      await Deno.writeFile(`${tmp}/seg.dcm`, out.bytes as Uint8Array);
      // Not told where the slices lie: refused, saying what is wrong (never placed sheared).
      const no = await readDicomSeg(`${tmp}/seg.dcm`, s.grid);
      assert(!no.ok, `${name}: read without the slices`);
      assertMatch(no.why, words, name);
      // Told: every voxel where it was drawn, no note.
      const r = await readDicomSeg(`${tmp}/seg.dcm`, { ...s.grid, slices: s.slices });
      assert(r.ok, `${name}: ${JSON.stringify(r)}`);
      assertEquals(r.layers.length, 1, name);
      assertEquals(r.layers[0], lab, name);
      assertEquals(r.notes, [], name);
    }
    // A straight scan told its slices (where the grid says) reads as before, and a file drawn on the tilted scan read onto a
    // straight one with that scan's own slices is refused.
    const straight = await scanWithSlices(dims, 0.5, 2.5, (k) => [0, 0, k * 2.5]);
    const tilted = await scanWithSlices(dims, 0.5, 2.5, (k) => [0, k * 0.5, k * 2.5]);
    const lab = new Uint8Array(dims[0] * dims[1] * dims[2]).map((_, p) => p % 4 === 0 ? 1 : 0);
    const onStraight = await segmentationToDicomSeg(lab, dims, [{ labelValue: 1, name: "one" }], straight.instances);
    await Deno.writeFile(`${tmp}/straight.dcm`, onStraight.bytes as Uint8Array);
    const rs = await readDicomSeg(`${tmp}/straight.dcm`, { ...straight.grid, slices: straight.slices });
    assert(rs.ok);
    assertEquals(rs.layers[0], lab);
    const onTilted = await segmentationToDicomSeg(lab, dims, [{ labelValue: 1, name: "one" }], tilted.instances);
    await Deno.writeFile(`${tmp}/tilted.dcm`, onTilted.bytes as Uint8Array);
    const rt = await readDicomSeg(`${tmp}/tilted.dcm`, { ...straight.grid, slices: straight.slices });
    assert(!rt.ok);
    assertMatch(rt.why, /shifted sideways/);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("io: frames one slice of the scan apart decide over the slice distance the file states; a file holding frames two slices apart is still judged by what it states (critic 2026-12-13, finding 5)", async () => {
  const { offScanVoxels } = await import("./dicom-seg-read.ts");
  const M = [-0.5, 0, 0, 0, 0, -0.5, 0, 0, 0, 0, 2.5, 0, 0, 0, 0, 1];
  const every = Array.from({ length: 6 }, (_, k) => [0, 0, k]);
  // The critic's probe: frames on every slice of a 2.5 mm scan, the tag saying 3 mm. Before: refused, "3 mm apart".
  assertEquals(offScanVoxels([1, 0, 0], [0, 1, 0], 8, 6, every, M, [0.5, 0.5], 3), undefined);
  // Frames only on slices 0, 2 and 4 (a structure present there only, or a file whose slices are twice the scan's): the
  // frames cannot tell, so what the file states decides, both ways.
  const sparse = [[0, 0, 0], [0, 0, 2], [0, 0, 4]];
  assertEquals(offScanVoxels([1, 0, 0], [0, 1, 0], 8, 6, sparse, M, [0.5, 0.5], 2.5), undefined);
  assertEquals(offScanVoxels([1, 0, 0], [0, 1, 0], 8, 6, sparse, M, [0.5, 0.5], 5), "its slices are 5 mm apart, the scan's 2.5 mm");
});

Deno.test("io: a DICOM SEG giving its orientation for each frame only is read with it, not as axial (critic 2026-12-13, finding 5)", async () => {
  // An oblique scan (turned 30 degrees about its slice axis); the writer shares the orientation, the test moves it into
  // every frame, as DICOM allows.
  const s = await segOn([8, 6, 5], 2, 2.5, (i, j, k) => (i + j + k) % 3 === 0 ? 1 : 0);
  const dcm = await v1DicomIO();
  const f = dcm.readFile(ab(s.bytes));
  const ds = dcm.naturalize(f.dict) as Record<string, unknown>;
  ds._meta = dcm.naturalize(f.meta);
  const sh = ds.SharedFunctionalGroupsSequence as Record<string, unknown> | Record<string, unknown>[];
  const shared = Array.isArray(sh) ? sh[0] : sh;
  const orient = shared.PlaneOrientationSequence;
  delete shared.PlaneOrientationSequence;
  const per = ds.PerFrameFunctionalGroupsSequence as Record<string, unknown>[] | Record<string, unknown>;
  for (const fg of Array.isArray(per) ? per : [per]) fg.PlaneOrientationSequence = orient;
  const moved = dcm.toFile(ds).write() as ArrayBuffer;
  // On its own (axial) scan, as before.
  assertEquals((await decodeSegmentation(moved, s.grid)).lab, s.lab);
  // Its frames said to lie in a sagittal plane, per frame only: refused on the axial scan, with the sizes it then has (before,
  // read as axial whatever it said, and accepted).
  const turned = { ...ds, PerFrameFunctionalGroupsSequence: (Array.isArray(per) ? per : [per]).map((fg) => ({ ...fg, PlaneOrientationSequence: { ImageOrientationPatient: [0, 1, 0, 0, 0, -1] } })) };
  await assertRejects(() => decodeSegmentation(dcm.toFile(turned).write() as ArrayBuffer, s.grid), NotOnScanVoxels, "(its voxels are 2 × 2 × 2.5 mm, the scan's 2 × 2.5 × 2 mm)");
});

// "N OF ITS SLICES LIE OUTSIDE ITS SCAN" ONLY FOR SLICES THAT DO (the critic of 2026-12-13, morning fixes, finding 4). The
// general path (a file read onto a flipped grid, or one with its rows and columns swapped) counted every frame it placed
// no voxel from as outside, so an empty frame inside the scan, which other programs write, was said as a slice not shown
// (35 working copies in SlicerAlbulaMain said so of files whose frames all lay inside). And a binary file has a frame per
// segment and slice: a slice outside is said once, not once a segment.
Deno.test("io: a DICOM SEG's empty frame inside its scan is not said to lie outside it on any path; a slice truly outside is said once, whatever number of segments it holds", async () => {
  const { dicomIO } = await import("./dicom-io.ts");
  const dcm = dicomIO();
  const [nx, ny, nz] = [8, 6, 5];
  const series = await makeCtSeries(nx, ny, nz, { spacing: 2, sliceThickness: 2.5 });
  // Two structures on slices 1 to 3, binary form: frames only where each lies.
  const lab = new Uint8Array(nx * ny * nz);
  for (let k = 1; k <= 3; k++) for (let j = 1; j < 5; j++) for (let i = 1; i < 7; i++) lab[k * nx * ny + j * nx + i] = i < 4 ? 1 : 2;
  const out = await segmentationToDicomSeg(lab, [nx, ny, nz], [{ labelValue: 1, name: "one" }, { labelValue: 2, name: "two" }], series.instances, { form: "binary" });
  // Its first frame emptied, as a file another program wrote can hold (48 bits a frame: 6 whole bytes).
  const f = dcm.readFile(ab(out.bytes as Uint8Array));
  const px = new Uint8Array((f.dict["7FE00010"].Value as ArrayBuffer[])[0]);
  px.fill(0, 0, (nx * ny) / 8);
  const bytes = dcm.toFile({ ...dcm.naturalize(f.dict), _meta: dcm.naturalize(f.meta) }).write();
  const M = series.ijkToRAS as number[];
  const flipI: Grid = { dims: [nx, ny, nz], ijkToRAS: [-M[0], M[1], M[2], M[3] + M[0] * (nx - 1), M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], 0, 0, 0, 1] };
  const swap: Grid = { dims: [ny, nx, nz], ijkToRAS: [M[1], M[0], M[2], M[3], M[5], M[4], M[6], M[7], M[9], M[8], M[10], M[11], 0, 0, 0, 1] };
  for (const g of [{ dims: [nx, ny, nz], ijkToRAS: M } as Grid, flipI, swap]) {
    const r = await decodeSegmentation(bytes, g, undefined, { layered: true });
    assertEquals(r.framesOutside, 0, `grid ${JSON.stringify(g.ijkToRAS)}`);
  }
  // Cut to slices 0 to 1 (flipped, so the general path reads it): slices 2 and 3 lie outside, each holding both structures'
  // frames: two slices, not four frames.
  const flipShort: Grid = { dims: [nx, ny, 2], ijkToRAS: flipI.ijkToRAS };
  assertEquals((await decodeSegmentation(bytes, flipShort, undefined, { layered: true })).framesOutside, 2);
  assertEquals((await decodeSegmentation(bytes, { dims: [nx, ny, 2], ijkToRAS: M }, undefined, { layered: true })).framesOutside, 2);
});

// A FRAME THAT CROSSES THE SCAN'S SLICES KEEPS ITS VOXELS INSIDE (the critic of the afternoon fixes, 2026-12-13, finding 2,
// built as its reproduction was). Axial frames read onto a grid of the same voxels whose third axis is the scan's rows
// (columns i, k, j): each frame then spans the grid's slices. Reader 3 judged such a frame by its middle, so a grid cut to
// 3 of the scan's 6 rows lost every voxel (90 of 90 in the critic's file, "1 slice outside") and one cut to rows 4 and 5
// lost 60. A frame is outside only when all of it lies past the scan, and then each of the file's slices is said once.
Deno.test("io: a DICOM SEG whose frames cross the scan's slices keeps every voxel that lies inside, when the scan is cut short; only frames lying wholly past it are said to lie outside, once a slice", async () => {
  const [nx, ny, nz] = [8, 6, 5];
  const series = await makeCtSeries(nx, ny, nz, { spacing: 2, sliceThickness: 2 });
  // Two structures on slices 1 to 3, every row: binary form, frames only where each lies.
  const lab = new Uint8Array(nx * ny * nz);
  for (let k = 1; k <= 3; k++) for (let j = 0; j < ny; j++) for (let i = 1; i < 7; i++) lab[k * nx * ny + j * nx + i] = i < 4 ? 1 : 2;
  const out = await segmentationToDicomSeg(lab, [nx, ny, nz], [{ labelValue: 1, name: "one" }, { labelValue: 2, name: "two" }], series.instances, { form: "binary" });
  const bytes = ab(out.bytes as Uint8Array);
  const M = series.ijkToRAS as number[];
  // Rows r0 to r0 + n - 1 of the scan as the grid's third axis; the grid's second axis is the scan's slices.
  const rows = (r0: number, n: number): Grid => ({ dims: [nx, nz, n], ijkToRAS: [M[0], M[2], M[1], M[3] + r0 * M[1], M[4], M[6], M[5], M[7] + r0 * M[5], M[8], M[10], M[9], M[11] + r0 * M[9], 0, 0, 0, 1] });
  for (const [r0, n, voxels] of [[0, 6, 108], [0, 3, 54], [4, 2, 36], [2, 3, 54]]) {
    const r = await decodeSegmentation(bytes, rows(r0, n), undefined, { layered: true });
    let placed = 0;
    for (let c = 0; c < n; c++) for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
      const v = r.lab[c * nx * nz + b * nx + a];
      assertEquals(v, lab[b * nx * ny + (c + r0) * nx + a], `rows ${r0} to ${r0 + n - 1}: voxel ${a}, ${b}, ${c}`);
      if (v) placed++;
    }
    assertEquals([placed, r.framesOutside, r.emptySegments], [voxels, 0, []], `rows ${r0} to ${r0 + n - 1}`);
  }
  // A grid lying wholly past the scan's rows (rows 6 to 8): nothing placed, and each of the file's three slices said once,
  // not once a structure.
  const past = await decodeSegmentation(bytes, rows(6, 3), undefined, { layered: true });
  assertEquals([past.lab.some((v) => v !== 0), past.framesOutside, past.emptySegments], [false, 3, [1, 2]]);
});
