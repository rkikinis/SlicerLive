// Albula version 2 core: THE 3D VIEW'S SETTINGS (step 6 piece 3b-2a, 2026-11-24). Ron, on the frozen app's cogwheel and
// its panel over the 3D view: "Make this look and behave like the settings icon in the 2d viewers. Review the panels
// themselves for compliance with the guidelines." "Remove unneeded things and add missing." The mockup
// (mockups/3d-view-settings-2026-11-24.html in version 2's folder), his word: "build the 3d settings panel as shown".
//
// The slice views' settings button at the right end of the 3D view's band; its panel is every view's (view-panel.ts: the
// top of the module column, the pin, the x, one panel at a time). This file draws the 3D view's own lines from the ROWS it
// is handed: on the face what is used often, the rest under Advanced, and "All 3D views" when the layout has two or more.
// The rows are the views' own (the look, the background) and those the page hands in for a module (the shading is the
// segmentations module's; the core imports no module). Page code; no module's.

import { GEAR_SVG } from "./gear-icon.ts";
import { decorate, iconsOn } from "../frame/pictures.ts";
import { mountViewPanel, type ViewPanel } from "./view-panel.ts";
import type { SettingRow } from "./three-d-settings-place.ts";

export interface ThreeDSettingsAdapter {
  /** The view's name for the panel's head: "3D view", or "3D view (3D 2)" beside another. */
  name(): string;
  /** The lines, asked at every drawing. */
  rows(): SettingRow[];
  /** Two or more 3D views are shown: the panel then asks whether a change is this view's or all. */
  several(): boolean;
  /** Told when anything a row shows may have changed; returns the stop. */
  onChange(cb: () => void): () => void;
}

export interface ThreeDSettings {
  /** The settings button. */
  gear: HTMLButtonElement;
  /** What the lines show may have changed elsewhere: the open panel follows, when no control of it is in use (then as
   *  soon as it is let go). `now`: at once, whatever is in use (the layout changed: the panel's name and its "All 3D
   *  views" box are no longer so). */
  refresh(now?: boolean): void;
  close(): void;
  detach(): void;
}

/** One for every 3D view's panel: a change applies to all 3D views (true) or to the view whose panel it is. As the slice
 *  views' "All slice views" (slice-bar.ts). */
let applyToAll = true;
/** Advanced open or closed, the same in every 3D view's panel while the window lives. */
let advancedOpen = false;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const EVERY = " The same in every 3D view.";

/** Adds the settings button to a 3D view's band (`bar`) and its panel. `host`: the view's cell. `panelHost`: the module
 *  column. */
