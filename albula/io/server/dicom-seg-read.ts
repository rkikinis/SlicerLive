// A DICOM SEGMENTATION READ ONTO A SCAN'S GRID, in the Format repository (Albula version 2, 2026-11-23; SCORES-PLAN.md piece
// 4b; the sweep's group 3, SELF-CONTAINED.md). VERSION 2'S COPY of this checkout's logic/readers/dicom-seg.ts at 8b4c426
// (version 1's reader with version 2's `layered` option, step 5 piece 8b). Changed, and only here:
//   1. Its helpers from the Format repository: the DICOM module (dicom-io.ts, made once, not awaited), the text reading
//      (dicom-text.ts, copied), Albula's private block (albula-private.ts); a 4x4 inverse written here, in double precision
//      (version 1's was single precision), refusing a grid that cannot be inverted (version 1 used the identity silently).
//   2. The white point each file was written with (Ron, 2026-11-23, "Check each file", after the 4b-1 critic): version 2's
//      mark says D50, version 1's D65; any other file, the one under which its colors lie nearer whole 8-bit values
//      (writtenWhitePoint, at the end of this file); D50 when it has none.
//   3. Version 2's facts given back: each segment's network name (`networkNames`), so a saved AI result keeps the network's
//      own names (the piece 4 plan's critic, finding 2).
//   4. Version 2's type check: two types written out (SegDataset's SOPInstanceUID; the algorithm type); nothing that runs
//      changed.
//   5. ON THE SCAN'S VOXELS, OR REFUSED IN WORDS (2026-12-13; SEGMENTATION-OWN-GRID-PLAN.md piece 2, its critic's finding 1):
//      version 1 put every pixel on the nearest voxel of the scan, so a file on a grid of its own folded (finer) or came
//      back with holes (coarser) without a true word; it is now refused before anything is placed (offScanVoxels, at the
//      end of this file), with the .seg.nrrd opening's tolerances. A flipped or transposed file on the same voxels is read.
//   6. ON A GANTRY-TILTED OR UNEVENLY SPACED SCAN (2026-12-13, the critic of the comma and the SEG reader, finding 1): the
//      grid may say where the scan's files put its slices (`slices`, onScanSlices), and each frame is placed on the slice
//      its image is, as the writer wrote it; the refusal's words say what is wrong (shifted sideways slice by slice, spaced
//      unevenly, shifted by part of a voxel). Finding 5: two frames one slice apart show the slices are the scan's whatever
//      the file states; an orientation and pixel size given per frame only are read (version 1 took such a file as axial).
// Its header follows.
//
// DICOM SEG -> a labelmap on the REFERENCE volume's grid.
//
// A SEG is a multi-frame object whose frames are 1-bit masks, each carrying its own
// ImagePositionPatient and a ReferencedSegmentNumber. Frames are NOT in any particular order, are
// not one-per-slice, and there is no promise they cover the whole volume: a 68-segment SEG over a
// 993-slice series holds only the frames that actually contain something. So decoding means placing
// every frame into the reference grid by position rather than by index.
//
// The decode itself is ported from render/vendor/idc_tools/idc-worker.js, which does exactly this
// for IDC downloads. That copy is welded to IDC's fetching; this one takes bytes and a geometry, so
// the same logic serves a SEG that came from a local database, a file, or anywhere else.
//
// Segment numbers are written as VALUES into the labelmap, so overlapping segments do not survive:
// the last frame written wins. That matches the vendored behavior and the usual labelmap model. A
// SEG whose segments genuinely overlap (the nnInteractive kind can) loses the overlaps -- and SAYS
// SO: `overlapVoxels` counts every voxel a later frame took from an earlier segment, and the loader
// puts the count in the load message. Measured by the critic (2026-09-17, finding 3) on a Slicer
// nnInteractive SEG: 185,933 voxels, 0.65% of the set, were being dropped without a word.
import { utf8InsideSequence } from "./dicom-text.ts";
import { dicomIO } from "./dicom-io.ts";
import { albulaFacts, writtenByAlbula } from "./albula-private.ts";

/** A 4x4 matrix, row by row, inverted (Gauss-Jordan with partial pivoting). VERSION 2: in place of version 1's
 *  invertRowMajor (logic/transforms.ts over render/mat4.ts), which the Format repository does not reach. */
function invertRowMajor(m: number[]): number[] {
  const a = [0, 1, 2, 3].map((r) => [...m.slice(r * 4, r * 4 + 4), ...[0, 1, 2, 3].map((c) => (c === r ? 1 : 0))]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) throw new Error("the scan's grid cannot be inverted");
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c];
    for (let k = 0; k < 8; k++) a[c][k] /= d;
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = a[r][c];
      if (f) for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.flatMap((row) => row.slice(4));
}

/** Geometry of the volume a SEG is being placed onto. */
export interface SegReference {
  /** Sample counts of the volume the SEG is being placed onto, [nx, ny, nz]. */
  dims: [number, number, number];
  /** row-major 4x4, IJK -> RAS */
  ijkToRAS: number[];
  /** ImageOrientationPatient / PixelSpacing fallbacks, used only if the SEG omits its own. */
  iop?: number[];
  /** PixelSpacing fallback. @see iop */
  ps?: number[];
  /** THE SCAN'S SLICES WHERE ITS FILES PUT THEM: each slice's first pixel (its Image Position, in the patient's
   *  coordinates, LPS, as the files state it), slice for slice in the grid's order. Given by whoever knows the scan's files
   *  (the Databases module, from the working copy's header file) when the grid straightened them: a gantry tilt, slices
   *  unevenly spaced. The grid then holds each file's image as its slice k, and a frame written at that image's own
   *  position (as Albula's writer and every other writes it) is placed on slice k, at its place within the image. */
  slices?: number[][];
}

/** A SEG placed onto the reference grid, with what each label means. */
/** A coded entry as DICOM writes it: (0008,0100) value, (0008,0102) scheme, (0008,0104) meaning. */
interface CodeItem { CodeValue?: string | number; CodingSchemeDesignator?: string; CodeMeaning?: string }
export interface Code { scheme: string; value: string; meaning?: string }
export interface SegmentCodes { category?: Code; type?: Code; modifier?: Code }
const one = <T,>(v: T | T[] | undefined): T | undefined => Array.isArray(v) ? v[0] : v;
const code = (c: CodeItem | undefined): Code | undefined =>
  c && c.CodeValue !== undefined && c.CodingSchemeDesignator ? { scheme: String(c.CodingSchemeDesignator), value: String(c.CodeValue), ...(c.CodeMeaning ? { meaning: String(c.CodeMeaning) } : {}) } : undefined;
function readSegmentCodes(s: NonNullable<SegDataset["SegmentSequence"]>[number]): SegmentCodes | undefined {
  const category = code(one(s.SegmentedPropertyCategoryCodeSequence));
  const typeItem = one(s.SegmentedPropertyTypeCodeSequence);
  const type = code(typeItem);
  const modifier = code(one(typeItem?.SegmentedPropertyTypeModifierCodeSequence));
  if (!category && !type) return undefined;
  return { ...(category ? { category } : {}), ...(type ? { type } : {}), ...(modifier ? { modifier } : {}) };
}

