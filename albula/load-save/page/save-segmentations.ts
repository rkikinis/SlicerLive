// THE SEGMENTATIONS NOT SAVED YET, WRITTEN INTO THEIR SCANS' DATABASES (Albula version 2, step 6 piece 4c-2; SCORES-PLAN.md
// in version 2's folder, "4c-2, the one save"; the mockup mockups/save-segmentation-2026-11-23.html, states 3 to 5; Ron,
// 2026-11-23, 08:56, "Save all, no question"). Page code, Load / Save's.
//
// VERSION 1 (render/demos/slicer-app.ts at the branch v1, :315-420, and its scene save's card "Save to DICOM, then the
// scene"): a segmentation was written as a DICOM file beside the scan it was drawn on, into that scan's database, and the
// scene then named it. Ron, 2026-09-20: "I say save my scene. You take care of everything else"; so Save writes those not
// saved yet first, without asking, then the scene (scene-open.ts saveOpenScene). Save to DICOM writes one, without the scene.
//
// ONE AT A TIME, in the order they were opened: the Segmentations module gives each as a save writes it (`toSave`, a copy
// of its label map), the database module writes it (its save runs as one of the database's jobs, with its memory set aside:
// database/server/save-segmentation.ts saveSegmentationAsJob), and the Segmentations module is told what it is now
// (`savedAs`). One whose scan is not in a database is left out here and named: a file's scan is put into a database before
// this runs (part 4d, file-scans.ts; `savable` counts it); a DICOM scan only looked at cannot be saved here. A write
// that fails stops the rest, which are named as not tried; what was written stays written, and the caller does not save
// the scene unless the person chooses to without it (Ron, 2026-11-23: "discard means to me: don't save").

import { hasSystemPanel } from "./system-panel.ts";
import { type OpenScan, type OpenScans, saveSegmentationInto, scratchName, segmentationsOpen, seriesForScene } from "./asks.ts";
import { canPutFileScans, isFileScan } from "./file-scans.ts";
import { renumber, sameLattice } from "../../core/lattice.ts";

/** Why one could not be written, in the database's words, and its kind (the database page's save, version 2). */
export interface SaveFailure { segmentation: string; name: string; why: string; reason?: "disk-full" | "file-missing" | "copy-missing" | "memory"; file?: string; need?: number; database: string }

/** What a save of the segmentations did: each saved (its name as stored, the database, the scan's short name), each left
 *  out with why, the first that failed, those not tried after it (their names), and notes (voxels of no structure). */
export interface SegmentationsSaved {
  saved: { segmentation: string; name: string; database: string; scan: string }[];
  leftOut: string[];
  failed?: SaveFailure;
  notTried: string[];
  notes: string[];
}

/** A scan's name without its patient and day (the AI segmentations panel's rule, its shortLabel): what the notices name. */
export function shortScanName(s: Pick<OpenScan, "seriesName" | "label" | "patient">): string {
  const parts = s.seriesName.split(" · ").filter((x) => x !== s.patient.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(x));
  const base = parts.join(" · ") || s.seriesName;
  return s.label ? `${base} · ${s.label}` : base;
}

/** The scan a segmentation lies on, when it is in a database a segmentation can be saved into; why not otherwise. */
function scanIn(open: OpenScans, scan: string): { scan: OpenScan } | { why: string } {
  const s = open.list().find((x) => x.scan === scan);
  if (!s) return { why: "the scan it was made on is not open" };
  let scratch = "";
  try { scratch = scratchName(); } catch { /* no scratch place: every database counts */ }
  if (!s.database || s.database === scratch || s.series.startsWith("file-")) {
    return { why: `it was made on ${shortScanName(s)}, which is not in a database${s.series.startsWith("file-") && !canPutFileScans() ? " (putting it into one needs the Databases module, which is switched off)" : ""}` };
  }
  return { scan: s };
}

/** CAN SAVE WRITE IT? (the 4c-2 critic, findings 5 and 6): one not saved yet whose scan is in a database, or (part 4d) whose
 *  scan was opened from a file, which Save puts into a database first. The yellow, Save to DICOM's offer and the close
 *  question count only these. */
export function savable(open: OpenScans, segmentation: string): boolean {
  const segs = segmentationsOpen();
  if ("why" in segs) return false;
  const x = segs.open.unsaved().find((y) => y.segmentation === segmentation);
  if (!x) return false;
  if ("scan" in scanIn(open, x.scan)) return true;
  const s = open.list().find((y) => y.scan === x.scan);
  return !!s && isFileScan(s) && canPutFileScans();
}

/** THE SCAN'S GRID AS THE DATABASE HOLDS IT (part 4d): a file's scan put into a database is read back from DICOM, which
 *  numbers slices that ran the other way from the other end (core/lattice.ts). The label map is renumbered onto the
 *  database's grid; any other difference is refused. Nothing to check when the grid cannot be asked (the save's own size
 *  check still holds). */
async function ontoDatabaseGrid(open: OpenScans, scan: OpenScan, labels: Uint8Array, dims: [number, number, number]): Promise<{ labels: Uint8Array; dims: [number, number, number]; ijkToRAS: number[] } | { why: string }> {
  const mine = open.volumeOf?.(scan.scan);
  if (!mine) return { why: "Its scan is no longer open. Nothing was saved." };
  let theirs: { dims: number[]; ijkToRAS: number[] } | undefined;
  try {
    const d = await seriesForScene(scan.database, scan.series);
    theirs = d.ok ? d.volumes[scan.volume] : undefined;
  } catch { /* the database module does not answer: as before */ }
  // The database checks the grid sent in any case (its save, version 3).
  if (!theirs) return { labels, dims, ijkToRAS: [...mine.ijkToRAS] };
  const same = sameLattice(mine, theirs);
  if ("why" in same) { console.warn(`Albula: not on its scan's grid: ${same.why}`); return { why: "It does not lie on its scan's voxels as the database holds them. Nothing was saved." }; }
  if ("same" in same) return { labels, dims, ijkToRAS: [...mine.ijkToRAS] };
  return { labels: renumber(labels, dims, same.renumber), dims: theirs.dims as [number, number, number], ijkToRAS: [...theirs.ijkToRAS] };
}

