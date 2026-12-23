// ADDING SCANS FROM A FOLDER (step 2, STEP-2.md item 7). Moved from version 1's desktop/db-import.ts `importFiles`,
// with the same steps (Ron, 2026-10-01: the resident's scans "sit somewhere on the disk"; "Albula has to be
// selfcontained"):
//   1. each file's header is read (dicom-head.ts, the first megabyte, more only when the identifiers lie past it); the
//      DICOM files that name an instance, a series and a study are kept; a DICOMDIR is not an image; a file in a form
//      the reader does not read (big endian) is said to be that;
//   2. images the database already holds (by SOPInstanceUID), and repeats within the batch, are left out;
//   3. the files are copied into the database folder, where version 1 put them (md5.ts: Slicer's own layout, kept so a
//      file has one place whichever version added it); a file already at its place is left as it is;
//   4. each series goes into the catalog in one step of its own, so one bad series does not take the others with it;
//      a series that does not go in has the copies THIS import made taken back out, and only those;
//   5. new here: each new grayscale series gets its working copy (Ron, 2026-09-23: "that conversion should happen when
//      moving a data set into the db"); one that is not a scan is recorded as such.
// The originals are never touched, except the uploads a page put in the staging folder (`move`), which are moved.
// Then each new series' private fields are surveyed (private-fields.ts), as in version 1.

import { labelCopiesSoon } from "./label-copies.ts";
import { databaseJob, useDatabase } from "./busy.ts";
import { isScratchFolder } from "./scratch.ts";
import { readDicomHead } from "./dicom-head.ts";
import { datasetOffset, DEFLATED_EXPLICIT_VR_LE } from "./dicom-deflate.ts";
import { ctkInstancePath } from "./md5.ts";
import { openRecord, realFolder } from "./record.ts";
import { copyOnEntry, oneStep, insideDatabase } from "./write.ts";
import { recordSource, type SeriesSource } from "./provenance.ts";
import { checkPrivateFields } from "./private-fields.ts";
// What adding scans takes and gives back is said in the module's declaration (the one place; Ron, 2026-11-17 morning).
import type { FilesFound, ImportedSeries, ImportOptions, ImportProgress, ImportResult } from "./declaration.ts";
import { localStamp } from "../../core/local-time.ts";
export type { ImportedSeries, ImportProgress, ImportResult };

const UID = /^[0-9][0-9.]{0,63}$/;
const DICOMDIR_CLASS = "1.2.840.10008.1.3.10";
const NOT_READ_YET: Record<string, string> = { "1.2.840.10008.1.2.2": "big endian" };
const HEAD_BYTES = 1 << 20, HEAD_MAX = 64 << 20;

/** Every regular file under `folder`. Hidden entries are left out; links and unreadable folders are left out and
 *  listed. Folders in `exclude` (the databases themselves) are not entered. Version 1's `filesUnder`. */
export async function filesUnder(folder: string, exclude: string[] = []): Promise<FilesFound> {
  const files: string[] = [], left: { file: string; reason: string }[] = [];
  const skip = new Set(exclude.map((p) => p.replace(/\/+$/, "")));
  const walk = async (dir: string) => {
    if (skip.has(dir)) {
      left.push({ file: dir, reason: "a database's own folder; not added to itself or to another" });
      return;
    }
    let entries: Deno.DirEntry[];
    try {
      entries = await Array.fromAsync(Deno.readDir(dir));
    } catch (e) {
      left.push({ file: dir, reason: `a folder that could not be read (${(e as Error).name})` });
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name.startsWith(".")) continue;
      const p = `${dir}/${e.name}`;
      if (e.isSymlink) left.push({ file: p, reason: "a link to somewhere else; choose the folder it points to instead" });
      else if (e.isDirectory) await walk(p);
      else if (e.isFile) files.push(p);
    }
  };
  await walk(folder.replace(/\/+$/, ""));
  return { files, left };
}

/** A file's header (tag -> text), and its size. */
export async function head(path: string): Promise<{ h: Map<string, string>; size: number }> {
  using f = await Deno.open(path, { read: true });
  const size = (await f.stat()).size;
  const read = async (n: number) => {
    const buf = new Uint8Array(Math.min(size, n));
    await f.seek(0, Deno.SeekMode.Start);
    let got = 0;
    while (got < buf.length) {
      const k = await f.read(buf.subarray(got));
      if (!k) break;
      got += k;
    }
    return readDicomHead(buf.buffer.slice(0, got));
  };
  let h = await read(HEAD_BYTES);
  if (!h.get("0020000E") && size > HEAD_BYTES && h.get("00020010") !== DEFLATED_EXPLICIT_VR_LE) h = await read(HEAD_MAX);
  if (h.get("00020010") === DEFLATED_EXPLICIT_VR_LE && !h.get("0020000E")) {
    await f.seek(0, Deno.SeekMode.Start);
    const all = new Uint8Array(Math.min(size, HEAD_MAX));
    let got = 0;
    while (got < all.length) {
      const k = await f.read(all.subarray(got));
      if (!k) break;
      got += k;
    }
    const body = await inflatePrefix(all.subarray(datasetOffset(all), got), HEAD_BYTES);
    for (const [k, v] of readDicomHead(body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer)) if (!h.has(k)) h.set(k, v);
  }
  return { h, size };
}

