// WORKING COPIES THAT STAY VALID (step 2, STEP-2.md item 3). A series' working copy (`SlicerAlbula-Zarr/<uid>.zarr` in
// its database: the fast form of a grayscale series, which the core reads) is valid when its recipe still holds:
//   - its source files are unchanged: the same number, the same total size, the same newest time, and the same
//     fingerprint of every file's name, size and time (the fingerprint is computed exactly as version 1 computed it,
//     desktop/series-files.ts `seriesFileStamp`, so the 480 copies on disk are judged by the same measure that made them);
//   - its converter's version number is the current one.
// The number below moves only when the converter's output can change, by hand, with the reason, like the other
// numbered versions (Ron, 2026-09-25: "modular and versioned"). Version 1 retired every copy whenever any code the
// converter imports changed, even code that cannot change a copy; that is what this replaces.
//
// The recipe is kept in the record file (table `copies`). The copy's own description (`zarr.json`) keeps what it was
// written with; the record file is the one that decides.
//
// A COPY TAKEN AS IT IS KEEPS BOTH NUMBERS (Ron, 2026-12-13, question 3 of research/versioning-philosophy-2026-12-13.md:
// "A"; qa/2026-12-13-versioning-critic.md, findings 1 and 2). When Check takes a copy of an earlier converter as one the
// current converter would make the same (sameUnderNow), its row says the current converter (`converter`, what the copy
// counts as) and the converter that wrote it (`made_by`, a column added on first use; empty when the two are the same).
// Before, only the first was written, so the row and the copy's own label differed, and at the next move of the converter
// such a copy was taken for one that is not the one recorded and made again: 465 copies on 2026-12-12, at the move to 5.
// The 64 copies taken that way at the move to 5 (62 in SlicerAlbulaMain, 2 in Martinos Prisma), whose rows hold no
// `made_by`, are made again under converter 5, their old copies kept aside (COPIES_TO_COMPARE) until tools/
// compare-remade-copies.ts has compared them image by image (Ron's "A": "compare each new copy's volumes, image by image,
// with the old one's").

import type { DatabaseSync } from "node:sqlite";

/** The converter's current version number. */
export const CONVERTER = 5;

/** Every converter version, with what it was and why it moved, and the names a copy's description may carry for it:
 *  `albula-converter-<n>` from this converter (convert.ts), and version 1's code names for the same converter. */
export const CONVERTERS: Record<number, { since: string; why: string; codes: string[] }> = {
  1: {
    since: "2026-10-29",
    why: "The converter as version 1 ran it from 2026-10-29 (copy layout 0.5: no full header copy beside the array). " +
      "All 480 copies on disk on 2026-11-12 were made by it (measured: every copy's description names this code).",
    codes: ["albula-converter-1", "albula-duckn-3-b399bda005d0", "albula-duckn-3-d2110bc47208"],
  },
  2: {
    since: "2026-12-10",
    why: "Stage 1 of the single copy (ONE-COPY-STAGE-1.md): each file's header kept in the copy (dicom-headers.zst, layout " +
      "0.6); the image check's answer in the group record; a series of overlapping passes one volume per pass, a localizer " +
      "its own volume, bolus images a series in time (TRACKING-LIST 58; Ron, 2026-12-10, 11:43). Every copy is remade once.",
    codes: ["albula-converter-2"],
  },
  3: {
    since: "2026-12-11",
    why: "A localizer in another orientation is a volume of its own, after the others, not left out (TRACKING-LIST 72; Ron, " +
      "2026-12-11: \"I would prefer frontal/coronal for both, if available\": a scout series of a lateral and a frontal image " +
      "kept only the first). Only copies that left out images in another orientation were made again: 29 of 495 on " +
      "2026-12-11, 30 with one whose image check had not run.",
    codes: ["albula-converter-3"],
  },
  4: {
    since: "2026-12-11",
    why: "Converter 3's critic, the same evening (qa/2026-12-11-scouts-converter-3-critic.md): a stack with a localizer added " +
      "is a volume of its own named by its time, not \"1 of 2\", a frame of a series in time (finding 1; one real copy); " +
      "localizers in another orientation that cannot be made one volume are left out, the series still read (finding 2); a " +
      "scout taken twice in one orientation keeps the other orientation too (finding 7). The 30 copies of converter 3 are " +
      "made again; a copy of converter 2 that left out no image in another orientation is taken as it is (sameUnderNow).",
    codes: ["albula-converter-4"],
  },
  5: {
    since: "2026-12-12",
    why: "Two parts of a series over the same range at different times are a series in time with something missing (one " +
      "volume) only when every part covers that range; beside a part reaching elsewhere they are passes, each its own " +
      "volume (Ron, 2026-12-12, PD-1-Lung-00016's GE series: a chest pass, an abdomen pass and its later repeat, read as " +
      "one volume with a 79.7 mm gap; TRACKING-LIST 89). Tried on all 534 copied series of the six databases: exactly " +
      "the two series in CHANGED_BY_5 group otherwise; they are made again, every other copy taken as it is.",
    codes: ["albula-converter-5"],
  },
};

