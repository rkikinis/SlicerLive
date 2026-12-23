// Test 2 of step 1, the memory half, in WebKit: the page the app really runs in (Ron, 2026-11-12: "measure WebKit
// first"). The Deno test (core/release.testing.ts) measures Deno's process; this page runs the same loads and releases
// inside a WebKit window opened by the version's development tool `webkit-release.ts`, which measures WebKit's own processes
// (the one running this page, and the one holding the graphics card's memory) with macOS's `footprint`.
//
// Since 2026-11-14 (Ron: "judge settled memory and run the app's configuration"): the core is built as the app builds it
// (helper threads, memory shared with them, an isolated page), and what is judged is memory after all the loads; the
// highest reading on the way is reported beside it.
//
// What differs from the Deno test, and why: WebKit gives a page no way to force a garbage collection, so memory is
// measured once it has settled by itself: after a release, once the released voxel array is really collected (a weak
// reference to it is empty) and then five samples in a row agree within 1 MB, one every 500 ms, at most 120 s. How long
// the collection took is reported: that is what a person using the app gets. (Measured 11-12 on a first version that did
// not wait for the collection: right after a release nothing came back, and memory reached 5.3 GB with nothing held.)
//
// The page talks to the window's program only through three functions the window gives it (`__measure`, `__report`,
// `__done`); it reads nothing else and writes nothing. Which scan: ?database=…&series=…&loads=… .

import { initDevice } from "../steve/render/device.ts";
import { Core, type Hold } from "../core/core.ts";
import { workerUnpacker } from "../core/unpack.ts";
import { type DisplayData, type ScanData, standardRegistry } from "../core/kinds.ts";
import { drawnMatches } from "../core/drawn.ts";
import { SliceView } from "../core/slice-view.ts";

interface Measure { page: number; card: number; pids: string }
declare function __measure(): Promise<Measure>;
declare function __report(line: string): Promise<void>;
declare function __done(ok: boolean): Promise<void>;

const q = new URLSearchParams(location.search);
const database = q.get("database") ?? "SlicerAlbulaMain";
const series = q.get("series") ?? "1.3.6.1.4.1.14519.5.2.1.2932.1975.255072988367557196694880426160";
const LOADS = Number(q.get("loads") ?? 20);
// THE TREND (Ron, 2026-11-15: "measure the noise first", then "ok"): a settled reading every EVERY loads, and a straight
// line fitted through them from load TREND_FROM on, so the first rounds' settling is not judged. ?leak=1 keeps a copy of
// every load's voxels, a deliberate leak of one load per load, to show that the slope finds one.
const EVERY = Number(q.get("every") ?? 10);
const TREND_FROM = Number(q.get("from") ?? 20);
const LEAK = q.get("leak") === "1" || q.get("leak") === "random";
// ?leak=random: the same amount kept, filled with random bytes, which do not compress (2026-11-15, Ron: "yes, run the
// experiment": does macOS's footprint miss the copies because it counts them compressed?).
const LEAK_RANDOM = q.get("leak") === "random";
// ?judge=trend: the slope is judged, a tenth of one load per load at most (Ron, 2026-11-15: "yes, 1 to 3"; measured
// qa/2026-11-15-memory-trend.md: without a leak -0.9 to -0.2 MB per load in sixteen runs, a deliberate leak of 9.8 MB
// per load). With the line from load 20 (memory peaks around load 10, then falls), no leak gave -0.59 to +0.04 MB per
// load and a deliberate leak +0.31 (small MR, 1.1 MB per load) and +6.3 to +7.0 (float, 9.8 MB per load), copies or
// random bytes alike: judged on both (Ron: "yes, start at load 20 and judge both").
const JUDGE_TREND = q.get("judge") === "trend";
// The experiments of 11-12 (cutting a released array loose with transfer(0); a minimal render or 4 x 64 MB allocated
// after each release, to make WebKit collect sooner) are recorded in WORKING-STATE and the research note; none helped,
// and they are no longer here.
const MB = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gc = (globalThis as unknown as { gc?: () => void }).gc;
const say = async (line: string) => {
  const s = document.querySelector("#status");
  if (s) s.textContent = line;
  await __report(line);
};

