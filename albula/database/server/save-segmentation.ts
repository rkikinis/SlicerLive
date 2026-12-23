// SAVING A SEGMENTATION INTO A DATABASE (Albula version 2, step 6 piece 4b-2; SCORES-PLAN.md in version 2's folder, "Piece 4,
// the plan revised after its critic" and "the second revision"). Version 1 did this in the page and the app's write route
// (render/demos/slicer-app.ts exportSegAsDicom and saveDicomArtefact, desktop/db-serve.ts `_write`): the page wrote the file
// with the index record beside it, the server wrote and indexed it in one request, and took the file back out when the
// index refused it. Here the Databases module does all of it on its server, so the page sends the label map and the
// structures once and the module is the one writer of its database.
//
// THE ORDER: the scan's own volume found in its working copy (its instances and frames, slice for slice; plan finding 5),
// the name settled against the names already under that scan (64 characters at most, "(2)" when taken: finding 10), the
// file asked of the Format repository ("write a segmentation as DICOM"), written into `SlicerAlbula-SEG/` whole or not at
// all, then recorded under the scan in one step; a record that refuses takes the file back out (finding 11), so a failed
// save leaves nothing behind.

import type { Catalog } from "../../catalog.ts";
import { realFolder, openRecord } from "./record.ts";
import { seriesFiles, seriesForScene } from "./database.ts";
import { addSeries, setAttribute, type FileMeta } from "./write.ts";
import { databaseJob, inPlainWords, whileUsing } from "./busy.ts";
import { labelCopiesSoon } from "./label-copies.ts";
import { scratchIfMade } from "./scratch.ts";
import type { Ask } from "./asks.ts";
import { sameLattice } from "../../core/lattice.ts";
import { freeDisk, gb, reserveMemory } from "./memory.ts";

type Write = Catalog["write a segmentation as DICOM"]["run"];

/** The folder in a database where the segmentations Albula writes are kept (version 1's name). */
export const SEG_FOLDER = "SlicerAlbula-SEG";

/** A DICOM series' name holds 64 characters at most (its value representation, LO). */
export const NAME_MAX = 64;

/** A segmentation to save, what was saved and the kinds of refusal: said in full in the declaration (declaration.ts, the
 *  service "save a segmentation under its scan"), taken from there. */
export type { SaveRefusal, SegmentationSaved, SegmentationToSave } from "./declaration.ts";
import type { SegmentationSaved, SegmentationToSave } from "./declaration.ts";

/** The name a new segmentation of scan `parent` is stored under: `wanted`, its spaces made single, a backslash (DICOM's
 *  separator of values) made "/", cut to 64 UTF-16 units without splitting a character (the unit the writer and DICOM's LO
 *  count; the 4b critic, findings 3 and 11), with " (2)", " (3)", … when a segmentation of that scan already has it (cut so
 *  the whole stays within 64). */
export function freeName(wanted: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((t) => t.trim()));
  const base = wanted.replace(/\\/g, "/").trim().replace(/\s+/g, " ");
  const cut = (s: string, n: number) => {
    let out = "";
    for (const ch of s) {
      if (out.length + ch.length > n) break;
      out += ch;
    }
    return out.trimEnd();
  };
  const first = cut(base, NAME_MAX);
  if (!used.has(first)) return first;
  for (let k = 2; ; k++) {
    const tail = ` (${k})`;
    const name = `${cut(base, NAME_MAX - tail.length)}${tail}`;
    if (!used.has(name)) return name;
  }
}

/** The names of the segmentations already made from scan `parent` in this database. */
function namesUnder(root: string, parent: string): { name: string; uid: string }[] {
  const db = openRecord(root);
  try {
    return (db.prepare(`SELECT se.description AS d, se.uid AS u FROM made_from m JOIN series se ON se.uid = m.child
      WHERE m.parent = ? AND m.kind <> 'note' AND upper(se.modality) = 'SEG'`).all(parent) as { d: string | null; u: string }[])
      .filter((r) => r.d).map((r) => ({ name: r.d!, uid: r.u }));
  } finally {
    db.close();
  }
}

/** What reads the images a DICOM segmentation file names as drawn on (the Format repository's "say what a DICOM
 *  segmentation was drawn on"). */
export type DrawnOn = (file: string) => Promise<{ instances: string[] }>;

