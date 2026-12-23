// SAVE AS…, THE ONE WINDOW (2026-11-15, Ron approving mockups/save-rename-2026-11-15.html: "Slicer has a single save/save
// as/rename facility that is being used wherever needed. Albula should take that philosophy"; how Slicer and ITK-SNAP do
// it: research/rename-save-slicer-itksnap-2026-11-15.md). One window for every way out of a scan, opened from Load /
// Save for the ticked scans and from any row's ⋯ (the Scenes list), with the scans it was opened for. It asks where:
//   - Files, in your Downloads folder: NRRD, NRRD packed, NIfTI, written by the server from the scan's working copy,
//     slab by slab (load-save/server/save-as.ts), never holding the scan on the page; never over a file there.
//   - DICOM, as received (2026-11-15): a scan that came as DICOM leaves as its original files, byte for byte; many files
//     in one folder at the top of Downloads named after the scan (Ron: "A"), one file as a file. The default when every
//     scan chosen came as DICOM (Ron, 11-15: DICOM the default). A series of many volumes goes out once.
//   - DICOM for a volume file (2026-11-15, Ron: "a"; "each field has a list of all acceptable values in DICOM"): one
//     Enhanced CT or MR object (server/dicom-enhanced.ts). The window asks what the standard requires and a file does
//     not carry, each from DICOM's own list (dicom-anatomy.ts): the kind of scan, the body region (140 names, a list
//     filtered by typing), the side, for MR the safety standard agency; and whose scan, "I don't know" accepted. Not
//     answered: the scan is saved as NRRD, said before and after (Ron: "we fall back to exporting non dicom").
//   - (Next: PET and ultrasound; then "Into a database".)
// Work past a few seconds shows the banner on the 3D view (runAction, core/frame/working.ts); the Save button says the
// result, and each file's line says where it went.

import type { AppShell } from "../../core/frame/frame.ts";
import { runAction } from "../../core/frame/frame.ts";
import { openFloatingWindow } from "../../core/frame/floating-window.ts";
import { saveAsFile } from "./requests.ts";
import { BODY_REGIONS, LATERALITY, MR_SAFETY_AGENCY } from "../shared/dicom-anatomy.ts";
import type { OpenScans } from "./asks.ts";
import { frameInTime } from "../../core/zarr-copy.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export const FORMATS = [["nrrd", "NRRD"], ["nrrd-gz", "NRRD, packed (smaller)"], ["nifti", "NIfTI"]] as const;
const RECEIVED = ["dicom-received", "DICOM, as received (its original files)"] as const;
const ENHANCED = ["dicom-enhanced", "DICOM"] as const;
/** A scan that came as DICOM files (a volume file only looked at has an id of its own: server/take-in.ts "file-…"). */
const cameAsDicom = (series: string) => !series.startsWith("file-");
const FORMAT_MEMORY = "albula-save-as-format";

