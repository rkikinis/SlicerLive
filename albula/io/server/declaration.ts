// THE I/O MODULE'S DECLARATION (Albula version 2, 2026-11-22; Ron, 15:17: "What do you think of the idea of an i/o server
// with all the code and services offered through the core? That would unify all the I/O libraries in a single place", then
// "Yes D"; DECISIONS.md "An I/O module"). Types only: what the module is and what it offers.
//
// THE I/O MODULE holds the reading and writing of file formats (format code only: bytes in, voxels and descriptions out,
// and back; no knowledge of databases, folders or what to save), and offers them as services. It ASKS NOBODY, and ANY
// MODULE MAY ASK IT, a module that offers services included (the one exception to one level deep, Ron's rule of 11-11;
// the build's checks, tools/build-lib.ts in version 2's folder). Its first service was the ranked store (moved from the
// Databases module; taken out with the AI model's scores on 2026-11-28, SCORES-PLAN.md, "Taken out"); the AI
// segmentations panel's and the other formats followed (SCORES-PLAN.md, piece 3).

/** The module's name for people (Settings › Modules). */
export type IoTitle = "Format repository";

/** A structure of a segmentation file: its number in the layers handed back (1 to 255), its value in the file, its name,
 *  its color (0 to 1) when the file gives one, and its layer. */
export interface SegFileStructure { value: number; fileValue: number; name: string; color?: [number, number, number]; layer: number }

/** A segmentation file read onto a scan's grid: its label maps (the scan's voxel count each), its structures, notes in
 *  words; or why not. */
export type SegFileRead =
  | { ok: true; layers: Uint8Array[]; structures: SegFileStructure[]; notes: string[]; ms: number }
  | { ok: false; why: string };

/** One structure to write: its number in the label map, its name as shown, its color (0 to 1), its codes as the module that
 *  named it made them ("SCT:10200004", the type's meaning, laterality as "Left"/"Right", a category other than anatomy),
 *  and its own name from the network that made it. */
export interface SegStructureToWrite { labelValue: number; name: string; color?: [number, number, number]; code?: string; type?: string; mod?: string; category?: string; networkName?: string }

/** What made a segmentation, as written into it (version 1's RunProvenance), written as given: the asker leaves out
 *  folders and computer names (a model's `folder` is the weights' name, as haversack gives it, not a path). */
export interface SegMadeBy {
  server?: string; haversack?: string; task?: string; engine?: string; device?: string; dtype?: string; cached?: boolean;
  models?: { folder?: string; version?: string; folds?: string[]; sha256?: string }[]; input?: string[]; timings?: Record<string, number>;
  job?: string; at?: string; albula?: string; rules?: string;
}

/** A segmentation to write as DICOM: the scan's own files (the volume's instances, in any order) and, when the series holds
 *  several volumes, which instances and frames are this volume's; the label map (x fastest, the scan's voxel count); its
 *  size; the structures; the series' name (64 characters at most, settled by the asker); the algorithm (the network, or a
 *  merge's networks) and its type; the code tables the codes came from; what made it. */
export interface SegToWrite {
  sourceFiles: string[]; sopInstanceUIDs?: string[]; frameNumbers?: number[];
  labels: Uint8Array; dims: [number, number, number]; segments: SegStructureToWrite[]; name: string;
  algorithmName?: string; algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL"; merged?: boolean; codeTables?: string[]; run?: SegMadeBy;
}

/** The DICOM SEG written: its bytes, identity and the row its database's record needs (version 1's index row), how many
 *  structures it holds and how many voxels no structure named (left out); or why not, in words. */
export type SegWritten =
  | { ok: true; bytes: Uint8Array; sopClassUID: string; seriesInstanceUID: string; sopInstanceUID: string; segments: number; unlistedVoxels: number; ms: number;
      index: { sopInstanceUID: string; seriesInstanceUID: string; studyInstanceUID: string; modality: string; seriesNumber: number; seriesDescription: string; frameOfReferenceUID: string; displayedSize: string; numberOfFrames: number; seriesDate?: string; seriesTime?: string; derivedFrom?: { parentSeriesUID: string; kind: string; label: string } } }
  | { ok: false; why: string };

/** A structure of a DICOM segmentation file: its number, its label, its codes and color as the file says them, whether it
 *  has no voxel, and its network name when version 2 wrote the file. */
export interface DicomSegStructure { value: number; label: string; codes: Record<string, { scheme: string; value: string; meaning?: string }>; color: number[]; empty: boolean; networkName?: string }

