// Albula version 2 core: THE NAMES OF WHAT A SLICE VIEW SHOWS, WRITTEN IN ITS TOP LEFT CORNER (2026-11-25). Ron: "Info
// about the dataset is visible when selected in the load module but nowhere else. V1 displays the file name somewhere
// in the top". Version 1 wrote them there, under the view's band: "B:" the scan underneath, "F:" the one over it
// (render/moduleserver/live-views.ts:1110-1116 at the branch v1). Slicer's Data Probe writes "B:", "F:" and "L:" in its
// slice views' BOTTOM left corner (Modules/Scripted/DataProbe/DataProbeLib/SliceViewAnnotations.py:434-476 in Slicer's
// source); the top left is version 1's choice, and version 1 is the reference.
// Carried: 11 px, the views' ink at 0.85, 6 px from the left, 13 px a line. NOT carried: version 1's 22 px down. Its band
// was 22 px tall and ended at 25; version 2's band grows with the pictures' size (30 px at the usual 24, 38 at 32:
// frame.css, .sl-slice-bar) and would cover the first line (the critic of 2026-11-25, finding 1). So the first line
// starts just under the band, wherever that ends (`cornerTop`).
// A name longer than the view is cut with "…" (version 1 let it run out of the view).
// A THIN DARK EDGE AROUND THE LETTERS (Ron, 2026-11-25, on the mockup mockups/corner-name-edge-2026-11-25.png in
// version 2's folder: "Dark edge is good"): version 1's plain white letters cannot be read over bone or a bright scan.
// Page code; the drawing is views.ts's (its canvas over the image).

/** The lines for a view: one for each image it draws, underneath first. */
export function cornerLines(layers: { name: string; layer: "B" | "F" }[]): string[] {
  return layers.filter((l) => l.name.trim()).map((l) => `${l.layer}: ${l.name.trim()}`);
}

/** `text`, or its beginning with "…" where it is wider than `room`; `width` measures a text (the canvas's own). */
export function fitText(text: string, room: number, width: (t: string) => number): string {
  // Spaces right after the letter closed up ("B:    x" counted its spaces as kept letters); the others kept (the bottom
  // line's two spaces before W, version 1's; the night critic of 2026-11-25, finding 6).
  text = text.trim().replace(/^(\S{1,3}:) +/, "$1 ");
  if (width(text) <= room) return text;
  // By whole characters (a name may hold characters of two code units: cut between them, half of one was drawn as a
  // box; the critic, finding 13).
  const chars = Array.from(text);
  const begin = (n: number) => chars.slice(0, n).join("").trimEnd() + "…";
  let lo = 0, hi = chars.length; // the longest beginning that fits with the "…"
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (width(begin(mid)) <= room) lo = mid; else hi = mid - 1;
  }
  // Less than the letter, its colon and one character of the name ("B: x…") names nothing: then nothing is written.
  return lo >= MIN_KEPT ? begin(lo) : "";
}
const MIN_KEPT = 4;

/** Where the first line starts, in CSS pixels from the view's top: just under the view's band, which ends at
 *  `bandBottom` (its height follows the pictures' size); version 1's place where a view has no band. */
export function cornerTop(bandBottom: number | undefined): number {
  return bandBottom && bandBottom > 0 ? Math.ceil(bandBottom) + CORNER.gap : CORNER.top;
}

/** THE LINE IN THE BOTTOM LEFT CORNER (2026-11-25; Ron's picture of the frozen app: "R: -0.0 mm W:1673 L:-188"): where the
 *  slice is along its plane's axis, and the window and level the scan is shown with. Version 1's
 *  (render/moduleserver/live-views.ts:1118-1120 at the branch v1): the letter is the axis the slice moves along, S for
 *  an axial slice, A for a coronal, R for a sagittal; whole numbers for window and level. TWO DIFFERENCES: a plane that
 *  was turned (Reformat) gets no letter (version 1 wrote "R:" for every plane that is not axial or coronal); the
 *  position is always in mm with one digit, as the view's band writes it (version 1 chose the unit by the scan's scale,
 *  for a microscope's scan; version 2's slice bar writes mm too, for a file of any voxel size: a change for both). */
export function bottomLine(orientation: string, offsetMm: number | undefined, wl: { window: number; level: number } | undefined, unit?: { factor: number; unit: string }): string {
  const letter = orientation === "axial" ? "S" : orientation === "coronal" ? "A" : orientation === "sagittal" ? "R" : "";
  // "-0.0" is written as it comes, as version 1 does (the picture).
  const at = offsetMm !== undefined && Number.isFinite(offsetMm) ? `${letter ? `${letter}: ` : ""}${offsetMm.toFixed(1)} mm` : "";
  // IN A MODULE'S UNIT (core/shown-unit.ts; PET-CT-PLAN.md piece 4: a PET's window in SUV): the values times its factor, one
  // digit after the point, the unit's name after them ("W:5.0 L:2.5 SUV"); the scan's own values otherwise, whole.
  const u = unit && Number.isFinite(unit.factor) && unit.factor > 0 ? unit : undefined;
  const n = (v: number) => u ? (v * u.factor).toFixed(1) : v.toFixed(0);
  const shown = wl && Number.isFinite(wl.window) && Number.isFinite(wl.level) ? `W:${n(wl.window)} L:${n(wl.level)}${u ? ` ${u.unit}` : ""}` : "";
  return [at, shown].filter(Boolean).join("  ");
}

/** Where the lines are written, in CSS pixels (version 1's numbers; `gap`: between the band and the first line), and the
 *  dark edge under the letters (the mockup's: 2.5 px wide, at 0.7). */
export const CORNER = { left: 6, top: 22, gap: 2, line: 13, font: 11, alpha: 0.85, edge: 2.5, edgeAlpha: 0.7, bottom: 6 } as const;