/** The copied series converter 5 groups otherwise than 4 (the trial of 2026-12-12 over all 534 copied series, read only:
 *  every other series gives the same volumes). A copy of one of these is made again; any other is taken as it is. */
export const CHANGED_BY_5 = new Set([
  "1.3.6.1.4.1.14519.5.2.1.3098.5025.248424528012625759221034190618", // PD-1-Lung-00016, CHST/VEN/DEL ST+ (5 mm, 250 images)
  "1.3.6.1.4.1.14519.5.2.1.3098.5025.250693792562564048472081327018", // PD-1-Lung-00016, CHST/VEN/DEL ST+ (2.5 mm, 497 images)
]);

/** A COPY THE CURRENT CONVERTER WOULD MAKE THE SAME: one of converter 2 that left out no image "in another orientation"
 *  (converters 3 and 4 changed only what happens to those). Taken as it is, not made again; Check then writes the current
 *  converter into its row with the one that made it (provenance.ts acceptCopy), so nothing counts it as left to make.
 *  `leftOut`: the copy's own record's list. */
export function sameUnderNow(converter: number, leftOut: unknown, series?: string): boolean {
  return sameUnderNowWhy(converter, leftOut, series) !== undefined;
}

/** WHY THE CURRENT CONVERTER WOULD MAKE A COPY OF `converter` THE SAME, in words for the copy's record (the note of its
 *  event "accepted"); nothing when it would not. Before 2026-12-13 the note always gave converter 4's reason, for copies
 *  of converter 2, whichever converter took the copy (the versioning critic, finding 2). */
export function sameUnderNowWhy(converter: number, leftOut: unknown, series?: string): string | undefined {
  if (CONVERTER !== 5 || (series !== undefined && CHANGED_BY_5.has(series))) return undefined;
  // From 4: the same, but the series in CHANGED_BY_5. From 2: as converter 4 took it (no image left out "in another
  // orientation"), and not one of those.
  const by5 = "converter 5 changed only how two parts of a series over the same range are grouped, and grouped all 534 copied series of the six databases as 4 did but the two it lists (the trial of 2026-12-12, by the number of images and the kind of each volume)";
  if (converter === 4) return by5;
  if (converter === 2 && Array.isArray(leftOut) && !leftOut.some((x) => String(x).includes("in another orientation"))) {
    return `converters 3 and 4 changed only what happens to images in another orientation, and it left out none; ${by5}`;
  }
  return undefined;
}

/** Where the old copies wait, kept aside when they are made again to be compared with the new ones (the copies taken as
 *  they are before 2026-12-13: their record holds one converter's number only), until tools/compare-remade-copies.ts has
 *  compared them, image by image, and removed them when every image matches. */
export const COPIES_TO_COMPARE = "SlicerAlbula-Zarr-Old";

/** THE NOTE OF A COPY MADE AGAIN TO COMPARE, for its "remade" event (the critic of the afternoon fixes, 2026-12-13, finding
 *  8: the event did not say where the old copy went): the old copy set aside, where, and why. Nothing when no old copy
 *  waits there (it could not be kept). */
export async function setAsideNote(root: string, series: string, why: string): Promise<string | undefined> {
  const there = await Deno.stat(`${root}/${COPIES_TO_COMPARE}/${series}.zarr/zarr.json`).then(() => true, () => false);
  return there ? `its old copy set aside in ${COPIES_TO_COMPARE}, to be compared with this one image by image (tools/compare-remade-copies.ts), then put in the Trash: ${why}` : undefined;
}

/** DOES THE COPIES' TABLE KEEP WHICH CONVERTER WROTE A COPY TAKEN AS IT IS (`made_by`, added on first use: provenance.ts
 *  acceptCopy)? */
export function hasMadeBy(db: DatabaseSync): boolean {
  return (db.prepare("PRAGMA table_info(copies)").all() as { name: string }[]).some((c) => c.name === "made_by");
}

/** Does the current converter, from a copy of `converter`, keep every volume at its place (adding at most after them), so a
 *  scene still names the same? From 2: the localizers in another orientation come after; from 3: the same volumes, named
 *  otherwise. */
export function addsAfter(converter: number | undefined): boolean {
  // Converter 5 splits only the series in CHANGED_BY_5, whose volumes move (no scene names them; checked 2026-12-12): not
  // "after"; from 2 or 3 as converter 4 had it.
  return CONVERTER === 5 && (converter === 2 || converter === 3);
}

