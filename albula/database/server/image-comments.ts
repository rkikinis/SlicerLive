// THE SCENE'S DESCRIPTION IN ITS DICOM OBJECTS (step 5 piece 9; Ron, 2026-11-20: "Format: as much as meaningful in Dicom";
// the mockup mockups/save-as-descriptions-2026-11-20.html and its third critic, qa/2026-11-20-save-as-descriptions-mockup-3.md):
// Image Comments (0020,4000), the one standard field this Secondary Capture allows for it (Content Description and Document
// Title are not in its IOD; Series Description holds "Scene: <name>"). Every scene object holds dcmjs's "NOT FOR CLINICAL
// USE" there (render/vendor/dcmjs/dcmjs.es.js:15549; Steve Pieper's MRCOM writer passes no value of its own), and that
// stays first: the description follows it.
//
// Steve's writer (logic/mrcom/write.ts) is his and stays as it is, so the element is changed in the bytes it wrote: the
// file is walked element by element at its top level (Explicit VR Little Endian, the transfer syntax the writer pins) to
// where (0020,4000) is, or would be, and only that element is replaced. The parts are handed back separately, so a file of
// a gigabyte (Package…) is written in pieces and never copied whole. Since 2026-11-21 the same walk also puts the object's
// Series and Content date and time into local time (`sceneObjectParts`; the time rule; no offset added: see there).

import { momentOf } from "../../core/local-time.ts";

const WARNING = "NOT FOR CLINICAL USE";
const EXPLICIT_LE = "1.2.840.10008.1.2.1";
const LONG_VRS = new Set(["OB", "OD", "OF", "OL", "OV", "OW", "SQ", "SV", "UC", "UN", "UR", "UT", "UV"]);
const UNDEFINED = 0xffffffff;

/** The text Image Comments holds: what was there (the warning, when nothing was), then the description, if any. */
export function commentsText(before: string, description: string | undefined): string {
  const base = before.trim() || WARNING;
  const d = description?.trim();
  const text = d ? `${base}. ${d}` : base;
  // Image Comments (LT) holds up to 10,240 characters (critic 2026-11-21, piece 9, finding 7: a description from a scene's
  // file is not held to Albula's 1,000): a longer one is cut, said with "…".
  return text.length > LT_MOST ? `${text.slice(0, LT_MOST - 1)}…` : text;
}
const LT_MOST = 10240;

/** The file in three parts: everything before Image Comments, the new element, everything after (the old element left
 *  out). `description` empty or absent: the element as it was, or the warning alone when there was none. Throws, in words,
 *  on a file it cannot walk. (The scene's description alone; `sceneObjectParts` below does it with the times.) */
export function withImageComments(bytes: Uint8Array, description: string | undefined): { head: Uint8Array; element: Uint8Array; tail: Uint8Array } {
  const parts = rewrite(bytes, new Map([[COMMENTS, (before: string | undefined, charset: string) => commentsElement(before, description, charset)]]));
  return { head: parts[0], element: parts[1], tail: parts[2] ?? new Uint8Array(0) };
}

/** THE SCENE'S DICOM OBJECT FINISHED, as pieces to write one after the other: the description in Image Comments, and its
 *  times in local time (the time rule, 2026-11-21: workspace MODULE-DESIGN-RULES.md, Words; TIMES-SWEEP.md). dcmjs, under
 *  Steve's writer, writes Series and Content date and time in UTC (its own comment, "date and time in UTC";
 *  render/vendor/dcmjs/dcmjs.es.js:12855-12867, used at :15536-15541); the standard's dates and times are local, with
 *  Timezone Offset From UTC (0008,0201) saying the offset. The object is dated by its scene's save
 *  (`savedAt`), else each pair is read as UTC and written as the same moment, in this computer's local time, or in the
 *  zone the object states. WAITS ON dcmjs #507 (https://github.com/dcmjs-org/dcmjs/issues/507): when the vendored dcmjs
 *  carries its fix (a test in image-comments.test.ts says when), only the reading of dcmjs's own times as UTC goes; the
 *  dating by the save stays (a fixed dcmjs still stamps the moment of writing; its critic, 2026-11-21, finding 2). `zone` is for the tests (the offset in minutes east of UTC at a moment). */
