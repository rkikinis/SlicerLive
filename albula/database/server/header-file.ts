// THE COPY'S HEADER FILE: EVERY DICOM FILE'S HEADER, EXACTLY AS WRITTEN (stage 1 of the single copy, piece 2;
// ONE-COPY-STAGE-1.md section 1). One file in the copy's folder, `<series>.zarr/dicom-headers.zst`, beside
// the arrays, so it goes wherever the copy goes.
//
// For every file of the series the database lists (a multi-frame file is one entry), including files the reader skips:
//   - the file's bytes from its start up to the pixel element, as written (header-cut.ts finds the place);
//   - the pixel element's own header bytes (tag, value type, length), and for compressed data the length of each item;
//   - any bytes after the pixel data;
//   - its name in the database, size, SHA-256 of the whole file, transfer syntax, and its SOP Instance UID as read from
//     the kept bytes;
//   - a file with no pixel data, or with a deflated data set, kept whole;
//   - a file the walker refuses: its entry says why, nothing is kept, and the header file says it is not complete.
// What it does not keep: the pixel values (the copy holds them as voxels) and, for compressed files, the compressed
// picture (a file written from the copy later is a new, uncompressed file; the SHA-256 is a record, not a check a rebuild
// can pass).
//
// Its layout: zstd level 3 of [4 bytes: the index's length, little endian][the index, JSON in UTF-8][the kept bytes]. The
// index names the format and its version, the series, and one entry per file with the offsets of its parts in the kept
// bytes. Its SHA-256 and format version are in the copy's group record (`albula.headers`) and are checked whenever the
// copy is checked (check.ts).

import * as zlib from "node:zlib";
import { cutAddsUp, cutHeader, DEFLATED } from "./header-cut.ts";
import { readDicomHead } from "./dicom-head.ts";

export const HEADERS_FILE = "dicom-headers.zst";
export const HEADERS_FORMAT = "albula-dicom-headers";
/** The header file's own layout version; moves when its index or parts change. */
export const HEADERS_VERSION = 1;
const ZSTD_LEVEL = 3;

/** A part of the kept bytes: [offset, length]. */
type Span = [number, number];

export interface HeaderEntry {
  /** The file's name as the database lists it (relative to the database folder). */
  name: string;
  /** SOP Instance UID, read from the kept bytes; "" when the file has none or was refused. */
  sop: string;
  size: number;
  /** SHA-256 of the whole file, hex. */
  sha256: string;
  transferSyntax: string;
  /** "cut": header, pixel element's header, items and bytes after kept; "whole": the whole file kept; "refused": nothing
   *  kept, `why` says why; "missing": the file was not on disk when the copy was made. */
  kind: "cut" | "whole" | "refused" | "missing";
  why?: string;
  /** cut: the bytes before the pixel element. whole: the whole file. */
  kept?: Span;
  pixel?: {
    tag: string;
    vr: string;
    /** The pixel element's own header bytes (8 or 12), as written. */
    header: Span;
    /** Its value's length; absent for encapsulated data. */
    length?: number;
    /** Encapsulated data: each item's length, the offset table first. */
    fragments?: number[];
  };
  /** cut: the bytes after the pixel element, when there are any. */
  after?: Span;
}

export interface HeaderIndex {
  format: typeof HEADERS_FORMAT;
  version: number;
  series: string;
  /** True when every listed file's header was kept (cut or whole); false when any was refused or not read. It says
   *  nothing of images: a copy may leave images out (its group's `leftOut`, `notHeld`) and still be complete here. */
  complete: boolean;
  files: HeaderEntry[];
}

/** What the group record keeps about the header file (`albula.headers`). */
export interface HeadersRecord {
  file: typeof HEADERS_FILE;
  format: typeof HEADERS_FORMAT;
  version: number;
  sha256: string;
  bytes: number;
  files: number;
  complete: boolean;
  /** How many files were refused or missing, when any. */
  notKept?: number;
}

const zstd = (b: Uint8Array) =>
  new Uint8Array((zlib as unknown as { zstdCompressSync(b: Uint8Array, o: unknown): Uint8Array }).zstdCompressSync(b, { params: { [(zlib.constants as Record<string, number>).ZSTD_c_compressionLevel]: ZSTD_LEVEL } }));
const unzstd = (b: Uint8Array) => new Uint8Array((zlib as unknown as { zstdDecompressSync(b: Uint8Array): Uint8Array }).zstdDecompressSync(b));
export const sha256Hex = async (b: Uint8Array) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", b as Uint8Array<ArrayBuffer>))].map((x) => x.toString(16).padStart(2, "0")).join("");

/**
 * The header file of a series, from its files' bytes (each name once; `bytes` undefined for a file not on disk). Returns
 * the packed file and the record for the group. Checks what it can before giving it back: every cut adds up to its
 * file's size, and the packed file read back gives each file's kept bytes exactly (`checkHeaderFile`).
 */
