// A VOLUME FILE AS ONE MULTI-FRAME DICOM OBJECT, the server's half of Save as… › DICOM (2026-11-15). Ron: the window asks
// the kind of scan ("a": CT, MR, PET, ultrasound, or I don't know) and the facts the standard requires that a volume
// file does not carry, from DICOM's own lists ("each field has a list of all acceptable values in DICOM"; the lists:
// dicom-anatomy.ts); without them the scan leaves as NRRD, not DICOM. Here: Enhanced CT (PS3.3 A.38) and Enhanced MR
// (A.36.2); PET and ultrasound follow when their tables are read.
//
// What is written, and why:
//  - Image Type DERIVED\PRIMARY: the frames were made from a file, not taken off a scanner, so the acquisition macros the
//    standard requires only for ORIGINAL frames are not claimed (A.38-2, A.36-2: "Required if Image Type Value 1 is
//    ORIGINAL or MIXED");
//  - every frame's position (Plane Position), one orientation and spacing for all (Plane Orientation, Pixel Measures),
//    LPS as the standard's patient coordinates are (Albula holds RAS);
//  - Frame Anatomy from the person's answers (required, Type 1: table 10-5, C.7.6.16.2.8); for MR the Applicable Safety
//    Standard Agency (Type 1C, table C.8-83);
//  - 16-bit stored values (Enhanced CT: 16 bits allocated, C.8.15.2; Enhanced MR: 8 or 16, C.8.13.1.1.2). Whole numbers
//    that fit are written as they are; anything else is rounded by Ron's rule of 2026-10-07 (one Rescale Slope, the
//    intercept 0, the largest change stated in Derivation Description; logic/export-dicom-image.ts quantizeTo16). Floats
//    may be revisited after Mike and Yogesh's validation (Ron, 2026-11-15).
//  - the made-from record in Image Comments (0020,4000), not in a private block (Ron, 2026-11-15: "if necessary"). NOT in
//    Derivation Description (0008,2111), as first decided: in these objects the standard allows it only inside the
//    Derivation Image functional group, which is for an image made from another DICOM object (A.36-2, A.38-2: "Required
//    if ... derived from another SOP Instance"); both validators refused it at the top level. Nor in Contributing
//    Equipment: none of CID 7005's purposes is a scan made from a file (PS3.16 chapter D: 109102 "processed composite
//    instances", 109100 "created artificial data"). Image Comments is Type 3 in Enhanced MR, CT and PET (C.8-83,
//    C.8.15.2, C.8.22.3).
// The header is built with version 1's one DICOM module (logic/dicom-io.ts); the pixels follow it, read from the working
// copy slab by slab (core/zarr-copy.ts readCopySlabs, every piece checked), so the scan is never held whole.

import { copyVolumeInfo, readCopySlabs } from "../../core/zarr-copy.ts";
import type { BodyRegion } from "../shared/dicom-anatomy.ts";
import { AlbulaWords, damagedCopy } from "./save-file.ts";
import { dicomOffset } from "../../core/local-time.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

export type EnhancedKind = "CT" | "MR";
export interface EnhancedFacts {
  kind: EnhancedKind;
  region: BodyRegion;
  laterality: "R" | "L" | "U" | "B";
  /** MR only: the agency whose MR safety standard applies (Type 1C in Enhanced MR). */
  safetyAgency?: "IEC" | "FDA" | "MHW";
}
/** Whose scan: as asked at save; "I don't know" leaves the name empty and gives an identifier made by Albula. */
export interface EnhancedSubject { patientName?: string; patientID?: string; studyDescription?: string }

const SOP: Record<EnhancedKind, string> = { CT: "1.2.840.10008.5.1.4.1.1.2.1", MR: "1.2.840.10008.5.1.4.1.1.4.1" };
const EXPLICIT_VR_LE = "1.2.840.10008.1.2.1";
const lps = (v: number[]) => [-v[0], -v[1], v[2]];
const unit = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((x) => x / l); };
const ds10 = (x: number) => Number(x.toPrecision(10)); // DS holds 16 characters