/** WebKit's memory once it has settled by itself: both processes, sampled every 500 ms until the last five totals
 *  agree within 1 MB (at most 120 s). */
async function settled(device: GPUDevice, gone?: WeakRef<object>): Promise<Measure & { total: number; ms: number; settled: boolean; collectedMs?: number }> {
  const t0 = performance.now();
  let collectedMs: number | undefined;
  device.queue.submit([device.createCommandEncoder().finish()]);
  await device.queue.onSubmittedWorkDone();
  const totals: number[] = [];
  let m: Measure = { page: 0, card: 0, pids: "" };
  while (performance.now() - t0 < 120_000) {
    await sleep(500);
    gc?.(); // only where the engine lets a page force a collection (Chromium started with --js-flags=--expose-gc)
    m = await __measure();
    if (gone && collectedMs === undefined && gone.deref() === undefined) {
      collectedMs = performance.now() - t0;
      totals.length = 0; // count the five agreeing samples from the collection on
    }
    totals.push(m.page + m.card);
    const last5 = totals.slice(-5);
    if ((!gone || collectedMs !== undefined) && last5.length === 5 && Math.max(...last5) - Math.min(...last5) < (1 << 20)) {
      return { ...m, total: m.page + m.card, ms: performance.now() - t0, settled: true, collectedMs };
    }
  }
  return { ...m, total: m.page + m.card, ms: performance.now() - t0, settled: false, collectedMs };
}

