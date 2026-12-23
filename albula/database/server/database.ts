// THE DATABASE MODULE: the only code that knows how a database is laid out (step 2, STEP-2.md items 1, 5, 6). This is
// its background half (Deno); the page asks it through the app's server (albula/server.ts, the /api/ addresses), and
// the core reads a series' working copy from where the module says it is.
//
// The list of databases stays as it was in version 1: each by its name, at any place on disk, one of them the current
// one. Here: every folder in the databases folder (the setting `databases`) that holds a record file, and the folders
// named in the setting `otherDatabases`; a database's name is its folder's name; the current one is the setting
// `current`, or the first by name.
//
// Opening a series: the module checks its working copy's recipe (copies.ts). A series without a valid copy gets one
// made then, with a notice saying so (STEP-2.md item 5; common for a while after the converter moves, until the background
// has remade a database's copies); one the converter finds is not a scan is refused in plain words. When a new copy cannot
// be made, or would split a series with work on it, the old copy of the same files is shown, said in the notice (stage 1;
// the critic of stage 1 as a whole, findings 1 and 3). So the core reads a scan one way only, from its working copy.

import { copyFacts, keptByThisConverter, recordCopyEvent, writeCopyRow } from "./provenance.ts";
import { databaseJob, useDatabase } from "./busy.ts";

import { formatRefusal, hasRecord, inOneStep, meta, openRecord, realFolder } from "./record.ts";
import { addsAfter, CONVERTER, copyPath, copyState, setAsideNote, workOn } from "./copies.ts";
import { segmentationsByScan } from "./label-copies.ts";
import { labelCopiesSoon } from "./label-copies.ts";
import { conversionUnderWay, convertSeries, inWords, NOT_IMAGES, NotAScan, SplitKept } from "./convert.ts";
import { type Cohort, cohorts } from "./write.ts";
import { type DicomHead, readDicomHead } from "./dicom-head.ts";
import { explainSeries } from "./series-explain.ts";

// A database on the list: said in the module's declaration (the one place; Ron, 2026-11-17 morning).
import type { DatabaseEntry } from "./declaration.ts";
import { localStamp } from "../../core/local-time.ts";
export type { DatabaseEntry };

/** The databases, by name, with the current one marked. Folders without a record file are not databases (a version 1
 *  database is moved first: the maintenance function's first run). */
/** The databases NOT listed because a database of the same name is (listDatabases, one database per name): each with
 *  where it is and where the listed one is. */
export async function sameNameDatabases(where: { top: string; others?: string[] }): Promise<{ name: string; folder: string; listed: string }[]> {
  const listed = await listDatabases({ top: where.top, others: where.others }, { counts: false });
  const byName = new Map(listed.map((d) => [d.name.toLowerCase(), d.folder]));
  const others = where.others ?? [];
  const out: { name: string; folder: string; listed: string }[] = [];
  for (const f0 of others) {
    const f = f0.replace(/\/+$/, ""), name = f.split("/").pop()!;
    const l = byName.get(name.toLowerCase());
    if (l && l !== f && hasRecord(f)) out.push({ name, folder: f, listed: l });
  }
  return out;
}

/** Is a database of this name listed already (letter case aside)? Its folder, or nothing. */
export async function listedByName(name: string, where: { top: string; others?: string[] }): Promise<string | undefined> {
  const listed = await listDatabases({ top: where.top, others: where.others }, { counts: false });
  return listed.find((d) => d.name.toLowerCase() === name.toLowerCase())?.folder;
}

/** Where the databases are and the lists, as the database module's one state holds them (state.ts). Required (Ron,
 *  2026-11-17 morning, DECISIONS "Manage databases' functions require the module's state"): until then a function given
 *  none read the settings themselves, so a caller that forgot the state compiled and read the real lists. */
export type Places = { top: string; others?: string[]; current?: string; notInUse?: string[] };

