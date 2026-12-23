// OPENING A SAVED SCENE, LOAD / SAVE'S (Albula version 2, step 5 piece 3a; Ron, 2026-11-19, about 16:25: "Keep strict
// rule": Load / Save saves and opens scenes). The opening of a scene's data: the document asked of the
// database module ("read a saved scene"), read in its two parts (load-save/shared/scene-form.ts), its series opened by
// Load / Save's own path (asks.ts openSeries: the working copy from the database module, then the list of scans open), and
// one line saying what was opened, in how long, and what it holds that Albula cannot show yet (Ron, 2026-11-19: "Keep
// them"). How the scene was shown (the layout, each view's scan, plane, place, window and level, the camera) is put back
// after the scans are in (step 5 piece 3b; openOne, ctx.present).
//
// VERSION 1'S WAY (`render/demos/load-panel.ts` at the branch v1, its Scenes box, :3270-3320, and `slicer-app.ts`
// openSceneFrom): this database's scenes newest first, one click opens one, a search above the list once there are more
// than five, the row saying "Opening…" in its date's place and drawn again afterwards, opened or not; an empty list says
// why. Opening over scans the scene does not include asks first, in version 1's words (its scene design, section 5: "Close
// them, then open the scene / Keep them and add the scene / Stop"). A series the scene names that the database does not
// hold is said, one per line with who saved the scene, "Load what is here" or "Stop" (version 1's words).

