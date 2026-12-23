// Save as… to a file, the server's half (2026-11-15): the file streamed from the working copy, slab by slab, is the same
// file the page's writers make from the whole volume, byte for byte (NRRD, NIfTI), and the packed NRRD unpacks to the
// same voxels; never over a file there; a damaged piece stops it with words saying what to do and leaves no file, as a file or as DICOM. Reads a real working copy
// of the brain tumor test cases (version 2's databases, read only); writes only in a temporary folder.

import { assert, assertEquals, assertRejects } from "jsr:@std/assert";
import { readCopyVolume } from "./core/zarr-copy.ts";
import { saveVolumeAs } from "./load-save/server/save-as.ts";
import { writeNrrd } from "./io/server/nrrd.ts";
import { copyAsNrrd } from "./io/server/copy-as-nrrd.ts";
import { writeNifti } from "./load-save/server/writers/nifti.ts";


// The real databases, read only, as the build gives them to the tests (its settings folder is the tests' own since
// 2026-11-17, critic settings by module, finding 7).
const TEST_DATABASES = Deno.env.get("ALBULA_TEST_DATABASES");
if (!TEST_DATABASES) throw new Error("ALBULA_TEST_DATABASES is not set: the databases folder the build gives the tests (build.ts --test sets it).");
const DB = `${TEST_DATABASES}/Brain tumor test cases`;
const SERIES = "2.25.69777344630707496352331030203682138526"; // the float diffusion scan of the memory test (32-bit floats)
const SMALL = "2.25.100768737287729645917211724863429064308"; // the small two-volume MR of the memory test

