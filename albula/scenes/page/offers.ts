// WHAT THE SCENES MODULE'S PAGE HALF OFFERS OTHER MODULES' PAGE HALVES, posted in the page's catalog of services
// (declaration.ts says what each takes and gives back, its version and its sentence; Ron, 2026-11-17 morning, "The page
// halves also reach other modules only through the core": "A"). The list of scans open now is made by page/main.ts on the
// core and handed here, as the server hands the database module its state.

import type { PagePoster } from "../../page/catalog.ts";
import type { ScansOpen, ScenesPageOffers } from "./declaration.ts";
import { dayOf, type OpenScans, realDescription } from "./open-scans.ts";

/** Posts every service the Scenes module's page half offers, the list being `open`. */
export function offerScenesPage(post: PagePoster<ScenesPageOffers>, open: OpenScans): ReturnType<PagePoster<ScenesPageOffers>> {
  return post({
    "the scans open now": { version: 7, what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change; each says the modality it was opened with; a scan opened from a file says the database and series it was put into; each volume says its copy's own label and its timing, and a frame of a series the display it is drawn with, the series' own; a volume that is a part of its series says which in its timing (its kind: a pass or a localizer, each a volume of its own, or a frame of a series in time within it); the passes of one contrast run shown as one stack, a scan made for display from them (its passes, which pass each of its slices comes from), listed apart from the scans opened; a working copy opened in part, only the volumes asked for (the others of a series partly open are not read again).", run: (): ScansOpen => open },
    "say a DICOM date as a day": { version: 1, what: "A date as people read it (2026-09-06), from either form a record holds; empty when it is neither.", run: dayOf },
    "say a series' description": { version: 1, what: "A series' description, or nothing when it says nothing (\"none\", \"n/a\", \"-\").", run: realDescription },
  });
}
