// WHERE A PROGRAM ALBULA STARTS MAY WRITE, WHATEVER THE FOLDER IS CALLED (Ron, 2026-12-12, the comma asked again with its
// premise corrected: "b"; 18:41: "Every program Albula starts with a place to write is started in the folder above that
// place"; 2026-12-13, about 07:33, "b" again, applied to every program, not only with a comma). Deno reads
// `--allow-write=a,b` as a list, so a comma anywhere in the place's path ended it, and a database whose folder path held a
// comma got no copies (TODO-REVIEW-2026-12-12 A7). A doubled comma is no escape on Deno 2.9.9 ("Empty path is not
// allowed", tried 2026-12-12). So every such program is started in the folder that holds its place, and the place is named
// relative to it: the labels' copy program's way since 11-15 (database/server/label-copies.ts). Tried under a folder named
// "db,x": the program wrote inside its place and was refused outside it. Albula's own server, which has several places,
// does the same from the folder whose name holds the comma (tools/server-limits.ts in Albula's folder).
//
// The place's own last name is Albula's (a copies folder, a staging or scratch folder named with a random part), never a
// person's. Should it hold a comma, the program starts in the place itself, named "." (read by Deno 2.9.9, tried
// 2026-12-13): nothing is refused.

/**
 * How to start a program that may write only into `place`: in the folder that holds the place, the flag naming the place
 * relatively (or, when the place's own name holds a comma, in the place itself, named "."). Deno resolves that against the
 * working folder as the system gives it, without links (macOS's /var is /private/var, and the databases folder is often
 * reached through a link), while a path written by the program is checked as written: so `toReal` turns a path under the
 * starting folder into the same path without links, for the paths handed to the program. The starting folder must exist.
 */
export function writePlace(place: string): { cwd: string; flag: string; toReal: (path: string) => string } {
  const p = place.replace(/[\\/]+$/, "");
  const cut = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  const name = cut >= 0 ? p.slice(cut + 1) : p;
  if (!name) throw new Error(`Albula cannot let a program write into “${place}”: it names no folder.`);
  // Its own name with a comma: started in the place itself.
  const inside = name.includes(",");
  const parent = inside ? p : cut > 0 ? p.slice(0, cut) : cut === 0 ? p.slice(0, 1) : ".";
  const real = Deno.realPathSync(parent);
  const toReal = (x: string) => x === parent ? real : x.startsWith(parent + "/") || x.startsWith(parent + "\\") ? real + x.slice(parent.length) : x;
  return { cwd: real, flag: `--allow-write=${inside ? "." : name}`, toReal };
}

/** A job for such a program with every path in it turned by `toReal` (strings at any depth; the rest as it was). */
export function realJob<T>(job: T, toReal: (path: string) => string): T {
  return JSON.parse(JSON.stringify(job), (_k, v) => typeof v === "string" ? toReal(v) : v) as T;
}

/**
 * How to let a program Albula starts start `program` in turn (the converter's program starts dcm2niix: database/server/
 * convert.ts). Deno reads `--allow-run=a,b` as a list too, so a program kept under a folder whose path holds a comma
 * (Albula's own folder moved there; Ron: "Nothing should break if I move the top folder"; critic 2026-12-13, finding 1)
 * is named by its file name, and its folder is put first on the PATH the starting program gets: Deno finds the name there
 * and allows that path, which is the path the program is started by (tried with Deno 2.9.9). Without a comma nothing
 * changes. A program whose own name holds a comma is refused in plain words.
 */
export function runPermission(program: string): { flag: string; env?: { PATH: string } } {
  if (!program.includes(",")) return { flag: `--allow-run=${program}` };
  const cut = Math.max(program.lastIndexOf("/"), program.lastIndexOf("\\"));
  const folder = program.slice(0, Math.max(cut, 1)), name = program.slice(cut + 1);
  if (!name || name.includes(",")) throw new Error(`Albula cannot let a program start “${name}”: its name holds a comma.`);
  const path = Deno.env.get("PATH");
  return { flag: `--allow-run=${name}`, env: { PATH: [folder, ...(path ? [path] : [])].join(Deno.build.os === "windows" ? ";" : ":") } };
}
