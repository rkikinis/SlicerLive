// AFTER THE MOVE, THE PIECES THE RECORD FILE REPLACES GO TO THE TRASH (step 2, STEP-2.md item 4; Ron, 2026-11-12: "drop
// Slicer's catalog file entirely"). One record, no second copy to drift from it. Only after the record file holds
// everything they held, checked again here, not taken from the move's word:
//   - Slicer's catalog, its old copies (made by hand in version 1) and Slicer's cache of header values: the catalog's four tables
//     compared row for row, every column the record file keeps;
//   - the scene files (`SlicerAlbula-Scenes/*.mrson.json`): each byte for byte in the record file;
//   - the description file: its exact text in the record file. The archive's list names it as a record the app never
//     removes; its text now lives in the record file, and the list says so (an entry "remove", with the reason);
//   - the archive's list itself: every entry in the record file, in order;
//   - the download markers: each in the record file (the downloaded files themselves stay, a public download).
// The shared file of version 1 (`provenance.sqlite`, above the databases) goes after every database under it is moved:
// every one of its rows whose series a database holds is checked to be in that database's record file; the rows whose
// series no database holds are counted by kind only, never listed by series (they may come from a database that is no
// longer here), and go to the Trash with the file.
//
// Each piece goes to the macOS Trash (Put Back works), and is listed by name, size and reason in the record file
// (table `removed`). The trash itself is given (`trash`), so the tests can use a folder of their own.

import { DatabaseSync } from "node:sqlite";
import { CATALOG, type CatalogTable, inOneStep, meta, openRecord, RECORD_FILE, realFolder } from "./record.ts";
import { ARCHIVE_LIST, DESCRIPTION_FILE, DOWNLOAD_FOLDER, recordRows, sameRow, SHARED_FILE, SLICER_CATALOG, SLICER_TAG_CACHE, slicerRows } from "./move.ts";

// The Mac's Trash is the core's since 2026-11-17 (core/server/trash.ts; Ron, 12:15, "A"); used from there, and named here as
// before for this module's own files.
export { macTrash, type Trash } from "../../core/server/trash.ts";
import type { Trash } from "../../core/server/trash.ts";
import { localStamp } from "../../core/local-time.ts";

export interface RetireReport { database: string; at: string; removed: { path: string; bytes: number; why: string }[] }

const exists = (p: string) => Deno.stat(p).then(() => true, () => false);
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Puts one database's replaced pieces in the Trash, after checking the record file holds what they held. */
export async function retireDatabase(folder: string, trash: Trash): Promise<RetireReport> {
  const root = realFolder(folder);
  const at = localStamp();
  const rec = openRecord(root);
  const name = meta(rec, "name") ?? root.split("/").pop()!;
  const plan: { path: string; why: string }[] = [];
  try {
    // Slicer's catalog: compared again, row for row.
    if (await exists(`${root}/${SLICER_CATALOG}`)) {
      const slicer = new DatabaseSync(`${root}/${SLICER_CATALOG}`, { readOnly: true });
      try {
        for (const t of Object.keys(CATALOG) as CatalogTable[]) {
          const a = slicerRows(slicer, t), b = recordRows(rec, t);
          if (a.length !== b.length || a.some((r, i) => !sameRow(r, b[i]))) {
            throw new Error(`${name}: the record file's ${t} do not equal Slicer's catalog; nothing was put in the Trash.`);
          }
        }
      } finally {
        slicer.close();
      }
      plan.push({ path: SLICER_CATALOG, why: "Slicer's catalog; its rows are in the record file" });
    }
    for await (const e of Deno.readDir(root)) {
      if (e.isFile && e.name.startsWith(`${SLICER_CATALOG}.`)) plan.push({ path: e.name, why: "an old copy of Slicer's catalog, made by hand in version 1" });
      if (e.isFile && e.name === SLICER_TAG_CACHE) plan.push({ path: e.name, why: "Slicer's cache of header values" });
    }
    // The scene files: each byte for byte in the record file.
    for (const s of rec.prepare("SELECT uid, document FROM scenes").all() as { uid: string; document: Uint8Array }[]) {
      const p = `SlicerAlbula-Scenes/${s.uid}.mrson.json`;
      if (!(await exists(`${root}/${p}`))) continue;
      if (!sameBytes(await Deno.readFile(`${root}/${p}`), s.document)) throw new Error(`${name}: the scene ${s.uid} in the record file is not its file byte for byte; nothing was put in the Trash.`);
      plan.push({ path: p, why: "a scene; the document itself is in the record file" });
    }
    // The description file: its exact text.
    if (await exists(`${root}/${DESCRIPTION_FILE}`)) {
      if ((await Deno.readTextFile(`${root}/${DESCRIPTION_FILE}`)) !== meta(rec, "description")) {
        throw new Error(`${name}: the description in the record file is not the file's text; nothing was put in the Trash.`);
      }
      plan.push({ path: DESCRIPTION_FILE, why: "the database's description; its text is in the record file" });
    }
    // The download markers: each in the record file.
    for await (const ds of await Deno.stat(`${root}/${DOWNLOAD_FOLDER}`).then(() => Deno.readDir(`${root}/${DOWNLOAD_FOLDER}`), () => [] as Deno.DirEntry[])) {
      if (!ds.isDirectory) continue;
      for await (const m of Deno.readDir(`${root}/${DOWNLOAD_FOLDER}/${ds.name}`)) {
        const subject = /^\.done-(.+)$/.exec(m.name)?.[1] ?? (m.name === ".complete" ? "*" : /^\.sample-(.+)\.json$/.exec(m.name)?.[1] && `sample ${/^\.sample-(.+)\.json$/.exec(m.name)![1]}`);
        if (!m.isFile || !subject) continue;
        if (!rec.prepare("SELECT 1 FROM downloads WHERE dataset = ? AND subject = ?").get(ds.name, subject)) {
          throw new Error(`${name}: a download marker (${ds.name}/${m.name}) is not in the record file; nothing was put in the Trash.`);
        }
        plan.push({ path: `${DOWNLOAD_FOLDER}/${ds.name}/${m.name}`, why: "a marker of a converted download; it is in the record file" });
      }
    }
    // The archive's list: every entry, in order, in the record file.
    if (await exists(`${root}/${ARCHIVE_LIST}`)) {
      const lines = (await Deno.readTextFile(`${root}/${ARCHIVE_LIST}`)).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Record<string, unknown>);
      const rows = rec.prepare("SELECT op, path, kind, added, note FROM archive ORDER BY seq").all() as Record<string, unknown>[];
      const same = lines.every((e, i) => rows[i] && ["op", "path", "kind", "added", "note"].every((k) => (e[k] ?? null) === rows[i][k]));
      if (!same || rows.length < lines.length) throw new Error(`${name}: the archive's list in the record file is not the file's; nothing was put in the Trash.`);
      plan.push({ path: ARCHIVE_LIST, why: "the archive's list; every entry is in the record file" });
    }
  } finally {
    rec.close();
  }
  return await trashAndRecord(root, name, at, plan, trash);
}

