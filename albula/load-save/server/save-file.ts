// SAVE › AS A FILE…, THE SERVER'S HALF: a file the page made (a volume as NRRD or NIfTI) written at the top of the person's
// Downloads folder. Ron, 2026-11-14: "add my iCloud Downloads folder to the places the server may write" -- the browser's
// own download (what 3b was built with) puts the file wherever the browser saves, and the page cannot tell whether it
// got there. Where: settings.ts downloadsFolder (iCloud Drive's Downloads when this Mac has it, else Downloads; version
// 1's desktop/pictures.ts placeFolder, Ron 2026-09-20: "Please use the icloud downloads"). The folder is on the server's
// write list (the build's tools/server-limits.ts, downloadsProblem).
//
// Version 1's rules (desktop/pictures.ts handlePictureRequest), kept:
//   - the top of Downloads, no subfolder ("We would like the first time user not to get lost. They don't read.");
//   - a plain file name only, never a path: anything else is refused, not resolved;
//   - never over an earlier file: "name 2.ext", "name 3.ext", as the Finder does;
//   - streamed to a part file and put under its name when whole: a gigabyte never sits in the server's memory, and a
//     broken upload leaves no half file under the real name.
// What the wall allows (critic 2026-11-14 afternoon, finding 2): in Downloads the sandbox lets the server MAKE NEW FILES
// only; a file already there cannot be changed, renamed or deleted by it (tools/server-limits.ts createOnly). The part
// file is hidden and Albula's own (`.albula-<name>.part`), the one kind it may write and remove there.

import { isPlainVolumeName } from "../shared/file-name.ts";

/** An error already in plain words: passed to the person unchanged (plainError below). */
export class AlbulaWords extends Error {
  constructor(m: string) { super(m); this.name = "AlbulaWords"; }
}

/** A working copy that could not be read whole (a piece missing, not unpacking, or not the piece its sha256 names:
 *  core/zarr-copy.ts readCopySlabs), said with what to do (critic 2026-11-15 night, finding 7: the advice was the same
 *  for a scan only looked at, which is in no database). A scan of a database: the maintenance check makes a damaged copy
 *  again from the original files when they are there (database/server/check.ts copyDamage, SlicerLive 84f0569). A scan only
 *  looked at: opening its file again makes a new copy. What was wrong goes to the server's log; on screen no paths. */
export const damagedCopy = (e: unknown, lookedAt = false) => {
  console.error(`Save as file…: the working copy could not be read: ${String((e as Error)?.message ?? e)}`);
  return new AlbulaWords(lookedAt
    ? "Albula's stored copy of this scan is damaged, so the file was not saved. Open the file again (Albula makes a new copy of it), then save it."
    : "Albula's stored copy of this scan is damaged, so the file was not saved. Check this database, under Manage databases, makes the copy again from the original files if they are still there; then save it again.");
};

export interface Saved { name: string; path: string; bytes: number; folder: string; inICloud: boolean }

/** The hidden part file a name is written through: Albula's own, the only kind of file in Downloads the server may write
 *  to or remove (the sandbox's rule, tools/server-limits.ts createOnly). */
const partOf = (folder: string, file: string) => `${folder}/.albula-${file}.part`;

/** A place said from the home folder on ("~/Downloads"), not as the whole path (critic 2026-11-15 save as, finding 7). */
const shown = (p: string) => { const h = Deno.env.get("HOME") ?? ""; return h && p.startsWith(`${h}/`) ? `~${p.slice(h.length)}` : p; };

const plainError = (folder0: string, e: unknown): Error => {
  const folder = shown(folder0);
  const err = e as Error;
  if (err.name === "AlbulaWords") return err; // already in plain words (save-as.ts)
  if (err.name === "PermissionDenied" || err.name === "NotCapable" || /Operation not permitted|Requires write access/.test(err.message)) {
    return new Error(`Albula may not write in ${folder}, so the file was not saved. Albula writes only in your Downloads folder (iCloud Drive's when your Mac has it).`);
  }
  if (err.name === "NotFound") return new Error(`The folder ${folder} is not there, so the file was not saved.`);
  return new Error(`The file could not be written (${err.message}).`);
};

/** Writes `body` as `name` at the top of `folder`; throws with plain words when it cannot. NEVER OVER A FILE THERE, at the
 *  start or at the end: the part file is made new (two saves of one name at once each get their own name), and the
 *  finished file is linked under its name, which fails rather than replaces (critic 2026-11-14 afternoon, findings 5 and
 *  6: a part file left by a stopped server blocked the name for good; a second save of a name failed with the system's
 *  words; a file arriving meanwhile would have been replaced). */
