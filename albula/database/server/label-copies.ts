// SEGMENTATIONS' WORKING COPIES MADE WHEN A SEGMENTATION ENTERS A DATABASE, NEVER AT ITS FIRST OPENING (Albula version 2,
// 2026-11-24; LABELS-COPY-PLAN.md step 3; Ron: "I want the initial load to be fast. The motto is quality work first, then
// greased lighning"; on the job for what is there already: "start by itself. We should also plan to do a batch to
// convert/update all the current data bases"). One job per database, on the list the person sees (the core's jobs), which
// can be stopped: it makes the copy of each segmentation named, or of every segmentation of the database that has no
// valid one ("all": at Albula's start, and from Check this database). Who names them: Save (the segmentation just saved,
// with its scan and volume), taking in and transfer (a segmentation that arrived), the start (every database on the list:
// that first run is the batch for the databases as they are).
//
// It gives way to openings (segmentation.ts openingsQuiet: nothing made while a segmentation is being read for one, or
// was asked for a moment ago) and makes one copy at a time, each from a reading of the file by the I/O module.
//
// IN A PROGRAM OF ITS OWN (the maker, albula/label-copies-maker.ts, handed over by what puts the server together), NOT
// IN THE SERVER. Measured 2026-11-24 (LABELS-COPY-PLAN.md, "Step 3: where the memory goes"): a label map is as many bytes
// as its scan has voxels (418 MB for 768 x 768 x 709), and memory of that size, once given back by the code, is kept by
// the process and not returned to the computer: 20 readings left 5 GB held, with the reading on a helper thread or
// not, and 204 copies took the server to 4.5 GB. A program that ends gives all of it back. So the maker reads and
// writes, and answers a line a segmentation; it is ended and started afresh once it holds more than MAKER_LIMIT. The copy
// wanted after an opening that read the file (segmentation.ts) goes through this job too. Without a maker (a test that
// hands the module a stand-in for the reading) the same work is done here, in this process.
// WHAT STILL READS A WHOLE MAP IN THE SERVER: an opening of a segmentation that has no valid copy (the fallback).
//
// THE MAKER NEVER HOLDS THE JOB (the step's critic, findings 1, 2 and 10): one that cannot be started ends the job, with
// the rest said as not made; one that gives no answer within MAKER_ANSWER_MS, or within MAKER_STOP_MS of a stop asked, is
// ended by the system, not only told; whatever is running is ended with the job. The maker itself ends when the program
// that started it is gone. A database that refuses the job (its folder is being changed) is not asked again at once.
//
// Runs in Deno only (the app's server).

import { openRecord, realFolder } from "./record.ts";
import { databaseJob } from "./busy.ts";
import { copyPath, copyState, sourceStamp } from "./copies.ts";
import { NOT_IMAGES } from "./convert.ts";
import { labelCopyState, LABELS_FOLDER } from "./label-copy.ts";
import { copyVolumes } from "./scan-slices.ts";
import { tiedWords, volumeNamed } from "./drawn-on.ts";
import { type Grid, keepLabelCopy, makeWantedThrough, openingsQuiet, type Wanted } from "./segmentation.ts";
import { copyVolumeInfo } from "../../core/zarr-copy.ts";
import { realJob, writePlace } from "../../core/server/write-place.ts";

/** What the making asks of the I/O module (given once, when the module claims its addresses): a reading, the reader's name,
 *  and the series a file names as drawn on (its "say what a DICOM segmentation was drawn on"; 2026-12-13: a reading onto a
 *  grid of one voxel, how that was found before, is now refused, as any reading off the scan's voxels is). */
export interface LabelCopyAsks { read: Wanted["read"]; reader: () => string; drawnOn: (file: string) => Promise<{ series?: string; instances?: string[]; frames?: { uid: string; frame: number }[] }> }
let asks: LabelCopyAsks | undefined;
/** Resolved once the module is given what it asks (the server gives it when the module claims its addresses, which is
 *  after the background work has begun: server.ts). Found 2026-11-24, 13:27: the start's job ran before that on a quick
 *  start, found nothing to ask with, and a database got no copies. */
