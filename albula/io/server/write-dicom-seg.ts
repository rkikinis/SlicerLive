// "WRITE A SEGMENTATION AS DICOM", the Format repository's service (Albula version 2, 2026-11-23; SCORES-PLAN.md piece 4a).
// The caller (the Databases module, which owns the scan's files and the database) hands the scan's own DICOM files (paths of
// the volume's instances), one label map on the scan's grid, the structures with their codes and network names, and what
// made it; it gets the file's bytes and the row its database's record needs, or why not, in words. The writing itself is
// version 1's (dicom-seg.ts).
//
// IN A PROGRAM OF ITS OWN (the 4a critic, findings 7-10): a whole-body result takes about 4 s and up to about 6 GB of memory
// at its peak (the scan's 838 MB of files are read whole by version 1's writer; measured by the critic on C3N-01524, 709
// files). On a helper thread a lack of memory ended the whole server; in a program of its own it ends that program, and the
// asker is told in words. The label map goes to it on its input (the caller's array is read, never taken); the file comes
// back through a file in the core's temporary place, which that program alone may write, and which is removed after.
// It may read files (the scan's) and write only that folder; no network, no other programs (as the converter, database/
// server/convert.ts).

import type { SegToWrite, SegWritten } from "./declaration.ts";
import { segmentationToDicomSeg } from "./dicom-seg.ts";
import { scratchTop } from "../../core/server/temporary.ts";
import { writePlace } from "../../core/server/write-place.ts";

const SETTINGS = new URL("../../../deno.jsonc", import.meta.url);

/** Writes the segmentation as a DICOM SEG, in a program of its own. */
export async function writeDicomSeg(seg: SegToWrite): Promise<SegWritten> {
  const quick = refusal(seg);
  if (quick) return { ok: false, why: quick };
  const dir = `${scratchTop()}/dicom-seg-${crypto.randomUUID()}`;
  await Deno.mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    // Started in the folder above its place, named relatively, so a comma in the path works (Ron 2026-12-12, "b"): core/server/write-place.ts.
    const wp = writePlace(dir);
    const p = new Deno.Command(Deno.execPath(), {
      args: ["run", "--no-check", "--frozen", "--config", decodeURIComponent(SETTINGS.pathname), "--allow-read", wp.flag,
        decodeURIComponent(new URL(import.meta.url).pathname), wp.toReal(dir)],
      cwd: wp.cwd, stdin: "piped", stdout: "piped", stderr: "piped",
    }).spawn();
    const { labels, ...head } = seg;
    const w = p.stdin.getWriter();
    const h = new TextEncoder().encode(JSON.stringify(head));
    const len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, h.length, true);
    try {
      await w.write(len);
      await w.write(h);
      await w.write(new Uint8Array(labels.buffer, labels.byteOffset, labels.byteLength));
      await w.close();
    } catch { /* the program ended early: its answer says why */ }
    const out = await p.output();
    const text = new TextDecoder().decode(out.stdout).trim().split("\n").pop() ?? "";
    let answer: (Omit<Extract<SegWritten, { ok: true }>, "bytes"> & { file: string }) | { ok: false; why: string } | undefined;
    try { answer = JSON.parse(text); } catch { answer = undefined; }
    if (!answer) {
      const said = new TextDecoder().decode(out.stderr).trim().slice(-600);
      console.error(`DICOM SEG writer ended (code ${out.code}): ${said}`);
      return { ok: false, why: /out of memory|heap/i.test(said)
        ? "The segmentation could not be written as DICOM: this computer ran out of memory for it. Close other programs, then save again."
        : "The segmentation could not be written as DICOM: the writing stopped. Nothing was saved." };
    }
    if (!answer.ok) return answer;
    const { file, ...rest } = answer;
    return { ...rest, bytes: await Deno.readFile(file) };
  } finally {
    await Deno.remove(dir, { recursive: true }).catch(() => {});
  }
}

/** What is refused before any work, in words. */
function refusal(seg: SegToWrite): string | undefined {
  if (!seg.sourceFiles?.length) return "The scan's own DICOM files were not found: a segmentation has to point at the images it was made on.";
  const [nx, ny, nz] = seg.dims ?? [];
  if (!(seg.labels instanceof Uint8Array) || !(nx > 0 && ny > 0 && nz > 0) || seg.labels.length !== nx * ny * nz) return "The segmentation is not on its scan's grid.";
  if (!seg.name?.trim()) return "The segmentation has no name to be saved under.";
  return undefined;
}

/** The writing itself, here (in the writer's own program). */
export async function writeDicomSegHere(seg: SegToWrite): Promise<SegWritten> {
  const t0 = performance.now();
  const quick = refusal(seg);
  if (quick) return { ok: false, why: quick };
  const sources: ArrayBuffer[] = [];
  for (const f of seg.sourceFiles) {
    try {
      const b = await Deno.readFile(f);
      sources.push(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    } catch {
      return { ok: false, why: "One of the scan's own DICOM files could not be read; nothing was written." };
    }
  }
  try {
    const made = await segmentationToDicomSeg(seg.labels, seg.dims, seg.segments, sources, {
      seriesDescription: seg.name, algorithmName: seg.algorithmName, algorithmType: seg.algorithmType, merged: seg.merged,
      sopInstanceUIDs: seg.sopInstanceUIDs, frameNumbers: seg.frameNumbers, run: seg.run, codeTables: seg.codeTables,
    });
    return {
      ok: true, bytes: made.bytes, sopClassUID: made.sopClassUID, seriesInstanceUID: made.seriesInstanceUID, sopInstanceUID: made.sopInstanceUID,
      segments: made.segments, unlistedVoxels: made.unlistedVoxels, index: made.index, ms: Math.round(performance.now() - t0),
    };
  } catch (e) {
    // Version 1's refusals are sentences for a person ("the series has 3 frames but the segmentation has 2 slices").
    return { ok: false, why: `The segmentation could not be written as DICOM: ${(e as Error).message}.` };
  }
}

// THE WRITER'S OWN PROGRAM: the job on its input (the head's length, the head, the label map), the file into the folder it
// was given, its answer (without the bytes) as the last line.
if (import.meta.main) {
  const dir = Deno.args[0];
  const all = new Uint8Array(await new Response(Deno.stdin.readable).arrayBuffer());
  const n = new DataView(all.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))) as Omit<SegToWrite, "labels">;
  const r = await writeDicomSegHere({ ...head, labels: all.subarray(4 + n) });
  if (!r.ok) console.log(JSON.stringify(r));
  else {
    const file = `${dir}/segmentation.dcm`;
    await Deno.writeFile(file, r.bytes);
    const { bytes: _bytes, ...rest } = r;
    console.log(JSON.stringify({ ...rest, file }));
  }
}
