// A FILE'S SCAN PUT INTO A DATABASE (file-scan.ts; step 6 piece 4d): a volume file's working copy in a scratch place becomes
// a DICOM series in a database (version 1's classic images, its patient and study made from the person's answers), read
// back on the same grid with the same values; the file's name in the patient's comments; an ID already there reuses that
// patient; the staging folder gone. NRRD files of three layouts (Slicer's LPS, a RAS one with slices going down, an oblique
// one), each the same lattice (the one whose slices ran downward numbered from the other end, as DICOM's readers stack them); a fraction rounded and said; answers checked; a copy that is gone refused in words.

import { assert, assertEquals } from "jsr:@std/assert";
import { createRecord, openRecord, RECORD_FILE } from "./record.ts";
import { COPY_FOLDER, copyState } from "./copies.ts";
import { copyOfVolumeFile } from "./convert.ts";
import { checkSubject, putFileScanAsJob, VOLUMES_FOLDER } from "./file-scan.ts";
import { renumber, sameLattice } from "../../core/lattice.ts";
import { readCopyVolume } from "../../core/zarr-copy.ts";

const dims = [6, 5, 4], n = 120;
const url = (p: string) => new URL(`file://${p.split("/").map(encodeURIComponent).join("/")}/`);
const noReserve = () => ({ ok: true as const, release: () => {} });

async function nrrd(file: string, type: "short" | "float", values: number[], space: string, directions: string, origin: string) {
  const bpp = type === "short" ? 2 : 4;
  const body = new Uint8Array(n * bpp), dv = new DataView(body.buffer);
  values.forEach((v, i) => type === "short" ? dv.setInt16(i * 2, v, true) : dv.setFloat32(i * 4, v, true));
  const head = `NRRD0004\ntype: ${type}\ndimension: 3\nspace: ${space}\nsizes: ${dims.join(" ")}\nspace directions: ${directions}\nkinds: domain domain domain\nendian: little\nencoding: raw\nspace origin: ${origin}\n\n`;
  const h = new TextEncoder().encode(head), all = new Uint8Array(h.length + body.length);
  all.set(h);
  all.set(body, h.length);
  await Deno.writeFile(file, all);
}

async function world() {
  const top = await Deno.makeTempDir({ prefix: "albula file scan " });
  const scratch = `${top}/scratch`, db = `${top}/Main`;
  await Deno.mkdir(`${scratch}/${COPY_FOLDER}`, { recursive: true });
  await Deno.mkdir(db);
  createRecord(`${db}/${RECORD_FILE}`).close();
  return { top, scratch, db };
}

const subject = (o: Partial<Record<string, string>> = {}) => checkSubject({ patientName: "head", patientID: "head-20261123-1942", studyDescription: "", modality: "MR", from: "head.nrrd", ...o });

Deno.test("a file's scan into a database: three layouts, each read back as the same lattice with the same values; the patient and study made, the file named in the comments; the staging folder gone", async () => {
  const w = await world();
  try {
    const layouts: [string, string, string, string][] = [
      ["lps", "left-posterior-superior", "(0.9,0,0) (0,0.9,0) (0,0,1.5)", "(-10,20,-30)"],
      ["ras-down", "right-anterior-superior", "(1,0,0) (0,1,0) (0,0,-2)", "(5,5,40)"],
      ["oblique", "left-posterior-superior", "(0.8660254,0.5,0) (-0.5,0.8660254,0) (0,0,1.2)", "(1,2,3)"],
    ];
    const values = Array.from({ length: n }, (_, i) => i * 37 - 1500);
    for (const [id, space, dirs, origin] of layouts) {
      await nrrd(`${w.top}/${id}.nrrd`, "short", values, space, dirs, origin);
      await copyOfVolumeFile(`${w.top}/${id}.nrrd`, `${w.scratch}/${COPY_FOLDER}`, `file-${id}`);
      const s = subject({ patientID: `pid-${id}`, from: `${id}.nrrd` });
      assert(!("why" in s));
      const r = await putFileScanAsJob({ folder: w.db, scratch: w.scratch, id: `file-${id}`, name: `${id}.nrrd`, subject: s }, "Main", noReserve);
      assert(r.ok, `${id}: ${JSON.stringify(r)}`);
      const rec = openRecord(w.db);
      try {
        assertEquals((rec.prepare("SELECT COUNT(*) AS n FROM images WHERE series = ?").get(r.series) as { n: number }).n, dims[2]);
        assertEquals(rec.prepare("SELECT p.name, p.patient_id, p.comments, st.description, se.modality, se.description AS sd FROM series se JOIN studies st ON st.uid = se.study JOIN patients p ON p.id = st.patient WHERE se.uid = ?").get(r.series),
          { name: "head", patient_id: `pid-${id}`, comments: `Loaded from ${id}.nrrd`, description: `Loaded from ${id}.nrrd`, modality: "MR", sd: `${id}.nrrd` });
        assertEquals(await copyState(rec, w.db, r.series), { valid: true });
        const file = (rec.prepare("SELECT file FROM images WHERE series = ? LIMIT 1").get(r.series) as { file: string }).file;
        assert(file.startsWith(`${VOLUMES_FOLDER}/`), file);
      } finally {
        rec.close();
      }
      const a = await readCopyVolume(url(`${w.scratch}/${COPY_FOLDER}/file-${id}.zarr`), 0, 1);
      const b = await readCopyVolume(url(`${w.db}/${COPY_FOLDER}/${r.series}.zarr`), 0, 1);
      // The same lattice; the slices of the file that ran downward come back numbered from the other end.
      const same = sameLattice(a, b);
      assert(!("why" in same), `${id}: ${JSON.stringify(same)}`);
      assertEquals(id === "ras-down" ? "renumber" in same && same.renumber : "same" in same, id === "ras-down" ? { axis: [0, 1, 2], flip: [false, false, true] } : true, id);
      const want = "renumber" in same ? Array.from(renumber(Int16Array.from(values), dims, same.renumber)) : values;
      assertEquals(Array.from(b.voxels), want, `${id}: the values`);
    }
    assertEquals(await Deno.stat(`${w.db}/SlicerAlbula-Import`).then(() => true, () => false), false, "the staging folder is gone");
  } finally {
    await Deno.remove(w.top, { recursive: true });
  }
});

