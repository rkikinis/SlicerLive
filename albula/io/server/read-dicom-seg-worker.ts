// THE DICOM SEGMENTATION READ ON A HELPER THREAD (read-dicom-seg.ts). Version 2's copy of what the Databases module's
// seg-read-worker.ts did (2026-11-21, step 6 piece 1), now over the Format repository's own reader (dicom-seg-read.ts).

import { decodeSegmentation, NotOnScanVoxels } from "./dicom-seg-read.ts";
import type { DicomSegRead } from "./declaration.ts";

const me = globalThis as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, t?: Transferable[]): void };

me.onmessage = async (e: MessageEvent<{ file: string; grid: { dims: [number, number, number]; ijkToRAS: number[]; slices?: number[][] } }>) => {
  const { file, grid } = e.data;
  const t0 = performance.now();
  let answer: DicomSegRead;
  try {
    let b: Uint8Array;
    try { b = await Deno.readFile(file); } catch (e) {
      // Missing only when it is not there; any other failure said as such, and logged (the 4b-1 critic, finding 7).
      if (e instanceof Deno.errors.NotFound) { me.postMessage({ ok: false, why: "Its file is missing from the database's folder." }); return; }
      console.error(`DICOM segmentation ${file}: ${(e as Error).message}`);
      me.postMessage({ ok: false, why: "Its file could not be read." });
      return;
    }
    const all = await decodeSegmentation(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, grid, undefined, { layered: true });
    const layers: Uint8Array[] = all.layers ?? [all.lab];
    if (!layers.length) { me.postMessage({ ok: false, why: "Its file could not be read." }); return; }
    const colors = new Map<number, number[]>(all.colors.map(([n, r, g, bl]) => [n, [r, g, bl]]));
    const numbers = [...new Set([...Object.keys(all.names).map(Number), ...colors.keys()])].sort((a, b) => a - b);
    const notes: string[] = [];
    if (all.framesOutside > 0) notes.push(`${all.framesOutside} of its slices lie outside its scan and are not shown`);
    if (!all.layers && all.overlapVoxels > 0) notes.push(`its file's slices overlap (${all.overlapVoxels} voxels); where they do, only the later one is shown`);
    if (all.geometry?.orientation === "assumed" || all.geometry?.spacing === "assumed") notes.push("its file does not say how its slices lie, so where it is drawn is a guess");
    const structures = numbers.map((n) => ({
      value: n, label: String(all.names[n] ?? `Structure ${n}`), codes: (all.fileCodes?.[n] ?? {}) as Record<string, { scheme: string; value: string; meaning?: string }>,
      color: colors.get(n) ?? [0.5, 0.5, 0.5], empty: all.emptySegments.includes(n), ...(all.networkNames?.[n] ? { networkName: all.networkNames[n] } : {}),
    }));
    answer = { ok: true, layers, structures, notes, ...(all.algorithmName ? { algorithmName: all.algorithmName } : {}),
      ...(all.referencedSeriesUID ? { referencedSeriesUID: all.referencedSeriesUID } : {}), ...(all.writtenBy ? { writtenBy: all.writtenBy } : {}),
      ...(all.sopClassUID ? { sopClassUID: all.sopClassUID } : {}), ...(all.sopInstanceUID ? { sopInstanceUID: all.sopInstanceUID } : {}),
      ms: Math.round(performance.now() - t0) };
    me.postMessage(answer, [...new Set(layers.map((l) => l.buffer as ArrayBuffer))]);
  } catch (err) {
    // NOT ON THE SCAN'S VOXELS (SEGMENTATION-OWN-GRID-PLAN.md piece 2): refused in the reader's own words, which say why.
    if (err instanceof NotOnScanVoxels) { me.postMessage({ ok: false, why: err.message }); return; }
    console.error(`DICOM segmentation ${file}: ${(err as Error).message}`);
    me.postMessage({ ok: false, why: "Its file could not be read." });
  }
};
