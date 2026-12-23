// THE DATABASE MODULE'S DECLARATION, its page half (Albula version 2; Ron, 2026-11-10: "every module ships a short
// declaration that Albula reads before running any of its code"; 2026-11-17 morning, "The page halves also reach other
// modules only through the core": "A"; SERVER-CORE.md item 5). Types only: nothing here runs.
//
// The build reads it with Deno's own reader (tools/build-lib.ts readDeclaration) and writes what it says into the list of
// modules the server and the page read at start (core/server/modules.ts). Gathered into the page's catalog
// (page/catalog.ts); the services themselves are posted by offers.ts, which must post every one named here, with this
// sentence and this version (the type check), and every version is kept in service-versions.ts.
//
// WHAT THE SERVICES TAKE AND GIVE BACK, SAID HERE IN FULL (Ron, 2026-11-17 morning, "A service's version follows its
// shape"): the module's page code takes these types from here.

import type { AppShell } from "../../core/frame/frame.ts";

/** The module's name for people: Settings › Modules, and the reasons said when it does not run. */
export type DatabaseTitle = "Databases";

/** A database on the list, as the page sees it. */
export interface Database { name: string; current: boolean; inUse: boolean; description?: string; counts: { patients: number; studies: number; series: number; images: number } }

/** A series as the database window lists it. */
export interface BrowseSeries {
  uid: string; study: string; number: number | string | null; description: string | null; modality: string | null;
  date: string | number | null; time: string | number | null; patient: number; study_date: string | number | null;
  study_time: string | number | null; study_description: string | null; patient_id: string | null; patient_name: string | null;
  images: number; frames: number | null; not_a_scan: string | null;
}
/** One volume of a series as a new scene names it (step 5 piece 4d). */
export interface VolumeForScene { volume: number; label: string; dims: number[]; ijkToRAS: number[]; seriesInstanceUID: string; studyInstanceUID: string; modality?: string; sopInstanceUIDs: string[]; frameNumbers?: number[] }
export type SeriesForScene = { ok: true; volumes: VolumeForScene[] } | { ok: false; why: string };
/** "say where a series lies", version 2 (2026-12-11, Two Studies): its study and its frame of reference (none when its files
 *  gave none); version 2 adds, for the header over each row, the study's date (as the record holds it: YYYYMMDD, or
 *  2026-09-10), its time, its description, and the patient (the Patient ID, else the name); each none when not known. */
export type SeriesPlace = {
  ok: true; study: string; frameOfReference: string | null; studyDate: string | null; studyTime: string | null; studyDescription: string | null; patient: string | null;
} | { ok: false; why: string };
/** A saved scene's document, as the database stores it (step 5: Load / Save opens it), or why not. */
/** A saved scene's version as its list shows it (step 5 piece 6a). */
export interface SceneVersion { v: number; name: string; description?: string; producedAt: string; producer: string; picture: boolean }
/** One version's document (step 5 piece 6a). */
export type SceneVersionRead = { ok: true; uid: string; name: string; v: number; newest: number; document: Record<string, unknown> } | { ok: false; why: string };
/** A scene deleted (step 5 piece 6b): its name, and what of it is left if its DICOM object stayed; or why not. */
/** `objects`: how many DICOM copies of the scene went with it; `objectLeft`: what of them is left, in words. */
export type SceneDeleted = { ok: true; name: string; objects: number; objectLeft?: string } | { ok: false; why: string };
/** A continuous state kept (step 5 piece 7): when, or why it was skipped (`stale`: taken before the newest version; `same`: as
 *  the unsaved work there is; `saved`: as the newest version); or why not (`gone`: the scene is no longer in the database). */