export interface DecodedSeg {
  /** SegmentNumber per voxel on the reference grid; 0 = no segment. */
  lab: Uint8Array;
  /** VERSION 2: each segment's own name from the network that made it, by segment number, when version 2 wrote the file. */
  networkNames?: Record<number, string>;
  /** With `layered`, when segments overlap: every label map, `lab` first; each voxel of each segment in one of them. */
  layers?: Uint8Array[];
  /** [segmentNumber, r, g, b], r/g/b in 0..1 */
  colors: [number, number, number, number][];
  /** Segment number -> its `SegmentLabel`, or a generated name when the SEG omits one. */
  names: Record<number, string>;
  /**
   * WHAT THE FILE SAID a segment is, in codes: the category, the type and the type's modifier
   * (laterality), each `{scheme, value, meaning}`. Read since 2026-09-20 and carried to the
   * segment as `fileCodes`, never used as authority: which concept a model's label maps to is the
   * mapping place's answer (logic/segment-naming.ts, Mike Halle 2026-09-19: "the DICOM SEG process
   * in IDC cheats … an air of legitimacy that isn't the DICOM file's authority to say"). Kept so a
   * re-save of a file the catalog does not know writes the codes it arrived with, not a guess.
   */
  fileCodes: Record<number, SegmentCodes>;
  /** The series this SEG says it was drawn on, when it names one. */
  referencedSeriesUID?: string;
  /** The object's own SOP class (binary …66.4 or label map …66.7), for anything that references it. */
  sopClassUID?: string;
  /** The object's own instance UID: what surfaces made from it name as their source (critic 2026-10-21, finding 2). */
  sopInstanceUID?: string;
  /**
   * The instances it names within that series. A series can hold several volumes -- the five
   * phases of a gated CTA -- and only these say WHICH one the SEG was drawn on.
   */
  referencedSOPInstanceUIDs?: string[];
  /** The source frames the SEG names per frame (Derivation Image › Source Image, with ReferencedFrameNumber), when its
   *  source is a multi-frame file: which volume of that file it was drawn on (logic/instance-key.ts). */
  referencedFrames?: { uid: string; frame: number }[];
  /** Segments present in SegmentSequence but with no frames placed. */
  emptySegments: number[];
  /** Voxels claimed by two segments, where the later frame won. 0 for a SEG with no overlap. */
  overlapVoxels: number;
  /** The file's slices that lie outside the reference volume and were not placed: slice positions, each counted once
   *  whatever number of segments' frames it holds, judged by where the frame SITS (all of it past the scan's first or last
   *  slice; the critic of the afternoon fixes, finding 2: not its middle), never by what it holds
   *  (the critic of 2026-12-13, morning fixes, finding 4: the general path counted every empty frame of an oblique or
   *  flipped file as outside, "55 of its slices lie outside its scan" for a file whose 3036 frames all lay inside). 0 is
   *  the normal case. */
  framesOutside: number;
  /**
   * `SegmentAlgorithmName` (0062,0009) -- which network produced this, when the SEG says.
   *
   * The standard's own place for it, and the fact the round trip most needs: it is what lets a
   * reloaded result be named, colored and presented the way its family expects, instead of arriving
   * as an anonymous set of labels. Read from the first segment that carries one, since a SEG this
   * application writes gives every segment the same value.
   */
  algorithmName?: string;
  /** `SegmentAlgorithmType` of the first segment, so a re-save writes the type the file had (second critic, finding 8). */
  algorithmType?: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL";
  /** "SlicerAlbula" when Albula wrote the file (its SoftwareVersions or its private block, logic/albula-private.ts):
   *  only such a file's colors follow Albula's scheme on load (logic/scheme-colors.ts followAlbulaColors). */
  writtenBy?: "SlicerAlbula";
  /**
   * How the SEG's own geometry was arrived at.
   *
   * A SEG does not really declare a frame: it is placed onto the reference volume's grid, so its
   * geometry is only ever as good as the reference's. What it *can* contribute is its own
   * `PlaneOrientationSequence` and `PixelMeasuresSequence` — and when those are missing this reader
   * falls back first to the reference's, then to an identity orientation and unit spacing. That last
   * fallback is a guess that can misplace every frame, so it is reported rather than taken silently.
   */
  geometry: SegGeometry;
}

/** Where the time went inside one decode, so the browser's cost can be attributed rather than guessed. */
export interface DecodePhases {
  /** Fetching the dcmjs script. Zero after the first call. */
  loadDcmjsMs: number;
  readFileMs: number;
  naturalizeMs: number;
  /** Placing the frames — the loop the 4-byte skip made 4.5x faster. */
  placeMs: number;
  /** Whether the SEG shares the reference grid, so the fast placement path ran at all. */
  fastPath: boolean;
}

/** What the SEG stated about its own frames, and what had to be substituted. */
export interface SegGeometry {
  /** `acquired` when the SEG stated its orientation; `assumed` when an identity had to be used. */
  orientation: "acquired" | "inherited" | "assumed";
  /** Same, for pixel spacing. */
  spacing: "acquired" | "inherited" | "assumed";
  /** True when the fast path applied: the SEG sits on the reference grid, unflipped, one frame per slice. */
  onReferenceGrid: boolean;
}

// The SEG's own shape, as far as this reader uses it; the library is reached through logic/dicom-io.ts.
interface Fg {
  SegmentIdentificationSequence?: { ReferencedSegmentNumber?: number }[];
  PlanePositionSequence?: { ImagePositionPatient?: number[] }[];
  PlaneOrientationSequence?: { ImageOrientationPatient?: number[] }[];
  PixelMeasuresSequence?: { PixelSpacing?: number[]; SpacingBetweenSlices?: number | string }[];
}
interface SegDataset {
  SOPClassUID?: string;
  SOPInstanceUID?: string;
  Modality?: string;
  PixelData?: ArrayBuffer[];
  SegmentationType?: string;
  BitsAllocated?: number;
  PixelPaddingValue?: number;
  SpecificCharacterSet?: string;
  SoftwareVersions?: string | string[];
  Rows?: number;
  Columns?: number;
  SegmentSequence?: {
    SegmentNumber?: number;
    SegmentLabel?: string;
    RecommendedDisplayCIELabValue?: number[];
    SegmentAlgorithmName?: string;
    SegmentAlgorithmType?: string;
    SegmentedPropertyCategoryCodeSequence?: CodeItem | CodeItem[];
    SegmentedPropertyTypeCodeSequence?: (CodeItem & { SegmentedPropertyTypeModifierCodeSequence?: CodeItem | CodeItem[] }) | (CodeItem & { SegmentedPropertyTypeModifierCodeSequence?: CodeItem | CodeItem[] })[];
  }[];
  SharedFunctionalGroupsSequence?: {
    PlaneOrientationSequence?: { ImageOrientationPatient?: number[] }[];
    PixelMeasuresSequence?: { PixelSpacing?: number[]; SpacingBetweenSlices?: number | string }[];
  }[];
  PerFrameFunctionalGroupsSequence?: Fg[];
  ReferencedSeriesSequence?: { SeriesInstanceUID?: string; ReferencedInstanceSequence?: { ReferencedSOPInstanceUID?: string }[] }[];
}

