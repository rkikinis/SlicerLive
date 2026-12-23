// LOAD / SAVE'S FACE (Albula version 2; redesigned 2026-12-22, Ron: "Conceptually: current database with selection option,
// current scene with selection option, full pop up that exists currently"; the mockup mockups/load-save-page-2026-12-22.html in
// version 2's folder, "Load save mockup looks good"). Three parts: the database by name, a click lists them all with what each
// holds; the scene by name (scene-pick.ts), with Close, Save as… and Save; and Scans and files: Files…, Save as file… and
// Database…, the full window (database-window.ts). Manage databases and Advanced are folded. Before it (2026-11-13): Open in
// three ways, Scenes… among them, and Save.
//
// Still off, each saying when it comes: Save one item to the database… and Terminology…, under Advanced.

import { hasSystemPanel } from "./system-panel.ts";
import type { AppShell } from "../../core/frame/frame.ts";
import { decorate, iconHtml, iconsOn } from "../../core/frame/pictures.ts";
import type { PageAsker } from "../../page/catalog.ts";
import type { LoadSavePageAsks } from "./declaration.ts";
import { setShownMember, setShownNow, ask, askWith, chooseDatabase, type Database, databases, mountManage, type OpenScan, type OpenScans, openTransferWindow, segmentationsOpen } from "./asks.ts";
import { openDatabaseWindow } from "./database-window.ts";
import { listenForFiles, mountFiles } from "./files.ts";
import { mountSceneRows } from "./scene-rows.ts";
import { savable } from "./save-segmentations.ts";
import { sceneDatabaseRenamed } from "./scene-open.ts";
import { openSceneFromFile, openSavedScene, saveSegmentationsOnly, watchOpenScene, segmentationsPanel } from "./scene-open.ts";
import { initSceneControl, keyLabel, listenForSceneKeys, sceneControl } from "./scene-control.ts";
import type { SceneControlPlace } from "../../core/scene-control-place.ts";
import type { OnScreen } from "../shared/scene-look.ts";
import type { Look } from "../../core/views/look.ts";
import { mountAsFile } from "./as-file.ts";
import { CARET, databaseRow, type ListPop, openListPop } from "./list-pop.ts";
import { mountScenePick } from "./scene-pick.ts";
import { openSaveAs } from "./save-as.ts";
import { openSegmentationSaveAs } from "./save-segmentation-as.ts";
import type { Keys } from "../../core/keys.ts";
import { keysHtml } from "../../core/frame/keys-box.ts";

export interface LoadSaveContext {
  open: OpenScans;
  /** What was opened, to be shown in the views. */
  shown(scans: OpenScan[], each?: boolean): Promise<void>;
  /** HOW A SAVED SCENE WAS SHOWN, PUT BACK (step 5 piece 3b): the page's (core/views/look.ts applyLook, through the core);
   *  what could not be, in words. */
  present?(look: Look & { shadingVersion?: number }): Promise<string[]>;
  /** What is on screen now, for Save (the page's; step 5 piece 4). */
  capture?(): OnScreen;
  /** The picture a save keeps (the page's views; step 5 piece 4c). */
  picture?(o?: { slices?: boolean }): Promise<Blob | null>;
  /** The build that saves, written into the scene. */
  producer?: string;
  /** The element dropped files land on (the views). */
  dropTarget: HTMLElement;
  /** The module that lists what is open (version 1: the scene's data module), shown after Load and close. */
  listModule: string;
  /** The Segmentations module's panel, when it runs: shown when a scene with segmentations opens (version 1's). */
  segmentationsModule?: string;
}

export const LOAD_SAVE = "add-data"; // today's id, so a remembered module and links find it
/** Where Load / Save's mouse and keys are listed (core/keys.ts): its own name. */
const LOAD_SAVE_KEYS = "Load / Save";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A button that is there and does not work yet: off, and its tooltip says when it comes. */
function later(b: HTMLButtonElement, when: string) {
  b.disabled = true;
  b.title = `${b.title ? `${b.title}\n\n` : ""}Not available yet: it comes ${when}.`;
}

