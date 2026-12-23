// FILES… ON THE SERVER'S SIDE (Albula version 2, step 3a, 2026-11-13): what Load / Save's Files… and a drop on the views
// bring in. Runs in Deno (the app's server), never in the page; the page sends no path, only tokens for what the person
// chose in the Mac's own window or dropped (version 1's rule, desktop/choose-folder.ts: these requests cannot be made to
// read a folder nobody chose).
//
// What is chosen is taken in by what it is (version 1's rules, load-panel.ts openChosenFiles / openChosenFolder):
//   - a database folder (a version 2 record file, or Slicer's catalog) is taken in whole (Ron, 2026-11-13: "confirmed,
//     take in Slicer databases whole") into the databases folder (the database module's bringDatabase), only after the
//     person answered the question version 1's package window asked: move it or copy it, its size against the free
//     space, or Cancel (`look` says what was chosen first; `takeDatabase` does it);
//   - NRRD and NIfTI files are only looked at: each gets a working copy in the scratch place (decided A, 2026-11-13);
//   - everything else is read as DICOM (DICOM files often have no extension), grouped into series by the database module:
//     with "Also add to" ticked, copied into that database; unticked, named where they are in the scratch place's record
//     (nothing of a disc only looked at is copied; critic 2026-11-13, finding 10). Either way each series opens from its
//     working copy, and the copies are begun at once, in the background, while the person picks (Ron: "Can this be done
//     beforehand?"). The series whose images were all already there are listed too.
// THE SCRATCH PLACE (the scans only looked at) is the database module's (decided 2026-11-13: "made by the database
// module and dropped when Albula quits"; database/server/scratch.ts); Load / Save asks it for the place and to keep a dropped
// file there.

import { PROGRAMS } from "../../programs.ts";
import type { Ask } from "./asks.ts";
import type { Catalog } from "../../catalog.ts";

type ImportResult = Awaited<ReturnType<Catalog["add scans to a database"]["run"]>>;

// ── what the person chose, by token ─────────────────────────────────────────────────────────────────────────────────

export interface Chosen { token: string; path: string; name: string; folder: boolean }
const chosen = new Map<string, Chosen>();
/** A path the person chose, kept by token. Called by the open panel (`chooseOnMac`), and by the server test in the panel's
 *  place (the panel needs a person). */
export const remember = async (path: string): Promise<Chosen> => {
  for (const c of chosen.values()) if (c.path === path) return c;
  const folder = (await Deno.stat(path).catch(() => null))?.isDirectory ?? false;
  const c = { token: crypto.randomUUID(), path, name: path.split("/").pop() || path, folder };
  chosen.set(c.token, c);
  return c;
};

// FILES OR FOLDERS IN ONE PANEL (Ron, 2026-11-07: "can we have one button for both?"): macOS's own open panel, reached
// through JavaScript for Automation (version 1's desktop/choose-folder.ts, unchanged). The process must be a regular app
// first: as a background process the panel closed at the first click on a file.
// NOT ON EVERY DESKTOP (tried 2026-11-14 at Ron's "yes, a and b", and taken out): the panel is drawn by a program of
// the system's own (com.apple.appkit.xpc.openAndSavePanelService, started with each panel, inside the sandbox or not),
// so window settings made here reach only this program's stand-in and not what the person sees; with them, the panel
// still vanished on another desktop. What keeps a lost panel from blocking: Choose… clicked again closes it and shows
// a new one where the person is (chooseOnMac, below; files.ts).
const PANEL = `ObjC.import("AppKit");
function run(argv) {
  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyRegular);
  app.activateIgnoringOtherApps(true);
  // AN EDIT MENU, SO ⌘V PASTES (Ron, 2026-11-13 and 11-14: ⌘V in the panel's Go to Folder field only beeped). The keys
  // ⌘X ⌘C ⌘V ⌘A reach a text field through the app's Edit menu, and this program had no menu at all. No sandbox
  // refusal was logged at the paste.
  const bar = $.NSMenu.alloc.init, appItem = $.NSMenuItem.alloc.init, editItem = $.NSMenuItem.alloc.init;
  bar.addItem(appItem); bar.addItem(editItem);
  appItem.submenu = $.NSMenu.alloc.init;
  const edit = $.NSMenu.alloc.initWithTitle("Edit");
  for (const [t, a, k] of [["Cut", "cut:", "x"], ["Copy", "copy:", "c"], ["Paste", "paste:", "v"], ["Select All", "selectAll:", "a"]]) {
    edit.addItem($.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(t, a, k));
  }
  editItem.submenu = edit;
  app.mainMenu = bar;
  const p = $.NSOpenPanel.openPanel;
  p.canChooseFiles = true; p.canChooseDirectories = true; p.allowsMultipleSelection = true;
  p.message = argv[0] || ""; p.prompt = "Open";
  if (p.runModal !== $.NSModalResponseOK) return "";
  const urls = p.URLs, out = [];
  for (let i = 0; i < urls.count; i++) out.push(ObjC.unwrap(urls.objectAtIndex(i).path));
  return out.join("\\n");
}`;

