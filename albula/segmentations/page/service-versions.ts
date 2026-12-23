// EVERY VERSION OF EVERY SERVICE THE SEGMENTATIONS MODULE'S PAGE HALF OFFERS, KEPT (Albula version 2, step 6 piece 1; Ron,
// 2026-11-17 morning, "A service's version follows its shape, and its meaning is the provider's to declare"). Types only:
// each version's shape written out (frozen copies, named …V1), compared by the type check with the declaration
// (core/versions.ts). The core's own types (its Result) are the core's, not frozen here.
//
// TO CHANGE A SERVICE: change it in declaration.ts, raise its version there, and add the new shape here beside the old.
// Version 1: 2026-11-21. Version 2: 2026-11-21, night (step 6 piece 4): a segmentation handed to be opened may leave out
// whether it is shown in 3D (a scene that does not say; the panel's eye then shows it in 3D, as version 1 did). Version 3:
// 2026-11-22 (step 6 piece 5a): how each is shown now (stateOf), those the person took out (removed, forgetRemoved, and
// close's `removed`), for a scene's save. Version 4: 2026-11-22 (step 6 piece 5b): a segmentation opened alone may follow
// Albula's colors (followAlbulaColors). Version 5: 2026-11-22: which are shown in other colors than Albula's (offScheme,
// useAlbulaColors). Version 6: 2026-11-22: a segmentation's scores used (useScores; SCORES-PLAN.md, piece 1). Version 7:
// 2026-11-22: the scores with the distance to the nearest surface. Version 8: 2026-11-22: the scores matched first by the
// network's names, else by codes (piece 3b). Version 9: 2026-11-23 (step 6 piece 4c-1): those not saved in a database
// (unsaved), one as a save writes it (toSave), what it was saved as (savedAs), and the Save the unsaved work offers for
// them (saveUnsavedWith). Version 10: 2026-11-23 (step 6 piece 4d; its critic, finding 1): savedAs names the database it was
// saved into (a scan opened from a file goes into one at the save). Version 11: 2026-11-27 (step 7, one grouping on every
// frame): foldLike, a segmentation folded as another is, so the Sequences module gives a member arriving at a step the
// grouping of the member leaving. Version 12: 2026-11-28: useScores and the scores' ticket taken out (the AI model's scores,
// SCORES-PLAN.md, "Taken out"). Version 13: 2026-12-13 (DECISIONS.md, "[2D] and [3D] on every row of All structures"): a
// structure handed to be opened, put back or said now may say whether it is shown in the slices (visible2D) and in 3D
// (visible3D), each on its own; none: both, as before. "place structures in the body's regions" version 1: 2026-11-27, evening (AI segmentations'
// network browser, version 1's regions.ts).

import type { Result } from "../../core/core.ts";
import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { SegmentationsPageOffers } from "./declaration.ts";

// THE CHECK: the build's type check refuses this line while any service differs from the shape kept for its version.
export type SegmentationsPageOffersChecked = NoProblems<VersionProblems<SegmentationsPageOffers, SegmentationsPageOffersKept>>;

