// WHERE EACH SERIES CAME FROM, AND EVERY TIME ITS COPY WAS MADE OR CHECKED (stage 1 of the single copy, piece 6;
// ONE-COPY-STAGE-1.md section 4; Ron, 2026-12-03, about 22:40). Two tables in the database's record, each with
// one writer (the single access point; review finding B1):
//   - `series_source`: one row per way a series came in (a series can come in more than once: the rest of it later, a
//     file Check found). How, from where, when, what is not known. Albula's own storage folder (`dicom/<hash>/`) is never
//     a "from where": a series known only from there is "not known".
//   - `copy_events`: one row each time a copy is made, remade, checked or removed: by what, the group record's SHA-256
//     after, the header file's, the image check's answer. The first row of a copy made before stage 1 is its record's
//     own date ("recorded"), written by the same step that replaces the row, so no date is lost.
// The tables are made by their writer when first needed, inside the writer's own step, as `scene_versions` is; a reader
// that finds one missing treats it as empty. The record's format number stays 1 (record.ts): a table made when first
// needed does not change an existing one.
//
// A test fails when a `copies` row is written or removed anywhere but here (provenance.test.ts).

import type { DatabaseSync } from "node:sqlite";
import { hasTable } from "./record.ts";
import { copyPath } from "./copies.ts";
import { localStamp } from "../../core/local-time.ts";
import type { ImageCheck } from "./image-check.ts";

export interface SeriesSource {
  /** How it came in, in words: "taken in", "dropped on the window", "downloaded from OpenNeuro", "converted from a volume
   *  file", "saved in Albula", "from a scene's file", "found on disk by Check", "transfer", "moved from version 1", … */
  how: string;
  /** From where: a folder, a dataset, the other database by name. Never Albula's own storage folder. */
  from?: string;
  /** What is not known, in words. */
  unknown?: string;
}

function ensureSources(db: DatabaseSync): void {
  if (hasTable(db, "series_source")) return;
  db.exec(`CREATE TABLE series_source (id INTEGER PRIMARY KEY, series TEXT NOT NULL, how TEXT NOT NULL, from_where TEXT,
    at TEXT NOT NULL, unknown TEXT)`);
  db.exec("CREATE INDEX series_source_series ON series_source (series)");
}
function ensureEvents(db: DatabaseSync): void {
  if (hasTable(db, "copy_events")) return;
  db.exec(`CREATE TABLE copy_events (id INTEGER PRIMARY KEY, series TEXT NOT NULL, at TEXT NOT NULL, what TEXT NOT NULL,
    by TEXT NOT NULL, group_sha256 TEXT, headers_sha256 TEXT, image_check TEXT, note TEXT)`);
  db.exec("CREATE INDEX copy_events_series ON copy_events (series)");
}

/** A way in, recorded (THE writer of `series_source`). Called inside the step that writes the series' rows. */
export function recordSource(db: DatabaseSync, series: string, src: SeriesSource, at = localStamp(), o: { existed?: boolean } = {}): void {
  ensureSources(db);
  // A series already here with no row (from before stage 1, or a database without the tables): its first way in, read
  // from what the record holds, before this one (the critic of piece 6, finding 2: it was lost for good).
  if (o.existed && !db.prepare("SELECT 1 FROM series_source WHERE series = ? LIMIT 1").get(series)) backfillSeries(db, series, movedFromVersion1(db));
  db.prepare("INSERT INTO series_source (series, how, from_where, at, unknown) VALUES (?,?,?,?,?)").run(series, src.how, src.from ?? null, at, src.unknown ?? null);
}

/** A series' source rows removed with it (THE writer's other half; deleteSeries calls it in its step). */
export function removeSources(db: DatabaseSync, series: string[]): void {
  if (!series.length || !hasTable(db, "series_source")) return;
  const del = db.prepare("DELETE FROM series_source WHERE series = ?");
  for (const s of series) del.run(s);
}

