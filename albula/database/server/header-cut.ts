// WHERE A DICOM FILE'S HEADER ENDS AND ITS PIXEL DATA BEGINS (stage 1 of the single copy, piece 1;
// ONE-COPY-STAGE-1.md section 1, "The cut").
//
// The copy keeps every file's header exactly as written: its bytes from the start up to the pixel data element, the
// pixel data element's own tag, value type and length (for compressed data, the sizes of its fragments), and any bytes
// after it. This file finds those places. Neither dcmjs (it wants the whole file and rewrites it) nor dicom-head.ts
// (tolerant by design: a short or odd file gives fewer elements) says where they are, so this is a walker of its own,
// and a STRICT one: a file it cannot walk to the end is REFUSED with the reason, never kept whole by default (Ron's
// files stay for such a series, stage 4).
//
// What it reads: the file meta group (always explicit value types, little endian); then the data set in the file's
// transfer syntax: explicit or implicit value types, little endian, or explicit big endian; sequences and items of
// defined and undefined length, at any depth; a value of type UN with undefined length read as implicit little endian,
// as the standard says. It stops at the first top-level pixel element: (7FE0,0010) Pixel Data, (7FE0,0008) Float Pixel
// Data or (7FE0,0009) Double Float Pixel Data.
//
// Kept whole (no cut): a file with no pixel element that is not an image (a report, a physiology recording: it names
// its SOP class and carries no image dimensions), and a file whose data set is deflated (1.2.840.10008.1.2.1.99, and the
// JPIP referenced deflate syntaxes 1.2.840.10008.1.2.4.95 and .4.205, PS3.5 A.7 and A.12): its bytes after the meta
// group are one compressed stream. A file with no pixel element that has an image's dimensions (Rows, Columns), names no
// SOP class, or holds nothing is REFUSED: an image cut short or damaged is never "no pixel data" (critic of piece 1,
// finding 1).
//
// Checked: against pydicom on the test files and, read only, on every file of the six databases
// (qa/ in version 2's folder, 2026-12-10-header-cut-sweep/); and by construction, kept bytes + the pixel element's header + its value
// (its length, or its items to the sequence's end) + the bytes after = the file's size.

export const DEFLATED = "1.2.840.10008.1.2.1.99";
/** Transfer syntaxes whose whole data set is one deflated stream (PS3.5 A.5, A.7, A.12). */
const WHOLE_STREAM = new Set([DEFLATED, "1.2.840.10008.1.2.4.95", "1.2.840.10008.1.2.4.205"]);
const IMPLICIT_LE = "1.2.840.10008.1.2";
const EXPLICIT_BE = "1.2.840.10008.1.2.2";

/** Explicit value types whose length takes four bytes after two reserved ones (PS3.5 7.1.2). */
const LONG_VR = new Set(["OB", "OD", "OF", "OL", "OV", "OW", "SQ", "SV", "UC", "UN", "UR", "UT", "UV"]);
/** How many sequences may nest inside one another before the file is refused (a guard against a damaged or hostile
 *  file, not a limit any scanner reaches: the deepest in the six databases is 7, measured by the critic of piece 1). */
const MAX_DEPTH = 64;
const UNDEFINED = 0xffffffff;
const PIXEL_TAGS = new Set([0x7fe00010, 0x7fe00008, 0x7fe00009]);

export interface PixelElement {
  /** "7FE00010", "7FE00008" or "7FE00009". */
  tag: string;
  /** The element's value type as written, or "" in a file with implicit value types. */
  vr: string;
  /** Bytes of the element's own header: tag, value type, length (8 or 12). */
  headerBytes: number;
  /** The value's length; undefined for encapsulated (compressed) data, whose length is "undefined". */
  length?: number;
  /** Encapsulated data: the length of each item, the basic offset table first (often 0), in file order. */
  fragments?: number[];
  /** The offset just after the element (after the sequence delimiter, for encapsulated data). */
  end: number;
}

export type Cut =
  | {
    kind: "cut";
    transferSyntax: string;
    /** Bytes [0, headerEnd) are kept as written: everything up to the pixel element's tag. */
    headerEnd: number;
    pixel: PixelElement;
    /** Bytes after the pixel element (padding, or elements a writer put after it), kept as written. */
    trailing: number;
  }
  | { kind: "whole"; transferSyntax: string; why: "no pixel data" | "deflated" }
  // ("no pixel data" only for a file that is not an image: see above.)
  | { kind: "refused"; why: string };

class Refuse extends Error {}

/** Where the file's header ends. Never throws: a file it cannot walk is { kind: "refused", why }. */
export function cutHeader(file: Uint8Array): Cut {
  try {
    return walk(file);
  } catch (e) {
    if (e instanceof Refuse) return { kind: "refused", why: e.message };
    return { kind: "refused", why: `walker error: ${(e as Error).message}` };
  }
}

