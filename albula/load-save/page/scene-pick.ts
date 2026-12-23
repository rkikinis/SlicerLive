// THE SCENE, IN LOAD / SAVE (redesigned; Ron, 2026-12-22: "current scene with selection option"; the mockup
// mockups/load-save-page-2026-12-22.html in version 2's folder, "Load save mockup looks good"): the scene open now by its name; a
// click lists this database's scenes, newest first, with the day and what each shows, and one click opens one. Under it Close,
// Save as… and Save; Save is yellow only while something is not saved. ⋯ holds Rename, Description… and Save with a note….
// It replaces the Scenes… box and, on this page, the Scene ▾ button (the toolbar keeps that one); what each does is the same
// code as the toolbar's (scene-control.ts), so the two never disagree.

import type { AppShell } from "../../core/frame/frame.ts";
import { decorate, iconHtml, iconsOn } from "../../core/frame/pictures.ts";
import { addRowMenu } from "../../core/frame/row-actions.ts";
import { newestFirst } from "../../core/local-time.ts";
import { browseDatabase, type BrowseScene } from "./asks.ts";
import { CARET, type ListPop, openListPop, sceneRow, scenesAlike, scenesFound } from "./list-pop.ts";
import { closeTheScene, keyLabel, onSceneState, saveScene, sceneUnsaved } from "./scene-control.ts";
import { describeSceneInTurn, newSceneHome, onSavedScenesChanged, openSavedScene, openScene, renameOpenScene, type SceneOpenContext, sceneOpening, sceneSaving } from "./scene-open.ts";
import { sceneTip } from "./scene-rows.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function mountScenePick(host: HTMLElement, ctx: SceneOpenContext, o: { database(): string | undefined; allScenes(): void }): { refresh(): void } {
  const shell: AppShell = ctx.shell;
  host.innerHTML = `<div class="sl-pick-line"><button type="button" class="sl-scpick" aria-haspopup="listbox" aria-expanded="false">${iconsOn() ? iconHtml("scene") : ""}<span class="sl-dbpick-name"></span>${CARET}</button></div>
    <div class="sl-hint sl-pick-where" hidden></div>
    <div class="sl-pick-desc" hidden></div>
    <div class="sl-row sl-save-row sl-scene-acts">
      <button type="button" data-act="close-scene">Close</button>
      <button type="button" data-act="save-scene-as">Save as…</button>
      <button type="button" data-act="save-scene">Save</button>
    </div>`;
  const $ = <T extends HTMLElement>(s: string) => host.querySelector(s) as T;
  const line = $(".sl-pick-line"), pick = $<HTMLButtonElement>(".sl-scpick"), nameEl = $(".sl-dbpick-name"), acts = $(".sl-scene-acts"), descBox = $(".sl-pick-desc"), where = $(".sl-pick-where");
  const closeBtn = $<HTMLButtonElement>('[data-act="close-scene"]'), asBtn = $<HTMLButtonElement>('[data-act="save-scene-as"]'), saveBtn = $<HTMLButtonElement>('[data-act="save-scene"]');
  let opening = "";
  // Pictures, their names in the tooltips; Save as… keeps its words: no picture of the set says it.
  decorate(closeBtn, "close", { only: true }); decorate(saveBtn, "saveDatabase", { only: true });

  // ⋯, only with a scene open (a right-click on the name opens the same).
  line.addEventListener("contextmenu", (e) => { if (!openScene()) { e.preventDefault(); e.stopImmediatePropagation(); } });
  const more = addRowMenu(line, () => [
    { label: "Rename", run: rename },
    { label: "Description…", title: "What the scene shows: a line or two, shown in the list of scenes", run: () => describe() },
    { label: "Save with a note…", title: "Saves the scene's next version with a note and a picture of your choice", run: () => void saveScene(saveBtn, { sheet: true }) },
  ], "the scene");

  const paint = () => {
    const s = openScene(), any = ctx.open.list().length > 0;
    // An opening from anywhere: this list, the toolbar, the database window, a file.
    const coming = sceneOpening() || opening, busy = sceneSaving() || !!coming;
    const unsaved = sceneUnsaved();
    nameEl.textContent = coming ? `Opening “${coming}”…` : s ? s.name : any ? "Not saved as a scene" : "Choose a scene";
    pick.classList.toggle("sl-pick-empty", !s || !!coming);
    // Save writes into the scene's own database; said where the two are read one above the other and differ (finding 6).
    where.hidden = !s || !!coming || s.database === o.database();
    where.textContent = where.hidden ? "" : `Saved in ${s!.database}`;
    const segs = unsaved.segmentations ? `\n${unsaved.segmentations === 1 ? "A segmentation is" : `${unsaved.segmentations} segmentations are`} not saved yet; Save writes ${unsaved.segmentations === 1 ? "it" : "them"}` : "";
    const state = s && (s.shown !== undefined ? `Version ${s.shown} is on screen; the newest is ${s.v}. Save makes it the newest` : unsaved.scene ? "Changed since the last save" : `Saved, version ${s.v}`);
    pick.title = s ? `${s.parts.sceneDescription ? `${s.parts.sceneDescription}\n` : ""}${state}${segs}\nClick to choose another scene`
      : any ? "Save keeps what is on screen as a scene; click to open a saved one instead" : "The scenes saved in this database: one click opens one";
    more.hidden = !s;
    acts.hidden = !any && !s;
    closeBtn.disabled = !any || busy;
    closeBtn.title = `Close: everything open is closed, asking first while anything is not saved; the database is unchanged (${keyLabel("W")})`;
    asBtn.disabled = !s || busy;
    asBtn.title = s ? "Saves what is on screen as a new scene; this one stays as it was last saved" : "No scene is open yet: Save makes one";
    // Its own words while it saves (runAction's "Saving…", "Saved ✓", "Not saved").
    if (saveBtn.dataset.slBusy !== "1") {
      saveBtn.disabled = busy || (!s && !any);
      const home = !s && any ? newSceneHome(ctx.open) : undefined;
      saveBtn.title = s ? `Save “${s.name}” again: what is on screen becomes its next version in ${s.database}; the one before is kept (${keyLabel("S")})${segs}`
        // A file's scan is put into a database first, asked at Save (finding 5: it said that could not be).
        : home && "why" in home ? `Save what is on screen: Albula says what it needs first (${keyLabel("S")})` : `Save what is on screen as a new scene: the sheet asks its name and a description (${keyLabel("S")})`;
    }
    saveBtn.classList.toggle("sl-primary", unsaved.scene || unsaved.segmentations > 0);
  };

  // Is the mouse down (a box losing the keyboard because a button is being pressed)?
  let pressed = false;
  document.addEventListener("pointerdown", () => { pressed = true; }, true);
  for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, () => { pressed = false; }, true);
  // Save's key while a name or description is typed: kept, then saved (finding 10).
  const isSave = (e: KeyboardEvent) => e.key.toLowerCase() === "s" && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey;

  // RENAMED IN PLACE: Return keeps, Escape leaves it, a click elsewhere keeps (as in the toolbar's menu).
  function rename() {
    const s = openScene();
    if (!s || line.querySelector(".sl-scene-name-in")) return;
    const box = document.createElement("input");
    box.className = "sl-scene-name-in sl-pick-rename"; box.value = s.name; box.setAttribute("aria-label", "The scene's name");
    pick.hidden = true; line.prepend(box); box.focus(); box.select();
    let done = false;
    const finish = (keep: boolean) => {
      if (done) return;
      done = true;
      const nm = box.value.trim(), now = openScene();
      box.remove(); pick.hidden = false;
      // Only the scene the box was opened for (another may have opened meanwhile).
      if (keep && nm && now?.uid === s!.uid && now.database === s!.database) void renameOpenScene(shell, nm);
      paint();
    };
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (isSave(e)) { e.preventDefault(); finish(true); void saveScene(saveBtn); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); } });
    box.addEventListener("blur", () => finish(true));
  }

  // THE DESCRIPTION, as in the database window: Return keeps, Escape leaves it; refused, the box opens again with what was
  // typed and why.
  function describe(typed?: string, why?: string) {
    const s = openScene();
    if (!s || !descBox.hidden) return;
    const old = String(s.parts.sceneDescription ?? "");
    descBox.innerHTML = `<textarea class="sl-scn-desc-edit" rows="3" maxlength="1000" placeholder="What the scene shows" aria-label="What the scene shows"></textarea><div class="sl-hint"${why ? "" : " hidden"}>${esc(why ?? "")}</div>`;
    descBox.hidden = false;
    const ta = descBox.querySelector("textarea")!;
    ta.value = typed ?? old; ta.focus();
    let done = false;
    const finish = async (keep: boolean) => {
      if (done) return;
      done = true;
      const v = ta.value.trim();
      // Pressed on a button below: the box goes once the click has landed, or the button would move away from under it and
      // the click be lost (critic 2026-12-22, finding 2: Save pressed, and nothing saved).
      const gone = () => { if (descBox.contains(ta)) { descBox.hidden = true; descBox.textContent = ""; } };
      if (pressed) { ta.readOnly = true; for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, () => setTimeout(gone), { once: true, capture: true }); }
      else gone();
      if (!keep || v === old) return;
      if (!v && !(await shell.confirm({ title: `Remove the description of “${s.name}”?`, ok: "Remove", cancel: "Keep", destructive: true, body: "<p>Only the description goes; the scene stays as it is.</p>" }))) return;
      const r = await describeSceneInTurn(s.database, s.uid, v);
      if (!r.ok) {
        const now = openScene();
        if (now?.uid === s.uid && now.database === s.database) describe(v, `Not changed: ${r.why}`);
        else shell.notify({ title: "The description was not changed", body: esc(r.why) });
        return;
      }
      shell.setStatus(`Description of “${s.name}” ${r.description ? "changed" : "removed"}`);
    };
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void finish(true); }
      if (isSave(e)) { e.preventDefault(); void finish(true); void saveScene(saveBtn); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); void finish(false); }
    });
    ta.addEventListener("blur", () => void finish(true));
  }

  // THE LIST: read each time it opens, so a scene saved a moment ago is in it.
  let pop: ListPop | undefined, rows: BrowseScene[] = [], said = "", typed = "", reads = 0, listed = "";
  const drawRows = () => {
    if (!pop) return;
    const s = openScene(), found = scenesFound(rows, typed), alike = scenesAlike(rows), list = pop.el.querySelector(".sl-pick-list") as HTMLElement;
    list.innerHTML = found.map((r) => sceneRow(r, s?.uid === r.uid && s.database === listed, sceneTip(r.sceneDescription, r.produced_at, r.v), alike.has(r.uid))).join("")
      || `<div class="sl-scene-empty">${esc(said || (rows.length ? "No scene matches" : listed ? `No scene saved in ${listed} yet` : "No database yet"))}</div>`;
    const box = pop.el.querySelector(".sl-scene-search") as HTMLInputElement;
    box.placeholder = `Search ${rows.length} scenes`;
    box.hidden = rows.length <= 5;
    for (const b of list.querySelectorAll<HTMLButtonElement>(".sl-pick-row")) b.addEventListener("click", () => void openRow(b.dataset.uid!));
  };
  const read = async () => {
    const mine = ++reads, db = o.database() ?? "";
    let got: BrowseScene[] = [], why = "";
    try { got = db ? (await browseDatabase(db)).scenes : []; } catch (e) { why = `The scenes of ${db} could not be read: ${(e as Error).message}`; }
    if (mine !== reads) return;
    listed = db; said = why;
    rows = got.slice().sort((a, b) => newestFirst(a.produced_at, b.produced_at));
    const first = !pop?.el.querySelector(".sl-pick-row");
    drawRows();
    const box = pop?.el.querySelector<HTMLInputElement>(".sl-scene-search");
    if (first && box && !box.hidden) box.focus();
  };
  const openRow = async (uid: string) => {
    const r = rows.find((x) => x.uid === uid), db = listed;
    pop?.close();
    if (!r) return;
    const busy = sceneOpening();
    if (busy || sceneSaving()) { shell.setStatus(busy ? `“${busy}” is still opening; one scene opens at a time.` : "A save is under way; wait a moment."); return; }
    opening = r.name;
    paint();
    // What was not opened, and why, is said by the opening itself.
    try { await openSavedScene(ctx, db, uid, r.name); } catch (e) { shell.setStatus(`The scene was not opened: ${(e as Error).message}`); }
    finally { opening = ""; paint(); }
  };
  pick.addEventListener("click", () => {
    if (pop) { pop.close(); return; }
    typed = ""; rows = []; said = "Reading…";
    pop = openListPop(pick, { className: "sl-scpick-pop", label: "Scenes in this database", onClose: () => { pop = undefined; reads++; } });
    pop.el.innerHTML = `<div class="sl-scene-sec">Select a scene</div><input class="sl-scene-search" aria-label="Search the scenes" hidden>
      <div class="sl-pick-list" role="listbox"></div>
      <button type="button" class="sl-scene-mi sl-pick-foot" title="The Scenes module: each scene with its picture, its versions and its unsaved work"><span>All scenes…</span></button>`;
    const box = pop.el.querySelector(".sl-scene-search") as HTMLInputElement;
    box.addEventListener("input", () => { typed = box.value; drawRows(); });
    pop.el.querySelector(".sl-pick-foot")!.addEventListener("click", () => { pop?.close(); o.allScenes(); });
    drawRows();
    void read();
  });

  closeBtn.addEventListener("click", () => void closeTheScene(shell, ctx.open));
  asBtn.addEventListener("click", () => void saveScene(asBtn, { asNew: true }));
  saveBtn.addEventListener("click", () => void saveScene(saveBtn));
  onSceneState(paint);
  ctx.open.onChange(paint);
  onSavedScenesChanged(() => { if (pop) void read(); });
  paint();
  return { refresh: paint };
}
