// SAVE AS… FOR SEGMENTATIONS (Albula version 2, step 6 piece 5d; STEP-6.md "Piece 5d, the design"; the mockup
// mockups/save-segmentation-file-2026-11-23.html, states 2 and 3; Ron, 2026-11-23: "Build as drawn"). The one Save as…
// window (save-as.ts, Ron 2026-11-15: "a single save/save as/rename facility"), opened for segmentations: files at the top
// of your Downloads folder, version 1's formats (render/demos/save-panel.ts at the branch v1): .seg.nrrd, .seg.nrrd packed,
// STL (surfaces), OBJ (surfaces, named and colored). For STL and OBJ: "Closed, for 3D printing", ticked as version 1 had it
// (Ron, 2026-10-22), and the structures shown in Segmentations (all of them when none is shown; version 1's rule). One file
// per segmentation; "Everything shown in 3D" (part 5d-2, Load / Save's list: as-file.ts): one STL or OBJ of every
// structure shown in 3D, from every segmentation shown there, each named "segmentation · structure" (version 1's
// sceneSurfaceFile, render/surface-export.ts at v1). The server writes the file (the I/O
// module's writers, load-save/server/segmentation-file.ts); the page sends each label map once.

import type { AppShell } from "../../core/frame/frame.ts";
import { runAction } from "../../core/frame/frame.ts";
import { startWork, type Work } from "../../core/frame/working.ts";
import { openFloatingWindow } from "../../core/frame/floating-window.ts";
import { shownNow, type OpenScans, segmentationsOpen } from "./asks.ts";
import { downloadsFolder, saveSegmentationAsFile, segmentationFileForPage } from "./requests.ts";
import { hasSystemPanel, type PanelFormat, showSavePanel, writeChosen } from "./system-panel.ts";
import { panelFileStem } from "../shared/file-name.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const size = (b: number) => b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(0)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;

export const SEG_FORMATS = [["seg-nrrd", ".seg.nrrd"], ["seg-nrrd-gz", ".seg.nrrd, packed (smaller)"], ["stl", "STL (surfaces)"], ["obj", "OBJ (surfaces, named and colored)"]] as const;
/** What opens each (the 5d-1 critic, finding 10: the resident does not know which a printer or Slicer wants). */
const FORMAT_TIPS: Record<string, string> = {
  "seg-nrrd": "Slicer's own segmentation file: 3D Slicer opens it with every structure, its name and color",
  "seg-nrrd-gz": "The same, packed: smaller, a little slower to write",
  "stl": "Surfaces for a 3D printer or a 3D program; no names or colors",
  "obj": "Surfaces with each structure named and colored, for 3D programs (Blender, MeshLab)",
};
const SURFACES = new Set(["stl", "obj"]);
const FORMAT_MEMORY = "albula-save-segmentation-format";
/** "Closed, for 3D printing", as last set in this window's life (ticked by default; Ron, 2026-10-22). */
let closedChoice = true;

/** The structures a surface file holds: those shown (visible, not fully see-through, and not taken out of 3D by their own
 *  switch: 2026-12-13), all of them when none is (version 1's structuresToExport, render/surface-export.ts at v1). */
export function structuresForSurfaces<T extends { visible: boolean; visible3D?: boolean; opacity: number }>(all: readonly T[]): T[] {
  const shown = all.filter((s) => s.visible && s.visible3D !== false && s.opacity > 0);
  return shown.length ? shown : [...all];
}

/** The row "Everything shown in 3D" (its key in Load / Save's list). */
export const EVERYTHING_3D = "__everything-shown-in-3d__";

