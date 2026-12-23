// EVERY VERSION OF EVERY SERVICE THE DATABASE MODULE'S PAGE HALF OFFERS, KEPT (Albula version 2; Ron, 2026-11-17 morning,
// v2 DECISIONS, "A service's version follows its shape, and its meaning is the provider's to declare"; the page halves
// through the core, "A"). Types only: nothing here runs. As database/server/service-versions.ts for the server half: each
// version's shape written out (the types below are frozen copies, named …V1), compared by the type check with the
// declaration (core/versions.ts). The core's own types (AppShell, the window's frame) are the core's, not frozen here.
//
// TO CHANGE A SERVICE: change it in declaration.ts, raise its version there, and add the new shape here beside the old.
// Version 1 of each: 2026-11-17, as the page half's functions stood that day (database/page/requests.ts, manage.ts,
// transfer-window.ts).

import type { AppShell } from "../../core/frame/frame.ts";
import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { DatabasePageOffers } from "./declaration.ts";

// THE CHECK: the build's type check refuses this line while any service differs from the shape kept for its version.
export type DatabasePageOffersChecked = NoProblems<VersionProblems<DatabasePageOffers, DatabasePageOffersKept>>;

/** Every version of every service, by name and version number. */
export interface DatabasePageOffersKept {
  "list the databases": { 1: { version: 1; what: "The databases on the list, by name, the current one marked, with their counts."; run: () => Promise<DatabaseV1[]> } };
  "choose the current database": { 1: { version: 1; what: "Makes a database the current one (kept in the settings); nothing if it worked, else why not."; run: (name: string) => Promise<string | undefined> } };
  "read what a database holds": {
    1: { version: 1; what: "Everything the database window shows of a database, in one read: its series, what each was made from, its cohorts and its scenes."; run: (database: string) => Promise<BrowseV1> };
    2: { version: 2; what: "Everything the database window shows of a database, in one read: its series, what each was made from, its cohorts and its scenes, each scene with every study it names."; run: (database: string) => Promise<BrowseV2> };
    3: { version: 3; what: "Everything the database window shows of a database, in one read: its series, what each was made from, its cohorts and its scenes, each scene with every study it names and its description."; run: (database: string) => Promise<BrowseV3> };
  };
  "explain a series": { 1: { version: 1; what: "What a series is, in plain words, from its first file's header."; run: (database: string, series: string) => Promise<string> } };
  "set the collection of series": { 1: { version: 1; what: "A person's word for the collection of these series (empty removes it); nothing if it worked, else why not."; run: (database: string, series: string[], value: string) => Promise<string | undefined> } };
  "change a cohort": { 1: { version: 1; what: "Cohort members added or removed (the cohort made if new), or the cohort deleted; the cohorts after, or why not."; run: (database: string, change: CohortChangeV1) => Promise<{ ok: true; cohorts: BrowseV1["cohorts"] } | { error: string }> } };
  "delete series from a database": { 1: { version: 1; what: "Series deleted from a database by the module's rules (a series a scene uses stays; the archive is never deleted from); what was done, or why not."; run: (database: string, series: string[]) => Promise<{ ok: true; deleted: DeletedV1 } | { ok: false; why: string }> } };
  "open a series' working copy": { 1: { version: 1; what: "The address of a series' working copy for the core to read, made first if missing (and said so); or why not."; run: (database: string, series: string) => Promise<OpenedV1> } };
  "find a looked-at file's working copy": { 1: { version: 1; what: "The address of the working copy of a file only looked at, made when it was chosen."; run: (database: string, id: string) => URL } };
  "say the scratch place's name": { 1: { version: 1; what: "The name the scratch place goes by where a database's name would be; it is never on the list of databases."; run: () => string } };
  "show Manage databases": { 1: { version: 1; what: "Manage databases drawn into a part of a module's face; drawn again with refresh."; run: (host: HTMLElement, shell: AppShell, options: ManageOptionsV1) => { refresh(): Promise<void> } } };
  "open the Transfer window": { 1: { version: 1; what: "The window for copying or moving scans between databases."; run: (options?: TransferWindowOptionsV1) => void } };
  "read a saved scene": { 1: { version: 1; what: "A saved scene's document as stored, with its name and how many times it was saved; or why not."; run: (database: string, scene: string) => Promise<SavedSceneV1> } };
  "save a scene": {
    1: { version: 1; what: "A scene saved into a database: a new one, or the next version of one saved before, the one before kept; its identifier and version, or why not."; run: (database: string, scene: SceneToSaveV1) => Promise<SceneSavedV1> };
    2: { version: 2; what: "A scene saved into a database: a new one, or the next version of one saved before, the one before kept, with the picture taken at the save; its identifier and version, or why not."; run: (database: string, scene: SceneToSaveV2) => Promise<SceneSavedV2> };
    3: { version: 3; what: "A scene saved into a database: a new one, or the next version of one saved before, the one before kept, with the picture taken at the save, and its copy in DICOM written from it; its identifier and version, what of the picture or the copy was not kept, or why not."; run: (database: string, scene: SceneToSaveV2) => Promise<SceneSavedV3> };
  };
  "say where a series lies": {
    1: { version: 1; what: "A series' study and frame of reference (the DICOM field that says which scans share one patient coordinate system); or why not."; run: (database: string, series: string) => Promise<SeriesPlaceV1> };
    2: { version: 2; what: "A series' study and frame of reference (the DICOM field that says which scans share one patient coordinate system), the study's date, time and description, and the patient; or why not."; run: (database: string, series: string) => Promise<SeriesPlaceV2> };
  };
  "describe a series for a scene": { 1: { version: 1; what: "A series as a new scene names it: each volume's grid and, slice for slice, its instances (with frame numbers for a multi-frame file); or why not."; run: (database: string, series: string) => Promise<SeriesForSceneV1> } };
  "list a saved scene's versions": { 1: { version: 1; what: "A saved scene's versions, newest first: each one's number, name, description, when it was saved and whether it has a picture."; run: (database: string, scene: string) => Promise<SceneVersionV1[]> } };
  "read a version of a saved scene": { 1: { version: 1; what: "One version of a saved scene, its document as stored, with which version is the newest; or why not."; run: (database: string, scene: string, v: number) => Promise<SceneVersionReadV1> } };
  "say where a scene's picture is": { 1: { version: 1; what: "The address of a version's picture, for an image to show."; run: (database: string, scene: string, v: number) => URL } };
  "delete a version of a saved scene": { 1: { version: 1; what: "One version of a saved scene deleted by hand (never its only one); the newest left, or why not."; run: (database: string, scene: string, v: number) => Promise<SceneVersionDeletedV1> } };
  "delete a saved scene": { 1: { version: 1; what: "A saved scene deleted from its database with its versions and pictures, its DICOM object to the Trash (never a series it names); its name, or why not."; run: (database: string, scene: string) => Promise<SceneDeletedV1> } };
  "rename a saved scene": { 1: { version: 1; what: "A saved scene given another name, in place: every version takes it, none is added; the name after, or why not."; run: (database: string, scene: string, name: string) => Promise<SceneRenamedV1> } };
  "change a saved scene's description": { 1: { version: 1; what: "A saved scene's description changed, in place: every version takes it, none is added; empty removes it; the text after, or why not."; run: (database: string, scene: string, description: string) => Promise<SceneDescribedV1> } };
  "keep a scene's unsaved work": { 1: { version: 1; what: "A continuous state of a saved scene kept as its unsaved work (not one taken before its newest version, not one the same as the last); when it was kept, why it was skipped, or why not."; run: (database: string, scene: string, document: Record<string, unknown>, capturedAt: string) => Promise<WorkKeptV1> } };
  "read a scene's unsaved work": { 1: { version: 1; what: "A saved scene's unsaved work: the newest state kept after its newest version and different from it, with when it was kept; or none."; run: (database: string, scene: string) => Promise<SceneDraftV1> } };
  "discard a scene's unsaved work": { 1: { version: 1; what: "A saved scene's unsaved work discarded (its versions stay); how many states went, or why not."; run: (database: string, scene: string) => Promise<DraftDiscardedV1> } };
  "read a segmentation onto a scan's grid": {
    1: { version: 1; what: "The label maps of a segmentation in a database, read onto the grid of the scan it lies on (lossless: a second map for structures that overlap), with each structure's number, label, codes and color as its file says; or why not."; run: (database: string, series: string, grid: ScanGridV1) => Promise<SegmentationReadV1> };
    // Version 2, 2026-11-22 (step 6 piece 5b): its SOP class and instance, for a scene's node.
    2: { version: 2; what: "The label maps of a segmentation in a database, read onto the grid of the scan it lies on (lossless: a second map for structures that overlap), with each structure's number, label, codes and color as its file says, and its DICOM identity; or why not."; run: (database: string, series: string, grid: ScanGridV1) => Promise<SegmentationReadV2> };
    // Version 3, 2026-11-23 (step 6 piece 4c-1): each structure's network name, where Albula wrote one.
    3: { version: 3; what: "The label maps of a segmentation in a database, read onto the grid of the scan it lies on (lossless: a second map for structures that overlap), with each structure's number, label, codes and color as its file says, and the network's own name for it where Albula wrote one, and its DICOM identity; or why not."; run: (database: string, series: string, grid: ScanGridV1) => Promise<SegmentationReadV3> };
  };
  "say which volume a segmentation was drawn on": {
    1: { version: 1; what: "Which volume of a series of several a DICOM segmentation in the database was drawn on (the phase of a series in time), from the images its file names; none when it names none of them; or why not."; run: (database: string, segmentation: string, scan: string) => Promise<{ ok: true; volume?: number } | { ok: false; why: string }> };
    // Version 2, 2026-12-13 (the critic of the comma and the SEG reader, finding 3): the series the file names too, so the
    // database window opens a segmentation refused on its guessed scan on the one its file names, wherever that is.
    2: { version: 2; what: "Which volume of a series of several a DICOM segmentation in the database was drawn on (the phase of a series in time), from the images its file names; none when it names none of them; and the series its file names, when it names one; or why not."; run: (database: string, segmentation: string, scan: string) => Promise<{ ok: true; volume?: number; series?: string } | { ok: false; why: string }> };
    // Version 3, 2026-12-13 (the critic of the morning fixes, finding 2): by frame on a multi-frame scan, and the volumes
    // that hold what the file names alike (`tied`), where before the first of them was answered without a word.
    3: { version: 3; what: "Which volume of a series of several a DICOM segmentation in the database was drawn on (the phase of a series in time), from the images its file names (by frame on a multi-frame scan); none when it names none of them; the volumes that hold what it names alike, when no one does more; and the series its file names, when it names one; or why not."; run: (database: string, segmentation: string, scan: string) => Promise<{ ok: true; volume?: number; tied?: number[]; series?: string } | { ok: false; why: string }> };
  };
  "read the pictures that document a series": { 1: { version: 1; what: "The pictures the scanner stored with a series (a gated CT's ECG, in a series named \"ECG \" + its description, in the same study), each as a picture to show with its size and its place; none for most series; or why not."; run: (database: string, series: string) => Promise<SeriesPicturesV1> } };
  "read a segmentation's scores": { 1: { version: 1; what: "A segmentation's scores, from its ranked store in the database (Mike Halle's, haversack's): the network's grid, the borders between two structures where they meet a third, and the classes by name and code; none when it has no store; or why not."; run: (database: string, series: string) => Promise<ScoresReadV1> }; 2: { version: 2; what: "A segmentation's scores, from its ranked store in the database (Mike Halle's, haversack's): the network's grid, the borders between two structures where they meet a third, the distance to the nearest surface when the store has it, and the classes by name and code; none when it has no store; or why not."; run: (database: string, series: string) => Promise<ScoresReadV2> } };
  // 2026-11-23, step 6 piece 4b-2.
  "put a file's scan into a database": { 1: { version: 1; what: "A volume file's scan, opened from the scratch place, put into a database as a DICOM series (one image per slice) under a patient and study of its own, named by the person; the new series, its study and the patient's ID, or why not (the disk full, too little memory)."; run: (database: string, scan: FileScanToPutV1) => Promise<FileScanPutV1> } };
  "save a segmentation into a database": { 1: { version: 1; what: "A segmentation saved into the database its scan is in, under that scan (a DICOM file the database lists; a name already used there gets “(2)”; an AI result's scores kept beside it, by the ticket its run was given); what it is stored as, or why not."; run: (seg: SegmentationToSaveV1) => Promise<SegmentationSavedV1> };
    // Version 2, 2026-11-23 (step 6 piece 4c-2): the kind of refusal.
    2: { version: 2; what: "A segmentation saved into the database its scan is in, under that scan (a DICOM file the database lists; a name already used there gets “(2)”; an AI result's scores kept beside it, by the ticket its run was given); what it is stored as, or why not, with what kind of refusal it is (the disk full, an image missing and which, the scan's copy missing, too little memory)."; run: (seg: SegmentationToSaveV1) => Promise<SegmentationSavedV2> };
    3: { version: 3; what: "A segmentation saved into the database its scan is in, under that scan (a DICOM file the database lists, only onto the scan's voxels as the database holds them; a name already used there gets “(2)”; an AI result's scores kept beside it, by the ticket its run was given); what it is stored as, or why not, with what kind of refusal it is (the disk full, an image missing and which, the scan's copy missing, too little memory)."; run: (seg: SegmentationToSaveV3) => Promise<SegmentationSavedV2> };
    // Version 4, 2026-11-28: no AI result's scores kept beside it, no ticket taken for them (SCORES-PLAN.md, "Taken out").
    4: { version: 4; what: "A segmentation saved into the database its scan is in, under that scan (a DICOM file the database lists, only onto the scan's voxels as the database holds them; a name already used there gets “(2)”); what it is stored as, or why not, with what kind of refusal it is (the disk full, an image missing and which, the scan's copy missing, too little memory)."; run: (seg: SegmentationToSaveV4) => Promise<SegmentationSavedV4> } };
}

