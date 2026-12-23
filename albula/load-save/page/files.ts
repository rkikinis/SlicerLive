// FILES… (Albula version 2, step 3a, 2026-11-13): the box under Load / Save's Files…, dropping on the views, and ⌘O.
// Carried from version 1's render/demos/load-panel.ts (at 200fe11: the box's markup, Choose…, "Also add to" and its
// question, the series list, the drop and its overlay), working through the server's half (load-save/server/take-in.ts) instead
// of reading files in the page:
//   - Choose… shows the Mac's own open panel (files or folders, one panel; Ron, 2026-11-07); a drop sends the page's
//     files to the server, folders walked as today;
//   - what was chosen is taken in by what it is: a database folder whole, NRRD and NIfTI opened at once from their
//     working copies, DICOM grouped into series, listed here to pick, each opening from its working copy (begun at once
//     in the background); with "Also add to" ticked the DICOM goes into that database, after a question if it holds
//     public data; unticked, into the scratch place, gone when Albula quits.
// A scene's file (Package…'s one file) opens here (step 5 piece 8c); a scene packaged as a folder by version 1 does not yet.

import type { AppShell } from "../../core/frame/frame.ts";
import { runAction } from "../../core/frame/frame.ts";
import { type Database, databases, type OpenScan, type OpenScans, openSeries, openVolumeFile, scratchName, segmentationsOpen } from "./asks.ts";
import { chooseOnMac, lookAt, readSegmentationFile, takeDatabase, type TakenIn, takeIn, uploadFile } from "./requests.ts";
import { askAboutOtherPatients, sayWarnings } from "./other-patient.ts";
import { notOpenedLines, scanName } from "./segmentation-scan.ts";

export interface FilesContext {
  open: OpenScans;
  shown(scans: OpenScan[], each?: boolean): Promise<void>;
  /** The database at the top of Load / Save, by name. */
  current(): string | undefined;
  /** Reads which database is at the top, now (a drop can come before the face has read it; critic 2026-11-19, rerun R1). */
  settle(): Promise<void>;
  /** Shows Load / Save with this box open (⌘O). */
  showFiles(): void;
  /** Databases were taken in: the face reads the list again. */
  databasesChanged(): void;
  /** Opens *Database…* on this database (the button on the notice after scans were added). */
  openDatabase(name: string): void;
  /** A scene's file was chosen (step 5 piece 8c): the scene module's opening of it (scene-open.ts openSceneFromFile). */
  sceneFile?(token: string, name: string): Promise<boolean>;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a database's description says about the patients in it (true: real patients; false: public data). */
const holdsPatients = (d: Database): boolean | undefined => {
  try {
    const v = (JSON.parse(d.description ?? "{}") as { patientData?: unknown }).patientData;
    return typeof v === "boolean" ? v : undefined;
  } catch {
    return undefined;
  }
};

/** What was dropped, read while the drop event lasts (a DataTransfer is emptied once its event is over). */
export interface Dropped { entries: (FileSystemEntry | null)[]; files: File[] }

/** Reads a drop at once, in the event. */
export function grabDropped(dt: DataTransfer): Dropped {
  const entries = Array.from(dt.items ?? []).map((it) => (it as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.() ?? null);
  return { entries, files: Array.from(dt.files).filter((_, i) => !entries[i]?.isDirectory) };
}

/** DROPPED ON THE VIEWS AND ⌘O, LISTENED FOR FROM THE START (critic 2026-11-19, qa/2026-11-19-welcome.md finding 1: they
 *  were installed when the files box was first drawn, so once Albula opened on Welcome they did nothing until Load / Save
 *  had been opened; version 1 listened from the start). A drop or ⌘O shows Load / Save (drawing it the first time) and
 *  hands over to its box. */
export function listenForFiles(target: HTMLElement, o: { box(): Promise<{ dropped(d: Dropped): Promise<void> }>; showFiles(): void }) {
  // DROPPED ON THE VIEWS (Ron, 2026-10-01: "Drag and drop?"): every file, folders walked; sent to the server, which takes
  // them in as Choose… does.
  const overlay = document.createElement("div");
  overlay.className = "sl-drop"; overlay.textContent = "Drop scans, volume files or a scene's file to load"; overlay.hidden = true;
  target.appendChild(overlay);
  let depth = 0;
  const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
  target.addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; overlay.hidden = false; });
  target.addEventListener("dragover", (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer!.dropEffect = "copy"; });
  target.addEventListener("dragleave", (e) => { if (!hasFiles(e)) return; if (--depth <= 0) { depth = 0; overlay.hidden = true; } });
  target.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; overlay.hidden = true;
    const d = grabDropped(e.dataTransfer!);
    void o.box().then((b) => b.dropped(d));
  });
  // ⌘O IS SLICER'S ADD DATA: files from disk; Load / Save with Files… open (version 1, critic 2026-11-07, finding 13).
  document.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "o" || e.shiftKey || e.altKey) return;
    e.preventDefault();
    o.showFiles();
  });
}

