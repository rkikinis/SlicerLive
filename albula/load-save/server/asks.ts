// WHAT LOAD / SAVE ASKS OTHER MODULES FOR, through the core's catalog of services, by what each does (SERVER-CORE.md
// item 5; Ron, 2026-11-16: "the core itself. posted by what they do"): its server half imports no other module's files.
// Load / Save is given an asker when it claims its addresses (addresses.ts), never the catalog itself (critic
// 2026-11-16, fifth round, finding 1); its type takes only the names its declaration lists, at the declared version.
// ONE PER SERVER MADE, NOT ONE PER PROCESS (later steps of the server core, 8; completeness review 2026-11-16, finding
// 16): the asker was kept in a variable of this file, so of two servers in one process (the tests make several, each
// with a databases folder of its own) Load / Save asked the last one's catalog. Now each claim makes its own `Ask` and
// hands it to the functions that ask.

import type { Asker, Catalog } from "../../catalog.ts";
import type { LoadSaveAsks } from "./declaration.ts";

/** The service `name`, at the version Load / Save was written for: only a name its declaration lists (declaration.ts). */
export type Ask = <N extends keyof LoadSaveAsks & keyof Catalog & string>(name: N, version: LoadSaveAsks[N] & Catalog[N]["version"]) => Catalog[N]["run"];

/** Load / Save's way to ask, from the asker it is given when it claims its addresses. */
export function askWith(asker: Asker<LoadSaveAsks>): Ask {
  return (name, version) => asker(name, version);
}
