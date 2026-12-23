// WHAT THE SEGMENTATIONS MODULE'S PAGE HALF OFFERS OTHER MODULES' PAGE HALVES, posted in the page's catalog of services
// (declaration.ts says what each takes and gives back, its version and its sentence). The list of segmentations open now is
// made by page/main.ts on the core and handed here, as the Scenes module's list of scans open is.

import type { PagePoster } from "../../page/catalog.ts";
import type { BodyRegions, SegmentationsOpen, SegmentationsPageOffers } from "./declaration.ts";
import { REGIONS, regionsOfStructures, regionsOfTaskName } from "../shared/anatomy/regions.ts";

/** Posts every service the Segmentations module's page half offers, the list being `open`. */
export function offerSegmentationsPage(post: PagePoster<SegmentationsPageOffers>, open: SegmentationsOpen): ReturnType<PagePoster<SegmentationsPageOffers>> {
  return post({
    "the segmentations open now": { version: 13, what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It says which are not saved in a database, gives one as a save writes it, and takes what it was saved as, the database included (one whose scan went into a database from a file). It folds one's groups of structures as another's are folded. It shows each structure in the slices and in 3D, each on its own.", run: () => open },
    "place structures in the body's regions": { version: 1, what: "Places structures in the body's regions (head, neck, thorax, abdomen, pelvis, spine, limbs, whole body): each by its concept when Albula's anatomy table knows it, else by its name; a list of five or more regions is the whole body; a network's name read for regions when it lists no structures.", run: (): BodyRegions => ({ regions: REGIONS, ofStructures: (names) => regionsOfStructures(names), ofNetworkName: (name) => regionsOfTaskName(name) }) },
  });
}