let io: Any | undefined;
async function dicom(): Promise<Any> {
  if (io) return io;
  const at = (p: string) => new URL(`../../../${p}`, import.meta.url).href;
  const [m, lib]: Any[] = await Promise.all(["logic/dicom-io.ts", "logic/dcmjs.ts"].map((p) => import(at(p))));
  m.setDicomLibrary(lib.default);
  io = await m.dicomIO();
  return io;
}

/** How the values are stored: as they are, or rounded (Ron's rule of 2026-10-07). */
interface Stored { signed: boolean; slope: number; rounded: boolean; maxChange: number; lo: number; hi: number }

/** The first pass: the values' range and whether they are whole, which decide how they are stored. */
async function storage(copy: URL, frame: number): Promise<Stored> {
  let lo = Infinity, hi = -Infinity, whole = true, finite = true;
  await readCopySlabs(copy, frame, async (v) => {
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (!Number.isFinite(x)) { finite = false; continue; }
      if (x < lo) lo = x;
      if (x > hi) hi = x;
      if (whole && !Number.isInteger(x)) whole = false;
    }
  });
  if (!finite) throw new AlbulaWords("The scan holds values that are not numbers, which a DICOM file cannot hold, so it was not saved as DICOM. Save it as NRRD instead.");
  if (whole && lo >= 0 && hi <= 65535) return { signed: false, slope: 1, rounded: false, maxChange: 0, lo, hi };
  if (whole && lo >= -32768 && hi <= 32767) return { signed: true, slope: 1, rounded: false, maxChange: 0, lo, hi };
  // ROUNDED (quantizeTo16's rule 1): the range spread over the 16 bits with one slope, rounded up so the largest still
  // fits, the intercept 0 so zero stays zero; every change is at most half a step.
  const signed = lo < 0, limit = signed ? 32767 : 65535, top = Math.max(Math.abs(lo), Math.abs(hi));
  const raw = top > 0 ? top / limit : 1, e = 10 ** (Math.floor(Math.log10(raw)) - 9);
  const slope = Number((Math.ceil(raw / e) * e).toPrecision(10));
  return { signed, slope, rounded: true, maxChange: slope / 2, lo, hi };
}

/** The bytes of one Enhanced CT or MR object holding volume `frame` of the copy, as a stream: the header first, then the
 *  pixels slab by slab. Throws with plain words before anything is streamed when the facts or the values do not fit. */
