// THE AI SEGMENTATIONS MODULE'S DECLARATION, its page half (Albula version 2, 2026-11-22; SCORES-PLAN.md in version 2's
// folder, pieces 3b and 3c; Ron, 21:07: version 1's panel on the new core). Types only: nothing here runs.
//
// Its page half opens a finished run's result as a segmentation on the scan it was made on (open-result.ts) and, from
// piece 3c, is version 1's panel. It offers no service to other modules; it asks the Scenes module (the scans open now) and
// the Segmentations module (the segmentations open now).

import type { DeclaredOnPage } from "../../page/catalog.ts";

/** The module's name for people (Settings › Modules; version 1's panel title). */
export type AiSegmentationsTitle = "AI segmentations";

/** The module's page half offers no service to other modules. */
export type AiSegmentationsPageOffers = Record<never, never>;

/** What the page half asks for. */
export type AiSegmentationsPageAsks = DeclaredOnPage<{
  "the scans open now": 7;
  "the segmentations open now": 13;
  /** The network browser's Region column (2026-11-27, version 1's network browser). */
  "place structures in the body's regions": 1;
}>;
