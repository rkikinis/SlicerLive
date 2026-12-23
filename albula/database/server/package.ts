// "WHAT IS THIS FOLDER?" AND TAKING IN A WHOLE DATABASE FOLDER (step 2, STEP-2.md item 7). Moved from version 1's
// desktop/package-open.ts (Ron, 2026-10-13: one window for opening a packaged scene or a whole database folder; a whole
// database folder is "move or copy into the albula databases folder. User decides, move is the default").
//   - `inspectFolder`: a database (version 2's record file, or version 1's catalog), a packaged scene
//     (`<name>.albula/`: scene.mrson.json and dicom/), or neither; nothing is changed.
//   - `bringDatabase`: the folder into the databases folder, by renaming on the same disk, else copied (and for a move
//     the original removed only after the copy is complete); never over an existing folder. A version 1 database is
//     then moved by the same move as the six (STEP-2.md item 4), with the shared file from beside where it was, so its
//     scenes, records and description come with it.
// A scene packaged as a folder (version 1's form) is recognized and said to be one; it is not opened. A scene shared as one
// file (step 5 piece 8b) opens with Load / Save's Files… (piece 8c).

import { hasRecord, meta, openRecord, realFolder } from "./record.ts";
import { moveDatabase, SHARED_FILE, SLICER_CATALOG } from "./move.ts";
import { listDatabases, type Places } from "./database.ts";
import { seriesNamedByScene } from "./write.ts";

// The server runs without fetching libraries (step 3a: it imports this file now), so two small functions of the standard
// library's are written here: two folder names joined, and a folder copied with its files' times.
const join = (a: string, b: string) => `${a.replace(/\/+$/, "")}/${b.replace(/^\/+/, "")}`;

/** `from` copied to `to` (which must not exist): folders, files with their times, links as links (as @std/fs copy with
 *  preserveTimestamps). */
async function copy(from: string, to: string, _o: { preserveTimestamps: true }): Promise<void> {
  const st = await Deno.lstat(from);
  if (st.isSymlink) {
    await Deno.symlink(await Deno.readLink(from), to);
    return;
  }
  if (st.isDirectory) {
    await Deno.mkdir(to);
    for await (const e of Deno.readDir(from)) await copy(`${from}/${e.name}`, `${to}/${e.name}`, _o);
  } else {
    await Deno.copyFile(from, to);
  }
  if (st.atime && st.mtime) await Deno.utime(to, st.atime, st.mtime);
}

// What a folder is, and what bringing one in gives back: said in the module's declaration (Ron, 2026-11-17 morning).
import type { BroughtIn, Inspected } from "./declaration.ts";
export type { Inspected };

const exists = (p: string) => Deno.stat(p).then(() => true, () => false);

/** `where`: the database module's state (state.ts), required (Ron, 2026-11-17 morning). */
export async function inspectFolder(path: string, where: Places): Promise<Inspected> {
  const name = path.replace(/\/+$/, "").split("/").pop() ?? "";
  const v2 = hasRecord(path), v1 = !v2 && await exists(`${path}/${SLICER_CATALOG}`);
  if (v2 || v1) {
    let listedAs: string | null = null;
    const real = realFolder(path);
    for (const d of await listDatabases(where)) if ((() => { try { return realFolder(d.folder) === real; } catch { return false; } })()) listedAs = d.name;
    let shown = name;
    if (v2) {
      const db = openRecord(path);
      try {
        shown = (JSON.parse(meta(db, "description") ?? "{}") as { name?: string }).name ?? name;
      } catch { /* the folder's name */ } finally {
        db.close();
      }
    }
    return { kind: "database", version: v2 ? 2 : 1, name: shown, path, listedAs };
  }
  let scene: Record<string, unknown>;
  try {
    scene = JSON.parse(await Deno.readTextFile(join(path, "scene.mrson.json")));
  } catch {
    return { kind: "neither", name };
  }
  const series: string[] = [];
  try {
    for await (const e of Deno.readDir(join(path, "dicom"))) if (e.isDirectory) series.push(e.name);
  } catch { /* no dicom/ folder */ }
  return {
    kind: "package", name: String(scene.name ?? name.replace(/\.albula$/, "")), sceneUid: String(scene.uid ?? ""), sceneV: Number(scene.v ?? 0) || 0,
    // THE SCENE'S OWN SERIES ONLY (critic 2026-11-19, qa/2026-11-19-delete-guard.md, rerun R1): an add-on's block names
    // its series in its own words, and which of its strings are series is known only against a database. Not checked
    // against the receiving database, since a folder package is not opened (above); compared with the package's own
    // folders here, a tract set the package left out could never show as missing.
    sceneSeries: [...new Set(seriesNamedByScene(scene, () => false))], series: series.sort(),
    opensAt: "A scene packaged as a folder is not opened; a scene shared as one file opens with Load / Save, Files….",
  };
}