export async function enhancedStream(copyFolder: string, frame: number, name: string, subject: EnhancedSubject, facts: EnhancedFacts, opts: { lookedAt?: boolean } = {}): Promise<{ stream: ReadableStream<Uint8Array>; frames: number }> {
  if (!SOP[facts.kind]) throw new Error("Albula writes DICOM for CT and MR scans so far.");
  if (facts.kind === "MR" && !facts.safetyAgency) throw new Error("An MR scan needs its safety standard agency to be written as DICOM.");
  const copy = new URL(`file://${copyFolder.replace(/\/+$/, "").split("/").map(encodeURIComponent).join("/")}/`);
  const info = await copyVolumeInfo(copy, frame);
  const [nx, ny, nz] = info.dims;
  if (nx > 65535 || ny > 65535) throw new Error("This scan is wider than a DICOM image can be (65,535 pixels).");
  // The first pass reads every piece: a damaged copy is said here, before anything is written (save-file.ts
  // damagedCopy, the words NRRD and NIfTI give too).
  const st = await storage(copy, frame).catch((e) => { throw (e as Error).name === "AlbulaWords" ? e : damagedCopy(e, opts.lookedAt); });
  const dcm = await dicom();

  const M = info.ijkToRAS;
  const col = (c: number) => [M[c], M[4 + c], M[8 + c]];
  const si = Math.hypot(...col(0)), sj = Math.hypot(...col(1)), sk = Math.hypot(...col(2));
  const iop = [...lps(unit(col(0))), ...lps(unit(col(1)))].map(ds10);
  const pos = (k: number) => lps([M[3] + k * M[2], M[7] + k * M[6], M[11] + k * M[10]]).map(ds10);
  const now = new Date(), p2 = (n: number) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}`;
  const time = `${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const sop = dcm.newUid(), series = dcm.newUid(), study = dcm.newUid(), dimOrg = dcm.newUid();
  const made = `Written by SlicerAlbula from the file ${name} (a ${info.dtype} volume of ${nx} x ${ny} x ${nz}).` +
    (st.rounded ? ` Its values were not whole 16-bit numbers; they were rounded to steps of ${st.slope} (Rescale Slope), each changed by at most ${ds10(st.maxChange)}.` : "") +
    // Complex Image Component is required in Enhanced MR and has no "not known" value: MAGNITUDE, unasked, the
    // assumption said here (Ron, 2026-11-15, 18:07 EST: "A").
    (facts.kind === "MR" ? " Its pixels were taken to be magnitude values (Complex Image Component); the file it came from did not say." : "");
  // Value 3 VOLUME, value 4 NONE: Defined Terms common to CT and MR (PS3.3 tables C.8-129, C.8-130). (AXIAL is not among
  // them; dciodvfy said so.)
  const frameType = ["DERIVED", "PRIMARY", "VOLUME", "NONE"];
  const perFrame: Record<string, unknown>[] = [];
  for (let k = 0; k < nz; k++) {
    perFrame.push({
      FrameContentSequence: [{ DimensionIndexValues: [1, k + 1], StackID: "1", InStackPositionNumber: k + 1 }],
      PlanePositionSequence: [{ ImagePositionPatient: pos(k) }],
    });
  }
  const shared: Record<string, unknown> = {
    PixelMeasuresSequence: [{ PixelSpacing: [ds10(sj), ds10(si)], SliceThickness: ds10(sk), SpacingBetweenSlices: ds10(sk) }],
    PlaneOrientationSequence: [{ ImageOrientationPatient: iop }],
    FrameAnatomySequence: [{
      AnatomicRegionSequence: [{ CodeValue: facts.region.code, CodingSchemeDesignator: facts.region.scheme, CodeMeaning: facts.region.meaning }],
      FrameLaterality: facts.laterality,
    }],
    // Rescale Type US, "Unspecified" (PS3.3 C.11.1.1.2): a file does not say its values' units. HU is required only for
    // ORIGINAL CT frames (C.8.15.3.10); these are DERIVED. (dciodvfy refuses US for CT anyway: an upstream note drafted.)
    PixelValueTransformationSequence: [{ RescaleIntercept: 0, RescaleSlope: ds10(st.slope), RescaleType: "US" }],
    ...(facts.kind === "CT"
      ? {
        CTImageFrameTypeSequence: [{ FrameType: frameType, PixelPresentation: "MONOCHROME", VolumetricProperties: "VOLUME", VolumeBasedCalculationTechnique: "NONE" }],
        IrradiationEventIdentificationSequence: [{ IrradiationEventUID: dcm.newUid() }],
      }
      : {
        MRImageFrameTypeSequence: [{ FrameType: frameType, PixelPresentation: "MONOCHROME", VolumetricProperties: "VOLUME", VolumeBasedCalculationTechnique: "NONE", ComplexImageComponent: "MAGNITUDE", AcquisitionContrast: "UNKNOWN" }],
      }),
  };
  const ds: Record<string, unknown> = {
    SpecificCharacterSet: "ISO_IR 192",
    SOPClassUID: SOP[facts.kind], SOPInstanceUID: sop,
    PatientName: subject.patientName ?? "", PatientID: subject.patientID || `albula-${sop.slice(-12)}`, PatientBirthDate: "", PatientSex: "",
    StudyInstanceUID: study, StudyDate: "", StudyTime: "", ReferringPhysicianName: "", StudyID: "", AccessionNumber: "",
    StudyDescription: subject.studyDescription ?? "",
    Modality: facts.kind, SeriesInstanceUID: series, SeriesNumber: 1, SeriesDescription: name,
    FrameOfReferenceUID: dcm.newUid(), PositionReferenceIndicator: "",
    Manufacturer: "SlicerAlbula", ManufacturerModelName: "SlicerAlbula", DeviceSerialNumber: "none", SoftwareVersions: "enhanced writer 1",
    ImageType: frameType, ContentDate: date, ContentTime: time, TimezoneOffsetFromUTC: dicomOffset(now), InstanceNumber: 1,
    ImageComments: made,
    BurnedInAnnotation: "NO", LossyImageCompression: "00", PresentationLUTShape: "IDENTITY", ContentQualification: "RESEARCH",
    PixelPresentation: "MONOCHROME", VolumetricProperties: "VOLUME", VolumeBasedCalculationTechnique: "NONE",
    // Not written: Resonant Nucleus and k-space Filtering, required only for ORIGINAL or MIXED frames ("May be present
    // otherwise", MR Image and Spectroscopy Instance macro) and not known from a file -- "NONE" would say no k-space
    // filter was applied (critic 2026-11-15, qa/2026-11-15-pet-ultrasound-dicom.md, finding 6). Complex Image Component
    // is required and has no "not known" value: MAGNITUDE, the assumption said in Image Comments (Ron, 11-15: "A").
    ...(facts.kind === "MR" ? { ComplexImageComponent: "MAGNITUDE", AcquisitionContrast: "UNKNOWN", ApplicableSafetyStandardAgency: facts.safetyAgency } : {}),
    PatientPosition: "",
    SamplesPerPixel: 1, PhotometricInterpretation: "MONOCHROME2", Rows: ny, Columns: nx,
    BitsAllocated: 16, BitsStored: 16, HighBit: 15, PixelRepresentation: st.signed ? 1 : 0,
    NumberOfFrames: nz,
    DimensionOrganizationSequence: [{ DimensionOrganizationUID: dimOrg }],
    DimensionOrganizationType: "3D",
    DimensionIndexSequence: [
      { DimensionOrganizationUID: dimOrg, DimensionIndexPointer: 0x00209056, FunctionalGroupPointer: 0x00209111, DimensionDescriptionLabel: "stack" },
      { DimensionOrganizationUID: dimOrg, DimensionIndexPointer: 0x00209057, FunctionalGroupPointer: 0x00209111, DimensionDescriptionLabel: "slice" },
    ],
    AcquisitionContextSequence: [],
    SharedFunctionalGroupsSequence: [shared],
    PerFrameFunctionalGroupsSequence: perFrame,
    _meta: {
      MediaStorageSOPClassUID: { Value: [SOP[facts.kind]], vr: "UI" },
      MediaStorageSOPInstanceUID: { Value: [sop], vr: "UI" },
      TransferSyntaxUID: { Value: [EXPLICIT_VR_LE], vr: "UI" },
    },
  };
  const header = new Uint8Array(dcm.toFile(ds).write());
  // THE PIXEL DATA ELEMENT (7FE0,0010), the last in the object: its tag, OW, two reserved bytes, its length (explicit VR
  // little endian, PS3.5 7.1.2), then the frames' values.
  const bytes = nx * ny * nz * 2;
  const tag = new Uint8Array(12), dv = new DataView(tag.buffer);
  dv.setUint16(0, 0x7fe0, true); dv.setUint16(2, 0x0010, true);
  tag[4] = 0x4f; tag[5] = 0x57; // "OW"
  dv.setUint32(8, bytes, true);
  const voxels = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: 1 });
  const w = voxels.writable.getWriter();
  let writeFailed = false;
  void (async () => {
    try {
      await readCopySlabs(copy, frame, async (v) => {
        const out = st.signed ? new Int16Array(v.length) : new Uint16Array(v.length);
        const lim = st.signed ? [-32768, 32767] : [0, 65535];
        for (let i = 0; i < v.length; i++) out[i] = Math.max(lim[0], Math.min(lim[1], st.rounded ? Math.round(v[i] / st.slope) : v[i]));
        try { await w.write(new Uint8Array(out.buffer)); } catch (e) { writeFailed = true; throw e; } // writing is not damage
      });
      await w.close();
    } catch (e) {
      await w.abort(writeFailed ? e : damagedCopy(e, opts.lookedAt)).catch(() => {});
    }
  })();
  async function* all() {
    yield header;
    yield tag;
    for await (const c of voxels.readable) yield c;
  }
  return { stream: ReadableStream.from(all()), frames: nz };
}