export function sceneObjectParts(bytes: Uint8Array, description: string | undefined, opts: { savedAt?: string; zone?: (d: Date) => number } = {}): Uint8Array[] {
  const zone = opts.zone ?? ((d: Date) => -d.getTimezoneOffset());
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The two pairs as dcmjs wrote them, read first (a quick top-level look), so each element is written in one pass.
  const found = topLevelText(bytes, dv, [SERIES_DATE, SERIES_TIME, CONTENT_DATE, CONTENT_TIME, TIMEZONE_OFFSET]);
  const edits = new Map<number, (before: string | undefined, charset: string) => Uint8Array>();
  // AN OBJECT THAT STATES ITS OFFSET is taken at its word: its times are not moved (its critic, 2026-11-21, finding 3: a
  // dcmjs that writes local time and the offset would otherwise be moved twice).
  // WHEN THE SCENE WAS SAVED, when given (`savedAt`, its newest version's stored time): the object is dated by its save, not
  // by the moment the copy was written (a rename, a description or a rewrite would otherwise move the date to that day;
  // seen 2026-11-21, when the 26 older copies were rewritten).
  const stated = found.get(TIMEZONE_OFFSET)?.trim();
  const saved = momentOf(opts.savedAt);
  // In the zone the object states, when it states one (its critic, finding 1: a save time put into this computer's zone
  // under an object's "+0000" was five hours off); else this computer's.
  const statedMinutes = /^([+-])(\d\d)(\d\d)$/.exec(stated ?? "");
  const zoneOf = (d: Date) => statedMinutes ? (statedMinutes[1] === "-" ? -1 : 1) * (Number(statedMinutes[2]) * 60 + Number(statedMinutes[3])) : zone(d);
  for (const [dTag, tTag] of !isNaN(saved) || !stated ? [[SERIES_DATE, SERIES_TIME], [CONTENT_DATE, CONTENT_TIME]] : []) {
    const moment = !isNaN(saved) ? new Date(saved) : utcMoment(found.get(dTag), found.get(tTag));
    if (!moment) continue;
    const local = new Date(moment.getTime() + zoneOf(moment) * 60_000); // its UTC fields are the local ones
    const p = (n: number, w = 2) => String(n).padStart(w, "0");
    const date = `${local.getUTCFullYear()}${p(local.getUTCMonth() + 1)}${p(local.getUTCDate())}`;
    const frac = !isNaN(saved) ? "" : /\.(\d+)/.exec(found.get(tTag) ?? "")?.[1];
    const time = `${p(local.getUTCHours())}${p(local.getUTCMinutes())}${p(local.getUTCSeconds())}${frac ? `.${frac}` : ""}`;
    edits.set(dTag, () => shortElement(dTag, "DA", date));
    edits.set(tTag, () => shortElement(tTag, "TM", time));
  }
  // NO OFFSET IS ADDED: Timezone Offset From UTC covers every date and time in the object (PS3.3 Table C.12-1), and the
  // scene's object carries its scan's study date and time, in the scanner's zone, which the scan does not state (its critic,
  // 2026-11-21, finding 6: none of 40 sampled source files states one). Albula's times are put into local time all the same.
  edits.set(COMMENTS, (before, charset) => commentsElement(before, description, charset));
  return rewrite(bytes, edits);
}

const SERIES_DATE = 0x00080021, CONTENT_DATE = 0x00080023, SERIES_TIME = 0x00080031, CONTENT_TIME = 0x00080033;
const TIMEZONE_OFFSET = 0x00080201, COMMENTS = 0x00204000, CHARSET = 0x00080005;

