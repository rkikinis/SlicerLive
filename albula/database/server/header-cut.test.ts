// The header walker (header-cut.ts) on files made here, one for each kind the six databases do NOT all show (big
// endian, bytes after the pixel data, float pixel data, nested sequences of undefined length, UN holding a sequence)
// and the kinds they do (explicit and implicit little endian, JPEG fragments, deflated, no pixel data), and on files it
// must refuse. The real files are checked against pydicom by the sweep, read only: all 61,359 files of the six
// databases agree (qa/ in version 2's folder, 2026-12-10-header-cut-sweep/RESULT.md).

import { cutAddsUp, cutHeader, DEFLATED } from "./header-cut.ts";

function assert(c: unknown, m = "assertion failed"): asserts c { if (!c) throw new Error(m); }
const eq = (a: unknown, b: unknown, m: string) => assert(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);

import { file, meta, text, W } from "./dicom-bytes.testing.ts";

Deno.test("explicit little endian: the cut is at the pixel element's tag, its value and nothing after", () => {
  const f = file("1.2.840.10008.1.2.1", true, true, (w) => {
    w.el(0x0008, 0x0060, "CS", text("CT")).el(0x0028, 0x0010, "US", [2, 0]);
    w.el(0x7fe0, 0x0010, "OW", [1, 2, 3, 4, 5, 6, 7, 8]);
  });
  const c = cutHeader(f);
  assert(c.kind === "cut", JSON.stringify(c));
  eq(c.headerEnd, f.length - 12 - 8, "the cut");
  eq([c.pixel.tag, c.pixel.vr, c.pixel.headerBytes, c.pixel.length, c.trailing], ["7FE00010", "OW", 12, 8, 0], "the pixel element");
  assert(cutAddsUp(c, f), "adds up");
});

Deno.test("implicit little endian, with nested sequences of undefined length and a sequence of defined length", () => {
  const f = file("1.2.840.10008.1.2", true, false, (w) => {
    w.el(0x0008, 0x0060, "", text("MR"));
    // a sequence of undefined length: an item of undefined length holding another such sequence, then a defined item
    w.el(0x0008, 0x1140, "", "undefined").item("undefined");
    w.el(0x0008, 0x1150, "", text("1.2.3")).el(0x0040, 0xa730, "", "undefined").item("undefined").el(0x0040, 0xa010, "", text("X")).itemEnd().seqEnd();
    w.itemEnd().item(10).el(0x0008, 0x0100, "", [65, 66]).seqEnd();
    // a sequence of defined length, skipped by its length
    w.el(0x0018, 0x9346, "", new W(true, false).item(10).el(0x0008, 0x0100, "", [67, 68]).parts);
    w.el(0x7fe0, 0x0010, "", [9, 9, 9, 9]);
  });
  const c = cutHeader(f);
  assert(c.kind === "cut", JSON.stringify(c));
  eq([c.headerEnd, c.pixel.vr, c.pixel.headerBytes, c.pixel.length], [f.length - 8 - 4, "", 8, 4], "the cut");
  assert(cutAddsUp(c, f), "adds up");
});

Deno.test("explicit big endian, a float pixel element, and bytes after it (kept as trailing)", () => {
  const f = file("1.2.840.10008.1.2.2", false, true, (w) => {
    w.el(0x0008, 0x0060, "CS", text("MR")).el(0x0028, 0x0010, "US", [0, 2]);
    w.el(0x7fe0, 0x0008, "OF", [0, 0, 128, 63, 0, 0, 0, 64]);
    w.el(0xfffc, 0xfffc, "OB", [0, 0, 0, 0]);
  });
  const c = cutHeader(f);
  assert(c.kind === "cut", JSON.stringify(c));
  eq([c.pixel.tag, c.pixel.vr, c.pixel.length, c.trailing], ["7FE00008", "OF", 8, 16], "the pixel element and what follows");
  assert(cutAddsUp(c, f), "adds up");
});

Deno.test("encapsulated (JPEG): the offset table and each fragment's length, up to the sequence's end", () => {
  const f = file("1.2.840.10008.1.2.4.70", true, true, (w) => {
    w.el(0x0028, 0x0010, "US", [2, 0]);
    w.el(0x7fe0, 0x0010, "OB", "undefined").item(0).item(6).raw([1, 2, 3, 4, 5, 6]).item(4).raw([7, 8, 9, 10]).seqEnd();
  });
  const c = cutHeader(f);
  assert(c.kind === "cut", JSON.stringify(c));
  eq([c.pixel.length, c.pixel.fragments, c.pixel.end, c.trailing], [undefined, [0, 6, 4], f.length, 0], "the fragments");
  assert(cutAddsUp(c, f), "adds up");
});