/** The first `max` bytes of a deflated data set. DICOM asks for an even length: a stream of an odd one is followed by a zero byte (PS3.5
 *  A.5), at which the unpacker fails; so a last byte of zero is left off first, and put back when the stream needed it. */
async function inflatePrefix(bytes: Uint8Array, max: number): Promise<Uint8Array> {
  if (bytes[bytes.length - 1] !== 0) return await inflated(bytes, max);
  return await inflated(bytes.subarray(0, -1), max).catch(() => inflated(bytes, max));
}

async function inflated(bytes: Uint8Array, max: number): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  try {
    while (n < max) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value);
      n += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

interface Found { path: string; sop: string; study: string; series: string; h: Map<string, string> }
const val = (h: Map<string, string>, t: string) => { const v = h.get(t); return v === undefined || v === "" ? null : v; };
const dashed = (d: string | null) => d && /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d;
const exists = (p: string) => Deno.lstat(p).then(() => true, () => false);
/** A full path as written: begins with "/", no "..", no empty part, no backslash. */
const fullPath = (p: string) => p.startsWith("/") && insideDatabase(p.slice(1));

/** What the catalog records for a series, from its first file's header, written in one step. Version 1's
 *  `rowsFor` and `indexImportedSeries`: the patient matched by Patient ID and name; the study made if new; the series
 *  and images added if not there. */
