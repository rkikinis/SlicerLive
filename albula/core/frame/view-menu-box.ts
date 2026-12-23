// THE RIGHT-CLICK MENU'S FACE, AT THE POINTER (Albula version 2, step 4 part 3). Page code, the core's: it shows the
// lines the modules give through the core's view menu (core/view-menu.ts).
//
// VERSION 1'S MENU, AS IT IS (render/name-cards-view.ts openViewMenu, its styles carried into frame.css as .sl-view-menu):
// lines with a label and an action, a heading line, a separator between sections; gone at Escape or a press anywhere
// else. Added for Slicer's presets line (qSlicerSubjectHierarchyVolumesPlugin.cxx:163-224): a line that opens a submenu
// (▶), at the pointer's resting on it or a click, to its right, or its left where the screen ends; a tick before the
// line in use (Slicer's checked preset).
//
// THE PRESS THAT CLOSES IT DOES NOTHING ELSE (critic 2026-11-18, finding 1: a left press on the image to close the menu
// also began a window and level drag): a left press outside the menu closes it and goes no further, nor does the click
// after it, as a Mac's menus behave. A right press outside closes it and goes on, so a right-click elsewhere opens the menu
// there. One menu at a time: opening it closes a list's menu (core/frame/row-actions.ts, finding 5). The window resized
// closes it.
//
// A RIGHT-CLICK, NOT A RIGHT-DRAG (Slicer's rule: a right-button click with no movement opens the menu,
// vtkMRMLSliceIntersectionWidget.cxx:235; a right-drag zooms, :200-201; version 1's, from its critic of 2026-10-02,
// findings 8-9): the menu opens at the release of a right press (the right button, or Control with the left, macOS's
// right-click) that did not move more than 2 pixels (version 1's allowance for a hand's tremor). It is decided by the
// press and the release themselves, not by when the browser sends its menu event, which differs between browsers (at the
// press, version 1's critic saw in Chrome on macOS; at the release elsewhere; what the app's WebKit sends was not
// observed: critic 2026-11-18, qa/2026-11-18-step-4-part-3.md finding 4). The browser's menu event is only stopped, and
// opens this menu itself only when no press came with it (a menu key). A release that never comes (this webview drops
// some: views.ts) is noticed at the next move with no button held, and nothing opens.

/** Opens a menu at a right-click on `el` (`open` gets where); a right-drag opens nothing. Gives back the function that
 *  stops it. */
export function onRightClick(el: HTMLElement, open: (clientX: number, clientY: number) => void): () => void {
  let press: { id: number; x: number; y: number; moved: boolean } | null = null;
  /** When the last right press ended: a menu event arriving just after it belongs to it (browsers that send it at the
   *  release). */
  let ended = -1e9;
  const stop = () => {
    press = null;
    removeEventListener("pointermove", move, true);
    removeEventListener("pointerup", up, true);
    removeEventListener("pointercancel", cancel, true);
  };
  const move = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    if ((e.buttons & 3) === 0) { stop(); ended = performance.now(); return; } // the release was missed: nothing opens
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 2) press.moved = true;
  };
  const up = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    const still = !press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= 2;
    stop();
    ended = performance.now();
    if (still) open(e.clientX, e.clientY);
  };
  const cancel = (e: PointerEvent) => { if (press && e.pointerId === press.id) { stop(); ended = performance.now(); } };
  const down = (e: PointerEvent) => {
    if (!(e.button === 2 || (e.button === 0 && e.ctrlKey))) return;
    stop();
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    addEventListener("pointermove", move, true);
    addEventListener("pointerup", up, true);
    addEventListener("pointercancel", cancel, true);
  };
  const menu = (e: MouseEvent) => {
    e.preventDefault();
    if (press || performance.now() - ended < 500) return; // decided by the press and its release
    open(e.clientX, e.clientY);
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("contextmenu", menu);
  return () => {
    stop();
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("contextmenu", menu);
  };
}

import type { ViewMenuItem } from "../view-menu.ts";

let closeOpen: (() => void) | null = null;

/** Closes the menu that is open, if one is. */
export function closeViewMenu(): void {
  closeOpen?.();
}

