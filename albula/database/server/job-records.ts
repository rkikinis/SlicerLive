// WHAT A BACKGROUND JOB DID WITH A SERIES, AND WHICH JOB IS WORKING ON ONE NOW (AI-AT-IMPORT-PLAN.md in version 2's folder,
// services 4 and 5; its critic, findings 8 and 15; the critic of step 2, qa/2026-12-16-import-step-2-critic.md, findings
// 3, 4, 9, 12). Two tables in the database's record, each with one writer, this file:
//   - `job_outcomes`: per series, volume and job, the last outcome a job recorded ("failed", "cannot be made here", …), with
//     the job's rules version and why, so a scan that failed is not tried again until the rules change or the person asks.
//     THE VOLUME BY WHAT IS IN IT, not only by its number: the digest of its images, slice for slice (scan-slices.ts
//     volumeImagesDigest, as a segmentation's working copy keeps it), so an outcome read back after a later converter
//     numbered the series' volumes another way is said not to be this volume's (`current: false`), and a remembered failure
//     never blocks another scan. The job's own words are kept as given: the database module knows no job's outcomes by name.
//     PER DATABASE: a transfer does not carry them (a scan copied into another database, maybe on another Mac, is tried
//     there afresh); a series deleted takes them along (write.ts deleteSeries).
//   - `job_claims`: a series claimed by a job of one Albula, until a time, so a second Albula sharing the databases does not
//     run the same work beside it. Each claim is its own: one Albula claiming a series twice is refused the second time, as
//     another Albula would be. A claim ends when it is released, or when its time is up (an Albula that quit without
//     releasing it, or slept); the holder renews it while it works, and a renewal says whether the claim is still its own.
//     Claims whose time is up are removed when the next claim is taken. THE TIMES ARE EACH COMPUTER'S OWN CLOCK: two Macs
//     sharing a database must agree on the time within minutes (both set it from the network, as Macs do by default); a
//     claim lasts 20 minutes unless asked otherwise, far longer than such a difference.
//     NO COMPUTER'S NAME: a claim names its Albula by when it started and a random mark, never the computer (as a
//     segmentation's run record names no computer).
// The tables are made by their writer when first needed, inside the writer's own step, as `series_source` is; a reader
// that finds one missing treats it as empty. The record's format number stays 1 (record.ts): a table made when first
// needed does not change an existing one.

import type { DatabaseSync } from "node:sqlite";
import { hasTable, openRecord, realFolder } from "./record.ts";
import { oneStep } from "./write.ts";
import { copyVolumes, volumeImagesDigest } from "./scan-slices.ts";
import { localStamp } from "../../core/local-time.ts";
import type { JobClaim, JobOutcome, JobOutcomeKept } from "./declaration.ts";

function ensureOutcomes(db: DatabaseSync): void {
  if (hasTable(db, "job_outcomes")) return;
  db.exec(`CREATE TABLE job_outcomes (series TEXT NOT NULL, volume INTEGER NOT NULL, job TEXT NOT NULL, rules INTEGER NOT NULL,
    outcome TEXT NOT NULL, why TEXT, at TEXT NOT NULL, images TEXT NOT NULL, PRIMARY KEY (series, volume, job))`);
}
function ensureClaims(db: DatabaseSync): void {
  if (hasTable(db, "job_claims")) return;
  db.exec(`CREATE TABLE job_claims (series TEXT NOT NULL, job TEXT NOT NULL, holder TEXT NOT NULL, at TEXT NOT NULL,
    until_ms INTEGER NOT NULL, PRIMARY KEY (series, job))`);
}

const UID = /^[0-9][0-9.]{0,63}$/;

/** The digests of a series' volumes' images, as its working copy holds them now (empty: no copy that can be read). */
export async function volumeDigests(folder: string, series: string): Promise<string[]> {
  return await Promise.all((await copyVolumes(folder.replace(/\/+$/, ""), series)).map(volumeImagesDigest));
}

/** A job's outcome for one volume of a series, remembered (THE writer of `job_outcomes`): the last one per series, volume
 *  and job replaces the one before, with the digest of that volume's images as the working copy holds them now. Refused, in
 *  words, for a series the database does not hold, or a volume its working copy does not have. */
export async function rememberOutcome(folder: string, o: JobOutcome): Promise<void> {
  if (!UID.test(o.series)) throw new Error("That is not a series.");
  if (!Number.isInteger(o.volume) || o.volume < 0) throw new Error("That is not a volume of the series.");
  if (!o.job.trim() || !o.outcome.trim()) throw new Error("A job's outcome needs the job's name and the outcome.");
  if (!Number.isInteger(o.rules)) throw new Error("A job's outcome needs its rules' version, a whole number.");
  const root = realFolder(folder);
  const images = (await volumeDigests(root, o.series))[o.volume];
  oneStep(root, (db) => {
    if (!db.prepare("SELECT 1 FROM series WHERE uid = ?").get(o.series)) throw new Error("There is no such series in this database.");
    if (images === undefined) throw new Error("That is not a volume of the series as its working copy holds it.");
    ensureOutcomes(db);
    db.prepare("INSERT OR REPLACE INTO job_outcomes (series, volume, job, rules, outcome, why, at, images) VALUES (?,?,?,?,?,?,?,?)")
      .run(o.series, o.volume, o.job, o.rules, o.outcome, o.why ?? null, o.at ?? localStamp(), images);
  });
}

