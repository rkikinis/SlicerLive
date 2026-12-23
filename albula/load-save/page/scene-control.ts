// THE SCENE CONTROL, LOAD / SAVE'S (Albula version 2, step 5 piece 4b): version 1's one button and menu
// (`render/demos/scene-control.ts` at the branch v1), the same wherever it is put; the toolbar's middle and the Scenes
// module put it through the core's place (core/scene-control-place.ts), which Load / Save fills (Ron, 2026-11-19, about
// 16:25: "Keep strict rule"). Load / Save's own page shows the scene its own way since 2026-12-22 (scene-pick.ts), by the same code.
//
// VERSION 1'S DESIGN, kept: "just scene with the triangle there and everything else in the pop up" (Ron, 2026-09-25); the
// button is the colored one while there is something to save, never an orange marker (Ron, 2026-09-25); the menu: the
// scene's name, a click renames it in place; whether it is saved and which version; Save (⌘S), Save with a note…,
// Save as… (a new scene, this one stays); this database's scenes, newest first, a search, one click opens one; All
// scenes… and Another database…; Close scene (⌘W), asking first when there are changes not saved.
//
// "CHANGED SINCE THE LAST SAVE" (version 1's dirty flag): what a save would write of how the scene is shown, compared with
// what it was when the scene was opened or saved, after a moment for it to settle (version 1's 2.5 s after opening, 0.8 s
// after saving: its views are still being put back). Version 1 compared on every change of its scene; version 2's views
// keep part of what a save writes outside the core (the layout, the scans shown), so the comparison is made once a second
// while a scene is open and the window is shown. It reads only, and writes nothing to the session's record.
//
// All scenes… shows the Scenes module (2026-12-22). Saving what is on
// screen as a new scene, when no scene is open, is version 1's Save: the sheet asks its name (step 5 piece 4d). Save as… and Save with a note… (version 1's Save with a description…, step 5 piece 9) open version 1's save
// sheet (name, the scene's description or the version's note, picture; step 5 piece 4c, save-sheet.ts).
//
// UNDERNEATH, THE WORK IS KEPT (step 5 piece 7; version 1's continuous saving, Ron, 2026-11-08: "continous sving until the
// user saves a view"; "keep as draft"): while the open scene has changes not saved, what is on screen is kept as its unsaved
// work at most once a minute (version 1's pace: looked at every 15 s, sent when a minute has passed), and at once before
// another scene opens and before Close scene asks. It is in the Scenes list, on the scene's row (Open, Discard…); a click on
// the scene opens its saved version, and the first change kept then replaces the older unsaved work, said in the status
// line (Ron, 2026-11-24: "Why do you ask after loading"; "The saved version"; "Replace it").
//
// Only the person's own changes are kept: an earlier version or the unsaved work on screen counts as changed against the
// newest (the colored button), but is not kept again (critic 2026-11-20, piece 7, finding 1).
//
// DEVIATIONS, with their reasons: closing the window or the tab while the scene has changes not saved asks first (the
// browser's own question): the work is kept at most once a minute, so the last minute would go without a word. Opening
// another saved scene or version over the person's changes asks ("Open anyway" or Cancel; critic 2026-11-20, piece 6, finding
// 1) only when they could not be kept first (the database did not answer, or took them for older than the newest version);
// version 1 opened without asking and kept up to the last minute. A scene never saved has no place for unsaved work; opening
// over it is guarded by the opening's own question about scans open that the scene does not include.

