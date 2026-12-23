// THE 3D VIEW (core/views/three-d.ts; step 4 part 5e, its slices version 1's quads since 2026-11-18): a slice's own picture
// drawn on a quad in 3D, seen from the fitted camera; and the pick landing on it. The small MR's coronal slice, seen from
// the front (Slicer's default direction), is drawn only where its rectangle falls by the camera's geometry, the background
// (Slicer's gradient, version 1's) elsewhere; seen edge-on, nearly nothing; the point picked at the middle lies on it.
// Needs the graphics card (Deno's WebGPU).

import { initDevice } from "../steve/render/device.ts";
import { Core } from "./core.ts";
import { standardRegistry } from "./kinds.ts";
import { SliceView } from "./slice-view.ts";
import { fittedCamera, ThreeDView } from "./views/three-d.ts";
import { assert, copyOf, SMALL } from "./testing.testing.ts";

const gpu = await initDevice();

Deno.test("3D view: a coronal slice seen from the front is drawn where its rectangle falls and nowhere else; edge-on, nothing; the pick at the middle lies on the slice", async () => {
  const core = new Core(standardRegistry());
  const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  const slice = (await SliceView.open(core, gpu, r.scan.id, r.display.id, "view Green"))!;
  slice.setPlane("coronal", 0.5);
  const plane = slice.picture3D();
  assert(plane, "no plane");
  const W = 96, H = 96;
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  const planes = [{ key: "Green", ...plane! }];
  const cam = fittedCamera(planes);
  // From the front: the camera anterior of the middle, looking posterior, superior up.
  assert(cam.posA > cam.focA && cam.upS === 1, JSON.stringify(cam));
  const bpr = Math.ceil(W * 4 / 256) * 256; // rows padded to 256 bytes, as WebGPU copies them
  /** The picture's red channel, drawn from camera `c`. */
  const drawn = async (c: typeof cam, shown = planes) => {
    view.draw(tex.createView(), W, H, shown, c);
    const buf = gpu.device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = gpu.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
    gpu.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const px = new Uint8Array(buf.getMappedRange().slice(0));
    buf.unmap();
    return (x: number, y: number) => px[y * bpr + x * 4];
  };
  /** Where the slice's rectangle falls in the picture, from the camera alone (a pinhole, 30 degrees up and down, as
   *  setCamera is given): its pixel box. */
  const rectOf = (c: typeof cam) => {
    const pos = [c.posR, c.posA, c.posS], fwd0 = [c.focR - pos[0], c.focA - pos[1], c.focS - pos[2]];
    const norm = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]); return v.map((x) => x / l); };
    const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const f = norm(fwd0), r = norm(cross(f, [c.upR, c.upA, c.upS])), u = cross(r, f), t = Math.tan(15 * Math.PI / 180);
    const p = plane!, xs: number[] = [], ys: number[] = [];
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const q = [0, 1, 2].map((i) => p.origin[i] + a * 0.5 * p.uvec[i] + b * 0.5 * p.vvec[i] - pos[i]);
      const z = q[0] * f[0] + q[1] * f[1] + q[2] * f[2];
      xs.push(((q[0] * r[0] + q[1] * r[1] + q[2] * r[2]) / (z * t) + 1) / 2 * W);
      ys.push((1 - (q[0] * u[0] + q[1] * u[1] + q[2] * u[2]) / (z * t)) / 2 * H);
    }
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  // The background alone, from the same camera (Slicer's gradient: its color changes from row to row), against which a
  // pixel is "drawn" when it differs by more than 2 levels (part 5e, finding 2: a fixed threshold counted the background).
  const bare = await drawn(cam, []);
  // Seen from the front: the picture is drawn only inside the slice's rectangle, a pixel in from its edge, and much of it
  // there.
  const front = await drawn(cam), rect = rectOf(cam);
  const isDrawn = (v: number, x: number, y: number) => Math.abs(v - bare(x, y)) > 2;
  let inside = 0, insideDrawn = 0, outside = 0, outsideDrawn = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const cx = x + 0.5, cy = y + 0.5, v = front(x, y);
    if (cx > rect.x0 + 1 && cx < rect.x1 - 1 && cy > rect.y0 + 1 && cy < rect.y1 - 1) { inside++; if (isDrawn(v, x, y)) insideDrawn++; }
    else if (cx < rect.x0 - 1 || cx > rect.x1 + 1 || cy < rect.y0 - 1 || cy > rect.y1 + 1) { outside++; if (isDrawn(v, x, y)) outsideDrawn++; }
  }
  assert(inside > 200, `the slice's rectangle covers only ${inside} pixels of the picture`);
  // The rectangle is the scan's extent in the plane (version 1's patient frame); the picture is see-through where the scan
  // is not.
  assert(insideDrawn > 0.3 * inside, `inside the slice's rectangle only ${insideDrawn} of ${inside} pixels are drawn`);
  assert(outsideDrawn < 0.01 * outside, `outside the slice's rectangle ${outsideDrawn} of ${outside} pixels are drawn`);
  // The other way: seen from above, the coronal slice stands edge-on and the picture is nearly all background.
  const above = { ...cam, posR: cam.focR, posA: cam.focA, posS: cam.focS + (cam.posA - cam.focA), upR: 0, upA: 1, upS: 0 };
  const bareAbove = await drawn(above, []);
  const top = await drawn(above);
  let topDrawn = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(top(x, y) - bareAbove(x, y)) > 2) topDrawn++;
  assert(topDrawn < 0.05 * W * H, `seen edge-on, ${topDrawn} pixels are drawn`);
  await drawn(cam); // the pick below uses the camera of the last drawing
  // The pick at the middle: on the coronal plane (its distance along the normal is the slice position).
  const at = await view.pick(0.5, 0.5);
  assert(at, "the pick found nothing");
  const n = slice.normal(), d = n[0] * (at![0] - plane!.origin[0]) + n[1] * (at![1] - plane!.origin[1]) + n[2] * (at![2] - plane!.origin[2]);
  assert(Math.abs(d) <= 1, `the picked point is ${d.toFixed(2)} mm off the slice`);
  // A THRESHOLD THAT HIDES EVERY VALUE: the slice in 3D is see-through everywhere (Slicer's way), and the pick finds
  // nothing there, as it reads what was drawn (version 1's pickMeshSurface; critic 2026-11-18, slices in 3D, findings 1,
  // 2, 10).
  assert(core.setAppearance(r.display.id, { thresholdOn: 1, thresholdLower: 60000, thresholdUpper: 65000 }, "test").ok);
  slice.refresh();
  const hidden = slice.picture3D()!;
  const shown = [{ key: "Green", ...hidden }];
  view.draw(tex.createView(), W, H, shown, cam);
  const none = await view.pick(0.5, 0.5);
  assert(none === null, `the pick found ${JSON.stringify(none)} on a slice the threshold hides`);
  const hiddenPx = await drawn(cam, shown);
  let hiddenDrawn = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(hiddenPx(x, y) - bare(x, y)) > 2) hiddenDrawn++;
  assert(hiddenDrawn === 0, `${hiddenDrawn} pixels drawn of a slice the threshold hides`);
  view.close();
  slice.close();
  core.release(r.scan);
  core.release(r.display);
});

