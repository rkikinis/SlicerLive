// THE CONVERTER: a grayscale series' working copy, written from its DICOM files (step 2, STEP-2.md items 3-5). Moved from
// version 1's desktop/duckn-copy.ts `writeDucknCopy`, with one change: it is given the series' files by the database
// module (from the record file) instead of finding them in Slicer's catalog, which is gone after the move. Everything
// else is version 1's, step for step: the same reader (logic/readers/dicom-series.ts `volumesOfSeries`, the function the
// page's DICOM load calls), the same pieces and names (logic/ingest.ts `volumeToZarr`), the same description, zstd level
// 3, each piece read back and compared before the copy is put in place. The DICOM reader itself moves at a later step
// (Load / Save); until then this file imports it from where it is. The test (convert.test.ts) writes a copy of a series
// that has one on disk and compares them: every piece and every volume's description byte for byte.
//
// What differs from a version 1 copy, on purpose: the group's `code` names the converter's version number
// (`albula-converter-<n>`, copies.ts CONVERTER), not a fingerprint of the code.
//
// Runs in Deno only (the app's background program).

import * as zlib from "node:zlib";
import { CONVERTER, COPIES_TO_COMPARE, COPY_FOLDER, copyPath, type SourceStamp, sourceStamp } from "./copies.ts";
import { addBusyAnswer } from "./busy.ts";
import { freeDisk, gb, reserveMemory } from "./memory.ts";
import { localStamp } from "../../core/local-time.ts";
import { HEADERS_FILE, makeHeaderFile } from "./header-file.ts";
import { type ImageCheck, imageCheck, type Scale, stopChecks } from "./image-check.ts";
import { readDicomHead } from "./dicom-head.ts";
import { DCM2NIIX } from "../../programs.ts";
import { isScratchFolder } from "./scratch.ts";
import { realJob, runPermission, writePlace } from "../../core/server/write-place.ts";

// A PROGRAM OF ITS OWN (convertSeries below starts it): a conversion takes up to half a minute of steady work, which
// would stop the app's server from answering meanwhile; and version 1's reader, which it runs, is loaded at run time
// (`v1()`), so the new code's type check covers this file and not version 1's files, which were never checked with
// these settings (22 errors in its page code, measured 2026-11-12). The program runs with the repository's settings,
// which name the add-on interface the extensions' reading hooks import.
// deno-lint-ignore no-explicit-any
type Any = any;
async function v1(): Promise<Record<string, Any>> {
  const at = (p: string) => new URL(`../../../${p}`, import.meta.url).href;
  const mods = await Promise.all(["logic/dcmjs.ts", "logic/readers/dicom-series.ts", "logic/readers/dicom-tags.ts", "logic/ingest.ts",
    "logic/readers/volume-interpreters.ts", "desktop/extension-hooks.ts", "desktop/duckn-copy.ts", "logic/readers/registry.ts", "render/nrrd.ts"].map((p) => import(at(p))));
  const [dcmjs, series, tags, ingest, interp, hooks, copy, files, nrrd] = mods;
  series.setDcmjs(dcmjs.default);
  return { ...series, ...tags, ...ingest, ...interp, ...hooks, ducknAttrs: copy.ducknAttrs, readVolume: files.readVolume, series, nrrd };
}

export const ZSTD_LEVEL = 3;
/** The copy's layout. 0.5: as version 1's converter wrote it from 2026-10-29, no full header copy beside the array.
 *  0.6 (stage 1 of the single copy, ONE-COPY-STAGE-1.md section 2): the group record says whether the copy holds the
 *  files' headers (`albula.headers`, header-file.ts); every record the converter writes says 0.6, so all records of a
 *  copy say the same. No reader of copies looks at this number (read 2026-12-10: core/zarr-copy.ts, the database
 *  module, haversack 0.16.0). */
export const ALBULA_EXT_VERSION = "0.6";
/** What a copy not made from DICOM files in a database says about the header file (a volume file looked at, a scene's
 *  file opened to look at): absent, and why. */
export const HEADERS_ABSENT = { absent: "not made from DICOM files in a database" } as const;
// 32-bit whole numbers since 2026-11-15 (Ron, 11-15: "teach the copy the type"; the reader of copies has read them
// since step 1, core/zarr-copy.ts TYPES). 64-bit floats not yet: neither that reader nor the core holds them (an open
// point, refused in words below rather than made 32-bit without a word).
export const DATA_TYPE: Record<string, string> = { "<i2": "int16", "<u2": "uint16", "|u1": "uint8", "|i1": "int8", "<f4": "float32", "<i4": "int32", "<u4": "uint32" };

/** The modalities that are never images: not tried (version 1's sweep, desktop/duckn-sweep.ts NOT_IMAGES). */
export const NOT_IMAGES = new Set(["SEG", "SR", "PR", "KO", "RTSTRUCT", "RTPLAN", "RTDOSE", "RTRECORD", "REG", "DOC", "PLAN", "AU", "ECG"]);

export interface Converted {
  series: string;
  frames: number;
  instances: number;
  dicomBytes: number;
  copyBytes: number;
  pieces: number;
  ms: number;
  /** The recipe to record: the source files as they were read, and the converter. */
  source: SourceStamp;
  converter: number;
  /** The image check's answer (stage 1, piece 5), when one was made: not for a scan only looked at in the scratch place. */
  imageCheck?: ImageCheck;
}

/** The converter would not make a copy: the series is not a volume of images (a report, a screen picture without
 *  positions, a file without pixel data). Said with the reader's own reason. */
export class NotAScan extends Error {}