export async function saveFile(folder: string, name: string, body: ReadableStream<Uint8Array> | null): Promise<Saved> {
  if (!isPlainVolumeName(name)) throw new Error(`“${name}” is not a plain file name for a volume.`);
  if (!body) throw new Error("The file was empty.");
  if (!(await Deno.stat(folder).then((s) => s.isDirectory, () => false))) throw new Error(`The folder ${shown(folder)} is not there, so the file was not saved.`);
  const dot = /\.(nii\.gz|[A-Za-z0-9]+)$/.exec(name)?.index ?? name.length;
  const nth = (n: number) => n === 1 ? name : `${name.slice(0, dot)} ${n}${name.slice(dot)}`;
  // A name is taken by a file, or by iCloud Drive's stand-in for a file kept only in the cloud (`.<name>.icloud`).
  const there = (p: string) => Deno.lstat(p).then(() => true, () => false);
  const taken = async (f: string) => await there(`${folder}/${f}`) || await there(`${folder}/.${f}.icloud`);
  // The part file: the first name free both as a file and as a part file, made new (an existing one is never written).
  let n = 1, f: Deno.FsFile | undefined;
  for (; !f; n++) {
    if (n >= 1000) throw new Error(`There are already 999 files named like ${name} in Downloads.`);
    if (await taken(nth(n))) continue;
    try {
      f = await Deno.open(partOf(folder, nth(n)), { write: true, createNew: true });
    } catch (e) {
      if ((e as Error).name === "AlreadyExists") continue; // another save of this name, or one a stopped server left
      throw plainError(folder, e);
    }
  }
  n--;
  const part = partOf(folder, nth(n));
  let bytes = 0;
  try {
    await body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(c, ctl) { bytes += c.byteLength; ctl.enqueue(c); } })).pipeTo(f.writable);
  } catch (e) {
    await Deno.remove(part).catch(() => {});
    throw plainError(folder, e);
  }
  // The finished file under its name: linked, which never replaces; a name taken meanwhile gives the next one.
  for (;; n++) {
    if (n >= 1000) { await Deno.remove(part).catch(() => {}); throw new Error(`There are already 999 files named like ${name} in Downloads.`); }
    try {
      await Deno.link(part, `${folder}/${nth(n)}`);
      break;
    } catch (e) {
      if ((e as Error).name === "AlreadyExists") continue;
      await Deno.remove(part).catch(() => {});
      throw plainError(folder, e);
    }
  }
  await Deno.remove(part).catch(() => {});
  return { name: nth(n), path: `${folder}/${nth(n)}`, bytes, folder, inICloud: folder.includes("/Mobile Documents/com~apple~CloudDocs/") };
}

/**
 * A SCAN OF MANY FILES (DICOM; Ron, 2026-11-15: "A", one folder at the top of Downloads named after the scan): a hidden part
 * folder of Albula's own (`.albula-<name>.part`), filled by `fill`, renamed to `name` when whole (the next name, "name
 * 2", when one is there; iCloud's stand-ins count); one that failed is removed with what is in it. Never a folder or
 * file already there. The sandbox lets the server write and remove only inside its own part folder there.
 */
export async function saveFolder(folder: string, name: string, fill: (dir: string) => Promise<{ files: number; bytes: number }>): Promise<Saved & { files: number }> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes("..")) throw new Error(`“${name}” is not a plain name for a folder.`);
  if (!(await Deno.stat(folder).then((s) => s.isDirectory, () => false))) throw new Error(`The folder ${shown(folder)} is not there, so nothing was saved.`);
  const there = (p: string) => Deno.lstat(p).then(() => true, () => false);
  const nth = (n: number) => n === 1 ? name : `${name} ${n}`;
  const taken = async (f: string) => await there(`${folder}/${f}`) || await there(`${folder}/.${f}.icloud`);
  let n = 1, part = "";
  for (;; n++) {
    if (n >= 1000) throw new Error(`There are already 999 folders named like ${name} in Downloads.`);
    if (await taken(nth(n))) continue;
    part = partOf(folder, nth(n));
    try {
      await Deno.mkdir(part);
      break;
    } catch (e) {
      if ((e as Error).name === "AlreadyExists") continue;
      throw plainError(folder, e);
    }
  }
  let got: { files: number; bytes: number };
  try {
    got = await fill(part);
  } catch (e) {
    await Deno.remove(part, { recursive: true }).catch(() => {});
    throw plainError(folder, e);
  }
  // Renamed when whole, under the first free name (checked just before; a rename over a folder of the person's would be
  // refused by the sandbox, and then the next name is tried).
  for (;; n++) {
    if (n >= 1000) { await Deno.remove(part, { recursive: true }).catch(() => {}); throw new Error(`There are already 999 folders named like ${name} in Downloads.`); }
    if (await taken(nth(n))) continue;
    try {
      await Deno.rename(part, `${folder}/${nth(n)}`);
      break;
    } catch (e) {
      if (await taken(nth(n))) continue;
      await Deno.remove(part, { recursive: true }).catch(() => {});
      throw plainError(folder, e);
    }
  }
  return { name: nth(n), path: `${folder}/${nth(n)}`, bytes: got.bytes, files: got.files, folder, inICloud: folder.includes("/Mobile Documents/com~apple~CloudDocs/") };
}

/** Albula's part files and part folders left in `folder` by a server that stopped mid-save, older than an hour: removed at a start. */
export async function clearStaleParts(folder: string): Promise<void> {
  try {
    for await (const e of Deno.readDir(folder)) {
      if (!(e.isFile || e.isDirectory) || !/^\.albula-.*\.part$/.test(e.name)) continue; // part files and part folders
      const st = await Deno.lstat(`${folder}/${e.name}`).catch(() => undefined);
      if (st?.mtime && Date.now() - st.mtime.getTime() > 3_600_000) await Deno.remove(`${folder}/${e.name}`, { recursive: e.isDirectory }).catch(() => {});
    }
  } catch { /* the folder not there or not readable: nothing to clear */ }
}