function walk(b: Uint8Array): Cut {
  const n = b.byteLength;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const need = (p: number, k: number, what: string) => {
    if (p + k > n) throw new Refuse(`the file ends inside ${what} (at byte ${p}, ${k} bytes needed, ${n - p} left)`);
  };
  const ascii = (p: number, k: number) => String.fromCharCode(...b.subarray(p, p + k));

  // The meta group: after the 128-byte preamble and "DICM", or at the start of a file written without a preamble.
  let pos = 0;
  if (n >= 132 && ascii(128, 4) === "DICM") pos = 132;
  let syntax: string | undefined;
  const metaStart = pos;
  while (pos + 8 <= n && dv.getUint16(pos, true) === 0x0002) {
    const elem = dv.getUint16(pos + 2, true);
    const vr = ascii(pos + 4, 2);
    if (!/^[A-Z]{2}$/.test(vr)) throw new Refuse(`the file meta group has an element without a value type at byte ${pos}`);
    let hdr = 8, len: number;
    if (LONG_VR.has(vr)) { need(pos, 12, "a meta element's header"); len = dv.getUint32(pos + 8, true); hdr = 12; }
    else len = dv.getUint16(pos + 6, true);
    if (len === UNDEFINED) throw new Refuse(`a meta element of undefined length at byte ${pos}`);
    need(pos + hdr, len, "a meta element's value");
    if (elem === 0x0010) syntax = ascii(pos + hdr, len).replace(/[\0 ]+$/, "");
    pos += hdr + len;
  }
  if (pos === 132 && metaStart === 132) {
    // "DICM" with no meta group after it: not a file this walker knows.
    throw new Refuse("no file meta group after the DICM marker");
  }
  if (syntax === undefined) {
    if (pos !== metaStart) throw new Refuse("the file meta group has no transfer syntax (0002,0010)");
    // No meta group at all (an old file, a bare data set): implicit little endian unless the
    // first element carries a value type (pydicom guesses the same way, and also tries big endian; this walker does not).
    syntax = n >= 6 && /^[A-Z]{2}$/.test(ascii(pos + 4, 2)) ? "1.2.840.10008.1.2.1" : IMPLICIT_LE;
  }
  if (WHOLE_STREAM.has(syntax)) return { kind: "whole", transferSyntax: syntax, why: "deflated" };
  if (pos >= n) throw new Refuse(n === 0 ? "the file is empty" : "the file holds no data set after its meta group");
  const explicit = syntax !== IMPLICIT_LE;
  const little = syntax !== EXPLICIT_BE;

  // One element's header at p, in the given encoding: tag, value type, length, header size.
  type Head = { tag: number; vr: string; len: number; hdr: number };
  const head = (p: number, exp: boolean, le: boolean): Head => {
    need(p, 8, "an element's header");
    const g = dv.getUint16(p, le), e = dv.getUint16(p + 2, le);
    const tag = (g << 16 | e) >>> 0;
    // Items and delimiters carry no value type, whatever the syntax.
    if (g === 0xfffe) return { tag, vr: "", len: dv.getUint32(p + 4, le), hdr: 8 };
    if (!exp) return { tag, vr: "", len: dv.getUint32(p + 4, le), hdr: 8 };
    const vr = ascii(p + 4, 2);
    if (!/^[A-Z]{2}$/.test(vr)) throw new Refuse(`no value type where one is expected, element (${hex(g)},${hex(e)}) at byte ${p}`);
    if (LONG_VR.has(vr)) { need(p, 12, "an element's header"); return { tag, vr, len: dv.getUint32(p + 8, le), hdr: 12 }; }
    return { tag, vr, len: dv.getUint16(p + 6, le), hdr: 8 };
  };

  // The items of a sequence of undefined length starting at p, up to and past its delimiter.
  const sequence = (p: number, exp: boolean, le: boolean, depth: number): number => {
    if (depth > MAX_DEPTH) throw new Refuse(`sequences nested deeper than ${MAX_DEPTH}`);
    for (;;) {
      const h = head(p, false, le);
      if (h.tag === 0xfffee0dd) return p + 8;
      if (h.tag !== 0xfffee000) throw new Refuse(`expected an item or the sequence's end at byte ${p}, found (${hex(h.tag >>> 16)},${hex(h.tag & 0xffff)})`);
      if (h.len === UNDEFINED) p = itemElements(p + 8, exp, le, depth);
      else { need(p + 8, h.len, "an item"); p += 8 + h.len; }
    }
  };
  // The elements of an item of undefined length starting at p, up to and past the item's delimiter.
  const itemElements = (p: number, exp: boolean, le: boolean, depth: number): number => {
    for (;;) {
      const h = head(p, exp, le);
      if (h.tag === 0xfffee00d) return p + 8;
      p = element(p, h, exp, le, depth);
    }
  };
  // Past one (non-pixel) element at p whose header is h.
  const element = (p: number, h: Head, exp: boolean, le: boolean, depth: number): number => {
    if (h.len !== UNDEFINED) { need(p + h.hdr, h.len, `the value of (${hex(h.tag >>> 16)},${hex(h.tag & 0xffff)})`); return p + h.hdr + h.len; }
    // Undefined length: a sequence (SQ, or any element in an implicit file), or UN holding one in implicit little endian.
    if (h.vr === "UN") return sequence(p + h.hdr, false, true, depth + 1);
    if (h.vr === "" || h.vr === "SQ") return sequence(p + h.hdr, exp, le, depth + 1);
    // OB / OW of undefined length outside the pixel data: encapsulated like pixel data; its items have defined lengths.
    if (h.vr === "OB" || h.vr === "OW") return sequence(p + h.hdr, exp, le, depth + 1);
    throw new Refuse(`(${hex(h.tag >>> 16)},${hex(h.tag & 0xffff)}) ${h.vr} of undefined length at byte ${p}`);
  };

  // The data set, top level, up to the first pixel element; whether it names a SOP class and an image's dimensions.
  let sopClass = false, imageSize = false;
  while (pos < n) {
    const h = head(pos, explicit, little);
    if (h.tag === 0x00080016 && h.len > 0) sopClass = true;
    if ((h.tag === 0x00280010 || h.tag === 0x00280011) && h.len > 0) imageSize = true;
    if (h.tag >>> 16 === 0xfffe) throw new Refuse(`an item or delimiter at the top level, byte ${pos}`);
    if (PIXEL_TAGS.has(h.tag)) {
      const headerEnd = pos;
      const tag = (hex(h.tag >>> 16) + hex(h.tag & 0xffff));
      if (h.len !== UNDEFINED) {
        need(pos + h.hdr, h.len, "the pixel data");
        const end = pos + h.hdr + h.len;
        return { kind: "cut", transferSyntax: syntax, headerEnd, pixel: { tag, vr: h.vr, headerBytes: h.hdr, length: h.len, end }, trailing: n - end };
      }
      // Encapsulated: items of defined length (the offset table, then the fragments) up to the sequence delimiter.
      const fragments: number[] = [];
      let p = pos + h.hdr;
      for (;;) {
        const it = head(p, false, little);
        if (it.tag === 0xfffee0dd) { p += 8; break; }
        if (it.tag !== 0xfffee000) throw new Refuse(`expected a fragment of the pixel data at byte ${p}`);
        if (it.len === UNDEFINED) throw new Refuse(`a pixel data fragment of undefined length at byte ${p}`);
        need(p + 8, it.len, "a pixel data fragment");
        fragments.push(it.len);
        p += 8 + it.len;
      }
      return { kind: "cut", transferSyntax: syntax, headerEnd, pixel: { tag, vr: h.vr, headerBytes: h.hdr, fragments, end: p }, trailing: n - p };
    }
    pos = element(pos, h, explicit, little, 0);
  }
  if (pos !== n) throw new Refuse(`the last element runs past the end of the file`);
  if (imageSize) throw new Refuse("an image's dimensions (Rows, Columns) but no pixel data: the file may be cut short or damaged");
  if (!sopClass) throw new Refuse("no pixel data and no SOP class: not a DICOM object this walker can name");
  return { kind: "whole", transferSyntax: syntax, why: "no pixel data" };
}

