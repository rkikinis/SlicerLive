// Albula version 2 core (step 3a, 2026-11-13): carried from version 1's logic/layouts.ts (at 200fe11), unchanged but for American spelling in a comment.
//
// Slicer's layout catalog as data (vtkMRMLLayoutNode ids + vtkMRMLLayoutLogic arrangements), replacing the
// hard-coded LAYOUTS tables. A cell is a fractional rectangle over the view area; the app places renderers
// into them. Names/colors follow Slicer's layout XML (Red/Yellow/Green + 3D "1").
export type ViewKind = "slice" | "3d";
export interface LayoutCell {
  view: string; kind: ViewKind; x: number; y: number; w: number; h: number; orientation?: "Axial" | "Sagittal" | "Coronal";
  /** Slicer's view group (vtkMRMLAbstractViewNode ViewGroup): crossing lines and the Shift jump stay within a group. None: 0. */
  group?: number;
}
/** `rowHeads`: a line over each row saying what it shows (Two Studies; views.ts drawRowHeads, row-heads.ts). `pair`: the
 *  other layout of a pair switched by one button beside the layout menu (Two Studies and Two Studies, Simple; layout-menu.ts),
 *  whose views are made together and kept, hidden, by the one not shown (views.ts). */
export interface Layout { id: number; name: string; cells: LayoutCell[]; rowHeads?: boolean; pair?: number }

const cell = (view: string, kind: ViewKind, x: number, y: number, w: number, h: number, orientation?: LayoutCell["orientation"], group?: number): LayoutCell => ({ view, kind, x, y, w, h, orientation, ...(group ? { group } : {}) });