type Segs = Extract<ReturnType<typeof segmentationsOpen>, { open: unknown }>["open"];
/** At most two voxel grids are drawn solid at once (core/solid/solid-look.ts MAX_GRIDS). */
const MAX_GRIDS_3D = 2;
/** THE SEGMENTATIONS DRAWN IN 3D, by the solid look's own rules (core/solid/solid-look.ts, its build of what it draws; the
 *  5d-2 critic, finding 1: the slice views' switch and fill opacity were taken, which the solid look does not use): on in 3D;
 *  a structure drawn when shown and not see-through; at most two voxel grids; at most 255 structures on one scan, in the
 *  drawing order. In the drawing order, each with how many structures it shows there; `left` says what the 3D view leaves
 *  out. (Version 1 read the solid look's own list; version 2's is the views', not reachable from Load / Save. The scan's own
 *  In 3D switch is not seen here: TRACKING-LIST.) */
export function shownIn3D(segs: Segs, open?: Pick<OpenScans, "volumeOf">): { id: string; structures: number }[] & { left?: string[] } {
  const out: { id: string; structures: number }[] & { left?: string[] } = [];
  const left: string[] = [];
  const grids = new Set<string>();
  const perScan = new Map<string, number>();
  const items = segs.list().filter((x) => shownNow(x.segmentation)).map((x) => ({ x, st: segs.stateOf(x.segmentation) })).filter(({ st }) => st && st.visible3D).sort((a, b) => a.st!.order - b.st!.order);
  for (const { x, st } of items) {
    const shown = st!.structures.filter((s) => s.value > 0 && s.value < 256 && s.visible && s.visible3D !== false && s.opacity > 0).length;
    if (!shown) continue;
    const g = open?.volumeOf(x.scan);
    const key = g ? `${g.dims.join("x")}|${g.ijkToRAS.map((v) => v.toFixed(3)).join(",")}` : x.scan;
    if (!grids.has(key) && grids.size >= MAX_GRIDS_3D) { left.push(`${segs.nameOf(x.segmentation) ?? "a segmentation"} (on a third voxel grid)`); continue; }
    const n = perScan.get(x.scan) ?? 0;
    if (n + shown > 255) { left.push(`${segs.nameOf(x.segmentation) ?? "a segmentation"} (more than 255 structures on one scan)`); continue; }
    grids.add(key);
    perScan.set(x.scan, n + shown);
    out.push({ id: x.segmentation, structures: shown });
  }
  if (left.length) out.left = left;
  return out;
}

/** A FOLDED GROUP'S COLOR, as the views show it (version 1's colorOf and mergedColours, render/surface-export.ts and
 *  livescene.ts at v1; the 5d-1 critic, finding 5): a later group wins where two hold one structure; a color read 0 to 1,
 *  or 0 to 255 when a part is above 1. The structure's own color otherwise. */
export function foldedColors(groups: unknown): Map<number, number[]> {
  const out = new Map<number, number[]>();
  if (!Array.isArray(groups)) return out;
  for (const g of groups as { labels?: unknown; color?: unknown }[]) {
    const c = Array.isArray(g?.color) && g.color.length >= 3 && g.color.slice(0, 3).every((x) => Number.isFinite(x) && x >= 0) ? (g.color as number[]).slice(0, 3) : undefined;
    if (!c || !Array.isArray(g.labels)) continue;
    const scale = c.some((x) => x > 1) ? 255 : 1;
    for (const v of g.labels) if (typeof v === "number") out.set(v, c.map((x) => Math.min(1, x / scale)));
  }
  return out;
}

/** What one segmentation sends: its grid, the structures (all for .seg.nrrd; those shown for surfaces, in the colors on
 *  screen), its label map. */
