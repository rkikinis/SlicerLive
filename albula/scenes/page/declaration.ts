// THE SCENES MODULE'S DECLARATION, its page half (Albula version 2; Ron, 2026-11-10: "every module ships a short
// declaration that Albula reads before running any of its code"; 2026-11-17 morning, "The page halves also reach other
// modules only through the core": "A"; SERVER-CORE.md item 5). Types only: nothing here runs.
//
// The build reads it with Deno's own reader (tools/build-lib.ts readDeclaration) and writes what it says into the list of
// modules the server and the page read at start (core/server/modules.ts). Gathered into the page's catalog
// (page/catalog.ts); posted by offers.ts; every version kept in service-versions.ts. What the services take and give back
// is said here in full; the module's code takes these types from here.
//
// ONE LEVEL DEEP (Ron, 2026-11-11; held since 2026-11-16 as "a module that offers asks for nothing"): the list of scans open
// asks no module for anything. It opens a working copy it is handed; who opens a series asks the database for the copy
// first (Ron, 2026-11-17, 10:47, "A").

import type { ScanData } from "../../core/kinds.ts";
import type { CopyTiming } from "../../core/zarr-copy.ts";

/** The module's name for people: Settings › Modules, and the reasons said when it does not run. */
export type ScenesTitle = "Scenes";

export interface OpenScan {
  /** The core's entries: the scan and its display settings. */
  scan: string;
  display: string;
  /** Where it came from: the database and the series (nothing for a scan only looked at, once those come). */
  database: string;
  series: string;
  /** The patient: the Patient ID, else the name (empty for a volume file, whose patient is not known), to ask before
   *  another patient's scans join these. */
  patient: string;
  /** Which volume of the series (0 for a series of one) and how many it has. */
  volume: number;
  volumes: number;
  /** The series' own name (a volume of many is named "<it> · <label>"), and this volume's label ("b 1000 · …"; empty
   *  for a series of one): so a series of many volumes is one item where it is saved (2026-11-15, Ron: a diffusion scan
   *  saves as one multi-frame DICOM). */
  seriesName: string;
  label: string;
  /** VERSION 2 (2026-11-22, piece 3c): the modality the series' record gave when it was opened ("CT", "MR"), when it gave
   *  one (a volume file gives none): the AI segmentations panel presets its network by it. */
  modality?: string;
  /** VERSION 4 (2026-11-27, step 7 piece 1): the volume's own label as its copy keeps it ("250 ms"; `label` above is the
   *  list's, which a shared or missing label changes to ", 1 of 2" or "volume 3 of 5"), and its timing as the copy keeps it
   *  (core/zarr-copy.ts), when it keeps one: the Sequences module makes a series' information from them. And `display`,
   *  for a frame of a series, is the display it is drawn with, the series' own (core/series-info.ts drawnWith; Ron,
   *  2026-11-26, 21:58, "Yes, share"), worked out at each list(). */
  copyLabel?: string;
  timing?: CopyTiming;
  /** VERSION 6 (2026-12-11, Two Studies piece 4; STACK-PLAN.md): a stack, made for display from the passes of one contrast
   *  run (scenes/page/stack.ts): its passes' scans from the top down, and which of them a slice shows where two overlap.
   *  Only in `stacks()`, never in `list()`. */
  stack?: { of: string[]; overlap: "lower" | "upper" };
}

export interface Opened {
  ok: true; scans: OpenScan[]; notice?: string; ms: number;
  /** The slices are not evenly spaced (a gap or an overlap), said in today's words; one line per volume it holds for. */
  warnings: string[];
}
export type OpenResult = Opened | { ok: false; why: string };

/** What a series is called on screen, before anyone renames it: what it is, whose, and when. */
export interface SeriesName {
  description: string | null;
  modality: string | null;
  number: number | string | null;
  patientId?: string | null;
  patientName?: string | null;
  /** The study's date, as the record holds it: DICOM's YYYYMMDD (sometimes as a number, 20260906.0) or 2026-09-10 (both
   *  forms are in the record files, carried from Slicer's catalogs). */
  date?: string | number | null;
}

/** Where a working copy handed to the list comes from, and what to call it. */
export interface CopyFrom {
  /** The database (or the scratch place) and the series (or the looked-at file's id). */
  database: string;
  series: string;
  /** The patient (empty for a volume file). */
  patient: string;
  /** A series' fields, named as today names an opened series; or the name itself (a volume file). */
  name: SeriesName | string;
  /** Said with the result: the copy was made just now. */
  notice?: string;
  /** When the person's opening began (performance.now()), so the time said includes asking for the copy. */
  since?: number;
  /** VERSION 7 (the critic of the afternoon fixes, 2026-12-13, finding 4): only these volumes of the copy are opened (by
   *  their place in it, 0 first); every volume when none are named. A segmentation on a closed pass opens that series'
   *  closed passes without reading again the passes open already. */
  volumes?: number[];
}

