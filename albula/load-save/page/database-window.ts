// THE DATABASE WINDOW: Load / Save's *Database…* (Albula version 2, step 3a, 2026-11-13). Carried from version 1's
// render/demos/load-panel.ts, `showDatabaseBrowser` (at 200fe11, lines 1333-2620), looking and working as today: every
// patient, study and series of the current database as a tree, what was made from what, a plain description of each
// series on its row, the filters (cohort, collection, modality, scenes, segmentations), sorting, the collection typed in,
// cohorts, the text filter, Expand all / Collapse all, another database chosen (Change…), Load, Load and close, Delete….
//
// What changed, and why (the rest is today's code, its comments kept):
//   - What the window shows comes from the database module in one read (database/page/requests.ts browseDatabase), not from
//     version 1's catalog in the page and five server addresses. A series' words on its row are read by the module
//     (it reads the first file's header; readers live in the database module only).
//   - Loading goes through the Scenes module's list of open scans (scenes/page/open-scans.ts): every volume of each series
//     opens from its working copy; the views show the first. The question about another patient's scans is today's.
//   - Delete is one request to the database module, which keeps version 1's rules.
//   - The rows of saved scenes, first under each study they name (Open, rename, Delete…, Package…): step 5 pieces 6b
//     and 8b.
//   - A segmentation ticked opens onto its scan, bringing the scan (step 6 piece 5b). Not here yet, each with its step:
//     surfaces or tracts ticked load nothing yet and are said not loaded in plain words, steps 6 and 9 (the newest tract set's "opens in Diffusion" tag comes back with step 9); the size column is empty (version 1 added up each series' files; it comes
//     when that is moved, tracked).
//   - The window's title names the database by name (version 1: the folder's full path).
//   - One type annotation added (the cohort menu's items), for the stricter check the new code gets.

import { sequencesRunning } from "./sequences-run.ts";
import { frameInTime } from "../../core/zarr-copy.ts";
import { openFloatingWindow } from "../../core/frame/floating-window.ts";
import { type AppShell, runAction } from "../../core/frame/frame.ts";
import { type Browse, type BrowseScene, browseDatabase, changeCohort, chooseDatabase, databases, dayOf, deleteFromDatabase, deleteSavedScene, describeSceneIn, drawnOnVolume, explainFromDatabase, type OpenScan, type OpenScans, openSeries, readSegmentation, realDescription, renameSceneIn, sceneDraftOf, sceneVersionsOf, segmentationsOpen, setCollection } from "./asks.ts";
import { openScene, renameOpenScene, sceneDeletedHere, sceneDescribedHere, sceneRenamedHere } from "./scene-open.ts";
import { closedPasses, drawnOnCandidates, otherPasses, passFor, replaceOn, scanName, scanToTryAgain } from "./segmentation-scan.ts";
import { sceneTip } from "./scene-rows.ts";
import { addRowMenu } from "../../core/frame/row-actions.ts";
import { decorate } from "../../core/frame/pictures.ts";
import { packageScene } from "./requests.ts";
import { askAboutOtherPatients, sayWarnings } from "./other-patient.ts";

export interface DatabaseWindowContext {
  shell: AppShell;
  /** The database the window shows, by name (the current one). */
  database: string;
  /** The scans open now: the window opens series through it and asks it about another patient's. */
  open: OpenScans;
  /** What was opened, to be shown in the views. */
  shown(scans: OpenScan[], each?: boolean): Promise<void>;
  /** A line on the status line. */
  status(text: string): void;
  /** Opens the window again (after a delete, or on another database). */
  reopen(): void;
  /** Another database was made current from the window (Change…). */
  chosen(name: string): void;
  /** After Load and close: take the person to where the scans are listed (version 1: the scene's data module). */
  afterLoadAndClose(): void;
  /** Opens a saved scene of this database (Load / Save's own opening; step 5 piece 6b); true when it opened. */
  openScene?(uid: string, name: string): Promise<boolean>;
  /** The build, written into a scene's file as the program that made it (Package…). */
  producer?: string;
}

