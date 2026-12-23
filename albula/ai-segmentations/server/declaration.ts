// THE AI SEGMENTATIONS MODULE'S DECLARATION, its server half (Albula version 2, 2026-11-22; SCORES-PLAN.md in version 2's
// folder, piece 2; Ron, 2026-11-22: "Both together now", then "For the rest: go"). Types only: nothing here runs. Read by
// the build before any of its code runs (Ron, 2026-11-10).
//
// Its server half is the connection to haversack (Michael Halle's segmentation server, on this Mac): it passes the page's
// questions on, with haversack's password, which never reaches the page (version 1's desktop/haversack-proxy.ts, its
// reasons); the run (run.ts, piece 3a); and the import job (import-job.ts, 2026-12-17). It offers no service to other
// modules; it asks the Databases module, the Format repository and the Segmentations module (below).

import type { Declared } from "../../catalog.ts";

/** The module's server half offers no service to other modules. */
export type AiSegmentationsServerOffers = Record<never, never>;

/** What the server half asks (pieces 3a, 3b): the Databases module, for a scan's working copy held in use while it is read;
 *  the Format repository, for the scan as NRRD and for the result read; and, for the import job (2026-12-17), the Databases
 *  module's five services for a background job and the Segmentations module's naming. (A run's scores, asked 2026-11-22 to 11-27, are no
 *  longer: SCORES-PLAN.md, "Taken out".) */
export type AiSegmentationsServerAsks = Declared<{
  "find a database's folder by its name": 1;
  "find a series' working copy": 1;
  "hold a database in use": 1;
  "write a scan's working copy as an NRRD file": 1;
  "read a segmentation file onto a scan's grid": 1;
  // THE IMPORT JOB's (import-job.ts; AI-AT-IMPORT-PLAN.md step 6, 2026-12-17): the databases, their new series, what was
  // made from one, a result saved under its scan, an outcome kept, a series claimed; and the Segmentations module's naming.
  "list the databases": 2;
  "list the series made ready since a time": 1;
  "list what was made from a series": 1;
  "save a segmentation under its scan": 1;
  "remember a job's outcome for a series": 1;
  "claim a series for a job": 1;
  "name, color and code a network's structures": 1;
}>;

/** THE AI SEGMENTATIONS MODULE'S PART OF THE SETTINGS FILE (AI-AT-IMPORT-PLAN.md step 7, 2026-12-17 night; Ron, 2026-11-17:
 *  each module owns its part, each part its own version; versions.ts keeps every version). Stored under "ai-segmentations". */
export interface AiSegmentationsSettings {
  version: 1;
  /** The import job switched on or off by the person (Ron, 2026-12-16: one switch for all databases); none stored: the
   *  default (import-switch.ts). */
  importJob?: "on" | "off";
  /** When the import job was first on in this Albula (a time stamp): each database's first look starts there, so series
   *  added while Albula was not running are caught at its start, and older ones never by themselves. */
  importJobSince?: string;
}
