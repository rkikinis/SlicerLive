// EVERY VERSION OF EVERY SERVICE THE DATABASE MODULE OFFERS, AND OF ITS PART OF THE SETTINGS FILE, KEPT (Albula version 2; Ron, 2026-11-17 morning, v2
// DECISIONS, "A service's version follows its shape, and its meaning is the provider's to declare": "A", with each
// version's sentence kept too). Types only: nothing here runs.
//
// For each service, by its name, the shape of each of its versions: what it takes, what it gives back, and the sentence
// that says what it does, each written out in full here (the types below are copies, frozen as they were for that
// version), so a later change to the module's code or its declaration does not change a kept version. The type check
// compares each service as declared (declaration.ts) with the shape kept here for its version, and stops the build when
// they differ, naming the service and what to do (core/versions.ts).
//
// TO CHANGE A SERVICE: change it in declaration.ts, raise its version there, and add the new shape here beside the old
// one (copy the types it uses under the new version's name, V2 and so on). Old versions stay. A change of meaning that
// keeps the shape (the same list sorted differently) is declared the same way: by raising the version.
//
// The services before 2026-11-17 are all kept as version 1 as they stood that morning, except "list the databases",
// raised to 2 by hand on 11-16: nothing had left this machine, and their sentences were added after their version 1 began.

import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { DatabaseOffers, DatabaseSettings } from "./declaration.ts";

// THE CHECK: the build's type check refuses this line while any service differs from the shape kept for its version.
export type DatabaseOffersChecked = NoProblems<VersionProblems<DatabaseOffers, DatabaseOffersKept>>;

// The module's part of the settings file, the same way (Ron, 2026-11-17 morning: "A, your recommendation" to each part
// carrying its own version, checked as the services' are). TO CHANGE IT: raise its version in declaration.ts, keep the new
// shape here beside the old, and give database/server/settings.ts the step that carries the old entries forward.
export type DatabaseSettingsChecked = NoProblems<VersionProblems<{ "the database module's settings": DatabaseSettings }, { "the database module's settings": DatabaseSettingsKept }>>;

/** Every version of the module's part of the settings file. Version 1: 2026-11-17, the four entries that sat at the top
 *  of the file before (where the databases are, which is current, those listed from elsewhere, those switched off). */
export interface DatabaseSettingsKept {
  1: { version: 1; databases?: string; current?: string; otherDatabases?: string[]; notInUse?: string[] };
  // Version 2 (2026-11-29): the same entries; a missing "databases" now means "~/AlbulaDatabases", where in version 1 it
  // meant the pointer of Ron's workspace (settings.ts, VERSION_1_DEFAULT; the step writes that in).
  2: { version: 2; databases?: string; current?: string; otherDatabases?: string[]; notInUse?: string[] };
}

