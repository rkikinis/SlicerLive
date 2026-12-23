// THE GRAPHICS CARD AND A 3D PICTURE READ BACK, FOR THE TESTS OF WHAT THE 3D VIEW DRAWS (2026-12-16): a module's own
// (volume-rendering/page/draw.test.ts: a module's test reaches Steve's device set-up only through the core). Steve's
// initDevice (steve/render/device.ts), and the read-back core/volume/max-look.test.ts uses.

import { initDevice } from "../../steve/render/device.ts";
import type { ThreeDView } from "../views/three-d.ts";

/** The graphics card, opened once for the test file. */
export const gpu = await initDevice();

/** The picture's size, in pixels. */
export const W = 64, H = 64;

/** A texture to draw the 3D view's pictures into and read them back from. */
export const target = (): GPUTexture =>
  gpu.device.createTexture({ size: [W, H], format: "rgba8unorm-srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });

/** The picture from in front (anterior, looking posterior, superior up), 80 mm away, read back: a pixel's red, green, blue. */
export async function picture(view: ThreeDView, tex: GPUTexture): Promise<(x: number, y: number) => number[]> {
  const bpr = Math.ceil(W * 4 / 256) * 256;
  for (let n = 0; n < 2; n++) {
    view.draw(tex.createView(), W, H, [], { posR: 0, posA: 80, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 });
    await gpu.device.queue.onSubmittedWorkDone();
    await new Promise((r) => setTimeout(r, 0));
  }
  const buf = gpu.device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = gpu.device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
  gpu.device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const px = new Uint8Array(buf.getMappedRange().slice(0));
  buf.unmap();
  buf.destroy();
  return (x: number, y: number) => [px[y * bpr + x * 4], px[y * bpr + x * 4 + 1], px[y * bpr + x * 4 + 2]];
}