// The types of version 1, frozen as they were on 2026-11-17.
interface DatabaseV1 { name: string; current: boolean; inUse: boolean; description?: string; counts: { patients: number; studies: number; series: number; images: number } }
interface BrowseSeriesV1 {
  uid: string; study: string; number: number | string | null; description: string | null; modality: string | null;
  date: string | number | null; time: string | number | null; patient: number; study_date: string | number | null;
  study_time: string | number | null; study_description: string | null; patient_id: string | null; patient_name: string | null;
  images: number; frames: number | null; not_a_scan: string | null;
}
interface BrowseSceneV1 { uid: string; study: string; name: string; producer: string; produced_at: string; v: number }
interface BrowseV1 {
  series: BrowseSeriesV1[];
  edges: { child: string; parent: string; kind: string; label: string }[];
  attributes: { uid: string; key: string; value: string; source: string }[];
  cohorts: { name: string; created: string; patients: string[]; studies: string[] }[];
  scenes: BrowseSceneV1[];
}
/** "read what a database holds", version 2 (2026-11-20, step 5 piece 6): each scene with every study it names (its
 *  document's list), so the database window lists it under each (critic 2026-11-20, piece 6, finding 4). */
interface BrowseSceneV2 { uid: string; study: string; studies?: string[]; name: string; producer: string; produced_at: string; v: number }
interface BrowseV2 extends Omit<BrowseV1, "scenes"> { scenes: BrowseSceneV2[] }
/** "read what a database holds", version 3 (2026-11-21, step 5 piece 9): each scene's description. */
interface BrowseSceneV3 extends BrowseSceneV2 { sceneDescription?: string }
interface BrowseV3 extends Omit<BrowseV1, "scenes"> { scenes: BrowseSceneV3[] }
interface CohortChangeV1 { name: string; add?: { level: "patient" | "study"; uid: string }[]; remove?: { level: "patient" | "study"; uid: string }[]; delete?: boolean }
interface DeletedV1 { series: number; images: number; files: string[]; madeFrom: number; attributes: number; copyRemoved: boolean; leftInPlace: string[]; notTrashed: string[] }
type OpenedV1 = { ok: true; copy: URL; notice?: string } | { ok: false; why: string };
interface ManageOptionsV1 {
  /** After a database was made, chosen, switched on or off, taken off the list or put back: the face reads them again. */
  changed(): void;
  /** Files… › Choose…, for a database folder brought in (Add from elsewhere…). */
  choose(): void;
  /** A database renamed: what is open from it says its new name. */
  renamed?(from: string, to: string): void;
}
interface TransferWindowOptionsV1 {
  /** A database's contents changed (the one named), or which one is current did. */
  onChanged?: (id?: string) => void;
  /** Open the DICOM database window (after a transfer into the current database). */
  onOpenBrowser?: () => void;
}

