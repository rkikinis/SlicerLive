// DICOM PICTURES: instances that are images but not slices (Albula version 2, step 7 piece 3, 2026-11-27; version 1's
// logic/readers/dicom-picture.ts at the branch v1, its rules unchanged). Runs in Deno, in the I/O module, which holds the
// DICOM library. A Siemens gated CT writes its ECG documentation as RGB secondary captures ("CT_SOM ECGDOC": the trace,
// the beats it used marked in green) in a series named "ECG " + the reconstruction's own description. They have no image
// plane, so the slice reader rightly refuses them; this reads them as what they are: pixels to look at, in instance order.
//
// Uncompressed 8-bit only, RGB (interleaved or planar) or one-sample gray. Anything else is skipped and named in `skipped`,
// as the slice reader does.

import { dicomIO } from "./dicom-io.ts";

export interface Picture {
  width: number;
  height: number;
  /** RGBA, row-major, alpha 255: what a canvas wants. */
  rgba: Uint8Array;
  instanceNumber?: number;
}

const num = (v: unknown, d = 0) => { const n = Array.isArray(v) ? Number(v[0]) : Number(v); return Number.isFinite(n) ? n : d; };

/** The pictures among the files `files` (full paths), in instance order; `skipped` says why the others were not. */
export async function readPictures(files: readonly string[]): Promise<{ pictures: Picture[]; skipped: string[] }> {
  const dcm = dicomIO();
  const pictures: Picture[] = [];
  const skipped: string[] = [];
  for (const f of files) {
    let ds: Record<string, unknown>;
    let meta: Record<string, unknown> = {};
    try {
      const bytes = await Deno.readFile(f);
      const parsed = dcm.readFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      ds = dcm.naturalize(parsed.dict);
      meta = dcm.naturalize(parsed.meta);
    } catch (e) { skipped.push(`unreadable (${(e as Error).message.slice(0, 60)})`); continue; }
    const r = pictureFromDataset(ds, String(meta.TransferSyntaxUID ?? ""));
    if (typeof r === "string") skipped.push(r); else pictures.push(r);
  }
  pictures.sort((a, b) => (a.instanceNumber ?? 0) - (b.instanceNumber ?? 0));
  return { pictures, skipped };
}

/** The pure part: a naturalized dataset to RGBA, or the reason it is not a picture this reads. */
export function pictureFromDataset(ds: Record<string, unknown>, transferSyntax = ""): Picture | string {
  let pd = ds.PixelData as ArrayBuffer | ArrayBuffer[] | undefined;
  if (Array.isArray(pd)) pd = pd[0];
  if (!pd) return "no pixel data (not an image object)";
  const width = num(ds.Columns), height = num(ds.Rows);
  const samples = num(ds.SamplesPerPixel, 1);
  const bits = num(ds.BitsAllocated, 8);
  if (bits !== 8) return `${bits}-bit samples (only 8-bit pictures are read)`;
  if (samples !== 1 && samples !== 3) return `${samples} samples per pixel`;
  const expected = width * height * samples;
  if (pd.byteLength < expected) {
    return transferSyntax && transferSyntax !== "1.2.840.10008.1.2" && transferSyntax !== "1.2.840.10008.1.2.1"
      ? `compressed pixel data this application cannot decode (transfer syntax ${transferSyntax})`
      : "pixel data shorter than the image it declares";
  }
  const src = new Uint8Array(pd, 0, expected);
  const rgba = new Uint8Array(width * height * 4);
  const n = width * height;
  const planar = num(ds.PlanarConfiguration, 0) === 1;
  const inverted = String(ds.PhotometricInterpretation ?? "") === "MONOCHROME1";
  for (let i = 0; i < n; i++) {
    let r: number, g: number, b: number;
    if (samples === 1) { r = g = b = inverted ? 255 - src[i] : src[i]; }
    else if (planar) { r = src[i]; g = src[n + i]; b = src[2 * n + i]; }
    else { r = src[3 * i]; g = src[3 * i + 1]; b = src[3 * i + 2]; }
    rgba[4 * i] = r; rgba[4 * i + 1] = g; rgba[4 * i + 2] = b; rgba[4 * i + 3] = 255;
  }
  return { width, height, rgba, ...(ds.InstanceNumber != null ? { instanceNumber: num(ds.InstanceNumber) } : {}) };
}