/** The one open panel showing, if any (Ron, 2026-11-14, "yes, a and b"). */
let showing: Deno.ChildProcess | undefined;

/** The Mac's open panel; nothing when the person cancels. ONE PANEL AT A TIME, THE NEWEST: a panel still open when
 *  Choose… is clicked again (from a reloaded page, another window) is closed first, its request answered as cancelled,
 *  and the new one shows where the person is; before, the old one stayed open, out of sight, for good. */
export async function chooseOnMac(prompt: string): Promise<{ token: string; name: string; folder: boolean }[] | undefined> {
  if (showing) {
    const old = showing;
    try { old.kill("SIGTERM"); } catch { /* already gone */ }
    await old.status;
  }
  const panel = new Deno.Command(PROGRAMS.osascript, {
    args: ["-l", "JavaScript", "-e", PANEL, prompt.slice(0, 200)], stdout: "piped", stderr: "piped",
  }).spawn();
  showing = panel;
  const { code, signal, stdout, stderr } = await panel.output().finally(() => { if (showing === panel) showing = undefined; });
  if (signal) return undefined; // closed for a newer one (or by the system): as if cancelled
  if (code !== 0) throw new Error(`the open panel failed: ${new TextDecoder().decode(stderr).trim()}`);
  const paths = new TextDecoder().decode(stdout).split("\n").map((p) => p.trim().replace(/\/+$/, "")).filter(Boolean);
  if (!paths.length) return undefined;
  return (await Promise.all(paths.map(remember))).map(({ token, name, folder }) => ({ token, name, folder }));
}

/** A file the page holds (dropped on the views), kept in the scratch place's uploads; its token. Its name is the file's
 *  own last part, made plain. */
export async function upload(ask: Ask, name: string, body: ReadableStream<Uint8Array>): Promise<{ token: string; name: string }> {
  const path = await ask("keep a dropped file", 1)(name, body);
  dropped.add(path);
  const c = await remember(path);
  return { token: c.token, name: c.name };
}
/** The files kept from drops (they go into a database by a move, not a second copy). */
const dropped = new Set<string>();

/** A series to pick from (DICOM read into a database or the scratch place), or a volume file's copy. */
export interface TakenSeries {
  database: string; uid: string; description: string; modality: string; patientID: string; patientName: string;
  instances: number; studyUID: string;
}
export interface TakenIn {
  series: TakenSeries[];
  volumes: { database: string; uid: string; name: string }[];
  /** The DICOM import's report (what was added, already there, left out), for the words after. */
  imported?: ImportResult;
  /** Where the DICOM went: a database's name, or the scratch place. */
  into?: string;
  /** Scenes' files among the files chosen (Package…'s, step 5 piece 8c): opened by the page, each by its token. */
  sceneFiles: { token: string; name: string }[];
  /** SEGMENTATION FILES (.seg.nrrd, Slicer's) among the files chosen (Ron, 2026-12-12: "Fixing your inability to load data
   *  is high priority"; version 1 opened them): opened by the page onto the open scan they lie on, each by its token. */
  segmentationFiles: { token: string; name: string }[];
  problems: string[];
}

/** The path of a file the person chose, by its token (a scene's file being opened); undefined when it was not chosen. */
export const chosenPath = (token: string): string | undefined => { const c = chosen.get(token); return c && !c.folder ? c.path : undefined; };

/** WHAT WAS CHOSEN, before anything is done (so the person is asked only what applies): how many DICOM files and volume
 *  files, the database folders with their size and the free space where they would go, the packaged scenes. */