import { screenLent } from "../../core/screen-lent.ts";
import type { AppShell } from "../../core/frame/frame.ts";
import { runAction } from "../../core/frame/frame.ts";
import type { SceneControlOptions } from "../../core/scene-control-place.ts";
import { addUnsavedWork, unsavedWork } from "../../core/unsaved-work.ts";
import { browseDatabase, type BrowseScene, databases, type OpenScans, sceneDraftOf, segmentationsOpen } from "./asks.ts";
import { savable } from "./save-segmentations.ts";
import { declinedAtSave } from "./scene-open.ts";
import { watchPageEnd } from "./page-ended.ts";
import { askToSave, newSceneHome, onOpenScene, onSaving, openSavedScene, openScene, renameOpenScene, type SaveAsk, type SceneOpenContext, sceneOpening, sceneSaving, sceneWhen, saveOpenScene, saveSegmentationsOnly, setAskBeforeOpening, keepOpenSceneWork, workWhen } from "./scene-open.ts";
import { segmentationNodes } from "./segmentation-nodes.ts";
import { scansOfImages, signatureOf } from "../shared/scene-look.ts";
import { type OpenForScene, scansToChange } from "../shared/scene-new.ts";
import { newestFirst } from "../../core/local-time.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
/** A key as this computer writes it: ⌘S on a Mac, Ctrl+S elsewhere (version 1's keyLabel). */
export const keyLabel = (k: string) => IS_MAC ? `⌘${k}` : `Ctrl+${k}`;

// ── "changed since the last save" ──

let ctx: SceneOpenContext | undefined;
let dirty = false;
/** Changed BY THE PERSON since the scene opened or was saved (the screen differs from what it settled to), apart from an
 *  earlier version or the unsaved work being on screen, which count as changes against the newest without anything to keep
 *  (critic 2026-11-20, piece 7, finding 1: an earlier version looked at was kept over the work just kept). Only this is kept
 *  as unsaved work. */
let touched = false;
let baseline: string | null = null;
/** When the unsaved work was last kept (performance.now()). */
let workKept = 0;
let settleUntil = 0;
const repaints = new Set<() => void>();
const repaintAll = () => { for (const r of [...repaints]) r(); };

/** How the open scene is shown now, as compared (signatureOf). */
export function shownSignature(c: Pick<SceneOpenContext, "open" | "capture">): string {
  const s = openScene();
  if (!s || !c.capture) return "";
  const scans: OpenForScene[] = c.open.list().filter((o) => o.database === s.database)
    .map((o) => ({ scan: o.scan, display: o.display, name: c.open.nameOf(o.scan), series: o.series, volume: o.volume, volumes: o.volumes, label: o.label, patient: o.patient }));
  // WHAT A SAVE WOULD CHANGE OF THE SCANS is part of it (critic 2026-11-20, piece 4d, finding 4: a scan opened beside the
  // scene and shown left the button plain, though Save would add it): the same rule the save follows (scene-new.ts).
  const { byImage, notOpen } = scansOfImages(s.parts, scans);
  const ch = scansToChange(s.parts, scans, new Set(byImage.values() as Iterable<OpenForScene>), notOpen);
  // ITS SEGMENTATIONS AS A SAVE WOULD WRITE THEM (step 6 piece 5a): a change to one marks the scene changed.
  const segs = segmentationsOpen();
  const written = segmentationNodes(s.parts, s.database, scans, "why" in segs ? undefined : segs.open);
  const segNodes = Object.entries(written.holds).filter(([, n]) => n.type === "segmentation").sort(([a], [b]) => a < b ? -1 : 1);
  // One open that the scene does not hold counts too (critic 2026-11-22, piece 5b, finding 4: a segmentation opened from the
  // database window beside a scene left the button plain); the save says it is not held.
  // Given to the comparison, which counts a segmentation in time by the member for the frame alone (playing is looking).
  return signatureOf(s.parts, c.capture(), scans, segNodes) + JSON.stringify([ch.add.map((x) => `${x.series}#${x.volume}`).sort(), [...ch.drop].sort()]) + JSON.stringify(written.missed);
}

/** SEGMENTATIONS NOT SAVED IN A DATABASE (step 6 piece 4c-2; the mockup's state 1): the Scene button turns yellow for them,
 *  scene or no scene, as Save writes them. How many. */
let segsUnsaved = 0;
/** Those Save can write: not saved, on a scan in a database or on a file's scan Save puts into one first (save-segmentations.ts
 *  savable; part 4d; the 4c-2 critic, finding 6). */
