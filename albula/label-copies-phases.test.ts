// A SEGMENTATION DRAWN ON ONE TIME POINT OF A SERIES IN TIME GETS ITS WORKING COPY ON THAT TIME POINT (database/server/
// label-copies.ts scanGrid with the I/O module's reader and writer; here, outside both modules, as a test that uses two).
// The regression of 2026-12-13: Albula's start remade the segmentations' working copies with reader 2, and the job read
// every segmentation on volume 0 of its scan; ten in SlicerAlbulaMain lie on another phase of a multi-phase CT series
// (PD-1-Lung-00003, -00011, -00016) and were refused, "it lies between the scan's slices", where reader 1 had folded them
// onto volume 0 without a word. Now the job asks which volume the file names by images, as the database window does.
// A database of its own in a temporary folder: one CT series of three phases (one series, three volumes of other lengths
// and places, as those CTs are), its working copy as the converter describes it, and a segmentation saved on phase 2.

import { assert, assertEquals } from "jsr:@std/assert";
import { createRecord } from "./database/server/record.ts";
import { CONVERTER, sourceStamp } from "./database/server/copies.ts";
import { labelCopiesSoon, useLabelCopyAsks } from "./database/server/label-copies.ts";
import { readLabelCopy } from "./database/server/label-copy.ts";
import { DICOM_SEG_READER, readDicomSeg } from "./io/server/read-dicom-seg.ts";
import { segmentationReferences } from "./io/server/seg-refs.ts";
import { segmentationToDicomSeg } from "./io/server/dicom-seg.ts";

// deno-lint-ignore no-explicit-any
const v1 = (p: string): Promise<any> => import(new URL(`../logic/${p}`, import.meta.url).href);
const { makeCtSeries } = await v1("test-dicom.ts");
const series = await v1("readers/dicom-series.ts");
series.setDcmjs((await v1("dcmjs.ts")).default);
const { dicomIO } = await v1("dicom-io.ts");

const SCAN = "2.25.9200", SEG = "2.25.9201";
/** The three phases: slices and where the first lies (mm), as the real ones differ (129, 179, 139 slices there). */
const PHASES = [{ nz: 5, z0: 0 }, { nz: 7, z0: -5 }, { nz: 6, z0: 2.5 }];
const NX = 8, NY = 6;

/** The database of three phases, the segmentation saved on phase 2; `images`: each volume's images as its copy lists them,
 *  changed by the test (the same one image for two volumes, as a multi-frame scan has), with frame numbers. */
