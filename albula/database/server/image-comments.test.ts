// The scene's description in its DICOM object's Image Comments (step 5 piece 9; image-comments.ts), on a file built by hand:
// a sequence of undefined length before the element holds an item with its own (0020,4000), which must be passed over.

import { assert, assertEquals, assertThrows } from "jsr:@std/assert";
import { commentsText, joined, sceneObjectParts, withImageComments } from "./image-comments.ts";

const enc = new TextEncoder();
const u16 = (n: number) => [n & 0xff, n >> 8];
const u32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const even = (b: number[]) => b.length % 2 ? [...b, 0x20] : b;
const short = (g: number, e: number, vr: string, value: number[]) => { const v = even(value); return [...u16(g), ...u16(e), ...enc.encode(vr), ...u16(v.length), ...v]; };
const text = (s: string) => [...enc.encode(s)];

function file(o: { syntax?: string; charset?: string; comments?: string; times?: [string, string]; offset?: string } = {}): Uint8Array {
  const syntax = text(o.syntax ?? "1.2.840.10008.1.2.1");
  if (syntax.length % 2) syntax.push(0);
  const meta = short(0x0002, 0x0010, "UI", syntax);
  const nested = short(0x0020, 0x4000, "LT", text("INSIDE THE SEQUENCE"));
  const sequence = [...u16(0x0008), ...u16(0x1115), ...enc.encode("SQ"), 0, 0, ...u32(0xffffffff),
    ...u16(0xfffe), ...u16(0xe000), ...u32(0xffffffff), ...nested, ...u16(0xfffe), ...u16(0xe00d), ...u32(0),
    ...u16(0xfffe), ...u16(0xe0dd), ...u32(0)];
  const body = [
    ...short(0x0008, 0x0005, "CS", text(o.charset ?? "ISO_IR 192")),
    ...(o.times ? [...short(0x0008, 0x0021, "DA", text(o.times[0])), ...short(0x0008, 0x0023, "DA", text(o.times[0])),
      ...short(0x0008, 0x0031, "TM", text(o.times[1])), ...short(0x0008, 0x0033, "TM", text(o.times[1]))] : []),
    ...(o.offset ? short(0x0008, 0x0201, "SH", text(o.offset)) : []),
    ...sequence,
    ...short(0x0020, 0x000d, "UI", text("1.2.3")),
    ...(o.comments !== undefined ? short(0x0020, 0x4000, "LT", text(o.comments)) : []),
    ...short(0x0028, 0x0010, "US", u16(4)),
  ];
  return new Uint8Array([...new Array(128).fill(0), ...enc.encode("DICM"), ...meta, ...body]);
}

/** The value of the top-level (0020,4000) in the parts' result, and the bytes around it. */
function look(bytes: Uint8Array, description?: string) {
  const p = withImageComments(bytes, description);
  const all = joined(p);
  const len = p.element[6] + p.element[7] * 256;
  return { all, p, value: new TextDecoder().decode(p.element.subarray(8, 8 + len)).trimEnd() };
}

Deno.test("image comments: the description follows NOT FOR CLINICAL USE, which stays first; only that element changes; the same element inside a sequence is passed over", () => {
  const before = file({ comments: "NOT FOR CLINICAL USE" });
  const r = look(before, "Right kidney tumor, with arteries and veins");
  assertEquals(r.value, "NOT FOR CLINICAL USE. Right kidney tumor, with arteries and veins");
  // Everything before and after the element is as it was: the same file without it is the head and the tail.
  const last = short(0x0028, 0x0010, "US", u16(4));
  const without = file();
  assertEquals([...r.p.head], [...without.subarray(0, without.length - last.length)]);
  assertEquals([...r.p.tail], last);
  assert(new TextDecoder().decode(r.all).includes("INSIDE THE SEQUENCE"), "the nested element is untouched");
  // With no description, the file as it was (the copy is always written fresh from Steve's writer, so a description taken
  // away leaves the warning alone).
  assertEquals([...joined(withImageComments(before, undefined))], [...before]);
});

