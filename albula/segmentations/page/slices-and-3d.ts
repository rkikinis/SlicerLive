// [2D] AND [3D] ON EVERY ROW OF ALL STRUCTURES (Ron, 2026-12-13, 16:59: "turning on and off the lnq should be simple and not
// require a dumpster drive. v1 scene has a panel like the above on each row [R Y G 3D]. If we had something like this in the
// all structures section, that would do the job for now"; then "or just 2D and 3D", and "a": every row, structure by
// structure; DECISIONS.md, "[2D] and [3D] on every row of All structures"). Page code; plain functions, tested in
// slices-and-3d.test.ts; the panel (panel.ts) draws the buttons and hands these their clicks.
//
// WHAT A STRUCTURE IS DRAWN IN, as Slicer decides it: the segmentation shown there (its own switches, `visible` for the slices
// and `visible3D`), the structure shown (its eye, `visible`), and the structure's own switch for that view (`visible2D`,
// `visible3D`; none said: on). Slicer: a segment's Visible, Visible2DFill / Visible2DOutline and Visible3D
// (Libs/MRML/Core/vtkMRMLSegmentationDisplayNode.h:51-54), combined with the display node's in
// Modules/Loadable/Segmentations/MRMLDM/vtkMRMLSegmentationsDisplayableManager3D.cxx:543 and
// vtkMRMLSegmentationsDisplayableManager2D.cxx:804-808. Albula has one 2D switch for fill and outline together.
//
// THE EYE AND THE TWO SWITCHES AGREE (the decision): the eye closed, both read off; turning [2D] or [3D] on opens the eye;
// turning off the last view a structure is drawn in closes its eye and keeps its switches, so the eye gives back what was (as
// Slicer's Visible: "show/hide a segment without changing any detailed visibility options", the header above, :51).
//
// A SEGMENTATION NOT SHOWN IN A VIEW AT ALL (one opened in 3D only, Ron's rule of 2026-12-12): [2D] on one of its structures
// switches the segmentation on in the slices and turns every other structure's own 2D switch off, so only what was clicked
// appears there and nothing else on screen changes (the segmentation's switch moved down to its structures).

import type { SegmentationLook, SegmentationState } from "./declaration.ts";

/** The slice views or the 3D views. */
export type View = "2D" | "3D";

/** One segmentation's switches as these read them (its state now, `stateOf`). */
export type Switches = Pick<SegmentationState, "visible" | "visible3D" | "structures">;
type Structure = SegmentationState["structures"][number];

/** Whether a structure of `seg` is drawn in `view` now. */
export function drawnIn(seg: Switches, s: Structure, view: View): boolean {
  return view === "2D" ? seg.visible && s.visible && s.visible2D !== false : seg.visible3D && s.visible && s.visible3D !== false;
}

/** THE CHANGE ONE CLICK ON [2D] OR [3D] MAKES TO ONE SEGMENTATION, for `restyle`: `values` are its structures under the row
 *  clicked; `on` shows them in `view`, else takes them out of it. */
export function switchView(seg: Switches, values: readonly number[], view: View, on: boolean): SegmentationLook {
  const want = new Set(values);
  const structures: SegmentationLook["structures"] = [];
  const own = (v: boolean) => (view === "2D" ? { visible2D: v } : { visible3D: v });
  const other = (v: boolean) => (view === "2D" ? { visible3D: v } : { visible2D: v });
  if (on) {
    const segOn = view === "2D" ? seg.visible : seg.visible3D;
    for (const s of seg.structures) {
      // Shown there, its eye open; one whose eye was closed shown in this view only (it was drawn nowhere).
      if (want.has(s.value)) structures.push({ value: s.value, visible: true, ...own(true), ...(s.visible ? {} : other(false)) });
      // The segmentation switched on in this view: every other structure keeps what it showed there, which was nothing.
      else if (!segOn && (view === "2D" ? s.visible2D : s.visible3D) !== false) structures.push({ value: s.value, ...own(false) });
    }
    // The segmentation's other switch given as it is: restyle would otherwise turn 3D on with the slices (version 1's rule
    // for a scene that does not say 3D).
    return { structures, ...(segOn ? {} : view === "2D" ? { visible: true, visible3D: seg.visible3D } : { visible3D: true }) };
  }
  const otherView: View = view === "2D" ? "3D" : "2D";
  for (const s of seg.structures) {
    if (!want.has(s.value) || !drawnIn(seg, s, view)) continue;
    // Drawn in the other view still: only this view's switch off. Drawn nowhere then: its eye closed, its switches kept.
    structures.push(drawnIn(seg, s, otherView) ? { value: s.value, ...own(false) } : { value: s.value, visible: false });
  }
  return { structures };
}

/** THE EYE OF ALL STRUCTURES OPENED on one structure: shown, with its switches as they were; one whose switches are both off
 *  (it can be left so by a segmentation switched on in a view: switchView) is shown in both. */
export function eyeOpened(s: Pick<Structure, "value" | "visible2D" | "visible3D">): SegmentationLook["structures"][number] {
  return { value: s.value, visible: true, ...(s.visible2D === false && s.visible3D === false ? { visible2D: true, visible3D: true } : {}) };
}

/** Whether any structure of `seg` is drawn in `view` now: what a segmentation's own eye says (2026-12-21). */
export function anyDrawnIn(seg: Switches, view: View): boolean {
  return seg.structures.some((s) => drawnIn(seg, s, view));
}

/** THE STRUCTURES `values` SHOWN BY AN EYE, WHEREVER THEIR SEGMENTATION IS (2026-12-21; Ron, the resident as user: "how to
 *  turn off one result and turn on a different one"; the critic of the one-row mockup, finding 1: the eye of All structures
 *  read "shown" over a segmentation hidden by its own eye, and its click could not bring it back). `back`: where the
 *  segmentation comes back when it is hidden everywhere (open-segmentations.ts #comesBack). One hidden comes back with these
 *  structures alone: the eyes of its others close, so nothing not asked for appears (as switchView, for one view). Each
 *  asked for is drawn after the click: its own switch goes on where its segmentation is shown, when it was drawn nowhere. */
export function eyeShows(seg: Switches, values: readonly number[], back: { visible: boolean; visible3D: boolean }): SegmentationLook {
  const want = new Set(values), hidden = !seg.visible && !seg.visible3D;
  const at = hidden ? { ...seg, ...back } : seg;
  const structures: SegmentationLook["structures"] = [];
  for (const s of seg.structures) {
    if (!want.has(s.value)) { if (hidden && s.visible) structures.push({ value: s.value, visible: false }); continue; }
    const opened = eyeOpened(s), now = { ...s, ...opened };
    structures.push(drawnIn(at, now, "2D") || drawnIn(at, now, "3D") ? opened
      : { ...opened, ...(at.visible ? { visible2D: true } : {}), ...(at.visible3D ? { visible3D: true } : {}) });
  }
  return { structures, ...(hidden ? back : {}) };
}
