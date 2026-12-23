// WRITING, THROUGH THE MODULE (step 2, STEP-2.md item 7; Ron, 2026-11-12: "the relation of the db module writing to
// the new core is part of the reorganization. To me it belongs to 2"). The module is the one writer of its database:
// every change is one step that either happens whole or not at all, in the record file, and is recorded with its recipe.
//
// ONE WRITER: every write here is one SQLite transaction begun with BEGIN IMMEDIATE, which takes the file's write lock
// first. Another program writing the same record file at that moment makes this one wait up to two seconds and then
// refuse, in plain words; two writes are never interleaved. Inside the app, each write's transaction runs without a
// pause (no waiting inside it), so two of the app's own writes cannot interleave either.
//
// This file: the service the saving modules use to put a file Albula wrote into the database (version 1's
// desktop/db-index.ts `indexFilesIntoDatabase`, with its "made from" record now in the same step instead of a second
// file), series attributes, and cohorts. A series that enters a database gets its working copy then (STEP-2.md item 5;
// Ron, 2026-09-23: "that conversion should happen when moving a data set into the db").

import type { WorkingCopyMade } from "./declaration.ts";
import type { DatabaseSync } from "node:sqlite";
import { everySceneDocument, openRecord, realFolder } from "./record.ts";
import { copyFacts, recordSource, removeCopyRows, removeSources, type SeriesSource, writeCopyRow } from "./provenance.ts";
import { removeJobRows } from "./job-records.ts";
import { CONVERTER } from "./copies.ts";
import { convertSeries, NOT_IMAGES, NotAScan } from "./convert.ts";
import { localStamp } from "../../core/local-time.ts";

/** DICOM UIDs are digits and dots and nothing else. */
const UID = /^[0-9][0-9.]{0,63}$/;

/** How long a write waits for another program's write before it is refused. */
const WAIT_MS = 2000;

/** One write: a transaction that holds the file's write lock from its start; refused in plain words if another program
 *  is writing the same database. `fn` must not wait (no await inside). */
export function oneStep<T>(folder: string, fn: (db: DatabaseSync) => T): T {
  const db = openRecord(folder, true);
  try {
    db.exec(`PRAGMA busy_timeout = ${WAIT_MS};`);
    try {
      db.exec("BEGIN IMMEDIATE;");
    } catch (e) {
      if (/busy|locked/i.test((e as Error).message)) throw new Error("Another program is writing to this database right now; nothing was changed. Try again in a moment.");
      throw e;
    }
    try {
      const out = fn(db);
      db.exec("COMMIT;");
      return out;
    } catch (e) {
      db.exec("ROLLBACK;");
      throw e;
    }
  } finally {
    db.close();
  }
}

/** A path inside the database folder, as written (no "..", not absolute). Version 1's `insideDatabase`. */
export function insideDatabase(rel: string): boolean {
  return !!rel && !rel.startsWith("/") && !rel.split("/").some((p) => p === ".." || p === "") && !rel.includes("\\");
}

/** What a saving module says about each file it wrote (version 1's `IndexMeta`, unchanged). */
export interface FileMeta {
  sopInstanceUID: string;
  seriesInstanceUID: string;
  studyInstanceUID: string;
  modality: string;
  seriesNumber?: number | string;
  seriesDate?: string;
  seriesTime?: string;
  seriesDescription?: string;
  frameOfReferenceUID?: string;
  /** Version 1's display columns; not kept (Slicer's display bookkeeping). */
  displayedSize?: string;
  numberOfFrames?: number;
  /** The series this one was made from. */
  derivedFrom?: { parentSeriesUID: string; kind?: string; label?: string };
  /** The one case a patient and a study are made here: a volume that came from a file, with nothing in the database
   *  to attach it to (Ron, 2026-09-20). The patient is reused when one with this Patient ID exists. */
  newStudy?: { patientName: string; patientID: string; patientComments?: string; studyDescription?: string; studyDate?: string; studyTime?: string; patientSex?: string; patientAge?: string };
}

/** Version 1's form for a series' date in the catalog (2026-09-07, not DICOM's 20260907), kept so rows sort together. */
const seriesDate = (d: string | undefined) => d && /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d ?? null;
/** A whole number given as text is kept as a number, as Slicer's catalog kept it. (Version 1 wrote 0 for a saved series'
 *  acquisition number, echo number and temporal position; nothing in the file says 0, so they stay empty now.) */
