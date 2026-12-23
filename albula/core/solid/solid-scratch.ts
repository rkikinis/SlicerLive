// VERSION 2'S COPY (step 6 piece 3a, 2026-11-22; Ron: "V1 is your reference"; "Version 2 needs to be selfcontained"), of version
// 1's render/solid-scratch.ts at the tip of the branch v1 (2f03a08). Changed: see the block VERSION 2 below, if any. Version 1's
// header follows.
//
// SCRATCH SHARED BY THE MERGE AND THE SMOOTHING of the solid look (solid-merge.ts, solid-smooth.ts).
//
// Each is a byte per voxel, row-padded: 418 MB on the 768x768x709 whole-body case. The merge used one and
// the smoothing two, each made fresh and destroyed after its submit -- and a buffer destroyed after submit is
// freed only when the card has run the work, so on a load the merge's was still alive when the smoothing
// made its two: 1.25 GB for a moment, in the process that the system ends somewhere above 4 GB (Ron's window
// was reset loading a CT with four segmentations, 2026-09-24). Now the smoothing reuses the merge's buffer:
// 836 MB at the peak -- for one voxel grid: two grids of different sizes remake the buffers for each, and
// save nothing. Work is submitted in order on one queue, so a reuse after a submit is safe.
//
// VERSION 2, 2026-12-22: THE BUFFERS ARE KEPT FOR THE NEXT BUILD, and let go when none came for IDLE_MS. Version 1 let them go
// as soon as the card was done, and each of the heart's five frames made two of 140 MB anew at every eye clicked: in WebKit
// (before its change 323838@main of 2026-10-15) the memory of a destroyed buffer or texture stays while a bind group that
// named it waits for the page's garbage collection, so a few clicks held 21 to 29 GB and the engine ended the page at its
// 16 GB limit (Ron, "graphics crashed"; qa/2026-12-22-heart-memory in version 2's folder; research/webkit-memory-2026-11-12.md).

interface Kept { buf: GPUBuffer; at: number }
const pool = new WeakMap<GPUDevice, { bufs: Map<string, Kept>; timer?: ReturnType<typeof setTimeout> }>();
/** Let go when no build came for this long. */
export const IDLE_MS = 10_000;
/** The sizes kept at once: a 3D view draws two grids (solid-look.ts MAX_GRIDS), and Two Studies has two of them. */
const MAX_SIZES = 4;
let ticks = 0;

/** The scratch buffer `name` of exactly `size` bytes (STORAGE | COPY_SRC), made or reused. */
export function solidScratch(dev: GPUDevice, name: "a" | "b", size: number): GPUBuffer {
  let m = pool.get(dev);
  if (!m) pool.set(dev, m = { bufs: new Map() });
  const key = `${name}:${size}`, e = m.bufs.get(key);
  if (e) { e.at = ++ticks; return e.buf; }
  const mine = [...m.bufs].filter(([k]) => k.startsWith(`${name}:`)).sort((x, y) => x[1].at - y[1].at);
  while (mine.length >= MAX_SIZES) { const [k, old] = mine.shift()!; old.buf.destroy(); m.bufs.delete(k); }
  const buf = dev.createBuffer({ label: `solid look scratch (${name})`, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  m.bufs.set(key, { buf, at: ++ticks });
  return buf;
}

/** Call after the submit that used the scratch: it is let go when no other build takes it for IDLE_MS (destroying after a
 *  submit is allowed: the card frees it once the work has run). */
export function releaseSolidScratch(dev: GPUDevice): void {
  const m = pool.get(dev);
  if (!m) return;
  clearTimeout(m.timer);
  m.timer = setTimeout(() => dropSolidScratch(dev), IDLE_MS);
}

/** Let go now (the 3D look closed). */
export function dropSolidScratch(dev: GPUDevice): void {
  const m = pool.get(dev);
  if (!m) return;
  clearTimeout(m.timer);
  for (const e of m.bufs.values()) e.buf.destroy();
  pool.delete(dev);
}

/** What it holds now, in bytes. */
export function solidScratchBytes(dev: GPUDevice): number {
  return [...pool.get(dev)?.bufs.values() ?? []].reduce((n, e) => n + e.buf.size, 0);
}