// vtkMRMLLayoutNode::SlicerLayout ids
export const LAYOUTS: Record<number, Layout> = {
  // Transcribed from `conventionalWidescreenView` in vtkMRMLLayoutLogic.cxx: an outer HORIZONTAL
  // split, 3D on the left at splitSize 500, and a vertical stack of three slices on the right at
  // splitSize 300 -- so 500/800 = 0.625. Note the slice ORDER differs from Conventional: top to
  // bottom it is Red/Axial, Green/Coronal, Yellow/Sagittal, where Conventional runs Red, Yellow,
  // Green left to right. Copied rather than tidied, because a layout people know by muscle memory is
  // not improved by being made consistent.
  16: {
    id: 16,
    name: "Conventional Widescreen",
    cells: [
      cell("1", "3d", 0, 0, 0.625, 1),
      cell("Red", "slice", 0.625, 0, 0.375, 1 / 3, "Axial"),
      cell("Green", "slice", 0.625, 1 / 3, 0.375, 1 / 3, "Coronal"),
      cell("Yellow", "slice", 0.625, 2 / 3, 0.375, 1 / 3, "Sagittal"),
    ],
  },
  2: { id: 2, name: "Conventional", cells: [cell("1", "3d", 0, 0, 1, 0.5), cell("Red", "slice", 0, 0.5, 1 / 3, 0.5, "Axial"), cell("Yellow", "slice", 1 / 3, 0.5, 1 / 3, 0.5, "Sagittal"), cell("Green", "slice", 2 / 3, 0.5, 1 / 3, 0.5, "Coronal")] },
  3: { id: 3, name: "Four-Up", cells: [cell("Red", "slice", 0, 0, 0.5, 0.5, "Axial"), cell("1", "3d", 0.5, 0, 0.5, 0.5), cell("Yellow", "slice", 0, 0.5, 0.5, 0.5, "Sagittal"), cell("Green", "slice", 0.5, 0.5, 0.5, 0.5, "Coronal")] },
  4: { id: 4, name: "One-Up 3D", cells: [cell("1", "3d", 0, 0, 1, 1)] },
  6: { id: 6, name: "One-Up Red", cells: [cell("Red", "slice", 0, 0, 1, 1, "Axial")] },
  7: { id: 7, name: "One-Up Yellow", cells: [cell("Yellow", "slice", 0, 0, 1, 1, "Sagittal")] },
  8: { id: 8, name: "One-Up Green", cells: [cell("Green", "slice", 0, 0, 1, 1, "Coronal")] },
  15: { id: 15, name: "Dual 3D", cells: [cell("1", "3d", 0, 0, 0.5, 1), cell("2", "3d", 0.5, 0, 0.5, 1)] },
  // SLICER'S, read in its source (critic 2026-11-18, qa/2026-11-18-step-4-part-5d.md finding 2: version 1's two were not):
  // Three over Three (vtkMRMLLayoutLogic.cxx threeOverThreeView, :296-351): Red, Green, Yellow on top; Red+, Green+, Yellow+
  // below, in their own view group (1), so their crossing lines and Shift jump stay among themselves. Two over Two is id 27
  // (:558-596; 29 is Side by Side): Red and Slice4 on top, Green and Yellow below. An orientation is the view's own once it
  // exists (Slicer's layout sets it only for a view it makes: action "default"); a view made here starts in the one given.
  21: { id: 21, name: "Three over Three", cells: [cell("Red", "slice", 0, 0, 1 / 3, 0.5, "Axial"), cell("Green", "slice", 1 / 3, 0, 1 / 3, 0.5, "Coronal"), cell("Yellow", "slice", 2 / 3, 0, 1 / 3, 0.5, "Sagittal"), cell("Red+", "slice", 0, 0.5, 1 / 3, 0.5, "Axial", 1), cell("Green+", "slice", 1 / 3, 0.5, 1 / 3, 0.5, "Coronal", 1), cell("Yellow+", "slice", 2 / 3, 0.5, 1 / 3, 0.5, "Sagittal", 1)] },
  // Four over Four (vtkMRMLLayoutNode.h SlicerLayoutFourOverFourView = 22; vtkMRMLLayoutLogic.cxx fourOverFourView, read
  // 2026-12-11): 3D view "1", Red, Green, Yellow on top; 3D view "1+", Red+, Green+, Yellow+ below, in view group 1, the 3D
  // view first in each row.
  22: { id: 22, name: "Four over Four", cells: [cell("1", "3d", 0, 0, 0.25, 0.5), cell("Red", "slice", 0.25, 0, 0.25, 0.5, "Axial"), cell("Green", "slice", 0.5, 0, 0.25, 0.5, "Coronal"), cell("Yellow", "slice", 0.75, 0, 0.25, 0.5, "Sagittal"), cell("1+", "3d", 0, 0.5, 0.25, 0.5, undefined, 1), cell("Red+", "slice", 0.25, 0.5, 0.25, 0.5, "Axial", 1), cell("Green+", "slice", 0.5, 0.5, 0.25, 0.5, "Coronal", 1), cell("Yellow+", "slice", 0.75, 0.5, 0.25, 0.5, "Sagittal", 1)] },
  // TWO STUDIES, A ROW EACH (Ron, 2026-12-11: "yes, build it as drawn", mockups/two-studies-rows-2026-12-10.html; the plan,
  // TWO-ROWS-PLAN.md piece 1). Albula's own, not one of Slicer's numbers: Four over Four with a scout view at the start of
  // each row, five equal columns as drawn. The scout views are slice views ("Scout", "Scout+"), each in its row's view group,
  // so the row's crossing lines are drawn on its scout (where the views are, 12-07).
  501: { id: 501, name: "Two Studies", cells: [cell("Scout", "slice", 0, 0, 0.2, 0.5, "Coronal"), cell("1", "3d", 0.2, 0, 0.2, 0.5), cell("Red", "slice", 0.4, 0, 0.2, 0.5, "Axial"), cell("Green", "slice", 0.6, 0, 0.2, 0.5, "Coronal"), cell("Yellow", "slice", 0.8, 0, 0.2, 0.5, "Sagittal"), cell("Scout+", "slice", 0, 0.5, 0.2, 0.5, "Coronal", 1), cell("1+", "3d", 0.2, 0.5, 0.2, 0.5, undefined, 1), cell("Red+", "slice", 0.4, 0.5, 0.2, 0.5, "Axial", 1), cell("Green+", "slice", 0.6, 0.5, 0.2, 0.5, "Coronal", 1), cell("Yellow+", "slice", 0.8, 0.5, 0.2, 0.5, "Sagittal", 1)], rowHeads: true, pair: 502 },
  // TWO STUDIES, SIMPLE (Ron, 2026-12-15, after the demo: "the amount of information was overwhelming. I am thinking to add a
  // 2x layout with 2 3D viewers and 2 2D viewers (essentially the center two columns of the current one), with the ability
  // to quickly switch back and forth ... without loosing the configuration"; the mockup approved: "Yes"; TRACKING-LIST 107).
  // The same views as Two Studies, its 3D view and axial view in each row at twice the width; its scout, coronal and
  // sagittal views hidden, keeping what they show. Albula's own number, like Two Studies.
  502: { id: 502, name: "", cells: [cell("1", "3d", 0, 0, 0.5, 0.5), cell("Red", "slice", 0.5, 0, 0.5, 0.5, "Axial"), cell("1+", "3d", 0, 0.5, 0.5, 0.5, undefined, 1), cell("Red+", "slice", 0.5, 0.5, 0.5, 0.5, "Axial", 1)], rowHeads: true, pair: 501 },
  27: { id: 27, name: "Two over Two", cells: [cell("Red", "slice", 0, 0, 0.5, 0.5, "Axial"), cell("Slice4", "slice", 0.5, 0, 0.5, 0.5, "Axial"), cell("Green", "slice", 0, 0.5, 0.5, 0.5, "Coronal"), cell("Yellow", "slice", 0.5, 0.5, 0.5, 0.5, "Sagittal")] },
};