export type WorkKept = { ok: true; at: string } | { ok: true; skipped: "same" | "saved" | "stale" } | { ok: false; why: string; gone?: true };
/** A scene's unsaved work (step 5 piece 7), or none. */
export type SceneDraft = { at: string; document: Record<string, unknown> } | null;
/** The unsaved work discarded (step 5 piece 7): how many states went, or why not. */
export type DraftDiscarded = { ok: true; discarded: number } | { ok: false; why: string };
/** A version deleted (step 5 piece 6a): the newest left, or why not. */
export type SceneVersionDeleted = { ok: true; newest: number } | { ok: false; why: string };
export type SavedScene = { ok: true; uid: string; name: string; v: number; document: Record<string, unknown> } | { ok: false; why: string };
/** A scene to save (step 5 piece 4): the one saved again and the version it was made from (none: a new scene), its name,
 *  its study, the document, the build that saved it. */
export interface SceneToSave {
  uid?: string; fromV?: number; name: string; study: string; document: Record<string, unknown>; producer: string;
  /** The picture taken at the save, a small JPEG in base64 (version 2, step 5 piece 4c). */
  picture?: string;
}
/** What a save did: the scene's identifier and its version now, or why nothing was written. */
export type SceneSaved = { ok: true; uid: string; v: number; producedAt: string; /** Saved without its picture, and why (version 2). */ pictureLeftOut?: string; /** Saved, its copy in DICOM not written, and why (version 3, step 5 piece 8a). */ copyLeft?: string } | { ok: false; why: string };
/** "rename a saved scene" (step 5 piece 4b): the name after, or why not. */
export type SceneRenamed = { ok: true; name: string } | { ok: false; why: string };
/** "change a saved scene's description" (step 5 piece 9): the text after ("" when removed), or why not. */
export type SceneDescribed = { ok: true; description: string } | { ok: false; why: string };
/** A saved scene as the database window lists it. */
/** A saved scene as the database lists it: `study`, its first study; `studies`, every study it names (its document's list). */
export interface BrowseScene { uid: string; study: string; studies?: string[]; name: string; producer: string; produced_at: string; v: number; /** What the scene shows (version 3, step 5 piece 9). */ sceneDescription?: string }
/** EVERYTHING THE DATABASE WINDOW SHOWS, in one read. */
export interface Browse {
  series: BrowseSeries[];
  edges: { child: string; parent: string; kind: string; label: string }[];
  attributes: { uid: string; key: string; value: string; source: string }[];
  cohorts: { name: string; created: string; patients: string[]; studies: string[] }[];
  scenes: BrowseScene[];
}

/** A change to a cohort: members added and removed (the cohort made if new), or the cohort deleted. */
export interface CohortChange { name: string; add?: { level: "patient" | "study"; uid: string }[]; remove?: { level: "patient" | "study"; uid: string }[]; delete?: boolean }

/** What a delete did (the module's report). */
export interface Deleted { series: number; images: number; files: string[]; madeFrom: number; attributes: number; copyRemoved: boolean; leftInPlace: string[]; notTrashed: string[] }

/** A series' working copy, for the core to read: its address, and a notice if it was made just now; or why not. */
export type Opened = { ok: true; copy: URL; notice?: string } | { ok: false; why: string };

/** What Manage databases tells the module that shows it. */
export interface ManageOptions {
  /** After a database was made, chosen, switched on or off, taken off the list or put back: the face reads them again. */
  changed(): void;
  /** Files… › Choose…, for a database folder brought in (Add from elsewhere…). */
  choose(): void;
  /** A database renamed: what is open from it says its new name. */
  renamed?(from: string, to: string): void;
}

/** What the Transfer window tells the module that opens it. */
export interface TransferWindowOptions {
  /** A database's contents changed (the one named), or which one is current did. */
  onChanged?: (id?: string) => void;
  /** Open the DICOM database window (after a transfer into the current database). */
  onOpenBrowser?: () => void;
}

/** WHAT THE DATABASE MODULE'S PAGE HALF OFFERS OTHER MODULES' PAGE HALVES, each by the name of what it does, with its
 *  version (raised when what it takes or gives back changes) and the sentence any module sees in the catalog. */