export async function makeHeaderFile(series: string, files: { name: string; bytes?: Uint8Array; unreadable?: string }[]): Promise<{ packed: Uint8Array; record: HeadersRecord }> {
  const parts: Uint8Array[] = [];
  let at = 0;
  const keep = (b: Uint8Array): Span => { parts.push(b); const s: Span = [at, b.byteLength]; at += b.byteLength; return s; };
  const entries: HeaderEntry[] = [];
  const seen = new Set<string>();
  for (const f of files) {
    if (seen.has(f.name)) continue;
    seen.add(f.name);
    // Not read: missing, or on disk but unreadable (critic of piece 2, finding 1: an unreadable file was called missing).
    if (!f.bytes) { entries.push({ name: f.name, sop: "", size: 0, sha256: "", transferSyntax: "", kind: "missing", why: f.unreadable ? `could not be read: ${f.unreadable}` : "not on disk when the copy was made" }); continue; }
    const b = f.bytes;
    const base = { name: f.name, size: b.byteLength, sha256: await sha256Hex(b) };
    const c = cutHeader(b);
    if (c.kind === "refused") { entries.push({ ...base, sop: "", transferSyntax: "", kind: "refused", why: c.why }); continue; }
    if (c.kind === "whole") {
      entries.push({ ...base, sop: sopOf(b), transferSyntax: c.transferSyntax, kind: "whole", why: c.why, kept: keep(b) });
      continue;
    }
    // A cut the file's own bytes do not bear out: that file refused, not the whole copy (critic of piece 2, finding 5).
    if (!cutAddsUp(c, b)) { entries.push({ ...base, sop: "", transferSyntax: c.transferSyntax, kind: "refused", why: "the walker's cut does not agree with the file's own bytes" }); continue; }
    const head = b.subarray(0, c.headerEnd);
    entries.push({
      ...base,
      sop: sopOf(head),
      transferSyntax: c.transferSyntax,
      kind: "cut",
      kept: keep(head),
      pixel: {
        tag: c.pixel.tag,
        vr: c.pixel.vr,
        header: keep(b.subarray(c.headerEnd, c.headerEnd + c.pixel.headerBytes)),
        ...(c.pixel.length !== undefined ? { length: c.pixel.length } : { fragments: c.pixel.fragments }),
      },
      ...(c.trailing ? { after: keep(b.subarray(c.pixel.end)) } : {}),
    });
  }
  const notKept = entries.filter((e) => e.kind === "refused" || e.kind === "missing").length;
  const index: HeaderIndex = { format: HEADERS_FORMAT, version: HEADERS_VERSION, series, complete: notKept === 0, files: entries };
  const json = new TextEncoder().encode(JSON.stringify(index));
  const raw = new Uint8Array(4 + json.byteLength + at);
  new DataView(raw.buffer).setUint32(0, json.byteLength, true);
  raw.set(json, 4);
  let p = 4 + json.byteLength;
  for (const part of parts) { raw.set(part, p); p += part.byteLength; }
  const packed = zstd(raw);
  // Read back as any reader will: the same entries, and every file's kept bytes the file's own.
  const back = readHeaderFile(packed);
  if (JSON.stringify(back.index) !== JSON.stringify(index)) throw new Error(`${series}: the header file's index does not read back as written`);
  const byName = new Map(files.map((f) => [f.name, f.bytes]));
  for (const e of back.index.files) {
    const b = byName.get(e.name);
    if (!b || !e.kept) continue;
    const got = back.part(e.kept);
    const want = e.kind === "whole" ? b : b.subarray(0, e.kept[1]);
    if (!sameBytes(got, want)) throw new Error(`${series}: ${e.name}'s kept bytes do not read back as the file's own`);
  }
  return {
    packed,
    record: {
      file: HEADERS_FILE, format: HEADERS_FORMAT, version: HEADERS_VERSION, sha256: await sha256Hex(packed), bytes: packed.byteLength,
      files: entries.length, complete: notKept === 0, ...(notKept ? { notKept } : {}),
    },
  };
}

/** A header file unpacked: its index, and its kept bytes by span. Throws on a file that is not one. */
export function readHeaderFile(packed: Uint8Array): { index: HeaderIndex; part(s: Span): Uint8Array } {
  const raw = unzstd(packed);
  if (raw.byteLength < 4) throw new Error("not a header file: too short");
  const n = new DataView(raw.buffer, raw.byteOffset, raw.byteLength).getUint32(0, true);
  if (4 + n > raw.byteLength) throw new Error("not a header file: its index runs past the end");
  const index = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))) as HeaderIndex;
  if (index.format !== HEADERS_FORMAT) throw new Error(`not a header file: format "${index.format}"`);
  const blob = raw.subarray(4 + n);
  return { index, part: ([o, l]: Span) => blob.subarray(o, o + l) };
}

/** Is the copy's header file the one its group record names? Undefined when it is, else why not, in plain words. */
export async function headerFileDamage(copyFolder: string, rec: HeadersRecord): Promise<string | undefined> {
  const b = await Deno.readFile(`${copyFolder}/${rec.file}`).catch(() => undefined);
  if (!b) return "its header file is missing";
  if (b.byteLength !== rec.bytes) return `its header file has ${b.byteLength} bytes, its record says ${rec.bytes}`;
  if (await sha256Hex(b) !== rec.sha256) return "its header file is not the one its record names (SHA-256)";
  try { readHeaderFile(b); } catch (e) { return `its header file does not unpack (${(e as Error).message})`; }
  return undefined;
}

/** The SOP Instance UID: the data set's (0008,0018), else the meta group's copy of it, (0002,0003), which a big endian or
 *  deflated file also has in plain little endian (critic of piece 2, finding 3). */
function sopOf(b: Uint8Array): string {
  try {
    const h = readDicomHead(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    return h.get("00080018") || h.get("00020003") || "";
  } catch {
    return "";
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export { DEFLATED };
