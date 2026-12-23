// WHERE ALBULA'S OWN CODE REACHES dcmjs, in the Format repository (Albula version 2, 2026-11-23; SCORES-PLAN.md piece 4,
// part 0). VERSION 2'S COPY of version 1's logic/dicom-io.ts at the tip of the branch v1 (2f03a08), its body unchanged but
// for: the library imported here from the vendored copy (albula/vendor/dcmjs/, someone else's, unchanged), since version 2
// reads and writes DICOM on the server, so version 1's loading in the page (a script tag, dcmjsUrl, setDicomLibrary) is gone;
// colors written against D50, with a reading against D50 beside version 1's D65 one (Ron, 2026-11-21: "lets go with the
// crowd"; the reading picks, file by file, the white point the file was written with: Ron, 2026-11-23, "Check each file";
// a file version 2 writes carries Albula's mark saying D50, piece 4a); and
// dicomIO() made once, not a promise. Only the Format repository's server files use dcmjs: the build refuses it anywhere else
// (tools/build-lib.ts). The database module and Load / Save still read and write DICOM through version 1's copies, loaded
// while running, until their groups move (SELF-CONTAINED.md).
// Version 1's header, as it was:
//
// Ron, 2026-09-25: keep things "as modular as possible so that in the future we can swap if needed". dcmjs reads and
// writes every DICOM file here, and until 2026-09-28 fourteen of our files called it directly (critic,
// qa/2026-09-28-dependencies.md, finding 6; Ron: "yes"). Now every reader and writer asks this module for a DicomIO
// and uses its functions; `logic/dicom-io.test.ts` fails when any other file reaches into dcmjs. Swapping dcmjs
// means reimplementing what is below, nothing else.

// @ts-types="../../vendor/dcmjs/dcmjs.d.ts"
import dcmjs from "../../vendor/dcmjs/dcmjs.es.js";
import { dicomLabToRgb as labToRgbV1 } from "./dicom-lab.ts";

/** A dataset in DICOM JSON form, keyed by tag ("00100010"), as dcmjs reads and writes it. */
export type DicomJson = Record<string, { vr: string; Value?: unknown[]; InlineBinary?: string; BulkDataURI?: string }>;
/** A "naturalized" dataset: keywords as keys (PatientName), sequences as arrays of datasets. */
export type Dataset = Record<string, unknown>;

/** A parsed Part-10 file: the dataset and its file meta information. */
export interface ParsedFile { dict: DicomJson; meta: DicomJson }
/** A dataset ready to be written as a Part-10 file. `dict` and `meta` may be edited before `write()`. */
export interface WritableFile { dict: DicomJson; meta: DicomJson; write(): ArrayBuffer }

/**
 * dcmjs's segmentation builder (derivations.Segmentation), which export-dicom-seg.ts drives. The two underscore
 * methods are dcmjs internals the writer uses to pack pixels as it goes; it checks for them and falls back to the
 * public path when absent. The one part of dcmjs that is more than reading and writing: replacing dcmjs means
 * replacing this builder too.
 */
export interface SegmentationBuilder {
  dataset: Dataset & { NumberOfFrames?: number; PixelData?: ArrayBuffer[] | ArrayBuffer; PerFrameFunctionalGroupsSequence?: unknown[] };
  isBitpacked?: boolean;
  setNumberOfFrames(n: number): void;
  addSegment(meta: Dataset, pixelData: Uint8Array, referencedFrameNumbers: number[]): void;
  bitPackPixelData(): void;
  _addSegmentMetadata?(meta: Dataset): number;
  _addPerFrameFunctionalGroups?(segmentNumber: number, referencedFrameNumbers: number[]): void;
}