export function catalogSeries(root: string, first: Found, files: { file: string; sop: string }[], inPlace: boolean, source: SeriesSource): void {
  const g = (t: string) => val(first.h, t);
  const now = localStamp();
  for (const u of [first.series, first.study, ...files.map((f) => f.sop)]) if (!UID.test(u)) throw new Error(`Not a DICOM identifier: ${u}`);
  // Files named where they are (`inPlace`: the scratch place, which copies nothing) are full paths; anything else is a
  // place inside the database folder (the readers take both: copies.ts, convert.ts, database.ts).
  for (const f of files) if (!(inPlace ? fullPath(f.file) : insideDatabase(f.file))) throw new Error(`Not a place inside the database: ${f.file}`);
  oneStep(root, (db) => {
    const name = g("00100010") ?? "", pid = g("00100020") ?? first.study;
    if (!db.prepare("SELECT 1 FROM studies WHERE uid = ?").get(first.study)) {
      let patient = (db.prepare("SELECT id FROM patients WHERE patient_id = ? AND COALESCE(name, '') = ? ORDER BY id LIMIT 1").get(pid, name) as { id: number } | undefined)?.id;
      if (patient === undefined) {
        patient = Number(db.prepare("INSERT INTO patients (name, patient_id, birth_date, birth_time, sex, age, comments, added) VALUES (?,?,?,?,?,?,?,?)")
          .run(g("00100010"), pid, dashed(g("00100030")), null, g("00100040"), g("00101010"), null, now).lastInsertRowid);
      }
      db.prepare("INSERT INTO studies (uid, patient, study_id, date, time, description, accession, modalities, institution, referring_physician, performing_physician, added) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(first.study, patient, g("00200010"), g("00080020"), g("00080030"), g("00081030"), g("00080050"), g("00080060") ?? "OT", g("00080080"), g("00080090"), g("00081050"), now);
    }
    const existed = !!db.prepare("SELECT 1 FROM series WHERE uid = ?").get(first.series);
    db.prepare(`INSERT OR IGNORE INTO series (uid, study, number, date, time, description, modality, body_part, frame_of_reference, acquisition_number,
      contrast_agent, scanning_sequence, echo_number, temporal_position, added) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(first.series, first.study, num(g("00200011")), dashed(g("00080021")), g("00080031"), g("0008103E"), g("00080060") ?? "OT", g("00180015"),
        g("00200052"), num(g("00200012")), g("00180010"), g("00180020"), num(g("00180086")), num(g("00200100")), now);
    const img = db.prepare("INSERT OR IGNORE INTO images (sop, series, file, url, added) VALUES (?,?,?,?,?)");
    for (const f of files) img.run(f.sop, first.series, f.file, "", now);
    // Where it came from (stage 1, piece 6), in the same step as its rows.
    recordSource(db, first.series, source, now, { existed });
  });
}
const num = (v: string | null) => v !== null && /^-?\d+$/.test(v.trim()) ? Number(v) : v;

/**
 * Adds `files` (absolute paths) to the database in `folder`. `move` is for a page's uploads in the staging folder only:
 * they are moved instead of copied. `left` are entries the folder walk left out. Never throws for one bad file or one
 * bad series; says what happened to each.
 */

/** IMPORTS INTO ONE DATABASE RUN ONE AT A TIME (version 1's rule, db-import.ts; critic 2026-11-12, build, section 14), so
 *  "already there" is always current. */
const importing = new Map<string, Promise<unknown>>();
export function importFiles(folder: string, files: string[], opts: ImportOptions = {}): Promise<ImportResult> {
  return addScans(folder, files, opts, { asJob: true });
}

/** Adding scans as part of other work that is itself a job (a transfer, transfer.ts): not a second job on the list, nor
 *  stoppable on its own (critic 2026-11-17, jobs, finding 2: a transfer showed as two jobs, and stopping the inner one
 *  left the other database's catalog without files while the transfer said "done"); held in use while it runs, as
 *  before the job list. */
export function importFilesWithin(folder: string, files: string[], opts: ImportOptions = {}, source?: SeriesSource): Promise<ImportResult> {
  return addScans(folder, files, opts, { asJob: false, source });
}

/** Where scans taken in came from (stage 1, piece 6): what the caller says (a transfer: the other database by name), else
 *  the folder their files were in; for files dropped on the window, not known (their folder is not given to the page). */
function sourceOf(paths: string[], opts: ImportOptions, given?: SeriesSource): SeriesSource {
  if (given) return given;
  // Dropped on the window (moved from the page's uploads, or only looked at from the scratch place's uploads folder, which
  // goes when Albula stops: the critic of piece 6, finding 12).
  if (opts.move || paths.some((p) => /\/uploads\/[^/]+\//.test(p) && isScratchFolder(p.replace(/\/uploads\/.*$/, "")))) return { how: "dropped on Albula's window", unknown: "the folder the files were in" };
  const dirs = paths.map((p) => p.split("/").slice(0, -1));
  const common: string[] = [];
  for (let k = 0; dirs.length && k < dirs[0].length && dirs.every((d) => d[k] === dirs[0][k]); k++) common.push(dirs[0][k]);
  return { how: opts.inPlace ? "named where they are, to look at" : "taken in from a folder", from: common.join("/") || "/" };
}

function addScans(folder: string, files: string[], opts: ImportOptions, how: { asJob: boolean; source?: SeriesSource }): Promise<ImportResult> {
  const root = realFolder(folder);
  if (!how.asJob) {
    let release: () => void;
    try {
      release = useDatabase(root, "scans are being added to it");
    } catch (e) {
      return Promise.reject(e);
    }
    const run = (importing.get(root) ?? Promise.resolve()).catch(() => {}).then(() => importNow(root, files, opts, how.source));
    importing.set(root, run);
    run.finally(() => { release(); if (importing.get(root) === run) importing.delete(root); }).catch(() => {});
    return run;
  }
  // A JOB from the moment it is asked until it is done, queued or running (Ron, 2026-11-17, "One job service in the core";
  // busy.ts databaseJob): on the list the person sees, stoppable, and the database not renamed meanwhile.
  // The scratch place (scans only looked at) is said as such, not by its folder's name (critic 2026-11-17, jobs, finding 6).
  const what = isScratchFolder(root) ? "Reading scans to look at" : `Adding scans to ${root.split("/").pop()}`;
  let started: { done: Promise<ImportResult> };
  try {
    started = databaseJob({ what, busy: "scans are being added to it", folders: [root], canStop: true, stoppedIf: (r) => !!(r as ImportResult).stopped }, async (job) => {
      const before = importing.get(root);
      if (before) {
        job.say({ line: "Waiting for the scans added before to be done" });
        await before.catch(() => {});
      }
      return await importNow(root, files, {
        ...opts,
        stopped: () => job.stopAsked || !!opts.stopped?.(),
        onProgress: (p) => {
          opts.onProgress?.(p);
          job.say(p.phase === "reading" ? { done: p.read, of: p.files, line: `Reading files: ${p.read} of ${p.files}` }
            : p.phase === "done" ? { done: p.series, of: p.series, line: `Done: ${p.series} series` }
            : { done: p.seriesDone, of: p.series, line: `${p.phase === "copies" ? "Making working copies" : "Adding series"}: ${p.seriesDone} of ${p.series}` });
        },
      });
    });
  } catch (e) {
    return Promise.reject(e);
  }
  const run = started.done;
  importing.set(root, run);
  run.finally(() => { if (importing.get(root) === run) importing.delete(root); }).catch(() => {});
  return run;
}

async function importNow(root: string, files: string[], opts: ImportOptions, within?: SeriesSource): Promise<ImportResult> {
  const t0 = performance.now();
  const prog: ImportProgress = { phase: "reading", files: files.length, read: 0, dicom: 0, series: 0, seriesDone: 0 };
  const skipped: { file: string; reason: string }[] = [];
  let skippedCount = 0;
  const skip = (file: string, reason: string) => { skippedCount++; if (skipped.length < 200) skipped.push({ file, reason }); };
  for (const l of opts.left ?? []) skip(l.file, l.reason);
  const notes: string[] = [];
  const created = new Map<string, string[]>(); // series -> files THIS import put in place, while it is being copied
  // A STOP KEEPS WHAT IS WHOLE (critic 2026-11-17, qa/2026-11-17-jobs.md finding 1: a stop after the first series took
  // back the files of the series already in the catalog, leaving rows with no files, and said "nothing was added"). A
  // series in the catalog is whole and stays, with its files; only the series being copied when the stop came is taken
  // back (its files, and the folders it left empty); the result lists what was added and says the rest was not.
  const done: ImportedSeries[] = [];
  const stoppedResult = async (): Promise<ImportResult> => {
    const dirs = new Set<string>();
    for (const list of created.values()) for (const rel of list) {
      await Deno.remove(`${root}/${rel}`).catch(() => {});
      dirs.add(rel.slice(0, rel.lastIndexOf("/")));
    }
    // And the folders it left empty, up to the top folder (version 1's rule).
    for (const d of dirs) for (let rel = d; rel.includes("/"); rel = rel.slice(0, rel.lastIndexOf("/"))) {
      if (await Deno.remove(`${root}/${rel}`).then(() => false, () => true)) break;
    }
    prog.phase = "done";
    opts.onProgress?.({ ...prog });
    const note = done.length ? `Stopped: ${done.length} series ${done.length === 1 ? "was" : "were"} added before the stop; the rest was not.` : "Stopped: nothing was added.";
    return { series: [...done], alreadySeries: [], failed: [], already: 0, skipped, skippedCount, notes: [note], patients: new Set(done.map((x) => x.patientID)).size, studies: new Set(done.map((x) => x.studyUID)).size, instances: done.reduce((n, x) => n + x.instances, 0), ms: Math.round(performance.now() - t0), stopped: true };
  };

  // 1. The headers.
  const found: Found[] = [];
  for (const path of files) {
    if (opts.stopped?.()) return await stoppedResult();
    prog.read++;
    if (prog.read % 50 === 0) opts.onProgress?.({ ...prog });
    let h: Map<string, string>, size: number;
    try {
      ({ h, size } = await head(path));
    } catch (e) {
      skip(path, `could not be read (${(e as Error).message})`);
      continue;
    }
    if (size < 132) { skip(path, "too small to be a DICOM file"); continue; }
    if (h.get("00020002") === DICOMDIR_CLASS || h.get("00080016") === DICOMDIR_CLASS) { skip(path, "a DICOMDIR (a disc's table of contents), not an image"); continue; }
    const sop = h.get("00080018") ?? "", study = h.get("0020000D") ?? "", series = h.get("0020000E") ?? "";
    if (!UID.test(sop) || !UID.test(study) || !UID.test(series)) {
      const form = NOT_READ_YET[h.get("00020010") ?? ""];
      skip(path, form ? `a DICOM file in a form Albula cannot read yet (${form})` : "not a DICOM image (no instance, series and study identifiers)");
      continue;
    }
    found.push({ path, sop, study, series, h });
    prog.dicom++;
  }

  // 2. What is new.
  const rec = openRecord(root);
  const known = new Set<string>();
  try {
    const q = rec.prepare("SELECT 1 FROM images WHERE sop = ?");
    for (const f of found) if (q.get(f.sop)) known.add(f.sop);
  } finally {
    rec.close();
  }
  const seen = new Set<string>();
  let already = 0;
  const bySeries = new Map<string, Found[]>();
  const alreadyBy = new Map<string, Found[]>();
  for (const f of found) {
    if (known.has(f.sop)) { already++; alreadyBy.set(f.series, [...(alreadyBy.get(f.series) ?? []), f]); continue; }
    if (seen.has(f.sop)) { skip(f.path, "the same image is in two files; added once"); continue; }
    seen.add(f.sop);
    bySeries.set(f.series, [...(bySeries.get(f.series) ?? []), f]);
  }

  // 3 and 4. Copied into place, then each series into the catalog in a step of its own.
  prog.phase = "adding";
  prog.series = bySeries.size;
  opts.onProgress?.({ ...prog });
  const failed: ImportResult["failed"] = [];
  const series: ImportedSeries[] = [];
  const description = (list: Found[]) => list[0].h.get("0008103E") ?? "";
  for (const [uid, list] of bySeries) {
    if (opts.stopped?.()) return await stoppedResult();
    const first = list[0];
    if (list.some((f) => f.study !== first.study)) notes.push(`The images of “${description(list) || "a scan"}” named ${new Set(list.map((f) => f.study)).size} different studies; all were filed under the first.`);
    const mine: string[] = [], from: string[] = [], placed: { file: string; sop: string }[] = [];
    try {
      for (const f of list) {
        if (opts.stopped?.()) { created.set(uid, mine); return await stoppedResult(); }
        if (opts.inPlace) { // named where it is; nothing copied, nothing to take back
          placed.push({ file: f.path, sop: f.sop });
          continue;
        }
        const rel = ctkInstancePath(first.study, f.series, f.sop);
        const dest = `${root}/${rel}`;
        if (!(await exists(dest))) {
          await Deno.mkdir(dest.slice(0, dest.lastIndexOf("/")), { recursive: true });
          await Deno.copyFile(f.path, dest);
          mine.push(rel);
          from.push(f.path);
        }
        placed.push({ file: rel, sop: f.sop });
      }
      prog.copied = (prog.copied ?? 0) + 1;
      catalogSeries(root, first, placed, !!opts.inPlace, sourceOf(list.map((f) => f.path), opts, within));
      created.delete(uid); // in the catalog: whole, kept by a stop from here on
      if (opts.move) for (const src of from) await Deno.remove(src).catch(() => {});
      series.push({ uid, studyUID: first.study, patientID: first.h.get("00100020") ?? "", patientName: first.h.get("00100010") ?? "",
        modality: first.h.get("00080060") ?? "OT", description: description(list), instances: list.length });
      done.push(series[series.length - 1]);
    } catch (e) {
      for (const rel of mine) await Deno.remove(`${root}/${rel}`).catch(() => {});
      failed.push({ uid, description: description(list), error: (e as Error).message });
    }
    prog.seriesDone++;
    opts.onProgress?.({ ...prog });
  }

  // 5. The working copies of the new series.
  if (opts.copies !== false) {
    prog.phase = "copies";
    opts.onProgress?.({ ...prog });
    const r = openRecord(root);
    let filesOf: (u: string) => string[];
    try {
      const all = new Map<string, string[]>();
      for (const s of series) all.set(s.uid, (r.prepare("SELECT file FROM images WHERE series = ?").all(s.uid) as { file: string }[]).map((x) => x.file));
      filesOf = (u) => all.get(u) ?? [];
    } finally {
      r.close();
    }
    for (const s of series) s.copy = await copyOnEntry(root, s.uid, s.modality, filesOf(s.uid));
    // The segmentations among them, asked for again now that their scans' copies are made (a segmentation taken in
    // before its scan was named too early, above).
    const segs = series.filter((s) => s.modality.toUpperCase() === "SEG").map((s) => ({ series: s.uid }));
    if (segs.length) void labelCopiesSoon(root, segs);
  }

  // Which private fields each new series holds (version 1 did this at import too); a failure takes nothing back.
  if (series.length) await checkPrivateFields(root, series.map((s) => s.uid)).catch(() => undefined);

  prog.phase = "done";
  opts.onProgress?.({ ...prog });
  const alreadySeries: ImportedSeries[] = [...alreadyBy].filter(([uid]) => !bySeries.has(uid)).map(([uid, list]) => ({
    uid, studyUID: list[0].study, patientID: list[0].h.get("00100020") ?? "", patientName: list[0].h.get("00100010") ?? "",
    modality: list[0].h.get("00080060") ?? "OT", description: list[0].h.get("0008103E") ?? "", instances: list.length,
  }));
  return {
    series, alreadySeries, failed, already, skipped, skippedCount, notes,
    patients: new Set(series.map((s) => `${s.patientID || s.studyUID}\u0000${s.patientName}`)).size,
    studies: new Set(series.map((s) => s.studyUID)).size,
    instances: series.reduce((n, s) => n + s.instances, 0),
    ms: Math.round(performance.now() - t0),
  };
}
