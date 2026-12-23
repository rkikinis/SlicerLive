// WHAT THE AI SEGMENTATIONS MODULE'S PAGE HALF ASKS OTHER MODULES FOR, through the page's catalog, by what each does (as
// Load / Save's page/asks.ts): it imports no other module's files.

import type { PageAsker, PageCatalog } from "../../page/catalog.ts";
import type { AiSegmentationsPageAsks } from "./declaration.ts";

let asker: PageAsker<AiSegmentationsPageAsks> | undefined;

/** Given its asker by page/main.ts. */
export function askWith(a: PageAsker<AiSegmentationsPageAsks>): void { asker = a; }

/** The service `name`, at the version the module was written for: only a name its declaration lists. */
export function ask<N extends keyof AiSegmentationsPageAsks & keyof PageCatalog & string>(name: N, version: AiSegmentationsPageAsks[N] & PageCatalog[N]["version"]): PageCatalog[N]["run"] {
  if (!asker) throw new Error("AI segmentations asked for another module's service before it was started.");
  return asker(name, version);
}