/** Everything Albula does with a DICOM library. */
export interface DicomIO {
  /** Parse a Part-10 file. */
  readFile(bytes: ArrayBuffer): ParsedFile;
  /** DICOM JSON -> keywords. */
  naturalize(dict: unknown): Dataset;
  /** Keywords -> DICOM JSON. */
  denaturalize(ds: Dataset): DicomJson;
  /** File meta information with keyword names (dcmjs's namifyDataset). */
  namify(dict: unknown): Dataset;
  /** A new UID (2.25 form). */
  newUid(): string;
  /** A writable file from a naturalized dataset (its `_meta` becomes the file meta). */
  toFile(ds: Dataset): WritableFile;
  /** A writable file from file meta information alone; set `dict` before writing. */
  fileWithMeta(meta: DicomJson): WritableFile;
  /** DICOM's CIELab (0-65535) to RGB (0-1): version 1's reading (D65), kept for the files Albula wrote before (DECISIONS.md,
   *  2026-11-21: "the old kept"). */
  dicomLabToRgb(lab: number[]): number[];
  /** DICOM's CIELab (0-65535) to RGB (0-1) against D50: the reading of what version 2 writes and of every file not
   *  written by version 1 (Ron, 2026-11-21). Which applies to a file is the reader's to say (Albula's mark in it). */
  dicomLabToRgbD50(lab: number[]): number[];
  /** RGB (0-1, clamped) to DICOM's CIELab (0-65535, whole numbers), against D50 (Ron, 2026-11-21: "lets go with the
   *  crowd"; dcmjs's own since its pull request 598, as DCMTK, dcmqi and highdicom). VERSION 2'S WRITING: version 1 wrote
   *  D65. */
  rgbToDicomLab(rgb: number[]): number[];
  /** Single-frame instances of one series -> one multiframe dataset (for the SEG builder). */
  toMultiframe(datasets: Dataset[]): Dataset;
  /** A segmentation builder over a multiframe source. */
  segmentationBuilder(multiframe: Dataset): SegmentationBuilder;
}

// dcmjs's own shape, as far as the functions above use it. Only this file knows it.
interface Dcmjs {
  data: {
    DicomMessage: { readFile(b: ArrayBuffer): { dict: DicomJson; meta: DicomJson } };
    DicomMetaDictionary: {
      naturalizeDataset(d: unknown): Dataset;
      denaturalizeDataset(d: unknown): DicomJson;
      namifyDataset(d: unknown): Dataset;
      uid(): string;
      nameMap: Record<string, { vr?: string }>;
      dictionary: Record<string, { name?: string }>;
      punctuateTag(tag: string): string;
    };
    datasetToDict(ds: Dataset): WritableFile;
    DicomDict: new (meta: DicomJson) => WritableFile;
    Colors: { dicomlab2RGB(lab: number[]): number[]; rgb2DICOMLAB(rgb: number[]): number[] };
    WriteBufferStream?: new (defaultSize: number, littleEndian?: boolean) => { view?: object };
  };
  normalizers: { Normalizer: { normalizeToDataset(datasets: Dataset[]): Dataset } };
  derivations: { Segmentation: new (datasets: Dataset[]) => SegmentationBuilder };
}

/**
 * A number as a Decimal String of at most 16 characters (PS3.5 §6.2, DS), the closest one that fits.
 *
 * WHY THIS EXISTS: dcmjs 0.41 turns every number into `String(n)` before writing, then CUTS any DS string longer than 16
 * characters -- so 3.5163338899999997e-10, an orientation component that is zero in all but rounding, was written
 * "3.51633388999999": a unit vector with a z of 3.5. Found by dciodvfy on the first BIDS import (2026-09-28, a T1 whose
 * NIfTI affine carries 1e-10 noise). dcmjs's own DS formatter does this right, but the early String() means it never
 * sees a number. Upstream: https://github.com/dcmjs-org/dcmjs/issues/531 (filed 2026-09-29).
 * STILL NEEDED with Steve Pieper's build (2026-10-28), which has the fix (#610): a top-level number and a sequence given
 * as an array now keep their exponent, but a one-item sequence given as a plain object -- the form dcmjs's own normalizer
 * builds, and so the Enhanced MR and SEG writers' -- is still cut ("3.51633388999999"; logic/dicom-io.test.ts).
 * Remove when a dcmjs we use formats DS numbers in that form too.
 */
export function dsString(x: number): string {
  if (!Number.isFinite(x)) throw new Error(`a DICOM decimal cannot hold ${x}`);
  if (Object.is(x, -0)) return "0";
  const plain = String(x);
  if (plain.length <= 16) return plain;
  for (let p = 16; p >= 1; p--) {
    const t = x.toPrecision(p).replace(/(\.\d*?)0+(e|$)/, "$1$2").replace(/\.(e|$)/, "$1");
    if (t.length <= 16) return t;
  }
  return x.toExponential(0);
}

/** Every DS number in a naturalized dataset (sequences included) as dsString, before dcmjs sees it. A new object. */
function formatDecimals(ds: Dataset, nameMap: Record<string, { vr?: string }>): Dataset {
  const out: Dataset = {};
  for (const [k, v] of Object.entries(ds)) {
    const vr = nameMap[k]?.vr;
    if (vr === "DS") {
      out[k] = typeof v === "number" ? dsString(v) : Array.isArray(v) ? v.map((x) => (typeof x === "number" ? dsString(x) : x)) : v;
    } else if (vr === "SQ" && Array.isArray(v)) {
      out[k] = v.map((item) => (item && typeof item === "object" && !ArrayBuffer.isView(item) ? formatDecimals(item as Dataset, nameMap) : item));
    } else if (vr === "SQ" && v && typeof v === "object" && !ArrayBuffer.isView(v)) {
      // A one-item sequence given as a plain object (dcmjs's normalizer builds these; critic 2026-09-28, finding 7).
      out[k] = formatDecimals(v as Dataset, nameMap);
    } else out[k] = v;
  }
  return out;
}

