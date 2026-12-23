// THE VOLUME RENDERING MODULE'S PANEL (Albula version 2, 2026-12-16; Ron: "Please port the volume rendering module from v1,
// so I could play with transfer functions"; VOLUME-RENDERING-PORT.md). Version 1's panel (render/demos/tf-editor.ts at the
// branch v1, registerTfEditor), its face and its Advanced as version 1 sorted them (2026-10-14, the module review's
// proposal 2, Ron: "yes"; "a small section for nontechnical users and an advanced section for the pro"):
//   the face: the volume, the preset, Shift, Show in 3D;
//   Advanced (folded, open as the person left it): Colors and Opacity, the three lights and their four sliders with
//   version 1's warning, the opacity curve with its zoom, Reset to preset.
// Not here (VOLUME-RENDERING-PORT.md, "Left out for now"): Review presets… (pictures of the scan with each preset) and the
// colorized volume.
//
// EVERY CHANGE GOES THROUGH THE CORE, to the scan's display settings (core/kinds.ts transferColors and the rest): a preset,
// a point added or removed, a light, Reset, Show in 3D are one change each (core.setAppearance); a slider or a point dragged
// is one drag (core.beginDrag): drawn at once, one line in the record at release. What is drawn is the core's
// (core/volume/transfer-look.ts). The panel follows every change of the chosen scan's display (core.watchAppearance),
// in place: a redraw of the whole panel would replace a slider under the pointer (version 1: "a control replaced between
// press and release does nothing").

import type { AppShell } from "../../core/frame/frame.ts";
import type { Core, Drag } from "../../core/core.ts";
import type { DisplayData, ScanData } from "../../core/kinds.ts";
import type { Keys } from "../../core/keys.ts";
import { keysHtml } from "../../core/frame/keys-box.ts";
import { isShownFrame, frameChosen } from "../../core/series-info.ts";
import { SERIES_INFO } from "../../core/kinds.ts";
import { type Transfer, transferOf } from "../../core/volume/transfer.ts";
import { IN3D_VOLUME } from "../../core/volume/transfer-look.ts";
import type { PageCatalog } from "../../page/catalog.ts";
import { CT_VR_PRESETS, LIGHT_PRESETS, lightPresetOf, presetOf } from "./presets.ts";
import { type Curve, colorsShifted, gained, lightWarning, patchOf, presetCurve, shiftReach, shifted, withoutPoint, withPoint, withPointMoved } from "./transfer.ts";
import { type CurveCanvas, H, mountCurve, W, ZH } from "./curve.ts";
import { openVrPresetMenu, type VrPresetItem } from "./preset-pictures.ts";
import { transferPreviews } from "../../core/volume/transfer-preview.ts";

/** The scans open now, as the page's catalog gives Scenes' service (as sequences/page/series-maker.ts takes it). */
export type ScansOpen = ReturnType<PageCatalog["the scans open now"]["run"]>;

/** The record's name for what this module does. */
export const BY = "Volume Rendering";
/** The holds this panel takes while it reads. */
const USER = "Volume Rendering panel";
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A preset's color ramp as a tile, where no picture of the volume can be made (version 1's fallback: "a grid of black squares
 *  is a picker that does not work"). */
function rampTile(p: (typeof CT_VR_PRESETS)[number]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 116;
  const g = c.getContext("2d");
  if (g) {
    const lo = p.colorTF[0][0], hi = p.colorTF[p.colorTF.length - 1][0];
    const grad = g.createLinearGradient(0, 116, 0, 0);
    for (const [v, r, gg, b] of p.colorTF) grad.addColorStop(Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1))), `rgb(${Math.round(r * 255)},${Math.round(gg * 255)},${Math.round(b * 255)})`);
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--sl-view-canvas").trim() || "#000000";
    g.fillRect(0, 0, 116, 116);
    g.fillStyle = grad;
    g.fillRect(28, 8, 60, 100);
  }
  return c;
}

export interface PanelOpts {
  core: Core;
  open: ScansOpen;
  /** Is this scan's scale Hounsfield units (a CT)? For the reach of Shift and Colors (register.ts). */
  hounsfield(scan: string): boolean;
  keys?: Keys;
}

