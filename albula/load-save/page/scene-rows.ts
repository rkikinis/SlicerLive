// THE SAVED SCENES, A ROW EACH, AND THE LOOK BESIDE THE PANEL (Albula version 2, step 5 piece 6a). Load / Save's, shown by the
// Scenes module through the core's place (core/scene-control-place.ts; Ron, 2026-11-19, "Keep strict rule").
//
// VERSION 1'S DESIGN (`render/demos/scenes-face.ts` at v1; Ron, 2026-11-08, on its mockup: "1 yes 2 all 3 both double click or
// return 4 C"; "I meant to say row, not line"): every scene of the database in use, a row each: the picture taken when it was
// saved, the scan it is built on, its date and the patient's id; the scene on screen marked; what is on screen and not yet a
// scene of this database first. A click or the arrows choose a row; return or a double-click opens it; the space bar opens
// the look beside the panel (as Finder's Quick Look): the scene's picture, name (a click renames the open one), description,
// what it holds, its versions (open one, delete one by hand: Ron, 2026-11-08, "old versions go only by hand"), what it was
// made from.
//
// DEVIATIONS, each with its reason (the strict rule: Load / Save makes these rows, the Scenes module owns its panel):
// - No R Y G and 3D buttons on the rows: version 1 put them on the open scene's row; in version 2 the Scenes module's own
//   "In this scene" list, below the rows, shows and sets where each open scan is drawn. The rows say where a closed scene
//   shows its scan, in words.
// - The look does not take in the "In this scene" list for the open scene (version 1 moved it in): that list is the Scenes
//   module's; the look says what the scene holds in words, as for a closed scene.
// - No database picker in the rows' head: "Another database…" in it opens Load / Save's list, as the Scene menu's does.
// - The unsaved work (version 1's "draft", step 5 piece 7) is above the versions in the look, Open and Discard…, as in version
//   1. Opening a scene or a version over changes not saved keeps them as the open scene's unsaved work first, and asks only
//   when they could not be kept (scene-control.ts; critic 2026-11-20, piece 6, finding 1).
// - A version deleted does not go to the Trash (version 1's did, where Put Back works): in version 2 a scene's versions are
//   rows of the database's record file, not files (step 5 piece 5), so there is nothing for the Trash to hold. Its document
//   is kept in the record file's reports, which the app does not read back, and its picture goes; the question says that
//   it cannot be undone (critic 2026-11-20, piece 6, finding 7).

import type { SceneRowsHandle } from "../../core/scene-control-place.ts";
import { browseDatabase, type BrowseScene, type BrowseSeries, databases, deleteSceneVersionIn, discardSceneDraft, readSavedScene, sceneDraftOf, sceneVersionsOf, scenePictureAddress } from "./asks.ts";
import { notShownYet, readScene } from "../shared/scene-form.ts";
import { sceneDirty } from "./scene-control.ts";
import { newSceneHome, onOpenScene, onSavedScenesChanged, openSavedScene, openScene, renameOpenScene, type SceneOpenContext, sceneWhen, versionDeleted, workWhen } from "./scene-open.ts";
import { newestFirst } from "../../core/local-time.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** One row: a saved scene of this database, or what is on screen and not a scene here (`unsaved`). */
interface Row {
  uid: string; name: string; v: number; producedAt: string;
  scan?: BrowseSeries; scans: number; views: string[]; holds: string[];
  /** What the scene shows (step 5 piece 9), from the database's list, read fresh each time. */
  sceneDescription?: string;
  unsaved?: boolean;
}

/** A SAVED SCENE'S TOOLTIP, THE SAME IN BOTH LISTS (step 5 piece 9; Ron, 2026-11-20: "Database window: Description on
 *  rollover Scenes module: description on rollover over a button"): its description first, then when it was saved and
 *  which version. */
