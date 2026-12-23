// THE RECORD FILE OF ONE DATABASE: `albula.sqlite` in the database's folder (step 2, Contents of the workspace's
// STEP-2.md, item 2). One file per database holds everything about it that is not an image file: the catalog
// (patients, studies, series, images and where each file lies), the scenes themselves, the "made from" records and series
// attributes, cohorts, the description, the archive's list (which files the app never removes), the working copies'
// recipes, which downloaded subjects are converted (the test cases), what was put in the Trash, and the reports of the
// maintenance function. (Scene versions and unsaved work,
// which version 1 kept in folders beside a scene, are kept by the database's scenes, database/server/scenes.ts.) Pieces kept apart drift apart; a record kept in one file, written in one step, cannot disagree
// with itself.
//
// Only the database module opens this file (albula/database/). Runs in Deno (the app's background program), never in
// the page. SQLite is Deno's own (node:sqlite), so nothing is added.
//
// THE REAL PATH FIRST: Deno's SQLite will not open a file through a symbolic link (measured 2026-11-12: the databases
// folder is reached through a link, and the open failed with "unable to open database file"; through the real folder
// it opened). So every open resolves the folder's real path.
//
// WHICH COLUMNS ARE FACTS FROM THE DICOM HEADERS, AND WHICH ARE NOT (STEP-2.md: "Most of it is copied from the DICOM
// files' headers and can be rebuilt from them; what is not in any header ... is kept as an original"): `HEADER` and
// `ORIGINAL` below name them, column by column, and the tests and the maintenance function use these lists, not a copy.

import { DatabaseSync } from "node:sqlite";

/** The file's name in a database folder. */
export const RECORD_FILE = "albula.sqlite";

/** The record file's own layout version: moves by hand when an existing table or column changes, with the reason. A table
 *  made by its writer when first needed (`scene_versions`, `series_source`, `copy_events`) does not move it: an Albula
 *  that does not know the table never reads it (ONE-COPY-STAGE-1.md section 4).
 *  THE ONE EXCEPTION FOR A COLUMN (the critic of the afternoon fixes, 2026-12-13, finding 3): a column added to an existing
 *  table, made by its writer when first needed, that may be empty (no NOT NULL, no default an older reader must know) does
 *  not move it either, when an older Albula reads a row holding it as valid and leaves it alone. An older Albula does not
 *  know the column, so never reads it; its writers name their columns, so a row it writes again leaves the column empty,
 *  which says what the older Albula knew. Moving the format for such a column would make every older Albula refuse the
 *  whole database (`refusalOf`), for nothing it misreads. Listed here, each with its check:
 *  - `copies.made_by` (2026-12-13, provenance.ts acceptCopy): the converter that wrote a copy taken as it is. An Albula
 *    before it (converter 5, SlicerLive 672662f^) reads a row of converter 5 with `made_by` 4, over a copy labeled 4, as a
 *    valid copy and leaves it alone (its copies.ts copyState: `same`, not `unrecorded`; read 2026-12-13); a remake by either
 *    clears it. */
export const RECORD_FORMAT = 1; // 1 (2026-11-12): the first, written by the move from version 1

/** The columns added under the exception above, by table: record.test.ts fails on any `ADD COLUMN` in the code not listed
 *  here, or one that may not be empty. */
export const ADDED_COLUMNS: Record<string, string[]> = { copies: ["made_by"] };

/** The catalog's tables and columns, in order. `HEADER`: copied from a DICOM header, rebuildable. `ORIGINAL`: in no
 *  header, kept as an original. `KEY`: Albula's own link between rows (a patient's number). */
export const CATALOG = {
  patients: {
    KEY: ["id"],
    HEADER: ["name", "patient_id", "birth_date", "birth_time", "sex", "age", "comments"],
    ORIGINAL: ["added", "connections"],
  },
  studies: {
    KEY: ["uid", "patient"],
    HEADER: ["study_id", "date", "time", "description", "accession", "modalities", "institution", "referring_physician",
      "performing_physician"],
    ORIGINAL: ["added"],
  },
  series: {
    KEY: ["uid", "study"],
    HEADER: ["number", "date", "time", "description", "modality", "body_part", "frame_of_reference", "acquisition_number",
      "contrast_agent", "scanning_sequence", "echo_number", "temporal_position"],
    ORIGINAL: ["added"],
  },
  images: {
    KEY: ["sop", "series"],
    HEADER: [],
    ORIGINAL: ["file", "url", "added"],
  },
} as const;

