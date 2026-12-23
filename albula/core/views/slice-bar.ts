// Albula version 2 core (step 3a, 2026-11-13): carried from version 1's render/demos/slice-controller.ts (at 200fe11),
// looking and working as today, with two changes so the core holds no anatomy: the heart's three planes and a Line
// markup's three planes are no longer written here; a module offers them as groups of planes of its own
// (`planeGroups`), and the cardiac and markups modules give them back when they move. The pictures come from the core's
// own set (frame/pictures.ts). Two type annotations were added for the browser types the core is checked with.
//
// Slice-view controller bar (W2) — the thin colored bar Slicer shows above each slice view: orientation,
// an offset slider (mm along the normal, from vtkMRMLSliceLogic::GetSliceOffsetRangeResolution), and a fit
// button. Plain DOM in the theme; a pure adapter supplies the data so it works over native sliceView nodes
// and over a Slicer peer's slice nodes alike. Reuses the app theme tokens (--sl-view-* per cell color).
import { decorate, iconsOn } from "../frame/pictures.ts";
import { GEAR_SVG } from "./gear-icon.ts";
import { mountViewPanel } from "./view-panel.ts";

/** A group of planes a module offers on the orientation menu (the heart's, a line's): shown after the body's three. */
export interface PlaneGroup { id: string; label: string; planes: { value: string; label: string; tip?: string }[] }

export interface SliceControllerAdapter {
  /** A view showing a projection through the whole body rather than a slice (a scout): its name for people, "Frontal" or
   *  "Lateral", shown in place of the plane chooser (Ron, 2026-12-12: "The scouts are an entire volume, not a slice ... I
   *  would call the view a frontal view"). None: a slice view as before. */
  projection?(): string | undefined;
  /** An anatomical axis, or a plane a module offers (`planeGroups`). */
  orientation(): string | null;
  offset(): number | null;
  range(): { min: number; max: number; step: number } | null;
  setOffset(mm: number): void;
  /** The slider's handle let go (its change): a run of setOffset ends there. */
  offsetDone?(): void;
  fit(): void;
  /** optional reformat: when present the orientation shows as a combo (Slicer's orientation menu). */
  setOrientation?(o: string): void;
  /** Planes the modules offer now (version 1: the heart's, while a chamber segmentation is loaded; each Line markup's
   *  three). Asked at every refresh, so a group comes and goes with what it needs. */
  planeGroups?(): PlaneGroup[];
  /** Slicer's Rotate to volume plane: the view turned to the scan's own slices nearest its plane (step 4 part 6). */
  rotateToVolume?(): void;
  /** optional "show this slice in the 3D view" (Slice Model / Drop-Slice) toggle + current state. */
  toggle3D?(): void;
  in3D?(): boolean;
  /** THE VIEW'S LAYERS, for the gear's panel: the images that can be shown, what is underneath, what is over it, and
   *  how strongly the one over it is drawn (0..1). `foreground` undefined: the view cannot yet draw one image over
   *  another, and the panel offers only the image. */
  layers?(): { images: { id: string; name: string }[]; background: string | null; foreground?: string | null; opacity: number };
  /** Change this view's layers, or every slice view's when `all`. `foreground: null` takes the one over it away. */
  setLayers?(change: { background?: string; foreground?: string | null; opacity?: number }, all: boolean): void;
  /** A See-through slider let go: the run of its changes ends there, one line in the record per drag (critic 2026-11-18,
   *  the gear rework, finding 8), as the slice handle's. */
  layersDone?(all: boolean): void;
  /** subscribe to external offset/geometry changes (scroll, jump) so the bar re-reads; returns unsubscribe */
  onChange(cb: () => void): () => void;
}

// The heart's planes in version 1's words (its slice-controller.ts ORIENT_LABEL), for a plane a saved scene names by its key.
const ORIENT_LABEL: Record<string, string> = { axial: "Axial", coronal: "Coronal", sagittal: "Sagittal", reformat: "Reformat", "short-axis": "Short axis", "four-chamber": "4-chamber", "two-chamber": "2-chamber" };

export interface SliceController { el: HTMLElement; refresh(): void; detach(): void; /** Closes this view's panel, unpinned (its view hidden by a layout). */ close(): void }

/** One for every slice view's gear: a layer change applies to all slice views (true) or to the view whose gear it is. */
let applyToAll = true;