function unsavedSegmentations(): number {
  const segs = segmentationsOpen();
  if ("why" in segs || !ctx) return 0;
  const open = ctx.open;
  return segs.open.unsaved().filter((x) => savable(open, x.segmentation)).length;
}
/** The names of those not saved that Save cannot write (on a scan not in a database). */
function unsavableNames(): string[] {
  const segs = segmentationsOpen();
  if ("why" in segs || !ctx) return [];
  const open = ctx.open;
  return segs.open.unsaved().filter((x) => !savable(open, x.segmentation)).map((x) => segs.open.nameOf(x.segmentation) ?? "a segmentation");
}

function check(): void {
  // THE SCREEN LENT (core/screen-lent.ts; Merge's review): what is shown is not the scene's, so it is neither a change nor
  // what "saved" means; the reading resumes when it is given back.
  if (screenLent()) return;
  const n = unsavedSegmentations();
  if (n !== segsUnsaved) { segsUnsaved = n; repaintAll(); }
  if (!ctx || !openScene()) { baseline = null; touched = false; if (dirty) { dirty = false; repaintAll(); } return; }
  if (sceneOpening() || sceneSaving()) return;
  let sig: string;
  try { sig = shownSignature(ctx); } catch { return; } // the views changing under the read: the next second reads again
  // A scene just opened or saved keeps settling for a moment: what it looks like then is what "saved" means.
  if (baseline === null || performance.now() < settleUntil) { baseline = sig; touched = false; }
  else touched = sig !== baseline;
  // AN EARLIER VERSION ON SCREEN is a change against the newest until it is saved (step 5 piece 6a; version 1's
  // markSceneChanged on opening a version); so is the unsaved work, and a screen whose version was deleted (critic
  // 2026-11-20, piece 6, finding 2: OpenScene.changed).
  const d = openScene()?.shown !== undefined || !!openScene()?.changed || touched;
  if (d !== dirty) { dirty = d; repaintAll(); }
}

/** What is on screen now is what "saved" means (a scene opened or saved). */
export function markSceneClean(settleMs = 2500): void {
  baseline = null;
  touched = false;
  settleUntil = performance.now() + settleMs;
  dirty = false;
  repaintAll();
}

/** What is not saved: changes to the open scene, and how many segmentations Save would write. For Load / Save's page
 *  (scene-pick.ts), which shows the same as the toolbar's button. */
export const sceneUnsaved = () => ({ scene: dirty && !!openScene(), segmentations: segsUnsaved });
/** Told when any of that may have changed, or the scene did. */
export function onSceneState(fn: () => void): () => void { repaints.add(fn); return () => repaints.delete(fn); }

/** Has the open scene changed since it was opened or last saved? */
export const sceneDirty = () => dirty;

// ── the actions, the same from the menu and the keys ──

async function doSave(btn: HTMLButtonElement | null, o: SaveAsk = {}): Promise<void> {
  if (!ctx) return;
  const c = ctx;
  // The sheet is asked before the button says "Saving…" (seen in the pane, 2026-11-20).
  const extra = await askToSave(c, o);
  if (!extra) return;
  const run = async () => { if (!(await saveOpenScene(c, o, extra))) throw new Error("not saved"); };
  if (btn) await runAction(btn, run, { busyLabel: "Saving…", doneLabel: "Saved ✓", failedLabel: "Not saved" }).catch(() => {});
  else await run().catch(() => {});
  repaintAll();
}

/** Save, from a button of Load / Save's page: the same as the menu's and the key's. */
export const saveScene = (btn: HTMLButtonElement, o: SaveAsk = {}): Promise<void> => doSave(btn, o);

async function doOpen(btn: HTMLButtonElement | null, database: string, uid: string, name?: string): Promise<void> {
  if (!ctx) return;
  const c = ctx;
  const run = async () => { if (!(await openSavedScene(c, database, uid, name))) throw new Error("not opened"); };
  if (btn) await runAction(btn, run, { busyLabel: "Opening…", doneLabel: "Opened ✓", failedLabel: "Not opened" }).catch(() => {});
  else await run().catch(() => {});
  repaintAll();
}

/** CLOSE THE SCENE (version 1's closeScene): asks first when the scene has changes not saved; then every scan open is
 *  closed (version 1 unloaded everything), the database unchanged, and no scene is open, so the next save is a new one. */