const lps2ras = (p: number[]): number[] => [-p[0], -p[1], p[2]];
const sub = (a: number[], b: number[]): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The Surface Segmentation SOP class: a SEG by modality, and not a labelmap by any measure. */
const SURFACE_SEGMENTATION = "1.2.840.10008.5.1.4.1.1.66.5";

/**
 * Does this look like a DICOM SEG -- a segmentation carried as PIXELS?
 *
 * THE MODALITY IS NOT ENOUGH, and the standard is why: a Surface Segmentation (66.5) also has
 * `Modality: "SEG"`, correctly, because it is a segmentation. It just has no pixel data, being
 * triangles. So one of the surface objects this application writes passed this test and then failed
 * inside `placeSeg` with "the SEG has no pixel data" -- a true statement about a file that was never
 * a labelmap and was never going to be one. Ron, loading stored surfaces from the browser:
 * "2 loaded; 1 failed ... the SEG has no pixel data."
 */
export function isSegDataset(ds: { SOPClassUID?: string; Modality?: string }): boolean {
  if (ds.SOPClassUID === SURFACE_SEGMENTATION) return false;
  return ds.SOPClassUID === "1.2.840.10008.5.1.4.1.1.66.4" || ds.SOPClassUID === "1.2.840.10008.5.1.4.1.1.66.7" || ds.Modality === "SEG";
}

/**
 * Place a DICOM SEG onto the reference volume's grid.
 *
 * Pure: the same bytes and the same reference always give the same labelmap, which is what makes
 * `decodeSegmentationCached` in `seg-cache.ts` safe rather than merely fast.
 *
 * @throws if the instance is not a SEG, has no pixel data, or has no per-frame functional groups; `NotOnScanVoxels`, with
 *   the reason in words, if its pixels do not lie on the reference's voxels (piece 2 of SEGMENTATION-OWN-GRID-PLAN.md).
 */
