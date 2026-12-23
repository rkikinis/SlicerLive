// A FILE'S SCAN, PUT INTO A DATABASE FIRST (Albula version 2, step 6 piece 4d; SCORES-PLAN.md in version 2's folder, "4d";
// the mockup mockups/save-segmentation-2026-11-23.html, states 6 and 7; Ron, 2026-11-23, about 19:30: "Build as drawn").
// Page code, Load / Save's.
//
// VERSION 1 (render/demos/slicer-app.ts at the branch v1: the scene save's card :1845-1856, askSubjectFor :1450-1495): a
// volume from a file was put into the database at the save, at the person's word, never on load; one card ("Save to DICOM,
// then the scene" / "Save the scene without them"), then for each volume one window: whose is it? Here the same, at Save
// (scene-open.ts saveOpenScene) and at Save to DICOM of a segmentation drawn on a file's scan (saveSegmentationsOnly). The
// database module writes the scan (its "put a file's scan into a database"); Scenes' list then says the scan is that
// series (its "filePutInto"); the segmentations on it are then saved as any (save-segmentations.ts), then the scene.

import type { AppShell } from "../../core/frame/frame.ts";
import { startWork } from "../../core/frame/working.ts";
import { ask, browseDatabase, databases, type OpenScan, type OpenScans, putFileScanInto, scratchName, segmentationsOpen } from "./asks.ts";
import { slicesMoveBy } from "../../core/lattice.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Is this open scan one opened from a volume file (its working copy in the scratch place, its series the file's id)? */
export function isFileScan(s: Pick<OpenScan, "database" | "series">): boolean {
  let scratch = "";
  try { scratch = scratchName(); } catch { /* no database module: no scratch place */ }
  return !!scratch && s.database === scratch && s.series.startsWith("file-");
}

/** Can a file's scan be put into a database here (the database module runs and offers it)? */
export function canPutFileScans(): boolean {
  try {
    ask("put a file's scan into a database", 1);
    return true;
  } catch {
    return false;
  }
}

/** A file's scan a save is about to need in a database, with the segmentations not saved yet that lie on it (their ids
 *  and names). */
export interface FileScanToSave {
  scan: OpenScan; file: string; segmentations: { id: string; name: string }[];
  /** Why it cannot go into a database as it is (its slices tilted: the 4d critic, finding 2), before anything is asked. */
  cannot?: string;
}

/** WHICH FILES' SCANS A SAVE NEEDS IN A DATABASE: for a scene's save, every file's scan open (version 1: what is on screen
 *  goes into the scene); for Save to DICOM (`only`), those the named segmentations lie on. */
export function fileScansToSave(open: OpenScans, o: { scene: boolean; only?: readonly string[] }): FileScanToSave[] {
  if (!canPutFileScans()) return [];
  const segs = segmentationsOpen();
  const unsaved = "why" in segs ? [] : segs.open.unsaved();
  const out: FileScanToSave[] = [];
  for (const s of open.list()) {
    if (!isFileScan(s)) continue;
    const on = unsaved.filter((x) => x.scan === s.scan).map((x) => ({ id: x.segmentation, name: ("why" in segs ? "" : segs.open.nameOf(x.segmentation)) || "A segmentation" }));
    if (!(o.only ? on.some((x) => o.only!.includes(x.id)) : o.scene)) continue;
    // The file's own name (the copy's), not the name on screen, which a rename changes (the 4d critic, finding 11).
    const file = s.seriesName || open.nameOf(s.scan) || "the file";
    const g = open.volumeOf(s.scan);
    const moves = g ? slicesMoveBy(g) : undefined;
    out.push({ scan: s, file, segmentations: on, ...(moves !== undefined ? { cannot: `Its slices are tilted (as with a gantry tilt), and a DICOM database would straighten them, moving the image by up to ${moves < 0.1 ? moves.toFixed(2) : moves.toFixed(1)} mm.` } : {}) });
  }
  return out;
}

/** THE CARD (the mockup's state 6; version 1's "Save to DICOM, then the scene"): put the scans in first, then the rest; or,
 *  for a scene's save when something else can be saved, the scene without them; or Cancel (its ×). */