async function trashAndRecord(root: string, name: string, at: string, plan: { path: string; why: string }[], trash: Trash, kind = "retire", extra: Record<string, unknown> = {}): Promise<RetireReport> {
  const removed: { path: string; bytes: number; why: string }[] = [];
  const w = openRecord(root, true);
  try {
    for (const p of plan) {
      const full = p.path.startsWith("/") ? p.path : `${root}/${p.path}`;
      const bytes = (await Deno.stat(full)).size;
      // LISTED FIRST, THEN TO THE TRASH (critic 2026-11-12, build, finding 1: the other order left Slicer's catalog in the
      // Trash with nothing in the record file when the record file was busy). If the Trash refuses it, the listing is
      // taken back; if even that fails, the record file says a file went that is still there -- never the other way.
      // A file the archive lists is taken off its list in the same step, with the reason.
      let seq = 0;
      inOneStep(w, () => {
        seq = Number(w.prepare("INSERT INTO removed (path, bytes, why, at) VALUES (?,?,?,?)").run(p.path, bytes, p.why, at).lastInsertRowid);
        const listed = w.prepare("SELECT op FROM archive WHERE path = ? ORDER BY seq DESC LIMIT 1").get(p.path) as { op: string } | undefined;
        if (listed?.op === "add") {
          w.prepare("INSERT INTO archive (op, path, kind, added, note) VALUES ('remove', ?, NULL, ?, ?)").run(p.path, at, `moved into the record file at the move from version 1: ${p.why}`);
        }
      });
      try {
        await trash(full);
      } catch (e) {
        inOneStep(w, () => {
          w.prepare("DELETE FROM removed WHERE rowid = ?").run(seq);
          w.prepare("DELETE FROM archive WHERE path = ? AND op = 'remove' AND added = ?").run(p.path, at);
        });
        throw e;
      }
      removed.push({ path: p.path, bytes, why: p.why });
    }
    const report: RetireReport = { database: name, at, removed };
    inOneStep(w, () => w.prepare("INSERT INTO reports (at, kind, report) VALUES (?, ?, ?)").run(at, kind, JSON.stringify({ ...report, ...extra })));
    return report;
  } finally {
    w.close();
  }
}

export interface SharedReport {
  at: string;
  /** Rows whose series no database under the folder holds, counted by kind (never listed by series). */
  leftOut: { madeFrom: Record<string, number>; attributes: Record<string, number>; scenes: number };
}

/** After every database under `databases` is moved: checks the shared file's rows are in the record files, then puts
 *  the shared file in the Trash, recorded in every database's record file. */
