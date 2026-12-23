// A DATABASE PLACE ALBULA'S SERVER WAS NOT ALLOWED TO WRITE, AND WHY (the critic of 2026-12-13, comma and SEG reader,
// finding 4). What starts the server (Albula's tools/server-limits.ts) leaves off its write list a place it cannot name to
// Deno or the Mac's sandbox (commas in two unrelated folders, a comma folder reached through a link, written with other
// capital letters or a doubled slash, or not made yet), and tells the server which and why: ALBULA_NOT_WRITABLE, a list of
// { place, why } in JSON. Said before only in the terminal or the Dock app's log; Check said the folder "cannot be written
// (a disc, a stick or a shared folder that may only be read)", which was not the reason. Check says this reason instead.
//
// A Windows path is compared with its backslashes as written, and without regard to letter case (the critic of 2026-12-13,
// morning fixes, finding 7: only "/" was taken as a separator, so a database inside a refused folder was not found there
// and Check gave the old reason), as tools/server-limits.ts reads one.
//
// Runs in Deno only (the app's server).

/** The variable the server is told the refused places in (the name tools/server-limits.ts writes). */
export const NOT_WRITABLE = "ALBULA_NOT_WRITABLE";

/** Why the server may not write in the database at `folder` (a full path), when what started it said so; else nothing.
 *  `told`: the variable's value (the environment's, by default). A place refused may be the database or a folder of
 *  databases holding it; compared as given and as it really is. */
export function whyNotWritable(folder: string, told: string | undefined = Deno.env.get(NOT_WRITABLE)): string | undefined {
  if (!told) return undefined;
  let list: { place?: unknown; why?: unknown }[];
  try { list = JSON.parse(told); } catch { return undefined; }
  if (!Array.isArray(list)) return undefined;
  const real = (p: string) => { try { return Deno.realPathSync(p); } catch { return p; } };
  const forms = (p: string) => [...new Set([p, real(p)].map(plain))];
  const here = forms(folder);
  for (const r of list) {
    if (typeof r?.place !== "string" || typeof r.why !== "string") continue;
    for (const p of forms(r.place)) if (here.some((h) => h === p || h.startsWith(`${p}/`))) return r.why;
  }
  return undefined;
}

/** A path as compared here: no separator at its end; a Windows path (a drive letter, or a server's share) with "/" for
 *  "\\" and in small letters, as Windows does not tell capitals apart in a path. */
function plain(p: string): string {
  const win = /^[A-Za-z]:[\\/]/.test(p) || /^\\\\[^\\]/.test(p);
  const q = win ? p.replaceAll("\\", "/").toLowerCase() : p;
  return q.length > 1 ? q.replace(/\/+$/, "") : q;
}
