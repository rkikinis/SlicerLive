// THE WINDOW / LEVEL MODULE'S PANEL (Albula version 2, step 4, part 2a; Ron, 2026-11-17: 13:23 "A", the name "Window /
// Level" and the id "volumes"; 13:38 "A", version 1's eight presets as a numbered table; 13:56, the module and the
// presets on a slice view's right-click menu, the menu in part 3). Carried from version 1's panel
// (render/demos/volumes-panel.ts): which volume, a preset. ITS FACE IS SLICER'S (Ron, 2026-11-17, 20:39, "a"; Slicer's
// qMRMLWindowLevelWidget.ui): Auto / Manual / Manual Min/Max, one slider with two handles (the lowest and highest value
// shown), the window and level (or min and max) as numbers, "…" for the slider's own range. Its handles move as Slicer's:
// around a fixed level in Auto and Manual, each on its own in Manual Min/Max; its reach is Slicer's (the window's ends and
// a tenth of the window beyond, at least -600 to 600, widened to take in every window set). Advanced (part 2b, Ron 21:30
// and 21:47): the colors (version 1's tables, Ron between 22:25 and 22:28: "for now just use v1 LUT's"), Interpolate, the volume's facts;
// the threshold is on the panel's face under the presets (part 5b, Ron 2026-11-18: "A"; Slicer's Off / Manual / Auto).
//
// Every change goes through the core: a number typed, a preset, Auto are one change each (core.setAppearance); a slider
// dragged is one drag (core.beginDrag), shown at once, one line in the record at release. The panel follows every change
// of the scan's window and level, the mouse's drag in a view included (core.watchAppearance). The scans open come from
// the Scenes module, asked through the page's catalog.

import type { AppShell } from "../../core/frame/frame.ts";
import type { Core, Drag } from "../../core/core.ts";
import type { DisplayData, ScanData } from "../../core/kinds.ts";
import type { Views } from "../../core/views/views.ts";
import type { Keys } from "../../core/keys.ts";
import { keysHtml } from "../../core/frame/keys-box.ts";
import type { PageAsker } from "../../page/catalog.ts";
import { autoWindowLevel } from "./auto.ts";
import type { VolumesPageAsks } from "./declaration.ts";
import { presets } from "./presets.ts";
import { type RangeSlider, rangeSlider } from "./range-slider.ts";
import { armRegion } from "./region.ts";
import { colorTables } from "../../core/color-tables.ts";
import { fmtCount, fmtDims, fmtMm, volumeInfo } from "./volume-info.ts";
import { frameChosen, framesWith, isShownFrame } from "../../core/series-info.ts";
import { SERIES_INFO } from "../../core/kinds.ts";
import type { WindowLevelChoices } from "./menu.ts";

/** The type of a scan's stored values, in words. */
const dtypeOf = (v: ArrayBufferView): string =>
  v instanceof Int16Array ? "16-bit integer" : v instanceof Uint16Array ? "16-bit unsigned integer" : v instanceof Uint8Array ? "8-bit unsigned integer"
  : v instanceof Int8Array ? "8-bit integer" : v instanceof Float32Array ? "32-bit float" : v instanceof Int32Array ? "32-bit integer" : v instanceof Uint32Array ? "32-bit unsigned integer" : "numbers";

/** The record's name for what this module does. */
const BY = "Window / Level";
/** The holds this panel takes while it reads. */
const USER = "Window / Level panel";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** A value for a person to read and type over: six significant digits, so a scan of values between 0 and 0.003 shows its
 *  own values and a CT's shows whole numbers (critic 2026-11-17, part 2, finding 6). */
const fmt = (x: number) => String(Number(x.toPrecision(6)));
/** The slider's reach for a window, as Slicer sets it when a volume is chosen (qMRMLWindowLevelWidget.cxx:383-396). */
const reachFor = (window: number, level: number): [number, number] => {
  const lo = level - window / 2, hi = level + window / 2;
  return window < 10 ? [lo - window * 0.1, hi + window * 0.1] : [Math.min(-600, lo - window * 0.1), Math.max(600, hi + window * 0.1)];
};

/** Registers the panel; it shows the scan in the axial view when it opens, else the first open scan. Gives back the
 *  panel's own Auto and presets for any open volume, for the slice views' right-click menu (menu.ts): the same presets
 *  doing the same thing (Ron, 2026-11-17, 13:56). */