export function askAboutFileScans(shell: AppShell, files: FileScanToSave[], o: { scene: boolean; withoutPossible: boolean }): Promise<"put" | "without" | "cancel"> {
  const can = files.filter((f) => !f.cannot), one = can.length === 1;
  const lines = files.map((f) => (f.segmentations.length
    ? `${f.segmentations.map((x) => `“${esc(x.name)}”`).join(", ")} ${f.segmentations.length === 1 ? "was" : "were"} made on <b>${esc(f.file)}</b>, a file.`
    : `<b>${esc(f.file)}</b> was opened from a file.`) + (f.cannot ? ` ${esc(f.cannot)} It cannot be saved into a database as it is.` : ""));
  const body = `<p>${lines.join("<br>")}</p>` + (can.length ? `<p>${one ? `To save it, ${esc(can[0].file)} goes into a database first.` : "To save them, these files go into a database first."}</p>` : "");
  return new Promise((resolve) => {
    let done = false;
    const answer = (v: "put" | "without" | "cancel") => { if (!done) { done = true; resolve(v); } };
    shell.notify({
      // "Its" only when it points at a segmentation (the 4d critic, finding 15).
      title: files.length > 1 ? `${files.length} scans are not in a database` : files[0].segmentations.length ? "Its scan is not in a database" : `${files[0].file} is not in a database`,
      body,
      actions: [
        ...(can.length ? [{ label: o.scene ? `Save the ${one ? "scan" : "scans"}, then the rest` : `Save the ${one ? "scan" : "scans"}, then the segmentation`, primary: true, onClick: () => answer("put") }] : []),
        ...(o.scene && o.withoutPossible ? [{ label: `Save the scene without ${files.length === 1 ? "it" : "them"}`, primary: !can.length, onClick: () => answer("without") }] : []),
        { label: "Cancel", onClick: () => answer("cancel") },
      ],
      onClose: () => answer("cancel"),
    });
  });
}

/** Whose scan it is, as the window answers (version 1's four questions, and the database). */
export interface WhoseAnswer { database: string; subject: { patientName: string; patientID: string; studyDescription: string; modality: "CT" | "MR" | "PT" | "NM"; from: string } }

/** The file's name without its kind (version 1: .nii.gz, .nii, .nrrd, .nhdr, .gz), at most 64 characters. */
export function fileBase(file: string): string {
  return file.replace(/\.(nii\.gz|nii|nrrd|nhdr|mha|mhd|gz)$/i, "").slice(0, 64) || "volume";
}

