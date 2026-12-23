// THE SEGMENTATION FILE READ ON A HELPER THREAD (seg-nrrd.ts readSegNrrd; critic 2026-11-22,
// qa/2026-11-22-io-module-second-step.md, finding 5): the server's own thread keeps answering. One file a worker; the label
// maps go back without a copy.

import { readSegNrrdHere } from "./seg-nrrd.ts";

const me = globalThis as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, t?: Transferable[]): void };

me.onmessage = async (e: MessageEvent<{ file: string; grid: { dims: [number, number, number]; ijkToRAS: number[] } }>) => {
  try {
    const r = await readSegNrrdHere(e.data.file, e.data.grid);
    me.postMessage(r, r.ok ? r.layers.map((l) => l.buffer as ArrayBuffer) : []);
  } catch (err) {
    console.error(`seg.nrrd ${e.data.file}: ${(err as Error).message}`);
    me.postMessage({ ok: false, why: "The segmentation's file could not be read." });
  }
};
