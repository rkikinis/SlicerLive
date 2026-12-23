// THE DATA PROBE'S BOX, AT THE BOTTOM OF THE MODULE COLUMN (Albula version 2, step 4 part 3b; Ron, 2026-11-17, 22:20:
// "the user side should be as close to v1 as possible"). Page code, the core's: it shows what the core's probe reads
// (core/probe.ts), whatever modules run.
//
// VERSION 1'S FACE, AS IT IS (render/demos/probe-box.ts:79-147, its styles carried into frame.css as .sl-probe): the
// "DATA PROBE" heading, folding the box by a click, remembered in this browser; the view and the position (R/L, A/P, S/I,
// mm); a row per image with its layer letter, its value and its voxel; the rows other modules add, with their source line
// under each; "point at a slice" over no slice view and where nothing is (version 1 clears its reading off the image). Its
// height is held while the pointer moves (Ron, version 1: "the probe needs more space by default") and dragged at its
// bottom corner. Added to version 1's: tooltips saying what the position, the layer letter and the voxel are (critic
// 2026-11-17, qa/2026-11-17-data-probe.md finding 9), and small values kept readable (finding 6).
//
// Version 1's rows for segmentations ("no structure here", "(n segmentations looked at)") and for color images come back
// with those (step 6 for segmentations): in version 2 they are rows a module adds through the probe.

import type { Probe, ProbeReading } from "../probe.ts";

/** R or L, A or P, S or I, the letter that matches the sign, as Slicer's view line does (version 1's rasText). */
export function rasText(ras: readonly number[]): string {
  const ax = (v: number, pos: string, neg: string) => `${v >= 0 ? pos : neg} ${Math.abs(v).toFixed(1)}`;
  return `${ax(ras[0], "R", "L")}  ${ax(ras[1], "A", "P")}  ${ax(ras[2], "S", "I")}`;
}

/** A stored value as text: an integer as an integer, so Hounsfield units do not grow six decimals; a float to three
 *  places, trailing zeros dropped (version 1's fmtValue); a float below 1 to four significant digits, so a diffusion map's
 *  0.0004 does not read as 0 (version 1 showed "0" and "-0" for them; Slicer shows six decimals). */
export function valueText(v?: number): string {
  if (v === undefined || !Number.isFinite(v)) return "—";
  if (Number.isInteger(v)) return String(v);
  if (Math.abs(v) < 1) return String(Number(v.toPrecision(4)));
  return v.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const rgb = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(",")})`;

const LAYER: Record<string, string> = { B: "The view's background image", F: "The image shown over it", L: "The labels shown on it" };

/** What the box says for a reading, as HTML (the heading apart). */
export function probeHtml(p: ProbeReading | null): string {
  if (!p) return `<div class="sl-probe-hint">point at a slice</div>`;
  const images = p.images.map((r) =>
    `<div class="sl-probe-row"><span class="sl-probe-layer" title="${LAYER[r.layer]}">${r.layer}</span><span class="sl-probe-seg" title="The value stored at this point">${valueText(r.value)}</span>` +
    `<span class="sl-probe-ijk" title="The voxel at this point: its column, row and slice in this image">${r.ijk.join(", ")}</span></div><span class="sl-probe-src">${esc(r.source)}</span>`).join("");
  const rows = p.rows.map((r) => r.none
    ? `<div class="sl-probe-row"><span class="sl-probe-none">${esc(r.text)} <span class="sl-probe-ijk">(${esc(r.source)})</span></span></div>`
    : `<div class="sl-probe-row">${r.color ? `<span class="sl-probe-dot" style="background:${rgb(r.color)}"></span>` : ""}` +
    `<span class="sl-probe-seg">${esc(r.text)}</span>` +
    (r.ijk ? `<span class="sl-probe-ijk" title="The voxel at this point: its column, row and slice in the image named below">${r.ijk.join(", ")}</span>` : "") +
    `</div><span class="sl-probe-src">${esc(r.source)}</span>`).join("");
  return `<div class="sl-probe-pos" title="The view, and the point under the pointer in mm: right or left, anterior or posterior, superior or inferior">${esc(p.cell)} &nbsp; ${rasText(p.ras)}</div>` +
    (images || rows ? images + rows : `<div class="sl-probe-hint">point at a slice</div>`);
}

/** Puts the box at the bottom of the module column (`sidebar`, after the panels) and shows every reading. Gives back the
 *  function that takes it away. */
export function mountProbeBox(sidebar: HTMLElement, probe: Probe): () => void {
  const box = document.createElement("div");
  box.className = "sl-probe";
  sidebar.appendChild(box);
  // Folded or open by its heading, remembered in this browser (a per-viewer convenience, version 1's key).
  const KEY = "albula.probe.closed";
  let closed = false;
  try { closed = localStorage.getItem(KEY) === "1"; } catch { /* a private window: not remembered */ }
  const applyClosed = () => box.classList.toggle("sl-probe-closed", closed);
  applyClosed();
  let last: ProbeReading | null = null;
  const draw = (p: ProbeReading | null) => {
    last = p;
    box.innerHTML = `<div class="sl-probe-h" title="${closed ? "Click to show what is under the pointer" : "Click to fold this away"}">Data probe</div>` + probeHtml(p);
  };
  box.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest(".sl-probe-h")) return;
    closed = !closed;
    applyClosed();
    draw(last);
    try { localStorage.setItem(KEY, closed ? "1" : "0"); } catch { /* not remembered */ }
  });
  const off = probe.watch(draw);
  return () => { off(); box.remove(); };
}
