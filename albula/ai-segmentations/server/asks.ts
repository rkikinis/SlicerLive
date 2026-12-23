// WHAT THE AI SEGMENTATIONS MODULE'S SERVER HALF ASKS OTHER MODULES FOR (piece 3a, 2026-11-22), through the core's catalog,
// by what each does: the Databases module (a scan's working copy, held in use while read) and the I/O module (the scan as
// NRRD). Its server half imports no other module's files; it is given an asker when it claims its addresses.

import type { Asker, Catalog } from "../../catalog.ts";
import type { AiSegmentationsServerAsks } from "./declaration.ts";

export type Ask = <N extends keyof AiSegmentationsServerAsks & keyof Catalog & string>(name: N, version: AiSegmentationsServerAsks[N] & Catalog[N]["version"]) => Catalog[N]["run"];

export function askWith(asker: Asker<AiSegmentationsServerAsks>): Ask {
  return (name, version) => asker(name, version);
}
