// THE SEGMENTATIONS MODULE'S DECLARATION, its page half (Albula version 2, step 6 piece 1; STEP-6.md, "Where segmentations
// live in the code", draft 6). Read by the build before any of its code runs (Ron, 2026-11-10: "every module ships a short
// declaration that Albula reads before running any of its code").
//
// UNDER THE STRICT RULE (Ron, 2026-11-11: "a module may ask another module to do something, one level deep"; held strictly
// since 11-16 and kept on 11-19, "Keep strict rule (Recommended)"): it offers services and asks for none. Load / Save, which
// offers nothing, does the asking: it reads a scene's segmentations from the database module and hands them here. What the
// panel needs of a scan (its name, its closing) it reads from the core, not from the Scenes module.
//
// What it holds of each structure that is medical (its codes, the model's own name for it, its place in the anatomy tree)
// stays here; the core holds the labels, names and colors as plain data (STEP-6.md; round 5 of its critic, P5).

import type { Result } from "../../core/core.ts";

/** The module's name for people: Settings › Modules, and the reasons said when it does not run. */
export type SegmentationsTitle = "Segmentations";

/** One structure handed to be opened: its number in the label maps, its name, how it is shown, and what the module keeps of
 *  it as it came (its codes, the model's own name for it, its file's label: a scene's segment fields, carried unchanged). */
export interface StructureToOpen {
  value: number;
  name: string;
  /** Red, green and blue, 0 to 1. */
  color: [number, number, number];
  visible: boolean;
  /** Shown in the slices, and in 3D, each on its own (version 13, 2026-12-13; Slicer's segment Visible2DFill and
   *  Visible3D): none is shown in both, as every structure was before. `visible` stays its switch for both. */
  visible2D?: boolean;
  visible3D?: boolean;
  opacity: number;
  kept: Record<string, unknown>;
}

/** A segmentation handed to be opened (step 6 piece 1): the scan it lies on (the core's entry), its label maps on that scan's
 *  grid (the first, then any for overlapping structures), its structures, how it is shown, where it came from, and what the
 *  module keeps of it as it came (a scene's segmentation node's other fields: its model, color scheme, folded groups,
 *  file reference, carried unchanged and written back by a save). */
export interface SegmentationToOpen {
  scan: string;
  name: string;
  layers: Uint8Array[];
  structures: StructureToOpen[];
  visible: boolean;
  /** Shown in 3D; none when the scene does not say (then as in the slices, and the panel's eye shows it in 3D: version 1's
   *  `visible3D ?? true`). */
  visible3D?: boolean;
  opacity: number;
  database: string;
  series: string;
  kept: Record<string, unknown>;
  /** OPENED FROM ITS FILE ALONE, from the database window (version 4, step 6 piece 5b; version 1's load, load-panel.ts at
   *  the branch v1, :870-925, and its followAlbulaColors): each structure is named by what the catalog knows it to be
   *  (FreeSurfer's table first when the model, `kept.model`, numbers as FreeSurfer does), its key kept; and when Albula
   *  wrote it (`kept.origin.writtenBy`, "SlicerAlbula") in another version of its color scheme, it takes the scheme in use.
   *  A scene's segmentations keep the names and colors they were saved with. */
  fromFile?: boolean;
}

/** How a segmentation is shown, as a scene gives it: what `restyle` puts back. A structure is named by its number; what is
 *  left out stays as it is. With no 3D switch given, 3D follows the slices' switch when it was off (version 1,
 *  render/demos/scene-restore.ts at v1, section 4). */
export interface SegmentationLook {
  /** Its name (version 3). */
  name?: string;
  /** Each structure's `visible2D` and `visible3D` (version 13): its own switches in the slices and in 3D. */
  structures: { value: number; name?: string; color?: [number, number, number]; visible?: boolean; visible2D?: boolean; visible3D?: boolean; opacity?: number; kept?: Record<string, unknown> }[];
  visible?: boolean;
  visible3D?: boolean;
  opacity?: number;
  kept?: Record<string, unknown>;
}

/** A segmentation open now: the core's two entries (its labels; how it is shown), the scan it lies on, where it came from,
 *  each structure's number, name and what the module keeps of it, and what it keeps of the whole. */