import { membersOnScreen } from "../shared/scene-members.ts";
import { screenLent } from "../../core/screen-lent.ts";
import type { AppShell } from "../../core/frame/frame.ts";
import { inOpenScene, rememberSegmentation, rememberStates, segmentationNodes } from "./segmentation-nodes.ts";
import { browseDatabase, describeSceneIn, keepSceneWork, type OpenScan, type OpenScans, openSeries, openVolumeFile, readSavedScene, readSceneVersion, readSegmentation, renameSceneIn, saveSceneTo, sceneDraftOf, scratchName, segmentationsOpen, seriesForScene } from "./asks.ts";
import { addScans, emptyScene, type OpenForScene, type ScanForScene, scansToChange, type VolumeForScene, withoutImages } from "../shared/scene-new.ts";
import { lostWith, sayWarnings } from "./other-patient.ts";
import { notShownYet, readScene, SceneRefused, type SceneParts, writeScene } from "../shared/scene-form.ts";
import { type OnScreen, partsWithLook, sceneLook, scansOfImages } from "../shared/scene-look.ts";
import { LAYOUTS } from "../../core/views/layouts.ts";
import { sequencesRunning } from "./sequences-run.ts";
import { openSaveSheet } from "./save-sheet.ts";
import { openSceneFile as openSceneFileOnServer } from "./requests.ts";
import type { Look } from "../../core/views/look.ts";
import { localStamp } from "../../core/local-time.ts";
import { startWork } from "../../core/frame/working.ts";
import { failureWords, saveSegmentations, type SegmentationsSaved, savedWords } from "./save-segmentations.ts";
import { askAboutFileScans, fileScansToSave, isFileScan, putFileScans } from "./file-scans.ts";
import { openSegmentationSaveAs } from "./save-segmentation-as.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** When a scene was saved, as version 1 said it: "today 14:32", else "Nov 3". */
export function sceneWhen(iso?: string, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toDateString() === now.toDateString() ? `today ${d.toTimeString().slice(0, 5)}` : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** When unsaved work was kept, with the time of day on any day (version 1's offer said month, day, hour and minute; critic
 *  2026-11-20, piece 7, finding 11: "Nov 19" alone could not be told from a version of the same day). */
export function workWhen(iso?: string, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const time = d.toTimeString().slice(0, 5);
  return d.toDateString() === now.toDateString() ? `today ${time}` : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

/** The series a scene shows as scans (its images), in the order they first appear; segmentations and the rest wait for
 *  their steps (said by notShownYet). */
export function scanSeriesOf(parts: SceneParts): string[] {
  const out: string[] = [];
  for (const n of Object.values(parts.holds)) {
    const s = n.type === "image" ? (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID : undefined;
    if (typeof s === "string" && !out.includes(s)) out.push(s);
  }
  return out;
}

/** THE FIELDS OF A SCENE'S SEGMENTATION NODE THE CORE HOLDS (step 6 piece 1): how it is shown and its structures. The rest
 *  (its model, color scheme, folded groups, file reference, the node's id) the Segmentations module keeps as it came. */
const HELD_BY_THE_CORE = new Set(["name", "visible", "visible3D", "opacity", "segments"]);
/** The fields of a scene's segment the core holds; the rest (its codes, the model's own name, its file's label) is kept.
 *  `visible2D` and `visible3D` (2026-12-13): the segment shown in the slices, and in 3D, on its own (Slicer's segment
 *  Visible2DFill and Visible3D, Libs/MRML/Core/vtkMRMLSegmentationDisplayNode.h:51-54); a segment that has none (every
 *  scene saved before) is shown in both, as before, its `visible` and the segmentation's own switches deciding. An
 *  added field an older Albula leaves alone: the scene's form is not raised (DECISIONS.md, 2026-12-13, Slicer's way). */
const SEGMENT_HELD = new Set(["labelValue", "name", "color", "visible", "visible2D", "visible3D", "opacity"]);
/** A segment's own switches in the slices and in 3D, as the Segmentations module takes them: said only when false. */
const ownSwitches = (x: Record<string, unknown> | undefined) => ({ ...(x?.visible2D === false ? { visible2D: false } : {}), ...(x?.visible3D === false ? { visible3D: false } : {}) });

/** A SCENE'S SEGMENTATIONS OPENED (step 6 piece 1; STEP-6.md, "Where segmentations live in the code"): each segmentation node
 *  on a scan now open read by the database module onto that scan's grid, then handed to the Segmentations module's list,
 *  with how the scene showed it. Load / Save asks both; neither asks anyone (one level deep, the strict rule: Ron,
 *  2026-11-19). One in a sequence (version 1's member, on its frame) is opened when the Sequences module runs, which
 *  joins the members by name (step 7 piece 6); otherwise it stays as it was.
 *
 *  VERSION 1'S MERGE (render/demos/scene-restore.ts at v1, section 4, :202-240): the structures are the file's; the scene
 *  gives each, by its number, its name, color, visibility and opacity; a number the scene lists that the file does not have
 *  is left out, and a number listed twice is taken the first time; with no 3D switch saved, 3D follows the slices' switch.
 *  What the file says of each structure (its codes, its label) is kept with it, the scene's own fields over it.
 *
 *  OPENED AGAIN (another version, the unsaved work, the same scene again; critic 2026-11-21, piece 1, finding 1): one already
 *  open on the same scan is given the scene's look, as version 1 applied the scene each time, and opened again only when its
 *  structures' names differ; one from a scene of this database on these scans that this version does not list is closed.
 *  Gives back how many were opened and, in words, those that were not. */
export async function openSceneSegmentations(open: OpenScans, database: string, parts: SceneParts): Promise<{ opened: number; shown: number; notOpened: string[]; notes: string[]; notRunning?: true; ids?: string[] }> {
  // A SEGMENTATION IN TIME'S MEMBER FOR THE FRAME SAVED FIRST (step 7 piece 6): it is then the member on screen when the
  // others join, and they take its look (the Sequences module's rule), never a member of another frame standing in for it
  // (the critics of piece 6, round 2, findings 1 and 6). CHOSEN BY THE FRAME, AS VERSION 1 DID (memberAt; load-save/shared/
  // scene-members.ts), not by the browser's proxy, which version 1 left on another frame's member: its own save of the
  // beating heart opened with every coronary hidden (the whole-system review of 2026-11-28, finding 1).
  const proxies = membersOnScreen(Object.values(parts.shown.nodes), parts.holds as Record<string, Record<string, unknown>>);
  const nodes = Object.values(parts.holds).filter((n) => n.type === "segmentation" && (!n.sequence || sequencesRunning()))
    .map((n, k) => ({ n, k })).sort((a, b) => (proxies.has(b.n.id) ? 1 : 0) - (proxies.has(a.n.id) ? 1 : 0) || a.k - b.k).map((x) => x.n);
  const out = { opened: 0, shown: 0, notOpened: [] as string[], notes: [] as string[] };
  const segs = segmentationsOpen();
  // THE SEGMENTATIONS MODULE NOT RUNNING (Ron, 2026-11-21, "B": Load / Save runs without it): said with what to do, true
  // whether it was switched off or is switched on and waits for a restart (critic 2026-11-21, optional asks, finding 2).
  if ("why" in segs) {
    if (nodes.length) out.notOpened.push(`its ${nodes.length === 1 ? "segmentation" : `${nodes.length} segmentations`} (Segmentations is not running; switch it on in Settings › Modules and restart Albula)`);
    return { ...out, notRunning: true };
  }
  // What the person took out before is the last scene's business (step 6 piece 5a): forgotten now, after this opening's own
  // closing of the last scene's scans.
  segs.open.forgetRemoved();
  const scans = open.list().filter((o) => o.database === database)
    .map((o) => ({ scan: o.scan, display: o.display, name: open.nameOf(o.scan), series: o.series, volume: o.volume, volumes: o.volumes, label: o.label }));
  const { byImage } = scansOfImages(parts, scans);
  const onSceneScans = new Set([...byImage.values()].map((x) => x.scan));
  const wanted = new Set<string>();
  const plain = (why: string) => why.replace(/\.$/, "");
  // READ ONE AHEAD (Ron, 2026-11-24: "They just want the data on the screen. FAST!"; measured on the largest CT, 768 x 768
  // x 709: the server reads a segmentation onto the scan's grid in about 1.25 s, whatever it holds; four one after the
  // other 5 s, two at a time 2.7 s): while one is added, the next is read. At most two read at once, so two whole label
  // maps, not four, are held on the way; they are still added in the scene's order.
  type Read = Awaited<ReturnType<typeof readSegmentation>> | { threw: unknown };
  const reads = new Map<Record<string, unknown>, Promise<Read>>();
  // One read for one segmentation on one scan: a scene that lists it twice opens it once and puts the second back (the
  // critic of 2026-11-24, finding 12).
  const started = new Set<string>();
  const readFor = (n: Record<string, unknown> | undefined) => {
    if (!n || reads.has(n)) return;
    const series = (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID;
    const on = byImage.get(String(n.referenceImage ?? ""));
    if (typeof series !== "string" || !on || started.has(`${series}|${on.scan}`)) return;
    if (segs.open.list().some((x) => x.database === database && x.series === series && x.scan === on.scan)) return; // put back, not read
    const vol = open.volumeOf(on.scan);
    if (!vol) return;
    started.add(`${series}|${on.scan}`);
    // The read itself timed (finding 11), and a read started ahead never an error nobody awaits: what it threw is
    // handed to the loop, which says and logs it as before (finding 3).
    const t = performance.now();
    reads.set(n, readSegmentation(database, series, { dims: vol.dims, ijkToRAS: vol.ijkToRAS }).then(
      (r) => { performance.measure?.("albula: a segmentation read", { start: t, end: performance.now() }); return r; },
      (e) => ({ threw: e })));
  };
  for (const [i, n] of nodes.entries()) {
    const name = typeof n.name === "string" && n.name.trim() ? n.name.trim() : "a segmentation";
    try {
      const series = (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID;
      const on = byImage.get(String(n.referenceImage ?? ""));
      if (typeof series !== "string" || !on) { out.notOpened.push(`“${name}” (the scan it was drawn on is not open)`); continue; }
      // Each number once, the first time it is listed (version 1: find).
      const saved: Record<string, unknown>[] = [];
      for (const x of (n.segments as Record<string, unknown>[] | undefined) ?? []) {
        if (typeof x.labelValue === "number" && !saved.some((y) => y.labelValue === x.labelValue)) saved.push(x);
      }
      const rgb = (c: unknown): [number, number, number] | undefined => Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every((v) => typeof v === "number") ? [c[0], c[1], c[2]] : undefined;
      const own = (x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).filter(([k]) => !SEGMENT_HELD.has(k)));
      const keptOfNode = Object.fromEntries(Object.entries(n).filter(([k]) => !HELD_BY_THE_CORE.has(k)));
      const visible = n.visible !== false;
      const there = segs.open.list().find((x) => x.database === database && x.series === series && x.scan === on.scan);
      if (there) {
        // EVERY STRUCTURE PUT BACK as this version has it, or as the file had it where the version says nothing: its name,
        // color (the file's, kept at the opening), visibility (shown) and opacity (1), and what the version keeps of it; the
        // segmentation's name and opacity too (critic 2026-11-22, piece 5a, finding 2: Discard left a renamed name and an
        // opacity the version does not state, and the save then never wrote them).
        const fileRgb = (k: Record<string, unknown>) => rgb(k.fileColor);
        const look = {
          name,
          structures: there.structures.map((st) => {
            const x = saved.find((y) => y.labelValue === st.value);
            const color = rgb(x?.color) ?? fileRgb(st.kept);
            return {
              value: st.value, ...(typeof x?.name === "string" ? { name: x.name } : {}), ...(color ? { color } : {}),
              visible: x ? x.visible !== false : true, visible2D: x?.visible2D !== false, visible3D: x?.visible3D !== false,
              opacity: typeof x?.opacity === "number" ? x.opacity : 1, kept: x ? own(x) : {},
            };
          }),
          visible, ...(typeof n.visible3D === "boolean" ? { visible3D: n.visible3D } : {}), opacity: typeof n.opacity === "number" ? n.opacity : 1, kept: keptOfNode,
        };
        if (segs.open.restyle(there.segmentation, look).ok) { wanted.add(there.segmentation); continue; }
        segs.open.close(there.segmentation);
      }
      const vol = open.volumeOf(on.scan);
      if (!vol) { out.notOpened.push(`“${name}” (the scan it was drawn on is not open)`); continue; }
      readFor(n);
      readFor(nodes[i + 1]);
      const r: Read = await (reads.get(n) ?? readSegmentation(database, series, { dims: vol.dims, ijkToRAS: vol.ijkToRAS }));
      reads.delete(n);
      if ("threw" in r) throw r.threw;
      // The scan it was read on, by name (2026-12-13: a refusal says the scan's voxels it does not lie on).
      if (!r.ok) { const on2 = scans.find((x) => x.scan === on.scan)?.name; out.notOpened.push(`“${name}”${on2 ? ` on “${on2}”` : ""} (${plain(r.why)})`); continue; }
      for (const note of r.notes) out.notes.push(`“${name}”: ${note}.`);
      const structures = r.structures.map((f) => {
        const x = saved.find((y) => y.labelValue === f.value);
        return {
          value: f.value, name: typeof x?.name === "string" ? x.name : f.label, color: rgb(x?.color) ?? rgb(f.color) ?? [0.5, 0.5, 0.5] as [number, number, number],
          visible: x ? x.visible !== false : true, ...ownSwitches(x), opacity: typeof x?.opacity === "number" ? x.opacity : 1,
          kept: { fileCodes: f.codes, fileLabel: f.label, ...(f.networkName ? { networkName: f.networkName } : {}), ...(rgb(f.color) ? { fileColor: rgb(f.color) } : {}), ...(x ? own(x) : {}) },
        };
      });
      const got = segs.open.open({
        scan: on.scan, name, layers: r.layers, structures, visible, ...(typeof n.visible3D === "boolean" ? { visible3D: n.visible3D } : {}),
        opacity: typeof n.opacity === "number" ? n.opacity : 1, database, series, kept: keptOfNode,
      });
      if (got.ok) {
        out.opened++; wanted.add(got.open.segmentation);
      } else out.notOpened.push(`“${name}” (${plain(got.why)})`);
    } catch (e) {
      // One that fails does not stop the others (critic 2026-11-21, piece 1, finding 10).
      console.warn(`Albula: the segmentation “${name}” not opened:`, e);
      out.notOpened.push(`“${name}” (it could not be read; open the scene again)`);
    }
  }
  // One from a scene of this database on these scans that this version does not list goes (version 1 put the whole scene back).
  for (const x of segs.open.list()) {
    if (x.database === database && onSceneScans.has(x.scan) && ("referenceImage" in x.kept || inOpenScene(x.segmentation)) && !wanted.has(x.segmentation)) segs.open.close(x.segmentation);
  }
  // HOW EACH IS SHOWN, REMEMBERED ONCE ALL ARE OPEN (segmentation-nodes.ts): the drawing order is settled only then (critic
  // 2026-11-22, piece 5a, finding 3: remembered one by one, an untouched save wrote a zOrder for every one).
  for (const id of wanted) rememberSegmentation(segs.open, id);
  out.shown = wanted.size;
  return { ...out, ids: [...wanted] };
}

/** The one line said when a scene was opened: what, how long, what it holds that Albula cannot show yet. */
export function openedLine(name: string, seconds: number, notYet: string[]): string {
  const list = (xs: string[]) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
  return `Opened “${name}” in ${seconds.toFixed(1)} s.` +
    (notYet.length ? ` It also holds ${list(notYet)}, which Albula does not show yet; ${notYet.length === 1 && !/^\d/.test(notYet[0]) ? "it stays" : "they stay"} in the scene.` : "");
}

/** A question on a card, answered by one of its buttons, or Stop when it is closed with its × unanswered. `held`, when
 *  given, receives a way to take the card away unanswered (answered as Stop). */
function askCard<T extends string>(shell: AppShell, title: string, body: string, choices: { label: string; value: T; primary?: boolean }[], stop: T, held?: (withdraw: () => void) => void): Promise<T> {
  return new Promise((resolve) => {
    let done = false;
    const answer = (v: T) => { if (!done) { done = true; resolve(v); } };
    const remove = shell.notify({ title, body, actions: choices.map((c) => ({ label: c.label, primary: c.primary, onClick: () => answer(c.value) })), onClose: () => answer(stop) });
    held?.(() => { remove(); answer(stop); });
  });
}

export interface SceneOpenContext {
  shell: AppShell;
  open: OpenScans;
  /** Shows what was opened (Load / Save's own: the first scan in every view), before the scene's look is put back. */
  shown(scans: OpenScan[], each?: boolean): Promise<void>;
  /** Puts back how the scene was shown (the page's, through the core; step 5 piece 3b); what could not be, in words. */
  present?(look: Look): Promise<string[]>;
  /** What is on screen now, for a save (the page's, core/views/look.ts captureLook; step 5 piece 4). */
  capture?(): OnScreen;
  /** The picture a save keeps: the 3D view, or with `slices` the whole layout (the page's views; step 5 piece 4c). */
  picture?(o?: { slices?: boolean }): Promise<Blob | null>;
  /** The build that saves (written into the scene's `source.producer`, as version 1 did). */
  producer?: string;
}

/** THE SCENE OPEN NOW (step 5 piece 4): the one Save saves again, as its next version. Set when a scene opens whole; one at
 *  a time, as version 1's current scene. */
export interface OpenScene {
  database: string; uid: string; v: number; name: string; study: string; parts: SceneParts;
  /** The version on screen when it is not the newest (step 5 piece 6a; version 1's `shown`): a change against the newest,
   *  which Save makes the next version. */
  shown?: number;
  /** What is on screen is a change not saved, whatever it looks like (critic 2026-11-20, piece 6, finding 2): the version it
   *  came from was deleted, or the earlier version on screen became the newest with changes made on it. Version 1's
   *  markSceneChanged; cleared by the next save or opening. */
  changed?: true;
}
let current: OpenScene | undefined;
/** Why the scene open now changed: what is on screen is then what "saved" means, except after a rename (step 5 piece 4b:
 *  a rename keeps a change not saved yet as one). */
export type SceneChange = "opened" | "saved" | "renamed" | "described" | "gone" | "versions";
const currentListeners = new Set<(why: SceneChange) => void>();
/** The scene open now, if one is. */
export function openScene(): OpenScene | undefined { return current; }
/** Told when the scene open now changes (a scene opened, saved, renamed, or none any more), and why. */
export function onOpenScene(fn: (why: SceneChange) => void): () => void { currentListeners.add(fn); return () => currentListeners.delete(fn); }
function setCurrent(s: OpenScene | undefined, why: SceneChange) { current = s; for (const f of [...currentListeners]) f(why); }
/** A DATABASE RENAMED (Manage databases): the open scene in it follows, as its scans and segmentations do, so the next Save
 *  adds its version (the day's bedtime critic, finding 3: it was forgotten, and the next Save made a second scene). The
 *  scene's scans are told first (face.ts), so the scene is still on screen when this is called. */
export function sceneDatabaseRenamed(from: string, to: string): void {
  if (current && current.database === from) setCurrent({ ...current, database: to }, "renamed");
}
/** THE OLDER UNSAVED WORK OF THE SCENE OPEN NOW (Ron, 2026-11-24, 09:05: "Replace it"): a click opens the saved version,
 *  never asking (08:40-08:41); the scene's unsaved work from before stays in the Scenes list (Open, Discard…) until what is
 *  on screen is changed. The database keeps one unsaved state per scene, so the first change kept replaces it; the status
 *  line says so then. */
let olderWork: { database: string; uid: string; at: string } | undefined;
/** No scene is open any more (its scans closed, another opened without one). */
export function forgetOpenScene(): void { if (current) setCurrent(undefined, "gone"); }

/** THE SCENE OPEN NOW GOES WHEN NONE OF ITS SCANS IS OPEN ANY MORE (critic 2026-11-19, piece 4a, finding 2: Save stayed
 *  tied to it and saved empty views, or another case's, under its name). Called once, by Load / Save. */
export function watchOpenScene(open: OpenScans): void {
  open.onChange(() => {
    const s = current;
    if (s && !open.list().some((o) => o.database === s.database && scanSeriesOf(s.parts).includes(o.series))) setCurrent(undefined, "gone");
  });
}

/** One save at a time (finding 4: ⌘S held or pressed twice made the second refused as "saved elsewhere"). */
let saving = false;
/** Is a save under way? */
export function sceneSaving(): boolean { return saving || filesAsking; }

/** SAVE: the scene open now, saved again as its next version, the one before kept (Ron, 11-08: "Save adds a version, never
 *  overwrites"), with what is on screen as how it is shown and what it holds unchanged (Ron, 11-19: "Keep them"). Version
 *  1's Save (its scene control). When the scene was saved again elsewhere since, version 1 asked, and so does this: "Save
 *  as a new scene" (named "<name> — copy", as version 1 named it) or Cancel; nothing is lost either way (finding 3). A
 *  scene made from scratch is saved with piece 4d. Says what was done, in words; true when saved. */
/** `asNew` (version 1's Save as…, step 5 piece 4b): saved as a new scene, named `name` (version 1's "<name> — copy" when none
 *  is given); the one opened stays as it is, and the new one is the scene open from then on. `sheet` (version 1's Save with a
 *  description…, step 5 piece 4c): the save sheet asks the name, the description and the picture first.
 *
 *  THE SAVE SHEET AND THE PICTURE (step 5 piece 4c; version 1's doSave and saveScene, render/demos/scene-control.ts and
 *  slicer-app.ts at v1): Save as… and Save with a note… open the sheet (load-save/page/save-sheet.ts) before the save
 *  begins, and the picture saved is the one the sheet showed; a plain Save keeps the last version's description and takes a
 *  new picture at the press, as last chosen ("Add the slice views"), not after the server answers (version 1's critic
 *  2026-11-08, step 2, finding 8). Save as… starts with the old scene's description to revise (step 5 piece 9; version 1's started empty). The picture is kept with the
 *  version in the database, in the same step. */
export async function saveOpenScene(ctx: SceneOpenContext, o: SaveAsk = {}, given?: SaveExtra, skip: ReadonlySet<string> = new Set()): Promise<boolean> {
  // THE SCREEN LENT (core/screen-lent.ts; Merge's review): what is shown is not the scene; nothing is saved or opened over it.
  { const lent = screenLent(); if (lent) { ctx.shell.setStatus(lent); return false; } }
  if (saving || sheetOpen || filesAsking) return false;
  const extra = given ?? await askToSave(ctx, o);
  if (!extra || saving) return false;
  // The segmentations on a file's scan the person chose to leave out (askToSave's card, part 4d).
  if (extra.skip?.size) skip = new Set([...skip, ...extra.skip]);
  declinedAtLastSave = new Set(skip);
  saving = true;
  for (const f of savingListeners) f();
  try {
    return await inTurn(async () => {
      // THE SEGMENTATIONS NOT SAVED YET, FIRST (step 6 piece 4c-2; Ron, 2026-11-23, "Save all, no question"): each into its
      // scan's database; a write that fails stops here, the scene not saved, so it never names something missing.
      // Not when the scene open changed while it was being named: saveOne refuses that, and nothing is written.
      if (extra.about !== undefined && (current?.uid ?? "") !== extra.about) return await saveOne(ctx, o, extra);
      // "DON'T SAVE IT" (Ron, 2026-11-23: "discard means to me: don't save"): the card of a segmentation that could not be
      // written offers to save the scene without it; it stays on screen, not saved. The same save asked again, its sheet's
      // answers kept, that one skipped.
      const segs = await segmentationsFirst(ctx, undefined, "then the scene", skip, (failed) => void saveOpenScene(ctx, o, extra, new Set([...skip, failed])));
      if (!segs) return false;
      const ok = await saveOne(ctx, o, extra, segs);
      // THE SCENE NOT SAVED AFTER ITS SEGMENTATIONS WERE (a refusal, a Cancel): they stay written, and are said.
      if (!ok && segs.saved.length) ctx.shell.setStatus(`Written: ${savedWords(segs).join(" ")} The scene was not saved.`);
      return ok;
    });
  } finally {
    saving = false;
    for (const f of savingListeners) f();
  }
}

/** THE SEGMENTATIONS NOT SAVED YET, WRITTEN (save-segmentations.ts), with the banner at the top of the 3D view saying what
 *  is being written (version 1's working banner, core/frame/working.ts); `only`: those named (Save to DICOM); `skip`: those
 *  the person chose not to save now. What was done, or nothing when one failed: the card then explains it for the resident
 *  (Ron, 2026-11-23, 17:04), says what was written and what was not tried, and, for a scene's save, offers `withoutIt`
 *  ("Don't save it": the scene saved without that one). */
async function segmentationsFirst(ctx: SceneOpenContext, only?: readonly string[], then = "then the scene", skip: ReadonlySet<string> = new Set(), withoutIt?: (failed: string) => void): Promise<SegmentationsSaved | null> {
  const segs = segmentationsOpen();
  // Those the person chose not to save now ("Don't save it"), said in the save's line.
  const skipped = "why" in segs ? [] : [...skip].flatMap((id) => { const n = segs.open.nameOf(id); return n && segs.open.unsaved().some((x) => x.segmentation === id) ? [`“${n}” (not saved now, as you chose; it stays on screen)`] : []; });
  if ("why" in segs || !segs.open.unsaved().some((x) => (!only || only.includes(x.segmentation)) && !skip.has(x.segmentation))) return { saved: [], leftOut: skipped, notTried: [], notes: [] };
  const work = startWork({ title: "Saving the segmentations", unit: "segmentations" });
  let r: SegmentationsSaved;
  try {
    r = await saveSegmentations(ctx.open, only, (text, done, of) => {
      work.say(`${text}${then ? `, ${then}` : ""}`, "segmentations");
      if (of > 1) work.step(done, of);
    }, skip);
  } finally {
    work.done(true);
  }
  r.leftOut.push(...skipped);
  if (r.failed) {
    const f = r.failed;
    const written = savedWords(r);
    const paras = [
      ...failureWords(f),
      ...(written.length ? [`Saved: ${written.join(" ")}`] : []),
      ...(r.notTried.length ? [`Not tried yet: ${r.notTried.map((x) => `“${x}”`).join(", ")}.`] : []),
      withoutIt ? "The scene was not saved; nothing on screen was lost. Don't save it saves the scene without it: it stays on screen, not saved." : "Nothing on screen was lost.",
    ];
    ctx.shell.notify({
      title: "Not saved",
      body: paras.map((x) => `<p>${esc(x)}</p>`).join(""),
      actions: [
        // THE DISK FULL: saved as a file elsewhere (Ron, 2026-11-23, 17:04, "Save as a file elsewhere"; part 5d).
        ...(f.reason === "disk-full" ? [{ label: "Save as file…", onClick: () => openSegmentationSaveAs(ctx.shell, ctx.open, [f.segmentation]) }] : []),
        ...(withoutIt
          ? [{ label: "Don't save it", onClick: () => withoutIt(f.segmentation) }, { label: "Cancel", primary: true, onClick: () => {} }]
          : [{ label: "OK", primary: true, onClick: () => {} }]),
      ],
      // A question while it offers Don't save it: its × answers Cancel, and ⌘S waits for it.
      ...(withoutIt ? { onClose: () => {} } : {}),
    });
    ctx.shell.setStatus(`“${f.name}” was not saved: ${failureWords(f).slice(1).join(" ")}`);
    return null;
  }
  return r;
}

/** The card and the windows of part 4d are up: another save waits. */
let filesAsking = false;

/** THE FILES' SCANS A SAVE NEEDS IN A DATABASE, FIRST (step 6 piece 4d; file-scans.ts): the card (put them in first; for a
 *  scene's save, the scene without them; Cancel), then each one's window and its writing. The segmentations to leave out
 *  now (those on the scans left out), or nothing when the save stops (a Cancel, a failure: said). */
async function filesFirst(ctx: SceneOpenContext, o: { scene: boolean; only?: readonly string[] }): Promise<Set<string> | null> {
  let files: ReturnType<typeof fileScansToSave>;
  try { files = fileScansToSave(ctx.open, o); } catch { files = []; }
  if (!files.length) return new Set();
  filesAsking = true;
  try {
    // "Without them" only when something else can be saved: a scene open, or a scan in a database (not one only looked at:
    // the 4d critic, finding 15).
    let scratch = "";
    try { scratch = scratchName(); } catch { /* none */ }
    const withoutPossible = o.scene && (!!current || ctx.open.list().some((s) => !isFileScan(s) && s.database && s.database !== scratch && !s.series.startsWith("file-")));
    const a = await askAboutFileScans(ctx.shell, files, { scene: o.scene, withoutPossible });
    if (a === "cancel") { ctx.shell.setStatus("Nothing was saved."); return null; }
    const idsOf = (fs: typeof files) => fs.flatMap((f) => f.segmentations.map((x) => x.id));
    if (a === "without") return new Set(idsOf(files));
    // Those that cannot go in as they are (tilted slices) are left out, as the card said.
    const cannot = files.filter((f) => f.cannot);
    // A WRITE THAT FAILS, for a scene's save: explained, with "Don't save it" (Ron, 2026-11-23, 17:04; the 4d critic,
    // finding 5): the scene saved without that scan, its work left on screen.
    const onFailure = o.scene && withoutPossible
      ? (file: string, words: string[]) => askCard(ctx.shell, "Not saved", [...words, `Don't save it saves the rest without ${file}: it stays on screen, not saved.`].map((x) => `<p>${esc(x)}</p>`).join(""),
        [{ label: "Don't save it", value: "skip" as const }, { label: "Cancel", value: "stop" as const, primary: true }], "stop")
      : undefined;
    const r = await putFileScans(ctx.shell, ctx.open, files.filter((f) => !f.cannot), current?.database, onFailure);
    const put = r.put.map((x) => `${x.file} is in ${x.database}.`);
    if (r.failed) {
      ctx.shell.notify({ title: "Not saved", body: [...r.failed.words, ...(put.length ? [`Saved: ${put.join(" ")}`] : []), "Nothing else was saved; nothing on screen was lost."].map((x) => `<p>${esc(x)}</p>`).join("") });
      ctx.shell.setStatus(r.failed.words.join(" "));
      return null;
    }
    if (r.cancelled || r.why) { ctx.shell.setStatus(`${put.length ? `${put.join(" ")} ` : ""}${r.why ?? ""}${r.why ? " " : ""}Nothing ${put.length ? "else " : ""}was saved.`); return null; }
    ctx.shell.setStatus(put.join(" "));
    putJustNow = put;
    return new Set([...idsOf(cannot), ...r.leftOut]);
  } finally {
    filesAsking = false;
  }
}
/** THE SEGMENTATIONS THE PERSON CHOSE NOT TO SAVE AT THE LAST SAVE (without them, Don't save it): Restart's "Save, then
 *  restart" saves the scene, then the Segmentations module's entry; that entry leaves these out, so one press asks once and
 *  tries a failing write once (the day's bedtime critic, finding 5; core/unsaved-work.ts "one press, one attempt"). Set at
 *  every scene's save. */
let declinedAtLastSave = new Set<string>();
/** The segmentations not saved that the last scene's save left out at the person's word. */
export function declinedAtSave(): ReadonlySet<string> { return declinedAtLastSave; }

/** What the last files-first step put in, for the line when the scene is then not saved (the 4d critic, finding 7c). */
let putJustNow: string[] = [];

/** SAVE TO DICOM (step 6 piece 4c-2; version 1's, from the segmentation's ⋯ and the AI notice): the segmentations named,
 *  each into its scan's database, without the scene (which then has a change: its next save names them). One save at a
 *  time with the scene's. True when every one named was written. */
export async function saveSegmentationsOnly(ctx: SceneOpenContext, ids: readonly string[]): Promise<boolean> {
  if (sheetOpen) { ctx.shell.setStatus("The save sheet is open: finish or cancel it first."); return false; }
  if (saving || filesAsking) { ctx.shell.setStatus("A save is under way; try again when it has finished."); return false; }
  if (opening) { ctx.shell.setStatus("A scene is being opened; save when it has opened."); return false; }
  saving = true;
  for (const f of savingListeners) f();
  try {
    return await inTurn(async () => {
      // Its scan opened from a file: put into a database first (part 4d).
      if (!(await filesFirst(ctx, { scene: false, only: ids }))) return false;
      const r = await segmentationsFirst(ctx, ids, "");
      if (!r) return false;
      const words = savedWords(r);
      if (words.length) ctx.shell.notify({ title: "Saved", body: [...words, ...r.leftOut.map((x) => `Not saved: ${x}.`), ...r.notes].map((x) => `<p>${esc(x)}</p>`).join(""), ttl: 8000 });
      else if (r.leftOut.length) ctx.shell.notify({ title: "Not saved", body: r.leftOut.map((x) => `<p>${esc(x)}.</p>`).join("") });
      ctx.shell.setStatus(words.length ? `Saved: ${words.join(" ")}` : r.leftOut.length ? `Not saved: ${r.leftOut.join("; ")}.` : "Nothing to save.");
      return !r.leftOut.length && words.length > 0;
    });
  } finally {
    saving = false;
    for (const f of savingListeners) f();
  }
}
/** What a save is asked for: Save as… (`asNew`), Save with a note… (`sheet`). */
export interface SaveAsk { asNew?: boolean; name?: string; sheet?: boolean }
/** BEFORE THE SAVE BEGINS: the save sheet for Save as… and Save with a note… (none when the person cancels it), else
 *  the picture taken now, at the press. A button that says "Saving…" says it only after this (seen in the pane, 2026-11-20:
 *  the toolbar's button said "Saving…" while the sheet was still open). */
export async function askToSave(ctx: SceneOpenContext, o: SaveAsk = {}): Promise<SaveExtra | null> {
  // THE SCREEN LENT (core/screen-lent.ts): no sheet asked over Merge's review.
  { const lent = screenLent(); if (lent) { ctx.shell.setStatus(lent); return null; } }
  // A RENAME UNDER WAY FINISHES FIRST (critic 2026-11-20, piece 4c, finding 1: a name typed in the menu, then Save with a
  // description…, opened the sheet with the old name and saved it over the rename).
  if (o.asNew || o.sheet || !current) await lastTurn;
  // NOT WHILE A SCENE OPENS (critic 2026-11-20, piece 4d, finding 1: Load / Save's Save during an opening saved into the
  // scene that opened, under the new scene's name, or a new scene of half of it).
  if (opening) { ctx.shell.setStatus("A scene is being opened; save when it has opened."); return null; }
  if (saving || sheetOpen || filesAsking) return null;
  // A FILE'S SCAN, PUT INTO A DATABASE FIRST (step 6 piece 4d; version 1's card): before the sheet, as a new scene's database
  // is the database of the scans on screen; every door asks here first.
  putJustNow = [];
  const fileSkip = await filesFirst(ctx, { scene: true });
  if (!fileSkip) return null;
  const withSkip = <T extends SaveExtra | null>(x: T): T => x && fileSkip.size ? { ...x, skip: fileSkip } : x;
  const s = current;
  // A NEW SCENE (step 5 piece 4d): version 1 asked its name in the sheet on a scene's first save; where it goes is the
  // database of the scans on screen, and scans of two databases are refused in version 1's words.
  const home = s ? undefined : newSceneHome(ctx.open);
  if (home && "why" in home) { ctx.shell.notify({ title: "Not saved as a scene", body: esc(home.why), ttl: 10000 }); return null; }
  if (s && !(o.asNew || o.sheet)) return withSkip({ about: s.uid, picture: (ctx.picture?.({ slices: lastSlices }) ?? Promise.resolve(null)).catch(() => null) });
  if (saving || sheetOpen) return null;
  sheetOpen = true;
  let a: Awaited<ReturnType<typeof openSaveSheet>>;
  try {
    a = await openSaveSheet({
      dbName: s ? s.database : home!.database,
      name: o.name ?? (!s ? home!.name : o.asNew ? `${s.name} — copy` : s.name),
      // A NEW SCENE ASKS ITS DESCRIPTION, Save as… starting with the old scene's to revise; Save with a note… asks this
      // version's note (step 5 piece 9; Ron, 2026-11-20: "A. Provide the option to revise the old description as the new one").
      field: !s || o.asNew ? "scene" : "note",
      description: !s ? "" : o.asNew ? (s.parts.sceneDescription ?? "") : (s.parts.description ?? ""),
      slices: lastSlices,
      picture: (slices) => ctx.picture?.({ slices }) ?? Promise.resolve(null),
      root: ctx.shell.root,
    });
  } finally {
    sheetOpen = false;
  }
  if (!a) {
    // The scan put in stays put; said (the 4d critic, finding 7c).
    if (putJustNow.length) ctx.shell.setStatus(`${putJustNow.join(" ")} The scene was not saved.`);
    return null;
  }
  lastSlices = a.slices;
  // A NAME CHANGED IN THE SHEET for the scene open is a rename, in place, every version taking it (version 2's rename rule,
  // scenes.ts renameScene; version 1 put it into the new version only: critic 2026-11-20, piece 4c, finding 1). Save as…'s
  // name is the new scene's.
  if (s && !o.asNew && a.name !== s.name && !(await renameOpenScene(ctx.shell, a.name))) return null;
  // A new scene's version 1 has no note (the mockup's notes); its text is the scene's description.
  return withSkip(!s || o.asNew
    ? { about: s?.uid ?? "", name: a.name, description: "", sceneDescription: a.description, picture: Promise.resolve(a.picture) }
    : { about: s.uid, description: a.description, picture: Promise.resolve(a.picture) });
}

/** WHERE A NEW SCENE GOES, and the name proposed (step 5 piece 4d; version 1's saveScene and proposedSceneName): the
 *  database of the scans on screen; the first scan's name. Scans of two databases are refused in version 1's words; scans
 *  only looked at (not in a database) are said, as a scene names scans in a database. */
export function newSceneHome(open: OpenScans): { database: string; name: string } | { why: string } {
  const all = open.list();
  if (!all.length) return { why: "Nothing is open to save as a scene. Open scans from a database first." };
  const scratch = scratchName();
  const inDb = all.filter((x) => x.database && x.database !== scratch);
  const dbs = [...new Set(inDb.map((x) => x.database))];
  // In words true for what is open (critic 2026-11-20, piece 4d, finding 5): "Also add to" adds DICOM, not a volume file.
  // Scans from a scene's file opened to look at (critic 2026-11-20, piece 8c, finding 5): the way to a scene that can be saved.
  if (!dbs.length && all.every((x) => fromSceneFile.has(x.series))) return { why: "These scans came from a scene's file opened to look at, and are in no database. To save the scene, choose the database that holds its scans at the top of Load / Save and open the file again: the scene then opens there, and can be saved." };
  if (!dbs.length) return { why: "These scans were only looked at, not added to a database, and a scene lists scans in a database. DICOM scans can be added with Files… and “Also add to”, then saved as a scene." };
  if (dbs.length > 1) return { why: "The scans on screen come from two databases. A scene lists the scans of one database. Close the scene and open one patient at a time, or copy the scans into one database first (Load / Save › Manage databases › Transfer between databases…)." };
  // Version 1 proposed the series' short name (critic 2026-11-20, piece 4d, finding 11): the series' own name here.
  return { database: dbs[0], name: inDb[0].seriesName || open.nameOf(inDb[0].scan) || "Scene" };
}
/** What the sheet answered, or the picture taken at the press. */
export interface SaveExtra {
  /** The scene asked about (its identifier; "" for a new scene): a save whose scene open changed meanwhile is refused. */
  about?: string;
  /** `description`: this version's note; `sceneDescription`: a new scene's description (step 5 piece 9). */
  name?: string; description?: string; sceneDescription?: string; picture: Promise<Blob | null>;
  /** Part 4d: the segmentations on a file's scan left out at the card ("Save the scene without it"). */
  skip?: ReadonlySet<string>;
}
/** "Add the slice views", as last chosen in the sheet (version 1 kept it for the window's life). */
let lastSlices = false;
/** The sheet is open: a second Save waits for it (⌘S is not heard while a sheet is up; a menu's click is). */
let sheetOpen = false;
/** A picture as base64, for the database module's address (a small JPEG). */
async function base64Of(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const savingListeners = new Set<() => void>();
/** SAVES AND RENAMES TAKE TURNS (critic 2026-11-19, piece 4b, finding 1: a name typed and Save clicked started the rename
 *  and a save at once, and the save wrote the old name over the newest version). Each reads the scene open now when its
 *  turn comes. */
let lastTurn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const p = lastTurn.then(work, work);
  lastTurn = p.catch(() => {});
  return p;
}
/** The Segmentations module's panel, when it runs (Load / Save is handed its id): shown when a scene with segmentations
 *  opens. */
let segPanel: string | undefined;
export function segmentationsPanel(id: string | undefined): void { segPanel = id; }
/** Load / Save's own panel id (face.ts LOAD_SAVE; written here to keep this file free of face.ts). */
const LOAD_SAVE_PANEL = "add-data";

/** Told when a save starts and ends (the scene control's button says "Saving…"), and when an opening does. */
export function onSaving(fn: () => void): () => void { savingListeners.add(fn); return () => savingListeners.delete(fn); }

/** THE DOCUMENT A SAVE WRITES of the scene `s` with what is on screen (step 5 pieces 4 to 4d): the scans it adds and takes out,
 *  how it is shown, its description (`given`, else the last version's). Shared by Save and the unsaved work (piece 7), so a
 *  continuous state is what a save would have written at that moment (version 1 wrote both with one writeScene). `fresh`: a
 *  scene not saved yet, from what is on screen. */
async function documentOnScreen(ctx: SceneOpenContext, s: OpenScene, screen: OnScreen, given: string | undefined, fresh = false, sceneDescription?: string):
  Promise<{ document: Record<string, unknown>; study: string; missed: string[]; removed: number; shownNow: ReturnType<typeof segmentationNodes>["states"] } | { why: string; title?: string }> {
  const { open } = ctx;
  const database = s.database;
  const scans: OpenForScene[] = open.list().filter((o) => o.database === database)
    .map((o) => ({ scan: o.scan, display: o.display, name: open.nameOf(o.scan), series: o.series, volume: o.volume, volumes: o.volumes, label: o.label, patient: o.patient }));
  // WHAT THE SAVE CHANGES OF THE SCANS (shared with the colored button, scene-new.ts scansToChange): the open scans of the
  // scene's database and patient it does not hold are added, each named by its instances; another patient's are left out
  // and said; a scan taken out of the scene is taken out of it (version 1 saved what was loaded, one patient's).
  // ITS SEGMENTATIONS AS SHOWN NOW (step 6 piece 5a, segmentation-nodes.ts): what changed written, those the person took
  // out left out, before the scans: a scan whose segmentation went is no longer kept for it.
  const segs = segmentationsOpen();
  const segNodes = segmentationNodes(s.parts, database, scans, "why" in segs ? undefined : segs.open);
  const sParts: SceneParts = { ...s.parts, holds: segNodes.holds };
  const { byImage, notOpen } = scansOfImages(sParts, scans);
  const change = scansToChange(sParts, scans, new Set(byImage.values() as Iterable<OpenForScene>), notOpen);
  const adds: ScanForScene[] = [];
  const notNamed = new Set<string>();
  const asked = new Map<string, Awaited<ReturnType<typeof seriesForScene>>>();
  for (const x of change.add) {
    const d = asked.get(x.series) ?? await seriesForScene(database, x.series);
    asked.set(x.series, d);
    const v = d.ok ? (d.volumes as VolumeForScene[]).find((y) => y.volume === x.volume) : undefined;
    if (!v) { notNamed.add(x.series); continue; }
    adds.push({ series: x.series, volume: x.volume, volumes: x.volumes, label: x.label, from: v });
  }
  const kept = withoutImages(sParts, change.drop);
  const before = adds.length ? await addScans(kept, adds) : kept;
  // A SERIES COUNTS ONCE, however many volumes it has (critic 2026-11-20, piece 4d, finding 9).
  const series = (xs: OpenForScene[]) => new Set(xs.map((x) => x.series)).size;
  const scansWord = (n: number) => n === 1 ? "a scan" : `${n} scans`;
  if (fresh && !Object.values(before.holds).some((n) => n.type === "image")) {
    return { title: "Not saved as a scene", why: `The scans on screen could not be listed in the scene: open them again from ${database}, then save.` };
  }
  const study = s.study || String((before.study as Record<string, unknown> | undefined)?.studyInstanceUID ?? "");
  // ONCE MORE WITH THE SCANS ADDED (step 6 piece 5b): a segmentation on a scan this save adds (a new scene, "Keep them and
  // add the scene") gets its node now that its image is in the scene; what the first pass wrote is written again alike.
  const segNodes2 = segmentationNodes(before, database, scans, "why" in segs ? undefined : segs.open);
  for (const [k, v] of segNodes2.states) segNodes.states.set(k, v);
  const { parts, missed } = partsWithLook({ ...before, holds: segNodes2.holds }, screen, scans, segNodes2.keys);
  missed.push(...segNodes2.missed);
  if (notNamed.size) missed.push(`${scansWord(notNamed.size)} that could not be listed (open ${notNamed.size === 1 ? "it" : "them"} again from ${database}, then save)`);
  if (change.otherPatient.length) missed.push(`${scansWord(series(change.otherPatient))} of another patient (a scene is one patient's)`);
  const elsewhere = open.list().filter((x) => x.database !== database);
  if (elsewhere.length) missed.push(`${scansWord(new Set(elsewhere.map((x) => x.series)).size)} not in ${database} (a scene lists the scans of one database)`);
  const removed = change.drop.length;
  const producer = ctx.producer ?? "Albula";
  // The description: the sheet's when it was asked, else the last version's (Save as… without the sheet: the conflict's
  // "Save as a new scene" below keeps it, the work being the same work).
  const description = given !== undefined ? given : parts.description;
  try {
    // The scene's description: a new scene's from the sheet, else the scene's own (the database keeps the stored one for a
    // scene saved before: scenes.ts saveScene).
    const described = sceneDescription !== undefined ? sceneDescription : parts.sceneDescription;
    const document = writeScene({ ...parts, description: description || undefined, sceneDescription: described || undefined, v: s.v + 1, source: { ...(parts.source ?? {}), producer, producedAt: localStamp(), origin: "local" } });
    return { document, study, missed, removed, shownNow: segNodes.states };
  } catch (e) {
    if (e instanceof SceneRefused && e.problems.length) console.warn(`[scene ${s.uid || "new"}] not saved:`, e.problems);
    return { why: (e as Error).message };
  }
}

async function saveOne(ctx: SceneOpenContext, o: SaveAsk, extra: SaveExtra, segs: SegmentationsSaved = { saved: [], leftOut: [], notTried: [], notes: [] }): Promise<boolean> {
  const { shell, open } = ctx;
  if (!ctx.capture) { shell.setStatus("This window cannot read what is on screen yet; nothing was saved."); return false; }
  const screen = ctx.capture();
  // THE SCENE OPEN NOW IS THE ONE ASKED ABOUT (critic 2026-11-20, piece 4d, finding 1).
  if (extra.about !== undefined && (current?.uid ?? "") !== extra.about) {
    shell.notify({ title: "Not saved", body: "The scene open changed while you were naming it. Nothing was saved; save again.", ttl: 8000 });
    return false;
  }
  // NO SCENE OPEN: a new one, from what is on screen (step 5 piece 4d), in the database of the scans.
  let s = current;
  const fresh = !s;
  if (!s) {
    const home = newSceneHome(open);
    if ("why" in home) { shell.notify({ title: "Not saved as a scene", body: esc(home.why), ttl: 10000 }); return false; }
    const nm = extra.name ?? home.name;
    s = { database: home.database, uid: "", v: 0, name: nm, study: "", parts: emptyScene(nm, screen) };
  }
  const database = s.database;
  const built = await documentOnScreen(ctx, s, screen, extra.description, fresh, o.asNew || fresh ? extra.sceneDescription : undefined);
  if ("why" in built) { shell.notify({ title: built.title ?? `“${s.name}” was not saved`, body: esc(built.why) }); return false; }
  const { document, study, missed, removed, shownNow } = built;
  const producer = ctx.producer ?? "Albula";
  let name = extra.name ?? (o.asNew ? (o.name?.trim() || `${s.name} — copy`) : s.name);
  // THE PICTURE WAITS AT MOST TWO SECONDS (critic 2026-11-20, piece 4c, finding 6: it is drawn at the next frame, which a
  // hidden window does not draw, and the save waited): after that the scene is saved without it, and the line says so.
  let late = false;
  const pic = await Promise.race([
    extra.picture.catch(() => null),
    new Promise<null>((r) => setTimeout(() => { late = true; r(null); }, 2000)),
  ]);
  const picture = pic ? await base64Of(pic).catch(() => undefined) : undefined;
  let r = o.asNew || fresh
    ? await saveSceneTo(database, { name, study, document: { ...document, name }, producer, picture })
    : await saveSceneTo(database, { uid: s.uid, fromV: s.v, name, study, document: { ...document, name }, producer, picture });
  if (!o.asNew && !fresh && !r.ok && /changed elsewhere/.test(r.why)) {
    // VERSION 1'S TWO WAYS OUT (render/demos/slicer-app.ts:1873-1883 at the branch v1; the review of 2026-11-28, finding
    // 2.5): a new scene, or this one's newest version, the other's save kept as the version before (a save adds a version;
    // nothing is overwritten).
    const a = await askCard(shell, `“${s.name}” was changed elsewhere`, `${esc(r.why)}<br><br>Your work can be kept as a new scene, or as this scene's newest version; what was saved elsewhere stays as the version before it.`,
      [{ label: "Save as a new scene", value: "new", primary: true }, { label: "Save it as the newest version", value: "newest" }, { label: "Cancel", value: "cancel" }], "cancel");
    if (a === "cancel") { shell.setStatus(`“${s.name}” was not saved.`); return false; }
    const now = a === "newest" ? await readSavedScene(database, s.uid) : undefined;
    if (now?.ok) {
      r = await saveSceneTo(database, { uid: s.uid, fromV: now.v, name, study, document: { ...document, name }, producer, picture });
    } else {
      name = `${name} — copy`;
      r = await saveSceneTo(database, { name, study, document: { ...document, name }, producer, picture });
    }
  }
  if (!r.ok) { shell.notify({ title: `“${name}” was not saved`, body: esc(r.why) }); return false; }
  const uid = r.uid;
  setCurrent({ database, uid, v: r.v, name, study, parts: readScene({ ...document, uid, v: r.v, name }) }, "saved");
  // What the document was written from is what the scene holds now (segmentation-nodes.ts; critic 2026-11-22, piece 5a,
  // finding 4: remembered after the server answered, a change made meanwhile was taken as saved).
  rememberStates(shownNow);
  const line = savedWords(segs).join(" ") + (segs.saved.length ? " " : "") +
    (r.v === 1 ? `Saved as a new scene, “${name}”.` : `Saved “${name}” as version ${r.v}; version ${r.v - 1} is kept.`) +
    (removed ? ` ${removed === 1 ? "A scan" : `${removed} scans`} taken out of the scene ${removed === 1 ? "is" : "are"} not in this version.` : "") +
    (missed.length || segs.leftOut.length ? ` Not saved: ${[...segs.leftOut, ...missed].join(", ")}.` : "") + (segs.notes.length ? ` ${segs.notes.join(" ")}` : "") +
    (r.pictureLeftOut ? ` Its picture was not kept: ${r.pictureLeftOut}.` : !pic ? (late ? " Saved without a picture: the views were not drawn in time (is the window hidden?)." : " Saved without a picture.") : "");
  shell.setStatus(line);
  shell.notify({ title: `Scene saved — “${name}”`, body: esc(line), ttl: 6000 });
  // ITS COPY IN DICOM NOT WRITTEN (step 5 piece 8a; version 1's title and first sentence): the save stands. What to do, in
  // plain words; the server's own reason goes to the log, not to the resident (critic 2026-11-20, piece 8a, finding 7).
  if (r.copyLeft) {
    console.warn(`scene ${uid}: its copy in DICOM was not written: ${r.copyLeft}`);
    shell.notify({ title: "The scene is saved; its copy in DICOM is not", body: "The scene opens from Albula's scene list as before. Its DICOM copy, for other programs and for the archive, could not be written, so they still see the version before. Saving again tries once more." });
  }
  return true;
}

/** A VERSION OF THE SCENE OPEN NOW WAS DELETED (step 5 piece 6a; version 1's versionAction). Only the scene of that database
 *  (critic 2026-11-20, piece 6, finding 5: a copy in another database keeps the identifier). The next save follows the
 *  newest left only when the newest the scene knew was the one deleted, so a save made elsewhere meanwhile is still asked
 *  about (finding 8). When the version on screen is gone, or the earlier version on screen is now the newest, what is on
 *  screen stays a change not saved, as version 1 marked it (findings 2 and 11). */
export function versionDeleted(database: string, uid: string, deleted: number, newest: number): void {
  const s = current;
  if (!s || s.database !== database || s.uid !== uid) return;
  setCurrent(afterVersionDeleted(s, deleted, newest), "versions");
}
/** The open scene after one of its versions was deleted (versionDeleted's rule, apart for its test). */
export function afterVersionDeleted<S extends Pick<OpenScene, "v" | "shown" | "changed">>(s: S, deleted: number, newest: number): S {
  const v = deleted === s.v ? newest : s.v;
  const onScreen = s.shown ?? s.v;
  const leftEarlier = s.shown !== undefined && onScreen !== deleted && s.shown !== v;
  const changed = s.changed || onScreen === deleted || (s.shown !== undefined && !leftEarlier);
  const { shown: _was, changed: _c, ...rest } = s;
  return { ...rest, v, ...(leftEarlier ? { shown: s.shown } : {}), ...(changed ? { changed: true as const } : {}) } as S;
}

/** A scene renamed or deleted elsewhere (the database window, step 5 piece 6b): the scene open now follows, if it is that
 *  one, of that database (finding 5) (a rename keeps a change not saved yet as one; a deleted scene is no scene, so the
 *  next save is a new one). Either way the lists of saved scenes are told (finding 9: they showed a scene deleted or
 *  renamed in the database window until something else redrew them). */
export function sceneRenamedHere(database: string, uid: string, name: string): void {
  if (current?.database === database && current.uid === uid) setCurrent({ ...current, name, parts: { ...current.parts, name } }, "renamed");
  else tellListChanged();
}
/** A scene's description changed in the database window (step 5 piece 9): the scene open now follows, if it is that one, so
 *  what it shows and Save as…'s starting text are the new one; the lists are told. */
export function sceneDescribedHere(database: string, uid: string, description: string): void {
  if (current?.database === database && current.uid === uid) {
    const { sceneDescription: _old, ...parts } = current.parts;
    setCurrent({ ...current, parts: description ? { ...parts, sceneDescription: description } : parts }, "described");
  }
  tellListChanged();
}
/** The open scene's description changed, IN ITS TURN among saves and renames (the same critic, finding 2): a description typed
 *  and Save pressed at once are both kept, in that order. */
export function describeSceneInTurn(database: string, uid: string, description: string): ReturnType<typeof describeSceneIn> {
  return inTurn(async () => {
    const r = await describeSceneIn(database, uid, description);
    if (r.ok) sceneDescribedHere(database, uid, r.description);
    return r;
  });
}
export function sceneDeletedHere(database: string, uid: string): void {
  if (current?.database === database && current.uid === uid) setCurrent(undefined, "gone");
  tellListChanged();
}
const listListeners = new Set<() => void>();
function tellListChanged() { for (const f of [...listListeners]) f(); }
/** Told when a saved scene that is not the open one was renamed or deleted here (the lists of saved scenes redraw). */
export function onSavedScenesChanged(fn: () => void): () => void { listListeners.add(fn); return () => listListeners.delete(fn); }

/** BEFORE A SCENE OPENS OVER CHANGES NOT SAVED (critic 2026-11-20, piece 6, finding 1: opening a version, or a row, replaced
 *  what was on screen without a word): the scene control keeps them as the open scene's unsaved work (piece 7), and asks
 *  when they could not be kept. It answers because it knows what "changed" means. */
let askBeforeOpening: ((opening: string) => Promise<boolean>) | undefined;
export function setAskBeforeOpening(fn: (opening: string) => Promise<boolean>): void { askBeforeOpening = fn; }

/** RENAMES THE SCENE OPEN NOW, in place (version 1's renameCurrentScene: no new version, every version takes the name; step
 *  5 piece 4b). A change not saved yet stays one. Says what was done; true when renamed. */
export function renameOpenScene(shell: AppShell, name: string): Promise<boolean> {
  return inTurn(() => renameOne(shell, name));
}
async function renameOne(shell: AppShell, name: string): Promise<boolean> {
  const s = current;
  const nm = name.trim();
  if (!s || !nm || nm === s.name) return false;
  const r = await renameSceneIn(s.database, s.uid, nm);
  if (!r.ok) { shell.notify({ title: "The scene was not renamed", body: esc(r.why) }); return false; }
  if (current?.database === s.database && current.uid === s.uid) setCurrent({ ...current, name: r.name, parts: { ...current.parts, name: r.name } }, "renamed");
  shell.setStatus(`Scene renamed: “${r.name}”`);
  return true;
}

/** A version's document, in the shape the opening reads (the newest's number beside it). */
async function readVersion(database: string, uid: string, v: number) {
  const r = await readSceneVersion(database, uid, v);
  return r.ok ? { ok: true as const, uid: r.uid, name: r.name, v: r.v, newest: r.newest, document: r.document } : r;
}

/** ONE SCENE OPENS AT A TIME (critic 2026-11-19, piece 3a, finding 3: two at once closed each other's scans or none). */
let opening: string | undefined;
/** Said to everything that shows it (Load / Save's page and the scene controls), as a save's start and end are: a page drawn
 *  while a scene opened kept its buttons off after it had (critic 2026-12-22, the Load / Save page, finding 1). */
function setOpening(name: string | undefined): void { opening = name; for (const f of [...savingListeners]) f(); }

/** Opens a saved scene of `database`: its document, its series, one line and a card. Says why not, in words, when it
 *  cannot. Version 1's order and words (load-panel.ts at v1, its scene opening, about :3040-3170): what is missing named
 *  and "Load what is here" or Stop; nothing there, nothing done; what is open and not in the scene named and asked; a
 *  series that fails, "the scene is not open". */
/** Is a scene opening now? (The box leaves a row as it is while one is.) */
export function sceneOpening(): string | undefined { return opening; }

/** `version`: an earlier version of the scene (step 5 piece 6a, version 1's "Open" in a scene's versions): it opens as a
 *  change against the newest, so Save keeps it as the next version; the newest is never written over. */
/** `draft`: the unsaved work, as it was read when it was offered (version 1 opened that document, not whatever was newest at
 *  the click: critic 2026-11-20, piece 7, finding 1); `true` reads it now. `noAsk`: nothing on screen is to be kept or asked
 *  about first (the scene put back to its last version after its unsaved work was discarded). */
/** A scene's sequences, as notShownYet names them (load-save/shared/scene-form.ts). */
const SEQ_KINDS = /^(a sequence|\d+ sequences) of (volumes|segmentations)$/;

export async function openSavedScene(ctx: SceneOpenContext, database: string, uid: string, name = "The scene", o: { version?: number; draft?: true | { at: string; document: Record<string, unknown> }; noAsk?: boolean } = {}): Promise<boolean> {
  // THE SCREEN LENT (core/screen-lent.ts; Merge's review): what is shown is not the scene; nothing is saved or opened over it.
  { const lent = screenLent(); if (lent) { ctx.shell.setStatus(lent); return false; } }
  const { shell } = ctx;
  // NOT WHILE A SAVE PUTS A FILE'S SCAN IN (the 4d critic, finding 7a): the save reads the scene open after it.
  if (saving || filesAsking) { shell.setStatus("A save is under way; open the scene when it has finished."); return false; }
  if (opening) { shell.setStatus(`“${opening}” is still opening; one scene opens at a time.`); return false; }
  if (!o.noAsk && askBeforeOpening && !(await askBeforeOpening(name))) return false;
  if (opening) { shell.setStatus(`“${opening}” is still opening; one scene opens at a time.`); return false; }
  setOpening(name);
  try {
    return await openOne(ctx, database, uid, o);
  } finally {
    setOpening(undefined);
  }
}

async function openOne(ctx: SceneOpenContext, database: string, uid: string, o: { version?: number; draft?: true | { at: string; document: Record<string, unknown> } }): Promise<boolean> {
  const { shell, open } = ctx;
  const version = o.version;
  // THE UNSAVED WORK (step 5 piece 7; version 1's "Continue where I left off"): the draft's document, under the scene's name
  // and newest version, opened as a change against it.
  let draftAt: string | undefined;
  const r = o.draft ? await readDraft(database, uid, o.draft === true ? undefined : o.draft) : version === undefined ? await readSavedScene(database, uid) : await readVersion(database, uid, version);
  if (!r.ok) { shell.notify({ title: "The scene was not opened", body: esc(r.why) }); return false; }
  if (o.draft && "at" in r && typeof r.at === "string") draftAt = r.at;
  setOpening(r.name);
  let parts: SceneParts;
  try {
    parts = readScene(r.document);
  } catch (e) {
    if (e instanceof SceneRefused && e.problems.length) console.warn(`[scene ${uid}] not opened:`, e.problems);
    shell.notify({ title: `“${r.name}” was not opened`, body: esc((e as Error).message) });
    return false;
  }
  const name = draftAt ? r.name : parts.name || r.name;
  if (draftAt) parts = { ...parts, name };
  const series = scanSeriesOf(parts);
  // What the database holds of it (each series' patient and name, as the database window opens them).
  let held: Map<string, Awaited<ReturnType<typeof browseDatabase>>["series"][number]>;
  try {
    held = new Map((await browseDatabase(database)).series.map((s) => [s.uid, s]));
  } catch (e) {
    shell.notify({ title: `“${name}” was not opened`, body: `${esc(database)} could not be read: ${esc((e as Error).message)}` });
    return false;
  }
  const here = series.filter((s) => held.has(s));
  const missing = series.length - here.length;
  if (!here.length) {
    shell.notify({ title: `“${name}” was not opened`, body: `None of its scans is in ${esc(database)}. Nothing was changed.` });
    return false;
  }
  if (missing) {
    const producer = typeof parts.source?.producer === "string" ? parts.source.producer : "";
    const go = await askCard(shell, `${missing === 1 ? "One thing" : `${missing} things`} in this scene ${missing === 1 ? "is" : "are"} not in ${database}`,
      Array(missing).fill("a volume").join("<br>") + (producer ? `<br><br>Saved by ${esc(producer)}.` : ""),
      [{ label: "Load what is here", value: "go", primary: true }, { label: "Stop", value: "stop" }], "stop");
    if (go === "stop") return false;
  }
  if (!(await askAboutOthers(ctx, (s) => s.database === database && here.includes(s.series)))) return false;
  // THE OPENING ITSELF, timed from here: the person's time on the questions above is not the opening's (finding 5).
  const t0 = performance.now();
  const opened: OpenScan[] = [];
  const failures: string[] = [];
  const notices: string[] = [];
  for (const s of here) {
    const row = held.get(s)!;
    const already = open.list().filter((x) => x.database === database && x.series === s);
    if (already.length) { opened.push(...already); continue; }
    const label = row.description || row.modality || "a scan";
    const o = await openSeries(open, database, s, (row.patient_id || row.patient_name || "").trim(), {
      description: row.description, modality: row.modality, number: row.number, patientId: row.patient_id, patientName: row.patient_name, date: row.study_date,
    });
    if (!o.ok) { failures.push(`${label}: ${o.why}`); continue; }
    opened.push(...o.scans);
    sayWarnings(shell, o.warnings);
    if (o.notice) notices.push(`${label}: ${o.notice}`);
  }
  if (opened.length) await ctx.shown(opened);
  performance.measure?.("albula: a scene opened", { start: t0, end: performance.now() });
  if (failures.length) {
    // A LOAD WITH FAILURES IS NOT "OPENED" (version 1: "… could not be loaded — the scene is not open").
    shell.notify({ title: `${failures.length} of ${here.length} could not be loaded — the scene is not open`, body: failures.slice(0, 3).map(esc).join("<br>") });
    shell.setStatus(`“${name}”: ${failures.length} of ${here.length} could not be loaded; the scene is not open.`);
    return false;
  }
  // HOW IT WAS SHOWN, PUT BACK, for a scene that opened whole (piece 3b; critic 2026-11-19, piece 3b, finding 4: a scene
  // said "not open" had had its look put back; version 1's order: the layout, the views and their composites, the displays, the
  // camera last), on the scans now open.
  let missed: string[] = [];
  if (opened.length && ctx.present) {
    const scans = open.list().map((s) => ({ scan: s.scan, display: s.display, name: open.nameOf(s.scan), series: s.series, volume: s.volume, volumes: s.volumes, label: s.label }));
    const look = sceneLook(parts, scans.filter((s) => open.list().some((o) => o.scan === s.scan && o.database === database)), new Set(Object.keys(LAYOUTS).map(Number)));
    missed = [...look.missed, ...await ctx.present(look)];
  }
  // ITS SEGMENTATIONS (step 6 piece 1), after the look is put back, so the scans are on screen while they are read (critic
  // 2026-11-21, piece 1, finding 5): read and held, drawn in the slices and in 3D; those that could not be are said.
  const tSeg = performance.now();
  const segs = await openSceneSegmentations(open, database, parts);
  segs.notOpened.push(...sequencesOff(parts, !!segs.notRunning));
  performance.measure?.("albula: a scene's segmentations read", { start: tSeg, end: performance.now(), detail: { opened: segs.opened } });
  // Said in the status line too (critic 2026-11-21, optional asks, finding 1); the card below is where it stays.
  const notOpened = segs.notOpened.length ? ` Not opened: ${segs.notOpened.join("; ")}.` : "";
  notices.push(...segs.notes);
  // Its segmentations are shown in the slice views (step 6 piece 2), or said not opened: never "not shown yet".
  // A sequence of volumes and its segmentations are shown by the Sequences module when it runs (step 7 piece 6).
  const notYet = notYetShown(parts);
  // An earlier version: the newest stays the scene's number, the one on screen is said (version 1's `shown`).
  const newest = "newest" in r && typeof r.newest === "number" ? r.newest : r.v;
  const line = openedLine(name, (performance.now() - t0) / 1000, notYet) + notOpened + (missed.length ? ` Not put back: ${[...new Set(missed)].join(", ")}.` : "") +
    (draftAt ? ` This is its unsaved work from ${workWhen(draftAt)}; Save keeps it as version ${newest + 1}.`
      : newest !== r.v ? ` This is version ${r.v}; the newest is version ${newest}, and Save keeps what is on screen as the next version.` : "");
  shell.setStatus(line);
  // NO BOX AT AN OPENING THAT WENT WELL (Ron, 2026-11-24, 08:40: "Load it as is was saved. Apply default colors is an
  // option and should go to the segmentations module with an undo ability"): the scene opens in the colors it was saved
  // with, and Use Albula's colors is the Segmentations module's. WHAT DID NOT OPEN IS SAID ON A CARD THAT STAYS (the
  // critic of 2026-11-24, finding 2: in the status line alone, the 3D view's own line wrote over it two seconds later).
  const failed = [...(segs.notOpened.length ? [`Not opened: ${segs.notOpened.join("; ")}.`] : []), ...(missed.length ? [`Not put back: ${[...new Set(missed)].join(", ")}.`] : []), ...notices];
  if (failed.length) shell.notify({ title: `“${name}” opened, but not all of it`, body: failed.map(esc).join("<br>"), actions: [{ label: "OK", primary: true, onClick: () => {} }] });
  // SEGMENTATIONS, WHEN THE SCENE HAS ANY (version 1, load-panel.ts at v1, :3177-3182; Ron, 2026-09-23: "I would prefer to
  // have segmentations up at that point"): from Load / Save, where version 1's scenes opened; a person working in another
  // module (the Scenes list's Continue or Discard) stays there (finding 6).
  if (segPanel && (segs.opened || segs.shown) && (shell.activePanel() === null || shell.activePanel() === LOAD_SAVE_PANEL)) void shell.showPanel(segPanel);
  const study = typeof parts.study?.studyInstanceUID === "string" ? parts.study.studyInstanceUID : parts.studies[0] ?? "";
  setCurrent({ database, uid, v: newest, name, study, parts, ...(draftAt ? { changed: true as const } : newest !== r.v ? { shown: r.v } : {}) }, "opened");
  // NO QUESTION ABOUT UNSAVED WORK AFTER THE OPENING (Ron, 2026-11-24, 08:40: "Why do you ask after loading. Makes no
  // sense for me. Just load what is there and be done with it"; 08:41, "The saved version"): the saved version opens; its
  // unsaved work stays in the Scenes list (Open, Discard…) until what is on screen is changed, which replaces it (09:05,
  // "Replace it"; keepOpenSceneWork says so). Version 1 asked here with a card.
  olderWork = undefined;
  if (!draftAt && version === undefined) {
    void sceneDraftOf(database, uid).then((d) => { if (d && current?.database === database && current.uid === uid) olderWork = { database, uid, at: d.at }; }, () => {});
  }
  // THE WORK OPENED IS THE UNSAVED WORK AGAIN (finding 1): a state kept meanwhile (the newest version scrolled while the offer
  // was up) does not stand in for it.
  if (draftAt) void keepSceneWork(database, uid, r.document, localStamp()).then((k) => { if (k.ok && "at" in k) tellListChanged(); });
  return true;
}

/** SCANS OPEN THAT THE SCENE DOES NOT INCLUDE (`inScene` says which are in it): named, then asked (version 1's askAboutOpen
 *  and its three answers). False: Stop. */
async function askAboutOthers(ctx: SceneOpenContext, inScene: (s: OpenScan) => boolean): Promise<boolean> {
  const { shell, open } = ctx;
  const others = open.list().filter((s) => !inScene(s));
  if (!others.length) return true;
  const bySeries = new Map<string, OpenScan[]>();
  for (const s of others) bySeries.set(`${s.database}\u0000${s.series}`, [...(bySeries.get(`${s.database}\u0000${s.series}`) ?? []), s]);
  const items = [...bySeries.values()];
  const named = (l: OpenScan[]) => esc(open.nameOf(l[0].scan)) + (l.length > 1 ? ` (${l.length} volumes)` : "");
  const a = await askCard(shell, `${items.length === 1 ? "One thing is" : `${items.length} things are`} open that this scene does not include`,
    `<b>${items.slice(0, 4).map(named).join("</b><br><b>")}</b>` + (items.length > 4 ? `<br>… and ${items.length - 4} more` : "") + lostWith(others.map((s) => s.scan)),
    [{ label: "Close them, then open the scene", value: "close", primary: true }, { label: "Keep them and add the scene", value: "keep" }, { label: "Stop", value: "stop" }], "stop");
  if (a === "stop") return false;
  // What is open when the answer comes, not when the question was asked (rerun R1: a series opened meanwhile stayed).
  if (a === "close") open.closeAll(open.list().filter((s) => !inScene(s)).map((s) => s.scan));
  return true;
}

/** The scans opened from a scene's file to look at (their copies' identifiers), so Save says the way to a scene that can be
 *  saved (newSceneHome). */
const fromSceneFile = new Set<string>();

/** The unsaved work, read as an opening reads a version: the scene's name and newest version, the draft's document (`given`:
 *  the one offered). */
async function readDraft(database: string, uid: string, given?: { at: string; document: Record<string, unknown> }) {
  const cur = await readSavedScene(database, uid);
  if (!cur.ok) return cur;
  const d = given ?? await sceneDraftOf(database, uid);
  if (!d) return { ok: false as const, why: `“${cur.name}” has no unsaved work any more; open the scene itself.` };
  return { ok: true as const, uid, name: cur.name, v: cur.v, newest: cur.v, at: d.at, document: d.document };
}

/** KEEPS WHAT IS ON SCREEN AS THE OPEN SCENE'S UNSAVED WORK (step 5 piece 7; version 1's sendWork): the document a save would
 *  write, kept by the database as a continuous state. Nothing for a scene never saved (it has no place yet), nor while a
 *  scene opens or saves. A scene the database no longer holds is forgotten (version 1: "deleted elsewhere: the next save is a
 *  new scene"). True only when what is on screen will be offered or is saved: kept now, the same as the unsaved work there
 *  is, or the same as the newest version; not when the database took it for older than the newest version (critic
 *  2026-11-20, piece 7, finding 3). The lists are told only when a state was kept now (finding 6). */
export async function keepOpenSceneWork(ctx: SceneOpenContext): Promise<boolean> {
  const s = current;
  if (!s || opening || saving || !ctx.capture) return false;
  const capturedAt = localStamp();
  const b = await documentOnScreen(ctx, s, ctx.capture(), undefined);
  if ("why" in b) { console.warn(`[scene ${s.uid}] work not kept: ${b.why}`); return false; }
  if (current !== s) return false;
  const r = await keepSceneWork(s.database, s.uid, b.document, capturedAt);
  if (!r.ok && r.gone && current === s) setCurrent(undefined, "gone");
  if (r.ok && "at" in r) {
    tellListChanged();
    // The older unsaved work is replaced now: said (Ron, 2026-11-24, "Replace it").
    const o = olderWork;
    if (o && o.database === s.database && o.uid === s.uid) {
      olderWork = undefined;
      ctx.shell.setStatus(`The unsaved work of ${workWhen(o.at)} on “${s.name}” was replaced by what is on screen now.`);
    }
  }
  return r.ok && !("skipped" in r && r.skipped === "stale");
}

/** A SCENE'S FILE, CHOSEN OR DROPPED (step 5 piece 8c; STEP-5-PIECE-8BC.md, Ron, 2026-11-20, decision 4: "A"): the server
 *  opens it into the current database when that holds every series the scene names, and the scene opens there as any saved
 *  scene; otherwise its scans come from the file as copies in the scratch place, are opened, and the scene's look is put
 *  back on them, to look at only: no scene is open afterwards, so Save says, as for any scan only looked at, that it is in
 *  no database. `current`: the database at the top of Load / Save. */
export async function openSceneFromFile(ctx: SceneOpenContext, token: string, fileName: string, current: string | undefined): Promise<boolean> {
  // THE SCREEN LENT (core/screen-lent.ts; Merge's review): what is shown is not the scene; nothing is saved or opened over it.
  { const lent = screenLent(); if (lent) { ctx.shell.setStatus(lent); return false; } }
  const { shell } = ctx;
  // NOT WHILE A SAVE PUTS A FILE'S SCAN IN (the 4d critic, finding 7a): the save reads the scene open after it.
  if (saving || filesAsking) { shell.setStatus("A save is under way; open the scene when it has finished."); return false; }
  // FIRST WHAT IS ON SCREEN (critic 2026-11-20, piece 8c, finding 12): the scene open now, its changes kept or not, asked
  // before anything is added to a database; then one opening at a time.
  if (opening) { shell.setStatus(`“${opening}” is still opening; one scene opens at a time.`); return false; }
  if (askBeforeOpening && !(await askBeforeOpening(fileName))) return false;
  if (opening) { shell.setStatus(`“${opening}” is still opening; one scene opens at a time.`); return false; }
  setOpening(fileName);
  let r: Awaited<ReturnType<typeof openSceneFileOnServer>>;
  try {
    shell.setStatus(`opening ${fileName}…`);
    r = await openSceneFileOnServer({ token, database: current, producer: ctx.producer ?? "Albula" }).catch((e) => ({ ok: false as const, why: (e as Error).message }));
  } finally {
    setOpening(undefined);
  }
  if (!r.ok) { shell.notify({ title: `${fileName} was not opened`, body: esc(r.why) }); shell.setStatus(""); return false; }
  if (r.kind === "database") {
    if (r.copyLeft) console.warn(`scene ${r.uid}: its copy in DICOM was not written: ${r.copyLeft}`);
    const segs = r.segmentations ? ` ${r.segmentations === 1 ? "Its segmentation was" : `Its ${r.segmentations} segmentations were`} added to the database from the file.` : "";
    shell.notify({ title: r.added ? `Added to ${current ?? ""} — “${r.name}”` : `In ${current ?? ""} already — “${r.name}”`,
      body: r.added ? `The scene came from its file; its scans were in this database already, so it is now a scene of it.${segs}`
        : r.version ? `This database has this very scene, as its version ${r.version}; that version opens from there.` : "This database has this very scene; it opens from there.", ttl: 8000 });
    return await openSavedScene(ctx, current!, r.uid, r.name, { noAsk: true, ...(r.version ? { version: r.version } : {}) });
  }
  setOpening(r.name);
  try {
    return await lookAtSceneFile(ctx, r);
  } finally {
    setOpening(undefined);
  }
}

/** THE SEQUENCES MODULE NOT RUNNING: its sequences named with the module and what to do, in the line and on the card that
 *  stays, as a segmentation is when Segmentations does not run (the whole-system review of 2026-11-28, finding 4: they were
 *  said "not shown yet", and nothing named the module). In a resident's words, not Slicer's "sequence": the volumes ARE open
 *  (one shown), they do not play; the segmentations in time are not opened. With Segmentations off too (`segsOff`), both
 *  modules are named, so one restart is enough (the night fixes' critic, 2026-11-29, findings 4 and 5). Shared by a saved
 *  scene's opening and a scene's file opened to look at. */
function sequencesOff(parts: SceneParts, segsOff: boolean): string[] {
  const seqsOff = sequencesRunning() ? [] : notShownYet(parts).filter((x) => SEQ_KINDS.test(x));
  if (!seqsOff.length) return [];
  const modules = segsOff ? "Sequences and Segmentations are not running; switch them on" : "Sequences is not running; switch it on";
  const what = seqsOff.map((x) => x.replace(/^a sequence of volumes$/, "the playing of its series in time")
    .replace(/^(\d+) sequences of volumes$/, "the playing of its $1 series in time")
    .replace(/^a sequence of segmentations$/, "its segmentation in time").replace(/^(\d+) sequences of segmentations$/, "its $1 segmentations in time"));
  return [`${what.join(" and ")} (${modules} in Settings › Modules and restart Albula)`];
}

/** What a scene's opening still says Albula does not show: not its segmentations (opened, or said not opened) nor its
 *  sequences (the Sequences module's, or said with it). */
const notYetShown = (parts: SceneParts) => notShownYet(parts).filter((x) => !/^(a segmentation|\d+ segmentations)$/.test(x) && !SEQ_KINDS.test(x));

/** A scene's file opened to look at: its scans from the file, the look put back; no scene open afterwards. */
async function lookAtSceneFile(ctx: SceneOpenContext, r: { name: string; database: string; document: Record<string, unknown>; scans: { id: string; name: string; volumes: number }[] }): Promise<boolean> {
  const { shell, open } = ctx;
  const t0 = performance.now();
  // TO LOOK AT: the scans from the file, the look put back.
  let parts: SceneParts;
  try {
    parts = readScene(r.document);
  } catch (e) {
    shell.notify({ title: `“${r.name}” was not opened`, body: esc((e as Error).message) });
    return false;
  }
  // What else is open, asked as for any scene (finding 1); the scene open now is no longer open (finding 1): what is on
  // screen will not be it.
  const ids = new Set(r.scans.map((s) => s.id));
  if (!(await askAboutOthers(ctx, (s) => s.database === r.database && ids.has(s.series)))) return false;
  forgetOpenScene();
  const opened: OpenScan[] = [];
  const failures: string[] = [];
  for (const s of r.scans) {
    const already = open.list().filter((x) => x.database === r.database && x.series === s.id);
    if (already.length) { opened.push(...already); continue; }
    const o = await openVolumeFile(open, r.database, s.id, s.name);
    if (o.ok) { opened.push(...o.scans); fromSceneFile.add(s.id); sayWarnings(shell, o.warnings); }
    else failures.push(o.why);
  }
  if (failures.length) {
    shell.notify({ title: `“${r.name}” could not be shown`, body: failures.slice(0, 3).map(esc).join("<br>") });
    if (!opened.length) return false;
  }
  if (opened.length) await ctx.shown(opened);
  let missed: string[] = [];
  if (opened.length && ctx.present) {
    const scans = open.list().filter((s) => s.database === r.database && ids.has(s.series))
      .map((s) => ({ scan: s.scan, display: s.display, name: open.nameOf(s.scan), series: s.series, volume: s.volume, volumes: s.volumes, label: s.label }));
    const look = sceneLook(parts, scans, new Set(Object.keys(LAYOUTS).map(Number)));
    missed = [...look.missed, ...await ctx.present(look)];
  }
  // ITS SEGMENTATIONS (TRACKING-LIST 44): taken out of the file into the scratch place by the server
  // (database/server/scene-file-open.ts, takeSegmentationsToLook), opened as for a saved scene, after the look is put back.
  const segs = opened.length ? await openSceneSegmentations(open, r.database, parts) : { opened: 0, shown: 0, notOpened: [] as string[], notes: [] as string[] };
  segs.notOpened.push(...sequencesOff(parts, !!("notRunning" in segs && segs.notRunning)));
  const notOpened = segs.notOpened.length ? ` Not opened: ${segs.notOpened.join("; ")}.` : "";
  const line = openedLine(r.name, (performance.now() - t0) / 1000, notYetShown(parts)) + notOpened + (missed.length ? ` Not put back: ${[...new Set(missed)].join(", ")}.` : "") +
    " Opened from its file to look at: it is in no database, so it cannot be saved.";
  shell.setStatus(line);
  // What did not open stays on the card until OK, as at a saved scene's opening; else it confirms and leaves.
  const stays = segs.notOpened.length > 0 || segs.notes.length > 0;
  shell.notify({ title: `Scene opened from its file — “${r.name}”`, body: [esc(line), ...segs.notes.map(esc)].join("<br>"),
    ...(stays ? { actions: [{ label: "OK", primary: true, onClick: () => {} }] } : { ttl: 10000 }) });
  if (segPanel && (segs.opened || segs.shown) && (shell.activePanel() === null || shell.activePanel() === LOAD_SAVE_PANEL)) void shell.showPanel(segPanel);
  return true;
}
