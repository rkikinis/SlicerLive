// A scout picture's window from its own histogram (picture-window.ts), on the real scouts of the main database, read only.
import { Core } from "../../core/core.ts";
import { type ScanData, standardRegistry } from "../../core/kinds.ts";
import { assert, assertEquals, copyOf, seriesByPrint } from "../../core/testing.testing.ts";
import { OpenScans } from "./open-scans.ts";
import { bodyPercentiles, pictureWindow, REFERENCE, splitInTwo, washedOut } from "../../core/picture-window.ts";

const DB = "SlicerAlbulaMain";
const STUDY2 = "1.3.6.1.4.1.14519.5.2.1.3098.5025.222752870221948683485326206288", STUDY1 = "1.3.6.1.4.1.14519.5.2.1.3098.5025.269258487579891634169040574874";
async function pictures(series: string): Promise<{ label: string; dims: number[]; voxels: ArrayLike<number> }[]> {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  const r = await open.openCopy(await copyOf(DB, series), { database: DB, series, patient: "p", name: "scout" });
  assert(r.ok, JSON.stringify(r));
  const out = r.scans.map((s) => { const h = core.use<ScanData>(s.scan, "the test")!; core.release(h.hold); return { label: s.copyLabel ?? "", dims: [...h.data.dims], voxels: Array.from(h.data.voxels as ArrayLike<number>) }; });
  open.closeAll();
  return out;
}
const frontal = (ps: { dims: number[]; label: string; voxels: ArrayLike<number> }[], label: string) => ps.find((p) => p.label === label)!;

// THE REFERENCE, AS IT WAS MADE (run with ALBULA_PRINT_REFERENCE=1 to print it again): study 2007-07-28's frontal scout
// (17:12:27), its body's values at 5%, 10%, ... 95%, 99% as grays at width 500, center 50.
Deno.test("the reference: study 2007-07-28's frontal scout at the files' window gives the grays kept in REFERENCE", async () => {
  const p = frontal(await pictures(STUDY2), "17:12:27");
  const split = splitInTwo(p.voxels)!;
  const ps = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99];
  const v = bodyPercentiles(p.voxels, split, ps)!;
  const made = ps.map((q, i) => [q, Math.round(((v[i] - (50 - 250)) / 500) * 1000) / 1000] as const);
  if (Deno.env.get("ALBULA_PRINT_REFERENCE")) console.log("split", split, JSON.stringify(made));
  assertEquals(made.map(([q, g]) => [q, g]), REFERENCE.map(([q, g]) => [q, g]));
  // And so its own window comes back as the files' (within a few units: the percentiles are read off a histogram).
  const w = pictureWindow(p.voxels)!;
  assert(Math.abs(w.window - 500) <= 6 && Math.abs(w.level - 50) <= 4, JSON.stringify(w));
});

// THE WINDOW A SCOUT OPENS WITH, read from its display as the app opens it (zarr-copy.ts): the files' unless they wash
// the picture out (the UI critic of 2026-12-11, finding 3).
async function opened(series: string): Promise<{ label: string; window: number; level: number }[]> {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  const r = await open.openCopy(await copyOf(DB, series), { database: DB, series, patient: "p", name: "scout" });
  assert(r.ok, JSON.stringify(r));
  const out = r.scans.map((s) => { const h = core.use<{ window: number; level: number }>(s.display, "the test")!; core.release(h.hold); return { label: s.copyLabel ?? "", window: h.data.window, level: h.data.level }; });
  open.closeAll();
  return out;
}

Deno.test("a scout opens with its own window only where the files' washes it out: study 2007-06-18's frontal and the GE laterals; study 2007-07-28's frontal and the Siemens topograms keep the files'", async () => {
  const s2 = await opened(STUDY2), s1 = await opened(STUDY1);
  assertEquals(s2.find((x) => x.label === "17:12:27"), { label: "17:12:27", window: 500, level: 50 }, "the reference: the files' window");
  const f1 = s1.find((x) => x.label === "10:06:13")!;
  // The histogram fit made by hand on 2026-12-11 gave about width 640, level 228.
  assert(f1.window > 560 && f1.window < 720 && f1.level > 190 && f1.level < 270, JSON.stringify(f1));
  for (const lateral of [s2.find((x) => x.label === "17:11:53")!, s1.find((x) => x.label === "10:05:42")!]) assert(lateral.window !== 500, `a washed-out lateral gets its own: ${JSON.stringify(lateral)}`);
  // Siemens topograms: the files say width 350, center 50, and are right.
  for (const print of ["4ab0febb32e39708", "76c394eb1265850c", "38a6df9356ae302c"]) {
    for (const p of await opened(await seriesByPrint(DB, print))) assertEquals([p.window, p.level], [350, 50], `${print} ${p.label}`);
  }
});

Deno.test("washed out: the part of a picture above the window's bright end", () => {
  const v = new Int16Array(1000).fill(0);
  for (let i = 0; i < 30; i++) v[i] = 400;
  assertEquals(washedOut(v, 500, 50), 0.03);
  assertEquals(washedOut(v, 1000, 50), 0);
});

Deno.test("no window for a picture with nothing to split or almost no body", () => {
  assertEquals(pictureWindow(new Int16Array(10000).fill(7)), undefined);
  assertEquals(pictureWindow(new Int16Array(50)), undefined);
  const a = new Int16Array(100000).fill(-400); a[5] = 300; // one bright pixel
  assertEquals(pictureWindow(a), undefined);
});