/**
 * PRIVATE TAGS IN THE ODD REPEATING GROUPS KEEP THEIR NUMBER. Curves (50xx), overlays (60xx) and variable pixel data (7Fxx)
 * are repeating groups, and since dcmjs 0.50 (its packed dictionary) an ODD group in those ranges -- a private one, which
 * the repeating attributes never are -- is given the standard attribute's name: GE's private creator (7FD1,0010)
 * "GEIIS", in every TCGA-UCEC CT here, comes back as RETIRED_VariablePixelData, and is written back as (7F00,0010), an
 * attribute that was never in the file; a vendor's (6001,0010) and a real overlay's (6000,0010) both become OverlayRows,
 * and one value is lost. Found 2026-10-28 on Steve Pieper's build (workspace upstream-issues-dcmjs.md, item 10). So these
 * tags are taken out before dcmjs names the dataset and put back under their number, as 0.41 kept them; a writer drops a
 * numbered key, as before, and Albula's private-attribute rule (logic/private-attributes.ts) works from the raw tags.
 * Remove when dcmjs names only the even groups.
 */
const oddRepeating = (tag: string): boolean => {
  const g = parseInt(tag.slice(0, 4), 16);
  return (g & 1) === 1 && ((g >= 0x5001 && g <= 0x50ff) || (g >= 0x6001 && g <= 0x60ff) || (g >= 0x7f01 && g <= 0x7fff));
};
const holdsOddRepeating = (dict: DicomJson): boolean =>
  Object.entries(dict).some(([tag, el]) => oddRepeating(tag) || (el.vr === "SQ" && Array.isArray(el.Value) && el.Value.some((item) => !!item && typeof item === "object" && holdsOddRepeating(item as DicomJson))));

function naturalizeKeepingOdd(D: Dcmjs["data"]["DicomMetaDictionary"], dict: DicomJson): Dataset {
  if (!holdsOddRepeating(dict)) return D.naturalizeDataset(dict);
  const split = (dj: DicomJson): { clean: DicomJson; put: (nat: Dataset) => void } => {
    const clean: DicomJson = {};
    const kept: [string, unknown][] = [];
    const inner: [string, ((nat: Dataset) => void)[]][] = [];
    for (const [tag, el] of Object.entries(dj)) {
      if (oddRepeating(tag)) { kept.push([tag, el.Value?.length === 1 ? el.Value[0] : el.Value]); continue; }
      if (el.vr === "SQ" && Array.isArray(el.Value)) {
        const parts = el.Value.map((item) => split((item ?? {}) as DicomJson));
        clean[tag] = { ...el, Value: parts.map((p) => p.clean) };
        inner.push([tag, parts.map((p) => p.put)]);
      } else clean[tag] = el;
    }
    return {
      clean,
      put: (nat) => {
        for (const [tag, v] of kept) nat[tag] = v;
        for (const [tag, puts] of inner) {
          const v = nat[D.dictionary[D.punctuateTag(tag)]?.name ?? tag];
          const items = (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []) as Dataset[];
          puts.forEach((put, i) => { if (items[i]) put(items[i]); });
        }
      },
    };
  };
  const { clean, put } = split(dict);
  const nat = D.naturalizeDataset(clean);
  put(nat);
  return nat;
}

/**
 * The same naming, in an Implicit VR file: there the VR comes from the dictionary, so a private creator in one of those odd
 * groups -- GE's (7FD1,0010) -- is read as the standard attribute's OW, not LO (a private creator is LO, PS3.5 §7.8.1;
 * DCMTK's dcm2json says LO; logic/readers/dicom-tags.corpus.test.ts found it, 2026-10-28). Put back as the LO it is.
 * Only the creators: they are text by definition. Remove with naturalizeKeepingOdd.
 */
function creatorsAsText(dict: DicomJson): DicomJson {
  for (const [tag, el] of Object.entries(dict)) {
    if (el.vr === "SQ" && Array.isArray(el.Value)) { for (const item of el.Value) if (item && typeof item === "object") creatorsAsText(item as DicomJson); continue; }
    const element = parseInt(tag.slice(4), 16);
    if (!oddRepeating(tag) || element < 0x10 || element > 0xff || el.vr === "LO") continue;
    const v = el.Value?.[0];
    if (v instanceof ArrayBuffer) dict[tag] = { vr: "LO", Value: [new TextDecoder("latin1").decode(v).replace(/[\0 ]+$/, "")] };
  }
  return dict;
}

