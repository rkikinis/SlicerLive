// Test 2 of step 1, the memory half, shared by release.solo.ts (a small series of two volumes, with every test run) and
// release-largest.solo.ts (the 836 MB CT, on request: `build.ts --test-release`). Each runs in a process of its own,
// with --v8-flags=--expose-gc, and measures only its own process. The small series' runs beside the ordinary tests on
// --test (the tests made faster, step 4; Ron, 2026-11-21: "1: yes"; measured: TESTS-FASTER-PLAN.md); the largest volume's
// with nothing beside it. Named *.solo.ts so a plain `deno test` (and version 1's rebuild) does not pick them up.
//
// THE MEASURE: macOS's physical footprint of this process (`footprint`), which on this Mac's shared memory counts the
// graphics card's allocations too, taken settled (testing.testing.ts, settledFootprint: a forced collection, the card
// idle, five samples in a row within 1 MB). Reported beside it: what the system allocator keeps of freed memory for reuse
// (vmmap's "(empty)" regions), which the footprint counts although nothing uses it. And the effect on each thing itself:
// the ledger empty, a weak reference to each voxel array empty, the card refusing the destroyed texture.
//
// WHAT WAS MEASURED BEFORE THESE CRITERIA (2026-11-11, the 836 MB CT, builder's runs): before a load 1,709.6 MB, loaded
// 3,407.6, released 1,709.7. A hundred loads: after the first release 1,610.9 MB; after the 10th 2,486.2; after the 100th
// 2,471.1 (the earlier run: 1,552.5, then 2,412.6 at the 10th, 2,430.4 at the 100th). The rise of about 860 MB from the
// first release to the 10th, with nothing held, is the allocator keeping freed blocks: an 836 MB array allocated, filled
// and collected leaves 852 MB in the footprint, of which vmmap shows 797.6 MB "Malloc Large (empty)" (the critic's probe,
// qa/2026-11-11-step-1-code.md, finding 5). A first criterion ("a release gives back the ledger's bytes") failed on that
// (2,509 MB released by the ledger, 1,698 MB back), because the load had only added 1,697 MB.
//
// THE CRITERIA, for every series, in every run:
//   (a) after a load and release (after a first, warm-up one), memory is back where it was before the load, within
//       2 MB + 1% of the ledger's bytes for what was loaded, in at least one of three rounds (the smallest rise is
//       judged: a leak raises every round, the measure's noise only some; single rounds on the small series came back
//       from 0.2 MB below to 2.1 MB above, and failed a 4 MB bound in 3 of 16 runs);
//   (0) in a fresh process, after the first three loads and releases, the allocator keeps less than five loads' bytes
//       of freed memory (small series, measured in eight runs: 7.3, 9.6, 13.4, 13.9, 14.9, 19.7, 21.4 and 22.2 MB, against
//       33 MB allowed;
//       a 32 MB staging buffer per upload, the critic's finding 6, adds 33.5 MB each). Run first in the process;
//   (b) from the 10th to the 100th load and release, memory rises by less than 1 MB per load (90 MB in all): a leak of
//       anything that comes with a load (unpacked pieces: 2.2 MB a load on the small series; an undestroyed texture:
//       4.4 MB) passes that bound within the hundred. The rise up to the 10th (the allocator filling) is reported, with
//       the allocator's share, not judged.

import { initDevice } from "../steve/render/device.ts";
import { Core, type Hold } from "./core.ts";
import { type ScanData, standardRegistry } from "./kinds.ts";
import { SliceView } from "./slice-view.ts";
import { allocatorKept, assert, assertEquals, copyOf, MB, settledFootprint, type SMALL } from "./testing.testing.ts";

const gpu = await initDevice();
const NOISE = 2 << 20;

type Series = typeof SMALL;

/** Loads every volume of a series and opens a view on each (so each has a texture on the card). */
async function loadWithViews(core: Core, s: Series) {
  const views: SliceView[] = [];
  const loads: Hold[] = [];
  const refs: WeakRef<object>[] = [];
  const textures: GPUTexture[] = [];
  for (let f = 0; f < s.volumes; f++) {
    const r = await core.loadScan(await copyOf(s.database, s.series), f, "loader");
    if ("ok" in r) throw new Error(r.reason);
    loads.push(r.scan, r.display);
    const v = await SliceView.open(core, gpu, r.scan.id, r.display.id, `view ${f}`);
    assert(v, "the view did not open");
    const h = core.read<ScanData>(r.scan)!;
    refs.push(new WeakRef(h.data.voxels));
    textures.push((await core.texture(r.scan, gpu.device))!);
    views.push(v);
  }
  const bytes = core.ledger().reduce((n, x) => n + x.bytes.page + x.bytes.card, 0);
  return { views, loads, refs, textures, bytes };
}

/** Releases everything a load holds and, unless `keep`, lets go of the spares too (B, 11-12: a release keeps the scan's
 *  memory as a spare for the next scan of the same size; these tests judge memory with nothing kept). */
