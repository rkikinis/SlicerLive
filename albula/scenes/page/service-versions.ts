// EVERY VERSION OF EVERY SERVICE THE SCENES MODULE'S PAGE HALF OFFERS, KEPT (Albula version 2; Ron, 2026-11-17 morning,
// "A service's version follows its shape, and its meaning is the provider's to declare"; the page halves through the
// core, "A"). Types only: nothing here runs. Each version's shape written out (frozen copies, named …V1), compared by the
// type check with the declaration (core/versions.ts). The core's own types (ScanData) are the core's, not frozen here.
//
// TO CHANGE A SERVICE: change it in declaration.ts, raise its version there, and add the new shape here beside the old.
// Version 1 of each: 2026-11-17, the day the list began to open a copy it is handed (Ron, 10:47, "A").

import type { ScanData } from "../../core/kinds.ts";
import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { ScenesPageOffers } from "./declaration.ts";

// THE CHECK: the build's type check refuses this line while any service differs from the shape kept for its version.
export type ScenesPageOffersChecked = NoProblems<VersionProblems<ScenesPageOffers, ScenesPageOffersKept>>;

/** Every version of every service, by name and version number. */
export interface ScenesPageOffersKept {
  "the scans open now": { 1: { version: 1; what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change."; run: () => ScansOpenV1 }; 2: { version: 2; what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change; each says the modality it was opened with."; run: () => ScansOpenV2 }; 3: { version: 3; what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change; each says the modality it was opened with; a scan opened from a file says the database and series it was put into."; run: () => ScansOpenV3 }; 4: { version: 4; what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change; each says the modality it was opened with; a scan opened from a file says the database and series it was put into; each volume says its copy's own label and its timing, and a frame of a series the display it is drawn with, the series' own."; run: () => ScansOpenV4 }; 5: { version: 5; what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change; each says the modality it was opened with; a scan opened from a file says the database and series it was put into; each volume says its copy's own label and its timing, and a frame of a series the display it is drawn with, the series' own; a volume that is a part of its series says which in its timing (its kind: a pass or a localizer, each a volume of its own, or a frame of a series in time within it)."; run: () => ScansOpenV5 }; 6: { version: 6; what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change; each says the modality it was opened with; a scan opened from a file says the database and series it was put into; each volume says its copy's own label and its timing, and a frame of a series the display it is drawn with, the series' own; a volume that is a part of its series says which in its timing (its kind: a pass or a localizer, each a volume of its own, or a frame of a series in time within it); the passes of one contrast run shown as one stack, a scan made for display from them (its passes, which pass each of its slices comes from), listed apart from the scans opened."; run: () => ScansOpenV6 }; 7: { version: 7; what: "The list of scans open now: it opens a working copy it is handed, names scans and closes them, and says when they change; each says the modality it was opened with; a scan opened from a file says the database and series it was put into; each volume says its copy's own label and its timing, and a frame of a series the display it is drawn with, the series' own; a volume that is a part of its series says which in its timing (its kind: a pass or a localizer, each a volume of its own, or a frame of a series in time within it); the passes of one contrast run shown as one stack, a scan made for display from them (its passes, which pass each of its slices comes from), listed apart from the scans opened; a working copy opened in part, only the volumes asked for (the others of a series partly open are not read again)."; run: () => ScansOpenV7 } };
  "say a DICOM date as a day": { 1: { version: 1; what: "A date as people read it (2026-09-06), from either form a record holds; empty when it is neither."; run: (date: string | number | null | undefined) => string } };
  "say a series' description": { 1: { version: 1; what: "A series' description, or nothing when it says nothing (\"none\", \"n/a\", \"-\")."; run: (description?: string | null) => string } };
}

// The types of version 1, frozen as they were on 2026-11-17.
interface OpenScanV1 {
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
}
interface OpenedV1 {
  ok: true; scans: OpenScanV1[]; notice?: string; ms: number;
  /** The slices are not evenly spaced (a gap or an overlap), said in today's words; one line per volume it holds for. */
  warnings: string[];
}
type OpenResultV1 = OpenedV1 | { ok: false; why: string };
interface SeriesNameV1 {
  description: string | null;
  modality: string | null;
  number: number | string | null;
  patientId?: string | null;
  patientName?: string | null;
  /** The study's date, as the record holds it: DICOM's YYYYMMDD (sometimes as a number, 20260906.0) or 2026-09-10 (both
   *  forms are in the record files, carried from Slicer's catalogs). */
  date?: string | number | null;
}
interface CopyFromV1 {
  /** The database (or the scratch place) and the series (or the looked-at file's id). */
  database: string;
  series: string;
  /** The patient (empty for a volume file). */
  patient: string;
  /** A series' fields, named as today names an opened series; or the name itself (a volume file). */
  name: SeriesNameV1 | string;
  /** Said with the result: the copy was made just now. */
  notice?: string;
  /** When the person's opening began (performance.now()), so the time said includes asking for the copy. */
  since?: number;
}
interface ScansOpenV1 {
  list(): OpenScanV1[];
  /** The name a person sees for an open scan (the core's, which renaming changes). */
  nameOf(scan: string): string;
  /** Is this series open already (any of its volumes)? */
  isOpen(database: string, series: string): boolean;
  /** The open scans of patients other than this one, to ask before mixing two patients on screen. */
  otherPatients(database: string, patient: string): OpenScanV1[];
  /** Opens every volume of a working copy it is handed (Ron, 2026-11-17, 10:47, "A"). */
  openCopy(copy: URL, from: CopyFromV1): Promise<OpenResultV1>;
  /** An open scan's voxels, size, place, type and name, for saving it as a file; nothing if it is not open. */
  volumeOf(scan: string): { dims: [number, number, number]; ijkToRAS: number[]; data: ScanData["voxels"]; dtype: string; name: string } | undefined;
  /** A series of many volumes renamed as one: each volume is named "<name> · <its label>". */
  renameSeries(database: string, series: string, name: string): boolean;
  rename(scan: string, name: string): boolean;
  /** A database renamed: the scans open from it say its new name. */
  databaseRenamed(from: string, to: string): void;
  /** Closes one scan: the views let go first, then this list. */
  close(scan: string): void;
  /** Closes the scans named, every open scan when none are. */
  closeAll(scans?: string[]): void;
  onChange(fn: () => void): () => void;
  onClosing(fn: (scan: string) => void): () => void;
}

