// THE SLICE INTERSECTIONS MENU IN THE TOOLBAR (Albula version 2, step 4 part 6; Ron, 2026-11-18, evening: "All three, as
// Slicer": Ctrl+Alt with a drag, the handles on the crossing lines, Rotate to volume plane). Page code, the core's.
//
// SLICER'S (qSlicerViewersToolBar.cxx:236-290, read in its source): a toolbar button "Slice intersections" whose menu holds
// "Interaction" ("Show handles for slice interaction."), "Interaction options" with "Translate" and "Rotate", then the
// lines' own choices. Here the same first three; the lines are always shown in version 2 (version 1's way), so their
// visibility and thickness choices are not offered. Below them, the slice views' mouse and keys, from the core's reminders
// (core/keys.ts; Ron: "remember that we should have reminders of keyboard shortcuts such as ctrl+alt"), drawn by the
// shared part (core/frame/keys-box.ts).
//
// The button's picture: Wendy Plesniak's crosshair (SpatialProbes/SlicerCrosshair.svg in her set, core/frame/pictures.ts),
// which in Slicer is its Crosshair button, not its Slice intersections one (critic 2026-11-18, part 6, finding 12): her set
// has no picture for slice intersections (its SlicerIntersection is the logical one); the word "Intersections" with the
// word-only set.

import type { AppShell } from "../frame/frame.ts";
import { decorate } from "../frame/pictures.ts";
import { keysHtml } from "../frame/keys-box.ts";
import type { Keys } from "../keys.ts";
import type { Views } from "./views.ts";

/** The button and its menu, put at the start of the toolbar's right end (before the layout menu). */
export function mountIntersectionsMenu(shell: AppShell, views: Views, keys: Keys): void {
  const host = document.createElement("div");
  host.className = "sl-intersections";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "sl-tool sl-bar-ico sl-intersections-btn";
  btn.title = "Slice intersections: handles on the crossing lines, and the slice views' mouse and keys";
  btn.setAttribute("aria-label", "Slice intersections");
  btn.setAttribute("aria-haspopup", "true");
  btn.setAttribute("aria-expanded", "false");
  btn.textContent = "Intersections";
  decorate(btn, "crosshair", { only: true });
  const pop = document.createElement("div");
  pop.className = "sl-intersections-pop";
  pop.hidden = true;
  host.append(btn, pop);
  shell.toolbar.prepend(host);

  const draw = () => {
    const x = views.intersections();
    pop.innerHTML = `
      <label class="sl-ix-row" title="Show handles on the crossing lines when the pointer comes near them: turn the planes, move a slice, move the crossing"><input type="checkbox" data-k="interactive"${x.interactive ? " checked" : ""}> Interaction</label>
      <div class="sl-ix-sub">
        <label class="sl-ix-row" title="The handles that move a slice and the crossing"><input type="checkbox" data-k="translate"${x.translate ? " checked" : ""}${x.interactive ? "" : " disabled"}> Translate</label>
        <label class="sl-ix-row" title="The handles that turn the other views' planes"><input type="checkbox" data-k="rotate"${x.rotate ? " checked" : ""}${x.interactive ? "" : " disabled"}> Rotate</label>
      </div>
      <div class="sl-ix-keys"><div class="sl-ix-head">Mouse and keys in the slice views</div>${keysHtml(keys.linesFor("slice views"))}</div>`;
    pop.querySelectorAll<HTMLInputElement>("input[data-k]").forEach((inp) => {
      inp.onchange = () => { views.setIntersections({ [inp.dataset.k!]: inp.checked }); draw(); };
    });
  };
  const setOpen = (open: boolean) => {
    pop.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    btn.classList.toggle("sl-active", open);
    if (open) draw();
  };
  btn.addEventListener("click", (e) => { e.stopPropagation(); setOpen(!!pop.hidden); });
  // Closed by a press anywhere else, or Escape (a popup only its opener can close is a trap).
  document.addEventListener("pointerdown", (e) => { if (!pop.hidden && !host.contains(e.target as Node)) setOpen(false); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.hidden) { setOpen(false); btn.focus(); } });
  keys.onChange(() => { if (!pop.hidden) draw(); });
}