/** THE SCANS OPEN NOW: the one place that opens a working copy, names a scan and closes one (Ron, 2026-11-14, decision 7
 *  of "Step 3a as built"). The views are told before a scan goes. */
export interface ScansOpen {
  list(): OpenScan[];
  /** The name a person sees for an open scan (the core's, which renaming changes). */
  nameOf(scan: string): string;
  /** Is this series open already (any of its volumes)? */
  isOpen(database: string, series: string): boolean;
  /** The open scans of patients other than this one, to ask before mixing two patients on screen. */
  otherPatients(database: string, patient: string): OpenScan[];
  /** Opens every volume of a working copy it is handed (Ron, 2026-11-17, 10:47, "A"). */
  openCopy(copy: URL, from: CopyFrom): Promise<OpenResult>;
  /** An open scan's voxels, size, place, type and name, for saving it as a file; nothing if it is not open. */
  volumeOf(scan: string): { dims: [number, number, number]; ijkToRAS: number[]; data: ScanData["voxels"]; dtype: string; name: string } | undefined;
  /** A series of many volumes renamed as one: each volume is named "<name> · <its label>". */
  renameSeries(database: string, series: string, name: string): boolean;
  rename(scan: string, name: string): boolean;
  /** A database renamed: the scans open from it say its new name. */
  databaseRenamed(from: string, to: string): void;
  /** VERSION 3 (step 6 piece 4d): a scan opened from a file, now put into a database as a series of its own (the database
   *  module's "put a file's scan into a database"), says that database and series from now on, its patient and the kind of
   *  scan; the scan itself, its name and what lies on it are untouched. False when it is not open, or not a file's. */
  filePutInto(scan: string, to: { database: string; series: string; patient: string; modality: string }): boolean;
  /** Closes one scan: the views let go first, then this list. */
  close(scan: string): void;
  /** Closes the scans named, every open scan when none are. */
  closeAll(scans?: string[]): void;
  onChange(fn: () => void): () => void;
  onClosing(fn: (scan: string) => void): () => void;
  /** VERSION 6: the stacks made from the passes open now (one contrast run each), apart from `list()`: a module that
   *  does not know stacks never meets one. Closing a stack closes its passes. */
  stacks(): OpenScan[];
  /** The stack a pass is part of, if any. */
  stackOf(scan: string): string | undefined;
  /** A stack's slice `k`: the pass it comes from and that pass's own slice. */
  passAt(stack: string, k: number): { scan: string; k: number } | undefined;
  /** Where a pass's slices lie in its stack: on the stack's slices zlo..zhi (all of the pass, the overlap included), its
   *  own slice k0 - z (up: its k runs up the body) or z - k0. */
  placeInStack(pass: string): { stack: string; k0: number; up: boolean; zlo: number; zhi: number; order: number; shown: [number, number]; count: number } | undefined;
  /** Where two passes of a stack overlap, which one it shows (Ron, 2026-12-11, "one switch per row"): the stack made again
   *  with the other choice, in its place; gives its new entry. */
  setOverlap(stack: string, overlap: "lower" | "upper"): string | undefined;
  /** Where a stack's passes overlap (by more than one slice: two passes sharing one slice only do not): the passes shown
   *  there and the others, by label; none without an overlap. */
  overlapOf(stack: string): { shown: string[]; other: string[]; overlap: "lower" | "upper" } | undefined;
}

/** WHAT THE SCENES MODULE'S PAGE HALF OFFERS OTHER MODULES' PAGE HALVES, each by the name of what it does, with its version
 *  and the sentence any module sees in the catalog. */
export interface ScenesPageOffers {
  "the scans open now": { version: 7; what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change; each says the modality it was opened with; a scan opened from a file says the database and series it was put into; each volume says its copy's own label and its timing, and a frame of a series the display it is drawn with, the series' own; a volume that is a part of its series says which in its timing (its kind: a pass or a localizer, each a volume of its own, or a frame of a series in time within it); the passes of one contrast run shown as one stack, a scan made for display from them (its passes, which pass each of its slices comes from), listed apart from the scans opened; a working copy opened in part, only the volumes asked for (the others of a series partly open are not read again)."; run: () => ScansOpen };
  "say a DICOM date as a day": { version: 1; what: "A date as people read it (2026-09-06), from either form a record holds; empty when it is neither."; run: (date: string | number | null | undefined) => string };
  "say a series' description": { version: 1; what: "A series' description, or nothing when it says nothing (\"none\", \"n/a\", \"-\")."; run: (description?: string | null) => string };
}

/** The Scenes module's page half asks no other module for anything (one level deep). */
export type ScenesPageAsks = Record<never, never>;

/** Every version of every service above, kept (service-versions.ts), for the page's catalog. */
export type { ScenesPageOffersKept } from "./service-versions.ts";