Deno.test("image comments: none there yet gets the warning first; non-ASCII text under UTF-8; refused in words where the file cannot hold it", () => {
  assertEquals(look(file(), "Tumeur à droite").value, "NOT FOR CLINICAL USE. Tumeur à droite");
  assertEquals(look(file({ comments: "" }), "").value, "NOT FOR CLINICAL USE");
  assertThrows(() => withImageComments(file({ charset: "ISO_IR 100", comments: "NOT FOR CLINICAL USE" }), "Tumeur à droite"), Error, "cannot hold");
  assertEquals(look(file({ charset: "ISO_IR 100", comments: "NOT FOR CLINICAL USE" }), "Plain text").value, "NOT FOR CLINICAL USE. Plain text");
  assertThrows(() => withImageComments(file({ syntax: "1.2.840.10008.1.2" }), "x"), Error, "not Explicit VR Little Endian");
  assertThrows(() => withImageComments(new Uint8Array(200), "x"), Error, "no DICOM header");
  assertEquals(commentsText("SOMETHING ELSE", "d"), "SOMETHING ELSE. d");
  // Past Image Comments' 10,240 characters, cut and said with "…".
  const long = commentsText("NOT FOR CLINICAL USE", "y".repeat(20000));
  assertEquals(long.length, 10240);
  assert(long.endsWith("…"));
});

/** The top-level tags in file order, repeats kept. */
function tagsOf(bytes: Uint8Array): string[] {
  const out: string[] = [];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 132;
  while (at + 8 <= bytes.length) {
    const vr = String.fromCharCode(bytes[at + 4], bytes[at + 5]), long = vr === "SQ" || vr === "OB" || vr === "UN";
    const len = long ? dv.getUint32(at + 8, true) : dv.getUint16(at + 6, true), value = at + (long ? 12 : 8);
    out.push(`${dv.getUint16(at, true).toString(16).padStart(4, "0")},${dv.getUint16(at + 2, true).toString(16).padStart(4, "0")}`);
    if (len === 0xffffffff) { let k = value; while (!(dv.getUint16(k, true) === 0xfffe && dv.getUint16(k + 2, true) === 0xe0dd)) k += 2; at = k + 8; continue; }
    at = value + len;
  }
  return out;
}

/** Every top-level element of a file the parts make, as tag → text (the test's own small walk; no sequences of defined
 *  length in these files). */
function elements(bytes: Uint8Array): Map<string, string> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  let at = 132;
  while (at + 8 <= bytes.length) {
    const g = dv.getUint16(at, true), e = dv.getUint16(at + 2, true), vr = String.fromCharCode(bytes[at + 4], bytes[at + 5]);
    const long = vr === "SQ" || vr === "OB" || vr === "UN";
    const len = long ? dv.getUint32(at + 8, true) : dv.getUint16(at + 6, true);
    const value = at + (long ? 12 : 8);
    const tag = `${g.toString(16).padStart(4, "0")},${e.toString(16).padStart(4, "0")}`;
    if (len === 0xffffffff) { // the test's one sequence: past its delimiter
      let k = value;
      while (!(dv.getUint16(k, true) === 0xfffe && dv.getUint16(k + 2, true) === 0xe0dd)) k += 2;
      out.set(tag, "(sequence)");
      at = k + 8;
      continue;
    }
    out.set(tag, new TextDecoder().decode(bytes.subarray(value, value + len)).trimEnd());
    at = value + len;
  }
  return out;
}

Deno.test("the scene's DICOM object: dcmjs's UTC series and content times become the same moment in local time, in tag order, no offset added (it would cover the scan's study time too); the description as before; none made up; an object that states its offset is left as it is", () => {
  const boston = (d: Date) => d.getUTCMonth() >= 2 && d.getUTCMonth() <= 9 ? -240 : -300; // enough for the test's dates
  // 03:07:09 UTC on the 21st of November is 22:07:09 on the 20th in Boston (EST, -0500).
  const winter = elements(joined(sceneObjectParts(file({ times: ["20261121", "030709.123456"], comments: "NOT FOR CLINICAL USE" }), "A kidney", { zone: boston })));
  assertEquals([winter.get("0008,0021"), winter.get("0008,0031"), winter.get("0008,0023"), winter.get("0008,0033")], ["20261120", "220709.123456", "20261120", "220709.123456"]);
  assert(!winter.has("0008,0201"), "no offset added");
  assertEquals(winter.get("0020,4000"), "NOT FOR CLINICAL USE. A kidney");
  // In July, daylight time (-0400).
  const summer = elements(joined(sceneObjectParts(file({ times: ["20260701", "120000"] }), undefined, { zone: boston })));
  assertEquals([summer.get("0008,0021"), summer.get("0008,0031")], ["20260701", "080000"]);
  // The elements in tag order, as the standard requires, each once.
  const tags = tagsOf(joined(sceneObjectParts(file({ times: ["20260701", "120000"] }), undefined, { zone: boston })));
  assertEquals(tags, [...tags].sort());
  assertEquals(new Set(tags).size, tags.length);
  // An object that states its offset (a dcmjs that writes local time): its times are not moved.
  const own = file({ times: ["20261120", "225046"], offset: "-0500" });
  const kept = elements(joined(sceneObjectParts(own, undefined, { zone: boston })));
  assertEquals([kept.get("0008,0021"), kept.get("0008,0031"), kept.get("0008,0201")], ["20261120", "225046", "-0500"]);
  // No times written: none made up, no offset; only Image Comments.
  const none = elements(joined(sceneObjectParts(file({ comments: "NOT FOR CLINICAL USE" }), "x", { zone: boston })));
  assert(!none.has("0008,0021") && !none.has("0008,0201"), JSON.stringify([...none]));
  assertEquals(none.get("0020,4000"), "NOT FOR CLINICAL USE. x");
});