export function sceneTip(description: string | undefined, producedAt: string | undefined, v: number): string {
  const d = producedAt ? new Date(producedAt) : null;
  const two = (n: number) => String(n).padStart(2, "0");
  const when = d && !isNaN(d.getTime()) ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}` : "";
  return `${description?.trim() ? `${description.trim()}\n` : ""}Saved ${when ? `${when}, ` : ""}version ${v}`;
}

/** The scan's words, as the database window says a series. */
const scanWords = (s?: BrowseSeries) => s ? (s.description?.trim() || s.modality || "a scan") : "no scan";
/** A study date as the person reads it ("2026-09-06"). */
const dayOf = (d: unknown) => { const t = String(d ?? "").replace(/\.0$/, ""); return /^\d{8}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}` : ""; };

export function mountSceneRows(host: HTMLElement, ctx: SceneOpenContext, o: { chooseDatabase?: () => void } = {}): SceneRowsHandle {
  const { shell } = ctx;
  host.innerHTML = `<div class="sl-scn-head"><div class="sl-row" style="justify-content:space-between;gap:6px"><span class="sl-hint sl-scn-db"></span>
      <button type="button" class="sl-quiet sl-scn-otherdb" title="Load / Save, with the list of databases open">Another database…</button></div></div>
    <div class="sl-scn-rows" role="listbox" tabindex="0" aria-label="Scenes in this database"></div>
    <div class="sl-hint sl-scn-keys"><kbd>space</kbd> more · <kbd>↑</kbd> <kbd>↓</kbd> another scene · <kbd>return</kbd> open it</div>`;
  const rowsEl = host.querySelector(".sl-scn-rows") as HTMLElement, dbEl = host.querySelector(".sl-scn-db") as HTMLElement;
  (host.querySelector(".sl-scn-otherdb") as HTMLButtonElement).addEventListener("click", () => o.chooseDatabase?.());
  const look = document.createElement("div");
  look.className = "sl-scn-look sl-panel";
  look.hidden = true;
  look.setAttribute("role", "dialog");
  look.setAttribute("aria-label", "The scene, more");
  (shell.root ?? document.body).appendChild(look);

  let db = "", rows: Row[] = [], sel = 0, selUid: string | undefined, gen = 0;
  const docs = new Map<string, Row>(); // a scene's row by uid|v|time|name (a version number reused after a delete is another)

  async function load(): Promise<boolean> {
    const mine = ++gen;
    const cur = (await databases().catch(() => [])).find((d) => d.current && d.inUse);
    const name = cur?.name ?? "";
    let out: Row[] = [];
    if (name) {
      const b = await browseDatabase(name).catch(() => undefined);
      if (mine !== gen) return false;
      const series = new Map((b?.series ?? []).map((s) => [s.uid, s]));
      const list: BrowseScene[] = [...(b?.scenes ?? [])].sort((a, c) => newestFirst(a.produced_at, c.produced_at));
      out = await Promise.all(list.map(async (sc) => {
        const key = `${sc.uid}|${sc.v}|${sc.produced_at}|${sc.name}`;
        const known = docs.get(key);
        if (known) return { ...known, scan: known.scan ? series.get(known.scan.uid) ?? known.scan : undefined, sceneDescription: sc.sceneDescription };
        const r = await readSavedScene(name, sc.uid);
        let row: Row = { uid: sc.uid, name: sc.name, v: sc.v, producedAt: sc.produced_at, scans: 0, views: [], holds: [], sceneDescription: sc.sceneDescription };
        if (r.ok) {
          try {
            const parts = readScene(r.document);
            const images = Object.values(parts.holds).filter((n) => n.type === "image");
            const first = images[0];
            const uid = (first?.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID as string | undefined;
            const views = Object.values(parts.shown.nodes).filter((n) => n.type === "sliceComposite" && first &&
              Object.values((n.refs as Record<string, string[]> | undefined) ?? {}).some((ids) => ids.includes(first.id))).map((n) => String(n.layoutName ?? ""));
            const seriesCount = new Set(images.map((n) => (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID)).size;
            row = { ...row, scan: uid ? series.get(uid) : undefined, scans: seriesCount, views, holds: notShownYet(parts) };
            docs.set(key, row); // a failed read is not kept
          } catch { /* a scene that cannot be read: its row says so in its look */ }
        }
        return row;
      }));
    }
    if (mine !== gen) return false;
    // WHAT IS ON SCREEN AND NOT A SCENE HERE (version 1's first row): a case not saved as a scene yet, or the open scene saved in
    // another database.
    const s = openScene();
    const home = newSceneHome(ctx.open);
    if (ctx.open.list().length && !(s && s.database === name && out.some((r) => r.uid === s.uid))) {
      out.unshift({ uid: "", name: s ? s.name : "name" in home ? home.name : "On screen", v: s?.v ?? 0, producedAt: "", scans: new Set(ctx.open.list().map((x) => x.series)).size, views: [], holds: [], unsaved: true });
    }
    db = name;
    rows = out;
    const saved = rows.filter((r) => !r.unsaved).length;
    dbEl.textContent = name ? `${saved === 1 ? "1 scene" : `${saved} scenes`} in ${name}${s && s.database !== name ? ` · the scene on screen is saved in ${s.database}` : ""}` : "No database yet";
    // THE CHOSEN ROW STAYS CHOSEN, by its scene; the open scene when nothing was chosen yet.
    const at = rows.findIndex((r) => r.uid === selUid && !r.unsaved);
    const atOpen = rows.findIndex((r) => r.unsaved || (s && r.uid === s.uid));
    sel = Math.max(0, Math.min(rows.length - 1, at >= 0 ? at : atOpen >= 0 ? atOpen : 0));
    selUid = rows[sel]?.uid;
    return true;
  }

  const isOpen = (r: Row) => !!r.unsaved || (!!r.uid && openScene()?.uid === r.uid && openScene()?.database === db);
  const picOf = (r: Row, v = r.v) => r.unsaved || !db ? "" : scenePictureAddress(db, r.uid, v).href + `?at=${encodeURIComponent(r.producedAt)}`;

  function drawRows(): void {
    rowsEl.innerHTML = rows.length ? rows.map((r, i) => {
      const date = dayOf(r.scan?.study_date);
      const second = r.unsaved
        ? (openScene() ? "on screen, saved in another database" : "on screen, not saved as a scene yet")
        : [date, r.scans > 1 ? `${r.scans} series` : "", r.scan?.patient_id ?? "", `“${r.name}”`].filter(Boolean).join(" · ");
      // Where a closed scene shows its scan, the scan named (critic 2026-11-21, piece 9, finding 6: after the description,
      // "it" read as the scene); after the tooltip both lists share.
      const shows = r.views.length ? `\nShows ${scanWords(r.scan)} in ${r.views.join(", ")}` : "";
      const tip = r.unsaved ? `${r.name}\nWhat is open now. Save keeps it as a scene.` : sceneTip(r.sceneDescription, r.producedAt, r.v) + shows; // + where it shows its scan, as before (a closed scene's views)
      const pic = picOf(r);
      return `<div class="sl-scn-row${i === sel ? " sl-sel" : ""}${isOpen(r) ? " sl-open" : ""}" role="option" aria-selected="${i === sel}" data-i="${i}" title="${esc(tip)}">
        ${pic ? `<img class="sl-scn-pic" src="${esc(pic)}" alt="">` : `<span class="sl-scn-pic sl-scn-nopic">${r.unsaved ? "not saved" : "no picture yet"}</span>`}
        <span class="sl-scn-n"><b>${esc(r.unsaved ? r.name : scanWords(r.scan))}</b><small>${esc(second)}</small></span></div>`;
    }).join("") : `<p class="sl-hint" style="padding:6px">${db ? `No scene saved in ${esc(db)} yet. Scene ▾ › Save keeps what is on screen as a scene.` : "No database yet."}</p>`;
    // A version saved without a picture shows the words instead (the row asks for the picture; none comes back).
    for (const img of rowsEl.querySelectorAll<HTMLImageElement>("img.sl-scn-pic")) {
      img.addEventListener("error", () => { const s = document.createElement("span"); s.className = "sl-scn-pic sl-scn-nopic"; s.textContent = "no picture yet"; img.replaceWith(s); }, { once: true });
    }
    for (const row of rowsEl.querySelectorAll<HTMLElement>(".sl-scn-row")) {
      const i = Number(row.dataset.i);
      row.addEventListener("click", () => { choose(i); rowsEl.focus(); });
      row.addEventListener("dblclick", () => void openRow(i));
    }
    rowsEl.querySelector(".sl-scn-row.sl-sel")?.scrollIntoView({ block: "nearest" });
  }

  function choose(i: number): void {
    sel = i;
    selUid = rows[i]?.uid;
    drawRows();
    if (!look.hidden) void drawLook();
  }
  async function openRow(i: number, version?: number, draft?: true | { at: string; document: Record<string, unknown> }): Promise<void> {
    const r = rows[i];
    if (!r || r.unsaved || !db) return;
    closeLook();
    if (!isOpen(r) || version !== undefined || draft) {
      selUid = r.uid;
      await openSavedScene(ctx, db, r.uid, r.name, draft ? { draft } : version !== undefined && version !== r.v ? { version } : {});
    }
    await refresh();
  }

  /** The unsaved work the look shows now (its Open continues exactly that). */
  let shownDraft: { at: string; document: Record<string, unknown> } | undefined;
  function closeLook(): void {
    look.hidden = true;
  }
  async function drawLook(): Promise<void> {
    const r = rows[sel];
    if (!r || host.offsetParent === null) { closeLook(); return; }
    const open = isOpen(r);
    const [versions, draft] = r.unsaved || !db ? [[], null] : await Promise.all([sceneVersionsOf(db, r.uid).catch(() => []), sceneDraftOf(db, r.uid).catch(() => null)]);
    if (rows[sel] !== r) return; // another row chosen, or the rows read again, meanwhile
    shownDraft = draft ?? undefined;
    const s = openScene();
    const shownV = open && s ? (s.shown ?? s.v) : undefined;
    const pic = picOf(r);
    look.innerHTML = `<div class="sl-scn-look-top">${pic ? `<img class="sl-scn-look-pic" src="${esc(pic)}" alt="">` : `<span class="sl-scn-look-pic sl-scn-nopic">${r.unsaved ? "not saved yet" : "no picture yet (open the scene, then Save)"}</span>`}
      <div><h3 class="sl-scn-look-name"${open && !r.unsaved ? ` title="Click to rename"` : ""}>${esc(r.name)}</h3>
      <div class="sl-hint">${r.unsaved ? (s ? `On screen; saved in ${esc(s.database)} (version ${s.v})` : "On screen, not saved as a scene yet") : `Saved ${esc(sceneWhen(r.producedAt))}, version ${r.v}${open ? (shownV !== r.v ? `; version ${shownV} on screen` : "; on screen") : ""}`}</div>
      ${r.sceneDescription ? `<p style="margin:6px 0 0">${esc(r.sceneDescription)}</p>` : ""}</div></div>
      ${r.unsaved ? "" : `<div class="sl-scn-sub">What it holds</div><div class="sl-hint">${esc(scanWords(r.scan))}${r.scans > 1 ? ` and ${r.scans - 1} more series` : ""}${r.holds.length ? `; also ${esc(r.holds.join(", "))}, which Albula does not show yet` : ""}.</div>`}
      ${r.unsaved ? "" : `<div class="sl-scn-sub">Versions</div><div class="sl-scn-versions"></div>`}
      <div class="sl-scn-sub">Made from</div>
      <div class="sl-hint">${r.scan ? `<b>${esc(scanWords(r.scan))}${dayOf(r.scan.study_date) ? ` · ${esc(dayOf(r.scan.study_date))}` : ""}</b>${r.scan.patient_id ? `<br>${esc(r.scan.patient_id)}` : ""}` : r.unsaved ? "What is open now." : "Its scan is not in this database."}</div>
      <div class="sl-hint sl-scn-look-keys"><kbd>space</kbd> or <kbd>esc</kbd> closes · <kbd>↑</kbd> <kbd>↓</kbd> another scene · <kbd>return</kbd> opens it</div>`;
    const img = look.querySelector<HTMLImageElement>("img.sl-scn-look-pic");
    img?.addEventListener("error", () => { const sp = document.createElement("span"); sp.className = "sl-scn-look-pic sl-scn-nopic"; sp.textContent = "no picture yet (open the scene, then Save)"; img.replaceWith(sp); }, { once: true });
    if (open && !r.unsaved) {
      const h = look.querySelector(".sl-scn-look-name") as HTMLElement;
      h.addEventListener("click", () => {
        const input = document.createElement("input");
        input.className = "sl-sh-rename";
        input.value = r.name;
        let done = false;
        const finish = (keep: boolean) => {
          if (done) return;
          done = true;
          const nm = input.value.trim();
          if (keep && nm && nm !== r.name) void renameOpenScene(shell, nm).then(() => refresh());
          else void drawLook();
        };
        input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") finish(true); else if (e.key === "Escape") finish(false); });
        input.addEventListener("blur", () => finish(true));
        h.replaceWith(input);
        input.focus();
        input.select();
      });
    }
    // THE VERSIONS, newest first: its picture, number, when, description; Open, and Delete… (never the only one). THE UNSAVED
    // WORK above them (step 5 piece 7; version 1's look): Open continues it, Discard throws it away.
    const vEl = look.querySelector(".sl-scn-versions") as HTMLElement | null;
    if (vEl) {
      vEl.innerHTML = (draft ? `<div class="sl-scn-ver" data-draft="1"><span class="sl-scn-ver-pic"></span>
        <span class="sl-scn-ver-n"><b>Unsaved work</b> <small>${esc(workWhen(draft.at))}</small></span>
        <button type="button" data-act="continue" title="Open the scene as it was when the work stopped">Open</button>
        <button type="button" class="sl-danger" data-act="discard" title="Throw the unsaved work away; the saved versions stay">Discard…</button></div>` : "") + versions.map((x) => `<div class="sl-scn-ver" data-v="${x.v}">${x.picture ? `<img class="sl-scn-ver-pic" src="${esc(picOf(r, x.v))}" alt="">` : `<span class="sl-scn-ver-pic"></span>`}
        <span class="sl-scn-ver-n"><b>Version ${x.v}</b>${x.v === r.v ? " (the newest)" : ""}${shownV === x.v ? (sceneDirty() ? " · on screen, changed" : " · on screen") : ""} <small>${esc(sceneWhen(x.producedAt))}</small>${x.description ? `<br><small>${esc(x.description)}</small>` : ""}</span>
        <button type="button" data-act="open" title="${x.v === r.v ? "Open the scene as it was last saved" : `Open version ${x.v}: Save then keeps it as the next version; the newest stays`}">Open</button>
        <button type="button" class="sl-danger" data-act="delete" ${versions.length < 2 ? `disabled title="The scene's only version: delete the scene in the database window"` : `title="Delete version ${x.v}; the others stay"`}>Delete…</button></div>`).join("")
        || `<div class="sl-hint">No versions listed.</div>`;
      for (const b of vEl.querySelectorAll<HTMLButtonElement>("button")) b.addEventListener("click", () => void versionAction(r, Number((b.closest(".sl-scn-ver") as HTMLElement).dataset.v ?? 0), b.dataset.act!));
    }
    // Beside the panel, level with the chosen row, inside the window (measured once shown).
    const row = rowsEl.querySelector<HTMLElement>(".sl-scn-row.sl-sel"), side = host.closest(".sl-sidebar") ?? host;
    look.style.visibility = "hidden";
    look.hidden = false;
    const top = Math.max(8, Math.min((row?.getBoundingClientRect().top ?? 80) - 20, innerHeight - look.offsetHeight - 8));
    const left = Math.min(side.getBoundingClientRect().right + 8, innerWidth - look.offsetWidth - 8);
    look.style.left = `${Math.max(8, left)}px`;
    look.style.top = `${top}px`;
    look.style.visibility = "";
  }

  async function versionAction(r: Row, v: number, act: string): Promise<void> {
    if (act === "open") { await openRow(rows.indexOf(r), v); return; }
    // The unsaved work the look showed (critic 2026-11-20, piece 7, finding 1: not whatever is newest at the click).
    if (act === "continue") { await openRow(rows.indexOf(r), undefined, shownDraft ?? true); return; }
    if (act === "discard") {
      const open = isOpen(r);
      const ok = await shell.confirm({
        title: "Discard the unsaved work?", ok: "Discard", cancel: "Keep", destructive: true,
        body: `<p>The work on “${esc(r.name)}” after its last version goes. The saved versions stay.${open ? " The scene on screen goes back to its last version." : ""}</p><p class="sl-hint">This cannot be undone.</p>`,
      });
      if (!ok) return;
      const res = await discardSceneDraft(db, r.uid);
      shell.setStatus(res.ok ? `The unsaved work on “${r.name}” was discarded; its versions stay.` : `The unsaved work was not discarded: ${res.why}`);
      // ON SCREEN, THE LAST VERSION AGAIN (finding 5: the work on screen was kept again within a minute, and the draft was back).
      if (res.ok && open) await openSavedScene(ctx, db, r.uid, r.name, { noAsk: true });
      await refresh();
      return;
    }
    const ok = await shell.confirm({
      title: `Delete version ${v} of “${r.name}”?`, ok: "Delete", cancel: "Keep", destructive: true,
      body: `<p>Version ${v} is taken out of the scene; the other versions stay${v === r.v ? `, and version ${v} was the newest: the one before it becomes the scene` : ""}.</p><p class="sl-hint">This cannot be undone.</p>`,
    });
    if (!ok) return;
    const res = await deleteSceneVersionIn(db, r.uid, v);
    if (!res.ok) { shell.notify({ title: "The version was not deleted", body: esc(res.why) }); return; }
    versionDeleted(db, r.uid, v, res.newest);
    shell.setStatus(`Version ${v} of “${r.name}” deleted; the newest is version ${res.newest}.`);
    await refresh();
  }

  rowsEl.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (rows.length) choose(Math.max(0, Math.min(rows.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1)))); }
    else if (e.key === " ") { e.preventDefault(); if (look.hidden) void drawLook(); else closeLook(); }
    else if (e.key === "Enter") { e.preventDefault(); void openRow(sel); }
    else if (e.key === "Escape") closeLook();
  });
  look.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeLook(); rowsEl.focus(); } });
  // The look closes on a press elsewhere (not in it, not on the rows, not on a question it asked).
  document.addEventListener("pointerdown", (e) => {
    if (!look.hidden && !look.contains(e.target as Node) && !rowsEl.contains(e.target as Node) && !(e.target as HTMLElement).closest(".sl-modal-back, .sl-notice")) closeLook();
  }, true);
  // The look belongs to the panel: hidden with it; shown again, the rows are read again (a database switched elsewhere).
  new IntersectionObserver((es) => { if (es.some((x) => !x.isIntersecting)) closeLook(); else void refresh(); }).observe(host);

  async function refresh(): Promise<void> {
    if (!(await load())) return;
    drawRows();
    // A NAME BEING TYPED IN THE LOOK IS LEFT ALONE (critic 2026-11-20, piece 7, finding 6): the look is drawn again after it.
    if (!look.hidden && !look.querySelector("input.sl-sh-rename")) await drawLook();
  }
  onOpenScene(() => void refresh());
  onSavedScenesChanged(() => void refresh());
  ctx.open.onChange(() => void refresh());
  void refresh();
  return { refresh: () => void refresh(), close: closeLook };
}
