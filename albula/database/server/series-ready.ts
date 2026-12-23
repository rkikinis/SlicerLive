// WHAT A BACKGROUND JOB ASKS THE DATABASE (AI-AT-IMPORT-PLAN.md in version 2's folder, services 1 and 2; its critic,
// findings 1, 4, 7, 9 and 19; the critic of step 2, qa/2026-12-16-import-step-2-critic.md, findings 1, 2, 5, 6, 8, 13):
// which series were made ready since a look, with the facts a job decides by, read from the database's own record and
// working copies, so no other module reads them by name; and what was made from a series, with what jobs remembered about it.
//
// "MADE READY" IS ITS WORKING COPY, FIRST MADE: every way a series enters a database (taken in, dropped, a volume file,
// BIDS, a transfer, a download) ends in its working copy's row, written by one writer (provenance.ts writeCopyRow), with an
// event. A series is new when its copy as it now stands was first made after the look asked of: after the last time its
// copy was removed, its earliest "made", "remade" or "recorded" event (a copy made before the events kept its own date as
// "recorded"). A copy made again by a later converter keeps the date it was first made, so a converter change does not send
// series that already had a copy to a job (Ron, 2026-12-16: older studies only by the button). A series whose FIRST copy is
// made late is new then, however old its study: a series the converter refused, made by a later converter; a version 1
// copy not taken at the move, made at its first opening; files found again by Check (none of these had happened in the six
// databases on 2026-12-16; the critic of step 2, finding 8).
//
// SINCE A LOOK, BY THE RECORD'S OWN COUNT, NOT BY A CLOCK (finding 5): every copy's event has a number, given in the order
// the writers' steps were written (each step holds the record to itself from its start to its end), so "since the look
// that saw events up to number N" misses nothing another Albula writing the same record commits meanwhile, whatever the
// clocks say. The answer's `next` ("event N") is the look to ask from next time. A first look may ask from a time (a
// copy's first event at or after it; a copy row with no event: its own date). In a look from a count, a copy whose first
// event is "recorded" (a copy older than the events, or a database brought in from version 1) is not new.
//
// A COPY NOT READ AT THE LOOK IS SAID, NOT LEFT OUT (finding 1): a series whose working copy cannot be read just then (being
// made again, a disk away for a moment) comes back with `unreadable` and no volumes, and with the number of its first event
// (`readyEvent`): an asker that leaves it waiting asks its next look from just before that number (or keeps its own
// list), and the series comes again, new.
//
// THE STUDY TOGETHER: a job may decide a study's series together (the import job's rule, ai-segmentations/server/choose.ts
// `chooseInStudy`), so each study with a new series comes back with every series of it the job asked about that has a
// working copy, each marked new or not.
//
// WHAT HOLDS THE DATABASE: the database module's jobs running in it (scans being added, working copies made, a transfer, a
// check, a save the person asked for), each in words (busy.ts databaseJobsIn); short holds are not among them (finding 6).
//
// Read only: the record is opened read only and the working copies' descriptions read; nothing is written.

import type { DatabaseSync } from "node:sqlite";
import { hasTable, openRecord, realFolder } from "./record.ts";
import { copyPath } from "./copies.ts";
import { HEADERS_FILE, readHeaderFile } from "./header-file.ts";
import { HEAD_TAGS, type HeadTag, headValue, readDicomHead } from "./dicom-head.ts";
import { databaseJobsIn } from "./busy.ts";
import { labelCopyVolume } from "./label-copy.ts";
import { outcomesOf } from "./job-records.ts";
import { copyVolumes, volumeImagesDigest } from "./scan-slices.ts";
import { momentOf } from "../../core/local-time.ts";
import type { MadeFromSeries, ReadyVolume, SeriesReady, SeriesReadyAnswer } from "./declaration.ts";
import type { DrawnOn } from "./save-segmentation.ts";

/** When the series' working copy, as it now stands, was first made (above): its first event's time, number and kind; a
 *  copy row with no event: its own date. */
export function readyOf(db: DatabaseSync, series: string, madeAt: string): { at: string; event?: number; what?: string } {
  if (!hasTable(db, "copy_events")) return { at: madeAt };
  const events = db.prepare("SELECT id, at, what FROM copy_events WHERE series = ? ORDER BY id").all(series) as { id: number; at: string; what: string }[];
  let from = 0;
  events.forEach((e, i) => { if (e.what === "removed") from = i + 1; });
  let best: { id: number; at: string; what: string } | undefined, bestMs = Infinity;
  for (const e of events.slice(from)) {
    if (e.what !== "made" && e.what !== "remade" && e.what !== "recorded") continue;
    const ms = momentOf(e.at);
    if (Number.isFinite(ms) && ms < bestMs) { best = e; bestMs = ms; }
  }
  return best ? { at: best.at, event: best.id, what: best.what } : { at: madeAt };
}