// Version 2, 2026-11-22 (piece 3c): version 1's, each open scan with the modality it was opened with.
interface OpenScanV2 extends OpenScanV1 { modality?: string }
interface OpenedV2 { ok: true; scans: OpenScanV2[]; notice?: string; ms: number; warnings: string[] }
type OpenResultV2 = OpenedV2 | { ok: false; why: string };
interface ScansOpenV2 extends Omit<ScansOpenV1, "list" | "otherPatients" | "openCopy"> {
  list(): OpenScanV2[];
  otherPatients(database: string, patient: string): OpenScanV2[];
  openCopy(copy: URL, from: CopyFromV1): Promise<OpenResultV2>;
}

// Version 3, 2026-11-23 (step 6 piece 4d): version 2's, and a scan opened from a file re-pointed to the series it was put into.
interface ScansOpenV3 extends ScansOpenV2 {
  filePutInto(scan: string, to: { database: string; series: string; patient: string; modality: string }): boolean;
}

// Version 4, 2026-11-27 (step 7 piece 1): version 3's, each volume with its copy's own label and its timing, and a frame of a
// series with the display it is drawn with (the series').
interface CopyTimingV4 { index: number; count: number; label: string; bpm?: number; delayMs?: number; timeSec?: number }
interface OpenScanV4 extends OpenScanV2 { copyLabel?: string; timing?: CopyTimingV4 }
interface OpenedV4 { ok: true; scans: OpenScanV4[]; notice?: string; ms: number; warnings: string[] }
type OpenResultV4 = OpenedV4 | { ok: false; why: string };
interface ScansOpenV4 extends Omit<ScansOpenV3, "list" | "otherPatients" | "openCopy"> {
  list(): OpenScanV4[];
  otherPatients(database: string, patient: string): OpenScanV4[];
  openCopy(copy: URL, from: CopyFromV1): Promise<OpenResultV4>;
}

// Version 5, 2026-12-10 (stage 1 of the single copy, piece 3; TRACKING-LIST 58; Ron, 11:43): version 4's, and a volume
// that is a part of its series says which in its timing: a pass ("acquisition") or a localizer, each a volume of its own,
// or a frame of a series in time within the series ("frame", with its `group`), so the Sequences module makes series in
// time only of those.
interface CopyTimingV5 extends CopyTimingV4 { kind?: "acquisition" | "localizer" | "frame"; group?: string }
interface OpenScanV5 extends OpenScanV2 { copyLabel?: string; timing?: CopyTimingV5 }
interface OpenedV5 { ok: true; scans: OpenScanV5[]; notice?: string; ms: number; warnings: string[] }
type OpenResultV5 = OpenedV5 | { ok: false; why: string };
interface ScansOpenV5 extends Omit<ScansOpenV4, "list" | "otherPatients" | "openCopy"> {
  list(): OpenScanV5[];
  otherPatients(database: string, patient: string): OpenScanV5[];
  openCopy(copy: URL, from: CopyFromV1): Promise<OpenResultV5>;
}

// Version 6, 2026-12-11 (Two Studies piece 4; STACK-PLAN.md): version 5's, and the passes of one contrast run shown as one
// stack, made for display from them, listed apart (stacks()), with the pass each of its slices comes from.
interface OpenScanV6 extends OpenScanV5 { stack?: { of: string[]; overlap: "lower" | "upper" } }
interface OpenedV6 { ok: true; scans: OpenScanV6[]; notice?: string; ms: number; warnings: string[] }
type OpenResultV6 = OpenedV6 | { ok: false; why: string };
interface ScansOpenV6 extends Omit<ScansOpenV5, "list" | "otherPatients" | "openCopy"> {
  list(): OpenScanV6[];
  otherPatients(database: string, patient: string): OpenScanV6[];
  openCopy(copy: URL, from: CopyFromV1): Promise<OpenResultV6>;
  stacks(): OpenScanV6[];
  stackOf(scan: string): string | undefined;
  passAt(stack: string, k: number): { scan: string; k: number } | undefined;
  placeInStack(pass: string): { stack: string; k0: number; up: boolean; zlo: number; zhi: number; order: number; shown: [number, number]; count: number } | undefined;
  setOverlap(stack: string, overlap: "lower" | "upper"): string | undefined;
  overlapOf(stack: string): { shown: string[]; other: string[]; overlap: "lower" | "upper" } | undefined;
}

// Version 7, 2026-12-13 (the critic of the afternoon fixes, finding 4): version 6's, and a working copy opened in part: only
// the volumes named (`volumes`), so a segmentation on a closed pass opens the closed passes without reading again the
// passes open already.
interface CopyFromV7 extends CopyFromV1 { volumes?: number[] }
interface ScansOpenV7 extends Omit<ScansOpenV6, "openCopy"> {
  openCopy(copy: URL, from: CopyFromV7): Promise<OpenResultV6>;
}