/** A DICOM date and time read as UTC (dcmjs's); none when either is missing or not a date and time. */
function utcMoment(da: string | undefined, tm: string | undefined): Date | undefined {
  const d = /^(\d{4})(\d\d)(\d\d)$/.exec(da?.trim() ?? ""), t = /^(\d\d)(\d\d)?(\d\d)?(?:\.(\d{1,6}))?$/.exec(tm?.trim() ?? "");
  if (!d || !t) return undefined;
  const ms = t[4] ? Math.floor(Number(`0.${t[4]}`) * 1000) : 0;
  const at = new Date(Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +(t[2] ?? 0), +(t[3] ?? 0), ms));
  return isNaN(at.getTime()) ? undefined : at;
}

/** The Image Comments element: what was there (the warning, when nothing was), then the description, in the object's
 *  characters (Specific Character Set): UTF-8 under ISO_IR 192, which dcmjs writes; under any other only plain ASCII. */
function commentsElement(before: string | undefined, description: string | undefined, charset: string): Uint8Array {
  const text = commentsText(before ?? "", description);
  if (charset !== "ISO_IR 192" && /[^\x20-\x7e]/.test(text)) throw new Error(`the description has characters the scene's DICOM object cannot hold (its character set is ${charset || "the default"})`);
  return ltElement(0x0020, 0x4000, text);
}

/** Past the file meta group (always Explicit VR Little Endian), checking the transfer syntax: where the data set begins. */
function dataSetStart(bytes: Uint8Array, dv: DataView): number {
  const ascii = (at: number, n: number) => String.fromCharCode(...bytes.subarray(at, at + n));
  if (bytes.length < 132 || ascii(128, 4) !== "DICM") throw new Error("the scene's DICOM object has no DICOM header");
  let at = 132;
  let syntax = "";
  while (at + 8 <= bytes.length && dv.getUint16(at, true) === 0x0002) {
    const el = readHeader(dv, bytes, at);
    if (dv.getUint16(at + 2, true) === 0x0010) syntax = new TextDecoder().decode(bytes.subarray(el.value, el.value + el.length)).replace(/[\0 ]+$/, "");
    at = el.value + el.length;
  }
  if (syntax !== EXPLICIT_LE) throw new Error(`the scene's DICOM object is in transfer syntax ${syntax || "(none)"}, not Explicit VR Little Endian`);
  return at;
}

const tagAt = (dv: DataView, at: number) => dv.getUint16(at, true) * 0x10000 + dv.getUint16(at + 2, true);

/** The text of some top-level elements (the walk stops past the last asked for). */
function topLevelText(bytes: Uint8Array, dv: DataView, tags: number[]): Map<number, string> {
  const out = new Map<number, string>();
  const last = Math.max(...tags);
  let at = dataSetStart(bytes, dv);
  while (at + 8 <= bytes.length) {
    const tag = tagAt(dv, at);
    if (tag > last) break;
    const el = readHeader(dv, bytes, at);
    if (tags.includes(tag)) out.set(tag, new TextDecoder().decode(bytes.subarray(el.value, el.value + el.length)));
    at = el.length === UNDEFINED ? skipUndefined(dv, bytes, el.value) : el.value + el.length;
  }
  return out;
}

/** The file with some top-level elements replaced, or put in their place in tag order when absent: the pieces to write in
 *  order (the unchanged runs are views of `bytes`, never copies). Each edit is given the old value, if any, and the
 *  character set. */
