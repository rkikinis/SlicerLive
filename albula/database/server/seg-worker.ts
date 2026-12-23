// ONE SEGMENTATION OF A SCENE MADE INTO STEVE'S PIECES, ON A HELPER THREAD (step 5 piece 8b; Ron, 2026-11-20, decision 2:
// "A", segmentations travel in the scene's file, lossless). Since 2026-12-13 (the critic of the comma and the SEG reader,
// finding 6) its DICOM SEG file is read by the I/O module's reader before it comes here (scene-file.ts, as an opening reads
// it: a file off its scan's voxels refused in the same words, not folded as version 1's reader here did); this thread is
// handed the label maps (lossless: a further map where segments overlap) and packs each by version 1's packer
// (logic/ingest.ts volumeToZarr, deflated pieces named by the sha256 of their packed bytes: the way Steve's reader reads
// them), with the file itself, deflated.

import * as zlib from "node:zlib";

const me = globalThis as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, t?: Transferable[]): void };
// deno-lint-ignore no-explicit-any
type Any = any;
const hex = (x: ArrayBuffer) => [...new Uint8Array(x)].map((v) => v.toString(16).padStart(2, "0")).join("");
const at = (p: string) => new URL(`../../../${p}`, import.meta.url).href;

me.onmessage = async (e: MessageEvent<{ file: string; dims: [number, number, number]; layers: Uint8Array[] }>) => {
  const { file, dims, layers } = e.data;
  try {
    const [ingest]: Any[] = await Promise.all(["logic/ingest.ts"].map((p) => import(at(p))));
    const b = await Deno.readFile(file);
    const packed: { zarr: Any; blobs: [string, Uint8Array][] }[] = [];
    for (const l of layers) {
      const z = await ingest.volumeToZarr(l, dims, "|u1", { compressor: "deflate" });
      packed.push({ zarr: { shape: z.desc.shape, chunks: z.desc.chunks, chunkGrid: z.desc.chunkGrid, dtype: z.desc.dtype, chunkHashes: z.desc.chunkHashes }, blobs: [...z.blobs] });
    }
    // ITS OWN DICOM FILE, deflated and named by the sha256 of the deflated bytes as every piece is (Ron, 2026-11-20: "Carry
    // them"): a database that does not hold it takes it in as it was (scene-file-open.ts).
    const deflated = new Uint8Array(zlib.deflateSync(b));
    const dicom = { hash: "sha256-" + hex(await crypto.subtle.digest("SHA-256", deflated)), bytes: deflated };
    const transfer = [...packed.flatMap((p) => p.blobs.map(([, x]) => x.buffer as ArrayBuffer)), deflated.buffer as ArrayBuffer];
    me.postMessage({ layers: packed, dicom }, [...new Set(transfer)]);
  } catch (err) {
    me.postMessage({ error: (err as Error).message });
  }
};
