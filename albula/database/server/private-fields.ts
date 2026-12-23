// THE PRIVATE-FIELDS CHECK (step 2, STEP-2.md item 7; Ron, 2026-10-29: which vendor private fields each series holds,
// and whether a reader reads them). Moved from version 1's desktop/private-fields.ts: the same survey of each series
// (a sample of 8 of its files, spread over its list), kept as version 1 kept it, one small derived file per series in
// `SlicerAlbula-Cache/private-fields-<uid>.json` (removed with the series); the same summary. What changed: the series
// and their files come from the record file, not Slicer's catalog.
//
// A PROGRAM OF ITS OWN, as the converter (convert.ts): the survey's reader is version 1's
// (logic/readers/private-survey.ts), which reaches into the scene format and does not pass this build's type check;
// it is loaded at run time in that program, with the repository's settings (the extensions declare which private
// fields they read).

import { openRecord, realFolder } from "./record.ts";
import { realJob, writePlace } from "../../core/server/write-place.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

export interface PrivateFieldsSummary {
  survey: number;
  series: number;
  checked: number;
  withUnread: number;
  notWhole: number;
  cannot: number;
  sample: number;
  blocks: Record<string, unknown>[];
  readers: string[];
  extensionsFound: boolean;
  /** Series not yet surveyed (none, another version of the survey, or other files); `check` surveys them. */
  toCheck: number;
}

const SETTINGS = new URL("../../../deno.jsonc", import.meta.url);

async function child(job: Record<string, unknown>, write?: string): Promise<Any> {
  // Started in the folder above its place, named relatively, so a comma in the path works (Ron 2026-12-12, "b"): core/server/write-place.ts.
  const wp = write ? writePlace(write) : undefined;
  const p = new Deno.Command(Deno.execPath(), {
    args: ["run", "--no-check", "--frozen", "--config", decodeURIComponent(SETTINGS.pathname), "--allow-read", "--allow-env",
      ...(wp ? [wp.flag] : []), decodeURIComponent(new URL(import.meta.url).pathname)],
    ...(wp ? { cwd: wp.cwd } : {}), stdin: "piped", stdout: "piped", stderr: "piped",
  }).spawn();
  const w = p.stdin.getWriter();
  await w.write(new TextEncoder().encode(JSON.stringify(wp ? realJob(job, wp.toReal) : job)));
  await w.close();
  const out = await p.output();
  const text = new TextDecoder().decode(out.stdout).trim().split("\n").pop() ?? "";
  let a: { ok?: unknown; error?: string };
  try {
    a = JSON.parse(text);
  } catch {
    throw new Error(`the private-fields check stopped without an answer: ${new TextDecoder().decode(out.stderr).trim().slice(-600)}`);
  }
  if (a.error) throw new Error(a.error);
  return a.ok;
}

/** Every series of the database with its files (absolute, sorted) and a name to show. */
function seriesFiles(folder: string): { uid: string; files: string[]; name: string }[] {
  const root = realFolder(folder);
  const db = openRecord(root);
  try {
    const files = new Map<string, string[]>();
    for (const r of db.prepare("SELECT series, file FROM images").all() as { series: string; file: string | null }[]) {
      if (!r.file) continue;
      files.set(r.series, [...(files.get(r.series) ?? []), r.file.startsWith("/") ? r.file : `${root}/${r.file}`]);
    }
    return (db.prepare(`SELECT s.uid, COALESCE(p.name, '') AS pn, COALESCE(p.patient_id, '') AS pid, COALESCE(s.modality, '') AS m,
        COALESCE(s.number, '') AS n, COALESCE(s.description, '') AS d
      FROM series s LEFT JOIN studies st ON st.uid = s.study LEFT JOIN patients p ON p.id = st.patient`).all() as Record<string, string>[]).map((r) => {
      const who = [String(r.pn).replace(/\^+/g, " ").trim(), r.pid && r.pid !== r.pn ? `(${r.pid})` : ""].filter(Boolean).join(" ");
      return { uid: r.uid, files: (files.get(r.uid) ?? []).sort(), name: [who, [r.m, r.n !== "" && `#${r.n}`, r.d].filter(Boolean).join(" ")].filter(Boolean).join(" · ") };
    });
  } finally {
    db.close();
  }
}

/** Surveys the given series (all that need it, if none are named) and writes their records. */
export async function checkPrivateFields(folder: string, only?: string[]): Promise<{ surveyed: number }> {
  const root = realFolder(folder);
  const all = seriesFiles(root).filter((s) => !only || only.includes(s.uid));
  return await child({ what: "survey", folder: root, series: all, onlyStale: !only }, `${root}/SlicerAlbula-Cache`) as { surveyed: number };
}

/** What the database's private fields are, and which a reader reads (version 1's summary). */
export async function privateFieldsSummary(folder: string): Promise<PrivateFieldsSummary> {
  const root = realFolder(folder);
  return await child({ what: "summary", folder: root, series: seriesFiles(root) }) as PrivateFieldsSummary;
}

if (import.meta.main) {
  const job = JSON.parse(await new Response(Deno.stdin.readable).text()) as { what: string; folder: string; series: { uid: string; files: string[]; name: string }[]; onlyStale?: boolean };
  try {
    const v1: Any = await import(new URL("../../../desktop/private-fields.ts", import.meta.url).href);
    const survey: Any = await import(new URL("../../../logic/readers/private-survey.ts", import.meta.url).href);
    const UID = /^[0-9][0-9.]{0,63}$/;
    if (job.what === "survey") {
      let surveyed = 0;
      for (const s of job.series) {
        if (!UID.test(s.uid) || !s.files.length) continue;
        if (job.onlyStale && await v1.readSurvey(job.folder, s.uid, v1.stampOf(s.files))) continue;
        if (await v1.surveySeries(job.folder, s.uid, s.files)) surveyed++;
      }
      console.log(JSON.stringify({ ok: { surveyed } }));
    } else {
      const ext = v1.registerExtensionPrivateReads();
      const surveys: Any[] = [];
      let cannot = 0, toCheck = 0;
      const name = new Map(job.series.map((s) => [s.uid, s.name]));
      for (const s of job.series) {
        if (!UID.test(s.uid) || !s.files.length) { cannot++; continue; }
        const r = await v1.readSurvey(job.folder, s.uid, v1.stampOf(s.files));
        if (r) surveys.push(r);
        else toCheck++;
      }
      const blocks = survey.compareWithReaders(surveys).map((b: Any) => ({ ...b, seriesNames: b.series.map((u: string) => name.get(u) || u) }));
      const unread = new Set(blocks.filter((b: Any) => b.state === "not read" || (b.state === "partly read" && b.unread.length)).flatMap((b: Any) => b.series));
      console.log(JSON.stringify({ ok: {
        survey: survey.PRIVATE_SURVEY_VERSION, series: job.series.length, checked: surveys.length, withUnread: unread.size,
        notWhole: surveys.filter((s) => s.notWhole?.length).length, cannot, sample: v1.SAMPLE, blocks,
        readers: [...survey.privateReads().keys()], extensionsFound: ext.found, toCheck,
      } satisfies PrivateFieldsSummary }));
    }
  } catch (e) {
    console.log(JSON.stringify({ error: (e as Error).message }));
  }
}