export async function decodeSegmentation(
  bytes: ArrayBuffer,
  ref: SegReference,
  onPhases?: (p: DecodePhases) => void,
  // `layered`: a voxel a binary SEG's segment claims while another segment holds it goes into the next label map instead of
  // replacing it, so no segment loses a voxel (`layers`: the first label map, then the others). In one pass, the decode's
  // own cost. The helper thread read-dicom-seg-worker.ts passes it (and version 1's copy of this reader, which the scene
  // file's database/server/seg-worker.ts runs, has its own); every other caller is unchanged.
  opts: { layered?: boolean } = {},
): Promise<DecodedSeg> {
  // Phase timings, because the browser spends 3.6 s here on a file that takes ~1.1 s in Deno and
  // guessing which phase owns the difference has been wrong before. Measured under Deno on the real
  // 347 MB SEG: readFile 416 ms, naturalize 97 ms, placement 130 ms.
  const t0 = performance.now();
  const dcm = dicomIO();
  const tLoad = performance.now();
  const dict = dcm.readFile(bytes);
  const tRead = performance.now();
  const ds = dcm.naturalize(dict.dict) as SegDataset;
  const tNat = performance.now();

  if (!isSegDataset(ds)) {
    // A Surface Segmentation object shares the SEG modality; one whose series lost its link to its
    // segmentation reaches the labelmap decoder through the ordinary SEG path and used to be
    // answered with a message that sent the reader the wrong way (critic, 2026-09-17, finding 11).
    if (String(ds.SOPClassUID ?? "") === "1.2.840.10008.5.1.4.1.1.66.5") {
      throw new Error("this series holds 3D surfaces, not a segmentation, and it is not linked to the segmentation it was extracted from — load that segmentation and its surfaces come with it");
    }
    throw new Error("that instance is not a DICOM SEG");
  }

  const raw = (dict.dict["7FE00010"]?.Value?.[0] ?? ds.PixelData?.[0]) as ArrayBuffer | undefined;
  const bits = new Uint8Array(raw ?? new ArrayBuffer(0));
  if (!bits.length) throw new Error("the SEG has no pixel data");

  const [nx, ny, nz] = ref.dims;
  // THE FRAME'S OWN SIZE, taken from the SEG rather than assumed from the reference volume.
  //
  // Ron, on a FastSurfer brain SEG: "I tried the brainsurfer data set and got bad results" -- the
  // segments came back as thin diagonal streaks in axial and colored horizontal bands in coronal
  // and sagittal. That is the signature of a frame decomposed with the wrong width: `row = pp / nx`
  // shifts every row by the difference, so a frame shears and lands across slices.
  //
  // Rows and Columns are properties of the SEG, and nothing requires them to equal the reference
  // volume's in-plane dims. This decoder took `(nx * ny) >> 3` as the frame size, which is right for
  // a SEG we wrote on that very volume and silently wrong for any other -- there was no check and no
  // complaint, only a picture that looked like noise.
  //
  // Two further assumptions went with it. `>> 3` truncates, and DICOM packs single-bit frames
  // CONTINUOUSLY with no per-frame padding, so a frame whose pixel count is not a multiple of 8
  // starts mid-byte and `f * frameBytes` drifts. And the fastest path below rests on the identity
  // `row * nx + col === pp`, which holds only while the frame is exactly nx wide.
  const segW = Number(ds.Columns) || nx;
  const segH = Number(ds.Rows) || ny;
  const frameBits = segW * segH;
  const frameBytes = frameBits >> 3;
  /** The frame grid matches the reference grid in plane -- what the byte-wise fast paths need. */
  const sameGrid = segW === nx && segH === ny;
  /** Every frame starts on a byte boundary, so a frame can be addressed by byte at all. */
  const byteAligned = (frameBits & 7) === 0;
  // A 32-bit view of the same bytes, for the 4-at-a-time zero skip below. Truncated to whole words;
  // the ragged tail of the last frame is handled a byte at a time.
  const words = new Uint32Array(bits.buffer, bits.byteOffset, bits.byteLength >> 2);
  const lab = new Uint8Array(nx * ny * nz);
  const inv = invertRowMajor(ref.ijkToRAS);
  const toIJK = (lps: number[]): number[] => {
    const r = lps2ras(lps);
    return [
      inv[0] * r[0] + inv[1] * r[1] + inv[2] * r[2] + inv[3],
      inv[4] * r[0] + inv[5] * r[1] + inv[6] * r[2] + inv[7],
      inv[8] * r[0] + inv[9] * r[1] + inv[10] * r[2] + inv[11],
    ];
  };

  const shared = ds.SharedFunctionalGroupsSequence?.[0] ?? {};
  // THE ORIENTATION AND PIXEL SIZE GIVEN FOR EACH FRAME, where the file does not share them (DICOM allows either; the critic
  // of 2026-12-13, finding 5: such a file was read as axial): the first frame's. Every frame of a SEG shares one orientation
  // (this reader places them so).
  const frame0 = ds.PerFrameFunctionalGroupsSequence?.[0];
  const ownIop = shared.PlaneOrientationSequence?.[0]?.ImageOrientationPatient ?? frame0?.PlaneOrientationSequence?.[0]?.ImageOrientationPatient;
  const ownPs = shared.PixelMeasuresSequence?.[0]?.PixelSpacing ?? frame0?.PixelMeasuresSequence?.[0]?.PixelSpacing;
  const ownBetween = shared.PixelMeasuresSequence?.[0]?.SpacingBetweenSlices ?? frame0?.PixelMeasuresSequence?.[0]?.SpacingBetweenSlices;
  const geometry: SegGeometry = {
    orientation: ownIop ? "acquired" : ref.iop ? "inherited" : "assumed",
    spacing: ownPs ? "acquired" : ref.ps ? "inherited" : "assumed",
    onReferenceGrid: false,     // set below, once the fast-path check has run
  };
  const sIop = (ownIop ?? ref.iop ?? [1, 0, 0, 0, 1, 0]).map(Number);
  const sPs = (ownPs ?? ref.ps ?? [1, 1]).map(Number);
  const colW = sIop.slice(0, 3).map((v: number) => v * sPs[1]);
  const rowW = sIop.slice(3, 6).map((v: number) => v * sPs[0]);

  // THE WHITE POINT THE FILE WAS WRITTEN WITH (Ron, 2026-11-23, about 12:30: "Check each file", after the 4b-1 critic found
  // every other program's file in the databases, and version 1's earliest, written with the D65 arithmetic): version 2's
  // mark says D50; version 1's mark, D65; any other file, the one of the two under which its colors come back whole.
  const facts = albulaFacts(dict.dict as Record<string, { Value?: unknown[] }>);
  const labs = ((ds.SegmentSequence ?? []) as { RecommendedDisplayCIELabValue?: number[] }[]).map((s) => s.RecommendedDisplayCIELabValue).filter((l): l is number[] => Array.isArray(l) && l.length === 3);
  const d65 = facts ? false
    : writtenByAlbula(ds.SoftwareVersions, dict.dict as Record<string, { Value?: unknown[] }>) ? true
    : writtenWhitePoint(labs, dcm.dicomLabToRgb, dcm.dicomLabToRgbD50) === "D65";
  const colors: [number, number, number, number][] = [];
  const names: Record<number, string> = {};
  const fileCodes: Record<number, SegmentCodes> = {};
  let algorithmName: string | undefined;
  let algorithmType: "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL" | undefined;
  for (const s of (ds.SegmentSequence ?? [])) {
    // The label map's background is a segment of its own (Sup. 243), numbered by Pixel Padding
    // Value -- 0 here; it is not a structure. FIRST, before the algorithm's name is taken from
    // "the first segment": our own writer stamps the background segment "SlicerAlbula", and every
    // label map this application saved came back with that as its model -- the network that made
    // it forgotten, its definitions and its family unfound (2026-09-20).
    if (Number(s.SegmentNumber) === (ds.PixelPaddingValue !== undefined ? Number(ds.PixelPaddingValue) : 0) && String(ds.SegmentationType ?? "").toUpperCase() === "LABELMAP") continue;
    if (!algorithmName && s.SegmentAlgorithmName) algorithmName = String(s.SegmentAlgorithmName);
    if (!algorithmType && ["AUTOMATIC", "SEMIAUTOMATIC", "MANUAL"].includes(String(s.SegmentAlgorithmType))) algorithmType = String(s.SegmentAlgorithmType) as "AUTOMATIC" | "SEMIAUTOMATIC" | "MANUAL";
    // The white point found above (`d65`).
    const rgb = s.RecommendedDisplayCIELabValue
      ? (d65 ? dcm.dicomLabToRgb(s.RecommendedDisplayCIELabValue) : dcm.dicomLabToRgbD50(s.RecommendedDisplayCIELabValue))
      : [1, 1, 1];
    colors.push([Number(s.SegmentNumber), rgb[0], rgb[1], rgb[2]]);
    names[Number(s.SegmentNumber)] = s.SegmentLabel ? utf8InsideSequence(String(s.SegmentLabel), ds.SpecificCharacterSet) : `Segment ${s.SegmentNumber}`;
    const codes = readSegmentCodes(s);
    if (codes) fileCodes[Number(s.SegmentNumber)] = codes;
  }

  const perFrame = ds.PerFrameFunctionalGroupsSequence ?? [];
  if (!perFrame.length) throw new Error("the SEG has no per-frame functional groups");

  // Frame axes in IJK, derived once from the first frame: every frame shares the orientation, so
  // only the origin changes per frame.
  const ref0 = (perFrame[0]?.PlanePositionSequence?.[0]?.ImagePositionPatient ?? [0, 0, 0]).map(Number);
  const o0 = toIJK(ref0);
  const diCol = sub(toIJK([ref0[0] + colW[0], ref0[1] + colW[1], ref0[2] + colW[2]]), o0);
  const diRow = sub(toIJK([ref0[0] + rowW[0], ref0[1] + rowW[1], ref0[2] + rowW[2]]), o0);

  // Is the SEG on the reference grid, one frame per slice, unflipped? Then the per-voxel matrix
  // multiply is just an offset. Checked rather than assumed -- a row-flipped SEG (the trap the
  // colorize example documents) must still take the general path.
  const near = (v: number, t: number) => Math.abs(v - t) < 1e-6;
  const onGrid = near(diCol[0], 1) && near(diCol[1], 0) && near(diCol[2], 0) &&
    near(diRow[0], 0) && near(diRow[1], 1) && near(diRow[2], 0);
  // The byte-wise paths need the frame to be the reference's own width AND byte-aligned, not merely
  // unrotated. Without those two the general path below is the only correct one.
  const axisAligned = onGrid && sameGrid && byteAligned;
  geometry.onReferenceGrid = onGrid;
  // Each frame's first pixel in the scan's voxels, on the slice of the scan its files put there (`ref.slices`).
  const frameAt = onScanSlices(ref.slices, toIJK, nz, diCol, diRow);

  // ON THE SCAN'S VOXELS, OR REFUSED IN WORDS (SEGMENTATION-OWN-GRID-PLAN.md piece 2; its critic, qa/2026-12-13-own-grid-plan-
  // critic.md, finding 1). Every pixel below is put on the nearest voxel of the scan, so a file on a grid of its own was
  // read without a word: a finer one folded several of its slices into one (under the untrue note that its slices
  // overlap), a coarser one came back with holes. Such a file is refused before anything is placed; flipped, or with its
  // rows and columns swapped, it still lies on the scan's voxels and is read.
  const off = offScanVoxels(diCol, diRow, segW, segH, perFrame.map((fg) => fg.PlanePositionSequence?.[0]?.ImagePositionPatient?.map(Number)).filter((p): p is number[] => !!p && p.length === 3).map(frameAt), ref.ijkToRAS, sPs,
    ownBetween !== undefined ? Number(ownBetween) : undefined);
  if (off) throw new NotOnScanVoxels(off);

  const placed = new Set<number>();
  let overlaps = 0;
  /** Where each of the file's slices outside sits (its place along the frames' normal, in the scan's voxels: its k for
   *  frames in the scan's slice planes), once each: a binary file has a frame per segment and slice. */
  const outside = new Set<number>();
  // WHERE A FRAME LIES, FOR "OUTSIDE", ONE RULE FOR EVERY PATH (the critic of the afternoon fixes, 2026-12-13, finding 2). A
  // frame in the scan's slice planes sits on one slice, outside when that slice is. A frame whose rows or columns run along
  // the scan's slice axis (axial frames read onto a sagittal stack of the same voxels, say) crosses many slices: it is
  // outside only when every voxel of it lies past the scan's first or last slice. Judging it by its middle dropped its
  // voxels inside when the middle lay past the scan (reader 3), against "leave the data". Rounding keeps the order of the
  // values, so a frame said to lie outside has no voxel inside, and nothing inside is skipped.
  const across = [Math.abs(diCol[1] * diRow[2] - diCol[2] * diRow[1]), Math.abs(diCol[2] * diRow[0] - diCol[0] * diRow[2]), Math.abs(diCol[0] * diRow[1] - diCol[1] * diRow[0])];
  const kSpan = [0, segW - 1].flatMap((c) => [0, segH - 1].map((r) => c * diCol[2] + r * diRow[2]));
  const kLo = Math.min(...kSpan), kHi = Math.max(...kSpan);
  /** The frame's slice in the file (its place along the frames' normal, rounded) when all of it lies past the scan; else nothing. */
  const outsideAt = (o: number[]): number | undefined =>
    Math.round(o[2] + kHi) < 0 || Math.round(o[2] + kLo) >= nz ? Math.round(o[0] * across[0] + o[1] * across[1] + o[2] * across[2]) : undefined;
  // `layered` (above): the label maps after the first, made when a voxel is claimed a second time.
  const extra: Uint8Array[] = [];
  const putLayered = (p: number, seg: number) => {
    if (lab[p] === 0 || lab[p] === seg) { lab[p] = seg; return; }
    overlaps++;
    for (const l of extra) if (l[p] === 0 || l[p] === seg) { l[p] = seg; return; }
    const l = new Uint8Array(lab.length);
    l[p] = seg;
    extra.push(l);
  };

  // THE LABEL MAP FORM (Supplement 243; SOP class 1.2.840.10008.5.1.4.1.1.66.7, or Segmentation
  // Type LABELMAP): one 8- or 16-bit frame per slice whose pixel value IS the segment number, no
  // Segment Identification per frame, background as a segment of its own named by Pixel Padding
  // Value. Written by this application since 2026-09-18, by highdicom, dcmqi 1.5.4, Slicer 5.13.
  // Read before 2026-09-18 this would have been unpacked as bit planes: a wrong picture, no error.
  const isLabelMap = String(ds.SegmentationType ?? "").toUpperCase() === "LABELMAP" || String(ds.SOPClassUID ?? "") === "1.2.840.10008.5.1.4.1.1.66.7";
  if (isLabelMap) {
    const bitsAllocated = Number(ds.BitsAllocated ?? 8);
    if (bitsAllocated !== 8 && bitsAllocated !== 16) throw new Error(`a label map segmentation with ${bitsAllocated} bits per pixel; 8 or 16 expected`);
    const padding = ds.PixelPaddingValue !== undefined ? Number(ds.PixelPaddingValue) : 0;
    const perPixel = bitsAllocated >> 3, frameLen = segW * segH;
    const values = bitsAllocated === 8 ? bits : new Uint16Array(bits.buffer, bits.byteOffset, Math.floor(bits.byteLength / 2));
    for (let f = 0; f < perFrame.length; f++) {
      const fg = perFrame[f];
      const ippLps = fg.PlanePositionSequence?.[0]?.ImagePositionPatient?.map(Number);
      if (!ippLps) continue;
      const o = frameAt(ippLps), base = f * frameLen;
      if (base + frameLen > values.length) throw new Error(`the label map's pixel data ends before frame ${f + 1} of ${perFrame.length}`);
      const k0 = Math.round(o[2]);
      // A frame is "outside" by where it SITS, not by what it holds: an empty slice of a label map
      // is a frame like any other (critic, 2026-09-18, finding 3 -- 213 of 533 were miscounted). Off the grid too, by the
      // rule above (finding 2 of the afternoon fixes: such a frame was skipped voxel by voxel and never counted).
      const out = outsideAt(o);
      if (out !== undefined) { outside.add(out); continue; }
      // THE FAST PATH: 8-bit, on the reference grid, the frame the reference's own size, the
      // background 0 -- the frame IS the slice, copied in one typed-array call. The per-voxel loop
      // below took 8.9 s on Ron's whole-body result (2026-09-18 21:13), slower than unpacking the
      // bit planes it replaced; this is the inflate and a memcpy.
      if (bitsAllocated === 8 && onGrid && sameGrid && padding === 0 && Math.round(o[0]) === 0 && Math.round(o[1]) === 0) {
        const slice = k0 * nx * ny;
        const frame = (values as Uint8Array).subarray(base, base + frameLen);
        // Overlap within the label map's own frames is impossible; another frame on the same slice
        // (a malformed file) would overwrite -- counted by comparing what is already there.
        let already = false;
        for (let q = 0; q < frameLen; q += 4096) if (lab[slice + q]) { already = true; break; }
        if (already) { for (let q = 0; q < frameLen; q++) { const v = frame[q]; if (!v) continue; if (lab[slice + q] && lab[slice + q] !== v) overlaps++; lab[slice + q] = v; placed.add(v); } }
        else {
          lab.set(frame, slice);
          // Which segments this frame placed: a byte histogram is cheaper than a Set per voxel.
          const seen = new Uint8Array(256);
          for (let q = 0; q < frameLen; q++) seen[frame[q]] = 1;
          for (let v = 1; v < 256; v++) if (seen[v]) placed.add(v);
        }
        continue;
      }
      for (let pp = 0; pp < frameLen; pp++) {
        let v = values[base + pp];
        if (v === padding || v === 0) continue;
        if (v > 255) throw new Error(`this label map numbers a segment ${v}; this reader holds at most 255 structures per segmentation`);
        let i: number, j: number, k: number;
        if (onGrid) { const row = (pp / segW) | 0, col = pp - row * segW; i = Math.round(o[0]) + col; j = Math.round(o[1]) + row; k = k0; }
        else {
          const row = (pp / segW) | 0, col = pp - row * segW;
          i = Math.round(o[0] + col * diCol[0] + row * diRow[0]); j = Math.round(o[1] + col * diCol[1] + row * diRow[1]); k = Math.round(o[2] + col * diCol[2] + row * diRow[2]);
        }
        if (i >= 0 && i < nx && j >= 0 && j < ny && k >= 0 && k < nz) {
          const p = k * nx * ny + j * nx + i;
          if (lab[p] && lab[p] !== v) overlaps++;
          lab[p] = v; placed.add(v);
        }
      }
    }
    void perPixel;
  }
  for (let f = 0; isLabelMap ? false : f < perFrame.length; f++) {
    const fg = perFrame[f];
    const segNum = fg.SegmentIdentificationSequence?.[0]?.ReferencedSegmentNumber;
    const ippLps = fg.PlanePositionSequence?.[0]?.ImagePositionPatient?.map(Number);
    if (!segNum || !ippLps) continue;
    const seg = Number(segNum);
    // THE LABELMAP IS A BYTE. The standard only asks segment numbers to be unique; 300 stored in a
    // Uint8Array is 44, under no segment or under another one (second critic, 2026-09-17,
    // finding 15). Refused with the number, rather than aliased in silence.
    if (seg > 255) throw new Error(`this SEG numbers a segment ${seg}; this reader holds at most 255 structures per segmentation`);
    const o = frameAt(ippLps), fb = f * frameBytes, fbBits = f * frameBits;

    if (axisAligned) {
      // FAST PATH. The SEG shares the reference grid, so a frame maps straight onto one k slice and
      // the per-voxel matrix work disappears. Zero BYTES are skipped eight voxels at a time, which
      // matters because a segmentation is mostly empty: testing every voxel of every frame is
      // 452 x 332 x 17,957 = 2.7 billion bit tests, and that alone cost 19.3s on a real series.
      const k = Math.round(o[2]);
      // A frame off the reference volume is not "placed": counted, so the load message can say the
      // file has more than the volume shows (second critic, finding 16).
      if (k < 0 || k >= nz) { outside.add(k); continue; }
      placed.add(seg);
      const i0 = Math.round(o[0]), j0 = Math.round(o[1]);
      const slice = k * nx * ny;

      if (i0 === 0 && j0 === 0) {
        // FASTEST PATH, and the one that actually runs: the frame starts at the slice origin.
        //
        // Two identities do the work. First, a frame is nx wide and so is a slice, so pixel `pp` of
        // the frame sits at row*nx + col within the slice -- and row*nx + col IS pp. The destination
        // is therefore `slice + pp`, with no division, no multiply and no bounds test (pp < nx*ny by
        // construction, since frameBytes truncates to (nx*ny)>>3).
        //
        // Second, a real segmentation is far emptier than it looks: measured at 1.31% non-zero bytes
        // on a 67-segment SEG over 993 slices. At that density the cost is not setting voxels, it is
        // *scanning past* the ones that are zero -- so read four bytes at a time and skip four at
        // once. Measured on that file, all three forms producing an identical labelmap:
        // 582 ms as written before, 375 ms with the identity alone, 130 ms with the 4-byte skip.
        const head = (4 - (fb & 3)) & 3;          // u32 reads need a 4-aligned offset
        // Each set bit: count a voxel another segment already holds, then take it. The test is
        // on set bits only, so the zero-skipping above keeps its speed.
        const byteAt = opts.layered ? (byteIdx: number, b: number) => {
          const p = slice + (byteIdx << 3);
          for (let q = 0; q < 8; q++) if (b & (1 << q)) putLayered(p + q, seg);
        } : (byteIdx: number, b: number) => {
          const p = slice + (byteIdx << 3);
          if (b & 1) { if (lab[p] && lab[p] !== seg) overlaps++; lab[p] = seg; }
          if (b & 2) { if (lab[p + 1] && lab[p + 1] !== seg) overlaps++; lab[p + 1] = seg; }
          if (b & 4) { if (lab[p + 2] && lab[p + 2] !== seg) overlaps++; lab[p + 2] = seg; }
          if (b & 8) { if (lab[p + 3] && lab[p + 3] !== seg) overlaps++; lab[p + 3] = seg; }
          if (b & 16) { if (lab[p + 4] && lab[p + 4] !== seg) overlaps++; lab[p + 4] = seg; }
          if (b & 32) { if (lab[p + 5] && lab[p + 5] !== seg) overlaps++; lab[p + 5] = seg; }
          if (b & 64) { if (lab[p + 6] && lab[p + 6] !== seg) overlaps++; lab[p + 6] = seg; }
          if (b & 128) { if (lab[p + 7] && lab[p + 7] !== seg) overlaps++; lab[p + 7] = seg; }
        };
        for (let byteIdx = 0; byteIdx < head && byteIdx < frameBytes; byteIdx++) {
          const b = bits[fb + byteIdx];
          if (b !== 0) byteAt(byteIdx, b);
        }
        const w0 = (fb + head) >> 2, wEnd = (fb + frameBytes) >> 2;
        for (let w = w0; w < wEnd; w++) {
          const four = words[w];
          if (four === 0) continue;                // the whole point: 32 voxels dismissed at once
          const bi = (w << 2) - fb;
          for (let q = 0; q < 4; q++) {
            const b = (four >>> (q << 3)) & 0xff;
            if (b !== 0) byteAt(bi + q, b);
          }
        }
        for (let byteIdx = Math.max(head, (wEnd << 2) - fb); byteIdx < frameBytes; byteIdx++) {
          const b = bits[fb + byteIdx];
          if (b !== 0) byteAt(byteIdx, b);
        }
        continue;
      }

      // The frame is axis-aligned but offset from the slice origin, so the destination needs the
      // offset and the clip. Left in the straightforward form: it does not occur on the data we have,
      // and an untested fast path is worse than a slow correct one.
      // THE BIT INDEX PASSES 2^31 on a whole-body SEG (13,167 frames of 768x768 is 3.6 x 2^31 bits)
      // and `>> 3` is a 32-bit operation: past the mark it went negative, `bits[negative]` is
      // undefined, and every frame after it read as empty -- silently, on this path and the general
      // one, the same overflow the writer had fixed (second critic, 2026-09-17, finding 2). The byte
      // is found in double arithmetic; only the bit within the byte is shifted.
      for (let pp = 0; pp < frameBits; pp++) {
        const bitIdx = fbBits + pp;
        if (((bits[Math.floor(bitIdx / 8)] >> (bitIdx & 7)) & 1) === 0) continue;   // DICOM packs LSB first
        const row = (pp / segW) | 0, col = pp - row * segW;
        const i = i0 + col, j = j0 + row;
        if (i >= 0 && i < nx && j >= 0 && j < ny) {
          const p = slice + j * nx + i;
          if (opts.layered) { putLayered(p, seg); continue; }
          if (lab[p] && lab[p] !== seg) overlaps++;               // counted on this path too (finding 12)
          lab[p] = seg;
        }
      }
      continue;
    }

    // General path: an oblique or flipped SEG, where each voxel needs the full mapping. Zero bytes
    // are still skipped, so an empty region costs one test per eight voxels rather than eight.
    // Bit-addressed and decomposed by the FRAME's width: correct whatever the frame size, whether or
    // not it is byte-aligned, and whether or not it matches the reference grid. The byte-at-a-time
    // zero skip is gone from this path on purpose -- it was only ever valid when a frame began on a
    // byte boundary, and this is the path that runs when it does not.
    // Outside by where the frame sits, as on the other paths (an empty frame inside is not outside); a frame crossing the
    // scan's slices only when all of it lies past them (outsideAt; finding 2 of the afternoon fixes).
    const out = outsideAt(o);
    if (out !== undefined) { outside.add(out); continue; }
    let landed = false;
    for (let pp = 0; pp < frameBits; pp++) {
      const bitIdx = fbBits + pp;
      if (((bits[Math.floor(bitIdx / 8)] >> (bitIdx & 7)) & 1) === 0) continue;     // DICOM packs LSB first; the byte in double arithmetic (finding 2)
      const row = (pp / segW) | 0, col = pp - row * segW;
      const i = Math.round(o[0] + col * diCol[0] + row * diRow[0]);
      const j = Math.round(o[1] + col * diCol[1] + row * diRow[1]);
      const k = Math.round(o[2] + col * diCol[2] + row * diRow[2]);
      if (i >= 0 && i < nx && j >= 0 && j < ny && k >= 0 && k < nz) {
        const p = k * nx * ny + j * nx + i;
        landed = true;
        if (opts.layered) { putLayered(p, seg); continue; }
        if (lab[p] && lab[p] !== seg) overlaps++;
        lab[p] = seg;
      }
    }
    if (landed) placed.add(seg);
  }

  onPhases?.({
    loadDcmjsMs: tLoad - t0,
    readFileMs: tRead - tLoad,
    naturalizeMs: tNat - tRead,
    placeMs: performance.now() - tNat,
    fastPath: axisAligned,
  });
  const referencedSeriesUID = ds.ReferencedSeriesSequence?.[0]?.SeriesInstanceUID;
  const refInst = ds.ReferencedSeriesSequence?.[0]?.ReferencedInstanceSequence;
  const referencedSOPInstanceUIDs = Array.isArray(refInst) ? refInst.map((r) => r.ReferencedSOPInstanceUID).filter((u): u is string => typeof u === "string") : undefined;
  const referencedFrames: { uid: string; frame: number }[] = [];
  for (const fg of ((ds as { PerFrameFunctionalGroupsSequence?: unknown[] }).PerFrameFunctionalGroupsSequence ?? []).slice(0, 64)) {
    const der = (fg as { DerivationImageSequence?: unknown }).DerivationImageSequence;
    const src = (Array.isArray(der) ? der[0] : der) as { SourceImageSequence?: unknown } | undefined;
    for (const it of (Array.isArray(src?.SourceImageSequence) ? src!.SourceImageSequence : src?.SourceImageSequence ? [src.SourceImageSequence] : []) as { ReferencedSOPInstanceUID?: string; ReferencedFrameNumber?: unknown }[]) {
      const f = Number(Array.isArray(it.ReferencedFrameNumber) ? it.ReferencedFrameNumber[0] : it.ReferencedFrameNumber);
      if (typeof it.ReferencedSOPInstanceUID === "string" && Number.isFinite(f) && f > 0) referencedFrames.push({ uid: it.ReferencedSOPInstanceUID, frame: f });
    }
  }
  const emptySegments = colors.map((c) => c[0]).filter((n) => !placed.has(n));
  return { lab, ...(extra.length ? { layers: [lab, ...extra] } : {}), colors, names, fileCodes, ...(facts?.names ? { networkNames: Object.fromEntries(Object.entries(facts.names).map(([k, v]) => [Number(k), v])) as Record<number, string> } : {}), referencedSeriesUID, sopClassUID: String(ds.SOPClassUID ?? ""), ...(ds.SOPInstanceUID ? { sopInstanceUID: String(ds.SOPInstanceUID) } : {}), ...(referencedSOPInstanceUIDs?.length ? { referencedSOPInstanceUIDs } : {}), ...(referencedFrames.length ? { referencedFrames } : {}), emptySegments, overlapVoxels: overlaps, framesOutside: outside.size, geometry, algorithmName, ...(algorithmType ? { algorithmType } : {}), ...(writtenByAlbula(ds.SoftwareVersions, dict.dict) ? { writtenBy: "SlicerAlbula" as const } : {}) };
}