export function registerWindowLevelPanel(shell: AppShell, o: { core: Core; views: Views; ask: PageAsker<VolumesPageAsks>; keys?: Keys }): WindowLevelChoices {
  // THE MOUSE AND KEYS THIS MODULE ANSWERS, given to the core's reminders (core/keys.ts; step 4 part 6; Ron, 2026-11-18:
  // "the cheatsheet is a service that modules and viewers should use") and shown under its controls by the shared part
  // (core/frame/keys-box.ts; MODULE-DESIGN-RULES, every tool shows its mouse and keys).
  o.keys?.add("Window / Level", "the Window / Level module", [
    { keys: "Left-drag in a slice view", does: "window and level", tip: "Drag right to widen the window, up to raise the level; on a colored line where another view's slice crosses, the drag moves that slice instead" },
    { keys: "Escape during the drag", does: "put it back", tip: "Press Escape before letting go: the window and level go back to what they were" },
    { keys: "Right-click in a slice view", does: "the presets", tip: "A right-click without moving opens the menu with the window and level presets" },
    { keys: "Arrow keys on a slider", does: "move a handle", tip: "Click a handle of a slider, then the arrow keys move it a step" },
    { keys: "Shift with the arrow keys", does: "a larger step", tip: "Hold Shift with the arrow keys for a larger step" },
  ]);
  const { core, views } = o;
  const open = o.ask("the scans open now", 7)();
  let root: HTMLElement | undefined;
  let chosen = "";
  let drag: Drag | undefined;

  // A SERIES ONCE, BY ITS FRAME CHOSEN, and what the panel remembers of it kept by the series, not by the frame, which
  // changes at every step (step 7 piece 1; STEP-7.md, R5-3): its modes, its slider's reach, its Auto values.
  const scans = () => open.list().filter((s) => s.volume >= 0 && isShownFrame(core, s.scan));
  // A STACK SHOWN (one contrast run, STACK-PLAN.md) is set through its first acquisition, whose window and level it is drawn
  // with (critic of the stack plan, finding 4), from the panel and from a view's right-click menu alike (code critic of
  // 2026-12-11, finding 2: the menu's presets were gone on every view showing a stack).
  const asPass = <T extends string | null | undefined>(id: T): T => (id ? open.stacks().find((t) => t.scan === id)?.stack?.of[0] ?? id : id) as T;
  class BySeries<V> extends Map<string, V> {
    override get(k: string) { return super.get(framesWith(core, k)[0]); }
    override set(k: string, v: V) { return super.set(framesWith(core, k)[0], v); }
    override has(k: string) { return super.has(framesWith(core, k)[0]); }
    override delete(k: string) { return super.delete(framesWith(core, k)[0]); }
  }
  // THE CHOSEN SERIES' FRAME SHOWN NOW, wherever the panel reads or writes its chosen scan (the critic of piece 2, finding 2:
  // after one step the chosen scan was no longer listed, and every control did nothing until the panel was drawn again).
  const listed = (id: string) => scans().find((x) => x.scan === (id ? frameChosen(core, id) : id));
  const read = (id: string) => {
    const s = listed(id);
    if (!s) return undefined;
    const sc = core.use<ScanData>(s.scan, USER), dp = core.use<DisplayData>(s.display, USER);
    try {
      return sc && dp ? { scan: s, scanData: sc.data, range: sc.data.range, voxels: sc.data.voxels, window: dp.data.window, level: dp.data.level, colorTable: dp.data.colorTable, interpolate: dp.data.interpolate,
        thresholdOn: dp.data.thresholdOn ?? 0, thresholdLower: dp.data.thresholdLower, thresholdUpper: dp.data.thresholdUpper } : undefined;
    } finally {
      if (sc) core.release(sc.hold);
      if (dp) core.release(dp.hold);
    }
  };
  const set = (patch: { window?: number; level?: number; colorTable?: number; interpolate?: number; thresholdOn?: number; thresholdLower?: number; thresholdUpper?: number }, what: string, id = chosen) => {
    const s = listed(id);
    if (!s) return;
    const r = core.setAppearance(s.display, patch, BY);
    if (!r.ok) shell.setStatus(`${what} was not applied: ${r.reason}`);
    views.refresh();
  };

  /** The face's mode, as Slicer's (qMRMLWindowLevelWidget.ui:34-47): Auto applied, numbers as window and level, or as
   *  min and max. The panel's, per scan, not saved: a manual change turns Auto into Manual, as in Slicer. */
  const modes = new BySeries<"auto" | "manual" | "minmax">();
  /** The slider's reach per scan: set as Slicer's when the scan is chosen, widened to take in every window set (Slicer,
   *  :421-423: "WindowLevelMinMax might have been set to values outside the current range"), or typed after "…". */
  const reach = new BySeries<[number, number]>();
  /** The scans whose "…" row is open. */
  const reachShown = new BySeries<true>();
  const widen = (id: string, window: number, level: number): [number, number] => {
    const r = reach.get(id) ?? reachFor(window, level);
    const w: [number, number] = [Math.min(r[0], level - window / 2), Math.max(r[1], level + window / 2)];
    reach.set(id, w);
    return w;
  };
  let slider: RangeSlider | undefined;
  /** The Advanced section open, as the person left it. */
  let advOpen = false;
  /** "Select region" armed: the function that disarms it. */
  let armed: (() => void) | undefined;
  /** What Auto last gave each scan: a value other than it means a change by hand, and Auto turns into Manual. */
  const lastAuto = new BySeries<{ window: number; level: number }>();
  /** A scan's mode, worked out from its values: Auto only while it still shows what Auto gave it, whatever changed it
   *  meanwhile and whether the panel was open or showed it (critic 2026-11-18, qa/2026-11-18-step-4-part-3.md finding 2:
   *  the menu's Automatic, then a drag, left the panel saying Auto). */
  const modeOf = (id: string, now: { window: number; level: number }): "auto" | "manual" | "minmax" => {
    const m = modes.get(id) ?? "manual";
    if (m !== "auto") return m;
    const was = lastAuto.get(id);
    if (was && Math.abs(was.window - now.window) < 1e-9 && Math.abs(was.level - now.level) < 1e-9) return "auto";
    modes.set(id, "manual");
    return "manual";
  };

  /** THE THRESHOLD'S MODE, as Slicer's face (qMRMLVolumeThresholdWidget: Auto, Manual, Off): the choice kept as chosen,
   *  as Slicer keeps its AutoThreshold (critic 2026-11-18, qa/2026-11-18-step-4-part-5ab.md finding 5: worked out from the
   *  values alone, Manual could not be chosen from Auto); Auto turns into Manual when the range is changed by hand. */
  const lastAutoThreshold = new BySeries<[number, number]>();
  const thresholdModes = new BySeries<"auto" | "manual">();
  const thresholdModeOf = (id: string, now: { thresholdOn: number; thresholdLower?: number; thresholdUpper?: number }): "auto" | "manual" | "off" => {
    if (now.thresholdOn !== 1) return "off";
    const a = lastAutoThreshold.get(id);
    const still = !!a && a[0] === now.thresholdLower && a[1] === now.thresholdUpper;
    const m = thresholdModes.get(id) ?? (still ? "auto" : "manual");
    if (m === "auto" && !still) { thresholdModes.set(id, "manual"); return "manual"; }
    return m;
  };
  /** The threshold's slider, and its drag through the core (one line in the record per drag, as the window's). */
  let thresholdSlider: RangeSlider | undefined;
  let thresholdDrag: Drag | undefined;
  const releaseThreshold = () => { const d = thresholdDrag; thresholdDrag = undefined; d?.end(); follow(""); };

  const render = () => {
    if (!root) return;
    // A slider drag the redraw would orphan ends here, so the core's drag is never left open (finding 7).
    if (drag) release();
    if (thresholdDrag) releaseThreshold();
    const list = scans();
    // The series chosen stays chosen while it plays: its frame chosen now (STEP-7.md, R5-3).
    if (!list.some((s) => s.scan === chosen) && chosen && list.some((s) => s.scan === frameChosen(core, chosen))) chosen = frameChosen(core, chosen);
    if (!list.some((s) => s.scan === chosen)) chosen = asPass(views.shown("Red")) ?? list[0]?.scan ?? "";
    const now = read(chosen);
    if (!now) {
      root.innerHTML = `<h2>Window / Level</h2><p class="sl-hint">Nothing is open to set the window and level of.</p>`;
      slider = undefined;
      return;
    }
    const mode = modeOf(chosen, now);
    const [bMin, bMax] = widen(chosen, now.window, now.level);
    root.innerHTML = `<h2>Window / Level</h2>`;
    const sec = shell.section(root, "Window / Level", { open: true, band: "3d", note: list.length > 1 ? `${list.length} volumes` : "" });
    const r = (label: string, html: string, title = "") => {
      const c = shell.row(sec, label, { wide: true });
      c.innerHTML = html;
      if (title) c.title = title;
      return c;
    };
    r("Volume", `<select class="sl-wl-vol">${list.map((s) => `<option value="${esc(s.scan)}"${s.scan === chosen ? " selected" : ""}>${esc(open.nameOf(s.scan))}</option>`).join("")}</select>`, "Which open volume these settings are for");
    r("Window/Level", `<select class="sl-wl-mode"><option value="auto"${mode === "auto" ? " selected" : ""}>Auto</option><option value="manual"${mode === "manual" ? " selected" : ""}>Manual</option><option value="minmax"${mode === "minmax" ? " selected" : ""}>Manual Min/Max</option></select>`,
      "Auto: from this volume's own values. Manual: as window and level. Manual Min/Max: as the lowest and highest value shown");
    // THE SLIDER: its two handles are the lowest and highest value shown (level -/+ half the window).
    const sl = r("", "", mode === "minmax" ? "Drag a handle for one end, the middle to move both" : "Drag a handle to widen or narrow the window around the level, the middle to move both");
    slider = rangeSlider({
      min: bMin, max: bMax, lo: now.level - now.window / 2, hi: now.level + now.window / 2, symmetric: mode !== "minmax",
      onInput: (a, b) => { modes.set(chosen, mode === "minmax" ? "minmax" : "manual"); slide(Math.max(b - a, 1e-6), (a + b) / 2); },
      onChange: () => release(),
    });
    sl.appendChild(slider.el);
    const numbers = mode === "minmax"
      ? `<label class="sl-wl-pair">Min <input class="sl-wl-a sl-num" type="number" step="any" value="${fmt(now.level - now.window / 2)}" title="The lowest value shown: black"></label> <label class="sl-wl-pair">Max <input class="sl-wl-b sl-num" type="number" step="any" value="${fmt(now.level + now.window / 2)}" title="The highest value shown: white"></label>`
      : `<label class="sl-wl-pair">W <input class="sl-wl-a sl-num" type="number" step="any" value="${fmt(now.window)}" title="The window: how wide a range of values is spread from black to white"></label> <label class="sl-wl-pair">L <input class="sl-wl-b sl-num" type="number" step="any" value="${fmt(now.level)}" title="The level: the value shown as mid-gray"></label>`;
    r("", `${numbers} <button type="button" class="sl-tool sl-wl-range" title="The slider's own range: from which value to which it reaches">…</button>`);
    const rangeRow = r("Slider", `<label class="sl-wl-pair">from <input class="sl-wl-rmin sl-num" type="number" step="any" value="${fmt(bMin)}"></label> <label class="sl-wl-pair">to <input class="sl-wl-rmax sl-num" type="number" step="any" value="${fmt(bMax)}"></label>`, "The slider's own range");
    (rangeRow.parentElement ?? rangeRow).hidden = !reachShown.has(chosen);
    // SELECT REGION (Ron, 20:39, "a"): arms the next drag in a slice view to draw a rectangle; pressed again, disarms.
    const acts = shell.actions(sec);
    acts.innerHTML = `<button type="button" class="sl-tool sl-wl-region${armed ? " sl-primary" : ""}" title="Draw a rectangle in a slice view: the window and level are set from the values in it. Escape, or this button again: nothing drawn">${armed ? "Draw a rectangle…" : "Select region"}</button>`;
    // THE MOUSE AND KEYS this module answers are in its Help (Ron, 2026-11-22: "conceptually keyboard short cut list is
    // help"; MODULE-DESIGN-RULES), not under its controls.
    r("Preset", `<select class="sl-wl-preset"><option value="">choose…</option>${presets().map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join("")}</select>`, "A window and level for a kind of tissue");
    // THE THRESHOLD (step 4 part 5b; its face as Slicer's, Ron 2026-11-17, 21:47; built in Albula's copy of Steve's slice
    // renderer, Ron 2026-11-18, "A"): Off, Manual or Auto, one slider with two handles over the volume's values, the two
    // ends as numbers. Values outside the range are see-through: what is underneath shows (for the image underneath, the
    // view's background; for an overlay, the image underneath).
    const tmode = thresholdModeOf(chosen, now);
    const [tMin, tMax] = now.range && now.range[1] > now.range[0] ? now.range : [bMin, bMax];
    const tLo = now.thresholdLower ?? tMin, tHi = now.thresholdUpper ?? tMax;
    r("Threshold", `<select class="sl-th-mode"><option value="off"${tmode === "off" ? " selected" : ""}>Off</option><option value="manual"${tmode === "manual" ? " selected" : ""}>Manual</option><option value="auto"${tmode === "auto" ? " selected" : ""}>Auto</option></select>`,
      "Off: every value shown. Manual or Auto: values outside the range are see-through, so what is underneath shows (Auto: the range from this volume's own values)");
    const tl = r("", "", "Drag a handle for one end of the range shown, the middle to move both");
    thresholdSlider = rangeSlider({
      min: Math.min(tMin, tLo), max: Math.max(tMax, tHi), lo: tLo, hi: tHi, symmetric: false,
      onInput: (lo, hi) => slideThreshold(lo, hi),
      onChange: () => releaseThreshold(),
    });
    tl.appendChild(thresholdSlider.el);
    const tn = r("", `<label class="sl-wl-pair">from <input class="sl-th-lo sl-num" type="number" step="any" value="${fmt(tLo)}" title="The lowest value shown; below it, see-through"></label> <label class="sl-wl-pair">to <input class="sl-th-hi sl-num" type="number" step="any" value="${fmt(tHi)}" title="The highest value shown; above it, see-through"></label>`);
    for (const row of [tl, tn]) { row.style.opacity = tmode === "off" ? "0.45" : ""; row.inert = tmode === "off"; }
    // ADVANCED (step 4, part 2b): the color table, Slicer's Interpolate, and the volume's facts. (The threshold is on the
    // face above, part 5b.)
    // Open or folded as the person left it, through every redraw of the panel.
    const adv = shell.section(root, "Advanced", { open: advOpen, band: "none" }); // gray: secondary, folded at first
    const fold = adv.closest("details");
    fold?.addEventListener("toggle", () => { advOpen = (fold as HTMLDetailsElement).open; });
    const ar = (label: string, html: string, title = "") => {
      const c = shell.row(adv, label, { wide: true });
      c.innerHTML = html;
      if (title) c.title = title;
      return c;
    };
    const table = now.colorTable ?? 0, interp = (now.interpolate ?? 1) !== 0;
    ar("Colors", `<select class="sl-wl-colors">${colorTables().map((t, i) => `<option value="${i}"${i === table ? " selected" : ""}>${esc(t.name)}</option>`).join("")}</select>`, "The colors the values are shown in, after the window and level");
    ar("Interpolate", `<label><input type="checkbox" class="sl-wl-interp"${interp ? " checked" : ""}> on</label>`, "On: the slice is drawn smoothly between voxels. Off: each voxel as a square, its own value");
    const info = volumeInfo(now.scanData.dims, now.scanData.ijkToRAS);
    const fact = (k: string, v: string, title = "") => `<div class="sl-row"${title ? ` title="${esc(title)}"` : ""}><label>${esc(k)}</label><span>${esc(v)}</span></div>`;
    adv.insertAdjacentHTML("beforeend", `<h3 class="sl-vol-info-h">Volume information</h3>
      ${fact("Dimensions", `${fmtDims(info.dims)} voxels`, "Voxels along each of the scan's three directions, in the order they were stored")}
      ${fact("Voxel size", `${fmtMm(info.spacing[0])} × ${fmtMm(info.spacing[1])} × ${fmtMm(info.spacing[2])} mm`, "The size of one voxel along each of those three directions")}
      ${fact("Voxels", fmtCount(info.voxels), "The dimensions multiplied")}
      ${fact("Extent", `${fmtMm(info.extentMm[0], 1)} × ${fmtMm(info.extentMm[1], 1)} × ${fmtMm(info.extentMm[2], 1)} mm`, "The scan's size along each of those three directions")}
      ${fact("Voxel volume", `${fmtMm(info.voxelMm3, 4)} mm³ · ${info.totalMl.toLocaleString("en-US", { maximumFractionDigits: 1 })} mL in all`, info.axisAligned ? "" : "An oblique grid: the voxel's volume is the parallelepiped its three steps span")}
      ${fact("Origin", `R ${fmtMm(info.origin[0], 1)} · A ${fmtMm(info.origin[1], 1)} · S ${fmtMm(info.origin[2], 1)} mm`, "Where voxel (0, 0, 0) is, in the patient's right, anterior, superior")}
      ${info.axisAligned ? "" : fact("Grid", "oblique: not aligned with the patient's axes")}
      ${fact("Stored as", dtypeOf(now.voxels), "The type of the stored values")}
      ${now.range ? fact("Values", `${fmt(now.range[0])} to ${fmt(now.range[1])}`, "The lowest and highest value in the volume") : ""}`);
    const $ = <T extends HTMLElement>(q: string) => root!.querySelector(q) as T;
    $<HTMLSelectElement>(".sl-wl-colors").addEventListener("change", (e) => set({ colorTable: Number((e.target as HTMLSelectElement).value) }, "The colors"));
    $<HTMLInputElement>(".sl-wl-interp").addEventListener("change", (e) => set({ interpolate: (e.target as HTMLInputElement).checked ? 1 : 0 }, "Interpolate"));
    $<HTMLButtonElement>(".sl-wl-region").addEventListener("click", () => {
      if (armed) { disarm("Select region ended: nothing drawn."); return; }
      armed = armRegion(core, views, { by: BY, nameOf: (scan) => open.nameOf(scan), done: (said) => { armed = undefined; shell.setStatus(said); render(); } });
      shell.setStatus("Draw a rectangle in a slice view: the window and level come from the values in it. Escape: nothing drawn.");
      render();
    });
    $<HTMLSelectElement>(".sl-wl-vol").addEventListener("change", (e) => {
      chosen = (e.target as HTMLSelectElement).value;
      reach.delete(chosen); // a volume chosen: the slider's reach set again from its window, as Slicer
      render();
    });
    $<HTMLSelectElement>(".sl-wl-mode").addEventListener("change", (e) => {
      const m = (e.target as HTMLSelectElement).value as "auto" | "manual" | "minmax";
      modes.set(chosen, m);
      if (m === "auto") auto(chosen);
      render();
    });
    $<HTMLSelectElement>(".sl-th-mode").addEventListener("change", (e) => {
      const m = (e.target as HTMLSelectElement).value;
      if (m === "off") set({ thresholdOn: 0 }, "The threshold");
      else if (m === "auto") { thresholdModes.set(chosen, "auto"); autoThreshold(chosen); }
      else {
        thresholdModes.set(chosen, "manual");
        // From Off, Slicer's Manual starts at the volume's whole range (qMRMLVolumeThresholdWidget.cxx:148-157); from Auto
        // it keeps the range shown.
        if (tmode === "off") set({ thresholdOn: 1, thresholdLower: tMin, thresholdUpper: tMax }, "The threshold");
        else set({ thresholdOn: 1 }, "The threshold");
      }
      render();
    });
    const tlo = $<HTMLInputElement>(".sl-th-lo"), thi = $<HTMLInputElement>(".sl-th-hi");
    const typedThreshold = () => {
      const lo = Number(tlo.value), hi = Number(thi.value);
      if (!(Number.isFinite(lo) && Number.isFinite(hi) && hi >= lo)) { shell.setStatus("The threshold: two numbers, the second not below the first."); render(); return; }
      thresholdModes.set(chosen, "manual");
      set({ thresholdOn: 1, thresholdLower: lo, thresholdUpper: hi }, "The threshold typed");
      render();
    };
    tlo.addEventListener("change", typedThreshold);
    thi.addEventListener("change", typedThreshold);
    $<HTMLSelectElement>(".sl-wl-preset").addEventListener("change", (e) => {
      const sel = e.target as HTMLSelectElement;
      preset(chosen, Number(sel.value));
      sel.value = "";
    });
    const a = $<HTMLInputElement>(".sl-wl-a"), b = $<HTMLInputElement>(".sl-wl-b");
    // A NUMBER TYPED changes that number alone; the other is the core's own value, never the one rounded on screen
    // (finding 6).
    const typed = (which: "a" | "b") => {
      const cur = read(chosen);
      if (!cur) return;
      const t = Number((which === "a" ? a : b).value);
      const x = which === "a" ? t : mode === "minmax" ? cur.level - cur.window / 2 : cur.window;
      const y = which === "b" ? t : mode === "minmax" ? cur.level + cur.window / 2 : cur.level;
      const wl = mode === "minmax" ? { window: y - x, level: (x + y) / 2 } : { window: x, level: y };
      if (!Number.isFinite(wl.window) || wl.window <= 0 || !Number.isFinite(wl.level)) {
        shell.setStatus(mode === "minmax" ? "Min and Max are numbers, Max above Min." : "Window and level are numbers, the window above 0.");
        render();
        return;
      }
      modes.set(chosen, mode === "minmax" ? "minmax" : "manual");
      set(wl, "The window and level typed");
    };
    a.addEventListener("change", () => typed("a"));
    b.addEventListener("change", () => typed("b"));
    $<HTMLButtonElement>(".sl-wl-range").addEventListener("click", () => {
      if (reachShown.has(chosen)) reachShown.delete(chosen); else reachShown.set(chosen, true);
      render();
    });
    const rmin = $<HTMLInputElement>(".sl-wl-rmin"), rmax = $<HTMLInputElement>(".sl-wl-rmax");
    const ranged = () => {
      const x = Number(rmin.value), y = Number(rmax.value);
      if (!(Number.isFinite(x) && Number.isFinite(y) && y > x)) { shell.setStatus("The slider's range: two numbers, the second above the first."); return; }
      const cur = read(chosen);
      reach.set(chosen, [x, y]);
      // As Slicer's, a reach narrower than the window shown is widened to take it in.
      const [p, q] = cur ? widen(chosen, cur.window, cur.level) : [x, y];
      slider?.setBounds(p, q);
      if (p !== x || q !== y) { rmin.value = fmt(p); rmax.value = fmt(q); shell.setStatus("The slider's range was widened to take in the window shown."); }
    };
    rmin.addEventListener("change", ranged);
    rmax.addEventListener("change", ranged);
  };

  // A SLIDER DRAGGED IS ONE DRAG through the core: begun at its first move, ended at the release, one line in the record.
  const slide = (window: number, level: number) => {
    const s = listed(chosen);
    if (!s) return;
    if (!drag) {
      const d = core.beginDrag(s.display, BY);
      if (!d.ok) { shell.setStatus(`Window and level were not changed: ${d.reason}`); return; }
      drag = d;
    }
    drag.move({ window, level });
    views.refresh();
  };
  const release = () => { const d = drag; drag = undefined; d?.end(); follow(""); };
  /** The threshold's slider dragged: one drag through the core, the threshold on. */
  const slideThreshold = (lo: number, hi: number) => {
    const s = listed(chosen);
    if (!s) return;
    if (!thresholdDrag) {
      const d = core.beginDrag(s.display, BY);
      if (!d.ok) { shell.setStatus(`The threshold was not changed: ${d.reason}`); return; }
      thresholdDrag = d;
    }
    thresholdModes.set(chosen, "manual");
    thresholdDrag.move({ thresholdOn: 1, thresholdLower: lo, thresholdUpper: hi });
    views.refresh();
  };
  /** Auto, Slicer's: the range Auto window and level would show (the 0.1% and 99.9% points of the values;
   *  vtkMRMLScalarVolumeDisplayNode::CalculateScalarAutoLevels sets both from the one range, :858-863). */
  const autoThreshold = (id: string) => {
    const v = read(id);
    if (!v) return;
    const wl = autoWindowLevel(v.voxels as Parameters<typeof autoWindowLevel>[0]);
    const range: [number, number] = [wl.level - wl.window / 2, wl.level + wl.window / 2];
    lastAutoThreshold.set(id, range);
    set({ thresholdOn: 1, thresholdLower: range[0], thresholdUpper: range[1] }, "Auto threshold", id);
    shell.setStatus(`Threshold Auto: ${fmt(range[0])} to ${fmt(range[1])}, from ${id === chosen ? "this volume's" : `${open.nameOf(id)}'s`} values`);
  };
  /** Ends Select region, saying so. */
  const disarm = (said: string) => {
    if (!armed) return;
    const off = armed;
    armed = undefined;
    off();
    shell.setStatus(said);
    render();
  };
  /** Auto, Slicer's (vtkMRMLScalarVolumeDisplayNode::CalculateAutoLevels), for scan `id`: one change through the core. */
  const auto = (id: string) => {
    const v = read(id);
    if (!v) return;
    const t = performance.now();
    const wl = autoWindowLevel(v.voxels as Parameters<typeof autoWindowLevel>[0]);
    lastAuto.set(id, wl);
    set(wl, "Auto", id);
    shell.setStatus(`Auto: window ${fmt(wl.window)}, level ${fmt(wl.level)}, from ${id === chosen ? "this volume's" : `${open.nameOf(id)}'s`} values (${Math.round(performance.now() - t)} ms)`);
  };
  /** A preset, for scan `id`: one change through the core; Auto turns into Manual (Min/Max stays), as in Slicer. */
  const preset = (id: string, i: number) => {
    const p = presets()[i];
    if (!p) return;
    modes.set(id, modes.get(id) === "minmax" ? "minmax" : "manual");
    set({ window: p.window, level: p.level }, `The preset ${p.name}`, id);
  };

  // The panel follows every change of the chosen scan's window and level (the mouse's drag in a view, a preset), and
  // the scans open.
  const follow = (id: string) => {
    // Not during a slider's drag: a redraw would end it (finding 3: the threshold's drag stopped after its first move).
    if (!root?.isConnected || drag || thresholdDrag) return;
    const s = listed(chosen);
    if (!s || (id && s.display !== id)) return;
    const now = read(chosen);
    if (!now) return;
    const [p, q] = widen(chosen, now.window, now.level);
    slider?.setBounds(p, q);
    slider?.set(now.level - now.window / 2, now.level + now.window / 2);
    // A change by hand (a drag in a view, a handle, a number) turns Auto into Manual, as in Slicer.
    modeOf(chosen, now);
    const sel = root.querySelector(".sl-wl-mode") as HTMLSelectElement | null;
    if (sel) sel.value = modes.get(chosen) ?? "manual";
    const minmax = (modes.get(chosen) ?? "manual") === "minmax";
    const a = root.querySelector(".sl-wl-a") as HTMLInputElement | null, b = root.querySelector(".sl-wl-b") as HTMLInputElement | null;
    if (a && document.activeElement !== a) a.value = fmt(minmax ? now.level - now.window / 2 : now.window);
    if (b && document.activeElement !== b) b.value = fmt(minmax ? now.level + now.window / 2 : now.level);
    // The threshold's controls follow too (a change from elsewhere: the same panel's numbers, a later module).
    if (!thresholdDrag && now.thresholdLower !== undefined && now.thresholdUpper !== undefined) {
      thresholdSlider?.set(now.thresholdLower, now.thresholdUpper);
      const lo = root.querySelector(".sl-th-lo") as HTMLInputElement | null, hi = root.querySelector(".sl-th-hi") as HTMLInputElement | null;
      if (lo && document.activeElement !== lo) lo.value = fmt(now.thresholdLower);
      if (hi && document.activeElement !== hi) hi.value = fmt(now.thresholdUpper);
    }
    const tsel = root.querySelector(".sl-th-mode") as HTMLSelectElement | null;
    if (tsel && tsel.value !== thresholdModeOf(chosen, now)) render();
  };
  core.watchAppearance(follow);
  // A series' information made or let go: its frames shown once (it may come after the list's own notice: STEP-7.md, R6-2).
  core.onListChange((_id, kind) => { if (kind === SERIES_INFO.name) render(); });
  open.onChange(() => {
    if (armed && !scans().length) disarm("Select region ended: nothing is open.");
    render();
  });
  // Another module chosen: Select region ends, so a left-drag elsewhere is window and level again (finding 4c).
  shell.moduleHistory.onChange(() => { if (armed && shell.activePanel() !== "volumes") disarm("Select region ended: another module was chosen."); });

  shell.registerPanel({
    id: "volumes",
    title: "Window / Level",
    groups: ["Display"],
    order: 1,
    icon: "MouseModes/SlicerWindowLevel.svg",
    tip: "How a volume is shown in the slices: window and level, presets, Auto",
    help: `<p>How a volume looks in the slice views. A series in time is one volume here: what is set holds for every frame.
      Choose the volume, then a <b>Preset</b>, or set <b>Window</b> and
      <b>Level</b>; <b>Auto</b> takes them from the volume's own values. A plain left-drag in any slice view changes them
      too: right widens the window, up raises the level; Escape during the drag puts it back.</p>
      <p><b>Select region</b>, then drag a rectangle in a slice view: the window and level come from the values in it,
      for the volume in that view. Escape, the button again, or another module ends it with nothing drawn.
      <b>Advanced</b> holds the colors, <b>Interpolate</b> (off: each voxel drawn as a square) and the volume's facts.</p>
      <p>The slider's handles: in Auto and Manual they widen or narrow the window around the level; in Manual Min/Max
      each moves its own end.</p>
      <p>A right-click in a slice view, without moving, opens <b>Window / level presets</b> for the volume shown there:
      Automatic and the same presets as here.</p>
      <p><b>Threshold</b>: values outside its range are see-through, so what is underneath shows: under an overlay (a
      second image over the first, chosen in a slice view's settings), the first image; under the first, the view's
      background. Auto takes the range from the volume's own values, as Auto window and level does.</p>
      <p><b>Not available yet:</b> Slicer's "Select region - centered".</p>
      <p><b>Keys</b></p>
      <div class="sl-hint sl-wl-keys">${keysHtml(o.keys?.linesFor("Window / Level") ?? [])}</div>`,
    onShow: () => render(),
    mount(el) { root = el; render(); },
  });

  // FOR THE SLICE VIEWS' RIGHT-CLICK MENU (menu.ts): the panel's own Auto and presets, for the volume under the pointer,
  // which need not be the one the panel shows; the panel follows when it is (core.watchAppearance).
  return {
    now(id) {
      id = asPass(id);
      const v = read(id);
      if (!v) return undefined;
      return { window: v.window, level: v.level, auto: modeOf(id, v) === "auto" };
    },
    automatic(id) {
      id = asPass(id);
      if (!read(id)) return;
      modes.set(id, "auto");
      auto(id);
      if (id === chosen) render();
    },
    preset: (id, index) => preset(asPass(id), index),
  };
}
