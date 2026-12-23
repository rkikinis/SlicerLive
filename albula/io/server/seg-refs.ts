// THE IMAGES A DICOM SEGMENTATION WAS DRAWN ON (Albula version 2, step 7 piece 4, 2026-11-27). Runs in Deno, in the I/O
// module, which holds the DICOM library. A segmentation made on one phase of a series in time (a gated CT's five phases are
// one series) names that phase's images; the database module matches them to the series' volumes, so the segmentation
// opens on its own phase, not the first (the critic of 2026-11-22, piece 5b, finding 2: "every phase's went on the first").
// Where the file says it: its Referenced Series Sequence's instances (as io/server/dicom-seg-read.ts reads them), else each
// frame's Derivation Image Sequence's sources.
//
// VERSION 2 OF THE SERVICE (2026-12-13, the critic of the morning fixes, finding 2): AND EACH FRAME'S SOURCE WITH ITS FRAME
// NUMBER (Referenced Frame Number, in the frame's Source Image Sequence, or in a Referenced Instance Sequence item), where
// the file gives one. On a multi-frame (enhanced) scan of several volumes, every volume lists the same one image, so the
// images alone name every volume alike; the frame numbers tell them apart (database/server/drawn-on.ts).

import { dicomIO } from "./dicom-io.ts";

type Item = Record<string, unknown>;
const list = (v: unknown): Item[] => Array.isArray(v) ? v as Item[] : v && typeof v === "object" ? [v as Item] : [];
/** A Referenced Frame Number's frames (it may list several), each a whole number from 1. */
const framesOf = (v: unknown): number[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(Number).filter((f) => Number.isInteger(f) && f > 0);

/** The series and the instances the segmentation file `file` (a full path) names as drawn on, and each source frame with
 *  its frame number where the file gives one; empty when it names none. */
export async function segmentationReferences(file: string): Promise<{ series?: string; instances: string[]; frames?: { uid: string; frame: number }[] }> {
  const dcm = dicomIO();
  const bytes = await Deno.readFile(file);
  const ds = dcm.naturalize(dcm.readFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer).dict) as Item;
  const refSeries = list(ds.ReferencedSeriesSequence)[0];
  const series = typeof refSeries?.SeriesInstanceUID === "string" ? refSeries.SeriesInstanceUID : undefined;
  const out = new Set<string>();
  const frames = new Map<string, { uid: string; frame: number }>();
  const frame = (uid: string, f: number) => frames.set(`${uid}\u0000${f}`, { uid, frame: f });
  for (const r of list(refSeries?.ReferencedInstanceSequence)) {
    if (typeof r.ReferencedSOPInstanceUID !== "string") continue;
    out.add(r.ReferencedSOPInstanceUID);
    for (const f of framesOf(r.ReferencedFrameNumber)) frame(r.ReferencedSOPInstanceUID, f);
  }
  const named = out.size > 0;
  for (const f of list(ds.PerFrameFunctionalGroupsSequence)) for (const d of list(f.DerivationImageSequence)) for (const s of list(d.SourceImageSequence)) {
    if (typeof s.ReferencedSOPInstanceUID !== "string") continue;
    if (!named) out.add(s.ReferencedSOPInstanceUID);
    for (const n of framesOf(s.ReferencedFrameNumber)) frame(s.ReferencedSOPInstanceUID, n);
  }
  return { ...(series ? { series } : {}), instances: [...out], ...(frames.size ? { frames: [...frames.values()] } : {}) };
}
