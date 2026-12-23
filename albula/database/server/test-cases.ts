// "GET THE BRAIN TUMOR TEST CASES" AND THE DIFFUSION SAMPLE: a public dataset, downloaded and made into DICOM by Albula
// itself (step 2, STEP-2.md item 7). Moved from version 1's desktop/test-cases.ts (Ron, 2026-10-01: "that is a good
// feature to have, with a warning about the size. We got the test cases off the web, other people can too";
// 2026-10-14: the sample "Brain with DTI", CON03, "DB of its own"). The same dataset (OpenNeuro ds001226, CC0), files,
// order and rules: subject by subject, downloaded into the database's download folder, converted (bids.ts), the
// downloaded files removed; a network failure ends that subject, not the run; a subject whose files are not all there is
// skipped and said. What changed: which subjects are done is kept in the record file (table `downloads`), not as
// marker files.
//
// One of the files of ours that reach the network (albula/names.test.ts): it downloads public data, from OpenNeuro's
// public bucket, when the person asks. For tests, ALBULA_TEST_CASES_SOURCE names a local folder laid out as the bucket,
// and nothing is downloaded.

import { openRecord, realFolder } from "./record.ts";
import { DOWNLOAD_FOLDER } from "./move.ts";
import { importBidsSubject } from "./bids.ts";
import { oneStep } from "./write.ts";
import { localStamp } from "../../core/local-time.ts";

export const TEST_CASES = {
  dataset: "ds001226",
  base: "https://s3.amazonaws.com/openneuro.org/ds001226",
  name: "Brain tumor test cases",
  holds: "Public and anonymous MRI of people with brain tumors (gliomas and meningiomas) and of healthy volunteers: for each, a T1, a diffusion MRI with its reversed-phase pair, and, for the patients, the tumor outlined. For learning and testing without patient data.",
  source: "OpenNeuro ds001226 (Brain Tumor Connectomics, pre-operative; Aerts and Marinazzo), CC0, latest version (5.0.1 on 2026-10-01, doi:10.18112/openneuro.ds001226.v5.0.1)",
  /** Measured 2026-10-01 (version 1, the first run from the app): 36 people, 2.25 GB downloaded, a 4.7 GB database. */
  approxBytes: 2.25e9,
  diskBytes: 4.7e9,
  minutesOnFastConnection: 3,
  session: "preop",
  masks: ["tumor_masks"],
  maskAlgorithm: "manual delineation and disconnectome",
  agency: "IEC" as const,
  agencyReason: "acquired at Ghent University Hospital, Belgium (EU: IEC 60601-2-33)",
};

export const DTI_SAMPLE = {
  subject: "CON03",
  name: "Sample data",
  holds: "Sample scans to try Albula on: public and anonymous",
  source: "OpenNeuro ds001226 (Brain Tumor Connectomics; Aerts and Marinazzo), CC0: CON03, a healthy volunteer -- a T1 and a diffusion MRI with its reversed-phase pair",
  approxBytes: 54.3e6,
};

export interface TestCaseProgress { phase: "starting" | "downloading" | "converting" | "done"; subject: string; done: number; subjects: number; bytes: number; added: number; already: number; skipped: string[]; failed: string[]; earlier: number }

const filesOf = (p: string) => {
  const s = `sub-${p}/ses-preop`;
  const f = [`${s}/anat/sub-${p}_ses-preop_T1w.nii.gz`, `${s}/anat/sub-${p}_ses-preop_T1w.json`];
  for (const d of ["AP", "PA"]) for (const x of ["nii.gz", "bval", "bvec", "json"]) f.push(`${s}/dwi/sub-${p}_ses-preop_acq-${d}_dwi.${x}`);
  if (!p.startsWith("CON")) f.push(`derivatives/tumor_masks/sub-${p}/anat/sub-${p}_space_T1_label-tumor.nii`);
  return f;
};

