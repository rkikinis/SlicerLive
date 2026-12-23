// THE MOVE FROM VERSION 1: the maintenance function's first run (step 2, STEP-2.md item 4; Ron, 2026-11-12: "As part
// of migration form v1 to v2 fix everything that needs fixing"). For each database it reads what version 1 kept in
// pieces, never changing any of them, and writes the database's one record file beside them:
//   - the catalog, from Slicer's catalog file (`ctkDICOM.sql`; Slicer's own display settings and bookkeeping are not
//     carried: which columns it shows, how it builds display names, its folder list, its schema number; named in
//     `NOT_CARRIED` below);
//   - the shared file's rows for this database (`provenance.sqlite`, one folder up, shared by every database): the "made
//     from" records and series attributes whose series this database holds, each marked with the other databases that
//     hold the same series; its scene rows whose scene file is in this database's folder, with the document itself;
//     cohorts;
//   - the description (`albula-database.json`), kept as its exact text;
//   - the archive's list (`SlicerAlbula-Archive/manifest.jsonl`), entry for entry, in order;
//   - the download markers (`SlicerAlbula-Download/<dataset>/.done-<subject>`, `.complete`, `.sample-<subject>.json`):
//     which subjects of a public dataset were converted, so "Get the test cases" does not fetch them again;
//   - the working copies' recipes, from each copy's own description (`SlicerAlbula-Zarr/<uid>.zarr/zarr.json`).
// The record file is written under a temporary name and read back before it is given its name: the catalog row for row
// and the scenes byte for byte; the other tables by their counts against their sources. Nothing is removed here: what the record file replaces goes to the Trash in a
// separate step (retire.ts), after the checks pass.
//
// This is the only file of the new app that names Slicer's catalog file (albula/names.test.ts checks it); retire.ts reads
// it once more, through this file's names, to compare before it goes. After the move nothing reads or writes it (Ron,
// 2026-11-12: "drop Slicer's catalog file entirely").

import { DatabaseSync } from "node:sqlite";
import { CATALOG, type CatalogTable, columnsOf, createRecord, RECORD_FILE, realFolder } from "./record.ts";
import { converterOfCode, COPY_FOLDER } from "./copies.ts";
import { backfillSources, writeCopyRow } from "./provenance.ts";

/** Slicer's catalog file: its name in a version 1 database folder. */
export const SLICER_CATALOG = "ctkDICOM.sql";
/** Slicer's cache of header values beside it (only in the main database). */
export const SLICER_TAG_CACHE = "ctkDICOMTagCache.sql";
/** The shared file of version 1, one folder above the databases. */
export const SHARED_FILE = "provenance.sqlite";
/** The description file of version 1. */
export const DESCRIPTION_FILE = "albula-database.json";
/** Version 1's download folder (desktop/test-cases.ts): per dataset, a marker file per subject converted, `.complete`
 *  when a run finished, `.sample-<subject>.json` for the diffusion sample. */
export const DOWNLOAD_FOLDER = "SlicerAlbula-Download";
/** The archive's list of version 1 (desktop/archive.ts): which files the app never removes, one JSON entry a line. */
export const ARCHIVE_LIST = "SlicerAlbula-Archive/manifest.jsonl";