async function run() {
  const gpu = await initDevice();
  // THE APP'S OWN CONFIGURATION (Ron, 2026-11-14: "run the app's configuration"; critic qa/2026-11-14-speed.md finding 6):
  // the core built as page/main.ts builds it -- helper threads that unpack the copy's pieces into memory shared with them,
  // and the fingerprint taken away from the page -- in a page isolated as the app's is (the server's headers).
  const helpers = Math.max(2, Math.min(8, navigator.hardwareConcurrency || 8));
  const unpack = workerUnpacker(new URL("unpack-worker.js", location.href), helpers);
  // The conversion on the card, on as in the app unless the address asks otherwise (?card=0; webkit-release.ts
  // --no-card), so the numbers without it can be made again.
  const cardConversion = q.get("card") !== "0";
  const core = new Core(standardRegistry(), { unpack, away: unpack.fingerprint, cardConversion });
  const copy = new URL(`copies/${encodeURIComponent(database)}/${encodeURIComponent(series)}.zarr/`, location.href);

  const times = { read: [] as number[], card: [] as number[] };
  async function load() {
    let t = performance.now();
    const r = await core.loadScan(copy, 0, "loader");
    if ("ok" in r) throw new Error(r.reason);
    times.read.push(performance.now() - t);
    if (times.read.length === 1) await say(`first load: read and unpacked in ${((performance.now() - t) / 1000).toFixed(2)} s`);
    t = performance.now();
    // If the hand-over to the card does not finish, say so instead of waiting silently (11-12: a WebKit run stopped
    // here for 24 minutes with nothing said).
    const watchdog = setTimeout(() => void say("the hand-over to the graphics card has not finished after 60 s"), 60_000);
    const view = await SliceView.open(core, gpu, r.scan.id, r.display.id, "view");
    clearTimeout(watchdog);
    times.card.push(performance.now() - t);
    if (times.card.length === 1) await say(`first load: handed to the graphics card in ${((performance.now() - t) / 1000).toFixed(2)} s`);
    if (!view) throw new Error("the view did not open");
    const data = core.read<ScanData>(r.scan)!.data;
    const wl = core.read<DisplayData>(r.display)!.data;
    const rows = core.ledger();
    const bytes = rows.filter((x) => x.kind !== "spare").reduce((n, x) => n + x.bytes.page + x.bytes.card, 0);
    return { view, holds: [r.scan, r.display] as Hold[], bytes, data, wl, spares: rows.filter((x) => x.kind === "spare").length };
  }
  /** Releases a load: its view closed, its holds let go; the core keeps its memory as spares (B). */
  function release(l: { view: SliceView; holds: Hold[] }) {
    l.view.close();
    for (const h of l.holds) core.release(h);
  }
  const line = (what: string, m: Awaited<ReturnType<typeof settled>>) =>
    `${what}: ${MB(m.total)} (page ${MB(m.page)}, graphics ${MB(m.card)}; ${m.settled ? `settled in ${(m.ms / 1000).toFixed(1)} s` : `NOT settled after ${(m.ms / 1000).toFixed(0)} s`}` +
    `${m.collectedMs !== undefined ? `; the array collected after ${(m.collectedMs / 1000).toFixed(1)} s` : ""})`;

  if (q.get("timing") === "1") return await timing(gpu, core, copy);
  const start = await settled(gpu.device);
  await say(`${navigator.userAgent.includes("Chrome/") ? "Chromium" : "WebKit"}${gc ? " (the page can force a collection)" : ""}; ` +
    `processes ${start.pids}. ${line("before any load", start)}`);
  await say(`the core built as the app builds it: isolated (memory shared with the helper threads) ${globalThis.crossOriginIsolated === true}, ${helpers} helper threads; ` +
    `the card's conversion ${cardConversion ? "ON" : "off"}. Loads and releases go to the core directly, one scan of one size (not through the open-scans list, whose closing drops spares older than a minute)`);
  const configProblems = globalThis.crossOriginIsolated === true ? [] : ["the page is not isolated, so it does not run as the app does (no memory shared with the helper threads)"];

  // Three rounds: load, check what the view draws, release (the core keeps the scan's memory as spares, B, 11-12).
  // From the second round on, the load must be read into the spares, so memory stays at one load's worth.
  const peaks: number[] = [];
  // LIKE WITH LIKE (critic 2026-11-14 afternoon, finding 3): what is judged is memory after a release, against memory after
  // the first release; the readings with a scan loaded are reported.
  const released: number[] = [];
  const problems: string[] = [...configProblems];
  let bytes = 0;
  for (let round = 1; round <= 3; round++) {
    const l = await load();
    bytes = l.bytes;
    const m = await drawnMatches(l.view, l.data, l.wl);
    const drawnOk = m.inside > 2000 && m.lit > m.inside / 4 && m.worst <= 3;
    if (!drawnOk) problems.push(`round ${round}: the view did not draw the voxels (${JSON.stringify(m)})`);
    if (round > 1 && l.spares !== 0) problems.push(`round ${round}: the released scan's memory was not reused (${l.spares} spares left)`);
    const loaded = await settled(gpu.device);
    peaks.push(loaded.total);
    release(l);
    const after = await settled(gpu.device);
    released.push(after.total);
    await say(`round ${round}: ${line("loaded", loaded)} -> ${line("released, its memory kept as spares", after)}; ` +
      `drawn: ${m.inside} pixels inside, worst ${m.worst.toFixed(1)} gray levels off; spares reused: ${round === 1 ? "none yet" : l.spares === 0 ? "yes" : "NO"}`);
  }
  await say(`one load: the ledger counts ${MB(bytes)}`);

  // More loads and releases, a settled reading every EVERY loads: memory must stay at one load's worth.
  const t0 = performance.now();
  let last = released[released.length - 1];
  const trend: { load: number; total: number }[] = [];
  const leaked: ArrayBufferView[] = [];
  for (let i = 1; i <= LOADS; i++) {
    const l = await load();
    if (LEAK) {
      const v = l.data.voxels as Float32Array;
      if (LEAK_RANDOM) {
        const r = new Uint8Array(v.byteLength);
        for (let o = 0; o < r.length; o += 65536) crypto.getRandomValues(r.subarray(o, Math.min(r.length, o + 65536)));
        leaked.push(r);
      } else leaked.push(v.slice());
    }
    release(l);
    if (i % EVERY === 0 || i === LOADS) {
      const m = await settled(gpu.device);
      released.push(m.total);
      last = m.total;
      if (i >= TREND_FROM) trend.push({ load: i, total: m.total });
      await say(line(`after load ${i}, its memory kept as spares`, m));
    }
  }
  // The slope of memory against loads (least squares), in bytes per load; nothing with fewer than three readings.
  const slope = trend.length < 3 ? undefined : (() => {
    const n = trend.length, mx = trend.reduce((a, p) => a + p.load, 0) / n, my = trend.reduce((a, p) => a + p.total, 0) / n;
    const sxy = trend.reduce((a, p) => a + (p.load - mx) * (p.total - my), 0), sxx = trend.reduce((a, p) => a + (p.load - mx) ** 2, 0);
    return sxy / sxx;
  })();
  if (JUDGE_TREND) {
    if (slope === undefined) problems.push("too few readings to judge the trend");
    else if (slope > bytes / 10) problems.push(`memory grew ${MB(slope)} per load from load ${TREND_FROM} to ${LOADS} (allowed a tenth of a load, ${MB(bytes / 10)})`);
  }
  await say(`TREND${JUDGE_TREND ? " (judged)" : " (reported, not judged)"}: ${slope === undefined ? "too few readings for a slope" : `memory changed ${MB(slope)} per load from load ${TREND_FROM} to ${LOADS} (${trend.length} readings)`}${LEAK ? `, with a deliberate leak of ${MB(leaked.reduce((a, v) => a + v.byteLength, 0) / Math.max(1, leaked.length))} per load` : ""}`);
  const avg = (a: number[]) => (a.reduce((x, y) => x + y, 0) / a.length / 1000).toFixed(2);
  await say(`${LOADS} loads in ${((performance.now() - t0) / 1000).toFixed(0)} s; per load: reading and unpacking ${avg(times.read)} s, ` +
    `hand-over to the graphics card ${avg(times.card)} s`);

  // Let go of the spares: the ledger must be empty; when WebKit gives the memory back is its own (reported, not judged).
  core.dropSpares();
  if (core.ledger().length) problems.push(`after dropping the spares the ledger still lists ${core.ledger().length}`);
  await say(line("after dropping the spares", await settled(gpu.device)));

  // JUDGED: SETTLED MEMORY (Ron, 2026-11-14: "judge settled memory"): after all the loads and releases, memory is where it
  // was after the first release, within 10% of a load or 32 MB. Memory that stays grows with every load, so it shows here; a rise
  // that WebKit gives back by itself a few rounds later does not. The highest reading on the way is reported, not judged.
  const allowed = Math.max(bytes / 10, 32 << 20);
  const rise = last - released[0];
  const highest = Math.max(...released) - released[0];
  // (2026-11-15: one reading against 32 MiB was noise, -28.5 to +110.2 MB over ten runs of the float scan; while the
  // trend's limit is measured, the rise is reported, not judged.)
  await say(`rise after ${LOADS} loads (reported, not judged): ${rise >= 0 ? `${MB(rise)} above` : `${MB(-rise)} below`} the first release; ${MB(allowed)} was the earlier limit`);
  await say(`highest reading after a release on the way (reported, not judged): ${MB(highest)} above the first release; with a scan loaded, from ${MB(Math.min(...peaks))} to ${MB(Math.max(...peaks))}`);
  await say(`JUDGED: ${problems.length ? problems.join("; ") : `drawn right, spares reused, ledger empty, the core built as the app builds it${JUDGE_TREND ? `, memory steady (${MB(slope ?? 0)} per load, allowed ${MB(bytes / 10)})` : " (memory: the trend reported above, not judged)"}`}`);
  await __done(problems.length === 0);
}