/** Opens the menu at the pointer: each section's lines, a separator between sections. Nothing when there are no lines. */
export function openViewMenu(x: number, y: number, sections: ViewMenuItem[][]): HTMLElement | null {
  closeViewMenu();
  document.querySelectorAll(".sl-row-menu").forEach((m) => m.remove()); // a list's menu: one menu at a time
  if (!sections.length) return null;
  const menus: HTMLElement[] = [];
  const close = () => {
    for (const m of menus) m.remove();
    menus.length = 0;
    removeEventListener("pointerdown", away, true);
    removeEventListener("keydown", esc, true);
    removeEventListener("blur", close);
    removeEventListener("resize", close);
    if (closeOpen === close) closeOpen = null;
  };
  const away = (e: PointerEvent) => {
    if (menus.some((m) => m.contains(e.target as Node))) return;
    close();
    if (e.button === 2 || (e.button === 0 && e.ctrlKey)) return; // a right-click elsewhere goes on and opens its menu
    // Swallowed, and the click it makes (a button pressed to close the menu is not pressed).
    e.preventDefault();
    e.stopPropagation();
    // It ends at the click it swallows, or at the next press (a press and release on two places makes no click).
    const swallow = (c: Event) => { c.preventDefault(); c.stopPropagation(); end(); };
    const next = (d: Event) => { if (d !== e) end(); };
    const end = () => { removeEventListener("click", swallow, true); removeEventListener("pointerdown", next, true); };
    addEventListener("click", swallow, true);
    addEventListener("pointerdown", next, true);
  };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };

  /** One menu box: its lines, placed at (x, y) or, for a submenu, beside the line that opens it. */
  const build = (items: ViewMenuItem[][], level: number, beside?: DOMRect): HTMLElement => {
    const m = document.createElement("div");
    m.className = "sl-view-menu";
    m.setAttribute("role", "menu");
    m.dataset.level = String(level);
    // Room for the tick before every line of a box that has one (finding 8).
    if (items.some((sec) => sec.some((it) => "checked" in it && it.checked))) m.classList.add("has-checks");
    let sub: HTMLElement | null = null;
    /** The submenu of this box closed, and the ones under it. */
    const closeSub = () => {
      if (!sub) return;
      for (const x of menus.splice(menus.indexOf(sub))) x.remove();
      sub = null;
      m.querySelectorAll(".it.open").forEach((x) => x.classList.remove("open"));
    };
    items.forEach((section, i) => {
      if (i > 0) { const s = document.createElement("div"); s.className = "sep"; m.appendChild(s); }
      for (const it of section) {
        const el = document.createElement("div");
        if ("heading" in it) { el.className = "hd2"; el.textContent = it.heading; m.appendChild(el); continue; }
        el.setAttribute("role", "menuitem");
        el.textContent = it.label;
        if ("submenu" in it) {
          el.className = "it has-sub";
          el.setAttribute("aria-haspopup", "menu");
          if (it.title) el.title = it.title;
          const openSub = () => {
            if (sub && el.classList.contains("open")) return;
            closeSub();
            el.classList.add("open");
            sub = build([it.submenu], level + 1, el.getBoundingClientRect());
          };
          el.addEventListener("pointerenter", openSub);
          el.addEventListener("click", openSub);
        } else {
          el.className = it.off ? "it off" : "it";
          if (it.checked) { el.classList.add("checked"); el.setAttribute("aria-checked", "true"); }
          const tip = it.off ?? it.title;
          if (tip) el.title = tip;
          // A line of this box rested on closes the submenu of another line.
          el.addEventListener("pointerenter", closeSub);
          if (!it.off) el.addEventListener("click", () => { close(); it.run(); });
        }
        m.appendChild(el);
      }
    });
    document.body.appendChild(m);
    menus.push(m);
    // On screen: at the pointer, or to the right of the line that opens it (to its left where the screen ends).
    const r = m.getBoundingClientRect();
    let left = beside ? beside.right - 2 : x, top = beside ? beside.top - 4 : y;
    if (beside && left + r.width > innerWidth - 4) left = beside.left - r.width + 2;
    m.style.left = `${Math.max(4, Math.min(left, innerWidth - r.width - 4))}px`;
    m.style.top = `${Math.max(4, Math.min(top, innerHeight - r.height - 4))}px`;
    return m;
  };
  const first = build(sections, 0);
  closeOpen = close;
  // Listened for at once: the menu opens at the right button's release (or at a menu key), so no press of the gesture that
  // opened it is still to come. (Version 1 waited a moment first; a press in that moment went past the menu, and a page
  // hidden or busy makes the moment a second or more: seen 2026-11-18 in the hidden check pane, a drag on the image just
  // after the menu opened changed the window.)
  addEventListener("pointerdown", away, true);
  addEventListener("keydown", esc, true);
  addEventListener("blur", close);
  addEventListener("resize", close);
  return first;
}