let given!: Promise<void>, give!: () => void;
const arm = () => { given = new Promise((ok) => { give = ok; }); };
arm();
export function useLabelCopyAsks(a: LabelCopyAsks | undefined): void {
  asks = a;
  if (a) give(); else arm();
}
/** For the start's job (background.ts): waits until the module can ask for readings. */
export const labelCopyAsksGiven = (): Promise<void> => given;
/** The maker's program (albula/label-copies-maker.ts), handed over by what puts the server together; none: the work is
 *  done in this process (tests with a stand-in for the reading). */
let maker: URL | undefined;
export function useLabelCopyMaker(program: URL | undefined): void {
  maker = program;
  // With a maker, the copy wanted after an opening that read the file is made by the job too, never in this process
  // (segmentation.ts makeWanted; the step's critic, finding 6b).
  makeWantedThrough(program ? async (w) => {
    const r = await labelCopiesSoon(w.root, [{ series: w.series, grid: w.grid, again: w.again, ...(w.scanSeries ? { scanSeries: w.scanSeries } : {}), ...(Number.isInteger(w.scanVolume) ? { scanVolume: w.scanVolume } : {}) }]);
    if (r.made.includes(w.series)) return "made";
    const not = [...r.failed, ...r.none].find((x) => x.startsWith(`${w.series}: `));
    return not ? `not made: ${not.slice(w.series.length + 2)}` : "kept: valid";
  } : undefined);
}
/** The maker is ended and started afresh once it holds more than this (bytes; its own count after each segmentation). One
 *  segmentation can itself need more: the largest here, 768 x 768 x 709, about 2.3 GB while it is read. */
const MAKER_LIMIT = 1.5e9;
/** How long the maker may take for one segmentation before it is ended (the largest here takes some seconds), and how
 *  long it is given to finish the one in hand once a stop is asked. Changed by the tests. */
export const makerPatience = { answerMs: 5 * 60_000, stopMs: 15_000 };
/** THE I/O MODULE'S READING OF A DICOM SEGMENTATION, as the module was given it (its "read a DICOM segmentation onto a scan's
 *  grid"), or nothing before it was: a scene written as one file reads its segmentations with it (scene-file.ts; the
 *  critic of 2026-12-13, comma and SEG reader, finding 6: it ran version 1's reader, which folds a file off its scan). */
export const segmentationReading = (): LabelCopyAsks["read"] | undefined => asks?.read;
/** The reader's name now, or nothing when the module was not given what it asks (a test of something else). */
export const labelCopyReader = (): string | undefined => asks?.reader();

/** A segmentation whose copy is wanted; its scan and volume when the asker knows them. */
export interface LabelCopyItem {
  series: string; scanSeries?: string; scanVolume?: number;
  /** Made again though a copy is there (Check, or the page, found it damaged). */
  again?: boolean;
  /** The grid the asker opened it on (an opening that read the file): used when no scan of its own is found. */
  grid?: Grid;
}
export interface LabelCopiesDone { made: string[]; kept: number; none: string[]; failed: string[]; stopped: boolean }

const queues = new Map<string, { list: LabelCopyItem[]; all: boolean; running?: Promise<LabelCopiesDone> }>();
const url = (p: string) => new URL(`file://${p.split("/").map(encodeURIComponent).join("/")}/`);
const nonePath = (root: string, series: string) => `${root}/${LABELS_FOLDER}/${series}.none.json`;

/** The files of every segmentation of the database, by series. */
function segmentations(root: string): Map<string, string[]> {
  const db = openRecord(root);
  try {
    const out = new Map<string, string[]>();
    for (const r of db.prepare("SELECT i.series AS series, i.file AS file FROM images i JOIN series s ON s.uid = i.series WHERE s.modality = 'SEG' AND i.file IS NOT NULL ORDER BY i.series, i.file").all() as { series: string; file: string }[]) {
      out.set(r.series, [...(out.get(r.series) ?? []), r.file]);
    }
    return out;
  } finally {
    db.close();
  }
}

