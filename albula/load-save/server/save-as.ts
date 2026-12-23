// SAVE AS…, THE SERVER'S HALF (2026-11-15, Ron approving mockups/save-rename-2026-11-15.html: one window for every way
// out of a scan, "written on the server, never holding a whole scan on the page"): a volume of a series' working copy
// written as a file at the top of Downloads, read slab by slab from the copy (core/zarr-copy.ts readCopySlabs, every
// piece checked against its sha256) and streamed into the file (save-file.ts saveFile: a hidden part file made
// new, linked under its name when whole, never over a file there). Memory: the slabs read but not yet written, not the
// scan (measured on the 836 MB CT, 768 x 768 x 709, a slab 75.5 MB: the server process at 390 MB for NRRD, 634 MB packed;
// critic 2026-11-15 save as, finding 5).
//
// Formats: NRRD (raw), NRRD packed (its voxels gzipped, the header plain, as NRRD has it), NIfTI-1 (.nii). NRRD, raw or
// packed, is written by the I/O module since 2026-11-22 (Ron, 15:17, "Yes D"; its "write a scan's working copy as
// an NRRD file", asked here); NIfTI's header comes from writers/nifti.ts beside this file (written for the page at first,
// used only here since 2026-11-16; it moves to the I/O module in the planned pass). DICOM: dicom-enhanced.ts.

import type { Catalog } from "../../catalog.ts";
import { copyVolumeInfo, readCopySlabs } from "../../core/zarr-copy.ts";
import { niftiHeader } from "./writers/nifti.ts";
import { plainFileStem } from "../shared/file-name.ts";
import { AlbulaWords, damagedCopy, type Saved, saveFile, saveFolder } from "./save-file.ts";
import { ctSliceFiles, enhancedStream } from "./dicom-enhanced.ts";
import { BODY_REGIONS, LATERALITY, MR_SAFETY_AGENCY } from "../shared/dicom-anatomy.ts";


export const FILE_FORMATS = ["nrrd", "nrrd-gz", "nifti"] as const;

/**
 * DICOM WRITTEN FOR A VOLUME FILE (Ron, 2026-11-15): one Enhanced CT or MR object (dicom-enhanced.ts), from the
 * facts the person gave from DICOM's own lists (dicom-anatomy.ts). Every fact is checked against those lists here; a
 * fact missing or not on its list is refused in words (the page saves NRRD instead, and says so).
 */
export async function saveEnhancedAs(downloads: string, copyFolder: string, frame: number, name: string,
  facts: { kind?: unknown; region?: unknown; laterality?: unknown; safetyAgency?: unknown },
  subject: { patientName?: unknown; studyDescription?: unknown }, opts: { lookedAt?: boolean } = {}): Promise<Saved> {
  const kind = facts.kind === "CT" || facts.kind === "MR" ? facts.kind : undefined;
  const region = BODY_REGIONS.find((r) => r.code === facts.region);
  const laterality = LATERALITY.find(([v]) => v === facts.laterality)?.[0];
  const agency = MR_SAFETY_AGENCY.find(([v]) => v === facts.safetyAgency)?.[0];
  if (!kind || !region || !laterality || (kind === "MR" && !agency)) throw new AlbulaWords("DICOM needs the kind of scan, the body region and the side (and for MR the safety standard agency), each from DICOM's own list.");
  const text = (x: unknown) => typeof x === "string" ? x.replace(/[\u0000-\u001f\\]/g, " ").trim().slice(0, 64) : "";
  const s = await enhancedStream(copyFolder, frame, name, { patientName: text(subject.patientName), studyDescription: text(subject.studyDescription) }, { kind, region, laterality, safetyAgency: agency }, opts);
  return await saveFile(downloads, `${plainFileStem(name)}.dcm`, s.stream);
}

/**
 * A CT VOLUME FILE AS ONE FILE PER SLICE (Ron, 2026-11-15: "multiframe as default and slices as an option"; for CT only,
 * 17:57 EST): classic CT images in one folder at the top of Downloads named after the scan, as DICOM as received is
 * (dicom-enhanced.ts ctSliceFiles). The facts are checked against DICOM's lists as for the multi-frame object.
 */
export async function saveCtSlicesAs(downloads: string, copyFolder: string, frame: number, name: string,
  facts: { kind?: unknown; region?: unknown; laterality?: unknown },
  subject: { patientName?: unknown; studyDescription?: unknown }, opts: { lookedAt?: boolean } = {}): Promise<Saved & { files: number }> {
  const region = BODY_REGIONS.find((r) => r.code === facts.region);
  const laterality = LATERALITY.find(([v]) => v === facts.laterality)?.[0];
  if (facts.kind !== "CT") throw new AlbulaWords("One file per slice is written for CT scans only.");
  if (!region || !laterality) throw new AlbulaWords("DICOM needs the body region and the side, each from DICOM's own list.");
  const text = (x: unknown) => typeof x === "string" ? x.replace(/[\u0000-\u001f\\]/g, " ").trim().slice(0, 64) : "";
  return await saveFolder(downloads, plainFileStem(name), async (dir) => {
    let bytes = 0;
    const r = await ctSliceFiles(copyFolder, frame, name, { patientName: text(subject.patientName), studyDescription: text(subject.studyDescription) }, { region, laterality }, async (file, b) => {
      await Deno.writeFile(`${dir}/${file}`, b, { createNew: true });
      bytes += b.byteLength;
    }, opts);
    return { files: r.files, bytes };
  });
}

