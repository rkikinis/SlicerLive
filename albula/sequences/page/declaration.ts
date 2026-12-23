// THE SEQUENCES MODULE'S DECLARATION, its page half (Albula version 2, step 7 piece 1, 2026-11-27; Ron, 2026-11-26, 16:02:
// "no change of the interface and functionality just adaptation to the new architecture"; STEP-7.md). Types only: nothing
// here runs. The build reads it with Deno's own reader and writes what it says into the list of modules Albula reads at
// start (core/server/modules.ts).

import type { DeclaredOnPage } from "../../page/catalog.ts";

/** The module's name for people: Settings › Modules, and the reasons said when it does not run (version 1's name, and
 *  Slicer's: its Sequences module). */
export type SequencesTitle = "Sequences";

/** It offers no service to other modules: it writes a series' information and its player into the core, which the others
 *  read there (core/series-info.ts). */
export type SequencesPageOffers = Record<never, never>;

/** What it asks other modules' page halves for: the scans open now (Scenes), whose volumes, labels and timings it makes a
 *  series' information from; the pictures the scanner stored with a series (the database module: a gated CT's ECG, piece 3);
 *  the segmentations open now (the Segmentations module), to give a member arriving at a step the grouping of the one
 *  leaving (2026-11-27). */
export type SequencesPageAsks = DeclaredOnPage<{
  "the scans open now": 7;
  "read the pictures that document a series": 1;
  "the segmentations open now": 13;
}>;

/** WHAT IT CAN DO WITHOUT (the critic of piece 3, finding 1; as Load / Save's): with the database module switched off, the
 *  Sequences module still runs; a series then has no scanner's pictures. The build leaves the database module out of what
 *  it needs. So with the Segmentations module (2026-11-27): without it there are no segmentations to group alike. */
export type SequencesPageAsksIfRunning = "read the pictures that document a series" | "the segmentations open now";