Deno.test("save as: the server's file is the page writer's file, byte for byte; packed unpacks to the same voxels; never over a file; a damaged piece leaves nothing", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula save as " });
  try {
    for (const series of [SERIES, SMALL]) {
      const folder = `${DB}/SlicerAlbula-Zarr/${series}.zarr`;
      const copy = new URL(`file://${folder.split("/").map(encodeURIComponent).join("/")}/`);
      for (const frame of series === SMALL ? [0, 1] : [0]) {
        const v = await readCopyVolume(copy, frame, 1);
        const vol = { dims: v.dims, ijkToRAS: v.ijkToRAS, data: v.voxels, dtype: v.dtype };
        const nrrd = await saveVolumeAs(tmp, folder, frame, `scan ${series.slice(-4)} ${frame}`, "nrrd", {}, copyAsNrrd);
        assertEquals(nrrd.name, `scan_${series.slice(-4)}_${frame}.nrrd`);
        assertEquals(await Deno.readFile(`${tmp}/${nrrd.name}`), await writeNrrd(vol), `${series} ${frame}: NRRD`);
        const nii = await saveVolumeAs(tmp, folder, frame, `scan ${series.slice(-4)} ${frame}`, "nifti");
        assertEquals(await Deno.readFile(`${tmp}/${nii.name}`), writeNifti(vol), `${series} ${frame}: NIfTI`);
        const gz = await saveVolumeAs(tmp, folder, frame, `scan ${series.slice(-4)} ${frame}`, "nrrd-gz", {}, copyAsNrrd);
        assertEquals(gz.name, `scan_${series.slice(-4)}_${frame} 2.nrrd`, "never over the first file: the next name");
        const bytes = await Deno.readFile(`${tmp}/${gz.name}`);
        const at = new TextDecoder().decode(bytes.subarray(0, 2000)).indexOf("\n\n") + 2;
        assert(new TextDecoder().decode(bytes.subarray(0, at)).includes("encoding: gzip"));
        const unpacked = new Uint8Array(await new Response(new Response(bytes.subarray(at)).body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
        assertEquals(unpacked, new Uint8Array(v.voxels.buffer, v.voxels.byteOffset, v.voxels.byteLength), `${series} ${frame}: packed`);
      }
    }
    // A damaged copy: one byte of volume 0's first piece changed, in the middle and at the end of its packed bytes. The
    // save stops with plain words, and nothing is left under the name.
    for (const where of ["middle", "end"] as const) {
      const bad = `${tmp}/bad-${where}.zarr`;
      await new Deno.Command("cp", { args: ["-R", `${DB}/SlicerAlbula-Zarr/${SERIES}.zarr`, bad] }).output();
      const piece = `${bad}/0/c/0/0/0`; // the series' volumes are the folders 0, 1, …
      const p = await Deno.readFile(piece);
      p[where === "middle" ? p.length >> 1 : p.length - 1] ^= 0xff;
      await Deno.writeFile(piece, p);
      const out = `${tmp}/out-${where}`;
      await Deno.mkdir(out);
      // With what to do (Check makes the copy again: database/server/check.ts, 84f0569), for a file and for DICOM alike.
      const advice = "Albula's stored copy of this scan is damaged, so the file was not saved. Check this database, under Manage databases, makes the copy again from the original files";
      await assertRejects(() => saveVolumeAs(out, bad, 0, "damaged", "nrrd", {}, copyAsNrrd), Error, advice);
      const { saveEnhancedAs } = await import("./load-save/server/save-as.ts");
      const { BODY_REGIONS } = await import("./load-save/shared/dicom-anatomy.ts");
      await assertRejects(() => saveEnhancedAs(out, bad, 0, "damaged", { kind: "MR", region: BODY_REGIONS[0].code, laterality: "U", safetyAgency: "IEC" }, {}), Error, advice);
      const left = [];
      for await (const e of Deno.readDir(out)) left.push(e.name);
      assertEquals(left, [], `${where}: no file and no part file left`);
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

const T1 = "2.25.133289030894218843999280441456670977474"; // sub-CON04's T1, one file per slice

Deno.test("save as: DICOM as received -- the series' own files, byte for byte: many in one folder named after the scan (the next name for a second), one as a file; none for a scan that came as no files", async () => {
  const { saveOriginalsAs } = await import("./load-save/server/save-as.ts");
  // Load / Save's answer asks the database module for the series' files (addresses.ts) and hands them to saveOriginalsAs.
  const { seriesFiles } = await import("./database/server/database.ts");
  const tmp = await Deno.makeTempDir({ prefix: "albula save received " });
  const hash = async (p: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", await Deno.readFile(p)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const originals = seriesFiles(DB, T1);
    assert(originals.length > 1, `the T1 has ${originals.length} files`);
    const r = await saveOriginalsAs(tmp, seriesFiles(DB, T1), "CON04 T1");
    assertEquals([r.name, r.files], ["CON04_T1", originals.length]);
    const out = (await Array.fromAsync(Deno.readDir(`${tmp}/CON04_T1`))).map((e) => e.name).sort();
    assertEquals(out.length, originals.length);
    const want = (await Promise.all(originals.map(hash))).sort(), got = (await Promise.all(out.map((f) => hash(`${tmp}/CON04_T1/${f}`)))).sort();
    assertEquals(got, want, "byte for byte");
    assertEquals(r.bytes, (await Promise.all(originals.map((p) => Deno.stat(p)))).reduce((a, s) => a + s.size, 0));
    // A second save of the same name: the next name, the first untouched; no part folder left.
    assertEquals((await saveOriginalsAs(tmp, seriesFiles(DB, T1), "CON04 T1")).name, "CON04_T1 2");
    // One file (the small MR is one multi-frame file holding both its volumes): a file, byte for byte.
    const one = seriesFiles(DB, SMALL);
    assertEquals(one.length, 1);
    const f = await saveOriginalsAs(tmp, seriesFiles(DB, SMALL), "small MR");
    assertEquals([f.name, f.files, await hash(`${tmp}/small_MR.dcm`)], ["small_MR.dcm", 1, await hash(one[0])]);
    assertEquals((await Array.fromAsync(Deno.readDir(tmp))).map((e) => e.name).sort(), ["CON04_T1", "CON04_T1 2", "small_MR.dcm"]);
    // A scan that came as no files the record lists: refused in words, nothing made.
    await assertRejects(() => saveOriginalsAs(tmp, seriesFiles(DB, "file-not-a-series"), "x"), Error, "did not come as DICOM files");
    assertEquals((await Array.fromAsync(Deno.readDir(tmp))).length, 3);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("save as: a scan wider than NIfTI holds is refused in words, not written with a wrong size; NRRD takes it", async () => {
  // Critic 2026-11-15 save as, finding 2: a NIfTI of a scan 40,000 voxels wide was written with a negative size.
  const { copyOfVolumeFile } = await import("./database/server/convert.ts");
  const tmp = await Deno.makeTempDir({ prefix: "albula save wide " });
  try {
    const n = 40000, body = new Uint8Array(n);
    const head = new TextEncoder().encode(`NRRD0004\ntype: uchar\ndimension: 3\nspace: right-anterior-superior\nsizes: ${n} 1 1\nspace directions: (1,0,0) (0,1,0) (0,0,1)\nkinds: domain domain domain\nencoding: raw\nspace origin: (0,0,0)\n\n`);
    const file = new Uint8Array(head.length + n);
    file.set(head); file.set(body, head.length);
    await Deno.writeFile(`${tmp}/wide.nrrd`, file);
    await copyOfVolumeFile(`${tmp}/wide.nrrd`, tmp, "file-wide");
    await Deno.mkdir(`${tmp}/out`);
    await assertRejects(() => saveVolumeAs(`${tmp}/out`, `${tmp}/file-wide.zarr`, 0, "wide", "nifti"), Error, "cannot hold a scan more than 32,767 voxels across");
    assertEquals((await Array.fromAsync(Deno.readDir(`${tmp}/out`))).length, 0);
    assertEquals((await saveVolumeAs(`${tmp}/out`, `${tmp}/file-wide.zarr`, 0, "wide", "nrrd", {}, copyAsNrrd)).name, "wide.nrrd");
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});