const num = (v: number | string | undefined) => v === undefined || v === "" ? null : typeof v === "number" ? v : /^-?\d+$/.test(v) ? Number(v) : v;
const stamp = () => localStamp();

export interface Added {
  series: string;
  instances: number;
  /** The working copy made on entry: made, not a scan (with the reader's reason), not tried (not an image), failed. */
  copy: WorkingCopyMade;
}

/**
 * Puts a series of files Albula wrote (already in the database folder) into the database, as one step: the series and
 * its images in the catalog (and, for a volume from a file, its patient and study), and the record of what it was made
 * from. Then its working copy is made. Every file must belong to one series.
 */
export async function addSeries(folder: string, files: { file: string; meta: FileMeta }[], opts: { copy?: boolean; parentMustExist?: boolean; source: SeriesSource }): Promise<Added> {
  const root = realFolder(folder);
  if (!files.length) throw new Error("Nothing to add.");
  const m = files[0].meta;
  for (const f of files) {
    for (const uid of [f.meta.sopInstanceUID, f.meta.seriesInstanceUID, f.meta.studyInstanceUID]) {
      if (!UID.test(uid)) throw new Error(`Not a DICOM identifier: ${uid}`);
    }
    if (f.meta.seriesInstanceUID !== m.seriesInstanceUID) throw new Error("One call adds one series; these files name more than one.");
    if (!insideDatabase(f.file)) throw new Error(`Not a place inside the database: ${f.file}`);
    if (!(await Deno.lstat(`${root}/${f.file}`).then(() => true, () => false))) throw new Error(`No such file in the database folder: ${f.file}`);
  }
  if (m.derivedFrom && !UID.test(m.derivedFrom.parentSeriesUID)) throw new Error(`Not a DICOM identifier: ${m.derivedFrom.parentSeriesUID}`);
  const now = stamp();
  oneStep(root, (db) => {
    // A segmentation saved (piece 4b-2): the scan it was made from must still be here, checked in the same step.
    if (opts.parentMustExist && m.derivedFrom && !db.prepare("SELECT 1 FROM series WHERE uid = ?").get(m.derivedFrom.parentSeriesUID)) {
      throw new Error("the scan it was made on is no longer in this database");
    }
    const study = db.prepare("SELECT 1 FROM studies WHERE uid = ?").get(m.studyInstanceUID);
    if (!study) {
      const ns = m.newStudy;
      if (!ns) throw new Error("The study this belongs to is not in this database, so there is nothing to attach it to.");
      let patient = (db.prepare("SELECT id FROM patients WHERE patient_id = ? ORDER BY id LIMIT 1").get(ns.patientID) as { id: number } | undefined)?.id;
      if (patient === undefined) {
        patient = Number(db.prepare("INSERT INTO patients (name, patient_id, birth_date, birth_time, sex, age, comments, added) VALUES (?,?,?,?,?,?,?,?)")
          .run(ns.patientName, ns.patientID, "", "", ns.patientSex ?? "", ns.patientAge ?? "", ns.patientComments ?? "", now).lastInsertRowid);
      }
      db.prepare("INSERT INTO studies (uid, patient, study_id, date, time, description, accession, modalities, institution, referring_physician, performing_physician, added) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(m.studyInstanceUID, patient, "1", ns.studyDate ?? "", ns.studyTime ?? "", ns.studyDescription ?? "", "", m.modality, "", "", "", now);
    }
    const existed = !!db.prepare("SELECT 1 FROM series WHERE uid = ?").get(m.seriesInstanceUID);
    db.prepare(`INSERT OR REPLACE INTO series (uid, study, number, date, time, description, modality, frame_of_reference, added)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(m.seriesInstanceUID, m.studyInstanceUID, num(m.seriesNumber ?? 0), seriesDate(m.seriesDate),
      m.seriesTime ?? null, m.seriesDescription ?? null, m.modality, m.frameOfReferenceUID ?? null, now);
    const img = db.prepare("INSERT OR REPLACE INTO images (sop, series, file, url, added) VALUES (?,?,?,?,?)");
    for (const f of files) img.run(f.meta.sopInstanceUID, m.seriesInstanceUID, f.file, "", now);
    // Where it came from (stage 1, piece 6), in the same step as its rows.
    recordSource(db, m.seriesInstanceUID, opts.source, now, { existed });
    if (m.derivedFrom) {
      // A child has one parent to be drawn under: a new record replaces the earlier one (notes stay).
      db.prepare("DELETE FROM made_from WHERE child = ? AND kind <> 'note'").run(m.seriesInstanceUID);
      db.prepare("INSERT INTO made_from (child, parent, kind, label, created_at) VALUES (?,?,?,?,?)")
        .run(m.seriesInstanceUID, m.derivedFrom.parentSeriesUID, m.derivedFrom.kind ?? "algorithm", m.derivedFrom.label ?? "derived", localStamp());
    }
  });
  // `copy: false`: a file that is not a scan to look at (a scene's copy in DICOM, a Secondary Capture whose picture is a
  // placeholder, not an image of the patient).
  if (opts.copy === false) return { series: m.seriesInstanceUID, instances: files.length, copy: { made: false, why: "not a scan (a scene's copy in DICOM)" } };
  return { series: m.seriesInstanceUID, instances: files.length, copy: await copyOnEntry(root, m.seriesInstanceUID, m.modality, files.map((f) => f.file)) };
}

/** The working copy of a series that has just entered the database (or why there is none). */
export async function copyOnEntry(root: string, series: string, modality: string, files: string[]): Promise<Added["copy"]> {
  // A SEGMENTATION THAT ARRIVED gets its working copy from whoever took it in, once the scans taken in with it have
  // theirs (import.ts, database.ts copySoon; label-copies.ts): asked here it came before its scan's copy, and a maker was
  // started for nothing (the step 3 critic, finding 8). Never the copy of an image, which it is not.
  if (NOT_IMAGES.has(modality.toUpperCase())) return { made: false, why: `not an image (${modality})` };
  try {
    const c = await convertSeries(root, series, files);
    const facts = await copyFacts(root, series, c.imageCheck);
    oneStep(root, (db) => {
      writeCopyRow(db, { series, converter: c.converter, files: c.source.files, bytes: c.source.bytes, newestMs: c.source.newestMs, fingerprint: c.source.fingerprint, frames: c.frames }, `converter ${c.converter}, as the series came in`, facts);
      db.prepare("DELETE FROM not_copied WHERE series = ?").run(series);
    });
    return { made: true, ms: c.ms };
  } catch (e) {
    if (e instanceof NotAScan) {
      oneStep(root, (db) => db.prepare("INSERT OR REPLACE INTO not_copied (series, why, converter, decided) VALUES (?,?,?,?)").run(series, e.message, CONVERTER, localStamp()));
      return { made: false, why: `not a scan: ${e.message}` };
    }
    return { made: false, why: `the working copy could not be made: ${(e as Error).message}` };
  }
}

/** Who set a series attribute (version 1's `AttributeSource`). */
export type AttributeSource = "user" | "haversack" | "albula-diffusion" | "albula-scene";

/** Sets (or, with an empty value, removes) one attribute of a series. */
export function setAttribute(folder: string, series: string, key: string, value: string, source: AttributeSource = "user"): void {
  if (!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key)) throw new Error("An attribute's name is a letter followed by letters, digits or underscores (at most 32).");
  oneStep(realFolder(folder), (db) => {
    if (!db.prepare("SELECT 1 FROM series WHERE uid = ?").get(series)) throw new Error("This series is not in the database.");
    if (value.trim()) {
      db.prepare("INSERT OR REPLACE INTO attributes (series, key, value, source, recorded) VALUES (?,?,?,?,?)").run(series, key, value.trim(), source, localStamp());
    } else db.prepare("DELETE FROM attributes WHERE series = ? AND key = ?").run(series, key);
  });
}

// COHORTS (Ron, 2026-09-22: "I will need the capability to define a cohort and add and remove data sets from a
// cohort"): a name and a set of patients (by Patient ID) and studies, not series (Ron: "no series").
export type CohortLevel = "patient" | "study";
export interface Cohort { name: string; created: string; patients: string[]; studies: string[] }

export function cohorts(folder: string): Cohort[] {
  const db = openRecord(realFolder(folder));
  try {
    const members = db.prepare("SELECT cohort, level, uid FROM cohort_members").all() as { cohort: string; level: CohortLevel; uid: string }[];
    return (db.prepare("SELECT name, created FROM cohorts ORDER BY name").all() as { name: string; created: string }[]).map((c) => ({
      ...c,
      patients: members.filter((m) => m.cohort === c.name && m.level === "patient").map((m) => m.uid),
      studies: members.filter((m) => m.cohort === c.name && m.level === "study").map((m) => m.uid),
    }));
  } finally {
    db.close();
  }
}

/** Adds and removes members in one step; the cohort is made if it is new. */
export function setCohortMembers(folder: string, name: string, add: { level: CohortLevel; uid: string }[], remove: { level: CohortLevel; uid: string }[] = []): void {
  const n = name.trim();
  if (!n) throw new Error("A cohort needs a name.");
  const ok = (m: { level: CohortLevel; uid: string }) => (m.level === "patient" || m.level === "study") && !!m.uid;
  const now = localStamp();
  oneStep(realFolder(folder), (db) => {
    db.prepare("INSERT OR IGNORE INTO cohorts (name, created) VALUES (?, ?)").run(n, now);
    for (const m of add.filter(ok)) db.prepare("INSERT OR IGNORE INTO cohort_members (cohort, level, uid, added) VALUES (?,?,?,?)").run(n, m.level, m.uid, now);
    for (const m of remove.filter(ok)) db.prepare("DELETE FROM cohort_members WHERE cohort = ? AND level = ? AND uid = ?").run(n, m.level, m.uid);
  });
}

/** The name and its membership go; nothing else. */
export function deleteCohort(folder: string, name: string): void {
  const n = name.trim();
  oneStep(realFolder(folder), (db) => {
    db.prepare("DELETE FROM cohort_members WHERE cohort = ?").run(n);
    db.prepare("DELETE FROM cohorts WHERE name = ?").run(n);
  });
}

// DELETING SERIES (version 1's desktop/db-index.ts `deleteSeriesLocked`, with its rules):
//   - A SERIES A SAVED SCENE USES STAYS (Ron, 2026-11-08: kept "while a version uses it"): refused, naming the scene;
//     a scene that cannot be read stops the delete (fail closed).
//   - THE ARCHIVE IS NEVER DELETED FROM (desktop/archive.ts; Ron, 2026-10-28: "park the original data in an archive and
//     then be aggressive about the working db"): a file the archive's list names is not removed; the whole delete is
//     refused and nothing changes. Except a scene's own save replacing its DICOM object (`replacingInArchive`), which
//     takes the old one off the list in the same step.
//   - Only files no remaining row names, and only files inside the database folder (a row naming a file elsewhere is
//     the person's own file, left in place). What is removed goes to the Trash (Ron, 2026-10-29: "The way I deal with
//     trash is the empty button"), so a mistake can be put back.
//   - Study and patient rows stay, even when emptied.
//   - With the series go, in the same step: its "made from" records (as child or parent), its attributes, its working
//     copy's recipe; then its working copy and the cache files named by it. (Version 1 left the attributes behind,
//     which is how attributes pointing at nothing came about.)

/** Which series a scene document names (version 1's logic/scene/check.ts `seriesNamed`; the database keeps its own, and
 *  Load / Save's copy is unused: the review of 2026-11-28, leftovers, finding 13): those its nodes name, and those an add-on's own block names. AN ADD-ON'S BLOCK (version 1's `extensions`,
 *  logic/scene/extensions.ts) names its series in its own words: the diffusion module's "series" and "tracts" (the Prisma
 *  scene's tract set, 145 MB). Reading only the nodes left that tract set deletable while its scene uses it, and out of a
 *  move between databases (critic 2026-11-19, qa/2026-11-19-step-5-plan.md, rerun R2; version 1 had the same gap). In a
 *  block, a string counts only when `isSeries` says it is a series where the list is used: a string that merely has an
 *  identifier's shape (a version "0.2.0", a study's identifier) would otherwise keep a scene from leaving in a move, whose
 *  test is that every series the scene names leaves (critic 2026-11-19, qa/2026-11-19-delete-guard.md finding 1).
 *  `isSeries` IS REQUIRED (the critic's rerun, R2): left out, the blocks would go unread and the gap above come back with
 *  every test passing; a caller with no list of series says so with `() => false` and why. */
export function seriesNamedByScene(doc: Record<string, unknown>, isSeries: (uid: string) => boolean): string[] {
  const out: string[] = [];
  for (const n of Object.values((doc.nodes as Record<string, Record<string, unknown>>) ?? {})) {
    const dcm = n?.dicom as Record<string, unknown> | undefined;
    if (typeof dcm?.seriesInstanceUID === "string") out.push(dcm.seriesInstanceUID);
    for (const d of (n?.documents as Record<string, unknown>[] | undefined) ?? []) if (typeof d?.seriesInstanceUID === "string") out.push(d.seriesInstanceUID);
  }
  const walk = (x: unknown): void => {
    if (typeof x === "string") { if (x.length <= 64 && DICOM_UID.test(x) && isSeries(x)) out.push(x); }
    else if (Array.isArray(x)) for (const v of x) walk(v);
    else if (x && typeof x === "object") for (const v of Object.values(x)) walk(v);
  };
  walk(doc.extensions);
  return out;
}

/** A DICOM identifier's shape: numbers joined by dots, at least two (PS3.5 9.1). */
const DICOM_UID = /^[0-9]+(\.[0-9]+)+$/;

/** A path as the archive's guard compares it (version 1's archive.ts normalizePath): relative to the database, no "./",
 *  no doubled or trailing "/"; an absolute path under the database folder made relative. */
export function normalPath(root: string, path: string): string {
  let p = path.replace(/\\/g, "/");
  if (p.startsWith(root + "/")) p = p.slice(root.length + 1);
  if (p.startsWith("/")) return p.replace(/\/{2,}/g, "/");
  return p.split("/").filter((x) => x && x !== ".").join("/");
}

export interface DeleteOptions {
  /** A scene's own save replacing its DICOM object, which the archive then lists in the old one's place. */
  replacingInArchive?: boolean;
  /** Scenes moving away with these series (a move between databases): their uses do not hold them. */
  leaving?: string[];
  /** Where removed files go: the macOS Trash unless given (tests give a folder of their own). */
  trash?: (path: string) => Promise<void>;
  /** Why, as the copies' events say it (default: deleted from the database; a move: moved to the other database). */
  why?: string;
}

export interface Deleted {
  series: number;
  images: number;
  /** The files put in the Trash (as the catalog named them). */
  files: string[];
  madeFrom: number;
  attributes: number;
  copyRemoved: boolean;
  /** Files the rows named outside the database folder: the person's own, left in place. */
  leftInPlace: string[];
  /** Files the Trash refused: they stay in the folder without their rows (the maintenance function reports them). */
  notTrashed: string[];
}

/** THE ARCHIVE'S GUARD: which of these files are on the archive's list (its list replayed, adds then removes, in order), which
 *  the app never deletes from. Shared by deleteSeries and the scene delete (scenes.ts), so both read the list one way. */
export function inArchive(db: DatabaseSync, root: string, files: string[]): string[] {
  const listed = new Set<string>();
  for (const a of db.prepare("SELECT op, path FROM archive ORDER BY seq").all() as { op: string; path: string }[]) {
    if (a.op === "add") listed.add(normalPath(root, a.path));
    else listed.delete(normalPath(root, a.path));
  }
  return files.filter((f) => listed.has(normalPath(root, f)));
}

export async function deleteSeries(folder: string, uids: string[], opts: DeleteOptions = {}): Promise<Deleted> {
  const root = realFolder(folder);
  const list = [...new Set(uids)];
  for (const u of list) if (!UID.test(u)) throw new Error(`Not a DICOM identifier: ${u}`);
  const trash = opts.trash ?? (await import("./retire.ts")).macTrash;
  const going = new Set(list);
  // Everything decided inside the one step, so what is checked stays true while the rows go.
  const plan = oneStep(root, (db) => {
    const present = (db.prepare(`SELECT uid FROM series WHERE uid IN (${list.map(() => "?").join(",")})`).all(...list) as { uid: string }[]).map((r) => r.uid);
    if (list.length === 1 && !present.length) throw new Error("There is no such series in this database.");
    // A series a scene uses stays.
    const leaving = new Set(opts.leaving ?? []);
    const isSeries = (u: string) => !!db.prepare("SELECT 1 FROM series WHERE uid = ?").get(u);
    if (!opts.replacingInArchive) {
      const used: string[] = [], work: string[] = [];
      // Every version of every scene, the earlier ones too (step 5 piece 5; Ron, 2026-11-08: "a series kept while a version
      // uses it").
      for (const s of everySceneDocument(db)) {
        if (leaving.has(s.uid)) continue;
        let doc: Record<string, unknown>;
        try {
          doc = JSON.parse(new TextDecoder().decode(s.document));
        } catch {
          throw new Error(`The saved scene “${s.name}” cannot be read; nothing is deleted until it is looked at.`);
        }
        if (seriesNamedByScene(doc, isSeries).some((u) => going.has(u))) (s.v ? used : work).push(s.v ? `the scene “${s.name}” (version ${s.v})` : `the unsaved work of the scene “${s.name}”`);
      }
      // THE REMEDY SAID FOR EACH (critic 2026-11-20, piece 7, finding 7): a version is deleted with its scene; unsaved work is
      // saved or discarded (the Scenes module: the scene chosen, the space bar).
      const stays = list.length === 1 ? "it stays" : "these stay";
      if (used.length) throw new Error(`Still used by ${[...new Set([...used, ...work])].join("; ")}: ${stays} until ${work.length ? "that scene is deleted, or its unsaved work saved or discarded" : "that scene is deleted"}.`);
      if (work.length) throw new Error(`Still used by ${[...new Set(work)].join("; ")}: ${stays} until that work is saved or discarded (in Scenes, choose the scene and press the space bar).`);
    }
    const rows = (db.prepare(`SELECT file FROM images WHERE series IN (${list.map(() => "?").join(",")})`).all(...list) as { file: string | null }[])
      .map((r) => r.file ?? "").filter(Boolean);
    // A file another series still names is not this series' to remove.
    const kept = new Set((db.prepare(`SELECT DISTINCT file FROM images WHERE series NOT IN (${list.map(() => "?").join(",")}) AND file IN (SELECT file FROM images WHERE series IN (${list.map(() => "?").join(",")}))`)
      .all(...list, ...list) as { file: string }[]).map((r) => r.file));
    const remove = [...new Set(rows.filter((r) => !kept.has(r)))];
    const guarded = inArchive(db, root, remove);
    if (guarded.length && !opts.replacingInArchive) {
      throw new Error(`${guarded.length === 1 ? "A file" : `${guarded.length} files`} of ${list.length === 1 ? "this series" : "these series"} ${guarded.length === 1 ? "is" : "are"} in the archive, which the app never deletes from (for example ${guarded[0]}). Nothing was deleted.`);
    }
    const ph = list.map(() => "?").join(",");
    const n = (sql: string) => { // the list, once for each "IN (…)" in the statement
      const times = (sql.match(/\?/g)?.length ?? 0) / list.length;
      return Number(db.prepare(sql).run(...Array.from({ length: times }, () => list).flat()).changes);
    };
    const images = n(`DELETE FROM images WHERE series IN (${ph})`);
    const series = n(`DELETE FROM series WHERE uid IN (${ph})`);
    const madeFrom = n(`DELETE FROM made_from WHERE child IN (${ph}) OR parent IN (${ph})`);
    const attributes = n(`DELETE FROM attributes WHERE series IN (${ph})`);
    removeCopyRows(db, list, "delete", opts.why ?? "the series was deleted from the database");
    // Where it came from goes with it, as its other rows do (ONE-COPY-STAGE-1.md section 4); its copy's events stay.
    removeSources(db, list);
    // A job's outcomes and claims on it too (job-records.ts; AI-AT-IMPORT-PLAN.md services 4 and 5).
    removeJobRows(db, list);
    n(`DELETE FROM not_copied WHERE series IN (${ph})`);
    const at = localStamp();
    if (opts.replacingInArchive) {
      for (const g of guarded) db.prepare("INSERT INTO archive (op, path, added, note) VALUES ('remove', ?, ?, 'replaced by the scene''s next save')").run(g, at);
    }
    // The files that will go, listed in the same step as the rows (critic 2026-11-12, build, findings 1 and 4): never
    // in the Trash without being listed, and the maintenance function knows them for a deleted series' files, not
    // unnamed DICOM files to add back. One the Trash refuses is marked so below.
    for (const f of remove) db.prepare("INSERT INTO removed (path, bytes, why, at) VALUES (?, NULL, 'deleted with its series', ?)").run(f, at);
    return { images, series, madeFrom, attributes, remove, at };
  });
  // Files last: to the Trash, only inside the database folder, never through a link (the path the row names).
  const files: string[] = [], leftInPlace: string[] = [], notTrashed: string[] = [];
  for (const f0 of plan.remove) {
    // A row naming a file by its absolute path under the database folder names the database's own file (version 1's
    // rule, db-index.ts); any other absolute path is the person's own file.
    const f = f0.startsWith(`${root}/`) && !f0.split("/").includes("..") ? f0.slice(root.length + 1) : f0;
    if (!insideDatabase(f)) {
      leftInPlace.push(f0);
      continue;
    }
    if (!(await Deno.lstat(`${root}/${f}`).then(() => true, () => false))) continue;
    try {
      await trash(`${root}/${f}`);
      files.push(f0);
    } catch {
      notTrashed.push(f0);
    }
  }
  const notThere = plan.remove.filter((f) => !files.includes(f) && !notTrashed.includes(f) && !leftInPlace.includes(f));
  if (notTrashed.length || leftInPlace.length || notThere.length) {
    oneStep(root, (db) => {
      const mark = db.prepare("UPDATE removed SET why = ? WHERE path = ? AND at = ?");
      for (const f of notTrashed) mark.run("deleted with its series; the Trash refused it, so it is still in the database folder", f, plan.at);
      for (const f of leftInPlace) mark.run("its series was deleted; the file lies outside the database folder and was left where it is", f, plan.at);
      for (const f of notThere) mark.run("deleted with its series; the file was already gone", f, plan.at);
    });
  }
  // Derived from these series alone: the working copy (and a half-written one), and cache files named by the series.
  let copyRemoved = false;
  for await (const e of await Deno.stat(`${root}/SlicerAlbula-Zarr`).then(() => Deno.readDir(`${root}/SlicerAlbula-Zarr`), () => [] as Deno.DirEntry[])) {
    // Its copy, one half written or set aside, and the note that it has no scan to lie on.
    const owner = /^(.+?)(\.zarr(\.part-.*|\.old-.*)?|\.none\.json)$/.exec(e.name)?.[1];
    if (owner && going.has(owner)) {
      await Deno.remove(`${root}/SlicerAlbula-Zarr/${e.name}`, { recursive: true });
      copyRemoved = true;
    }
  }
  // A segmentation's working copy (label-copy.ts), and a half-written or set-aside one.
  for await (const e of await Deno.stat(`${root}/SlicerAlbula-Labels`).then(() => Deno.readDir(`${root}/SlicerAlbula-Labels`), () => [] as Deno.DirEntry[])) {
    // Its copy, one half written or set aside, and the note that it has no scan to lie on.
    const owner = /^(.+?)(\.zarr(\.part-.*|\.old-.*)?|\.none\.json)$/.exec(e.name)?.[1];
    if (owner && going.has(owner)) {
      await Deno.remove(`${root}/SlicerAlbula-Labels/${e.name}`, { recursive: true });
      copyRemoved = true;
    }
  }
  for await (const e of await Deno.stat(`${root}/SlicerAlbula-Cache`).then(() => Deno.readDir(`${root}/SlicerAlbula-Cache`), () => [] as Deno.DirEntry[])) {
    const owner = /^(?:.*[-_])?((?:\d+\.)+\d+)\.[A-Za-z][A-Za-z0-9.]*$/.exec(e.name)?.[1];
    if (e.isFile && owner && going.has(owner)) await Deno.remove(`${root}/SlicerAlbula-Cache/${e.name}`).catch(() => {});
  }
  return { series: plan.series, images: plan.images, files, madeFrom: plan.madeFrom, attributes: plan.attributes, copyRemoved, leftInPlace, notTrashed };
}