export function segmentationPart(open: OpenScans, id: string, surfaces: boolean): { part: { dims: number[]; ijkToRAS: number[]; structures: { labelValue: number; name: string; color: number[] }[] }; labels: Uint8Array; name: string } | { why: string } {
  const segs = segmentationsOpen();
  if ("why" in segs) return { why: segs.why };
  const t = segs.open.toSave(id);
  if (!t.ok) return { why: t.why };
  const grid = open.volumeOf(t.save.scan);
  if (!grid) return { why: "Its scan is not open." };
  const st = segs.open.stateOf(id);
  const shown = new Set(st ? structuresForSurfaces(st.structures).map((x) => x.value) : t.save.structures.map((x) => x.labelValue));
  const folded = surfaces ? foldedColors(st?.kept.mergedGroups) : new Map<number, number[]>();
  const structures = t.save.structures.filter((x) => !surfaces || shown.has(x.labelValue)).map((x) => ({ labelValue: x.labelValue, name: x.name, color: [...(folded.get(x.labelValue) ?? x.color)] }));
  return { part: { dims: t.save.dims, ijkToRAS: [...grid.ijkToRAS], structures }, labels: t.save.labels, name: t.save.name };
}

/** ONE FILE AT A TIME, from every window and door (version 1's lane; the 5d-1 critic, finding 4): each sends its label maps
 *  and the server holds them while it makes the file. */
let lane: Promise<unknown> = Promise.resolve();
/** One file sent and made, with the banner on the 3D view and its Stop (version 1's "Making the surfaces of …", "Stop making
 *  the surfaces; nothing is saved"; the 5d-1 critic, finding 3). Waits for one already being made, and says so. */
/** The banner's button says Cancel (Ron, 2026-11-24, about 07:16: "normally you would say Cancel, not Stop"). Written by the
 *  window (the system's Save panel), a cancelled file leaves nothing behind; written by the server in Downloads, it may
 *  already be there. */
const CANCELLED = { panel: "Cancelled; nothing was saved.", downloads: "Cancelled. If it was already written, it is at the top of your Downloads folder." };
function oneFile<T>(title: string, send: (signal: AbortSignal, work: Work) => Promise<T>, onStop?: () => void, where: keyof typeof CANCELLED = "downloads"): Promise<T> {
  const ctl = new AbortController();
  const work = startWork({ title, stop: () => { ctl.abort(); onStop?.(); }, stopLabel: "Cancel", stopTitle: where === "panel" ? "Cancel saving; nothing is left behind, and the rest is not saved" : "Cancel making the file" });
  let waiting = true;
  queueMicrotask(() => { if (waiting) work.say(`${title} (waiting for the file already being made)`); });
  const run = lane.then(async () => {
    waiting = false;
    work.say(title);
    try {
      // Stopped while it waited: ended here, its banner too (the 5d-2 critic, finding 2).
      if (ctl.signal.aborted) throw new Error("stopped");
      const r = await send(ctl.signal, work);
      work.done(true);
      return r;
    } catch (e) {
      work.done(false);
      // The server may have written it already (the 5d-2 critic, finding 3): said so.
      throw ctl.signal.aborted ? new Error(CANCELLED[where]) : e;
    }
  });
  lane = run.catch(() => {});
  return run;
}