export interface Looked {
  dicom: number;
  volumeFiles: number;
  databases: { token: string; name: string; bytes: number; free?: number; listedAs: string | null; from: string; to: string }[];
  packages: string[];
  /** Scenes' files chosen (Package…'s): opened by the page after the rest is taken in. */
  sceneFiles: number;
  /** Segmentation files (.seg.nrrd) chosen: opened by the page onto the scan they lie on, after the scans. */
  segmentationFiles: number;
  problems: string[];
}

const VOLUME_FILE = /\.(nrrd|nhdr|nii|nii\.gz)$/i;
/** Slicer's segmentation file: an NRRD by its ending, told apart before VOLUME_FILE takes it as a scan. */
const SEGMENTATION_FILE = /\.seg\.nrrd$/i;

/** The files under what the tokens name, sorted: DICOM, volume files, database folders, packages. */
async function sort(ask: Ask, tokens: string[], exclude: string[]) {
  const out = { dicom: [] as string[], volumeFiles: [] as string[], segmentationFiles: [] as string[], databases: [] as { c: Chosen; name: string; listedAs: string | null }[], packages: [] as string[], sceneFiles: [] as Chosen[], problems: [] as string[], left: [] as { file: string; reason: string }[] };
  for (const t of tokens) {
    const c = chosen.get(t);
    if (!c) { out.problems.push("A file or folder was not one chosen in this session."); continue; }
    if (c.folder) {
      const what = await ask("say what a folder is", 1)(c.path);
      if (what.kind === "database") { out.databases.push({ c, name: what.name, listedAs: what.listedAs }); continue; }
      if (what.kind === "package") { out.packages.push(c.name); continue; }
      const u = await ask("list the files under a folder", 1)(c.path, exclude);
      out.left.push(...u.left);
      for (const f of u.files) {
        if (SEGMENTATION_FILE.test(f)) { out.segmentationFiles.push(f); continue; }
        if (VOLUME_FILE.test(f)) { out.volumeFiles.push(f); continue; }
        // A SCENE'S FILE INSIDE A CHOSEN FOLDER (critic 2026-11-20, piece 8c, finding 7) is not added as a series: it is left,
        // with the way to open it. Only files over 2 MB are looked at (a scene's file carries its scans; a disc's slices are
        // mostly smaller), each by the start of the file only.
        if (((await Deno.stat(f).catch(() => undefined))?.size ?? 0) > 2e6 && await ask("say whether a file is a scene's file", 1)(f)) {
          out.left.push({ file: f, reason: "a scene's file: open it by itself (choose the file, or drop it), not inside a folder" });
          continue;
        }
        out.dicom.push(f);
      }
    } else if (SEGMENTATION_FILE.test(c.path)) out.segmentationFiles.push(c.path);
    else if (VOLUME_FILE.test(c.path)) out.volumeFiles.push(c.path);
    // A SCENE'S FILE (step 5 piece 8c), chosen or dropped as a file: it is DICOM, so it is told apart here, before it would be
    // added as a series.
    else if (await ask("say whether a file is a scene's file", 1)(c.path)) out.sceneFiles.push(c);
    else out.dicom.push(c.path);
  }
  return out;
}

async function folderBytes(path: string): Promise<number> {
  let n = 0;
  for await (const e of Deno.readDir(path)) {
    if (e.isSymlink) continue;
    if (e.isDirectory) n += await folderBytes(`${path}/${e.name}`);
    else if (e.isFile) n += (await Deno.stat(`${path}/${e.name}`).catch(() => ({ size: 0 }))).size;
  }
  return n;
}

/** Free bytes on the disk that holds `path` (the system's df); nothing if it cannot be told. */
async function freeBytes(path: string): Promise<number | undefined> {
  try {
    const r = await new Deno.Command(PROGRAMS.df, { args: ["-k", path], stdout: "piped", stderr: "null" }).output();
    const cols = new TextDecoder().decode(r.stdout).trim().split("\n").pop()?.trim().split(/\s+/) ?? [];
    const kb = Number(cols[3]);
    return Number.isFinite(kb) ? kb * 1024 : undefined;
  } catch {
    return undefined;
  }
}