export function mountFiles(box: HTMLElement, shell: AppShell, ctx: FilesContext): { refresh(): void; choose(): void; databaseRenamed(from: string, to: string): void; dropped(d: Dropped): Promise<void> } {
  // A DATABASE RENAMED meanwhile (Manage databases; critic 2026-11-15 rename, finding 7): what this list and its notices
  // name is followed to the new name when clicked.
  const renamed = new Map<string, string>();
  const now = (name: string) => { for (let i = 0; i < 20 && renamed.has(name); i++) name = renamed.get(name)!; return name; };
  box.innerHTML = `
    <div class="sl-row sl-add-row" title="DICOM scans loaded from disk are also copied into this database, so they are there next time, after the disc or stick is gone. Volume files (NRRD, NIfTI) are not DICOM and are not added.">
      <label><input type="checkbox" class="sl-add-db" checked> Also add to</label>
      <select class="sl-add-db-which" style="min-width:0;flex:1"></select>
    </div>
    <div class="sl-actions">
      <button data-act="choose" title="Files or folders: DICOM scans (a disc, a USB stick, an export), NRRD or NIfTI files, a database folder. Albula tells which each is.">Choose…</button>
    </div>
    <div class="sl-series" hidden><h3>Series</h3><div class="sl-series-list"></div></div>`;
  const addBox = box.querySelector(".sl-add-db") as HTMLInputElement, addWhich = box.querySelector(".sl-add-db-which") as HTMLSelectElement;
  const seriesBox = box.querySelector(".sl-series") as HTMLElement, seriesList = box.querySelector(".sl-series-list") as HTMLElement;
  const status = (s: string) => shell.setStatus(s);

  // "ALSO ADD TO" FOLLOWS THE DATABASE AT THE TOP, until the person chooses another here (version 1, critic 2026-11-07,
  // finding 5).
  let chosenByHand = false;
  let known: Database[] = [];
  const fillAddWhich = async () => {
    try { known = (await databases()).filter((d) => d.inUse); } catch { known = []; }
    const keep = chosenByHand ? addWhich.value : ctx.current() ?? "";
    addWhich.innerHTML = known.length ? known.map((d) => `<option value="${esc(d.name)}">${esc(d.name)}</option>`).join("") : `<option value="">No database yet</option>`;
    addWhich.value = known.some((d) => d.name === keep) ? keep : (ctx.current() ?? known[0]?.name ?? "");
    addBox.disabled = addWhich.disabled = !known.length;
  };
  addWhich.addEventListener("change", () => { chosenByHand = true; });
  const addTarget = (): Database | undefined => addBox.checked ? known.find((d) => d.name === addWhich.value) : undefined;

  /** ASKED FIRST when the database says it holds public data (version 1; critic 2026-10-01, finding 2): scans from a
   *  disc are usually a patient's. True to go on. */
  const okForTarget = (d: Database) => holdsPatients(d) !== false ? Promise.resolve(true) : new Promise<boolean>((resolve) => {
    shell.notify({
      title: `“${d.name}” holds public data`,
      body: "<p>These scans are about to be copied into it. If they are not public — a patient's scans from a disc, say — choose another database under <i>Also add to</i>.</p>",
      actions: [{ label: "Add them anyway", onClick: () => resolve(true) }, { label: "Don't add", primary: true, onClick: () => resolve(false) }],
      onClose: () => resolve(false), // closed with its ×: Don't add (critic 2026-11-19, piece 3a, rerun R2: it waited for ever)
    });
  });

  /** Opens what was taken in that opens at once (volume files), lists the series to pick, and says what happened. */
  const afterTakeIn = async (r: TakenIn) => {
    if (r.imported && r.into && r.into !== scratchName()) {
      const lines: string[] = [];
      const i = r.imported;
      if (i.series.length) lines.push(`${plural(i.patients, "patient")}, ${plural(i.series.length, "scan")} (${plural(i.instances, "image")}) added to ${r.into}.`);
      if (i.already) lines.push(`${plural(i.already, "image")} ${i.already === 1 ? "was" : "were"} already there and left as they were.`);
      if (i.failed.length) lines.push(`Not added: ${i.failed.map((f) => `${f.description || "a scan"} (${f.error})`).join("; ")}.`);
      if (i.skippedCount) {
        const kinds = new Map<string, number>();
        for (const s of i.skipped) kinds.set(s.reason, (kinds.get(s.reason) ?? 0) + 1);
        const top = [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([why, n]) => `${n} × ${why}`);
        lines.push(`Left out: ${plural(i.skippedCount, "file")}${top.length ? ` (${top.join("; ")})` : ""}.`);
      }
      lines.push(...i.notes);
      const title = i.failed.length ? "Some scans were not added" : i.series.length ? `Added to ${r.into}` : i.already ? `Already in ${r.into}` : "No DICOM images found";
      const into = r.into;
      // A button, not only a sentence (version 1's "Open the DICOM database").
      shell.notify({ title, body: lines.map(esc).join("<br>"), actions: i.series.length || i.already ? [{ label: `Open ${into}`, primary: true, onClick: () => ctx.openDatabase(now(into)) }] : [] });
    }
    if (r.problems.length) shell.notify({ title: r.problems.length === 1 ? "Something was not taken in" : `${r.problems.length} things were not taken in`, body: r.problems.slice(0, 4).map(esc).join("<br>") });
    // Volume files open as they are (version 1: "NRRD and NIfTI open as they are").
    for (const v of r.volumes) {
      const o = await openVolumeFile(ctx.open, v.database, v.uid, v.name);
      if (o.ok) { await ctx.shown(o.scans); sayWarnings(shell, o.warnings); }
      else shell.notify({ title: `${v.name} could not be opened`, body: esc(o.why) });
    }
    // SEGMENTATION FILES (.seg.nrrd; Ron, 2026-12-12, "high priority"; version 1 opened them), after the scans: each onto
    // the open scan whose voxels it lies on (the newest first, so a file chosen with its scan finds it), as a segmentation
    // with the file's own names and colors (Slicer's file: the person's colors), not in a database.
    for (const f of r.segmentationFiles ?? []) await openSegmentationFile(f);
    // SCENES' FILES (step 5 piece 8c), one after the other, each opening as a scene.
    for (const f of r.sceneFiles ?? []) await ctx.sceneFile?.(f.token, f.name);
    showSeries(r.series);
    if (r.series.length) status(`${plural(r.series.length, "series", "series")} to choose from below Files…; their working copies are being made.`);
  };

  const openSegmentationFile = async (f: { token: string; name: string }) => {
    const so = segmentationsOpen();
    if ("why" in so) { shell.notify({ title: `${f.name} was not opened`, body: esc(`Segmentations: ${so.why}`) }); return; }
    const scans = ctx.open.list().slice().reverse();
    if (!scans.length) { shell.notify({ title: `${f.name} was not opened`, body: "Open the scan it was drawn on first, then open the file again." }); return; }
    // Every refusal kept, with its scan (critic 2026-12-13, finding 4).
    const tried: { scan: string; why: string }[] = [];
    for (const s of scans) {
      const v = ctx.open.volumeOf(s.scan);
      if (!v) continue;
      const read = await readSegmentationFile(f.token, { dims: v.dims, ijkToRAS: v.ijkToRAS });
      if (!read.ok) { tried.push({ scan: scanName(s), why: read.why }); continue; }
      if (!read.structures.length) { shell.notify({ title: `${f.name} holds no structures`, body: "" }); return; }
      const segs = so.open;
      const taken = new Set(segs.list().map((x) => segs.nameOf(x.segmentation)));
      let name = f.name;
      for (let k = 2; taken.has(name); k++) name = `${f.name} (${k})`;
      const opened = segs.open({
        scan: s.scan, name, layers: read.layers, visible: true, opacity: 1,
        structures: read.structures.map((x) => ({ value: x.value, name: x.name, color: x.color ?? [0.5, 0.5, 0.5], visible: true, opacity: 1, kept: { fileLabel: x.name, fileValue: x.fileValue } })),
        // What a save writes of it: where it came from (a file the person opened; its algorithm is not known).
        database: s.database, series: "", fromFile: true, kept: { origin: { madeBy: "file", file: `${f.name}.seg.nrrd` } },
      });
      if (!opened.ok) { shell.notify({ title: `${f.name} was not opened`, body: esc(opened.why) }); return; }
      for (const n of read.notes) status(n);
      status(`${name}: ${plural(read.structures.length, "structure")} opened on ${scanName(s)}.`);
      return;
    }
    shell.notify({ title: `${f.name} was not opened`, body: notOpenedLines(tried).map(esc).join("<br>") });
  };

  const showSeries = (list: TakenIn["series"]) => {
    seriesList.innerHTML = "";
    if (!list.length) { seriesBox.hidden = true; return; }
    seriesBox.hidden = false;
    for (const e of list) {
      const row = document.createElement("div");
      row.className = "sl-series-row";
      const b = document.createElement("button");
      b.textContent = `${e.modality || "?"} · ${e.description || e.uid.slice(-12)} · ${e.instances} img`;
      b.title = `${e.patientName || e.patientID} · ${e.database === scratchName() ? "only looked at: not kept when Albula quits" : `in ${e.database}`}`;
      b.addEventListener("click", () => void runAction(b, async () => {
        const patient = (e.patientID || e.patientName || "").trim();
        const database = now(e.database);
        if (await askAboutOtherPatients(shell, ctx.open, database, new Set([patient])) === "stop") return;
        if (ctx.open.isOpen(database, e.uid)) { status("It is open already."); return; }
        status(`opening ${e.description || "the series"}…`);
        const o = await openSeries(ctx.open, database, e.uid, patient, { description: e.description, modality: e.modality, number: null, patientId: e.patientID, patientName: e.patientName });
        if (!o.ok) { shell.notify({ title: "This series could not be loaded", body: esc(o.why) }); throw new Error(o.why); }
        await ctx.shown(o.scans);
        sayWarnings(shell, o.warnings);
        status(`${e.description || "The series"} opened in ${(o.ms / 1000).toFixed(1)} s${o.notice ? ` · ${o.notice}` : ""}`);
      }, { busyLabel: "Opening…", failedLabel: "Not opened" }).catch(() => {}));
      row.appendChild(b);
      seriesList.appendChild(row);
    }
  };

  const mb = (b: number) => b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;

  /** A DATABASE FOLDER, TAKEN IN WHOLE ONLY ON THE PERSON'S WORD (version 1's package window: move it there, the default,
   *  or copy it there; its size against the free space; Cancel). As version 1 (Ron, 2026-11-14: "Move as default and
   *  show a warning", "show both paths"): Move stays the default when the space is short, with the warning; where it is
   *  and where it goes are shown. */
  const askDatabase = (d: { name: string; bytes: number; free?: number; from: string; to: string }) => new Promise<"move" | "copy" | "cancel">((resolve) => {
    const short = d.free !== undefined && d.bytes > d.free;
    shell.notify({
      title: `“${d.name}” is a database`,
      body: `<p>${mb(d.bytes)}, with its scenes and records.</p>` +
        `<p>Now in: ${esc(d.from)}<br>Goes to: ${esc(d.to)}</p>` +
        `<p>Moving it takes it from where it is now; copying leaves it there too.</p>` +
        (short ? `<p><b>Warning: ${mb(d.bytes)} may be needed, and the disk has ${mb(d.free!)} free.</b></p>` : ""),
      actions: [
        { label: "Move it and add it", primary: true, onClick: () => resolve("move") },
        { label: "Copy it and add it", onClick: () => resolve("copy") },
        { label: "Cancel", onClick: () => resolve("cancel") },
      ],
      onClose: () => resolve("cancel"), // closed with its ×: Cancel (rerun R2)
    });
  });

  /** Takes in what the tokens name. First the server says what it is (nothing done), so the person is asked only what
   *  applies: a database folder, move or copy; DICOM into a database of public data, the question before. */
  const bringIn = async (tokens: string[]) => {
    if (!tokens.length) return;
    status(`looking at ${plural(tokens.length, "file or folder", "files and folders")}…`);
    let seen;
    try {
      seen = await lookAt(tokens);
    } catch (e) {
      shell.notify({ title: "The files were not read", body: esc((e as Error).message) });
      return;
    }
    if (seen.problems.length) shell.notify({ title: "Something was not taken in", body: seen.problems.slice(0, 4).map(esc).join("<br>") });
    for (const p of seen.packages) shell.notify({ title: `“${p}” is a packaged scene`, body: "This scene was packaged as a folder by an earlier Albula, which does not open yet. A scene packaged now is one file, and opens when it is chosen or dropped.", ttl: 10000 });
    for (const d of seen.databases) {
      if (d.listedAs) { shell.notify({ title: `“${d.name}” is in the list already`, body: `As “${esc(d.listedAs)}”. Choose it at the top of Load / Save.` }); continue; }
      const how = await askDatabase(d);
      if (how === "cancel") continue;
      status(`${how === "move" ? "Moving" : "Copying"} ${d.name} (${mb(d.bytes)})…`);
      const r = await takeDatabase(d.token, how === "move");
      if (!r.ok) { shell.notify({ title: `“${d.name}” was not taken in`, body: esc(r.why) }); continue; }
      ctx.databasesChanged();
      void fillAddWhich();
      shell.notify({ title: `“${r.name}” is in the list`, body: r.originalStays
        ? "Copied. The original is still where it was: Albula may not change that folder. If you no longer need it, put it in the Trash yourself in the Finder. Choose the copy at the top of Load / Save to open from it."
        : `${how === "move" ? "Moved" : "Copied"}. Choose it at the top of Load / Save to open from it.`, ttl: r.originalStays ? 20000 : 12000 });
    }
    if (!seen.dicom && !seen.volumeFiles && !seen.sceneFiles && !seen.segmentationFiles) { if (!seen.databases.length && !seen.packages.length) status("Nothing Albula reads was chosen."); return; }
    const rest = tokens.filter((t) => !seen.databases.some((d) => d.token === t));
    let target = seen.dicom ? addTarget() : undefined;
    if (target && !(await okForTarget(target))) { target = undefined; status("Not added: the scans are shown but not kept."); }
    status(`reading ${plural(seen.dicom + seen.volumeFiles + seen.sceneFiles + (seen.segmentationFiles ?? 0), "file")}…`);
    try {
      await afterTakeIn(await takeIn(rest, target?.name));
    } catch (e) {
      shell.notify({ title: "The files were not taken in", body: esc((e as Error).message) });
      status((e as Error).message);
    }
  };

  // CHOOSE…: ONE BUTTON, FILES OR FOLDERS (Ron, 2026-11-07), in the Mac's own open panel, shown by the server.
  const chooseBtn = box.querySelector('[data-act="choose"]') as HTMLButtonElement;
  // CHOOSE… STAYS CLICKABLE WHILE THE PANEL WAITS (Ron, 2026-11-14: "yes, a and b"): the panel can be lost on another
  // desktop, so a second click closes it and shows a new one where the person is (the server keeps one panel, the
  // newest; the closed one's click comes back as cancelled). The button turns busy only once something was chosen.
  chooseBtn.addEventListener("click", () => void (async () => {
    const chosen = await chooseOnMac("Choose files or folders: scans (a disc, a USB stick, an export), NRRD or NIfTI files, a scene's file, a database folder");
    if (chosen) await runAction(chooseBtn, () => bringIn(chosen.map((c) => c.token)), { busyLabel: "Reading…", failedLabel: "Not read" });
  })().catch((e) => status((e as Error).message)));

  // WHAT WAS DROPPED ON THE VIEWS (listenForFiles, above), taken in as Choose… does.
  async function dropped(d: Dropped): Promise<void> {
    const entries = d.entries;
    const all: File[] = [...d.files];
    const walk = async (dir: FileSystemDirectoryEntry) => {
      const reader = dir.createReader();
      for (;;) { // readEntries answers in batches; an empty batch is the end
        const batch = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries((r) => resolve(r), () => resolve([])));
        if (!batch.length) return;
        for (const en of batch) {
          if (en.name.startsWith(".")) continue;
          if (en.isDirectory) await walk(en as FileSystemDirectoryEntry);
          else { const f = await new Promise<File | null>((resolve) => (en as FileSystemFileEntry).file((x) => resolve(x), () => resolve(null))); if (f) all.push(f); }
        }
      }
    };
    // A DROPPED PACKAGE OR DATABASE FOLDER is named, not sent file by file (a dropped folder's place on disk is not known,
    // so a database can be taken in only through Choose…; critic 2026-11-13, finding 2).
    const has = (dir: FileSystemDirectoryEntry, name: string) => new Promise<boolean>((resolve) => dir.getFile(name, {}, () => resolve(true), () => resolve(false)));
    for (const en of entries) {
      if (!en?.isDirectory) continue;
      const dir = en as FileSystemDirectoryEntry;
      if (await has(dir, "scene.mrson.json")) { shell.notify({ title: `“${dir.name}” is a packaged scene`, body: "This scene was packaged as a folder by an earlier Albula, which does not open yet. A scene packaged now is one file, and opens when it is chosen or dropped.", ttl: 10000 }); continue; }
      if (await has(dir, "albula.sqlite") || await has(dir, "ctkDICOM.sql")) {
        shell.notify({ title: `“${dir.name}” is a database`, body: "To take a database in, choose its folder with Files… › Choose…: a dropped folder's place on disk is not known.", actions: [{ label: "Choose…", primary: true, onClick: () => chooseBtn.click() }] });
        continue;
      }
      await walk(dir);
    }
    if (!all.length) { shell.notify({ title: "Nothing to load", body: "What was dropped holds no files." }); return; }
    ctx.showFiles();
    // "ALSO ADD TO" KNOWN BEFORE THE FILES GO IN: a drop before Load / Save was ever shown draws it now, and its database
    // list is read in the background; without this the first drop could be copied into the first database in the list
    // instead of the one at the top (critic 2026-11-19, rerun R1).
    await ctx.settle();
    await fillAddWhich();
    const tokens: string[] = [];
    try {
      for (const [i, f] of all.entries()) {
        if (i % 25 === 0) status(`sending ${i + 1} of ${plural(all.length, "file")}…`);
        tokens.push((await uploadFile(f)).token);
      }
    } catch (e) {
      shell.notify({ title: "The dropped files were not taken in", body: esc((e as Error).message) });
      return;
    }
    await bringIn(tokens);
  }

  void fillAddWhich();
  // Choose… from elsewhere (Manage databases' Add from elsewhere…, step 3b): the same window and the same questions.
  return { refresh: () => { void fillAddWhich(); }, choose: () => chooseBtn.click(), databaseRenamed: (from, to) => { renamed.set(from, to); renamed.delete(to); }, dropped };
}