/** A new Patient ID by default (version 1's: the file's name and the time, so two people's T1.nrrd never become one patient). */
export function newPatientID(base: string, now = new Date()): string {
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${base.slice(0, 48)}-${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}`;
}

/** THE KIND OF SCAN, GUESSED (version 1's looksLikeHounsfield, render/window-level-preset.ts at v1: a stated kind first;
 *  otherwise air, about -1000 on a CT, puts the lowest value well below zero, where an MR's magnitude never goes). */
export function guessKind(modality: string | undefined, voxels: ArrayLike<number> | undefined): "CT" | "MR" | "PT" | "NM" {
  const m = modality?.toUpperCase();
  if (m === "CT" || m === "MR" || m === "PT" || m === "NM") return m;
  if (!voxels) return "MR";
  // Every 7th voxel is enough to find air.
  for (let i = 0; i < voxels.length; i += 7) if (voxels[i] < -200) return "CT";
  return "MR";
}

/** THE SCANS ON SCREEN THAT ARE IN A DATABASE: their one patient and their one database, when they have one (the 4d
 *  critic, findings 3 and 7: a scene is one patient's, in one database, so a scan put in for it starts there). */
export function onScreen(open: OpenScans): { patient?: string; database?: string } {
  const inDb = open.list().filter((s) => s.database && !isFileScan(s) && !s.series.startsWith("file-") && s.database !== scratchOrNone());
  const patients = [...new Set(inDb.map((s) => s.patient).filter(Boolean))], dbs = [...new Set(inDb.map((s) => s.database))];
  return { ...(patients.length === 1 ? { patient: patients[0] } : {}), ...(dbs.length === 1 ? { database: dbs[0] } : {}) };
}
const scratchOrNone = () => { try { return scratchName(); } catch { return ""; } };

/** THE PATIENT ON SCREEN AS THE WINDOW'S START (Ron, 2026-11-24, 08:29: "It's the same patient, same id"): the ID and the
 *  name the database has for it, when `patient` is the Patient ID of a series there; nothing otherwise. Where a patient's
 *  series spell the name differently, the first listed. */
export function whoseDefault(patient: string | undefined, series: readonly { patient_id: string | null; patient_name: string | null }[]): { patientID: string; patientName: string } | undefined {
  if (!patient) return undefined;
  const name = series.find((x) => x.patient_id === patient && x.patient_name)?.patient_name;
  return name ? { patientID: patient, patientName: name } : undefined;
}

/** THE WINDOW (the mockup's state 7; version 1's askSubjectFor): whose scan it is, before anything is written; the
 *  database, when there is more than one, starting at `prefer` (the scene's), else the database of the scans on screen,
 *  else the current one. The Patient ID starts as the patient of the scans on screen, so the scan joins their scene; with
 *  none, a new one. Nothing (Cancel, Escape) stops the save; why, when the databases cannot be listed. */
export async function askWhose(open: OpenScans, f: FileScanToSave, prefer: string | undefined, root?: HTMLElement): Promise<WhoseAnswer | null | { why: string }> {
  const list = await databases().catch(() => []);
  if (!list.length) return { why: "The list of databases could not be read, so there is nowhere to put the scan." };
  const here = onScreen(open);
  const start = list.find((d) => d.name === prefer)?.name ?? list.find((d) => d.name === here.database)?.name ?? list.find((d) => d.current)?.name ?? list[0].name;
  const base = fileBase(f.file);
  // THE PATIENT ON SCREEN BY DEFAULT (Ron, 2026-11-24, 08:29: "It's the same patient, same id"): the ID of the patient
  // whose scans are open, and that patient's name as the database has it; a new ID (the file's name and the time) only
  // when no one patient is on screen.
  // ONLY WITH THE NAME THE DATABASE HAS FOR THAT ID (the critic of 2026-11-24, finding 6: an ID offered with the file's name
  // would put one patient under two names; a scan without a Patient ID is known here by its patient's name, which is no
  // ID). Not found: a new ID as before, and the hint names the patient on screen.
  const same = whoseDefault(here.patient, here.patient && here.database ? await browseDatabase(here.database).then((b) => b.series, () => []) : []);
  const id0 = same?.patientID ?? newPatientID(base);
  const name0 = same?.patientName ?? base;
  const kind = guessKind(f.scan.modality, open.volumeOf(f.scan.scan)?.data);
  return await new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "sl-modal-back";
    const box = document.createElement("div");
    box.className = "sl-modal sl-save-sheet sl-whose";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", `Save ${f.file} into a database`);
    box.innerHTML = `<h3>Save ${esc(f.file)} into a database</h3>
      <p class="sl-hint">It came from a file, not from a database. To keep it there it needs a patient and a study of its own.</p>
      <div class="sl-whose-grid">
        ${list.length > 1 ? `<label for="sl-wh-db">Database</label><select id="sl-wh-db" class="sl-wh-db">${list.map((d) => `<option${d.name === start ? " selected" : ""}>${esc(d.name)}</option>`).join("")}</select>` : ""}
        <label for="sl-wh-name">Patient name</label><input id="sl-wh-name" class="sl-modal-input sl-wh-name" value="${esc(name0)}">
        <label for="sl-wh-id">Patient ID</label><input id="sl-wh-id" class="sl-modal-input sl-wh-id" value="${esc(id0)}" title="${same ? "The patient on screen: the scan joins their studies. Type another ID for another patient." : "New (the file's name and the time). Type an existing ID to add this study to that patient."}">
        <label for="sl-wh-study">Study</label><input id="sl-wh-study" class="sl-modal-input sl-wh-study" value="${esc(`Loaded from ${f.file}`.slice(0, 64))}">
        <label for="sl-wh-kind">Kind of scan</label><select id="sl-wh-kind" class="sl-wh-kind">${(["CT", "MR", "PT", "NM"] as const).map((k) => `<option value="${k}"${k === kind ? " selected" : ""}>${k === "PT" ? "PET" : k}</option>`).join("")}</select>
      </div>
      <p class="sl-hint">${list.length > 1 ? "" : `It goes into ${esc(start)}. `}${same ? `It joins ${esc(same.patientName)}'s studies as a new study; the study's name says the file it came from.` : `${here.patient ? `The patient on screen is ${esc(here.patient)}. ` : ""}The file's name goes into the patient's comments, so the scan says where it came from.`}</p>
      <div class="sl-row sl-modal-actions"><button type="button" class="sl-wh-cancel">Cancel</button><button type="button" class="sl-primary sl-wh-save">Save</button></div>`;
    back.appendChild(box);
    (root ?? document.body).appendChild(back);
    const q = <T extends HTMLElement>(c: string) => box.querySelector(c) as T;
    const name = q<HTMLInputElement>(".sl-wh-name"), id = q<HTMLInputElement>(".sl-wh-id");
    const done = (v: WhoseAnswer | null) => { back.remove(); document.removeEventListener("keydown", key, true); resolve(v); };
    const answer = () => {
      for (const el of [name, id]) if (!el.value.trim()) { el.focus(); el.classList.add("sl-ss-need"); return; }
      done({
        database: q<HTMLSelectElement>(".sl-wh-db")?.value ?? start,
        subject: { patientName: name.value.trim(), patientID: id.value.trim(), studyDescription: q<HTMLInputElement>(".sl-wh-study").value.trim() || `Loaded from ${f.file}`,
          modality: q<HTMLSelectElement>(".sl-wh-kind").value as WhoseAnswer["subject"]["modality"], from: f.file },
      });
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(null); }
      else if (e.key === "Enter" && (e.target as HTMLElement)?.tagName === "INPUT") { e.preventDefault(); e.stopPropagation(); answer(); }
    };
    document.addEventListener("keydown", key, true);
    for (const el of [name, id]) el.addEventListener("input", () => el.classList.remove("sl-ss-need"));
    q(".sl-wh-cancel").addEventListener("click", () => done(null));
    q(".sl-wh-save").addEventListener("click", answer);
    back.addEventListener("mousedown", (e) => { if (e.target === back) done(null); });
    name.focus();
    name.select();
  });
}

/** The window asked (askWhose; a test stands in for it). */
let whose: typeof askWhose = askWhose;
export function askWhoseWith(f: typeof askWhose): void { whose = f; }

/** What putting the scans in did: the files put (their names and where), those left out after a failure (their
 *  segmentations' ids), or why it stopped: `cancelled` when the person closed a window (nothing written), `failed` in
 *  words for the resident when a write failed and the person did not go on without it. */
export interface FileScansPut { put: { file: string; database: string }[]; leftOut: string[]; failed?: { file: string; words: string[] }; cancelled?: boolean; why?: string }

/** EACH FILE'S SCAN, ASKED ABOUT, THEN PUT INTO ITS DATABASE (the 4d critic, finding 12: every window first, so Cancel writes
 *  nothing), one at a time with the banner saying which; Scenes' list then names it as that series. A write that fails is
 *  said; `onFailure` (a scene's save) may go on without that scan ("Don't save it", Ron 17:04), else the rest stops (what
 *  was put stays put). */
export async function putFileScans(shell: AppShell, open: OpenScans, files: FileScanToSave[], prefer: string | undefined,
  onFailure?: (file: string, words: string[]) => Promise<"skip" | "stop">): Promise<FileScansPut> {
  const out: FileScansPut = { put: [], leftOut: [] };
  const asked: { f: FileScanToSave; a: WhoseAnswer }[] = [];
  for (const f of files) {
    const a = await whose(open, f, prefer, shell.root);
    if (!a) { out.cancelled = true; return out; }
    if ("why" in a) { out.why = a.why; return out; }
    asked.push({ f, a });
    // The next window starts at the database just chosen.
    prefer = a.database;
  }
  for (const { f, a } of asked) {
    const work = startWork({ title: "Saving a scan", unit: "scans" });
    let r: Awaited<ReturnType<typeof putFileScanInto>>;
    try {
      work.say(`Putting ${f.file} into ${a.database}, then the rest`, "scans");
      r = await putFileScanInto(a.database, { id: f.scan.series, name: f.file, subject: a.subject });
    } catch (e) {
      r = { ok: false, why: (e as Error).message };
    } finally {
      work.done(true);
    }
    if (!r.ok) {
      const first = `${f.file} could not be put into ${a.database}.`;
      // The server's "Nothing was saved." is said by the card as a whole (the 4d critic, finding 15).
      const why = r.why.replace(/\s*Nothing was saved\.\s*$/, "");
      const words = r.reason === "disk-full"
        ? [first, `The disk that holds ${a.database} is full${r.need ? `; the scan needs about ${r.need >= 1e9 ? `${(r.need / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(r.need / 1e6))} MB`} there` : ""}.`, ...(f.segmentations.length ? ["What was made on it can be saved as a file: Save as file… in its ⋯ in Segmentations."] : [])]
        : [first, why];
      if (onFailure && (await onFailure(f.file, words)) === "skip") { out.leftOut.push(...f.segmentations.map((x) => x.id)); continue; }
      out.failed = { file: f.file, words };
      return out;
    }
    if (!open.filePutInto(f.scan.scan, { database: a.database, series: r.series, patient: a.subject.patientID, modality: a.subject.modality })) {
      // Closed while it was written: it is in the database all the same.
      console.warn(`Albula: ${f.file} was put into ${a.database} (series ${r.series}) but is no longer open.`);
    }
    out.put.push({ file: f.file, database: a.database });
  }
  return out;
}
