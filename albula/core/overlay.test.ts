// THE OVERLAY (step 4 part 5; Ron, 2026-11-18: "overlay", Slicer's foreground layer): a second scan drawn over a view's
// own by Steve's renderer's foreground layer (his files unchanged), through its own window and level; the view holds the
// overlay's two entries while it shows it and lets go after. Two loads of the small MR (the same voxels, two entries with
// their own display settings), so what is drawn can be checked pixel by pixel. Needs the graphics card (Deno's WebGPU).

import { initDevice } from "../steve/render/device.ts";
import { Core } from "./core.ts";
import { DISPLAY, SCAN, type ScanData, standardRegistry } from "./kinds.ts";
import { SliceView } from "./slice-view.ts";
import { assert, assertEquals, copyOf, SMALL } from "./testing.testing.ts";
import { drawnMatches, drawnValue, EDGE } from "./drawn.ts";

const gpu = await initDevice();

Deno.test("overlay: drawn through its own window and level at full strength, not at all at none; the edited layer by Slicer's rule; let go after", async () => {
  const core = new Core(standardRegistry());
  const one = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  const two = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in one || "ok" in two) throw new Error("not loaded");
  assert(core.setAppearance(one.display.id, { window: 400, level: 200 }, "test").ok);
  assert(core.setAppearance(two.display.id, { window: 120, level: 60 }, "test").ok);
  const view = (await SliceView.open(core, gpu, one.scan.id, one.display.id, "view Red"))!;
  const d = core.read<ScanData>(one.scan)!.data;
  const users = (id: string) => core.ledger().find((x) => x.id === id)!.users;

  assert(await view.setOverlay(two.scan.id, two.display.id));
  assertEquals(view.overlay(), two.scan.id);
  assertEquals(users(two.scan.id), ["loader", "overlay of view Red"]);
  view.setPlane("axial", 0.5);
  // None: the image underneath alone.
  view.setOverlayOpacity(0);
  let m = await drawnMatches(view, d, { window: 400, level: 200 });
  assert(m.inside > 2000 && m.worst <= 3, `at none: ${JSON.stringify(m)}`);
  assertEquals(view.layerAt(0.5, 0.5), "B");
  // Full strength: the overlay alone, through its own window and level.
  view.setOverlayOpacity(1);
  m = await drawnMatches(view, d, { window: 120, level: 60 });
  assert(m.inside > 2000 && m.worst <= 3, `at full: ${JSON.stringify(m)}`);
  assertEquals(view.layerAt(0.5, 0.5), "F");
  assertEquals(view.layerAt(-0.2, 0.5), "B", "outside the scans");
  // A change of the overlay's window and level through the core reaches the view.
  assert(core.setAppearance(two.display.id, { window: 300, level: 150 }, "test").ok);
  view.refresh();
  m = await drawnMatches(view, d, { window: 300, level: 150 });
  assert(m.worst <= 3, `after its change: ${JSON.stringify(m)}`);
  // Where a pixel falls in the overlay's scan: the same as underneath for scans of one grid.
  const a = view.viewToTexOf("F", 0.3, 0.6), b = view.viewToTexOf("B", 0.3, 0.6);
  for (let i = 0; i < 3; i++) assert(Math.abs(a[i] - b[i]) < 1e-6, `texture coordinate ${i}: ${a[i]} and ${b[i]}`);

  // Taken away: the image underneath again, the overlay's entries let go.
  assert(await view.setOverlay(null));
  assertEquals(view.overlay(), undefined);
  assertEquals(users(two.scan.id), ["loader"]);
  assertEquals(users(two.display.id), ["loader"]);
  m = await drawnMatches(view, d, { window: 400, level: 200 });
  assert(m.worst <= 3, `taken away: ${JSON.stringify(m)}`);
  // Closing the view lets go of an overlay it shows.
  assert(await view.setOverlay(two.scan.id, two.display.id));
  view.close();
  assertEquals(users(two.scan.id), ["loader"]);
  for (const h of [one.scan, one.display, two.scan, two.display]) core.release(h);
  core.dropSpares();
  assertEquals(core.ledger(), []);
  // Shown in the record as display settings changed only (the overlay's choice is the views', not the core's).
  assert(core.record().every((r) => r.what !== "changed"), "a version was made");
});