/** Every version of every service, by name and version number. */
export interface DatabaseOffersKept {
  "list the databases": {
    // Version 1 (2026-11-16 morning to evening): given where the databases are; no sentence yet (the sentences came that
    // afternoon). As it was then (SlicerLive bb86c20, declaration.ts:17, "typeof listDatabases").
    1: { version: 1; run: (where?: { top: string; others?: string[]; current?: string; notInUse?: string[] }, opts?: { counts?: boolean }) => Promise<DatabaseEntryV1[]> };
    2: { version: 2; what: "The databases, by name, with where each is and whether it is in use."; run: (opts?: { counts?: boolean }) => Promise<DatabaseEntryV1[]> };
  };
  "find a database's folder by its name": { 1: { version: 1; what: "A database's folder, by its name; the scratch place's too, by the name “say the scratch place's name” gives."; run: (name: string) => Promise<string | undefined> } };
  "say where the databases are": { 1: { version: 1; what: "The databases folder, and every listed database's folder."; run: () => Promise<{ folder: string; databases: string[] }> } };
  "say the scratch place's name": { 1: { version: 1; what: "The name the scratch place goes by where a database's name would be; it is never on the list of databases."; run: () => string } };
  "the scratch place": { 1: { version: 1; what: "The place of the scans only looked at, made at the first need: a database-shaped folder, dropped when Albula quits."; run: () => Promise<string> } };
  "keep a dropped file": { 1: { version: 1; what: "A file a page dropped, kept in the scratch place; its path."; run: (name: string, body: ReadableStream<Uint8Array>) => Promise<string> } };
  "add scans to a database": { 1: { version: 1; what: "Scans (DICOM files) added to a database, or named where they are, grouped into series."; run: (folder: string, files: string[], opts?: ImportOptionsV1) => Promise<ImportResultV1> } };
  "list the files under a folder": { 1: { version: 1; what: "The files under a folder that could be scans, and those left out, with why."; run: (folder: string, exclude?: string[]) => Promise<FilesFoundV1> } };
  "say what a folder is": { 1: { version: 1; what: "Whether a folder is a database (Albula's or Slicer's), and its name."; run: (path: string) => Promise<InspectedV1> } };
  "say where a database would go": { 1: { version: 1; what: "Where a database of that name would go in the databases folder."; run: (name: string) => Promise<string> } };
  // Version 1 covered two shapes before this file existed (critic 2026-11-17, finding 6): until 899e447 (2026-11-16 evening)
  // its options also took `exactName`; taken out then without raising the version, before the rule. Kept here as it
  // stands since; the wider shape is in the history (SlicerLive bb86c20, database/server/declaration.ts).
  "bring a database in whole": { 1: { version: 1; what: "A database folder brought in whole, moved or copied."; run: (from: string, name: string, move: boolean, opts?: { trash?: (path: string) => Promise<void> }) => Promise<BroughtInV1> } };
  "make working copies soon": { 1: { version: 1; what: "The working copies of these series begun now, in the background."; run: (folder: string, series: string[]) => void } };
  "make the working copy of a volume file": { 1: { version: 1; what: "The working copy of a volume file (NRRD, NIfTI), made in a database's copies under the id given."; run: (database: string, file: string, id: string) => Promise<{ id: string; name: string; frames: number; ms: number }> } };
  "list a series' files": { 1: { version: 1; what: "A series' original files as received, full paths."; run: (folder: string, series: string) => string[] } };
  "write a scene as one file": { 1: { version: 1; what: "A saved scene written as one file to share (Steve Pieper's MRCOM format: the scene, its scans' and segmentations' voxels), in the core's temporary place; its path, or why not in plain words."; run: (folder: string, scene: string, producer: string) => Promise<{ ok: true; path: string; name: string; bytes: number; ms: number; pieces: number; leftOut: string[] } | { ok: false; why: string }> } };
  "say whether a file is a scene's file": { 1: { version: 1; what: "Whether a file is a scene's file (one written by Package…, or another MRCOM scene bundle)."; run: (path: string) => Promise<boolean> } };
  "open a scene's file": {
    1: { version: 1; what: "A scene's file opened: into the current database when it holds every scan and series the scene names (the scene found there, newest or an earlier version, or added there with the segmentations it carries that the database lacks), else its scans written as working copies in the scratch place to look at; what to open, or why not in plain words."; run: (path: string, current: string | undefined, scratch: string, producer: string) => Promise<{ ok: true; kind: "database"; uid: string; name: string; added: boolean; version?: number; segmentations?: number; copyLeft?: string } | { ok: true; kind: "look"; name: string; document: Record<string, unknown>; scans: { id: string; name: string; volumes: number }[] } | { ok: false; why: string }> },
    // Version 2 (2026-12-03, TRACKING-LIST 44): the same shape; opened to look at, the segmentations it carries are entered
    // in the scratch place too, so the page opens them.
    2: { version: 2; what: "A scene's file opened: into the current database when it holds every scan and series the scene names (the scene found there, newest or an earlier version, or added there with the segmentations it carries that the database lacks), else its scans written as working copies in the scratch place, and the segmentations it carries entered there, to look at; what to open, or why not in plain words."; run: (path: string, current: string | undefined, scratch: string, producer: string) => Promise<{ ok: true; kind: "database"; uid: string; name: string; added: boolean; version?: number; segmentations?: number; copyLeft?: string } | { ok: true; kind: "look"; name: string; document: Record<string, unknown>; scans: { id: string; name: string; volumes: number }[] } | { ok: false; why: string }> },
  };
  "remove a scene's file": { 1: { version: 1; what: "A scene's file made by “write a scene as one file” removed from the core's temporary place, once it was copied where it goes."; run: (path: string) => Promise<void> } };
  "find a series' working copy": { 1: { version: 1; what: "The folder of a series' working copy in a database, if it is there."; run: (database: string, series: string) => Promise<string | undefined> } };
  "hold a database in use": { 1: { version: 1; what: "The database held in use (not renamed, moved to the Trash or given back a daily copy) until the end that comes back is called; refused in plain words while its folder is being changed."; run: (folder: string, what: string) => () => void } };
  // 2026-11-23, step 6 piece 4b-3.
  "hold a run's scores for a save": { 1: { version: 1; what: "A copy of an AI run's scores file held for a later save of a segmentation of that scan (its database by name, its series and volume), until Albula quits; a ticket naming it, or why not."; run: (database: string, series: string, volume: number, file: string) => Promise<{ ok: true; ticket: string } | { ok: false; why: string }> } };
  // 2026-12-16 evening, the import job (AI-AT-IMPORT-PLAN.md services 1 to 5).
  "list the series made ready since a time": { 1: { version: 1; what: "The series of a database whose working copy was first made after a look (a former answer's count, or a time), each study with every series of it that has a working copy (of a modality, if one is asked), with their volumes, what each was made from and values of its first file, or that its copy could not be read just then; the look to ask from next, and the database's jobs running in it now."; run: (folder: string, since: string, opts?: { modality?: string; keywords?: string[] }) => Promise<SeriesReadyAnswerV1> } };
  "list what was made from a series": { 1: { version: 1; what: "What was made from a series of a database (each with its kind, name, what made it and the volume it lies on, or why that is not known), what the series was itself made from, and the outcomes jobs remembered for it, each with whether it is still of its volume."; run: (folder: string, series: string) => Promise<MadeFromSeriesV1 | { ok: false; why: string }> } };
  "save a segmentation under its scan": { 1: { version: 1; what: "A segmentation saved into the database its scan is in, under that scan, as the Save button saves it (a DICOM file the database lists, its working copy made next); in a job of its own, or inside the asker's job; what it is stored as, or why not."; run: (seg: SegmentationToSaveV1, database: string, opts?: { inJob?: boolean }) => Promise<SegmentationSavedV1> } };
  "remember a job's outcome for a series": { 1: { version: 1; what: "A job's outcome for one volume of a series kept in the database's record (the last one per job), with the job's rules version, why, and what images that volume holds; read back with “list what was made from a series”."; run: (folder: string, outcome: JobOutcomeV1) => Promise<void> } };
  "claim a series for a job": { 1: { version: 1; what: "A series of a database claimed for a job for some minutes, so no other claim of the same job (another Albula sharing the database, or this one again) does the same work; renewed (saying whether it is still held) and ended by the asker, or ended when its time is up; refused with who holds it."; run: (folder: string, series: string, job: string, minutes?: number) => JobClaimV1 } };
}