Deno.test("a file's scan into a database: an ID already there reuses that patient; fractions rounded within a hundredth; slices tilted off the normal refused before writing; a copy that is gone refused in words; the answers checked", async () => {
  const w = await world();
  try {
    const frac = Array.from({ length: n }, (_, i) => Math.fround(i * 0.37 - 5));
    await nrrd(`${w.top}/f.nrrd`, "float", frac, "left-posterior-superior", "(1,0,0) (0,1,0) (0,0,1)", "(0,0,0)");
    await copyOfVolumeFile(`${w.top}/f.nrrd`, `${w.scratch}/${COPY_FOLDER}`, "file-f");
    const s = subject({ patientID: "same" });
    assert(!("why" in s));
    const one = await putFileScanAsJob({ folder: w.db, scratch: w.scratch, id: "file-f", name: "f.nrrd", subject: s }, "Main", noReserve);
    const two = await putFileScanAsJob({ folder: w.db, scratch: w.scratch, id: "file-f", name: "f again", subject: s }, "Main", noReserve);
    assert(one.ok && two.ok, JSON.stringify([one, two]));
    const rec = openRecord(w.db);
    try {
      assertEquals((rec.prepare("SELECT COUNT(*) AS n FROM patients WHERE patient_id = 'same'").get() as { n: number }).n, 1);
      assertEquals((rec.prepare("SELECT COUNT(*) AS n FROM studies").get() as { n: number }).n, 2);
    } finally {
      rec.close();
    }
    const b = await readCopyVolume(url(`${w.db}/${COPY_FOLDER}/${one.series}.zarr`), 0, 1);
    const worst = Math.max(...Array.from(b.voxels, (v, i) => Math.abs(v - frac[i])));
    assert(worst < 0.01, `rounded within a hundredth: ${worst}`);
    // SLICES TILTED off the plane's normal: refused before anything is written (the 4d critic, finding 2).
    const t = 0.5 * Math.PI / 180;
    await nrrd(`${w.top}/tilt.nrrd`, "short", Array.from({ length: n }, (_, i) => i), "left-posterior-superior", `(1,0,0) (0,1,0) (0,${Math.sin(t)},${Math.cos(t)})`, "(0,0,0)");
    await copyOfVolumeFile(`${w.top}/tilt.nrrd`, `${w.scratch}/${COPY_FOLDER}`, "file-tilt");
    const tilted = await putFileScanAsJob({ folder: w.db, scratch: w.scratch, id: "file-tilt", name: "tilt.nrrd", subject: s }, "Main", noReserve);
    assert(!tilted.ok && /slices are tilted .* moving the image by up to 0\.03 mm/.test(tilted.why), JSON.stringify(tilted));
    const rec2 = openRecord(w.db);
    try {
      assertEquals((rec2.prepare("SELECT COUNT(*) AS n FROM series").get() as { n: number }).n, 2, "nothing written for it");
    } finally {
      rec2.close();
    }
    const gone = await putFileScanAsJob({ folder: w.db, scratch: w.scratch, id: "file-gone", name: "x", subject: s }, "Main", noReserve);
    assert(!gone.ok && /copy of the file is gone/.test(gone.why), JSON.stringify(gone));
    const notFile = await putFileScanAsJob({ folder: w.db, scratch: w.scratch, id: "../Main", name: "x", subject: s }, "Main", noReserve);
    assert(!notFile.ok && /not one opened from a file/.test(notFile.why));
    const full = await putFileScanAsJob({ folder: w.db, scratch: w.scratch, id: "file-f", name: "x", subject: s }, "Main", () => ({ ok: false as const, free: 1e8, others: false }));
    assert(!full.ok && full.reason === "memory" && /needs about/.test(full.why));
    assertEquals(checkSubject({ patientName: "a", patientID: "b", modality: "US", from: "x" }), { why: "The kind of scan is one of CT, MR, PET or NM." });
    assertEquals(checkSubject({ patientName: " ", patientID: "b", modality: "CT", from: "x" }), { why: "The patient needs a name and an ID." });
    assertEquals(checkSubject({ patientName: "a\\b", patientID: "c", modality: "CT", from: "x.nii" }), { patientName: "a b", patientID: "c", studyDescription: "Loaded from x.nii", modality: "CT", from: "x.nii" });
  } finally {
    await Deno.remove(w.top, { recursive: true });
  }
});
