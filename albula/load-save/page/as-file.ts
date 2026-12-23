// LOAD / SAVE'S SAVE SECTION: WHAT IS OPEN, TO SAVE (2026-11-15, Ron approving mockups/save-rename-2026-11-15.html; it
// replaces 3b's "As a file…" list, where the page made each file in memory). Every open scan on a row: a tick to choose
// it, its name (one click renames it, the shared row: core/frame/row-actions.ts), ⋯ and a right-click with Rename,
// Save as file… and Close. Save as file… (above the list: nothing important under a list, MODULE-DESIGN-RULES) opens the one
// window for the ticked scans (save-as.ts); the server writes the files from the working copies.
//
// SEGMENTATIONS TOO (step 6 piece 5d-2; the mockup mockups/save-segmentation-file-2026-11-23.html, state 4; Ron, 2026-11-23:
// "Build as drawn"): each scan's segmentations on rows under it, with a tick, "not saved" when they are not, ⋯ with Save as
// file…; and version 1's "Everything shown in 3D" row at the top while a segmentation is shown in 3D (one STL or OBJ of every
// structure seen; render/demos/save-panel.ts at v1). Save as file… opens the window for what is ticked: the scans' window,
// the segmentations' window (save-segmentation-as.ts), or both.

import { hasSystemPanel } from "./system-panel.ts";
import type { AppShell } from "../../core/frame/frame.ts";
import { addRowMenu, makeNameEditable, startEditing } from "../../core/frame/row-actions.ts";
import { shownMemberOf, shownNow, type OpenScan, type OpenScans, scratchName, segmentationsOpen } from "./asks.ts";
import { openSaveAs } from "./save-as.ts";
import { EVERYTHING_3D, openSegmentationSaveAs, shownIn3D } from "./save-segmentation-as.ts";
import { plainFileStem } from "../shared/file-name.ts";
import { unsavedWorkOn } from "../../core/unsaved-work.ts";
export { plainFileStem };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The list in `box`, kept up to date with what is open; `saveAsBtn` opens the window for the ticked scans. A SERIES OF
 *  MANY VOLUMES IS ONE LINE (2026-11-15, Ron: a diffusion scan saves as one multi-frame DICOM): ticked, renamed and saved
 *  as one; its line says how many volumes. */