Deno.test("UN of undefined length is read as an implicit little endian sequence, inside an explicit file", () => {
  const f = file("1.2.840.10008.1.2.1", true, true, (w) => {
    w.el(0x0029, 0x1010, "UN", "undefined");
    const inner = new W(true, false).item("undefined").el(0x0029, 0x1011, "", [1, 2]).itemEnd().seqEnd();
    w.raw(inner.parts);
    w.el(0x7fe0, 0x0010, "OW", [1, 2]);
  });
  const c = cutHeader(f);
  assert(c.kind === "cut", JSON.stringify(c));
  eq(c.headerEnd, f.length - 14, "the cut");
});

Deno.test("kept whole: no pixel data; a deflated data set", () => {
  const report = file("1.2.840.10008.1.2.1", true, true, (w) => { w.el(0x0008, 0x0016, "UI", text("1.2.840.10008.5.1.4.1.1.88.11")).el(0x0008, 0x0060, "CS", text("SR")).el(0x0040, 0xa730, "SQ", []); });
  eq(cutHeader(report), { kind: "whole", transferSyntax: "1.2.840.10008.1.2.1", why: "no pixel data" }, "a report");
  const deflated = new Uint8Array([...meta(DEFLATED), 99, 98, 97, 96, 95]);
  eq(cutHeader(deflated), { kind: "whole", transferSyntax: DEFLATED, why: "deflated" }, "deflated");
});

Deno.test("a file without preamble or meta group: implicit little endian, as pydicom reads one", () => {
  const w = new W(true, false).el(0x0008, 0x0060, "", text("CT")).el(0x7fe0, 0x0010, "", [1, 2, 3, 4]);
  const f = w.bytes();
  const c = cutHeader(f);
  assert(c.kind === "cut" && c.headerEnd === f.length - 12 && c.transferSyntax === "1.2.840.10008.1.2", JSON.stringify(c));
});

Deno.test("refused, with the reason: cut short, a value running past the end, a missing value type, too deep", () => {
  const good = file("1.2.840.10008.1.2.1", true, true, (w) => { w.el(0x0008, 0x0060, "CS", text("CT")).el(0x7fe0, 0x0010, "OW", [1, 2, 3, 4]); });
  const short = cutHeader(good.subarray(0, good.length - 2));
  assert(short.kind === "refused" && /pixel data/.test(short.why), JSON.stringify(short));
  const header = cutHeader(good.subarray(0, good.length - 14));
  assert(header.kind === "refused", JSON.stringify(header));
  const badVr = file("1.2.840.10008.1.2.1", true, true, (w) => { w.tag(0x0008, 0x0060).raw([0x31, 0x32, 2, 0, 65, 66]); });
  const r = cutHeader(badVr);
  assert(r.kind === "refused" && /value type/.test(r.why), JSON.stringify(r));
  const deep = file("1.2.840.10008.1.2", true, false, (w) => {
    for (let i = 0; i < 70; i++) w.el(0x0008, 0x1140, "", "undefined").item("undefined");
  });
  const d = cutHeader(deep);
  assert(d.kind === "refused", JSON.stringify(d));
  const topItem = file("1.2.840.10008.1.2.1", true, true, (w) => { w.item(0); });
  assert(cutHeader(topItem).kind === "refused", "an item at the top level");
  const unfinished = file("1.2.840.10008.1.2.4.70", true, true, (w) => { w.el(0x7fe0, 0x0010, "OB", "undefined").item(2).raw([1, 2]); });
  const u = cutHeader(unfinished);
  assert(u.kind === "refused", JSON.stringify(u));
});

