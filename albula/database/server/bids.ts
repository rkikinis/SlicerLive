// ONE BIDS SUBJECT INTO A DATABASE (step 2, STEP-2.md item 7). Moved from version 1's desktop/bids-import.ts, the body
// of "Get the brain tumor test cases" (Ron, 2026-10-01: "We got the test cases off the web, other people can too";
// "Albula has to be selfcontained"): the subject's NIfTI made into DICOM objects (the T1, each diffusion scan, a
// segmentation per mask) by version 1's builder (logic/import/bids.ts), written under
// <database>/OpenNeuro/<dataset>/<subject>/[<session>/]<role>/, and each object put into the database in one step
// (write.ts addSeries: its catalog rows and its "made from" record together, then its working copy). An object the
// database already holds (same identifiers: they are derived from the dataset, subject, file and writer rule) is left
// alone; one that is refused has its files taken back out; a segmentation whose image did not make it is not written.
//
// The builder runs in a program of its own (version 1's code, which does not pass this build's type check, loaded at run
// time), and writes each object's files into a staging folder inside the database; this module then decides, object by
// object, and moves the files into place.

import { openRecord, realFolder } from "./record.ts";
import { addSeries, type FileMeta } from "./write.ts";
import { writePlace } from "../../core/server/write-place.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

export interface BidsImportOptions { session?: string; masks?: string[]; maskAlgorithm?: string; agency?: "IEC" | "FDA" | "MHW"; agencyReason?: string; onProgress?: (line: string) => void }
export interface BidsObjectResult { role: string; description: string; seriesInstanceUID: string; files: number; result: "added" | "already" | "refused"; why?: string }
export interface BidsImportResult { objects: BidsObjectResult[]; skipped: { file: string; why: string }[]; rel: string; studyInstanceUID?: string; failed: number; ms: number }

interface Built { role: string; description: string; seriesInstanceUID: string; files: { name: string; meta: FileMeta }[] }

const SETTINGS = new URL("../../../deno.jsonc", import.meta.url);
const STAGING = "SlicerAlbula-Import";