export async function retireShared(databases: string, trash: Trash): Promise<SharedReport | undefined> {
  const top = realFolder(databases);
  const sharedPath = `${top}/${SHARED_FILE}`;
  if (!(await exists(sharedPath))) return undefined;
  const folders: string[] = [];
  for await (const e of Deno.readDir(top)) {
    if (!e.isDirectory) continue;
    const f = `${top}/${e.name}`;
    if (await exists(`${f}/${SLICER_CATALOG}`) && !(await exists(`${f}/${RECORD_FILE}`))) {
      throw new Error(`${e.name} is not moved yet; the shared file stays until every database is.`);
    }
    if (await exists(`${f}/${RECORD_FILE}`)) folders.push(f);
  }
  const shared = new DatabaseSync(sharedPath, { readOnly: true });
  const at = localStamp();
  const leftOut = { madeFrom: {} as Record<string, number>, attributes: {} as Record<string, number>, scenes: 0 };
  try {
    const holders = new Map<string, DatabaseSync[]>();
    const recs = folders.map((f) => openRecord(f));
    try {
      for (const r of recs) for (const s of r.prepare("SELECT uid FROM series").all() as { uid: string }[]) {
        holders.set(s.uid, [...(holders.get(s.uid) ?? []), r]);
      }
      for (const e of shared.prepare("SELECT * FROM ProvenanceEdges").all() as Record<string, unknown>[]) {
        const hs = holders.get(String(e.child_series_uid));
        if (!hs) {
          const k = `${e.label} (${String(e.created_at).slice(0, 10)})`;
          leftOut.madeFrom[k] = (leftOut.madeFrom[k] ?? 0) + 1;
          continue;
        }
        for (const r of hs) if (!r.prepare("SELECT 1 FROM made_from WHERE id = ? AND child = ?").get(e.id as number, String(e.child_series_uid))) {
          throw new Error(`A "made from" record of the shared file (number ${e.id}) is missing from a record file; the shared file was not put in the Trash.`);
        }
      }
      for (const a of shared.prepare("SELECT * FROM SeriesAttributes").all() as Record<string, unknown>[]) {
        const hs = holders.get(String(a.SeriesInstanceUID));
        if (!hs) {
          const k = `${a.Key}, by ${a.Source} (${String(a.Recorded).slice(0, 10)})`;
          leftOut.attributes[k] = (leftOut.attributes[k] ?? 0) + 1;
          continue;
        }
        for (const r of hs) if (!r.prepare("SELECT 1 FROM attributes WHERE series = ? AND key = ? AND value = ?").get(String(a.SeriesInstanceUID), String(a.Key), String(a.Value))) {
          throw new Error("A series attribute of the shared file is missing from a record file; the shared file was not put in the Trash.");
        }
      }
      for (const s of shared.prepare("SELECT uid, path FROM Scenes").all() as { uid: string; path: string }[]) {
        if (recs.some((r) => r.prepare("SELECT 1 FROM scenes WHERE uid = ?").get(s.uid))) continue;
        // A scene whose file is in a database here must be in its record file; one whose file is in none (its
        // database is not here) has no document to keep, and is counted.
        for (const f of folders) if (await exists(`${f}/${s.path}`)) {
          throw new Error(`The scene ${s.uid} of the shared file is in no record file; the shared file was not put in the Trash.`);
        }
        leftOut.scenes++;
      }
    } finally {
      for (const r of recs) r.close();
    }
  } finally {
    shared.close();
  }
  const bytes = (await Deno.stat(sharedPath)).size;
  const why = "version 1's shared file of \"made from\" records, series attributes and scenes; each database's rows are in its record file";
  // Listed in every record file first, then to the Trash; taken back from each if the Trash refuses (finding 1).
  const listedIn: string[] = [];
  try {
    for (const f of folders) {
      const w = openRecord(f, true);
      try {
        inOneStep(w, () => {
          w.prepare("INSERT INTO removed (path, bytes, why, at) VALUES (?,?,?,?)").run(`../${SHARED_FILE}`, bytes, why, at);
          w.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'retire-shared', ?)").run(at, JSON.stringify({ at, leftOut }));
        });
        listedIn.push(f);
      } finally {
        w.close();
      }
    }
    await trash(sharedPath);
  } catch (e) {
    for (const f of listedIn) {
      const w = openRecord(f, true);
      try {
        inOneStep(w, () => {
          w.prepare("DELETE FROM removed WHERE path = ? AND at = ?").run(`../${SHARED_FILE}`, at);
          w.prepare("DELETE FROM reports WHERE kind = 'retire-shared' AND at = ?").run(at);
        });
      } catch { /* the record says it went; the file is still there: the safe side */ } finally {
        w.close();
      }
    }
    throw e;
  }
  return { at, leftOut };
}