Deno.test("3D view: the background is Slicer's light blue gradient by default, darker above (version 1's values); black and white as chosen", async () => {
  const W = 32, H = 64;
  const tex = gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const view = new ThreeDView(gpu, "rgba8unorm-srgb");
  const bpr = 256;
  const pixels = async () => {
    view.draw(tex.createView(), W, H, [], fittedCamera([]));
    const buf = gpu.device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = gpu.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
    gpu.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const px = new Uint8Array(buf.getMappedRange().slice(0));
    buf.unmap();
    return (y: number) => [px[y * bpr], px[y * bpr + 1], px[y * bpr + 2]];
  };
  let at = await pixels();
  // Version 1's stops, #7478BE at the top and #C1C3E8 at the bottom (vtkMRMLViewNode's), within a few levels at the ends.
  const near = (a: number[], b: number[], tol: number) => a.every((x, i) => Math.abs(x - b[i]) <= tol);
  assert(near(at(0), [116, 120, 190], 4), `top row ${at(0)}`);
  assert(near(at(H - 1), [193, 195, 232], 4), `bottom row ${at(H - 1)}`);
  view.setBackground("black");
  at = await pixels();
  assert(near(at(0), [0, 0, 0], 1) && near(at(H - 1), [0, 0, 0], 1), `black: ${at(0)} ${at(H - 1)}`);
  view.setBackground("white");
  at = await pixels();
  assert(near(at(0), [255, 255, 255], 1) && near(at(H - 1), [255, 255, 255], 1), `white: ${at(0)} ${at(H - 1)}`);
  view.close();
});
