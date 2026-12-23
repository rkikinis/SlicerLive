// SAVE AS… FOR SEGMENTATIONS, THE SERVER'S HALF (step 6 piece 5d; STEP-6.md "Piece 5d, the design"; the mockup
// mockups/save-segmentation-file-2026-11-23.html, Ron: "Build as drawn"). The page sends each segmentation's label map,
// its grid and the structures to write (a JSON head, then the maps, as a segmentation's save to a database is sent); the
// I/O module writes the file (.seg.nrrd, raw or packed; or the surfaces as one STL or OBJ, closed for 3D printing or not);
// here it is put at the top of Downloads (save-file.ts saveFile: through a hidden part file, never over a file there).

import { saveFile } from "./save-file.ts";
import { segmentationFileStem } from "../shared/file-name.ts";
import type { Catalog } from "../../catalog.ts";

export const SEG_FILE_FORMATS = ["seg-nrrd", "seg-nrrd-gz", "stl", "obj"] as const;
type Part = { labels: Uint8Array; dims: [number, number, number]; ijkToRAS: number[]; structures: { labelValue: number; name: string; color: [number, number, number] }[]; prefix?: string };

/** The request read and checked; why not, in words. */
export function readRequest(all: Uint8Array): { format: (typeof SEG_FILE_FORMATS)[number]; name: string; closed: boolean; parts: Part[] } | { why: string } {
  const bad = { why: "The segmentation sent could not be read; nothing was saved." };
  if (all.length < 4) return bad;
  const n = new DataView(all.buffer, all.byteOffset, all.byteLength).getUint32(0, true);
  if (4 + n > all.length) return bad;
  let h: Record<string, unknown>;
  try { h = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))); } catch { return bad; }
  const format = SEG_FILE_FORMATS.find((f) => f === h.format);
  if (!format || typeof h.name !== "string" || !Array.isArray(h.parts) || !h.parts.length) return bad;
  if (format.startsWith("seg-nrrd") && h.parts.length !== 1) return { why: "A .seg.nrrd holds one segmentation." };
  const parts: Part[] = [];
  let at = 4 + n;
  for (const p of h.parts as Record<string, unknown>[]) {
    const dims = p.dims, m = p.ijkToRAS;
    if (!Array.isArray(dims) || dims.length !== 3 || !dims.every((d) => Number.isInteger(d) && d > 0)) return bad;
    if (!Array.isArray(m) || m.length !== 16 || !m.every((v) => typeof v === "number" && Number.isFinite(v))) return bad;
    if (!Array.isArray(p.structures)) return bad;
    const structures: Part["structures"] = [];
    for (const x of p.structures as Record<string, unknown>[]) {
      const c = x?.color;
      if (!Number.isInteger(x?.labelValue) || (x.labelValue as number) < 1 || (x.labelValue as number) > 255 || typeof x.name !== "string") return bad;
      const color = Array.isArray(c) && c.length === 3 && c.every((v) => typeof v === "number" && v >= 0 && v <= 1) ? c as [number, number, number] : [0.5, 0.5, 0.5] as [number, number, number];
      structures.push({ labelValue: x.labelValue as number, name: x.name, color });
    }
    const count = (dims as number[]).reduce((a, b) => a * b, 1);
    if (at + count > all.length) return bad;
    // A view of the request, not a copy (the 5d-1 critic, finding 2).
    parts.push({ labels: all.subarray(at, at + count), dims: dims as [number, number, number], ijkToRAS: m as number[], structures, ...(typeof p.prefix === "string" ? { prefix: p.prefix } : {}) });
    at += count;
  }
  if (at !== all.length) return bad;
  return { format, name: h.name, closed: h.closed !== false, parts };
}

