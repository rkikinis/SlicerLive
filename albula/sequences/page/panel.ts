// THE SEQUENCES MODULE'S PANEL (Albula version 2, step 7 piece 3, 2026-11-27; version 1's render/demos/sequences-panel.ts at
// the branch v1, its face, words and rules unchanged but where said; Ron, 2026-11-26: "no change of the interface and
// functionality"). Page code.
//
// What is in time, and what is ABOUT it (version 1's words). Driving a series (which frame, play, speed, real time) is the
// sequence player in the toolbar (transport.ts), in every module; this panel keeps the rest: the list of what is in time (a
// row chooses the series the player drives), the scanner's pictures of the reconstruction (its ECG), and the value at one
// point through the frames.
//
// DIFFERENCES FROM VERSION 1, each for a reason:
// - "Over time" is banded in the 3D view's color, not orange: orange is the alarm color since 2026-11-20 (Ron's "No orange";
//   STEP-7.md, R1-14).
// - The curve reads the core's data probe (core/probe.ts), which reads again after every drawing under a still pointer, so
//   version 1's re-probe at a step is not needed (STEP-7.md, piece 3).
// - The pictures are read by the I/O module at the database module's asking (version 1 read them in the page) and kept by
//   the Sequences module (series-maker.ts), not in the scene; how they travel in a scene's shared file is piece 6's.

import type { AppShell } from "../../core/frame/frame.ts";
import type { Core } from "../../core/core.ts";
import type { Probe, ProbeReading } from "../../core/probe.ts";
import { SERIES_PLAYER } from "../../core/kinds.ts";
import { openFloatingWindow } from "../../core/frame/floating-window.ts";
import type { SeriesPlayer } from "./player.ts";
import type { SeriesDocuments, SeriesMaker } from "./series-maker.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** THE VALUE AT ONE POINT THROUGH THE FRAMES (version 1's Curve): what the probe read there, one value per frame visited.
 *  Moving the pointer starts a new curve, unless pinned. */
interface Curve { series: string; ras: [number, number, number]; values: (number | undefined)[]; pinned: boolean }

const rasKey = (r: readonly number[]) => r.map((v) => Math.round(v * 2) / 2).join(",");