/** THE NAMES TAKEN ON THIS VOLUME (step 7 piece 6, its second part; TRACKING-LIST 33; the critic of 2026-11-27, piece 6,
 *  finding 8): in a series of several volumes (the phases of a beating heart), a name is free when no segmentation of the
 *  same phase has it, as version 1 named the members of a segmentation in time alike ("ts:heartchambers_highres of …" on
 *  every phase). An AI run on every frame was saved "… (2)" to "… (5)" and came back as five segmentations in time. Which
 *  phase a segmentation lies on: the images its file names, read only for a name that could collide; one that cannot be
 *  read counts on every phase. */
async function namesTaken(root: string, parent: string, wanted: string, volumes: number, mine: readonly string[], drawnOn?: DrawnOn): Promise<string[]> {
  const all = namesUnder(root, parent);
  if (volumes <= 1 || !drawnOn) return all.map((x) => x.name);
  return await namesOnThisVolume(all, wanted, mine, async (uid) => {
    const file = seriesFiles(root, uid)[0];
    return file ? (await drawnOn(file.startsWith("/") ? file : `${root}/${file}`)).instances : [];
  });
}

/** Of a series' segmentations (`all`), the names taken on the volume whose images are `mine`: a name that cannot collide with
 *  `wanted` counts as it is; one that can counts when its file names one of `mine`, names none, or cannot be read. */
export async function namesOnThisVolume(all: readonly { name: string; uid: string }[], wanted: string, mine: readonly string[], refsOf: (uid: string) => Promise<string[]>): Promise<string[]> {
  const base = wanted.replace(/\\/g, "/").trim().replace(/\s+/g, " ").slice(0, 40);
  const here = new Set(mine);
  const out: string[] = [];
  for (const x of all) {
    if (!x.name.startsWith(base)) { out.push(x.name); continue; }
    try {
      const refs = await refsOf(x.uid);
      if (!refs.length || refs.some((u) => here.has(u))) out.push(x.name);
    } catch {
      out.push(x.name);
    }
  }
  return out;
}

/** The files of the scan's own instances, by SOP Instance UID, as the record lists them. */
function filesOf(root: string, series: string): Map<string, string> {
  const db = openRecord(root);
  try {
    return new Map((db.prepare("SELECT sop, file FROM images WHERE series = ?").all(series) as { sop: string; file: string }[]).map((r) => [r.sop, r.file]));
  } finally {
    db.close();
  }
}

/** A file written whole or not at all: to a hidden temporary name beside it (a dot first, as version 1's write route, so the
 *  maintenance function never takes one left by a crash for a DICOM file: the 4b critic, finding 12), then renamed over. */
export async function writeWhole(path: string, write: (tmp: string) => Promise<void>): Promise<void> {
  const cut = path.lastIndexOf("/");
  const tmp = `${path.slice(0, cut + 1)}.${path.slice(cut + 1)}.${Deno.pid}-${crypto.randomUUID().slice(0, 8)}.part`;
  try {
    await write(tmp);
    await Deno.rename(tmp, path);
  } catch (e) {
    await Deno.remove(tmp).catch(() => {});
    throw e;
  }
}

/** ONE SAVE AT A TIME IN A DATABASE (the 4b critic, findings 1 and 8): the name is settled, the file written and recorded
 *  before the next save into that database begins, so two saves at once never take one name, and two whole-body writers
 *  (about 6 GB each) never run side by side. Version 1 did the same with its index lock (desktop/db-index.ts withIndexLock). */
const queues = new Map<string, Promise<unknown>>();
function oneAtATime<T>(root: string, work: () => Promise<T>): Promise<T> {
  const before = queues.get(root) ?? Promise.resolve();
  const run = before.catch(() => {}).then(work);
  const settled = run.catch(() => {});
  queues.set(root, settled);
  settled.then(() => { if (queues.get(root) === settled) queues.delete(root); });
  return run;
}

/**
 * Saves a segmentation into the database its scan is in: its file into `SlicerAlbula-SEG/`, recorded under the scan. `write`
 * is the Format repository's "write a segmentation as DICOM"; `scratch`, the scratch place's folder, where nothing is saved.
 */
export async function saveSegmentation(seg: SegmentationToSave, write: Write, scratch?: string, drawnOn?: DrawnOn): Promise<SegmentationSaved> {
  const t0 = performance.now();
  let root: string;
  try { root = realFolder(seg.folder); } catch { return { ok: false, why: "The database this scan is in was not found; nothing was saved." }; }
  if (scratch) {
    let s: string | undefined;
    try { s = realFolder(scratch); } catch { /* no scratch place yet */ }
    if (s === root) return { ok: false, why: "This scan is only being looked at, not kept in a database, so its segmentation cannot be saved there. Put the scan into a database first." };
  }
  if (!/^[0-9][0-9.]{0,63}$/.test(seg.series)) return { ok: false, why: "That is not a series." };
  return await oneAtATime(root, () => saveHere(root, seg, write, t0, drawnOn));
}

