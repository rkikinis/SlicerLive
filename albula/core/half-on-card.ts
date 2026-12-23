// A SCAN MADE HALF-FLOATS ON THE GRAPHICS CARD (Ron, 2026-11-14: "do both", the second of two steps of about half a second
// on the 836 MB CT): the voxels go to the card as they are, 32 MB of slices at a time, and the card writes each slice into
// the scan's 16-bit half-float texture (core.ts texture). The page's thread only copies bytes; before, it converted every
// voxel itself (0.6-0.9 s of the CT's hand-over). One computing pass per slab writes the half-floats (pack2x16float) into a
// buffer laid out as the texture's rows, copied into the texture. (Drawing each slice in a pass of its own, tried first,
// left WebKit's page memory up in the memory test, 2 runs of 3; 709 passes for the CT.) For 16-bit whole numbers and
// 32-bit floats, the kinds of almost every scan; any other kind, or an engine that refuses, is converted by the page as
// before (core.ts). Whole numbers up to 2048 are exact either way. Page code: no Deno.

const WGSL = /* wgsl */ `
struct U { nx: u32, rows: u32, kind: u32, rowWords: u32 };
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> u: U;
fn value(i: u32) -> f32 {
  if (u.kind == 2u) { return bitcast<f32>(src[i]); }
  let h = (src[i >> 1u] >> ((i & 1u) * 16u)) & 0xffffu;
  if (u.kind == 0u) { return f32(bitcast<i32>(h << 16u) >> 16u); }
  return f32(h);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let pair = g.x; let row = g.y;
  if (row >= u.rows || pair * 2u >= u.nx) { return; }
  let i = row * u.nx + pair * 2u;
  let b = select(0.0, value(i + 1u), pair * 2u + 1u < u.nx);
  // Held at the largest half-float, as core.ts halfBits (beyond it pack2x16float's result is not defined by WGSL).
  dst[row * u.rowWords + pair] = pack2x16float(clamp(vec2f(value(i), b), vec2f(-65504.0), vec2f(65504.0)));
}`;

/** Which kinds the card converts: 0 signed 16-bit, 1 unsigned 16-bit, 2 32-bit float. */
export function cardKind(v: ArrayBufferView): number | undefined {
  return v instanceof Int16Array ? 0 : v instanceof Uint16Array ? 1 : v instanceof Float32Array ? 2 : undefined;
}

const pipelines = new WeakMap<GPUDevice, { pipeline: GPUComputePipeline; layout: GPUBindGroupLayout }>();
function pipelineFor(device: GPUDevice) {
  let p = pipelines.get(device);
  if (!p) {
    const layout = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
    ] });
    const pipeline = device.createComputePipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      compute: { module: device.createShaderModule({ code: WGSL }), entryPoint: "main" },
    });
    pipelines.set(device, p = { pipeline, layout });
  }
  return p;
}

/** Two transfer buffers per device, kept and reused (2026-11-14: a pair made and destroyed for every load made WebKit's
 *  graphics memory creep up in the memory test, 18.6 to 32.1 MB over 20 loads), grown when a larger slab comes; and one
 *  hand-over at a time per device, so the two are never shared by two scans at once. */
const transfers = new WeakMap<GPUDevice, { slots: Record<string, GPUBuffer | undefined>[]; queue: Promise<unknown> }>();
function slot(device: GPUDevice, i: number, want: Record<string, { bytes: number; usage: number }>) {
  const s = transfers.get(device)!.slots[i];
  for (const [name, w] of Object.entries(want)) {
    if (!s[name] || s[name]!.size < w.bytes) { s[name]?.destroy(); s[name] = device.createBuffer({ size: w.bytes, usage: w.usage }); }
  }
  return s as Record<string, GPUBuffer>;
}

/** Fills `texture` (r16float, 3D) from `voxels` on the card, one computing pass per slab, the next slab written while the
 *  card works on the one before. "done"; "gone" if `gone()` turned true meanwhile; "not here" if this engine refused the
 *  first slab (nothing else was written: the caller converts on the page). */
export function fillOnCard(device: GPUDevice, texture: GPUTexture, voxels: ArrayBufferView, dims: [number, number, number],
  gone: () => boolean): Promise<"done" | "gone" | "not here"> {
  if (!transfers.has(device)) transfers.set(device, { slots: [{}, {}], queue: Promise.resolve() });
  const t = transfers.get(device)!;
  const run = t.queue.then(() => fill(device, texture, voxels, dims, gone));
  t.queue = run.catch(() => {});
  return run;
}

async function fill(device: GPUDevice, texture: GPUTexture, voxels: ArrayBufferView, dims: [number, number, number],
  gone: () => boolean): Promise<"done" | "gone" | "not here"> {
  const kind = cardKind(voxels);
  if (kind === undefined) return "not here";
  const [nx, ny, nz] = dims, bpe = kind === 2 ? 4 : 2;
  const { pipeline, layout } = pipelineFor(device);
  const row = Math.ceil((nx * 2) / 256) * 256;
  // A slab: at most 32 MB of slices, and at most 65,535 rows (the largest dispatch in one direction).
  const per = Math.min(nz, Math.max(1, Math.floor((32 << 20) / (nx * ny * Math.max(bpe, row / nx)))), Math.max(1, Math.floor(65535 / ny)));
  const bytes = new Uint8Array(voxels.buffer, voxels.byteOffset, voxels.byteLength);
  const shared = typeof SharedArrayBuffer === "function" && voxels.buffer instanceof SharedArrayBuffer;
  let before: Promise<void> | undefined;
  for (let z = 0, i = 0; z < nz; z += per, i ^= 1) {
    const n = Math.min(per, nz - z), size = n * ny * nx * bpe, padded = Math.ceil(size / 4) * 4;
    const b = slot(device, i, {
      src: { bytes: Math.ceil((per * ny * nx * bpe) / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST },
      dst: { bytes: per * ny * row, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC },
      uniforms: { bytes: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST },
    });
    // Written through the queue, not mapped (a mapped buffer kept the page's memory up after a load in WebKit); the queue
    // takes it after the card has finished with what was submitted before.
    const from = bytes.subarray(z * ny * nx * bpe, z * ny * nx * bpe + size);
    if (size === padded && !shared) device.queue.writeBuffer(b.src, 0, from as Uint8Array<ArrayBuffer>);
    else { const own = new Uint8Array(padded); own.set(from); device.queue.writeBuffer(b.src, 0, own); }
    device.queue.writeBuffer(b.uniforms, 0, new Uint32Array([nx, n * ny, kind, row / 4]));
    const group = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: b.src } }, { binding: 1, resource: { buffer: b.dst } }, { binding: 2, resource: { buffer: b.uniforms } }] });
    if (before) await before;
    if (gone()) return "gone";
    const first = z === 0;
    if (first) device.pushErrorScope("validation");
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil(Math.ceil(nx / 2) / 64), n * ny);
    pass.end();
    enc.copyBufferToTexture({ buffer: b.dst, bytesPerRow: row, rowsPerImage: ny }, { texture, origin: [0, 0, z] }, [nx, ny, n]);
    device.queue.submit([enc.finish()]);
    if (first && await device.popErrorScope()) return "not here";
    before = device.queue.onSubmittedWorkDone();
  }
  if (before) await before;
  return gone() ? "gone" : "done";
}