/**
 * DICOM, AS RECEIVED (Ron, 2026-11-12: "the API is DICOM"; 2026-11-15: a series that came as DICOM leaves as its original
 * files, byte for byte, with the vendors' private fields; many files in one folder at the top of Downloads named after
 * the scan, one file as a file there). The files are the series' own as the record lists them (database.ts
 * seriesFiles); refused in words when there are none (a volume file only looked at, whose DICOM is written, not copied).
 */
export async function saveOriginalsAs(downloads: string, files: string[], name: string): Promise<Saved & { files: number }> {
  if (!files.length) throw new Error("This scan did not come as DICOM files, so there are none to save as received.");
  const stem = plainFileStem(name);
  if (files.length === 1) {
    const f = await Deno.open(files[0], { read: true });
    const r = await saveFile(downloads, `${stem}.dcm`, f.readable);
    return { ...r, files: 1 };
  }
  return await saveFolder(downloads, stem, async (dir) => {
    const used = new Set<string>();
    let bytes = 0;
    for (const p of files) {
      // Each under its own name as received; a name met twice (files from several folders) gets a number.
      const base = p.split("/").pop()!.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "") || "image";
      let out = base;
      for (let k = 2; used.has(out.toLowerCase()); k++) out = base.replace(/(\.[^.]*)?$/, (ext) => `-${k}${ext}`);
      used.add(out.toLowerCase());
      await Deno.copyFile(p, `${dir}/${out}`);
      bytes += (await Deno.stat(`${dir}/${out}`)).size;
    }
    return { files: files.length, bytes };
  });
}
export type FileFormat = typeof FILE_FORMATS[number];

/** Writes volume `frame` of the working copy in `copyFolder` (a series' `.zarr` folder) as `name` in `format` at the top
 *  of `downloads`. Throws with plain words when it cannot. */
export async function saveVolumeAs(downloads: string, copyFolder: string, frame: number, name: string, format: FileFormat, opts: { lookedAt?: boolean } = {}, asNrrd?: Catalog["write a scan's working copy as an NRRD file"]["run"]): Promise<Saved> {
  if (!FILE_FORMATS.includes(format)) throw new Error("That is not a format Albula writes.");
  const copy = new URL(`file://${copyFolder.replace(/\/+$/, "").split("/").map(encodeURIComponent).join("/")}/`);
  const info = await copyVolumeInfo(copy, frame);
  // NIfTI-1 holds each size in 16 bits (critic 2026-11-15 save as, finding 2: a scan 40,000 voxels wide came out with a
  // negative size).
  if (format === "nifti" && info.dims.some((d) => d > 32767)) throw new AlbulaWords("A NIfTI file cannot hold a scan more than 32,767 voxels across, so it was not saved. Save it as NRRD or DICOM instead.");
  // NRRD, RAW OR PACKED: written by the I/O module (Ron, 2026-11-22, "Yes D"; its "write a scan's working copy as an NRRD
  // file"); a failure to read the copy said in Load / Save's words (save-file.ts damagedCopy).
  if (format !== "nifti") {
    if (!asNrrd) throw new Error("NRRD files are written by the I/O module, which was not given.");
    const r = await asNrrd(copyFolder, frame, { gzip: format === "nrrd-gz" });
    if (!r.ok) throw new AlbulaWords(r.why);
    const reader = r.stream.getReader();
    // A failure to WRITE the file is not a damaged copy (critic 2026-11-15 night, finding 7; again 2026-11-22,
    // qa/2026-11-22-io-module-second-step.md, finding 4): the file's writer stops this stream first, and what the reading
    // says after that is not said as a damaged copy.
    let writeFailed = false;
    const said = new ReadableStream<Uint8Array>({
      async pull(c) {
        try { const { done, value } = await reader.read(); if (done) c.close(); else c.enqueue(value); } catch (e) { c.error(writeFailed ? e : damagedCopy(e, opts.lookedAt)); }
      },
      cancel(reason) { writeFailed = true; return reader.cancel(reason); },
    });
    return await saveFile(downloads, `${plainFileStem(name)}.nrrd`, said);
  }
  const header = niftiHeader(info);
  // The voxels, slab by slab, as a stream the file is written from (backpressure: a slab is read when the last is written).
  const voxels = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: 1 });
  const w = voxels.writable.getWriter();
  let writeFailed = false;
  void (async () => {
    try {
      await readCopySlabs(copy, frame, async (v) => {
        // A failure to WRITE the file is not a damaged copy (critic 2026-11-15 night, finding 7): passed on as it is,
        // and save-file.ts plainError says it.
        try { await w.write(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); } catch (e) { writeFailed = true; throw e; }
      });
      await w.close();
    } catch (e) {
      // Said as it is, with what to do (save-file.ts damagedCopy; plainError passes it through unchanged).
      await w.abort(writeFailed ? e : damagedCopy(e, opts.lookedAt)).catch(() => {});
    }
  })();
  const data: ReadableStream<Uint8Array> = voxels.readable;
  async function* all() {
    yield header;
    for await (const c of data) yield c;
  }
  const file = `${plainFileStem(name)}.nii`;
  return await saveFile(downloads, file, ReadableStream.from(all()));
}
