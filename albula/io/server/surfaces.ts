// A SEGMENTATION'S SURFACES AS ONE STL OR OBJ FILE (the I/O module, step 6 piece 5d; version 1's render/surface-export.ts
// surfaceFile and sceneSurfaceFile, at the branch v1, on the server). Ron, 2026-10-21: surfaces are only exported, not
// drawn; 2026-10-22: "Closed, for 3D printing" (caps where the scan cuts a structure off: the label map padded with one
// voxel of background, close-labels.ts), and "Everything shown in 3D" as one file (several parts). STL: one surface set,
// its header naming the file; OBJ: one named, colored object per structure ("segmentation · structure" when there are
// several parts). Coordinates in LPS millimeters (surface-files.ts). One part at a time, each in its own worker.

import { padLabels } from "./close-labels.ts";
import { objHead, stlHead } from "./surface-files.ts";
import type { SurfaceJob, SurfaceReply } from "./surface-worker.ts";

/** One segmentation's part of the file: its label map on its grid (x fastest), the structures to make (shown ones), and
 *  a prefix for their names when the file holds several segmentations. */
export interface SurfacePart { labels: Uint8Array; dims: [number, number, number]; ijkToRAS: number[]; structures: { label: number; name: string; color?: number[] }[]; prefix?: string }

export type SurfacesWritten = { ok: true; chunks: Uint8Array[]; structures: number; triangles: number; ms: number } | { ok: false; why: string };

/** One part, made in a worker of its own. */
function makePart(signal: AbortSignal | undefined, job: SurfaceJob): Promise<Extract<SurfaceReply, { chunks: ArrayBuffer[] }>> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./surface-worker.ts", import.meta.url), { type: "module" });
    // STOP (version 1's "Stop making the surfaces; nothing is saved"): the worker ended.
    signal?.addEventListener("abort", () => { w.terminate(); reject(new Error("stopped")); }, { once: true });
    w.onmessage = (e: MessageEvent<SurfaceReply>) => { w.terminate(); "error" in e.data ? reject(new Error(e.data.error)) : resolve(e.data); };
    w.onerror = (e) => { e.preventDefault(); w.terminate(); reject(new Error(e.message || "the surface worker failed")); };
    w.postMessage(job, [job.lab]);
  });
}

/** The surfaces of the parts given, as one file named `name`. Nothing to make (no voxels in the structures): refused. */
export async function writeSurfaces(parts: SurfacePart[], o: { format: "stl" | "obj"; name: string; closed: boolean; signal?: AbortSignal }): Promise<SurfacesWritten> {
  const t0 = performance.now();
  const chunks: Uint8Array[] = [];
  let structures = 0, triangles = 0, vertices = 0;
  for (const p of parts) {
    if (!p.structures.length) continue;
    if (o.signal?.aborted) return { ok: false, why: "Cancelled; nothing was saved." };
    // One array of its own for the worker (handed over, not copied again): the padded one, or a copy of a view.
    const g = o.closed ? padLabels(p.labels, p.dims, p.ijkToRAS) : { lab: p.labels.slice(), dims: p.dims, ijkToRAS: p.ijkToRAS };
    const lab = g.lab.byteOffset === 0 && g.lab.byteLength === g.lab.buffer.byteLength ? g.lab : g.lab.slice();
    let r: Awaited<ReturnType<typeof makePart>>;
    try {
      r = await makePart(o.signal, { lab: lab.buffer as ArrayBuffer, dims: g.dims, ijkToRAS: g.ijkToRAS, only: p.structures.map((s) => s.label), format: o.format, name: o.name,
        structures: p.structures.map((s) => ({ ...s, name: p.prefix ? `${p.prefix} · ${s.name}` : s.name })), vertexOffset: vertices });
    } catch (e) {
      if (o.signal?.aborted) return { ok: false, why: "Cancelled; nothing was saved." };
      return { ok: false, why: `The surfaces could not be made: ${(e as Error).message}` };
    }
    chunks.push(...r.chunks.map((b) => new Uint8Array(b)));
    structures += r.structures; triangles += r.triangles; vertices += r.vertices;
  }
  if (!structures) return { ok: false, why: "The structures chosen have no voxels, so there are no surfaces to save." };
  chunks.unshift(o.format === "stl" ? stlHead(o.name, triangles) : objHead(o.name));
  return { ok: true, chunks, structures, triangles, ms: Math.round(performance.now() - t0) };
}