async function phasesDatabase(root: string, images?: (uids: string[][]) => { uids: string[]; frameNumbers?: number[] }[]) {
  {
    const dcm = await dicomIO();
    // One series (SCAN), three phases, each its own instances; files under ct/.
    await Deno.mkdir(`${root}/ct`);
    const phases: { files: Uint8Array[]; vol: { dims: [number, number, number]; ijkToRAS: number[]; meta: Record<string, unknown> } }[] = [];
    const names: string[] = [];
    for (const [p, { nz, z0 }] of PHASES.entries()) {
      const made = await makeCtSeries(NX, NY, nz, { spacing: 0.5, sliceThickness: 2.5 });
      const files: Uint8Array[] = made.instances.map((b: ArrayBuffer, k: number) => {
        const f = dcm.readFile(b);
        const ds = dcm.naturalize(f.dict) as Record<string, unknown>;
        ds._meta = dcm.naturalize(f.meta);
        ds.SeriesInstanceUID = SCAN;
        ds.StudyInstanceUID = "1.2";
        ds.ImagePositionPatient = [0, 0, z0 + k * 2.5];
        ds.InstanceNumber = 100 * p + k + 1;
        return new Uint8Array(dcm.toFile(ds).write());
      });
      for (const [k, b] of files.entries()) { const n = `ct/p${p}-${k}.dcm`; await Deno.writeFile(`${root}/${n}`, b); names.push(n); }
      const vol = series.reconstructSeries(await series.parseInstances(files.map((b) => b.buffer.slice(0) as ArrayBuffer)));
      phases.push({ files, vol });
    }
    // Its working copy as the converter describes it: three volumes, each its grid and its images in slice order.
    const copy = `${root}/SlicerAlbula-Zarr/${SCAN}.zarr`;
    await Deno.mkdir(copy, { recursive: true });
    await Deno.writeTextFile(`${copy}/zarr.json`, JSON.stringify({ attributes: { albula: { code: `albula-converter-${CONVERTER}`, frames: ["0", "1", "2"], labels: ["1 of 3", "2 of 3", "3 of 3"] } } }));
    const listed = images?.(phases.map((x) => x.vol.meta.sopInstanceUIDs as string[]));
    for (const [p, { vol }] of phases.entries()) {
      const [nx, ny, nz] = vol.dims;
      const meta = listed ? { ...vol.meta, sopInstanceUIDs: listed[p].uids, ...(listed[p].frameNumbers ? { frameNumbers: listed[p].frameNumbers } : {}) } : vol.meta;
      await Deno.mkdir(`${copy}/${p}`);
      await Deno.writeTextFile(`${copy}/${p}/zarr.json`, JSON.stringify({
        shape: [nz, ny, nx], data_type: "int16", codecs: [{ name: "bytes", configuration: { endian: "little" } }, { name: "zstd" }],
        attributes: { duckn: { extensions: { albula: { volume: { name: "CT", dims: vol.dims, ijkToRAS: vol.ijkToRAS, dtype: "<i2", meta }, zarr: { shape: [nz, ny, nx], dtype: "<i2", chunkHashes: {} } } } } },
      }));
    }
    // The segmentation, saved on phase 2 (volume 1) as Albula's writer writes it.
    const [nx, ny, nz] = phases[1].vol.dims;
    const lab = new Uint8Array(nx * ny * nz).map((_, i) => i % 5 === 0 ? 1 : 0);
    const seg = await segmentationToDicomSeg(lab, [nx, ny, nz], [{ labelValue: 1, name: "one" }], phases[1].files.map((b) => b.buffer.slice(0) as ArrayBuffer));
    await Deno.mkdir(`${root}/SlicerAlbula-SEG`);
    await Deno.writeFile(`${root}/SlicerAlbula-SEG/${SEG}.dcm`, seg.bytes as Uint8Array);
    const st = await sourceStamp(root, names);
    const db = createRecord(`${root}/albula.sqlite`);
    try {
      db.prepare("INSERT INTO patients (id, name) VALUES (1, 'Test')").run();
      db.prepare("INSERT INTO studies (uid, patient) VALUES ('1.2', 1)").run();
      db.prepare("INSERT INTO series (uid, study, modality) VALUES (?, '1.2', 'CT')").run(SCAN);
      db.prepare("INSERT INTO series (uid, study, modality) VALUES (?, '1.2', 'SEG')").run(SEG);
      for (const [i, n] of names.entries()) db.prepare("INSERT INTO images (sop, series, file) VALUES (?, ?, ?)").run(`2.25.92000${i}`, SCAN, n);
      db.prepare("INSERT INTO images (sop, series, file) VALUES ('2.25.920100', ?, ?)").run(SEG, `SlicerAlbula-SEG/${SEG}.dcm`);
      db.prepare("INSERT INTO made_from (child, parent, kind, label, created_at) VALUES (?, ?, 'segmentation', 'test', '2026-12-13')").run(SEG, SCAN);
      db.prepare("INSERT INTO copies (series, converter, files, bytes, newest_ms, fingerprint, frames, made_at) VALUES (?, ?, ?, ?, ?, ?, 3, '2026-12-13')")
        .run(SCAN, CONVERTER, st.files, st.bytes, st.newestMs, st.fingerprint);
    } finally { db.close(); }

    return { phases, lab };
  }
}

Deno.test("label copies: a segmentation drawn on one phase of a series in time is copied on that phase, not refused on the first (the regression of 2026-12-13)", async () => {
  const root = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula label copies phases " }));
  try {
    const { phases, lab } = await phasesDatabase(root);
    // The start's job (every segmentation of the database), no maker's program: the work done here.
    useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });
    const done = await labelCopiesSoon(root, "all");
    assertEquals([done.made, done.failed, done.none], [[SEG], [], []], JSON.stringify(done));
    const back = await readLabelCopy(`${root}/SlicerAlbula-Labels/${SEG}.zarr`);
    assertEquals(back.grid, { dims: phases[1].vol.dims, ijkToRAS: phases[1].vol.ijkToRAS }, "on the phase it was drawn on");
    assertEquals(back.scanVolume, 1);
    assertEquals(back.layers[0], lab);
    assert(back.layers.length === 1);
  } finally {
    useLabelCopyAsks(undefined);
    await Deno.remove(root, { recursive: true });
  }
});

