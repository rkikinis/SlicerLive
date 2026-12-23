// A FILE'S SCAN PUT INTO A DATABASE (step 6 piece 4d; SCORES-PLAN.md in version 2's folder, "4d"; the mockup
// mockups/save-segmentation-2026-11-23.html, states 6 and 7; Ron, 2026-11-23, about 19:30: "Build as drawn"). Runs in Deno.
//
// VERSION 1 (render/demos/slicer-app.ts at the branch v1, exportVolumeAsDicom :103-240): a volume from a file was put into
// the database at the save, at the person's word, never on load. Ron, 2026-09-20: "Data that is not dicom comes from
// somewhere ... finally needs to be stored somewhere so it can be recovered next time I want to work on it." It has no
// patient or study, so the person names them (the page's window); the file's name goes into the patient's comments. The
// series is one classic DICOM image per slice (logic/export-dicom-image.ts volumeToDicomSeries, version 1's writer: "the
// format is the one the reader on the other side actually reads"), written into `SlicerAlbula-Volumes/` (version 1's
// folder), then put into the database in one step (write.ts addSeries: the patient made, or reused when that Patient ID
// is there; the study; the series; its working copy made on entry from the files written). A failure takes every file
// back out (version 1: "a save that half-happened must not leave the database dirty").
//
// THE SAME GRID, CHECKED (version 2): the scan on screen stays the one on screen, its entry re-pointed to the new series
// (Scenes' list), so a segmentation drawn on it is saved against the database's working copy of the new series. That copy
// is read back from the DICOM files written. DICOM's readers stack slices one way, so a file whose slices ran the other way
// comes back numbered from the other end: the same voxels in the same places (core/lattice.ts), which Load / Save renumbers
// a label map for at the save (save-segmentations.ts). Any other difference takes the series back out, and the save is
// refused in words: a segmentation would otherwise be written onto the wrong voxels.
//
// The writer is version 1's code, which does not pass this build's type check: it runs in a program of its own, loaded at
// run time, as the BIDS import runs version 1's builder (bids.ts), and writes into a staging folder inside the database;
// this module then moves the files into place.

import { copyVolumeInfo, readCopyVolume } from "../../core/zarr-copy.ts";
import { sameLattice, slicesMoveBy } from "../../core/lattice.ts";
import { COPY_FOLDER } from "./copies.ts";
import { databaseJob } from "./busy.ts";
import { freeDisk, gb, reserveMemory } from "./memory.ts";
import { openRecord, realFolder } from "./record.ts";
import { addSeries, deleteSeries, type FileMeta, oneStep } from "./write.ts";
import { realJob, writePlace } from "../../core/server/write-place.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

/** Version 1's folder for the volumes Albula puts into a database. */
export const VOLUMES_FOLDER = "SlicerAlbula-Volumes";
const STAGING = "SlicerAlbula-Import";
const SETTINGS = new URL("../../../deno.jsonc", import.meta.url);

/** The kinds of scan the writer writes (its classic storage classes: MR, CT, PET, NM). */
export const SCAN_KINDS = ["CT", "MR", "PT", "NM"] as const;

/** Whose scan it is (the page's window, version 1's four questions): a new patient (or one already there, by its ID), a
 *  new study, the kind of scan; and the file it came from, for the patient's comments. */
export interface FileScanSubject { patientName: string; patientID: string; studyDescription: string; modality: (typeof SCAN_KINDS)[number]; from: string }

/** A file's scan to put into a database: the database's folder, the scratch place's folder, the file's working copy there
 *  (its id), the series' name. */
export interface FileScanToPut { folder: string; scratch: string; id: string; name: string; subject: FileScanSubject }

/** Put: the new series, its study, the patient's ID, the name stored, how many images; or why not (the disk full, with the
 *  bytes wanted; too little memory). */
export type FileScanPut =
  | { ok: true; series: string; study: string; patient: string; name: string; instances: number; ms: number }
  | { ok: false; why: string; reason?: "disk-full" | "memory"; need?: number };

/** A DICOM text: no control characters or backslashes (DICOM's separator of values), at most 64 characters (LO, PN). */
const text = (x: unknown) => typeof x === "string" ? x.replace(/[\u0000-\u001f\\]/g, " ").trim().slice(0, 64) : "";

