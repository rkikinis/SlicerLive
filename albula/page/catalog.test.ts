// THE PAGE'S CATALOG OF SERVICES, as page/main.ts puts it together (Ron, 2026-11-17 morning, "The page halves also reach
// other modules only through the core": "A"): the database module's page half, Scenes' and Segmentations' post every service
// they declare; Load / Save's asker reaches each one it declares; a module not started is said so, with its reason.

import { Core } from "../core/core.ts";
import { standardRegistry } from "../core/kinds.ts";
import { Services } from "../core/services.ts";
import { assert, assertEquals, assertThrows } from "../core/testing.testing.ts";
import type { PageCatalog } from "./catalog.ts";
import { offerDatabasePage } from "../database/page/offers.ts";
import type { DatabasePageOffers } from "../database/page/declaration.ts";
import { offerScenesPage } from "../scenes/page/offers.ts";
import type { ScenesPageOffers } from "../scenes/page/declaration.ts";
import type { LoadSavePageAsks } from "../load-save/page/declaration.ts";
import { OpenScans } from "../scenes/page/open-scans.ts";
import { offerSegmentationsPage } from "../segmentations/page/offers.ts";
import type { SegmentationsPageOffers } from "../segmentations/page/declaration.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";

/** Each service Load / Save asks for, and the version it asks for (load-save/page/declaration.ts; "save a scene" is at 2 since
 *  step 5 piece 4c: critic 2026-11-20, finding 3, the test asked every one at 1). */
const LOAD_SAVE_VERSION: Partial<Record<keyof LoadSavePageAsks, number>> = { "save a scene": 3, "read what a database holds": 3, "the segmentations open now": 13, "the scans open now": 7, "read a segmentation onto a scan's grid": 3, "save a segmentation into a database": 4, "say which volume a segmentation was drawn on": 3 };
const LOAD_SAVE_ASKS: (keyof LoadSavePageAsks)[] = [
  "list the databases", "choose the current database", "read what a database holds", "explain a series", "set the collection of series",
  "change a cohort", "delete series from a database", "open a series' working copy", "find a looked-at file's working copy",
  "say the scratch place's name", "show Manage databases", "open the Transfer window", "the scans open now", "say a DICOM date as a day",
  "say a series' description", "read a saved scene", "save a scene", "rename a saved scene", "change a saved scene's description", "describe a series for a scene", "list a saved scene's versions", "read a version of a saved scene", "say where a scene's picture is", "delete a version of a saved scene", "delete a saved scene",
  "keep a scene's unsaved work", "read a scene's unsaved work", "discard a scene's unsaved work",
  "read a segmentation onto a scan's grid", "the segmentations open now",
  "save a segmentation into a database", "put a file's scan into a database", "say which volume a segmentation was drawn on",
];

Deno.test("page catalog: every module that offers posts every service, by its owner; Load / Save's asker reaches each one it declares", () => {
  const s = new Services<PageCatalog>();
  const core = new Core(standardRegistry());
  const open = new OpenScans(core), segs = new OpenSegmentations(core);
  s.ready({
    ...offerDatabasePage(s.posterFor<DatabasePageOffers>("the database module")), ...offerScenesPage(s.posterFor<ScenesPageOffers>("the Scenes module"), open),
    ...offerSegmentationsPage(s.posterFor<SegmentationsPageOffers>("the Segmentations module"), segs),
  });
  const owners = new Map(s.list().map((p) => [p.name, p.owner]));
  assertEquals(owners.size, 36); // "say where a series lies" since 2026-12-11 (Two Studies); "read a segmentation's scores" taken out 2026-11-28; "place structures in the body's regions" since 2026-11-27 (the network browser), "read the pictures that document a series" since step 7 piece 3, "say which volume a segmentation was drawn on" since piece 4; "read a saved scene" since step 5 piece 3a, "save a scene" since piece 4, "rename a saved scene" since 4b, "change a saved scene's description" since 9, "describe a series for a scene" since 4d, four for the versions since 6a, "delete a saved scene" since 6b, three for the unsaved work since 7; a segmentation read and the segmentations open since step 6 piece 1; "save a segmentation into a database" since piece 4b-2; "put a file's scan into a database" since piece 4d
  assertEquals(owners.get("open a series' working copy"), "the database module");
  assertEquals(owners.get("the scans open now"), "the Scenes module");
  assertEquals(owners.get("the segmentations open now"), "the Segmentations module");
  assertEquals(owners.get("place structures in the body's regions"), "the Segmentations module");
  assertEquals(owners.get("read a segmentation onto a scan's grid"), "the database module");
  const ask = s.askerFor<LoadSavePageAsks>();
  // deno-lint-ignore no-explicit-any
  for (const n of LOAD_SAVE_ASKS) assert(typeof (ask as any)(n, LOAD_SAVE_VERSION[n] ?? 1) === "function", n);
  assertEquals(ask("the scans open now", 7)(), open);
  assertEquals(ask("the segmentations open now", 13)(), segs);
  assertEquals(ask("say a DICOM date as a day", 1)("20260906.0"), "2026-09-06");
  assertEquals(ask("say a series' description", 1)("n/a"), "");
});

Deno.test("page catalog: a module's page half not started posts nothing, and an ask for its service says why", () => {
  const s = new Services<PageCatalog>();
  s.ready({
    ...offerDatabasePage(s.posterFor<DatabasePageOffers>("the database module")),
    ...s.notStarted<ScenesPageOffers>("the Scenes module", ["the scans open now", "say a DICOM date as a day", "say a series' description"], "it is switched off in Settings"),
    ...s.notStarted<SegmentationsPageOffers>("the Segmentations module", ["the segmentations open now"], "it is switched off in Settings"),
  });
  const e = assertThrows(() => s.askerFor<LoadSavePageAsks>()("the scans open now", 7));
  assertEquals(e.message, "“the scans open now” is not offered now: the Scenes module does not run (it is switched off in Settings).");
});
