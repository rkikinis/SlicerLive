// THE LAYOUT MENU IN THE TOOLBAR (Albula version 2, step 4 part 5; Ron, 2026-11-17, 12:33, "B": it stays in step 4).
// Page code, the core's. Version 1's, as it was (render/demos/slicer-app.ts at the branch v1, "The LAYOUT chooser"): the same
// searchable picker as the module list, so the two pickers side by side behave alike (Ron: "All buttons of this kind
// should look and behave the same"); with pictures, the chosen layout's picture and a triangle, its name the tooltip;
// Slicer's layouts and pictures (layouts.ts, Wendy Plesniak's ViewerConfiguration icons). The choice is kept in the settings
// file, as version 1 kept it (`[Layout] id`; step 5 piece 4d, the core's address api/layout), and in this browser as well,
// for a window whose server does not keep it. The dragged boundary between the views (views.ts; 2026-11-21) is kept the
// same way, per layout, beside it.

import type { AppShell } from "../frame/frame.ts";
import { iconsOn, layoutIconHtml } from "../frame/pictures.ts";
import { LAYOUTS } from "./layouts.ts";
import type { Views } from "./views.ts";
import { keyed } from "../page-key.ts";

const KEY = "albula.layout";
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The layout remembered in this browser, if any. */
export function rememberedLayout(): number | undefined {
  try {
    const v = Number(localStorage.getItem(KEY));
    return LAYOUTS[v] ? v : undefined;
  } catch {
    return undefined; // a private window: not remembered
  }
}

/** The layout kept in the settings file, if one was chosen (the core's address; none when the server does not keep it). */
export async function settingsLayout(): Promise<number | undefined> {
  const r = await fetch(new URL("api/layout", location.href), { cache: "no-store" }).catch(() => undefined);
  const v = r?.ok ? (await r.json().catch(() => ({})) as { layout?: unknown }).layout : undefined;
  return typeof v === "number" && LAYOUTS[v] ? v : undefined;
}

/** The dragged boundaries between the views kept in the settings file, per layout (none when none was dragged, or the
 *  server does not keep them). */
export async function settingsSplits(): Promise<Record<number, number>> {
  const r = await fetch(new URL("api/layout", location.href), { cache: "no-store" }).catch(() => undefined);
  const v = r?.ok ? (await r.json().catch(() => ({})) as { splits?: unknown }).splits : undefined;
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k, f]) => LAYOUTS[Number(k)] && typeof f === "number").map(([k, f]) => [Number(k), f as number]));
}

/** A boundary dragged (or given back: none), kept in the settings file for the next start; said back when it could not be. */
export async function keepSplit(layout: number, at: number | undefined): Promise<string | undefined> {
  const r = await fetch(new URL("api/layout", location.href), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ split: { layout, ...(at === undefined ? {} : { at }) } }) })).catch(() => undefined);
  if (!r) return "Albula's server does not answer, so where the views were divided is not kept for the next start.";
  if (r.status === 404) return undefined;
  const b = await r.json().catch(() => ({})) as { ok?: boolean; why?: string };
  return b.ok ? undefined : b.why ?? `Where the views were divided is not kept for the next start (the server answered ${r.status}).`;
}

/** The layout chosen, kept in the settings file for the next start; said back when it could not be. */
async function keepLayout(id: number): Promise<string | undefined> {
  const r = await fetch(new URL("api/layout", location.href), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ layout: id }) })).catch(() => undefined);
  if (!r) return "Albula's server does not answer, so the layout is not kept for the next start.";
  if (r.status === 404) return undefined; // a server that does not keep it (the tests of single addresses): this browser does
  const b = await r.json().catch(() => ({})) as { ok?: boolean; why?: string };
  return b.ok ? undefined : b.why ?? `The layout is not kept for the next start (the server answered ${r.status}).`;
}

/** The menu, put at the start of the toolbar's right end (before Settings); beside it, for a layout of a pair, the button
 *  that switches to the other (Two Studies and Two Studies, Simple; Ron, 2026-12-15, the mockup approved: "one button beside
 *  the layout button", TRACKING-LIST 107). Hidden for every other layout. */
export function mountLayoutMenu(shell: AppShell, views: Views): HTMLElement {
  const host = document.createElement("div");
  host.className = "sl-module-picker sl-layout-picker";
  host.title = "Layout: how the views are arranged";
  shell.toolbar.prepend(host);
  let open = false, filter = "";
  const choose = (id: number) => {
    views.setLayout(id);
    try { localStorage.setItem(KEY, String(views.layout())); } catch { /* not remembered */ }
    void keepLayout(views.layout()).then((why) => { if (why) shell.setStatus(why); });
  };
  const pairBtn = document.createElement("button");
  pairBtn.type = "button";
  pairBtn.className = "sl-tool sl-bar-ico sl-layout-pair";
  host.after(pairBtn);
  const drawPair = () => {
    // RIGHT AFTER THE LAYOUT MENU (the mockup Ron approved: "one button beside the layout button"); the link switches are
    // put after the menu too, later (the critic of 2026-12-16, finding 7), so it is moved back next to it each time.
    if (host.nextElementSibling !== pairBtn) host.after(pairBtn);
    const other = LAYOUTS[LAYOUTS[views.layout()]?.pair ?? -1];
    pairBtn.hidden = !other;
    if (!other) return;
    const simpler = other.cells.length < LAYOUTS[views.layout()].cells.length;
    pairBtn.innerHTML = layoutIconHtml(other.name) || esc(other.name);
    pairBtn.title = simpler
      ? `${other.name}: a 3D view and an axial view in each row. Nothing is lost; this button switches back.`
      : `${other.name}: every view of each row again, as it was.`;
    pairBtn.setAttribute("aria-label", `Switch to ${other.name}`);
  };
  pairBtn.addEventListener("click", () => {
    const other = LAYOUTS[views.layout()]?.pair;
    if (other !== undefined && LAYOUTS[other]) { choose(other); draw(); }
  });
  // A scene or the button changing the layout: the menu shows it (its picture and tooltip) as well.
  views.onLayoutChange(() => { drawPair(); if (!open) draw(); });
  const draw = () => {
    host.innerHTML = "";
    shell.searchablePicker(host, {
      options: Object.values(LAYOUTS).map((l) => ({
        value: String(l.id), label: l.name,
        icon: iconsOn() ? (layoutIconHtml(l.name, "sl-pic-menu") || `<span class="sl-pic-none"></span>`) : undefined,
      })),
      iconButton: iconsOn(),
      selected: String(views.layout()),
      open,
      filter,
      placeholder: "",
      onOpenChange: (o) => { open = o; if (!o) filter = ""; draw(); },
      onFilterChange: (f) => { filter = f; draw(); },
      onSelect: (v) => {
        open = false;
        filter = "";
        choose(Number(v));
        draw();
      },
    });
  };
  draw();
  drawPair();
  setTimeout(drawPair, 0); // after the rest of the toolbar is mounted (the link switches)
  return host;
}