/** What page/main.ts gives Load / Save when it starts it: its asker (the page's catalog; Ron, 2026-11-17 morning, "The page
 *  halves also reach other modules only through the core": "A"), and the rest of its context. The list of scans open is
 *  asked of the Scenes module through it. */
export type LoadSaveStart = Omit<LoadSaveContext, "open"> & { ask: PageAsker<LoadSavePageAsks>;
  /** The core's list of actions on open scans: Load / Save adds its Save as… (core/scan-actions.ts; Ron, 2026-11-17,
   *  12:15, "A"), shown wherever the open scans are listed. */
  actions?: { add(owner: string, a: { label: string; title: string; run(scans: string[]): void }): void };
  /** The core's list of actions on open segmentations: Load / Save adds Save to DICOM, for those not saved yet (step 6
   *  piece 4c-2), shown in the Segmentations ⋯, the Scenes list's rows and the AI segmentations notice. */
  /** Is a segmentation drawn now (step 7 piece 4: a series' companion once, by its member for the frame shown). */
  shownNow?: (segmentation: string) => boolean;
  /** The member of a segmentation in time now shown (step 7 piece 4). */
  shownMemberOf?: (segmentation: string) => string;
  segmentationActions?: { add(owner: string, a: { label: string; title: string; run(items: string[]): void | Promise<unknown>; appliesTo?(item: string): boolean; onArrival?: boolean; everyFrame?: boolean }): void };
  /** The core's reminders of the mouse and keys (core/keys.ts): Load / Save adds its ⌘O. */
  keys?: Keys;
  /** The core's place for the scene control (core/scene-control-place.ts; step 5 piece 4b): Load / Save fills it, and the
   *  toolbar and the Scenes module show it. */
  sceneControls?: SceneControlPlace };

/** LOAD / SAVE'S TIMINGS in the session's log (CORE-DESIGN-PLAN.md, seventh draft, piece B2): measured in scene-open.ts. */
export const LOAD_SAVE_TIMINGS: readonly string[] = ["a scene opened", "a scene's segmentations read", "a segmentation read"];

