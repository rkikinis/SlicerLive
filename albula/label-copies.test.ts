// THE JOB THAT MAKES SEGMENTATIONS' WORKING COPIES, ON REAL FILES AND WITH THE REAL PROGRAM (database/server/label-copies.ts,
// label-copies-maker.ts, the I/O module's reader; here, outside both modules, as a test that uses two; LABELS-COPY-PLAN.md
// step 3). On a throwaway copy of the version 1 database kept for the tests, moved to version 2's form: every
// segmentation gets its copy from the maker's program, each on its scan's grid and valid against its file read in full;
// asked again, nothing is made; and what the program made is, map for map, what this process makes without it.

import { assert, assertEquals } from "jsr:@std/assert";
import { remakeAllCopies } from "./database/server/current-copies.testing.ts";
import { DICOM_SEG_READER, readDicomSeg } from "./io/server/read-dicom-seg.ts";
import { segmentationReferences } from "./io/server/seg-refs.ts";
import { moveAll, SHARED_FILE } from "./database/server/move.ts";
import { openRecord } from "./database/server/record.ts";
import { copyPath } from "./database/server/copies.ts";
import { copyVolumeInfo } from "./core/zarr-copy.ts";
import { labelCopyState } from "./database/server/label-copy.ts";
import { labelCopiesNeeded, labelCopiesSoon, useLabelCopyAsks, useLabelCopyMaker } from "./database/server/label-copies.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

Deno.test("label copies, real files: the maker's program makes every segmentation's copy on its scan's grid; asked again nothing is made; this process makes the same", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula label copies " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`); // converter 2: the fixture's copies remade (database/server/current-copies.testing.ts)
    const db = Deno.realPathSync(`${top}/databases/Test Data`);
    useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });
    const filesOf = (series: string) => {
      const rec = openRecord(db);
      try { return (rec.prepare("SELECT file FROM images WHERE series = ? AND file IS NOT NULL ORDER BY file").all(series) as { file: string }[]).map((r) => r.file); } finally { rec.close(); }
    };
    const maps = async (series: string) => (JSON.parse(await Deno.readTextFile(`${db}/SlicerAlbula-Labels/${series}.zarr/zarr.json`)).attributes.albula) as { layers: unknown; grid: unknown; scanSeries?: string };
    const need = (await labelCopiesNeeded(db, DICOM_SEG_READER)).need.map((n) => n.series);
    assert(need.length > 0, "the test database holds a segmentation");

    // With the maker's program.
    useLabelCopyMaker(new URL("./label-copies-maker.ts", import.meta.url));
    const done = await labelCopiesSoon(db, "all");
    assertEquals([done.made.toSorted(), done.kept, done.none, done.failed, done.stopped], [need.toSorted(), 0, [], [], false]);
    const byProgram = new Map<string, unknown>();
    for (const s of need) {
      assertEquals(await labelCopyState(db, s, filesOf(s), { reader: DICOM_SEG_READER, deep: true }), { valid: true }, s);
      const m = await maps(s);
      assert(m.scanSeries, "the copy says which scan it lies on");
      byProgram.set(s, [m.layers, m.grid, m.scanSeries]);
    }
    // Asked again: nothing to make, no job.
    assertEquals(await labelCopiesNeeded(db, DICOM_SEG_READER), { need: [], valid: need.length, noScan: [], tied: [] });
    assertEquals(await labelCopiesSoon(db, "all"), { made: [], kept: 0, none: [], failed: [], stopped: false });
    // One named though it has a valid copy (a Save of what was not changed): kept.
    assertEquals((await labelCopiesSoon(db, [{ series: need[0] }])).kept, 1);

    // Without it, in this process: the same maps on the same grid.
    await Deno.remove(`${db}/SlicerAlbula-Labels`, { recursive: true });
    useLabelCopyMaker(undefined);
    assertEquals((await labelCopiesSoon(db, "all")).made.toSorted(), need.toSorted());
    for (const s of need) {
      const m = await maps(s);
      assertEquals([m.layers, m.grid, m.scanSeries], byProgram.get(s), s);
    }
  } finally {
    useLabelCopyAsks(undefined);
    useLabelCopyMaker(undefined);
    await Deno.remove(top, { recursive: true });
  }
});

