// THE SCRATCH PLACE, the database module's (Albula version 2; decided 2026-11-13: a scan only looked at reaches the
// screen through a scratch working copy "made by the database module and dropped when Albula quits"; moved here from Load
// / Save on 2026-11-16, SERVER-CORE.md item 3). Runs in Deno.
//
// It is a database-shaped folder of its own (a record file and a copies folder) in the Mac's temporary
// folder ($TMPDIR/albula, core/server/temporary.ts scratchTop; Ron, 2026-11-13: as haversack and Slicer do, not the settings folder),
// one per running server (its name carries the process and a random part, so a reused process number never takes over
// an old one), gone when the server stops however it is stopped (Ctrl-C, closing its Terminal, a quit). Its server
// touches a file in it every two minutes; one not touched for ten minutes belongs to a server that is gone and is removed
// when a server starts. It holds working copies and dropped files only: a disc only looked at stays on the disc. It is
// never on the list of databases. The page names it "~scratch".
// Load / Save asks for it (the place, a dropped file kept in it) through the core's catalog of services (offers.ts); the
// database module serves its working copies under that name like any database's (addresses.ts).

import { scratchTop } from "../../core/server/temporary.ts";
import { COPY_FOLDER } from "./copies.ts";
import { createRecord, RECORD_FILE } from "./record.ts";
import { localStamp } from "../../core/local-time.ts";

export { SCRATCH } from "../shared/scratch-name.ts";

let scratch: string | undefined;

/** The scratch places left by servers that are gone (not touched for ten minutes) are removed; called at start. */
export async function clearScratchLeftovers(): Promise<number> {
  const top = scratchTop();
  let n = 0;
  try {
    for await (const e of Deno.readDir(top)) {
      if (!e.isDirectory || !/^scratch-/.test(e.name) || `${top}/${e.name}` === scratch) continue;
      const touched = (await Deno.stat(`${top}/${e.name}/alive`).catch(() => null))?.mtime?.getTime() ?? 0;
      if (Date.now() - touched > 10 * 60_000) { await Deno.remove(`${top}/${e.name}`, { recursive: true }).catch(() => {}); n++; }
    }
  } catch { /* no scratch folder yet */ }
  // A SCENE'S FILE LEFT BY A SERVER THAT STOPPED while it was made or copied (scene-file.ts; critic 2026-11-20, piece 8b,
  // finding 9): removed once an hour old.
  try {
    for await (const e of Deno.readDir(`${top}/scene-files`)) {
      const p = `${top}/scene-files/${e.name}`;
      const m = (await Deno.stat(p).catch(() => null))?.mtime?.getTime() ?? 0;
      if (e.isFile && Date.now() - m > 60 * 60_000) { await Deno.remove(p).catch(() => {}); n++; }
    }
  } catch { /* none */ }
  return n;
}

/** The scratch place of this server if it was made; a read never makes it (critic 2026-11-13 night, finding 10). */
export function scratchIfMade(): string | undefined {
  return scratch;
}

/** Is this folder a scratch place (this server's or another's), by where it is and its name? For the words said to the
 *  person ("Reading scans to look at", not the folder's name). */
export function isScratchFolder(folder: string): boolean {
  const f = folder.replace(/\/+$/, ""), name = f.split("/").pop() ?? "";
  if (!/^scratch-/.test(name)) return false;
  const top = scratchTop();
  const real = (p: string) => { try { return Deno.realPathSync(p); } catch { return p; } };
  return f.slice(0, f.length - name.length - 1) === top || real(f.slice(0, f.length - name.length - 1)) === real(top);
}

/** The scratch place of this server, made at the first need. */
export async function scratchFolder(): Promise<string> {
  if (scratch) return scratch;
  const top = scratchTop();
  await Deno.mkdir(top, { recursive: true });
  const f = `${top}/scratch-${Deno.pid}-${crypto.randomUUID().slice(0, 8)}`;
  await Deno.mkdir(`${f}/${COPY_FOLDER}`, { recursive: true });
  createRecord(`${f}/${RECORD_FILE}`).close();
  const touch = () => Deno.writeTextFile(`${f}/alive`, localStamp()).catch(() => {});
  await touch();
  alive = setInterval(touch, 2 * 60_000);
  Deno.unrefTimer(alive as unknown as number);
  scratch = f;
  return f;
}
let alive: ReturnType<typeof setInterval> | undefined;

/** The same, at once (when the program is ending and cannot wait). */
export function dropScratchNow(): void {
  if (alive !== undefined) clearInterval(alive);
  if (scratch) try { Deno.removeSync(scratch, { recursive: true }); } catch { /* gone already */ }
  scratch = undefined;
}

/** The scratch place goes when the server stops: everything in it is a working copy or a page's upload, made again on
 *  demand. (Not to the Trash: nothing in it is the person's.) */
export async function dropScratch(): Promise<void> {
  if (alive !== undefined) clearInterval(alive);
  if (scratch) await Deno.remove(scratch, { recursive: true }).catch(() => {});
  scratch = undefined;
}

/** A file a page dropped, kept in the scratch place (its own folder, its name the file's own last part, made plain);
 *  its path. */
export async function keepDroppedFile(name: string, body: ReadableStream<Uint8Array>): Promise<string> {
  const plain = name.split(/[\\/]/).pop()!.replace(/[\x00-\x1f]/g, "").replace(/^\.+/, "") || "file";
  const dir = `${await scratchFolder()}/uploads/${crypto.randomUUID()}`;
  await Deno.mkdir(dir, { recursive: true });
  const f = await Deno.open(`${dir}/${plain}`, { write: true, createNew: true });
  await body.pipeTo(f.writable);
  return `${dir}/${plain}`;
}