// THE SAME IMAGES IN SEVERAL VOLUMES (a multi-frame scan: every volume lists the one image; the critic of 2026-12-13,
// morning fixes, finding 2): before, the first volume won the tie without a word. Now the frames decide where the file
// gives them; where it does not, no copy is made, and why is said.
Deno.test("label copies: volumes that hold what a file names alike are told apart by frame, else no copy is made and the tie is said", async () => {
  for (const byFrame of [false, true]) {
    const root = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula label copies tie " }));
    try {
      // Volumes 1 and 2 (0 and 1 here) list phase 2's images, as one multi-frame image's frames would: volume 0 its frames
      // 1 to n, volume 1 its frames n+1 to 2n.
      const { phases, lab } = await phasesDatabase(root, (uids) => [
        { uids: uids[1].slice(0, phases0(uids)), frameNumbers: uids[1].slice(0, phases0(uids)).map((_, k) => k + 1) },
        { uids: uids[1], frameNumbers: uids[1].map((_, k) => uids[1].length + k + 1) },
        { uids: uids[2] },
      ]);
      // The file names as many of those images as both volumes hold: by image, a tie.
      const named = (phases[1].vol.meta.sopInstanceUIDs as string[]).slice(0, PHASES[0].nz);
      useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER,
        drawnOn: async () => ({ series: SCAN, instances: named, ...(byFrame ? { frames: named.map((uid, k) => ({ uid, frame: PHASES[1].nz + k + 1 })) } : {}) }) });
      const done = await labelCopiesSoon(root, "all");
      if (byFrame) {
        assertEquals([done.made, done.failed], [[SEG], []], JSON.stringify(done));
        const back = await readLabelCopy(`${root}/SlicerAlbula-Labels/${SEG}.zarr`);
        assertEquals(back.scanVolume, 1);
        assertEquals(back.layers[0], lab);
      } else {
        assertEquals(done.made, []);
        const why = "its file names images that volumes 1 and 2 of 3 hold alike, and not which of them it was drawn on";
        assertEquals(done.failed, [`${SEG}: ${why}`]);
        // NOTED, NOT FOUND AGAIN (the critic of the afternoon fixes, 2026-12-13, finding 5): the next start does not list it
        // or read its file, an opening's want is answered from the note without a file read or a write, and the note counts
        // again once the scan's copy is written again.
        const { labelCopiesNeeded, notedTie } = await import("./database/server/label-copies.ts");
        const files = [`SlicerAlbula-SEG/${SEG}.dcm`];
        assertEquals(await notedTie(root, SEG, files, DICOM_SEG_READER), why);
        assertEquals(await labelCopiesNeeded(root, DICOM_SEG_READER), { need: [], valid: 0, noScan: [], tied: [SEG] });
        let asked = 0;
        useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: async () => { asked++; return { series: SCAN, instances: named }; } });
        const before = (await Array.fromAsync(Deno.readDir(`${root}/SlicerAlbula-Labels`))).map((e) => e.name).sort();
        const again = await labelCopiesSoon(root, [{ series: SEG, grid: { dims: phases[1].vol.dims, ijkToRAS: phases[1].vol.ijkToRAS } }]);
        assertEquals([again.made, again.failed, asked], [[], [`${SEG}: ${why}`], 0]);
        assertEquals((await Array.fromAsync(Deno.readDir(`${root}/SlicerAlbula-Labels`))).map((e) => e.name).sort(), before, "nothing written");
        const group = `${root}/SlicerAlbula-Zarr/${SCAN}.zarr/zarr.json`;
        const g = JSON.parse(await Deno.readTextFile(group));
        g.attributes.albula.writtenAt = "2026-12-13 12:00:00";
        await Deno.writeTextFile(group, JSON.stringify(g));
        assertEquals(await notedTie(root, SEG, files, DICOM_SEG_READER), undefined);
        assertEquals((await labelCopiesNeeded(root, DICOM_SEG_READER)).need.map((n) => n.series), [SEG]);
      }
    } finally {
      useLabelCopyAsks(undefined);
      await Deno.remove(root, { recursive: true });
    }
  }
});
/** As many of phase 2's images as phase 1 has slices (volume 0 keeps its own length). */
const phases0 = (uids: string[][]) => uids[0].length;