/** Says what the tokens name, doing nothing. `databasesFolder`: where a database folder would go. */
export async function look(ask: Ask, tokens: string[], databasesFolder: string, exclude: string[] = []): Promise<Looked> {
  const s = await sort(ask, tokens, exclude);
  const free = s.databases.length ? await freeBytes(databasesFolder) : undefined;
  return {
    dicom: s.dicom.length, volumeFiles: s.volumeFiles.length, packages: s.packages, sceneFiles: s.sceneFiles.length, segmentationFiles: s.segmentationFiles.length, problems: s.problems,
    // Where it is and where it would go, shown in the question (Ron, 2026-11-14: "show both paths").
    databases: await Promise.all(s.databases.map(async (d) => ({ token: d.c.token, name: d.name, bytes: await folderBytes(d.c.path), free, listedAs: d.listedAs, from: d.c.path, to: await ask("say where a database would go", 1)(d.name) }))),
  };
}

/** A database folder taken in whole, moved or copied as the person answered: its name on the list, and whether the
 *  original of a move is still where it was. */
export async function takeDatabase(ask: Ask, token: string, move: boolean, trash?: (path: string) => Promise<void>): Promise<{ name: string; originalStays: boolean }> {
  const c = chosen.get(token);
  if (!c?.folder) throw new Error("That folder was not one chosen in this session.");
  const what = await ask("say what a folder is", 1)(c.path);
  if (what.kind !== "database") throw new Error(`${c.name} is not a database folder.`);
  if (what.listedAs) throw new Error(`${c.name} is already a database: ${what.listedAs}.`);
  const b = await ask("bring a database in whole", 1)(c.path, what.name, move, { trash });
  return { name: b.folder.split("/").pop()!, originalStays: !!b.originalStays };
}

/** Takes in the files the tokens name (database folders and packages are left to `takeDatabase` and the scene module).
 *  `addTo`: the database's name and folder DICOM is copied into; none: the scratch place, the files named in place. */
export async function takeIn(ask: Ask, tokens: string[], addTo?: { name: string; folder: string }, exclude: string[] = []): Promise<TakenIn> {
  const out: TakenIn = { series: [], volumes: [], sceneFiles: [], segmentationFiles: [], problems: [] };
  const scr = await ask("the scratch place", 1)();
  const scratchName = ask("say the scratch place's name", 1)();
  const s = await sort(ask, tokens, exclude);
  out.problems.push(...s.problems);
  out.sceneFiles = s.sceneFiles.map((c) => ({ token: c.token, name: c.name }));
  // Each segmentation file by a token of its own (one inside a chosen folder has none yet), read later onto a scan.
  for (const f of s.segmentationFiles) {
    const c = await remember(f);
    out.segmentationFiles.push({ token: c.token, name: c.name.replace(SEGMENTATION_FILE, "") });
  }
  // Each volume file's copy is begun at once, beside the DICOM import.
  const volumeJobs = s.volumeFiles.map(async (path) => {
    const id = `file-${crypto.randomUUID()}`;
    try {
      const v = await ask("make the working copy of a volume file", 1)(scr, path, id);
      out.volumes.push({ database: scratchName, uid: id, name: v.name });
    } catch (e) {
      out.problems.push(`${path.split("/").pop()}: ${(e as Error).message}`);
    }
  });
  if (s.dicom.length) {
    const target = addTo?.folder ?? scr;
    // Dropped files (kept in the scratch place) going into a database are moved there, not copied a second time.
    const move = !!addTo && s.dicom.every((f) => dropped.has(f));
    // The copies are made after, in the background (copySoon), so the list comes back as soon as the files are read.
    const r = await ask("add scans to a database", 1)(target, s.dicom, { left: s.left, copies: false, move, inPlace: !addTo });
    out.imported = r;
    out.into = addTo?.name ?? scratchName;
    const db = addTo?.name ?? scratchName;
    // The series to pick from: the new ones, then those whose images were all already there.
    for (const x of [...r.series, ...r.alreadySeries]) {
      out.series.push({ database: db, uid: x.uid, description: x.description, modality: x.modality, patientID: x.patientID, patientName: x.patientName, instances: x.instances, studyUID: x.studyUID });
    }
    ask("make working copies soon", 1)(target, out.series.map((x) => x.uid));
  }
  await Promise.all(volumeJobs);
  return out;
}
