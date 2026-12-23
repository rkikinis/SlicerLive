// EVERY VERSION OF EVERY SERVICE THE I/O MODULE OFFERS, KEPT (as database/server/service-versions.ts). Types only.
// Version 1 of "write a segmentation as a .seg.nrrd file" and "write segmentations' surfaces as STL or OBJ": 2026-11-23 (step 6
// piece 5d, version 1's writers copied in).
// Version 1 of "read a DICOM segmentation onto a scan's grid": 2026-11-23 (piece 4b, moved from the Databases module).
// Version 2: 2026-12-13 (the critic of the comma and SEG reader, finding 1): the grid may say where the scan's files put its
// slices (`slices`), so a segmentation on a gantry-tilted or unevenly spaced scan is read where it was drawn.
// Version 1 of "name the reader of DICOM segmentations": 2026-11-24 (LABELS-COPY-PLAN.md step 2: a segmentation's working
// copy keeps the name of the reader whose reading it was made from).
// Version 1 of "write a segmentation as DICOM": 2026-11-23 (piece 4a, version 1's writer).
// Version 1 of "read a ranked store": 2026-11-22 (moved from the Databases module's reader of the same day, with the
// distance and the winner).

import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { IoOffers } from "./declaration.ts";

export type IoOffersChecked = NoProblems<VersionProblems<IoOffers, IoOffersKept>>;

/** Every version of every service, by name and version number. */
export interface IoOffersKept {
  "write a scan's working copy as an NRRD file": { 1: { version: 1; what: "A volume of a scan's working copy (its folder, which volume) as an NRRD file, raw or packed: its name, the stream of its bytes, and their number when not packed; or why not."; run: (copyFolder: string, frame: number, opts?: { gzip?: boolean }) => Promise<{ ok: true; name: string; length?: number; stream: ReadableStream<Uint8Array> } | { ok: false; why: string }> } };
  "read a segmentation file onto a scan's grid": { 1: { version: 1; what: "A segmentation file (.seg.nrrd, Slicer's) read onto a scan's grid: its label maps on that grid (each value a byte, in its table's order), each structure's name, color and layer; refused in words when it does not lie on the scan's voxels (never resampled)."; run: (file: string, grid: { dims: [number, number, number]; ijkToRAS: number[] }) => Promise<SegFileReadV1> } };
  "say what a DICOM segmentation was drawn on": {
    1: { version: 1; what: "The series and the images a DICOM segmentation file (its full path) names as drawn on, from its Referenced Series Sequence, else its frames' sources."; run: (file: string) => Promise<{ series?: string; instances: string[] }> };
    // Version 2, 2026-12-13 (the critic of the morning fixes, finding 2): each frame's source image with its frame number,
    // so the volume of a multi-frame scan it was drawn on is told by frame, not by image (every volume holds every image).
    2: { version: 2; what: "The series and the images a DICOM segmentation file (its full path) names as drawn on, from its Referenced Series Sequence, else its frames' sources; and each frame's source image with its frame number, where the file gives one (an image of a multi-frame scan holds every volume's frames)."; run: (file: string) => Promise<{ series?: string; instances: string[]; frames?: { uid: string; frame: number }[] }> };
  };
  "read pictures from DICOM files": { 1: { version: 1; what: "Pictures among DICOM files (the files named, full paths): each uncompressed 8-bit picture, RGB or gray, as RGBA with its size, in instance order, and why the others were not read."; run: (files: readonly string[]) => Promise<{ pictures: { width: number; height: number; rgba: Uint8Array; instanceNumber?: number }[]; skipped: string[] }> } };
  "read a ranked store": { 1: { version: 1; what: "A ranked store's scores (Mike Halle's, haversack's), read from its file: the network's grid, the borders between two structures where they meet a third, the distance to the nearest surface and the network's winner when the store has the distance, and the classes by name and code; or why not."; run: (file: string) => Promise<RankedStoreReadV1> } };
  "write a segmentation as DICOM": { 1: { version: 1; what: "A segmentation written as a DICOM SEG (version 1's writer): handed the scan's own DICOM files, one label map on its grid, the structures with their codes and network names, and what made it; the file's bytes and the row a database's record needs, or why not."; run: (seg: SegToWriteV1) => Promise<SegWrittenV1> } };
  "write a segmentation as a .seg.nrrd file": { 1: { version: 1; what: "A segmentation written as a .seg.nrrd file (Slicer's segmentation file; version 1's writer, with the keys Slicer's reader needs): one label map on its grid, the structures with their names and colors; the file's pieces, raw or packed."; run: (s: { labels: Uint8Array; dims: [number, number, number]; ijkToRAS: number[]; structures: { labelValue: number; name: string; color: [number, number, number] }[] }, packed: boolean) => Promise<Uint8Array[]> } };
  "write segmentations' surfaces as STL or OBJ": { 1: { version: 1; what: "Segmentations' surfaces written as one STL or OBJ file (version 1's surface nets, in a worker): each segmentation's label map on its grid and the structures to make, closed for 3D printing or not; the file's pieces and what is in it, or why not."; run: (parts: { labels: Uint8Array; dims: [number, number, number]; ijkToRAS: number[]; structures: { label: number; name: string; color?: number[] }[]; prefix?: string }[], o: { format: "stl" | "obj"; name: string; closed: boolean; signal?: AbortSignal }) => Promise<{ ok: true; chunks: Uint8Array[]; structures: number; triangles: number; ms: number } | { ok: false; why: string }> } };
  "read a DICOM segmentation onto a scan's grid": {
    1: { version: 1; what: "A DICOM segmentation file read onto a scan's grid: its label maps (lossless: a further map where structures overlap), each structure's number, label, codes, color (against the white point the file's mark says) and, for a file version 2 wrote, its network name; the file's DICOM identity; or why not."; run: (file: string, grid: { dims: [number, number, number]; ijkToRAS: number[] }) => Promise<DicomSegReadV1> };
    2: { version: 2; what: "A DICOM segmentation file read onto a scan's grid (and, when the grid straightened them, where the scan's files put its slices): its label maps (lossless: a further map where structures overlap), each structure's number, label, codes, color (against the white point the file's mark says) and, for a file version 2 wrote, its network name; the file's DICOM identity; or why not, in words, when it does not lie on the scan's voxels."; run: (file: string, grid: { dims: [number, number, number]; ijkToRAS: number[]; slices?: number[][] }) => Promise<DicomSegReadV1> };
  };
  "name the reader of DICOM segmentations": { 1: { version: 1; what: "The name and number of the reader that reads DICOM segmentation files now; what was made from an earlier reader's reading (a working copy) is out of date."; run: () => string } };
}

