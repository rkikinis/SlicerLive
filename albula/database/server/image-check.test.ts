// THE IMAGE CHECK'S COMPARISON (image-check.ts; stage 1 of the single copy, piece 5; ONE-COPY-STAGE-1.md "How it is
// checked"), on volumes made here: the same volume agrees, also with its axes in another order and direction; a copy
// spoiled four ways differs (two slices swapped, one voxel changed, the origin moved by one voxel, one volume removed);
// dcm2niix's own extra kinds and images Albula leaves out are named, anything else differs; a long stack whose slices
// drift by dcm2niix's measured spacing error passes, a larger drift does not; a NIfTI file read with its scale.
// The whole check on real files, with dcm2niix: convert.test.ts (the test database's CT agrees).

import { assert, assertEquals } from "jsr:@std/assert";
import { compareVolumes, gridMap, type Nifti, type OurVolume, readNifti } from "./image-check.ts";

const N = [4, 3, 5] as [number, number, number];
const values = (seed: number) => Float32Array.from({ length: N[0] * N[1] * N[2] }, (_, i) => ((i * 37 + seed * 101) % 211) - 50);
/** Our volume: 1 x 1 x 2 mm voxels at (10, 20, 30). */
const ours = (v: Float32Array, o: Partial<OurVolume> = {}): OurVolume => ({ dims: N, ijkToRAS: [1, 0, 0, 10, 0, 1, 0, 20, 0, 0, 2, 30, 0, 0, 0, 1], voxels: v, ...o });
/** dcm2niix's volumes on the same grid, in the same order. */
const nifti = (name: string, vols: Float32Array[], o: Partial<Nifti> = {}): Nifti => ({
  name, dims: [...N, vols.length], affine: [[1, 0, 0, 10], [0, 1, 0, 20], [0, 0, 2, 30]], spacing: [1, 1, 2], values: (t) => vols[t], ...o,
});
const compare = (os: OurVolume[], ns: Nifti[], leftOut = 0) => compareVolumes(os.length, (i) => Promise.resolve(os[i]), ns, leftOut);

Deno.test("image check: the same volumes agree; each of dcm2niix's used once", async () => {
  const a = values(1), b = values(2);
  const r = await compare([ours(a), ours(b)], [nifti("s_1.nii", [a, b])]);
  assertEquals([r.matched, r.missed, r.unexplained], [2, [], []]);
  // Two volumes of ours alike, one of theirs: the second finds none left.
  const r2 = await compare([ours(a), ours(a)], [nifti("s_1.nii", [a])]);
  assertEquals(r2.matched, 1);
});

Deno.test("image check: a copy spoiled four ways differs", async () => {
  const a = values(1), b = values(2);
  const theirs = [nifti("s_1.nii", [a, b])];
  // Two slices swapped.
  const swapped = a.slice();
  const slice = N[0] * N[1];
  swapped.set(a.subarray(0, slice), slice);
  swapped.set(a.subarray(slice, 2 * slice), 0);
  // One voxel changed.
  const one = a.slice();
  one[17] += 1;
  // The origin moved by one voxel (along i).
  const moved = ours(a, { ijkToRAS: [1, 0, 0, 11, 0, 1, 0, 20, 0, 0, 2, 30, 0, 0, 0, 1] });
  for (const [what, os] of [["two slices swapped", [ours(swapped), ours(b)]], ["one voxel changed", [ours(one), ours(b)]], ["the origin moved", [moved, ours(b)]]] as [string, OurVolume[]][]) {
    const r = await compare(os, theirs);
    assert(r.missed.length === 1 && r.unexplained.length === 1, `${what}: ${JSON.stringify(r)}`);
  }
  // One volume removed from the copy: dcm2niix's second matches nothing.
  const gone = await compare([ours(a)], theirs);
  assertEquals([gone.matched, gone.missed, gone.unexplained], [1, [], ["s_1.nii volume 2"]]);
  // The words name the nearest volume's share of voxels that differ.
  const w = await compare([ours(one)], [nifti("s_1.nii", [a])]);
  assert(/differs in 1\.67% of its voxels/.test(w.missed[0]), w.missed[0]);
});