export interface DatabasePageOffers {
  "list the databases": { version: 1; what: "The databases on the list, by name, the current one marked, with their counts."; run: () => Promise<Database[]> };
  "choose the current database": { version: 1; what: "Makes a database the current one (kept in the settings); nothing if it worked, else why not."; run: (name: string) => Promise<string | undefined> };
  "read what a database holds": { version: 3; what: "Everything the database window shows of a database, in one read: its series, what each was made from, its cohorts and its scenes, each scene with every study it names and its description."; run: (database: string) => Promise<Browse> };
  "explain a series": { version: 1; what: "What a series is, in plain words, from its first file's header."; run: (database: string, series: string) => Promise<string> };
  "set the collection of series": { version: 1; what: "A person's word for the collection of these series (empty removes it); nothing if it worked, else why not."; run: (database: string, series: string[], value: string) => Promise<string | undefined> };
  "change a cohort": { version: 1; what: "Cohort members added or removed (the cohort made if new), or the cohort deleted; the cohorts after, or why not."; run: (database: string, change: CohortChange) => Promise<{ ok: true; cohorts: Browse["cohorts"] } | { error: string }> };
  "delete series from a database": { version: 1; what: "Series deleted from a database by the module's rules (a series a scene uses stays; the archive is never deleted from); what was done, or why not."; run: (database: string, series: string[]) => Promise<{ ok: true; deleted: Deleted } | { ok: false; why: string }> };
  "open a series' working copy": { version: 1; what: "The address of a series' working copy for the core to read, made first if missing (and said so); or why not."; run: (database: string, series: string) => Promise<Opened> };
  "find a looked-at file's working copy": { version: 1; what: "The address of the working copy of a file only looked at, made when it was chosen."; run: (database: string, id: string) => URL };
  "say the scratch place's name": { version: 1; what: "The name the scratch place goes by where a database's name would be; it is never on the list of databases."; run: () => string };
  "show Manage databases": { version: 1; what: "Manage databases drawn into a part of a module's face; drawn again with refresh."; run: (host: HTMLElement, shell: AppShell, options: ManageOptions) => { refresh(): Promise<void> } };
  "open the Transfer window": { version: 1; what: "The window for copying or moving scans between databases."; run: (options?: TransferWindowOptions) => void };
  "read a saved scene": { version: 1; what: "A saved scene's document as stored, with its name and how many times it was saved; or why not."; run: (database: string, scene: string) => Promise<SavedScene> };
  "save a scene": { version: 3; what: "A scene saved into a database: a new one, or the next version of one saved before, the one before kept, with the picture taken at the save, and its copy in DICOM written from it; its identifier and version, what of the picture or the copy was not kept, or why not."; run: (database: string, scene: SceneToSave) => Promise<SceneSaved> };
  "say where a series lies": { version: 2; what: "A series' study and frame of reference (the DICOM field that says which scans share one patient coordinate system), the study's date, time and description, and the patient; or why not."; run: (database: string, series: string) => Promise<SeriesPlace> };
  "describe a series for a scene": { version: 1; what: "A series as a new scene names it: each volume's grid and, slice for slice, its instances (with frame numbers for a multi-frame file); or why not."; run: (database: string, series: string) => Promise<SeriesForScene> };
  "list a saved scene's versions": { version: 1; what: "A saved scene's versions, newest first: each one's number, name, description, when it was saved and whether it has a picture."; run: (database: string, scene: string) => Promise<SceneVersion[]> };
  "read a version of a saved scene": { version: 1; what: "One version of a saved scene, its document as stored, with which version is the newest; or why not."; run: (database: string, scene: string, v: number) => Promise<SceneVersionRead> };
  "say where a scene's picture is": { version: 1; what: "The address of a version's picture, for an image to show."; run: (database: string, scene: string, v: number) => URL };
  "delete a version of a saved scene": { version: 1; what: "One version of a saved scene deleted by hand (never its only one); the newest left, or why not."; run: (database: string, scene: string, v: number) => Promise<SceneVersionDeleted> };
  "delete a saved scene": { version: 1; what: "A saved scene deleted from its database with its versions and pictures, its DICOM object to the Trash (never a series it names); its name, or why not."; run: (database: string, scene: string) => Promise<SceneDeleted> };
  "rename a saved scene": { version: 1; what: "A saved scene given another name, in place: every version takes it, none is added; the name after, or why not."; run: (database: string, scene: string, name: string) => Promise<SceneRenamed> };
  "change a saved scene's description": { version: 1; what: "A saved scene's description changed, in place: every version takes it, none is added; empty removes it; the text after, or why not."; run: (database: string, scene: string, description: string) => Promise<SceneDescribed> };
  "keep a scene's unsaved work": { version: 1; what: "A continuous state of a saved scene kept as its unsaved work (not one taken before its newest version, not one the same as the last); when it was kept, why it was skipped, or why not."; run: (database: string, scene: string, document: Record<string, unknown>, capturedAt: string) => Promise<WorkKept> };
  "read a scene's unsaved work": { version: 1; what: "A saved scene's unsaved work: the newest state kept after its newest version and different from it, with when it was kept; or none."; run: (database: string, scene: string) => Promise<SceneDraft> };
  "discard a scene's unsaved work": { version: 1; what: "A saved scene's unsaved work discarded (its versions stay); how many states went, or why not."; run: (database: string, scene: string) => Promise<DraftDiscarded> };
  "read a segmentation onto a scan's grid": { version: 3; what: "The label maps of a segmentation in a database, read onto the grid of the scan it lies on (lossless: a second map for structures that overlap), with each structure's number, label, codes and color as its file says, and the network's own name for it where Albula wrote one, and its DICOM identity; or why not."; run: (database: string, series: string, grid: ScanGrid) => Promise<SegmentationRead> };
  "say which volume a segmentation was drawn on": { version: 3; what: "Which volume of a series of several a DICOM segmentation in the database was drawn on (the phase of a series in time), from the images its file names (by frame on a multi-frame scan); none when it names none of them; the volumes that hold what it names alike, when no one does more; and the series its file names, when it names one; or why not."; run: (database: string, segmentation: string, scan: string) => Promise<{ ok: true; volume?: number; tied?: number[]; series?: string } | { ok: false; why: string }> };
  "read the pictures that document a series": { version: 1; what: "The pictures the scanner stored with a series (a gated CT's ECG, in a series named \"ECG \" + its description, in the same study), each as a picture to show with its size and its place; none for most series; or why not."; run: (database: string, series: string) => Promise<SeriesPictures> };
  // (2026-11-22 to 11-28 also "read a segmentation's scores", for the AI model's scores: taken out, SCORES-PLAN.md,
  // "Taken out"; its versions kept in service-versions.ts.)
  // Step 6 piece 4b-2 (2026-11-23; SCORES-PLAN.md): asked by Load / Save (4c).
  "put a file's scan into a database": { version: 1; what: "A volume file's scan, opened from the scratch place, put into a database as a DICOM series (one image per slice) under a patient and study of its own, named by the person; the new series, its study and the patient's ID, or why not (the disk full, too little memory)."; run: (database: string, scan: FileScanToPut) => Promise<FileScanPut> };
  // Version 4 (2026-11-28): no AI result's scores kept beside it (taken out, SCORES-PLAN.md, "Taken out").
  "save a segmentation into a database": { version: 4; what: "A segmentation saved into the database its scan is in, under that scan (a DICOM file the database lists, only onto the scan's voxels as the database holds them; a name already used there gets “(2)”); what it is stored as, or why not, with what kind of refusal it is (the disk full, an image missing and which, the scan's copy missing, too little memory)."; run: (seg: SegmentationToSave) => Promise<SegmentationSaved> };
}

