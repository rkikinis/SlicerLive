// The converter writes what version 1's converter wrote (STEP-2.md item 3; critic 2026-11-12, build, finding 7): on a
// throwaway copy of the test database, the working copy on disk (made by version 1) and a copy made now are the same,
// every piece byte for byte, every volume's description but for its layout version; the group's description differs
// only in the converter's name, the time, the layout version and the header file's record. A change to the converter's
// output fails here, and then its version number must move.
//
// Stage 1 of the single copy (ONE-COPY-STAGE-1.md, piece 2) changed it on purpose: the header file beside the arrays
// (`dicom-headers.zst`), its record in the group (`albula.headers`), the layout version 0.5 to 0.6 in every record.

import { assert, assertEquals } from "jsr:@std/assert";
import { moveAll, SHARED_FILE } from "./move.ts";
import { openRecord } from "./record.ts";
import { ALBULA_EXT_VERSION, convertSeries } from "./convert.ts";
import { HEADERS_FILE, readHeaderFile, sha256Hex } from "./header-file.ts";
import { checkDatabase } from "./check.ts";
import { copyOnEntry } from "./write.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

async function files(dir: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(`${dir}/${rel}`)) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory) out.push(...await files(dir, r));
    else out.push(r);
  }
  return out.sort();
}

Deno.test("convert: a copy made now is version 1's copy, byte for byte, but for the converter's name, the time, the layout version and the header file", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula convert " });
  try {
    await Deno.mkdir(`${top}/databases`);
    await Deno.mkdir(`${top}/out`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    const rec = openRecord(db);
    const series = (rec.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    const list = (rec.prepare("SELECT file FROM images WHERE series = ?").all(series) as { file: string }[]).map((r) => r.file);
    rec.close();
    await convertSeries(db, series, list, { outDir: `${top}/out` });
    const a = `${db}/SlicerAlbula-Zarr/${series}.zarr`, b = `${top}/out/${series}.zarr`;
    const fa = await files(a), fb = await files(b);
    assertEquals(fb, [...fa, HEADERS_FILE].sort(), "version 1's files and the header file");
    assert(fa.length > 2, "the copy has pieces");
    for (const f of fa) {
      if (f.endsWith("zarr.json")) continue;
      assertEquals(await Deno.readFile(`${b}/${f}`), await Deno.readFile(`${a}/${f}`), f);
    }
    // Every volume's description: version 1's, but for the layout version.
    for (const f of fa.filter((x) => x.endsWith("/zarr.json"))) {
      const va = JSON.parse(await Deno.readTextFile(`${a}/${f}`)), vb = JSON.parse(await Deno.readTextFile(`${b}/${f}`));
      assertEquals([va.attributes.duckn.extensions.albula.version, vb.attributes.duckn.extensions.albula.version], ["0.5", ALBULA_EXT_VERSION], f);
      vb.attributes.duckn.extensions.albula.version = "0.5";
      assertEquals(vb, va, f);
    }
    const ga = JSON.parse(await Deno.readTextFile(`${a}/zarr.json`)), gb = JSON.parse(await Deno.readTextFile(`${b}/zarr.json`));
    const headers = gb.attributes.albula.headers;
    // The image check (stage 1, piece 5): dcm2niix's reading of the files equals the copy.
    const check = gb.attributes.albula.imageCheck;
    assertEquals([check.program, check.answer, check.matched, check.volumes, check.writtenByAlbula], ["dcm2niix", "agrees", 1, 1, true], JSON.stringify(check)); // the fixture's MR: OpenNeuro's, written by Albula through dcmjs
    delete gb.attributes.albula.imageCheck;
    assertEquals([ga.attributes.albula.version, gb.attributes.albula.version], ["0.5", ALBULA_EXT_VERSION]);
    for (const g of [ga, gb]) { delete g.attributes.albula.code; delete g.attributes.albula.writtenAt; delete g.attributes.albula.version; }
    delete gb.attributes.albula.headers;
    assertEquals(gb, ga);
    // The header file: the one its record names; one entry per file of the series; each file's kept bytes its own, its
    // SHA-256 the file's.
    const packed = await Deno.readFile(`${b}/${HEADERS_FILE}`);
    assertEquals([headers.sha256, headers.bytes, headers.files, headers.complete], [await sha256Hex(packed), packed.byteLength, list.length, true]);
    const { index, part } = readHeaderFile(packed);
    assertEquals(index.files.map((e) => e.name).sort(), [...list].sort());
    for (const e of index.files) {
      const file = await Deno.readFile(`${db}/${e.name}`);
      assertEquals([e.size, e.sha256], [file.byteLength, await sha256Hex(file)], e.name);
      assert(e.kind === "cut" && e.kept && e.pixel, `${e.name}: cut`);
      assertEquals(part(e.kept), file.subarray(0, e.kept[1]), `${e.name}: the bytes before the pixel data`);
      assertEquals(part(e.pixel.header), file.subarray(e.kept[1], e.kept[1] + e.pixel.header[1]), `${e.name}: the pixel element's header`);
      assert(/^\d+(\.\d+)+$/.test(e.sop), `${e.name}: its SOP Instance UID (${e.sop})`);
    }
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

// A DAMAGED HEADER FILE (stage 1, piece 2; ONE-COPY-STAGE-1.md section 2): Check writes it again from the files when
// the rest of the copy holds, and leaves the pieces alone; a missing one the same.
Deno.test("convert: Check writes a damaged or missing header file again from the files, and only it", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula headers " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    const rec = openRecord(db);
    const series = (rec.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    const list = (rec.prepare("SELECT file FROM images WHERE series = ?").all(series) as { file: string }[]).map((r) => r.file);
    rec.close();
    // A copy made now, in its place, with its record (the converter's number moved at stage 1, so the old row is stale).
    assert((await copyOnEntry(db, series, "CT", list)).made);
    const copy = `${db}/SlicerAlbula-Zarr/${series}.zarr`;
    const good = await Deno.readFile(`${copy}/${HEADERS_FILE}`);
    const piece = (await files(copy)).find((f) => f.includes("/c/"))!;
    const pieceStat = await Deno.stat(`${copy}/${piece}`);
    for (const spoil of ["damaged", "missing"] as const) {
      if (spoil === "damaged") { const b = good.slice(); b[b.length - 1] ^= 0xff; await Deno.writeFile(`${copy}/${HEADERS_FILE}`, b); }
      else await Deno.remove(`${copy}/${HEADERS_FILE}`);
      const before = await checkDatabase(db, { fix: false });
      assert(before.problems.some((p) => p.what.startsWith("Working copies whose header file is damaged or missing") && p.examples.some((x) => x.startsWith(series))), `${spoil}: found`);
      const r = await checkDatabase(db, { fix: true });
      assert(r.problems.some((p) => p.action === "fixed" && p.what.startsWith("Working copies whose header file was damaged") && p.examples.includes(series)), `${spoil}: written again`);
      assertEquals(r.made.map((m) => m.series).includes(series), false, `${spoil}: the copy itself not made again`);
      assertEquals(await Deno.readFile(`${copy}/${HEADERS_FILE}`), good, `${spoil}: the header file as it was`);
      assertEquals((await Deno.stat(`${copy}/${piece}`)).mtime, pieceStat.mtime, `${spoil}: the pieces untouched`);
      const again = await checkDatabase(db, { fix: false });
      assertEquals(again.problems.filter((p) => p.what.includes("header file")).length, 0, `${spoil}: nothing left`);
    }
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

// AN INCOMPLETE HEADER FILE IS NEVER "FIXED" (critic of piece 2, finding 1): a file listed and on disk but unreadable when
// the header file is written again leaves it incomplete; Check says so, and says it again at the next Check.
Deno.test("convert: a header file written again without every file's header is reported, at that Check and the next", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula headers incomplete " });
  let locked: string | undefined;
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    const rec = openRecord(db);
    const series = (rec.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    const list = (rec.prepare("SELECT file FROM images WHERE series = ?").all(series) as { file: string }[]).map((r) => r.file);
    rec.close();
    assert((await copyOnEntry(db, series, "CT", list)).made);
    const copy = `${db}/SlicerAlbula-Zarr/${series}.zarr`;
    await Deno.writeFile(`${copy}/${HEADERS_FILE}`, new Uint8Array([1, 2, 3]));
    locked = `${db}/${list[0]}`;
    await Deno.chmod(locked, 0o000);
    const r = await checkDatabase(db, { fix: true });
    assert(r.problems.some((p) => p.action === "failed" && p.examples.some((x) => x.startsWith(`${series}: written again, but not every`))), "not called fixed");
    assert(!r.problems.some((p) => p.action === "fixed" && p.examples.includes(series)), "not fixed");
    const again = await checkDatabase(db, { fix: false });
    assert(again.problems.some((p) => p.what.startsWith("Working copies whose header file is damaged") && p.examples.some((x) => x.startsWith(series) && /not complete/.test(x))), "said again");
    const { index } = readHeaderFile(await Deno.readFile(`${copy}/${HEADERS_FILE}`));
    assertEquals(index.files.find((e) => e.name === list[0])?.why?.startsWith("could not be read"), true, "named as unreadable, not missing");
  } finally {
    if (locked) await Deno.chmod(locked, 0o644).catch(() => {});
    await Deno.remove(top, { recursive: true });
  }
});

// A VOLUME FILE ONLY LOOKED AT (step 3a): its working copy holds the file's voxels and geometry, as the core reads every
// copy. Real data: a b0 volume of OpenNeuro ds001226 (public), given by the build (ALBULA_VOLUME_FILE_SAMPLE).
Deno.test("convert: a working copy of an NRRD file holds the file's voxels and geometry, read back through the core's reader", async () => {
  const sample = Deno.env.get("ALBULA_VOLUME_FILE_SAMPLE");
  if (!sample) throw new Error("ALBULA_VOLUME_FILE_SAMPLE is not set: an NRRD file for the tests (the build gives it).");
  const nrrd = new URL(`file://${sample.split("/").map(encodeURIComponent).join("/")}`);
  const out = await Deno.makeTempDir({ prefix: "albula volume copy " });
  try {
    const { copyOfVolumeFile } = await import("./convert.ts");
    const made = await copyOfVolumeFile(decodeURIComponent(nrrd.pathname), out, "file-test");
    assertEquals([made.id, made.frames], ["file-test", 1]);
    // Version 1's reader, loaded at run time (it does not pass the new code's type check; convert.ts, v1()).
    const v1Nrrd = new URL("../../../render/nrrd.ts", import.meta.url).href;
    const { parseNrrd } = await import(v1Nrrd) as { parseNrrd(b: Uint8Array): Promise<{ dims: number[]; ijkToRAS: ArrayLike<number>; data: ArrayLike<number> }> };
    const want = await parseNrrd(await Deno.readFile(nrrd));
    const { readCopyVolume, copyVolumes } = await import("../../core/zarr-copy.ts");
    const copy = new URL(`file://${out.split("/").map(encodeURIComponent).join("/")}/file-test.zarr/`);
    // Not made from DICOM files in a database: its group says the header file is absent, and there is none.
    const group = JSON.parse(await Deno.readTextFile(`${out}/file-test.zarr/zarr.json`)).attributes.albula;
    assertEquals([group.version, group.headers], [ALBULA_EXT_VERSION, { absent: "not made from DICOM files in a database" }]);
    assertEquals(await Deno.stat(`${out}/file-test.zarr/${HEADERS_FILE}`).then(() => true, () => false), false);
    assertEquals(await copyVolumes(copy), [""]);
    const got = await readCopyVolume(copy, 0);
    assertEquals(got.dims, want.dims);
    assertEquals(got.ijkToRAS, Array.from(want.ijkToRAS));
    assertEquals(got.voxels.length, want.data.length);
    for (let i = 0; i < got.voxels.length; i++) if (got.voxels[i] !== want.data[i]) throw new Error(`voxel ${i}: ${got.voxels[i]}, not ${want.data[i]}`);
    assert(got.display.window > 0);
  } finally {
    await Deno.remove(out, { recursive: true });
  }
});

Deno.test("convert: a working copy of an NRRD file keeps the file's own type -- every whole-number type and floats, raw, packed and big-endian; 64-bit floats refused in words", async () => {
  // Ron, 2026-11-15: "teach the copy the type" (critic qa/2026-11-15-save-as-files.md, finding 1: every NRRD became floats).
  const { copyOfVolumeFile } = await import("./convert.ts");
  const { readCopyVolume } = await import("../../core/zarr-copy.ts");
  const out = await Deno.makeTempDir({ prefix: "albula typed copy " });
  const dims = [5, 4, 3], n = 60;
  const cases: [string, string, (i: number) => number, string][] = [
    ["uchar", "|u1", (i) => (i * 7) % 256, "Uint8Array"], ["signed char", "|i1", (i) => ((i * 7) % 256) - 128, "Int8Array"],
    ["short", "<i2", (i) => i * 517 - 15000, "Int16Array"], ["ushort", "<u2", (i) => i * 1031, "Uint16Array"],
    ["int", "<i4", (i) => i * 33_554_467 - 1_000_000_000, "Int32Array"], ["uint", "<u4", (i) => i * 70_000_001, "Uint32Array"],
    ["float", "<f4", (i) => Math.fround(i * 0.37 - 5), "Float32Array"],
  ];
  const write = async (file: string, type: string, values: number[], o: { endian?: "big"; gzip?: boolean } = {}) => {
    const bpp = ({ uchar: 1, "signed char": 1, short: 2, ushort: 2, int: 4, uint: 4, float: 4, double: 8 } as Record<string, number>)[type];
    const body = new Uint8Array(n * bpp), dv = new DataView(body.buffer), le = o.endian !== "big";
    values.forEach((v, i) => {
      const at = i * bpp;
      if (type === "uchar") dv.setUint8(at, v); else if (type === "signed char") dv.setInt8(at, v);
      else if (type === "short") dv.setInt16(at, v, le); else if (type === "ushort") dv.setUint16(at, v, le);
      else if (type === "int") dv.setInt32(at, v, le); else if (type === "uint") dv.setUint32(at, v, le);
      else if (type === "float") dv.setFloat32(at, v, le); else dv.setFloat64(at, v, le);
    });
    const data = o.gzip ? new Uint8Array(await new Response(new Response(body).body!.pipeThrough(new CompressionStream("gzip"))).arrayBuffer()) : body;
    const head = `NRRD0004\ntype: ${type}\ndimension: 3\nspace: right-anterior-superior\nsizes: ${dims.join(" ")}\nspace directions: (1,0,0) (0,1,0) (0,0,2)\nkinds: domain domain domain\nendian: ${le ? "little" : "big"}\nencoding: ${o.gzip ? "gzip" : "raw"}\nspace origin: (0,0,0)\n\n`;
    const h = new TextEncoder().encode(head), all = new Uint8Array(h.length + data.length);
    all.set(h); all.set(data, h.length);
    await Deno.writeFile(file, all);
  };
  try {
    for (const [type, dtype, value, ctor] of cases) {
      for (const o of [{}, { endian: "big" as const }, { gzip: true }]) {
        const values = Array.from({ length: n }, (_, i) => value(i));
        const id = `file-${dtype.replace(/[<|]/g, "")}-${o.endian ?? (o.gzip ? "gz" : "raw")}`;
        await write(`${out}/${id}.nrrd`, type, values, o);
        await copyOfVolumeFile(`${out}/${id}.nrrd`, out, id);
        const got = await readCopyVolume(new URL(`file://${out.split("/").map(encodeURIComponent).join("/")}/${id}.zarr/`), 0);
        assertEquals([got.dtype, got.voxels.constructor.name], [dtype, ctor], id);
        assertEquals(Array.from(got.voxels), values, `${id}: the values`);
      }
    }
    await write(`${out}/f8.nrrd`, "double", Array.from({ length: n }, (_, i) => i / 3));
    let refused = "";
    try { await copyOfVolumeFile(`${out}/f8.nrrd`, out, "file-f8"); } catch (e) { refused = (e as Error).message; }
    assert(refused.includes("64-bit numbers, which Albula cannot show yet"), refused);
  } finally {
    await Deno.remove(out, { recursive: true });
  }
});
