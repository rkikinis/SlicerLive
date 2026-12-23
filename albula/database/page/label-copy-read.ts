// A SEGMENTATION'S WORKING COPY READ BY THE PAGE (Albula version 2, 2026-11-24; LABELS-COPY-PLAN.md, step 2; Ron: "They
// just want the data on the screen. FAST!"). The copy's record, then the pieces it lists, each fetched, unpacked and
// checked against its name, by the page's helper threads when it has them (core/unpack.ts, the scans' own; the copy's
// form is the Databases module's, shared/label-copy-form.ts, and so is this reader: the step's critic, finding 10), and placed
// into a fresh empty label map: the pieces a copy does not list are empty, so the map starts empty and is never a spare
// handed back (a scan's copy lists every piece; a label copy most often a quarter of them). Plain memory, not shared
// with the helpers: a label map goes on to the Segmentations module and the graphics card as it always has.
//
// A copy that is damaged (its record, a list of pieces that is not the one written, a piece that is missing or not the
// piece its name says) ends the read with an error in plain words, never with an empty place; whoever asked then reads
// the DICOM file instead (database/page/requests.ts). Whether the copy is still the one for the segmentation's file is
// the server's to judge before the page is given its address (database/server/label-copy.ts labelCopyState).
//
// With the core's zarr-copy.ts and unpack-worker.ts, a place in albula/ that fetches a copy's data. Runs in the page and
// in Deno's tests (a file: address).

import type { Unpacker } from "../../core/unpack.ts";
import { unpackHere } from "../../core/zarr-copy.ts";
import { fromOf, LABEL_CODE, LABEL_PIECE, type LabelGrid, type LabelRecord, type LabelStructure, placeLabelPiece, readLabelPieces, readLabelRecord } from "../shared/label-copy-form.ts";

/** What a label copy gives the page: what a reading of the DICOM file gives (the label maps on the grid, the structures,
 *  the notes, where the file says it came from), and how the read went. */
export interface LabelCopyRead {
  grid: LabelGrid;
  layers: Uint8Array[];
  structures: LabelStructure[];
  notes: string[];
  algorithmName?: string;
  referencedSeriesUID?: string;
  writtenBy?: string;
  sopClassUID?: string;
  sopInstanceUID?: string;
  stats: { ms: number; pieces: number; packedBytes: number };
}

const damaged = (why: string) => new Error(`This segmentation's working copy is damaged (${why}).`);
async function text(url: URL, what: string): Promise<string> {
  const r = await fetch(url).catch(() => undefined);
  if (!r?.ok) throw damaged(`${what} could not be read`);
  return await r.text();
}

/** Reads the label copy at `copy` (the address of its `.zarr` folder, ending in "/"). `unpack`: the helper threads that
 *  fetch, unpack and check each piece; without them, or when they stop, the core does the same on this thread
 *  (core/zarr-copy.ts unpackHere). `lanes`: how many pieces at once. */
export async function readLabelCopy(copy: URL, unpack?: Unpacker, lanes = 8): Promise<LabelCopyRead> {
  const t0 = performance.now();
  const r = readLabelRecord(await text(new URL("zarr.json", copy), "its record"));
  if ("damaged" in r) throw damaged(r.damaged);
  const g: LabelRecord = r.record;
  if (g.code !== LABEL_CODE) throw damaged(`it has another form, ${g.code}`);
  const dims = g.grid.dims, [nx, ny, nz] = dims, rawSize = LABEL_PIECE[0] * LABEL_PIECE[1] * LABEL_PIECE[2];
  const layers: Uint8Array[] = [];
  const jobs: { map: Uint8Array; base: URL; layer: string; key: string; hash: string }[] = [];
  for (const l of g.layers) {
    const base = new URL(`${l.name}/`, copy);
    const p = await readLabelPieces(await text(new URL("zarr.json", base), `the record of its label map ${l.name}`), g, l);
    if ("damaged" in p) throw damaged(p.damaged);
    let map: Uint8Array;
    try { map = new Uint8Array(nx * ny * nz); } catch { throw new Error(`This segmentation's label map (${nx} x ${ny} x ${nz} voxels) is too large to hold in memory here.`); }
    layers.push(map);
    for (const [key, hash] of Object.entries(p.hashes)) jobs.push({ map, base, layer: l.name, key, hash });
  }
  let next = 0, packedBytes = 0, helpersGone = false, failed = false;
  const lane = async () => {
    try { await pieces(); } catch (e) { failed = true; throw e; }
  };
  const pieces = async () => {
    for (;;) {
      // One piece refused ends the read: the others are not fetched (the step's critic, finding 13).
      const j = failed ? undefined : jobs[next++];
      if (!j) return;
      const [kk, jj, ii] = j.key.split(".");
      const url = new URL(`c/${kk}/${jj}/${ii}`, j.base);
      let got: Awaited<ReturnType<Unpacker>> | undefined;
      if (unpack && !helpersGone) {
        try { got = await unpack(url, rawSize, j.hash); } catch (e) {
          // A piece refused is the copy's fault, said below; helpers that stopped are not: the rest is read on this thread.
          if (!/helper stopped/.test((e as Error).message)) throw damaged(`piece ${j.key} of its label map ${j.layer} is missing or not the piece its name says`);
          helpersGone = true;
        }
      }
      if (!got) {
        try { got = await unpackHere(url, rawSize, j.hash); } catch { throw damaged(`piece ${j.key} of its label map ${j.layer} is missing or not the piece its name says`); }
      }
      if (!got.raw || got.raw.byteLength !== rawSize) throw damaged(`piece ${j.key} of its label map ${j.layer} did not come back whole`);
      packedBytes += got.packed;
      placeLabelPiece(j.map, dims, j.key, got.raw);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(lanes, jobs.length)) }, lane));
  const ms = performance.now() - t0;
  performance.measure?.("albula: a segmentation's copy read", { start: t0, end: performance.now(), detail: { pieces: jobs.length, packedBytes } });
  return { grid: g.grid, layers, structures: g.structures, notes: g.notes, ...fromOf(g), stats: { ms, pieces: jobs.length, packedBytes } };
}