function rewrite(bytes: Uint8Array, edits: Map<number, (before: string | undefined, charset: string) => Uint8Array>): Uint8Array[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pending = [...edits.keys()].sort((a, b) => a - b);
  const parts: Uint8Array[] = [];
  let from = 0, charset = "";
  let at = dataSetStart(bytes, dv);
  while (pending.length && at + 8 <= bytes.length) {
    const tag = tagAt(dv, at);
    if (tag >= pending[0]) {
      const want = pending.shift()!;
      let before: string | undefined, end = at;
      if (tag === want) {
        const el = readHeader(dv, bytes, at);
        before = new TextDecoder().decode(bytes.subarray(el.value, el.value + el.length));
        end = el.value + el.length;
      }
      parts.push(bytes.subarray(from, at), edits.get(want)!(before, charset));
      from = at = end;
      continue;
    }
    const el = readHeader(dv, bytes, at);
    if (tag === CHARSET) charset = new TextDecoder().decode(bytes.subarray(el.value, el.value + el.length)).trim().split("\\").filter(Boolean).pop() ?? "";
    at = el.length === UNDEFINED ? skipUndefined(dv, bytes, el.value) : el.value + el.length;
  }
  if (pending.length) throw new Error("the scene's DICOM object ended before its image comments' place");
  parts.push(bytes.subarray(from));
  return parts;
}

/** One element's header at `at` (Explicit VR Little Endian): where its value starts and how long it is. */
function readHeader(dv: DataView, bytes: Uint8Array, at: number): { value: number; length: number } {
  const vr = String.fromCharCode(bytes[at + 4], bytes[at + 5]);
  if (LONG_VRS.has(vr)) return { value: at + 12, length: dv.getUint32(at + 8, true) };
  if (!/^[A-Z]{2}$/.test(vr)) throw new Error(`the scene's DICOM object could not be read at byte ${at}`);
  return { value: at + 8, length: dv.getUint16(at + 6, true) };
}

/** Past a value of undefined length (a sequence, or encapsulated data): its items to the sequence delimiter. */
function skipUndefined(dv: DataView, bytes: Uint8Array, at: number): number {
  while (at + 8 <= bytes.length) {
    const group = dv.getUint16(at, true), element = dv.getUint16(at + 2, true), length = dv.getUint32(at + 4, true);
    if (group === 0xfffe && element === 0xe0dd) return at + 8;                 // the sequence's end
    if (group !== 0xfffe || element !== 0xe000) throw new Error(`the scene's DICOM object could not be read at byte ${at}`);
    at += 8;
    if (length !== UNDEFINED) { at += length; continue; }
    // An item of undefined length: its elements to the item delimiter.
    while (at + 8 <= bytes.length && !(dv.getUint16(at, true) === 0xfffe && dv.getUint16(at + 2, true) === 0xe00d)) {
      const el = readHeader(dv, bytes, at);
      at = el.length === UNDEFINED ? skipUndefined(dv, bytes, el.value) : el.value + el.length;
    }
    at += 8;
  }
  throw new Error("the scene's DICOM object ended inside a sequence");
}

/** A short text element (DA, TM, SH), padded with a space to an even length. */
function shortElement(tag: number, vr: "DA" | "TM" | "SH", text: string): Uint8Array {
  const value = new TextEncoder().encode(text.length % 2 ? `${text} ` : text);
  const out = new Uint8Array(8 + value.length);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, tag >>> 16, true);
  dv.setUint16(2, tag & 0xffff, true);
  out[4] = vr.charCodeAt(0); out[5] = vr.charCodeAt(1);
  dv.setUint16(6, value.length, true);
  out.set(value, 8);
  return out;
}

/** An LT element, padded with a space to an even length. */
function ltElement(group: number, element: number, text: string): Uint8Array {
  let value = new TextEncoder().encode(text);
  if (value.length % 2) value = new Uint8Array([...value, 0x20]);
  if (value.length > 0xfffe) throw new Error("the description is too long for the scene's DICOM object");
  const out = new Uint8Array(8 + value.length);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, group, true);
  dv.setUint16(2, element, true);
  out[4] = 0x4c; out[5] = 0x54; // "LT"
  dv.setUint16(6, value.length, true);
  out.set(value, 8);
  return out;
}

/** The pieces as one array (for a small object, kept whole anyway). */
export function joined(p: { head: Uint8Array; element: Uint8Array; tail: Uint8Array } | Uint8Array[]): Uint8Array {
  const list = Array.isArray(p) ? p : [p.head, p.element, p.tail];
  const out = new Uint8Array(list.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of list) { out.set(x, at); at += x.length; }
  return out;
}
