// THE MAINTENANCE FUNCTION: check this database, and fix what can be fixed (step 2, STEP-2.md item 4; Ron, 2026-11-12:
// "Perhaps we should have a rarely used DB maintenance function that looks for problems and fixes them"). The move from
// version 1 is its first run (move.ts, then this).
//
// It checks:
//   - the record file is not damaged (SQLite's own check of its file);
//   - every file the catalog names is on disk, and every DICOM file on disk is in the catalog;
//   - every grayscale scan has a working copy whose recipe holds;
//   - every "made from" record and series attribute points at a series this database holds;
//   - the daily copies of the record file are there (backup.ts).
// What it fixes by itself: derived pieces only. A missing or stale working copy is made again (convert.ts), and a
// series the converter finds is not a scan is recorded as such, with the reader's reason, so it is not tried again
// until the converter changes. What it reports, for the person to decide: anything that touches originals (a file the
// catalog names that is gone; a record pointing at a series this database does not hold), in plain words, with what
// would be done. Nothing original is changed or removed here.
//
// A DICOM file on disk that the catalog does not name is added from its own header, where it lies (import.ts); one whose
// image the catalog already names under another file is a second copy, reported.
//
// Its report is kept in the record file (table `reports`).

import { whyNotWritable } from "./not-writable.ts";
import type { DatabaseSync } from "node:sqlite";
import { hasTable, inOneStep, openRecord, realFolder } from "./record.ts";
import { addsAfter, canWriteFolder, CONVERTER, COPIES_TO_COMPARE, COPY_FOLDER, copyPath, copyState, setAsideNote, workOn } from "./copies.ts";
import { segmentationsByScan } from "./label-copies.ts";
import { LABELS_FOLDER } from "./label-copy.ts";
import { labelCopiesNeeded, labelCopiesRunning, labelCopiesSoon, labelCopyReader } from "./label-copies.ts";
import { copyVolumes, readCopySlabs } from "../../core/zarr-copy.ts";

/** Why a copy's header file is not the one its group record names, or nothing (also nothing for a copy whose group
 *  record names no header file: one made before stage 1, or not from DICOM files in a database). Stage 1, piece 2. */
async function headerDamage(root: string, series: string): Promise<string | undefined> {
  const copy = `${root}/${copyPath(series)}`;
  try {
    const group = JSON.parse(await Deno.readTextFile(`${copy}/zarr.json`))?.attributes?.albula;
    const rec = group?.headers as HeadersRecord | { absent: string } | undefined;
    // A copy of the layout made before stage 1 (0.5) has no header file; one of a later layout must name it or say it is
    // absent (critic of piece 2, finding 4).
    if (!rec) return group?.version === "0.5" ? undefined : "its group record names no header file";
    if ("absent" in rec) return undefined;
    const damage = await headerFileDamage(copy, rec);
    if (damage) return damage;
    // An incomplete header file is said at every Check, never passed (critic of piece 2, finding 1).
    if (!rec.complete) return `its header file is not complete (${rec.notKept ?? "some"} of ${rec.files} files' headers not kept)`;
    return undefined;
  } catch (e) {
    return `its group record cannot be read (${(e as Error).message})`;
  }
}

/** A copy whose image check did not run for a cause that may pass, tried fewer than three times: its answer's words and
 *  tries (critic of stage 1 as a whole, finding 5). Read from the copy's group record. */
async function checkToTryAgain(root: string, series: string): Promise<{ words: string; tries: number } | undefined> {
  try {
    const c = JSON.parse(await Deno.readTextFile(`${root}/${copyPath(series)}/zarr.json`))?.attributes?.albula?.imageCheck;
    if (c?.answer !== "not read" || !c.again) return undefined;
    const tries = Number(c.tries ?? 1);
    return tries < 3 ? { words: String(c.words ?? ""), tries } : undefined;
  } catch {
    return undefined;
  }
}

/** Why a series' working copy is damaged (a piece missing, not unpacking, or not the piece its sha256 names), or nothing.
 *  Reads every volume of the copy slab by slab (core/zarr-copy.ts readCopySlabs, the reader that opening and Save as…
 *  use), keeping nothing. */