/** The converter version a version 1 code name stands for, or undefined. */
export function converterOfCode(code: string | undefined): number | undefined {
  if (!code) return undefined;
  for (const [n, c] of Object.entries(CONVERTERS)) if (c.codes.includes(code)) return Number(n);
  return undefined;
}

/** What a series' files measure on disk: how many there are, their total size, the newest time, and a fingerprint of
 *  every file's name, size and time. `files` are the catalog's names, relative to the database folder. */
export interface SourceStamp { files: number; bytes: number; newestMs: number; fingerprint: string; missing: number }

export async function sourceStamp(folder: string, files: string[]): Promise<SourceStamp> {
  const root = folder.replace(/\/+$/, "");
  let bytes = 0, newestMs = 0, count = 0, missing = 0;
  const lines: string[] = [];
  // Sorted as version 1 sorted them (plain comparison of the names), so the fingerprint is the same.
  for (const f of [...files].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const st = await Deno.stat(f.startsWith("/") ? f : `${root}/${f}`).catch(() => null);
    if (!st) {
      lines.push(`${f}\tmissing`);
      missing++;
      continue;
    }
    const t = st.mtime?.getTime() ?? 0;
    count++;
    bytes += st.size;
    newestMs = Math.max(newestMs, t);
    lines.push(`${f}\t${st.size}\t${t}`);
  }
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lines.join("\n"))));
  return { files: count, bytes, newestMs, fingerprint: [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join(""), missing };
}

/** The folder of a series' working copy, relative to the database folder. */
export const COPY_FOLDER = "SlicerAlbula-Zarr";
export const copyPath = (series: string) => `${COPY_FOLDER}/${series}.zarr`;

export type CopyState =
  /** `accepted`: its row still says the earlier converter it counts as, which the current one would make the same
   *  (sameUnderNow): valid, and Check writes the current converter into the row (`acceptedWhy`: why, in words). */
  | { valid: true; accepted?: number; acceptedWhy?: string }
  /** `older`: the copy was made from the same files as they are now, only by an earlier converter: it still shows them
   *  as that converter made it, so it may be opened when a new copy cannot be made (critic of stage 1 as a whole,
   *  finding 1: a scan that opened before the converter moved must not be refused after it). */
  | { valid: false; why: string; absent?: boolean; older?: { converter: number; frames: number };
      /** The copy on disk and how many volumes it has (its own group record), whenever there is one with a row: the guard
       *  of R10 compares a new copy with it, whatever the reason for remaking (second round, finding 1). */
      present?: { frames: number };
      /** Made again only to compare: a copy taken as it is before its row kept the converter that wrote it. The old copy
       *  is kept aside (COPIES_TO_COMPARE) while the new one is made. */
      compare?: true };

/** Is the series' working copy valid? Read from the record file's recipe, the files on disk now, and the copy's
 *  presence. Says why not, in plain words. */
