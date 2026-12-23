// THE DATABASE MODULE'S DECLARATION, its server half (Albula version 2; Ron, 2026-11-10: "every module ships a short
// declaration that Albula reads before running any of its code", and "every build checks that a module's declared needs
// match exactly what it uses"; 2026-11-16: services "posted by what they do", one central place, versioned; and, on
// when it is read, "A": by the build now, by Albula at start once switching modules on and off is built; SERVER-CORE.md
// item 5). Gathered into the app's catalog (albula/catalog.ts); the services themselves are posted by offers.ts, which
// must post every one named here, with this sentence and this version (the type check). Types only: nothing here runs.
//
// What it offers other modules, each by the name of what it does, with its version (raised when what it takes or gives
// back changes, so the build names every module still asking for the old one) and a sentence on what it does, the one
// any module sees when it looks through the catalog. It asks only the I/O module (DatabaseAsks), the one module any module
// may ask (Ron, 2026-11-22, 15:17, "Yes D").

// WHAT THE SERVICES TAKE AND GIVE BACK, SAID HERE IN FULL (Ron, 2026-11-17 morning, DECISIONS "A service's version follows
// its shape"): the module's code takes these types from here, not the other way around, so the declaration is the one
// place to read what each service takes and gives back, and the file of versions (service-versions.ts) compares each
// service with the shape kept for its version. Until then seven services pointed at the module's code ("whatever the
// import function takes and returns"), and a change there changed the service without anyone being asked to raise its
// version (SERVICE-VERSIONS.md).

import type { Declared } from "../../catalog.ts";