/** The answers checked: each in DICOM's limits, the kind one of the four. */
export function checkSubject(s: Partial<Record<keyof FileScanSubject, unknown>>): FileScanSubject | { why: string } {
  const modality = SCAN_KINDS.find((k) => k === s.modality);
  if (!modality) return { why: "The kind of scan is one of CT, MR, PET or NM." };
  const patientName = text(s.patientName), patientID = text(s.patientID), from = text(s.from) || "a file";
  if (!patientName || !patientID) return { why: "The patient needs a name and an ID." };
  return { patientName, patientID, studyDescription: text(s.studyDescription) || `Loaded from ${from}`, modality, from };
}

/** The file URL of a folder, as the copy readers take it. */
const folderUrl = (p: string) => new URL(`file://${p.replace(/\/+$/, "").split("/").map(encodeURIComponent).join("/")}/`);

/** THE MEMORY THE WRITER TAKES, MEASURED (2026-11-23, the program alone under /usr/bin/time -l, its peak resident size):
 *  whole numbers 10.0 bytes a voxel (512 x 512 x 300 short) and 11.7 (512 x 512 x 200, the 4d critic); fractions, rounded
 *  by Ron's rule, 18.5 (512 x 512 x 200 float, the 4d critic, finding 6): it holds the volume, its stored values and every
 *  slice's file at once. Asked: 20, the larger with a margin. */
export const BYTES_PER_VOXEL = 20;

/** THE WORK AS ONE OF THE DATABASE'S JOBS, WITH ITS MEMORY SET ASIDE (as a segmentation's save: save-segmentation.ts
 *  saveSegmentationAsJob). `database`: its name, for the job's words. */
export async function putFileScanAsJob(p: FileScanToPut, database: string, reserve = reserveMemory): Promise<FileScanPut> {
  if (!/^file-[A-Za-z0-9-]{1,80}$/.test(p.id)) return { ok: false, why: "This scan is not one opened from a file." };
  const copy = `${p.scratch}/${COPY_FOLDER}/${p.id}.zarr`;
  let info: Awaited<ReturnType<typeof copyVolumeInfo>>;
  try {
    info = await copyVolumeInfo(folderUrl(copy), 0);
  } catch {
    return { ok: false, why: "Albula's copy of the file is gone (was Albula started again since it was opened?). Open the file again, then Save." };
  }
  // SLICES TILTED OFF THE PLANE'S NORMAL: a database would straighten them (core/lattice.ts); refused before anything is
  // written (the 4d critic, finding 2; version 1 checked what could not be stored before asking).
  const moves = slicesMoveBy(info);
  if (moves !== undefined) return { ok: false, why: tiltedWords(moves) };
  const voxels = info.dims[0] * info.dims[1] * info.dims[2];
  const need = BYTES_PER_VOXEL * voxels;
  const m = reserve(need, `a file's scan put into ${database}`);
  if (!m.ok) return { ok: false, reason: "memory", need, why: `Putting this scan into ${database} needs about ${gb(need)} of free memory, and this computer has ${gb(m.free)} free now${m.others ? " (other work is running)" : ""}. Close other programs, or wait, then Save again. Nothing was saved.` };
  try {
    const job = databaseJob({ what: `Putting “${p.name.slice(0, 80)}” into ${database}`, busy: "a scan is being put into it", folders: [p.folder] },
      () => putFileScan(p, copy, info, voxels));
    return await job.done;
  } catch (e) {
    const why = (e as Error).message;
    return /space|ENOSPC|os error 28/i.test(why)
      ? { ok: false, reason: "disk-full", need: diskNeed(voxels, info.dims[2]), why: `The disk that holds ${database} is full. Nothing was saved.` }
      : { ok: false, why };
  } finally {
    m.release();
  }
}

/** Slices tilted off the plane's normal, in a resident's words. */
export function tiltedWords(mm: number): string {
  return `Its slices are tilted (as with a gantry tilt), and a DICOM database would straighten them, moving the image by up to ${mm < 0.1 ? mm.toFixed(2) : mm.toFixed(1)} mm. It cannot go into a database as it is.`;
}

/** The bytes the files take on the disk: two a voxel, each slice's header, and its working copy (no larger than the files). */
const diskNeed = (voxels: number, slices: number) => Math.round(2 * voxels * 2 + slices * 4096);