export interface OpenSegmentation {
  segmentation: string;
  display: string;
  scan: string;
  database: string;
  series: string;
  structures: { value: number; name: string; kept: Record<string, unknown> }[];
  kept: Record<string, unknown>;
}

/** HOW ONE IS SHOWN NOW, as a scene keeps it (version 3, step 6 piece 5a): its name, its switches, its opacity and its place
 *  in the drawing order among its scan's (0 at the back); each structure's name, own color (0 to 1), visibility, opacity
 *  and what is kept of it; what is kept of the whole. Version 13: a structure's `visible2D` or `visible3D`, said only when
 *  false (its own switch in the slices or in 3D off). */
export interface SegmentationState {
  name: string;
  visible: boolean;
  visible3D: boolean;
  opacity: number;
  order: number;
  structures: { value: number; name: string; color: [number, number, number]; visible: boolean; visible2D?: boolean; visible3D?: boolean; opacity: number; kept: Record<string, unknown> }[];
  kept: Record<string, unknown>;
}

/** What opening a segmentation gives back: the one open now, or why not, in plain words. */
export type SegmentationOpened = { ok: true; open: OpenSegmentation } | { ok: false; why: string };


/** ONE AS A SAVE WRITES IT (version 9, step 6 piece 4c-1; SCORES-PLAN.md in version 2's folder, "Piece 4c"): the core's
 *  entry of the scan it lies on (Load / Save, which asks the Scenes module, finds its database, series and volume); its
 *  label map on that scan's grid (x fastest) and the grid's size; each structure's number, name and own color (0 to 1),
 *  its codes as version 1 gave them (the catalog's by the structure's key or name, else its file's; render/demos/slicer-app.ts
 *  at the branch v1, codesFromCatalogueOrFile) and, for a network's result, the network's own name for it; its name; what
 *  made it (the network as the algorithm and its type, the run's record without folders, the code tables). */
export interface SegmentationForSave {
  scan: string;
  labels: Uint8Array;
  dims: [number, number, number];
  structures: { labelValue: number; name: string; color: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }[];
  name: string;
  algorithmName?: string;
  algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL";
  merged?: boolean;
  codeTables?: string[];
  run?: Record<string, unknown>;
}

/** WHAT ONE WAS SAVED AS (version 9): its DICOM series, study, instance and class, and its name as stored. */
/** Version 10 (step 6 piece 4d): the database it was saved into (a scan opened from a file goes into one at the save). */
export interface SegmentationSavedAs { database: string; series: string; study: string; sop: string; sopClass: string; name: string }

/** THE BODY'S REGIONS OF STRUCTURES (version 1's regions.ts): the regions in their order, and the regions of a list of
 *  structure names (with how many could not be placed), or of a network's name. */
export interface BodyRegions {
  regions: readonly string[];
  ofStructures(names: readonly string[]): { regions: string[]; unknown: number };
  ofNetworkName(name: string): string[];
}