Deno.test("image check: axes in another order and direction agree", async () => {
  // dcm2niix's grid: our j first, our i second, our k reversed.
  const a = values(3);
  const t = new Float32Array(a.length);
  const [ni, nj, nk] = N;
  for (let k = 0; k < nk; k++) for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) t[j + nj * (i + ni * (nk - 1 - k))] = a[i + ni * (j + nj * k)];
  // Their voxel (x=j, y=i, z=nk-1-k) is at RAS (10 + i, 20 + j, 30 + 2k) = (10 + y, 20 + x, 30 + 2(nk - 1 - z)).
  const n: Nifti = { name: "p.nii", dims: [nj, ni, nk, 1], affine: [[0, 1, 0, 10], [1, 0, 0, 20], [0, 0, -2, 30 + 2 * (nk - 1)]], spacing: [1, 1, 2], values: () => t };
  const r = await compare([ours(a)], [n]);
  assertEquals([r.matched, r.missed], [1, []]);
});

Deno.test("image check: dcm2niix's extra kinds and images Albula leaves out are named; anything else differs", async () => {
  const a = values(1), x = values(9);
  // Images Albula leaves out excuse as many images, not volumes: one volume of 5 slices needs 5 (the critic, finding 6).
  const r = await compare([ours(a)], [nifti("s_1.nii", [a]), nifti("s_1_Eq_1.nii", [x]), nifti("s_1_Tilt_1.nii", [x]), nifti("s_2.nii", [x])], 5);
  assertEquals([r.named, r.unexplained], [3, []]);
  const short = await compare([ours(a)], [nifti("s_1.nii", [a]), nifti("s_2.nii", [x])], 4);
  assertEquals(short.unexplained, ["s_2.nii"]);
  // A protocol name holding "_ADC" is not dcm2niix's own kind.
  const named = await compare([ours(a)], [nifti("s_1.nii", [a]), nifti("7_DWI_ADC_map.nii", [x])], 0);
  assertEquals(named.unexplained, ["7_DWI_ADC_map.nii"]);
  const r2 = await compare([ours(a)], [nifti("s_1.nii", [a]), nifti("s_2.nii", [x])], 0);
  assertEquals(r2.unexplained, ["s_2.nii"]);
});

Deno.test("image check: a long stack drifting by dcm2niix's spacing error passes; twice the slice allowance does not", () => {
  // 533 slices of 0.3 mm, theirs 0.300049 mm (the heart CT, 2026-12-05): 0.086 voxel at the last slice.
  const dims = [2, 2, 533];
  const ijk = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.3, 0, 0, 0, 0, 1];
  const theirs = (dz: number): Nifti => ({ name: "h.nii", dims: [...dims, 1], affine: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, dz, 0]], spacing: [1, 1, dz], values: () => new Float32Array(0) });
  const ok = gridMap(dims, ijk, theirs(0.300049));
  assert(!("why" in ok) && ok.worst > 0.08 && ok.worst < 0.09, JSON.stringify(ok));
  const bad = gridMap(dims, ijk, theirs(0.3002));
  assert("why" in bad, JSON.stringify(bad));
  // Anchored at the far end (the heart CT as dcm2niix writes it: the last slice in place, the first 0.026 mm off).
  const far: Nifti = { name: "h.nii", dims: [...dims, 1], affine: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0.300049, 532 * (0.3 - 0.300049)]], spacing: [1, 1, 0.300049], values: () => new Float32Array(0) };
  assert(!("why" in gridMap(dims, ijk, far)), "anchored at the last slice");
  // A short stack gets no more than 0.05 voxel.
  assert("why" in gridMap([2, 2, 10], ijk, theirs(0.31)), "0.3 voxel off at slice 10");
});

