// What the core's tests share: small asserts (no remote package, so these tests are checked with the browser's types
// plus Deno's and nothing is fetched), the test scans, a test-only kind, checksums, and the process's memory. Deno only.

import type { Kind } from "./kinds.ts";

export function assert(cond: unknown, msg = "assertion failed"): asserts cond {
  if (!cond) throw new Error(msg);
}

export function assertEquals(a: unknown, b: unknown, msg = "") {
  const x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) throw new Error(`${msg ? msg + ": " : ""}${x} is not ${y}`);
}

/** Two numbers within `eps` of each other (std's assertAlmostEquals, for version 1's tests brought over). */
export function assertAlmostEquals(a: number, b: number, eps = 1e-7, msg = "") {
  if (!(Math.abs(a - b) <= eps)) throw new Error(`${msg ? msg + ": " : ""}${a} is not within ${eps} of ${b}`);
}

export function assertThrows(fn: () => unknown, msg = "it did not throw"): Error {
  try {
    fn();
  } catch (e) {
    return e as Error;
  }
  throw new Error(msg);
}

/** The address of a series' working copy in the databases folder. Read only. The folder is given by the build
 *  (ALBULA_TEST_DATABASES, the database module's setting as the build read it): the core uses no module, and the
 *  databases folder is the database module's setting (Ron, 2026-11-17 morning, "Each module owns its part of the
 *  settings file"). */
// deno-lint-ignore require-await
export async function copyOf(database: string, series: string): Promise<URL> {
  const top = Deno.env.get("ALBULA_TEST_DATABASES");
  if (!top) throw new Error("ALBULA_TEST_DATABASES is not set: the databases folder the build gives the tests.");
  const u = new URL("file:///");
  u.pathname = `${top}/${database}/SlicerAlbula-Zarr/${series}.zarr/`;
  return u;
}

/** A series of a database by its fingerprint (the first 16 of its number's sha256): for a scan whose number is not to stand in the code
 *  (what is published names no series of a private study; 2026-12-22). */
export async function seriesByPrint(database: string, print: string): Promise<string> {
  const folder = decodeURIComponent(new URL("..", await copyOf(database, "x")).pathname);
  for await (const e of Deno.readDir(folder)) {
    const uid = e.name.replace(/\.zarr$/, "");
    if (uid !== e.name && (await sha256Hex(new TextEncoder().encode(uid))).startsWith(print)) return uid;
  }
  throw new Error(`no series of ${database} has the fingerprint ${print}`);
}

/** A small series of two volumes (60 x 96 x 96, 16-bit unsigned each): an MR from the brain tumor test cases. */
export const SMALL = { database: "Brain tumor test cases", series: "2.25.100768737287729645917211724863429064308", volumes: 2, dims: [96, 96, 60], bytes: 1105920 };

/** The largest single volume in the databases: a CT, 768 x 768 x 709, 16-bit (836,370,432 bytes). */
export const LARGEST = { database: "SlicerAlbulaMain", series: "1.3.6.1.4.1.14519.5.2.1.2932.1975.255072988367557196694880426160", volumes: 1, dims: [768, 768, 709], bytes: 836370432 };

/** A kind that exists only for the tests: small, changeable, never drawn. */
export interface TestRecord {
  note: string;
  values: number[];
}
export const TEST_RECORD: Kind<TestRecord> = {
  name: "test record",
  sharing: "copy",
  changeable: true,
  appearance: false,
  appearanceFields: [],
  appearanceLists: [],
  appearanceProblem: () => undefined,
  appearanceListProblem: () => undefined,
  drawable: false,
  bytes: (d) => JSON.stringify(d).length,
};

/** The process's physical memory footprint as macOS counts it (it includes the graphics card's allocations on this
 *  Mac's shared memory), in bytes. */
export async function footprint(): Promise<number> {
  const o = await new Deno.Command("footprint", { args: ["-p", String(Deno.pid), "-f", "bytes", "--noCategories"], stdout: "piped", stderr: "piped" }).output();
  const n = Number(/Footprint: (\d+) B/.exec(new TextDecoder().decode(o.stdout))?.[1]);
  if (!Number.isFinite(n)) throw new Error("footprint gave no number");
  return n;
}

/** Memory once everything let go of has really gone: a forced collection, the graphics card idle, then samples every
 *  100 ms until the last five agree within 1 MB (at least 0.5 s, at most 15 s). The card gives memory back a little
 *  after it is told to (seen: a destroyed 1.7 GB texture still counted, then gone 200 ms later). Needs
 *  --v8-flags=--expose-gc. */
/** `settled`: the last five readings were within 1 MB of each other; false when it gave up after 15 s and returned the last
 *  reading (critic 2026-11-21, qa/2026-11-21-tests-step-4.md finding 4: a reading that never settled was not said). */
export async function settledFootprint(device?: GPUDevice): Promise<{ bytes: number; ms: number; settled: boolean }> {
  const gc = (globalThis as unknown as { gc?: () => void }).gc;
  if (!gc) throw new Error("run with --v8-flags=--expose-gc");
  const t0 = performance.now();
  gc();
  gc();
  if (device) {
    device.queue.submit([device.createCommandEncoder().finish()]);
    await device.queue.onSubmittedWorkDone();
  }
  const samples: number[] = [];
  let settled = false;
  while (performance.now() - t0 < 15_000) {
    await new Promise((r) => setTimeout(r, 100));
    gc();
    samples.push(await footprint());
    const last5 = samples.slice(-5);
    if (last5.length === 5 && Math.max(...last5) - Math.min(...last5) < (1 << 20)) { settled = true; break; }
  }
  return { bytes: samples[samples.length - 1], ms: performance.now() - t0, settled };
}

export const MB = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

/** sha256 of an array's bytes, as hex. */
export async function sha256Hex(a: ArrayBufferView): Promise<string> {
  const view = new Uint8Array(a.buffer as ArrayBuffer, a.byteOffset, a.byteLength);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", view))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The sha256 the copy's own record gives for one piece of one volume (read from its description, read only). */
export async function pieceHash(database: string, series: string, frame: number, key: string): Promise<string> {
  const base = decodeURIComponent((await copyOf(database, series)).pathname);
  const group = JSON.parse(await Deno.readTextFile(`${base}zarr.json`));
  const arr = JSON.parse(await Deno.readTextFile(`${base}${group.attributes.albula.frames[frame]}/zarr.json`));
  return arr.attributes.duckn.extensions.albula.zarr.chunkHashes[key];
}

/** What the system allocator keeps of freed memory (vmmap's "(empty)" regions, their dirty bytes): memory the process
 *  holds for reuse, not memory anything uses. */
export async function allocatorKept(): Promise<number> {
  const o = await new Deno.Command("vmmap", { args: ["--summary", String(Deno.pid)], stdout: "piped", stderr: "null" }).output();
  const unit: Record<string, number> = { "": 1, K: 1 << 10, M: 1 << 20, G: 1 << 30 };
  let sum = 0;
  for (const line of new TextDecoder().decode(o.stdout).split("\n")) {
    if (!/\(empty\)/.test(line)) continue;
    const cols = line.replace(/^.*\(empty\)\s+/, "").trim().split(/\s+/);
    const m = /^([\d.]+)([KMG]?)$/.exec(cols[2] ?? ""); // VIRTUAL RESIDENT DIRTY ...
    if (m) sum += Number(m[1]) * unit[m[2]];
  }
  return sum;
}