/** THE SEGMENTATIONS OF A DATABASE WITHOUT A VALID COPY (none, stale, damaged; `deep`: the files' bytes and every piece of the copy read too), each
 *  with why; those noted as having no scan, for the same file and reader, are left out and counted; so are those noted as
 *  tied (`tied`: their file names images that several volumes of their scan hold alike, for the same file, reader and
 *  scan's copy; the critic of the afternoon fixes, 2026-12-13, finding 5). */
export async function labelCopiesNeeded(folder: string, reader: string, opts: { deep?: boolean } = {}): Promise<{ need: { series: string; why: string }[]; valid: number; noScan: string[]; tied: string[] }> {
  const root = realFolder(folder);
  const need: { series: string; why: string }[] = [], noScan: string[] = [], tied: string[] = [];
  let valid = 0;
  for (const [series, files] of segmentations(root)) {
    const st = await labelCopyState(root, series, files, { reader, ...(opts.deep ? { deep: true } : {}) });
    if (st.valid) { valid++; continue; }
    if (await notedNone(root, series, files, reader)) { noScan.push(series); continue; }
    if (await notedTie(root, series, files, reader)) { tied.push(series); continue; }
    need.push({ series, why: st.why });
  }
  return { need, valid, noScan, tied };
}

/** THE SCAN'S COPY AS IT IS NOW, for a tie's note: a checksum of its group record (the converter that wrote it, when, its
 *  volumes). A tie is decided by the images of the scan's volumes, which change only when its copy is written again, and
 *  that writes the group record again. */