export function registerSequencesPanel(shell: AppShell, o: { core: Core; player: SeriesPlayer; maker: SeriesMaker; probe: Probe }): void {
  const { core, player, maker, probe } = o;
  let root: HTMLElement | null = null;
  let curve: Curve | null = null;

  /** A probe reading: the frame shown's value kept for the point, or a new curve for a new point. */
  const onProbe = (p: ProbeReading | null) => {
    const st = player.state();
    if (!p || !st) return;
    const chosen = player.current;
    const at = st.values.frame;
    const frame = st.info.frames[at];
    const row = p.images.find((r) => r.scan === frame);
    if (!row || typeof row.value !== "number") return;
    const ras = p.ras;
    if (!curve || curve.series !== chosen || (!curve.pinned && rasKey(curve.ras) !== rasKey(ras))) {
      // Pinned: the curve stays while the pointer is elsewhere, and while another series is chosen (version 1's,
      // sequences-panel.ts:48 at v1; the critic of piece 3, finding 2).
      if (curve?.pinned) return;
      curve = { series: chosen, ras: [...ras], values: new Array(st.info.frames.length).fill(undefined), pinned: false };
    }
    if (curve.pinned && rasKey(curve.ras) !== rasKey(ras)) return;
    curve.values[at] = row.value;
    drawCurve();
  };
  probe.watch(onProbe);

  /** The curve section's body, drawn again on every new value rather than the whole panel. */
  function drawCurve() {
    const host = root?.querySelector(".sl-seq-curve") as HTMLElement | null;
    // Not on screen (the module column holds another panel): an SVG nobody sees is not drawn.
    if (!host || !host.isConnected) return;
    const st = player.state();
    if (!st) return;
    const chosen = player.current;
    const { info, values } = st;
    const selected = values.frame;
    const c = curve && curve.series === chosen ? curve : null;
    if (!c) {
      host.innerHTML = `<p class="sl-hint">Hold the pointer on a point in a slice view and play, or scrub: the value there is kept for every frame visited, and drawn here.</p>`;
      return;
    }
    const unit = info.indexUnit;
    const xs = info.indexValues.map((v, i) => { const n = Number(v); return Number.isFinite(n) ? n : i; });
    const have = c.values.map((v, i) => [i, v] as const).filter((x): x is readonly [number, number] => typeof x[1] === "number");
    const W = 300, H = 120, x0 = 42, x1 = 292, y0 = 12, y1 = 92;
    const lo0 = have.length ? Math.min(...have.map((h) => h[1])) : 0, hi0 = have.length ? Math.max(...have.map((h) => h[1])) : 1;
    const pad = Math.max(1, (hi0 - lo0) * 0.15), lo = Math.floor(lo0 - pad), hi = Math.ceil(hi0 + pad);
    const xmin = Math.min(...xs), xmax = Math.max(...xs);
    const X = (i: number) => xmax === xmin ? (x0 + x1) / 2 : x0 + ((xs[i] - xmin) / (xmax - xmin)) * (x1 - x0);
    const Y = (v: number) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
    const fmt = (v: number) => Number.isInteger(v) ? String(v) : v.toFixed(1);
    const ax = (r: number, pos: string, neg: string) => `${r >= 0 ? pos : neg} ${Math.abs(r).toFixed(1)}`;
    let svg = `<g class="sl-seq-axes"><line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y1}"/><line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y1}"/></g>`;
    svg += `<g class="sl-seq-ticks"><text x="4" y="${y0 + 3}">${fmt(hi)}</text><text x="4" y="${y1 + 3}">${fmt(lo)}</text>`;
    svg += `<text x="${x0}" y="${y1 + 13}">${fmt(xmin)}${unit ? " " + unit : ""}</text><text x="${x1 - 40}" y="${y1 + 13}">${fmt(xmax)}${unit ? " " + unit : ""}</text></g>`;
    if (have.length > 1) svg += `<polyline class="sl-seq-line" points="${have.map((h) => `${X(h[0]).toFixed(1)},${Y(h[1]).toFixed(1)}`).join(" ")}"/>`;
    for (const h of have) svg += `<circle class="sl-seq-dot" cx="${X(h[0]).toFixed(1)}" cy="${Y(h[1]).toFixed(1)}" r="2.4"/>`;
    const v = c.values[selected];
    svg += `<line class="sl-seq-now-line" x1="${X(selected).toFixed(1)}" y1="${y0}" x2="${X(selected).toFixed(1)}" y2="${y1}"/>`;
    if (typeof v === "number") svg += `<text class="sl-seq-now-text" x="${Math.min(X(selected) + 4, x1 - 70).toFixed(1)}" y="${y0 + 10}">frame ${selected + 1} · ${fmt(v)}</text>`;
    host.innerHTML = `
      <div class="sl-row sl-seq-at"><label>at</label><span class="sl-seq-ras">${ax(c.ras[0], "R", "L")}  ${ax(c.ras[1], "A", "P")}  ${ax(c.ras[2], "S", "I")}</span>
        <button class="sl-tool sl-seq-pin${c.pinned ? " sl-seq-pin-on" : ""}" title="${c.pinned ? "Let the pointer choose the point again" : "Keep this curve while the pointer moves elsewhere"}">${c.pinned ? "Pinned" : "Pin"}</button></div>
      <svg class="sl-seq-plot" viewBox="0 0 ${W} ${H}">${svg}</svg>
      <p class="sl-hint">${have.length} of ${info.frames.length} frames read at this point. Moving the pointer starts a new curve${c.pinned ? " once unpinned" : ""}.</p>`;
    host.querySelector(".sl-seq-pin")?.addEventListener("click", () => { if (curve) { curve.pinned = !curve.pinned; drawCurve(); } });
  }

  /** One picture large, in a window: at its own size, or fitted when larger. */
  const showDocument = (d: SeriesDocuments[number], i: number) => {
    const img = d.images[i];
    if (!img) return;
    const win = openFloatingWindow({ title: `${d.name} · ${img.caption}`, size: { w: Math.min(img.width + 24, 1100), h: Math.min(img.height + 60, 800) } });
    const body = document.createElement("div");
    body.className = "sl-seq-docwin";
    body.innerHTML = `<img src="${img.dataUrl}" alt="${esc(d.name)} ${esc(img.caption)}">`;
    win.box.appendChild(body);
  };

  function render() {
    if (!root) return;
    // EVERY SERIES IN TIME, as version 1's panel listed every one; the player in the toolbar offers those not hidden (the
    // critic of piece 3, finding 8).
    const all = player.all();
    const chosen = player.current;
    root.innerHTML = `<h2>Sequences</h2>`;
    if (!all.length) {
      root.innerHTML += `<p class="sl-hint">Nothing in time is loaded. A DICOM series that holds several volumes in time — a gated cardiac CT, a bolus-monitoring series, a cine — arrives here as a sequence when loaded from the database.</p>`;
      return;
    }
    const sec = shell.section(root, "In time", { open: true, band: "green", note: String(all.length) });
    const list = document.createElement("div");
    list.className = "sl-seq-list";
    for (const s of all) {
      const row = document.createElement("div");
      row.className = "sl-seq-row" + (s.id === chosen ? " sl-seq-row-on" : "");
      row.innerHTML = `<span class="sl-seq-name">${esc(s.name)}</span><span class="sl-hint">${s.info.frames.length} frame${s.info.frames.length === 1 ? "" : "s"}</span>`;
      row.addEventListener("click", () => { player.current = s.id; render(); });
      list.appendChild(row);
    }
    sec.appendChild(list);
    const hint = document.createElement("p");
    hint.className = "sl-hint";
    hint.textContent = "Play, scrub and set the speed in the toolbar; it stays there in every module.";
    sec.appendChild(hint);

    // THE SCANNER'S PICTURES of this reconstruction, when it left any. Absent, not empty, for a series without them.
    const docs = maker.documentsOf(chosen);
    const nDocs = docs.reduce((n, d) => n + d.images.length, 0);
    if (nDocs) {
      const ds = shell.section(root, "Documents", { open: true, band: "3d", note: String(nDocs) });
      const strip = document.createElement("div");
      strip.className = "sl-seq-docs";
      for (const d of docs) for (const [i, img] of d.images.entries()) {
        const card = document.createElement("div");
        card.className = "sl-seq-doc";
        card.title = "Open large";
        card.innerHTML = `<img src="${img.dataUrl}" alt="${esc(d.name)} ${esc(img.caption)}"><div class="sl-seq-doc-cap">${esc(d.name)} · ${esc(img.caption)}</div>`;
        card.addEventListener("click", () => showDocument(d, i));
        strip.appendChild(card);
      }
      ds.appendChild(strip);
      const dh = document.createElement("p");
      dh.className = "sl-hint";
      dh.textContent = "Pictures the scanner stored with this reconstruction: the ECG during the scan, the beats it used marked. Click one to open it large.";
      ds.appendChild(dh);
    }

    // THE VALUE AT A POINT THROUGH THE FRAMES.
    const ov = shell.section(root, "Over time", { open: true, band: "3d", note: all.find((s) => s.id === chosen)?.name ?? "" });
    const curveHost = document.createElement("div");
    curveHost.className = "sl-seq-curve";
    ov.appendChild(curveHost);
    drawCurve();
  }

  shell.registerPanel({
    id: "sequences", title: "Sequences", groups: ["Data"], order: 4,
    // Version 1's picture (render/demos/icon-set.ts MODULES at v1).
    icon: "ApplicationBasics/SequencePlayer/SlicerPlay.svg",
    tip: "Volumes in time — cardiac phases, a bolus, a cine: step through the frames or play them",
    // Version 1's words, the toolbar named as agreed (WORDS.md).
    help: `<p>Volumes in time: the phases of a gated heart scan, a contrast bolus, a cine. Step through the frames or play them; a segmentation made on one frame follows every frame. Segmentations of one name made on several frames play as one: each frame shows its own, shown and grouped as the frame before. The same controls sit in the toolbar in every module while a sequence is loaded.</p>`,
    mount(el) { root = el; render(); },
    onShow: () => render(),
  });
  // A step moves the curve's "now" line; the list changes only when a series comes or goes, or the one driven changes.
  core.watchAppearance((id) => { if (core.listOf(SERIES_PLAYER.name).some((e) => e.id === id)) drawCurve(); });
  player.onChange(() => { if (curve && !player.all().some((s) => s.id === curve!.series)) curve = null; render(); });
  maker.onDocuments(() => render());
}