export async function closeTheScene(shell: AppShell, open: OpenScans): Promise<boolean> {
  const lent = screenLent();
  if (lent) { shell.setStatus(lent); return false; }
  if (sceneOpening() || sceneSaving()) { shell.setStatus(sceneSaving() ? "A save is under way; close when it has finished." : "Wait until the scene has finished opening."); return false; }
  const scans = open.list();
  if (!scans.length) { shell.notify({ title: "Nothing is loaded", ttl: 4000 }); return false; }
  check(); // what is on screen this moment, not a second ago
  const s = openScene();
  // ANY WORK NOT SAVED, scene or no scene (step 6 piece 4c-2; the mockup's critic: ⌘W lost an AI result without a word):
  // the core's unsaved work, every module's, in its words.
  const work = unsavedWork();
  if ((s && dirty) || work.length) {
    // THE LAST STATE BEFORE CLOSING (version 1's closeScene, its critic 2026-11-08, step 1, finding 9): kept first, then asked.
    // Only the person's changes; an earlier version or the unsaved work on screen is already where it is.
    const kept = s && ctx && touched ? await keepOpenSceneWork(ctx) : false;
    if (kept) workKept = performance.now();
    // WHAT CLOSING LOSES, said whatever else is kept (the 4c-2 critic, finding 1: the kept work of a scene cannot hold a
    // segmentation not saved; version 1 said "These are not saved and would be lost", slicer-app.ts at v1, :1986-1992).
    const segs = segsUnsaved > 0, cannot = unsavableNames();
    const lost = segs || cannot.length;
    const ok = await shell.confirm({
      title: s ? "Close the scene?" : "Close everything?", ok: "Close anyway", destructive: true, cancel: "Cancel",
      body: `<p>Not saved:</p><ul>${(work.length ? work : [`the changes to the scene “${s!.name}”`]).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` +
        `<p class="sl-hint">Save (${keyLabel("S")}) keeps ${segs ? "the segmentations in their scans' databases and " : ""}${s ? "the scene as its next version" : "what is on screen as a scene"}.` +
        `${cannot.length ? ` ${cannot.length === 1 ? "One segmentation was" : `${cannot.length} segmentations were`} made on a scan that is not in a database, and cannot be saved yet.` : ""}` +
        `${lost ? " Closed anyway, a segmentation not saved is lost." : ""}${kept ? " The scene's other changes are kept as its unsaved work: in Scenes, on its row." : ""}</p>`,
    });
    if (!ok) return false;
  }
  const n = open.list().length;
  open.closeAll(open.list().map((x) => x.scan));
  dirty = false; baseline = null; touched = false;
  repaintAll();
  shell.setStatus(`Scene closed — ${n} thing${n === 1 ? "" : "s"} unloaded; the database is unchanged`);
  return true;
}

// ── the control ──