/** The new copy would have another number of volumes than the old one, and work lies on the series (copies.ts `workOn`):
 *  nothing was written, the old copy stays (ONE-COPY-STAGE-1.md section 2, R10; critic of stage 1 as a whole, finding 3). */
export class SplitKept extends Error {
  constructor(readonly before: number, readonly after: number) {
    super(`it would now be ${after} volume${after === 1 ? "" : "s"} instead of ${before}`);
  }
}

/** A path as the catalog gives it, made whole: absolute (on Mac and Linux from "/", on Windows from a drive or a share)
 *  or relative to the database's folder (critic of stage 1 as a whole, finding 10). */
const wholePath = (root: string, f: string) => (/^([A-Za-z]:[\\/]|[\\/])/.test(f) ? f : `${root}/${f}`);

const zstd = (b: Uint8Array) =>
  new Uint8Array((zlib as unknown as { zstdCompressSync(b: Uint8Array, o: unknown): Uint8Array }).zstdCompressSync(b, { params: { [(zlib.constants as Record<string, number>).ZSTD_c_compressionLevel]: ZSTD_LEVEL } }));
const unzstd = (b: Uint8Array) => new Uint8Array((zlib as unknown as { zstdDecompressSync(b: Uint8Array): Uint8Array }).zstdDecompressSync(b));

async function readAll(paths: string[], concurrency = 16): Promise<ArrayBuffer[]> {
  const out: ArrayBuffer[] = new Array(paths.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, paths.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= paths.length) return;
      const b = await Deno.readFile(paths[i]);
      out[i] = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    }
  }));
  return out;
}

/** One volume's pieces, written under `arr` (`c/<k>/<j>/<i>`), each read back from disk, unpacked and compared with what
 *  was written, and its name checked (version 1's steps). Shared by the DICOM series and the volume files (step 3a). */
async function writePieces(arr: string, vol: Any, what: string, v1: Record<string, Any>): Promise<{ desc: Any; wl: Any; dataType: string; bytes: number; count: number }> {
  const { desc, blobs } = await v1.volumeToZarr(vol.data, vol.dims as [number, number, number], vol.dtype, { compressor: "raw" });
  const wl = v1.percentileWindowLevel(vol.data);
  const dataType = DATA_TYPE[vol.dtype];
  if (!dataType) throw new Error(`${what}: no Zarr data type for ${vol.dtype}`);
  let bytes = 0, count = 0;
  for (const [key, hash] of Object.entries(desc.chunkHashes as Record<string, string>)) {
    const raw = blobs.get(hash)! as Uint8Array;
    const enc = zstd(raw);
    const [kk, jj, ii] = key.split(".");
    const file = `${arr}/c/${kk}/${jj}/${ii}`;
    await Deno.mkdir(`${arr}/c/${kk}/${jj}`, { recursive: true });
    await Deno.writeFile(file, enc);
    // Read back from disk and unpacked, the piece is the page's piece byte for byte, under the page's name.
    const back = unzstd(await Deno.readFile(file));
    if (back.byteLength !== raw.byteLength) throw new Error(`${file}: ${back.byteLength} bytes back, ${raw.byteLength} written`);
    for (let i = 0; i < back.length; i++) if (back[i] !== raw[i]) throw new Error(`${file}: differs at byte ${i}`);
    if (await v1.sha256(back) !== hash) throw new Error(`${file}: does not hash to ${hash}`);
    bytes += enc.byteLength;
    count++;
  }
  return { desc, wl, dataType, bytes, count };
}

/**
 * Writes (or rewrites) the working copy of one series of the database in `folder`, from `files` (the catalog's names,
 * relative to the folder), checks every piece, and only then puts it in place at `<outDir>/<series>.zarr`. Throws
 * `NotAScan` when the reader finds no image volume in the files, any other error when it fails.
 */
