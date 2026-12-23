// THE VOLUME RENDERING MODULE'S DECLARATION, its page half (Albula version 2, 2026-12-16; Ron: "Please port the volume
// rendering module from v1, so I could play with transfer functions"; VOLUME-RENDERING-PORT.md). Types only: nothing here
// runs. The build reads it with Deno's own reader and writes what it says into the list of modules Albula reads at start
// (core/server/modules.ts). Its name is Slicer's (Modules/Loadable/VolumeRendering) and version 1's.

import type { DeclaredOnPage } from "../../page/catalog.ts";

/** The module's name for people: Settings › Modules, and the reasons said when it does not run. */
export type VolumeRenderingTitle = "Volume Rendering";

/** It offers no service to other modules: it gives the core the scans' starting curves and writes their transfer
 *  functions through the core. */
export type VolumeRenderingPageOffers = Record<never, never>;

/** What it asks other modules' page halves for: the scans open now (Scenes), for its list of volumes and each scan's
 *  modality (a CT starts with a CT preset). */
export type VolumeRenderingPageAsks = DeclaredOnPage<{
  "the scans open now": 7;
}>;