/** Starts the control's watching, once per window; Load / Save calls it with its context. */
export function initSceneControl(c: SceneOpenContext): void {
  if (ctx) return;
  ctx = c;
  // A change made in the moment after an opening: what was on screen before it is "saved", and the settling ends, so the
  // change marks the scene (critic 2026-11-22, piece 5b-2a, finding 3: the opening card's Use Albula's colors). The card is
  // gone (Ron, 2026-11-24); THE PERSON'S OWN PRESS OR KEY ENDS THE SETTLING now, whatever it is on (the Segmentations
  // panel's Use Albula's colors, an eye, a color; the critic of 2026-11-24, finding 4).
  const endSettling = () => {
    if (!ctx || !openScene() || sceneOpening() || sceneSaving()) return;
    if (baseline === null || performance.now() < settleUntil) { try { baseline = shownSignature(ctx); } catch { /* read again next second */ } }
    settleUntil = 0;
  };
  addEventListener("pointerdown", () => { if (performance.now() < settleUntil) endSettling(); }, true);
  addEventListener("keydown", () => { if (performance.now() < settleUntil) endSettling(); }, true);
  onOpenScene((why) => {
    if (why === "opened") { markSceneClean(2500); workKept = 0; } // the person's first change after an opening is kept at the next 15 s look (version 1 reset its minute for a version or the draft)
    else if (why === "saved") markSceneClean(800);
    else if (why === "gone") { dirty = false; baseline = null; touched = false; }
    repaintAll();
  });
  onSaving(repaintAll);
  // THE PAGE ENDED FROM OUTSIDE, said at the next start with the scene to open again (page-ended.ts).
  void watchPageEnd(c.shell, {
    scene: () => { const x = openScene(); return x ? { database: x.database, uid: x.uid, name: x.name } : undefined; },
    onScene: (fn) => { onOpenScene(fn); },
    work: async (x) => { const d = await sceneDraftOf(x.database, x.uid); return d ? workWhen(d.at) : undefined; },
    open: async (x, withWork) => { if (!(await openSavedScene(c, x.database, x.uid, x.name, withWork ? { draft: true } : {}))) throw new Error("not opened"); },
  });
  // OPENING OVER CHANGES NOT SAVED: the work kept first as the scene's unsaved work (piece 7); asked only when it could not be
  // (critic 2026-11-20, piece 6, finding 1; the deviation in the header).
  setAskBeforeOpening(async (name) => {
    check();
    const s = openScene();
    // Nothing the person changed: an earlier version or the unsaved work on screen is kept where it is; nothing is lost.
    if (!s || !touched || !ctx) return true;
    if (await keepOpenSceneWork(ctx)) {
      workKept = performance.now();
      // A card, not the status line, which the opening writes over at once (finding 9).
      ctx.shell.notify({ title: `The changes to “${s.name}” are kept`, body: "As its unsaved work: in Scenes, on its row.", ttl: 8000 });
      return true;
    }
    return await ctx.shell.confirm({
      title: `Open “${name}”?`, ok: "Open anyway", destructive: true, cancel: "Cancel",
      body: `<p>The scene “${esc(s.name)}” has changes that are not saved.</p><p class="sl-hint">Cancel, then Save, keeps them as its next version.</p>`,
    });
  });
  setInterval(() => { if (document.visibilityState === "visible") check(); }, 1000);
  // THE UNSAVED WORK KEPT AT MOST ONCE A MINUTE while the scene has changes not saved (version 1's setInterval of 15 s and its
  // minute; the database skips a state the same as the last).
  setInterval(() => {
    if (!ctx || !touched || !openScene() || screenLent() || performance.now() - workKept < 60_000) return;
    workKept = performance.now();
    void keepOpenSceneWork(ctx);
  }, 15_000);
  let sceneSavedThisPress = false;
  // THE CHANGES NOT SAVED, SAID TO THE CORE (core/unsaved-work.ts): asked about before a restart, and by the browser's own
  // question before the window or tab goes (the deviation in the header).
  // "Restart now" offers to save the scene first (step 5 piece 4c; DECISIONS 11-10/11), a plain Save, as ⌘S.
  addUnsavedWork(() => {
    check();
    const s = openScene();
    return s && dirty ? [`the changes to the scene “${s.name}”`] : [];
  }, async () => {
    // This press's scene save ran: the Segmentations entry's save that follows may leave out what it declined.
    sceneSavedThisPress = true;
    return ctx ? await saveOpenScene(ctx) : false;
  });
  // THE SEGMENTATIONS NOT SAVED, THEIR WAY OUT (step 6 piece 4c-2): the Segmentations module lists them as unsaved work;
  // Load / Save gives it the Save, which writes them into their scans' databases ("Save, then restart" among others).
  const segs = segmentationsOpen();
  // Those the scene's save just left out at the person's word are not asked again in the same press (the day's bedtime critic,
  // finding 5): with none left, done.
  if (!("why" in segs)) segs.open.saveUnsavedWith(async () => {
    if (!ctx) return false;
    // Only right after this press's scene save (never an earlier Save's answer).
    const declined = sceneSavedThisPress ? declinedAtSave() : new Set<string>();
    sceneSavedThisPress = false;
    const left = segs.open.unsaved().map((x) => x.segmentation).filter((id) => !declined.has(id));
    return left.length ? await saveSegmentationsOnly(ctx, left) : true;
  });
}