async function copyDamage(root: string, series: string): Promise<string | undefined> {
  const copy = new URL(`file://${`${root}/${copyPath(series)}`.split("/").map(encodeURIComponent).join("/")}/`);
  try {
    const frames = await copyVolumes(copy);
    for (let f = 0; f < frames.length; f++) await readCopySlabs(copy, f, async () => {});
    return undefined;
  } catch (e) {
    return (e as Error).message.replace(/\.$/, "");
  }
}
import { conversionsUnderWay, conversionUnderWay, convertSeries, inWords, NOT_IMAGES, NotAScan, rewriteHeaders, SplitKept } from "./convert.ts";
import { headerFileDamage, type HeadersRecord } from "./header-file.ts";
import { acceptCopy, backfillSources, copyFacts, keptByThisConverter, recordCopyEvent, removeSources, writeCopyRow } from "./provenance.ts";
import { BACKUP_FOLDER, backupState } from "./backup.ts";
import { catalogSeries, head } from "./import.ts";
import { localStamp } from "../../core/local-time.ts";

export interface Problem {
  /** What was found, in plain words. */
  what: string;
  count: number;
  /** Up to ten examples (series identifiers or file names). */
  examples: string[];
  /** "fixed": a derived piece, made again here. "for you to decide": it touches originals. "to fix": found, not fixed
   *  by this version (said why in `what`). "failed": a fix was tried and did not work (the reason in `examples`). */
  action: "fixed" | "for you to decide" | "to fix" | "failed";
  /** For one the person decides, what Albula can do on their word (Manage databases, step 3b): the catalog's rows of the
   *  missing files removed; the stray records removed; a daily copy of the record file put back. None: by hand. */
  remedy?: "missing files" | "stray records" | "put back a daily copy";
}

export interface CheckReport {
  database: string;
  /** The converter version the copies were judged by (background.ts checks again when it changes). */
  converter: number;
  at: string;
  ms: number;
  /** True when nothing is left for the person or for a later fix. */
  ok: boolean;
  problems: Problem[];
  /** How many of each were looked at. */
  looked: { files: number; series: number; copies: number; records: number };
  /** The working copies made in this run, and how long they took. */
  made: { series: string; ms: number }[];
}

const isDicom = async (path: string): Promise<boolean> => {
  let f: Deno.FsFile | undefined;
  try {
    f = await Deno.open(path);
    const b = new Uint8Array(132);
    let n = 0;
    while (n < 132) {
      const r = await f.read(b.subarray(n));
      if (r === null) break;
      n += r;
    }
    return n === 132 && b[128] === 0x44 && b[129] === 0x49 && b[130] === 0x43 && b[131] === 0x4d; // "DICM"
  } catch {
    return false;
  } finally {
    f?.close();
  }
};

async function walk(dir: string, out: string[], rel: string) {
  for await (const e of Deno.readDir(dir)) {
    if (e.name.startsWith(".")) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory) await walk(`${dir}/${e.name}`, out, r);
    else if (e.isFile) out.push(r);
  }
}

const problem = (what: string, items: string[], action: Problem["action"], remedy?: Problem["remedy"]): Problem =>
  ({ what, count: items.length, examples: items.slice(0, 10), action, ...(remedy ? { remedy } : {}) });

/**
 * Checks the database in `folder`. With `fix`, makes missing and stale working copies again (and records the series
 * the converter finds are not scans). `progress` is told what is being done, for a long run.
 */
/** `opts.pieces`: false skips reading every piece of every working copy against its checksum (on by default; a test of
 *  something else may skip it). */