/** One structure of a segmentation to save: its number in the label map, its name, color (0 to 1), its codes as the
 *  Segmentations module names them ("SCT:10200004", the type's meaning, laterality, a category other than anatomy), and the
 *  name the network gave it. */
export interface StructureToSave { labelValue: number; name: string; color?: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }
/** A segmentation to save (step 6 piece 4b-2): the scan it was made on (its database by name, its series, which volume), its
 *  label map on that volume's grid (x fastest) and the grid's size, the structures, the name wanted, the algorithm and its
 *  type, the code tables the codes came from, and what made it (without folders or computer names). */
export interface SegmentationToSave {
  database: string; series: string; volume: number; labels: Uint8Array; dims: [number, number, number]; structures: StructureToSave[]; name: string;
  algorithmName?: string; algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL"; merged?: boolean; codeTables?: string[]; run?: Record<string, unknown>;
  /** Version 3 (step 6 piece 4d, its critic, finding 8): where the label map's voxels lie (4 x 4, row by row), checked by the
   *  database against the scan's grid. */
  ijkToRAS: number[];
}
/** A segmentation saved: the name stored, its DICOM identity (series, study, instance, class), its file inside the database
 *  folder, how many structures, the voxels no structure named (left out); or why it was not saved. */
export type SegmentationSaved =
  | { ok: true; name: string; series: string; study: string; sop: string; sopClass: string; file: string; segments: number; unlistedVoxels: number; ms: number }
  | { ok: false; why: string;
      /** Version 2 (step 6 piece 4c-2): the kind of refusal, for the card that explains it (Ron, 2026-11-23, 17:04): the disk
       *  full (`need`, bytes), one of the scan's images missing (`file`, where, inside the database), Albula's working copy of
       *  the scan missing, too little free memory (`need`). */
      reason?: "disk-full" | "file-missing" | "copy-missing" | "memory"; file?: string; need?: number };