/** One scene control: the button, its menu when clicked. `chooseDatabase`: Load / Save's list of databases, shown. */
export function sceneControl(shell: AppShell, opts: SceneControlOptions & { chooseDatabase?: () => void; allScenes?: () => void } = {}): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "sl-scene-ctl";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "sl-tool sl-scene-btn";
  btn.innerHTML = `Scene <span class="sl-caret">▾</span>`;
  btn.setAttribute("aria-haspopup", "menu");
  wrap.appendChild(btn);
  let pop: HTMLElement | null = null;
  let filter = "";
  let rows: BrowseScene[] = [];
  let naming: "rename" | null = null;
  let dbName = "";

  const paintButton = () => {
    if (btn.dataset.slBusy === "1") return; // runAction owns the words while it runs
    if (!btn.querySelector(".sl-caret")) btn.innerHTML = `Scene <span class="sl-caret">▾</span>`; // runAction's words leave plain text
    const cur = openScene();
    btn.classList.toggle("sl-primary", ((dirty && !!cur) || segsUnsaved > 0) && !opts.neverColored);
    const segsWords = segsUnsaved ? ` — ${segsUnsaved === 1 ? "a segmentation" : `${segsUnsaved} segmentations`} not saved yet (Save writes ${segsUnsaved === 1 ? "it" : "them"})` : "";
    btn.title = cur
      ? `Scene: “${cur.name}”${dirty ? " — changed since the last save" : ` — saved (version ${cur.v})`}${segsWords}`
      : ctx?.open.list().length ? `Not saved as a scene yet — open the menu${segsWords}` : "Open a saved scene";
  };
  const close = () => {
    // A NAME BEING TYPED IS KEPT when the menu closes by a click elsewhere (finding 12: whether the box's blur came before
    // it went depended on the browser); Esc is how a rename is let go (onKey).
    const typed = naming === "rename" ? pop?.querySelector<HTMLInputElement>(".sl-scene-name-in")?.value.trim() : undefined;
    naming = null;
    if (typed) void rename(typed);
    pop?.remove(); pop = null; filter = "";
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", onKey, true);
    removeEventListener("resize", close);
  };
  const outside = (e: Event) => { if (pop && !wrap.contains(e.target as Node) && !pop.contains(e.target as Node)) close(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && pop) { e.stopPropagation(); if (naming) { naming = null; paintMenu(); } else close(); } };

  // A rename shows in the menu's list at once (seen 2026-11-19: the row kept the old name until the menu was opened again).
  const rename = async (nm: string) => {
    const cur = openScene();
    if (cur && await renameOpenScene(shell, nm)) rows = rows.map((r) => r.uid === cur.uid && dbName === cur.database ? { ...r, name: nm.trim() } : r);
  };
  const paintMenu = () => {
    if (!pop) return;
    const cur = openScene();
    const any = !!ctx?.open.list().length;
    const q = filter.trim().toLowerCase();
    const shown = q ? rows.filter((r) => `${r.name} ${sceneWhen(r.produced_at)}`.toLowerCase().includes(q)) : rows;
    let head: string;
    if (cur) {
      head = naming === "rename"
        ? `<input class="sl-scene-name-in" value="${esc(cur.name)}" aria-label="The scene's name">`
        : `<div class="sl-scene-name" title="Click to rename">${esc(cur.name)} <span class="sl-scene-pen">✎</span></div>`;
      head += `<div class="sl-scene-sub">${dirty ? `Changed since the last save (saved in ${esc(cur.database)})` : `Saved in ${esc(cur.database)} — version ${cur.v}`}</div>`;
    } else if (any) {
      // A NEW SCENE (step 5 piece 4d; version 1's words): the name proposed; Save asks for it in the sheet.
      const home = ctx ? newSceneHome(ctx.open) : undefined;
      head = home && "name" in home
        ? `<div class="sl-scene-name sl-scene-none">${esc(home.name)}</div><div class="sl-scene-sub">Not saved yet: Save asks for its name and what it shows</div>`
        : `<div class="sl-scene-name sl-scene-none">Not saved as a scene</div><div class="sl-scene-sub">${esc(home && "why" in home ? home.why : "")}</div>`;
    } else {
      head = `<div class="sl-scene-name sl-scene-none">Nothing loaded</div><div class="sl-scene-sub">Open a scene, or load data</div>`;
    }
    const busy = sceneSaving() || !!sceneOpening();
    pop.innerHTML = `
      <div class="sl-scene-head">${head}</div>
      <button type="button" class="sl-scene-mi sl-scene-save" ${(cur || any) && !busy ? "" : "disabled"}><span>Save</span><span class="sl-scene-k">${keyLabel("S")}</span></button>
      ${cur ? `<button type="button" class="sl-scene-mi sl-scene-savedesc" ${busy ? "disabled" : ""}><span>Save with a note…</span><span class="sl-scene-k">name, a note for this version, picture</span></button>` : ""}
      ${cur ? `<button type="button" class="sl-scene-mi sl-scene-saveas" ${busy ? "disabled" : ""}><span>Save as…</span><span class="sl-scene-k">a new scene; this one stays</span></button>` : ""}
      <div class="sl-scene-sep"></div>
      <div class="sl-scene-sec" title="The database the scenes are saved in; Another database… below chooses another">Scenes in ${dbName ? esc(dbName) : "this database"} · ${q ? `${shown.length} of ${rows.length}` : rows.length}</div>
      <input class="sl-scene-search" placeholder="Search scenes" value="${esc(filter)}" aria-label="Search scenes">
      <div class="sl-scene-list">${shown.map((r) => `<button type="button" class="sl-scene-row${cur?.uid === r.uid && cur.database === dbName ? " sl-scene-cur" : ""}" data-uid="${esc(r.uid)}" title="${r.sceneDescription ? `${esc(r.sceneDescription)}&#10;` : ""}Open “${esc(r.name)}”"><span>${esc(r.name)}</span><small>${sceneWhen(r.produced_at)}</small></button>`).join("") || `<div class="sl-scene-empty">${dbName ? (q ? "No scene matches" : `No scene saved in ${esc(dbName)} yet`) : "No database yet"}</div>`}</div>
      <button type="button" class="sl-scene-mi sl-scene-all" title="The Scenes module: each scene with its picture, its versions and its unsaved work" ${opts.allScenes ? "" : "disabled"}><span>All scenes…</span><span class="sl-scene-k">pictures, versions</span></button>
      <button type="button" class="sl-scene-mi sl-scene-otherdb" title="Load / Save, with the list of databases open" ${opts.chooseDatabase ? "" : "disabled"}><span>Another database…</span><span class="sl-scene-k">Load / Save</span></button>
      <div class="sl-scene-sep"></div>
      <button type="button" class="sl-scene-mi sl-scene-close" ${any && !busy ? "" : "disabled"}><span>Close scene</span><span class="sl-scene-k">${keyLabel("W")}</span></button>`;
    const nameIn = pop.querySelector<HTMLInputElement>(".sl-scene-name-in");
    pop.querySelector(".sl-scene-name:not(.sl-scene-none)")?.addEventListener("click", () => { if (cur) { naming = "rename"; paintMenu(); } });
    pop.querySelector(".sl-scene-save")?.addEventListener("click", () => {
      const nm = nameIn?.value.trim();
      const mode = naming;
      naming = null; // this click decides what the typed name is for, not close()
      close();
      if (mode === "rename" && nm) void rename(nm).then(() => doSave(btn));
      else void doSave(btn);
    });
    // Save as… and Save with a note… open the save sheet (name, the scene's description or the version's note, picture) rather than naming in the menu
    // (version 1's, step 5 piece 4c).
    pop.querySelector(".sl-scene-saveas")?.addEventListener("click", () => { close(); void doSave(btn, { asNew: true }); });
    pop.querySelector(".sl-scene-savedesc")?.addEventListener("click", () => { close(); void doSave(btn, { sheet: true }); });
    pop.querySelector(".sl-scene-all")?.addEventListener("click", () => { close(); opts.allScenes?.(); });
    pop.querySelector(".sl-scene-otherdb")?.addEventListener("click", () => { close(); opts.chooseDatabase?.(); });
    pop.querySelector(".sl-scene-close")?.addEventListener("click", () => { close(); if (ctx) void closeTheScene(shell, ctx.open); });
    for (const b of pop.querySelectorAll<HTMLButtonElement>(".sl-scene-row")) {
      b.addEventListener("click", () => { const uid = b.dataset.uid!, db = dbName; close(); if (db) void doOpen(btn, db, uid, rows.find((r) => r.uid === uid)?.name); });
    }
    const search = pop.querySelector<HTMLInputElement>(".sl-scene-search");
    search?.addEventListener("input", () => {
      filter = search.value;
      const at = search.selectionStart;
      paintMenu();
      const s2 = pop?.querySelector<HTMLInputElement>(".sl-scene-search");
      s2?.focus();
      if (at !== null) s2?.setSelectionRange(at, at);
    });
    if (nameIn) {
      nameIn.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const nm = nameIn.value.trim();
        const mode = naming;
        if (mode === "rename") { naming = null; void rename(nm).then(() => paintMenu()); }
      });
      nameIn.addEventListener("blur", () => {
        if (naming !== "rename") return;
        const nm = nameIn.value.trim();
        naming = null;
        void rename(nm).then(() => paintMenu());
      });
      nameIn.focus();
      nameIn.select();
    } else search?.focus();
  };

  btn.addEventListener("click", () => {
    if (pop) { close(); return; }
    pop = document.createElement("div");
    pop.className = "sl-scene-pop";
    pop.setAttribute("role", "menu");
    document.body.appendChild(pop);
    btn.setAttribute("aria-expanded", "true");
    const r = btn.getBoundingClientRect();
    const W = 380;
    pop.style.left = `${Math.max(4, Math.min(r.left, innerWidth - W - 4))}px`;
    const below = innerHeight - r.bottom, above = r.top;
    if (opts.up || (below < 360 && above > below)) { pop.style.bottom = `${innerHeight - r.top + 4}px`; pop.style.maxHeight = `${above - 12}px`; }
    else { pop.style.top = `${r.bottom + 4}px`; pop.style.maxHeight = `${below - 12}px`; }
    addEventListener("resize", close);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey, true);
    paintMenu();
    // Read when it opens, so a scene saved a moment ago is in it (version 1's).
    void (async () => {
      try {
        const db = (await databases()).find((d) => d.current && d.inUse);
        dbName = db?.name ?? "";
        const got = dbName ? (await browseDatabase(dbName)).scenes : [];
        rows = got.slice().sort((a, b) => newestFirst(a.produced_at, b.produced_at));
      } catch (e) {
        shell.setStatus(`The scenes could not be read: ${(e as Error).message}`);
      }
      if (pop && !naming) paintMenu();
    })();
  });
  const repaint = () => {
    if (!wrap.isConnected) { if (wrap.dataset.mounted === "1") repaints.delete(repaint); return; }
    wrap.dataset.mounted = "1";
    paintButton();
    if (pop && !naming) paintMenu();
  };
  repaints.add(repaint);
  paintButton();
  return wrap;
}