/** Writes the segmentations not saved yet (`only`: those of them named; `skip`: those the person chose not to save now),
 *  each into its scan's database; `say` tells what is being written now. Nothing to do when the Segmentations module does
 *  not run. */
export async function saveSegmentations(open: OpenScans, only?: readonly string[], say: (text: string, done: number, of: number) => void = () => {}, skip: ReadonlySet<string> = new Set()): Promise<SegmentationsSaved> {
  const out: SegmentationsSaved = { saved: [], leftOut: [], notTried: [], notes: [] };
  const segs = segmentationsOpen();
  if ("why" in segs) return out;
  const list = segs.open.unsaved().filter((x) => (!only || only.includes(x.segmentation)) && !skip.has(x.segmentation));
  for (const [i, x] of list.entries()) {
    const name = segs.open.nameOf(x.segmentation) ?? "A segmentation";
    // After a failure: named, not tried (the critic, finding 8).
    if (out.failed) { out.notTried.push(name); continue; }
    // Closed meanwhile (by its scan, by the person): nothing to save.
    if (!segs.open.unsaved().some((y) => y.segmentation === x.segmentation)) continue;
    const t = segs.open.toSave(x.segmentation);
    if (!t.ok) { out.leftOut.push(`“${name}”: ${t.why}`); continue; }
    const where = scanIn(open, t.save.scan);
    if ("why" in where) { out.leftOut.push(`“${name}”: ${where.why}`); continue; }
    const scan = where.scan;
    say(`Saving “${name}” into ${scan.database}`, i, list.length);
    const { scan: _s, ...rest } = t.save;
    let r: Awaited<ReturnType<typeof saveSegmentationInto>>;
    try {
      const onto = await ontoDatabaseGrid(open, scan, rest.labels, rest.dims);
      r = "why" in onto ? { ok: false, why: onto.why }
        : await saveSegmentationInto({ ...rest, labels: onto.labels, dims: onto.dims, ijkToRAS: onto.ijkToRAS, database: scan.database, series: scan.series, volume: scan.volume });
    } catch (e) {
      r = { ok: false, why: (e as Error).message };
    }
    if (!r.ok) { out.failed = { segmentation: x.segmentation, name, why: r.why, ...(r.reason ? { reason: r.reason } : {}), ...(r.file ? { file: r.file } : {}), ...(r.need ? { need: r.need } : {}), database: scan.database }; continue; }
    const done = segs.open.savedAs(x.segmentation, { database: scan.database, series: r.series, study: r.study, sop: r.sop, sopClass: r.sopClass, name: r.name });
    // Written, but the list could not take it (closed in the moment between): it is in the database all the same.
    if (!done.ok) console.warn(`Albula: “${r.name}” saved, not marked saved: ${done.reason}`);
    out.saved.push({ segmentation: x.segmentation, name: r.name, database: scan.database, scan: shortScanName(scan) });
    if (r.unlistedVoxels) out.notes.push(`“${r.name}”: ${r.unlistedVoxels.toLocaleString("en-US")} voxels carry a number no structure is named for, and are not in the file.`);
  }
  return out;
}

/** The words of what was saved, for a notice: "“X (2)” is in DB, under CT." for each. */
export function savedWords(r: SegmentationsSaved): string[] {
  return r.saved.map((x) => `“${x.name}” is in ${x.database}, under ${x.scan}.`);
}

/** THE FAILURE EXPLAINED FOR THE RESIDENT (Ron, 2026-11-23, 17:04: "There should be an explanation for the resident. If it is
 *  diskspace, then redirect to a different disk, if its a missing file, point to it"): what failed, in plain words, and
 *  what to do; paragraphs, plain text. A full disk names Save as file… for a segmentation (part 5d; Ron: "Save as a file
 *  elsewhere"): the system's Save panel, where the person chooses (piece 5e), or Downloads where the window has none. */
export function failureWords(f: SaveFailure): string[] {
  const first = `“${f.name}” could not be saved into ${f.database}.`;
  switch (f.reason) {
    case "disk-full":
      return [first, `The disk that holds ${f.database} is full${f.need ? `; the segmentation needs about ${f.need >= 1e9 ? `${(f.need / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(f.need / 1e6))} MB`} there` : ""}.`,
        // NOT PRESCRIPTIVE (Ron, 2026-11-24, 07:27: "You don't know what options exist for a user at runtime if the default
        // disk is full ... I would not be too prescriptive"): what happened, and what Save as file… does.
        hasSystemPanel() ? "Save as file… saves it where you choose." : "Save as file… saves it in your Downloads folder."];
    case "file-missing":
      return [first, f.file ? `One of its scan's images is missing: ${f.file}, inside the folder of ${f.database}.` : "Some of its scan's images are no longer listed in the database.",
        "A saved segmentation points at every image of its scan. If the database's disk or a folder was moved or unplugged, put it back, then Save again."];
    case "copy-missing":
      return [first, "Albula's working copy of its scan is missing or out of date.", "Load / Save › Manage databases › Check this database makes the copy again; then Save again."];
    case "memory":
      return [first, f.why];
    default:
      return [first, f.why];
  }
}