export async function checkDatabase(folder: string, opts: { fix?: boolean; progress?: (line: string) => void; pieces?: boolean; stopped?: () => boolean } = {}): Promise<CheckReport> {
  const t0 = performance.now();
  const root = realFolder(folder);
  // A FOLDER THAT CANNOT BE WRITTEN (a disc, a stick or a shared folder that may only be read): checked and reported, nothing
  // fixed or tried, and the report not kept (critic of stage 1 as a whole, finding 4: every copy was read and tried, then the
  // report could not be written; second round, finding 7: refusing outright lost the check of such a database).
  // OR ONE ALBULA'S SERVER WAS NOT ALLOWED TO WRITE (a comma in its path it could not name: not-writable.ts), said with that
  // reason (the critic of 2026-12-13, comma and SEG reader, finding 4).
  const notAllowed = whyNotWritable(root);
  const writable = !notAllowed && await canWriteFolder(root);
  if (!writable) opts = { ...opts, fix: false };
  const at = localStamp();
  const say = opts.progress ?? (() => {});
  const problems: Problem[] = [];
  const made: { series: string; ms: number }[] = [];
  let db: DatabaseSync = openRecord(root);
  const name = (db.prepare("SELECT value FROM meta WHERE key = 'name'").get() as { value: string } | undefined)?.value ?? root.split("/").pop()!;
  if (notAllowed) problems.push(problem(`Albula may not write in this database's folder: ${notAllowed}. Check reports what it finds and fixes nothing; nothing can be added to it until then.`, [], "failed"));
  else if (!writable) problems.push(problem("This database's folder cannot be written (a disc, a stick or a shared folder that may only be read): Check reports what it finds and fixes nothing.", [], "failed"));

  // 1. The record file itself.
  const integrity = (db.prepare("PRAGMA integrity_check").all() as { integrity_check: string }[]).map((r) => r.integrity_check);
  if (integrity.join() !== "ok") problems.push(problem("The record file is damaged (SQLite's own check). A daily copy of it can be put back.", integrity, "for you to decide", "put back a daily copy"));

  // 2. Files: every one the catalog names is on disk; every DICOM file on disk is in the catalog.
  say("checking the files");
  const catalogFiles = (db.prepare("SELECT file FROM images").all() as { file: string }[]).map((r) => r.file);
  const named = new Set(catalogFiles);
  const missing: string[] = [];
  for (const f of catalogFiles) if (!(await Deno.stat(f.startsWith("/") ? f : `${root}/${f}`).then(() => true, () => false))) missing.push(f);
  if (missing.length) problems.push(problem("Files the catalog names are not on disk. Their series cannot be opened in full. Removing them from the catalog needs your word.", missing, "for you to decide", "missing files"));
  // Every folder of the database is looked in, except the working copies (the scans' and the segmentations') and the
  // daily copies (not DICOM), so a folder whose files the catalog no longer names at all is still seen.
  const tops: string[] = [];
  for await (const e of Deno.readDir(root)) if (e.isDirectory && !e.name.startsWith(".") && e.name !== COPY_FOLDER && e.name !== COPIES_TO_COMPARE && e.name !== LABELS_FOLDER && e.name !== BACKUP_FOLDER) tops.push(e.name);
  const onDisk: string[] = [];
  for (const t of tops.sort()) await walk(`${root}/${t}`, onDisk, t);
  // Files of a series the person deleted (listed as removed: the Trash refused them, or a delete is under way) are not
  // added back (critic 2026-11-12, build, finding 4); they are reported for the person.
  const deleted = new Set((db.prepare("SELECT path FROM removed").all() as { path: string }[]).map((r) => r.path));
  const unnamed: string[] = [], ofDeleted: string[] = [];
  for (const f of onDisk) {
    if (named.has(f) || !(await isDicom(`${root}/${f}`))) continue;
    if (deleted.has(f)) ofDeleted.push(f);
    else unnamed.push(f);
  }
  if (ofDeleted.length) problems.push(problem("Files of a deleted series are still in the database folder (the Trash refused them). Removing them needs your word.", ofDeleted, "for you to decide"));
  if (unnamed.length && opts.fix) {
    // Catalog rows are rebuilt from the files' own headers (derived), where the files lie; a file whose image the
    // catalog already names under another file is a second copy, for the person to decide.
    const bySeries = new Map<string, { path: string; sop: string; study: string; series: string; h: Map<string, string> }[]>();
    const seconds: string[] = [], unread: string[] = [];
    const known = db.prepare("SELECT file FROM images WHERE sop = ?");
    for (const f of unnamed) {
      try {
        const { h } = await head(`${root}/${f}`);
        const sop = h.get("00080018") ?? "", study = h.get("0020000D") ?? "", series = h.get("0020000E") ?? "";
        if (!sop || !study || !series) { unread.push(f); continue; }
        if (known.get(sop)) { seconds.push(f); continue; }
        bySeries.set(series, [...(bySeries.get(series) ?? []), { path: f, sop, study, series, h }]);
      } catch {
        unread.push(f);
      }
    }
    db.close();
    const added: string[] = [];
    for (const list of bySeries.values()) {
      try {
        // Where they lie in the database, unless that is Albula's own storage folder, which says nothing of where they came
        // from (the critic of piece 6, finding 4).
        const place = list[0].path.split("/").slice(0, -1).join("/");
        catalogSeries(root, list[0], list.map((x) => ({ file: x.path, sop: x.sop })), false, /^dicom\//.test(place) ? { how: "found on disk by Check", unknown: "where its files came from (they lie in Albula's own storage folder)" } : { how: "found on disk by Check", from: place });
        added.push(...list.map((x) => x.path));
      } catch {
        unread.push(...list.map((x) => x.path));
      }
    }
    db = openRecord(root);
    if (added.length) problems.push(problem("DICOM files on disk that the catalog did not name: added from their headers.", added, "fixed"));
    if (seconds.length) problems.push(problem("Files holding an image the catalog already names under another file (a second copy). Removing them needs your word.", seconds, "for you to decide"));
    if (unread.length) problems.push(problem("DICOM files on disk that the catalog does not name, and whose headers do not say which series they belong to.", unread, "for you to decide"));
  } else if (unnamed.length) {
    problems.push(problem("DICOM files on disk that the catalog does not name. They are not shown until the maintenance function adds them from their headers.", unnamed, "to fix"));
  }

  // 3. Working copies: every grayscale scan has one whose recipe holds (after the rows added above).
  say("checking the working copies");
  // What an image check stopped part way left in the copies' folder (the critic of the image check, finding 4), when no
  // copy is being made here now.
  // Also a copy stopped part way (`<series>.zarr.part-*`), and an old copy moved aside (`<series>.zarr.old-*`): put back when
  // the program stopped between moving it aside and putting the new one in place, else removed (critic of stage 1 as a
  // whole, finding 6).
  if (opts.fix && !conversionsUnderWay(root)) {
    const dir = `${root}/${COPY_FOLDER}`;
    const entries: string[] = [];
    for await (const e of await Deno.stat(dir).then(() => Deno.readDir(dir), () => [] as Deno.DirEntry[])) entries.push(e.name);
    for (const n of entries) {
      if (n.startsWith(".image-check-") || /\.zarr\.part-[0-9a-f]+$/.test(n)) await Deno.remove(`${dir}/${n}`, { recursive: true }).catch(() => {});
      const old = /^(.+\.zarr)\.old-[0-9a-f]+$/.exec(n);
      if (old) {
        const there = await Deno.stat(`${dir}/${old[1]}/zarr.json`).then(() => true, () => false);
        if (there) await Deno.remove(`${dir}/${n}`, { recursive: true }).catch(() => {});
        else { await Deno.remove(`${dir}/${old[1]}`, { recursive: true }).catch(() => {}); await Deno.rename(`${dir}/${n}`, `${dir}/${old[1]}`).catch(() => {}); }
      }
    }
  }
  const series = db.prepare("SELECT uid, COALESCE(modality, '') AS modality FROM series ORDER BY uid").all() as { uid: string; modality: string }[];
  const notScan = new Map((db.prepare("SELECT series, converter FROM not_copied").all() as { series: string; converter: number | null }[]).map((r) => [r.series, r.converter]));
  const need: { uid: string; why: string; keepIfSplits?: number; addsAfter?: boolean; checkTry?: number; keepAside?: boolean }[] = [];
  /** Copies of an earlier converter the current one would make the same, their rows not yet saying so (copies.ts sameUnderNow). */
  const acceptNow: { uid: string; from: number; why: string }[] = [];
  /** Old copies kept because a new one would split the series and work lies on it (R10; finding 3). */
  const kept: string[] = [];
  /** Valid copies made again only to run their image check (reported apart: second round, finding 9). */
  const retried = new Set<string>();
  let segs: Map<string, Set<string>> | undefined;
  /** Copies whose recipe and pieces hold but whose header file does not: the header file is written again from the
   *  files, not the whole copy (ONE-COPY-STAGE-1.md section 2). */
  const headersNeed: { uid: string; why: string }[] = [];
  let copies = 0;
  let looked = 0;
  for (const s of series) {
    if (NOT_IMAGES.has(s.modality.toUpperCase())) continue;
    // Said as it goes: reading every piece takes about a minute for 15 GB of copies (measured 2026-11-15).
    if (++looked % 10 === 0) say(`checking the working copies, piece by piece: ${looked} of ${series.length} series`);
    if (notScan.has(s.uid) && notScan.get(s.uid) === CONVERTER) continue;
    const st = await copyState(db, root, s.uid);
    // EVERY PIECE AGAINST ITS CHECKSUM (Ron, 2026-11-15: "A, add it to Check"): a copy whose recipe holds is still read
    // whole, each piece unpacked and compared with the sha256 its record names; a damaged one is made again below.
    const damage = st.valid && opts.pieces !== false ? await copyDamage(root, s.uid) : undefined;
    const hdamage = st.valid && !damage ? await headerDamage(root, s.uid) : undefined;
    if (hdamage) headersNeed.push({ uid: s.uid, why: hdamage });
    // AN IMAGE CHECK THAT DID NOT RUN for a cause that may pass: the copy made again to run it, three tries in all (finding 5).
    const retry = st.valid && !damage ? await checkToTryAgain(root, s.uid) : undefined;
    // THE GUARD (R10): work on a series whose copy there is remade, whatever the reason: the new copy only if it keeps the
    // number of volumes (second round, finding 1); one already kept by this converter, its files unchanged, not tried again.
    const work = !st.valid && st.present ? workOn(db, s.uid, segs ??= await segmentationsByScan(root)) : [];
    if (work.length && !st.valid && st.older && keptByThisConverter(db, s.uid, CONVERTER)) { kept.push(`${s.uid}: kept as it was; there is work on it (${work.join("; ")})`); copies++; continue; }
    if (st.valid && !damage && retry) { need.push({ uid: s.uid, why: `its image check did not run (${retry.words}); made again to run it`, checkTry: retry.tries + 1 }); retried.add(s.uid); }
    else if (st.valid && !damage) { copies++; if (st.accepted !== undefined) acceptNow.push({ uid: s.uid, from: st.accepted, why: st.acceptedWhy ?? "" }); }
    else need.push({ uid: s.uid, why: st.valid ? `its working copy is damaged (${damage})` : st.why, ...(work.length && !st.valid && st.present ? { keepIfSplits: st.present.frames, addsAfter: addsAfter(st.older?.converter) } : {}), ...(!st.valid && st.compare ? { keepAside: true } : {}) });
  }
  // TAKEN AS THEY ARE: the current converter written into each one's row (provenance.ts acceptCopy), so nothing counts it
  // as left to make (the background at a start, the build's count of databases of another converter).
  if (acceptNow.length && opts.fix) {
    db.close();
    const w = openRecord(root, true);
    try {
      inOneStep(w, () => { for (const a of acceptNow) acceptCopy(w, a.uid, a.from, CONVERTER, a.why); });
    } finally {
      w.close();
    }
    db = openRecord(root);
  }
  if (need.length && opts.fix) {
    db.close();
    const w = openRecord(root, true);
    const failed: string[] = [], notScans: string[] = [];
    let stoppedAt = -1;
    try {
      for (const [i, s] of need.entries()) {
        // Stopped by the person (the job's Stop), or Albula quitting (the background's stop; second round, finding 6): the
        // rest at the next start, which finds their copies still stale (finding 8).
        if (opts.stopped?.()) { stoppedAt = i; break; }
        const files = (w.prepare("SELECT file FROM images WHERE series = ?").all(s.uid) as { file: string }[]).map((r) => r.file);
        say(`working copy ${i + 1} of ${need.length}: ${s.uid} (${s.why})`);
        // AN OPENING MAKING THIS COPY NOW (critic 2026-11-14, 3b finding 6: opened first, the copy was made twice): waited
        // for, and its copy kept if it holds.
        const under = conversionUnderWay(root, s.uid);
        if (under) {
          await under.catch(() => {});
          if ((await copyState(w, root, s.uid)).valid) { copies++; continue; }
        }
        try {
          const c = await convertSeries(root, s.uid, files, { keepIfSplits: s.keepIfSplits, addsAfter: s.addsAfter, checkTry: s.checkTry, keepAside: s.keepAside });
          const facts = await copyFacts(root, s.uid, c.imageCheck);
          const aside = s.keepAside ? await setAsideNote(root, s.uid, s.why) : undefined;
          inOneStep(w, () => {
            writeCopyRow(w, { series: s.uid, converter: c.converter, files: c.source.files, bytes: c.source.bytes, newestMs: c.source.newestMs, fingerprint: c.source.fingerprint, frames: c.frames }, `converter ${c.converter}, by Check (${s.why})`, facts, undefined, aside);
            w.prepare("DELETE FROM not_copied WHERE series = ?").run(s.uid);
          });
          made.push({ series: s.uid, ms: c.ms });
          copies++;
        } catch (e) {
          if (e instanceof NotAScan) {
            inOneStep(w, () => w.prepare("INSERT OR REPLACE INTO not_copied (series, why, converter, decided) VALUES (?,?,?,?)")
              .run(s.uid, e.message, CONVERTER, localStamp()));
            notScans.push(s.uid);
          } else if (e instanceof SplitKept) {
            const work = workOn(w, s.uid, segs ?? new Map());
            inOneStep(w, () => recordCopyEvent(w, s.uid, "kept", `converter ${CONVERTER}`, {}, `not made again by Check: ${e.message}, and there is work on it (${work.join("; ")})`));
            kept.push(`${s.uid}: ${e.message}; kept as it was, there is work on it (${work.join("; ")})`);
            copies++;
          } else {
            // Recorded, so the background does not start again for it at every start (second round, finding 8); an opening
            // and Check try it again.
            // (Not when stopped: the converter was ended by the stop, not by the series.)
            if (!opts.stopped?.()) try { inOneStep(w, () => recordCopyEvent(w, s.uid, "failed", `converter ${CONVERTER}`, {}, inWords(e))); } catch { /* said below */ }
            failed.push(`${s.uid}: ${inWords(e)}`);
          }
        }
      }
    } finally {
      w.close();
    }
    const remade = made.filter((m) => !retried.has(m.series)), rechecked = made.filter((m) => retried.has(m.series));
    if (remade.length) problems.push(problem("Series without a valid working copy: made again.", remade.map((m) => m.series), "fixed"));
    if (rechecked.length) problems.push(problem("Working copies made again to run their image check, which had not run (a time limit, a busy computer).", rechecked.map((m) => m.series), "fixed"));
    if (notScans.length) problems.push(problem("Series the converter finds are not scans (no pixel data, or no slice positions): recorded, not tried again until the converter changes.", notScans, "fixed"));
    if (failed.length) problems.push(problem("Working copies that could not be made. Where an earlier one of the same files exists, it is shown meanwhile; an opening or the next Check tries again.", failed, "failed"));
    if (stoppedAt >= 0) problems.push(problem("Stopped before these working copies were made; they are made at the next start.", need.slice(stoppedAt).map((n) => n.uid), "to fix"));
    // Retries that did not run (stopped) are not "without a valid copy".
    db = openRecord(root);
  } else if (need.length) {
    const stale = need.filter((n) => !retried.has(n.uid)), rerun = need.filter((n) => retried.has(n.uid));
    if (stale.length) problems.push(problem("Series without a valid working copy, or not yet tried by the converter.", stale.map((n) => `${n.uid}: ${n.why}`), "to fix"));
    if (rerun.length) problems.push(problem("Working copies whose image check did not run: Check with fixes makes them again to run it.", rerun.map((n) => `${n.uid}: ${n.why}`), "to fix"));
  }
  if (kept.length) problems.push(problem("Series that the new way of making working copies would show as another number of volumes (passes of the table, for instance), with work on them: their earlier working copies are kept and shown as before. What to do with them comes with a later version of Albula.", kept, "for you to decide"));

  // 3a. HEADER FILES WRITTEN AGAIN (stage 1, piece 2): only for a copy whose recipe and pieces hold.
  if (headersNeed.length && opts.fix) {
    const done: string[] = [], failed: string[] = [];
    for (const [i, h] of headersNeed.entries()) {
      say(`header file ${i + 1} of ${headersNeed.length}: ${h.uid} (${h.why})`);
      const files = (db.prepare("SELECT file FROM images WHERE series = ?").all(h.uid) as { file: string }[]).map((r) => r.file);
      try {
        const r = await rewriteHeaders(root, h.uid, files);
        // The copy changed: an event (the critic of piece 6, finding 10).
        const facts = await copyFacts(root, h.uid);
        const w = openRecord(root, true);
        try { inOneStep(w, () => recordCopyEvent(w, h.uid, "checked", "Check", facts, `header file written again (${h.why})${r.complete ? "" : "; not complete"}`)); } finally { w.close(); }
        // Written again but not complete: not fixed (critic of piece 2, finding 1).
        if (r.complete) done.push(h.uid); else failed.push(`${h.uid}: written again, but not every file's header could be kept (the copy's header file lists which and why)`);
      } catch (e) { failed.push(`${h.uid}: ${(e as Error).message}`); }
    }
    if (done.length) problems.push(problem("Working copies whose header file was damaged or missing: written again from the files.", done, "fixed"));
    if (failed.length) problems.push(problem("Header files that could not be written again.", failed, "failed"));
  } else if (headersNeed.length) {
    problems.push(problem("Working copies whose header file is damaged or missing.", headersNeed.map((h) => `${h.uid}: ${h.why}`), "to fix"));
  }

  // 3b. THE SEGMENTATIONS' WORKING COPIES (label-copy.ts; LABELS-COPY-PLAN.md step 3): what is left over in their folder
  // (a copy half written or set aside, a copy or a note of a segmentation this database no longer holds) is removed, as
  // derived things are; a segmentation without a valid copy (none, stale, damaged: with `pieces`, its file's bytes and
  // every piece of the copy are read too) gets one. Skipped when the module was not given the reader (a test of something
  // else). A JOB MAKING COPIES HERE NOW IS WAITED FOR FIRST (the step's critic, finding 9: Check called the copy it was
  // writing a leftover, removed it and counted 83 made for 81 segmentations); what Check says it made is what it asked
  // for itself.
  const reader = labelCopyReader();
  if (reader) {
    const under = labelCopiesRunning(root);
    if (under) { say("waiting for the segmentations' working copies being made"); await under.catch(() => {}); }
    const segs = new Set((db.prepare("SELECT uid FROM series WHERE modality = 'SEG'").all() as { uid: string }[]).map((r) => r.uid));
    const left: string[] = [];
    for await (const e of await Deno.stat(`${root}/${LABELS_FOLDER}`).then(() => Deno.readDir(`${root}/${LABELS_FOLDER}`), () => [] as Deno.DirEntry[])) {
      const owner = /^(.+?)(\.zarr|\.none\.json)$/.exec(e.name)?.[1];
      if (!owner || !segs.has(owner)) left.push(e.name);
    }
    if (left.length && opts.fix) {
      for (const n of left) await Deno.remove(`${root}/${LABELS_FOLDER}/${n}`, { recursive: true }).catch(() => {});
      problems.push(problem("Left-over working copies of segmentations (half written, or of a segmentation no longer here): removed.", left, "fixed"));
    } else if (left.length) problems.push(problem("Left-over working copies of segmentations (half written, or of a segmentation no longer here).", left, "to fix"));
    say("checking the segmentations' working copies");
    const n = await labelCopiesNeeded(root, reader, { deep: opts.pieces !== false });
    if (n.need.length && opts.fix) {
      db.close();
      const mine = new Set(n.need.map((x) => x.series));
      const of = (list: string[]) => list.filter((x) => mine.has(x.split(": ")[0]));
      const did = await labelCopiesSoon(root, n.need.map((x) => ({ series: x.series, again: true })));
      db = openRecord(root);
      const made = of(did.made), none = of(did.none), failed = [...of(did.failed), ...did.failed.filter((x) => /^\d+ segmentations?: /.test(x))];
      if (made.length) problems.push(problem("Segmentations without a valid working copy: made.", made, "fixed"));
      if (none.length) problems.push(problem("Segmentations whose scan is not in this database (neither the record nor their file names one here): they open from their DICOM file; a working copy is made once the scan is here.", none, "to fix"));
      if (failed.length) problems.push(problem("Working copies of segmentations that could not be made.", failed, "failed"));
      const notBegun = n.need.length - made.length - none.length - of(did.failed).length;
      if (did.stopped && notBegun > 0) problems.push(problem("The making of segmentations' working copies was stopped; these have none yet.", n.need.map((x) => x.series).filter((u) => !did.made.includes(u) && !did.none.some((x) => x.startsWith(`${u}: `)) && !did.failed.some((x) => x.startsWith(`${u}: `))), "to fix"));
    } else if (n.need.length) problems.push(problem("Segmentations without a valid working copy.", n.need.map((x) => `${x.series}: ${x.why}`), "to fix"));
  }

  // 3c. WHERE EACH SERIES CAME FROM (stage 1, piece 6; ONE-COPY-STAGE-1.md section 4): a series with no record of it gets
  // one from what the record holds (a database from before stage 1, a package, a daily copy).
  {
    const unrecorded = (db.prepare(hasTable(db, "series_source")
      ? "SELECT COUNT(*) AS n FROM series WHERE uid NOT IN (SELECT series FROM series_source)" : "SELECT COUNT(*) AS n FROM series").get() as { n: number }).n;
    if (unrecorded && opts.fix) {
      db.close();
      const w = openRecord(root, true);
      let counts: Record<string, number> = {};
      try {
        const moved = !!(w.prepare("SELECT value FROM meta WHERE key = 'moved_from'").get() as { value: string } | undefined)?.value.startsWith("version 1");
        counts = inOneStep(w, () => backfillSources(w, moved));
      } finally {
        w.close();
      }
      db = openRecord(root);
      problems.push(problem(`Series with no record of where they came from: recorded from what the database holds (${Object.entries(counts).map(([k, n]) => `${n} ${k}`).join("; ")}).`, [], "fixed"));
    } else if (unrecorded) {
      problems.push(problem(`Series with no record of where they came from (${unrecorded}): Check with fixes records it from what the database holds.`, [], "to fix"));
    }
  }

  // 4. Records: every "made from" record and attribute points at a series this database holds.
  const records = (db.prepare("SELECT COUNT(*) AS n FROM made_from").get() as { n: number }).n + (db.prepare("SELECT COUNT(*) AS n FROM attributes").get() as { n: number }).n;
  const strayEdges = (db.prepare("SELECT id, child FROM made_from WHERE child NOT IN (SELECT uid FROM series)").all() as { id: number; child: string }[]).map((r) => `made from #${r.id}: ${r.child}`);
  const strayAttrs = (db.prepare("SELECT series, key FROM attributes WHERE series NOT IN (SELECT uid FROM series)").all() as { series: string; key: string }[]).map((r) => `${r.series}: ${r.key}`);
  // Where a series no longer here came from (the critic of piece 6, finding 15).
  if (hasTable(db, "series_source")) strayAttrs.push(...(db.prepare("SELECT DISTINCT series FROM series_source WHERE series NOT IN (SELECT uid FROM series)").all() as { series: string }[]).map((r) => `${r.series}: where it came from`));
  if (strayEdges.length + strayAttrs.length) {
    problems.push(problem("Records that point at a series this database does not hold. Removing them needs your word.", [...strayEdges, ...strayAttrs], "for you to decide", "stray records"));
  }

  // 5. The daily copies of the record file.
  const b = await backupState(root);
  if (b) problems.push(problem(b, [], "to fix"));
  db.close();

  const report: CheckReport = {
    database: name, at, ms: Math.round(performance.now() - t0), converter: CONVERTER,
    ok: problems.every((p) => p.action === "fixed"),
    problems, looked: { files: catalogFiles.length + onDisk.length, series: series.length, copies, records }, made,
  };
  if (!writable) return report; // nothing can be kept in a folder that may only be read
  const w = openRecord(root, true);
  try {
    inOneStep(w, () => w.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'check', ?)").run(at, JSON.stringify(report)));
  } finally {
    w.close();
  }
  return report;
}

// WITH THE PERSON'S WORD (STEP-2.md item 4: "Nothing original is removed without the person's word"): what the check
// reports for the person to decide, done when they say so. Each is one step, recorded in the record file's reports.

/** Takes out the "made from" records and attributes that point at a series this database does not hold. */
export function removeStrayRecords(folder: string): { madeFrom: number; attributes: number } {
  const root = realFolder(folder);
  const w = openRecord(root, true);
  try {
    return inOneStep(w, () => {
      const at = localStamp();
      const edges = w.prepare("SELECT * FROM made_from WHERE child NOT IN (SELECT uid FROM series)").all();
      const attrs = w.prepare("SELECT * FROM attributes WHERE series NOT IN (SELECT uid FROM series)").all();
      const stray = hasTable(w, "series_source") ? (w.prepare("SELECT DISTINCT series FROM series_source WHERE series NOT IN (SELECT uid FROM series)").all() as { series: string }[]).map((r) => r.series) : [];
      const sources = hasTable(w, "series_source") ? w.prepare("SELECT * FROM series_source WHERE series NOT IN (SELECT uid FROM series)").all() : [];
      w.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'records taken out, with the person''s word', ?)").run(at, JSON.stringify({ edges, attrs, sources }));
      const madeFrom = Number(w.prepare("DELETE FROM made_from WHERE child NOT IN (SELECT uid FROM series)").run().changes);
      const attributes = Number(w.prepare("DELETE FROM attributes WHERE series NOT IN (SELECT uid FROM series)").run().changes);
      removeSources(w, stray);
      return { madeFrom, attributes };
    });
  } finally {
    w.close();
  }
}