async function saveHere(root: string, seg: SegmentationToSave, write: Write, t0: number, drawnOn?: DrawnOn): Promise<SegmentationSaved> {
  // THE VOLUME'S OWN INSTANCES AND FRAMES, from the working copy (convert.ts wrote them, slice for slice).
  const listed = await seriesForScene(root, seg.series);
  // Not "open the scan again": that closes the segmentation (the 4c-2 critic, finding 2). The database check makes the copy again.
  if (!listed.ok) return { ok: false, reason: "copy-missing", why: "Albula's working copy of this scan is missing or out of date, so the segmentation cannot point at the scan's images. Load / Save › Manage databases › Check this database makes the copy again; then Save again. Nothing was saved." };
  const vol = listed.volumes[seg.volume];
  if (!vol) return { ok: false, why: "The scan this segmentation was made on is not in this series any more; nothing was saved." };
  const [nx, ny, nz] = seg.dims;
  if (vol.dims[0] !== nx || vol.dims[1] !== ny || vol.dims[2] !== nz) return { ok: false, why: "The segmentation is not on its scan's grid; nothing was saved." };
  // THE SAME VOXELS, NOT ONLY THE SAME SIZE (the 4d critic, finding 8): the map's grid against the scan's, numbered the same
  // way (the page renumbers first: load-save/page/save-segmentations.ts).
  if (seg.ijkToRAS) {
    const same = sameLattice({ dims: seg.dims, ijkToRAS: seg.ijkToRAS }, { dims: vol.dims, ijkToRAS: vol.ijkToRAS });
    if (!("same" in same)) {
      console.error(`saving a segmentation into ${root}: not on the scan's grid: ${"why" in same ? same.why : "numbered another way"}`);
      return { ok: false, why: "The segmentation does not lie on its scan's voxels as the database holds them; nothing was saved." };
    }
  }
  const files = filesOf(root, seg.series);
  const paths: string[] = [];
  for (const sop of vol.sopInstanceUIDs) {
    const f = files.get(sop);
    if (!f) return { ok: false, reason: "file-missing", why: "Some of this scan's images are no longer listed in the database, so the segmentation cannot point at them; nothing was saved." };
    const p = f.startsWith("/") ? f : `${root}/${f}`;
    if (!paths.includes(p)) paths.push(p);
  }
  // AN IMAGE LISTED BUT NOT ON THE DISK: named, where it was expected (Ron, 17:04: "if its a missing file, point to it").
  for (const p of paths) {
    const there = await Deno.stat(p).then((x) => x.isFile).catch(() => false);
    if (!there) {
      const file = p.startsWith(`${root}/`) ? p.slice(root.length + 1) : p;
      return { ok: false, reason: "file-missing", file, why: `One of the scan's images is missing: ${file}, in the database's folder. The segmentation must point at every image of its scan, so nothing was saved. If the database's disk or a folder was moved, put it back; Load / Save › Manage databases › Check this database lists what is missing.` };
    }
  }

  const name = freeName(seg.name, await namesTaken(root, seg.series, seg.name, listed.volumes.length, vol.sopInstanceUIDs, drawnOn));
  const made = await write({
    sourceFiles: paths, sopInstanceUIDs: vol.sopInstanceUIDs, ...(vol.frameNumbers ? { frameNumbers: vol.frameNumbers } : {}),
    labels: seg.labels, dims: seg.dims, segments: seg.structures, name,
    algorithmName: seg.algorithmName, algorithmType: seg.algorithmType, merged: seg.merged, codeTables: seg.codeTables, run: seg.run,
  });
  // The writer's own refusal; running out of memory is said as such (its words, io/server/write-dicom-seg.ts).
  if (!made.ok) return /ran out of memory/.test(made.why) ? { ...made, reason: "memory" } : made;

  const rel = `${SEG_FOLDER}/${made.sopInstanceUID}.dcm`;
  const path = `${root}/${rel}`;
  try {
    await Deno.mkdir(`${root}/${SEG_FOLDER}`, { recursive: true });
    await writeWhole(path, (tmp) => Deno.writeFile(tmp, made.bytes, { createNew: true }));
  } catch (e) {
    console.error(`saving a segmentation into ${root}: ${(e as Error).message}`);
    const full = /space|ENOSPC/i.test((e as Error).message);
    return full
      ? { ok: false, reason: "disk-full", need: made.bytes.byteLength, why: `The disk that holds this database is full: the segmentation needs about ${mb(made.bytes.byteLength)} there. Nothing was saved.` }
      : { ok: false, why: "The segmentation could not be written into the database's folder; nothing was saved." };
  }
  const ix = made.index;
  const meta: FileMeta = {
    sopInstanceUID: ix.sopInstanceUID, seriesInstanceUID: ix.seriesInstanceUID, studyInstanceUID: ix.studyInstanceUID, modality: ix.modality,
    seriesNumber: ix.seriesNumber, seriesDescription: ix.seriesDescription, frameOfReferenceUID: ix.frameOfReferenceUID,
    ...(ix.seriesDate ? { seriesDate: ix.seriesDate } : {}), ...(ix.seriesTime ? { seriesTime: ix.seriesTime } : {}),
    derivedFrom: { parentSeriesUID: seg.series, kind: ix.derivedFrom?.kind ?? "algorithm", label: ix.derivedFrom?.label ?? "segmentation" },
  };
  try {
    // The scan must still be there when it is recorded (the 4b critic, finding 2: deleted meanwhile, the segmentation was
    // recorded under a series that was gone).
    await addSeries(root, [{ file: rel, meta }], { copy: false, parentMustExist: true, source: { how: "saved in Albula", from: `drawn on ${seg.series}` } });
  } catch (e) {
    // A record that refuses takes the file back out: nothing is left in the folder that the database does not list.
    await Deno.remove(path).catch(() => {});
    return { ok: false, why: `The database did not take the segmentation (${(e as Error).message}); nothing was saved.` };
  }
  // THE RUN, IN THE SERIES' ATTRIBUTES TOO (version 1's save, render/demos/slicer-app.ts: "so it can be asked for without
  // opening the file"; the 4b critic, finding 7): the same record the file carries, as JSON, source "haversack".
  if (seg.run) {
    try { setAttribute(root, ix.seriesInstanceUID, "run", JSON.stringify(seg.run), "haversack"); }
    catch (e) { console.error(`saving a segmentation into ${root}: its run not recorded beside it: ${(e as Error).message}`); }
  }
  return {
    // The name as stored (the writer's), which is the one settled above.
    ok: true, name: ix.seriesDescription || name, series: ix.seriesInstanceUID, study: ix.studyInstanceUID, sop: ix.sopInstanceUID, sopClass: made.sopClassUID,
    file: rel, segments: made.segments, unlistedVoxels: made.unlistedVoxels, ms: Math.round(performance.now() - t0),
  };
}

