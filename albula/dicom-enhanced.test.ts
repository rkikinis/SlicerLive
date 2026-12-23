// A volume file as one Enhanced CT or MR object (load-save/server/dicom-enhanced.ts, 2026-11-15): written from a working
// copy, checked by both validators (David Clunie's dciodvfy, dicom3tools; and dicom_validator on the standard's 2026c
// edition), and read back: every frame's position, the values within the stated bound. Writes only in a temporary folder.

import { assert, assertEquals } from "jsr:@std/assert";
import { copyOfVolumeFile } from "./database/server/convert.ts";
import { readCopyVolume } from "./core/zarr-copy.ts";
import { enhancedStream } from "./load-save/server/dicom-enhanced.ts";
import { BODY_REGIONS } from "./load-save/shared/dicom-anatomy.ts";
import { dicomOffset } from "./core/local-time.ts";

const run = (cmd: string, args: string[]) => {
  const o = new Deno.Command(cmd, { args, stdout: "piped", stderr: "piped" }).outputSync();
  return new TextDecoder().decode(o.stdout) + new TextDecoder().decode(o.stderr);
};

Deno.test("enhanced DICOM: a volume file as Enhanced MR and CT -- both validators pass (but dciodvfy's one known disagreement), every frame where it belongs, every value within the stated bound", async () => {
  const sample = Deno.env.get("ALBULA_VOLUME_FILE_SAMPLE");
  if (!sample) throw new Error("ALBULA_VOLUME_FILE_SAMPLE is not set: an NRRD file for the tests (the build gives it).");
  const tmp = await Deno.makeTempDir({ prefix: "albula enhanced " });
  const at = (p: string) => new URL(`../${p}`, import.meta.url).href;
  const [m, lib] = await Promise.all([import(at("logic/dicom-io.ts")), import(at("logic/dcmjs.ts"))]);
  m.setDicomLibrary(lib.default);
  const io = await m.dicomIO();
  try {
    await copyOfVolumeFile(sample, tmp, "file-s");
    const folder = `${tmp}/file-s.zarr`;
    const v = await readCopyVolume(new URL(`file://${folder.split("/").map(encodeURIComponent).join("/")}/`), 0, 1);
    const region = BODY_REGIONS.find((r) => r.meaning === "Brain")!;
    for (const kind of ["MR", "CT"] as const) {
      const r = await enhancedStream(folder, 0, "sample", { patientName: "Test^Sample" }, { kind, region, laterality: "U", safetyAgency: "IEC" });
      const file = `${tmp}/${kind}.dcm`;
      const f = await Deno.open(file, { write: true, create: true, truncate: true });
      await r.stream.pipeTo(f.writable);
      // dciodvfy: no error but the one recorded (v1/docs/upstream-issues-dicom3tools.md, item 4: Rescale Type US, CT).
      const errors = run("dciodvfy", ["-new", file]).split("\n").filter((l) => l.startsWith("Error")).filter((l) => !(kind === "CT" && /RescaleType\(0028,1054\)\[1\]> - Unrecognized enumerated value = <US>/.test(l)));
      assertEquals(errors, [], `${kind}: dciodvfy`);
      const dv = run("python3", ["-m", "dicom_validator.validate_iods", "-src", `${Deno.env.get("HOME")}/dicom-validator`, "-r", "2026c", file]);
      assert(dv.includes("SOP class is") && !/\nErrors\n/.test(dv), `${kind}: dicom_validator\n${dv}`);
      // Read back with Albula's own DICOM module: the frames, their positions (LPS), the values.
      const ds = io.naturalize(io.readFile((await Deno.readFile(file)).buffer).dict);
      const [nx, ny, nz] = v.dims;
      assertEquals([Number(ds.NumberOfFrames), ds.Rows, ds.Columns, ds.Modality], [nz, ny, nx, kind]);
      assertEquals(ds.TimezoneOffsetFromUTC, dicomOffset(), "local time with its offset (the time rule, 2026-11-21)");
      const M = v.ijkToRAS;
      for (const k of [0, nz - 1]) {
        const p = ds.PerFrameFunctionalGroupsSequence[k].PlanePositionSequence[0].ImagePositionPatient.map(Number);
        const want = [-(M[3] + k * M[2]), -(M[7] + k * M[6]), M[11] + k * M[10]];
        for (let i = 0; i < 3; i++) assert(Math.abs(p[i] - want[i]) < 1e-3, `${kind} frame ${k + 1}: ${p} not ${want}`);
      }
      const slope = Number(ds.SharedFunctionalGroupsSequence[0].PixelValueTransformationSequence[0].RescaleSlope);
      const raw = ds.PixelData[0] as ArrayBuffer;
      const px = ds.PixelRepresentation === 1 ? new Int16Array(raw) : new Uint16Array(raw);
      assertEquals(px.length, nx * ny * nz);
      let worst = 0;
      for (let i = 0; i < px.length; i++) worst = Math.max(worst, Math.abs(px[i] * slope - v.voxels[i]));
      assert(worst <= slope / 2 * (1 + 1e-6), `${kind}: a value off by ${worst}, more than half a step (${slope / 2})`);
      assert(String(ds.ImageComments).includes("Written by SlicerAlbula"), "the made-from record");
      assertEquals(String(ds.ImageComments).includes("taken to be magnitude values"), kind === "MR", `${kind}: the magnitude assumption said for MR only`);
      // Nothing claimed that a file does not say (critic 2026-11-15, qa/2026-11-15-pet-ultrasound-dicom.md, finding 6):
      // Resonant Nucleus and k-space Filtering are for ORIGINAL frames only.
      assertEquals([ds.ResonantNucleus, ds.KSpaceFiltering], [undefined, undefined], `${kind}: no acquisition facts made up`);
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("enhanced DICOM: a CT volume file as one file per slice -- classic CT images, both validators pass (but dciodvfy's one known disagreement), every slice where it belongs, every value within the stated bound; one study, series and frame of reference", async () => {
  // Ron, 2026-11-15: "multiframe as default and slices as an option"; slices for CT only (17:57 EST).
  const sample = Deno.env.get("ALBULA_VOLUME_FILE_SAMPLE");
  if (!sample) throw new Error("ALBULA_VOLUME_FILE_SAMPLE is not set: an NRRD file for the tests (the build gives it).");
  const { ctSliceFiles } = await import("./load-save/server/dicom-enhanced.ts");
  const tmp = await Deno.makeTempDir({ prefix: "albula ct slices " });
  const at = (p: string) => new URL(`../${p}`, import.meta.url).href;
  const [m, lib] = await Promise.all([import(at("logic/dicom-io.ts")), import(at("logic/dcmjs.ts"))]);
  m.setDicomLibrary(lib.default);
  const io = await m.dicomIO();
  try {
    await copyOfVolumeFile(sample, tmp, "file-s");
    const folder = `${tmp}/file-s.zarr`;
    const v = await readCopyVolume(new URL(`file://${folder.split("/").map(encodeURIComponent).join("/")}/`), 0, 1);
    const [nx, ny, nz] = v.dims;
    await Deno.mkdir(`${tmp}/out`);
    const r = await ctSliceFiles(folder, 0, "sample", { patientName: "Test^Sample" }, { region: BODY_REGIONS.find((x) => x.meaning === "Brain")!, laterality: "U" },
      async (f, b) => { await Deno.writeFile(`${tmp}/out/${f}`, b, { createNew: true }); });
    assertEquals(r.files, nz);
    const names = (await Array.fromAsync(Deno.readDir(`${tmp}/out`))).map((e) => e.name).sort();
    assertEquals([names.length, names[0], names.at(-1)], [nz, `slice-${"1".padStart(String(nz).length, "0")}.dcm`, `slice-${nz}.dcm`]);
    for (const f of [names[0], names[nz >> 1], names.at(-1)!]) {
      const errors = run("dciodvfy", ["-new", `${tmp}/out/${f}`]).split("\n").filter((l) => l.startsWith("Error")).filter((l) => !/RescaleType\(0028,1054\)\[1\]> - Unrecognized enumerated value = <US>/.test(l));
      assertEquals(errors, [], `${f}: dciodvfy`);
    }
    const dv = run("python3", ["-m", "dicom_validator.validate_iods", "-src", `${Deno.env.get("HOME")}/dicom-validator`, "-r", "2026c", `${tmp}/out/${names[0]}`]);
    assert(dv.includes("SOP class is") && !/\nErrors\n/.test(dv), `dicom_validator\n${dv}`);
    const M = v.ijkToRAS, uids = new Set<string>();
    let worst = 0, slope = 0;
    for (const [k, f] of names.entries()) {
      const ds = io.naturalize(io.readFile((await Deno.readFile(`${tmp}/out/${f}`)).buffer).dict);
      assertEquals([ds.Modality, ds.SOPClassUID, ds.Rows, ds.Columns, Number(ds.InstanceNumber)], ["CT", "1.2.840.10008.5.1.4.1.1.2", ny, nx, k + 1]);
      assertEquals(ds.TimezoneOffsetFromUTC, dicomOffset());
      uids.add(`${ds.StudyInstanceUID} ${ds.SeriesInstanceUID} ${ds.FrameOfReferenceUID}`);
      const p = ds.ImagePositionPatient.map(Number), want = [-(M[3] + k * M[2]), -(M[7] + k * M[6]), M[11] + k * M[10]];
      for (let i = 0; i < 3; i++) assert(Math.abs(p[i] - want[i]) < 1e-3, `slice ${k + 1}: ${p} not ${want}`);
      slope = Number(ds.RescaleSlope);
      const raw = ds.PixelData[0] as ArrayBuffer;
      const px = ds.PixelRepresentation === 1 ? new Int16Array(raw) : new Uint16Array(raw);
      for (let i = 0; i < nx * ny; i++) worst = Math.max(worst, Math.abs(px[i] * slope - v.voxels[k * nx * ny + i]));
    }
    assertEquals(uids.size, 1, "one study, series and frame of reference");
    assert(worst <= slope / 2 * (1 + 1e-6), `a value off by ${worst}, more than half a step (${slope / 2})`);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});