/** Was this database moved from version 1 (its record says so)? */
export function movedFromVersion1(db: DatabaseSync): boolean {
  return !!(db.prepare("SELECT value FROM meta WHERE key = 'moved_from'").get() as { value: string } | undefined)?.value.startsWith("version 1");
}

/** The ways a series came in, oldest first (rows carried by a transfer keep their dates; none: the table not made yet, or
 *  the series not recorded). */
export function sourcesOf(db: DatabaseSync, series: string): { how: string; from: string | null; at: string; unknown: string | null }[] {
  if (!hasTable(db, "series_source")) return [];
  return db.prepare("SELECT how, from_where AS \"from\", at, unknown FROM series_source WHERE series = ? ORDER BY julianday(at), id").all(series) as { how: string; from: string | null; at: string; unknown: string | null }[];
}

/** What a copy's event records about the copy on disk: its group record's SHA-256, its header file's (from the group
 *  record), the image check's answer. Read before the step that writes the event (the step itself is synchronous). */
export async function copyFacts(root: string, series: string, imageCheck?: ImageCheck): Promise<{ group?: string; headers?: string; imageCheck?: unknown }> {
  try {
    const bytes = await Deno.readFile(`${root}/${copyPath(series)}/zarr.json`);
    const group = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const a = JSON.parse(new TextDecoder().decode(bytes))?.attributes?.albula;
    return { group, ...(typeof a?.headers?.sha256 === "string" ? { headers: a.headers.sha256 } : {}), imageCheck: imageCheck ?? a?.imageCheck };
  } catch {
    return {};
  }
}

export interface CopyRow { series: string; converter: number; files: number; bytes: number; newestMs: number; fingerprint: string; frames: number; madeAt?: string }

/**
 * A copy's row written, with its event (THE writer of `copies` rows; ONE-COPY-STAGE-1.md section 4). Called inside the
 * caller's step. A row it replaces that has no event yet (a copy made before stage 1) is first recorded as an event with
 * its own date, so the present dates are kept.
 */