/** Which of Slicer's columns each of ours is read from. */
export const FROM_SLICER: Record<CatalogTable, { table: string; columns: Record<string, string> }> = {
  patients: {
    table: "Patients",
    columns: {
      id: "UID", name: "PatientsName", patient_id: "PatientID", birth_date: "PatientsBirthDate", birth_time: "PatientsBirthTime",
      sex: "PatientsSex", age: "PatientsAge", comments: "PatientsComments", added: "InsertTimestamp", connections: "Connections",
    },
  },
  studies: {
    table: "Studies",
    columns: {
      uid: "StudyInstanceUID", patient: "PatientsUID", study_id: "StudyID", date: "StudyDate", time: "StudyTime",
      description: "StudyDescription", accession: "AccessionNumber", modalities: "ModalitiesInStudy", institution: "InstitutionName",
      referring_physician: "ReferringPhysician", performing_physician: "PerformingPhysiciansName", added: "InsertTimestamp",
    },
  },
  series: {
    table: "Series",
    columns: {
      uid: "SeriesInstanceUID", study: "StudyInstanceUID", number: "SeriesNumber", date: "SeriesDate", time: "SeriesTime",
      description: "SeriesDescription", modality: "Modality", body_part: "BodyPartExamined", frame_of_reference: "FrameOfReferenceUID",
      acquisition_number: "AcquisitionNumber", contrast_agent: "ContrastAgent", scanning_sequence: "ScanningSequence",
      echo_number: "EchoNumber", temporal_position: "TemporalPosition", added: "InsertTimestamp",
    },
  },
  images: {
    table: "Images",
    columns: { sop: "SOPInstanceUID", series: "SeriesInstanceUID", file: "Filename", url: "URL", added: "InsertTimestamp" },
  },
};

/** What of Slicer's catalog is not carried, and why: Slicer's display settings and bookkeeping, not facts about the
 *  data. Every other table and column is carried (the tests check this list against the catalog's own layout). */
export const NOT_CARRIED: Record<string, string> = {
  "Patients.DisplayedPatientsName": "Slicer's display name, computed from the name",
  "Patients.DisplayedNumberOfStudies": "Slicer's count for display",
  "Patients.DisplayedLastStudyDate": "Slicer's date for display",
  "Patients.DisplayedFieldsUpdatedTimestamp": "when Slicer last computed its display fields",
  "Studies.DisplayedNumberOfSeries": "Slicer's count for display",
  "Studies.DisplayedFieldsUpdatedTimestamp": "when Slicer last computed its display fields",
  "Series.DisplayedCount": "Slicer's count for display",
  "Series.DisplayedSize": "Slicer's size for display",
  "Series.DisplayedNumberOfFrames": "Slicer's count for display",
  "Series.DisplayedFieldsUpdatedTimestamp": "when Slicer last computed its display fields",
  "Images.DisplayedFieldsUpdatedTimestamp": "when Slicer last computed its display fields",
  "SchemaInfo": "Slicer's catalog layout number (recorded once in the record file's meta table)",
  "Directories": "Slicer's list of watched folders",
  "ColumnDisplayProperties": "which columns Slicer's browser shows, and how",
  "DisplayedFieldGeneratorRules": "how Slicer builds its display fields",
  "sqlite_sequence": "SQLite's own counter",
};

// The report of a move: said in the module's declaration (Ron, 2026-11-17 morning).
import type { MoveReport } from "./declaration.ts";
import { localStamp } from "../../core/local-time.ts";
export type { MoveReport };

type Row = Record<string, unknown>;

function openSlicer(folder: string): DatabaseSync {
  const db = new DatabaseSync(`${folder}/${SLICER_CATALOG}`, { readOnly: true });
  db.exec("PRAGMA busy_timeout = 5000;");
  return db;
}

/** Every series uid in a version 1 database's catalog. */
export function seriesOfSlicerCatalog(folder: string): Set<string> {
  const db = openSlicer(realFolder(folder));
  try {
    return new Set((db.prepare("SELECT SeriesInstanceUID AS u FROM Series").all() as { u: string }[]).map((r) => r.u));
  } finally {
    db.close();
  }
}

/** The rows of one catalog table as Slicer holds them, under our column names, in a stable order. */
export function slicerRows(slicer: DatabaseSync, t: CatalogTable): Row[] {
  const m = FROM_SLICER[t];
  const cols = columnsOf(t).map((c) => `"${m.columns[c]}" AS "${c}"`).join(", ");
  return slicer.prepare(`SELECT ${cols} FROM "${m.table}" ORDER BY "${m.columns[columnsOf(t)[0]]}"`).all() as Row[];
}

