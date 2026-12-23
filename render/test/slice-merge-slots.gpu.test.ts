// STEVE'S SLICE SETTINGS MUST NOT LAND ON ALBULA'S OVERLAY SLOTS. On his line setBackground / setSlab write u[76..83],
// which on ours is overlay A's RAS->texture matrix; the merge of 2026-11-10 (c720ef0) moved them to u[116..123], and the
// next merge of his slice renderer arrives without a conflict marker in exactly this place. So: two overlays drawn, then
// his letterbox color and a thick slab set -- the overlays must not move, the letterbox must show, and the 3D quad's
// transparent corners must carry no color (the critic, qa/2026-11-10-steve-merge-freeze-copy.md, findings 8 and 9;
// adapted from the critic's own probe).
import { assert, assertEquals } from "jsr:@std/assert@1";
import { initDevice } from "../device.ts";
import { SliceRenderer } from "../slice-renderer.ts";
import { ColorizeBaker, makeLabelPaletteTexture, writeLabelPaletteTexture } from "../bake.ts";
import { patientToTextureFromIjkToRAS, volumeAABBFromIjkToRAS } from "../mat4.ts";
import type { Vec3 } from "../mat4.ts";

Deno.test({ name: "Steve's letterbox and slab leave both overlays where they were; transparent corners carry no color", sanitizeResources: false, sanitizeOps: false, async fn() {
  const gpu = await initDevice();
  const dev = gpu.device;
  const errs: string[] = [];
  dev.addEventListener("uncapturederror", (e) => errs.push(String((e as GPUUncapturedErrorEvent).error)));
  const bgDims: Vec3 = [64, 64, 32];
  const bgIjk = [1, 0, 0, -32, 0, 1, 0, -32, 0, 0, 1, -16, 0, 0, 0, 1];
  const nvox = bgDims[0] * bgDims[1] * bgDims[2];
  const scalarTex = dev.createTexture({ size: bgDims as [number, number, number], dimension: "3d", format: "r32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  dev.queue.writeTexture({ texture: scalarTex }, new Float32Array(nvox).fill(0.5), { bytesPerRow: bgDims[0] * 4, rowsPerImage: bgDims[1] }, bgDims as [number, number, number]);
  const labA = new Uint8Array(nvox);
  for (let z = 0; z < 32; z++) for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) labA[(z * 64 + y) * 64 + x] = 1;
  const bakerA = new ColorizeBaker(dev, labA, bgDims);
  const palA = new Float32Array(256 * 4); palA[4] = 1; palA[7] = 1;
  const palTexA = makeLabelPaletteTexture(dev); writeLabelPaletteTexture(dev, palTexA, palA);
  const bDims: Vec3 = [16, 16, 8];
  const bIjk = [1, 0, 0, 8, 0, 1, 0, -8, 0, 0, 1, -4, 0, 0, 0, 1];
  const bakerB = new ColorizeBaker(dev, new Uint8Array(16 * 16 * 8).fill(1), bDims);
  const palB = new Float32Array(256 * 4); palB[6] = 1; palB[7] = 1;
  const palTexB = makeLabelPaletteTexture(dev); writeLabelPaletteTexture(dev, palTexB, palB);
  const [lo, hi] = volumeAABBFromIjkToRAS(bgIjk, bgDims);
  const sr = new SliceRenderer(gpu, "rgba8unorm");
  sr.setVolume(patientToTextureFromIjkToRAS(bgIjk, bgDims), lo, hi);
  sr.setTextures(scalarTex);
  sr.setWindowLevel(1, 0.5);
  sr.setPlane("axial", 0.5);
  sr.setOverlayOpacity(1); sr.setOutlineOpacity(0);
  sr.setLabelOverlay(bakerA.labelTexture(), palTexA, patientToTextureFromIjkToRAS(bgIjk, bgDims));
  sr.setLabelOverlayB(bakerB.labelTexture(), palTexB, patientToTextureFromIjkToRAS(bIjk, bDims), 1, 0);
  const W = 256, H = 64;
  const tally = async () => {
    const px = await sr.renderToRGBA(W, H);
    const t = { red: 0, blue: 0, yellow: 0, black: 0, gray: 0 };
    for (let i = 0; i < W * H; i++) {
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      if (r > 140 && g < 90 && b < 90) t.red++;
      else if (b > 140 && r < 90 && g < 90) t.blue++;
      else if (r > 200 && g > 200 && b < 60) t.yellow++;
      else if (r < 10 && g < 10 && b < 10) t.black++;
      else t.gray++;
    }
    return t;
  };
  const before = await tally();
  sr.setBackground(1, 1, 0);
  const afterBg = await tally();
  sr.setSlab(6, "max");
  const afterSlab = await tally();
  // the 3D quad texture: outside alpha must be 0 even with a letterbox color
  const tex = dev.createTexture({ size: [W, H], format: "rgba8unorm", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  sr.setSlab(0, "single");
  const k = Math.SQRT1_2; sr.setBasis("axial", { uDir: [-1, 0, 0], vDir: [0, k, k], nDir: [0, -k, k] });
  sr.renderPatientFrameInto(tex.createView(), W, H);
  const bpr = Math.ceil(W * 4 / 256) * 256;
  const buf = dev.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = dev.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr, rowsPerImage: H }, [W, H]);
  dev.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const p = new Uint8Array(buf.getMappedRange());
  let a0 = 0, a255 = 0, a0yellow = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * bpr + x * 4; if (p[o + 3] === 0) { a0++; if (p[o] > 200 && p[o + 1] > 200) a0yellow++; } else if (p[o + 3] === 255) a255++; }
  buf.unmap();
  console.log(JSON.stringify({ before, afterBg, afterSlab, quad: { a0, a255, a0yellow }, errs: errs.length }));
  assert(before.red > 0 && before.blue > 0, "both overlays drawn to begin with");
  assertEquals([afterBg.red, afterBg.blue], [before.red, before.blue], "setBackground moved an overlay");
  assertEquals([afterSlab.red, afterSlab.blue], [before.red, before.blue], "setSlab moved an overlay");
  assert(afterBg.yellow > 0, "the letterbox color shows outside the volume");
  assert(a0 > 0, "the oblique quad has transparent corners");
  assertEquals(a0yellow, 0, "a transparent corner carries the letterbox color");
  assertEquals(errs, [], "GPU errors");
} });