/** ?timing=1: the hand-over to the graphics card timed both ways on the same scan, three times each: the earlier way (every
 *  32 MB slab queued at once with writeTexture, then waiting for the card once) and the core's way (slab by slab, each
 *  through its own buffer, waited for). Not the memory test. */
async function timing(gpu: Awaited<ReturnType<typeof initDevice>>, core: Core, copy: URL) {
  for (let i = 1; i <= Number(q.get("reps") ?? 3); i++) {
    const r = await core.loadScan(copy, 0, "loader"); // a fresh entry each time, so the core makes a new texture
    if ("ok" in r) throw new Error(r.reason);
    const d = core.read<ScanData>(r.scan)!.data;
    const [nx, ny, nz] = d.dims;
    let t = performance.now();
    const texture = gpu.device.createTexture({ size: [nx, ny, nz], dimension: "3d", format: "r32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const per = Math.min(nz, Math.max(1, Math.floor((32 << 20) / (nx * ny * 4))));
    const slab = new Float32Array(nx * ny * per);
    for (let z = 0; z < nz; z += per) {
      const n = Math.min(per, nz - z);
      const part = slab.subarray(0, nx * ny * n);
      for (let k = 0; k < part.length; k++) part[k] = d.voxels[z * nx * ny + k];
      gpu.device.queue.writeTexture({ texture, origin: [0, 0, z] }, part, { bytesPerRow: nx * 4, rowsPerImage: ny }, [nx, ny, n]);
    }
    await gpu.device.queue.onSubmittedWorkDone();
    const earlier = performance.now() - t;
    texture.destroy();
    // The core's way, done here step by step with each part timed: making each slab's buffer, filling it, waiting
    // for the card (the same steps as Core.#upload).
    t = performance.now();
    const tex2 = gpu.device.createTexture({ size: [nx, ny, nz], dimension: "3d", format: "r32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const row = Math.ceil((nx * 4) / 256) * 256, rowFloats = row / 4;
    const per2 = Math.min(nz, Math.max(1, Math.floor((32 << 20) / (row * ny))));
    let make = 0, fill = 0, wait = 0, slabs = 0;
    for (let z = 0; z < nz; z += per2) {
      const n = Math.min(per2, nz - z);
      let u = performance.now();
      const buffer = gpu.device.createBuffer({ size: row * ny * n, usage: GPUBufferUsage.COPY_SRC, mappedAtCreation: true });
      const f = new Float32Array(buffer.getMappedRange());
      make += performance.now() - u;
      u = performance.now();
      for (let k = 0; k < n; k++) {
        for (let y = 0; y < ny; y++) {
          const from = ((z + k) * ny + y) * nx, to = (k * ny + y) * rowFloats;
          for (let x = 0; x < nx; x++) f[to + x] = d.voxels[from + x];
        }
      }
      buffer.unmap();
      fill += performance.now() - u;
      u = performance.now();
      const enc = gpu.device.createCommandEncoder();
      enc.copyBufferToTexture({ buffer, bytesPerRow: row, rowsPerImage: ny }, { texture: tex2, origin: [0, 0, z] }, [nx, ny, n]);
      gpu.device.queue.submit([enc.finish()]);
      await gpu.device.queue.onSubmittedWorkDone();
      buffer.destroy();
      wait += performance.now() - u;
      slabs++;
      if (slabs === 1) await say(`timing ${i}, first slab: making its buffer ${make.toFixed(0)} ms, filling it ${fill.toFixed(0)} ms, the card ${wait.toFixed(0)} ms`);
    }
    tex2.destroy();
    const now = performance.now() - t;
    // And through the core itself (the same steps, in Core.#upload), as the app does it.
    t = performance.now();
    const view = await SliceView.open(core, gpu, r.scan.id, r.display.id, "view");
    if (!view) throw new Error("the view did not open");
    await say(`timing ${i}: through the core (SliceView.open, its texture made by the core) ${((performance.now() - t) / 1000).toFixed(2)} s`);
    view.close();
    await say(`timing ${i}, the core's way in ${slabs} slabs: making buffers ${(make / 1000).toFixed(2)} s, filling them ${(fill / 1000).toFixed(2)} s, waiting for the card ${(wait / 1000).toFixed(2)} s`);
    core.release(r.scan);
    core.release(r.display);
    await say(`timing ${i}: hand-over of the CT to the graphics card, the earlier way ${(earlier / 1000).toFixed(2)} s, the core's way ${(now / 1000).toFixed(2)} s`);
  }
  await __done(true);
}

run().catch(async (e) => {
  await say(`FAILED: ${(e as Error).message}`);
  await __done(false);
});