async function scanCopyStamp(root: string, scan: string): Promise<string | undefined> {
  try {
    const bytes = await Deno.readFile(`${root}/${copyPath(scan)}/zarr.json`);
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

/** IS IT NOTED THAT THIS SEGMENTATION TIES (the critic of the afternoon fixes, 2026-12-13, finding 5), for its file as it
 *  is now, the reader in use and its scan's copy as it is now? Then its words; else nothing. Before, nothing remembered a
 *  tie: every start listed the segmentation again and read its whole file to find the same tie, every opening wanted a
 *  copy again, and the build's guard counted it for ever (tools/build-lib.ts copiesToMake asks this). Read only. */
export async function notedTie(root: string, series: string, files: string[], reader: string): Promise<string | undefined> {
  try {
    const n = JSON.parse(await Deno.readTextFile(nonePath(root, series))) as { why?: string; reader?: string; digest?: string; scan?: string; tie?: boolean; scanCopy?: string };
    if (n.tie !== true || typeof n.why !== "string" || typeof n.scan !== "string" || n.reader !== reader) return undefined;
    if (n.digest !== (await sourceStamp(root, files)).fingerprint) return undefined;
    return n.scanCopy !== undefined && n.scanCopy === await scanCopyStamp(root, n.scan) ? n.why : undefined;
  } catch {
    return undefined;
  }
}

/** Is it noted that this segmentation gets no copy, for its file as it is now and the reader in use, AND IS THAT STILL SO:
 *  the record ties it to no scan now, and the scan its file names (kept in the note) is still not in the database (the
 *  step's critic, finding 8: a scan that arrived later was never looked for again). */
async function notedNone(root: string, series: string, files: string[], reader: string): Promise<boolean> {
  try {
    const n = JSON.parse(await Deno.readTextFile(nonePath(root, series))) as { reader?: string; digest?: string; scan?: string };
    if (n.reader !== reader || n.digest !== (await sourceStamp(root, files)).fingerprint) return false;
    const db = openRecord(root);
    try {
      const isScan = scanIn(db);
      if (typeof n.scan === "string" && isScan(n.scan)) return false;
      return !(db.prepare("SELECT parent FROM made_from WHERE child = ? AND parent IS NOT NULL").all(series) as { parent: string }[]).some((r) => isScan(r.parent));
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}
/** Is this series a scan the database holds (an image, not a segmentation or a report)? */
const scanIn = (db: ReturnType<typeof openRecord>) => (uid: string): boolean => {
  const r = db.prepare("SELECT modality FROM series WHERE uid = ?").get(uid) as { modality: string | null } | undefined;
  return !!r && !NOT_IMAGES.has(String(r.modality ?? "").toUpperCase());
};

/** THE SCAN A SEGMENTATION LIES ON, AND ITS GRID: the scan named, else the one the record ties it to, else the one its own
 *  file names (asked of the I/O module, which reads what the file says of itself); the grid from that scan's working
 *  copy, the volume named or its first. With no scan found: the grid the asker opened it on, when one was given. Why not,
 *  in words; `noScan`: there is nothing to make until a scan arrives (`named`: the scan its file names). */
async function scanGrid(root: string, item: LabelCopyItem, files: string[], a: LabelCopyAsks): Promise<{ scan?: string; volume?: number; grid: Grid; note?: string } | { why: string; noScan?: true; named?: string; tieOn?: string }> {
  const db = openRecord(root);
  try {
    const isScan = scanIn(db);
    let scan = item.scanSeries && isScan(item.scanSeries) ? item.scanSeries : undefined;
    if (!scan) {
      const tied = (db.prepare("SELECT parent FROM made_from WHERE child = ? AND parent IS NOT NULL ORDER BY id").all(item.series) as { parent: string }[]).map((r) => r.parent).find(isScan);
      if (tied) scan = tied;
    }
    let named: string | undefined;
    if (!scan) {
      try { named = (await a.drawnOn(fullPath(root, files[0]))).series; } catch { return { why: "its file could not be read" }; }
      if (named && isScan(named)) scan = named;
    }
    if (!scan) {
      if (item.grid) return { grid: item.grid };
      return named
        ? { why: "the scan its file names is not in this database", noScan: true, named }
        : { why: "neither the database's record nor its own file says which scan it lies on", noScan: true };
    }
    if (!(await copyState(db, root, scan)).valid) return { why: "its scan has no working copy yet" };
    // ON A SCAN OF SEVERAL VOLUMES (a series in time: the phases of a CT), the volume its file names, by the one rule the
    // database window asks too (drawn-on.ts); volume 0 only when the asker did not say and the file names none (the
    // regression of 2026-12-13: every segmentation went on volume 0, and reader 2 refused the 10 drawn on another phase in
    // SlicerAlbulaMain, which reader 1 had folded onto volume 0 without a word). Volumes that hold what it names alike: no
    // copy, said (the critic of the morning fixes, finding 2: the first of them was taken without a word).
    // THE VOLUME IS ALWAYS KEPT WITH THE COPY ON A SCAN OF SEVERAL (findings 1 and 8 of the same critic: a copy that does
    // not say its volume is not valid there): the first, when its file names none of the scan's images, said with the copy
    // at every opening.
    let volume = Number.isInteger(item.scanVolume) ? item.scanVolume! : undefined;
    let note: string | undefined;
    if (volume === undefined) {
      const vols = await copyVolumes(root, scan);
      if (vols.length > 1) {
        let named: Awaited<ReturnType<LabelCopyAsks["drawnOn"]>> = {};
        try { named = await a.drawnOn(fullPath(root, files[0])); } catch { /* names none: volume 0 */ }
        const v = volumeNamed(vols, { instances: named.instances ?? [], ...(named.frames ? { frames: named.frames } : {}) });
        if (v && "tied" in v) return { why: tiedWords(v.tied, vols.length), tieOn: scan };
        volume = v?.volume ?? 0;
        if (!v) note = `placed on the first of its scan's ${vols.length} volumes: its file names none of that scan's images`;
      }
    }
    try {
      const v = await copyVolumeInfo(url(`${root}/${copyPath(scan)}`), volume ?? 0);
      return { scan, ...(volume !== undefined ? { volume } : {}), grid: { dims: v.dims, ijkToRAS: v.ijkToRAS }, ...(note ? { note } : {}) };
    } catch {
      return { why: "its scan's working copy could not be read" };
    }
  } finally {
    db.close();
  }
}
/** A file of the record as a full path (the record keeps them relative to the database's folder, or full). */
const fullPath = (root: string, file: string) => (file.startsWith("/") || /^[A-Za-z]:[\\/]/.test(file) ? file : `${root}/${file}`);

/** What became of one segmentation's copy. */
export type LabelCopyMade = { made: true } | { kept: true } | { none: string } | { failed: string };

/** ONE SEGMENTATION'S COPY MADE (in the maker's program, or here when there is none): its scan and grid found, then the
 *  file read and the copy written (segmentation.ts keepLabelCopy). A segmentation with no scan to lie on is noted (with
 *  the scan its file names, if any), so the next start does not read its file again to find the same; the note stops
 *  counting when that scan, or a tie in the record, arrives (notedNone). */
export async function makeLabelCopy(root: string, item: LabelCopyItem, files: string[], a: LabelCopyAsks): Promise<LabelCopyMade> {
  const reader = a.reader();
  // A TIE NOTED, for the file, the reader and the scan's copy as they are: said again, nothing read or written (finding 5 of
  // the afternoon fixes). Unless the asker names the volume: then there is no tie to decide.
  if (!Number.isInteger(item.scanVolume)) {
    const tie = await notedTie(root, item.series, files, reader);
    if (tie) return { failed: tie };
  }
  const g = await scanGrid(root, item, files, a);
  if ("why" in g) {
    if (g.tieOn) {
      // Noted beside the copies, as "no scan" is: with the file's stamp, the reader and the scan's copy's stamp, so the next
      // start does not read the file again to find the same tie; it counts again once any of the three changes.
      const [stamp, scanCopy] = [await sourceStamp(root, files), await scanCopyStamp(root, g.tieOn)];
      if (scanCopy) await Deno.mkdir(`${root}/${LABELS_FOLDER}`, { recursive: true }).then(() => Deno.writeTextFile(nonePath(root, item.series), JSON.stringify({ why: g.why, reader, digest: stamp.fingerprint, scan: g.tieOn, tie: true, scanCopy }))).catch(() => {});
      return { failed: g.why };
    }
    if (!g.noScan) return { failed: g.why };
    const stamp = await sourceStamp(root, files);
    await Deno.mkdir(`${root}/${LABELS_FOLDER}`, { recursive: true }).then(() => Deno.writeTextFile(nonePath(root, item.series), JSON.stringify({ why: g.why, reader, digest: stamp.fingerprint, ...(g.named ? { scan: g.named } : {}) }))).catch(() => {});
    return { none: g.why };
  }
  // The volume when the asker said which, or the file names it (the step's critic, finding 14: a default was kept as a fact).
  const did = await keepLabelCopy({ root, series: item.series, grid: g.grid, reader, again: item.again === true, read: a.read,
    ...(g.scan ? { scanSeries: g.scan } : {}), ...(g.scan && "volume" in g && Number.isInteger(g.volume) ? { scanVolume: g.volume } : {}), ...(g.note ? { note: g.note } : {}) });
  if (/^made/.test(did)) return { made: true };
  if (/^kept/.test(did)) return { kept: true };
  return { failed: did.replace(/^not made: /, "") };
}

/** Where the repository's settings are (the maker is started with them, as the scans' converter is: convert.ts). */
const SETTINGS = new URL("../../../deno.jsonc", import.meta.url);
/** A line of the maker's answer begins with this (anything else it prints, a library's warning, is passed over). */
export const MAKER_SAYS = "albula-label-copy ";

/** THE MAKER, RUNNING: a program of its own that may read anywhere and write only where this database's copies go. It is
 *  handed one segmentation a line and answers one line each, with how much memory it holds. */
class Maker {
  #p: Deno.ChildProcess;
  #w: WritableStreamDefaultWriter<Uint8Array>;
  #lines: ReadableStreamDefaultReader<string>;
  #rest = "";
  #err = "";
  #gone = false;
  /** The paths handed to the program, turned into the same paths without links (core/server/write-place.ts). */
  #toReal: (path: string) => string;
  /** Throws when the program cannot be started (the job then ends: finding 10). */
  constructor(program: URL, root: string) {
    // Its place to write named from the database's folder, where it is started: a comma in the folder's name or path
    // would end the path in Deno's list (finding 5). ONE COMMA FIX (CORE-DESIGN-PLAN.md, seventh draft, piece B5; the
    // slim-core review, finding 10: this file kept its own form of it): writePlace, which starts every program in the folder
    // above its place since 2026-12-13 (Ron: "b"), as this one always was; the job's paths turned by its toReal.
    const wp = writePlace(`${root}/${LABELS_FOLDER}`);
    this.#toReal = wp.toReal;
    const p = this.#p = new Deno.Command(Deno.execPath(), {
      args: ["run", "--no-check", "--frozen", "--config", fileOf(SETTINGS), "--allow-read", "--allow-env", wp.flag, fileOf(program)],
      cwd: wp.cwd, stdin: "piped", stdout: "piped", stderr: "piped",
    }).spawn();
    this.#w = p.stdin.getWriter();
    this.#lines = p.stdout.pipeThrough(new TextDecoderStream()).getReader();
    // What it says beside its answers: kept for the log, never for the person (finding 11: a stack trace's line, with a
    // full path and color codes, reached Check's report).
    void (async () => { for await (const c of p.stderr.pipeThrough(new TextDecoderStream())) this.#err = (this.#err + c).slice(-4000); })().catch(() => {});
    void p.status.then(() => { this.#gone = true; }, () => { this.#gone = true; });
  }
  /** One segmentation handed over; its answer, or why there was none (the maker ended, or was ended: no answer in time,
   *  or none within the time given after a stop was asked). */
  async make(root: string, item: LabelCopyItem, files: string[], stopAsked: () => boolean): Promise<{ did: LabelCopyMade; holds: number; ended?: true }> {
    const began = performance.now();
    let stopSeen: number | undefined, why = "";
    const watch = setInterval(() => {
      const now = performance.now();
      if (stopAsked()) stopSeen ??= now;
      if (now - began > makerPatience.answerMs) why = "it gave no answer in time and was ended";
      else if (stopSeen !== undefined && now - stopSeen > makerPatience.stopMs) why = "it was ended when the job was stopped";
      if (why) this.#kill();
    }, 250);
    try {
      await this.#w.write(new TextEncoder().encode(JSON.stringify(realJob({ root, item, files }, this.#toReal)) + "\n"));
      for (;;) {
        const at = this.#rest.indexOf("\n");
        if (at >= 0) {
          const line = this.#rest.slice(0, at);
          this.#rest = this.#rest.slice(at + 1);
          if (line.startsWith(MAKER_SAYS)) return JSON.parse(line.slice(MAKER_SAYS.length));
          continue;
        }
        const { done, value } = await this.#lines.read();
        if (done) break;
        this.#rest += value;
      }
    } catch { /* its end is said below */ } finally {
      clearInterval(watch);
    }
    // deno-lint-ignore no-control-regex
    const said = this.#err.replace(/\x1b\[[0-9;]*m/g, "").trim();
    if (said) console.error(`The program that makes segmentations' working copies, at ${item.series}: ${said.slice(-1500)}`);
    return { did: { failed: `the program that makes the copies stopped without an answer${why ? ` (${why})` : ""}` }, holds: 0, ended: true };
  }
  #kill(): void {
    if (this.#gone) return;
    try { this.#p.kill("SIGKILL"); } catch { /* gone already */ }
  }
  /** Told there is no more: it ends by itself after what it is doing; one that does not is ended (finding 2). */
  async end(): Promise<void> {
    await this.#w.close().catch(() => {});
    const over = await Promise.race([this.#p.status.then(() => true, () => true), new Promise<false>((r) => setTimeout(() => r(false), makerPatience.stopMs))]);
    if (!over) { this.#kill(); await this.#p.status.catch(() => {}); }
  }
}
/** A file's address as a path of this computer. */
const fileOf = (u: URL) => {
  const p = decodeURIComponent(u.pathname);
  return Deno.build.os === "windows" ? p.replace(/^\/([A-Za-z]:)/, "$1") : p;
};

/** Can the database's labels folder be written (by this server, and so by the maker it starts)? Asked once before a job:
 *  a database that cannot be written is not read through, segmentation by segmentation, at every start (finding 7). */
async function canWriteLabels(root: string): Promise<boolean> {
  const probe = `${root}/${LABELS_FOLDER}/.albula-probe-${crypto.randomUUID().slice(0, 8)}`;
  try {
    await Deno.mkdir(`${root}/${LABELS_FOLDER}`, { recursive: true });
    await Deno.writeTextFile(probe, "");
    await Deno.remove(probe);
    return true;
  } catch {
    await Deno.remove(probe).catch(() => {});
    return false;
  }
}

/** The job of a database that is running now, if any: for whoever must not judge the labels' folder while a copy is being
 *  written (Check this database; finding 9). */
export function labelCopiesRunning(folder: string): Promise<unknown> | undefined {
  try { return queues.get(realFolder(folder))?.running; } catch { return undefined; }
}

/** THE COPIES OF A DATABASE'S SEGMENTATIONS, SOON: those named, or "all" that have no valid one. Nothing happens when
 *  there is nothing to make (no job is shown), nor before the module was given what it asks the I/O module for. Gives back
 *  the job's end, for whoever waits on it (the start goes from one database to the next; the tests): the account is the
 *  running job's, of everything it was asked meanwhile, not only of this asking. */
export function labelCopiesSoon(folder: string, which: LabelCopyItem[] | "all"): Promise<LabelCopiesDone> {
  const none: LabelCopiesDone = { made: [], kept: 0, none: [], failed: [], stopped: false };
  if (!asks) return Promise.resolve(none);
  const a = asks;
  let root: string;
  try { root = realFolder(folder); } catch { return Promise.resolve(none); }
  const q = queues.get(root) ?? { list: [], all: false };
  queues.set(root, q);
  if (which === "all") q.all = true;
  else for (const w of which) {
    const there = q.list.find((x) => x.series === w.series);
    // Named twice: one entry, and "made again" kept when either asked for it (finding 9).
    if (there) { if (w.again) there.again = true; } else q.list.push({ ...w });
  }
  return q.running ??= (async (): Promise<LabelCopiesDone> => {
    const done: LabelCopiesDone = { made: [], kept: 0, none: [], failed: [], stopped: false };
    const name = root.split(/[\\/]/).pop()!;
    // Asked again when this one ends only for what was named while it ended; never after a refusal or a failure to
    // begin (finding 1: a database whose folder was being changed was asked again at once, without end).
    let again = false;
    try {
      const reader = a.reader();
      // What "all" means is found before a job is shown: a start with nothing to make shows nothing.
      const more = async () => {
        if (!q.all) return;
        q.all = false;
        for (const n of (await labelCopiesNeeded(root, reader)).need) if (!q.list.some((x) => x.series === n.series)) q.list.push({ series: n.series });
      };
      await more();
      // WHAT IS VALID ALREADY IS KEPT, NOTHING WRITTEN, not even the probe below (the critic of 2026-12-13, morning fixes,
      // finding 5: an opening of a segmentation on another scan than its copy's wanted a copy, and the job wrote and removed
      // a probe file in the labels folder before answering "kept"; a test doing that wrote into the real databases).
      const listed = segmentations(root);
      for (let i = q.list.length - 1; i >= 0; i--) {
        const it = q.list[i], f = listed.get(it.series);
        if (!it.again && f && (await labelCopyState(root, it.series, f, { reader })).valid) { q.list.splice(i, 1); done.kept++; continue; }
        // A tie noted (finding 5 of the afternoon fixes): said, nothing written, not even the probe below.
        const tie = f && !Number.isInteger(it.scanVolume) ? await notedTie(root, it.series, f, reader) : undefined;
        if (tie) { q.list.splice(i, 1); done.failed.push(`${it.series}: ${tie}`); }
      }
      if (!q.list.length) return done;
      if (!(await canWriteLabels(root))) {
        const n = q.list.length;
        q.list.length = 0;
        done.failed.push(`${n} ${n === 1 ? "segmentation" : "segmentations"}: the database's folder cannot be written, so no working copies were made`);
        return done;
      }
      const job = databaseJob({ what: `Making segmentations' working copies in ${name}`, busy: "its segmentations' working copies are being made", folders: [root], canStop: true, stoppedIf: () => done.stopped }, async (job) => {
        const files = segmentations(root);
        let tried = 0;
        // In the maker's program where there is one; it is ended once it holds too much, and a new one started for the next.
        let running: Maker | undefined, noMaker = "";
        const one = async (item: LabelCopyItem, f: string[]): Promise<LabelCopyMade> => {
          if (!maker) return await makeLabelCopy(root, item, f, a);
          try {
            running ??= new Maker(maker, root);
          } catch (e) {
            console.error(`The program that makes segmentations' working copies could not be started: ${(e as Error).message}`);
            noMaker = "the program that makes the copies could not be started";
            return { failed: noMaker };
          }
          const r = await running.make(root, item, f, () => job.stopAsked);
          if (r.ended || r.holds > MAKER_LIMIT) { await running.end(); running = undefined; }
          return r.did;
        };
        try {
          for (let item = q.list.shift(); item !== undefined; item = q.list.shift()) {
            const total = tried + 1 + q.list.length;
            job.say({ done: tried, of: total, line: `Segmentations' working copies: ${tried} of ${total}` });
            // Openings first: wait while a segmentation is being read for one.
            while (!openingsQuiet() && !job.stopAsked) await new Promise((r) => setTimeout(r, 250));
            if (job.stopAsked) { q.list.unshift(item); break; }
            const f = files.get(item.series) ?? segmentations(root).get(item.series);
            if (!f) { done.failed.push(`${item.series}: it is no longer in the database`); tried++; continue; }
            const did = await one(item, f);
            tried++;
            if ("made" in did) done.made.push(item.series);
            else if ("kept" in did) done.kept++;
            else if ("none" in did) done.none.push(`${item.series}: ${did.none}`);
            else done.failed.push(`${item.series}: ${did.failed}`);
            // Without its program nothing more can be made: the rest is said, not tried one failed job each (finding 10).
            if (noMaker) { for (const x of q.list.splice(0)) done.failed.push(`${x.series}: ${noMaker}`); break; }
            await more(); // "all" asked for meanwhile
          }
        } finally {
          await running?.end();
        }
        // Stopped: what was not begun is left, and said (finding 12: "9 of 9" and "8 made" with 32 left).
        const left = job.stopAsked ? q.list.splice(0).length : 0;
        if (left) { q.all = false; done.stopped = true; }
        const n = done.made.length;
        job.say({ done: tried, of: tried + left, line: `Segmentations' working copies: ${n} made${done.none.length ? `, ${done.none.length} with no scan to lie on` : ""}${done.failed.length ? `, ${done.failed.length} not made` : ""}${left ? `, ${left} not begun (stopped)` : ""}` });
        return done;
      });
      await job.done;
      again = true;
      for (const x of done.failed) console.log(`Working copy of a segmentation in ${name} not made: ${x}`);
      return done;
    } catch (e) {
      // The database's folder is being renamed or moved just now, or the job failed: nothing more is made, and nothing is
      // asked again by itself; the next start, Save or Check asks.
      q.list.length = 0;
      q.all = false;
      console.log(`Segmentations' working copies in ${name} not begun: ${(e as Error).message}`);
      return done;
    } finally {
      q.running = undefined;
      if (again && (q.list.length || q.all)) void labelCopiesSoon(root, []); // named while this one ended
      else if (!q.list.length && !q.all) queues.delete(root);
    }
  })();
}

/** Segmentations' working copies by the scan they lie on (`scanSeries` in each copy's group record): work on a scan that no
 *  `made_from` row names, for the guard of R10 (copies.ts workOn; the critic of stage 1 as a whole, second round, finding 1).
 *  Segmentations without a working copy are not counted. */
export async function segmentationsByScan(root: string): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  const dir = `${root}/${LABELS_FOLDER}`;
  for await (const e of await Deno.stat(dir).then(() => Deno.readDir(dir), () => [] as Deno.DirEntry[])) {
    if (!e.name.endsWith(".zarr")) continue;
    try {
      const g = JSON.parse(await Deno.readTextFile(`${dir}/${e.name}/zarr.json`))?.attributes?.albula;
      if (typeof g?.scanSeries === "string") { if (!out.has(g.scanSeries)) out.set(g.scanSeries, new Set()); out.get(g.scanSeries)!.add(String(g.seriesInstanceUID ?? e.name)); }
    } catch { /* an unreadable copy is Check's to report */ }
  }
  return out;
}