/** The keys (Slicer's: Save, Close Scene), whichever module is shown, once per window: ⌘S saves the scene open now, ⌘W
 *  closes it. Not while typing, while a window or a question is open, while a scene opens or saves, nor a held key's
 *  repeats (critic 2026-11-19, piece 4a, findings 4 and 12). The browser's own "save page" is kept from ⌘S. Whether ⌘W
 *  reaches the page depends on where Albula runs: a browser closes the tab first (then its question above asks when there
 *  are changes); the app's own window passes it. */
export function listenForSceneKeys(shell: AppShell): void {
  document.addEventListener("keydown", (e) => {
    if (!(IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) || e.shiftKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k !== "s" && k !== "w") return;
    e.preventDefault();
    const t = e.target as HTMLElement | null;
    if (e.repeat || sceneOpening() || sceneSaving()) return;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    // A window, a question card or a question in the middle (finding 7: ⌘W stacked a second "Close the scene?").
    // A notice that only offers (a result's Save to DICOM) does not stop them (step 6 piece 4c-2; its critic, finding 4).
    // Asked of the frame (shell.questionOpen; piece B1, review finding 11), not by its class names.
    if (shell.questionOpen()) return;
    if (k === "s") void doSave(null);
    else if (ctx) void closeTheScene(shell, ctx.open);
  });
}