async function convertHere(folder: string, series: string, files: string[], opts: { outDir?: string; imageCheck?: boolean; keepIfSplits?: number; addsAfter?: boolean; checkTry?: number } = {}): Promise<Converted> {
  const { parseInstances, volumesOfSeries, ducknView, mergeSlice, sameHeader, splitShared, percentileWindowLevel, sha256,
    volumeToZarr, interpreterCodes, loadExtensionHooks, ducknAttrs, series: reader } = await v1();
  await loadExtensionHooks(); // what extensions add to reading DICOM (the diffusion b-values), as in the page's load
  const t0 = performance.now();
  const root = folder.replace(/\/+$/, "");
  const outDir = opts.outDir ?? `${root}/${COPY_FOLDER}`;
  const source = await sourceStamp(root, files);
  if (!source.files) throw new Error(`${series}: none of its ${files.length} files are on disk.`);
  const names = [...files]; // in the order given; the reader orders the slices by their positions itself
  const paths = names.map((f) => wholePath(root, f));

  let buffers: ArrayBuffer[] = await readAll(paths);
  const dicomBytes = buffers.reduce((n, b) => n + b.byteLength, 0);
  // EVERY FILE'S HEADER, EXACTLY AS WRITTEN (stage 1, piece 2): made from the bytes just read, before the reader sees
  // them, for every file the database lists, the ones the reader will skip included.
  const headers = await makeHeaderFile(series, names.map((name, i) => ({ name, bytes: new Uint8Array(buffers[i]) })));
  const byAlbula = buffers.length > 0 && writtenByAlbula(buffers[0]);
  let instances: Any[] = await parseInstances(buffers, { headers: true, names });
  buffers = [];
  const notRead = [...reader.lastSkipped];
  if (!instances.length) {
    throw new NotAScan(`none of the ${paths.length} files could be read as images -- ${[...(reader.lastSkipReasons as Map<string, number>).entries()].map(([why, k]) => `${k} x ${why}`).join("; ")}`);
  }
  const lossy = instances.some((i) => i.lossy);
  const seq = volumesOfSeries(instances);
  // THE GUARD (R10): another number of volumes than the old copy, with work on the series: stop before anything is written.
  // A converter that only adds volumes after the old copy's (`addsAfter`, copies.ts addsAfter: converter 3's localizers
  // in another orientation) moves no volume from its place, so a scene still names the same ones: not kept for that.
  const nNew = (seq.frames as unknown[]).length;
  if (opts.keepIfSplits !== undefined && nNew !== opts.keepIfSplits && !(opts.addsAfter && nNew > opts.keepIfSplits)) throw new SplitKept(opts.keepIfSplits, nNew);
  const instanceCount = instances.length;

  const final = `${outDir}/${series}.zarr`;
  const tmp = `${outDir}/${series}.zarr.part-${crypto.randomUUID().slice(0, 8)}`;
  let old: string | undefined;
  await Deno.mkdir(tmp, { recursive: true });
  let copyBytes = 0, pieces = 0;
  let frameNames: string[] = [];
  let check: ImageCheck | undefined;
  // Each volume's scale as the files give it (RescaleSlope, RescaleIntercept), when one holds for all its images: the image
  // check applies it to dcm2niix's stored numbers (the critic of the image check, finding 1).
  const scales: (Scale | undefined)[] = [];
  try {
    // The header file first, read back from disk and compared byte for byte with what was packed.
    await Deno.writeFile(`${tmp}/${HEADERS_FILE}`, headers.packed);
    const backHeaders = await Deno.readFile(`${tmp}/${HEADERS_FILE}`);
    if (backHeaders.byteLength !== headers.packed.byteLength || backHeaders.some((x, i) => x !== headers.packed[i])) throw new Error(`${series}: the header file does not read back from disk as written`);
    copyBytes += headers.packed.byteLength;
    for (const [f, vol] of (seq.frames as Any[]).entries()) {
      const arr = `${tmp}/${f}`;
      const { desc, wl, dataType, bytes, count } = await writePieces(arr, vol, series, { volumeToZarr, percentileWindowLevel, sha256 });
      copyBytes += bytes;
      pieces += count;
      const meta = (vol.meta ?? {}) as Record<string, string | undefined>;
      {
        // As the reader applied it (`sliceScales`: an enhanced file's scale is in its functional groups, not in the tags);
        // else from the tags.
        const sl = new Set<string>(), ic = new Set<string>();
        if (Array.isArray(vol.sliceScales)) for (const [m, c] of vol.sliceScales as [number, number][]) { sl.add(String(m)); ic.add(String(c)); }
        else for (const h of (vol.sliceHeaders ?? []) as Any[]) { sl.add(String(h.tags?.RescaleSlope ?? 1)); ic.add(String(h.tags?.RescaleIntercept ?? 0)); }
        scales[f] = sl.size === 1 && ic.size === 1 && Number.isFinite(Number([...sl][0])) && Number.isFinite(Number([...ic][0])) ? { slope: Number([...sl][0]), inter: Number([...ic][0]) } : undefined;
      }
      const views: Any[] = (vol.sliceHeaders ?? []).map((h: Any) => ducknView(h.tags));
      const { shared, perSlice } = splitShared(views);
      const one = <T,>(xs: T[]) => xs.length && xs.every((x) => x === xs[0]) ? xs[0] : undefined;
      const sourceTs = one((vol.sliceHeaders ?? []).map((h: Any) => h.tags.TransferSyntaxUID as string | undefined));
      const rescaleType = one((vol.sliceHeaders ?? []).map((h: Any) => h.tags.RescaleType as string | undefined));
      const sampleUnits = typeof rescaleType === "string" && rescaleType.trim() && rescaleType.trim().toUpperCase() !== "US" ? rescaleType.trim() : undefined;
      const dicomTags: Record<string, unknown> = { ...shared };
      for (const [k, v] of [["SeriesInstanceUID", meta.seriesInstanceUID], ["StudyInstanceUID", meta.studyInstanceUID], ["Modality", meta.modality]] as const) if (v && !(k in dicomTags)) dicomTags[k] = v;
      const arrayJson = {
        zarr_format: 3,
        node_type: "array",
        shape: desc.shape,
        data_type: dataType,
        chunk_grid: { name: "regular", configuration: { chunk_shape: desc.chunks } },
        chunk_key_encoding: { name: "default", configuration: { separator: "/" } },
        fill_value: 0,
        codecs: [{ name: "bytes", configuration: { endian: "little" } }, { name: "zstd", configuration: { level: ZSTD_LEVEL, checksum: false } }],
        dimension_names: ["k", "j", "i"],
        attributes: {
          duckn: {
            ...ducknAttrs(vol, perSlice.length ? perSlice : undefined),
            ...(sampleUnits ? { sample_units: sampleUnits } : {}),
            extensions: {
              dicom: { version: "1.0", stored_values: false, ...(sourceTs ? { source_transfer_syntax: sourceTs } : {}), ...(lossy ? { lossy_compressed: true } : {}), tags: dicomTags },
              albula: {
                version: ALBULA_EXT_VERSION,
                volume: { name: vol.name, dims: vol.dims, ijkToRAS: vol.ijkToRAS, dtype: vol.dtype, meta: vol.meta, geometry: vol.geometry },
                frame: { index: f, label: seq.labels[f], timing: seq.timing[f] },
                display: { window: wl.window, level: wl.level, range: wl.range },
                zarr: { shape: desc.shape, chunks: desc.chunks, chunkGrid: desc.chunkGrid, dtype: desc.dtype, bytes: desc.bytes, chunkHashes: desc.chunkHashes },
              },
            },
          },
        },
      };
      await Deno.writeTextFile(`${arr}/zarr.json`, JSON.stringify(arrayJson));
      if (vol.sliceHeaders?.length) {
        const back = JSON.parse(await Deno.readTextFile(`${arr}/zarr.json`));
        const d = back.attributes.duckn;
        const own = (k: number) => d.axes[0].samples?.[k]?.metadata?.dicom as Record<string, unknown> | undefined;
        for (let k = 0; k < vol.sliceHeaders.length; k++) {
          if (!sameHeader(views[k], mergeSlice(d.extensions.dicom.tags, own(k)))) throw new Error(`${series}: slice ${k}'s keyword view does not come back from the copy as it was written`);
        }
      }
    }

    frameNames = (seq.frames as Any[]).map((_: Any, i: number) => String(i));
    const leftOutImages = notRead.length + (seq.leftOutImages as unknown[]).length;
    // The group, written last: a copy without it is not a copy.
    const groupJson = {
      zarr_format: 3,
      node_type: "group",
      attributes: {
        albula: {
          version: ALBULA_EXT_VERSION,
          code: `albula-converter-${CONVERTER}`,
          interpreters: interpreterCodes(),
          seriesInstanceUID: series,
          source: { files: source.files, bytes: source.bytes, mtimeMs: source.newestMs, digest: source.fingerprint },
          frames: frameNames,
          labels: seq.labels,
          leftOut: seq.leftOut,
          notHeld: [...notRead, ...seq.leftOutImages],
          instances: instanceCount,
          headers: headers.record,
          writtenAt: localStamp(),
        },
      },
    };
    await Deno.writeTextFile(`${tmp}/zarr.json`, JSON.stringify(groupJson));
    // THE IMAGE CHECK (stage 1, piece 5): dcm2niix's reading of the files against the copy as written, read back from
    // disk with the core's reader (which needs the group record, so it comes after it); the reader's volumes let go
    // first. Its answer is then added to the group record. Not for a scan only looked at in the scratch place (its files are never
    // removed; ONE-COPY-STAGE-1.md section 3).
    (seq.frames as Any[]).length = 0;
    instances = []; // every image's pixels and header, no longer needed
    // Given back before the check reads volumes (the program runs with --expose-gc for this one call).
    (globalThis as { gc?: () => void }).gc?.();
    // The copy is made and shown either way (ONE-COPY-STAGE-1.md section 3): a check that fails says so in its answer and
    // never stops the copy (the critic of the image check, finding 2).
    if (opts.imageCheck !== false) {
      try {
        check = await imageCheck(tmp, frameNames, paths, `${outDir}/.image-check-${crypto.randomUUID().slice(0, 8)}`, { leftOut: leftOutImages, writtenByAlbula: byAlbula, series, scales });
      } catch (e) {
        check = { program: "dcm2niix", version: "", answer: "not read", volumes: frameNames.length, matched: 0, theirs: 0, named: 0, words: `the check itself failed: ${(e as Error).message}`, writtenByAlbula: byAlbula, ms: 0, again: true };
      }
      // Which try this is, for a check that did not run (Check tries again, three times in all: finding 5).
      if (check.answer === "not read" && check.again) check.tries = opts.checkTry ?? 1;
    }

    (groupJson.attributes.albula as Record<string, unknown>).imageCheck = check ?? { absent: "a scan only looked at in the scratch place" };
    await Deno.writeTextFile(`${tmp}/zarr.json`, JSON.stringify(groupJson));

    // Into place; an older copy moved aside first and removed after, so there is never a half copy under the name.
    old = `${final}.old-${crypto.randomUUID().slice(0, 8)}`;
    const hadOld = await Deno.stat(final).then(() => true, () => false);
    if (hadOld) await Deno.rename(final, old);
    else old = undefined;
    await Deno.rename(tmp, final);
    if (old) { const o = old; old = undefined; await Deno.remove(o, { recursive: true }); }
  } catch (e) {
    await Deno.remove(tmp, { recursive: true }).catch(() => {});
    // The old copy moved aside and the new one not in place: the old one put back (second round, finding 5).
    if (old && !(await Deno.stat(final).then(() => true, () => false))) await Deno.rename(old, final).catch(() => {});
    throw e;
  }
  return {
    series, frames: frameNames.length, instances: instanceCount, dicomBytes, copyBytes, pieces,
    ms: Math.round(performance.now() - t0), source, converter: CONVERTER, ...(check ? { imageCheck: check } : {}),
  };
}