/** Takes out the catalog rows of files that are not on disk, recorded in the reports; nothing else (critic 2026-11-14, 3b
 *  finding 2: the series left with no image went too, with every "made from" record and attribute it had, unrecorded).
 *  A series left with no image stays listed; Delete… in the database window removes it, with its records. */
export async function removeRowsOfMissingFiles(folder: string): Promise<{ images: number; series: number }> {
  const root = realFolder(folder);
  const r = openRecord(root);
  const rows = r.prepare("SELECT sop, file FROM images").all() as { sop: string; file: string | null }[];
  r.close();
  const gone: string[] = [];
  for (const x of rows) if (!x.file || !(await Deno.stat(x.file.startsWith("/") ? x.file : `${root}/${x.file}`).then(() => true, () => false))) gone.push(x.sop);
  const w = openRecord(root, true);
  try {
    return inOneStep(w, () => {
      const at = localStamp();
      const taken = gone.map((s) => w.prepare("SELECT * FROM images WHERE sop = ?").get(s));
      w.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'rows of missing files taken out, with the person''s word', ?)").run(at, JSON.stringify(taken));
      const series = new Set(taken.map((t) => (t as { series?: string } | undefined)?.series).filter((u): u is string => !!u));
      let images = 0;
      for (const s of gone) images += Number(w.prepare("DELETE FROM images WHERE sop = ?").run(s).changes);
      // How many of those series are left with no image (they stay listed).
      const empty = [...series].filter((u) => !w.prepare("SELECT 1 FROM images WHERE series = ? LIMIT 1").get(u)).length;
      return { images, series: empty };
    });
  } finally {
    w.close();
  }
}
