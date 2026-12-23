// THE SURFACES OF ONE SEGMENTATION, MADE AND WRITTEN IN A WORKER OF THEIR OWN (step 6 piece 5d; version 1's
// algorithms/surface-nets-worker.ts, its file path only): surface nets on the label map, then the STL or OBJ part written
// here, so the server's own thread never holds the meshes. Deno worker.

import { surfaceNets } from "./surface-nets.ts";
import { objVertexCount, writeObj, writeStl } from "./surface-files.ts";

export interface SurfaceJob {
  lab: ArrayBuffer; dims: [number, number, number]; ijkToRAS: number[];
  only: number[];
  format: "stl" | "obj"; name: string; structures: { label: number; name: string; color?: number[] }[];
  vertexOffset: number;
}
export type SurfaceReply = { chunks: ArrayBuffer[]; structures: number; triangles: number; vertices: number } | { error: string };

const ctx = self as unknown as { onmessage: ((e: MessageEvent<SurfaceJob>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
ctx.onmessage = (e) => {
  try {
    const j = e.data;
    const meshes = surfaceNets(new Uint8Array(j.lab), j.dims, j.ijkToRAS, { only: new Set(j.only) });
    const byLabel = new Map(j.structures.map((x) => [x.label, x]));
    const named = meshes.map((m) => ({ name: byLabel.get(m.label)?.name ?? `Segment ${m.label}`, color: byLabel.get(m.label)?.color, mesh: m }));
    const chunks = j.format === "stl" ? writeStl(meshes, { name: j.name, header: false }) : writeObj(named, { name: j.name, header: false, vertexOffset: j.vertexOffset });
    const bufs = chunks.map((c) => c.byteOffset === 0 && c.byteLength === c.buffer.byteLength ? c.buffer as ArrayBuffer : c.slice().buffer as ArrayBuffer);
    ctx.postMessage({ chunks: bufs, structures: meshes.length, triangles: meshes.reduce((n, m) => n + m.indices.length / 3, 0), vertices: objVertexCount(named) } satisfies SurfaceReply, bufs);
  } catch (err) {
    ctx.postMessage({ error: (err as Error).message } satisfies SurfaceReply);
  }
};
