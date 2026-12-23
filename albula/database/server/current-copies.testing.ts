// THE TESTS' SAMPLE DATABASE WITH COPIES OF TODAY'S CONVERTER (stage 1 of the single copy: the converter's number moved to 2,
// so the version 1 fixture's copies, recorded by the move with converter 1, are stale by design, as every database's are
// until the remake at the start Ron chooses). Tests that need valid copies remake them once after the move, as that start
// will: each series with a copy row of an earlier converter, through the one writer (copyOnEntry).

import { openRecord } from "./record.ts";
import { CONVERTER } from "./copies.ts";
import { copyOnEntry } from "./write.ts";

/** Remakes every copy of an earlier converter in the database at `db` (a folder); returns how many. */
export async function remakeCopies(db: string): Promise<number> {
  const rec = openRecord(db);
  const stale = rec.prepare("SELECT c.series, COALESCE(s.modality, '') AS modality FROM copies c LEFT JOIN series s ON s.uid = c.series WHERE c.converter <> ?").all(CONVERTER) as { series: string; modality: string }[];
  const files = new Map(stale.map((x) => [x.series, (rec.prepare("SELECT file FROM images WHERE series = ?").all(x.series) as { file: string }[]).map((r) => r.file)]));
  rec.close();
  for (const x of stale) {
    const r = await copyOnEntry(db, x.series, x.modality, files.get(x.series)!);
    if (!r.made) throw new Error(`the test database's copy of ${x.series} could not be made again: ${"why" in r ? r.why : ""}`);
  }
  return stale.length;
}

/** Every database under `dbs` (a databases folder), each remade. */
export async function remakeAllCopies(dbs: string): Promise<void> {
  for await (const e of Deno.readDir(dbs)) if (e.isDirectory && !e.name.startsWith(".")) await remakeCopies(`${dbs}/${e.name}`).catch((err) => { if (!/no such file|not found|unable to open/i.test(String(err))) throw err; });
}