/** A series as the window's code uses it (version 1's DbSeriesEntry, the fields it reads). */
interface DbSeriesEntry {
  seriesInstanceUID: string;
  studyInstanceUID?: string;
  patientName?: string;
  patientID?: string;
  studyDescription?: string;
  studyDate?: string;
  seriesNumber?: number;
  seriesDate?: string;
  seriesTime?: string;
  modality?: string;
  description?: string;
  count: number;
  /** Always true in version 2 (version 1: false when files were recorded outside the database's folder). */
  available: boolean;
  externalCount: number;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A DICOM date and time as the window's code expects them (YYYYMMDD, HHMMSS), from either form the record holds. */
const dicomDay = (d: string | number | null | undefined) => dayOf(d).replace(/-/g, "") || undefined;
const dicomTime = (t: string | number | null | undefined) => (t == null || t === "" ? undefined : String(t).replace(/\.0+$/, ""));

/** The record's rows as version 1's entries, and the counts the window's line shows. */
function entriesOf(b: Browse): { series: DbSeriesEntry[]; patients: number; studies: number } {
  const series = b.series.map((s): DbSeriesEntry => ({
    seriesInstanceUID: s.uid, studyInstanceUID: s.study,
    patientName: s.patient_name ?? undefined, patientID: s.patient_id ?? undefined,
    studyDescription: s.study_description ?? undefined, studyDate: dicomDay(s.study_date),
    seriesNumber: s.number == null || s.number === "" ? undefined : Number(s.number),
    seriesDate: dicomDay(s.date), seriesTime: dicomTime(s.time),
    modality: s.modality ?? undefined, description: s.description ?? undefined,
    count: s.images, available: true, externalCount: 0,
  }));
  return { series, patients: new Set(b.series.map((s) => s.patient)).size, studies: new Set(b.series.map((s) => s.study)).size };
}

/** Whose a series is, as the window groups patients (version 1: the patient's ID, else the name). */
const patientKey = (e: DbSeriesEntry) => (e.patientID || e.patientName || "").trim();

/**
 * A DIFFUSION SCAN, FOR SOMEONE WITHOUT TECHNICAL BACKGROUND (Ron, 2026-10-27: "how would you describe the scan to a lay
 * person?"; his "yes" to this wording). Version 1's logic/series-explain.ts; here until the diffusion module moves (step
 * 9) and gives it.
 */
const DIFFUSION_SCAN = {
  title: "Diffusion MRI — nerve fiber scan",
  tip: (images: number, scannerName: string) =>
    "An MRI scan that measures how water moves in the brain. Water moves most easily along nerve fibers, so this scan " +
    "shows which way the fibers run, and the brain's nerve fiber pathways can be traced from it." +
    (images > 1 ? ` ${images} images, each taken with the movement measured in a different direction.` : "") +
    (scannerName ? ` The scanner called it ${scannerName}.` : ""),
} as const;

/** Which series were made how (version 1 kept these beside the panel; the window fills them from the edges). */
const surfaceSeries = new Set<string>(), tractsSeries = new Set<string>(), sceneSeries = new Set<string>();
const derivedFrom = new Map<string, string>();

export async function openDatabaseWindow(ctx: DatabaseWindowContext): Promise<void> {
      const { shell, status } = ctx;
      const dirName = ctx.database;
      const data = await browseDatabase(ctx.database);
      const db = entriesOf(data);
      const reopen = (_pick: boolean) => ctx.reopen();
      // The name in the title (version 1 showed the folder's full path; version 2 names a database by its name, and the
      // path is in Manage databases' Details, 3b).
      const { box, head, close } = openFloatingWindow({ title: `Database — ${dirName}`, titleTip: dirName });
      const changeBtn = document.createElement("button");
      changeBtn.textContent = "Change…";
      changeBtn.title = "Open another of your databases";
      // Do NOT close first. Ron: "when I click on Open a different database, the dicom window
      // disappears" -- and that is exactly what it did: close() ran, then reopen(true) found no
      // folder picker, wrote one line to the status bar at the bottom of the window, and returned.
      // The dialog was already gone, so the only explanation went somewhere nobody was looking.
      //
      // A modal must not close on an action that may not succeed. Where picking is impossible the
      // reason is said HERE, in the dialog, and the dialog stays.
      changeBtn.addEventListener("click", async () => {
        // THE OTHER DATABASES, ONE CLICK EACH (version 1's Change…): the one chosen becomes the current one, as the chooser
        // at the top of Load / Save does, and the window opens again on it. Adding a database from elsewhere is in Manage
        // databases (3b).
        const others = (await databases().catch(() => [])).filter((d) => !d.current);
        if (!others.length) { setBusy("there is no other database yet: make one under Manage databases"); return; }
        setBusy("choose a database:");
        const list = document.createElement("div");
        list.style.cssText = "display:flex;flex-direction:column;gap:4px;margin:6px 0;";
        for (const d of others) {
          const b = document.createElement("button");
          b.textContent = `${d.name} — ${d.counts.patients} patients, ${d.counts.series} series`;
          b.style.cssText = "text-align:left;";
          b.addEventListener("click", async () => {
            const why = await chooseDatabase(d.name);
            if (why) { setBusy(`not changed: ${why}`); return; }
            close();
            ctx.chosen(d.name);
            reopen(false);
          });
          list.appendChild(b);
        }
        msg.after(list);
      });
      const counts = document.createElement("span");
      counts.style.cssText = "opacity:.65;";
      const filter = document.createElement("input");
      filter.placeholder = "";
      filter.classList.add("sl-search");
      filter.title = "Type a patient, study or series to narrow the list";
      filter.style.cssText = "margin-left:auto;min-width:240px;padding:5px 8px;border-radius:6px;" +
        "border:1px solid var(--sl-line-strong);background:var(--sl-fill-hover);color:inherit;font:inherit;";
      const expandBtn = document.createElement("button");
      expandBtn.textContent = "Expand all";
      expandBtn.title = "Open every patient and study";
      const collapseBtn = document.createElement("button");
      collapseBtn.textContent = "Collapse all";
      collapseBtn.title = "Close every patient and study";

      // No separate Close button: the red light closes, and Escape still does too.
      // Credit for the zarr working-copy format the series cache is built on.
      const credit = document.createElement("span");
      // A credit, not a warning: in the muted text color (critic 2026-10-16, general audit, finding 18).
      credit.style.cssText = "color:var(--sl-fg-muted);font-size:11px;white-space:nowrap;";
      const duckn = document.createElement("a");
      duckn.textContent = "duckn";
      duckn.href = "https://github.com/mhalle/duckn";
      duckn.target = "_blank";
      duckn.rel = "noopener";
      duckn.title = "duckn: a Zarr-based imaging format with DICOM round-trip (Apache-2.0)";
      duckn.style.cssText = "color:inherit;text-decoration:underline;";
      credit.append("powered by ", duckn, " — Michael Halle");
      head.append(changeBtn, counts, filter, expandBtn, collapseBtn, credit);

      // --- tree model: patient > study > series ---
      // Group rows carry TOTALS, not row counts: the "Images" column means instances everywhere, so
      // a patient or study must sum its instances rather than report how many children it has.
      interface StudyGroup { key: string; description: string; date: string; series: DbSeriesEntry[]; images: number; mods: Set<string> }
      interface PatientGroup { key: string; id: string; name: string; studies: StudyGroup[]; images: number; mods: Set<string>; dates: string[] }
      const patients: PatientGroup[] = [];
      const pIndex = new Map<string, PatientGroup>();
      for (const s of db.series) {
        const pKey = s.patientID || s.patientName || "(unknown)";
        let p = pIndex.get(pKey);
        if (!p) {
          p = { key: pKey, id: s.patientID ?? "", name: s.patientName || s.patientID || "(unknown patient)", studies: [], images: 0, mods: new Set(), dates: [] };
          pIndex.set(pKey, p);
          patients.push(p);
        }
        const stKey = s.studyInstanceUID || "(unknown study)";
        let st = p.studies.find((x) => x.key === stKey);
        if (!st) {
          st = { key: stKey, description: s.studyDescription || "(no study description)", date: s.studyDate || "", series: [], images: 0, mods: new Set() };
          p.studies.push(st);
        }
        st.series.push(s);
        st.images += s.count;
        if (s.modality) st.mods.add(s.modality);
        p.images += s.count;
        if (s.modality) p.mods.add(s.modality);
        if (s.studyDate) p.dates.push(s.studyDate);
      }

      // DERIVATION, from the provenance database beside this DICOM database.
      //
      // A series can be made FROM another one -- a cropped volume from the original, a segmentation
      // from the volume it was drawn on -- and the flat patient/study/series tree could not say so:
      // "Series E" sat as a sibling of the volume it segments.
      // DICOM only carries half of this (a SEG references its source series; a derived CT generally
      // does not), and reading even that means opening every file. Slicer/DICOMProvenance already
      // records the whole chain as edges, so the browser asks for them.
      //
      // Absent or unreachable provenance is not an error: the tree simply stays flat, which is what
      // it was before.
      const parentOf = new Map<string, string>();
      // What KIND of derivation, which is how a stored-surface series is told from a labelmap SEG:
      // both are Modality "SEG" in the index, and the index carries no SOP class.
      const kindOf = new Map<string, string>();
      // WHAT ELSE IS KNOWN ABOUT A SERIES, and how big it is. Ron: "we should add Collection and
      // total size to the dicom database." Neither is in the DICOM files or Slicer's index. The
      // collection comes from the provenance store (looked up from IDC, or recorded at fetch, or
      // typed by a person -- and a person's word outranks the other two); the size is the server
      // adding up the files the index names. Both ride the same round trip as the edges.
      let paintSizes: () => void = () => {};          // assigned once the rows exist
      let paintCollections: () => void = () => {};
      const collectionOf = new Map<string, { value: string; source: string }>();
      const licenseOf = new Map<string, string>();
      // WHAT A DERIVED SERIES IS, in words its maker wrote for a person (the diffusion extension's tract sets since
      // 2026-10-27: "display_title", "display_line", "display_tip"; tract-set-description.ts there).
      const displayOf = new Map<string, { title?: string; line?: string; tip?: string }>();
      // COHORTS (desktop/db-index.ts): the person's own grouping of patients and studies.
      interface CohortRow { name: string; created: string; patients: string[]; studies: string[] }
      let cohortList: CohortRow[] = [];
      const studyOwner = new Map<string, string>();     // study UID -> patient ID, for "a patient in a cohort brings its studies"
      const seriesByUid = new Map(db.series.map((se) => [se.seriesInstanceUID, se]));
      // SAVED SCENES, by study (SCENE-DESIGN §6): rows in the provenance store, listed by the server.
      type SceneRow = BrowseScene;
      const scenesOf = new Map<string, SceneRow[]>();
      const sizeOf = new Map<string, number>();
      const dbId: string | null = ctx.database;
      cohortList = data.cohorts;
      // Under EVERY study the scene names (version 1, load-panel.ts at v1 about :1523: a ReMIND case's three studies of one
      // patient; critic 2026-11-20, piece 6, finding 4: it was the first study only).
      for (const row of data.scenes) {
        for (const st of new Set(row.studies?.length ? row.studies : [row.study])) { const list = scenesOf.get(st) ?? []; list.push(row); scenesOf.set(st, list); }
      }
      // A scene's DICOM copies (series attribute `sceneUID`), and its rows here (one under each study it names): a rename or a
      // delete reaches all of them (critic 2026-11-20, piece 6, findings 4, 6 and 14).
      const copiesOf = new Map<string, string[]>();
      for (const a of data.attributes) if (a.key === "sceneUID") copiesOf.set(a.value, [...(copiesOf.get(a.value) ?? []), a.uid]);
      const sceneRowsOf = new Map<string, { row: { el: HTMLTableRowElement }; named: (name: string) => void; described: () => void }[]>();
      for (const a of data.attributes) {
        if (a.key === "collection") collectionOf.set(a.uid, { value: a.value, source: a.source });
        if (a.key === "license") licenseOf.set(a.uid, a.value);
        if (a.key.startsWith("display_")) { const d = displayOf.get(a.uid) ?? {}; (d as Record<string, string>)[a.key.slice(8)] = a.value; displayOf.set(a.uid, d); }
      }
      // A "note" annotates; only edges that MAKE one series from another shape the tree.
      for (const e of data.edges) {
        if (e.kind === "note" || !e.child || !e.parent) continue;
        parentOf.set(e.child, e.parent);
        kindOf.set(e.child, e.kind);
        if (e.kind === "surface") surfaceSeries.add(e.child);
        if (e.kind === "tracts") tractsSeries.add(e.child);
        if (e.kind === "scene") sceneSeries.add(e.child);
        derivedFrom.set(e.child, e.parent);
      }

      const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
      const mods = (s: Set<string>) => [...s].sort().join("/");
      /**
       * A series' own date and time, readable. DICOM writes them as 20260906 / 194707.
       *
       * The TIME is the point of it: several crops of one study are made on the same day, and Ron
       * has to be able to tell them apart before discarding two of them -- "If I create three on the
       * same day and eventually discard two of them, I want to ensure that I dont have a mess."
       */
      const seriesWhen = (d?: string, t?: string) => {
        const day = /^\d{8}$/.test(d ?? "") ? `${d!.slice(0, 4)}-${d!.slice(4, 6)}-${d!.slice(6, 8)}` : (d ?? "");
        const clock = /^\d{4,6}/.test(t ?? "") ? ` ${t!.slice(0, 2)}:${t!.slice(2, 4)}` : "";
        return day ? day + clock : "";
      };
      /** A patient spans studies, so the Date column shows the range (or the single date). */
      const dateSpan = (ds: string[]) => {
        if (!ds.length) return "";
        const lo = ds.reduce((a, b) => (a < b ? a : b)), hi = ds.reduce((a, b) => (a > b ? a : b));
        return lo === hi ? lo : `${lo} – ${hi}`;
      };

      const scroll = document.createElement("div");
      // min-width:0 is load-bearing. A flex item defaults to min-width:auto, so this pane grew to
      // its content's width instead of scrolling, and the dialog's overflow:hidden then clipped the
      // right-hand columns with no scrollbar anywhere to reach them.
      scroll.style.cssText = "flex:1 1 auto;min-width:0;overflow:auto;";
      const table = document.createElement("table");
      // table-layout:fixed so the declared column widths are honored (auto layout let the name
      // column push the others off the edge); min-width keeps them legible, scrolling below that.
      table.style.cssText = "width:100%;min-width:760px;table-layout:fixed;border-collapse:collapse;";
      const th = (h: string, extra = "") =>
        `<th style="position:sticky;top:0;background:var(--sl-bg);text-align:left;padding:6px 10px;` +
        `border-bottom:1px solid var(--sl-line);font-size:11px;text-transform:uppercase;` +
        `letter-spacing:.6px;opacity:.7;${extra}">${h}</th>`;
      // The name column has a width of its own; the LAST column, the count note, is the one
      // without, so a wide window widens the note's slack and not the names. Ron, on a full-screen
      // browser: "The first column is too wide." Draggable like the rest.
      table.innerHTML = "<thead><tr>" + th("Patient / Study / Series", "width:460px") +
        th("Date", "width:132px") + th("Modality", "width:96px") +
        th("Images", "text-align:right;width:92px") + th("Size", "text-align:right;width:84px") +
        th("Collection", "width:190px") + th("Cohorts", "width:200px") + th("") + "</tr></thead>";

      // Drag the divider at a header's right edge to resize that column. With table-layout:fixed the
      // header's width IS the column width, so this is a single style write. Per-dialog, not saved.
      for (const [i, h] of [...table.querySelectorAll("th")].entries()) {
        const head = h as HTMLTableCellElement;
        if (i === 6) continue;                       // nothing to drag against past the last column
        // A WIDE hit area (16px) with a small visible double line inside it. The line says the
        // divider is grabbable at all; the generous target means it does not have to be hit
        // precisely. Only the marker is 3px — the grab zone is five times that.
        const grip = document.createElement("div");
        grip.style.cssText = "position:absolute;top:0;right:-8px;width:16px;height:100%;cursor:col-resize;" +
          "user-select:none;display:flex;align-items:center;justify-content:center;";
        grip.title = "Drag to resize this column";
        const mark = document.createElement("div");
        mark.style.cssText = "width:3px;height:60%;border-left:1px solid currentColor;" +
          "border-right:1px solid currentColor;opacity:.45;transition:opacity 90ms;";
        grip.appendChild(mark);
        grip.addEventListener("click", (e) => e.stopPropagation());   // a resize is not a sort
        grip.addEventListener("mouseenter", () => { mark.style.opacity = "1"; });
        grip.addEventListener("mouseleave", () => { mark.style.opacity = ".45"; });
        head.appendChild(grip);
        grip.addEventListener("mousedown", (e: MouseEvent) => {
          e.preventDefault(); e.stopPropagation();   // the header row is not a sort/toggle target
          const x0 = e.clientX, w0 = head.getBoundingClientRect().width;
          mark.style.opacity = "1";                  // stays lit for the whole drag, not just hover
          const move = (m: MouseEvent) => { head.style.width = `${Math.max(40, w0 + m.clientX - x0)}px`; };
          const up = () => {
            mark.style.opacity = ".45";
            globalThis.removeEventListener("mousemove", move); globalThis.removeEventListener("mouseup", up);
          };
          globalThis.addEventListener("mousemove", move);
          globalThis.addEventListener("mouseup", up);
        });
      }
      const tbody = document.createElement("tbody");
      table.appendChild(tbody);
      scroll.appendChild(table);

      // --- footer ---
      const foot = document.createElement("div");
      foot.style.cssText = "flex:0 0 auto;display:flex;align-items:center;gap:12px;padding:8px 14px;" +
        "border-top:1px solid var(--sl-line);";
      const msg = document.createElement("span");
      msg.style.cssText = "opacity:.8;flex:1 1 auto;";
      // Two actions, bottom-right where a dialog's confirming actions belong, with the one that
      // ENDS the task carrying the accent -- theme.css's --sl-accent is Slicer's blue lifted for
      // dark. "Load" keeps the browser open so several series can be pulled in without reopening it.
      const loadBtn = document.createElement("button");
      loadBtn.disabled = true;
      loadBtn.title = "Load the selected series and keep browsing";
      const loadCloseBtn = document.createElement("button");
      loadCloseBtn.className = "sl-primary";
      loadCloseBtn.disabled = true;
      loadCloseBtn.textContent = "Load and close";
      loadCloseBtn.title = "Load the selected series and close this window";
      // TAKING SOMETHING OUT OF THE ARCHIVE. Ron: "One thing that I still don't know: how to delete
      // a data set in the dicom data base." The answer was genuinely "you cannot" -- the audited
      // delete existed with no route and no button. It belongs here, where the series are: the Data
      // panel owns the SCENE and unloading is its job, and nothing owned the database.
      //
      // Two clicks, not a modal: this window is `position:fixed; z-index:9000` and the shell's
      // confirm dialog is an absolute overlay inside the app at z-index 50, so it would open BEHIND
      // this one. The second click is on a button that has changed its own label to say exactly what
      // will be destroyed, which is a stronger confirmation than a dialog nobody reads anyway.
      const delBtn = document.createElement("button");
      delBtn.disabled = true;
      delBtn.className = "sl-danger";
      delBtn.textContent = "Delete…";
      delBtn.style.cssText = "margin-right:auto;";
      delBtn.title = "Remove the selected series from the database: its files to the Trash, its rows removed";
      foot.append(msg, delBtn, loadBtn, loadCloseBtn);
      const setBusy = (s: string) => { msg.textContent = s; status(s); };

      // --- selection ---
      const selected = new Set<DbSeriesEntry>();
      const refreshSelection = () => {
        loadBtn.textContent = selected.size > 1 ? `Load ${selected.size} series` : "Load series";
        loadBtn.disabled = loadCloseBtn.disabled = selected.size === 0;
        delBtn.disabled = selected.size === 0;
        if (selected.size) setBusy(`${selected.size} selected`);
      };


      /**
       * What was ticked, plus whatever it needs, parents first.
       *
       * Ron: "If I only click on the surface in the db, it should drag the segmentation with it."
       * Quite -- and the same was true one level up and has been an outright error since the
       * beginning: ticking a SEG on its own gave "load the grayscale series first — a segmentation
       * needs the volume it was drawn on", which is a correct description of a requirement the
       * browser could have met itself. It knows the chain: it draws the tree from these very edges.
       *
       * Nothing is loaded twice (a study already in the scene is simply skipped downstream), and a
       * cycle in the edges cannot hang this.
       */
      const loadSelected = async (closeAfter: boolean) => {
        // Scans before anything made from them, whatever order they were ticked in (version 1's rule). A SEGMENTATION BRINGS
        // ITS SCAN (step 6 piece 5b; version 1's withAncestors, load-panel.ts at the branch v1, :1069-1075; Ron: "If I only
        // click on the surface in the db, it should drag the segmentation with it"): the series it was made from, by the
        // provenance record, opened first when it is neither open nor ticked.
        const ticked = [...selected];
        const isOpenHere = (series: string) => ctx.open.isOpen(ctx.database, series);
        const drawnOn = (e: typeof ticked[number]) => e.modality === "SEG" ? drawnOnCandidates(e, db.series, parentOf, isOpenHere)[0] : undefined;
        for (const e of [...ticked]) {
          const p = drawnOn(e), row = p ? seriesByUid.get(p) : undefined;
          if (row && !ticked.includes(row) && !isOpenHere(p!)) ticked.push(row);
        }
        const list = ticked.sort((a, b) => Number(a.modality === "SEG") - Number(b.modality === "SEG"));
        const segsTicked: typeof list = [];
        // ANOTHER PATIENT'S SCANS OPEN: asked first (version 1's askAboutOpen): close them, or keep them and add.
        if (await askAboutOtherPatients(shell, ctx.open, ctx.database, new Set(list.map(patientKey))) === "stop") throw new Error("stopped");
        loadBtn.disabled = loadCloseBtn.disabled = true;
        const failures: string[] = [];
        const notices: string[] = [];
        const opened: OpenScan[] = [];
        const tClick = performance.now();
        for (const e of list) {
          const label = realDescription(e.description) || `${e.modality ?? ""} series ${e.seriesNumber ?? ""}`.trim();
          if (ctx.open.isOpen(ctx.database, e.seriesInstanceUID)) continue;   // nothing opened twice
          // FIBER TRACTS AND STORED SURFACES are not volumes: said in plain words, not the converter's (critic 2026-11-13,
          // finding 8). They open with their modules (diffusion; surfaces are an export only, Ron 2026-10-21).
          // A SCENE'S DICOM COPY is listed as a series, as in version 1; opening it says where the scene opens (version 1's words).
          if (sceneSeries.has(e.seriesInstanceUID)) { failures.push(`${label}: a saved scene, stored as DICOM — open it from the Scene menu at the top, or with Open on its scene row.`); continue; }
          if (tractsSeries.has(e.seriesInstanceUID)) { failures.push(`${label}: fiber tracts open with the diffusion module, which is not available yet.`); continue; }
          // NOT A FAILURE (version 1's notice, render/demos/load-panel.ts:1738-1751 at v1; the review of 2026-11-28, finding
          // 2.10): the segmentation they were made from is drawn solid in 3D instead (Ron, 2026-10-21: surfaces are an
          // export, not shown). Version 1's Open As a file… is not offered: Albula does not show surface files.
          if (surfaceSeries.has(e.seriesInstanceUID)) { notices.push(`${label}: stored surface models are not loaded; the segmentation they were made from is drawn in 3D instead`); continue; }
          // A segmentation opens after the scans, onto its scan (below).
          if (e.modality === "SEG") { segsTicked.push(e); continue; }
          setBusy(`opening ${label}…`);
          const r = await openSeries(ctx.open, ctx.database, e.seriesInstanceUID, patientKey(e), {
            description: e.description ?? null, modality: e.modality ?? null, number: e.seriesNumber ?? null,
            patientId: e.patientID ?? null, patientName: e.patientName ?? null, date: e.studyDate ?? null,
          });
          if (!r.ok) { failures.push(`${label}: ${r.why}`); continue; }
          opened.push(...r.scans);
          sayWarnings(shell, r.warnings);
          if (r.notice) notices.push(`${label}: ${r.notice}`);
        }
        // Each series ticked is shown, in a layout of rows (the page's `shown`: a study's scout and its scan together).
        if (opened.length) await ctx.shown(opened, true);
        // THE SEGMENTATIONS, each read onto the grid of the scan it was drawn on and handed to the Segmentations module, with
        // its file's names, codes and colors (version 1 kept the file's colors: its colorScheme "file"), shown in the slices
        // and in 3D; one Albula wrote in an earlier color scheme follows the scheme in use (version 1's followAlbulaColors).
        for (const e of segsTicked) {
          const label = realDescription(e.description) || "a segmentation";
          const segs = segmentationsOpen();
          if ("why" in segs) { failures.push(`${label}: Segmentations is not running; switch it on in Settings › Modules and restart Albula.`); continue; }
          if (segs.open.list().some((x) => x.database === ctx.database && x.series === e.seriesInstanceUID)) continue; // nothing opened twice
          // ITS SCAN (segmentation-scan.ts): made from, else its study's; on a scan of several volumes, the volume its file names
          // (step 7 piece 4; critic 2026-11-22, piece 5b, finding 2: before, every phase's went on the first).
          const openWhole = async (series: string, volumes?: number[]) => {
            const row = seriesByUid.get(series);
            return row ? await openSeries(ctx.open, ctx.database, series, patientKey(row), {
              description: row.description ?? null, modality: row.modality ?? null, number: row.seriesNumber ?? null,
              patientId: row.patientID ?? null, patientName: row.patientName ?? null, date: row.studyDate ?? null,
            }, volumes) : undefined;
          };
          const passesOf = (series: string) => ctx.open.list().filter((x) => x.database === ctx.database && x.series === series).sort((a, b) => a.volume - b.volume);
          /** What the Databases module said of the volume, for a retry on the series' other passes (finding 2). */
          let drawn: Awaited<ReturnType<typeof drawnOnVolume>> | undefined;
          const onScan = async (series: string | undefined): Promise<{ scan?: OpenScan; vol?: ReturnType<typeof ctx.open.volumeOf>; why?: string }> => {
            if (series && !isOpenHere(series)) {
              const o = await openWhole(series);
              if (o?.ok) { opened.push(...o.scans); await ctx.shown(o.scans); }
            }
            let scan = series ? passesOf(series)[0] : undefined;
            drawn = undefined;
            // A SERIES OF SEVERAL VOLUMES (step 7 piece 4): the pass the file was drawn on (its phase), by the images it names
            // (by frame on a multi-frame scan). THAT PASS, NOT WHICHEVER IS OPEN (the critic of 2026-12-13, morning fixes,
            // finding 3; TRACKING-LIST 63): one closed is opened again (the series' closed passes, each once); a guess is
            // said with the pass it went on, as version 1 said it (the critic of piece 4, finding 5).
            if (scan && series && scan.volumes > 1) {
              const v = drawn = await drawnOnVolume(ctx.database, e.seriesInstanceUID, series);
              let p = passFor(v, passesOf(series), scan.volumes);
              if (p && "open" in p) {
                // The series' closed passes only (the critic of the afternoon fixes, finding 4): the passes open already stay
                // as they are, with what lies on them, and are not read again.
                const o = await openWhole(series, closedPasses(passesOf(series), scan.volumes));
                if (o?.ok) {
                  opened.push(...o.scans);
                  if (o.scans.length) await ctx.shown(o.scans);
                }
                p = passFor(v, passesOf(series), scan.volumes);
              }
              if (!p || "open" in p) return { why: `it was drawn on volume ${(p && "open" in p ? p.open : 0) + 1} of ${scan.volumes} of ${scan.seriesName || "its series"}, which could not be opened` };
              scan = passesOf(series).find((x) => x.scan === p.pass.scan) ?? scan;
              if (p.notice) notices.push(`${label}: ${p.notice}.`);
            }
            return { scan, vol: scan ? ctx.open.volumeOf(scan.scan) : undefined };
          };
          const first = await onScan(drawnOn(e));
          if (first.why) { failures.push(`${label}: ${first.why}.`); continue; }
          if (!first.scan || !first.vol) { failures.push(`${label}: the scan it was drawn on is not in ${ctx.database}.`); continue; }
          let at = { scan: first.scan, vol: first.vol };
          // A SEGMENTATION ON A FRAME OF A SERIES opens on that frame since step 7 piece 4: the Sequences module joins it to its
          // series (the refusal "which opens with the sequencer" lifted; DECISIONS.md:2255). Without the Sequences module the
          // refusal stands, or every phase's would be drawn at once (the critic of piece 4, finding 13).
          // Without the Sequences module, a segmentation on a scan of several volumes is refused as before step 7, not opened on
          // every frame at once (the critic of piece 4, finding 13; one flag for it since the review of 2026-11-28, core, finding 10).
          // A pass or a localizer is a volume of its own, not a frame (stage 1; the critic of piece 3, finding 3).
          if (frameInTime(at.scan) && !sequencesRunning()) { failures.push(`${label}: it lies on a scan of several volumes, which opens with the Sequences module; switch it on in Settings › Modules.`); continue; }
          setBusy(`opening ${label}…`);
          let r = await readSegmentation(ctx.database, e.seriesInstanceUID, { dims: at.vol.dims, ijkToRAS: at.vol.ijkToRAS });
          // REFUSED ON THE SCAN FIRST TRIED: read again on the one its file names (a reading off a scan's voxels is refused since
          // 2026-12-13, SEGMENTATION-OWN-GRID-PLAN.md piece 2, where before it was read there and placed again by `replaceOn`
          // below). The series the file names, wherever it is in the database, record or not; when it names none, the study's
          // other scans by the images it names (the critic of 2026-12-13, comma and SEG reader, finding 3).
          if (!r.ok) {
            const guessed = at.scan.series;
            const d = await drawnOnVolume(ctx.database, e.seriesInstanceUID, guessed);
            const next = await scanToTryAgain(d.ok ? d.series : undefined, guessed, db.series, drawnOnCandidates(e, db.series, new Map(), isOpenHere),
              async (c) => { const v = await drawnOnVolume(ctx.database, e.seriesInstanceUID, c); return v.ok && v.volume !== undefined; });
            if (next && "notHere" in next) { failures.push(`${label} (on ${scanName(at.scan)}): ${r.why} The scan its file names is not in ${ctx.database}.`); continue; }
            if (next) {
              const there = await onScan(next.series);
              if (!there.scan || !there.vol) { failures.push(`${label}: its file names ${realDescription(seriesByUid.get(next.series)?.description) || "another scan"}, which could not be opened.`); continue; }
              r = await readSegmentation(ctx.database, e.seriesInstanceUID, { dims: there.vol.dims, ijkToRAS: there.vol.ijkToRAS });
              at = { scan: there.scan, vol: there.vol };
            } else if (at.scan.volumes > 1) {
              // THE SERIES' OTHER PASSES (the critic of 2026-12-13, morning fixes, finding 2): the file names this series, or
              // names none; the passes that hold what it names alike first, each pass on another grid than one tried.
              const firstWhy = r.why, triedOn = at.scan;
              const tried = [at.scan.scan], grids = [JSON.stringify([at.vol.dims, at.vol.ijkToRAS])];
              for (const p of otherPasses(tried, passesOf(at.scan.series), drawn?.ok ? drawn.tied : undefined)) {
                const vol = ctx.open.volumeOf(p.scan);
                if (!vol || grids.includes(JSON.stringify([vol.dims, vol.ijkToRAS]))) continue;
                grids.push(JSON.stringify([vol.dims, vol.ijkToRAS]));
                const again = await readSegmentation(ctx.database, e.seriesInstanceUID, { dims: vol.dims, ijkToRAS: vol.ijkToRAS });
                if (!again.ok) continue;
                r = again;
                at = { scan: p, vol };
                // The guess said before no longer holds: this pass is said instead.
                for (let i = notices.length - 1; i >= 0; i--) if (notices[i].startsWith(`${label}: placed on `)) notices.splice(i, 1);
                notices.push(`${label}: placed on ${scanName(p)}, the pass of its series it lies on: on ${scanName(triedOn)}, ${firstWhy.replace(/^It /, "it ")}`);
                break;
              }
            }
          }
          // THE FILE NAMES ANOTHER SCAN: placed again there (version 1's re-placing, load-panel.ts at the branch v1, :850-865).
          const again = r.ok ? replaceOn(r, at.scan.series, db.series) : undefined;
          if (again) {
            const named = await onScan(again);
            if (!named.scan || !named.vol) { failures.push(`${label}: its file names ${realDescription(seriesByUid.get(again)?.description) || "another scan"}, which could not be opened.`); continue; }
            at = { scan: named.scan, vol: named.vol };
            r = await readSegmentation(ctx.database, e.seriesInstanceUID, { dims: at.vol.dims, ijkToRAS: at.vol.ijkToRAS });
          }
          // Which scan it was read on, by name (2026-12-13: a refusal says the scan's voxels it does not lie on).
          if (!r.ok) { failures.push(`${label} (on ${scanName(at.scan)}): ${r.why}`); continue; }
          const scan = at.scan;
          for (const note of r.notes) notices.push(`${label}: ${note}`);
          const rgb = (c: unknown): [number, number, number] | undefined => Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every((v) => typeof v === "number") ? [c[0], c[1], c[2]] : undefined;
          const got = segs.open.open({
            scan: scan.scan, name: label === "a segmentation" ? "Segmentation" : label, layers: r.layers,
            structures: r.structures.map((f) => ({
              value: f.value, name: f.label, color: rgb(f.color) ?? [0.5, 0.5, 0.5], visible: true, opacity: 1,
              kept: { fileCodes: f.codes, fileLabel: f.label, ...(f.networkName ? { networkName: f.networkName } : {}), ...(rgb(f.color) ? { fileColor: rgb(f.color) } : {}) },
            })),
            visible: true, opacity: 1, database: ctx.database, series: e.seriesInstanceUID,
            // The model that made it (the file's algorithm name), as version 1 kept it: its structures are named by it.
            // Its DICOM identity, version 1's node `dicom` (logic/scene/write.ts at the branch v1, :174-181): a scene's save
            // makes its node from it (segmentation-nodes.ts).
            kept: {
              colorScheme: "file", ...(r.algorithmName ? { model: r.algorithmName } : {}), ...(r.writtenBy ? { origin: { writtenBy: r.writtenBy } } : {}),
              dicom: { kind: "dicom-seg", seriesInstanceUID: e.seriesInstanceUID, ...(e.studyInstanceUID ? { studyInstanceUID: e.studyInstanceUID } : {}), ...(r.sopClassUID ? { sopClassUID: r.sopClassUID } : {}), ...(r.sopInstanceUID ? { instances: [r.sopInstanceUID] } : {}) },
            },
            fromFile: true,
          });
          if (!got.ok) failures.push(`${label}: ${got.why}`);
        }
        // A failure keeps the window open whichever button was used: the message names what went wrong.
        if (failures.length) {
          setBusy(`${list.length - failures.length} loaded; ${failures.length} not — ${failures[0]}`);
          shell.notify({
            title: failures.length === 1 ? "This series could not be loaded" : `${failures.length} of ${list.length} series could not be loaded`,
            body: failures.slice(0, 3).map(esc).join("<br>") + (failures.length > 3 ? `<br>… and ${failures.length - 3} more` : ""),
            actions: [{ label: "OK", primary: true, onClick: () => {} }],
          });
          loadBtn.disabled = loadCloseBtn.disabled = false;
          return;
        }
        const plain = `${list.length} series loaded in ${((performance.now() - tClick) / 1000).toFixed(1)} s` + (notices.length ? ` · ${notices.join(" · ")}` : "");
        if (closeAfter) {
          status(plain);
          close();
          // AND SHOW WHAT WAS LOADED (version 1, Ron: "When I load and close the dicom db, take me to the scene data module").
          ctx.afterLoadAndClose();
        } else {
          setBusy(plain);
          selected.clear();
          for (const el of scroll.querySelectorAll("input[type=checkbox]")) (el as HTMLInputElement).checked = false;
          refreshSelection();
          loadBtn.disabled = loadCloseBtn.disabled = true;
        }
      };
      // The button carries the wait, not only the status line (Ron, 2026-09-22). THE SWALLOWED REASON (version 1): what
      // went wrong is said in the window and in a notice.

      const loadFailed = (e: unknown) => {
        const why = (e as Error)?.message ?? String(e);
        if (/^stopped$/i.test(why)) return;                 // a cancel is not a failure
        setBusy(`the load did not start: ${why}`);
        shell.notify({ title: "Nothing was loaded", body: esc(why), actions: [{ label: "OK", primary: true, onClick: () => {} }] });
      };
      loadBtn.addEventListener("click", () => void runAction(loadBtn, () => loadSelected(false), { busyLabel: "Loading…", doneLabel: "Loaded ✓", failedLabel: "Not loaded" }).catch(loadFailed));
      loadCloseBtn.addEventListener("click", () => void runAction(loadCloseBtn, () => loadSelected(true), { busyLabel: "Loading…", failedLabel: "Not loaded" }).catch(loadFailed));

      delBtn.addEventListener("click", () => void (async () => {
        const list = [...selected];
        if (!list.length) return;
        // ASKED IN A DIALOG, NOT BY A SECOND CLICK (Ron, 2026-10-14: "any final delete should have something along the
        // lines of 'are you sure? or have you clicked by accident?'"); what is derived from it is said.
        {
          const instances = list.reduce((n, s) => n + s.count, 0);
          const uids = new Set(list.map((s) => s.seriesInstanceUID));
          const orphaned = db.series.filter((s) => !uids.has(s.seriesInstanceUID) && uids.has(parentOf.get(s.seriesInstanceUID) ?? "")).length;
          const what = list.length === 1 ? `“${esc(list[0].description || list[0].seriesInstanceUID)}”` : `${list.length} series`;
          const ok = await shell.confirm({
            title: `Delete ${list.length === 1 ? "this series" : `${list.length} series`} from the database?`,
            ok: "Delete", cancel: "Keep", destructive: true,
            body: `<p>This removes ${what} from the database: its ${instances} files go to the Trash and its rows are removed. To bring it back, put the files back from the Trash and add them again.</p>` +
              (orphaned ? `<p>${orphaned} series made from ${list.length === 1 ? "it" : "them"} will stay, no longer listed under ${list.length === 1 ? "it" : "them"}.</p>` : "") +
              `<p>Is this what you meant to do, or was it a click by accident?</p>`,
          });
          if (!ok) return;
        }
        delBtn.disabled = loadBtn.disabled = loadCloseBtn.disabled = true;
        setBusy(`deleting ${list.length === 1 ? (list[0].description || "the series") : `${list.length} series`}…`);
        const r = await deleteFromDatabase(ctx.database, list.map((s) => s.seriesInstanceUID));
        if (!r.ok) {
          setBusy(`nothing was deleted: ${r.why}`);
          shell.notify({ title: "Nothing was deleted", body: esc(r.why) });
          refreshSelection();
          return;
        }
        const d = r.deleted;
        const kept = d.leftInPlace.length, stuck = d.notTrashed.length;
        const said = `deleted ${d.series} series, ${d.files.length} files to the Trash` +
          (kept ? `; ${kept} file${kept === 1 ? "" : "s"} outside the database folder left where ${kept === 1 ? "it is" : "they are"}` : "") +
          (stuck ? `; ${stuck} file${stuck === 1 ? "" : "s"} the Trash refused stayed in the folder` : "");
        status(said);
        setBusy(said);
        if (stuck) shell.notify({ title: `${stuck} file${stuck === 1 ? "" : "s"} could not be put in the Trash`, body: d.notTrashed.slice(0, 4).map(esc).join("<br>") });
        selected.clear();
        // REOPENED, not patched (version 1): the list, the tree and the edges all come from one read.
        close();
        reopen(false);
      })());

      // --- rows ---
      interface Row {
        el: HTMLTableRowElement; level: number; parent?: Row; hay: string; open?: boolean; uids?: string[]; scene?: true;
        /** A series row: its entry, for the tooltip that says what it is (explainRow). */
        entry?: DbSeriesEntry; explained?: boolean;
        /** A tooltip its maker wrote (a tract set), shown instead of the header's; or the lay words put before it (a
         *  diffusion scan with tracts). */
        tip?: string; lay?: string;
        /** Who this row belongs to, for the facets and the cohorts: the patient's ID and the study's UID. */
        patient?: string; study?: string;
      }
      const rows: Row[] = [];
      // WHAT A SERIES IS, ON ITS ROW. Ron, 2026-09-24: "the chest CT has many acquisitions with cryptic
      // shorthand descriptions. Having tooltips with more per row information would be helpful." The name's
      // shorthand decoded where it is known (logic/series-explain.ts) and the first file's header (the first
      // 64 KB, logic/readers/dicom-head.ts): kind, size, filter, kV and dose, position, who made it. Read when
      // a study is opened, four at a time, and on hovering a row not yet read.
      const explainRow = async (r: Row) => {
        if (r.explained || !r.entry) return;
        r.explained = true;
        const e = r.entry;
        const cell = r.el.firstElementChild as HTMLElement | null;
        if (!cell) return;
        if (r.tip) { cell.title = r.tip; return; }
        const words = await explainFromDatabase(ctx.database, e.seriesInstanceUID).catch(() => undefined);
        const extra = r.el.title ? `\n${r.el.title}` : "";   // "derived from: …", or why it cannot be read
        cell.title = (r.lay ? `${r.lay}\n\n` : "") + (words ?? realDescription(e.description)) + extra;
      };
      const explainUnder = async (st: Row) => {
        const todo = rows.filter((r) => r.entry && !r.explained && (() => { for (let a = r.parent; a; a = a.parent) if (a === st) return true; return false; })());
        let i = 0;
        await Promise.all(Array.from({ length: Math.min(4, todo.length) }, async () => { while (i < todo.length) await explainRow(todo[i++]); }));
      };
      // -----------------------------------------------------------------------------------------
      // FACETS. Ron, 2026-09-22: "The dicom db is a mess. Can we add faceted search as a filter?
      // Initially, I would like to separate the different data sets that you imported for testing."
      // Four facets over the snapshot already in hand -- Cohort (his), Collection (the provenance
      // store's per-series attribute), Modality, Has (segmentations / scenes / surfaces) -- each a
      // menu with counts; a choice becomes a chip in the bar; chips combine; the search works
      // within them. Remembered between openings (Ron: "it should open like I left last time").
      // -----------------------------------------------------------------------------------------
      type FacetKey = "cohort" | "collection" | "modality" | "scenes" | "segmentations";
      /** Modalities a person filters by: the imaging ones. SEG, SR, PR and the like are what a study HAS, not what it is. */
      const IMAGING = (m: string | undefined) => !!m && !/^(SEG|SR|PR|OT|KO|DOC|RTSTRUCT|RTDOSE|RTPLAN|REG|FID)$/.test(m);
      const NO_COHORT = "Not in any cohort";
      const FACET_MEMORY = "albula.dicom-browser.facets";
      let facets: Partial<Record<FacetKey, string>> = {};
      try { facets = JSON.parse(localStorage.getItem(FACET_MEMORY) ?? "{}") as typeof facets; } catch { facets = {}; }
      const rememberFacets = () => { try { localStorage.setItem(FACET_MEMORY, JSON.stringify(facets)); } catch { /* private window */ } };
      /** The series rows under a patient or study row (a series row is its own). */
      const seriesUnder = (r: Row): string[] => r.uids ?? [];
      const cohortsOfRow = (r: Row): string[] => cohortList.filter((c) => (r.patient && c.patients.includes(r.patient)) || (r.study && c.studies.includes(r.study)) || (!r.study && r.patient && c.studies.some((su) => studyOwner.get(su) === r.patient))).map((c) => c.name);
      const hasScenes = (r: Row): boolean => {
        if (r.study) return (scenesOf.get(r.study)?.length ?? 0) > 0;
        if (r.patient) for (const [st, list] of scenesOf) if (list.length && studyOwner.get(st) === r.patient) return true;
        return false;
      };
      const hasSegmentations = (r: Row): boolean => seriesUnder(r).some((u) => seriesByUid.get(u)?.modality === "SEG");
      const YES = "with", NO = "without";
      const rowMatchesFacets = (r: Row): boolean => {
        // A FACET IS ABOUT DATA SETS: patients and studies. A series or scene row goes with its
        // study -- "Modality: CT" and "with segmentations" together described a study that has
        // both, and applied to each series row they hid every one of them (no series is a CT and
        // a segmentation at once), so an opened study showed nothing (Ron, 2026-09-22, 05:40:
        // "where is the data in the screen shot above?").
        if (r.level >= 2) { let st: Row | undefined = r.parent; while (st && st.level > 1) st = st.parent; return st ? rowMatchesFacets(st) : true; }
        if (facets.cohort) {
          const names = cohortsOfRow(r);
          if (facets.cohort === NO_COHORT ? names.length > 0 : !names.includes(facets.cohort)) return false;
        }
        if (facets.collection && !seriesUnder(r).some((u) => collectionOf.get(u)?.value === facets.collection)) return false;
        if (facets.modality && !seriesUnder(r).some((u) => seriesByUid.get(u)?.modality === facets.modality)) return false;
        if (facets.scenes && hasScenes(r) !== (facets.scenes === YES)) return false;
        if (facets.segmentations && hasSegmentations(r) !== (facets.segmentations === YES)) return false;
        return true;
      };
      const applyVisibility = () => {
        const q = filter.value.trim().toLowerCase();
        let shownSeries = 0;
        const shownPatients = new Set<string>(), shownStudies = new Set<string>();
        const facetOn = Object.values(facets).some(Boolean);
        for (const r of rows) {
          const matches = (!q || r.hay.includes(q)) && rowMatchesFacets(r);
          // With a filter, show every matching row and its ancestors; without one, obey collapse state.
          let visible: boolean;
          if (q) {
            visible = matches || rows.some((o) => o.hay.includes(q) && rowMatchesFacets(o) && isAncestor(r, o));
          } else if (facetOn) {
            // A facet hides whole data sets: a patient or study that does not match goes with
            // everything under it; a matching one keeps its collapse state.
            visible = rowMatchesFacets(r);
            for (let a = r.parent; a && visible; a = a.parent) if (a.open !== true || !rowMatchesFacets(a)) visible = false;
          } else {
            // Visible when EVERY ancestor is open. This was written for exactly three levels
            // (`r.parent.open && r.parent.parent.open`), so once a series could itself have
            // children -- a derived volume, a segmentation -- those rows were built correctly and
            // then hidden by a condition that could not see past the depth it was written for.
            visible = true;
            for (let a = r.parent; a; a = a.parent) if (a.open !== true) { visible = false; break; }
          }
          r.el.hidden = !visible;
          if (visible && r.level === 2 && !r.scene) shownSeries++;
          if (facetOn && r.level === 0 && rowMatchesFacets(r) && r.patient) shownPatients.add(r.patient);
          if (facetOn && r.level === 1 && rowMatchesFacets(r) && r.study) shownStudies.add(r.study);
        }
        // A PATIENT'S ROW SAYS HOW MANY OF ITS STUDIES A FILTER HIDES. It said "3 studies" over the one study
        // "with segmentations" left showing, and the chest CT and the liver MRI read as missing (Ron,
        // 2026-09-24: "where are my data?"). With a filter on: "1 of 3 studies shown", in the filter's color.
        for (const r of rows) {
          if (r.level !== 0) continue;
          const td = r.el.lastElementChild as HTMLElement | null;
          if (!td) continue;
          td.dataset.all ??= td.textContent ?? "";
          const studies = rows.filter((o) => o.level === 1 && o.parent === r);
          const shown = facetOn && !q ? studies.filter((o) => rowMatchesFacets(o)).length : studies.length;
          const hidden = shown < studies.length;
          td.textContent = hidden ? `${shown} of ${studies.length} studies shown` : td.dataset.all;
          td.title = hidden ? `${studies.length - shown} hidden by the filter above — Clear filters to see them` : td.dataset.all;
          td.style.color = hidden ? "var(--sl-accent)" : "";
          td.style.opacity = hidden ? "1" : "";
        }
        counts.textContent = filter.value.trim()
          ? `${shownSeries} series match`
          : facetOn
          ? `${shownPatients.size} of ${rows.filter((r) => r.level === 0).length} patients · ${shownStudies.size} of ${rows.filter((r) => r.level === 1).length} studies shown`
          : `${db.patients} patients · ${db.studies} studies · ${db.series.length} series`;
      };
      /**
       * AFTER OPENING A ROW, ITS CHILDREN MUST BE ON SCREEN. Ron, 2026-09-20, on a study at the
       * bottom of the list: "When I click on the triangle to see the child, it's not visible.
       * After clicking, I have to scroll down. Click and scroll. Repeat until I get to the
       * bottom. Not ergonomic." So: when the opened row's last visible descendant is below the
       * fold, the list scrolls so the opened row sits at the top and as many children as fit
       * show under it; when they already fit, nothing moves.
       */
      const showChildren = (r: Row) => {
        if (!r.open) return;
        const box = scroll; const kids = rows.filter((o) => !o.el.hidden && isAncestor(r, o));
        const last = kids[kids.length - 1]; if (!last) return;
        const bottom = last.el.getBoundingClientRect().bottom, fold = box.getBoundingClientRect().bottom;
        if (bottom <= fold) return;
        const top = r.el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
        box.scrollTo({ top: Math.max(0, top - 4), behavior: "smooth" });
      };
      const isAncestor = (maybeAncestor: Row, of: Row): boolean => {
        for (let p = of.parent; p; p = p.parent) if (p === maybeAncestor) return true;
        return false;
      };

      // Marker (the ▶/▼ toggle, or a series' checkbox) and label share ONE cell, indented together
      // as a unit -- Ron: "children are indented relative to their parents, who might be indented
      // as well. That does not show." It used to: a separate, fixed 28px column held the marker at
      // the same x on every row regardless of depth, so only the label text shifted right and the
      // tree read as flat. It could not simply grow with depth either -- the table is
      // table-layout:fixed, so a level-2 marker would clip against a level-0 column's width rather
      // than widen it. One cell means one padding-left carries both, so a deeper row's marker AND
      // label both start further right than its parent's.
      // `level` is a NUMBER, not 0|1|2. A series can itself have children -- a cropped volume under
      // the series it was cropped from, a segmentation under the volume it was drawn on -- and that
      // chain is arbitrarily deep. Ron: "nnInteractive segmentation is still not indented relative
      // to its parent ... What is the cropped data derived from and why are they not grouped and
      // cropped indented?"
      const mkRow = (level: number, parent: Row | undefined, marker: string, label: string, rest: string[], hay: string): Row => {
        const tr = document.createElement("tr");
        tr.style.cssText = "border-bottom:1px solid var(--sl-line-faint);";
        const row: Row = { el: tr, level, parent, hay: hay.toLowerCase(), open: marker ? false : undefined };

        const nameTd = document.createElement("td");
        nameTd.style.cssText = `padding:5px 10px 5px ${10 + level * 20}px;white-space:nowrap;max-width:52ch;` +
          "overflow:hidden;text-overflow:ellipsis;" + (level < 2 ? "font-weight:600;" : "");
        const markerEl = document.createElement("span");
        markerEl.className = "dbb-marker";
        // Sized deliberately rather than inherited: this marker is the control the whole browser is
        // driven by, and it was rendering at the table's own font. Ron: "the triangles in the dicom
        // db need the same." Same reasoning as the segmentations tree -- the glyph is now the
        // full-size triangle (U+25B6/U+25BC, not the SMALL variants) and the target grew with it.
        markerEl.style.cssText = "display:inline-block;min-width:22px;font-size:16px;line-height:1;";
        markerEl.textContent = marker;
        nameTd.append(markerEl, document.createTextNode(label));
        if (label) nameTd.title = label;
        tr.appendChild(nameTd);

        // Cells: date, modality, images, size, collection, extra. Size and collection are filled
        // in afterwards by uid (paintSizes / paintCollection), because the sizes arrive on their
        // own request and a collection can be edited in place.
        rest.forEach((c, i) => {
          const td = document.createElement("td");
          td.style.cssText = "padding:5px 10px;white-space:nowrap;max-width:52ch;overflow:hidden;text-overflow:ellipsis;" +
            (i === 2 || i === 3 ? "text-align:right;font-variant-numeric:tabular-nums;" : "") +
            (i === 6 ? "opacity:.7;font-size:11px;" : "");
          if (i === 3) td.className = "dbb-size";
          if (i === 4) td.className = "dbb-collection";
          if (i === 5) td.className = "dbb-cohorts";
          td.textContent = c;
          if (c) td.title = c;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
        rows.push(row);
        return row;
      };

      for (const p of patients) {
        // The ID is shown, not just the name: this database holds four patients-of-record that all
        // display the same name under two different MRNs, which is indistinguishable by name alone.
        // (The name that used to be quoted here was the real one, in a tracked file. It is a
        // comment, so it was outside every DICOM de-identification pass -- and a comment is exactly
        // where a name survives a cleanup unnoticed.)
        const pLabel = p.id && p.id !== p.name ? `${p.name}  ·  ${p.id}` : p.name;
        const pRow = mkRow(0, undefined, "▶", pLabel, [dateSpan(p.dates), mods(p.mods), String(p.images), "", "", "", plural(p.studies.length, "study", "studies")],
                            `${p.name} ${p.key}`);
        pRow.uids = p.studies.flatMap((st) => st.series.map((x) => x.seriesInstanceUID));
        pRow.patient = p.id || p.key;
        const toggleP = () => {
          pRow.open = !pRow.open;
          pRow.el.querySelector(".dbb-marker")!.textContent = pRow.open ? "▼" : "▶";
          applyVisibility(); showChildren(pRow);
        };
        pRow.el.style.cursor = "pointer";
        pRow.el.addEventListener("click", toggleP);

        for (const st of p.studies) {
          const stRow = mkRow(1, pRow, "▶", st.description, [st.date, mods(st.mods), String(st.images), "", "", "", plural(st.series.length, "series", "series")],
                               `${p.name} ${st.description} ${st.date}`);
          stRow.uids = st.series.map((x) => x.seriesInstanceUID);
          stRow.patient = p.id || p.key; stRow.study = st.key; studyOwner.set(st.key, stRow.patient);
          const toggleS = () => {
            stRow.open = !stRow.open;
            stRow.el.querySelector(".dbb-marker")!.textContent = stRow.open ? "▼" : "▶";
            applyVisibility(); showChildren(stRow);
            if (stRow.open) void explainUnder(stRow);
          };
          stRow.el.style.cursor = "pointer";
          stRow.el.addEventListener("click", toggleS);

          // THE SCENES OF THIS STUDY, FIRST (step 5 piece 6b; version 1's, render/demos/load-panel.ts at v1; Ron, 2026-09-20,
          // on its mockup: "yes, where a first time no reader looks"), each with its Open button on the left ("Button, but on
          // the left"), its name renamed by a double-click (Ron, 2026-09-22: "I would like to be able to edit scene names"), its
          // facts and, pinned right, Package… (sharing a scene, step 5 piece 8) and Delete… (the scene and its versions, never a
          // series). ONE STRIP, NOT SEVEN COLUMNS (version 1, Ron, 2026-09-22: "No delete button in the row": the buttons were
          // there and clipped in the last column).
          for (const sc of scenesOf.get(st.key) ?? []) {
            const when = sc.produced_at ? new Date(sc.produced_at) : null;
            const two = (n: number) => String(n).padStart(2, "0");
            const whenText = when && !isNaN(when.getTime()) ? `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())} ${two(when.getHours())}:${two(when.getMinutes())}` : "";
            const scRow = mkRow(2, stRow, "", `Scene · ${sc.name}`, [], `${p.name} ${st.description} scene ${sc.name}`);
            scRow.scene = true;
            scRow.el.style.background = "var(--sl-accent-wash)";
            const nameCell = scRow.el.firstElementChild as HTMLElement;
            // ONE TOOLTIP, THE SAME IN BOTH LISTS (step 5 piece 9; Ron, 2026-11-20: "Database window: Description on
            // rollover"): the scene's description first, then when it was saved (scene-rows.ts sceneTip).
            const tip = () => sceneTip(sc.sceneDescription, sc.produced_at, sc.v);
            nameCell.title = tip();
            const named = (name: string) => {
              for (const n of [...nameCell.childNodes]) if (n.nodeType === Node.TEXT_NODE) n.textContent = `Scene · ${name}`;
              scRow.hay = `${p.name} ${st.description} scene ${name}`.toLowerCase();
              if (moreOf) moreOf.title = `More for the scene “${name}”`; // the ⋯'s tooltip follows a rename (finding 8)
            };
            let moreOf: HTMLButtonElement | undefined;
            const described = () => { nameCell.title = tip(); scRow.el.title = tip(); };
            sceneRowsOf.set(sc.uid, [...(sceneRowsOf.get(sc.uid) ?? []), { row: scRow, named, described }]);
            // RENAME: a double-click on the name, or the row's ⋯ › Rename (step 5 piece 9's ⋯; renaming as the operating
            // system does is still to come: TRACKING-LIST, Scenes).
            const rename = async () => {
              const v = await shell.prompt({ title: "Name of this scene", value: sc.name });
              if (v === null || !v.trim() || v.trim() === sc.name) return;
              // The scene open on screen is renamed in its turn with a save (critic 2026-11-20, piece 6, finding 15: a save
              // waiting for its picture wrote the old name back); another is renamed directly.
              const o = openScene();
              let name: string;
              if (o && o.database === ctx.database && o.uid === sc.uid) {
                if (!(await renameOpenScene(shell, v.trim()))) return;
                name = openScene()?.name ?? v.trim();
              } else {
                const r = await renameSceneIn(ctx.database, sc.uid, v.trim());
                if (!r.ok) { setBusy(`the scene was not renamed: ${r.why}`); return; }
                name = r.name;
                sceneRenamedHere(ctx.database, sc.uid, name);
              }
              sc.name = name;
              for (const x of sceneRowsOf.get(sc.uid) ?? []) x.named(name);
              setBusy(`renamed to “${name}”`);
            };
            nameCell.addEventListener("dblclick", (e) => { e.stopPropagation(); void rename(); });
            // DESCRIPTION…, EDITED IN PLACE IN THE ROW (step 5 piece 9; the mockup's ⋯ › Description…): Return keeps it
            // (Shift+Return a new line), Escape leaves it, clicking away keeps it; emptied, it asks first.
            // REFUSED, THE BOX OPENS AGAIN with what was typed and why under it (critic 2026-11-21, piece 9, finding 4: the
            // text was lost), to correct or leave with Escape.
            const describe = (typed?: string, why?: string) => {
              if (nameCell.querySelector(".sl-scn-desc-edit")) return;
              const ta = document.createElement("textarea");
              ta.className = "sl-scn-desc-edit";
              ta.rows = 2;
              ta.maxLength = 1000;
              ta.value = typed ?? sc.sceneDescription ?? "";
              ta.placeholder = "What the scene shows";
              ta.dataset.ownEscape = "1"; // Escape leaves the box, not the window (core/frame/floating-window.ts)
              ta.style.cssText = "display:block;width:min(420px,90%);margin:4px 0 2px;font:inherit;font-size:12px;";
              for (const ev of ["click", "dblclick", "mousedown", "keydown", "contextmenu"]) ta.addEventListener(ev, (e) => e.stopPropagation());
              const said = document.createElement("div");
              said.className = "sl-hint sl-scn-desc-why";
              said.textContent = why ?? "";
              said.hidden = !why;
              nameCell.append(ta, said);
              ta.focus();
              let finished = false;
              const finish = async (keep: boolean) => {
                if (finished) return;
                finished = true;
                const v = ta.value.trim();
                ta.remove();
                said.remove();
                if (!keep || v === (sc.sceneDescription ?? "")) return;
                if (!v && !(await shell.confirm({ title: `Remove the description of “${sc.name}”?`, ok: "Remove", cancel: "Keep", destructive: true, body: "<p>Only the description goes; the scene stays as it is.</p>" }))) return;
                const r = await describeSceneIn(ctx.database, sc.uid, v);
                if (!r.ok) { setBusy(`The description was not changed: ${r.why}`); describe(v, `Not changed: ${r.why}`); return; }
                sc.sceneDescription = r.description || undefined;
                for (const x of sceneRowsOf.get(sc.uid) ?? []) x.described();
                sceneDescribedHere(ctx.database, sc.uid, r.description);
                setBusy(r.description ? `Description of “${sc.name}” changed.` : `Description of “${sc.name}” removed.`);
              };
              ta.addEventListener("keydown", (e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void finish(true); }
                if (e.key === "Escape") { e.preventDefault(); void finish(false); }
              });
              ta.addEventListener("blur", () => void finish(true));
            };
            scRow.el.title = tip();
            const strip = document.createElement("td");
            strip.colSpan = 7;
            strip.style.cssText = "padding:5px 10px;";
            const bar = document.createElement("div");
            bar.style.cssText = "display:flex;align-items:center;gap:12px;white-space:nowrap;";
            const fact = (t: string) => { const sp = document.createElement("span"); sp.style.cssText = "opacity:.7;font-size:11px;"; sp.textContent = t; return sp; };
            for (const t of [whenText, `version ${sc.v}`]) if (t) bar.appendChild(fact(t));
            const gap = document.createElement("span");
            gap.style.cssText = "flex:1 1 auto;min-width:8px;";
            bar.appendChild(gap);
            const pkg = document.createElement("button");
            pkg.type = "button";
            pkg.textContent = "Package";
            // WENDY PLESNIAK'S BUNDLE (step 5 piece 9; Ron, 2026-11-20: "icon with a package symbol and a tooltip"), at the
            // icon size of every picture; the shared busy button (runAction) keeps its words hidden, and the 3D view says
            // the work after two seconds.
            pkg.title = "Package: the scene, its scans and segmentations, as one file to share, at the top of your Downloads folder";
            pkg.style.cssText = "font-size:11px;padding:1px 4px;";
            decorate(pkg, "package", { only: true });
            // PACKAGE… (step 5 piece 8b; version 1's, which wrote a folder; STEP-5-PIECE-8BC.md, Ron, 2026-11-20): the scene as one
            // DICOM file in Steve Pieper's format, written where Save › As a file… writes; the notice says where and what of it
            // could not go in.
            pkg.addEventListener("click", (e) => {
              e.stopPropagation();
              void runAction(pkg, async () => {
                setBusy(`packaging “${sc.name}”…`);
                try {
                  const r = await packageScene({ database: ctx.database, scene: sc.uid, producer: ctx.producer ?? "Albula" });
                  const where = `at the top of your Downloads folder${r.inICloud ? " in iCloud Drive" : ""}`;
                  setBusy(`packaged: ${r.name}`);
                  shell.notify({
                    title: `Packaged — “${sc.name}”`,
                    body: `<p><b>${esc(r.name)}</b>, ${r.bytes < 10e6 ? (r.bytes / 1e6).toFixed(1) : (r.bytes / 1e6).toFixed(0)} MB, ${where} (${(r.ms / 1000).toFixed(1)} s).</p>` +
                      (r.leftOut.length ? `<p>Not in it: ${r.leftOut.map(esc).join("; ")}.</p>` : ""),
                    ttl: 12000,
                  });
                } catch (err) {
                  setBusy("");
                  shell.notify({ title: "The scene was not packaged", body: `<p>${esc((err as Error).message)}</p>` });
                  throw err;
                }
              }, { busyLabel: "Packaging…", doneLabel: "Packaged ✓", failedLabel: "Not packaged" }).catch(() => {});
            });
            const del = document.createElement("button");
            del.textContent = "Delete…";
            del.className = "sl-danger";
            del.style.cssText = "font-size:11px;padding:1px 9px;";
            del.title = "Deletes this scene and its versions; its scans stay. It asks first";
            del.addEventListener("click", async (e) => {
              e.stopPropagation();
              // WHAT GOES, COUNTED (critic 2026-11-20, piece 6, findings 6 and 7): the versions there are, not the newest's
              // number; the DICOM copy only when the scene has one; no way back promised that the app does not offer.
              const [vs, draft] = await Promise.all([sceneVersionsOf(ctx.database, sc.uid).catch(() => []), sceneDraftOf(ctx.database, sc.uid).catch(() => null)]);
              const n = vs.length;
              const copies = copiesOf.get(sc.uid)?.length ?? 0;
              const ok = await shell.confirm({
                title: `Delete the scene “${sc.name}”?`, ok: "Delete", cancel: "Keep", destructive: true,
                body: `<p>The scene ${n > 1 ? `and its ${n} versions are` : n === 1 ? "and its one version are" : "and its versions are"} deleted${draft ? ", with its unsaved work" : ""}${copies ? `, and its copy in DICOM goes to the Trash` : ""}. The scans it shows stay in the database.</p><p class="sl-hint">This cannot be undone.</p>`,
              });
              if (!ok) return;
              const r = await deleteSavedScene(ctx.database, sc.uid);
              if (!r.ok) { setBusy(`The scene was not deleted: ${r.why}`); return; }
              sceneDeletedHere(ctx.database, sc.uid);
              // THE ROWS GO, THE WINDOW STAYS (version 1): reopening the window put its own hint over this message at once
              // (seen in the pane, 2026-11-20), so the person never read that the delete happened. Every row of the scene
              // (one under each study), and its DICOM copy's row when that went too (finding 14).
              setBusy(`Scene “${r.name}” deleted.${r.objectLeft ? ` ${r.objectLeft}.` : ""}`);
              const gone = new Set<HTMLTableRowElement>((sceneRowsOf.get(sc.uid) ?? []).map((x) => x.row.el));
              if (r.objects && !/still listed/.test(r.objectLeft ?? "")) {
                const copyUids = new Set(copiesOf.get(sc.uid) ?? []);
                for (const x of rows) if (x.entry && copyUids.has(x.entry.seriesInstanceUID)) gone.add(x.el);
              }
              for (let i = rows.length - 1; i >= 0; i--) if (gone.has(rows[i].el)) { rows[i].el.remove(); rows.splice(i, 1); }
              sceneRowsOf.delete(sc.uid);
              for (const [k, list] of scenesOf) scenesOf.set(k, list.filter((x) => x.uid !== sc.uid));
            });
            // PINNED AGAINST THE RIGHT EDGE OF WHAT IS ON SCREEN (version 1's `position: sticky`): when the row is wider than the
            // window, the buttons stay at the window's right edge. Not in a window narrower than the name column (460 px) and a
            // little more: a pinned element cannot move left of its own cell, so there they are off to the right, as in
            // version 1 (critic 2026-11-20, piece 6, finding 12; seen in the pane at 560 px).
            const pin = document.createElement("span");
            pin.style.cssText = "position:sticky;right:6px;display:inline-flex;gap:6px;align-items:center;background:var(--sl-accent-wash);padding-left:8px;";
            pin.append(pkg, del);
            // THE ROW'S ⋯ (step 5 piece 9): Rename and Description…, and the same menu on a right-click there.
            const more = addRowMenu(pin, () => [
              { label: "Rename", run: () => void rename() },
              { label: "Description…", run: () => describe(), title: "What the scene shows: a line or two, shown when the pointer rests on the scene" },
            ], `the scene “${sc.name}”`);
            // The same menu on a right-click anywhere on the row (critic 2026-11-21, piece 9, finding 8).
            scRow.el.addEventListener("contextmenu", (e) => { if (pin.contains(e.target as Node)) return; e.preventDefault(); more.click(); });
            moreOf = more;
            bar.append(pin);
            strip.appendChild(bar);
            scRow.el.appendChild(strip);
            const openBtn = document.createElement("button");
            openBtn.textContent = "Open";
            openBtn.className = "sl-primary";
            openBtn.style.cssText = "font-size:11px;padding:1px 9px;margin-right:6px;cursor:pointer;";
            openBtn.title = "Open this scene: its scans, and everything as it was on screen";
            openBtn.disabled = !ctx.openScene;
            openBtn.addEventListener("click", async (e) => {
              e.stopPropagation();
              if (!ctx.openScene) return;
              close();
              await ctx.openScene(sc.uid, sc.name);
            });
            (nameCell.querySelector(".dbb-marker") as HTMLElement).replaceChildren(openBtn);
          }

          // Series in derivation order: a source, then everything made from it, one level deeper,
          // recursively. A series whose parent is not in this study stays at the top level -- the
          // parent may be in another study, or no longer in the database, and hiding a series under
          // something absent would be worse than showing it flat.
          const inStudy = new Set(st.series.map((x) => x.seriesInstanceUID));
          const kids = new Map<string, DbSeriesEntry[]>();
          const roots: DbSeriesEntry[] = [];
          for (const x of st.series) {
            const par = parentOf.get(x.seriesInstanceUID);
            if (par && par !== x.seriesInstanceUID && inStudy.has(par)) {
              const list = kids.get(par) ?? [];
              list.push(x);
              kids.set(par, list);
            } else roots.push(x);
          }
          // FIBER TRACTS, NEWEST FIRST (Ron, 2026-10-27: "newest by default, the user can decide to choose something
          // else"; "the other versions are shown below a line"): the newest set -- the one the Diffusion module opens -- right
          // under its scan, then a line, then the other versions, newest first.
          const ordered: { s: DbSeriesEntry; depth: number; newest?: boolean; others?: number }[] = [];
          const newestFirst = (a: DbSeriesEntry, b: DbSeriesEntry) => (Number(b.seriesNumber) || 0) - (Number(a.seriesNumber) || 0)
            || `${b.seriesDate ?? ""}${b.seriesTime ?? ""}`.localeCompare(`${a.seriesDate ?? ""}${a.seriesTime ?? ""}`);
          const walk = (x: DbSeriesEntry, depth: number, seen: Set<string>, newest = false) => {
            if (seen.has(x.seriesInstanceUID)) return;      // a cycle in the edges must not hang the browser
            seen.add(x.seriesInstanceUID);
            ordered.push({ s: x, depth, ...(newest ? { newest } : {}) });
            const children = kids.get(x.seriesInstanceUID) ?? [];
            const tracts = children.filter((c) => tractsSeries.has(c.seriesInstanceUID)).sort(newestFirst);
            for (const c of children) if (!tractsSeries.has(c.seriesInstanceUID)) walk(c, depth + 1, seen);
            tracts.forEach((c, i) => {
              if (i === 1) ordered.push({ s: c, depth: depth + 1, others: tracts.length - 1 });
              walk(c, depth + 1, seen, i === 0 && tracts.length > 0);
            });
          };
          const seen = new Set<string>();
          for (const x of roots) walk(x, 0, seen);
          for (const x of st.series) walk(x, 0, seen);      // anything a cycle left out still appears

          const rowOf = new Map<string, Row>();
          for (const { s, depth, newest, others } of ordered) {
            if (others !== undefined) {
              // The line between the newest tract set and the other versions.
              const sep = mkRow(2 + depth, rowOf.get(parentOf.get(s.seriesInstanceUID)!) ?? stRow, "", `Other versions (${others}) — for comparison`, ["", "", "", "", "", "", ""], "");
              sep.el.style.cssText += "border-top:1px solid var(--sl-line-strong, rgba(255,255,255,.2));color:var(--sl-fg-muted);font-style:italic;";
              (sep.el.firstElementChild as HTMLElement).style.fontWeight = "400";
              continue;
            }
            const disp = displayOf.get(s.seriesInstanceUID);
            const scannerName = realDescription(s.description);
            const fiberScan = s.modality === "MR" && (kids.get(s.seriesInstanceUID) ?? []).some((c) => tractsSeries.has(c.seriesInstanceUID));
            // Same placeholder rule as the scene name: a row reading "= NONE =" names nothing.
            const label = disp?.title || (fiberScan ? DIFFUSION_SCAN.title : "") || scannerName || `${s.modality ?? ""} series ${s.seriesNumber ?? ""}`.trim();
            const derived = depth > 0;
            const sRow = mkRow(2 + depth, derived ? rowOf.get(parentOf.get(s.seriesInstanceUID)!) ?? stRow : stRow,
                                "", label, [seriesWhen(s.seriesDate, s.seriesTime), s.modality ?? "", String(s.count),
                                            "", "", "", s.available ? "" : "external"],
                                `${p.name} ${st.description} ${label} ${scannerName} ${disp?.line ?? ""} ${s.modality ?? ""}`);
            sRow.uids = [s.seriesInstanceUID];
            {
              const nameTd = sRow.el.firstElementChild as HTMLElement;
              if (fiberScan && !disp?.title && scannerName) { const g = document.createElement("span"); g.textContent = ` · ${scannerName}`; g.style.cssText = "opacity:.55;font-weight:400;"; nameTd.append(g); }
              // (Version 1 tagged the newest tract set "opens in Diffusion"; the tag comes back with the diffusion module, step 9.)
              if (disp?.line) { const ln = document.createElement("div"); ln.textContent = disp.line; ln.style.cssText = "white-space:normal;font-weight:400;font-size:11px;opacity:.75;line-height:1.35;margin:2px 0 0 22px;"; nameTd.append(ln); }
              if (disp?.tip) { sRow.tip = disp.tip; nameTd.title = disp.tip; }
              else if (fiberScan) { sRow.lay = DIFFUSION_SCAN.tip(s.count, scannerName); nameTd.title = sRow.lay; }
            }
            sRow.patient = p.id || p.key; sRow.study = st.key;
            sRow.entry = s;
            sRow.el.addEventListener("mouseenter", () => { void explainRow(sRow); });
            rowOf.set(s.seriesInstanceUID, sRow);
            // A series with derived children gets its own disclosure, OPEN by default: the reason to
            // nest a segmentation under its volume is to see that it exists, so hiding it behind a
            // closed triangle would undo the point.
            if ((kids.get(s.seriesInstanceUID) ?? []).length) {
              sRow.open = true;
              const tri = document.createElement("span");
              tri.textContent = "▼";
              tri.style.cssText = "cursor:pointer;display:inline-block;width:14px;";
              tri.title = "show or hide what was made from this series";
              tri.addEventListener("click", (e) => {
                e.stopPropagation();                      // the row click selects; the triangle does not
                sRow.open = !sRow.open;
                tri.textContent = sRow.open ? "▼" : "▶";
                applyVisibility(); showChildren(sRow);
              });
              sRow.el.querySelector(".dbb-marker")!.prepend(tri);
            }
            if (derived) sRow.el.title = `derived from: ${st.series.find((y) => y.seriesInstanceUID === parentOf.get(s.seriesInstanceUID))?.description ?? "another series"}`;
            if (!s.available) {
              sRow.el.style.opacity = ".45";
              sRow.el.title = s.count === 0
                ? "no instances recorded for this series"
                : `${s.externalCount} of ${s.count} files are stored outside this folder (absolute paths) — not reachable from the browser`;
              continue;
            }
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.style.cssText = "cursor:pointer;";
            sRow.el.querySelector(".dbb-marker")!.appendChild(cb);
            const setSel = (on: boolean) => {
              cb.checked = on;
              if (on) selected.add(s); else selected.delete(s);
              sRow.el.style.background = on ? "var(--sl-accent-wash)" : "transparent";
              refreshSelection();
            };
            cb.addEventListener("click", (e) => { e.stopPropagation(); setSel(cb.checked); });
            sRow.el.style.cursor = "pointer";
            sRow.el.addEventListener("click", () => setSel(!cb.checked));
            sRow.el.addEventListener("dblclick", () => { setSel(true); void loadSelected(true).catch(loadFailed); });   // double-click = load this one and close
          }
        }
      }

      expandBtn.addEventListener("click", () => {
        for (const r of rows) if (r.open !== undefined) { r.open = true; r.el.querySelector(".dbb-marker")!.textContent = "▼"; }
        applyVisibility();
      });
      collapseBtn.addEventListener("click", () => {
        for (const r of rows) if (r.open !== undefined) { r.open = false; r.el.querySelector(".dbb-marker")!.textContent = "▶"; }
        applyVisibility();
      });
      filter.addEventListener("input", applyVisibility);

      // SIZE AND COLLECTION, per row, rolled up. A patient's size is the sum of its series; its
      // collection is the set of its series' collections, which is normally one name.
      const fmtBytes = (b: number) => b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : b > 0 ? `${Math.round(b / 1e3)} KB` : "";
      paintSizes = () => {
        for (const r of rows) {
          const td = r.el.querySelector(".dbb-size") as HTMLElement | null;
          if (!td || !r.uids) continue;
          const b = r.uids.reduce((n, u) => n + (sizeOf.get(u) ?? 0), 0);
          td.textContent = fmtBytes(b); td.title = b ? `${b.toLocaleString()} bytes on disk` : "";
        }
      };
      paintCollections = () => {
        for (const r of rows) {
          const td = r.el.querySelector(".dbb-collection") as HTMLElement | null;
          if (!td || !r.uids) continue;
          const found = r.uids.map((u) => collectionOf.get(u)).filter((c): c is { value: string; source: string } => !!c);
          const names = [...new Set(found.map((c) => c.value))];
          const lic = [...new Set(r.uids.map((u) => licenseOf.get(u)).filter(Boolean))];
          td.textContent = names.join(", ");
          const src = [...new Set(found.map((c) => c.source))];
          td.title = names.length
            ? `${names.join(", ")}${lic.length ? ` · ${lic.join(", ")}` : ""} · from ${src.map((s) => s === "idc" ? "IDC's index" : s === "fetch" ? "the fetch" : "you").join(", ")}. Double-click to change.`
            : "no collection recorded. Double-click to set one.";
          td.style.cursor = "text";
        }
      };
      // A PERSON'S WORD, in place. Double-click a collection cell, type the name; it is written
      // to the provenance store with source "user", which the IDC lookup never overwrites. On a
      // patient or study row it applies to every series beneath. Empty removes it.
      for (const r of rows) {
        const td = r.el.querySelector(".dbb-collection") as HTMLElement | null;
        if (!td || !r.uids?.length || !dbId) continue;
        td.addEventListener("dblclick", async (e) => {
          e.stopPropagation();                        // the row's own click toggles the disclosure
          const cur = collectionOf.get(r.uids![0])?.value ?? "";
          const v = await shell.prompt({ title: `Collection for ${r.uids!.length === 1 ? "this series" : `these ${r.uids!.length} series`}`, body: "<p>IDC's name, e.g. cptac_ccrcc; empty to clear.</p>", value: cur });
          if (v === null) return;
          const why = await setCollection(ctx.database, r.uids!, v);
          if (why) { setBusy(`could not save the collection: ${why}`); return; }
          for (const u of r.uids!) { if (v.trim()) collectionOf.set(u, { value: v.trim(), source: "user" }); else collectionOf.delete(u); }
          paintCollections();
          setBusy(v.trim() ? `collection set to ${v.trim()}` : "collection cleared");
        });
      }
      paintCollections();
      paintSizes();

      // SORT BY A COLUMN. Click a header: patients reorder by that column, and within each patient
      // its studies, and within each study its series -- the tree keeps its shape, siblings change
      // places. A second click reverses. Ron, 2026-09-19: "It would be good to sort the columns."
      // Keyed on what the cell SHOWS, so what you sort is what you see; sizes by their bytes.
      const heads = [...table.querySelectorAll("th")] as HTMLTableCellElement[];
      const labels = heads.map((h) => h.childNodes[0]?.textContent ?? "");
      let sortCol = -1, sortDir = 1;
      const keyOf = (r: Row, col: number): string | number => {
        if (col === 4) return r.uids?.reduce((n, u) => n + (sizeOf.get(u) ?? 0), 0) ?? 0;
        const td = r.el.children[col] as HTMLElement | undefined;
        const text = (td?.textContent ?? "").trim();
        if (col === 3) return Number(text.replace(/[^0-9]/g, "")) || 0;
        return text.toLowerCase();
      };
      const resort = () => {
        const cmp = (a: Row, b: Row) => {
          const ka = keyOf(a, sortCol), kb = keyOf(b, sortCol);
          // Empty cells sort last whichever way, so a column of blanks does not bury the values.
          if (ka === "" && kb !== "") return 1; if (kb === "" && ka !== "") return -1;
          return (ka < kb ? -1 : ka > kb ? 1 : 0) * sortDir;
        };
        const out: Row[] = [];
        const visit = (parent: Row | undefined) => {
          const kids = rows.filter((r) => r.parent === parent);
          if (sortCol >= 0) kids.sort(cmp);
          for (const k of kids) { out.push(k); visit(k); }
        };
        visit(undefined);
        for (const r of out) tbody.appendChild(r.el);
        rows.splice(0, rows.length, ...out);
        for (const [i, h] of heads.entries()) {
          if (!labels[i]) continue;
          h.childNodes[0]!.textContent = labels[i] + (i === sortCol ? (sortDir > 0 ? " ▲" : " ▼") : "");
        }
        applyVisibility();
      };
      for (const [i, h] of heads.entries()) {
        if (!labels[i]) continue;
        h.style.cursor = "pointer";
        h.title = `Sort by ${labels[i].toLowerCase()}; click again to reverse`;
        h.addEventListener("click", () => {
          if (sortCol === i) sortDir = -sortDir; else { sortCol = i; sortDir = 1; }
          resort();
        });
      }

      // ---- the facet bar --------------------------------------------------------------------
      const bar = document.createElement("div");
      bar.className = "dbb-facets";
      const facetLabel: Record<FacetKey, string> = { cohort: "Cohort", collection: "Collection", modality: "Modality", scenes: "Scenes", segmentations: "Segmentations" };
      /** Every value a facet can take, with how many patients carry it. */
      const facetValues = (k: FacetKey): { value: string; n: number }[] => {
        const pats = rows.filter((r) => r.level === 0);
        const count = new Map<string, number>();
        const add = (v: string) => count.set(v, (count.get(v) ?? 0) + 1);
        for (const r of pats) {
          const vs = new Set<string>();
          if (k === "cohort") { const names = cohortsOfRow(r); for (const st of rows.filter((x) => x.level === 1 && x.parent === r)) for (const nm of cohortsOfRow(st)) names.push(nm); if (names.length) for (const nm of new Set(names)) vs.add(nm); else vs.add(NO_COHORT); }
          if (k === "collection") for (const u of seriesUnder(r)) { const c = collectionOf.get(u)?.value; if (c) vs.add(c); }
          if (k === "modality") for (const u of seriesUnder(r)) { const m = seriesByUid.get(u)?.modality; if (IMAGING(m)) vs.add(m!); }
          if (k === "scenes") vs.add(hasScenes(r) ? YES : NO);
          if (k === "segmentations") vs.add(hasSegmentations(r) ? YES : NO);
          for (const v of vs) add(v);
        }
        const out = [...count.entries()].map(([value, n]) => ({ value, n }));
        if (k === "cohort") { for (const c of cohortList) if (!count.has(c.name)) out.push({ value: c.name, n: 0 }); }
        return out.sort((a, b) => a.value === NO_COHORT ? 1 : b.value === NO_COHORT ? -1 : b.n - a.n || a.value.localeCompare(b.value));
      };
      let openMenu: HTMLElement | null = null;
      const closeMenu = () => { openMenu?.remove(); openMenu = null; };
      // Gone with this browser: it was added at every opening and never removed, keeping each earlier
      // browser's rows alive (code review 2026-09-24, A16).
      const onDocClick = () => { if (!tbody.isConnected) { document.removeEventListener("click", onDocClick); return; } closeMenu(); };
      document.addEventListener("click", onDocClick);
      const menuAt = (anchor: HTMLElement, items: { label: string; note?: string; on?: boolean; act: () => void }[]) => {
        closeMenu();
        const m = document.createElement("div");
        m.className = "dbb-menu";
        for (const it of items) {
          const d = document.createElement("div");
          d.className = "dbb-menu-item" + (it.on ? " dbb-menu-on" : "");
          d.innerHTML = `<span>${esc(it.label)}</span><span class="sl-netb-dim">${esc(it.note ?? "")}</span>`;
          d.addEventListener("click", (e) => { e.stopPropagation(); it.act(); closeMenu(); });
          m.appendChild(d);
        }
        const r = anchor.getBoundingClientRect();
        m.style.left = `${r.left}px`; m.style.top = `${r.bottom + 4}px`;
        m.addEventListener("click", (e) => e.stopPropagation());
        document.body.appendChild(m);
        openMenu = m;
      };
      const chipText = (k: FacetKey, v: string) => k === "scenes" || k === "segmentations" ? `${v} ${facetLabel[k].toLowerCase()}` : `${facetLabel[k]}: ${v}`;
      /** The facets, one menu: each facet a heading with its values and counts; the chosen value marked. */
      // A LIMITED SELECTION FIRST, the rest behind one more click. Ron, 2026-09-22, on this menu:
      // "remember the philosophy behind the advanced button in the settings for the 3d viewer:
      // present a limited selection with reasonable initial values, that the user can modify. All
      // the complexity gets stored under advanced." The collections are the long list (30 today,
      // 24 of them codec samples of one patient each): the ones shared by more than one patient
      // show, the tail folds under "… and N more".
      let showAllCollections = false;
      const openFacets = (anchor: HTMLElement) => {
        closeMenu();
        const m = document.createElement("div");
        m.className = "dbb-menu dbb-menu-wide";
        for (const k of ["cohort", "modality", "scenes", "segmentations", "collection"] as FacetKey[]) {
          const h = document.createElement("div"); h.className = "dbb-menu-head"; h.textContent = facetLabel[k]; m.appendChild(h);
          let vals = facetValues(k);
          let folded = 0;
          if (k === "collection" && !showAllCollections) {
            const keep = vals.filter((v) => v.n > 1 || v.value === facets.collection);
            if (keep.length && keep.length < vals.length) { folded = vals.length - keep.length; vals = keep; }
          }
          if (!vals.length) { const d = document.createElement("div"); d.className = "dbb-menu-item sl-netb-dim"; d.textContent = "none"; m.appendChild(d); }
          for (const v of vals) {
            const d = document.createElement("div");
            const on = facets[k] === v.value;
            d.className = "dbb-menu-item" + (on ? " dbb-menu-on" : "");
            d.innerHTML = `<span>${esc(v.value)}</span><span class="sl-netb-dim">${v.n} patient${v.n === 1 ? "" : "s"}</span>`;
            d.addEventListener("click", (e) => { e.stopPropagation(); facets[k] = on ? undefined : v.value; rememberFacets(); paintBar(); applyVisibility(); openFacets(anchor); });
            m.appendChild(d);
          }
          if (k === "cohort") {
            const d = document.createElement("div"); d.className = "dbb-menu-item dbb-menu-new"; d.textContent = "New cohort…";
            d.addEventListener("click", (e) => { e.stopPropagation(); closeMenu(); void newCohort(); });
            m.appendChild(d);
          }
          if (folded) {
            const d = document.createElement("div"); d.className = "dbb-menu-item sl-netb-dim"; d.textContent = `… and ${folded} more (one patient each)`;
            d.addEventListener("click", (e) => { e.stopPropagation(); showAllCollections = true; openFacets(anchor); });
            m.appendChild(d);
          }
        }
        const r = anchor.getBoundingClientRect();
        m.style.left = `${r.left}px`; m.style.top = `${r.bottom + 4}px`;
        m.addEventListener("click", (e) => e.stopPropagation());
        document.body.appendChild(m);
        openMenu = m;
      };
      const paintBar = () => {
        bar.replaceChildren();
        const icon = document.createElement("button");
        icon.className = "dbb-facet dbb-funnel";
        icon.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg> Filters`;
        icon.title = "Show only some of the database: by cohort, collection, modality, scenes, segmentations";
        icon.addEventListener("click", (e) => { e.stopPropagation(); if (openMenu) closeMenu(); else openFacets(icon); });
        bar.appendChild(icon);
        for (const k of Object.keys(facets) as FacetKey[]) {
          if (!facets[k]) continue;
          const chip = document.createElement("span");
          chip.className = "dbb-chip";
          chip.innerHTML = `${esc(chipText(k, facets[k]!))} <span class="dbb-chip-x" title="Remove this filter">×</span>`;
          chip.querySelector(".dbb-chip-x")!.addEventListener("click", () => { facets[k] = undefined; rememberFacets(); paintBar(); applyVisibility(); });
          bar.appendChild(chip);
        }
        if (Object.values(facets).some(Boolean)) {
          const clr = document.createElement("button"); clr.className = "dbb-facet"; clr.textContent = "Clear filters";
          clr.addEventListener("click", () => { facets = {}; rememberFacets(); paintBar(); applyVisibility(); });
          bar.appendChild(clr);
        } else {
          const hint = document.createElement("span"); hint.className = "sl-netb-dim"; hint.textContent = "showing everything"; bar.appendChild(hint);
        }
      };
      // ---- cohorts: the column and its + ----------------------------------------------------
      const cohortCall = async (name: string, add: { level: "patient" | "study"; uid: string }[], remove: { level: "patient" | "study"; uid: string }[]) => {
        const r = await changeCohort(ctx.database, { name, add, remove });
        if ("error" in r) { setBusy(`cohort not saved: ${r.error}`); return false; }
        cohortList = r.cohorts ?? cohortList;
        paintCohorts(); paintBar(); applyVisibility();
        return true;
      };
      const newCohort = async (forRow?: Row) => {
        const name = await shell.prompt({ title: "Name of the new cohort", placeholder: "e.g. Keynote pictures" });
        if (!name?.trim()) return;
        const member = forRow ? [forRow.study ? { level: "study" as const, uid: forRow.study } : { level: "patient" as const, uid: forRow.patient! }] : [];
        if (await cohortCall(name.trim(), member, [])) setBusy(forRow ? `"${name.trim()}" made, with ${forRow.study ? "this study" : "this patient"} in it` : `"${name.trim()}" made — the + on a patient or study row adds to it`);
      };
      const paintCohorts = () => {
        for (const r of rows) {
          const td = r.el.querySelector(".dbb-cohorts") as HTMLElement | null;
          if (!td || r.level > 1 || !r.patient) continue;
          td.replaceChildren();
          const own = cohortList.filter((c) => (r.study ? c.studies.includes(r.study) : c.patients.includes(r.patient!)));
          const inherited = r.study ? cohortList.filter((c) => c.patients.includes(r.patient!) && !own.includes(c)) : [];
          for (const c of own) { const t = document.createElement("span"); t.className = "dbb-tag"; t.textContent = c.name; t.title = `In "${c.name}"`; td.appendChild(t); }
          for (const c of inherited) { const t = document.createElement("span"); t.className = "dbb-tag dbb-tag-dim"; t.textContent = c.name; t.title = `In "${c.name}" through the patient`; td.appendChild(t); }
          const plus = document.createElement("button");
          plus.className = "dbb-plus"; plus.textContent = "+";
          plus.title = cohortList.length ? "Add this to a cohort, or take it out of one" : "Make a cohort with this in it";
          plus.addEventListener("click", (e) => {
            e.stopPropagation();
            const member = r.study ? { level: "study" as const, uid: r.study } : { level: "patient" as const, uid: r.patient! };
            const items: { label: string; note?: string; on?: boolean; act: () => void }[] = cohortList.map((c) => {
              const on = own.includes(c);
              return { label: c.name, note: on ? "in — click to take out" : inherited.includes(c) ? "through the patient" : "click to add", on, act: () => { void cohortCall(c.name, on ? [] : [member], on ? [member] : []); } };
            });
            items.push({ label: "New cohort…", act: () => { void newCohort(r); } });
            menuAt(plus, items);
          });
          td.appendChild(plus);
        }
      };
      paintCohorts();
      paintBar();

      applyVisibility();
      refreshSelection();
      setBusy("select one or more series (double-click loads immediately)");
      box.append(bar, scroll, foot);
      filter.focus();
}