/**
 * A COPY'S HEADER FILE WRITTEN AGAIN FROM THE FILES (stage 1, ONE-COPY-STAGE-1.md section 2: "A damaged header file"),
 * for a copy whose recipe holds (check.ts asks only then; else the whole copy is made again). In the converter's own
 * program, which may write only in the copies' folder. The new header file is written beside the old under another
 * name and put in its place; then the group record, the same way, with the new file's record. If the group record cannot
 * be put in place (on Windows a file another program has open can refuse a rename), it is tried three times and then
 * left: the next Check finds the header file and its record disagreeing and writes them again.
 */
export async function rewriteHeaders(folder: string, series: string, files: string[]): Promise<{ complete: boolean; files: number }> {
  const root = folder.replace(/\/+$/, "");
  const answer = await runChild({ headersOf: { folder: root, series, files } }, `${root}/${COPY_FOLDER}`);
  if (!answer.headers) throw new Error(answer.error ?? "the converter gave no result");
  return answer.headers as { complete: boolean; files: number };
}

async function headersHere(folder: string, series: string, files: string[]): Promise<{ complete: boolean; files: number }> {
  const copy = `${folder}/${COPY_FOLDER}/${series}.zarr`;
  const names = [...files];
  const read = await Promise.all(names.map(async (f) => {
    const p = wholePath(folder, f);
    try { return { bytes: await Deno.readFile(p) }; } catch (e) {
      // On disk but not readable is said as such (critic of piece 2, finding 1).
      return await Deno.stat(p).then(() => ({ unreadable: (e as Error).message }), () => ({}));
    }
  })) as { bytes?: Uint8Array; unreadable?: string }[];
  if (read.every((r) => !r.bytes)) throw new Error(`${series}: none of its ${files.length} files can be read, so its header file cannot be written again`);
  const { packed, record } = await makeHeaderFile(series, names.map((name, i) => ({ name, ...read[i] })));
  // What an earlier rewrite that failed left in the copy's folder (critic of piece 2, finding 9).
  for await (const e of Deno.readDir(copy)) if (/^(dicom-headers\.zst|zarr\.json)\.part-/.test(e.name)) await Deno.remove(`${copy}/${e.name}`).catch(() => {});
  const group = JSON.parse(await Deno.readTextFile(`${copy}/zarr.json`));
  group.attributes.albula.headers = record;
  const tag = crypto.randomUUID().slice(0, 8);
  await Deno.writeFile(`${copy}/${HEADERS_FILE}.part-${tag}`, packed);
  await Deno.rename(`${copy}/${HEADERS_FILE}.part-${tag}`, `${copy}/${HEADERS_FILE}`);
  await Deno.writeTextFile(`${copy}/zarr.json.part-${tag}`, JSON.stringify(group));
  for (let i = 0; ; i++) {
    try { await Deno.rename(`${copy}/zarr.json.part-${tag}`, `${copy}/zarr.json`); break; }
    catch (e) {
      if (i >= 2) { await Deno.remove(`${copy}/zarr.json.part-${tag}`).catch(() => {}); throw e; }
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  return { complete: record.complete, files: record.files };
}

/** Did Albula's own DICOM writer write this file? Its Manufacturer or SoftwareVersions names SlicerAlbula, or it carries
 *  Albula's private block (logic/albula-private.ts writtenByAlbula, the same marks). Read from the file's header. */
function writtenByAlbula(file: ArrayBuffer): boolean {
  try {
    const h = readDicomHead(file);
    if (/\bSlicerAlbula\b/.test(h.get("00080070") ?? "") || /\bSlicerAlbula\b/.test(h.get("00181020") ?? "")) return true;
    // Written through dcmjs, the library Albula's writers use (its Implementation Version Name and Class UID in the file's
    // meta group): Albula's own OpenNeuro DICOM files carry only this (the critic of the image check, finding 7). Another
    // program using dcmjs would be taken for Albula; said in the answer's field name, which is about the writer.
    if ((h.get("00020013") ?? "").startsWith("dcmjs") || h.get("00020012") === "2.25.80302813137786398554742050926734630921603366648225212145404") return true;
    return (h.get("00770010") ?? "").trim().startsWith("SlicerAlbula provenance");
  } catch {
    return false;
  }
}

/** Where the repository's settings are (they name the add-on interface the extensions' hooks import). */
const SETTINGS = new URL("../../../deno.jsonc", import.meta.url);

/**
 * Converts one series in a program of its own (see above): writes its working copy, checked, and returns what to record.
 * Throws `NotAScan` when the reader finds no image volume in the files, any other error when it fails.
 */
export async function convertSeries(folder: string, series: string, files: string[], opts: { outDir?: string; keepIfSplits?: number; addsAfter?: boolean; checkTry?: number; keepAside?: boolean } = {}): Promise<Converted> {
  // ONE CONVERSION OF A SERIES AT A TIME (critic 2026-11-12, build, finding 11): a second asks after the first.
  const key = `${folder.replace(/\/+$/, "")}\u0000${series}`;
  const before = converting.get(key);
  let done!: () => void;
  const mine = new Promise<void>((r) => (done = r));
  converting.set(key, mine);
  await before?.catch(() => {});
  // ITS MEMORY, ASKED FOR FIRST, as other large jobs ask (memory.ts; ONE-COPY-STAGE-1.md section 3): about five and a half
  // times the files' size and 300 MB, from the peaks measured on 2026-12-10 with the header file and the image check
  // (Prisma fMRI, 886 MB of files: 4.6 GB; heart CT, 1.41 GB: 5.9 GB). Refused only while other work holds memory it was
  // given: alone, it goes ahead whatever the computer reports free, as every conversion did before stage 1 (the critic of
  // stage 1 as a whole, finding 1: the heart CT asks 8.1 GB, more than a 16 GB computer reports free, and would never be
  // made; the system's own memory management then serves it, slower, as before).
  const root = folder.replace(/\/+$/, "");
  let bytes = 0;
  for (const f of files) bytes += (await Deno.stat(wholePath(root, f)).catch(() => null))?.size ?? 0;
  const need = 300e6 + 5.5 * bytes;
  const refuse = (why: string) => { done(); if (converting.get(key) === mine) converting.delete(key); throw new Error(why); };
  const m = reserveMemory(need, `the working copy of ${series}`, { whenAlone: true });
  if (!m.ok) return refuse(`Not enough free memory to make this scan's working copy now: it needs about ${gb(need)}, and ${gb(m.free)} is free besides what other work running now was given. Open it again when that work is done.`);
  // ITS DISK: the new copy is written beside the old one, and the image check's reading of the files beside it (about the
  // files' size each, at most; finding 1). Refused in words when the disk has not that much free; nothing is written.
  const disk = await freeDisk(opts.outDir ?? root);
  const diskNeed = 2 * bytes + 200e6;
  if (disk !== undefined && disk < diskNeed) { m.release(); return refuse(`Not enough free disk space to make this scan's working copy: it needs about ${gb(diskNeed)}, and ${gb(disk)} is free.`); }
  // THE OLD COPY KEPT ASIDE, to be compared with the new one (copies.ts copyState `compare`; Ron, 2026-12-13: "A"): moved
  // into COPIES_TO_COMPARE before the new one is made, put back if none is. One kept there already (an earlier try) stays.
  // INSIDE THE `try` (the critic of the afternoon fixes, 2026-12-13, finding 1): a move that fails (on Windows a folder whose
  // files another program holds open refuses a rename) must still give back the memory and end the series' lock, or every
  // later opening of the series waited for as long as the server ran. The old copy then stays where it was; said in words.
  let aside: string | undefined;
  try {
    if (opts.keepAside && !opts.outDir) {
      try { aside = await putAside(root, series); } catch (e) { throw new Error(asideWords(e)); }
    }
    const { keepAside: _k, ...rest } = opts;
    return await convertInChild(folder, series, files, rest);
  } catch (e) {
    if (aside && !(await Deno.stat(`${root}/${copyPath(series)}`).then(() => true, () => false))) await Deno.rename(aside, `${root}/${copyPath(series)}`).catch(() => {});
    throw e;
  } finally {
    m.release();
    done();
    if (converting.get(key) === mine) converting.delete(key);
  }
}
const converting = new Map<string, Promise<void>>();

/** The series' copy moved into COPIES_TO_COMPARE (its place there), or nothing: no copy, or one kept there already. */
async function putAside(root: string, series: string): Promise<string | undefined> {
  const at = `${root}/${copyPath(series)}`, to = `${root}/${COPIES_TO_COMPARE}/${series}.zarr`;
  if (!(await Deno.stat(`${at}/zarr.json`).then(() => true, () => false))) return undefined;
  if (await Deno.stat(to).then(() => true, () => false)) return undefined;
  await Deno.mkdir(`${root}/${COPIES_TO_COMPARE}`, { recursive: true });
  await Deno.rename(at, to);
  return to;
}

/** Why the old copy could not be moved aside, in words, without paths or system codes (those go to the log). The old copy
 *  stays where it was: the move is the last step of putAside, so nothing has moved when it fails. */
function asideWords(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  console.error(`the old working copy could not be moved aside to be compared: ${text}`);
  const why = e instanceof Deno.errors.AlreadyExists || /os error 17\b|File exists/i.test(text) ? `something else in the database's folder already has the name ${COPIES_TO_COMPARE}`
    : e instanceof Deno.errors.Busy || /os error (16|32)\b|being used by another process|resource busy/i.test(text) ? "another program has its files open"
    : e instanceof Deno.errors.PermissionDenied || /Permission denied|Access is denied|os error (1|13)\b|Read-only file system|os error 30\b/i.test(text) ? "the database's folder cannot be written"
    : /No space left on device|os error 28\b/i.test(text) ? "the disk is full"
    : "the system refused to move it (the details are in Albula's log)";
  return `its earlier working copy could not be moved aside to be compared with the new one: ${why}. It stays where it was`;
}

/** The conversion of this series under way now, if any (step 3a: a series opened while the background makes its copy
 *  waits for that copy instead of making a second). */
/** Is any working copy of the database in `folder` being made now? (A database is not renamed meanwhile.) */
export function conversionsUnderWay(folder: string): boolean {
  const f = `${folder.replace(/\/+$/, "")}\u0000`;
  for (const k of converting.keys()) if (k.startsWith(f)) return true;
  return false;
}
// A working copy being made keeps its database busy (busy.ts whyBusy, the one answer).
addBusyAnswer((d) => conversionsUnderWay(d.folder) ? "a working copy is being made in it" : undefined);

export function conversionUnderWay(folder: string, series: string): Promise<void> | undefined {
  return converting.get(`${folder.replace(/\/+$/, "")}\u0000${series}`);
}

/**
 * A WORKING COPY OF A VOLUME FILE (NRRD, NIfTI; step 3a, new): a file only looked at reaches the screen as every scan
 * does, from a working copy (Ron, 2026-11-13: "A: make a scratch"). Read by version 1's reader (logic/readers/registry.ts
 * readVolume, the page's file load), written with the same pieces and checks as a series' copy, at `<outDir>/<id>.zarr`.
 * In the converter's own program, as a series. What it holds that a series' copy does not: nothing of DICOM; and no
 * duckn axes, because the reader does not say how it arrived at the geometry and the copy does not invent it.
 */
export async function copyOfVolumeFile(path: string, outDir: string, id: string): Promise<{ id: string; name: string; frames: number; ms: number }> {
  const answer = await runChild({ volumeFile: path, outDir, id }, outDir);
  if (!answer.volume) throw new Error(answer.error ?? "the converter gave no result");
  return answer.volume as { id: string; name: string; frames: number; ms: number };
}

async function copyHere(path: string, outDir: string, id: string): Promise<{ id: string; name: string; frames: number; ms: number }> {
  const t0 = performance.now();
  const lib = await v1();
  const name = path.split("/").pop() ?? path;
  const bytes = await Deno.readFile(path);
  const vol = await typedNrrd(lib, bytes, name) ?? await lib.readVolume(bytes, name);
  if (vol.dtype === "<f8") throw new Error("This file holds 64-bit numbers, which Albula cannot show yet");
  const final = `${outDir}/${id}.zarr`;
  const tmp = `${final}.part-${crypto.randomUUID().slice(0, 8)}`;
  await Deno.mkdir(`${tmp}/0`, { recursive: true });
  try {
    const { desc, wl, dataType } = await writePieces(`${tmp}/0`, vol, name, lib);
    await Deno.writeTextFile(`${tmp}/0/zarr.json`, JSON.stringify({
      zarr_format: 3, node_type: "array", shape: desc.shape, data_type: dataType,
      chunk_grid: { name: "regular", configuration: { chunk_shape: desc.chunks } },
      chunk_key_encoding: { name: "default", configuration: { separator: "/" } }, fill_value: 0,
      codecs: [{ name: "bytes", configuration: { endian: "little" } }, { name: "zstd", configuration: { level: ZSTD_LEVEL, checksum: false } }],
      dimension_names: ["k", "j", "i"],
      attributes: { duckn: { extensions: { albula: {
        version: ALBULA_EXT_VERSION,
        volume: { name: vol.name ?? name, dims: vol.dims, ijkToRAS: vol.ijkToRAS, dtype: vol.dtype, meta: vol.meta, geometry: vol.geometry },
        frame: { index: 0, label: "" },
        display: { window: wl.window, level: wl.level, range: wl.range },
        zarr: { shape: desc.shape, chunks: desc.chunks, chunkGrid: desc.chunkGrid, dtype: desc.dtype, bytes: desc.bytes, chunkHashes: desc.chunkHashes },
      } } } },
    }));
    const st = await Deno.stat(path);
    await Deno.writeTextFile(`${tmp}/zarr.json`, JSON.stringify({ zarr_format: 3, node_type: "group", attributes: { albula: {
      version: ALBULA_EXT_VERSION, code: `albula-converter-${CONVERTER}`, file: name,
      source: { files: 1, bytes: st.size, mtimeMs: st.mtime?.getTime() ?? 0 }, frames: ["0"], labels: [""], headers: HEADERS_ABSENT, writtenAt: localStamp(),
    } } }));
    await Deno.remove(final, { recursive: true }).catch(() => {});
    await Deno.rename(tmp, final);
  } catch (e) {
    await Deno.remove(tmp, { recursive: true }).catch(() => {});
    throw e;
  }
  return { id, name: vol.name ?? name, frames: 1, ms: Math.round(performance.now() - t0) };
}

/**
 * A NRRD FILE READ AS ITS OWN TYPE (2026-11-15; critic qa/2026-11-15-save-as-files.md, finding 1: version 1's reader makes
 * every NRRD 32-bit floats, so a file only looked at came back out of Save as… two or four times larger, and 32-bit whole
 * numbers above 16,777,216 changed). Version 1's own header, decoding and sample functions (render/nrrd.ts), so the two
 * readers cannot differ in what a value is; only the array is of the declared type. Anything but a three-dimensional
 * NRRD: nothing (version 1's reader then reads it, or refuses it, as before).
 */
async function typedNrrd(lib: Record<string, Any>, file: Uint8Array, name: string): Promise<{ dims: [number, number, number]; ijkToRAS: number[]; data: Any; dtype: string; name: string } | undefined> {
  let bytes = file;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && /\.nrrd\.gz$/i.test(name)) bytes = new Uint8Array(await new Response(new Response(bytes as Uint8Array<ArrayBuffer>).body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== "NRRD") return undefined;
  const n = lib.nrrd;
  const { f, body } = n.splitHeader(bytes);
  const type = String(f["type"] ?? "").toLowerCase();
  const bpp = n.TYPE_BYTES[type];
  const sizes = String(f["sizes"] ?? "").split(/\s+/).filter(Boolean).map(Number);
  if (!bpp || sizes.length !== 3) return undefined;
  // The same order of tests as version 1's sampleReader, so a type names the same array as it names a reading.
  const kind: [ArrayConstructor | Any, string] =
    type.includes("uchar") || type.includes("uint8") || type === "unsigned char" ? [Uint8Array, "|u1"]
    : type.includes("char") || type === "int8" ? [Int8Array, "|i1"]
    : type.includes("ushort") || type.includes("uint16") || type === "unsigned short" || type === "unsigned short int" ? [Uint16Array, "<u2"]
    : type.includes("short") ? [Int16Array, "<i2"]
    : type.includes("uint") ? [Uint32Array, "<u4"]
    : type === "float" ? [Float32Array, "<f4"]
    : type === "double" ? [Float64Array, "<f8"]
    : [Int32Array, "<i4"];
  const nvox = sizes[0] * sizes[1] * sizes[2];
  const raw: Uint8Array = await n.decode(f, body, nvox * bpp);
  const read = n.sampleReader(type, raw, new DataView(raw.buffer, raw.byteOffset, raw.byteLength), String(f["endian"] ?? "little").toLowerCase() !== "big");
  const data = new kind[0](nvox);
  for (let i = 0; i < nvox; i++) data[i] = read(i * bpp);
  const geom = n.geometry(f);
  return { dims: sizes as [number, number, number], ijkToRAS: geom.ijkToRAS, data, dtype: kind[1], name: name.replace(/\.nrrd(\.gz)?$/i, "") };
}

async function convertInChild(folder: string, series: string, files: string[], opts: { outDir?: string; keepIfSplits?: number; addsAfter?: boolean; checkTry?: number }): Promise<Converted> {
  const answer = await runChild({ folder, series, files, outDir: opts.outDir, imageCheck: !isScratchFolder(folder), keepIfSplits: opts.keepIfSplits, addsAfter: opts.addsAfter, checkTry: opts.checkTry }, opts.outDir ?? `${folder.replace(/\/+$/, "")}/${COPY_FOLDER}`);
  if (answer.notAScan) throw new NotAScan(answer.notAScan);
  if (answer.kept) throw new SplitKept(answer.kept.before, answer.kept.after);
  if (!answer.ok) throw new Error(answer.error ?? "the converter gave no result");
  return answer.ok as Converted;
}

/** Runs one job in the converter's own program, which may write only into `writeTo`. */
async function runChild(job: Record<string, unknown>, writeTo: string): Promise<{ ok?: Converted; volume?: unknown; headers?: unknown; notAScan?: string; kept?: { before: number; after: number }; error?: string }> {
  // Started in the folder above its place, named relatively, so a comma in the path works (Ron 2026-12-12, "b"): core/server/write-place.ts.
  const wp = writePlace(writeTo);
  // A comma in the path of dcm2niix itself (Albula's own folder moved under one; critic 2026-12-13, finding 1).
  const rp = DCM2NIIX ? runPermission(DCM2NIIX) : undefined;
  const p = new Deno.Command(Deno.execPath(), {
    // It may read (the DICOM files, the reader, the extensions' hooks) and write only where the copy goes; no network,
    // no other programs.
    // dcm2niix (programs.ts) is the one program it may start, for the image check, writing only where the copy goes.
    args: ["run", "--no-check", "--frozen", "--v8-flags=--expose-gc", "--config", decodeURIComponent(SETTINGS.pathname), "--allow-read", "--allow-env",
      wp.flag, ...(rp ? [rp.flag] : []), decodeURIComponent(new URL(import.meta.url).pathname)],
    cwd: wp.cwd, ...(rp?.env ? { env: rp.env } : {}), stdin: "piped", stdout: "piped", stderr: "piped",
  }).spawn();
  children.add(p);
  const w = p.stdin.getWriter();
  await w.write(new TextEncoder().encode(JSON.stringify(realJob(job, wp.toReal))));
  await w.close();
  const out = await p.output().finally(() => children.delete(p));
  const text = new TextDecoder().decode(out.stdout).trim().split("\n").pop() ?? "";
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`the converter stopped without an answer: ${new TextDecoder().decode(out.stderr).trim().slice(-600)}`);
  }
}