// The import job's services' types as they were for their version 1 (copies of declaration.ts, 2026-12-16 evening).
interface ReadyVolumeV1 {
  label: string; dims: [number, number, number]; ijkToRAS: number[];
  kind?: "acquisition" | "localizer" | "frame";
  timing?: { bpm?: number; delayMs?: number; timeSec?: number };
  tags: Record<string, string>;
}
interface SeriesReadyV1 {
  uid: string; study: string; modality: string; description?: string; frameOfReference?: string;
  madeFrom: { parent: string; kind: string; label: string }[];
  readyAt: string; readyEvent?: number; isNew: boolean;
  volumes: ReadyVolumeV1[];
  firstFile: Record<string, string>;
  unreadable?: string;
}
type SeriesReadyAnswerV1 =
  | { ok: true; next: string; jobs: string[]; studies: { study: string; series: SeriesReadyV1[] }[] }
  | { ok: false; why: string };
interface JobOutcomeV1 { series: string; volume: number; job: string; rules: number; outcome: string; why?: string; at?: string }
interface JobOutcomeKeptV1 extends JobOutcomeV1 { at: string; current: boolean }
interface MadeFromSeriesV1 {
  ok: true;
  parents: { parent: string; kind: string; label: string }[];
  made: { uid: string; kind: string; label: string; modality: string; description?: string; run?: string; volume?: number; volumeWhy?: string }[];
  outcomes: JobOutcomeKeptV1[];
}
type JobClaimV1 =
  | { ok: true; renew: () => boolean; release: () => void }
  | { ok: false; by: string; since: string };