const hex = (v: number) => v.toString(16).toUpperCase().padStart(4, "0");

/**
 * THE CUT CHECKED AGAINST THE FILE'S OWN BYTES (critic of piece 1, finding 2: summing the walker's own numbers could not
 * fail). At the cut, the bytes are the pixel element's tag in the file's byte order, and its length field says the
 * recorded length (or "undefined" for fragments); each fragment's item header follows where the one before ends, with
 * the recorded length; the sequence's end follows the last; and the kept bytes, the pixel element and the bytes after
 * come to the file's size. A check that can fail, run on every cut the converter keeps.
 */
export function cutAddsUp(c: Cut, file: Uint8Array): boolean {
  if (c.kind !== "cut") return true;
  const n = file.byteLength;
  const dv = new DataView(file.buffer, file.byteOffset, n);
  const le = c.transferSyntax !== EXPLICIT_BE;
  const at = c.headerEnd;
  if (at + c.pixel.headerBytes > n) return false;
  const tag = hex(dv.getUint16(at, le)) + hex(dv.getUint16(at + 2, le));
  if (tag !== c.pixel.tag) return false;
  const lenAt = c.pixel.headerBytes === 12 ? at + 8 : at + 4;
  const len = dv.getUint32(lenAt, le);
  let end: number;
  if (c.pixel.length !== undefined) {
    if (len !== c.pixel.length) return false;
    end = at + c.pixel.headerBytes + len;
  } else {
    if (len !== UNDEFINED || !c.pixel.fragments) return false;
    let p = at + c.pixel.headerBytes;
    for (const f of c.pixel.fragments) {
      if (p + 8 > n || dv.getUint16(p, true) !== 0xfffe || dv.getUint16(p + 2, true) !== 0xe000 || dv.getUint32(p + 4, true) !== f) return false;
      p += 8 + f;
    }
    if (p + 8 > n || dv.getUint16(p, true) !== 0xfffe || dv.getUint16(p + 2, true) !== 0xe0dd) return false;
    end = p + 8;
  }
  return end === c.pixel.end && end + c.trailing === n;
}