/** A look asked from: the record's count ("event N", a former answer's `next`) or a time. */
type Since = { event: number } | { ms: number };
function sinceOf(s: string): Since | undefined {
  const m = /^event (\d+)$/.exec(s.trim());
  if (m) return { event: Number(m[1]) };
  const ms = momentOf(s);
  return Number.isFinite(ms) ? { ms } : undefined;
}

/** A plain value as text: a value of several parts joined with "\\" as DICOM writes them; a sequence (items that are
 *  objects) or an object left out. */
const plain = (x: unknown) => typeof x === "string" || typeof x === "number" || typeof x === "boolean";
const text = (v: unknown): string | undefined =>
  v === undefined || v === null || v === "" ? undefined : Array.isArray(v) ? (v.length && v.every(plain) ? v.map(String).join("\\") : undefined) : plain(v) ? String(v) : undefined;

async function readJson(path: string): Promise<Record<string, unknown> | undefined> {
  try { return JSON.parse(await Deno.readTextFile(path)); } catch { return undefined; }
}

/** The volumes of a series' working copy, as the copy describes them: each one's label, its kind and timing, its size and
 *  grid, and the attributes its files share (plain values; a sequence is left out). Nothing when a volume's description
 *  cannot be read, or does not give its size and grid (the copy is then said not read, finding 1). */
async function volumesOf(copy: string, group: Record<string, unknown>): Promise<ReadyVolume[] | undefined> {
  const albula = (group.attributes as Record<string, Record<string, unknown>> | undefined)?.albula;
  const frames = ((albula?.frames ?? ["0"]) as unknown[]).map(String);
  const labels = (albula?.labels ?? []) as unknown[];
  const out: ReadyVolume[] = [];
  for (const [n, f] of frames.entries()) {
    const ext = ((await readJson(`${copy}/${f}/zarr.json`))?.attributes as Record<string, Record<string, Record<string, Record<string, unknown>>>> | undefined)?.duckn?.extensions;
    const vol = ext?.albula?.volume as { dims?: number[]; ijkToRAS?: number[] } | undefined;
    if (!Array.isArray(vol?.dims) || vol!.dims.length !== 3 || !Array.isArray(vol?.ijkToRAS) || vol!.ijkToRAS.length !== 16) return undefined;
    const timing = (ext?.albula?.frame as { timing?: Record<string, unknown> } | undefined)?.timing;
    const tags: Record<string, string> = {};
    for (const [k, v] of Object.entries((ext?.dicom?.tags ?? {}) as Record<string, unknown>)) {
      const t = text(v);
      if (t !== undefined) tags[k] = t;
    }
    const kind = timing?.kind;
    out.push({
      label: String(labels[n] ?? ""),
      dims: vol!.dims as [number, number, number],
      ijkToRAS: vol!.ijkToRAS!,
      ...(kind === "acquisition" || kind === "localizer" || kind === "frame" ? { kind } : {}),
      ...(timing ? { timing: {
        ...(typeof timing.bpm === "number" ? { bpm: timing.bpm } : {}),
        ...(typeof timing.delayMs === "number" ? { delayMs: timing.delayMs } : {}),
        ...(typeof timing.timeSec === "number" ? { timeSec: timing.timeSec } : {}),
      } } : {}),
      tags,
    });
  }
  return out;
}

/** The values asked of the series' first file whose image the copy holds, from the copy's header file (the files need not
 *  be kept). Only names the database's header reader knows (dicom-head.ts HEAD_TAGS). */
