// THE PAGE'S CATALOG'S TYPES, ONE PLACE (Albula version 2; Ron, 2026-11-17 morning, "The page halves also reach other
// modules only through the core": "A"; as albula/catalog.ts for the server half). Every module's page declaration of what
// it offers, gathered. A page half asks the core's catalog (core/services.ts, held by page/main.ts) by a name here and the
// version it was written for; the build's type check refuses a name nobody offers, or a version that is not the one
// offered. Types only: nothing here runs.
//
// A module's page half may import from another module nothing but this file's types (the build's check,
// tools/build-lib.ts halvesProblems). Every module's page declaration that offers something is gathered here; the build
// refuses one left out, and a service two modules offer (declarationProblems).

import type { AskerOf, PosterOf, Services } from "../core/services.ts";
import type { NoProblems, VersionProblems } from "../core/versions.ts";
import type { DatabasePageOffers, DatabasePageOffersKept } from "../database/page/declaration.ts";
import type { ScenesPageOffers, ScenesPageOffersKept } from "../scenes/page/declaration.ts";
import type { SegmentationsPageOffers, SegmentationsPageOffersKept } from "../segmentations/page/declaration.ts";

/** Every service any module's page half offers, by its name. */
export type PageCatalog = DatabasePageOffers & ScenesPageOffers & SegmentationsPageOffers;

/** Every version of every service in the page's catalog, kept by the module that offers it. */
export type PageCatalogKept = DatabasePageOffersKept & ScenesPageOffersKept & SegmentationsPageOffersKept;

/** THE CHECK, FOR EVERY MODULE: every service in the page's catalog is the shape kept for its version. */
export type PageCatalogVersionsChecked = NoProblems<VersionProblems<PageCatalog, PageCatalogKept>>;

/** The core's catalog of services, for the page. Only page/main.ts holds it. */
export type PageServices = Services<PageCatalog>;

/** What a page half asks with (given by page/main.ts): only the names its declaration's asks list, at their versions. */
export type PageAsker<A> = AskerOf<PageCatalog, A>;

/** What a page half posts its offers with (given by page/main.ts): every service its declaration offers. */
export type PagePoster<O> = PosterOf<PageCatalog, O>;

/** A page half's declared asks, written `DeclaredOnPage<{ "name": version; … }>`: each name one that some module's page
 *  half offers, at the version it offers. */
export type DeclaredOnPage<T extends { [N in keyof T]: N extends keyof PageCatalog ? PageCatalog[N]["version"] : never }> = T;
