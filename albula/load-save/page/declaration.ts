// LOAD / SAVE'S DECLARATION, its page half (Albula version 2; Ron, 2026-11-10: "every module ships a short declaration that
// Albula reads before running any of its code"; SERVER-CORE.md item 5). Types only: nothing here runs. The build reads it
// with Deno's own reader (tools/build-lib.ts readDeclaration) and writes what it says into the list of modules the server
// and the page read at start (core/server/modules.ts).

import type { DeclaredOnPage } from "../../page/catalog.ts";

/** The module's name for people: Settings › Modules, and the reasons said when it does not run. */
export type LoadSaveTitle = "Load / Save";

/** Load / Save's page half offers no service to other modules. */
export type LoadSavePageOffers = Record<never, never>;

/** WHAT LOAD / SAVE'S PAGE HALF ASKS OTHER MODULES' PAGE HALVES FOR (Ron, 2026-11-17 morning, "The page halves also reach
 *  other modules only through the core": "A"), each by the name of what it does and the version it was written for. The
 *  type check refuses an ask not listed here and a version other than the one offered; the build refuses a name listed
 *  here that the code never names, and a service's name in the code not listed here. */
export type LoadSavePageAsks = DeclaredOnPage<{
  "list the databases": 1;
  "choose the current database": 1;
  "read what a database holds": 3;
  "explain a series": 1;
  "set the collection of series": 1;
  "change a cohort": 1;
  "delete series from a database": 1;
  "open a series' working copy": 1;
  "find a looked-at file's working copy": 1;
  "say the scratch place's name": 1;
  "show Manage databases": 1;
  "open the Transfer window": 1;
  "read a saved scene": 1;
  "describe a series for a scene": 1;
  "list a saved scene's versions": 1;
  "read a version of a saved scene": 1;
  "say where a scene's picture is": 1;
  "delete a version of a saved scene": 1;
  "delete a saved scene": 1;
  "save a scene": 3;
  "rename a saved scene": 1;
  "change a saved scene's description": 1;
  "keep a scene's unsaved work": 1;
  "read a scene's unsaved work": 1;
  "discard a scene's unsaved work": 1;
  "the scans open now": 7;
  "say a DICOM date as a day": 1;
  "say a series' description": 1;
  "read a segmentation onto a scan's grid": 3;
  "the segmentations open now": 13;
  "save a segmentation into a database": 4;
  "put a file's scan into a database": 1;
  "say which volume a segmentation was drawn on": 3;
}>;

/** WHAT LOAD / SAVE CAN DO WITHOUT (Ron, 2026-11-21, "B"): with the Segmentations module switched off, Load / Save still
 *  runs; a scene then opens without its segmentations, and the notice says so. The build reads this and leaves the
 *  Segmentations module out of the modules Load / Save needs. */
export type LoadSavePageAsksIfRunning = "the segmentations open now";