/** One file into `dest` (a `.part` beside it until complete), from the bucket or a local copy laid out as it. False: not there. */
async function fetchFile(rel: string, dest: string, onBytes: (n: number) => void): Promise<boolean> {
  if (await Deno.stat(dest).then(() => true, () => false)) return true;
  await Deno.mkdir(dest.slice(0, dest.lastIndexOf("/")), { recursive: true });
  const local = Deno.env.get("ALBULA_TEST_CASES_SOURCE");
  if (local) {
    try {
      await Deno.copyFile(`${local}/${rel}`, dest);
      onBytes((await Deno.stat(dest)).size);
      return true;
    } catch {
      return false;
    }
  }
  const r = await fetch(`${TEST_CASES.base}/${rel.split("/").map(encodeURIComponent).join("/")}`);
  if (r.status === 404 || r.status === 403) { await r.body?.cancel(); return false; }
  if (!r.ok || !r.body) throw new Error(`OpenNeuro answered ${r.status} for ${rel}`);
  const part = `${dest}.part`;
  {
    using f = await Deno.open(part, { write: true, create: true, truncate: true });
    for await (const chunk of r.body) { await f.write(chunk); onBytes(chunk.byteLength); }
  }
  await Deno.rename(part, dest);
  return true;
}

const doneSubjects = (folder: string, dataset: string) => {
  const db = openRecord(folder);
  try {
    return new Map((db.prepare("SELECT subject, done_at, detail FROM downloads WHERE dataset = ?").all(dataset) as { subject: string; done_at: string; detail: string | null }[]).map((r) => [r.subject, r]));
  } finally {
    db.close();
  }
};
const markDone = (folder: string, dataset: string, subject: string, detail: string | null = null) =>
  oneStep(folder, (db) => db.prepare("INSERT OR REPLACE INTO downloads (dataset, subject, done_at, detail) VALUES (?,?,?,?)").run(dataset, subject, localStamp(), detail));

/** Whether a run into this database finished (every person converted or skipped for good). */
export const testCasesComplete = (folder: string) => doneSubjects(realFolder(folder), TEST_CASES.dataset).has("*");

/** Downloads and converts, subject by subject, into the database in `folder`. */
export async function getTestCases(folder: string, onProgress: (p: TestCaseProgress) => void = () => {}): Promise<TestCaseProgress> {
  const db = realFolder(folder);
  const root = `${db}/${DOWNLOAD_FOLDER}/${TEST_CASES.dataset}`;
  const p: TestCaseProgress = { phase: "starting", subject: "", done: 0, subjects: 0, bytes: 0, added: 0, already: 0, skipped: [], failed: [], earlier: 0 };
  const tick = () => onProgress({ ...p, skipped: [...p.skipped], failed: [...p.failed] });
  for (const f of ["dataset_description.json", "participants.tsv", "README"]) {
    if (!(await fetchFile(f, `${root}/${f}`, (n) => { p.bytes += n; }))) throw new Error(`OpenNeuro does not have ${f} for ${TEST_CASES.dataset}`);
  }
  const subjects = (await Deno.readTextFile(`${root}/participants.tsv`)).split("\n").slice(1)
    .map((l) => l.split("\t")[0]?.trim()).filter((s): s is string => !!s && /^sub-[A-Za-z0-9]+$/.test(s)).map((s) => s.slice(4));
  p.subjects = subjects.length;
  tick();
  const done = doneSubjects(db, TEST_CASES.dataset);
  for (const s of subjects) {
    p.subject = s;
    if (done.has(s)) { p.done++; p.earlier++; tick(); continue; }
    p.phase = "downloading";
    tick();
    let complete = true;
    try {
      for (const rel of filesOf(s)) {
        if (!(await fetchFile(rel, `${root}/${rel}`, (n) => { p.bytes += n; if (p.bytes % (8 << 20) < n) tick(); }))) { complete = false; break; }
      }
    } catch (e) {
      p.failed.push(`${s}: the download failed (${(e as Error).message})`);
      p.done++;
      tick();
      continue;
    }
    if (!complete) {
      p.skipped.push(`${s} (not all of its files are on OpenNeuro)`);
      for (const dir of [`sub-${s}`, `derivatives/tumor_masks/sub-${s}`]) await Deno.remove(`${root}/${dir}`, { recursive: true }).catch(() => {});
      p.done++;
      tick();
      continue;
    }
    p.phase = "converting";
    tick();
    try {
      const r = await importBidsSubject(db, root, s, { session: TEST_CASES.session, masks: s.startsWith("CON") ? [] : TEST_CASES.masks, maskAlgorithm: TEST_CASES.maskAlgorithm, agency: TEST_CASES.agency, agencyReason: TEST_CASES.agencyReason });
      p.added += r.objects.filter((o) => o.result === "added").length;
      p.already += r.objects.filter((o) => o.result === "already").length;
      if (r.failed) p.failed.push(`${s}: ${r.objects.filter((o) => o.result === "refused").map((o) => `${o.role} (${o.why})`).join("; ")}`);
      else {
        markDone(db, TEST_CASES.dataset, s);
        for (const dir of [`sub-${s}`, `derivatives/tumor_masks/sub-${s}`]) await Deno.remove(`${root}/${dir}`, { recursive: true }).catch(() => {});
      }
    } catch (e) {
      p.failed.push(`${s}: ${(e as Error).message}`);
    }
    p.done++;
    tick();
  }
  if (!p.failed.length) markDone(db, TEST_CASES.dataset, "*", "every subject converted or skipped for good");
  p.phase = "done";
  p.subject = "";
  tick();
  return p;
}