Deno.test("threshold: a value outside the range is see-through, on the image underneath and on the overlay (Albula's copy of Steve's renderer); values near an end are left out here, the ends themselves are the next test's", async () => {
  const core = new Core(standardRegistry());
  const one = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  const two = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in one || "ok" in two) throw new Error("not loaded");
  const d = core.read<ScanData>(one.scan)!.data;
  const view = (await SliceView.open(core, gpu, one.scan.id, one.display.id, "view Red"))!;
  view.setPlane("axial", 0.5);
  // Underneath: values outside [100, 300] hidden, the view's background (black) there.
  const under = { window: 400, level: 200, thresholdOn: 1, thresholdLower: 100, thresholdUpper: 300 };
  assert(core.setAppearance(one.display.id, under, "test").ok);
  view.refresh();
  let m = await drawnMatches(view, d, under);
  assert(m.inside > 2000 && m.worst <= 3, `underneath: ${JSON.stringify(m)}`);
  assert(m.hidden > 200 && m.hidden < m.inside - 200, `underneath, hidden and shown both: ${JSON.stringify(m)}`);
  // The band left out at the ends (core/drawn.ts EDGE) stays small: the check is not passed by leaving pixels out.
  assert(m.edge < m.inside / 50, `underneath, too many pixels at the ends: ${JSON.stringify(m)}`);
  // Off again: every value drawn.
  assert(core.setAppearance(one.display.id, { thresholdOn: 0 }, "test").ok);
  view.refresh();
  m = await drawnMatches(view, d, { window: 400, level: 200 });
  assert(m.worst <= 3, `off: ${JSON.stringify(m)}`);
  // The overlay at full strength with its own threshold: outside it, the image underneath shows.
  assert(core.setAppearance(two.display.id, { window: 120, level: 60, thresholdOn: 1, thresholdLower: 50, thresholdUpper: 250 }, "test").ok);
  assert(await view.setOverlay(two.scan.id, two.display.id));
  view.setOverlayOpacity(1);
  const px = await view.renderToRGBA(160, 128);
  let checked = 0, worst = 0;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 160; x++) {
    const t = view.viewToTex((x + 0.5) / 160, (y + 0.5) / 128);
    if (t.some((c) => c < 0 || c > 1)) continue;
    const v = drawnValue(view, d, x, y);
    if (Math.abs(v - 50) < EDGE || Math.abs(v - 250) < EDGE) continue;
    const wl = v < 50 || v > 250 ? { window: 400, level: 200 } : { window: 120, level: 60 };
    const g = Math.min(Math.max((v - (wl.level - wl.window / 2)) / wl.window, 0), 1);
    worst = Math.max(worst, Math.abs(px[(y * 160 + x) * 4] - g * 255));
    checked++;
  }
  assert(checked > 2000 && worst <= 3, `the overlay's threshold: ${checked} pixels, worst ${worst.toFixed(1)} gray levels off`);

  view.close();
  for (const h of [one.scan, one.display, two.scan, two.display]) core.release(h);
});

Deno.test("threshold ends: included where the card holds the value exactly (below 2048); values above the card's largest number, held at it, are shown under a lower end above it (critic 2026-11-18, part 5ab, findings 1, 9)", async () => {
  const core = new Core(standardRegistry());
  const ijk = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  /** A volume of one value throughout, drawn under a threshold: how many of its pixels show (not black). */
  const shown = async (value: number, lower: number, upper: number) => {
    const n = 16, voxels = new Uint16Array(n * n * n).fill(value);
    const sc = core.add(SCAN.name, { voxels, dims: [n, n, n], ijkToRAS: ijk, range: [value, value] }, "test", { dims: [n, n, n], ijkToRAS: ijk, comps: 1, dtype: "uint16" }, `constant ${value}`);
    // A window wide enough that the value shows gray wherever the threshold lets it, as the card holds it or rounded.
    const dp = core.add(DISPLAY.name, { window: 2 * value + 100, level: 0, thresholdOn: 1, thresholdLower: lower, thresholdUpper: upper }, "test");
    if (!sc.ok || !dp.ok) throw new Error("not added");
    const v = (await SliceView.open(core, gpu, sc.id, dp.id, "view"))!;
    v.setPlane("axial", 0.5);
    const px = await v.renderToRGBA(64, 64);
    let inside = 0, lit = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const t = v.viewToTex((x + 0.5) / 64, (y + 0.5) / 64);
      if (t.some((c) => c < 0.05 || c > 0.95)) continue;
      inside++;
      if (px[(y * 64 + x) * 4] > 0) lit++;
    }
    v.close();
    core.release(sc.hold);
    core.release(dp.hold);
    return { inside, lit };
  };
  for (const [value, lo, hi, want] of [
    [2047, 1000, 2047, true], [2047, 2047, 3000, true], [2047, 2048, 3000, false], [2047, 1000, 2046, false],
    [65535, 1000, 65535, true], [65535, 60000, 70000, true], [65535, 65520, 70000, true], [65000, 1000, 64000, false],
  ] as const) {
    const r = await shown(value, lo, hi);
    assert(r.inside > 1000, `${value}: only ${r.inside} pixels inside`);
    assertEquals(r.lit === r.inside ? "shown" : r.lit === 0 ? "hidden" : `${r.lit} of ${r.inside}`, want ? "shown" : "hidden", `${value} under [${lo}, ${hi}]`);
  }
});