/** Every version of every service, by name and version number. */
export interface SegmentationsPageOffersKept {
  "the segmentations open now": {
    1: { version: 1; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does."; run: () => SegmentationsOpenV1 };
    2: { version: 2; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does."; run: () => SegmentationsOpenV2 };
    3: { version: 3; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out."; run: () => SegmentationsOpenV3 };
    4: { version: 4; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use."; run: () => SegmentationsOpenV4 };
    5: { version: 5; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors."; run: () => SegmentationsOpenV5 };
    6: { version: 6; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It uses a segmentation's scores, when it is handed them, for the borders between its structures in 3D."; run: () => SegmentationsOpenV6 };
    7: { version: 7; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It uses a segmentation's scores, when it is handed them, for the borders between its structures in 3D, and for their surfaces where the scores hold the distance to them."; run: () => SegmentationsOpenV7 };
    8: { version: 8; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It uses a segmentation's scores, when it is handed them, for the borders between its structures in 3D, and for their surfaces where the scores hold the distance to them; a structure is matched first by its name in its file as the network named it, else by codes (for one whose file gives none, the codes that name means)."; run: () => SegmentationsOpenV8 };
    9: { version: 9; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It uses a segmentation's scores, when it is handed them, for the borders between its structures in 3D, and for their surfaces where the scores hold the distance to them; a structure is matched first by its name in its file as the network named it, else by codes (for one whose file gives none, the codes that name means). It says which are not saved in a database, gives one as a save writes it, and takes what it was saved as."; run: () => SegmentationsOpenV9 };
    10: { version: 10; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It uses a segmentation's scores, when it is handed them, for the borders between its structures in 3D, and for their surfaces where the scores hold the distance to them; a structure is matched first by its name in its file as the network named it, else by codes (for one whose file gives none, the codes that name means). It says which are not saved in a database, gives one as a save writes it, and takes what it was saved as, the database included (one whose scan went into a database from a file)."; run: () => SegmentationsOpenV10 };
    11: { version: 11; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It uses a segmentation's scores, when it is handed them, for the borders between its structures in 3D, and for their surfaces where the scores hold the distance to them; a structure is matched first by its name in its file as the network named it, else by codes (for one whose file gives none, the codes that name means). It says which are not saved in a database, gives one as a save writes it, and takes what it was saved as, the database included (one whose scan went into a database from a file). It folds one's groups of structures as another's are folded."; run: () => SegmentationsOpenV11 };
    12: { version: 12; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It says which are not saved in a database, gives one as a save writes it, and takes what it was saved as, the database included (one whose scan went into a database from a file). It folds one's groups of structures as another's are folded."; run: () => SegmentationsOpenV12 };
    13: { version: 13; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It says which are not saved in a database, gives one as a save writes it, and takes what it was saved as, the database included (one whose scan went into a database from a file). It folds one's groups of structures as another's are folded. It shows each structure in the slices and in 3D, each on its own."; run: () => SegmentationsOpenV13 };
  };
  "place structures in the body's regions": {
    1: { version: 1; what: "Places structures in the body's regions (head, neck, thorax, abdomen, pelvis, spine, limbs, whole body): each by its concept when Albula's anatomy table knows it, else by its name; a list of five or more regions is the whole body; a network's name read for regions when it lists no structures."; run: () => BodyRegionsV1 };
  };
}

// The types of version 1, frozen as they were on 2026-11-21.
interface StructureToOpenV1 { value: number; name: string; color: [number, number, number]; visible: boolean; opacity: number; kept: Record<string, unknown> }
interface SegmentationToOpenV1 {
  scan: string; name: string; layers: Uint8Array[]; structures: StructureToOpenV1[]; visible: boolean; visible3D: boolean; opacity: number;
  database: string; series: string; kept: Record<string, unknown>;
}
interface OpenSegmentationV1 {
  segmentation: string; display: string; scan: string; database: string; series: string;
  structures: { value: number; name: string; kept: Record<string, unknown> }[]; kept: Record<string, unknown>;
}
interface SegmentationLookV1 {
  structures: { value: number; name?: string; color?: [number, number, number]; visible?: boolean; opacity?: number; kept?: Record<string, unknown> }[];
  visible?: boolean; visible3D?: boolean; opacity?: number; kept?: Record<string, unknown>;
}
type SegmentationOpenedV1 = { ok: true; open: OpenSegmentationV1 } | { ok: false; why: string };
interface SegmentationsOpenV1 {
  open(s: SegmentationToOpenV1): SegmentationOpenedV1;
  list(): OpenSegmentationV1[];
  nameOf(segmentation: string): string | undefined;
  restyle(segmentation: string, look: SegmentationLookV1): Result;
  databaseRenamed(from: string, to: string): void;
  close(segmentation: string): Result;
  closeAll(segmentations?: string[]): void;
  onChange(fn: () => void): () => void;
  onClosing(fn: (segmentation: string) => void): () => void;
}

// The types of version 2, as on 2026-11-21, night: version 1's, a segmentation's 3D switch optional.
interface SegmentationToOpenV2 {
  scan: string; name: string; layers: Uint8Array[]; structures: StructureToOpenV1[]; visible: boolean; visible3D?: boolean; opacity: number;
  database: string; series: string; kept: Record<string, unknown>;
}
interface SegmentationsOpenV2 {
  open(s: SegmentationToOpenV2): SegmentationOpenedV1;
  list(): OpenSegmentationV1[];
  nameOf(segmentation: string): string | undefined;
  restyle(segmentation: string, look: SegmentationLookV1): Result;
  databaseRenamed(from: string, to: string): void;
  close(segmentation: string): Result;
  closeAll(segmentations?: string[]): void;
  onChange(fn: () => void): () => void;
  onClosing(fn: (segmentation: string) => void): () => void;
}

// The types of version 3, as on 2026-11-22: version 2's, with how each is shown now, those the person took out, and a name
// in what restyle puts back.
interface SegmentationStateV3 {
  name: string; visible: boolean; visible3D: boolean; opacity: number; order: number;
  structures: { value: number; name: string; color: [number, number, number]; visible: boolean; opacity: number; kept: Record<string, unknown> }[];
  kept: Record<string, unknown>;
}
interface SegmentationLookV3 {
  name?: string;
  structures: { value: number; name?: string; color?: [number, number, number]; visible?: boolean; opacity?: number; kept?: Record<string, unknown> }[];
  visible?: boolean; visible3D?: boolean; opacity?: number; kept?: Record<string, unknown>;
}
interface SegmentationsOpenV3 {
  open(s: SegmentationToOpenV2): SegmentationOpenedV1;
  list(): OpenSegmentationV1[];
  nameOf(segmentation: string): string | undefined;
  restyle(segmentation: string, look: SegmentationLookV3): Result;
  databaseRenamed(from: string, to: string): void;
  close(segmentation: string, removed?: boolean): Result;
  closeAll(segmentations?: string[], removed?: boolean): void;
  stateOf(segmentation: string): SegmentationStateV3 | undefined;
  removed(): { database: string; series: string }[];
  forgetRemoved(): void;
  onChange(fn: () => void): () => void;
  onClosing(fn: (segmentation: string) => void): () => void;
}

// The types of version 4, as on 2026-11-22: version 3's, a segmentation handed to be opened may be one from its file alone.
interface SegmentationToOpenV4 {
  scan: string; name: string; layers: Uint8Array[]; structures: StructureToOpenV1[]; visible: boolean; visible3D?: boolean; opacity: number;
  database: string; series: string; kept: Record<string, unknown>; fromFile?: boolean;
}
interface SegmentationsOpenV4 {
  open(s: SegmentationToOpenV4): SegmentationOpenedV1;
  list(): OpenSegmentationV1[];
  nameOf(segmentation: string): string | undefined;
  restyle(segmentation: string, look: SegmentationLookV3): Result;
  databaseRenamed(from: string, to: string): void;
  close(segmentation: string, removed?: boolean): Result;
  closeAll(segmentations?: string[], removed?: boolean): void;
  stateOf(segmentation: string): SegmentationStateV3 | undefined;
  removed(): { database: string; series: string }[];
  forgetRemoved(): void;
  onChange(fn: () => void): () => void;
  onClosing(fn: (segmentation: string) => void): () => void;
}

// The types of version 5, as on 2026-11-22: version 4's, with offScheme and useAlbulaColors.
interface SegmentationsOpenV5 extends SegmentationsOpenV4 {
  offScheme(): { segmentation: string; name: string; differ: number }[];
  useAlbulaColors(segmentation: string): number;
}

// The types of version 6, as on 2026-11-22: version 5's, with useScores (SCORES-PLAN.md, piece 1).
interface ScoresToUseV6 {
  dims: [number, number, number]; ijkToRAS: number[]; junction: { zero: number; span: number; truncation: number };
  classes: { rank: number; value: number; name: string; codes: { scheme: string; code: string }[] }[]; task: string; volumes: Uint8Array[];
}
interface SegmentationsOpenV6 extends SegmentationsOpenV5 {
  useScores(segmentation: string, scores: ScoresToUseV6): string | undefined;
}

// The types of version 7, as on 2026-11-22: version 6's, the scores with the distance to the nearest surface (SCORES-PLAN.md,
// outer surfaces; solid-label-versions.ts v5).
interface ScoresToUseV7 extends ScoresToUseV6 { distance?: { max: number; truncation: number } }
interface SegmentationsOpenV7 extends SegmentationsOpenV5 {
  useScores(segmentation: string, scores: ScoresToUseV7): string | undefined;
}

// Version 8, 2026-11-22: version 7's shape; the scores matched first by the network's names, else by codes (piece 3b).
type SegmentationsOpenV8 = SegmentationsOpenV7;

// Version 9, 2026-11-23 (step 6 piece 4c-1): version 8's, with unsaved, toSave, savedAs and saveUnsavedWith.
interface SegmentationForSaveV9 {
  scan: string; labels: Uint8Array; dims: [number, number, number];
  structures: { labelValue: number; name: string; color: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }[];
  name: string; algorithmName?: string; algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL"; merged?: boolean; codeTables?: string[];
  run?: Record<string, unknown>; scores?: string;
}
interface SegmentationsOpenV9 extends SegmentationsOpenV7 {
  unsaved(): OpenSegmentationV1[];
  toSave(segmentation: string): { ok: true; save: SegmentationForSaveV9 } | { ok: false; why: string };
  savedAs(segmentation: string, saved: { series: string; study: string; sop: string; sopClass: string; name: string }): Result;
  saveUnsavedWith(save: (() => Promise<boolean>) | undefined): void;
}

// Version 10, 2026-11-23 (step 6 piece 4d; its critic, finding 1): version 9's, savedAs naming the database it was saved into.
interface SegmentationsOpenV10 extends Omit<SegmentationsOpenV9, "savedAs"> {
  savedAs(segmentation: string, saved: { database: string; series: string; study: string; sop: string; sopClass: string; name: string }): Result;
}

// Version 11, 2026-11-27: version 10's, and foldLike.
interface SegmentationsOpenV11 extends SegmentationsOpenV10 {
  foldLike(segmentation: string, like: string): void;
}

// Version 12, 2026-11-28 (the AI model's scores taken out, SCORES-PLAN.md, "Taken out"): version 11's, without useScores,
// and a segmentation to save without its scores' ticket.
interface SegmentationsOpenV12 extends Omit<SegmentationsOpenV11, "useScores" | "toSave"> {
  toSave(segmentation: string): { ok: true; save: Omit<SegmentationForSaveV9, "scores"> } | { ok: false; why: string };
}

// Version 13, 2026-12-13 (each structure in the slices and in 3D on its own): version 12's, a structure handed to be opened,
// put back (restyle) or said now (stateOf) with its own switches in the slices and in 3D.
interface StructureToOpenV13 {
  value: number; name: string; color: [number, number, number]; visible: boolean; visible2D?: boolean; visible3D?: boolean; opacity: number;
  kept: Record<string, unknown>;
}
interface SegmentationToOpenV13 {
  scan: string; name: string; layers: Uint8Array[]; structures: StructureToOpenV13[]; visible: boolean; visible3D?: boolean; opacity: number;
  database: string; series: string; kept: Record<string, unknown>; fromFile?: boolean;
}
interface SegmentationLookV13 {
  name?: string;
  structures: { value: number; name?: string; color?: [number, number, number]; visible?: boolean; visible2D?: boolean; visible3D?: boolean; opacity?: number; kept?: Record<string, unknown> }[];
  visible?: boolean; visible3D?: boolean; opacity?: number; kept?: Record<string, unknown>;
}
interface SegmentationStateV13 {
  name: string; visible: boolean; visible3D: boolean; opacity: number; order: number;
  structures: { value: number; name: string; color: [number, number, number]; visible: boolean; visible2D?: boolean; visible3D?: boolean; opacity: number; kept: Record<string, unknown> }[];
  kept: Record<string, unknown>;
}
interface SegmentationsOpenV13 extends Omit<SegmentationsOpenV12, "open" | "restyle" | "stateOf"> {
  open(s: SegmentationToOpenV13): SegmentationOpenedV1;
  restyle(segmentation: string, look: SegmentationLookV13): Result;
  stateOf(segmentation: string): SegmentationStateV13 | undefined;
}

// "place structures in the body's regions", version 1, 2026-11-27 (the network browser).
interface BodyRegionsV1 {
  regions: readonly string[];
  ofStructures(names: readonly string[]): { regions: string[]; unknown: number };
  ofNetworkName(name: string): string[];
}