function releaseAll(core: Core, l: { views: SliceView[]; loads: Hold[] }, keep = false) {
  for (const v of l.views) v.close();
  for (const h of l.loads) core.release(h);
  if (!keep) core.dropSpares();
}

const kept = async () => MB(await allocatorKept());

export async function releaseGivesBack(s: Series) {
  const core = new Core(standardRegistry());
  releaseAll(core, await loadWithViews(core, s));
  const rises: number[] = [];
  let bytes = 0;
  for (let round = 1; round <= 3; round++) {
    const base = await settledFootprint(gpu.device);
    const l = await loadWithViews(core, s);
    const loaded = await settledFootprint(gpu.device);
    const { refs, textures } = l;
    bytes = l.bytes;
    releaseAll(core, l);
    l.views.length = 0;
    l.textures = [];
    const after = await settledFootprint(gpu.device);
    rises.push(after.bytes - base.bytes);
    console.log(`  ${s.series.slice(-12)}, round ${round}: ledger ${MB(bytes)}; before the load ${MB(base.bytes)} -> loaded ${MB(loaded.bytes)} -> ` +
      `released ${MB(after.bytes)} (settled in ${Math.round(after.ms)} ms; the allocator keeps ${await kept()} of freed memory)`);
    assertEquals(core.ledger(), []);
    assert(refs.every((r) => r.deref() === undefined), "a released voxel array is still in memory");
    // The card refuses the released texture.
    gpu.device.pushErrorScope("validation");
    gpu.device.queue.writeTexture({ texture: textures[0] }, new Float32Array(1), { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1, 1]);
    const err = await gpu.device.popErrorScope();
    assert(err !== null, "the card still accepted the released texture");
  }
  const least = Math.min(...rises);
  assert(least <= NOISE + bytes / 100,
    `after every release memory stayed above where it was before the load (by ${rises.map(MB).join(", ")})`);
}

export async function hundredStayFlat(s: Series) {
  const core = new Core(standardRegistry());
  releaseAll(core, await loadWithViews(core, s));
  const first = await settledFootprint(gpu.device);
  const firstKept = await allocatorKept();
  let one = 0;
  let at10: { bytes: number; ms: number; settled: boolean } | undefined;
  const points: string[] = [];
  const all: WeakRef<object>[] = [];
  const t0 = performance.now();
  for (let i = 1; i <= 100; i++) {
    const l = await loadWithViews(core, s);
    one = l.bytes;
    all.push(...l.refs);
    releaseAll(core, l);
    if (i % 10 === 0) {
      const m = await settledFootprint(gpu.device);
      if (i === 10) at10 = m;
      points.push(`${i}: ${MB(m.bytes)} (allocator keeps ${await kept()})`);
    }
  }
  const last = await settledFootprint(gpu.device);
  // THE READINGS JUDGED, and whether they settled (critic 2026-11-21, qa/2026-11-21-tests-step-4.md finding 4: the judged
  // final reading was never printed, nor how long the two readings took to settle).
  const settling = (m: { ms: number; settled: boolean }) => m.settled ? `settled in ${(m.ms / 1000).toFixed(1)} s` : `NOT SETTLED after ${(m.ms / 1000).toFixed(1)} s`;
  console.log(`  ${s.series.slice(-12)}: one load ${MB(one)}; after the first release ${MB(first.bytes)} (allocator keeps ${MB(firstKept)}); ` +
    `${points.join(", ")}; 100 loads in ${((performance.now() - t0) / 1000).toFixed(1)} s; ` +
    `judged: ${MB(at10!.bytes)} at load 10 (${settling(at10!)}), ${MB(last.bytes)} at the end (${settling(last)})`);
  assertEquals(core.ledger(), []);
  const stillThere = all.filter((r) => r.deref() !== undefined).length;
  assertEquals(stillThere, 0, `voxel arrays still in memory after 100 loads (of ${all.length})`);
  const rise = last.bytes - at10!.bytes;
  assert(rise < 90 * (1 << 20), `from the 10th load to the 100th memory rose ${MB(rise)}, more than 1 MB a load`);
}

/** Criterion (0): run first in a fresh process. */
export async function firstLoadsKeepLittle(s: Series) {
  const core = new Core(standardRegistry());
  const k0 = await allocatorKept();
  let one = 0;
  for (let i = 0; i < 3; i++) {
    const l = await loadWithViews(core, s);
    one = l.bytes;
    releaseAll(core, l);
  }
  await settledFootprint(gpu.device);
  const k3 = await allocatorKept();
  console.log(`  ${s.series.slice(-12)}: the allocator keeps ${MB(k0)} before the first load, ${MB(k3)} after three (one load ${MB(one)})`);
  assert(k3 - k0 < 5 * one, `after three loads the allocator keeps ${MB(k3 - k0)} of freed memory, five loads' worth or more`);
}
