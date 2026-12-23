// The helper thread that unpacks a copy's pieces (unpack.ts says why): fetch, unpack (zstd), check against the piece's
// name (SHA-256), and put it in place in the shared volume, or hand the raw bytes back without a copy; and a shared
// scan's fingerprint. Bundled by the build as unpack-worker.js.

// @ts-types="../vendor/zstddec/zstddec.d.mts"
import { ZSTDDecoder } from "../vendor/zstddec/zstddec.mjs";
import { fingerprint } from "./fingerprint.ts";

let decoder: Promise<ZSTDDecoder> | undefined;
const zstd = () => decoder ??= (async () => { const d = new ZSTDDecoder(); await d.init(); return d; })();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

const me = globalThis as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, t?: Transferable[]): void };
const CTORS: Record<string, new (b: ArrayBufferLike, o?: number, n?: number) => ArrayLike<number> & { set(a: ArrayLike<number>, at?: number): void; subarray(a: number, b: number): ArrayLike<number> }> = {
  "<i2": Int16Array, "<u2": Uint16Array, "|u1": Uint8Array, "|i1": Int8Array, "<f4": Float32Array, "<i4": Int32Array, "<u4": Uint32Array,
};

/** The piece into the shared volume, row by row (zarr-copy.ts place, the same arithmetic); gives back the lowest and
 *  highest value placed (the scan's value range, gathered while the rows are in hand: step 4, 2026-11-17, so a drag of
 *  window and level needs no pass of its own; 0.37-0.69 s on the 836 MB CT when made separately). */
function place(into: { buffer: SharedArrayBuffer; dtype: string; dims: number[]; chunk: number[]; at: number[] }, raw: Uint8Array): [number, number] {
  const C = CTORS[into.dtype];
  const dst = new C(into.buffer), piece = new C(raw.buffer, raw.byteOffset, raw.byteLength / (C as unknown as { BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT);
  const [nx, ny, nz] = into.dims, [cx, cy, cz] = into.chunk, [x0, y0, z0] = into.at;
  const w = Math.min(cx, nx - x0), h = Math.min(cy, ny - y0), d = Math.min(cz, nz - z0);
  let lo = Infinity, hi = -Infinity;
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) {
    const src = (z * cy + y) * cx;
    dst.set(piece.subarray(src, src + w), ((z0 + z) * ny + (y0 + y)) * nx + x0);
    for (let i = src; i < src + w; i++) { const v = piece[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  return [lo, hi];
}

me.onmessage = async (e: MessageEvent<{ id: number; url: string; rawSize: number; hash: string; into?: { buffer: SharedArrayBuffer; dtype: string; dims: number[]; chunk: number[]; at: number[] }; fingerprint?: { buffer: SharedArrayBuffer; offset: number; length: number } }>) => {
  const { id, url, rawSize, hash, into } = e.data;
  try {
    if (e.data.fingerprint) {
      const f = e.data.fingerprint;
      me.postMessage({ id, hash: await fingerprint(new Uint8Array(f.buffer, f.offset, f.length)) });
      return;
    }
    const r = await fetch(url);
    const where = new URL(url).pathname.split("/c/").pop();
    if (!r.ok) throw new Error(`A piece of the copy (${where}) could not be read (${r.status}).`);
    const packed = new Uint8Array(await r.arrayBuffer());
    const raw = (await zstd()).decode(packed, rawSize);
    if (raw.byteLength !== rawSize) throw new Error(`A piece of the copy unpacked to ${raw.byteLength} bytes, not ${rawSize}.`);
    const got = "sha256-" + hex(await crypto.subtle.digest("SHA-256", raw as Uint8Array<ArrayBuffer>));
    if (got !== hash) throw new Error(`A piece of the copy (${where}) is not the piece its name says (damaged or replaced).`);
    // Put in place here when the volume is shared; else the bytes alone handed back, exactly the piece.
    if (into) { const [lo, hi] = place(into, raw); me.postMessage({ id, placed: true, packed: packed.byteLength, lo, hi }); return; }
    const own = raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength ? raw.buffer as ArrayBuffer : raw.slice().buffer as ArrayBuffer;
    me.postMessage({ id, raw: own, packed: packed.byteLength }, [own]);
  } catch (err) {
    me.postMessage({ id, error: (err as Error).message });
  }
};