/** "read a saved scene", version 1 (2026-11-19, step 5 piece 3). */
export type SavedSceneV1 = { ok: true; uid: string; name: string; v: number; document: Record<string, unknown> } | { ok: false; why: string };

/** "save a scene", version 1 (2026-11-19, step 5 piece 4). */
export interface SceneToSaveV1 { uid?: string; fromV?: number; name: string; study: string; document: Record<string, unknown>; producer: string }
export type SceneSavedV1 = { ok: true; uid: string; v: number; producedAt: string } | { ok: false; why: string };
/** "save a scene", version 2 (2026-11-20, step 5 piece 4c): the picture taken at the save goes with it. */
export interface SceneToSaveV2 { uid?: string; fromV?: number; name: string; study: string; document: Record<string, unknown>; producer: string; picture?: string }
export type SceneSavedV2 = { ok: true; uid: string; v: number; producedAt: string; pictureLeftOut?: string } | { ok: false; why: string };
/** "save a scene", version 3 (2026-11-20, step 5 piece 8a): the scene's copy in DICOM written from the version saved; `copyLeft` when it was not. */
export type SceneSavedV3 = { ok: true; uid: string; v: number; producedAt: string; pictureLeftOut?: string; copyLeft?: string } | { ok: false; why: string };

/** "rename a saved scene", version 1 (2026-11-19, step 5 piece 4b). */
export type SceneRenamedV1 = { ok: true; name: string } | { ok: false; why: string };
/** "change a saved scene's description", version 1 (2026-11-21, step 5 piece 9). */
export type SceneDescribedV1 = { ok: true; description: string } | { ok: false; why: string };