/**
 * ONE FILE PER SLICE, FOR A CT VOLUME FILE (Ron, 2026-11-15, 08:36: "multiframe as default and slices as an option";
 * 17:57 EST: "I would prefer B. I am concerned about overwhelming a user with questions" -- slices for CT only: classic
 * MR requires Scanning Sequence and Sequence Variant, which a volume file does not carry; research/dicom-pet-ultrasound-
 * 2026-11-15.md, last section). Classic CT Image Storage (PS3.3 A.3): the same facts, values (Ron's rounding rule, the
 * Rescale Type "US") and positions as the multi-frame object, one file per slice, each with its own Image Position; the
 * study, series and frame of reference shared. Image Type DERIVED\PRIMARY\AXIAL (value 3 of CT Image is AXIAL or
 * LOCALIZER, C.8.2.1.1.1). KVP and Acquisition Number are Type 2, left empty. Each file is handed to `put` as it is made,
 * so the scan is never held whole (one slab of slices at a time).
 */
export async function ctSliceFiles(copyFolder: string, frame: number, name: string, subject: EnhancedSubject,
  facts: { region: BodyRegion; laterality: "R" | "L" | "U" | "B" }, put: (file: string, bytes: Uint8Array) => Promise<void>,
  opts: { lookedAt?: boolean } = {}): Promise<{ files: number }> {
  const copy = new URL(`file://${copyFolder.replace(/\/+$/, "").split("/").map(encodeURIComponent).join("/")}/`);
  const info = await copyVolumeInfo(copy, frame);
  const [nx, ny, nz] = info.dims;
  if (nx > 65535 || ny > 65535) throw new AlbulaWords("This scan is wider than a DICOM image can be (65,535 pixels), so it was not saved as DICOM.");
  const st = await storage(copy, frame).catch((e) => { throw (e as Error).name === "AlbulaWords" ? e : damagedCopy(e, opts.lookedAt); });
  const dcm = await dicom();
  const M = info.ijkToRAS;
  const col = (c: number) => [M[c], M[4 + c], M[8 + c]];
  const si = Math.hypot(...col(0)), sj = Math.hypot(...col(1)), sk = Math.hypot(...col(2));
  const iop = [...lps(unit(col(0))), ...lps(unit(col(1)))].map(ds10);
  const pos = (k: number) => lps([M[3] + k * M[2], M[7] + k * M[6], M[11] + k * M[10]]).map(ds10);
  const now = new Date(), p2 = (n: number) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}`;
  const time = `${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const series = dcm.newUid(), study = dcm.newUid(), forUid = dcm.newUid();
  const patientID = subject.patientID || `albula-${series.slice(-12)}`;
  const made = `Written by SlicerAlbula from the file ${name} (a ${info.dtype} volume of ${nx} x ${ny} x ${nz}), one file per slice.` +
    (st.rounded ? ` Its values were not whole 16-bit numbers; they were rounded to steps of ${st.slope} (Rescale Slope), each changed by at most ${ds10(st.maxChange)}.` : "");
  const width = String(nz).length;
  const lim = st.signed ? [-32768, 32767] : [0, 65535];
  let files = 0, writeFailed = false;
  try {
    await readCopySlabs(copy, frame, async (v, z0) => {
      const depth = v.length / (nx * ny);
      for (let d = 0; d < depth; d++) {
        const k = z0 + d;
        const out = st.signed ? new Int16Array(nx * ny) : new Uint16Array(nx * ny);
        for (let i = 0, o = d * nx * ny; i < nx * ny; i++) out[i] = Math.max(lim[0], Math.min(lim[1], st.rounded ? Math.round(v[o + i] / st.slope) : v[o + i]));
        const sop = dcm.newUid();
        const ds: Record<string, unknown> = {
          SpecificCharacterSet: "ISO_IR 192",
          SOPClassUID: "1.2.840.10008.5.1.4.1.1.2", SOPInstanceUID: sop,
          PatientName: subject.patientName ?? "", PatientID: patientID, PatientBirthDate: "", PatientSex: "",
          StudyInstanceUID: study, StudyDate: "", StudyTime: "", ReferringPhysicianName: "", StudyID: "", AccessionNumber: "",
          StudyDescription: subject.studyDescription ?? "",
          Modality: "CT", SeriesInstanceUID: series, SeriesNumber: 1, SeriesDescription: name, PatientPosition: "", // Type 2C: not known
          FrameOfReferenceUID: forUid, PositionReferenceIndicator: "",
          Manufacturer: "SlicerAlbula", ManufacturerModelName: "SlicerAlbula", DeviceSerialNumber: "none", SoftwareVersions: "ct slices writer 1",
          ImageType: ["DERIVED", "PRIMARY", "AXIAL"], InstanceNumber: k + 1, ContentDate: date, ContentTime: time, TimezoneOffsetFromUTC: dicomOffset(now),
          ImageComments: made, BurnedInAnnotation: "NO", LossyImageCompression: "00",
          AnatomicRegionSequence: [{ CodeValue: facts.region.code, CodingSchemeDesignator: facts.region.scheme, CodeMeaning: facts.region.meaning }],
          ImageLaterality: facts.laterality,
          PixelSpacing: [ds10(sj), ds10(si)], ImageOrientationPatient: iop, ImagePositionPatient: pos(k), SliceThickness: ds10(sk),
          SamplesPerPixel: 1, PhotometricInterpretation: "MONOCHROME2", Rows: ny, Columns: nx,
          BitsAllocated: 16, BitsStored: 16, HighBit: 15, PixelRepresentation: st.signed ? 1 : 0,
          // Rescale Type "US", as in the multi-frame object: a volume file does not say its values' units (Ron, 11-15:
          // units follow the source; this source names none).
          RescaleIntercept: 0, RescaleSlope: ds10(st.slope), RescaleType: "US", KVP: "", AcquisitionNumber: "",
          PixelData: [out.buffer], _vrMap: { PixelData: "OW" },
          _meta: {
            MediaStorageSOPClassUID: { Value: ["1.2.840.10008.5.1.4.1.1.2"], vr: "UI" },
            MediaStorageSOPInstanceUID: { Value: [sop], vr: "UI" },
            TransferSyntaxUID: { Value: [EXPLICIT_VR_LE], vr: "UI" },
          },
        };
        const bytes = new Uint8Array(dcm.toFile(ds).write());
        try { await put(`slice-${String(k + 1).padStart(width, "0")}.dcm`, bytes); } catch (e) { writeFailed = true; throw e; } // writing is not damage
        files++;
      }
    });
  } catch (e) {
    throw writeFailed || (e as Error).name === "AlbulaWords" ? e : damagedCopy(e, opts.lookedAt);
  }
  return { files };
}