// A DATABASE REACHED THROUGH A LINK (CORE-DESIGN-PLAN.md, seventh draft, piece B5): the databases folder is often a link
// (the workspace's is one); the maker's program, started in the database's real folder by writePlace, is
// handed the job's paths without links, and writes every copy.
Deno.test("label copies, real files, the database reached through a link: the maker's program makes every segmentation's copy, valid (piece B5)", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula label copies link " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`);
    await Deno.symlink(`${top}/databases`, `${top}/through a link`);
    const db = `${top}/through a link/Test Data`; // not made real: reached through the link
    assert(Deno.realPathSync(db) !== db);
    useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });
    const filesOf = (series: string) => {
      const rec = openRecord(db);
      try { return (rec.prepare("SELECT file FROM images WHERE series = ? AND file IS NOT NULL ORDER BY file").all(series) as { file: string }[]).map((r) => r.file); } finally { rec.close(); }
    };
    const need = (await labelCopiesNeeded(db, DICOM_SEG_READER)).need.map((n) => n.series);
    assert(need.length > 0, "the test database holds a segmentation");
    useLabelCopyMaker(new URL("./label-copies-maker.ts", import.meta.url));
    const done = await labelCopiesSoon(db, "all");
    assertEquals([done.made.toSorted(), done.kept, done.none, done.failed, done.stopped], [need.toSorted(), 0, [], [], false]);
    for (const s of need) assertEquals(await labelCopyState(db, s, filesOf(s), { reader: DICOM_SEG_READER, deep: true }), { valid: true }, s);
  } finally {
    useLabelCopyAsks(undefined);
    useLabelCopyMaker(undefined);
    await Deno.remove(top, { recursive: true });
  }
});

// CHECK THIS DATABASE AND THE SEGMENTATIONS' COPIES (check.ts, part 3b): what is left over in their folder is said, and
// removed on a fixing run; a damaged copy is found (its pieces read) and made again; a clean database says nothing of them.
import { checkDatabase } from "./database/server/check.ts";

