// WINDOW AND LEVEL WITH THE MOUSE (Albula version 2, step 4, part 1; Ron, 2026-11-17, 13:17, "A as recommended": a plain
// left-drag in a slice view changes window and level, always, as in version 1, its fault fixed -- version 1 lost it for
// good once placing a markup had begun, render/moduleserver/live-views.ts:4686-4692; 13:50, "B": Escape cancels it, back
// to where it began, nothing recorded). The Window / Level module takes every slice view's plain left-drag
// (core/views/views.ts takeLeftDrag) and drags the shown scan's display settings through the core's one drag
// (core/core.ts beginDrag): the screen follows each move, the release is one line in the session's record.
//
// THE ARITHMETIC IS SLICER'S (vtkMRMLWindowLevelWidget.cxx:348-382, read in the local source, c91b5867e8): the gain is
// the scan's value range over the view's smaller side; right widens the window, up raises the level; the window never
// below 0 (here a sliver above it, as the slice renderer divides by it), the level kept within the range, give or take
// half the window. The range is gathered by the reader while it places the pieces (core/zarr-copy.ts, 2026-11-17: 0.37 to
// 0.69 s on the 836 MB CT if made at the press).

import type { Core } from "../../core/core.ts";
import type { DisplayData, ScanData } from "../../core/kinds.ts";
import type { Views } from "../../core/views/views.ts";

/** The record's name for what this module does. */
const BY = "Window / Level";

/** The Window / Level module takes every slice view's plain left-drag; gives back the function that lets it go. */
export function takeWindowLevelDrag(core: Core, views: Views): () => void {
  return views.takeLeftDrag({
    owner: BY,
    begin: ({ image }) => {
      const scan = core.use<ScanData>(image.scan, "window and level drag");
      const display = core.use<DisplayData>(image.display, "window and level drag");
      if (!scan || !display) {
        if (scan) core.release(scan.hold);
        if (display) core.release(display.hold);
        return undefined;
      }
      const let_go = () => { core.release(scan.hold); core.release(display.hold); };
      const d = core.beginDrag(image.display, BY);
      if (!d.ok) { let_go(); return undefined; }
      // The range the drag is scaled by: the scan's own, else the span the window shows now; also when the scan's own is
      // not finite (a float scan with an infinite voxel could not be dragged at all: critic 2026-11-17, finding 5).
      const shown: [number, number] = [display.data.level - display.data.window / 2, display.data.level + display.data.window / 2];
      const own = scan.data.range;
      const [lo, hi] = own && Number.isFinite(own[0]) && Number.isFinite(own[1]) ? own : shown;
      const span = Math.max(hi - lo, 1e-6);
      let window = d.start.window, level = d.start.level;
      return {
        move: (dx, dy, size) => {
          const gain = span / Math.max(1, Math.min(size.w, size.h));
          window = Math.max(window + gain * dx, span * 1e-6);
          level = Math.min(Math.max(level + gain * dy, lo - window / 2), hi + window / 2);
          d.move({ window, level });
        },
        end: () => { d.end(); let_go(); },
        cancel: () => { d.cancel(); let_go(); },
      };
    },
  });
}
