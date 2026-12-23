// WHAT THE DATABASES MODULE ASKS OTHER MODULES FOR: only the I/O module, the one module any module may ask (Ron,
// 2026-11-22, 15:17, "Yes D"; DECISIONS.md "An I/O module"), through the core's catalog, by what it does; its server half
// imports no other module's files. Given an asker when it claims its addresses (as Load / Save's asks.ts).

import type { Asker, Catalog } from "../../catalog.ts";
import type { DatabaseAsks } from "./declaration.ts";

/** The service `name`, at the version the Databases module was written for: only a name its declaration lists. */
export type Ask = <N extends keyof DatabaseAsks & keyof Catalog & string>(name: N, version: DatabaseAsks[N] & Catalog[N]["version"]) => Catalog[N]["run"];

/** The Databases module's way to ask, from the asker it is given. */
export function askWith(asker: Asker<DatabaseAsks>): Ask {
  return (name, version) => asker(name, version);
}