/** A rename refused because source and target are on different disks. */
function crossDevice(e: unknown): boolean {
  const m = String((e as Error)?.message ?? "");
  return (e as { code?: string })?.code === "EXDEV" || /cross-device|os error 18\b/i.test(m);
}

/**
 * A whole database folder into the databases folder. Returns where it now is. A version 1 database is moved to its
 * record file (the maintenance function's first run, the person's button "Check this database", then finishes it).
 */
/** Where a database of this name would go: in the databases folder, under its name made plain, numbered if taken.
 *  `where`: the database module's state (state.ts), required (Ron, 2026-11-17 morning). */
export async function whereItWouldGo(name: string, where: Places): Promise<string> {
  const parent = where.top;
  // Not beginning with "." (hidden) or "~" (the scratch place's name begins so: database/shared/scratch-name.ts; critic
  // 2026-11-16 overnight, finding 5: a database folder named "~scratch" brought in whole was listed, and every lookup of
  // it by name gave the scratch place).
  const base = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/^[.~]+/, "").replace(/[. ]+$/, "").trim() || "Database";
  // Not a folder there, nor the name of a database listed from elsewhere (one database per name, listDatabases).
  const listed = new Set((await listDatabases(where, { counts: false })).map((d) => d.name.toLowerCase()));
  let to = join(parent, base);
  for (let i = 2; await exists(to) || listed.has(to.split("/").pop()!.toLowerCase()); i++) to = join(parent, `${base} ${i}`);
  return to;
}

/** The bytes a folder holds (links not followed): what a copy of it takes. */
export async function folderSize(path: string): Promise<number> {
  let n = 0;
  for await (const e of Deno.readDir(path)) {
    if (e.isSymlink) continue;
    if (e.isDirectory) n += await folderSize(`${path}/${e.name}`);
    else if (e.isFile) n += (await Deno.stat(`${path}/${e.name}`).catch(() => ({ size: 0 }))).size;
  }
  return n;
}

/** `exactName`: the folder is named exactly `name` (already made plain by manage.ts folderNameFor), never given a number:
 *  refused in words when a folder of that name is there (critic 2026-11-15 night, finding 5: the copy-in typed "Work." and
 *  got "Work 2"). Otherwise a free name like the Finder's ("Name 2"), as Add from elsewhere has it. */