Deno.test("image check: a NIfTI file read with its grid and its scale", () => {
  // 2 x 1 x 1, int16, slope 2, intercept -1, sform: 0.5 mm along x at (5, 6, 7).
  const b = new Uint8Array(352 + 4);
  const dv = new DataView(b.buffer);
  dv.setInt32(0, 348, true);
  [3, 2, 1, 1].forEach((v, i) => dv.setInt16(40 + 2 * i, v, true));
  dv.setInt16(70, 4, true);
  dv.setInt16(72, 16, true);
  [1, 0.5, 1, 1].forEach((v, i) => dv.setFloat32(76 + 4 * i, v, true));
  dv.setFloat32(108, 352, true);
  dv.setFloat32(112, 2, true);
  dv.setFloat32(116, -1, true);
  dv.setInt16(254, 1, true);
  [[0.5, 0, 0, 5], [0, 1, 0, 6], [0, 0, 1, 7]].forEach((row, r) => row.forEach((v, c) => dv.setFloat32(280 + 16 * r + 4 * c, v, true)));
  dv.setInt16(352, 10, true);
  dv.setInt16(354, -3, true);
  const n = readNifti("t.nii", b);
  assertEquals([n.dims, n.affine, Array.from(n.values(0))], [[2, 1, 1, 1], [[0.5, 0, 0, 5], [0, 1, 0, 6], [0, 0, 1, 7]], [19, -7]]);
});

Deno.test("image check with dcm2niix itself: files it cannot read answer 'not read'; past the time limit, 'not read' and stopped", async () => {
  const { imageCheck } = await import("./image-check.ts");
  const top = await Deno.makeTempDir({ prefix: "albula image check " });
  try {
    await Deno.writeTextFile(`${top}/not-dicom.dcm`, "not an image");
    const r = await imageCheck(`${top}/none.zarr`, ["0"], [`${top}/not-dicom.dcm`], `${top}/scratch`, { leftOut: 0, writtenByAlbula: false });
    assertEquals([r.answer, r.version], ["not read", "v1.0.20260724"]);
    assert(/wrote nothing/.test(r.words), r.words);
    // A program that takes 30 s in dcm2niix's place, given 0.3 s.
    await Deno.writeTextFile(`${top}/slow.sh`, "#!/bin/sh\nsleep 30\n");
    await Deno.chmod(`${top}/slow.sh`, 0o755);
    const t0 = performance.now();
    const slow = await imageCheck(`${top}/none.zarr`, ["0"], [`${top}/not-dicom.dcm`], `${top}/scratch2`, { leftOut: 0, writtenByAlbula: false, timeLimitMs: 300, program: `${top}/slow.sh` });
    assert(performance.now() - t0 < 5000, "stopped, not waited for");
    await Deno.remove(`${top}/slow.sh`);
    assert(slow.answer === "not read" && /did not finish/.test(slow.words), slow.words);
    // The scratch folders are removed after.
    assertEquals([...Deno.readDirSync(top)].map((e) => e.name).sort(), ["not-dicom.dcm"]);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("image check: dcm2niix's stored numbers with the files' own scale, not the NIfTI's rounded one (the critic of the image check, finding 1)", async () => {
  // Stored numbers 0..59, the files' slope 0.0123456789 (as a scanner writes it), the NIfTI's the same rounded to 32 bits
  // and off in the last place, as dcm2niix's can be.
  const stored = Float32Array.from({ length: N[0] * N[1] * N[2] }, (_, i) => i);
  const fileScale = { slope: 0.0123456789, inter: -1.5 };
  const ourValues = Float32Array.from(stored, (x) => x * fileScale.slope + fileScale.inter);
  const nifti: Nifti = {
    name: "s_1.nii", dims: [...N, 1], affine: [[1, 0, 0, 10], [0, 1, 0, 20], [0, 0, 2, 30]], spacing: [1, 1, 2],
    values: (_t, into, scale) => { const out = into ?? new Float32Array(stored.length); const s = scale ?? { slope: 0.01234568, inter: -1.5 }; for (let i = 0; i < stored.length; i++) out[i] = stored[i] * s.slope + s.inter; return out; },
  };
  assertEquals((await compare([ours(ourValues, { scale: fileScale })], [nifti])).matched, 1, "with the files' scale");
  assertEquals((await compare([ours(ourValues)], [nifti])).matched, 0, "with the NIfTI's own it would differ");
});