/** A DICOM segmentation file read onto a scan's grid; or why not, in words. */
export type DicomSegRead =
  | { ok: true; layers: Uint8Array[]; structures: DicomSegStructure[]; notes: string[]; algorithmName?: string; referencedSeriesUID?: string; writtenBy?: string; sopClassUID?: string; sopInstanceUID?: string; ms: number }
  | { ok: false; why: string };

/** WHAT THE I/O MODULE OFFERS OTHER MODULES, each by the name of what it does, with its version and the sentence any module
 *  sees in the catalog. */
export interface IoOffers {
  "write a scan's working copy as an NRRD file": { version: 1; what: "A volume of a scan's working copy (its folder, which volume) as an NRRD file, raw or packed: its name, the stream of its bytes, and their number when not packed; or why not."; run: (copyFolder: string, frame: number, opts?: { gzip?: boolean }) => Promise<{ ok: true; name: string; length?: number; stream: ReadableStream<Uint8Array> } | { ok: false; why: string }> };
  "read a segmentation file onto a scan's grid": { version: 1; what: "A segmentation file (.seg.nrrd, Slicer's) read onto a scan's grid: its label maps on that grid (each value a byte, in its table's order), each structure's name, color and layer; refused in words when it does not lie on the scan's voxels (never resampled)."; run: (file: string, grid: { dims: [number, number, number]; ijkToRAS: number[] }) => Promise<SegFileRead> };
  // (2026-11-22 to 11-28 also "read a ranked store": taken out with the AI model's scores; its version kept in
  // service-versions.ts.)
  "write a segmentation as DICOM": { version: 1; what: "A segmentation written as a DICOM SEG (version 1's writer): handed the scan's own DICOM files, one label map on its grid, the structures with their codes and network names, and what made it; the file's bytes and the row a database's record needs, or why not."; run: (seg: SegToWrite) => Promise<SegWritten> };
  "write a segmentation as a .seg.nrrd file": { version: 1; what: "A segmentation written as a .seg.nrrd file (Slicer's segmentation file; version 1's writer, with the keys Slicer's reader needs): one label map on its grid, the structures with their names and colors; the file's pieces, raw or packed."; run: (s: { labels: Uint8Array; dims: [number, number, number]; ijkToRAS: number[]; structures: { labelValue: number; name: string; color: [number, number, number] }[] }, packed: boolean) => Promise<Uint8Array[]> };
  "write segmentations' surfaces as STL or OBJ": { version: 1; what: "Segmentations' surfaces written as one STL or OBJ file (version 1's surface nets, in a worker): each segmentation's label map on its grid and the structures to make, closed for 3D printing or not; the file's pieces and what is in it, or why not."; run: (parts: { labels: Uint8Array; dims: [number, number, number]; ijkToRAS: number[]; structures: { label: number; name: string; color?: number[] }[]; prefix?: string }[], o: { format: "stl" | "obj"; name: string; closed: boolean; signal?: AbortSignal }) => Promise<{ ok: true; chunks: Uint8Array[]; structures: number; triangles: number; ms: number } | { ok: false; why: string }> };
  "read a DICOM segmentation onto a scan's grid": { version: 2; what: "A DICOM segmentation file read onto a scan's grid (and, when the grid straightened them, where the scan's files put its slices): its label maps (lossless: a further map where structures overlap), each structure's number, label, codes, color (against the white point the file's mark says) and, for a file version 2 wrote, its network name; the file's DICOM identity; or why not, in words, when it does not lie on the scan's voxels."; run: (file: string, grid: { dims: [number, number, number]; ijkToRAS: number[]; slices?: number[][] }) => Promise<DicomSegRead> };
  "name the reader of DICOM segmentations": { version: 1; what: "The name and number of the reader that reads DICOM segmentation files now; what was made from an earlier reader's reading (a working copy) is out of date."; run: () => string };
  "read pictures from DICOM files": { version: 1; what: "Pictures among DICOM files (the files named, full paths): each uncompressed 8-bit picture, RGB or gray, as RGBA with its size, in instance order, and why the others were not read."; run: (files: readonly string[]) => Promise<{ pictures: { width: number; height: number; rgba: Uint8Array; instanceNumber?: number }[]; skipped: string[] }> };
  "say what a DICOM segmentation was drawn on": { version: 2; what: "The series and the images a DICOM segmentation file (its full path) names as drawn on, from its Referenced Series Sequence, else its frames' sources; and each frame's source image with its frame number, where the file gives one (an image of a multi-frame scan holds every volume's frames)."; run: (file: string) => Promise<{ series?: string; instances: string[]; frames?: { uid: string; frame: number }[] }> };
}

export type { IoOffersKept } from "./service-versions.ts";

/** The I/O module asks no other module for anything (the exception to one level deep is that anyone may ask it). */
export type IoAsks = Record<never, never>;