export async function bringDatabase(from: string, name: string, move: boolean, opts: { trash?: (path: string) => Promise<void>; exactName?: boolean; where: Places }): Promise<BroughtIn> {
  const parent = opts.where.top;
  await Deno.mkdir(parent, { recursive: true });
  const to = opts.exactName ? join(parent, name) : await whereItWouldGo(name, opts.where);
  if (opts.exactName && await Deno.lstat(to).then(() => true, () => false)) throw new Error(`A folder named “${name}” is already in the databases folder. Choose another name.`);
  const base = to.slice(parent.length + 1);
  const fromReal = realFolder(from);
  const parentReal = realFolder(parent);
  if (`${parentReal}/`.startsWith(`${fromReal}/`)) throw new Error("The database cannot go inside itself.");
  const v1 = !hasRecord(from) && await exists(`${from}/${SLICER_CATALOG}`);
  const shared = `${realFolder(`${fromReal}/..`)}/${SHARED_FILE}`;
  // The shared file is read from beside where it was; for a move it is copied aside first (it stays where it was too).
  const sharedCopy = v1 && await exists(shared) ? `${parentReal}/.${base}-${SHARED_FILE}.${crypto.randomUUID().slice(0, 8)}` : undefined;
  if (sharedCopy) await Deno.copyFile(shared, sharedCopy);
  // A move whose original could not go (critic 2026-11-13 night, finding 6: in the Mac's sandbox the server may not take
  // anything out of a folder it may not write in, so the Trash refuses the original there): the copy stands, and the
  // person is told the original is still where it was, never silently.
  let originalStays = false;
  try {
    let placed = false;
    if (move) {
      try {
        await Deno.rename(from, to);
        placed = true;
      } catch (e) {
        // NOT ALLOWED TO MOVE IT FROM WHERE IT IS (critic 2026-11-13, decisions' premises, item 3): the served app may
        // write only in the databases and settings folders, so a folder elsewhere cannot be renamed into them. As across
        // two disks: copied, the copy read back, the original to the Trash.
        if (!crossDevice(e) && !(e instanceof Deno.errors.NotCapable)) throw new Error(`The database could not be moved (${(e as Error).message}); is another program, such as Slicer, using it? Nothing was changed.`);
      }
    }
    if (!placed) {
      // COPIED INTO A HIDDEN FOLDER OF ITS OWN, PUT UNDER ITS NAME ONLY WHEN WHOLE (critic 2026-11-15 night,
      // qa/2026-11-15-night-code.md, findings 1 and 2): the copy went straight to its name, so a half-made copy was listed
      // as a database, and on failure the clean-up removed the folder under that name whoever had made it -- a rename to
      // the same name a moment earlier lost its database for good. Now a failure removes only the hidden folder this copy
      // made; the last step renames it into place, which macOS refuses when a folder there already holds anything, so of
      // two at once to one name the second fails and the first's database is untouched. (A hidden folder is not listed:
      // database.ts listing skips names starting with a period.)
      const making = `${parent}/.albula-copying-${crypto.randomUUID().slice(0, 8)}`;
      try {
        await copy(from, making, { preserveTimestamps: true });
      } catch (e) {
        await Deno.remove(making, { recursive: true }).catch(() => {});
        console.error(`Copying a database from ${from}: ${(e as Error).message}`);
        throw new Error("The database could not be copied (a file in it could not be read, or the disk is full); nothing was left behind.");
      }
      try {
        await Deno.rename(making, to);
      } catch {
        await Deno.remove(making, { recursive: true }).catch(() => {});
        throw new Error(`There is already a database named “${name}” (made a moment ago). Choose another name.`);
      }
      if (move) {
        // The original goes only after the copy is read back (every file there, the same size), and to the Trash, not
        // removed for good (critic 2026-11-12, build, finding 6; version 1 removed it).
        const sizes = async (root: string) => {
          const m = new Map<string, number>();
          const walk = async (d: string, rel: string) => {
            for await (const e of Deno.readDir(d)) {
              const r = rel ? `${rel}/${e.name}` : e.name;
              if (e.isDirectory) await walk(`${d}/${e.name}`, r);
              else if (e.isFile) m.set(r, (await Deno.stat(`${d}/${e.name}`)).size);
            }
          };
          await walk(root, "");
          return m;
        };
        const [a, b] = [await sizes(from), await sizes(to)];
        const whole = a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
        if (whole) await (opts.trash ?? (await import("./retire.ts")).macTrash)(fromReal).catch(() => { originalStays = true; });
        else originalStays = true;
      }
    }
    if (!v1) return { folder: to, ...(originalStays ? { originalStays } : {}) };
    const others = new Map<string, Set<string>>();
    for (const d of await listDatabases(opts.where)) {
      if (d.folder === to) continue;
      const db = openRecord(d.folder);
      try {
        others.set(d.name, new Set((db.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid)));
      } finally {
        db.close();
      }
    }
    // No shared file where it was: none is read (never the one beside its new place, which is another database's).
    return { folder: to, moved: await moveDatabase(to, to.split("/").pop()!, others, { sharedFile: sharedCopy ?? `${to}/.no-shared-file` }), ...(originalStays ? { originalStays } : {}) };
  } finally {
    if (sharedCopy) await Deno.remove(sharedCopy).catch(() => {});
  }
}