/**
 * WHY A COPY COULD NOT BE MADE, IN WORDS THE PERSON CAN READ (the critics of stage 1 as a whole: the system's own messages,
 * with paths, reached the status line; a file that could not be read was told as a folder that could not be written). The
 * converter's program sends its errors as text, so they are told by their words. Anything else that holds a path or the
 * system's words is said as a failure, its text written to the log.
 */
export function inWords(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  const denied = e instanceof Deno.errors.PermissionDenied || e instanceof Deno.errors.NotCapable || /Permission denied|os error 13\b|Operation not permitted|os error 1\b|Requires (read|write) access/i.test(text);
  if (denied && /\b(readfile|readdir|stat|lstat|realpath)\b|Requires read access/i.test(text)) return "a file of the series cannot be read (Albula is not allowed to)";
  if (denied || /Read-only file system|os error 30\b/i.test(text)) return "the database's folder cannot be written";
  if (e instanceof Deno.errors.NotFound || /No such file or directory|os error 2\b/.test(text)) return "a file it needed is not there (a disk disconnected?)";
  if (/No space left on device|os error 28\b/i.test(text)) return "the disk is full";
  if (/Input\/output error|os error 5\b/i.test(text)) return "the disk could not be read or written (an input/output error)";
  if (/file:\/\/|'\/|'[A-Za-z]:\\|os error|stopped without an answer/i.test(text)) {
    console.error(`a working copy could not be made: ${text}`);
    return "the converter failed (the details are in Albula's log)";
  }
  return text;
}