/** "describe a series for a scene", version 1 (2026-11-20, step 5 piece 4d). */
interface VolumeForSceneV1 { volume: number; label: string; dims: number[]; ijkToRAS: number[]; seriesInstanceUID: string; studyInstanceUID: string; modality?: string; sopInstanceUIDs: string[]; frameNumbers?: number[] }
export type SeriesForSceneV1 = { ok: true; volumes: VolumeForSceneV1[] } | { ok: false; why: string };
/** "say where a series lies", version 1 (2026-12-11, Two Studies). */
export type SeriesPlaceV1 = { ok: true; study: string; frameOfReference: string | null } | { ok: false; why: string };
/** "say where a series lies", version 2 (2026-12-11, the header over each row of Two Studies): with the study's date, time,
 *  description and the patient. */
export type SeriesPlaceV2 = {
  ok: true; study: string; frameOfReference: string | null; studyDate: string | null; studyTime: string | null; studyDescription: string | null; patient: string | null;
} | { ok: false; why: string };

/** The versions' services, version 1 (2026-11-20, step 5 piece 6a). */
interface SceneVersionV1 { v: number; name: string; description?: string; producedAt: string; producer: string; picture: boolean }
type SceneVersionReadV1 = { ok: true; uid: string; name: string; v: number; newest: number; document: Record<string, unknown> } | { ok: false; why: string };
type SceneVersionDeletedV1 = { ok: true; newest: number } | { ok: false; why: string };
/** "delete a saved scene", version 1 (2026-11-20, step 5 piece 6b). */
type SceneDeletedV1 = { ok: true; name: string; objects: number; objectLeft?: string } | { ok: false; why: string };
/** The unsaved work's three services, version 1 (2026-11-20, step 5 piece 7). */
type WorkKeptV1 = { ok: true; at: string } | { ok: true; skipped: "same" | "saved" | "stale" } | { ok: false; why: string; gone?: true };
type SceneDraftV1 = { at: string; document: Record<string, unknown> } | null;
type DraftDiscardedV1 = { ok: true; discarded: number } | { ok: false; why: string };

