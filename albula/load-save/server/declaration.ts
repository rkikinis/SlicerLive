// LOAD / SAVE'S DECLARATION, its server half (Albula version 2; Ron, 2026-11-10: "every module ships a short declaration
// that Albula reads before running any of its code", and "every build checks that a module's declared needs match
// exactly what it uses"; 2026-11-16: services "posted by what they do"; SERVER-CORE.md item 5). Types only: nothing here
// runs.
//
// What it offers other modules: nothing yet. What it asks for, each by the name of what it does and the version it was
// written for. The type check refuses an ask not listed here (Load / Save is given only an asker whose type takes these
// names, asks.ts) and a version other than the one offered (Declared); the build refuses a name listed here that the
// code never names, and a service's name in the code that is not listed here (tools/build-lib.ts declarationProblems).

import type { Declared } from "../../catalog.ts";

/** Load / Save offers no service to other modules. */
export type LoadSaveOffers = Record<never, never>;

/** LOAD / SAVE'S PART OF THE SETTINGS FILE (Ron, 2026-11-17 morning: each module owns its part, each part its own version,
 *  checked as the services' are; versions.ts keeps every version). Stored under "load-save". */
export interface LoadSaveSettings {
  version: 1;
  /** Where Save › As a file… writes. None stored: the top of Downloads in iCloud Drive, else the top of Downloads.
   *  "~/" means the person's home folder. */
  downloads?: string;
}

/** What Load / Save asks other modules for: the database module's services, and the I/O module's NRRD writing (since 2026-11-22). */
export type LoadSaveAsks = Declared<{
  "write a scan's working copy as an NRRD file": 1;
  "list the databases": 2;
  "find a database's folder by its name": 1;
  "say where the databases are": 1;
  "say the scratch place's name": 1;
  "the scratch place": 1;
  "keep a dropped file": 1;
  "add scans to a database": 1;
  "list the files under a folder": 1;
  "say what a folder is": 1;
  "say where a database would go": 1;
  "bring a database in whole": 1;
  "make working copies soon": 1;
  "make the working copy of a volume file": 1;
  "list a series' files": 1;
  "write a scene as one file": 1;
  "remove a scene's file": 1;
  "say whether a file is a scene's file": 1;
  "open a scene's file": 2;
  "find a series' working copy": 1;
  "hold a database in use": 1;
  "write a segmentation as a .seg.nrrd file": 1;
  "write segmentations' surfaces as STL or OBJ": 1;
  "read a segmentation file onto a scan's grid": 1;
}>;