interface SegFileStructureV1 { value: number; fileValue: number; name: string; color?: [number, number, number]; layer: number }
type SegFileReadV1 =
  | { ok: true; layers: Uint8Array[]; structures: SegFileStructureV1[]; notes: string[]; ms: number }
  | { ok: false; why: string };
interface RankedStoreClassV1 { rank: number; value: number; name: string; codes: { scheme: string; code: string }[] }
type RankedStoreReadV1 =
  | { ok: true; dims: [number, number, number]; ijkToRAS: number[]; junction: { zero: number; span: number; truncation: number }; classes: RankedStoreClassV1[]; task: string; format: string; volumes: Uint8Array[]; ms: number; distance?: { max: number; truncation: number } }
  | { ok: false; why: string };

interface SegStructureToWriteV1 { labelValue: number; name: string; color?: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }
interface SegMadeByV1 {
  server?: string; haversack?: string; task?: string; engine?: string; device?: string; dtype?: string; cached?: boolean;
  models?: { folder?: string; version?: string; folds?: string[]; sha256?: string }[]; input?: string[]; timings?: Record<string, number>;
  job?: string; at?: string; albula?: string; rules?: string;
}
interface SegToWriteV1 {
  sourceFiles: string[]; sopInstanceUIDs?: string[]; frameNumbers?: number[];
  labels: Uint8Array; dims: [number, number, number]; segments: SegStructureToWriteV1[]; name: string;
  algorithmName?: string; algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL"; merged?: boolean; codeTables?: string[]; run?: SegMadeByV1;
}
type SegWrittenV1 =
  | { ok: true; bytes: Uint8Array; sopClassUID: string; seriesInstanceUID: string; sopInstanceUID: string; segments: number; unlistedVoxels: number; ms: number;
      index: { sopInstanceUID: string; seriesInstanceUID: string; studyInstanceUID: string; modality: string; seriesNumber: number; seriesDescription: string; frameOfReferenceUID: string; displayedSize: string; numberOfFrames: number; seriesDate?: string; seriesTime?: string; derivedFrom?: { parentSeriesUID: string; kind: string; label: string } } }
  | { ok: false; why: string };

interface DicomSegStructureV1 { value: number; label: string; codes: Record<string, { scheme: string; value: string; meaning?: string }>; color: number[]; empty: boolean; networkName?: string }
type DicomSegReadV1 =
  | { ok: true; layers: Uint8Array[]; structures: DicomSegStructureV1[]; notes: string[]; algorithmName?: string; referencedSeriesUID?: string; writtenBy?: string; sopClassUID?: string; sopInstanceUID?: string; ms: number }
  | { ok: false; why: string };