/** THE SAVE AS ONE OF THE DATABASE'S JOBS, WITH ITS MEMORY SET ASIDE (step 6 piece 4c-2; the 4b critic, finding 8): listed in
 *  the core's jobs while it runs ("Saving “…” into …"; the database kept from being renamed or moved meanwhile; a refusal
 *  ends it as failed, with its words), and the memory it needs compared with this computer's free memory first, in the one
 *  account big jobs share (memory.ts). THE NEED, MEASURED (the 4c-2 critic, finding 3): the writer reads every image file
 *  of the scan whole and keeps a second copy of the map; on C3N-01524's whole-body CT (768 x 768 x 709 = 418 million
 *  voxels, 838 MB of images) it peaked at 5.92 GB (the 4a critic, qa/2026-11-23-piece-4a.md, finding 10) and 6.3 GB for the
 *  process tree (the 4b critic): about 15 bytes a voxel, which is asked here. `database`: its name, for the job's words. */
export async function saveSegmentationAsJob(seg: SegmentationToSave, database: string, write: Write, scratch?: string, reserve = reserveMemory, drawnOn?: DrawnOn): Promise<SegmentationSaved> {
  const need = 15 * seg.labels.length;
  const m = reserve(need, `a segmentation saved into ${database}`);
  if (!m.ok) return { ok: false, reason: "memory", need, why: `Saving this segmentation needs about ${gb(need)} of free memory, and this computer has ${gb(m.free)} free now${m.others ? " (other work is running)" : ""}. Close other programs, or wait, then Save again. Nothing was saved.` };
  let refused: Extract<SegmentationSaved, { ok: false }> | undefined;
  try {
    const job = databaseJob({ what: `Saving “${seg.name.slice(0, 80)}” into ${database}`, busy: "a segmentation is being saved into it", folders: [seg.folder] },
      async () => {
        const r = await saveSegmentation(seg, write, scratch, drawnOn);
        // A refusal ends the job as failed, with its words (the critic, finding 7: it was listed "Done").
        if (!r.ok) { refused = r; throw new Error(r.why); }
        return r;
      });
    return await job.done;
  } catch (e) {
    return refused ?? { ok: false, why: (e as Error).message };
  } finally {
    m.release();
  }
}