/** Mount a controller bar as the first child of a slice cell element. `cellName` picks the accent color. `panelHost`: the
 *  module column, where the gear's panel opens (none: in the view, as before). */
export function mountSliceController(host: HTMLElement, cellName: string, a: SliceControllerAdapter, panelHost?: HTMLElement): SliceController {
  const bar = document.createElement("div");
  bar.className = "sl-slice-bar";
  bar.dataset.cell = cellName;
  const orientHtml = a.setOrientation
    ? `<select class="sl-slice-orient" aria-label="Slice orientation"><option value="axial">Axial</option><option value="sagittal">Sagittal</option><option value="coronal">Coronal</option></select>`
    : `<span class="sl-slice-orient"></span>`;
  bar.innerHTML = `
    ${orientHtml}<span class="sl-slice-orient sl-slice-projection" hidden title="A scout: the scanner's picture through the whole body, not a slice"></span>
    <input class="sl-slice-offset" type="range" step="any" aria-label="Slice offset">
    <span class="sl-slice-value"></span>
    <span class="sl-slice-see" hidden title="See-through: how much of the image underneath shows through the overlay"><span aria-hidden="true">◐</span><input type="range" min="0" max="100" step="5" aria-label="See-through"><span class="sl-slice-see-pc"></span></span>
    ${a.toggle3D ? `<button class="sl-slice-3d" title="Show this slice in 3D">3D</button>` : ""}
    <button class="sl-slice-fit sl-slice-gear" title="This view's settings: fit the image to the view, choose the scan shown, lay a second scan over it" aria-haspopup="true" aria-expanded="false">${GEAR_SVG}</button>`;
  host.appendChild(bar);
  const orient = bar.querySelector(".sl-slice-orient") as HTMLElement;
  if (a.setOrientation) (orient as HTMLSelectElement).addEventListener("change", (e) => { a.setOrientation!((e.target as HTMLSelectElement).value); });
  const slider = bar.querySelector(".sl-slice-offset") as HTMLInputElement;
  const value = bar.querySelector(".sl-slice-value") as HTMLElement;
  const fit = bar.querySelector(".sl-slice-fit") as HTMLButtonElement;
  const btn3d = bar.querySelector(".sl-slice-3d") as HTMLButtonElement | null;
  // SEE-THROUGH IN THE BAR while an overlay is shown: the control dragged while watching the image (the mockup's state 3);
  // the gear's own See-through holds the same value.
  const see = bar.querySelector(".sl-slice-see") as HTMLElement, seeIn = see.querySelector("input") as HTMLInputElement, seePc = see.querySelector(".sl-slice-see-pc") as HTMLElement;
  seeIn.addEventListener("input", () => { seePc.textContent = `${seeIn.value}%`; a.setLayers?.({ opacity: 1 - Number(seeIn.value) / 100 }, applyToAll); });
  // Its release ends the run (finding 8), at the document's pointerup below (it comes before the slider's change; critic's
  // rerun on 2ab6d43, R2); a press does not focus a slider in the app's WebKit, so the press is followed.
  let seePressed = false;
  seeIn.addEventListener("pointerdown", () => { seePressed = true; });
  // ICONS (render/demos/icon-set.ts, v2; Ron, 2026-11-08, the slice bars: "hers"): Wendy Plesniak's pictures for "show in 3D"
  // and the view's settings. Under v1 the word 3D and Albula's gear, as before.
  if (iconsOn()) {
    if (btn3d) decorate(btn3d, "sliceIn3d", { only: true });
    fit.innerHTML = ""; fit.textContent = "View settings"; decorate(fit, "sliceSettings", { only: true });
  }

  let editing = false;
  const refresh = () => {
    // The panel shows what the views show now, when layers change while it is open (critic, 2026-10-01, finding 12); not
    // while the mouse is pressed in it: a rebuild would take away the slider being dragged (a press does not focus a
    // slider in the app's WebKit; critic 2026-11-18, the gear rework, finding 1).
    if (!panel.hidden && !panelPressed && !panel.contains(document.activeElement)) drawPanel();
    if (editing) return;
    const o = a.orientation(), r = a.range(), off = a.offset();
    const projection = a.projection?.();
    const projEl = bar.querySelector(".sl-slice-projection") as HTMLElement;
    projEl.hidden = !projection;
    orient.hidden = !!projection;
    if (projection) projEl.textContent = projection;
    if (a.setOrientation) {
      const sel = orient as HTMLSelectElement;
      // THE MODULES' PLANES, one group each (version 1: the heart's, after a chamber segmentation; a Line markup's three,
      // Ron, 2026-09-25: "two markups … would define the axis"). Rebuilt only when the groups change.
      const groups = a.planeGroups?.() ?? [];
      const sig = groups.map((g) => `${g.id}:${g.label}:${g.planes.map((p) => p.value + "=" + p.label).join(",")}`).join("|");
      if (sel.dataset.groups !== sig) {
        sel.querySelectorAll("optgroup[data-group]").forEach((g) => g.remove());
        const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
        for (const g of groups) {
          sel.insertAdjacentHTML("beforeend", `<optgroup data-group="${esc(g.id)}" label="${esc(g.label)}">${g.planes.map((p) =>
            `<option value="${esc(p.value)}"${p.tip ? ` title="${esc(p.tip)}"` : ""}>${esc(p.label)}</option>`).join("")}</optgroup>`);
        }
        sel.dataset.groups = sig;
      }
      // A plane a module set (the head's frames): its own name, as an option of its own while it is shown.
      const known = o ? [...sel.options].some((op) => op.value === o && !op.dataset.custom) : true;
      sel.querySelectorAll<HTMLOptionElement>("option[data-custom]").forEach((op) => { if (op.value !== o) op.remove(); });
      if (o && !known && !sel.querySelector(`option[data-custom][value="${CSS.escape(o)}"]`)) {
        const op = document.createElement("option"); op.value = o; op.textContent = ORIENT_LABEL[o] ?? o; op.dataset.custom = "1"; op.title = o === "reformat" ? "A tilted plane: choose Axial, Sagittal or Coronal to go back to one" : "A named plane (one a scene saved, or a module set): its name stays while the plane is unchanged"; sel.prepend(op);
      }
      if (o) sel.value = o;
    } else orient.textContent = o ? ORIENT_LABEL[o] ?? o : "";
    const disabled = !r || off == null;
    slider.disabled = disabled;   // the gear stays: its panel holds more than Fit
    if (r) { slider.min = String(r.min); slider.max = String(r.max); slider.step = String(r.step > 0 ? r.step : "any"); }
    if (btn3d && a.in3D) btn3d.classList.toggle("sl-active", a.in3D());
    const L = a.layers?.();
    see.hidden = !L?.foreground;
    if (L?.foreground && !seePressed && document.activeElement !== seeIn) { const v = Math.round(100 * (1 - L.opacity)); seeIn.value = String(v); seePc.textContent = `${v}%`; }
    if (off != null) { slider.value = String(off); value.textContent = off.toFixed(1); }
    else value.textContent = "";
  };
  slider.addEventListener("input", () => { editing = true; const mm = Number(slider.value); value.textContent = mm.toFixed(1); a.setOffset(mm); });
  // The handle's release ends a run of moves (one line in the record per drag); a key's step also fires "change", and its
  // run ends when the keys rest (critic 2026-11-18, part 5e, finding 9).
  let pressed = false;
  slider.addEventListener("pointerdown", () => { pressed = true; });
  slider.addEventListener("change", () => { editing = false; if (pressed) a.offsetDone?.(); pressed = false; refresh(); });
  slider.addEventListener("pointerup", () => { editing = false; });
  btn3d?.addEventListener("click", () => { a.toggle3D?.(); refresh(); });

  // THE GEAR'S PANEL (Ron, 2026-10-01, on a mockup: "replace the fit to volume with a settings button which then
  // includes the fit to volume and the ability to select the two channels and transparency ... the average user will
  // need an interface"): Fit, the image, one over it, how much shows through, and whether the change is this view's or
  // every slice view's. THE SLICE VIEWS ARE PEERS (Ron, the same day: "all 2d viewers should be peers ... either tweaking
  // one or tweaking all"): that choice is ONE setting shared by every view's gear (applyToAll, at the top of this file), not a box each
  // panel keeps for itself.
  let panelPressed = false;
  /** The pointer let go: a See-through drag in the bar or the panel ends its run there, one line in the record. */
  const released = () => {
    if (seePressed || panelPressed) a.layersDone?.(applyToAll);
    panelPressed = false; seePressed = false;
  };
  document.addEventListener("pointerup", released, true);
  document.addEventListener("pointercancel", released, true);
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  // THE PANEL ITSELF (where it sits, its head with the pin and the x, how it opens and closes) is every view's
  // (view-panel.ts); its lines are the slice view's own, below.
  const vp = mountViewPanel({
    gear: fit, host, panelHost,
    // Named for its view: the orientation, and the view's own name where two views could give the same one (Red+, Slice4,
    // a view turned to another plane; finding 5), as Slicer's controller shows the view's label.
    name: () => {
      const o = a.orientation();
      const usual: Record<string, string> = { Red: "axial", Yellow: "sagittal", Green: "coronal" };
      return o && ORIENT_LABEL[o] ? `${ORIENT_LABEL[o]} view${usual[cellName] === o ? "" : ` (${cellName})`}` : `${cellName} view`;
    },
    content: () => {
      const L = a.layers?.();
      const opts = (sel: string | null, none: boolean) => (none ? `<option value="">None</option>` : "") +
        (L?.images ?? []).map((im) => `<option value="${esc(im.id)}"${im.id === sel ? " selected" : ""}>${esc(im.name)}</option>`).join("");
      const seeThrough = L ? Math.round(100 * (1 - L.opacity)) : 50;
      return `
      <button class="sl-slice-panel-fit" title="Center the image and fit it to this view">Fit to the image</button>
      ${a.rotateToVolume ? `<button class="sl-slice-panel-fit sl-sp-tovolume" title="Turn this view to the scan's own slices, as they were taken (for a scan taken at a tilt)">Rotate to volume plane</button>` : ""}
      ${L ? `<div class="sl-slice-panel-grid">
        <label>Image</label><select class="sl-sp-bg" title="The picture underneath">${L.background ? "" : `<option value="" disabled selected>Choose an image</option>`}${opts(L.background, false)}</select>
        ${L.foreground === undefined ? "" : `<label>Overlay</label><select class="sl-sp-fg" title="A second image drawn over the first (for example a color map over the anatomy)">${opts(L.foreground, true)}</select>
        <label>See-through</label><span class="sl-sp-op"><input type="range" min="0" max="100" step="5" value="${seeThrough}" title="How much of the image underneath shows through the one over it"${L.foreground ? "" : " disabled"}><span>${seeThrough}%</span></span>`}
      </div>
      <label class="sl-sp-all" title="On: a change here applies to every slice view. Off: to this view only. The same setting in every view's settings."><input type="checkbox"${applyToAll ? " checked" : ""}> All slice views</label>` : ""}`;
    },
    wire: (panel, drawPanel) => {
      (panel.querySelector(".sl-slice-panel-fit") as HTMLButtonElement).onclick = () => { a.fit(); refresh(); };
      const toVol = panel.querySelector(".sl-sp-tovolume") as HTMLButtonElement | null;
      if (toVol) toVol.onclick = () => { a.rotateToVolume?.(); refresh(); };
      const L = a.layers?.();
      if (!L) return;
      const bg = panel.querySelector(".sl-sp-bg") as HTMLSelectElement, fg = panel.querySelector(".sl-sp-fg") as HTMLSelectElement | null;
      const op = panel.querySelector(".sl-sp-op input") as HTMLInputElement, opv = panel.querySelector(".sl-sp-op span") as HTMLElement;
      const all = panel.querySelector(".sl-sp-all input") as HTMLInputElement;
      all.onchange = () => { applyToAll = all.checked; };
      bg.onchange = () => { a.setLayers?.({ background: bg.value }, applyToAll); drawPanel(); };
      if (!fg) return;
      fg.onchange = () => {
        // Something over the image with nothing showing would look like nothing happened: half, when it was off.
        const cur = a.layers?.()?.opacity ?? 0;
        a.setLayers?.({ foreground: fg.value || null, ...(fg.value && cur < 0.05 ? { opacity: 0.5 } : {}) }, applyToAll); drawPanel();
      };
      op.oninput = () => { opv.textContent = `${op.value}%`; a.setLayers?.({ opacity: 1 - Number(op.value) / 100 }, applyToAll); };
    },
  });
  const panel = vp.el;
  panel.addEventListener("pointerdown", () => { panelPressed = true; });
  const drawPanel = () => vp.redraw();
  const unsub = a.onChange(refresh);
  refresh();
  const close = () => vp.close();
  return {
    el: bar, refresh, close,
    detach() {
      unsub(); bar.remove(); vp.detach();
      document.removeEventListener("pointerup", released, true); document.removeEventListener("pointercancel", released, true);
    },
  };
}
