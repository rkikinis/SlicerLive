// DICOM FILES MADE BY THE TESTS, byte by byte (the header walker's and the header file's tests; stage 1 of the single
// copy, pieces 1 and 2). Written out when ALBULA_DUMP_CUT_CASES names a folder, so pydicom can be asked about them.

const LONG = new Set(["OB", "OD", "OF", "OL", "OV", "OW", "SQ", "SV", "UC", "UN", "UR", "UT", "UV"]);
const UNDEF = 0xffffffff;

/** A little writer of DICOM bytes. */
export class W {
  parts: number[] = [];
  constructor(public le = true, public explicit = true) {}
  u16(v: number) { this.parts.push(...(this.le ? [v & 255, v >> 8 & 255] : [v >> 8 & 255, v & 255])); return this; }
  u32(v: number) { const b = [v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24 & 255]; this.parts.push(...(this.le ? b : b.reverse())); return this; }
  ascii(s: string) { for (const c of s) this.parts.push(c.charCodeAt(0)); return this; }
  raw(b: number[]) { this.parts.push(...b); return this; }
  tag(g: number, e: number) { return this.u16(g).u16(e); }
  /** An element; value as bytes, or "undefined" (the length 0xFFFFFFFF, contents written by the caller after). */
  el(g: number, e: number, vr: string, value: number[] | "undefined") {
    this.tag(g, e);
    const len = value === "undefined" ? UNDEF : value.length;
    if (this.explicit) {
      this.ascii(vr);
      if (LONG.has(vr)) this.u16(0).u32(len); else this.u16(len);
    } else this.u32(len);
    if (value !== "undefined") this.raw(value);
    return this;
  }
  item(len: number | "undefined") { return this.tag(0xfffe, 0xe000).u32(len === "undefined" ? UNDEF : len); }
  itemEnd() { return this.tag(0xfffe, 0xe00d).u32(0); }
  seqEnd() { return this.tag(0xfffe, 0xe0dd).u32(0); }
  bytes() { return new Uint8Array(this.parts); }
}
export const text = (s: string) => { const b = [...s].map((c) => c.charCodeAt(0)); if (b.length % 2) b.push(0); return b; };

/** Preamble, DICM, and a meta group naming the syntax (always explicit little endian). */
export function meta(syntax: string): number[] {
  const m = new W(true, true).el(0x0002, 0x0001, "OB", [0, 1]).el(0x0002, 0x0010, "UI", text(syntax)).parts;
  const head = new W(true, true).el(0x0002, 0x0000, "UL", [m.length + 0, 0, 0, 0].slice(0, 4)).parts;
  return [...new Array(128).fill(0), ..."DICM".split("").map((c) => c.charCodeAt(0)), ...head, ...m];
}
/** Every file the tests build, by its place in order, written out when ALBULA_DUMP_CUT_CASES names a folder: the
 *  sweep's pydicom script reads them too, so the files made here are checked to be DICOM as pydicom reads it. */
// Read only when the test may read the environment (critic of piece 1, finding 10: it failed without flags).
const DUMP = Deno.permissions.querySync({ name: "env", variable: "ALBULA_DUMP_CUT_CASES" }).state === "granted" ? Deno.env.get("ALBULA_DUMP_CUT_CASES") : undefined;
let made = 0;
export function file(syntax: string, le: boolean, explicit: boolean, body: (w: W) => void): Uint8Array {
  const w = new W(le, explicit);
  body(w);
  const f = new Uint8Array([...meta(syntax), ...w.parts]);
  if (DUMP) Deno.writeFileSync(`${DUMP}/case-${String(made++).padStart(2, "0")}.dcm`, f);
  return f;
}