/** The outcomes jobs remembered for a series, by volume, each with whether it is still of the volume of that number
 *  (`digests`: the series' volumes' digests now; none: the table not made yet, or nothing remembered). */
export function outcomesOf(db: DatabaseSync, series: string, digests: readonly string[]): JobOutcomeKept[] {
  if (!hasTable(db, "job_outcomes")) return [];
  return (db.prepare("SELECT series, volume, job, rules, outcome, why, at, images FROM job_outcomes WHERE series = ? ORDER BY volume, job").all(series) as
    { series: string; volume: number; job: string; rules: number; outcome: string; why: string | null; at: string; images: string }[])
    .map((r) => ({ series: r.series, volume: r.volume, job: r.job, rules: r.rules, outcome: r.outcome, ...(r.why !== null ? { why: r.why } : {}), at: r.at, current: digests[r.volume] === r.images }));
}

/** This Albula, as its claims name it: when it started and a random mark (no computer's name). */
const ALBULA = `an Albula started ${localStamp()} (${crypto.randomUUID().slice(0, 8)})`;

/** The longest a claim may last without being renewed: one hour. */
const MAX_MINUTES = 60;

/**
 * A SERIES CLAIMED FOR A JOB (THE writer of `job_claims`): taken when no claim of the same job on it stands, for `minutes`
 * (1 to 60; 20 when not said), renewed by `renew` (which says whether the claim is still this one), ended by `release`.
 * Refused, with who holds it and since when, while a claim stands, this Albula's own included. A claim whose time is up is
 * taken over.
 */
export function claimSeries(folder: string, series: string, job: string, minutes = 20): JobClaim {
  if (!UID.test(series)) throw new Error("That is not a series.");
  if (!job.trim()) throw new Error("A claim needs the job's name.");
  if (typeof minutes !== "number" || !Number.isFinite(minutes)) throw new Error("A claim's length is a number of minutes.");
  const root = realFolder(folder);
  const span = Math.round(Math.min(MAX_MINUTES, Math.max(1, minutes)) * 60_000);
  // Each claim its own holder: this Albula and the claim's own mark.
  const holder = `${ALBULA}, claim ${crypto.randomUUID().slice(0, 8)}`;
  const taken = oneStep(root, (db) => {
    ensureClaims(db);
    const now = Date.now();
    db.prepare("DELETE FROM job_claims WHERE until_ms <= ?").run(now);
    const other = db.prepare("SELECT holder, at FROM job_claims WHERE series = ? AND job = ?").get(series, job) as { holder: string; at: string } | undefined;
    if (other) return other;
    db.prepare("INSERT INTO job_claims (series, job, holder, at, until_ms) VALUES (?,?,?,?,?)").run(series, job, holder, localStamp(), now + span);
    return undefined;
  });
  if (taken) return { ok: false, by: taken.holder.startsWith(`${ALBULA}, `) ? "this Albula" : taken.holder.replace(/, claim \w+$/, ""), since: taken.at };
  let ended = false;
  return {
    ok: true,
    renew: () => {
      if (ended) return false;
      return oneStep(root, (db) => Number(db.prepare("UPDATE job_claims SET until_ms = ? WHERE series = ? AND job = ? AND holder = ? AND until_ms > ?").run(Date.now() + span, series, job, holder, Date.now()).changes) === 1);
    },
    release: () => {
      if (ended) return;
      ended = true;
      try { oneStep(root, (db) => { db.prepare("DELETE FROM job_claims WHERE series = ? AND job = ? AND holder = ?").run(series, job, holder); }); }
      catch (e) { console.error(`a job's claim in ${root.split("/").pop()} not released (its time ends it): ${(e as Error).message}`); }
    },
  };
}

/** The claims standing on a series now, with when each ends (for the tests and for whoever lists them; none: the table not
 *  made yet). */
export function claimsOn(folder: string, series: string): { job: string; holder: string; at: string; untilMs: number; mine: boolean }[] {
  const db = openRecord(folder);
  try {
    if (!hasTable(db, "job_claims")) return [];
    return (db.prepare("SELECT job, holder, at, until_ms FROM job_claims WHERE series = ? AND until_ms > ? ORDER BY job").all(series, Date.now()) as { job: string; holder: string; at: string; until_ms: number }[])
      .map((r) => ({ job: r.job, holder: r.holder, at: r.at, untilMs: r.until_ms, mine: r.holder.startsWith(`${ALBULA}, `) }));
  } finally {
    db.close();
  }
}

/** A series' job rows removed with it (deleteSeries calls it in its step). */
export function removeJobRows(db: DatabaseSync, series: string[]): void {
  if (!series.length) return;
  for (const t of ["job_outcomes", "job_claims"]) {
    if (!hasTable(db, t)) continue;
    const del = db.prepare(`DELETE FROM ${t} WHERE series = ?`);
    for (const s of series) del.run(s);
  }
}