export async function copyState(db: DatabaseSync, folder: string, series: string): Promise<CopyState> {
  const r = db.prepare(`SELECT converter, files, bytes, newest_ms, fingerprint, frames${hasMadeBy(db) ? ", made_by" : ""} FROM copies WHERE series = ?`).get(series) as
    { converter: number; files: number; bytes: number; newest_ms: number; fingerprint: string; frames: number; made_by?: number | null } | undefined;
  const there = await Deno.stat(`${folder}/${copyPath(series)}/zarr.json`).then(() => true, () => false);
  if (!r || !there) return { valid: false, why: "this series has no working copy yet", absent: true };
  // THE COPY'S OWN RECORD: which converter made it and its volumes. A copy put in place whose row was never written (the
  // program stopped in between) is not taken for the old one (second round, finding 5).
  let disk: { converter?: number; frames?: number; leftOut?: unknown } = {};
  try {
    const g = JSON.parse(await Deno.readTextFile(`${folder}/${copyPath(series)}/zarr.json`))?.attributes?.albula;
    disk = { converter: converterOfCode(g?.code), frames: Array.isArray(g?.frames) ? g.frames.length : undefined, leftOut: g?.leftOut };
  } catch { /* unreadable: judged below as the row says, and Check reads its pieces */ }
  const present = { frames: disk.frames ?? r.frames };
  // WHICH CONVERTER WROTE IT, AS THE ROW SAYS: `made_by` for a copy taken as it is, else the converter it counts as. The
  // copy's own label must say the same, or it is not the copy recorded. A copy taken before the row kept `made_by` (its row
  // the current converter, its label an earlier one the current one would make the same) is made again to be compared
  // (Ron, 2026-12-13: "A"), its old copy kept aside.
  const madeBy = typeof r.made_by === "number" ? r.made_by : r.converter;
  const unrecorded = disk.converter !== undefined && disk.converter !== madeBy;
  const takenBefore = unrecorded && r.made_by == null && r.converter === CONVERTER && sameUnderNow(disk.converter!, disk.leftOut, series);
  // A copy of what the row counts as, which the current converter would make the same: valid, and taken by Check.
  const sameWhy = r.converter !== CONVERTER ? sameUnderNowWhy(r.converter, disk.leftOut, series) : undefined;
  const files = (db.prepare("SELECT file FROM images WHERE series = ?").all(series) as { file: string }[]).map((x) => x.file);
  if (!files.length) return { valid: false, why: "the series is no longer in the catalog", present };
  const now = await sourceStamp(folder, files);
  const changed = now.missing ? `${now.missing} of its files are missing`
    : now.files !== r.files ? `${r.files} files then, ${now.files} now`
    : now.bytes !== r.bytes ? `${r.bytes} bytes then, ${now.bytes} now`
    : now.newestMs !== r.newest_ms ? "a file's time changed"
    : now.fingerprint !== r.fingerprint ? "a file's size or time changed, though the totals did not"
    : null;
  if (changed) return { valid: false, why: `the series' files changed since its working copy was made (${changed})`, present };
  if (takenBefore) return { valid: false, why: `it was taken as it is from converter ${disk.converter} by converter ${r.converter} without its images compared; made again to compare them (Ron, 2026-12-13: "A")`, present, compare: true };
  if (unrecorded) return { valid: false, why: `its working copy on disk is not the one recorded (made by converter ${disk.converter}; recorded as ${madeBy})`, present };
  // The files as they were; only the converter moved (a later one than this Albula's is not trusted to read either), unless
  // the current one would make it the same.
  if (sameWhy) return { valid: true, accepted: r.converter, acceptedWhy: sameWhy };
  if (r.converter !== CONVERTER) {
    return { valid: false, why: `its working copy was made by ${r.converter < CONVERTER ? "an earlier" : "a later"} converter (version ${r.converter}; now ${CONVERTER})`, present, ...(r.converter < CONVERTER ? { older: { converter: r.converter, frames: present.frames } } : {}) };
  }
  return { valid: true };
}

/**
 * THE WORK THAT LIES ON A SERIES (ONE-COPY-STAGE-1.md section 2, R10; critic of stage 1 as a whole, finding 3): series made
 * from it (segmentations, crops: `made_from`), saved scenes that name it, and scenes' unsaved work that names it. A copy
 * whose number of volumes would change is not remade over such work: the old copy is kept until the person decides.
 * In plain words, one line each kind; nothing when there is none.
 */
export function workOn(db: DatabaseSync, series: string, segmentations: Map<string, Set<string>> = new Map()): string[] {
  const has = (t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const out: string[] = [];
  const children = new Set((db.prepare("SELECT child FROM made_from WHERE parent = ? AND kind <> 'note'").all(series) as { child: string }[]).map((r) => r.child));
  if (children.size) out.push(`${children.size} series made from it`);
  // Segmentations lying on it that no `made_from` row names (found or taken in with their scan; their working copies say
  // which scan: label-copies.ts segmentationsByScan; second round, finding 1).
  const lying = [...(segmentations.get(series) ?? [])].filter((s) => !children.has(s)).length;
  if (lying) out.push(`${lying} segmentation${lying === 1 ? "" : "s"} lying on it`);
  // A scene's document is its JSON text: a scene names a series by its UID.
  const scenes = has("scenes") ? (db.prepare("SELECT COUNT(*) AS n FROM scenes WHERE instr(CAST(document AS TEXT), ?) > 0").get(series) as { n: number }).n : 0;
  if (scenes) out.push(`${scenes} saved scene${scenes === 1 ? "" : "s"} showing it`);
  const work = has("scene_work") ? (db.prepare("SELECT COUNT(DISTINCT scene) AS n FROM scene_work WHERE instr(CAST(document AS TEXT), ?) > 0").get(series) as { n: number }).n : 0;
  if (work) out.push(`unsaved work of ${work} scene${work === 1 ? "" : "s"} showing it`);
  return out;
}

/** Can the database's folder be written? A file made and removed in it (as label-copies.ts asks for its own folder): a
 *  database on a disk or share that may only be read is not remade over and over (critic of stage 1 as a whole, finding 4). */
export async function canWriteFolder(root: string): Promise<boolean> {
  const probe = `${root}/.albula-probe-${crypto.randomUUID().slice(0, 8)}`;
  try {
    await Deno.writeTextFile(probe, "");
    await Deno.remove(probe);
    return true;
  } catch {
    await Deno.remove(probe).catch(() => {});
    return false;
  }
}