// Version 1 of "read a segmentation onto a scan's grid", frozen as it was on 2026-11-21 (step 6 piece 1).
interface ScanGridV1 { dims: [number, number, number]; ijkToRAS: number[] }
interface FileStructureV1 { value: number; label: string; codes: Record<string, { scheme: string; value: string; meaning?: string }>; color: number[]; empty: boolean }
type SegmentationReadV1 =
  | { ok: true; layers: Uint8Array[]; structures: FileStructureV1[]; notes: string[]; algorithmName?: string; referencedSeriesUID?: string; writtenBy?: string; ms: number }
  | { ok: false; why: string };
// Version 1 of "read a segmentation's scores", 2026-11-22 (SCORES-PLAN.md, piece 1).
interface ScoreClassV1 { rank: number; value: number; name: string; codes: { scheme: string; code: string }[] }
type ScoresReadV1 =
  | { ok: true; none?: false; dims: [number, number, number]; ijkToRAS: number[]; junction: { zero: number; span: number; truncation: number }; classes: ScoreClassV1[]; task: string; format: string; volumes: Uint8Array[]; ms: number }
  | { ok: true; none: true }
  | { ok: false; why: string };
// Version 2 of "read a segmentation's scores", 2026-11-22 (SCORES-PLAN.md, outer surfaces): version 1's, with the distance.
type ScoresReadV2 =
  | { ok: true; none?: false; dims: [number, number, number]; ijkToRAS: number[]; junction: { zero: number; span: number; truncation: number }; classes: ScoreClassV1[]; task: string; format: string; volumes: Uint8Array[]; ms: number; distance?: { max: number; truncation: number } }
  | { ok: true; none: true }
  | { ok: false; why: string };
