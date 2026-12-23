// THE COPY'S HEADER FILE (header-file.ts; stage 1 of the single copy, piece 2), on files made here: one entry per file
// listed (once each), each kind as it should be -- a cut with the bytes after its pixel data kept, compressed fragments'
// lengths, a report kept whole, a file the walker refuses listed with the reason and nothing kept, a file missing and one
// unreadable named apart, the SOP Instance UID of a deflated file from its meta group; the parts read back are the
// file's own bytes; "complete" only when every header is kept (critic of piece 2, finding 8).

import { assert, assertEquals } from "jsr:@std/assert";
import { makeHeaderFile, readHeaderFile, sha256Hex } from "./header-file.ts";
import { file, meta, text } from "./dicom-bytes.testing.ts";

const sopMeta = (syntax: string, sop: string) => {
  // A meta group with (0002,0003) Media Storage SOP Instance UID, then the syntax.
  const m = meta(syntax);
  const uid = text(sop);
  const el = [0x02, 0x00, 0x03, 0x00, 0x55, 0x49, uid.length & 255, uid.length >> 8, ...uid];
  return new Uint8Array([...m, ...el]);
};

Deno.test("header file: each kind of file, its parts read back as the file's own bytes", async () => {
  const ct = file("1.2.840.10008.1.2.1", true, true, (w) => {
    w.el(0x0008, 0x0016, "UI", text("1.2.840.10008.5.1.4.1.1.2")).el(0x0008, 0x0018, "UI", text("1.2.3.4"));
    w.el(0x7fe0, 0x0010, "OW", [1, 2, 3, 4]).el(0xfffc, 0xfffc, "OB", [0, 0]);
  });
  const jpeg = file("1.2.840.10008.1.2.4.70", true, true, (w) => {
    w.el(0x0008, 0x0018, "UI", text("1.2.3.5"));
    w.el(0x7fe0, 0x0010, "OB", "undefined").item(0).item(6).raw([1, 2, 3, 4, 5, 6]).item(2).raw([7, 8]).seqEnd();
  });
  const report = file("1.2.840.10008.1.2.1", true, true, (w) => { w.el(0x0008, 0x0016, "UI", text("1.2.840.10008.5.1.4.1.1.88.11")).el(0x0008, 0x0018, "UI", text("1.2.3.6")); });
  const damaged = file("1.2.840.10008.1.2.1", true, true, (w) => { w.el(0x0028, 0x0010, "US", [2, 0]).el(0x0008, 0x0018, "UI", text("1.2.3.7")); });
  const deflated = new Uint8Array([...sopMeta("1.2.840.10008.1.2.1.99", "1.2.3.8"), 9, 9, 9]);
  const { packed, record } = await makeHeaderFile("S", [
    { name: "a.dcm", bytes: ct }, { name: "b.dcm", bytes: jpeg }, { name: "c.dcm", bytes: report }, { name: "a.dcm", bytes: ct },
    { name: "d.dcm", bytes: damaged }, { name: "e.dcm", bytes: deflated }, { name: "f.dcm" }, { name: "g.dcm", unreadable: "permission denied" },
  ]);
  assertEquals([record.files, record.complete, record.notKept, record.sha256], [7, false, 3, await sha256Hex(packed)]);
  const { index, part } = readHeaderFile(packed);
  const by = Object.fromEntries(index.files.map((e) => [e.name, e]));
  assertEquals(index.files.map((e) => e.name), ["a.dcm", "b.dcm", "c.dcm", "d.dcm", "e.dcm", "f.dcm", "g.dcm"], "each name once, in order");
  // The CT: header, the pixel element's header, the bytes after.
  const a = by["a.dcm"];
  assert(a.kind === "cut" && a.kept && a.pixel && a.after);
  const rebuilt = new Uint8Array([...part(a.kept), ...part(a.pixel.header), 1, 2, 3, 4, ...part(a.after)]);
  assertEquals(rebuilt, ct, "the CT rebuilt from its entry and its pixel values");
  assertEquals([a.sop, a.size, a.sha256, a.pixel.length], ["1.2.3.4", ct.length, await sha256Hex(ct), 4]);
  // The JPEG: the fragments' lengths, the offset table first.
  assertEquals(by["b.dcm"].pixel?.fragments, [0, 6, 2]);
  // The report and the deflated file whole; the deflated one's identifier from its meta group.
  assertEquals([by["c.dcm"].kind, by["c.dcm"].why, part(by["c.dcm"].kept!)], ["whole", "no pixel data", report]);
  assertEquals([by["e.dcm"].kind, by["e.dcm"].why, by["e.dcm"].sop, part(by["e.dcm"].kept!)], ["whole", "deflated", "1.2.3.8", deflated]);
  // Refused, missing, unreadable: listed with the reason, nothing kept.
  assertEquals([by["d.dcm"].kind, by["d.dcm"].kept], ["refused", undefined]);
  assert(/dimensions/.test(by["d.dcm"].why!));
  assertEquals([by["f.dcm"].kind, by["f.dcm"].why], ["missing", "not on disk when the copy was made"]);
  assertEquals([by["g.dcm"].kind, by["g.dcm"].why], ["missing", "could not be read: permission denied"]);
});

Deno.test("header file: complete when every header is kept", async () => {
  const ct = file("1.2.840.10008.1.2", true, false, (w) => { w.el(0x0008, 0x0018, "", text("1.9")).el(0x7fe0, 0x0010, "", [1, 2]); });
  const { record } = await makeHeaderFile("S", [{ name: "x", bytes: ct }]);
  assertEquals([record.complete, record.notKept, record.files], [true, undefined, 1]);
});