Deno.test("label copies, Check this database: leftovers and a damaged copy are said without fixing, removed and made again with it, and nothing is said after", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula label copies check " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`); // converter 2: the fixture's copies remade (database/server/current-copies.testing.ts)
    // A COMMA IN THE FOLDER'S NAME (the step's critic, finding 5: the maker's place to write was cut at it, and no copy
    // was ever made there).
    await Deno.rename(`${top}/databases/Test Data`, `${top}/databases/Test, Data`);
    const db = Deno.realPathSync(`${top}/databases/Test, Data`);
    useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });
    useLabelCopyMaker(new URL("./label-copies-maker.ts", import.meta.url));
    const ofSegmentations = (r: { problems: { what: string; count: number; action: string }[] }) => r.problems.filter((p) => /segmentation/i.test(p.what)).map((p) => [p.what, p.count, p.action]);
    // A first fixing run makes the copies (and whatever else the copied database needs).
    const begun = await checkDatabase(db, { fix: true });
    const made = begun.problems.find((p) => p.what === "Segmentations without a valid working copy: made.");
    assert(made && made.count > 0 && made.action === "fixed", JSON.stringify(ofSegmentations(begun)));
    assertEquals(ofSegmentations(await checkDatabase(db, { fix: true })), []);
    // Leftovers: a copy and a note of a segmentation the database does not hold, a copy half written; and a piece damaged.
    const labels = `${db}/SlicerAlbula-Labels`, seg = made.examples[0];
    await Deno.mkdir(`${labels}/9.9.9.zarr`);
    await Deno.writeTextFile(`${labels}/9.9.9.none.json`, "{}");
    await Deno.mkdir(`${labels}/${seg}.zarr.part-abc`);
    let piece = "";
    const first1 = async (dir: string): Promise<string> => {
      for await (const e of Deno.readDir(dir)) return e.isDirectory ? await first1(`${dir}/${e.name}`) : `${dir}/${e.name}`;
      return "";
    };
    piece = await first1(`${labels}/${seg}.zarr/0/c`);
    assert(piece, "the copy has a piece");
    const bytes = await Deno.readFile(piece);
    bytes[bytes.length >> 1] ^= 0xff;
    await Deno.writeFile(piece, bytes);
    // Looking only: both said, nothing changed.
    assertEquals(ofSegmentations(await checkDatabase(db)), [
      ["Left-over working copies of segmentations (half written, or of a segmentation no longer here).", 3, "to fix"],
      ["Segmentations without a valid working copy.", 1, "to fix"],
    ]);
    assert((await Deno.stat(`${labels}/9.9.9.zarr`)).isDirectory);
    // Fixing: removed, made again; then nothing to say.
    assertEquals(ofSegmentations(await checkDatabase(db, { fix: true })), [
      ["Left-over working copies of segmentations (half written, or of a segmentation no longer here): removed.", 3, "fixed"],
      ["Segmentations without a valid working copy: made.", 1, "fixed"],
    ]);
    assertEquals(ofSegmentations(await checkDatabase(db, { fix: true })), []);
    assertEquals([...Deno.readDirSync(labels)].map((e) => e.name).filter((n) => !n.endsWith(".zarr")), []);
  } finally {
    useLabelCopyAsks(undefined);
    useLabelCopyMaker(undefined);
    await Deno.remove(top, { recursive: true });
  }
});

// AT THE START (background.ts): the background work begins before the module is given what it asks the Format repository
// for (server.ts), so its copy job waits for that. Found 2026-11-24 on a quick start: it ran first, could ask for nothing,
// and a database got no copies.
import { startBackground } from "./database/server/background.ts";

Deno.test("label copies at the start: background work begun before the module can ask for readings waits, then makes the database's copies by itself", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula label copies start " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`); // converter 2: the fixture's copies remade (database/server/current-copies.testing.ts)
    const db = Deno.realPathSync(`${top}/databases/Test Data`);
    const lines: string[] = [];
    const stop = startBackground({ top: `${top}/databases` }, (l) => lines.push(l));
    try {
      await new Promise((r) => setTimeout(r, 500));
      assert(!(await Deno.stat(`${db}/SlicerAlbula-Labels`).catch(() => null)), "nothing made before the module can ask");
      // The server gives the module what it asks, as when the module claims its addresses.
      useLabelCopyMaker(new URL("./label-copies-maker.ts", import.meta.url));
      useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });
      for (let i = 0; i < 600 && !lines.some((l) => /segmentations' working copies: \d+ made/.test(l)); i++) await new Promise((r) => setTimeout(r, 100));
      assert(lines.some((l) => /^Test Data: segmentations' working copies: [1-9]\d* made$/.test(l)), lines.join("\n"));
      assertEquals((await labelCopiesNeeded(db, DICOM_SEG_READER)).need, []);
    } finally {
      await stop();
    }
  } finally {
    useLabelCopyAsks(undefined);
    useLabelCopyMaker(undefined);
    await Deno.remove(top, { recursive: true });
  }
});

// WHAT FILES… DOES (load-save/server/take-in.ts): scans taken in without copies, then "make working copies soon"
// (database.ts copySoon). The segmentations of the database get their copies when that is through (the step's critic,
// finding 4: nothing asked for them). And a second segmentation through the same maker: the first, copied under another
// number, as a segmentation of its own.
import { copySoon } from "./database/server/database.ts";
import { labelCopiesMade, readSegmentation } from "./database/server/segmentation.ts";