export async function listDatabases(where: Places, opts: { counts?: boolean } = {}): Promise<DatabaseEntry[]> {
  const s = { otherDatabases: where.others, current: where.current, notInUse: where.notInUse };
  const folders: string[] = [];
  const top = where.top;
  try {
    // Not hidden ("."), and not "~" (the scratch place's name begins so: database/shared/scratch-name.ts; such a folder is
    // said in Manage databases, manage.ts notListed).
    for await (const e of Deno.readDir(realFolder(top))) if (e.isDirectory && !/^[.~]/.test(e.name)) folders.push(`${realFolder(top)}/${e.name}`);
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) throw e;
  }
  for (const f of s.otherDatabases ?? []) if (!f.replace(/\/+$/, "").split("/").pop()!.startsWith("~")) folders.push(f.replace(/\/+$/, ""));
  const out: DatabaseEntry[] = [];
  const seen = new Set<string>();
  for (const f of folders) {
    if (!hasRecord(f)) continue;
    // A record file of a format this Albula does not read is not listed; Manage databases says why (manage.ts notListed).
    if (formatRefusal(f)) continue;
    const name = f.split("/").pop()!, inUse = !(s.notInUse ?? []).includes(name);
    // ONE DATABASE PER NAME (Ron, 2026-11-15: "A"; critic qa/2026-11-14-step-3b.md, finding 5): a database is known by its
    // folder's name everywhere (the settings, the page's addresses, the copies, the transfers), so a second of a name
    // already listed is not listed (the databases folder's first, then those from elsewhere in the settings' order);
    // sameNameDatabases says where it is, and Manage databases shows it. Letter case aside.
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    if (opts.counts === false) { // where it is, only: asked for every piece of a working copy the page reads
      out.push({ name, folder: f, current: false, inUse, counts: { patients: 0, studies: 0, series: 0, images: 0 } });
      continue;
    }
    const db = openRecord(f);
    try {
      const n = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
      out.push({
        name, folder: f, current: false, inUse, description: meta(db, "description"),
        counts: { patients: n("patients"), studies: n("studies"), series: n("series"), images: n("images") },
      });
    } finally {
      db.close();
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  const cur = out.find((d) => d.name === s.current && d.inUse) ?? out.find((d) => d.inUse);
  if (cur) cur.current = true;
  return out;
}

/** A database's folder by its name, or undefined. */
export async function folderOf(name: string, where: Places): Promise<string | undefined> {
  return (await listDatabases(where, { counts: false })).find((d) => d.name === name)?.folder;
}

type Row = Record<string, unknown>;
const read = <T>(folder: string, fn: (db: ReturnType<typeof openRecord>) => T): T => {
  const db = openRecord(folder);
  try {
    return fn(db);
  } finally {
    db.close();
  }
};

/** A SAVED SCENE'S DOCUMENT, AS STORED (step 5 piece 3; Load / Save opens scenes, Ron 2026-11-19): its name, how many times
 *  it was saved, and the document itself (Steve's mrson, version 1's or version 2's form), read from the record file. None
 *  when this database holds no scene by that identifier, or the stored document is not JSON. */
export function sceneDocument(folder: string, uid: string): { uid: string; name: string; v: number; document: Record<string, unknown> } | undefined {
  return read(folder, (db) => {
    const r = db.prepare("SELECT uid, name, v, document FROM scenes WHERE uid = ?").get(uid) as { uid: string; name: string; v: number; document: Uint8Array } | undefined;
    if (!r) return undefined;
    try {
      const document = JSON.parse(new TextDecoder().decode(r.document));
      return document && typeof document === "object" && !Array.isArray(document) ? { uid: r.uid, name: r.name, v: r.v, document } : undefined;
    } catch {
      return undefined;
    }
  });
}

/** One volume of a series as a new scene names it (step 5 piece 4d): its grid and, slice for slice, its instances (with
 *  frame numbers for a multi-frame file), as the converter's reader found them. */
export interface VolumeForScene {
  volume: number;
  label: string;
  dims: number[];
  /** Row by row, 4 by 4, as version 1's scenes hold it. */
  ijkToRAS: number[];
  seriesInstanceUID: string;
  studyInstanceUID: string;
  modality?: string;
  sopInstanceUIDs: string[];
  frameNumbers?: number[];
}

/** WHAT A NEW SCENE NAMES OF A SERIES (step 5 piece 4d): each volume of its working copy, from the copy's own Albula block
 *  (`attributes.duckn.extensions.albula`: the reader's volume, its dimensions and IJK-to-RAS, and its `meta` with the SOP
 *  Instance UIDs and frame numbers slice for slice; convert.ts writes it), so the DICOM files are not read again. Why not,
 *  in words, when the series has no working copy that holds it. */
export async function seriesForScene(folder: string, series: string): Promise<{ ok: true; volumes: VolumeForScene[] } | { ok: false; why: string }> {
  const root = realFolder(folder);
  const dir = `${root}/${copyPath(series)}`;
  const json = async (p: string) => JSON.parse(await Deno.readTextFile(p)) as Record<string, unknown>;
  const no = { ok: false as const, why: "This scan could not be listed in the scene; open it again from the database, then save." };
  let group: Record<string, unknown>;
  try { group = await json(`${dir}/zarr.json`); } catch { return no; }
  const frames = ((group.attributes as Record<string, Record<string, unknown>> | undefined)?.albula?.frames as unknown[] | undefined) ?? ["0"];
  const out: VolumeForScene[] = [];
  for (const [i, f] of frames.entries()) {
    let a: Record<string, unknown> | undefined;
    try {
      const arr = await json(`${dir}/${String(f)}/zarr.json`);
      a = (((arr.attributes as Record<string, unknown>)?.duckn as Record<string, unknown>)?.extensions as Record<string, unknown>)?.albula as Record<string, unknown>;
    } catch { /* said below */ }
    const vol = a?.volume as { dims?: number[]; ijkToRAS?: number[]; meta?: Record<string, unknown> } | undefined;
    const meta = vol?.meta ?? {};
    const uids = meta.sopInstanceUIDs as string[] | undefined;
    if (!vol?.dims || vol.ijkToRAS?.length !== 16 || !Array.isArray(uids) || !uids.length) return { ok: false, why: "This scan could not be listed in the scene: Albula's copy of it does not say which images it holds." };
    const frameNumbers = meta.frameNumbers as number[] | undefined;
    out.push({
      volume: i,
      label: String(((a?.frame as Record<string, unknown> | undefined)?.label) ?? ""),
      dims: vol.dims,
      ijkToRAS: vol.ijkToRAS,
      seriesInstanceUID: String(meta.seriesInstanceUID ?? series),
      studyInstanceUID: String(meta.studyInstanceUID ?? ""),
      ...(typeof meta.modality === "string" ? { modality: meta.modality } : {}),
      sopInstanceUIDs: uids,
      ...(Array.isArray(frameNumbers) && frameNumbers.length === uids.length ? { frameNumbers } : {}),
    });
  }
  return { ok: true, volumes: out };
}

/** EVERYTHING THE DATABASE WINDOW SHOWS, in one read (Load / Save's *Database…*, step 3a): every series with its patient
 *  and study, what each was made from, what else is known of it (collection, license, a maker's words), the cohorts and
 *  the saved scenes (listed here; Load / Save opens one through "read a saved scene", sceneDocument below, step 5). Version 1's window asked five
 *  addresses for the same. Sizes on disk are not here (version 1 added up the files; it comes when that is moved). */
export function browse(folder: string): {
  series: Row[];
  edges: Row[];
  attributes: Row[];
  cohorts: Cohort[];
  scenes: Row[];
} {
  const groups = cohorts(folder);
  return read(folder, (db) => {
    const series = db.prepare(`SELECT se.uid, se.study, se.number, se.description, se.modality, se.date, se.time,
        st.patient, st.date AS study_date, st.time AS study_time, st.description AS study_description,
        p.patient_id, p.name AS patient_name,
        (SELECT COUNT(*) FROM images i WHERE i.series = se.uid) AS images,
        (SELECT c.frames FROM copies c WHERE c.series = se.uid) AS frames,
        (SELECT why FROM not_copied n WHERE n.series = se.uid) AS not_a_scan
      FROM series se JOIN studies st ON st.uid = se.study JOIN patients p ON p.id = st.patient
      ORDER BY p.name, p.id, st.date, st.uid, CAST(se.number AS INTEGER), se.uid`).all() as Row[];
    const edges = db.prepare(`SELECT child, parent, kind, label FROM made_from WHERE parent IS NOT NULL`).all() as Row[];
    const attributes = db.prepare(`SELECT series AS uid, key, value, source FROM attributes`).all() as Row[];
    // EVERY STUDY A SCENE NAMES (critic 2026-11-20, piece 6, finding 4; version 1 listed a scene under each): the document's
    // own list, read by SQLite without parsing the rest.
    const scenes = (db.prepare(`SELECT uid, study, name, producer, produced_at, v,
        CASE WHEN json_valid(CAST(document AS TEXT)) THEN json_extract(CAST(document AS TEXT), '$.studies') END AS studies,
        CASE WHEN json_valid(CAST(document AS TEXT)) THEN json_extract(CAST(document AS TEXT), '$.sceneDescription') END AS scene_description
      FROM scenes ORDER BY julianday(produced_at) DESC`).all() as Row[]).map((r) => {
      let studies: string[] = [];
      try { const a = JSON.parse(String(r.studies ?? "[]")); if (Array.isArray(a)) studies = a.filter((x): x is string => typeof x === "string"); } catch { /* none listed */ }
      // THE SCENE'S DESCRIPTION (step 5 piece 9), for the lists' tooltips: text only, none when absent.
      const { scene_description, ...rest } = r;
      return { ...rest, studies, ...(typeof scene_description === "string" && scene_description ? { sceneDescription: scene_description } : {}) };
    });
    return { series, edges, attributes, cohorts: groups, scenes };
  });
}

/** The patients of a database, with how many studies each has. */
export function patients(folder: string): Row[] {
  return read(folder, (db) => db.prepare(`SELECT p.id, p.name, p.patient_id, p.birth_date, p.sex, p.age, COUNT(s.uid) AS studies
    FROM patients p LEFT JOIN studies s ON s.patient = p.id GROUP BY p.id ORDER BY p.name, p.id`).all() as Row[]);
}

/** The studies of a database (of one patient, if given), with how many series each has. */
export function studies(folder: string, patient?: number): Row[] {
  return read(folder, (db) => db.prepare(`SELECT st.uid, st.patient, st.date, st.time, st.description, st.modalities, COUNT(se.uid) AS series
    FROM studies st LEFT JOIN series se ON se.study = st.uid ${patient === undefined ? "" : "WHERE st.patient = ?"}
    GROUP BY st.uid ORDER BY st.date, st.time, st.uid`).all(...(patient === undefined ? [] : [patient])) as Row[]);
}

/** The series of a study, with how many images each has and whether it can be opened (a working copy, or not a scan). */
export function seriesOf(folder: string, study: string): Row[] {
  return read(folder, (db) => db.prepare(`SELECT se.uid, se.number, se.description, se.modality, se.date, se.time,
      COUNT(i.sop) AS images, (SELECT 1 FROM copies c WHERE c.series = se.uid) AS copy,
      (SELECT why FROM not_copied n WHERE n.series = se.uid) AS not_a_scan
    FROM series se LEFT JOIN images i ON i.series = se.uid WHERE se.study = ?
    GROUP BY se.uid ORDER BY CAST(se.number AS INTEGER), se.uid`).all(study) as Row[]);
}

export type Opened =
  | { ok: true; copy: string; notice?: string }
  | { ok: false; why: string };

/** COPIES BEGUN EARLY (step 3a; Ron, 2026-11-13, "Can this be done beforehand?"): as soon as files are chosen or
 *  dropped, the working copies of their series are made in the background, one after the other, while the person looks
 *  at the list and picks. A series opened meanwhile is not queued behind the others: opening makes its copy at once (or
 *  waits for the one under way). One queue per database. */
const soon = new Map<string, { list: string[]; running: boolean }>();
export function copySoon(folder: string, series: string[]): void {
  const root = realFolder(folder);
  const q = soon.get(root) ?? { list: [], running: false };
  soon.set(root, q);
  for (const s of series) if (!q.list.includes(s)) q.list.push(s);
  if (q.running) return;
  // A JOB while the queue runs (Ron, 2026-11-17, "One job service in the core"; busy.ts databaseJob): on the list the
  // person sees, and the database not renamed meanwhile; a database being renamed gets no early copies now (they are made
  // when a series is opened).
  q.running = true;
  let made = 0, stoppedEarly = false;
  try {
    // Stoppable between series (critic 2026-11-17, jobs, finding 9: a queue whose opening hangs ran on with no way to stop
    // it): a stop empties the queue; each working copy is made when its series is opened instead.
    const job = databaseJob({ what: `Making working copies in ${root.split("/").pop()}`, busy: "its working copies are being made", folders: [root], canStop: true, stoppedIf: () => stoppedEarly }, async (job) => {
      // What fails is said in the server's log (a series that is not a scan is recorded so by the module, and is no failure).
      for (let s = q.list.shift(); s !== undefined; s = q.list.shift()) {
        if (job.stopAsked) { q.list.length = 0; stoppedEarly = true; break; }
        job.say({ done: made, of: made + q.list.length + 1, line: `Working copies: ${made} of ${made + q.list.length + 1}` });
        const r = await openSeries(root, s).catch((e) => ({ ok: false as const, why: (e as Error).message }));
        if (!r.ok && !/not a scan/.test(r.why)) console.log(`early working copy of ${s} in ${root.split("/").pop()} not made: ${r.why}`);
        made++;
      }
      job.say({ done: made, of: made, line: `Working copies: ${made} made` });
    });
    job.done.finally(() => {
      q.running = false;
      if (!q.list.length) soon.delete(root);
      // The segmentations among what was taken in: their copies now that their scans have theirs (label-copies.ts; the
      // step 3 critic, finding 4: Files… takes in without copies and makes them here, and no segmentation was asked for).
      void labelCopiesSoon(root, "all");
    }).catch(() => {});
  } catch {
    q.running = false;
    soon.delete(root);
  }
}

/** A series' original files as received, in the order of their names: full paths (the record holds them relative to the
 *  database's folder, or whole for files read where they lie). Empty when the series came from no files the record lists
 *  (a volume file only looked at). For Save as…'s "DICOM, as received" (2026-11-15). */
export function seriesFiles(folder: string, series: string): string[] {
  const root = realFolder(folder);
  const files = read(root, (db) => (db.prepare("SELECT file FROM images WHERE series = ? AND file IS NOT NULL ORDER BY file").all(series) as { file: string }[]).map((r) => r.file));
  return files.map((f) => f.startsWith("/") ? f : `${root}/${f}`);
}

/** THE SERIES THAT DOCUMENT A RECONSTRUCTION (step 7 piece 3; version 1's documentSeriesFor, logic/readers/dicom-picture.ts
 *  :86-101 at the branch v1, its rule unchanged): in the same study, described as "ECG " + its own description. That is
 *  how a Siemens scanner names them (an "ECG ZF  200ms - 400ms" series beside "ZF  200ms - 400ms"); the rule is the
 *  description, not the series number, which only happens to line up. Each with its files, full paths; none for every
 *  other series. */
export function documentSeries(folder: string, series: string): { series: string; description: string; files: string[] }[] {
  const root = realFolder(folder);
  const found = read(root, (db) => {
    const own = db.prepare("SELECT uid, study, description FROM series WHERE uid = ?").get(series) as { uid: string; study: string | null; description: string | null } | undefined;
    if (!own?.study) return [];
    return documentsAmong(own, db.prepare("SELECT uid, study, description FROM series WHERE study = ?").all(own.study) as { uid: string; study: string | null; description: string | null }[]);
  });
  return found.map((r) => ({ series: r.uid, description: (r.description ?? "").trim(), files: seriesFiles(folder, r.uid) }));
}

/** Version 1's rule itself (documentSeriesFor): of `all`, the series in `own`'s study described "ECG " + its description. */
export function documentsAmong<R extends { uid: string; study: string | null; description: string | null }>(own: R, all: readonly R[]): R[] {
  const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const mine = norm(own.description);
  if (!mine || !own.study) return [];
  return all.filter((r) => r.uid !== own.uid && r.study === own.study && /^ecg\b/.test(norm(r.description)) && norm(r.description).replace(/^ecg\s*/, "") === mine);
}

/** WHAT A SERIES IS, IN PLAIN WORDS: the words on its row in the database window (step 3a; version 1 read the first
 *  file's header in the page). Its name's shorthand decoded, and its first file's header (the first 64 KB). A file that
 *  cannot be read leaves the name's words only. */
/** WHERE A SERIES LIES (Two Studies, 2026-12-11; core/views/rows.ts): its study and its frame of reference, the DICOM
 *  field that says which scans share one patient coordinate system; none when the database holds no such series. And, for
 *  the header over each row (version 2, 2026-12-11; mockups/row-header-2026-12-11.html): the study's date, time and
 *  description, and the patient (the Patient ID, else the name), as the database's record holds them. */
export function seriesPlace(folder: string, series: string): {
  study: string; frameOfReference: string | null; studyDate: string | null; studyTime: string | null; studyDescription: string | null; patient: string | null;
} | undefined {
  const root = realFolder(folder);
  const r = read(root, (db) => db.prepare(`SELECT se.study, se.frame_of_reference AS frameOfReference, st.date AS studyDate, st.time AS studyTime,
      st.description AS studyDescription, p.patient_id AS patientId, p.name AS patientName
    FROM series se LEFT JOIN studies st ON st.uid = se.study LEFT JOIN patients p ON p.id = st.patient WHERE se.uid = ?`).get(series) as
    { study: string; frameOfReference: string | null; studyDate: unknown; studyTime: unknown; studyDescription: string | null; patientId: string | null; patientName: string | null } | undefined);
  if (!r) return undefined;
  const text = (v: unknown) => v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim();
  const who = text(r.patientId) ?? (text(r.patientName)?.replace(/\^+$/, "").replace(/\^/g, " ").trim() || null);
  return { study: r.study, frameOfReference: r.frameOfReference, studyDate: text(r.studyDate), studyTime: text(r.studyTime), studyDescription: text(r.studyDescription), patient: who };
}

export async function explain(folder: string, series: string): Promise<string | undefined> {
  const root = realFolder(folder);
  const row = read(root, (db) => db.prepare(`SELECT se.description, se.modality, (SELECT COUNT(*) FROM images i WHERE i.series = se.uid) AS n,
      (SELECT file FROM images i WHERE i.series = se.uid AND file IS NOT NULL ORDER BY file LIMIT 1) AS file FROM series se WHERE se.uid = ?`)
    .get(series) as { description: string | null; modality: string | null; n: number; file: string | null } | undefined);
  if (!row) return undefined;
  let head: DicomHead | null = null;
  if (row.file && row.modality !== "SEG") {
    const path = row.file.startsWith("/") ? row.file : `${root}/${row.file}`;
    try {
      const f = await Deno.open(path, { read: true });
      try {
        const buf = new Uint8Array(65536);
        const got = await f.read(buf) ?? 0;
        head = readDicomHead(buf.slice(0, got).buffer);
      } finally {
        f.close();
      }
    } catch {
      head = null;
    }
  }
  const raw = (row.description ?? "").trim();
  const desc = /^(=?\s*none\s*=?|n\/?a|unknown|\^|-+)$/i.test(raw) ? "" : raw;
  return explainSeries(desc, row.n, head, row.modality ?? undefined);
}

/** What the core reads for a series: the folder of its working copy, relative to the database's folder. A copy is
 *  made first if there is no valid one, with a notice; a series that is not a scan is refused in plain words. */
export function openSeries(folder: string, series: string): Promise<Opened> {
  // ONE OPENING OF A SERIES AT A TIME (critic 2026-11-13, finding 12): a second asking while the first is under way gets
  // the first's answer, so a copy is never made twice, whoever asks (the page, the early-copy queue, a check).
  const key = `${realFolder(folder)}\u0000${series}`;
  const under = opening.get(key);
  if (under) return under;
  // In use while it is opened (busy.ts: not renamed meanwhile; refused in words while it is being renamed).
  let release: () => void;
  try {
    release = useDatabase(folder, "a series of it is being opened");
  } catch (e) {
    return Promise.resolve({ ok: false, why: (e as Error).message });
  }
  const p = openSeriesNow(folder, series).finally(() => { release(); if (opening.get(key) === p) opening.delete(key); });
  opening.set(key, p);
  return p;
}
const opening = new Map<string, Promise<Opened>>();

async function openSeriesNow(folder: string, series: string): Promise<Opened> {
  const root = realFolder(folder);
  const info = read(root, (db) => ({
    modality: (db.prepare("SELECT modality FROM series WHERE uid = ?").get(series) as { modality: string | null } | undefined),
    not: db.prepare("SELECT why, converter FROM not_copied WHERE series = ?").get(series) as { why: string; converter: number } | undefined,
    files: (db.prepare("SELECT file FROM images WHERE series = ?").all(series) as { file: string }[]).map((r) => r.file),
  }));
  if (!info.modality) return { ok: false, why: "This series is not in the database." };
  const kind = String(info.modality.modality ?? "").toUpperCase();
  const KINDS: Record<string, string> = { SEG: "a segmentation", SR: "a report", RTSTRUCT: "a set of outlines", PR: "display settings", KO: "a list of chosen images", DOC: "a document" };
  if (NOT_IMAGES.has(kind)) return { ok: false, why: `This series is not a scan: it is ${KINDS[kind] ?? `a DICOM object of the kind ${kind}`}. Showing it comes with the module it belongs to, at a later step of version 2.` };
  if (info.not && info.not.converter === CONVERTER) return { ok: false, why: `This series is not a scan that can be shown as a volume: ${info.not.why}.` };
  // A COPY BEING MADE NOW (begun early, step 3a) is waited for, not made a second time; then looked at as any copy.
  const underWay = conversionUnderWay(root, series);
  if (underWay) {
    await underWay.catch(() => {});
    return await openSeriesNow(folder, series); // not openSeries: that would wait on this very opening
  }
  const segs = await segmentationsByScan(root);
  const db = openRecord(root);
  let state, work: string[] = [], kept = false;
  try {
    state = await copyState(db, root, series); // the file stays open until the check is done
    // THE GUARD (R10; the critics of stage 1 as a whole, findings 3 and, second round, 1): whenever a copy is remade over one
    // that is there, whatever the reason, with work on the series.
    if (!state.valid && state.present) { work = workOn(db, series, segs); kept = work.length > 0 && !!state.older && keptByThisConverter(db, series, CONVERTER); }
  } finally {
    db.close();
  }
  if (state.valid) return { ok: true, copy: copyPath(series) };
  // A new copy with another number of volumes is not put over work on the series: the copy there is kept and shown.
  // (Deciding what to do with such a scan comes with the multi-pass layout.)
  const changed = !state.valid && !state.older;
  const keptWords = (before: number, after?: number) => `This scan would now be shown as ${after ?? "another number of"} volume${after === 1 ? "" : "s"} instead of ${before}, and there is work on it (${work.join("; ")}), so it is shown as before${changed ? " (its files changed since that copy was made)" : ""}. Check this database lists it.`;
  if (kept && !state.valid && state.older) return { ok: true, copy: copyPath(series), notice: keptWords(state.older.frames) };
  try {
    const c = await convertSeries(root, series, info.files, { ...(!state.valid && state.present && work.length ? { keepIfSplits: state.present.frames, addsAfter: addsAfter(state.older?.converter) } : {}), ...(!state.valid && state.compare ? { keepAside: true } : {}) });
    const facts = await copyFacts(root, series, c.imageCheck);
    const aside = !state.valid && state.compare ? await setAsideNote(root, series, state.why) : undefined;
    const w = openRecord(root, true);
    try {
      inOneStep(w, () => {
        writeCopyRow(w, { series, converter: c.converter, files: c.source.files, bytes: c.source.bytes, newestMs: c.source.newestMs, fingerprint: c.source.fingerprint, frames: c.frames }, `converter ${c.converter}, when the series was asked for (an opening, or after it came in)`, facts, undefined, aside);
        w.prepare("DELETE FROM not_copied WHERE series = ?").run(series);
      });
    } finally {
      w.close();
    }
    return { ok: true, copy: copyPath(series), notice: `This series had ${state.absent ? "no working copy" : "a working copy that was out of date"}; one was made now (${(c.ms / 1000).toFixed(1)} s).` };
  } catch (e) {
    if (e instanceof NotAScan) {
      const w = openRecord(root, true);
      try {
        inOneStep(w, () => w.prepare("INSERT OR REPLACE INTO not_copied (series, why, converter, decided) VALUES (?,?,?,?)").run(series, e.message, CONVERTER, localStamp()));
      } finally {
        w.close();
      }
      return { ok: false, why: `This series is not a scan that can be shown as a volume: ${e.message}.` };
    }
    if (e instanceof SplitKept) {
      try {
        const w = openRecord(root, true);
        try { inOneStep(w, () => recordCopyEvent(w, series, "kept", `converter ${CONVERTER}`, {}, `not made again when opened: ${e.message}, and there is work on it (${work.join("; ")})`)); } finally { w.close(); }
      } catch { /* a database that cannot be written: shown as before all the same */ }
      return { ok: true, copy: copyPath(series), notice: keptWords(e.before, e.after) };
    }
    // THE OLD COPY, WHEN A NEW ONE CANNOT BE MADE (critic of stage 1 as a whole, finding 1): made from the same files by an
    // earlier converter, it shows them as it did before; the new one is made again later (Check, at the next start).
    // The system's own errors said by what happened, not with their paths (convert.ts inWords).
    const why = inWords(e);
    // A copy made again only to compare (copyState `compare`) shows what the current converter would show: when the new one
    // cannot be made, it is shown as an older converter's is (the critic of the afternoon fixes, 2026-12-13, finding 1:
    // the old copy, not moved aside or put back, stays in its place).
    const oldThere = !state.valid && state.compare && await Deno.stat(`${root}/${copyPath(series)}/zarr.json`).then(() => true, () => false);
    if (!state.valid && (state.older || oldThere)) return { ok: true, copy: copyPath(series), notice: `A new working copy of this scan could not be made now (${why}); the earlier one is shown. It is made again later.` };
    return { ok: false, why: `A working copy of this series could not be made: ${why}` };
  }
}