/** A FILE'S SCAN TO PUT INTO A DATABASE (step 6 piece 4d; version 1's window, Ron 2026-11-23 about 19:30, "Build as drawn"):
 *  its id in the scratch place (the open scan's series), the series' name, and whose it is: the patient's name and ID (an ID
 *  already in the database adds the study to that patient), the study's description, the kind of scan, the file's name. */
export interface FileScanToPut { id: string; name: string; subject: { patientName: string; patientID: string; studyDescription: string; modality: "CT" | "MR" | "PT" | "NM"; from: string } }
/** Put: the new series, its study, the patient's ID, the name stored, how many images; or why not. */
export type FileScanPut =
  | { ok: true; series: string; study: string; patient: string; name: string; instances: number; ms: number }
  | { ok: false; why: string; reason?: "disk-full" | "memory"; need?: number };

/** A grid: the size in voxels and where each voxel is (4x4, row by row), as the core holds a scan's (step 6 piece 1). */
export interface ScanGrid { dims: [number, number, number]; ijkToRAS: number[] }
/** What a segmentation's file says of one structure (step 6 piece 1): its number in the label maps, its label, its codes
 *  (category, type, modifier), its recommended color (red, green, blue, 0 to 1), and whether no voxel of it was placed. */
/** A structure as its file gives it; version 3 (step 6 piece 4c-1): the network's own name for it, which Albula writes into
 *  a network's result (version 2's files), so a saved result keeps the network's own names when opened again. */
export interface FileStructure { value: number; label: string; codes: Record<string, { scheme: string; value: string; meaning?: string }>; color: number[]; empty: boolean; networkName?: string }
/** A segmentation read onto a scan's grid (step 6 piece 1): its label maps, its structures, what could not be placed, and
 *  what its file says of where it came from; or why not. */
export type SegmentationRead =
  | { ok: true; layers: Uint8Array[]; structures: FileStructure[]; notes: string[]; algorithmName?: string; referencedSeriesUID?: string; writtenBy?: string; sopClassUID?: string; sopInstanceUID?: string; ms: number }
  | { ok: false; why: string };

/** THE PICTURES THAT DOCUMENT A SERIES (step 7 piece 3; version 1's SequenceDocument, logic/sequences.ts:36-42 at v1): each
 *  series of them by its identifier and name, its pictures as PNG data addresses with their sizes and captions ("1 of 2");
 *  `skipped`, the instances not read and why. */
export type SeriesPictures =
  | { ok: true; documents: { series: string; name: string; images: { dataUrl: string; width: number; height: number; caption: string }[] }[]; skipped: string[] }
  | { ok: false; why: string };


/** The database module's page half asks no other module for anything. */
export type DatabasePageAsks = Record<never, never>;

/** Every version of every service above, kept (service-versions.ts), for the page's catalog. */
export type { DatabasePageOffersKept } from "./service-versions.ts";