/** Builds one subject's DICOM objects from the BIDS dataset at `dataset` and puts them in the database. */
export async function importBidsSubject(folder: string, dataset: string, subject: string, o: BidsImportOptions = {}): Promise<BidsImportResult> {
  const t0 = performance.now();
  const root = realFolder(folder);
  const say = o.onProgress ?? (() => {});
  const stage = `${root}/${STAGING}/bids-${crypto.randomUUID().slice(0, 8)}`;
  await Deno.mkdir(stage, { recursive: true });
  try {
    // Started in the folder above its place, named relatively, so a comma in the path works (Ron 2026-12-12, "b"): core/server/write-place.ts.
    const wp = writePlace(stage);
    const p = new Deno.Command(Deno.execPath(), {
      args: ["run", "--no-check", "--frozen", "--config", decodeURIComponent(SETTINGS.pathname), "--allow-read", "--allow-env", wp.flag,
        decodeURIComponent(new URL(import.meta.url).pathname)],
      cwd: wp.cwd, stdin: "piped", stdout: "piped", stderr: "piped",
    }).spawn();
    const w = p.stdin.getWriter();
    await w.write(new TextEncoder().encode(JSON.stringify({ dataset, subject, stage: wp.toReal(stage), o: { ...o, onProgress: undefined } })));
    await w.close();
    const out = await p.output();
    const text = new TextDecoder().decode(out.stdout).trim().split("\n").pop() ?? "";
    let built: { ok?: { id: string; objects: Built[]; skipped: { file: string; why: string }[] }; error?: string };
    try {
      built = JSON.parse(text);
    } catch {
      throw new Error(`the BIDS builder stopped without an answer: ${new TextDecoder().decode(out.stderr).trim().slice(-600)}`);
    }
    if (!built.ok) throw new Error(built.error ?? "the BIDS builder gave no result");
    const { id, objects, skipped } = built.ok;
    const sub = subject.startsWith("sub-") ? subject : `sub-${subject}`;
    const ses = o.session ? (o.session.startsWith("ses-") ? o.session : `ses-${o.session}`) : "";
    const rel = `OpenNeuro/${id}/${sub}${ses ? `/${ses}` : ""}`;
    const present = (() => {
      const db = openRecord(root);
      try {
        const q = db.prepare("SELECT 1 FROM series WHERE uid = ?");
        return new Set(objects.map((x) => x.seriesInstanceUID).filter((u) => q.get(u)));
      } finally {
        db.close();
      }
    })();
    const results: BidsObjectResult[] = [];
    const failedSeries = new Set<string>();
    for (const [k, x] of objects.entries()) {
      const r: BidsObjectResult = { role: x.role, description: x.description, seriesInstanceUID: x.seriesInstanceUID, files: x.files.length, result: "added" };
      results.push(r);
      if (present.has(x.seriesInstanceUID)) { r.result = "already"; continue; }
      const parent = x.files[0]?.meta.derivedFrom?.parentSeriesUID;
      if (parent && failedSeries.has(parent)) { r.result = "refused"; r.why = "the series it is drawn on did not make it"; failedSeries.add(x.seriesInstanceUID); continue; }
      const dir = `${root}/${rel}/${x.role}`;
      await Deno.mkdir(dir, { recursive: true });
      const moved: string[] = [];
      try {
        for (const f of x.files) {
          await Deno.rename(`${stage}/${k}/${f.name}`, `${dir}/${f.name}`);
          moved.push(`${dir}/${f.name}`);
        }
        const a = await addSeries(root, x.files.map((f) => ({ file: `${rel}/${x.role}/${f.name}`, meta: f.meta })), { source: { how: "downloaded from OpenNeuro and converted to DICOM by Albula", from: rel } });
        say(`  ${x.role}: ${x.description}, ${a.instances} instance(s) added${a.copy.made ? ", working copy made" : ""}`);
        continue;
      } catch (e) {
        r.why = (e as Error).message;
      }
      // Refused: its files go back out, so nothing sits in the database folder that the catalog does not list.
      for (const m of moved) await Deno.remove(m).catch(() => {});
      await Deno.remove(dir).catch(() => {});
      r.result = "refused";
      failedSeries.add(x.seriesInstanceUID);
      say(`  ${x.role}: NOT added (${r.why}); its files removed again`);
    }
    return { objects: results, skipped, rel, studyInstanceUID: objects[0]?.files[0]?.meta.studyInstanceUID, failed: results.filter((r) => r.result === "refused").length, ms: Math.round(performance.now() - t0) };
  } finally {
    await Deno.remove(stage, { recursive: true }).catch(() => {});
    await Deno.remove(`${root}/${STAGING}`).catch(() => {}); // only if now empty
  }
}

if (import.meta.main) {
  const job = JSON.parse(await new Response(Deno.stdin.readable).text()) as { dataset: string; subject: string; stage: string; o: BidsImportOptions };
  try {
    const at = (p: string) => new URL(`../../../${p}`, import.meta.url).href;
    const [bids, io, dcmjs, hooks]: Any[] = await Promise.all(["logic/import/bids.ts", "logic/dicom-io.ts", "logic/dcmjs.ts", "desktop/extension-hooks.ts"].map((p) => import(at(p))));
    io.setDicomLibrary(dcmjs.default); // the DICOM writer, as version 1's test-cases.ts gives it
    await hooks.loadExtensionHooks(); // the diffusion extension reads dwi/ (logic/import/bids-kinds.ts)
    const ds = await bids.readBidsDataset(job.dataset);
    const { objects, skipped } = await bids.buildBidsSubject(ds, job.subject, job.o.session, {
      masks: job.o.masks ?? [], maskAlgorithm: job.o.maskAlgorithm, safetyStandardAgency: job.o.agency, safetyReason: job.o.agencyReason, onProgress: () => {},
    });
    const out: Built[] = [];
    for (const [k, x] of (objects as Any[]).entries()) {
      await Deno.mkdir(`${job.stage}/${k}`, { recursive: true });
      for (const f of x.files) await Deno.writeFile(`${job.stage}/${k}/${f.name}`, f.bytes);
      out.push({ role: x.role, description: x.description, seriesInstanceUID: x.seriesInstanceUID, files: x.files.map((f: Any) => ({ name: f.name, meta: f.index })) });
    }
    console.log(JSON.stringify({ ok: { id: ds.id, objects: out, skipped } }));
  } catch (e) {
    console.log(JSON.stringify({ error: (e as Error).message }));
  }
}
