// THE MEMORY GIVEN TO BIG JOBS, ONE ACCOUNT (step 5 pieces 8b and 8c; Ron, 2026-11-20, decision 3: before a scene's file is
// made or opened, the memory it needs is compared with the Mac's free memory). Making a scene's file and opening one both
// take it from here, so two at once do not both count the same free memory (critic 2026-11-20, piece 8c, finding 10).

import { PROGRAMS } from "../../programs.ts";

let given = 0;

/** The free memory the Mac has now, in bytes (the server is allowed this one reading: tools/server-limits.ts). */
function freeMemory(): number | undefined {
  try { return Deno.systemMemoryInfo().available; } catch { return undefined; }
}

/** Asks for `need` bytes: given (and `release` must be called when the job ends), or refused with the free memory there is
 *  (the Mac's free memory less what jobs running now were given). When the free memory cannot be read, given, and logged.
 *  `leave`: given only when that much more stays free besides. */
export function reserveMemory(need: number, what: string, o: { whenAlone?: boolean; leave?: number } = {}): { ok: true; release: () => void } | { ok: false; free: number; others: boolean } {
  const free = freeMemory();
  if (free === undefined) console.error(`${what}: the free memory could not be read; it goes ahead without that check`);
  // `whenAlone`: given all the same when no other job holds memory now, and counted, so the next one waits (the working
  // copies' converter: the critic of stage 1 as a whole, second round, finding 3).
  else if (free - given < need && o.whenAlone && given === 0) console.error(`${what}: it may need about ${gb(need)} and ${gb(free)} is free; nothing else holds memory, so it goes ahead`);
  else if (free - given < need) return { ok: false, free: Math.max(0, free - given), others: given > 0 };
  // `leave`: work in the background takes its share only when as much again stays free, for what the person asks meanwhile
  // (a background job's save leaves room for the person's own Save of the same size: the critic of the import job's step 2,
  // finding 7).
  else if (o.leave && free - given < need + o.leave) return { ok: false, free: Math.max(0, free - given), others: given > 0 };
  given += need;
  let done = false;
  return { ok: true, release: () => { if (!done) { done = true; given -= need; } } };
}

/** The memory given to jobs running now, in bytes (a test reads that a job that failed gave its share back). */
export function memoryGiven(): number { return given; }

export const gb = (b: number) => `${(b / 1e9).toFixed(1)} GB`;

/** Free bytes on the disk that holds `path` (the system's df, as load-save's take-in.ts asks it); nothing if it cannot be told. */
export async function freeDisk(path: string): Promise<number | undefined> {
  try {
    const r = await new Deno.Command(PROGRAMS.df, { args: ["-k", path], stdout: "piped", stderr: "null" }).output();
    const kb = Number(new TextDecoder().decode(r.stdout).trim().split("\n").pop()?.trim().split(/\s+/)[3]);
    return Number.isFinite(kb) ? kb * 1024 : undefined;
  } catch {
    return undefined;
  }
}
