// Test 4 of step 1: a view gets its scan from the core. Steve's slice renderer (unchanged) draws a real volume of a
// small series; the test reads back what it drew and compares every pixel inside the volume with the voxels shown
// through the window and level, computed here on the processor. Needs the graphics card (Deno's WebGPU).

import { initDevice } from "../steve/render/device.ts";
import { Core } from "./core.ts";
import { type DisplayData, type ScanData, standardRegistry } from "./kinds.ts";
import { SliceView } from "./slice-view.ts";
import { assert, assertEquals, copyOf, sha256Hex, SMALL } from "./testing.testing.ts";
import { readCopyVolume } from "./zarr-copy.ts";
import { drawnMatches } from "./drawn.ts";

const gpu = await initDevice();

Deno.test("4. a view gets its scan from the core: one texture shared, no page copy, and it draws the voxels", async () => {
  const core = new Core(standardRegistry());
  const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  const row = () => core.ledger().find((x) => x.id === r.scan.id)!;
  assertEquals(row().where, ["page"]);

  const a = (await SliceView.open(core, gpu, r.scan.id, r.display.id, "view A"))!;
  assert(a, "the view did not open");
  // Its renderer is its own: nothing on the view leads to it (what is shown changes only through the core).
  assertEquals(Object.keys(a), []);
  for (const name of Object.getOwnPropertyNames(SliceView.prototype)) assert(!/renderer|texture|core/i.test(name), `the view shows ${name}`);
  const [nx, ny, nz] = SMALL.dims;
  assertEquals(row().where, ["page", "graphics card"]);
  assertEquals(row().bytes, { page: SMALL.bytes, card: nx * ny * nz * 2 });

  // A second view: one more user, the same texture, no more bytes anywhere.
  const b = (await SliceView.open(core, gpu, r.scan.id, r.display.id, "view B"))!;
  assertEquals(row().users, ["loader", "view A", "view B"]);
  assertEquals(row().bytes, { page: SMALL.bytes, card: nx * ny * nz * 2 });
  // On the page: every holder gets the core's own array, not a copy; on the card: one texture for all.
  const one = core.use<ScanData>(r.scan.id, "checker")!, two = core.use<ScanData>(r.scan.id, "checker 2")!;
  assert(one.data.voxels === two.data.voxels, "two holders got two arrays");
  assert(one.data.voxels === core.read<ScanData>(r.scan)!.data.voxels, "a holder got a copy");
  assert(await core.texture(one.hold, gpu.device) === await core.texture(two.hold, gpu.device), "two textures");
  core.release(two.hold);

  // What view A drew is the voxels through the window and level.
  const d = one.data;
  const dh = core.use<DisplayData>(r.display.id, "checker")!;
  const wl = dh.data;
  for (const plane of [["axial", 0.5], ["coronal", 0.4], ["sagittal", 0.6]] as const) {
    a.setPlane(plane[0], plane[1]);
    const m = await drawnMatches(a, d, wl);
    assert(m.inside > 2000, `${plane[0]}: only ${m.inside} pixels inside the volume`);
    assert(m.lit > m.inside / 4, `${plane[0]}: the view drew almost nothing (${m.lit} of ${m.inside} lit)`);
    assert(m.worst <= 3, `${plane[0]}: a pixel is ${m.worst.toFixed(1)} gray levels off`);
  }

  // A change of window and level through the core reaches the view.
  assert(core.setAppearance(r.display.id, { window: 300, level: 200 }, "radiologist").ok);
  a.refresh();
  a.setPlane("axial", 0.5);
  const m = await drawnMatches(a, d, { window: 300, level: 200 });
  assert(m.worst <= 3 && m.inside > 2000, JSON.stringify(m));

  a.close();
  b.close();
  core.release(one.hold);
  core.release(dh.hold);
  core.release(r.scan);
  core.release(r.display);
  // What is left is the released scan's memory, kept for reuse, and listed (B, Ron 11-12); dropping it empties the ledger.
  assertEquals(core.ledger().map((x) => [x.kind, x.where, x.users, x.bytes]),
    [["spare", ["graphics card"], [], { page: 0, card: nx * ny * nz * 2 }], ["spare", ["page"], [], { page: SMALL.bytes, card: 0 }]]);
  assertEquals(core.dropSpares(), 2);
  assertEquals(core.ledger(), []);
});

Deno.test("2. a released scan's memory is reused by the next scan of the same size, which is what is drawn; an old reference finds it empty", async () => {
  const core = new Core(standardRegistry());
  const copy = await copyOf(SMALL.database, SMALL.series);
  const first = await core.loadScan(copy, 0, "loader");
  if ("ok" in first) throw new Error(first.reason);
  const v1 = (await SliceView.open(core, gpu, first.scan.id, first.display.id, "view"))!;
  const h1 = core.read<ScanData>(first.scan)!;
  const stale = h1.data.voxels;
  const texture1 = await core.texture(first.scan, gpu.device);
  v1.close();
  core.release(first.scan);
  core.release(first.display);
  assertEquals(stale.byteLength, 0, "a reference to the released scan still shows voxels");
  assertEquals(core.ledger().filter((x) => x.kind === "spare").length, 2);

  // The second volume of the series, the same size: read into the spare, drawn from the spare texture.
  const second = await core.loadScan(copy, 1, "loader");
  if ("ok" in second) throw new Error(second.reason);
  assertEquals(core.ledger().filter((x) => x.kind === "spare").map((x) => x.where), [["graphics card"]], "the page memory was not reused");
  const v2 = (await SliceView.open(core, gpu, second.scan.id, second.display.id, "view"))!;
  assert(await core.texture(second.scan, gpu.device) === texture1, "the texture was not reused");
  assertEquals(core.ledger().filter((x) => x.kind === "spare"), []);
  const d2 = core.read<ScanData>(second.scan)!.data;
  assertEquals(await sha256Hex(d2.voxels), await sha256Hex((await readCopyVolume(copy, 1)).voxels), "the reused memory holds other voxels");
  const wl = core.read<DisplayData>(second.display)!.data;
  for (const plane of [["axial", 0.5], ["sagittal", 0.6]] as const) {
    v2.setPlane(plane[0], plane[1]);
    const m = await drawnMatches(v2, d2, wl);
    assert(m.inside > 2000 && m.lit > m.inside / 4 && m.worst <= 3, `${plane[0]}: ${JSON.stringify(m)}`);
  }
  v2.close();
  core.release(second.scan);
  core.release(second.display);
  assertEquals(core.dropSpares(), 2);
  assertEquals(core.ledger(), []);
  // A dropped spare texture is destroyed: the card refuses it.
  gpu.device.pushErrorScope("validation");
  gpu.device.queue.writeTexture({ texture: texture1! }, new Float32Array(1), { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1, 1]);
  assert(await gpu.device.popErrorScope() !== null, "the card still accepted the dropped texture");
});

Deno.test("4. a view cannot be opened on something that is not a scan, or not in the core", async () => {
  const core = new Core(standardRegistry());
  const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 1, "loader");
  if ("ok" in r) throw new Error(r.reason);
  assertEquals(await SliceView.open(core, gpu, r.display.id, r.display.id, "v"), undefined);
  assertEquals(await SliceView.open(core, gpu, "scan-404", r.display.id, "v"), undefined);
  // The refused views hold nothing.
  assertEquals(core.ledger().find((x) => x.id === r.scan.id)!.users, ["loader"]);
  assertEquals(core.ledger().find((x) => x.id === r.display.id)!.users, ["loader"]);
});