/** Opens the Save as… window for these open segmentations; with `everything3D`, for everything shown in 3D, one STL or OBJ. */
export function openSegmentationSaveAs(shell: AppShell, open: OpenScans, ids: readonly string[], o: { everything3D?: boolean; onClose?: () => void; /** The system's panel cancelled: called instead of onClose (what was to follow is not shown). */ onCancelled?: () => void } = {}): void {
  const segs = segmentationsOpen();
  if ("why" in segs) { shell.setStatus(segs.why); o.onClose?.(); return; }
  const all3d = o.everything3D === true;
  const drawn = all3d ? shownIn3D(segs.open, open) : undefined;
  const items = drawn ? drawn.map((x) => x.id) : ids.filter((id) => segs.open.list().some((x) => x.segmentation === id));
  if (!items.length) { shell.setStatus(all3d ? "Nothing is shown in 3D: show a segmentation in 3D first." : "Nothing to save: that segmentation is no longer open."); o.onClose?.(); return; }
  const nameOf = (id: string) => segs.open.nameOf(id) ?? "Segmentation";
  // THE SYSTEM'S OWN SAVE PANEL where the window has it (piece 5e); this window where it has not (Windows, Linux, a browser).
  if (hasSystemPanel()) { void savePanelFlow(shell, open, segs.open, items, drawn, nameOf).then((cancelled) => cancelled && o.onCancelled ? o.onCancelled() : o.onClose?.(), () => o.onClose?.()); return; }
  const w = openFloatingWindow({ title: all3d ? "Save everything shown in 3D…" : items.length === 1 ? "Save as file…" : `Save ${items.length} segmentations as files…`, size: { w: 520, h: 360 }, ...(o.onClose ? { onClose: o.onClose } : {}) });
  const formats = all3d ? SEG_FORMATS.filter(([v]) => SURFACES.has(v)) : SEG_FORMATS;
  let remembered: string = formats[0][0];
  try { remembered = localStorage.getItem(FORMAT_MEMORY) ?? remembered; } catch { /* private window */ }
  if (!formats.some(([v]) => v === remembered)) remembered = formats[0][0];
  const body = document.createElement("div");
  body.className = "sl-saveas";
  body.innerHTML = `
    <div class="sl-saveas-names">${all3d ? `<div class="sl-saveas-name"><b>Everything shown in 3D</b>, one file of:</div>` : ""}${drawn?.left ? `<div class="sl-hint">Not drawn in 3D, so not in it: ${esc(drawn.left.join("; "))}.</div>` : ""}${items.map((id) => `<div class="sl-saveas-name" title="${esc(nameOf(id))}">${esc(nameOf(id))}</div>`).join("")}</div>
    <fieldset class="sl-saveas-dest"><legend>Where</legend>
      <label><input type="radio" checked disabled> <b>Files, in your Downloads folder</b></label>
      <div class="sl-row"><span class="sl-hint">Format</span>
        <select class="sl-saveas-fmt" title="The kind of file. Each segmentation becomes one file, named after it, at the top of your Downloads folder.">
          ${formats.map(([v, t]) => `<option value="${v}" title="${esc(FORMAT_TIPS[v])}"${v === remembered ? " selected" : ""}>${t}</option>`).join("")}
        </select></div>
      <div class="sl-saveas-surf" hidden>
        <label class="sl-ss-check" title="A file a 3D printer accepts: each structure closed where the scan cuts it off, so it has no hole there. The segmentation itself is not changed."><input type="checkbox" class="sl-saveas-closed"${closedChoice ? " checked" : ""}> Closed, for 3D printing</label>
        <div class="sl-hint sl-saveas-shown"></div>
      </div>
    </fieldset>
    <div class="sl-saveas-said" aria-live="polite"></div>
    <div class="sl-row sl-end"><button type="button" class="sl-saveas-cancel">Close</button><button type="button" class="sl-primary sl-saveas-go" title="Writes the files at the top of your Downloads folder">Save</button></div>`;
  w.box.appendChild(body);
  const q = <T extends HTMLElement>(c: string) => body.querySelector(c) as T;
  const fmt = q<HTMLSelectElement>(".sl-saveas-fmt"), surf = q<HTMLElement>(".sl-saveas-surf"), closed = q<HTMLInputElement>(".sl-saveas-closed");
  const shownLine = q<HTMLElement>(".sl-saveas-shown"), said = q<HTMLElement>(".sl-saveas-said");
  const refresh = () => {
    surf.hidden = !SURFACES.has(fmt.value);
    // Which structures go into the surfaces, said (the mockup, state 3).
    shownLine.textContent = items.map((id) => {
      const st = segs.open.stateOf(id);
      if (!st) return "";
      const n = structuresForSurfaces(st.structures).length, all = st.structures.length;
      const words = n === all ? `all ${all} structures` : `the structures shown in Segmentations: ${n} of ${all}`;
      return items.length > 1 ? `${nameOf(id)}: ${words}.` : `${words[0].toUpperCase()}${words.slice(1)}.`;
    }).filter(Boolean).join(" ");
  };
  fmt.addEventListener("change", () => { try { localStorage.setItem(FORMAT_MEMORY, fmt.value); } catch { /* private window */ } refresh(); });
  const tipLine = document.createElement("div");
  tipLine.className = "sl-hint sl-saveas-tip";
  fmt.closest(".sl-row")?.after(tipLine);
  const sayTip = () => { tipLine.textContent = FORMAT_TIPS[fmt.value] ?? ""; };
  fmt.addEventListener("change", sayTip);
  sayTip();
  closed.addEventListener("change", () => { closedChoice = closed.checked; });
  refresh();
  q<HTMLButtonElement>(".sl-saveas-cancel").addEventListener("click", () => w.close());
  const go = q<HTMLButtonElement>(".sl-saveas-go");
  go.addEventListener("click", () => void runAction(go, async () => {
    said.replaceChildren();
    if (all3d) {
      // ONE FILE OF EVERY SEGMENTATION SHOWN IN 3D, each structure named "segmentation · structure" (version 1's).
      const line = document.createElement("div");
      line.textContent = "Everything shown in 3D: saving…";
      said.appendChild(line);
      let parts = 0;
      try {
        // The label maps copied only when its turn comes (the 5d-2 critic, finding 4): not while it waits for another file.
        // One that cannot be given (overlapping structures: the 3D view draws only its first map) is left out and said.
        const skipped: string[] = [];
        const r = await oneFile("Making the surfaces of everything shown in 3D", (signal) => {
          const got = items.map((id) => ({ id, p: segmentationPart(open, id, true) }));
          for (const x of got) if ("why" in x.p) skipped.push(`${nameOf(x.id)} (${x.p.why})`);
          const ok = got.flatMap((x) => "why" in x.p || !x.p.part.structures.length ? [] : [{ id: x.id, p: x.p }]);
          parts = ok.length;
          if (!ok.length) throw new Error("Nothing shown in 3D can be saved.");
          return saveSegmentationAsFile({ format: fmt.value, name: "Everything shown in 3D", closed: closed.checked, parts: ok.map((x) => ({ ...x.p.part, prefix: nameOf(x.id) })) }, ok.map((x) => x.p.labels), signal);
        });
        line.textContent = `Everything shown in 3D: saved as ${r.name} (${size(r.bytes)}; ${parts} ${parts === 1 ? "segmentation" : "segmentations"}, ${r.note}) at the top of your Downloads folder${r.inICloud ? " in iCloud Drive" : ""}.${skipped.length ? ` Left out: ${skipped.join("; ")}.` : ""}`;
        shell.setStatus(line.textContent);
      } catch (e) {
        line.textContent = `Everything shown in 3D: not saved. ${(e as Error).message}`;
        shell.setStatus(line.textContent);
        throw e;
      }
      return;
    }
    let failed = 0, firstFailure = "", stopped = false;
    // One after the other, and after any other window's (oneFile's lane): two whole-body label maps are never sent at once,
    // and each is copied only when its turn comes. Stop ends the rest of the list too (the 5d-2 critic, finding 5).
    for (const id of items) {
      const line = document.createElement("div");
      const name = nameOf(id);
      line.textContent = `${name}: ${stopped ? "not saved (stopped)." : "saving…"}`;
      said.appendChild(line);
      if (stopped) { failed++; continue; }
      try {
        const r = await oneFile(SURFACES.has(fmt.value) ? `Making the surfaces of ${name}` : `Saving ${name} as a file`, (signal) => {
          const p = segmentationPart(open, id, SURFACES.has(fmt.value));
          if ("why" in p) throw new Error(p.why);
          if (!p.part.structures.length) throw new Error("It has no structures to save.");
          return saveSegmentationAsFile({ format: fmt.value, name, closed: closed.checked, parts: [p.part] }, [p.labels], signal);
        }, () => { stopped = true; });
        line.textContent = `${name}: saved as ${r.name} (${size(r.bytes)}; ${r.note}) at the top of your Downloads folder${r.inICloud ? " in iCloud Drive" : ""}.`;
      } catch (e) {
        failed++;
        line.textContent = `${name}: not saved. ${(e as Error).message}`;
        if (!firstFailure) firstFailure = `${name}: ${(e as Error).message}`;
      }
    }
    shell.setStatus(failed ? `${items.length - failed} of ${items.length} saved. Not saved: ${firstFailure}` : `${items.length === 1 ? "Saved" : `${items.length} saved`} at the top of your Downloads folder.`);
    if (failed) throw new Error(`${failed} not saved`);
  }, { busyLabel: "Saving…", doneLabel: "Saved ✓", failedLabel: items.length === 1 ? "Not saved" : "Not all saved" }).catch(() => {}));
}