const mb = (b: number) => b >= 1e9 ? gb(b) : `${Math.max(1, Math.round(b / 1e6))} MB`;

/** Free space under which the disk is "almost full" (DECISIONS.md, 2026-11-22, 14:51, chosen while building, for Ron to
 *  confirm): a background save waits rather than take it. */
export const ALMOST_FULL = 10e9;

/**
 * A SEGMENTATION SAVED UNDER ITS SCAN, AS THE SAVE BUTTON SAVES IT (the service "save a segmentation under its scan";
 * AI-AT-IMPORT-PLAN.md service 3, its critic, finding 17): the one way in, for the page's Save (addresses.ts) and for a
 * module's background job. Saved as one of the database's jobs, with its memory set aside, or, `inJob`, inside the asker's
 * own job: the memory set aside (only when as much again stays free) and the database held in use the same, but no job of
 * its own on the list (an import job's saves are steps of it). One save at a time in a database, first come first served
 * (saveSegmentation): a Save the person presses during a background save waits for it, seconds. Then its working copy, made now, from a reading of the file just written, on the grid of the scan
 * and volume it lies on (LABELS-COPY-PLAN.md step 3; Ron, 2026-11-24: "I want the initial load to be fast"). `database`:
 * the database's name, for the job's words.
 */
export async function saveUnderScan(seg: SegmentationToSave, database: string, ask: Ask, opts: { inJob?: boolean; reserve?: typeof reserveMemory; freeDisk?: typeof freeDisk } = {}): Promise<SegmentationSaved> {
  const scratch = await scratchIfMade();
  const write: Write = (s) => ask("write a segmentation as DICOM", 1)(s);
  const drawnOn: DrawnOn = (file) => ask("say what a DICOM segmentation was drawn on", 2)(file);
  const reserve = opts.reserve ?? reserveMemory;
  let r: SegmentationSaved;
  if (opts.inJob) {
    // THE PERSON GOES FIRST (the critic of step 2, finding 7): a save in the background takes its memory only when as much
    // again stays free, so a Save the person presses meanwhile has room for a scan of the same size; otherwise the job
    // waits and tries at its next look.
    // THE DISK ALMOST FULL (AI-AT-IMPORT-PLAN.md, "Disk"): a background save leaves at least 10 GB free (Albula's "almost
    // full", DECISIONS.md 2026-11-22, 14:51), or waits; the person's own Save is refused only when the disk is full.
    const free = await (opts.freeDisk ?? freeDisk)(seg.folder);
    if (free !== undefined && free - seg.labels.length < ALMOST_FULL) {
      return { ok: false, reason: "disk-full", need: seg.labels.length, why: `The disk that holds ${database} is almost full (${gb(free)} free). Nothing was saved; it waits.` };
    }
    const need = 15 * seg.labels.length;
    const m = reserve(need, `a segmentation saved into ${database} in the background`, { leave: need });
    if (!m.ok) return { ok: false, reason: "memory", need, why: `Saving this segmentation needs about ${gb(need)} of free memory, with as much again left for what the person does meanwhile, and this computer has ${gb(m.free)} free now${m.others ? " (other work is running)" : ""}. Nothing was saved; it waits.` };
    try {
      r = await whileUsing(seg.folder, "a segmentation is being saved into it", () => saveSegmentation(seg, write, scratch, drawnOn));
    } catch (e) {
      // The system's own message said in words, as the save's own job says it (busy.ts inPlainWords; finding 10).
      r = { ok: false, why: inPlainWords(e).message };
    } finally {
      m.release();
    }
  } else {
    r = await saveSegmentationAsJob(seg, database, write, scratch, reserve, drawnOn);
  }
  if (r.ok) void labelCopiesSoon(seg.folder, [{ series: r.series, scanSeries: seg.series, scanVolume: seg.volume }]);
  return r;
}