const size = (b: number) => b >= 1e6 ? `${(b / 1e6).toFixed(0)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;

/** Opens the one Save as… window for `scans` (open scans' ids). */
export function openSaveAs(shell: AppShell, open: OpenScans, scans: string[], onClose?: () => void): void {
  const items = open.list().filter((s) => scans.includes(s.scan));
  // ONE ITEM PER SERIES IN TIME (2026-11-15, Ron: a diffusion scan saves as one multi-frame DICOM): a series of many
  // frames is saved whole, as DICOM only (as received now; in the standard's form when its writer is built); NRRD and
  // NIfTI are for a scan of one volume. A part of a series that is a volume of its own (a pass of a multi-pass CT, a
  // localizer; stage 1, TRACKING-LIST 58) is an item of its own and saves as any single volume does (the critic of piece
  // 3, finding 2); "as received", for now, still gives the whole series' files (said in its label).
  const series = items.filter((s, i) => !frameInTime(s) || items.findIndex((x) => x.database === s.database && x.series === s.series && frameInTime(x)) === i);
  const many = series.some((s) => frameInTime(s));
  const label = (s: typeof items[number]) => frameInTime(s) ? `${s.seriesName} (${s.volumes} volumes)` : open.nameOf(s.scan) || s.seriesName;
  const ofParts = series.some((s) => s.volumes > 1 && !frameInTime(s));
  if (!items.length) { shell.setStatus("Nothing to save: open a scan first."); onClose?.(); return; }
  const w = openFloatingWindow({ title: series.length === 1 ? "Save as file…" : `Save ${series.length} scans as files…`, size: { w: 560, h: 420 }, ...(onClose ? { onClose } : {}) });
  const dicom = items.every((s) => cameAsDicom(s.series));
  const received = ofParts ? [RECEIVED[0], `${RECEIVED[1]}, the whole series`] as const : RECEIVED;
  const formats: (readonly [string, string])[] = many ? (dicom ? [received] : []) : dicom ? [received, ...FORMATS] : [ENHANCED, ...FORMATS];
  if (!formats.length) { shell.setStatus("A scan of many volumes that did not come as DICOM cannot be saved yet: its DICOM in the standard's form comes next."); return; }
  // DICOM THE DEFAULT FOR A VOLUME FILE (Ron's decisions, "DICOM export: the format"), now that it is checked which
  // programs read its files: 3D Slicer 5.13, SimpleITK/GDCM, dcm2niix, DCMTK and Albula's own reader, all right in space
  // (qa/2026-11-15-dicom-readers.md; the critic of the records, finding 1, had found the default set before the check).
  let remembered: string = dicom ? RECEIVED[0] : ENHANCED[0];
  try { remembered = localStorage.getItem(FORMAT_MEMORY) ?? remembered; } catch { /* private window */ }
  if (!formats.some(([v]) => v === remembered)) remembered = formats[0][0];
  const body = document.createElement("div");
  body.className = "sl-saveas";
  body.innerHTML = `
    <div class="sl-saveas-names">${series.map((s) => `<div class="sl-saveas-name" title="${esc(label(s))}">${esc(label(s))}</div>`).join("")}</div>
    <fieldset class="sl-saveas-dest"><legend>Where</legend>
      <label><input type="radio" name="sl-saveas-where" value="files" checked> <b>Files, in your Downloads folder</b></label>
      <div class="sl-row"><span class="sl-hint">Format</span>
        <select class="sl-saveas-fmt" title="The kind of file. Each scan becomes one file, named after it, at the top of your Downloads folder.">
          ${formats.map(([v, t]) => `<option value="${v}"${v === remembered ? " selected" : ""}>${t}</option>`).join("")}
        </select></div>
    </fieldset>
    <fieldset class="sl-saveas-dest sl-saveas-about" hidden><legend>About ${series.length === 1 ? "this scan" : "these scans"} (DICOM needs it)</legend>
      <div class="sl-row"><span class="sl-hint">Kind of scan</span><select class="sl-saveas-kind" title="What made the scan">
        <option value="">Choose…</option><option value="CT">CT</option><option value="MR">MR</option><option value="?">I don't know</option></select></div>
      <div class="sl-row sl-saveas-ct" hidden><span class="sl-hint"></span><label style="white-space:nowrap" title="Unticked: one DICOM file holding every slice. Ticked: one file per slice, in one folder named after the scan at the top of your Downloads folder, for programs that read only those"><input type="checkbox" class="sl-saveas-slices" style="width:auto"> One file per slice</label></div>
      <div class="sl-row"><span class="sl-hint">Body region</span><input class="sl-saveas-region" list="sl-saveas-regions" placeholder="Type to find it, e.g. Head" title="The part of the body the scan shows, from DICOM's own list">
        <datalist id="sl-saveas-regions">${BODY_REGIONS.map((r) => `<option value="${esc(r.meaning)}"></option>`).join("")}</datalist></div>
      <div class="sl-row"><span class="sl-hint">Side</span><select class="sl-saveas-side" title="Which side of the body">
        <option value="">Choose…</option>${LATERALITY.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join("")}<option value="?">I don't know</option></select></div>
      <div class="sl-row sl-saveas-mr" hidden><span class="sl-hint">MR safety standard</span><select class="sl-saveas-agency" title="The agency whose MR safety standard the scanner was built to; DICOM requires it for MR">
        <option value="">Choose…</option>${MR_SAFETY_AGENCY.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join("")}<option value="?">I don't know</option></select></div>
      <div class="sl-row"><span class="sl-hint">Patient</span><input class="sl-saveas-patient" placeholder="I don't know" title="The patient's name or identifier, as it should appear in other programs; empty if you don't know"></div>
      <div class="sl-row"><span class="sl-hint">Study</span><input class="sl-saveas-study" placeholder="I don't know" title="What the study was, in a few words; empty if you don't know"></div>
      <p class="sl-saveas-fallback" aria-live="polite"></p>
    </fieldset>
    <div class="sl-saveas-said" aria-live="polite"></div>
    <div class="sl-row sl-end"><button type="button" class="sl-saveas-cancel">Close</button><button type="button" class="sl-primary sl-saveas-go" title="Writes the files at the top of your Downloads folder">Save</button></div>`;
  w.box.appendChild(body);
  const said = body.querySelector(".sl-saveas-said") as HTMLElement;
  const fmt = body.querySelector(".sl-saveas-fmt") as HTMLSelectElement;
  fmt.addEventListener("change", () => { try { localStorage.setItem(FORMAT_MEMORY, fmt.value); } catch { /* private window */ } });
  // THE DICOM QUESTIONS, shown when DICOM is chosen for a volume file; what is not answered from DICOM's lists means NRRD.
  const q = <T extends HTMLElement>(c: string) => body.querySelector(c) as T;
  const about = q<HTMLFieldSetElement>(".sl-saveas-about"), kind = q<HTMLSelectElement>(".sl-saveas-kind");
  const regionIn = q<HTMLInputElement>(".sl-saveas-region"), side = q<HTMLSelectElement>(".sl-saveas-side");
  const agency = q<HTMLSelectElement>(".sl-saveas-agency"), mrRow = q<HTMLElement>(".sl-saveas-mr");
  // ONE FILE PER SLICE, CT ONLY (Ron, 2026-11-15: "multiframe as default and slices as an option"; 17:57 EST, CT only:
  // classic MR needs two facts a file does not carry, and he would not add questions). Unticked by default.
  const ctRow = q<HTMLElement>(".sl-saveas-ct"), slices = q<HTMLInputElement>(".sl-saveas-slices");
  const fallback = q<HTMLElement>(".sl-saveas-fallback");
  const region = () => BODY_REGIONS.find((r) => r.meaning.toLowerCase() === regionIn.value.trim().toLowerCase());
  const missing = () => {
    const m: string[] = [];
    if (!["CT", "MR"].includes(kind.value)) m.push("the kind of scan");
    if (!region()) m.push("the body region");
    if (!["R", "L", "B", "U"].includes(side.value)) m.push("the side");
    if (kind.value === "MR" && !["IEC", "FDA", "MHW"].includes(agency.value)) m.push("the MR safety standard");
    return m;
  };
  const refresh = () => {
    about.hidden = fmt.value !== ENHANCED[0];
    mrRow.hidden = kind.value !== "MR";
    ctRow.hidden = kind.value !== "CT";
    const m = missing();
    fallback.textContent = m.length ? `Without ${m.join(", ").replace(/, ([^,]*)$/, " and $1")}, ${series.length === 1 ? "this scan is" : "these scans are"} saved as NRRD, not DICOM.` : "";
  };
  for (const el of [fmt, kind, side, agency]) el.addEventListener("change", refresh);
  regionIn.addEventListener("input", refresh);
  refresh();
  (body.querySelector(".sl-saveas-cancel") as HTMLButtonElement).addEventListener("click", () => w.close());
  const go = body.querySelector(".sl-saveas-go") as HTMLButtonElement;
  go.addEventListener("click", () => void runAction(go, async () => {
    said.replaceChildren();
    let failed = 0, firstFailure = "";
    // One after the other: two large scans are never written at once. As received, a series once, named as the series:
    // its passes chosen together give its files once (the second critic of stage 1 piece 3, finding 7).
    const received = fmt.value === RECEIVED[0];
    const list = received ? series.filter((s, i) => series.findIndex((x) => x.database === s.database && x.series === s.series) === i) : series;
    for (const s of list) {
      const line = document.createElement("div");
      // A scan closed while the window was open has no name of its own any more (""): its series' name (critic 2026-11-15
      // save as, finding 10: it was saved as "Volume").
      const name = frameInTime(s) || (received && s.volumes > 1) ? s.seriesName : open.nameOf(s.scan) || s.seriesName;
      line.textContent = `${name}: saving…`;
      said.appendChild(line);
      try {
        // DICOM for a volume file with every fact from DICOM's lists; NRRD otherwise (said in its line).
        const asDicom = fmt.value === ENHANCED[0] && !missing().length;
        const format = fmt.value === ENHANCED[0] && !asDicom ? "nrrd" : asDicom && kind.value === "CT" && slices.checked ? "dicom-ct-slices" : fmt.value;
        const r = await saveAsFile({
          database: s.database, series: s.series, frame: s.volume, name, format,
          ...(asDicom ? {
            facts: { kind: kind.value, region: region()!.code, laterality: side.value, safetyAgency: kind.value === "MR" ? agency.value : undefined },
            subject: { patientName: q<HTMLInputElement>(".sl-saveas-patient").value, studyDescription: q<HTMLInputElement>(".sl-saveas-study").value },
          } : {}),
        });
        line.textContent = r.files > 1
          ? `${name}: saved as the folder ${r.name} (${r.files} files, ${size(r.bytes)}) at the top of your Downloads folder${r.inICloud ? " in iCloud Drive" : ""}.`
          : `${name}: saved as ${r.name} (${size(r.bytes)}) at the top of your Downloads folder${r.inICloud ? " in iCloud Drive" : ""}${format === "nrrd" && fmt.value !== "nrrd" ? ", as NRRD: DICOM needs the questions above answered" : ""}.`;
      } catch (e) {
        failed++;
        line.textContent = `${name}: not saved. ${(e as Error).message}`;
        if (!firstFailure) firstFailure = `${name}: ${(e as Error).message}`;
      }
    }
    // The status line says it whole, so closing the window loses nothing (critic 2026-11-15 save as, finding 6).
    shell.setStatus(failed ? `${list.length - failed} of ${list.length} saved. Not saved: ${firstFailure}` : `${list.length === 1 ? "Saved" : `${list.length} saved`} at the top of your Downloads folder.`);
    if (failed) throw new Error(`${failed} not saved`);
  }, { busyLabel: "Saving…", doneLabel: "Saved ✓", failedLabel: series.length === 1 ? "Not saved" : "Not all saved" }).catch(() => {}));
}
