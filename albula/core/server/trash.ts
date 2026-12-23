// THE MAC'S TRASH, THE CORE'S (Albula version 2; Ron, 2026-11-17, 12:15, "A, your recommendation": moving to the Trash is
// the core's, the Mac's Trash being nothing medical; critic qa/2026-11-17-module-switching.md finding 5: Load / Save was
// handed the database module's way to the Trash by server.ts, around the catalog). Runs in Deno. Moved here from
// database/server/retire.ts, which uses it from here; server.ts hands it to the modules that need it (tests a stand-in).

import { PROGRAMS } from "../../programs.ts";

export type Trash = (path: string) => Promise<void>;

/** The macOS Trash, through the system's own command (Put Back works). As version 1 (desktop/archive.ts): a path still
 *  there afterwards is a failure whatever the command said, and the command gets at most 60 seconds. */
export const macTrash: Trash = async (path) => {
  // FOR TESTS ONLY: ALBULA_TRASH_FOLDER names a folder that stands in for the Trash, so a test of the running server never
  // puts anything in the person's real Trash (critic 2026-11-13 night, finding 8). What goes there is moved, as the Trash
  // command moves it.
  const standIn = Deno.env.get("ALBULA_TRASH_FOLDER");
  if (standIn) {
    await Deno.mkdir(standIn, { recursive: true });
    await Deno.rename(path, `${standIn}/${crypto.randomUUID().slice(0, 8)} ${path.split("/").pop()}`);
    return;
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 60_000);
  let said = "";
  try {
    const r = await new Deno.Command(PROGRAMS.trash, { args: [path], stdout: "null", stderr: "piped", signal: ac.signal }).output();
    said = new TextDecoder().decode(r.stderr).trim();
  } catch (e) {
    said = (e as Error).message;
  } finally {
    clearTimeout(timer);
  }
  if (await Deno.lstat(path).then(() => true, () => false)) throw new Error(`${path} could not be put in the Trash${said ? `: ${said}` : ""}`);
};