export function writeCopyRow(db: DatabaseSync, row: CopyRow, by: string, facts: { group?: string; headers?: string; imageCheck?: unknown } = {}, what?: "made" | "remade" | "recorded", note?: string): void {
  ensureEvents(db);
  const old = db.prepare("SELECT 1 FROM copies WHERE series = ?").get(row.series);
  recordOldRow(db, row.series);
  const at = row.madeAt ?? localStamp();
  db.prepare("INSERT OR REPLACE INTO copies (series, converter, files, bytes, newest_ms, fingerprint, frames, made_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(row.series, row.converter, row.files, row.bytes, row.newestMs, row.fingerprint, row.frames, at);
  db.prepare("INSERT INTO copy_events (series, at, what, by, group_sha256, headers_sha256, image_check, note) VALUES (?,?,?,?,?,?,?,?)")
    .run(row.series, at, what ?? (old ? "remade" : "made"), by, facts.group ?? null, facts.headers ?? null, facts.imageCheck !== undefined ? JSON.stringify(facts.imageCheck) : null, note ?? null);
}

/** Copies' rows removed, each with its event (the other half of the one writer). Called inside the caller's step. */
export function removeCopyRows(db: DatabaseSync, series: string[], by: string, why: string): void {
  if (!series.length) return;
  ensureEvents(db);
  const at = localStamp();
  const has = db.prepare("SELECT 1 FROM copies WHERE series = ?");
  const ev = db.prepare("INSERT INTO copy_events (series, at, what, by, note) VALUES (?,?,'removed',?,?)");
  const del = db.prepare("DELETE FROM copies WHERE series = ?");
  for (const s of series) {
    if (!has.get(s)) continue;
    recordOldRow(db, s);
    ev.run(s, at, by, why);
    del.run(s);
  }
}

/** A copy made before piece 6 has no event: its record's date first, so no date is lost (the critic of piece 6, finding 7). */
function recordOldRow(db: DatabaseSync, series: string): void {
  const old = db.prepare("SELECT converter, made_at FROM copies WHERE series = ?").get(series) as { converter: number; made_at: string } | undefined;
  if (old && !db.prepare("SELECT 1 FROM copy_events WHERE series = ? LIMIT 1").get(series)) {
    db.prepare("INSERT INTO copy_events (series, at, what, by, note) VALUES (?,?,?,?,?)").run(series, old.made_at ?? "", "recorded", `converter ${old.converter}`, "the copy's date as its record held it");
  }
}

/** Something done to a copy that keeps its row (Check's header file written again): an event (finding 10). */
export function recordCopyEvent(db: DatabaseSync, series: string, what: "checked" | "kept" | "failed" | "accepted", by: string, facts: { group?: string; headers?: string; imageCheck?: unknown } = {}, note?: string): void {
  ensureEvents(db);
  recordOldRow(db, series);
  db.prepare("INSERT INTO copy_events (series, at, what, by, group_sha256, headers_sha256, image_check, note) VALUES (?,?,?,?,?,?,?,?)")
    .run(series, localStamp(), what, by, facts.group ?? null, facts.headers ?? null, facts.imageCheck !== undefined ? JSON.stringify(facts.imageCheck) : null, note ?? null);
}

/** A COPY OF AN EARLIER CONVERTER TAKEN AS IT IS (copies.ts sameUnderNow): the current converter written into its row AND
 *  the converter that wrote it (`made_by`, the column made on first use), the copy itself untouched, and the event
 *  "accepted" saying both, with the reason the current converter's check gave (`why`: copies.ts sameUnderNowWhy). Its own
 *  event, not "kept": that one means a copy not made again because work lies on it (the critic of converter 3, finding 5).
 *  BOTH NUMBERS (the versioning critic of 2026-12-13, findings 1 and 2): with only the first, the row and the copy's own
 *  label differed, and at the next move of the converter the copy was made again as "not the one recorded"; and the note
 *  gave converter 4's reason whatever the converter. Called inside the caller's step. */
export function acceptCopy(db: DatabaseSync, series: string, from: number, converter: number, why: string): void {
  if (!(db.prepare("PRAGMA table_info(copies)").all() as { name: string }[]).some((c) => c.name === "made_by")) db.exec("ALTER TABLE copies ADD COLUMN made_by INTEGER");
  const before = db.prepare("SELECT made_by FROM copies WHERE series = ? AND converter = ?").get(series, from) as { made_by: number | null } | undefined;
  if (!before) return;
  const madeBy = before.made_by ?? from;
  db.prepare("UPDATE copies SET converter = ?, made_by = ? WHERE series = ? AND converter = ?").run(converter, madeBy, series, from);
  recordCopyEvent(db, series, "accepted", `converter ${converter}`, {}, `taken as it is: made by converter ${madeBy}${madeBy !== from ? `, taken before as converter ${from}'s` : ""}; converter ${converter} makes it the same: ${why}`);
}

/** Was the series' old copy last kept by this converter, because a new one would split it and work lies on it (convert.ts
 *  `SplitKept`)? Then it is not made again until the person decides, or the work is gone, or the converter moves. */
export function keptByThisConverter(db: DatabaseSync, series: string, converter: number): boolean {
  const last = copyEventsOf(db, series).at(-1);
  return last?.what === "kept" && last.by === `converter ${converter}`;
}

/** The events of a series' copy, oldest first (none: the table not made yet). */
export function copyEventsOf(db: DatabaseSync, series: string): { at: string; what: string; by: string; group_sha256: string | null; headers_sha256: string | null; image_check: string | null; note: string | null }[] {
  if (!hasTable(db, "copy_events")) return [];
  return db.prepare("SELECT at, what, by, group_sha256, headers_sha256, image_check, note FROM copy_events WHERE series = ? ORDER BY julianday(at), id").all(series) as ReturnType<typeof copyEventsOf>;
}

/**
 * THE BACKFILL (Check, the move, and a way in for a series with no row yet; ONE-COPY-STAGE-1.md section 4): every series
 * with no `series_source` row gets one from what the record holds, read together, first match wins:
 *   - `made_from` (kind not "note") → made from that series, and with what (a segmentation made by Albula's tools, a crop);
 *   - the files' place: `OpenNeuro/<dataset>/` → downloaded from OpenNeuro; `SlicerAlbula-Volumes/` → converted from a
 *     volume file; `imported-archives/<name>/` → taken in from that disc or folder; `IDCLocal/` → downloaded from IDC;
 *   - the attributes `collection` and `license` set by IDC's download (source `idc` or `fetch`) → downloaded from IDC (a
 *     `collection` a person set says nothing of where the files came from: the critic of piece 6, finding 1);
 *   - else not known: Albula's own storage folder (`dicom/<hash>/`) never says where files came from.
 * Dated by when its images came in (`images.added`, the earliest), not by the backfill. Called inside the caller's step.
 * Not read (said in ONE-COPY-STAGE-1.md section 7): `downloads` and `transfers`, and whether the files were written by
 * Albula (the header file holds it; every copy has one only after the remake).
 */
export function backfillSources(db: DatabaseSync, movedFromVersion1: boolean): Record<string, number> {
  const known = hasTable(db, "series_source") ? new Set((db.prepare("SELECT DISTINCT series FROM series_source").all() as { series: string }[]).map((r) => r.series)) : new Set<string>();
  const counts: Record<string, number> = {};
  for (const { uid } of db.prepare("SELECT uid FROM series").all() as { uid: string }[]) {
    if (known.has(uid)) continue;
    const how = backfillSeries(db, uid, movedFromVersion1);
    counts[how] = (counts[how] ?? 0) + 1;
  }
  return counts;
}

/** One series' first way in, from what the record holds (above); returns its "how". */
export function backfillSeries(db: DatabaseSync, s: string, movedFromVersion1: boolean): string {
  const f = (db.prepare("SELECT file FROM images WHERE series = ? LIMIT 1").get(s) as { file: string } | undefined)?.file ?? "";
  const added = (db.prepare("SELECT added FROM images WHERE series = ? ORDER BY julianday(added) LIMIT 1").get(s) as { added: string } | undefined)?.added;
  const idc = Object.fromEntries((db.prepare("SELECT key, value FROM attributes WHERE series = ? AND key IN ('collection', 'license') AND source IN ('idc', 'fetch')").all(s) as { key: string; value: string }[]).map((r) => [r.key, r.value]));
  const p = db.prepare("SELECT parent, label, kind FROM made_from WHERE child = ? AND kind <> 'note' LIMIT 1").get(s) as { parent: string; label: string; kind: string } | undefined;
  const also = movedFromVersion1 ? " (the database was moved from version 1)" : "";
  let src: SeriesSource;
  let m: RegExpExecArray | null;
  if (p) src = { how: "made from another series", from: `${p.parent} (${p.kind}: ${p.label})` };
  else if ((m = /^OpenNeuro\/([^/]+)\//.exec(f))) src = { how: "downloaded from OpenNeuro", from: m[1] };
  else if (/^SlicerAlbula-Volumes\//.test(f)) src = { how: "converted from a volume file" };
  else if ((m = /^imported-archives\/([^/]+)\//.exec(f))) src = { how: "taken in from a disc or folder", from: m[1] };
  else if (/^IDCLocal\//.test(f) || idc.collection) src = { how: "downloaded from IDC", ...(idc.collection ? { from: `${idc.collection}${idc.license ? `, ${idc.license}` : ""}` } : {}) };
  else src = { how: "not known", unknown: `its files are in Albula's own storage folder, which does not say where they came from${also}` };
  if (src.how !== "not known" && also) src.unknown = `the way it first came in${also}`;
  recordSource(db, s, src, added ?? localStamp());
  return src.how;
}
