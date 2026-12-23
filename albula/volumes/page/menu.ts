// THE WINDOW / LEVEL MODULE'S LINE ON A SLICE VIEW'S RIGHT-CLICK MENU (Albula version 2, step 4 part 3; Ron, 2026-11-17,
// 13:56: the presets on the module's panel and on a slice view's right-click menu, "the same presets doing the same
// thing"; the menu kept short, one line opening a submenu). Page code.
//
// SLICER'S, read in its source (Modules/Loadable/Volumes/SubjectHierarchyPlugins/qSlicerSubjectHierarchyVolumesPlugin.cxx):
// one line, "Window/level presets" (:165), shown when the view draws a volume (:408); its submenu "Automatic" (:197-203,
// checked when the volume's window and level are automatic, :376-379) and the presets (:205-221, the one applied checked,
// :383); what is chosen applies to the volume the view draws under the pointer (:333-336). Here the same, with version 1's
// eight presets (presets.ts) and the panel's own Auto; each does what the panel's does (panel.ts gives the functions).
// Not here: Slicer's "Default (WW=…, WL=…)" lines (:349-367), the windows the scanner stored in the file's DICOM Window
// Center and Width (Slicer's DICOMScalarVolumePlugin.py:548-568). The working copies keep them as readable fields (138 of
// 481 in the databases, critic 2026-11-18, qa/2026-11-18-step-4-part-3.md finding 6), but the reader of working copies
// does not pass them on yet: a small addition to the reader, on the tracking list (STEP-4.md, part 3 as built). The tick
// is set by window and level alone: version 1's presets carry no colors (Slicer's also compare the color table).

import type { ViewMenuItem, ViewMenuLines } from "../../core/view-menu.ts";
import { presets } from "./presets.ts";

/** The module's name on the menu's record, and how many lines it adds at the top (page/view-menu-modules.ts). */
export const WINDOW_LEVEL_MENU = { module: "volumes", owner: "Window / Level", most: 1 } as const;

/** What the menu needs of the module's panel: a scan's window and level now and whether Auto set them, and the panel's
 *  own Auto and presets. */
export interface WindowLevelChoices {
  /** Undefined: not a volume this module sets (closed, or not a volume). */
  now(scan: string): { window: number; level: number; auto: boolean } | undefined;
  automatic(scan: string): void;
  preset(scan: string, index: number): void;
}

/** The line, for the volume a change at the pointer changes: the overlay where it is drawn, else the one underneath
 *  (Slicer's editable layer, as the window and level drag; step 4 part 5). */
export function windowLevelMenu(c: WindowLevelChoices): ViewMenuLines {
  return ({ images, edited }) => {
    const scan = images.find((i) => i.layer === (edited ?? "B"))?.scan;
    const now = scan ? c.now(scan) : undefined;
    if (!scan || !now) return [];
    const sub: ViewMenuItem[] = [
      { label: "Automatic", title: "From this volume's own values", checked: now.auto, run: () => c.automatic(scan) },
      ...presets().map((p, i): ViewMenuItem => ({
        label: p.name,
        title: `Window ${p.window}, level ${p.level}`,
        checked: !now.auto && now.window === p.window && now.level === p.level,
        run: () => c.preset(scan, i),
      })),
    ];
    return [{ label: "Window / level presets", title: "A window and level for a kind of tissue, for the volume shown here", submenu: sub }];
  };
}