/** The rows of one catalog table as the record file holds them, in the same order. */
export function recordRows(record: DatabaseSync, t: CatalogTable): Row[] {
  const cols = columnsOf(t).map((c) => `"${c}"`).join(", ");
  return record.prepare(`SELECT ${cols} FROM "${t}" ORDER BY "${columnsOf(t)[0]}"`).all() as Row[];
}

/** Two rows are the same: every column, its value and its kind (a number stays a number, a text a text). */
export function sameRow(a: Row, b: Row): boolean {
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    const x = a[k], y = b[k];
    if (typeof x !== typeof y) return false;
    if (x instanceof Uint8Array && y instanceof Uint8Array) {
      if (x.length !== y.length || x.some((v, i) => v !== y[i])) return false;
    } else if (x !== y) return false;
  }
  return true;
}

/**
 * Moves one version 1 database: writes `albula.sqlite` in `folder` from the pieces beside it. `others` maps every other
 * database's name to the set of its series (for "also in"). Throws, leaving nothing behind, if the folder already has a
 * record file, or if what was written does not read back equal to its sources.
 */
export async function moveDatabase(folder: string, name: string, others: Map<string, Set<string>>, opts: { sharedFile?: string } = {}): Promise<MoveReport> {
  const t0 = performance.now();
  const root = realFolder(folder);
  const final = `${root}/${RECORD_FILE}`;
  if (await Deno.stat(final).then(() => true, () => false)) throw new Error(`${name} has a record file already; it was not moved again.`);
  const part = `${root}/${RECORD_FILE}.part-${crypto.randomUUID().slice(0, 8)}`;
  const slicer = openSlicer(root);
  // The shared file beside the folder, or (for a database folder brought in from elsewhere) the one beside where it was.
  const sharedPath = opts.sharedFile ?? `${realFolder(`${root}/..`)}/${SHARED_FILE}`;
  const shared = await Deno.stat(sharedPath).then(() => new DatabaseSync(sharedPath, { readOnly: true }), () => undefined);
  const at = localStamp();
  const counts: Record<string, number> = {};
  const copiesNotTaken: { series: string; why: string }[] = [];
  let rec: DatabaseSync | undefined;
  try {
    rec = createRecord(part);
    const mine = new Set((slicer.prepare("SELECT SeriesInstanceUID AS u FROM Series").all() as { u: string }[]).map((r) => r.u));
    const alsoIn = (uid: string) => {
      const o = [...others].filter(([, s]) => s.has(uid)).map(([n]) => n).sort();
      return o.length ? JSON.stringify(o) : null;
    };
    const sharedSeries = [...mine].filter((u) => alsoIn(u) !== null).length;
    const description = await Deno.readTextFile(`${root}/${DESCRIPTION_FILE}`).catch(() => undefined);
    const schema = (slicer.prepare("SELECT Version AS v FROM SchemaInfo").get() as { v: string } | undefined)?.v ?? "";

    rec.exec("BEGIN IMMEDIATE;");
    const setMeta = rec.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");
    setMeta.run("name", name);
    setMeta.run("moved_at", at);
    setMeta.run("moved_from", `version 1: ${SLICER_CATALOG} (Slicer's catalog layout ${schema}), ${SHARED_FILE}, ${DESCRIPTION_FILE}, ${ARCHIVE_LIST}, the scene files`);
    if (description !== undefined) setMeta.run("description", description);

    // The catalog, table by table, every row and column as Slicer holds it.
    for (const t of Object.keys(CATALOG) as CatalogTable[]) {
      const cols = columnsOf(t);
      const ins = rec.prepare(`INSERT INTO "${t}" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`);
      const rows = slicerRows(slicer, t);
      for (const r of rows) ins.run(...cols.map((c) => r[c] as null | number | bigint | string | Uint8Array));
      counts[t] = rows.length;
    }

    // The shared file's rows for this database.
    counts.made_from = 0;
    counts.attributes = 0;
    counts.scenes = 0;
    counts.cohorts = 0;
    if (shared) {
      const ins = rec.prepare("INSERT INTO made_from (id, child, parent, kind, label, detail, author, created_at, also_in) VALUES (?,?,?,?,?,?,?,?,?)");
      for (const r of shared.prepare("SELECT * FROM ProvenanceEdges ORDER BY id").all() as Row[]) {
        const child = String(r.child_series_uid);
        if (!mine.has(child)) continue;
        ins.run(r.id as number, child, r.parent_series_uid as string | null, r.kind as string, r.label as string,
          r.detail as string | null, r.author as string | null, r.created_at as string, alsoIn(child));
        counts.made_from++;
      }
      const insA = rec.prepare("INSERT INTO attributes (series, key, value, source, recorded, also_in) VALUES (?,?,?,?,?,?)");
      for (const r of shared.prepare("SELECT * FROM SeriesAttributes ORDER BY SeriesInstanceUID, Key").all() as Row[]) {
        const s = String(r.SeriesInstanceUID);
        if (!mine.has(s)) continue;
        insA.run(s, r.Key as string, r.Value as string, r.Source as string, r.Recorded as string, alsoIn(s));
        counts.attributes++;
      }
      const insS = rec.prepare("INSERT INTO scenes (uid, study, name, producer, produced_at, v, origin, document) VALUES (?,?,?,?,?,?,?,?)");
      for (const r of shared.prepare("SELECT * FROM Scenes ORDER BY uid").all() as Row[]) {
        const doc = await Deno.readFile(`${root}/${r.path}`).catch(() => undefined);
        if (!doc) continue; // this scene's file is in another database's folder
        if (doc.byteLength !== Number(r.bytes)) throw new Error(`${name}: the scene file ${r.path} has ${doc.byteLength} bytes; the shared file says ${r.bytes}.`);
        insS.run(r.uid as string, r.study as string, r.name as string, r.producer as string, r.producedAt as string,
          r.v as number, r.origin as string, doc);
        counts.scenes++;
      }
      const tables = new Set((shared.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((x) => x.name));
      if (tables.has("Cohorts")) {
        // Cohorts are shared by every database in version 1; a cohort comes into each database that holds one of its
        // members: a patient (by Patient ID) or a study (by its identifier) of this database.
        const members = shared.prepare("SELECT * FROM CohortMembers").all() as Row[];
        const myPatients = new Set((slicer.prepare("SELECT PatientID AS p FROM Patients").all() as { p: string }[]).map((r) => r.p));
        const myStudies = new Set((slicer.prepare("SELECT StudyInstanceUID AS s FROM Studies").all() as { s: string }[]).map((r) => r.s));
        const insC = rec.prepare("INSERT OR IGNORE INTO cohorts (name, created) VALUES (?, ?)");
        const insM = rec.prepare("INSERT INTO cohort_members (cohort, level, uid, added) VALUES (?,?,?,?)");
        for (const c of shared.prepare("SELECT * FROM Cohorts").all() as Row[]) {
          const mineM = members.filter((m) => m.Cohort === c.Name &&
            ((m.Level === "patient" && myPatients.has(String(m.Uid))) || (m.Level === "study" && myStudies.has(String(m.Uid)))));
          if (!mineM.length) continue;
          insC.run(c.Name as string, c.Created as string);
          for (const m of mineM) insM.run(m.Cohort as string, m.Level as string, m.Uid as string, m.Added as string);
          counts.cohorts++;
        }
      }
    }

    // The archive's list, entry for entry, in order. A line that is not an entry stops the move (a list read wrongly
    // would let the guard pass what it should stop; version 1's rule).
    counts.archive = 0;
    const list = await Deno.readTextFile(`${root}/${ARCHIVE_LIST}`).catch(() => "");
    const insArc = rec.prepare("INSERT INTO archive (op, path, sha256, bytes, kind, source, added, note) VALUES (?,?,?,?,?,?,?,?)");
    for (const [i, line] of list.split("\n").entries()) {
      if (!line.trim()) continue;
      let e: Record<string, unknown>;
      try {
        e = JSON.parse(line);
      } catch {
        throw new Error(`${name}: the archive's list cannot be read at line ${i + 1}; nothing was moved.`);
      }
      if ((e.op !== "add" && e.op !== "remove") || typeof e.path !== "string") throw new Error(`${name}: the archive's list has a line that is not an entry (line ${i + 1}); nothing was moved.`);
      const t = (k: string) => (typeof e[k] === "string" ? e[k] as string : null);
      insArc.run(e.op, e.path, t("sha256"), typeof e.bytes === "number" ? e.bytes : null, t("kind"), t("source"), t("added"), t("note"));
      counts.archive++;
    }

    // The download markers: which subjects of a public dataset were converted.
    counts.downloads = 0;
    const insDl = rec.prepare("INSERT INTO downloads (dataset, subject, done_at, detail) VALUES (?,?,?,?)");
    for await (const ds of await Deno.stat(`${root}/${DOWNLOAD_FOLDER}`).then(() => Deno.readDir(`${root}/${DOWNLOAD_FOLDER}`), () => [] as Deno.DirEntry[])) {
      if (!ds.isDirectory) continue;
      for await (const m of Deno.readDir(`${root}/${DOWNLOAD_FOLDER}/${ds.name}`)) {
        if (!m.isFile) continue;
        const text = () => Deno.readTextFile(`${root}/${DOWNLOAD_FOLDER}/${ds.name}/${m.name}`);
        const done = /^\.done-(.+)$/.exec(m.name)?.[1], sample = /^\.sample-(.+)\.json$/.exec(m.name)?.[1];
        if (done) insDl.run(ds.name, done, (await text()).trim(), null);
        else if (m.name === ".complete") insDl.run(ds.name, "*", (await text()).trim(), "every subject converted or skipped for good");
        else if (sample) insDl.run(ds.name, `sample ${sample}`, await Deno.stat(`${root}/${DOWNLOAD_FOLDER}/${ds.name}/${m.name}`).then((st) => st.mtime ? localStamp(st.mtime) : at), await text());
        else continue;
        counts.downloads++;
      }
    }

    // The working copies' recipes, from each copy's own description.
    counts.copies = 0;
    // Through the one writer of copy rows (stage 1, piece 6): each recorded with its own date.
    const copyFolder = await Deno.stat(`${root}/${COPY_FOLDER}`).then(() => true, () => false);
    for await (const e of copyFolder ? Deno.readDir(`${root}/${COPY_FOLDER}`) : []) {
      if (!e.isDirectory || !e.name.endsWith(".zarr")) continue;
      const series = e.name.slice(0, -".zarr".length);
      let g: { code?: string; seriesInstanceUID?: string; source?: { files: number; bytes: number; mtimeMs: number; digest?: string }; frames?: string[]; writtenAt?: string } | undefined;
      try {
        g = JSON.parse(await Deno.readTextFile(`${root}/${COPY_FOLDER}/${e.name}/zarr.json`)).attributes?.albula;
      } catch { /* below */ }
      const conv = converterOfCode(g?.code);
      const why = !g ? "its description is not readable as Albula's"
        : g.seriesInstanceUID !== series ? "it is a copy of another series"
        : !mine.has(series) ? "the series is not in this database's catalog"
        : conv === undefined ? `it was made by code Albula does not know (${g.code})`
        : !g.source?.digest ? "it does not record its source files' fingerprint"
        : null;
      if (why) {
        copiesNotTaken.push({ series, why });
        continue;
      }
      writeCopyRow(rec, { series, converter: conv!, files: g!.source!.files, bytes: g!.source!.bytes, newestMs: g!.source!.mtimeMs, fingerprint: g!.source!.digest!, frames: g!.frames?.length ?? 0, madeAt: g!.writtenAt ?? at }, "the move from version 1", {}, "recorded");
      counts.copies++;
    }
    // Where each series came from, read from what the record holds (stage 1, piece 6; ONE-COPY-STAGE-1.md section 4: a
    // version 1 database has no such rows), in the same step as the move.
    backfillSources(rec, true);
    rec.exec("COMMIT;");

    // Read back: every catalog row equal to Slicer's, every scene byte for byte.
    for (const t of Object.keys(CATALOG) as CatalogTable[]) {
      const a = slicerRows(slicer, t), b = recordRows(rec, t);
      if (a.length !== b.length) throw new Error(`${name}: ${t}: ${a.length} rows in Slicer's catalog, ${b.length} written.`);
      for (let i = 0; i < a.length; i++) if (!sameRow(a[i], b[i])) throw new Error(`${name}: ${t}: row ${i + 1} was not written as it was read.`);
    }
    for (const r of rec.prepare("SELECT uid, document FROM scenes").all() as { uid: string; document: Uint8Array }[]) {
      const path = (shared!.prepare("SELECT path FROM Scenes WHERE uid = ?").get(r.uid) as { path: string }).path;
      const disk = await Deno.readFile(`${root}/${path}`);
      if (disk.length !== r.document.length || disk.some((v, i) => v !== r.document[i])) throw new Error(`${name}: scene ${r.uid} was not kept byte for byte.`);
    }

    for (const [t, n] of [["made_from", counts.made_from], ["attributes", counts.attributes], ["scenes", counts.scenes], ["archive", counts.archive], ["downloads", counts.downloads], ["copies", counts.copies], ["cohorts", counts.cohorts]] as const) {
      const got = (rec.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
      if (got !== n) throw new Error(`${name}: ${t}: ${n} read, ${got} in the record file.`);
    }
    const oldCopiesName: MoveReport["oldCopiesName"] = [];
    for await (const e of Deno.readDir(root)) {
      if (!e.isFile || !e.name.startsWith(`${SLICER_CATALOG}.`)) continue;
      try {
        const old = new DatabaseSync(`${root}/${e.name}`, { readOnly: true });
        try {
          const gone = (old.prepare("SELECT SeriesInstanceUID AS u FROM Series").all() as { u: string }[]).filter((r) => !mine.has(r.u)).length;
          oldCopiesName.push({ copy: e.name, seriesGone: gone });
        } finally {
          old.close();
        }
      } catch {
        oldCopiesName.push({ copy: e.name, seriesGone: -1 }); // not readable as a catalog
      }
    }
    const report: MoveReport = { database: name, at, ms: Math.round(performance.now() - t0), counts, copiesNotTaken, sharedSeries, oldCopiesName };
    rec.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'move', ?)").run(at, JSON.stringify(report));
    rec.close();
    rec = undefined;
    // Into place, under its name, only now.
    if (await Deno.stat(final).then(() => true, () => false)) throw new Error(`${name}: a record file appeared while the move ran; nothing was replaced.`);
    await Deno.rename(part, final);
    return report;
  } catch (e) {
    try { rec?.close(); } catch { /* closed */ }
    await Deno.remove(part).catch(() => {});
    await Deno.remove(`${part}-journal`).catch(() => {});
    throw e;
  } finally {
    slicer.close();
    shared?.close();
  }
}

/** The databases of version 1 under a databases folder: every folder that holds Slicer's catalog file, by name. */
export async function version1Databases(databases: string): Promise<{ name: string; folder: string }[]> {
  const root = realFolder(databases);
  const out: { name: string; folder: string }[] = [];
  for await (const e of Deno.readDir(root)) {
    if (!e.isDirectory) continue;
    if (await Deno.stat(`${root}/${e.name}/${SLICER_CATALOG}`).then(() => true, () => false)) out.push({ name: e.name, folder: `${root}/${e.name}` });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Moves every version 1 database under `databases` that has no record file yet. */
export async function moveAll(databases: string): Promise<MoveReport[]> {
  const dbs = await version1Databases(databases);
  const series = new Map(dbs.map((d) => [d.name, seriesOfSlicerCatalog(d.folder)] as const));
  const out: MoveReport[] = [];
  for (const d of dbs) {
    if (await Deno.stat(`${d.folder}/${RECORD_FILE}`).then(() => true, () => false)) continue;
    const others = new Map([...series].filter(([n]) => n !== d.name));
    out.push(await moveDatabase(d.folder, d.name, others));
  }
  return out;
}