async function firstFile(copy: string, group: Record<string, unknown>, keywords: readonly string[]): Promise<Record<string, string>> {
  const known = keywords.filter((k): k is HeadTag => k in HEAD_TAGS);
  if (!known.length) return {};
  const albula = (group.attributes as Record<string, Record<string, unknown>> | undefined)?.albula;
  const notHeld = new Set(((albula?.notHeld ?? []) as { sopInstanceUID?: string }[]).map((x) => x.sopInstanceUID ?? ""));
  try {
    const { index, part } = readHeaderFile(await Deno.readFile(`${copy}/${HEADERS_FILE}`));
    const e = index.files.find((x) => x.kept && x.sop && !notHeld.has(x.sop)) ?? index.files.find((x) => x.kept);
    if (!e?.kept) return {};
    const b = part(e.kept);
    const head = readDicomHead(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    const out: Record<string, string> = {};
    for (const k of known) {
      const v = headValue(head, k);
      if (v !== undefined) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * THE SERIES MADE READY SINCE A LOOK (service 1), in the database in `folder`: each study holding a series whose working
 * copy was first made after the look asked of (`since`: a former answer's `next`, "event N", or, for a first look, a time),
 * with every series of that study (of the modality asked, if one is) that has a working copy, each with its facts and
 * whether it is new; `next`, the look to ask from next time; `jobs`, the database module's jobs running in it now, in
 * words. A series may come twice (an event committed while this look read); the asker decides it once.
 */
export async function seriesReadySince(folder: string, since: string, opts: { modality?: string; keywords?: string[] } = {}): Promise<SeriesReadyAnswer> {
  let root: string;
  try { root = realFolder(folder); } catch { return { ok: false, why: "That database was not found." }; }
  const from = sinceOf(since);
  if (!from) return { ok: false, why: "That is not a time, nor a look's “event” number." };
  const jobs = databaseJobsIn(root);
  let db: DatabaseSync;
  try { db = openRecord(root); } catch (e) { return { ok: false, why: (e as Error).message }; }
  type Row = { uid: string; study: string; description: string | null; modality: string | null; frame: string | null; made_at: string };
  const byStudy = new Map<string, (Row & { ready: ReturnType<typeof readyOf>; isNew: boolean })[]>();
  const parents = new Map<string, SeriesReady["madeFrom"]>();
  let next = 0;
  try {
    // The count first: whatever is committed after it has a higher number, and comes at the next look (finding 5).
    next = hasTable(db, "copy_events") ? Number((db.prepare("SELECT MAX(id) AS n FROM copy_events").get() as { n: number | null }).n ?? 0) : 0;
    const rows = db.prepare(`SELECT s.uid, s.study, s.description, s.modality, s.frame_of_reference AS frame, c.made_at FROM series s
      JOIN copies c ON c.series = s.uid ${opts.modality ? "WHERE upper(s.modality) = upper(?)" : ""} ORDER BY s.study, s.number, s.uid`)
      .all(...(opts.modality ? [opts.modality] : [])) as Row[];
    for (const r of rows) {
      const ready = readyOf(db, r.uid, r.made_at);
      const isNew = "event" in from
        ? ready.event !== undefined && ready.event > from.event && ready.what !== "recorded"
        : momentOf(ready.at) >= from.ms;
      const list = byStudy.get(r.study) ?? [];
      byStudy.set(r.study, list);
      list.push({ ...r, ready, isNew });
    }
    for (const [study, list] of byStudy) if (!list.some((r) => r.isNew)) byStudy.delete(study);
    const parentsOf = db.prepare("SELECT parent, kind, label FROM made_from WHERE child = ? AND parent IS NOT NULL AND kind <> 'note' ORDER BY id");
    for (const list of byStudy.values()) for (const r of list) parents.set(r.uid, parentsOf.all(r.uid) as SeriesReady["madeFrom"]);
  } finally {
    db.close();
  }
  const studies: { study: string; series: SeriesReady[] }[] = [];
  for (const [study, list] of byStudy) {
    const series: SeriesReady[] = [];
    for (const r of list) {
      const copy = `${root}/${copyPath(r.uid)}`;
      const group = await readJson(`${copy}/zarr.json`);
      const volumes = group ? await volumesOf(copy, group) : undefined;
      series.push({
        uid: r.uid, study, modality: r.modality ?? "", ...(r.description ? { description: r.description } : {}),
        ...(r.frame ? { frameOfReference: r.frame } : {}), readyAt: r.ready.at, ...(r.ready.event !== undefined ? { readyEvent: r.ready.event } : {}),
        isNew: r.isNew, madeFrom: parents.get(r.uid) ?? [],
        volumes: volumes ?? [], firstFile: group && volumes ? await firstFile(copy, group, opts.keywords ?? []) : {},
        ...(volumes ? {} : { unreadable: "its working copy could not be read just now (being made again, or its disk away for a moment)" }),
      });
    }
    studies.push({ study, series });
  }
  return { ok: true, next: `event ${next}`, jobs, studies };
}

/**
 * WHAT WAS MADE FROM A SERIES (service 2), in the database in `folder`: each series recorded as made from it (kind, label,
 * modality, name), with the `run` attribute a save wrote beside a segmentation (what made it, as JSON) and, for a
 * segmentation, the volume of the series it lies on, or why that is not known; what the series was itself made from; and
 * the outcomes jobs remembered for it, each with whether it is still of the volume of its number.
 *
 * THE VOLUME (finding 2), first found way first: the segmentation's valid working copy (`reader`: the reader of DICOM
 * segmentations now, which a valid copy was made by); on a series of one volume, that volume; else the images its file
 * names as drawn on (`drawnOn`), against each volume's images. A segmentation whose copy is out of date (a new reader, a
 * copy not made yet after a save or a transfer) still gets its volume.
 */
export async function madeFromSeries(folder: string, series: string, reader: string, drawnOn?: DrawnOn): Promise<MadeFromSeries | { ok: false; why: string }> {
  let root: string;
  try { root = realFolder(folder); } catch { return { ok: false, why: "That database was not found." }; }
  if (!/^[0-9][0-9.]{0,63}$/.test(series)) return { ok: false, why: "That is not a series." };
  const vols = await copyVolumes(root, series);
  const digests = await Promise.all(vols.map(volumeImagesDigest));
  let db: DatabaseSync;
  try { db = openRecord(root); } catch (e) { return { ok: false, why: (e as Error).message }; }
  let rows: { uid: string; kind: string; label: string; modality: string | null; description: string | null; run: string | null }[];
  let outcomes: MadeFromSeries["outcomes"];
  let parents: MadeFromSeries["parents"];
  const files = new Map<string, string[]>();
  try {
    if (!db.prepare("SELECT 1 FROM series WHERE uid = ?").get(series)) return { ok: false, why: "There is no such series in this database." };
    rows = db.prepare(`SELECT m.child AS uid, m.kind, m.label, se.modality, se.description,
      (SELECT a.value FROM attributes a WHERE a.series = m.child AND a.key = 'run') AS run
      FROM made_from m JOIN series se ON se.uid = m.child WHERE m.parent = ? AND m.kind <> 'note' ORDER BY m.id`).all(series) as typeof rows;
    const fileOf = db.prepare("SELECT file FROM images WHERE series = ? ORDER BY file");
    for (const r of rows) if ((r.modality ?? "").toUpperCase() === "SEG") files.set(r.uid, (fileOf.all(r.uid) as { file: string }[]).map((f) => f.file));
    outcomes = outcomesOf(db, series, digests);
    parents = db.prepare("SELECT parent, kind, label FROM made_from WHERE child = ? AND parent IS NOT NULL AND kind <> 'note' ORDER BY id").all(series) as MadeFromSeries["parents"];
  } finally {
    db.close();
  }
  const made: MadeFromSeries["made"] = [];
  for (const r of rows) {
    let volume: number | undefined, volumeWhy: string | undefined;
    if ((r.modality ?? "").toUpperCase() === "SEG") {
      const f = files.get(r.uid) ?? [];
      // The catalog's names, as the copy's check compares them (not full paths: the copy would look out of date).
      const place = f.length ? await labelCopyVolume(root, r.uid, f, reader).catch(() => undefined) : undefined;
      if (place?.scanSeries === series && place.scanVolume !== undefined) volume = place.scanVolume;
      else if (!vols.length) volumeWhy = "this series has no working copy that can be read";
      else if (vols.length === 1) volume = 0;
      else if (!f.length) volumeWhy = "its file is not listed";
      else if (!drawnOn) volumeWhy = "its file was not read";
      else {
        try {
          const refs = new Set((await drawnOn(f[0].startsWith("/") ? f[0] : `${root}/${f[0]}`)).instances);
          const hits = vols.map((v) => (v.uids ?? []).filter((u) => refs.has(u)).length);
          const best = Math.max(...hits);
          if (best > 0 && hits.filter((h) => h === best).length === 1) volume = hits.indexOf(best);
          else volumeWhy = best > 0 ? "its file names images of more than one volume" : "its file names no image of this series' volumes";
        } catch {
          volumeWhy = "its file could not be read";
        }
      }
    }
    made.push({
      uid: r.uid, kind: r.kind, label: r.label, modality: r.modality ?? "", ...(r.description ? { description: r.description } : {}),
      ...(r.run ? { run: r.run } : {}), ...(volume !== undefined ? { volume } : {}), ...(volumeWhy ? { volumeWhy } : {}),
    });
  }
  return { ok: true, parents, made, outcomes };
}