/**
 * dcmjs's lookup of the piece of buffer a position lies in, as a binary search instead of a scan from the start.
 *
 * WHY THIS EXISTS: since dcmjs's #444 (2025-07) a stream is a list of fixed-size pieces (4 KB for a written file, 256 bytes
 * for a tag's value), and `SplitDataView.findStart` scans that list from the first piece on every read and write. Writing
 * N bytes therefore takes time growing with N squared: a whole-brain tracking of 370,000 streamlines took about 945 s to
 * write as DICOM, and 4.0 s with this lookup, the same result (the import job's dry run, 2026-10-30; WORKING-STATE).
 * Nearly all of the scanning is in the 256-byte stream holding one sequence's contents (Tag.write), so it is long
 * sequences that are slow, not large files (critic, qa/2026-10-30-dcmjs-issue.md). Measured on the build Albula ships
 * (logic/dcmjs-version.ts); dcmjs master and its 1.0-beta have the same loop.
 * The pieces' offsets are made in increasing order and touch end to end (checkSize, addBuffer), which is what a binary
 * search needs; a position it does not find goes to dcmjs's own scan, so nothing that scan found is lost.
 * Upstream: https://github.com/dcmjs-org/dcmjs/issues/629 (filed 2026-10-30); remove when a dcmjs we use searches faster.
 */
const PIECE_LOOKUP = Symbol.for("albula.dcmjs.binaryFindStart");
function fasterPieceLookup(d: Dcmjs): void {
  const W = d.data.WriteBufferStream;
  const proto = W ? Object.getPrototypeOf(new W(16, true).view ?? {}) as Record<string | symbol, unknown> : null;
  if (!proto || typeof proto.findStart !== "function" || proto[PIECE_LOOKUP]) return;
  const scan = proto.findStart as (this: unknown, start?: number) => number | undefined;
  proto.findStart = function (this: { offsets: number[]; lengths: number[]; buffers: unknown[] }, start = 0) {
    // Anything but a number from 0 up goes to dcmjs's scan, which refuses NaN as before (critic 2026-10-30, finding 5:
    // a NaN position compared false both ways and got the middle piece, so a write could succeed and change nothing).
    if (!(start >= 0)) return scan.call(this, start);
    let lo = 0, hi = this.buffers.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (start < this.offsets[mid]) hi = mid - 1;
      else if (start >= this.offsets[mid] + this.lengths[mid]) lo = mid + 1;
      else return mid;
    }
    return scan.call(this, start);
  };
  proto[PIECE_LOOKUP] = scan;   // dcmjs's own, kept for the test that compares the two
}

function wrap(d: Dcmjs): DicomIO {
  fasterPieceLookup(d);
  const { DicomMessage, DicomMetaDictionary } = d.data;
  const names = DicomMetaDictionary.nameMap ?? {};
  return {
    readFile: (bytes) => { const f = DicomMessage.readFile(bytes); creatorsAsText(f.dict); return f; },
    naturalize: (dict) => naturalizeKeepingOdd(DicomMetaDictionary, dict as DicomJson),
    denaturalize: (ds) => DicomMetaDictionary.denaturalizeDataset(formatDecimals(ds, names)),
    namify: (dict) => DicomMetaDictionary.namifyDataset(dict),
    newUid: () => DicomMetaDictionary.uid(),
    toFile: (ds) => d.data.datasetToDict(formatDecimals(ds, names)),
    fileWithMeta: (meta) => new d.data.DicomDict(meta),
    dicomLabToRgb: (lab) => labToRgbV1(lab),   // Albula's own, versioned (dicom-lab.ts), not dcmjs's (D50 since #598)
    dicomLabToRgbD50: (lab) => d.data.Colors.dicomlab2RGB(lab),   // D50: dcmjs's own
    // D50: dcmjs's own; clamped first and rounded after, as version 1's writer did (the critic of part 0, finding 6).
    rgbToDicomLab: (rgb) => d.data.Colors.rgb2DICOMLAB(rgb.map((v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0))))
      .map((v) => Math.min(65535, Math.max(0, Math.round(v)))),
    toMultiframe: (datasets) => d.normalizers.Normalizer.normalizeToDataset(datasets),
    segmentationBuilder: (multiframe) => new d.derivations.Segmentation([multiframe]),
  };
}


let io: DicomIO | undefined;
/** The DicomIO over the vendored dcmjs, made once. */
export function dicomIO(): DicomIO {
  io ??= wrap(dcmjs as unknown as Dcmjs);
  return io;
}
