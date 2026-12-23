// EACH ROW SHOWS ITS OWN STUDY (Ron, 2026-12-11: "yes, build it as drawn", mockups/two-studies-rows-2026-12-10.html; the
// plan, TWO-ROWS-PLAN.md piece 2). In a layout whose views fall into two or more view groups (Slicer's view groups: Three
// over Three, Four over Four, Two Studies), a segmentation is drawn in the views of the rows whose slice views show a scan
// that lies where its own scan lies: the same frame of reference (DICOM's field saying which scans share one patient
// coordinate system: every acquisition, reconstruction and reformat of one study, here); where no row shows a scan of its
// frame, the same study (a study can hold several frames: an MR's T1 and its diffusion scan, a crop, a prone series; the
// code critic, finding 3); where none of its study either, the same series (the critic of the plan, finding 2: by series
// alone, a study's other series fell back to every row). In their slice views and their 3D view; never in a scout view.
// In a layout of one group, or when no row shows a scan of its frame, study or series, it is drawn in every view.
//
// SLICER DOES IT BY HAND: each display keeps a list of the views it is shown in (vtkMRMLDisplayNode ViewNodeIDs, empty for
// all views), and each slice the 3D views it is shown in (the slice node's ThreeDViewIDs, vtkMRMLSliceNode.h, which vtkMRMLSliceLogic copies
// to the slice's model). Albula
// works it out from what the views show, and keeps nothing: two studies scanned at different table positions share no
// coordinates, so a segmentation drawn over the other study's images is wrong, not a choice; and a list kept by hand goes
// stale when a row is given another scan.

/** Where a scan lies, from the widest to the narrowest: its frame of reference, its study, its series (each none when not
 *  known). */
export interface Place { frame?: string; study?: string; series?: string }

/** A slice view as the rule reads it: its view group, where the scan it shows lies (none: empty), and whether it is a
 *  scout view. */
export interface RowView { group: number; place?: Place; scout: boolean }

/** A scout view (layout Two Studies): it holds the row's scout, and draws no segmentation. */
export const isScoutView = (name: string): boolean => name.startsWith("Scout");

/** The view groups a segmentation lying on a scan at `place` is drawn in; none: every view. `groups`, the view groups of
 *  the layout's views. */
export function rowsOf(place: Place | undefined, views: readonly RowView[], groups: ReadonlySet<number>): ReadonlySet<number> | undefined {
  if (groups.size < 2 || !place) return undefined;
  for (const level of ["frame", "study", "series"] as const) {
    const at = place[level];
    if (!at) continue;
    const hit = new Set(views.filter((v) => !v.scout && v.place?.[level] === at).map((v) => v.group));
    if (hit.size) return hit;
  }
  return undefined;
}

/** Whether a segmentation drawn in `rows` (rowsOf) is drawn in a view of `group`; a scout view draws none. */
export function drawnIn(rows: ReadonlySet<number> | undefined, group: number, scout = false): boolean {
  return !scout && (rows === undefined || rows.has(group));
}