/** A failure said in one plain sentence for the person; the detail for whoever looks into it (the console). */
export class SampleError extends Error {
  constructor(readonly plain: string, readonly detail: string) { super(`${plain} (${detail})`); }
}
export interface DtiSampleResult { series: { role: string; seriesInstanceUID: string }[] }

/** The diffusion sample (CON03) into the database in `folder`; pressed again with its series there, no download. */
export async function getDtiSample(folder: string, onProgress: (p: { phase: string; bytes: number }) => void = () => {}): Promise<DtiSampleResult> {
  const db = realFolder(folder);
  const root = `${db}/${DOWNLOAD_FOLDER}/${TEST_CASES.dataset}`;
  const s = DTI_SAMPLE.subject;
  const p = { phase: "starting", bytes: 0 };
  const tick = () => onProgress({ ...p });
  const was = doneSubjects(db, TEST_CASES.dataset).get(`sample ${s}`);
  if (was?.detail) {
    const r = JSON.parse(was.detail) as DtiSampleResult;
    const rec = openRecord(db);
    try {
      const there = r.series.every((x) => {
        const f = (rec.prepare("SELECT file FROM images WHERE series = ? LIMIT 1").get(x.seriesInstanceUID) as { file: string } | undefined)?.file;
        return !!f && (() => { try { Deno.statSync(f.startsWith("/") ? f : `${db}/${f}`); return true; } catch { return false; } })();
      });
      if (r.series.length >= 3 && there) { p.phase = "done"; tick(); return r; }
    } finally {
      rec.close();
    }
  }
  for (const f of ["dataset_description.json", "participants.tsv", "README"]) {
    if (!(await fetchFile(f, `${root}/${f}`, (n) => { p.bytes += n; }))) throw new Error(`OpenNeuro does not have ${f} for ${TEST_CASES.dataset}`);
  }
  p.phase = "downloading";
  tick();
  try {
    for (const rel of filesOf(s)) {
      if (!(await fetchFile(rel, `${root}/${rel}`, (n) => { p.bytes += n; if (p.bytes % (4 << 20) < n) tick(); }))) {
        throw new SampleError("OpenNeuro does not have all of the sample's files right now; try again later", `${rel} is missing`);
      }
    }
  } catch (e) {
    await Deno.remove(`${root}/sub-${s}`, { recursive: true }).catch(() => {});
    if (e instanceof SampleError) throw e;
    throw new SampleError("the download from OpenNeuro stopped (is this computer online?); press again to continue", (e as Error).message);
  }
  p.phase = "converting";
  tick();
  try {
    const r = await importBidsSubject(db, root, s, { session: TEST_CASES.session, masks: [], maskAlgorithm: TEST_CASES.maskAlgorithm, agency: TEST_CASES.agency, agencyReason: TEST_CASES.agencyReason });
    if (r.failed) throw new SampleError("the sample could not be converted to DICOM", r.objects.filter((o) => o.result === "refused").map((o) => `${o.role} (${o.why})`).join("; "));
    const result: DtiSampleResult = { series: r.objects.filter((o) => o.result === "added" || o.result === "already").map((o) => ({ role: o.role, seriesInstanceUID: o.seriesInstanceUID })) };
    // All three or nothing: without the diffusion extension only the T1 converts; that is a failure, said so.
    const roles = new Set(result.series.map((x) => x.role));
    if (!["T1w", "dwi-AP", "dwi-PA"].every((x) => roles.has(x))) {
      throw new SampleError("the diffusion part of the sample could not be read (the diffusion extension is not loaded here)", `converted: ${[...roles].join(", ") || "nothing"}`);
    }
    markDone(db, TEST_CASES.dataset, `sample ${s}`, JSON.stringify(result));
    p.phase = "done";
    tick();
    return result;
  } finally {
    await Deno.remove(`${root}/sub-${s}`, { recursive: true }).catch(() => {});
  }
}
