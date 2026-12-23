// THE COMPRESSION OF A PACKED NRRD, ON A HELPER THREAD (Ron, 2026-11-15: "Helper sounds good"; the critic of Save as…,
// qa/2026-11-15-save-as-files.md, finding 3: compressed on the server's own thread, the 836 MB CT's 34 s save kept the
// server from answering for up to 3 s at a time). Chunks come in as messages, each acknowledged when taken (so the
// server sends no faster than this compresses); the compressed bytes go back as messages; "end" finishes the stream.

// The worker's own global, typed here as unpack-worker.ts does (a library reference would undo the page/Deno split of
// the type check).
const me = globalThis as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, t?: Transferable[]): void };

const cs = new CompressionStream("gzip");
const w = cs.writable.getWriter();
(async () => {
  try {
    for await (const c of cs.readable as ReadableStream<Uint8Array>) me.postMessage({ out: c }, [c.buffer as ArrayBuffer]);
    me.postMessage({ done: true });
  } catch (e) {
    me.postMessage({ error: (e as Error).message });
  }
})();
me.onmessage = async (e: MessageEvent<{ chunk?: Uint8Array; end?: boolean }>) => {
  try {
    if (e.data.chunk) { await w.write(e.data.chunk as Uint8Array<ArrayBuffer>); me.postMessage({ taken: true }); }
    else if (e.data.end) await w.close();
  } catch (err) {
    me.postMessage({ error: (err as Error).message });
  }
};