// Its name is its pair's with ", Simple" (the name said once, in the pair's entry).
LAYOUTS[502].name = `${LAYOUTS[501].name}, Simple`;

export const DEFAULT_LAYOUT = 3;
export function layout(id: number): Layout { return LAYOUTS[id] ?? LAYOUTS[DEFAULT_LAYOUT]; }
/** The cells of a layout and of its pair (none: its own): every view the layout keeps, shown or hidden. */
export function cellsKept(id: number): LayoutCell[] {
  const l = layout(id), p = l.pair !== undefined ? LAYOUTS[l.pair] : undefined;
  return p ? [...l.cells, ...p.cells.filter((c) => !l.cells.some((o) => o.view === c.view))] : l.cells;
}
/**
 * Where a layout's horizontal split sits, as a fraction of the view area.
 *
 * Slicer's catalog fixes this at 0.5 and so did we, which means the slice views are always exactly
 * half the height whether you are reading them or the 3D view. `rowSplit` moves the boundary: cells
 * whose rows lie above it are scaled into the top band, and those below into the bottom one.
 *
 * Only layouts with a clean top/bottom division have one — Conventional and Four-Up do; a single
 * view or a side-by-side pair has nothing to move.
 */
export function splitBoundary(id: number): { axis: "row" | "column"; at: number } | null {
  const cells = layout(id).cells;
  // A boundary exists when the cells fall into exactly two bands along one axis: some starting at 0,
  // the rest starting together further along. Conventional splits into rows, Conventional Widescreen
  // into columns, and a single view or an even grid into neither.
  const band = (vals: number[]) => {
    const set = new Set(vals);
    const beyond = [...set].filter((v) => v > 0).sort((a, b) => a - b);
    return set.has(0) && beyond.length === 1 ? beyond[0] : null;
  };
  const row = band(cells.map((c) => c.y));
  if (row !== null) return { axis: "row", at: row };
  const col = band(cells.map((c) => c.x));
  if (col !== null) return { axis: "column", at: col };
  return null;
}

/**
 * Cell rectangles in pixel coords over a view area (origin at 0,0 unless given).
 *
 * `rowSplit` overrides the layout's own boundary, so a user can give the slice views more room than
 * the catalog's fixed half. Cells are rescaled rather than translated: the top band keeps its
 * internal proportions and so does the bottom.
 */
export function cellsFor(
  id: number,
  areaW: number,
  areaH: number,
  x0 = 0,
  y0 = 0,
  splitAt?: number,
): (LayoutCell & { px: { x: number; y: number; w: number; h: number } })[] {
  const b = splitBoundary(id);
  const split = b && typeof splitAt === "number" ? Math.max(0.1, Math.min(0.9, splitAt)) : null;
  // Rescale within each band rather than translating the boundary, so the three stacked slices keep
  // their equal thirds of whatever width they are given.
  const remap = (start: number, extent: number, at: number, s: number) =>
    start < at
      ? [(start / at) * s, (extent / at) * s] as const
      : [s + ((start - at) / (1 - at)) * (1 - s), (extent / (1 - at)) * (1 - s)] as const;

  return layout(id).cells.map((c) => {
    let { x, y, w, h } = c;
    if (split !== null && b) {
      if (b.axis === "row") [y, h] = remap(c.y, c.h, b.at, split);
      else [x, w] = remap(c.x, c.w, b.at, split);
    }
    return { ...c, px: { x: x0 + x * areaW, y: y0 + y * areaH, w: w * areaW, h: h * areaH } };
  });
}