/** A DICOM SEG that does not lie on the voxels of the scan it is read onto: refused, the message in words for the person. */
export class NotOnScanVoxels extends Error {
  constructor(why: string) {
    super(`It does not lie on the scan's voxels (${why}): Albula does not move a segmentation's voxels, so it was not opened.`);
    this.name = "NotOnScanVoxels";
  }
}

/** A length in millimeters as a person reads it: at most two decimals, none trailing. */
const mmText = (x: number) => String(Number(x.toFixed(2)));

/**
 * A FRAME'S FIRST PIXEL IN THE SCAN'S VOXELS, ON THE SLICE ITS FILES PUT THERE (the critic of 2026-12-13, comma and SEG
 * reader, finding 1). A scan's working copy steps along the plane's normal (logic/readers/dicom-series.ts
 * reconstructSeries; core/lattice.ts slicesMoveBy): a gantry-tilted series comes back straightened, each file's image kept
 * whole as one slice, and an unevenly spaced one with its first-to-last spacing. A segmentation written on such a scan
 * gives each frame its image's own position, as DICOM asks and as Albula's writer does (dicom-seg.ts): read against the
 * straightened grid alone, each frame would lie a little further off it every slice. Given where the files put each
 * slice (`slices`, LPS), a frame lying in one of them is placed on that slice, at its place within that image; nothing
 * changes when the slices are where the grid says, or the frames do not lie in the scan's slice planes. `toIJK`: a point
 * (LPS) in the grid's voxels; `col`, `row`: one step along a frame's columns and rows, in voxels.
 */