export type CatalogTable = keyof typeof CATALOG;

export const columnsOf = (t: CatalogTable): string[] => [...CATALOG[t].KEY, ...CATALOG[t].HEADER, ...CATALOG[t].ORIGINAL];

const SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE patients (id INTEGER PRIMARY KEY, name, patient_id, birth_date, birth_time, sex, age, comments, added, connections);
CREATE TABLE studies (uid TEXT PRIMARY KEY, patient INTEGER NOT NULL, study_id, date, time, description, accession,
  modalities, institution, referring_physician, performing_physician, added);
CREATE TABLE series (uid TEXT PRIMARY KEY, study TEXT NOT NULL, number, date, time, description, modality, body_part,
  frame_of_reference, acquisition_number, contrast_agent, scanning_sequence, echo_number, temporal_position, added);
CREATE TABLE images (sop TEXT PRIMARY KEY, series TEXT NOT NULL, file, url, added);
CREATE INDEX images_series ON images (series);
CREATE INDEX images_file ON images (file);
CREATE INDEX series_study ON series (study);
CREATE INDEX studies_patient ON studies (patient);
CREATE TABLE scenes (uid TEXT PRIMARY KEY, study TEXT NOT NULL, name TEXT NOT NULL, producer TEXT NOT NULL,
  produced_at TEXT NOT NULL, v INTEGER NOT NULL, origin TEXT NOT NULL, document BLOB NOT NULL);
CREATE TABLE made_from (id INTEGER PRIMARY KEY, child TEXT NOT NULL, parent TEXT, kind TEXT NOT NULL, label TEXT NOT NULL,
  detail TEXT, author TEXT, created_at TEXT NOT NULL, also_in TEXT);
CREATE INDEX made_from_child ON made_from (child);
CREATE INDEX made_from_parent ON made_from (parent);
CREATE TABLE attributes (series TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, source TEXT NOT NULL,
  recorded TEXT NOT NULL, also_in TEXT, PRIMARY KEY (series, key));
CREATE TABLE cohorts (name TEXT PRIMARY KEY, created TEXT NOT NULL);
CREATE TABLE cohort_members (cohort TEXT NOT NULL, level TEXT NOT NULL, uid TEXT NOT NULL, added TEXT NOT NULL,
  PRIMARY KEY (cohort, level, uid));
CREATE TABLE copies (series TEXT PRIMARY KEY, converter INTEGER NOT NULL, files INTEGER NOT NULL, bytes INTEGER NOT NULL,
  newest_ms INTEGER NOT NULL, fingerprint TEXT NOT NULL, frames INTEGER NOT NULL, made_at TEXT NOT NULL);
CREATE TABLE archive (seq INTEGER PRIMARY KEY, op TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT, bytes INTEGER, kind TEXT,
  source TEXT, added TEXT, note TEXT);
CREATE TABLE downloads (dataset TEXT NOT NULL, subject TEXT NOT NULL, done_at TEXT NOT NULL, detail TEXT,
  PRIMARY KEY (dataset, subject));