async function putFileScan(p: FileScanToPut, copy: string, info: Awaited<ReturnType<typeof copyVolumeInfo>>, voxels: number): Promise<FileScanPut> {
  const t0 = performance.now();
  const root = realFolder(p.folder);
  const want = diskNeed(voxels, info.dims[2]);
  const free = await freeDisk(root);
  if (free !== undefined && free < want) throw new Error(`No space left: about ${gb(want)} wanted`);
  // A staging folder left by an Albula stopped during a write (the 4d critic, finding 13): gone after an hour.
  for (const e of await Array.fromAsync(Deno.readDir(`${root}/${STAGING}`)).catch(() => [] as Deno.DirEntry[])) {
    const p2 = `${root}/${STAGING}/${e.name}`;
    const m = (await Deno.stat(p2).catch(() => null))?.mtime?.getTime() ?? Date.now();
    if (e.name.startsWith("volume-") && Date.now() - m > 3600_000) await Deno.remove(p2, { recursive: true }).catch(() => {});
  }
  const stage = `${root}/${STAGING}/volume-${crypto.randomUUID().slice(0, 8)}`;
  await Deno.mkdir(stage, { recursive: true });
  const moved: string[] = [];
  let added: string | undefined, study: string | undefined;
  // Was the patient there before (an ID already in the database)? A patient made here goes again with a failure.
  const patientBefore = hasPatient(root, p.subject.patientID);
  try {
    const built = await buildInProgram({ copy, stage, name: p.name, subject: p.subject });
    study = built.study;
    await Deno.mkdir(`${root}/${VOLUMES_FOLDER}`, { recursive: true });
    for (const f of built.files) {
      // A name already there is never written over (the writer's names carry the instance's identifier).
      const to = `${root}/${VOLUMES_FOLDER}/${f.name}`;
      if (await Deno.lstat(to).then(() => true, () => false)) throw new Error(`A file named ${f.name} is in the database already; nothing was saved.`);
      await Deno.rename(`${stage}/${f.name}`, to);
      moved.push(to);
    }
    // Named before the step, so a failure inside it (the working copy) still takes the series back out.
    added = built.series;
    const a = await addSeries(root, built.files.map((f) => ({ file: `${VOLUMES_FOLDER}/${f.name}`, meta: f.meta })), { source: { how: "converted from a volume file", from: p.name } });
    if (!a.copy.made) throw new Error(`The database could not read the scan back from the files written (${"why" in a.copy ? a.copy.why : "no working copy"}). Nothing was saved.`);
    // THE SAME GRID: the database's copy, read from the files, against the scan on screen.
    const back = await copyVolumeInfo(folderUrl(`${root}/${COPY_FOLDER}/${a.series}.zarr`), 0);
    const same = sameLattice(info, back);
    if ("why" in same) {
      console.error(`Albula: ${p.name} read back on another grid: ${same.why}`);
      throw new Error("The scan came back from the database in another shape than on screen, so a segmentation drawn on it could not be saved onto it. Nothing was saved.");
    }
    return { ok: true, series: a.series, study: built.study, patient: p.subject.patientID, name: built.name, instances: a.instances, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    // Taken back out: the series from the record (its copy with it; its files removed, not put in a Trash), the study and
    // patient made for it, then any file left.
    if (added) await deleteSeries(root, [added], { trash: (f) => Deno.remove(f) }).catch(() => {});
    if (study) dropMadeRows(root, study, patientBefore ? undefined : p.subject.patientID);
    for (const f of moved) await Deno.remove(f).catch(() => {});
    // Folders this put made and left empty (only if empty).
    await Deno.remove(`${root}/${VOLUMES_FOLDER}`).catch(() => {});
    await Deno.remove(`${root}/${COPY_FOLDER}`).catch(() => {});
    throw e;
  } finally {
    await Deno.remove(stage, { recursive: true }).catch(() => {});
    await Deno.remove(`${root}/${STAGING}`).catch(() => {}); // only if now empty
  }
}

/** Is a patient with this ID in the database? */
function hasPatient(root: string, id: string): boolean {
  const db = openRecord(root);
  try {
    return !!db.prepare("SELECT 1 FROM patients WHERE patient_id = ?").get(id);
  } finally {
    db.close();
  }
}

/** After a failure: the study made for the scan, when no series is left in it, and the patient made for it, when no study
 *  is left (a deleted series otherwise leaves its rows, write.ts deleteSeries). */
function dropMadeRows(root: string, study: string, patientID: string | undefined): void {
  try {
    oneStep(root, (db) => {
      if (db.prepare("SELECT 1 FROM series WHERE study = ?").get(study)) return;
      db.prepare("DELETE FROM studies WHERE uid = ?").run(study);
      if (patientID === undefined) return;
      db.prepare("DELETE FROM patients WHERE patient_id = ? AND id NOT IN (SELECT patient FROM studies)").run(patientID);
    });
  } catch (e) {
    console.error(`Albula: the rows made for a scan not put into the database stay: ${(e as Error).message}`);
  }
}

interface Built { files: { name: string; meta: FileMeta }[]; series: string; study: string; name: string }

/** Version 1's writer, in a program of its own: the copy read whole, written as classic images into `stage`. */
async function buildInProgram(job: { copy: string; stage: string; name: string; subject: FileScanSubject }): Promise<Built> {
  // Started in the folder above its place, named relatively, so a comma in the path works (Ron 2026-12-12, "b"): core/server/write-place.ts.
  const wp = writePlace(job.stage);
  const p = new Deno.Command(Deno.execPath(), {
    args: ["run", "--no-check", "--frozen", "--config", decodeURIComponent(SETTINGS.pathname), "--allow-read", "--allow-env", wp.flag,
      decodeURIComponent(new URL(import.meta.url).pathname)],
    cwd: wp.cwd, stdin: "piped", stdout: "piped", stderr: "piped",
  }).spawn();
  const w = p.stdin.getWriter();
  await w.write(new TextEncoder().encode(JSON.stringify(realJob(job, wp.toReal))));
  await w.close();
  const out = await p.output();
  const last = new TextDecoder().decode(out.stdout).trim().split("\n").pop() ?? "";
  let r: { ok?: Built; error?: string };
  try {
    r = JSON.parse(last);
  } catch {
    throw new Error(`The DICOM writer stopped without an answer: ${new TextDecoder().decode(out.stderr).trim().slice(-600)}`);
  }
  if (!r.ok) throw new Error(r.error ?? "The DICOM writer gave no result.");
  return r.ok;
}

if (import.meta.main) {
  const job = JSON.parse(await new Response(Deno.stdin.readable).text()) as { copy: string; stage: string; name: string; subject: FileScanSubject };
  try {
    const at = (p: string) => new URL(`../../../${p}`, import.meta.url).href;
    const [img, io, dcmjs]: Any[] = await Promise.all(["logic/export-dicom-image.ts", "logic/dicom-io.ts", "logic/dcmjs.ts"].map((p) => import(at(p))));
    io.setDicomLibrary(dcmjs.default);
    const url = folderUrl(job.copy);
    const v = await readCopyVolume(url, 0, 1);
    // The file's own value scale (a NIfTI's scl_slope), as the BIDS import gives it (logic/import/bids.ts).
    const meta = JSON.parse(await Deno.readTextFile(`${job.copy}/0/zarr.json`)).attributes?.duckn?.extensions?.albula?.volume?.meta ?? {};
    const slope = Number(meta.sclSlope), inter = Number(meta.sclInter);
    const s = job.subject;
    const exp = await img.volumeToDicomSeries(v.voxels, v.dims, v.ijkToRAS, [], {
      subject: { patientName: s.patientName, patientID: s.patientID, comments: `Loaded from ${s.from}`, studyDescription: s.studyDescription, modality: s.modality },
      seriesDescription: job.name.slice(0, 64),
      // Version 1's words, without "the same values": a fraction is rounded by Ron's rule of 2026-10-07, which the writer
      // then states here itself.
      derivation: `Loaded from ${s.from} into Albula and written as DICOM on the same voxel grid.`,
      window: { center: v.display.level, width: v.display.window },
      quantize: true,
      ...(Number.isFinite(slope) && slope !== 0 ? { valueScale: { slope, intercept: Number.isFinite(inter) ? inter : 0 } } : {}),
    });
    const files: Built["files"] = [];
    for (const i of exp.instances as Any[]) {
      await Deno.writeFile(`${job.stage}/${i.filename}`, i.bytes, { createNew: true });
      files.push({ name: i.filename, meta: i.index });
    }
    console.log(JSON.stringify({ ok: { files, series: exp.seriesInstanceUID, study: exp.studyInstanceUID, name: job.name.slice(0, 64) } }));
  } catch (e) {
    console.log(JSON.stringify({ error: (e as Error).message }));
  }
}