export function onScanSlices(slices: number[][] | undefined, toIJK: (lps: number[]) => number[], nz: number, col: number[], row: number[]): (lps: number[]) => number[] {
  if (!slices || slices.length !== nz || nz < 1 || Math.abs(col[2]) > 1e-3 || Math.abs(row[2]) > 1e-3) return toIJK;
  const at = slices.map((p) => toIJK(p.map(Number)));
  if (at.every((z, k) => Math.abs(z[0]) < 1e-3 && Math.abs(z[1]) < 1e-3 && Math.abs(z[2] - k) < 1e-3)) return toIJK;
  // The slices in the grid's order lie further along its third axis one after the other (the copy sorts them so).
  const order = at.map((z, k) => [z[2], k] as [number, number]).sort((a, b) => a[0] - b[0]);
  return (lps) => {
    const o = toIJK(lps);
    let lo = 0, hi = order.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (order[m][0] <= o[2]) lo = m; else hi = m; }
    const near = Math.abs(order[lo][0] - o[2]) <= Math.abs(order[hi][0] - o[2]) ? order[lo] : order[hi];
    // In no slice of the scan (between two, or beyond the last): judged as it is.
    if (Math.abs(near[0] - o[2]) > 1e-2) return o;
    const z = at[near[1]];
    return [o[0] - z[0], o[1] - z[1], near[1]];
  };
}