export function mountThreeDSettings(bar: HTMLElement, host: HTMLElement, a: ThreeDSettingsAdapter, panelHost?: HTMLElement): ThreeDSettings {
  const gear = document.createElement("button");
  gear.type = "button";
  gear.className = "sl-tool sl-3d-bar-btn sl-3d-gear";
  gear.title = "This view's settings: how the anatomy looks, the background";
  gear.setAttribute("aria-haspopup", "true");
  gear.setAttribute("aria-expanded", "false");
  // The slice views' picture for the same thing (Wendy Plesniak's, core/frame/pictures.ts); without pictures, the gear.
  if (iconsOn()) { gear.setAttribute("aria-label", "View settings"); decorate(gear, "sliceSettings", { only: true }); }
  else gear.innerHTML = GEAR_SVG;
  bar.append(gear);

  const control = (r: SettingRow): string => {
    const now = r.value();
    if (r.as === "check") return `<input type="checkbox" class="sl-3s-in" data-row="${esc(r.id)}"${now === "1" ? " checked" : ""}>`;
    if (r.as === "menu") {
      return `<select class="sl-3s-in" data-row="${esc(r.id)}">${(r.choices ?? []).map((c) => `<option value="${esc(c.value)}" title="${esc(c.tip)}"${c.value === now ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select>`;
    }
    return `<span class="sl-3s-seg" role="group" aria-label="${esc(r.label)}">${(r.choices ?? []).map((c) =>
      `<button type="button" class="sl-tool sl-3s-in" data-row="${esc(r.id)}" data-value="${esc(c.value)}" title="${esc(c.tip)}" aria-pressed="${c.value === now}">${esc(c.label)}</button>`).join("")}</span>`;
  };
  const line = (r: SettingRow): string => {
    const tip = r.tip + (r.everyView && a.several() ? EVERY : "");
    // A check's label is the box's own (a press on the word ticks it); the others name the control beside them.
    return r.as === "check"
      ? `<label class="sl-3s-row sl-3s-${esc(r.id)} sl-3s-check" title="${esc(tip)}"><span>${esc(r.label)}</span>${control(r)}</label>`
      : `<div class="sl-3s-row sl-3s-${esc(r.id)}"><label title="${esc(tip)}">${esc(r.label)}</label>${control(r)}</div>`;
  };
  let vp: ViewPanel | undefined;
  vp = mountViewPanel({
    gear, host, panelHost,
    name: () => a.name(),
    content: () => {
      const rows = a.rows();
      const face = rows.filter((r) => !r.advanced), adv = rows.filter((r) => r.advanced);
      return `<div class="sl-3s">${face.map(line).join("")}
        ${adv.length ? `<details class="sl-3s-adv"${advancedOpen ? " open" : ""}><summary title="Settings you rarely need to change">Advanced</summary>${adv.map(line).join("")}</details>` : ""}
        ${a.several() ? `<label class="sl-sp-all" title="On: a change here applies to every 3D view. Off: to this view only. The same setting in every 3D view's panel."><input type="checkbox" class="sl-3s-all"${applyToAll ? " checked" : ""}> All 3D views</label>` : ""}</div>`;
    },
    wire: (panel, redraw) => {
      const rows = new Map(a.rows().map((r) => [r.id, r]));
      const set = (id: string | undefined, value: string) => {
        const r = id ? rows.get(id) : undefined;
        if (!r) return;
        // "All 3D views" holds while a layout shows one 3D view and the box is not drawn: unticked, a change stays this
        // view's, and a view the person set apart keeps what it has (the critic of 2026-11-24, part 1, finding 1: it was
        // rewritten while hidden).
        r.set(value, applyToAll || !!r.everyView);
        // The lines are drawn again with what is now so; the control used keeps the focus (a row of buttons: the one
        // now pressed).
        const had = panel.contains(document.activeElement);
        redraw();
        const q = `.sl-3s-in[data-row="${CSS.escape(r.id)}"]`;
        if (had) ((panel.querySelector(`${q}[aria-pressed="true"]`) ?? panel.querySelector(q)) as HTMLElement | null)?.focus();
      };
      for (const el of panel.querySelectorAll<HTMLElement>(".sl-3s-in")) {
        if (el instanceof HTMLInputElement) el.onchange = () => set(el.dataset.row, el.checked ? "1" : "0");
        else if (el instanceof HTMLSelectElement) el.onchange = () => set(el.dataset.row, el.value);
        else el.onclick = () => set(el.dataset.row, el.dataset.value ?? "");
      }
      const det = panel.querySelector(".sl-3s-adv") as HTMLDetailsElement | null;
      // Remembered at the press, before the browser's own toggle event (which comes later: a redraw between the two
      // opened it again; the critic, finding 12), and at the event, for the keyboard.
      if (det) {
        (det.querySelector("summary") as HTMLElement).onclick = () => { advancedOpen = !det.open; };
        det.ontoggle = () => { advancedOpen = det.open; };
      }
      const all = panel.querySelector(".sl-3s-all") as HTMLInputElement | null;
      if (all) all.onchange = () => { applyToAll = all.checked; };
    },
  });
  const panel = vp;
  panel.el.classList.add("sl-3d-panel");
  // What the rows show changed elsewhere (another view's panel with "All 3D views", Settings, a scene opened): the open
  // panel follows, but not under a control being used (the focus in it, or the mouse pressed in it: a press does not
  // focus a control in the app's WebKit, the slice panel's lesson). Then it follows as soon as the control is let go (the
  // critic of 2026-11-24, part 1, finding 6: the change was dropped for good).
  let pressed = false, stale = false;
  const inUse = () => pressed || (panel.el.contains(document.activeElement) && document.activeElement !== document.body);
  const refresh = (now = false) => {
    if (panel.el.hidden) { stale = false; return; }
    if (!now && inUse()) { stale = true; return; }
    stale = false;
    panel.redraw();
  };
  const catchUp = () => { if (stale && !inUse()) refresh(); };
  panel.el.addEventListener("pointerdown", () => { pressed = true; });
  const released = () => { if (!pressed) return; pressed = false; setTimeout(catchUp, 0); };
  document.addEventListener("pointerup", released, true);
  document.addEventListener("pointercancel", released, true);
  panel.el.addEventListener("focusout", () => setTimeout(catchUp, 0));
  const unsub = a.onChange(() => refresh());
  return {
    gear, refresh,
    close: () => panel.close(),
    detach() {
      unsub(); panel.detach(); gear.remove();
      document.removeEventListener("pointerup", released, true); document.removeEventListener("pointercancel", released, true);
    },
  };
}