export function registerVolumeRenderingPanel(shell: AppShell, o: PanelOpts): void {
  const { core, open } = o;
  o.keys?.add(BY, "the Volume Rendering module", [
    { keys: "Click on the curve", does: "add a point", tip: "A click on empty space in the opacity curve adds a point there" },
    { keys: "Drag a point", does: "move it", tip: "Drag a point of the opacity curve; it stops at its neighbors" },
    { keys: "Double-click a point", does: "remove it", tip: "Double-click a point of the opacity curve to take it away; two are always left" },
    { keys: "Drag under the curve", does: "zoom", tip: "Drag a handle of the bar under the curve to show part of it; drag the bar to move along; double-click to show all" },
  ]);
  let root: HTMLElement | undefined;
  let chosen = "";
  /** Each scan's In 3D before this panel turned Volume on (for Show in 3D off). */
  const before3D = new Map<string, number>();
  let advancedOpen = false;
  /** The zoom of the curve, per scan (version 1 kept one, which a second scan inherited). */
  const zooms = new Map<string, [number, number]>();
  let canvas: CurveCanvas | undefined, canvasFor = "";
  /** The drag open now (a slider or a point), and the curve it began from. */
  let drag: { d: Drag; base: Curve } | undefined;
  /** Opacity's base, kept across its drags until any other edit (version 1's gainBase: "so that going past 1 and back does
   *  not flatten the curve"). */
  let gainBase: Curve | undefined;
  /** Where Shift and Colors were left (version 1 slid by the difference from the last value). */
  let shiftAt = 0, colorsAt = 0, gainAt = 1;

  const scans = () => [...open.list().filter((s) => s.volume >= 0 && isShownFrame(core, s.scan)), ...open.stacks()];
  const listed = (id: string) => scans().find((x) => x.scan === (id ? frameChosen(core, id) : id));
  /** The chosen scan's display and the curve drawn now (the core's: its own, else the starting one). */
  const read = (id = chosen): { display: string; d: DisplayData; t: Transfer } | undefined => {
    const s = listed(id);
    if (!s) return undefined;
    const sc = core.use<ScanData>(s.scan, USER);
    const d = core.peek<DisplayData>(s.display);
    try {
      return sc && d ? { display: s.display, d, t: transferOf(core, s.scan, sc.data, d) } : undefined;
    } finally {
      if (sc) core.release(sc.hold);
    }
  };
  const curveOf = (t: Transfer): Curve => ({ colors: t.colors, opacities: t.opacities, light: t.light, preset: t.preset });
  const say = (s: string) => shell.setStatus(s);
  const write = (patch: Record<string, unknown>, what: string, keepGain = false) => {
    const now = read();
    if (!now) return false;
    if (!keepGain) { gainBase = undefined; gainAt = 1; }
    const r = core.setAppearance(now.display, patch, BY);
    if (!r.ok) say(`${what} was not applied: ${r.reason}`);
    return r.ok;
  };
  /** A drag begins on the chosen scan's curve (one line in the record at its release). */
  const begin = (): boolean => {
    if (drag) return true;
    const now = read();
    if (!now) return false;
    const d = core.beginDrag(now.display, BY);
    if (!d.ok) { say(`Not changed: ${d.reason}`); return false; }
    drag = { d, base: curveOf(now.t) };
    return true;
  };
  const moveTo = (c: Curve) => { if (drag) drag.d.move(patchOf(c)); };
  const release = () => { const d = drag; drag = undefined; d?.d.end(); };

  const render = () => {
    if (!root) return;
    if (drag) release();
    const list = scans();
    if (!list.some((s) => s.scan === chosen) && chosen && list.some((s) => s.scan === frameChosen(core, chosen))) chosen = frameChosen(core, chosen);
    if (!list.some((s) => s.scan === chosen)) chosen = list.find((s) => core.peek<DisplayData>(s.display)?.look3D === IN3D_VOLUME)?.scan ?? list[0]?.scan ?? "";
    const now = read();
    // The zoom of the curve drawn until now, kept for its scan.
    if (canvas) zooms.set(canvasFor, canvas.zoom);
    canvas = undefined;
    if (!now) {
      root.innerHTML = `<h2>Volume Rendering</h2><p class="sl-hint">Nothing is open to show in 3D.</p>`;
      return;
    }
    shiftAt = 0; colorsAt = 0; gainAt = gainBase ? gainAt : 1;
    const hu = o.hounsfield(chosen), reach = shiftReach(now.t.span, hu);
    root.innerHTML = `<h2>Volume Rendering</h2>`;
    const sec = shell.section(root, "Volume rendering", { open: true, band: "3d", note: list.length > 1 ? `${list.length} volumes` : "" });
    const r = (parent: HTMLElement, label: string, html: string, title = "") => {
      const c = shell.row(parent, label, { wide: true });
      c.innerHTML = html;
      if (title) c.title = title;
      return c;
    };
    r(sec, "Volume", `<select class="sl-vr-vol">${list.map((s) => `<option value="${esc(s.scan)}"${s.scan === chosen ? " selected" : ""}>${esc(open.nameOf(s.scan))}</option>`).join("")}</select>`, "Which open volume these settings are for");
    r(sec, "Preset", `<select class="sl-vr-preset"></select> <button type="button" class="sl-tool sl-vr-review" title="Every preset as a picture of this volume, in a window of its own; click one to use it">Review presets…</button>`, "How the volume is drawn in 3D: which values show, in which colors");
    r(sec, "Shift", `<input class="sl-vr-shift" type="range" min="${-reach}" max="${reach}" step="${reach >= 100 ? 1 : reach / 100}" value="0"> <span class="sl-vr-shiftv">0</span>`, "Slide the whole transfer function along the values, colors and opacity together");
    r(sec, "Show in 3D", `<button type="button" class="sl-tool sl-vr-on"></button>`, "Shows or hides this volume in 3D. Scenes › In 3D makes the same choice, among Off, Volume and Solid.");
    // ADVANCED: gray, folded at first, open as the person left it.
    const adv = shell.section(root, "Advanced", { open: advancedOpen, band: "none" });
    const fold = adv.closest("details");
    fold?.addEventListener("toggle", () => { advancedOpen = (fold as HTMLDetailsElement).open; });
    adv.insertAdjacentHTML("beforeend", `<h3>Colors and opacity</h3>`);
    r(adv, "Colors", `<input class="sl-vr-cshift" type="range" min="${-reach}" max="${reach}" step="${reach >= 100 ? 1 : reach / 100}" value="0"> <span class="sl-vr-cshiftv">0</span>`, "Slide the color scale alone; the opacity points stay");
    r(adv, "Opacity", `<input class="sl-vr-gain" type="range" min="0" max="3" step="0.05" value="${gainAt}"> <span class="sl-vr-gainv">×${gainAt.toFixed(2)}</span>`, "Push the whole opacity curve up or down; a point at zero stays at zero");
    adv.insertAdjacentHTML("beforeend", `<h3 title="A light sets the sliders; drag to change them. Ambient is flat brightness everywhere, diffuse the directional light, specular the highlight.">Lighting</h3>`);
    r(adv, "Light", LIGHT_PRESETS.map((lp, i) => `<button type="button" class="sl-tool sl-vr-light" data-i="${i}" title="${esc(lp.why)}">${lp.name}</button>`).join(""), "Each choice sets the four sliders below");
    for (const [cls, label, min, max, step] of [["ka", "Ambient", 0, 1, 0.01], ["kd", "Diffuse", 0, 1, 0.01], ["ks", "Specular", 0, 1, 0.01], ["sp", "Shininess", 1, 64, 1]] as const) {
      r(adv, label, `<input class="sl-lt-${cls}" type="range" min="${min}" max="${max}" step="${step}"> <span class="sl-lt-${cls}v"></span>`);
    }
    adv.insertAdjacentHTML("beforeend", `<p class="sl-hint sl-lt-warn" style="color:var(--sl-warn)"></p>`);
    adv.insertAdjacentHTML("beforeend", `<h3 title="How see-through each value of the scan is: low on the curve is clear, high is solid.">Scalar opacity</h3>
      <canvas class="sl-tf-canvas" width="${W}" height="${H}" title="Drag a point to change its opacity, click empty space to add one, double-click a point to remove it. A point rings white when you are on it; it stops at its neighbors." style="width:100%;border:1px solid var(--sl-border);border-radius:4px;cursor:crosshair;touch-action:none"></canvas>
      <canvas class="sl-tf-zoom" width="${W}" height="${ZH}" style="width:100%;display:block;margin-top:2px;touch-action:none" title="Drag a handle to zoom the curve to part of its range; drag the bar to pan; double-click to show all"></canvas>`);
    shell.actions(adv).innerHTML = `<button type="button" class="sl-tool sl-tf-reset" title="Put the curve back to its preset's own, undoing every edit">Reset to preset</button>`;

    const $ = <T extends HTMLElement>(q: string) => root!.querySelector(q) as T;
    $<HTMLSelectElement>(".sl-vr-vol").addEventListener("change", (e) => { chosen = (e.target as HTMLSelectElement).value; gainBase = undefined; render(); });
    $<HTMLSelectElement>(".sl-vr-preset").addEventListener("change", (e) => {
      const p = presetOf(Number((e.target as HTMLSelectElement).value));
      if (!p) return;
      // A PRESET COMES WITH THE RENDERING ON (version 1: "a preset with the rendering off is not a choice anyone makes").
      const was = read()?.d.look3D;
      if (was !== undefined && was !== IN3D_VOLUME) before3D.set(chosen, was);
      if (write({ ...patchOf(presetCurve(p)), look3D: IN3D_VOLUME }, "The preset")) say(`Volume rendering: ${p.label}${was === IN3D_VOLUME ? "" : ", shown in 3D"}`);
    });
    // REVIEW PRESETS… (version 1's, render/demos/tf-editor.ts at the branch v1: "Every preset as a picture of this volume";
    // Ron, 2026-12-16: built now, at run time; at import later). The volume shown in 3D first, as version 1 ("a preset with
    // the rendering off is not a choice anyone makes"); the pictures made by the 3D view at its camera now
    // (core/volume/transfer-preview.ts), nothing written; where none can be made, each preset's color ramp, as version 1.
    $<HTMLButtonElement>(".sl-vr-review").addEventListener("click", async () => {
      const now = read();
      if (!now) return;
      const scan = chosen;
      if (now.d.look3D !== IN3D_VOLUME) { before3D.set(scan, now.d.look3D ?? 0); write({ look3D: IN3D_VOLUME }, "Show in 3D", true); }
      say("Drawing each preset on this volume…");
      const curves = CT_VR_PRESETS.map((p) => presetCurve(p));
      let pics: (HTMLCanvasElement | null)[] = curves.map(() => null);
      // The 3D view makes the volume's field after the change above: asked again until it has (at most about 5 s).
      for (let i = 0; i < 25; i++) {
        pics = await transferPreviews(o.core, scan, curves, 116);
        if (pics.some(Boolean)) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      const items: VrPresetItem[] = CT_VR_PRESETS.map((p, i) => ({ name: p.id, label: p.label, canvas: pics[i] ?? rampTile(p) }));
      say(pics.some(Boolean) ? "Click a picture to use that preset" : "No 3D view shows this volume, so each preset is shown as its colors");
      openVrPresetMenu({ items, current: (read(scan) && presetShown(read(scan)!.t)?.id) ?? null, onPick: (id) => {
        const p = id === null ? undefined : presetOf(id);
        if (p && write({ ...patchOf(presetCurve(p)), look3D: IN3D_VOLUME }, "The preset")) say(`Volume rendering: ${p.label}`);
      } });
    });
    $<HTMLButtonElement>(".sl-vr-on").addEventListener("click", () => {
      const on = read()?.d.look3D !== IN3D_VOLUME;
      // OFF PUTS BACK WHAT WAS THERE (the compliance check of 2026-12-16, question 1; version 1 turned only the rendering
      // off): the scan's In 3D before Volume, as this panel saw it; else "not chosen", the default (Solid with a segmentation,
      // else Off). Off (1) always lost a segmentation's Solid.
      const now = read()?.d.look3D;
      if (on && now !== undefined && now !== IN3D_VOLUME) before3D.set(chosen, now);
      const back = before3D.get(chosen) ?? 0;
      if (write({ look3D: on ? IN3D_VOLUME : back }, "Show in 3D", true)) say(on ? "Volume rendering on" : "Volume rendering off");
    });
    // THE SLIDERS: a drag each, from the curve as it was when it began.
    const slider = (cls: string, apply: (base: Curve, v: number) => Curve, shown: (v: number) => string, at: () => number, setAt: (v: number) => void, keepGain = false) => {
      const el = $<HTMLInputElement>(`input.${cls}`);
      el.addEventListener("input", () => {
        const v = Number(el.value);
        if (!drag) { if (!keepGain) { gainBase = undefined; gainAt = 1; } if (!begin()) return; }
        moveTo(apply(drag!.base, v - at()));
        ($(`.${cls}v`) as HTMLElement).textContent = shown(v);
      });
      el.addEventListener("change", () => { setAt(Number(el.value)); release(); });
    };
    slider("sl-vr-shift", (b, d) => shifted(b, d), (v) => String(v), () => shiftAt, (v) => { shiftAt = v; });
    slider("sl-vr-cshift", (b, d) => colorsShifted(b, d), (v) => String(v), () => colorsAt, (v) => { colorsAt = v; });
    // Opacity multiplies the base kept across its drags (gainBase), not the curve at the drag's start.
    const gainEl = $<HTMLInputElement>("input.sl-vr-gain");
    gainEl.addEventListener("input", () => {
      const v = Number(gainEl.value);
      if (!drag) { const now = read(); if (!now) return; gainBase ??= curveOf(now.t); if (!begin()) return; }
      moveTo(gained(gainBase!, v));
      gainAt = v;
      ($(".sl-vr-gainv") as HTMLElement).textContent = `×${v.toFixed(2)}`;
    });
    gainEl.addEventListener("change", () => release());
    // THE LIGHT: a preset is one change; each slider a drag.
    root.querySelectorAll<HTMLButtonElement>("button.sl-vr-light").forEach((b) => b.addEventListener("click", () => {
      const lp = LIGHT_PRESETS[Number(b.dataset.i)];
      if (write({ transferLight: [...lp.shade] }, "The light", true)) say(`Lighting: ${lp.name}`);
    }));
    ([["ka", 0], ["kd", 1], ["ks", 2], ["sp", 3]] as const).forEach(([cls, i]) => {
      const el = $<HTMLInputElement>(`input.sl-lt-${cls}`);
      el.addEventListener("input", () => {
        if (!drag && !begin()) return;
        const l = [...drag!.base.light];
        l[i] = Number(el.value);
        drag!.d.move({ transferLight: l });
        paint();
      });
      el.addEventListener("change", () => release());
    });
    // THE CURVE.
    canvas = mountCurve($<HTMLCanvasElement>("canvas.sl-tf-canvas"), $<HTMLCanvasElement>("canvas.sl-tf-zoom"), {
      now: () => { const t = read()?.t; return { colors: t?.colors ?? [], opacities: t?.opacities ?? [] }; },
      axis: () => axisOf(read()?.t),
      add: (value, opacity) => { const t = read()?.t; if (t) write(patchOf({ ...curveOf(t), opacities: withPoint(t.opacities, value, opacity) }), "The point"); },
      grab: () => { gainBase = undefined; begin(); },
      move: (i, value, opacity) => { if (drag) moveTo({ ...drag.base, opacities: withPointMoved(read()?.t.opacities ?? drag.base.opacities, i, value, opacity, axisOf(read()?.t), hu ? 1 : 0) }); },
      release,
      remove: (i) => {
        const t = read()?.t;
        if (!t) return;
        const less = withoutPoint(t.opacities, i);
        if (!less) { say("A transfer function needs at least two points."); return; }
        write(patchOf({ ...curveOf(t), opacities: less }), "The point");
      },
    }, [...(zooms.get(chosen) ?? [0, 1])]);
    canvasFor = chosen;
    // RESET (Ron: "There is no reset."): the preset's own curve and light; else the starting curve (the module's or the
    // core's ramp): the display's own lists emptied.
    $<HTMLButtonElement>(".sl-tf-reset").addEventListener("click", () => {
      const t = read()?.t, p = t ? presetShown(t) : undefined;
      if (p) { if (write(patchOf(presetCurve(p)), "Reset")) say(`Curve reset to ${p.label}`); }
      else if (write({ transferColors: [], transferOpacities: [], transferLight: [], transferPreset: 0 }, "Reset")) say("Curve reset to its start");
    });
    paint();
  };

  /** THE AXIS OF THE CURVE: the span its colors are looked up over and every point, padded by Shift's reach so a shifted
   *  curve stays inside (version 1 pinned it to the preset's range at its choice: "a stable frame is what lets a shift be
   *  seen"; here the span is the stable frame). */
  const axisOf = (t: Transfer | undefined): [number, number] => {
    if (!t) return [-1000, 1000];
    const vals = [t.span[0], t.span[1]];
    for (let i = 0; i < t.opacities.length; i += 2) vals.push(t.opacities[i]);
    const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.02;
    return [lo - pad, hi + pad];
  };

  /** What the panel shows, from the chosen scan's display as it is now, in place. */
  const paint = () => {
    if (!root) return;
    const now = read();
    if (!now) return;
    const on = now.d.look3D === IN3D_VOLUME;
    const onBtn = root.querySelector(".sl-vr-on") as HTMLButtonElement | null;
    if (onBtn) { onBtn.textContent = on ? "on" : "off"; onBtn.setAttribute("aria-pressed", String(on)); }
    const sel = root.querySelector(".sl-vr-preset") as HTMLSelectElement | null;
    if (sel) {
      const p = presetShown(now.t);
      const first = p ? "" : `<option value="" selected disabled>${esc(now.t.kept ? "Its own curve" : "From its window and level")}</option>`;
      sel.innerHTML = first + CT_VR_PRESETS.map((x) => `<option value="${x.id}"${x.id === p?.id ? " selected" : ""}>${esc(x.label)}${x.id === p?.id && now.t.kept && !samePreset(now.t, x.id) ? " (edited)" : ""}</option>`).join("");
    }
    const i = lightPresetOf(now.t.light);
    root.querySelectorAll<HTMLButtonElement>("button.sl-vr-light").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.i) === i)));
    ([["ka", 0, 2], ["kd", 1, 2], ["ks", 2, 2], ["sp", 3, 0]] as const).forEach(([cls, k, dp]) => {
      const el = root!.querySelector(`input.sl-lt-${cls}`) as HTMLInputElement | null, num = root!.querySelector(`.sl-lt-${cls}v`) as HTMLElement | null;
      if (el && document.activeElement !== el) el.value = String(now.t.light[k]);
      if (num) num.textContent = now.t.light[k].toFixed(dp);
    });
    const warn = root.querySelector(".sl-lt-warn") as HTMLElement | null;
    if (warn) warn.textContent = lightWarning(now.t.light);
    canvas?.draw();
  };
  /** The preset a curve began from: its number, else (a scene saved by version 1 names its preset in words only) the preset
   *  whose colors and opacities it is. */
  const presetShown = (t: Transfer) => presetOf(t.preset) ?? (t.kept ? CT_VR_PRESETS.find((x) => samePreset(t, x.id, false)) : undefined);
  /** The curve is the preset's own, unedited (its light too, unless `light` is false). */
  const samePreset = (t: Transfer, id: number, light = true) => {
    const c = presetCurve(presetOf(id)!);
    const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
    return same(t.colors, c.colors) && same(t.opacities, c.opacities) && (!light || same(t.light, c.light));
  };

  // FOLLOWING: the chosen scan's display (from here, from Scenes' In 3D, from a scene opened) repaints in place; a scan
  // opened or closed, or a series' frames made, draws the panel again.
  core.watchAppearance((id) => {
    if (!root || shell.activePanel() !== "volume-rendering") return;
    if (listed(chosen)?.display === id) paint();
  });
  core.onListChange((_id, kind) => { if (kind === SERIES_INFO.name && shell.activePanel() === "volume-rendering") render(); });
  open.onChange(() => { if (shell.activePanel() === "volume-rendering") render(); });

  shell.registerPanel({
    id: "volume-rendering",
    title: "Volume Rendering",
    groups: ["Display"],
    order: 2,
    tip: "Show a volume in 3D, see-through: presets, colors, opacity, lighting",
    help: `<p>Shows a volume in 3D, see-through. Choose the volume and a <b>Preset</b>, or press <b>Review presets…</b> to see each one as a picture of this volume; <b>Shift</b> slides it along the
      values. <b>Show in 3D</b> turns it on or off; Scenes › In 3D › <b>Volume</b> does the same for each volume in its list
      (on a PET scan, there, the brightest value along each line of sight). A CT starts with <b>Soft Tissue (flesh)</b>; any other scan with a gray ramp from its own window and level.</p>
      <p><b>Advanced</b>: <b>Colors</b> slides the colors alone; <b>Opacity</b> pushes the whole curve up or down; the
      <b>Lighting</b>; and the opacity curve itself: click to add a point, drag a point, double-click to remove one. The
      bar under the curve zooms into part of it. <b>Reset to preset</b> undoes every edit.</p>
      <p>What is set is kept with the scene when it is saved. Nothing changes the scan's values.</p>
      <p><b>Not available yet:</b> pictures of the volume with each preset (Review presets) and the colorized volume.</p>
      <p><b>Mouse and keys</b></p>
      <div class="sl-hint">${keysHtml(o.keys?.linesFor(BY) ?? [])}</div>`,
    onShow: () => render(),
    mount(el) { root = el; render(); },
  });
}