// Version 2, 2026-11-22 (step 6 piece 5b): version 1's, with its SOP class and instance.
type SegmentationReadV2 =
  | { ok: true; layers: Uint8Array[]; structures: FileStructureV1[]; notes: string[]; algorithmName?: string; referencedSeriesUID?: string; writtenBy?: string; sopClassUID?: string; sopInstanceUID?: string; ms: number }
  | { ok: false; why: string };

// Version 1 of "save a segmentation into a database", 2026-11-23 (step 6 piece 4b-2).
interface StructureToSaveV1 { labelValue: number; name: string; color?: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }
interface SegmentationToSaveV1 {
  database: string; series: string; volume: number; labels: Uint8Array; dims: [number, number, number]; structures: StructureToSaveV1[]; name: string;
  algorithmName?: string; algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL"; merged?: boolean; codeTables?: string[]; run?: Record<string, unknown>; scores?: string;
}
type SegmentationSavedV1 =
  | { ok: true; name: string; series: string; study: string; sop: string; sopClass: string; file: string; segments: number; unlistedVoxels: number; ms: number; scoresKept?: boolean; scoresWhy?: string }
  | { ok: false; why: string };

// Version 3 of "read a segmentation onto a scan's grid", 2026-11-23 (step 6 piece 4c-1): version 2's, each structure with
// the network's own name for it where Albula wrote one.
interface FileStructureV3 { value: number; label: string; codes: Record<string, { scheme: string; value: string; meaning?: string }>; color: number[]; empty: boolean; networkName?: string }
type SegmentationReadV3 =
  | { ok: true; layers: Uint8Array[]; structures: FileStructureV3[]; notes: string[]; algorithmName?: string; referencedSeriesUID?: string; writtenBy?: string; sopClassUID?: string; sopInstanceUID?: string; ms: number }
  | { ok: false; why: string };

// Version 2 of "save a segmentation into a database", 2026-11-23 (step 6 piece 4c-2): a refusal says its kind.
type SegmentationSavedV2 =
  | Extract<SegmentationSavedV1, { ok: true }>
  | { ok: false; why: string; reason?: "disk-full" | "file-missing" | "copy-missing" | "memory"; file?: string; need?: number };

// Version 1 of "put a file's scan into a database", 2026-11-23 (step 6 piece 4d).
interface FileScanToPutV1 { id: string; name: string; subject: { patientName: string; patientID: string; studyDescription: string; modality: "CT" | "MR" | "PT" | "NM"; from: string } }
type FileScanPutV1 =
  | { ok: true; series: string; study: string; patient: string; name: string; instances: number; ms: number }
  | { ok: false; why: string; reason?: "disk-full" | "memory"; need?: number };

// Version 3 of "save a segmentation into a database", 2026-11-23 (step 6 piece 4d, its critic, finding 8): the map's grid sent.
interface SegmentationToSaveV3 extends SegmentationToSaveV1 { ijkToRAS: number[] }

// Version 4 of "save a segmentation into a database", 2026-11-28 (the AI model's scores taken out): version 3's, without the
// scores' ticket and without saying whether they were kept.
type SegmentationToSaveV4 = Omit<SegmentationToSaveV3, "scores">;
type SegmentationSavedV4 =
  | Omit<Extract<SegmentationSavedV2, { ok: true }>, "scoresKept" | "scoresWhy">
  | Extract<SegmentationSavedV2, { ok: false }>;

// Version 1 of "read the pictures that document a series", 2026-11-27 (step 7 piece 3).
type SeriesPicturesV1 =
  | { ok: true; documents: { series: string; name: string; images: { dataUrl: string; width: number; height: number; caption: string }[] }[]; skipped: string[] }
  | { ok: false; why: string };