Deno.test("never 'no pixel data' for something that is not a report: empty, zeros, meta only, an image cut short, a damaged pixel tag (critic of piece 1, finding 1)", () => {
  const why = (b: Uint8Array) => { const c = cutHeader(b); return c.kind === "refused" ? c.why : `not refused: ${JSON.stringify(c)}`; };
  assert(/empty/.test(why(new Uint8Array(0))), "empty");
  assert(/no SOP class/.test(why(new Uint8Array(4096))), "zeros");
  assert(/no data set/.test(why(new Uint8Array(meta("1.2.840.10008.1.2.1")))), "meta only");
  const ct = file("1.2.840.10008.1.2.1", true, true, (w) => {
    w.el(0x0008, 0x0016, "UI", text("1.2.840.10008.5.1.4.1.1.2")).el(0x0028, 0x0010, "US", [2, 0]).el(0x0028, 0x0011, "US", [2, 0]);
    w.el(0x7fe0, 0x0010, "OW", [1, 2, 3, 4, 5, 6, 7, 8]);
  });
  assert(cutHeader(ct).kind === "cut", "the whole image is cut");
  assert(/dimensions/.test(why(ct.subarray(0, ct.length - 20))), "cut short just before its pixel data");
  const damaged = ct.slice();
  damaged[ct.length - 20 + 1] ^= 0x01; // (7FE0,0010) becomes (7EE0,0010)
  assert(/dimensions/.test(why(damaged)), "a damaged pixel tag");
  for (const syntax of ["1.2.840.10008.1.2.4.95", "1.2.840.10008.1.2.4.205"]) eq(cutHeader(new Uint8Array([...meta(syntax), 1, 2, 3])).kind, "whole", syntax);
});

Deno.test("the check against the file's own bytes fails when the cut is not the file's (critic of piece 1, finding 2)", () => {
  const f = file("1.2.840.10008.1.2.4.70", true, true, (w) => {
    w.el(0x0028, 0x0010, "US", [2, 0]);
    w.el(0x7fe0, 0x0010, "OB", "undefined").item(0).item(6).raw([1, 2, 3, 4, 5, 6]).seqEnd();
  });
  const c = cutHeader(f);
  assert(c.kind === "cut" && cutAddsUp(c, f));
  assert(!cutAddsUp({ ...c, headerEnd: c.headerEnd - 2 }, f), "a cut two bytes early");
  assert(!cutAddsUp({ ...c, pixel: { ...c.pixel, fragments: [0, 5] } }, f), "a wrong fragment length");
  assert(!cutAddsUp({ ...c, trailing: 1 }, f), "bytes after that are not there");
  const g = file("1.2.840.10008.1.2.1", true, true, (w) => { w.el(0x7fe0, 0x0010, "OW", [1, 2, 3, 4]); });
  const d = cutHeader(g);
  assert(d.kind === "cut" && cutAddsUp(d, g) && !cutAddsUp({ ...d, pixel: { ...d.pixel, length: 2 } }, g), "a wrong length");
});

Deno.test("nesting: 40 sequences properly closed inside one another are read; 70 are refused, and the message says 64 (critic of piece 1, finding 3)", () => {
  const nest = (k: number) => file("1.2.840.10008.1.2", true, false, (w) => {
    w.el(0x0008, 0x0016, "", text("1.2.3"));
    for (let i = 0; i < k; i++) w.el(0x0008, 0x1140, "", "undefined").item("undefined");
    for (let i = 0; i < k; i++) w.itemEnd().seqEnd();
    w.el(0x7fe0, 0x0010, "", [1, 2]);
  });
  eq(cutHeader(nest(40)).kind, "cut", "40 deep");
  const r = cutHeader(nest(70));
  assert(r.kind === "refused" && /deeper than 64/.test(r.why), JSON.stringify(r));
});

Deno.test("every value type with a four-byte length, and a cut right at an element's boundary", () => {
  const f = file("1.2.840.10008.1.2.1", true, true, (w) => {
    w.el(0x0008, 0x0016, "UI", text("1.2.3"));
    for (const [e, vr] of [[0x10, "OB"], [0x11, "OD"], [0x12, "OF"], [0x13, "OL"], [0x14, "OV"], [0x15, "OW"], [0x16, "SV"], [0x17, "UC"], [0x18, "UN"], [0x19, "UR"], [0x1a, "UT"], [0x1b, "UV"]] as [number, string][]) {
      w.el(0x0009, e, vr, [1, 2, 3, 4, 5, 6, 7, 8]);
    }
    w.el(0x0009, 0x1c, "SQ", []);
    w.el(0x7fe0, 0x0010, "OW", [9, 9]);
  });
  const c = cutHeader(f);
  assert(c.kind === "cut" && c.headerEnd === f.length - 14 && cutAddsUp(c, f), JSON.stringify(c));
});
