// THE SEGMENTATIONS MODULE'S DECLARATION, its server half (Albula version 2, step 6 piece 4, third part, 2026-11-21; STEP-6.md,
// round 5 of its plan's critic, P4: "its looks and choices that are shown elsewhere (the color scheme ... in Settings)").
// Types only: nothing here runs. Read by the build before any of its code runs (Ron, 2026-11-10).
//
// Its server half keeps the module's part of the settings file, the color scheme chosen in Settings (version 1: Settings ›
// General › Colors; logic/anatomy/palettes.ts, copied into shared/anatomy/palettes.ts), and, since 2026-12-16, offers one
// service: a network's structures named, colored and coded for a save made on the server (the import job). It asks none
// (one level deep, the strict rule).

/** A network's structure as the reader of its result file gives it (the I/O module's "read a segmentation file onto a
 *  scan's grid", as the AI panel opens a result): its number in the label map, its label there, its color (0 to 1) when the
 *  file gives one. Hand them all, in the reader's order: the colors are settled over them together (the critic of step 3,
 *  finding 1). */
export interface NetworkStructure { value: number; name: string; color?: [number, number, number] }

/** One structure as a save writes it: its number, name as Albula names it, color (0 to 1), its codes (the catalog's, as
 *  "SCT:…", with the type's meaning, laterality, a category other than anatomy), and the network's own name for it. */
export interface StructureForSave { labelValue: number; name: string; color: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }

/** A network's result made ready to save: its structures, the network as the algorithm, the code tables of its naming,
 *  and the color scheme the colors came from. */
export interface NetworkResultForSave { structures: StructureForSave[]; algorithmName: string; algorithmType: "AUTOMATIC"; codeTables?: string[]; colorScheme: number }

/** WHAT THE MODULE'S SERVER HALF OFFERS (AI-AT-IMPORT-PLAN.md in version 2's folder, service 6, 2026-12-16 night): a
 *  network's structures named, colored and coded as the page names, colors and codes a result it opens and saves (the
 *  same code: shared/network-structures.ts), in the color scheme chosen in Settings. It asks nobody, so it may offer. */
export interface SegmentationsServerOffers {
  "name, color and code a network's structures": { version: 1; what: "A network's structures as the reader of its result file gives them (those with voxels, in its numbering and order: the colors are settled over them together), named, colored and coded as the page names, colors and codes a result it opens and saves (Albula's names in the built-in terminologies, the color scheme kept in Settings as the page takes it at its start, the catalog's codes), with the network as the algorithm and the code tables of its naming; refused in words for what the page refuses."; run: (network: string, structures: NetworkStructure[]) => Promise<NetworkResultForSave> };
}

export type { SegmentationsServerOffersKept } from "./service-versions.ts";

/** The module's server half asks no other module for anything. */
export type SegmentationsServerAsks = Record<never, never>;

/** THE SEGMENTATIONS MODULE'S PART OF THE SETTINGS FILE (Ron, 2026-11-17 morning: each module owns its part, each part its own
 *  version; versions.ts keeps every version). Stored under "segmentations". */
export interface SegmentationsSettings {
  version: 1;
  /** The color scheme new colors come from and Use Albula's colors brings a segmentation to, by its version
   *  (shared/anatomy/palettes.ts PALETTES). None stored: the newest one meant for everyday use. */
  colorScheme?: number;
}