Deno.test("label copies after a take-in: when the scans' working copies are made, the segmentations get theirs, two through one maker", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula label copies take-in " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`); // converter 2: the fixture's copies remade (database/server/current-copies.testing.ts)
    const db = Deno.realPathSync(`${top}/databases/Test Data`);
    // A second segmentation: the first one's file under another series number (its file still names the same scan).
    const rec = openRecord(db, true);
    let scan: string, first: string;
    try {
      const seg = rec.prepare("SELECT i.series AS series, i.file AS file, s.study AS study FROM images i JOIN series s ON s.uid = i.series WHERE s.modality = 'SEG' LIMIT 1").get() as { series: string; file: string; study: string };
      first = seg.series;
      await Deno.copyFile(`${db}/${seg.file}`, `${db}/${seg.file}.second.dcm`);
      rec.prepare("INSERT INTO series (uid, study, modality) VALUES ('2.25.4242', ?, 'SEG')").run(seg.study);
      rec.prepare("INSERT INTO images (sop, series, file) VALUES ('2.25.42420', '2.25.4242', ?)").run(`${seg.file}.second.dcm`);
      scan = (rec.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    } finally { rec.close(); }
    useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });
    useLabelCopyMaker(new URL("./label-copies-maker.ts", import.meta.url));
    assertEquals((await labelCopiesNeeded(db, DICOM_SEG_READER)).need.length, 2);
    // AFTER AN OPENING THAT READ THE FILE (segmentation.ts): the copy then wanted is made by the job's maker too, on the
    // segmentation's own scan's grid, whatever grid the opening asked with (the step's critic, finding 6b). The opening's
    // grid: the scan's voxels numbered from the other end along i (since 2026-12-13 a reading off a scan's voxels is
    // refused, so a grid of other voxels, 4 x 4 x 4 before, no longer reads).
    const segFile = (openRecord(db).prepare("SELECT file FROM images WHERE series = ?").get(first) as { file: string }).file;
    const own = (await segmentationReferences(`${db}/${segFile}`)).series!;
    const g = await copyVolumeInfo(new URL(`file://${encodeURI(`${db}/${copyPath(own)}`)}/`), 0);
    const m = g.ijkToRAS;
    const flipped = { dims: g.dims, ijkToRAS: [-m[0], m[1], m[2], m[3] + m[0] * (g.dims[0] - 1), -m[4], m[5], m[6], m[7] + m[4] * (g.dims[0] - 1), -m[8], m[9], m[10], m[11] + m[8] * (g.dims[0] - 1), 0, 0, 0, 1] };
    const opened = await readSegmentation(db, first, flipped, readDicomSeg, { reader: DICOM_SEG_READER });
    assert(opened.ok, JSON.stringify(opened).slice(0, 200));
    assertEquals(await labelCopiesMade(), [`${first}: made`]);
    assertEquals(await labelCopyState(db, first, [(openRecord(db).prepare("SELECT file FROM images WHERE series = ?").get(first) as { file: string }).file], { reader: DICOM_SEG_READER, deep: true }), { valid: true });
    assertEquals((await labelCopiesNeeded(db, DICOM_SEG_READER)).need.length, 1);
    copySoon(db, [scan]);
    for (let i = 0; i < 600 && (await labelCopiesNeeded(db, DICOM_SEG_READER)).need.length; i++) await new Promise((r) => setTimeout(r, 100));
    const after = await labelCopiesNeeded(db, DICOM_SEG_READER);
    assertEquals([after.need, after.valid, after.noScan], [[], 2, []]);
    for (const s of [first, "2.25.4242"]) assert((await Deno.stat(`${db}/SlicerAlbula-Labels/${s}.zarr/zarr.json`)).isFile, s);
    await labelCopiesSoon(db, []); // the job, if still ending, is over before the folder goes
  } finally {
    useLabelCopyAsks(undefined);
    useLabelCopyMaker(undefined);
    await Deno.remove(top, { recursive: true });
  }
});
