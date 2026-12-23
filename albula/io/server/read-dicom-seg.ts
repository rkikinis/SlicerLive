// "READ A DICOM SEGMENTATION ONTO A SCAN'S GRID", the Format repository's service (Albula version 2, 2026-11-23; SCORES-PLAN.md
// piece 4b; the sweep's group 3). Moved from the Databases module (its seg-read-worker.ts, which loaded version 1's reader
// while running): the Databases module finds the file in its record and asks for it to be read here, beside the mark version 2
// writes (albula-private.ts) and the D50 reading. ON A HELPER THREAD (read-dicom-seg-worker.ts), as before: the server keeps
// answering. Lossless: where structures overlap, a voxel claimed a second time goes into the next label map, under the file's
// own structure number.
//
// What it gives back is what the file says, nothing decided here: each structure's number, label, codes, recommended color
// (against the white point the file's mark says) and, for a file version 2 wrote, its network name. Which name, code and
// color a structure is shown with is the Segmentations module's.

import type { DicomSegRead } from "./declaration.ts";

/** THE READER'S NAME AND NUMBER (LABELS-COPY-PLAN.md step 2). A segmentation's working copy is made from a reading by this
 *  reader and keeps the name; a copy by another is stale and made again. THE NUMBER MOVES, by hand and with its reason
 *  below, WHENEVER WHAT A READING GIVES CAN CHANGE for a file it read before: the label maps, a structure's number, label,
 *  codes or color, the notes, what it says of where the file came from (this file, its worker, dicom-seg-read.ts). */
//
// MOVED TO 2 ON 2026-12-13 (the critic of the comma and the SEG reader, finding 2; Ron, as relayed by the session that ran the critic:
// the written rule decides). A reading by 1 of a file not on its scan's voxels gave a folded or holed label map; by 2 it
// is refused, in words (SEGMENTATION-OWN-GRID-PLAN.md piece 2), and a file drawn on a gantry-tilted or unevenly spaced
// scan is placed where it was drawn (finding 1). None of the 465 saved on this computer was such a file, but a copy made by
// 1 elsewhere (another computer, a backup, another site's database) could be, and the page serves a copy valid for the
// reader's name and the grid without reading the file: so every copy by 1 is stale, and is made again by Albula's own path
// (at its start, or when the segmentation is next opened). The tests are given clones of databases holding copies of
// another reader (tools/build-lib.ts labelCopiesOfAnotherReader).
//
// MOVED TO 3 ON 2026-12-13, 10:29 by its commit (the critic of the morning fixes, finding 4; the rule above: the notes changed). A
// slice outside the scan is judged by where the file's frame sits on every path, and counted once whatever number of
// segments' frames it holds: reader 2 said "55 of its slices lie outside its scan" of an oblique or flipped file whose
// empty frames lay inside (35 copies in SlicerAlbulaMain), and counted a slice once a segment on a binary file. Every copy
// by 2 is stale and is made again by Albula's own job at its next start (465 on this computer).
//
// MOVED TO 4 ON 2026-12-13 (the critic of the afternoon fixes, finding 2; the rule above: the label maps changed). Reader 3
// judged a frame by its middle's slice: a frame crossing the scan's slices (its rows or columns along the scan's slice
// axis) whose middle lay past the scan was skipped whole, its voxels inside lost. By 4 such a frame keeps every voxel
// inside, and a frame is said to lie outside only when all of it does, on every path (a label map file off the scan's grid
// included, whose frames outside were never counted). None of the 465 copies on this computer carried an "outside" note,
// but a copy made by 3 elsewhere could have lost voxels, and the page serves a copy valid for the reader's name without
// reading the file: so every copy by 3 is stale and is made again by Albula's own job at its next start.
export const DICOM_SEG_READER = "albula-dicom-seg-4";
export const DICOM_SEG_READERS: Record<string, { since: string; why: string }> = {
  "albula-dicom-seg-1": { since: "2026-11-24", why: "The reader as it was when working copies of segmentations began (colors against the white point the file's mark says, network names, lossless further maps)." },
  "albula-dicom-seg-2": { since: "2026-12-13", why: "A file not on its scan's voxels is refused in words, not folded or holed (SEGMENTATION-OWN-GRID-PLAN.md piece 2); a file on a gantry-tilted or unevenly spaced scan is placed where it was drawn, and two frames one slice apart decide over the slice distance the file states (critic 2026-12-13, findings 1, 2 and 5)." },
  "albula-dicom-seg-3": { since: "2026-12-13", why: "A slice outside the scan is said only where the file's frame sits outside it, on every path, and once whatever number of segments it holds (the critic of the morning fixes, finding 4: reader 2's general path counted empty frames inside the scan)." },
  "albula-dicom-seg-4": { since: "2026-12-13", why: "A frame crossing the scan's slices keeps every voxel that lies inside, and a frame is said to lie outside only when all of it does (the critic of the afternoon fixes, finding 2: reader 3 judged such a frame by its middle and dropped it whole)." },
};

/** Reads the DICOM segmentation `file` onto `grid` (with `slices`, where the scan's files put its slices: dicom-seg-read.ts
 *  SegReference), on a helper thread. */
export function readDicomSeg(file: string, grid: { dims: [number, number, number]; ijkToRAS: number[]; slices?: number[][] }): Promise<DicomSegRead> {
  return new Promise((done) => {
    const w = new Worker(new URL("./read-dicom-seg-worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<DicomSegRead>) => { w.terminate(); done(e.data); };
    w.onerror = (e) => {
      e.preventDefault();
      w.terminate();
      console.error(`DICOM segmentation ${file}: ${e.message}`);
      done({ ok: false, why: "Its file could not be read." });
    };
    w.postMessage({ file, grid });
  });
}