/**
 * WHY A SEG'S PIXELS DO NOT LIE ON THE SCAN'S VOXELS, in words, or nothing (piece 2 of SEGMENTATION-OWN-GRID-PLAN.md).
 * `col` and `row`: one step along a frame's columns and rows, in the scan's voxels; `origins`: each frame's first pixel in
 * the scan's voxels (on the slice the scan's files put there: onScanSlices); `pixelMm`: the SEG's pixel spacing (between
 * rows, between columns); `betweenMm`: its Spacing Between Slices, when it states one. On the scan's voxels means: a step
 * along the columns and one along the rows each move one voxel along one of the scan's axes, either way (so a flipped or
 * transposed file is read), every frame's first pixel is on a voxel at the same place within its slice, and its slices
 * are the scan's: shown so by two frames one slice of the scan apart, else as far apart as the file states (a file whose
 * slices lie two of the scan's apart has every frame on a voxel, and holes between; a file that holds frames only where it
 * has something can have them two slices apart too, so only the file's word can tell, critic 2026-12-13, finding 5).
 * THE TOLERANCES ARE THE .seg.nrrd OPENING'S (seg-nrrd.ts): a step within a thousandth of a voxel, and close enough that
 * the frame's far edge is within a twentieth of a voxel; a first pixel within a hundredth of a voxel. The words say what is
 * wrong (critic 2026-12-13, finding 1): slices shifted sideways one against the next (as a gantry tilt does), spaced
 * unevenly, or the whole file shifted by part of a voxel.
 */