/** The list of segmentations open now. */
export interface SegmentationsOpen {
  /** Opens one into the core, held here until it is closed or its scan goes. */
  open(s: SegmentationToOpen): SegmentationOpened;
  list(): OpenSegmentation[];
  /** A segmentation's name for people, as the core holds it. */
  nameOf(segmentation: string): string | undefined;
  /** HOW A SCENE SHOWS ONE ALREADY OPEN, PUT BACK (critic 2026-11-21, piece 1, finding 1: another version of the scene
   *  opened kept the first opening's look; version 1 applied the scene's every time, render/demos/scene-restore.ts at v1,
   *  section 4): its structures' colors, visibility and opacity, the whole's, and what is kept of it. Refused when it names
   *  a structure it does not have or gives one another name (then it is closed and opened again). */
  restyle(segmentation: string, look: SegmentationLook): Result;
  /** A database renamed: the segmentations open from it say its new name. */
  databaseRenamed(from: string, to: string): void;
  /** Closes one: whoever shows it lets go first, then this list. `removed`: the person took it out (its next save leaves
   *  it out of the scene). */
  close(segmentation: string, removed?: boolean): Result;
  /** Closes those named, every open one when none are. */
  closeAll(segmentations?: string[], removed?: boolean): void;
  /** How one is shown now, as a scene keeps it (version 3). */
  stateOf(segmentation: string): SegmentationState | undefined;
  /** Those the person took out (Remove from scene, or their scan removed) since they were last forgotten (version 3). */
  removed(): { database: string; series: string }[];
  /** Forgets them (Load / Save, when it opens a scene; version 3). */
  forgetRemoved(): void;
  /** Those shown in other colors than Albula's color scheme gives the structures it knows, each with how many differ
   *  (version 5; version 1's segmentationsOffScheme). */
  offScheme(): { segmentation: string; name: string; differ: number }[];
  /** "Use Albula's colors" on one: the scheme's color for each structure it knows; gives back how many changed (version 5). */
  useAlbulaColors(segmentation: string): number;
  // (Versions 6 to 11 also took a segmentation's scores, useScores: taken out in version 12, SCORES-PLAN.md, "Taken out".)
  /** THOSE NOT SAVED IN A DATABASE (version 9): opened with no series (an AI result), in the order they were opened. Each
   *  is said in the core's unsaved work while it is open. */
  unsaved(): OpenSegmentation[];
  /** One as a save writes it, or why it cannot be (version 9): one label map only, until overlapping structures can be
   *  written. */
  toSave(segmentation: string): { ok: true; save: SegmentationForSave } | { ok: false; why: string };
  /** SAVED (version 9): it is now the database's series, its DICOM identity kept as for one opened from the database (a
   *  scene's save makes its node from it), its name as stored. */
  savedAs(segmentation: string, saved: SegmentationSavedAs): Result;
  /** The Save the core's unsaved work offers for those not in a database (version 9; Load / Save's, piece 4c-2), or none. */
  saveUnsavedWith(save: (() => Promise<boolean>) | undefined): void;
  /** FOLDED AS ANOTHER IS (version 11): `segmentation`'s tree folded at the same places as `like`'s (by the tree's own rows,
   *  the Heart, the ribs: what the Segmentations panel folds), each group then in its own structures' colors, kept for
   *  saving. The Sequences module asks it for a member arriving at a step, from the member leaving (Ron, 2026-11-27: one
   *  grouping on every frame). Nothing when either is not open. */
  foldLike(segmentation: string, like: string): void;
  onChange(fn: () => void): () => void;
  onClosing(fn: (segmentation: string) => void): () => void;
}

/** WHAT THE SEGMENTATIONS MODULE'S PAGE HALF OFFERS OTHER MODULES' PAGE HALVES, each by the name of what it does, with its
 *  version and the sentence any module sees in the catalog. */
export interface SegmentationsPageOffers {
  "the segmentations open now": { version: 13; what: "The list of segmentations open now: it opens a segmentation it is handed onto its scan, keeps what it is told of each structure, closes them, and says when they change; one goes when its scan does. It says how each is shown now and which the person took out. One opened from its file alone is named as Albula names a file's structures, and one Albula wrote in an earlier color scheme follows the scheme in use. It says which are shown in other colors than Albula's, and brings one to Albula's colors. It says which are not saved in a database, gives one as a save writes it, and takes what it was saved as, the database included (one whose scan went into a database from a file). It folds one's groups of structures as another's are folded. It shows each structure in the slices and in 3D, each on its own."; run: () => SegmentationsOpen }
  /** VERSION 1 (2026-11-27, the network browser of AI segmentations: version 1's regions.ts). */
  "place structures in the body's regions": { version: 1; what: "Places structures in the body's regions (head, neck, thorax, abdomen, pelvis, spine, limbs, whole body): each by its concept when Albula's anatomy table knows it, else by its name; a list of five or more regions is the whole body; a network's name read for regions when it lists no structures."; run: () => BodyRegions };
}

/** The Segmentations module's page half asks no other module for anything (one level deep, the strict rule). */
export type SegmentationsPageAsks = Record<never, never>;

/** Every version of every service above, kept (service-versions.ts), for the page's catalog. */
export type { SegmentationsPageOffersKept } from "./service-versions.ts";
