// SETTINGS, A WINDOW OPENED FROM THE TOOLBAR (Albula version 2; Ron, 2026-11-17, 11:30: "I am concerned about crowding the
// toolbar, but A is better than b": a window from a button at the right end of the toolbar, as version 1's Settings is a
// window (Ron, 2026-09-20: "In slicer it is not a module but a settings") and Slicer's Application Settings is). Sections
// down the left, as version 1's and Slicer's; a section appears when it has something to hold (version 1's rule).
// The core's: it reads and changes only the core's list of modules (core/modules.ts), and the core's look (the 3D
// background, the pictures' size: icon-size.ts).
//
// MODULES (Ron, 2026-11-10/11: a module switched off or on in Settings takes effect at the next start, with "Restart now";
// 2026-11-17, "A": switching off a module others need switches them off too, after the person is shown which; "A": Albula
// opens again in the same tab). Mockup: v2/mockups/settings-modules-2026-11-17.html. Slicer's modules list unchecks the
// modules that need one unchecked, without showing anything, and checking one checks the modules it needs directly
// (qSlicerModulesListView.cxx:490-521, read in the local source); showing which first is ours (Ron's "A"), and so is
// bringing back what is needed down the chain (critic 2026-11-17, qa/2026-11-17-module-switching.md finding 12).
// Before a restart the person is told that what is open closes, that work still running stops (finding 8), and what is not
// saved and would be lost (core/unsaved-work.ts; step 5 piece 4b, its critic's finding 3: the question came after the
// server had stopped); when what is not saved can be saved from here (the open scene), "Save, then restart" is offered
// first (step 5 piece 4c; DECISIONS 11-10/11), and a save that does not happen stops the restart.

import { type ModuleNow, modulesNow, restartNow, runningJobs, switchOff } from "../modules.ts";
import { openFloatingWindow } from "./floating-window.ts";
import { BACKGROUNDS, type BackgroundName } from "../background.ts";
import { background3D, onBackground3D, setBackground3D } from "../views/three-d-background.ts";
import { decorate } from "./pictures.ts";
import { ICON_SIZE_CHOICES, iconSize, setIconSize } from "./icon-size.ts";
import { leaveWithoutAsking, saveUnsavedWork, unsavedWork, unsavedWorkWithoutSave } from "../unsaved-work.ts";
import type { SettingsPlace } from "../settings-place.ts";
import { choiceOfValue, setStartChoice, startChoice, startMenu } from "./start-module.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The Settings button, put into `toolbar`; a click opens the window (one at a time). */
/** `place`: the modules' rows (core/settings-place.ts; step 6 piece 4), shown on their pages after the core's own. */
/** `panels`: the modules in the module picker now, in its order (the frame's pickerPanels), for "Startup module". */
export function mountSettingsButton(toolbar: HTMLElement, place?: SettingsPlace, panels?: () => { id: string; title: string }[]): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "sl-tool sl-bar-ico";
  b.textContent = "Settings";
  b.title = "Settings: which modules run, and Albula's other choices";
  decorate(b, "settings", { only: true });
  let open: { close(): void } | undefined;
  b.addEventListener("click", () => {
    if (open) return;
    open = openSettings(() => { open = undefined; }, place, panels);
  });
  // ⌘COMMA OPENS IT (version 1's, its slicer-app.ts; step 5 piece 4b; on another computer Ctrl+comma), from anywhere but
  // while typing. In a browser the browser may take the key for its own settings first; the app's window passes it.
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "," || !(mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) || e.shiftKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector(".sl-modal")) return; // a question in the middle is answered first
    e.preventDefault();
    if (!open) open = openSettings(() => { open = undefined; }, place, panels);
  });
  toolbar.append(b);
  return b;
}

/** The window: Modules, the 3D view (version 1's page of that name; step 4, Ron, 2026-11-18: the background "would
 *  naturally fit in settings"), and Appearance (Slicer's page of that name: the pictures' size, Ron, 2026-11-20). */
