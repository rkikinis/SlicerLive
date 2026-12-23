// Albula version 2 core: THE VIEWS' SETTINGS PANEL, ONE FOR EVERY VIEW (2026-11-24; Ron, on the 3D view's cogwheel: "Make
// this look and behave like the settings icon in the 2d viewers"). Where the panel sits, its head with the view's name,
// the pin and the x, and how it opens and closes: moved here unchanged from slice-bar.ts, where it was the slice views'
// alone; a view's own lines are handed in (slice-bar.ts, three-d-settings.ts). Page code; no module's.
//
// THE GEAR'S PANEL OVER THE MODULE COLUMN, PINNABLE (Ron, 2026-11-18: "you need to see the image as part of the control
// loop for the interaction"; mockup mockups/gear-panel-2026-11-18.html, "yes"): one panel at a time, of the view whose gear
// was pressed; open, it lies over the top of the module column, covering no view; pinned, it is the top section of the
// module column, the module below it, and stays (the pin again, its x or the gear lets it go). CHOSEN WHILE BUILDING, not
// in the mockup (critic 2026-11-18, the gear rework, finding 6): the pin is the dock's, not each view's (Slicer pins each
// view's controller bar, qMRMLViewControllerBar.cxx): pinned, another view's gear shows that view's panel in the dock.
let pinned = false;
/** The panel open now, of whichever view: closed when another view's gear opens. */
let openPanel: { close(): void } | null = null;
const PIN_SVG = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 1.8h4l-.6 4.2 2.4 2.2H4.2L6.6 6z"/><path d="M8 8.2V14.5"/></svg>`;

export interface ViewPanelOptions {
  /** The view's settings button: a press opens the panel, a second closes it. */
  gear: HTMLElement;
  /** The view's cell: its color is the line under the panel's head; the panel sits in it when there is no module column. */
  host: HTMLElement;
  /** The module column, where the panel opens (none: in the view). */
  panelHost?: HTMLElement;
  /** The view's name, the head's words. */
  name(): string;
  /** The view's own lines under the head, as HTML; asked at every drawing. */
  content(): string;
  /** Wires the lines just drawn; `redraw` draws the panel again (after a change that alters its lines). */
  wire(panel: HTMLElement, redraw: () => void): void;
}

export interface ViewPanel {
  /** The panel's element (class `sl-slice-panel`; hidden while closed). */
  el: HTMLElement;
  /** Draws the open panel again; nothing while it is closed. */
  redraw(): void;
  /** Closed and unpinned (the x, the gear, its view hidden by a layout). */
  close(): void;
  /** Closed, taken out, its listeners ended. */
  detach(): void;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function mountViewPanel(o: ViewPanelOptions): ViewPanel {
  const { gear, host, panelHost } = o;
  const panel = document.createElement("div");
  panel.className = "sl-slice-panel"; panel.hidden = true;
  /** Where the panel is: docked at the top of the module column when pinned, over its top when not; in the view when
   *  there is no module column. */
  const place = () => {
    if (!panelHost) { if (panel.parentElement !== host) host.appendChild(panel); return; }
    let dock = panelHost.querySelector(":scope > .sl-gear-dock") as HTMLElement | null;
    if (!dock) { dock = document.createElement("div"); dock.className = "sl-gear-dock"; panelHost.prepend(dock); }
    panel.classList.toggle("sl-slice-panel-docked", pinned);
    const to = pinned ? dock : panelHost;
    if (panel.parentElement !== to) to.appendChild(panel);
  };
  place();
  const drawPanel = () => {
    // The view's name and color at the top (the panel is not in the view), the pin and the x.
    panel.style.setProperty("--sl-cell", getComputedStyle(host).getPropertyValue("--sl-cell") || "var(--sl-fg-muted)");
    panel.innerHTML = `
      ${panelHost ? `<div class="sl-sp-head"><b>${esc(o.name())}</b>
        <button type="button" class="sl-sp-pin${pinned ? " sl-active" : ""}" title="${pinned ? "Pinned: it stays at the top of the module column. Press to let it close again" : "Pin: keep this at the top of the module column"}" aria-pressed="${pinned}">${PIN_SVG}</button>
        <button type="button" class="sl-sp-x" title="Close" aria-label="Close">×</button></div>` : ""}${o.content()}`;
    const pinBtn = panel.querySelector(".sl-sp-pin") as HTMLButtonElement | null;
    // The pin keeps the focus across the rebuild (finding 7).
    if (pinBtn) pinBtn.onclick = () => { pinned = !pinned; place(); drawPanel(); (panel.querySelector(".sl-sp-pin") as HTMLElement | null)?.focus(); };
    const xBtn = panel.querySelector(".sl-sp-x") as HTMLButtonElement | null;
    if (xBtn) xBtn.onclick = () => unpinClose();
    o.wire(panel, drawPanel);
  };
  const me = { close: () => setOpen(false) };
  /** Closed and unpinned: the x, the gear, its view hidden; the panel leaves the dock. */
  const unpinClose = () => { pinned = false; setOpen(false); place(); };
  const setOpen = (open: boolean) => {
    if (open && openPanel && openPanel !== me) openPanel.close(); // one panel at a time
    panel.hidden = !open;
    gear.setAttribute("aria-expanded", String(open));
    gear.classList.toggle("sl-active", open);
    openPanel = open ? me : openPanel === me ? null : openPanel;
    if (open) { place(); drawPanel(); }
  };
  // The gear closes its panel as the x does, unpinned (finding 6); opened from the keyboard, the focus goes into the panel,
  // which is no longer next to the gear (finding 7), and Escape brings it back.
  const onGear = (e: MouseEvent) => {
    e.stopPropagation();
    if (!panel.hidden) { unpinClose(); return; }
    setOpen(true);
    if (e.detail === 0) (panel.querySelector("button") as HTMLElement | null)?.focus();
  };
  gear.addEventListener("click", onGear);
  // Closed by a click anywhere else, or Escape: a popup only its opener can dismiss is a trap.
  // Pinned, it stays until its pin or x lets it go.
  const outside = (e: PointerEvent) => { if (!pinned && !panel.hidden && !panel.contains(e.target as Node) && !gear.contains(e.target as Node)) setOpen(false); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || pinned || panel.hidden) return;
    const back = panel.contains(document.activeElement);
    setOpen(false);
    if (back) gear.focus();
  };
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", onKey);
  const close = () => { if (!panel.hidden) unpinClose(); };
  return {
    el: panel,
    redraw: () => { if (!panel.hidden) drawPanel(); },
    close,
    detach() {
      close();
      panel.remove();
      gear.removeEventListener("click", onGear);
      document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", onKey);
    },
  };
}