type SegPart = Exclude<ReturnType<typeof segmentationPart>, { why: string }>;

/** "Packed (smaller)" for .seg.nrrd, as last chosen (version 1's ".seg.nrrd packed" made the format's option, piece 5e). */
const remembered = (): { format: string; packed: boolean } => {
  let f = "seg-nrrd";
  try { f = localStorage.getItem(FORMAT_MEMORY) ?? f; } catch { /* private window */ }
  return f === "seg-nrrd-gz" ? { format: "seg-nrrd", packed: true } : { format: f, packed: false };
};

/** SAVE AS FILE… IN THE SYSTEM'S OWN SAVE PANEL (step 6 piece 5e; the mockup save-segmentation-panel-2026-11-24.html, Ron:
 *  "build as drawn"). One panel per segmentation, one after the other (Load / Save's list may tick several); for everything
 *  shown in 3D, one. The panel, after Preview's Export: the name (the segmentation's as it reads), Downloads to start,
 *  Format with its own option under it, a line on what goes in; the format and option used last. The server makes the
 *  file and sends it back; the window writes it where the person chose. One file at a time, its banner with Cancel. */
async function savePanelFlow(shell: AppShell, open: OpenScans, segs: Segs, items: readonly string[], drawn: ReturnType<typeof shownIn3D> | undefined, nameOf: (id: string) => string): Promise<boolean> {
  const all3d = drawn !== undefined;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const surfaceWords = (id: string) => {
    const st = segs.stateOf(id);
    const all = st?.structures.length ?? 0, n = st ? structuresForSurfaces(st.structures).length : 0;
    return n === all ? `all ${all}` : `${n} of ${all}, the ones shown in Segmentations`;
  };
  const shown3D = all3d ? `${plural(drawn!.reduce((a, x) => a + x.structures, 0), "structure")} shown in 3D, from ${plural(drawn!.length, "segmentation")}` : "";
  const formatsFor = (id: string | undefined): PanelFormat[] => {
    const surf = (ending: string, label: string, tail: string): PanelFormat => ({ id: ending.slice(1), label, ending, option: { label: "Closed, for 3D printing", on: closedChoice }, line: `${all3d ? shown3D : surfaceWords(id!)}${tail}` });
    const st = id ? segs.stateOf(id) : undefined;
    return [
      ...(all3d ? [] : [{ id: "seg-nrrd", label: ".seg.nrrd", ending: ".seg.nrrd", option: { label: "Packed (smaller)", on: remembered().packed }, line: `${plural(st?.structures.length ?? 0, "structure")}, named and colored; 3D Slicer opens it` }]),
      surf(".stl", "STL (surfaces)", "; no names or colors"),
      surf(".obj", "OBJ (surfaces, named and colored)", ", named and colored"),
    ];
  };
  const jobs: { id?: string; name: string }[] = all3d ? [{ name: "Everything shown in 3D" }] : items.map((id) => ({ id, name: nameOf(id) }));
  let cancelledAll = false;
  const start = await downloadsFolder();
  for (const job of jobs) {
    if (cancelledAll) break;
    const formats = formatsFor(job.id);
    const last = remembered();
    const answer = await showSavePanel({ title: all3d ? "Save everything shown in 3D" : "Save as file", name: panelFileStem(job.name), formats, format: formats.some((f) => f.id === last.format) ? last.format : formats[0].id, ...(start ? { start } : {}) });
    // CANCEL MEANS ONE THING (the 5e critic, finding 11): the panel's Cancel, like the banner's, ends the saving; the rest
    // is not asked.
    if ("cancelled" in answer) { cancelledAll = true; break; }
    if ("error" in answer) { notSaved(shell, job.name, answer.error); continue; }
    const format = answer.format === "seg-nrrd" && answer.option ? "seg-nrrd-gz" : answer.format;
    try { localStorage.setItem(FORMAT_MEMORY, format); } catch { /* private window */ }
    const surfaces = SURFACES.has(format);
    if (surfaces) closedChoice = answer.option;
    try {
      const r = await oneFile(surfaces ? `Making the surfaces of ${job.name}` : `Saving ${job.name} as a file`, async (signal, work) => {
        let parts: { part: SegPart; prefix?: string }[];
        const skipped: string[] = [];
        if (all3d) {
          const got = items.map((id) => ({ id, p: segmentationPart(open, id, true) }));
          for (const x of got) if ("why" in x.p) skipped.push(`${nameOf(x.id)} (${x.p.why})`);
          parts = got.flatMap((x) => "why" in x.p || !x.p.part.structures.length ? [] : [{ part: x.p, prefix: nameOf(x.id) }]);
          if (!parts.length) throw new Error("Nothing shown in 3D can be saved.");
        } else {
          const p = segmentationPart(open, job.id!, surfaces);
          if ("why" in p) throw new Error(p.why);
          if (!p.part.structures.length) throw new Error("It has no structures to save.");
          parts = [{ part: p }];
        }
        const head = { format, name: job.name, closed: answer.option, parts: parts.map((x) => ({ ...x.part.part, ...(x.prefix ? { prefix: x.prefix } : {}) })) };
        const response = await segmentationFileForPage(head, parts.map((x) => x.part.labels), signal);
        const note = decodeURIComponent(response.headers.get("x-albula-note") ?? "");
        // WRITING, SAID WITH HOW FAR (the mockup, state 5; the 5e critic, finding 4).
        const total = Number(response.headers.get("content-length") ?? 0);
        work.say(`Writing ${answer.file}`, "MB");
        const mb = (n: number) => Math.max(1, Math.round(n / 1e6));
        if (total) work.step(0, mb(total));
        const done = await writeChosen(answer.token, response, signal, (n) => { if (total) work.step(Math.min(mb(n), mb(total)), mb(total)); });
        return { ...done, note, skipped };
      }, () => { cancelledAll = true; }, "panel");
      // SAID ON A CARD, the status line a second place (the 5e critic, finding 2; MODULE-DESIGN-RULES).
      const said = `“${job.name}” is saved as ${r.file} (${size(r.bytes)}; ${r.note}) in ${r.folder.replace(/^.*[/\\]/, "") || r.folder}.${r.file !== answer.file ? ` (A file named ${answer.file} appeared there while it was made, so it got this name.)` : ""}${r.skipped.length ? ` Left out: ${r.skipped.join("; ")}.` : ""}`;
      shell.notify({ title: "Saved", body: `<p>${esc(said)}</p>`, ttl: 8000 });
      shell.setStatus(said);
    } catch (e) {
      if ((e as Error).message === CANCELLED.panel) { shell.setStatus(`${job.name}: ${CANCELLED.panel}`); continue; }
      notSaved(shell, job.name, (e as Error).message);
    }
  }
  return cancelledAll;
}

/** Not saved: a card that stays until it is read, and the status line. */
function notSaved(shell: AppShell, name: string, why: string): void {
  shell.notify({ title: "Not saved", body: `<p>${esc(`“${name}” was not saved. ${why}`)}</p>`, actions: [{ label: "OK", primary: true, onClick: () => {} }] });
  shell.setStatus(`${name}: not saved. ${why}`);
}
