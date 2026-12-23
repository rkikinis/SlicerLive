// ONE PIECE OF A WORKING COPY REPACKED FOR STEVE'S FORMAT, ON A HELPER THREAD (step 5 piece 8b; Ron, 2026-11-20: "1 yes",
// the pieces on eight threads, measured 8.5 s instead of 61.8 s for the heart's 720). A working copy keeps each piece raw,
// named by the sha256 of the raw bytes and stored zstd-packed (convert.ts); Steve Pieper's reader inflates every piece
// (albula/steve/render/zarr.ts:117) and checks each against its name (logic/mrcom/read.ts:295-301), so the piece travels
// zlib-deflated, named by the sha256 of the deflated bytes. The raw piece is checked against its own name first: a damaged
// copy is said, never packed.

import * as zlib from "node:zlib";

const me = globalThis as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, t?: Transferable[]): void };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unzstd = (b: Uint8Array) => new Uint8Array((zlib as unknown as { zstdDecompressSync(b: Uint8Array): Uint8Array }).zstdDecompressSync(b));

me.onmessage = async (e: MessageEvent<{ id: number; file: string; rawHash: string }>) => {
  const { id, file, rawHash } = e.data;
  try {
    const raw = unzstd(await Deno.readFile(file));
    if ("sha256-" + hex(await crypto.subtle.digest("SHA-256", raw as Uint8Array<ArrayBuffer>)) !== rawHash) {
      me.postMessage({ id, error: `DAMAGED: ${file} does not match its own name` });
      return;
    }
    const bytes = new Uint8Array(zlib.deflateSync(raw));
    const hash = "sha256-" + hex(await crypto.subtle.digest("SHA-256", bytes));
    me.postMessage({ id, hash, bytes, raw: raw.byteLength }, [bytes.buffer]);
  } catch (err) {
    me.postMessage({ id, error: (err as Error).message });
  }
};
