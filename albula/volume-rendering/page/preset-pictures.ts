// REVIEW PRESETS…, VERSION 1'S WINDOW OF PICTURES (render/demos/vr-preset-menu.ts at the branch v1, carried unchanged but
// for this header, the ids typed as numbers, and the words of its heading; Ron, 2026-10-14: "How about a Review presets,
// that then brings up a popup window populated with the thumbnails? ... In the module just a listing"; 2026-12-16: "If you
// don't do it now, it might be dropped"). A window whose pictures are the volume chosen drawn through each preset at the 3D
// view's camera now, made when it opens (core/volume/transfer-preview.ts), not pictures of another scan. The caller hands
// the ready canvases; this lays them out as a grid, a click on one chooses it.

export interface VrPresetItem {
  name: number | null; // the preset's number, or null for the starting curve
  label: string;
  canvas: HTMLCanvasElement; // already-rendered thumbnail of THIS volume with this preset
}

/** Open the preset grid. Clicking a tile calls onPick and closes. */
export function openVrPresetMenu(opts: {
  items: VrPresetItem[];
  current: number | null;
  onPick: (name: number | null) => void;
}): void {
  if (document.getElementById("vr-preset-menu")) return;
  const overlay = document.createElement("div");
  overlay.id = "vr-preset-menu";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:2100;background:var(--sl-scrim-full);display:flex;align-items:center;justify-content:center;";
  const card = document.createElement("div");
  card.style.cssText =
    "background:var(--sl-surface);border:1px solid var(--sl-border);border-radius:12px;padding:18px 20px;max-width:min(720px,94vw);" +
    "max-height:88vh;overflow-y:auto;font:13px var(--sl-font);color:var(--sl-fg);";
  card.innerHTML =
    `<div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:12px;">` +
    `<h3 style="margin:0;color:var(--sl-fg);font-size:16px;">Presets</h3>` +
    `<span style="color:var(--sl-fg-dim);font-size:11px;">3D Slicer's CT presets, each drawn on this volume</span></div>`;
  const grid = document.createElement("div");
  grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;";
  card.appendChild(grid);

  const close = () => overlay.remove();
  for (const it of opts.items) {
    const cell = document.createElement("button");
    const sel = it.name === opts.current;
    cell.style.cssText =
      "display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 6px 7px;cursor:pointer;" +
      "background:" + (sel ? "var(--sl-accent-wash)" : "var(--sl-fill-faint)") + ";" +
      "border:1px solid " + (sel ? "var(--sl-accent)" : "var(--sl-line)") + ";border-radius:10px;color:var(--sl-fg);";
    it.canvas.style.cssText = "width:110px;height:110px;border-radius:7px;background:var(--sl-view-canvas);display:block;";
    const lab = document.createElement("div");
    lab.textContent = it.label;
    lab.style.cssText = "font:600 11.5px -apple-system,system-ui,sans-serif;text-align:center;white-space:nowrap;" +
      "overflow:hidden;text-overflow:ellipsis;max-width:110px;" + (sel ? "color:var(--sl-accent-hover);" : "");
    cell.appendChild(it.canvas); cell.appendChild(lab);
    cell.onclick = () => { opts.onPick(it.name); close(); };
    grid.appendChild(cell);
  }
  overlay.appendChild(card);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc, true); } };
  document.addEventListener("keydown", esc, true);
  document.body.appendChild(overlay);
}
