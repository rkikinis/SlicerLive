// A SCAN'S WORKING COPY AS AN NRRD FILE (the I/O module, 2026-11-22; Ron, 15:17, "Yes D"): the header (nrrd.ts) and the
// voxels read slab by slab from the working copy (the core's reader, core/zarr-copy.ts), as a stream, raw or packed (gzip
// on a helper thread, gzip-worker.ts: moved here with Load / Save's Save as… NRRD, which now asks for it). Asked by Load /
// Save (Save as… NRRD) and by the AI segmentations module (the scan sent to haversack). The working copy's folder is the
// asker's (Databases finds it); this reads that folder alone.

import { copyVolumeInfo, readCopySlabs } from "../../core/zarr-copy.ts";
import { nrrdHeader } from "./nrrd.ts";

/** Gzip as a stream, compressed on a helper thread (gzip-worker.ts): the server's own thread stays free to answer
 *  while a large packed NRRD is written (Ron, 2026-11-15: "Helper sounds good"). */
function gzipOnHelper(): TransformStream<Uint8Array, Uint8Array> {
  // THE HELPER STARTS AT THE FIRST BYTES AND ENDS WITH THE STREAM, HOWEVER IT ENDS (critic 2026-11-22,
  // qa/2026-11-22-io-module-second-step.md, finding 1: a stream stopped part way crashed the server, "Readable stream is
  // unavailable", when the helper's next bytes came; one never read kept its helper for good). Nothing is handed on after
  // the stream is stopped or has failed.
  let worker: Worker | undefined;
  let out!: TransformStreamDefaultController<Uint8Array>;
  let over = false;
  let taken: (() => void) | undefined, finished: (() => void) | undefined, failed: ((e: Error) => void) | undefined;
  const stop = () => { over = true; worker?.terminate(); worker = undefined; };
  const fail = (e: Error) => { if (over) return; stop(); failed?.(e); try { out.error(e); } catch { /* already over */ } };
  const helper = () => {
    if (worker) return worker;
    const w = new Worker(new URL("./gzip-worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<{ out?: Uint8Array; taken?: boolean; done?: boolean; error?: string }>) => {
      if (over) return;
      // The reader gone (the stream stopped): the helper ends and the step waiting is let go, not failed (a failure no one
      // is left to hear was the crash).
      if (e.data.out) { try { out.enqueue(e.data.out); } catch { stop(); const t = taken ?? finished; taken = finished = undefined; t?.(); } }
      else if (e.data.taken) { const t = taken; taken = undefined; t?.(); }
      else if (e.data.done) { stop(); finished?.(); }
      else if (e.data.error) fail(new Error(e.data.error));
    };
    w.onerror = (e) => { e.preventDefault(); fail(new Error(e.message)); };
    return worker = w;
  };
  // `cancel` (the stream stopped by its reader) is Deno's and the current streams standard's; the page's library of types
  // (browser-tests.deno.json, as CRITIC.md runs single tests) does not name it yet, so the transformer is typed with it here
  // (the critic of 2026-12-13, comma and SEG reader, the note on the brief).
  const transformer: Transformer<Uint8Array, Uint8Array> & { cancel?: (reason?: unknown) => void } = {
    start(c) { out = c; },
    transform(chunk) {
      if (over) return Promise.reject(new Error("The stream was stopped."));
      return new Promise<void>((ok, no) => { taken = ok; failed = no; helper().postMessage({ chunk }, [chunk.buffer as ArrayBuffer]); });
    },
    flush() {
      if (over) return;
      return new Promise<void>((ok, no) => { finished = ok; failed = no; helper().postMessage({ end: true }); });
    },
    cancel() { stop(); },
  };
  return new TransformStream<Uint8Array, Uint8Array>(transformer);
}

/** Volume `frame` of the working copy in `copyFolder` (a series' `.zarr` folder) as an NRRD file: its name, the stream of its
 *  bytes, and their number when not packed (an upload says it before it starts). A failure to read the copy aborts the
 *  stream with the reader's own error (the asker says it in its words). Refused in words when the copy cannot be read. */
export async function copyAsNrrd(copyFolder: string, frame: number, opts: { gzip?: boolean } = {}): Promise<{ ok: true; name: string; length?: number; stream: ReadableStream<Uint8Array> } | { ok: false; why: string }> {
  const copy = new URL(`file://${copyFolder.replace(/\/+$/, "").split("/").map(encodeURIComponent).join("/")}/`);
  let info: Awaited<ReturnType<typeof copyVolumeInfo>>;
  try { info = await copyVolumeInfo(copy, frame); } catch (e) {
    console.error(`NRRD of ${copyFolder} #${frame}: ${(e as Error).message}`);
    return { ok: false, why: "Its working copy could not be read." };
  }
  let header: Uint8Array;
  try { header = nrrdHeader(info, { encoding: opts.gzip ? "gzip" : "raw" }); } catch (e) {
    return { ok: false, why: `An NRRD file cannot hold it (${(e as Error).message}).` };
  }
  // The voxels, slab by slab (backpressure: a slab is read when the last is taken).
  const voxels = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: 1 });
  const w = voxels.writable.getWriter();
  void (async () => {
    try {
      await readCopySlabs(copy, frame, async (v) => { await w.write(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); });
      await w.close();
    } catch (e) {
      await w.abort(e).catch(() => {});
    }
  })();
  const data: ReadableStream<Uint8Array> = opts.gzip ? voxels.readable.pipeThrough(gzipOnHelper()) : voxels.readable;
  async function* all() {
    yield header;
    for await (const c of data) yield c;
  }
  const bytesPer = Number(/\d+$/.exec(info.dtype)?.[0] ?? 0);
  const length = opts.gzip || !bytesPer ? undefined : header.byteLength + info.dims[0] * info.dims[1] * info.dims[2] * bytesPer;
  // Each volume of a series by its own name (finding 9: every volume had the series' name).
  return { ok: true, name: info.label ? `${info.name} · ${info.label}` : info.name, ...(length !== undefined ? { length } : {}), stream: ReadableStream.from(all()) };
}
