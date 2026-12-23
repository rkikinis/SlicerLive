// UNPACKING A COPY'S PIECES IN HELPER THREADS (Ron, 2026-11-14: "Parallelize wherever it gains us something"; the frozen
// app unpacks with a pool of workers, render/zarr-copy.ts, 8 measured as fast as 10 on a 10-core machine). Each worker
// fetches one piece, unpacks it (zstd) and checks it against its name (SHA-256); in the app, where the volume is in memory
// shared with the helpers, it puts the piece in place itself; otherwise it hands the raw bytes back without a copy and the
// page puts them in place (zarr-copy.ts). It also takes a shared scan's fingerprint (fingerprint.ts). Measured on the 836 MB CT before this: the unpacking was 1.25-1.29 s
// on the page's own thread (WORKING-STATE.md, 11-14). Page code: no Deno; the worker is unpack-worker.ts.

/** One piece: its address, its size unpacked, and its name (the hash of its bytes). The raw bytes and the packed size, or a
 *  refusal. */
export type Unpacker = (url: URL, rawSize: number, hash: string, into?: Into) => Promise<{ raw?: Uint8Array; packed: number; lo?: number; hi?: number }>;

/** Where a helper puts the piece itself, when the volume is in memory the page and the helpers share (the page isolated
 *  from other sites, server.ts): the volume, its type (the copy's), its size, the piece's size and its corner. */
export interface Into { buffer: SharedArrayBuffer; dtype: string; dims: number[]; chunk: number[]; at: number[] }

interface Reply { id: number; raw?: ArrayBuffer; placed?: boolean; packed?: number; hash?: string; error?: string; lo?: number; hi?: number }

/** A pool of `n` workers started from `script`, kept for the page's life; a piece goes to the least busy one. A worker
 *  that fails ends every request waiting on it with its error, and is started again for the next. */
export function workerUnpacker(script: URL, n: number): Unpacker & { fingerprint(v: ArrayBufferView): Promise<string> } {
  const pool: { w: Worker; busy: number; pending: Map<number, { ok: (r: { raw?: Uint8Array; packed: number; hash?: string; lo?: number; hi?: number }) => void; no: (e: Error) => void }> }[] = [];
  let next = 0;
  const start = (slot: number) => {
    const w = new Worker(script, { type: "module" });
    const p = { w, busy: 0, pending: new Map() };
    w.onmessage = (e: MessageEvent<Reply>) => {
      const q = p.pending.get(e.data.id);
      if (!q) return;
      p.pending.delete(e.data.id);
      p.busy--;
      if (e.data.raw) q.ok({ raw: new Uint8Array(e.data.raw), packed: e.data.packed ?? 0 });
      else if (e.data.placed || e.data.hash) q.ok({ packed: e.data.packed ?? 0, hash: e.data.hash, lo: e.data.lo, hi: e.data.hi });
      else q.no(new Error(e.data.error ?? "A piece of the copy could not be unpacked."));
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      for (const q of p.pending.values()) q.no(new Error(`The unpacking helper stopped: ${e.message ?? "unknown"}.`));
      w.terminate();
      pool[slot] = undefined as unknown as typeof p;
    };
    pool[slot] = p;
    return p;
  };
  const send = (message: Record<string, unknown>) => new Promise<{ raw?: Uint8Array; packed: number; hash?: string; lo?: number; hi?: number }>((ok, no) => {
    let best = -1;
    for (let i = 0; i < n; i++) {
      const p = pool[i] ?? start(i);
      if (best < 0 || p.busy < pool[best].busy) best = i;
    }
    const p = pool[best], id = ++next;
    p.busy++;
    p.pending.set(id, { ok, no });
    p.w.postMessage({ id, ...message });
  });
  const unpack = ((url: URL, rawSize: number, hash: string, into?: Into) => send({ url: url.href, rawSize, hash, into })) as Unpacker & { fingerprint(v: ArrayBufferView): Promise<string> };
  // A scan's fingerprint in a helper (fingerprint.ts): only for memory shared with the helpers.
  unpack.fingerprint = async (v) => (await send({ fingerprint: { buffer: v.buffer, offset: v.byteOffset, length: v.byteLength } })).hash!;
  return unpack;
}