// A COPY ON THE WRONG VOLUME IS STALE (the critic of 2026-12-13, morning fixes, findings 1 and 8): 26 copies in
// SlicerAlbulaMain were made at the 09:21 start on volume 0 while their files name another phase; valid by reader, file
// and grid, they were served cut short and never made again. A copy on a scan of several volumes now names its volume, lies
// on that volume's grid and keeps that volume's images; one that does not is made again by the job, on the volume its file
// names; and the database window's question is answered from a valid copy, no file read.
Deno.test("label copies: a copy on a scan of several volumes that does not say its volume, or lies off it, is stale and made again on the volume its file names; a valid one says where it lies", async () => {
  const { keepLabelCopy, placedByCopy } = await import("./database/server/segmentation.ts");
  const { labelCopiesNeeded } = await import("./database/server/label-copies.ts");
  const { labelCopyState } = await import("./database/server/label-copy.ts");
  const root = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula label copies volume " }));
  try {
    const { phases, lab } = await phasesDatabase(root);
    useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });
    const files = [`SlicerAlbula-SEG/${SEG}.dcm`];
    // As the 09:21 start made it: on volume 0's grid, its scan named, its volume not.
    const g0 = { dims: phases[0].vol.dims, ijkToRAS: phases[0].vol.ijkToRAS };
    const did = await keepLabelCopy({ root, series: SEG, grid: g0, reader: DICOM_SEG_READER, again: true, read: readDicomSeg, scanSeries: SCAN });
    assert(/^made/.test(did), did);
    assertEquals(await labelCopyState(root, SEG, files, { reader: DICOM_SEG_READER }), { valid: false, why: "its working copy does not say which of its scan's 3 volumes it lies on" });
    assertEquals((await labelCopiesNeeded(root, DICOM_SEG_READER)).need.map((n) => n.series), [SEG]);
    assertEquals(await placedByCopy(root, SEG, DICOM_SEG_READER), undefined, "no valid copy: the file is read");
    // Saying volume 0 on volume 0's grid while the file names volume 1 is still held to that volume's grid and images.
    const wrong = await keepLabelCopy({ root, series: SEG, grid: { dims: phases[2].vol.dims, ijkToRAS: phases[2].vol.ijkToRAS }, reader: DICOM_SEG_READER, again: true, read: readDicomSeg, scanSeries: SCAN, scanVolume: 0 });
    if (/^made/.test(wrong)) assertEquals((await labelCopyState(root, SEG, files, { reader: DICOM_SEG_READER })).valid, false);
    // The start's job makes it again, on the volume its file names.
    const done = await labelCopiesSoon(root, "all");
    assertEquals([done.made, done.failed], [[SEG], []], JSON.stringify(done));
    const back = await readLabelCopy(`${root}/SlicerAlbula-Labels/${SEG}.zarr`);
    assertEquals([back.scanVolume, back.grid], [1, { dims: phases[1].vol.dims, ijkToRAS: phases[1].vol.ijkToRAS }]);
    assertEquals(back.layers[0], lab);
    assertEquals(await labelCopyState(root, SEG, files, { reader: DICOM_SEG_READER }), { valid: true });
    assertEquals(await placedByCopy(root, SEG, DICOM_SEG_READER), { scanSeries: SCAN, scanVolume: 1, series: SCAN });
    // The scan's copy made again with its volumes in another order (volume 1's images now others): stale again.
    const v1 = `${root}/SlicerAlbula-Zarr/${SCAN}.zarr/1/zarr.json`;
    const d = JSON.parse(await Deno.readTextFile(v1));
    d.attributes.duckn.extensions.albula.volume.meta.sopInstanceUIDs.reverse();
    await Deno.writeTextFile(v1, JSON.stringify(d));
    assertEquals(await labelCopyState(root, SEG, files, { reader: DICOM_SEG_READER }), { valid: false, why: "volume 2 of its scan holds other images than when its working copy was made" });
  } finally {
    useLabelCopyAsks(undefined);
    await Deno.remove(root, { recursive: true });
  }
});

// NOTHING WRITTEN WHEN NOTHING IS TO MAKE (the critic of 2026-12-13, morning fixes, finding 5): a copy wanted after an
// opening on another scan's grid, where the copy there is valid, is kept without the job writing a probe file into the
// labels folder first; here that folder may not be written, so a probe would fail the job.
Deno.test("label copies: a copy wanted where a valid one is there is kept, the labels folder not written", async () => {
  const root = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula label copies kept " }));
  try {
    const { phases } = await phasesDatabase(root);
    useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });
    assertEquals((await labelCopiesSoon(root, "all")).made, [SEG]);
    await Deno.chmod(`${root}/SlicerAlbula-Labels`, 0o555);
    try {
      const done = await labelCopiesSoon(root, [{ series: SEG, grid: { dims: phases[0].vol.dims, ijkToRAS: phases[0].vol.ijkToRAS } }]);
      assertEquals([done.kept, done.made, done.failed], [1, [], []], JSON.stringify(done));
      assertEquals([...Deno.readDirSync(`${root}/SlicerAlbula-Labels`)].map((e) => e.name), [`${SEG}.zarr`]);
    } finally {
      await Deno.chmod(`${root}/SlicerAlbula-Labels`, 0o755);
    }
  } finally {
    useLabelCopyAsks(undefined);
    await Deno.remove(root, { recursive: true });
  }
});
