// THE WINDOW / LEVEL MODULE'S DECLARATION, its page half (Albula version 2, step 4; Ron, 2026-11-17, 13:23, "A": the
// module is called "Window / Level", as in version 1, its id "volumes" so Find a module finds it by Slicer's word too).
// Types only: nothing here runs. The build reads it with Deno's own reader and writes what it says into the list of
// modules Albula reads at start (core/server/modules.ts).

import type { DeclaredOnPage } from "../../page/catalog.ts";

/** The module's name for people: Settings › Modules, and the reasons said when it does not run. */
export type VolumesTitle = "Window / Level";

/** It offers no service to other modules (it acts on the views through the core). */
export type VolumesPageOffers = Record<never, never>;

/** What it asks other modules' page halves for: the scans open now (Scenes), for its panel's list of volumes. */
export type VolumesPageAsks = DeclaredOnPage<{
  "the scans open now": 7;
}>;