CREATE TABLE not_copied (series TEXT PRIMARY KEY, why TEXT NOT NULL, converter INTEGER, decided TEXT NOT NULL);
CREATE TABLE transfers (at TEXT NOT NULL, direction TEXT NOT NULL, other TEXT NOT NULL, what TEXT NOT NULL);
CREATE TABLE removed (path TEXT NOT NULL, bytes INTEGER, why TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE reports (at TEXT NOT NULL, kind TEXT NOT NULL, report TEXT NOT NULL);
`;

/** The real path of a folder (every link followed). */
export function realFolder(folder: string): string {
  return Deno.realPathSync(folder.replace(/\/+$/, ""));
}

/** Opens a database's record file. Read only unless `write`. Throws if there is none, or if its format is one this Albula
 *  does not read (formatRefusal). */
export function openRecord(folder: string, write = false): DatabaseSync {
  const path = `${realFolder(folder)}/${RECORD_FILE}`;
  Deno.statSync(path); // a clear "not found" rather than SQLite's "unable to open"
  const db = new DatabaseSync(path, write ? {} : { readOnly: true });
  db.exec("PRAGMA busy_timeout = 5000;");
  const why = refusalOf(db);
  if (why) {
    db.close();
    throw new Error(`The database in ${folder} ${why}`);
  }
  return db;
}

/** THE FORMAT CHECKED WHEN A RECORD FILE IS OPENED (2026-11-29, the default folder's critic, finding 1): as Slicer does
 *  not open a database whose schema is not its own (Modules/Scripted/DICOM/DICOM.py:355-358), Albula does not use a record
 *  file of a format newer than RECORD_FORMAT, or of no format it knows; the file is left as it is. An older format, when
 *  there is one, is carried forward by a step of its own, as the settings' parts are (none yet: 1 is the first). */
function refusalOf(db: DatabaseSync): string | undefined {
  let v: string | undefined;
  try { v = meta(db, "format"); } catch { return "has no record of its format, so Albula does not use it; it was left as it is."; }
  const n = Number(v);
  if (v === undefined || !Number.isInteger(n) || n < 1) return "has no format Albula knows, so it is not used; it was left as it is.";
  if (n > RECORD_FORMAT) return `was written by a newer Albula (its format ${n}; this one reads up to format ${RECORD_FORMAT}), so it is not used; it was left as it is. Open it with that Albula.`;
  return undefined;
}

/** Why this Albula does not use the record file in `folder`, or undefined when it does (read only; no file: undefined). */
export function formatRefusal(folder: string): string | undefined {
  const path = `${realFolder(folder)}/${RECORD_FILE}`;
  try { Deno.statSync(path); } catch { return undefined; }
  const db = new DatabaseSync(path, { readOnly: true });
  try { return refusalOf(db); } finally { db.close(); }
}

/** Does the folder hold a record file? */
export function hasRecord(folder: string): boolean {
  try {
    Deno.statSync(`${realFolder(folder)}/${RECORD_FILE}`);
    return true;
  } catch {
    return false;
  }
}

/** A new, empty record file at `path` (which must not exist), with its layout and format. */
export function createRecord(path: string): DatabaseSync {
  try {
    Deno.statSync(path);
    throw new Error(`${path} exists already; a new record file is never written over one.`);
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) throw e;
  }
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = DELETE;");
  db.exec("BEGIN;" + SCHEMA + "COMMIT;");
  db.prepare("INSERT INTO meta (key, value) VALUES ('format', ?)").run(String(RECORD_FORMAT));
  return db;
}

/** One value of the meta table, or undefined. */
export function meta(db: DatabaseSync, key: string): string | undefined {
  const r = db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
  return r?.value;
}

/** Runs `fn` inside one transaction: everything it writes happens, or nothing does. */
export function inOneStep<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE;");
  try {
    const out = fn();
    db.exec("COMMIT;");
    return out;
  } catch (e) {
    db.exec("ROLLBACK;");
    throw e;
  }
}

/** Is there a table by that name? (`scene_versions` is made on a scene's first save: database/server/scenes.ts.) */
export function hasTable(db: DatabaseSync, name: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

/** Every stored document of every scene: the newest (`scenes`), each earlier version (`scene_versions`, when made) and each
 *  continuous state (`scene_work`, when made; `v` 0), for the delete guard (a series is kept while any version uses it: Ron,
 *  2026-11-08). */
export function everySceneDocument(db: DatabaseSync): { uid: string; name: string; v: number; document: Uint8Array }[] {
  const out = db.prepare("SELECT uid, name, v, document FROM scenes").all() as { uid: string; name: string; v: number; document: Uint8Array }[];
  if (hasTable(db, "scene_versions")) {
    out.push(...(db.prepare("SELECT scene AS uid, name, v, document FROM scene_versions").all() as { uid: string; name: string; v: number; document: Uint8Array }[]));
  }
  // THE CONTINUOUS STATES (step 5 piece 7, `scene_work`; version 1's seriesInUse read its `.work` states too: "a series stays
  // while any version or continuous state names it"), as version 0, which says "its unsaved work".
  if (hasTable(db, "scene_work")) {
    out.push(...(db.prepare("SELECT w.scene AS uid, s.name AS name, 0 AS v, w.document AS document FROM scene_work w JOIN scenes s ON s.uid = w.scene").all() as { uid: string; name: string; v: number; document: Uint8Array }[]));
  }
  return out;
}