export function mountAsFile(box: HTMLElement, shell: AppShell, open: OpenScans, saveAsBtn: HTMLButtonElement, onCount?: (scans: number) => void): (() => void) & { shown(): void } {
  const ticked = new Set<string>(); // by series: keyOf
  // Segmentations ticked, by their entry; EVERYTHING_3D for the row of everything shown in 3D.
  const segTicked = new Set<string>();
  const segsNow = () => { const g = segmentationsOpen(); return "why" in g ? undefined : g.open; };
  // The row's key in its data-key attribute: JSON of the pair, which survives HTML (a NUL between the two did not: the HTML
  // parser replaces it, and no ticked row matched; found trying the window, 2026-11-15).
  const keyOf = (s: OpenScan) => JSON.stringify([s.database, s.series]);
  // What a line is called: a scan's own name, or a series of many volumes by the series' name.
  const nameOf = (scans: OpenScan[]) => scans.length > 1 ? scans[0].seriesName : scans[0] ? open.nameOf(scans[0].scan) || scans[0].seriesName : "";
  const groups = () => {
    const m = new Map<string, OpenScan[]>();
    for (const s of open.list()) m.set(keyOf(s), [...(m.get(keyOf(s)) ?? []), s]);
    return [...m.entries()];
  };
  const sync = () => {
    const n = ticked.size + segTicked.size;
    saveAsBtn.disabled = n === 0;
    onCount?.(open.list().length);
    saveAsBtn.title = n ? `Save what is ticked as ${n === 1 ? "a file" : "files"}: ${hasSystemPanel() ? "scans in your Downloads folder, segmentations where you choose" : "choose how in the window"}` : "Tick what to save first (or use ⋯ on a row)";
  };
  let drawnAs = "";
  /** What the list shows, in one string: a change elsewhere (an opacity slider's every step) that does not change it draws
   *  nothing (the 5d-2 critic, finding 6). */
  const signature = () => {
    const segs = segsNow();
    return JSON.stringify([groups().map(([k, s]) => [k, nameOf(s), s.length]), segs?.list().map((x) => [x.segmentation, x.scan, segs.nameOf(x.segmentation)]),
      segs?.unsaved().map((x) => x.segmentation), segs ? shownIn3D(segs, open) : []]);
  };
  const renderIfChanged = () => {
    // Not under a name being typed: drawn when the typing ends.
    if (box.contains(document.activeElement) && (document.activeElement as HTMLElement)?.isContentEditable) return;
    if (signature() !== drawnAs) render();
  };
  const render = () => {
    drawnAs = signature();
    const g = groups();
    for (const k of [...ticked]) if (!g.some(([key]) => key === k)) ticked.delete(k);
    const segs = segsNow();
    const segList = (segs?.list() ?? []).filter((x) => shownNow(x.segmentation));
    const shown = segs ? shownIn3D(segs, open) : [];
    for (const k of [...segTicked]) if (k === EVERYTHING_3D ? !shown.length : !segList.some((x) => x.segmentation === k)) segTicked.delete(k);
    const unsaved = new Set((segs?.unsaved() ?? []).map((x) => x.segmentation));
    const segRows = (scans: OpenScan[]) => segList.filter((x) => scans.some((s) => s.scan === x.scan)).map((x) =>
      `<div class="sl-row sl-save-item sl-save-seg" data-row data-seg="${esc(x.segmentation)}"><input type="checkbox" class="sl-save-tick" title="Choose this segmentation for Save as file…"${segTicked.has(x.segmentation) ? " checked" : ""}><span class="sl-save-name">▦ ${esc(segs?.nameOf(x.segmentation) ?? "Segmentation")}</span>${unsaved.has(x.segmentation) ? `<span class="sl-hint" title="Not in a database yet: Save, or ⋯ › Save to DICOM in Segmentations">not saved</span>` : ""}</div>`).join("");
    const all3d = shown.length
      ? `<div class="sl-row sl-save-item sl-save-all3d" data-seg="${EVERYTHING_3D}"><input type="checkbox" class="sl-save-tick" title="Choose everything shown in 3D for Save as file…: one STL or OBJ"${segTicked.has(EVERYTHING_3D) ? " checked" : ""}><span class="sl-save-name" title="One file of every structure you see in the 3D view, from all the segmentations shown: a model of the whole scene, or of everything for a 3D print">Everything shown in 3D <span class="sl-hint">· ${shown.length} ${shown.length === 1 ? "segmentation" : "segmentations"}, ${shown.reduce((n, x) => n + x.structures, 0)} structures</span></span></div>`
      : "";
    box.innerHTML = g.length
      ? all3d + g.map(([key, scans]) => `<div class="sl-row sl-save-item" data-row data-key="${esc(key)}"><input type="checkbox" class="sl-save-tick" title="Choose this scan for Save as file…"${ticked.has(key) ? " checked" : ""}><span class="sl-save-name">${esc(nameOf(scans))}</span>${scans.length > 1 ? `<span class="sl-hint">${scans.length} volumes</span>` : ""}<span class="sl-chip" title="Where it is kept">${esc(scans[0].database === scratchName() ? "looked at" : scans[0].database)}</span></div>${segRows(scans)}`).join("")
      : `<p class="sl-hint">Nothing to save yet: open a scan first.</p>`;
    for (const row of box.querySelectorAll<HTMLElement>("[data-seg]")) {
      const id = row.dataset.seg!;
      (row.querySelector(".sl-save-tick") as HTMLInputElement).addEventListener("change", (e) => {
        if ((e.target as HTMLInputElement).checked) segTicked.add(id); else segTicked.delete(id);
        sync();
      });
      // ⋯ and a right-click on every row (the 5d-2 critic, finding 8); renaming a segmentation is the Segmentations module's.
      if (id !== EVERYTHING_3D) addRowMenu(row, () => [
        { label: "Save as file…", title: "Save this segmentation as a file: .seg.nrrd, or its surfaces as STL or OBJ", run: () => openSegmentationSaveAs(shell, open, [id]) },
      ], `“${segsNow()?.nameOf(id) ?? "the segmentation"}”`);
      else addRowMenu(row, () => [
        { label: "Save as file…", title: "Save every structure shown in 3D as one STL or OBJ file", run: () => openSegmentationSaveAs(shell, open, [], { everything3D: true }) },
      ], "everything shown in 3D");
    }
    for (const row of box.querySelectorAll<HTMLElement>(".sl-save-item[data-key]")) {
      const key = row.dataset.key!;
      const scans = () => groups().find(([k]) => k === key)?.[1] ?? [];
      const nameEl = row.querySelector(".sl-save-name") as HTMLElement;
      const get = () => nameOf(scans());
      const commit = (v: string) => {
        const s = scans();
        if (!s.length) return "The name was not kept.";
        const ok = s.length > 1 ? open.renameSeries(s[0].database, s[0].series, v) : open.rename(s[0].scan, v);
        return ok ? undefined : "The name was not kept.";
      };
      makeNameEditable(nameEl, { get, commit });
      (row.querySelector(".sl-save-tick") as HTMLInputElement).addEventListener("change", (e) => {
        if ((e.target as HTMLInputElement).checked) ticked.add(key); else ticked.delete(key);
        sync();
      });
      addRowMenu(row, () => [
        { label: "Rename", run: () => startEditing(nameEl, get(), commit) },
        { label: "Save as file…", title: "Save this scan as a file: choose where and how in the window", run: () => openSaveAs(shell, open, scans().map((s) => s.scan)) },
        { label: "Close", title: "Closes it in this session. Anything saved in a database stays there.", run: () => {
          const s = scans().map((x) => x.scan);
          // A SEGMENTATION ON IT NOT SAVED (the day's bedtime critic, finding 2): closing the scan closes it too; asked first,
          // through the core's unsaved work by the scans it lies on, as every closing of scans asks (step 7 piece 1).
          const lost = unsavedWorkOn(s);
          if (!lost.length) { open.closeAll(s); return; }
          // A question card, as the close question is (not the browser's confirm, which Albula's window does not show).
          shell.notify({ title: `Close “${get()}”?`, body: `<p>Also closed, and so lost:</p><p>${lost.map(esc).join("<br>")}</p>`,
            actions: [{ label: "Close", onClick: () => open.closeAll(s) }, { label: "Keep", primary: true, onClick: () => {} }], onClose: () => {} });
        } },
      ], `“${get()}”`);
    }
    sync();
  };
  saveAsBtn.addEventListener("click", () => {
    // ONE WINDOW AT A TIME (the 5d-2 critic, finding 7: up to three lay on top of each other): the scans', then the
    // segmentations', then everything shown in 3D, each when the one before is closed.
    const scanIds = open.list().filter((s) => ticked.has(keyOf(s))).map((s) => s.scan);
    const segIds = [...segTicked].filter((x) => x !== EVERYTHING_3D).map((x) => shownMemberOf(x));
    const steps: ((next: () => void) => void)[] = [];
    if (scanIds.length) steps.push((next) => openSaveAs(shell, open, scanIds, next));
    // Cancel in the system's panel ends the saving: what was to follow is not shown (the 5e critic, finding 11).
    if (segIds.length) steps.push((next) => openSegmentationSaveAs(shell, open, segIds, { onClose: next, onCancelled: () => {} }));
    if (segTicked.has(EVERYTHING_3D)) steps.push((next) => openSegmentationSaveAs(shell, open, [], { everything3D: true, onClose: next }));
    const run = (i: number) => { if (i < steps.length) steps[i](() => run(i + 1)); };
    run(0);
  });
  render();
  const offScans = open.onChange(renderIfChanged);
  // Segmentations opened, closed, renamed, saved or shown otherwise: the rows follow, when what they show changes.
  const offSegs = segsNow()?.onChange(renderIfChanged);
  /** The list opened: with one thing open it is ticked already, as there is nothing to choose between. */
  const opened = () => {
    const g = groups();
    if (ticked.size + segTicked.size === 0 && g.length === 1 && !box.querySelector("[data-seg]")) { ticked.add(g[0][0]); render(); }
  };
  return Object.assign(() => { offScans(); offSegs?.(); }, { shown: opened });
}

