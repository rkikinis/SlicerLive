// EVERY VERSION OF EVERY SERVICE THE SEGMENTATIONS MODULE'S SERVER HALF OFFERS, KEPT (as database/server/service-versions.ts
// keeps the database module's: Ron, 2026-11-17 morning, DECISIONS "A service's version follows its shape"). Types only.
//
// TO CHANGE A SERVICE: change it in declaration.ts, raise its version there, and add the new shape here beside the old one.

import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { SegmentationsServerOffers } from "./declaration.ts";

// THE CHECK: the build's type check refuses this line while any service differs from the shape kept for its version.
export type SegmentationsServerOffersChecked = NoProblems<VersionProblems<SegmentationsServerOffers, SegmentationsServerOffersKept>>;

/** Every version of every service, by name and version number. */
export interface SegmentationsServerOffersKept {
  // 2026-12-16 night, the import job (AI-AT-IMPORT-PLAN.md service 6).
  "name, color and code a network's structures": { 1: { version: 1; what: "A network's structures as the reader of its result file gives them (those with voxels, in its numbering and order: the colors are settled over them together), named, colored and coded as the page names, colors and codes a result it opens and saves (Albula's names in the built-in terminologies, the color scheme kept in Settings as the page takes it at its start, the catalog's codes), with the network as the algorithm and the code tables of its naming; refused in words for what the page refuses."; run: (network: string, structures: NetworkStructureV1[]) => Promise<NetworkResultForSaveV1> } };
}

interface NetworkStructureV1 { value: number; name: string; color?: [number, number, number] }
interface StructureForSaveV1 { labelValue: number; name: string; color: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }
interface NetworkResultForSaveV1 { structures: StructureForSaveV1[]; algorithmName: string; algorithmType: "AUTOMATIC"; codeTables?: string[]; colorScheme: number }