export function offScanVoxels(col: number[], row: number[], segW: number, segH: number, origins: number[][], ijkToRAS: number[], pixelMm: number[], betweenMm?: number): string | undefined {
  const scanCol = (c: number) => [ijkToRAS[c], ijkToRAS[4 + c], ijkToRAS[8 + c]];
  const scanMm = [0, 1, 2].map((c) => Math.hypot(...scanCol(c)));
  // How far apart the scan's slices lie across axis `a`: along the normal of the other two axes' plane (a grid whose slices
  // are sheared, as a file opened with a gantry tilt keeps them, steps further than its slices lie apart).
  const apartMm = (a: number) => {
    const u = scanCol((a + 1) % 3), v = scanCol((a + 2) % 3), w = scanCol(a);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ln = Math.hypot(n[0], n[1], n[2]);
    return ln > 0 ? Math.abs((w[0] * n[0] + w[1] * n[1] + w[2] * n[2]) / ln) : scanMm[a];
  };
  const axisOf = (v: number[], n: number): number | undefined => {
    const tol = Math.min(1e-3, 0.05 / Math.max(1, n));
    const a = v.findIndex((x) => Math.abs(Math.abs(x) - 1) <= tol);
    return a >= 0 && v.every((x, i) => i === a || Math.abs(x) <= tol) ? a : undefined;
  };
  const stated = betweenMm !== undefined && Number.isFinite(betweenMm) && betweenMm !== 0 ? Math.abs(betweenMm) : undefined;
  // The smallest distance between two of its frames along `axis`, in the scan's slices; none with one place.
  const framesGap = (axis: number) => {
    const ks = [...new Set(origins.map((p) => Math.round(p[axis] * 1000) / 1000))].sort((a, b) => a - b);
    let gap = Infinity;
    for (let i = 1; i < ks.length; i++) gap = Math.min(gap, ks[i] - ks[i - 1]);
    return Number.isFinite(gap) ? gap : undefined;
  };
  const ac = axisOf(col, segW), ar = axisOf(row, segH);
  if (ac === undefined || ar === undefined || ac === ar) {
    // Of another size (each step's length in the scan's voxels, along its own nearest axis), or turned.
    const near = (v: number[]) => v.reduce((b, x, i) => Math.abs(x) > Math.abs(v[b]) ? i : b, 0);
    const nc = near(col), nr = near(row);
    const sized = [col, row].some((v) => Math.abs(Math.hypot(v[0], v[1], v[2]) - 1) > 1e-3);
    if (!sized || nc === nr) return "its slices are turned against the scan's";
    const nn = 3 - nc - nr, g = framesGap(nn), between = stated ?? (g === undefined ? undefined : g * apartMm(nn));
    return between === undefined
      ? `its voxels are ${mmText(pixelMm[1])} × ${mmText(pixelMm[0])} mm within a slice, the scan's ${mmText(scanMm[nc])} × ${mmText(scanMm[nr])} mm`
      : `its voxels are ${mmText(pixelMm[1])} × ${mmText(pixelMm[0])} × ${mmText(between)} mm, the scan's ${mmText(scanMm[nc])} × ${mmText(scanMm[nr])} × ${mmText(apartMm(nn))} mm`;
  }
  if (!origins.length) return undefined;
  const normal = 3 - ac - ar, apart = apartMm(normal);
  const part = (x: number) => x - Math.round(x);
  const off = (x: number) => Math.abs(part(x)) > 1e-2;
  // Within a slice: every frame's first pixel at one place (a writer puts each frame where its image lies; frames that
  // move sideways from one slice to the next were drawn on slices tilted against these).
  const first = origins[0];
  if (origins.some((p) => Math.abs(p[ac] - first[ac]) > 1e-2 || Math.abs(p[ar] - first[ar]) > 1e-2)) {
    return "its slices are shifted sideways against the scan's, more from one slice to the next (as with a gantry tilt)";
  }
  if (off(first[ac]) || off(first[ar])) return "it lies between the scan's voxels, shifted by part of a voxel within the slice";
  // Across the slices.
  const gap = framesGap(normal);
  // Finer than the scan's: every frame a whole number of its own slice distance from the first (otherwise unevenly spaced).
  const regular = gap !== undefined && origins.every((p) => { const q = (p[normal] - first[normal]) / gap; return Math.abs(q - Math.round(q)) <= 1e-2; });
  if (gap !== undefined && gap < 1 - 1e-3 && regular) return `its slices are ${mmText(gap * apart)} mm apart, the scan's ${mmText(apart)} mm`;
  if (origins.some((p) => off(p[normal]))) {
    const p0 = part(first[normal]);
    return origins.every((p) => Math.abs(part(p[normal]) - p0) <= 1e-2)
      ? "it lies between the scan's slices, shifted by part of a slice"
      : "its slices are spaced unevenly against the scan's";
  }
  // Every frame on a voxel. Two frames one slice apart show its slices are the scan's, whatever the file states (vendor
  // tags are not always right, finding 5); otherwise the slice distance it states decides.
  if (gap !== undefined && Math.abs(gap - 1) <= 1e-3) return undefined;
  if (stated !== undefined && Math.abs(stated - apart) > 1e-3 * apart) return `its slices are ${mmText(stated)} mm apart, the scan's ${mmText(apart)} mm`;
  return undefined;
}

/** How far a color read back (0 to 1) lies from whole 8-bit values: its farthest channel, in levels (0 to 0.5). */
export function offWhole(rgb: readonly number[]): number {
  return Math.max(...rgb.map((c) => Math.abs(c * 255 - Math.round(c * 255))));
}

/** The white point a file's colors were written with (Ron, 2026-11-23, "Check each file"): writers start from 8-bit colors,
 *  and DICOM's 16-bit CIELab keeps them within a few hundredths of a level, so read with the white point they were written
 *  with they come back whole; with the other, off by up to half a level. D65 when its colors lie nearer whole values,
 *  summed over the segments; otherwise, and for a file with no colors, D50 (DICOM's own). */
export function writtenWhitePoint(labs: readonly number[][], d65: (lab: number[]) => number[], d50: (lab: number[]) => number[]): "D50" | "D65" {
  let a = 0, b = 0;
  for (const l of labs) {
    a += offWhole(d65([...l]));
    b += offWhole(d50([...l]));
  }
  return labs.length && a < b ? "D65" : "D50";
}