/** The converter's programs running now, so the server can stop them when it quits (a program Deno starts outlives the one
 *  that started it: the critic of stage 1 as a whole, finding 6). */
const children = new Set<Deno.ChildProcess>();

/** Stops every converter program this server started (each stops its own dcm2niix: below). Their unfinished copies stay in
 *  their `.part-` folders, which Check removes. Called when the server quits. */
export function stopConverters(): void {
  for (const p of children) {
    // SIGTERM where there are signals, so the converter can stop dcm2niix first; on Windows the process is ended.
    try { p.kill(Deno.build.os === "windows" ? undefined : "SIGTERM"); } catch { /* gone */ }
  }
  children.clear();
}

if (import.meta.main) {
  // Stopped by the server (stopConverters): dcm2niix stopped first (image-check.ts stopChecks), then this program.
  if (Deno.build.os !== "windows") Deno.addSignalListener("SIGTERM", () => { stopChecks(); Deno.exit(143); });
  const job = JSON.parse(await new Response(Deno.stdin.readable).text()) as { folder: string; series: string; files: string[]; outDir?: string; imageCheck?: boolean; keepIfSplits?: number; addsAfter?: boolean; checkTry?: number; volumeFile?: string; id?: string; headersOf?: { folder: string; series: string; files: string[] } };
  try {
    if (job.headersOf) console.log(JSON.stringify({ headers: await headersHere(job.headersOf.folder, job.headersOf.series, job.headersOf.files) }));
    else if (job.volumeFile) console.log(JSON.stringify({ volume: await copyHere(job.volumeFile, job.outDir!, job.id!) }));
    else console.log(JSON.stringify({ ok: await convertHere(job.folder, job.series, job.files, { outDir: job.outDir, imageCheck: job.imageCheck, keepIfSplits: job.keepIfSplits, addsAfter: job.addsAfter, checkTry: job.checkTry }) }));
  } catch (e) {
    console.log(JSON.stringify(e instanceof NotAScan ? { notAScan: e.message } : e instanceof SplitKept ? { kept: { before: e.before, after: e.after } } : { error: (e as Error).message }));
  }
}
