// THE CATALOG'S TYPES, ONE PLACE (Albula version 2, 2026-11-16; Ron: "It maps into that one place for each piece of
// information"; SERVER-CORE.md item 5): every module's declaration of what it offers, gathered. A module asks the core's
// catalog (core/services.ts) by a name here and the version it was written for; the build's type check refuses a
// name nobody offers, or a version that is not the one offered. Types only: nothing here runs.
//
// A module may import from another module nothing but this file's types (the build's check, tools/build-lib.ts
// halvesProblems). Every module's declaration that offers something is gathered here; the build refuses one left out, and
// a service two modules offer (declarationProblems).

import type { AskerOf, PosterOf, Services } from "./core/services.ts";
import type { NoProblems, VersionProblems } from "./core/versions.ts";
import type { DatabaseOffers, DatabaseOffersKept } from "./database/server/declaration.ts";
import type { IoOffers, IoOffersKept } from "./io/server/declaration.ts";
import type { SegmentationsServerOffers, SegmentationsServerOffersKept } from "./segmentations/server/declaration.ts";

/** Every service any module offers, by its name. */
export type Catalog = DatabaseOffers & IoOffers & SegmentationsServerOffers;

/** Every version of every service in the catalog, kept by the module that offers it (Ron, 2026-11-17 morning: "A
 *  service's version follows its shape"). A module that offers services adds its kept versions here beside its offers. */
export type CatalogKept = DatabaseOffersKept & IoOffersKept & SegmentationsServerOffersKept;

/** THE CHECK, FOR EVERY MODULE (critic 2026-11-17, qa/2026-11-17-service-versions.md finding 5: only the database module
 *  was checked, by a line in its own folder): every service in the catalog is the shape kept for its version. A module's
 *  offers gathered into the catalog without its kept versions are named here, each "no shape is kept for it". */
export type CatalogVersionsChecked = NoProblems<VersionProblems<Catalog, CatalogKept>>;

/** The core's catalog of services, for this app. Only albula/server.ts holds it. */
export type AppServices = Services<Catalog>;

/** What a module asks with (given by server.ts): only the names its declaration's asks list, at their versions. */
export type Asker<A> = AskerOf<Catalog, A>;

/** What a module posts its offers with (given by server.ts): every service its declaration offers. */
export type Poster<O> = PosterOf<Catalog, O>;

/** A module's declared asks, written `Declared<{ "name": version; … }>`: each name one that some module offers, at the
 *  version it offers (the type check refuses any other). */
export type Declared<T extends { [N in keyof T]: N extends keyof Catalog ? Catalog[N]["version"] : never }> = T;