interface StructureToSaveV1 { labelValue: number; name: string; color?: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }
interface SegmentationMadeByV1 {
  server?: string; haversack?: string; task?: string; engine?: string; device?: string; dtype?: string; cached?: boolean;
  models?: { folder?: string; version?: string; folds?: string[]; sha256?: string }[]; input?: string[]; timings?: Record<string, number>;
  job?: string; at?: string; albula?: string; rules?: string;
}
interface SegmentationToSaveV1 {
  folder: string; series: string; volume: number; labels: Uint8Array; dims: [number, number, number]; structures: StructureToSaveV1[]; name: string;
  algorithmName?: string; algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL"; merged?: boolean; codeTables?: string[]; run?: SegmentationMadeByV1;
  ijkToRAS?: number[];
}
type SegmentationSavedV1 =
  | { ok: true; name: string; series: string; study: string; sop: string; sopClass: string; file: string; segments: number; unlistedVoxels: number; ms: number }
  | { ok: false; why: string; reason?: "disk-full" | "file-missing" | "copy-missing" | "memory"; file?: string; need?: number };

// The types the services take and give back, as they were for version 1 (copies of declaration.ts, 2026-11-17 morning).

/** A database on the list. */
interface DatabaseEntryV1 {
  name: string;
  folder: string;
  current: boolean;
  /** Off: on the list but switched off (taken off the list without its folder going). */
  inUse: boolean;
  /** The description's text, as kept in the record file, if any. */
  description?: string;
  counts: { patients: number; studies: number; series: number; images: number };
}

/** The files under a folder that could be scans, and those left out with why. */
interface FilesFoundV1 { files: string[]; left: { file: string; reason: string }[] }

/** How far adding scans has come. */
interface ImportProgressV1 { phase: "reading" | "adding" | "indexing" | "copies" | "done"; files: number; read: number; dicom: number; series: number; seriesDone: number; copied?: number }

/** What adding scans is asked to do besides adding them. */
type ImportOptionsV1 = {
  move?: boolean; left?: { file: string; reason: string }[]; onProgress?: (p: ImportProgressV1) => void; stopped?: () => boolean; copies?: boolean;
  /** The files stay where they are and the record names them there (step 3a: scans only looked at, in the scratch place;
   *  a disc is not copied). Never with `move`. */
  inPlace?: boolean;
};

/** The working copy made as a series came in: made, not a scan (with the reader's reason), not tried, failed. */
type WorkingCopyMadeV1 = { made: true; ms: number } | { made: false; why: string };

/** A series added (or found already there). */
interface ImportedSeriesV1 { uid: string; studyUID: string; patientID: string; patientName: string; modality: string; description: string; instances: number; copy?: WorkingCopyMadeV1 }

/** What adding scans did. */
interface ImportResultV1 {
  series: ImportedSeriesV1[];
  patients: number;
  studies: number;
  instances: number;
  /** Files whose image the database already held, left alone. */
  already: number;
  /** The series whose images were all already there (step 3a: listed to pick from, as the new ones). */
  alreadySeries: ImportedSeriesV1[];
  /** Files and folders not added, with the reason; at most 200 named (the count is `skippedCount`). */
  skipped: { file: string; reason: string }[];
  skippedCount: number;
  /** Series that could not be added, with the reason; the copies this import made for them were taken back. */
  failed: { uid: string; description: string; error: string }[];
  notes: string[];
  stopped?: boolean;
  ms: number;
}

/** What a folder is: a database (Albula's, version 2, or Slicer's, version 1), a packaged scene, or neither. */
type InspectedV1 =
  | { kind: "database"; version: 1 | 2; name: string; path: string; listedAs: string | null }
  | { kind: "package"; name: string; sceneUid: string; sceneV: number; sceneSeries: string[]; series: string[]; opensAt: string }
  | { kind: "neither"; name: string };

/** The report of moving a version 1 database to version 2's record file. */
interface MoveReportV1 {
  database: string;
  at: string;
  ms: number;
  counts: Record<string, number>;
  /** Copies whose description names a converter this code does not know, or a series not in the catalog: not
   *  recorded (the maintenance function then makes them again). */
  copiesNotTaken: { series: string; why: string }[];
  /** Series this database shares with others, and which. */
  sharedSeries: number;
  /** Series that version 1's old copies of Slicer's catalog name and the catalog no longer holds (their files are gone;
   *  the copies go to the Trash as they are): counted, by copy. */
  oldCopiesName: { copy: string; seriesGone: number }[];
}

/** A database folder brought in whole: where it now is, the report of moving it when it was version 1's, and whether the
 *  original stayed where it was (a move whose Trash refused). */
interface BroughtInV1 { folder: string; moved?: MoveReportV1; originalStays?: boolean }