function openSettings(onClose: () => void, place?: SettingsPlace, panels?: () => { id: string; title: string }[]): { close(): void } {
  let stopBg: (() => void) | undefined;
  const w = openFloatingWindow({ title: "Settings", size: { w: 640, h: 440 }, onClose: () => { stopBg?.(); onClose(); } });
  const body = document.createElement("div");
  body.className = "sl-settings";
  body.innerHTML = `<nav class="sl-settings-nav"><button type="button" class="sl-settings-tab" data-page="modules" aria-current="page">Modules</button><button type="button" class="sl-settings-tab" data-page="view3d">3D view</button><button type="button" class="sl-settings-tab" data-page="appearance">Appearance</button></nav>
    <section class="sl-settings-page sl-settings-appearance" hidden><h2>Appearance</h2>
      <label class="sl-settings-row" title="How big the icons on the buttons and in the menus are. It changes at once, and is kept for the next time.">
        <span class="sl-settings-name">Icon size</span>
        <select class="sl-settings-icons">${ICON_SIZE_CHOICES.map((c) => `<option value="${c.px}">${esc(c.words)}</option>`).join("")}</select>
      </label>
      <p class="sl-hint sl-settings-icons-said" hidden></p>
    </section>
    <section class="sl-settings-page sl-settings-view3d" hidden><h2>3D view</h2>
      <label class="sl-settings-row" title="What is behind the anatomy in every 3D view: light blue, black or white. It changes at once, and is kept for the next time. A single 3D view can be given another in its own settings.">
        <span class="sl-settings-name">Background</span>
        <select class="sl-settings-bg">${(Object.keys(BACKGROUNDS) as BackgroundName[]).map((k) => `<option value="${esc(k)}">${esc(BACKGROUNDS[k].label)}</option>`).join("")}</select>
      </label>
    </section>
    <section class="sl-settings-page sl-settings-modules"><h2 title="A module you switch off stops when Albula starts again. If other modules need it, you are asked first, and they stop too.">Modules</h2>
      <label class="sl-settings-row sl-settings-start-row" title="The module Albula opens when it starts.">
        <span class="sl-settings-name">Startup module</span>
        <select class="sl-settings-start"></select>
      </label>
      <p class="sl-hint sl-settings-start-said" hidden></p>
      <div class="sl-settings-list"></div>
      <div class="sl-settings-pending" hidden><span></span><button type="button" class="sl-primary">Restart now</button></div>
      <div class="sl-settings-sheet" hidden role="alertdialog"></div>
    </section>`;
  w.box.appendChild(body);
  // THE MODULES' ROWS (core/settings-place.ts), after the core's own on each page; and the modules' own pages, after the
  // core's (Slicer's way: a module's page of its own, as its Segmentations module's).
  for (const page of ["appearance", "view3d"] as const) {
    const host = body.querySelector(`.sl-settings-${page}`) as HTMLElement;
    for (const r of place?.rows(page) ?? []) host.appendChild(r.make());
  }
  const nav = body.querySelector(".sl-settings-nav") as HTMLElement;
  (place?.pages() ?? []).forEach((p, i) => {
    const key = `module-${i}`;
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "sl-settings-tab";
    tab.dataset.page = key;
    tab.textContent = p.title;
    nav.appendChild(tab);
    const section = document.createElement("section");
    section.className = "sl-settings-page sl-settings-module-page";
    section.dataset.page = key;
    section.hidden = true;
    const h = document.createElement("h2");
    h.textContent = p.title;
    section.append(h, p.make());
    body.appendChild(section);
  });
  // THE PAGES, one shown at a time (version 1's navigation down the left).
  const show = (page: string) => {
    body.querySelectorAll<HTMLButtonElement>(".sl-settings-tab").forEach((b) => { if (b.dataset.page === page) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    (body.querySelector(".sl-settings-modules") as HTMLElement).hidden = page !== "modules";
    (body.querySelector(".sl-settings-view3d") as HTMLElement).hidden = page !== "view3d";
    (body.querySelector(".sl-settings-appearance") as HTMLElement).hidden = page !== "appearance";
    body.querySelectorAll<HTMLElement>(".sl-settings-module-page").forEach((s) => { s.hidden = s.dataset.page !== page; });
  };
  body.querySelectorAll<HTMLButtonElement>(".sl-settings-tab").forEach((b) => b.addEventListener("click", () => show(b.dataset.page!)));
  const bgSel = body.querySelector(".sl-settings-bg") as HTMLSelectElement;
  bgSel.value = background3D();
  bgSel.addEventListener("change", () => setBackground3D(bgSel.value as BackgroundName));
  // Chosen for all 3D views in a view's own settings while this window is open: the menu follows (the settings' critic of
  // 2026-11-24, part 1, finding 2: it kept showing the old one). The stop is the window's close, below.
  stopBg = onBackground3D((n) => { bgSel.value = n; });
  const icSel = body.querySelector(".sl-settings-icons") as HTMLSelectElement, icSaid = body.querySelector(".sl-settings-icons-said") as HTMLElement;
  icSel.value = String(iconSize());
  icSel.addEventListener("change", async () => {
    const why = await setIconSize(Number(icSel.value));
    icSaid.hidden = !why;
    icSaid.textContent = why ?? "";
  });
  // THE MODULE ALBULA STARTS IN (start-module.ts; Ron, 2026-11-25; Slicer's "Default startup module:" on its Settings ›
  // Modules page): the first module (Welcome) unless another is chosen here, or the one used last (version 1's way).
  // It counts at the next start, and is kept in the settings file. The lines are the module picker's, in its order
  // (Slicer's menu there is its module picker's own); a module chosen and since switched off is shown by the name it had.
  const startSel = body.querySelector(".sl-settings-start") as HTMLSelectElement, startSaid = body.querySelector(".sl-settings-start-said") as HTMLElement;
  const all = panels?.() ?? [];
  const drawStart = () => {
    const m = startMenu(all, startChoice());
    (body.querySelector(".sl-settings-start-row") as HTMLElement).hidden = !m.options.length;
    startSel.innerHTML = m.options.map((o) => `<option value="${esc(o.value)}"${o.chosen ? " selected" : ""}>${esc(o.words)}</option>`).join("");
    return m;
  };
  const first = drawStart();
  if (first.gone !== undefined) { startSaid.hidden = false; startSaid.textContent = `${first.gone} is not running, so Albula starts in ${all[0].title}.`; }
  startSel.addEventListener("change", async () => {
    const why = await setStartChoice(choiceOfValue(startSel.value, all, startChoice()));
    const m = drawStart();
    startSaid.hidden = !why && m.gone === undefined;
    startSaid.textContent = why ?? (m.gone !== undefined ? `${m.gone} is not running, so Albula starts in ${all[0].title}.` : "");
  });
  const list = body.querySelector(".sl-settings-list") as HTMLElement;
  const pending = body.querySelector(".sl-settings-pending") as HTMLElement;
  const sheet = body.querySelector(".sl-settings-sheet") as HTMLElement;
  let modules: ModuleNow[] = [];
  let restartable = false;
  const title = (id: string) => modules.find((m) => m.id === id)?.title ?? id;
  const names = (ids: string[]) => ids.map(title).join(" and ");

  const draw = () => {
    // ALWAYS ON (Ron, 2026-11-22, 19:32, "Always on, no switch"): listed like the others, without a switch.
    list.innerHTML = modules.map((m) => m.alwaysOn ? `<div class="sl-settings-row" title="Always on: every module may need it.">
        <span class="sl-settings-always" aria-hidden="true"></span><span class="sl-settings-name">${esc(m.title)}</span>
        <span class="sl-hint">always on</span>
      </div>` : `<label class="sl-settings-row${m.next ? "" : " off"}">
        <input type="checkbox" data-id="${esc(m.id)}" aria-label="${esc(m.title)}"${m.next ? " checked" : ""}><span class="sl-settings-name">${esc(m.title)}</span>
        <span class="sl-hint">${m.needs.length ? `needs ${esc(names(m.needs))}` : ""}</span>
      </label>`).join("");
    // What waits for the next start, and "Restart now" only where it can work (critic 2026-11-17, finding 10).
    const changed = modules.filter((m) => m.runs !== m.next);
    pending.hidden = !changed.length;
    (pending.lastElementChild as HTMLElement).hidden = !restartable;
    (pending.firstElementChild as HTMLElement).textContent = !changed.length ? ""
      : `${changed.map((m) => `${m.title} ${m.next ? "on" : "off"}`).join(", ")} when Albula starts again.${restartable ? "" : " Quit Albula and start it again for this."}`;
  };
  const say = (t: string) => { sheet.hidden = false; sheet.innerHTML = `<p>${esc(t)}</p><div class="sl-settings-acts"><button type="button" class="sl-tool" data-act="ok">OK</button></div>`; };

  // The list of modules switched off from the next start: those not on at the next start, as the server said them.
  const offNow = () => modules.filter((m) => !m.next).map((m) => m.id);
  // THE BOXES SHOW WHAT THE SERVER KEPT (critic 2026-11-17, finding 1: a refused change left the box as clicked): drawn
  // again from the server's answer, or as they were when it refused or did not answer.
  const keep = async (off: string[]) => {
    const r = await switchOff(off);
    if (r.ok) { modules = r.modules; restartable = r.restartable; }
    draw();
    if (!r.ok) say(r.why);
  };
  /** Every module needing `id`, down the chain, among those on at the next start. */
  const needing = (id: string) => {
    const out = new Set<string>();
    for (let more = true; more;) {
      more = false;
      for (const m of modules) if (m.next && !out.has(m.id) && m.id !== id && m.needs.some((n) => n === id || out.has(n))) { out.add(m.id); more = true; }
    }
    return modules.filter((m) => out.has(m.id)).map((m) => m.id);
  };
  /** Every module `id` needs, down the chain. */
  const needed = (id: string): string[] => {
    const out = new Set<string>();
    const walk = (x: string) => { for (const n of modules.find((m) => m.id === x)?.needs ?? []) if (!out.has(n)) { out.add(n); walk(n); } };
    walk(id);
    return [...out];
  };

  list.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement;
    const id = box.dataset.id;
    if (!id) return;
    if (box.checked) { void keep(offNow().filter((x) => x !== id && !needed(id).includes(x))); return; }
    const also = needing(id);
    if (!also.length) { void keep([...offNow(), id]); return; }
    box.checked = true;
    const all = [id, ...also];
    sheet.hidden = false;
    sheet.innerHTML = `<h3>Switch off ${esc(title(id))}?</h3>
      <p>${esc(names(also))} ${also.length > 1 ? "need" : "needs"} ${esc(title(id))}. Switching off ${esc(title(id))} also switches off ${esc(names(also))}, at the next start.</p>
      <div class="sl-settings-acts"><button type="button" class="sl-tool" data-act="cancel">Keep them on</button>
      <button type="button" class="sl-tool sl-primary" data-act="off" data-ids="${esc(all.join(" "))}">Switch off ${all.length === 2 ? "both" : `all ${all.length}`}</button></div>`;
  });
  sheet.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
    if (!t) return;
    if (t.dataset.act === "off") void keep([...new Set([...offNow(), ...(t.dataset.ids ?? "").split(" ")])]);
    const restart = () => {
      sheet.innerHTML = `<p>Albula is starting again. This tab shows it again in a moment.</p>`;
      leaveWithoutAsking(); // asked on the sheet above; the browser does not ask again after the server has stopped
      void restartNow().then((why) => { if (why) { leaveWithoutAsking(false); say(why); } });
    };
    if (t.dataset.act === "restart") { restart(); return; }
    if (t.dataset.act === "save-restart") {
      // "Saving first…" can be left (critic 2026-11-20, piece 4c, finding 6): Cancel there stops the restart; the save goes on.
      const mine = ++asked;
      sheet.innerHTML = `<p>Saving first…</p><div class="sl-settings-acts"><button type="button" class="sl-tool" data-act="cancel">Cancel</button></div>`;
      void saveUnsavedWork().then((left) => {
        if (mine !== asked) return;
        if (!left.length) { restart(); return; }
        // Not saved (refused, or the person said Cancel to a question): nothing restarts, and the sheet says why.
        sheet.innerHTML = `<h3>Restart Albula</h3><p><b>Not saved:</b> ${esc(left.join("; "))}. Nothing was restarted.</p>
          <div class="sl-settings-acts"><button type="button" class="sl-tool" data-act="cancel">Cancel</button>
          <button type="button" class="sl-tool" data-act="restart">Restart without saving</button></div>`;
      });
      return;
    }
    asked++; // a Save, then restart still under way does not restart any more
    sheet.hidden = true;
  });
  let asked = 0;
  pending.querySelector("button")!.addEventListener("click", async () => {
    const work = await runningJobs();
    const unsaved = unsavedWork();
    // What can be saved is offered; what cannot is said as lost (critic 2026-11-22, the AI result opened, finding 4).
    const lost = unsavedWorkWithoutSave();
    const savable = unsaved.length > lost.length;
    sheet.hidden = false;
    sheet.innerHTML = `<h3>Restart Albula</h3>
      <p>Albula stops and opens again in this tab. The scans open now are closed.${work.length ? ` Work still running stops: ${esc(work.join("; "))}.` : ""}</p>
      ${unsaved.length ? `<p><b>Not saved:</b> ${esc(unsaved.join("; "))}.${lost.length ? ` Lost on restarting, as nothing can save it yet: ${esc(lost.join("; "))}.` : ""}</p>` : ""}
      <div class="sl-settings-acts"><button type="button" class="sl-tool" data-act="cancel">Cancel</button>
      ${unsaved.length && savable
        ? `<button type="button" class="sl-tool" data-act="restart">Restart without saving</button>
      <button type="button" class="sl-tool sl-primary" data-act="save-restart">Save, then restart</button>`
        : `<button type="button" class="sl-tool sl-primary" data-act="restart">Restart now</button>`}</div>`;
  });

  void modulesNow().then((r) => { modules = r.modules; restartable = r.restartable; draw(); }, (e) => say((e as Error).message));
  return { close: w.close };
}