/** A database on the list. */
export interface DatabaseEntry {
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
export interface FilesFound { files: string[]; left: { file: string; reason: string }[] }

/** How far adding scans has come. */
export interface ImportProgress { phase: "reading" | "adding" | "indexing" | "copies" | "done"; files: number; read: number; dicom: number; series: number; seriesDone: number; copied?: number }

/** What adding scans is asked to do besides adding them. */
export type ImportOptions = {
  move?: boolean; left?: { file: string; reason: string }[]; onProgress?: (p: ImportProgress) => void; stopped?: () => boolean; copies?: boolean;
  /** The files stay where they are and the record names them there (step 3a: scans only looked at, in the scratch place;
   *  a disc is not copied). Never with `move`. */
  inPlace?: boolean;
};

/** The working copy made as a series came in: made, not a scan (with the reader's reason), not tried, failed. */
export type WorkingCopyMade = { made: true; ms: number } | { made: false; why: string };

/** A series added (or found already there). */
export interface ImportedSeries { uid: string; studyUID: string; patientID: string; patientName: string; modality: string; description: string; instances: number; copy?: WorkingCopyMade }

/** What adding scans did. */
export interface ImportResult {
  series: ImportedSeries[];
  patients: number;
  studies: number;
  instances: number;
  /** Files whose image the database already held, left alone. */
  already: number;
  /** The series whose images were all already there (step 3a: listed to pick from, as the new ones). */
  alreadySeries: ImportedSeries[];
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
export type Inspected =
  | { kind: "database"; version: 1 | 2; name: string; path: string; listedAs: string | null }
  | { kind: "package"; name: string; sceneUid: string; sceneV: number; sceneSeries: string[]; series: string[]; opensAt: string }
  | { kind: "neither"; name: string };

/** The report of moving a version 1 database to version 2's record file. */
export interface MoveReport {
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
export interface BroughtIn { folder: string; moved?: MoveReport; originalStays?: boolean }

// THE IMPORT JOB'S SERVICES (AI-AT-IMPORT-PLAN.md in version 2's folder, services 1 to 5, 2026-12-16 evening): what a
// background job asks the database, so no other module reads the database's record or working copies by name.

/** One volume of a series' working copy, as the copy describes it: its label, its size and grid (row by row, 4 x 4; empty
 *  when the copy does not say), its kind and timing (a series in time), and the attributes its files share, as plain
 *  values (a value of several parts joined with "\\"). */
export interface ReadyVolume {
  label: string; dims: [number, number, number]; ijkToRAS: number[];
  kind?: "acquisition" | "localizer" | "frame";
  timing?: { bpm?: number; delayMs?: number; timeSec?: number };
  tags: Record<string, string>;
}

/** A series with a working copy: its study, modality, name, frame of reference, what the database records it as made from,
 *  when its copy was first made, whether that is at or after the time asked, its volumes, and the values asked of its first
 *  file whose image the copy holds. */
export interface SeriesReady {
  uid: string; study: string; modality: string; description?: string; frameOfReference?: string;
  madeFrom: { parent: string; kind: string; label: string }[];
  readyAt: string; readyEvent?: number; isNew: boolean;
  volumes: ReadyVolume[];
  firstFile: Record<string, string>;
  unreadable?: string;
}

/** The series made ready since a time: each study with a new series, with every series of it asked about; when this look
 *  began (the next look's time); why the database is busy just now, when it is; or why not. */
export type SeriesReadyAnswer =
  | { ok: true; next: string; jobs: string[]; studies: { study: string; series: SeriesReady[] }[] }
  | { ok: false; why: string };

/** A job's outcome for one volume of a series: the job's name, its rules' version, the outcome and why, in the job's own
 *  words, and when (a time stamp; now when not given). */
export interface JobOutcome { series: string; volume: number; job: string; rules: number; outcome: string; why?: string; at?: string }
/** A job's outcome as kept: its time, and whether it is still of the volume of its number (the images of that volume the
 *  same as when it was remembered; a later converter may number a series' volumes another way). */
export interface JobOutcomeKept extends JobOutcome { at: string; current: boolean }

/** What was made from a series: what it was itself made from; each series recorded as made from it (its kind, label,
 *  modality, name, the `run` a save wrote beside it as JSON, and the volume of the series it lies on when its working copy
 *  says so); the outcomes jobs remembered for it. */
export interface MadeFromSeries {
  ok: true;
  parents: { parent: string; kind: string; label: string }[];
  made: { uid: string; kind: string; label: string; modality: string; description?: string; run?: string; volume?: number; volumeWhy?: string }[];
  outcomes: JobOutcomeKept[];
}

/** A claim of a series for a job: taken, with how to renew and end it; or refused, with who holds it and since when. */
export type JobClaim =
  | { ok: true; renew: () => boolean; release: () => void }
  | { ok: false; by: string; since: string };

/** One structure of a segmentation to save (the I/O module's writer takes it as it is): its number in the label map, its
 *  name, color (0 to 1), its codes as the module that named it made them, and the network's own name for it. */
export interface StructureToSave { labelValue: number; name: string; color?: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }

/** What made a segmentation, as written into it (version 1's RunProvenance): no folders, no computer names. */
export interface SegmentationMadeBy {
  server?: string; haversack?: string; task?: string; engine?: string; device?: string; dtype?: string; cached?: boolean;
  models?: { folder?: string; version?: string; folds?: string[]; sha256?: string }[]; input?: string[]; timings?: Record<string, number>;
  job?: string; at?: string; albula?: string; rules?: string;
}

/** A segmentation to save: the scan it was made on (its database's folder, its series, which volume of the series), its
 *  label map on that volume's grid (x fastest), the structures, the name wanted, what made it, and where its voxels lie
 *  (4 x 4, row by row), checked against the scan's grid. */
export interface SegmentationToSave {
  folder: string; series: string; volume: number; labels: Uint8Array; dims: [number, number, number]; structures: StructureToSave[]; name: string;
  algorithmName?: string; algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL"; merged?: boolean; codeTables?: string[]; run?: SegmentationMadeBy;
  ijkToRAS?: number[];
}

/** What kind of refusal: the disk full, one of the scan's images missing, the scan's working copy missing or old, too
 *  little free memory. */
export type SaveRefusal = "disk-full" | "file-missing" | "copy-missing" | "memory";

/** Saved: the name stored, its DICOM identity, its file inside the database folder, how many structures, the voxels no
 *  structure named; or why not, with the kind of refusal. */
export type SegmentationSaved =
  | { ok: true; name: string; series: string; study: string; sop: string; sopClass: string; file: string; segments: number; unlistedVoxels: number; ms: number }
  | { ok: false; why: string; reason?: SaveRefusal; file?: string; need?: number };

export interface DatabaseOffers {
  // Version 2 (2026-11-16 evening): no longer given where the databases are; the database module keeps that itself
  // (completeness review finding 1, fifth round finding 4).
  "list the databases": { version: 2; what: "The databases, by name, with where each is and whether it is in use."; run: (opts?: { counts?: boolean }) => Promise<DatabaseEntry[]> };
  "find a database's folder by its name": { version: 1; what: "A database's folder, by its name; the scratch place's too, by the name “say the scratch place's name” gives."; run: (name: string) => Promise<string | undefined> };
  "say where the databases are": { version: 1; what: "The databases folder, and every listed database's folder."; run: () => Promise<{ folder: string; databases: string[] }> };
  "say the scratch place's name": { version: 1; what: "The name the scratch place goes by where a database's name would be; it is never on the list of databases."; run: () => string };
  "the scratch place": { version: 1; what: "The place of the scans only looked at, made at the first need: a database-shaped folder, dropped when Albula quits."; run: () => Promise<string> };
  "keep a dropped file": { version: 1; what: "A file a page dropped, kept in the scratch place; its path."; run: (name: string, body: ReadableStream<Uint8Array>) => Promise<string> };
  "add scans to a database": { version: 1; what: "Scans (DICOM files) added to a database, or named where they are, grouped into series."; run: (folder: string, files: string[], opts?: ImportOptions) => Promise<ImportResult> };
  "list the files under a folder": { version: 1; what: "The files under a folder that could be scans, and those left out, with why."; run: (folder: string, exclude?: string[]) => Promise<FilesFound> };
  "say what a folder is": { version: 1; what: "Whether a folder is a database (Albula's or Slicer's), and its name."; run: (path: string) => Promise<Inspected> };
  "say where a database would go": { version: 1; what: "Where a database of that name would go in the databases folder."; run: (name: string) => Promise<string> };
  "bring a database in whole": { version: 1; what: "A database folder brought in whole, moved or copied."; run: (from: string, name: string, move: boolean, opts?: { trash?: (path: string) => Promise<void> }) => Promise<BroughtIn> };
  "make working copies soon": { version: 1; what: "The working copies of these series begun now, in the background."; run: (folder: string, series: string[]) => void };
  "make the working copy of a volume file": { version: 1; what: "The working copy of a volume file (NRRD, NIfTI), made in a database's copies under the id given."; run: (database: string, file: string, id: string) => Promise<{ id: string; name: string; frames: number; ms: number }> };
  "list a series' files": { version: 1; what: "A series' original files as received, full paths."; run: (folder: string, series: string) => string[] };
  "write a scene as one file": { version: 1; what: "A saved scene written as one file to share (Steve Pieper's MRCOM format: the scene, its scans' and segmentations' voxels), in the core's temporary place; its path, or why not in plain words."; run: (folder: string, scene: string, producer: string) => Promise<{ ok: true; path: string; name: string; bytes: number; ms: number; pieces: number; leftOut: string[] } | { ok: false; why: string }> };
  "say whether a file is a scene's file": { version: 1; what: "Whether a file is a scene's file (one written by Package…, or another MRCOM scene bundle)."; run: (path: string) => Promise<boolean> };
  "open a scene's file": { version: 2; what: "A scene's file opened: into the current database when it holds every scan and series the scene names (the scene found there, newest or an earlier version, or added there with the segmentations it carries that the database lacks), else its scans written as working copies in the scratch place, and the segmentations it carries entered there, to look at; what to open, or why not in plain words."; run: (path: string, current: string | undefined, scratch: string, producer: string) => Promise<{ ok: true; kind: "database"; uid: string; name: string; added: boolean; version?: number; segmentations?: number; copyLeft?: string } | { ok: true; kind: "look"; name: string; document: Record<string, unknown>; scans: { id: string; name: string; volumes: number }[] } | { ok: false; why: string }> };
  "remove a scene's file": { version: 1; what: "A scene's file made by “write a scene as one file” removed from the core's temporary place, once it was copied where it goes."; run: (path: string) => Promise<void> };
  "find a series' working copy": { version: 1; what: "The folder of a series' working copy in a database, if it is there."; run: (database: string, series: string) => Promise<string | undefined> };
  "hold a database in use": { version: 1; what: "The database held in use (not renamed, moved to the Trash or given back a daily copy) until the end that comes back is called; refused in plain words while its folder is being changed."; run: (folder: string, what: string) => () => void };
  // The import job's (AI-AT-IMPORT-PLAN.md services 1 to 5; 2026-12-16 evening).
  "list the series made ready since a time": { version: 1; what: "The series of a database whose working copy was first made after a look (a former answer's count, or a time), each study with every series of it that has a working copy (of a modality, if one is asked), with their volumes, what each was made from and values of its first file, or that its copy could not be read just then; the look to ask from next, and the database's jobs running in it now."; run: (folder: string, since: string, opts?: { modality?: string; keywords?: string[] }) => Promise<SeriesReadyAnswer> };
  "list what was made from a series": { version: 1; what: "What was made from a series of a database (each with its kind, name, what made it and the volume it lies on, or why that is not known), what the series was itself made from, and the outcomes jobs remembered for it, each with whether it is still of its volume."; run: (folder: string, series: string) => Promise<MadeFromSeries | { ok: false; why: string }> };
  "save a segmentation under its scan": { version: 1; what: "A segmentation saved into the database its scan is in, under that scan, as the Save button saves it (a DICOM file the database lists, its working copy made next); in a job of its own, or inside the asker's job; what it is stored as, or why not."; run: (seg: SegmentationToSave, database: string, opts?: { inJob?: boolean }) => Promise<SegmentationSaved> };
  "remember a job's outcome for a series": { version: 1; what: "A job's outcome for one volume of a series kept in the database's record (the last one per job), with the job's rules version, why, and what images that volume holds; read back with “list what was made from a series”."; run: (folder: string, outcome: JobOutcome) => Promise<void> };
  "claim a series for a job": { version: 1; what: "A series of a database claimed for a job for some minutes, so no other claim of the same job (another Albula sharing the database, or this one again) does the same work; renewed (saying whether it is still held) and ended by the asker, or ended when its time is up; refused with who holds it."; run: (folder: string, series: string, job: string, minutes?: number) => JobClaim };
  // (2026-11-23 to 11-28 also "hold a run's scores for a save", for the AI model's scores: taken out, SCORES-PLAN.md,
  // "Taken out"; its version kept in service-versions.ts.)
}

/** THE DATABASE MODULE'S PART OF THE SETTINGS FILE (Ron, 2026-11-17 morning: each module owns its part, each part its own
 *  version, checked as the services' are; service-versions.ts keeps every version). Stored under "database". Each entry
 *  may be missing, and then has its default (settings.ts in this module). Version 2 (2026-11-29): the same entries; the
 *  default databases folder is no longer the pointer of Ron's workspace (Ron, 2026-11-29: "unversioned is ok"). */
export interface DatabaseSettings {
  version: 2;
  /** The folder that holds the databases, one folder per database. "~/" means the person's home folder. */
  databases?: string;
  /** The database Albula opens, by name. None stored: the first in use by name. */
  current?: string;
  /** Databases kept elsewhere than in the databases folder, by their folders; each one's name is its folder's name. */
  otherDatabases?: string[];
  /** Databases taken off the list without their folder going (version 1's "In use" switch, off), by name. */
  notInUse?: string[];
}

/** Every version of every service, kept beside the declaration (service-versions.ts), for the app's catalog to check
 *  (catalog.ts). */
export type { DatabaseOffersKept } from "./service-versions.ts";

/** The database module asks only the I/O module, five things: a DICOM segmentation read onto a scan's grid, and the name of the reader that reads it (a segmentation's working copy keeps it);
 *  a segmentation written as DICOM; pictures read from DICOM files (a series' ECG, step 7 piece 3); what a DICOM segmentation
 *  was drawn on (its phase of a series in time, piece 4). */
export type DatabaseAsks = Declared<{ "say what a DICOM segmentation was drawn on": 2; "read pictures from DICOM files": 1; "read a DICOM segmentation onto a scan's grid": 2; "name the reader of DICOM segmentations": 1; "write a segmentation as DICOM": 1 }>;