export function registerLoadSave(shell: AppShell, given: LoadSaveStart): void {
  shell.logTimings("Load / Save", LOAD_SAVE_TIMINGS);
  askWith(given.ask);
  if (given.shownNow) setShownNow(given.shownNow);
  if (given.shownMemberOf) setShownMember(given.shownMemberOf);
  segmentationsPanel(given.segmentationsModule);
  const { ask: _given, actions, segmentationActions, keys, sceneControls, ...rest } = given;
  // LOAD / SAVE'S MOUSE AND KEYS (Ron, 2026-11-19: "in each module the module specific and a collation in welcome"): in its
  // Help & Acknowledgment since 2026-11-22 (Ron: "Move keys into Help": under Open they crowded out the scenes' list), and
  // in the Welcome panel's Keyboard shortcuts window (critic 2026-11-19, rerun, finding 3).
  // The buttons named as they are shown (short names with pictures; seen 2026-11-19: "From disk…" named a button that read
  // "Files…").
  const filesName = iconsOn() ? "Files…" : "From disk…", dbName = iconsOn() ? "Database…" : "From database…";
  keys?.add(LOAD_SAVE_KEYS, "Load / Save", [
    { keys: "Ctrl+S", does: "save the scene", tip: "Saves the segmentations not saved yet into their scans' databases, then the scene open now again: what is on screen becomes its next version, and the one before is kept" },
    { keys: "Ctrl+W", does: "close the scene", tip: "Closes everything open, asking first when anything is not saved (the scene's changes, a segmentation); the database is unchanged" },
    { keys: "Ctrl+O", does: `open ${filesName}`, tip: `Opens Load / Save with ${filesName} open, to choose scans or volume files on this Mac, whichever module you are in` },
    { keys: "Drop files on the views", does: "load them", tip: `Scans, volume files or a scene's file dragged from the Finder onto the views are loaded, as ${filesName} does` },
    { keys: "Double-click a series", does: "open it", tip: `In the ${dbName} window, a double-click on a series opens it in the views` },
  ]);
  const ctx: LoadSaveContext = { ...rest, open: ask("the scans open now", 7)() };
  // THE SCENE CONTROL (scene-control.ts; step 5 piece 4b): watched from the start, offered through the core's place. Its
  // "Another database…" shows this module with the list of databases open.
  const sceneCtx = { shell, open: ctx.open, shown: ctx.shown, present: ctx.present, capture: ctx.capture, picture: ctx.picture, producer: ctx.producer };
  initSceneControl(sceneCtx);
  let showDatabases: () => void = () => {};
  // ALL SCENES…: the Scenes module with its Saved scenes open and the keyboard in them (critic 2026-12-22, finding 3: it came
  // folded shut). The rows there are this module's (fillRows below), so it opens the fold they stand in.
  let savedRows: HTMLElement | undefined;
  const allScenes = () => void shell.showPanel(ctx.listModule).then(() => {
    const fold = savedRows?.closest("details");
    if (!savedRows || !fold) return;
    fold.open = true;
    fold.scrollIntoView({ block: "nearest" });
    savedRows.querySelector<HTMLElement>(".sl-scn-rows")?.focus();
  });
  sceneControls?.fill("Load / Save", (o) => sceneControl(shell, { ...o, allScenes, chooseDatabase: () => void shell.showPanel(LOAD_SAVE).then(() => showDatabases()) }));
  // THE SAVED SCENES' ROWS, for the Scenes module to show (step 5 piece 6a; core/scene-control-place.ts).
  sceneControls?.fillRows("Load / Save", (host) => mountSceneRows(savedRows = host, { shell, open: ctx.open, shown: ctx.shown, present: ctx.present, capture: ctx.capture, picture: ctx.picture, producer: ctx.producer },
    { chooseDatabase: () => void shell.showPanel(LOAD_SAVE).then(() => showDatabases()) }));
  actions?.add("Load / Save", { label: "Save as file…", title: "Save this scan as a file: choose where and how in the window", run: (scans) => openSaveAs(shell, ctx.open, scans) });
  // SAVE TO DICOM (step 6 piece 4c-2; version 1's, in the segmentation's ⋯ and the AI notice): one not saved yet, into its
  // scan's database, under that scan; the scene is not saved (its next Save names it).
  segmentationActions?.add("Load / Save", {
    label: "Save to DICOM", onArrival: true, everyFrame: true,
    title: "Saves it into the database its scan is in, under that scan. The scene's next Save names it.",
    // Only where Save can write it (its scan in a database; the 4c-2 critic, finding 5, as version 1's `savable`).
    appliesTo: (id) => savable(ctx.open, id),
    // Its promise, so the notice's button says "Saving…", then "Saved ✓" or "Not saved" (version 1's, ai-seg-panel.ts at
    // v1, :1403-1409; Ron's 2026-09-22 complaint of a button with no visible reaction).
    run: async (ids) => { if (!(await saveSegmentationsOnly(sceneCtx, ids))) throw new Error("not saved"); },
  });
  // SAVE AS FILE… (step 6 piece 5d; the mockup, state 1), for a segmentation, saved or not: the system's own Save panel
  // where the window has it (piece 5e), else the one Save as… window, writing in Downloads.
  segmentationActions?.add("Load / Save", {
    label: "Save as file…",
    title: hasSystemPanel() ? "Save it as a file: .seg.nrrd, or its surfaces as STL or OBJ; the name, the place and the format are yours to choose" : "Save it as a file in your Downloads folder: .seg.nrrd, or its surfaces as STL or OBJ; choose in the window",
    run: (ids) => openSegmentationSaveAs(shell, ctx.open, ids),
  });
  // Declared before the module is registered: the frame may mount it at once (when it is the module reopened).
  let refreshFace: (() => void) | undefined;
  // The files box once drawn, and Files… opened, for a drop or ⌘O that comes before (listenForFiles, below).
  let boxDrawn: (b: ReturnType<typeof mountFiles>) => void = () => {};
  const filesBox = new Promise<ReturnType<typeof mountFiles>>((r) => { boxDrawn = r; });
  let openFiles: () => void = () => {};
  shell.registerPanel({
    id: LOAD_SAVE,
    title: "Load / Save",
    icon: "DataIO/DICOMIO.svg",
    groups: ["Data"],
    order: 1,
    tip: "Open scans and scenes from a database, choose another database, and save what is on screen",
    // Today's help, with what is not in the new version yet said so (critic 2026-11-13, finding 16).
    help: `<p>Brings data into the session and keeps it.</p>
      <p><b>Database</b>: the one Albula opens from. Click its name to choose another; the list says what each holds. A scene is
      saved into the database its scans are in; under its name it says so when that is another one.</p>
      <p><b>Scene</b>: the scene on screen. Click its name for the scenes saved in this database; one click opens one.
      <i>Save</i> (${keyLabel("S")}) is yellow while something is not saved; looking does not count (scrolling, zooming,
      turning the 3D view, playing a series in time). It first writes the segmentations not saved yet (an AI result) into the
      database their scan is in, then keeps everything on screen as the scene's next version, the one before kept, or, with no
      scene open, as a new scene, asking its name. <i>Save as…</i> makes a new scene. <i>Close</i> (${keyLabel("W")}) asks
      first while anything is not saved. ⋯ renames the scene, changes its description, or saves with a note. <i>All
      scenes…</i>, under the list, shows the Scenes module: pictures, versions and unsaved work. <b>Scene ▾</b> on the
      toolbar does the same from any module.</p>
      <p><b>Scans and files</b>: <i>Database…</i> lists every patient, study and series in the database. <i>Files…</i> holds
      <i>Choose…</i>: files or folders, in one window (scans from a disc, a stick or an export; NRRD or NIfTI files; a
      database), and Albula tells which each is; dropping files or folders on the views does the same. <i>Save as file…</i>
      lists the scans and segmentations open: tick what to save, then <i>Save ticked…</i>. Scans go into your Downloads folder;
      segmentations (.seg.nrrd, or surfaces as STL or OBJ for a 3D printer) and <i>Everything shown in 3D</i> (one STL or
      OBJ) ${hasSystemPanel() ? "where you choose in the system's Save panel" : "into your Downloads folder too"}. A segmentation alone goes into the
      database with <i>Save to DICOM</i> in its ⋯.</p>
      <p><b>A scan opened from a file</b> (NRRD, NIfTI) goes into a database at <i>Save</i>, after one question: whose scan
      it is (patient, study, kind of scan). Then it, what was made on it, and the scene are saved.</p>
      <p><b>Not available yet:</b> two buttons under <i>Advanced</i>; they are there and off.
      What Albula cannot show yet in a scene (a volume rendering, markups and others) is said, and kept in the scene when it
      is saved.</p>
      <p><b>Keys</b></p>
      <div class="sl-hint sl-ls-keys">${keysHtml(keys?.linesFor(LOAD_SAVE_KEYS) ?? [])}</div>
      <p><b>DICOM from disk is also kept.</b> With <i>Also add to</i> ticked (it is, unless you untick it), DICOM scans
      loaded with <i>Choose…</i> or dropped on the views are copied into the database named there, so they are there next
      time, after the disc or USB stick is gone. Nothing already in the database is copied twice. Untick it to look
      without keeping.</p>
      <p>A <b>segmentation</b> opens on the scan it was drawn on, and on a scan of several volumes (phases, passes) on the
      volume its file names, which is opened again if it was closed. One whose voxels do not lie on that scan's is not opened,
      and the notice names the scan and says why: Albula does not move a segmentation's voxels.</p>
      <p>A <b>database folder</b> chosen with <i>Choose…</i> is taken in whole, moved or copied, after it asks.</p>
      <p>A <b>scene's file</b> (a scene shared as one file), chosen or dropped, opens in the database at the top when that
      database has the scene's scans. Otherwise it opens with its scans and segmentations to look at; it cannot be saved.</p>
      <p><b>After an update that changes how scans are prepared</b>, Albula prepares them again in the background, one
      database after another; the job list shows it, and it can be stopped (it goes on at the next start). A scan opened
      before its turn is prepared then. If that cannot be done, the scan is shown as before, and the status line says why.
      A scan that would now be shown as several volumes (passes of the table) is shown as before if work was saved on it;
      <i>Check</i> under <i>Manage databases</i> lists it.</p>
      <p><b>Deleting from the database</b> is done in the <i>Database…</i> window: tick the series and press
      <b>Delete…</b>; it asks first. That removes the files (to the Trash) and their rows. It is not the same as closing a
      scan, which only takes it off the screen.</p>
      <p>If Albula runs out of memory, its window starts again empty, says so, and offers the scene that was open.</p>`,
    acknowledgements: [
      "dcmjs — DICOM parsing and writing in JavaScript (dcmjs-org)",
      "dcm2niix — Chris Rorden; each scan's copy is checked against its reading of the files. Copyright (c) 2014-2025 Chris Rorden, BSD 2-clause license, for research, not a clinical tool; its license is shipped with Albula",
      "The Common Toolkit's DICOM database (3D Slicer's catalog), from which each database's record file was made",
    ],
    onShow: () => refreshFace?.(),
    mount(el) {
      el.innerHTML = `<h2>Load / Save</h2>`;
      const dbSec = shell.section(el, "Database", { open: true, band: "green" });
      dbSec.innerHTML = `<button type="button" class="sl-dbpick" aria-haspopup="listbox" aria-expanded="false"><span class="sl-dbpick-name">…</span>${CARET}</button>`;
      const sceneSec = shell.section(el, "Scene", { open: true, band: "yellow" });
      const openSec = shell.section(el, "Scans and files", { open: true, band: "green" });
      openSec.innerHTML = `
        <div class="sl-row sl-open-row">
          <button type="button" data-act="from-disk" aria-expanded="false" title="Scans or files from a folder, a disc or a USB stick. Dropping files on the views does the same.">From disk…</button>
          <button type="button" data-act="as-file" aria-expanded="false">Save as file…</button>
          <button type="button" data-act="dicom-db" title="Every patient, study and series in this database: choose what to open">From database…</button>
        </div>
        <div class="sl-disk-box" hidden></div>
        <div class="sl-asfile-part" hidden>
          <div class="sl-row sl-asfile-head"><span class="sl-hint">Tick what to save</span><button type="button" class="sl-primary" data-act="save-ticked">Save ticked…</button></div>
          <div class="sl-asfile-box"></div>
        </div>`;
      const manageBody = shell.section(el, "Manage databases", { open: false, band: "none" });
      // Transfer above the list (nothing important under a list: MODULE-DESIGN-RULES; version 1 had it above).
      manageBody.innerHTML = `<div class="sl-row"><button data-act="transfer" title="Copy patients or studies from one of your databases into another">Transfer between databases…</button></div><div class="sl-manage"></div>`;
      const adv = shell.section(el, "Advanced", { open: false, band: "none" });
      adv.innerHTML = `<div class="sl-row"><button data-act="terminology" title="Load a terminology: the names, codes and colors a lab or an extension uses for its structures">Terminology…</button></div>
        <div class="sl-row"><button type="button" data-act="each-to-db" title="Put one volume or segmentation into the database by itself, without saving a scene">Save one item to the database…</button></div>`;

      const $ = (sel: string) => el.querySelector(sel) as HTMLButtonElement;
      const diskBtn = $('[data-act="from-disk"]'), fileBtn = $('[data-act="as-file"]'), dbBtn = $('[data-act="dicom-db"]');
      // PICTURES (Ron, 2026-11-08): the picture is the place, the arrow the direction; with pictures the names are short.
      // Alone, the name in the tooltip (Ron, 2026-12-22: "Use icons with tooltips as much as available").
      if (iconsOn()) {
        diskBtn.textContent = "Files…"; diskBtn.title = "Files…: open files or folders on this Mac, a disc or a USB stick. Dropping them on the views does the same.";
        dbBtn.textContent = "Database…"; dbBtn.title = "Database…: every patient, study and series in this database, to choose what to open";
        decorate(diskBtn, "openFiles", { only: true }); decorate(fileBtn, "saveFile", { only: true }); decorate(dbBtn, "openDatabase", { only: true });
        (el.querySelector(".sl-dbpick") as HTMLElement).insertAdjacentHTML("afterbegin", iconHtml("database"));
      }
      // OFF UNTIL THE DATABASES ARE KNOWN (2026-11-17: a click before the list arrived did nothing, without a word; the face
      // test in WebKit hit it in two suites of three). On again, with its tooltip, once the current database is shown.
      dbBtn.disabled = true;
      const dbTitle = dbBtn.title;
      dbBtn.title = "Database…: reading the databases";
      later($('[data-act="each-to-db"]'), "soon");
      later($('[data-act="terminology"]'), "later");

      // THE SCENE, by its name (scene-pick.ts).
      const scenePick = mountScenePick(sceneSec, sceneCtx, { database: () => current?.name, allScenes });

      // TWO BOXES UNDER THE ROW, one at a time: Files…'s, and what to save as files. Files… is the yellow one while its box is
      // open, Save ticked… while the other is; with none open, Database… is (Ron, 2026-11-07: the yellow with the open one).
      // Only Files… is remembered, per viewer, a convenience.
      type OpenBox = "disk" | "file" | null;
      const OPEN_BOX_MEMORY = "albula-load-save-open-box";
      const diskBox = el.querySelector(".sl-disk-box") as HTMLElement, filePart = el.querySelector(".sl-asfile-part") as HTMLElement;
      const rememberedBox = (): OpenBox => { try { return localStorage.getItem(OPEN_BOX_MEMORY) === "disk" ? "disk" : null; } catch { return null; } };
      const showOpen = (which: OpenBox, byHand = false) => {
        diskBox.hidden = which !== "disk"; diskBtn.setAttribute("aria-expanded", String(which === "disk"));
        filePart.hidden = which !== "file"; fileBtn.setAttribute("aria-expanded", String(which === "file"));
        diskBtn.classList.toggle("sl-primary", which === "disk");
        dbBtn.classList.toggle("sl-primary", which === null);
        if (byHand) try { localStorage.setItem(OPEN_BOX_MEMORY, which === "disk" ? "disk" : "none"); } catch { /* private window */ }
        // In a low window the box would open out of sight, under the row.
        if (which) (which === "disk" ? diskBox : filePart).scrollIntoView({ block: "nearest" });
      };
      // SAVE AS FILE… (2026-11-15, save-as.ts; 2026-11-23 the segmentations): what is open, a tick each, shown when asked for
      // (Ron, 2026-12-22: the lists are collapsed). Off while nothing is open; its list closes with the last scan.
      const asFile = mountAsFile(el.querySelector(".sl-asfile-box") as HTMLElement, shell, ctx.open, $('[data-act="save-ticked"]'), (scans) => {
        fileBtn.disabled = !scans;
        fileBtn.title = scans ? "Save as file…: scans or segmentations; tick them in the list (or use ⋯ on one)" : "Save as file…: nothing to save yet, open a scan first";
        if (!scans && !filePart.hidden) showOpen(null);
      });
      diskBtn.addEventListener("click", () => showOpen(diskBox.hidden ? "disk" : null, true));
      fileBtn.addEventListener("click", () => { const show = filePart.hidden; showOpen(show ? "file" : null); if (show) asFile.shown(); });

      // THE DATABASE BY NAME AT THE TOP (Ron, 2026-11-07): the one Albula opens from and saves into. A click lists every
      // database; the list closes on a choice and is closed until clicked.
      const pickBtn = el.querySelector(".sl-dbpick") as HTMLButtonElement;
      let current: Database | undefined;
      const files = mountFiles(diskBox, shell, {
        open: ctx.open, shown: ctx.shown, current: () => current?.name, settle: async () => { await readDatabases(); },
        showFiles: () => { void shell.showPanel(LOAD_SAVE).then(() => showOpen("disk")); },
        databasesChanged: () => { void readDatabases().then(showCurrentDb); },
        openDatabase: (name) => { void (current?.name === name ? Promise.resolve() : chooseDb(name)).then(openWindow); },
        // A SCENE'S FILE (step 5 piece 8c): opened as a scene, into the database at the top when that holds its scans.
        sceneFile: (token, name) => openSceneFromFile({ shell, open: ctx.open, shown: ctx.shown, present: ctx.present, capture: ctx.capture, picture: ctx.picture, producer: ctx.producer }, token, name, current?.name),
      });
      boxDrawn(files);
      openFiles = () => showOpen("disk");
      showOpen(rememberedBox());
      // MANAGE DATABASES (step 3b): its list, read again when the module is shown and after a change made here.
      const manageSec = mountManage(manageBody.querySelector(".sl-manage") as HTMLElement, shell, {
        changed: () => { void readDatabases().then(showCurrentDb); },
        choose: () => { showOpen("disk"); files.choose(); },
        renamed: (from, to) => {
          ctx.open.databaseRenamed(from, to);
          sceneDatabaseRenamed(from, to);
          files.databaseRenamed(from, to);
          // The segmentations open from it too (critic 2026-11-21, step 6 piece 1, finding 2: the scene opened again added a
          // second copy of each).
          const segs = segmentationsOpen();
          if ("open" in segs) segs.open.databaseRenamed(from, to);
        },
      });
      const showCurrentDb = () => {
        (pickBtn.querySelector(".sl-dbpick-name") as HTMLElement).textContent = current ? current.name : "No database yet";
        pickBtn.title = current
          ? `${current.counts.patients} patients, ${current.counts.series} series\nClick to choose another database`
          : "Make one under Manage databases, or bring scans in with Files…";
        dbBtn.disabled = !current;
        dbBtn.title = current ? dbTitle : "Database…: none yet; make one under Manage databases, or bring scans in with Files…";
        files.refresh();
        scenePick.refresh();
      };
      const readDatabases = async () => {
        try {
          const all = (await databases()).filter((d) => d.inUse); // a switched-off database is not offered
          current = all.find((d) => d.current);
          return all;
        } catch (e) {
          shell.setStatus(`The databases could not be read: ${(e as Error).message}`);
          return [];
        }
      };
      // EVERY TIME THE MODULE IS SHOWN: what the face names is read again.
      refreshFace = () => { void readDatabases().then(showCurrentDb); void manageSec.refresh(); };
      refreshFace();

      let dbPop: ListPop | undefined;
      const openManage = () => {
        const sec = manageBody.closest("details");
        if (sec) sec.open = true;
        manageBody.scrollIntoView({ block: "start", behavior: "smooth" });
      };
      const chooseDb = async (name: string) => {
        dbPop?.close();
        if (current?.name === name) return;
        const why = await chooseDatabase(name);
        if (why) { shell.notify({ title: "The database was not changed", body: esc(why) }); return; }
        await readDatabases();
        showCurrentDb();
        shell.setStatus(`Opens ${name} now`);
      };
      // The list, each database with what it holds in two lines (Ron, 2026-12-22: "It should list the databases with a short
      // description"). This Mac's databases only: sharing with your other Macs comes when version 2 is built as an app.
      const openDbPop = async () => {
        if (dbPop) return;
        const all = await readDatabases();
        showCurrentDb();
        if (dbPop) return;
        const pop = dbPop = openListPop(pickBtn, { className: "sl-db-pop", label: "Databases", onClose: () => { dbPop = undefined; } });
        pop.el.innerHTML = `<div class="sl-scene-sec">Select a database</div>
          <div class="sl-pick-list" role="listbox">${all.map(databaseRow).join("") || `<div class="sl-scene-empty">None yet</div>`}</div>
          <button type="button" class="sl-scene-mi sl-pick-foot sl-db-manage" title="Make one, add one, describe one, or switch one off"><span>Manage databases…</span></button>`;
        for (const b of pop.el.querySelectorAll<HTMLButtonElement>(".sl-pick-row")) b.addEventListener("click", () => void chooseDb(b.dataset.name!));
        pop.el.querySelector(".sl-db-manage")!.addEventListener("click", () => { pop.close(); openManage(); });
      };
      pickBtn.addEventListener("click", () => { if (dbPop) dbPop.close(); else void openDbPop(); });
      showDatabases = () => { (pickBtn.closest("details") as HTMLDetailsElement | null)?.setAttribute("open", ""); pickBtn.scrollIntoView({ block: "nearest" }); void openDbPop(); };

      // DATABASE…: the window over the current database.
      const openWindow = () => {
        if (!current) return;
        void openDatabaseWindow({
          shell, database: current.name, open: ctx.open, shown: ctx.shown,
          status: (s) => shell.setStatus(s),
          reopen: () => { void readDatabases().then(() => { showCurrentDb(); openWindow(); }); },
          chosen: () => { void readDatabases().then(showCurrentDb); },
          afterLoadAndClose: () => { void shell.showPanel(ctx.listModule); },
          openScene: (uid, name) => openSavedScene({ shell, open: ctx.open, shown: ctx.shown, present: ctx.present, capture: ctx.capture, picture: ctx.picture, producer: ctx.producer }, current!.name, uid, name),
          producer: ctx.producer,
        }).catch((e) => shell.notify({ title: "The database could not be shown", body: esc((e as Error).message) }));
      };
      dbBtn.addEventListener("click", openWindow);
      // TRANSFER BETWEEN DATABASES… (step 3b): its window; what it changed is read again here.
      $('[data-act="transfer"]').addEventListener("click", () => openTransferWindow({
        onChanged: () => { void readDatabases().then(showCurrentDb); void manageSec.refresh(); },
        onOpenBrowser: openWindow,
      }));
    },
  });
  // A DROP ON THE VIEWS AND ⌘O WORK FROM THE START, whichever module is shown (critic 2026-11-19, qa/2026-11-19-welcome.md
  // finding 1): Load / Save is shown, drawn the first time, and its box takes over.
  // ⌘S SAVES THE SCENE OPEN NOW AND ⌘W CLOSES IT (version 1's, Slicer's Ctrl+S and Ctrl+W; Ron, 11-19, with saving
  // scenes), whichever module is shown (scene-control.ts listenForSceneKeys).
  watchOpenScene(ctx.open);
  listenForSceneKeys(shell);
  listenForFiles(given.dropTarget, {
    box: async () => { await shell.showPanel(LOAD_SAVE); openFiles(); return filesBox; },
    showFiles: () => { void shell.showPanel(LOAD_SAVE).then(() => openFiles()); },
  });
}