Deno.test("the scene's DICOM object: the real time zone (the default, as the scene copy and Package use it) gives the moment dcmjs wrote, in local time; and dcmjs still writes UTC, or the reading of its times as UTC must go (dcmjs #507)", async () => {
  const at = new Date(Date.UTC(2026, 10, 3, 3, 50, 46)); // the critic's real case: 03:50:46 UTC on November 3rd
  const got = elements(joined(sceneObjectParts(file({ times: ["20261103", "035046"] }), undefined)));
  const p = (n: number) => String(n).padStart(2, "0");
  assertEquals(got.get("0008,0021"), `${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}`);
  assertEquals(got.get("0008,0031"), `${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`);
  const dcmjs = await Deno.readTextFile(new URL("../../../render/vendor/dcmjs/dcmjs.es.js", import.meta.url));
  assert(dcmjs.includes('return now.toISOString().replace(/:/g, "").slice(11, 17);'),
    "dcmjs no longer writes its times in UTC (#507 fixed): in sceneObjectParts (image-comments.ts) take out only the reading of dcmjs's own times as UTC; keep the dating by the save");
});

Deno.test("the scene's DICOM object: dated by the scene's save when given, in local time, whatever moment the copy was written", () => {
  const boston = (d: Date) => d.getUTCMonth() >= 2 && d.getUTCMonth() <= 9 ? -240 : -300;
  // Written today by dcmjs (UTC), saved on November 3rd at 03:50:46 UTC (22:50:46 on the 2nd in Boston); an old UTC stored time.
  const got = elements(joined(sceneObjectParts(file({ times: ["20261121", "154407.123"] }), undefined, { savedAt: "2026-11-03T03:50:46.000Z", zone: boston })));
  assertEquals([got.get("0008,0021"), got.get("0008,0031"), got.get("0008,0023"), got.get("0008,0033")], ["20261102", "225046", "20261102", "225046"]);
  // A new local stored time, the same.
  const again = elements(joined(sceneObjectParts(file({ times: ["20261121", "154407"] }), undefined, { savedAt: "2026-11-02T22:50:46.000-05:00", zone: boston })));
  assertEquals(again.get("0008,0031"), "225046");
  assert(!again.has("0008,0201"));
  // An object that states its zone (a fixed dcmjs): the save time is written in that zone, and the zone kept (the critic,
  // finding 1). "+0000": 03:50:46; "-0500", saved in July (EDT here): 22:50:46 the day before in its stated zone.
  const utc = elements(joined(sceneObjectParts(file({ times: ["20261121", "154407"], offset: "+0000" }), undefined, { savedAt: "2026-11-03T03:50:46.000Z", zone: boston })));
  assertEquals([utc.get("0008,0021"), utc.get("0008,0031"), utc.get("0008,0201")], ["20261103", "035046", "+0000"]);
  const july = elements(joined(sceneObjectParts(file({ times: ["20261121", "154407"], offset: "-0500" }), undefined, { savedAt: "2026-07-03T03:50:46.000Z", zone: boston })));
  assertEquals([july.get("0008,0021"), july.get("0008,0031"), july.get("0008,0201")], ["20260702", "225046", "-0500"]);
});