/** The file made and saved in `downloads`: its name and size, and what is in it; or the error in words. */
export function saveSegmentationFile(downloads: string, all: Uint8Array, w: { segNrrd: Catalog["write a segmentation as a .seg.nrrd file"]["run"]; surfaces: Catalog["write segmentations' surfaces as STL or OBJ"]["run"] }, signal?: AbortSignal):
  Promise<{ name: string; bytes: number; inICloud: boolean; note: string } | { error: string }> {
  // ONE AT A TIME (version 1's lane, render/surface-export.ts at v1; the 5d-1 critic, finding 4): each holds its label maps
  // and its file; two whole-body ones are never made side by side.
  const run = lane.then(() => saveNow(downloads, all, w, signal));
  lane = run.catch(() => {});
  return run;
}
let lane: Promise<unknown> = Promise.resolve();

/** A file named after a segmentation (shared/file-name.ts, where the page uses it too). */
export { segmentationFileStem };

/** THE FILE MADE, NOT WRITTEN (step 6 piece 5e): its pieces, its name and what is in it, for the page to hand to the window,
 *  which writes it where the person chose in the system's Save panel (tools/window/save-panel.ts). One at a time, in the
 *  same lane as a file written in Downloads. */
export function makeSegmentationFile(all: Uint8Array, w: Parameters<typeof saveSegmentationFile>[2], signal?: AbortSignal):
  Promise<{ chunks: Uint8Array[]; file: string; note: string; bytes: number } | { error: string }> {
  const run = lane.then(() => makeNow(all, w, signal));
  lane = run.catch(() => {});
  return run;
}

async function makeNow(all: Uint8Array, w: Parameters<typeof saveSegmentationFile>[2], signal?: AbortSignal):
  Promise<{ chunks: Uint8Array[]; file: string; note: string; bytes: number } | { error: string }> {
  if (signal?.aborted) return { error: "Cancelled; nothing was saved." };
  const r = readRequest(all);
  if ("why" in r) return { error: r.why };
  const stem = segmentationFileStem(r.name);
  let chunks: Uint8Array[], file: string, note: string;
  if (r.format === "seg-nrrd" || r.format === "seg-nrrd-gz") {
    const p = r.parts[0];
    chunks = await w.segNrrd({ labels: p.labels, dims: p.dims, ijkToRAS: p.ijkToRAS, structures: p.structures }, r.format === "seg-nrrd-gz");
    file = `${stem}.seg.nrrd`;
    note = `${p.structures.length} ${p.structures.length === 1 ? "structure" : "structures"}`;
  } else {
    const made = await w.surfaces(r.parts.map((p) => ({ labels: p.labels, dims: p.dims, ijkToRAS: p.ijkToRAS, structures: p.structures.map((s) => ({ label: s.labelValue, name: s.name, color: s.color })), ...(p.prefix ? { prefix: p.prefix } : {}) })),
      { format: r.format, name: r.name, closed: r.closed, ...(signal ? { signal } : {}) });
    if (!made.ok) return { error: made.why };
    chunks = made.chunks;
    file = `${stem}.${r.format}`;
    // Plain words (the 5d-1 critic, finding 10): how many structures, and whether closed; not the triangles.
    note = `${made.structures} ${made.structures === 1 ? "structure" : "structures"}${r.closed ? ", closed for 3D printing" : ""}`;
  }
  if (signal?.aborted) return { error: "Cancelled; nothing was saved." };
  return { chunks, file, note, bytes: chunks.reduce((a, c) => a + c.byteLength, 0) };
}

async function saveNow(downloads: string, all: Uint8Array, w: Parameters<typeof saveSegmentationFile>[2], signal?: AbortSignal):
  Promise<{ name: string; bytes: number; inICloud: boolean; note: string } | { error: string }> {
  const made = await makeNow(all, w, signal);
  if ("error" in made) return made;
  const { chunks, file, note } = made;
  try {
    // Stopped while it was made: not written (the 5d-2 critic, finding 3).
    if (signal?.aborted) return { error: "Cancelled; nothing was saved." };
    // STREAMED AS IT IS, not gathered into a Blob (Deno's Blob copies its parts: the 5d-1 critic, finding 2).
    let i = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(c) { if (i < chunks.length) c.enqueue(chunks[i++]); else c.close(); } });
    const s = await saveFile(downloads, file, stream);
    return { name: s.name, bytes: s.bytes, inICloud: s.inICloud, note };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
