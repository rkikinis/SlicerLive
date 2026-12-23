// THE JOB THAT MAKES SEGMENTATIONS' WORKING COPIES (label-copies.ts; LABELS-COPY-PLAN.md step 3), with the Format
// repository's reading stood in for and no maker's program (the work done in this process), in a database of its own in a
// temporary folder: a segmentation with no scan to lie on gets no copy and a note, and is not read again for the same
// file and reader, until its scan arrives; a maker's program that stops without an answer, never answers or cannot be
// started is said in words and the job ends, with no program left running; a stop leaves the rest and says so; a database
// whose folder is being changed, or cannot be written, is not read through and not asked again at once. The job with
// real files, a scan and the real program: albula/label-copies.test.ts.

import { assert, assertEquals } from "jsr:@std/assert";
import { createRecord } from "./record.ts";
import { labelCopiesNeeded, labelCopiesSoon, makerPatience, useLabelCopyAsks, useLabelCopyMaker } from "./label-copies.ts";
import { beginRename } from "./busy.ts";
import { askStop, runningJobs } from "../../core/server/jobs.ts";

const READER = "dicom-seg-test-1";
const SEG = "2.25.78";

const PATIENCE = { ...makerPatience };
/** A database with `more` further segmentations beside SEG (`${SEG}1`, `${SEG}2`, ...), none tied to a scan. */
async function database<T>(fn: (root: string) => Promise<T>, more = 0): Promise<T> {
  const dir = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula-label-copies-" }));
  try {
    await Deno.mkdir(`${dir}/SlicerAlbula-SEG`);
    const db = createRecord(`${dir}/albula.sqlite`);
    try {
      db.prepare("INSERT INTO patients (id, name) VALUES (1, 'Test')").run();
      db.prepare("INSERT INTO studies (uid, patient) VALUES ('1.2', 1)").run();
      for (const uid of [SEG, ...Array.from({ length: more }, (_, i) => `${SEG}${i + 1}`)]) {
        await Deno.writeFile(`${dir}/SlicerAlbula-SEG/${uid}.dcm`, new Uint8Array(500).fill(3));
        db.prepare("INSERT INTO series (uid, study, modality) VALUES (?, '1.2', 'SEG')").run(uid);
        db.prepare("INSERT INTO images (sop, series, file) VALUES (?, ?, ?)").run(`${uid}0`, uid, `SlicerAlbula-SEG/${uid}.dcm`);
      }
    } finally { db.close(); }
    return await fn(dir);
  } finally {
    useLabelCopyAsks(undefined);
    useLabelCopyMaker(undefined);
    Object.assign(makerPatience, PATIENCE);
    await Deno.chmod(dir, 0o700).catch(() => {});
    await Deno.remove(dir, { recursive: true });
  }
}
/** Is a program started with this file still running? */
async function runs(file: string): Promise<boolean> {
  return (await new Deno.Command("/usr/bin/pgrep", { args: ["-f", file], stdout: "null", stderr: "null" }).output()).success;
}

/** A reading that names no scan (or the one given), counting its calls. */
function reading(referencedSeriesUID?: string) {
  const st = { calls: 0 };
  const read = (_file: string, g: { dims: [number, number, number] }) => {
    st.calls++;
    return Promise.resolve({ ok: true as const, layers: [new Uint8Array(g.dims[0] * g.dims[1] * g.dims[2])], notes: [], ms: 1, structures: [], ...(referencedSeriesUID ? { referencedSeriesUID } : {}) });
  };
  // The series the file names, asked as the reading was (one call each, as the reading onto one voxel was before 2026-12-13).
  const drawnOn = (_file: string) => { st.calls++; return Promise.resolve(referencedSeriesUID ? { series: referencedSeriesUID } : {}); };
  return { st, read, drawnOn };
}

Deno.test("label copies: nothing is made before the module was given what it asks the Format repository for", async () => {
  await database(async (root) => {
    assertEquals(await labelCopiesSoon(root, "all"), { made: [], kept: 0, none: [], failed: [], stopped: false });
  });
});

Deno.test("label copies: a segmentation with no scan to lie on gets no copy and a note; it is not read again for the same file and reader, and is tried again for another reader or a changed file", async () => {
  await database(async (root) => {
    const { st, read, drawnOn } = reading();
    useLabelCopyAsks({ read, drawnOn, reader: () => READER });
    assertEquals(await labelCopiesNeeded(root, READER), { need: [{ series: SEG, why: "this segmentation has no working copy yet" }], valid: 0, noScan: [], tied: [] });
    const done = await labelCopiesSoon(root, "all");
    assertEquals([done.made, done.kept, done.failed, done.stopped], [[], 0, [], false]);
    assert(done.none.length === 1 && /neither the database's record nor its own file says which scan it lies on/.test(done.none[0]), done.none.join("; "));
    assertEquals(st.calls, 1, "its file read once, for the scan it names");
    const note = JSON.parse(await Deno.readTextFile(`${root}/SlicerAlbula-Labels/${SEG}.none.json`));
    assertEquals(note.reader, READER);
    // The same file and reader: noted, nothing to make, the file not read again.
    assertEquals(await labelCopiesNeeded(root, READER), { need: [], valid: 0, noScan: [SEG], tied: [] });
    assertEquals(await labelCopiesSoon(root, "all"), { made: [], kept: 0, none: [], failed: [], stopped: false });
    assertEquals(st.calls, 1);
    // Another reader, or the file changed: tried again.
    assertEquals((await labelCopiesNeeded(root, "dicom-seg-test-2")).need.length, 1);
    await Deno.writeFile(`${root}/SlicerAlbula-SEG/${SEG}.dcm`, new Uint8Array(600).fill(4));
    assertEquals((await labelCopiesNeeded(root, READER)).need.length, 1);
  });
});

Deno.test("label copies: a file that names a scan the database does not hold is noted, in its own words, until that scan arrives; then it is asked for again, and a scan without a working copy is not noted", async () => {
  await database(async (root) => {
    const away = reading("1.2.3.4");
    useLabelCopyAsks({ read: away.read, drawnOn: away.drawnOn, reader: () => READER });
    const done = await labelCopiesSoon(root, [{ series: SEG }]);
    assert(done.none.length === 1 && /the scan its file names is not in this database/.test(done.none[0]), done.none.join("; "));
    assertEquals(await labelCopiesNeeded(root, READER), { need: [], valid: 0, noScan: [SEG], tied: [] });
    // Its scan arrives (in the record, with no working copy yet): the note no longer counts; not made now, nothing noted
    // anew, asked again next time.
    const db = (await import("./record.ts")).openRecord(root, true);
    try { db.prepare("INSERT INTO series (uid, study, modality) VALUES ('1.2.3.4', '1.2', 'CT')").run(); } finally { db.close(); }
    assertEquals((await labelCopiesNeeded(root, READER)).need.length, 1);
    const again = await labelCopiesSoon(root, "all");
    assertEquals(again.none, []);
    assert(again.failed.length === 1 && /its scan has no working copy yet/.test(again.failed[0]), again.failed.join("; "));
    assertEquals((await labelCopiesNeeded(root, READER)).need.length, 1);
  });
});

Deno.test("label copies: an asker's own grid is used when no scan is found (the copy wanted after an opening), and nothing is noted", async () => {
  await database(async (root) => {
    const { read, drawnOn } = reading();
    useLabelCopyAsks({ read, drawnOn, reader: () => READER });
    const grid = { dims: [8, 6, 4] as [number, number, number], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
    const done = await labelCopiesSoon(root, [{ series: SEG, grid }]);
    assertEquals([done.made, done.none, done.failed], [[SEG], [], []]);
    assertEquals(JSON.parse(await Deno.readTextFile(`${root}/SlicerAlbula-Labels/${SEG}.zarr/zarr.json`)).attributes.albula.grid, grid);
    assert(!(await Deno.stat(`${root}/SlicerAlbula-Labels/${SEG}.none.json`).catch(() => null)));
  });
});

Deno.test("label copies: a maker's program that stops without an answer is said in plain words for the segmentation in hand, a new one is started for the next, and the job ends", async () => {
  await database(async (root) => {
    const { st, read, drawnOn } = reading();
    useLabelCopyAsks({ read, drawnOn, reader: () => READER });
    const program = await Deno.makeTempFile({ suffix: ".ts" });
    try {
      await Deno.writeTextFile(program, `console.error("\\x1b[31mat file:///some/where.ts:1:98\\x1b[0m"); Deno.exit(3);\n`);
      useLabelCopyMaker(new URL(`file://${program}`));
      const done = await labelCopiesSoon(root, "all");
      assertEquals([done.made, done.none], [[], []]);
      // The person's words: no path, no color code, nothing of what the program wrote (that goes to the log).
      assertEquals(done.failed.toSorted(), [`${SEG}: the program that makes the copies stopped without an answer`, `${SEG}1: the program that makes the copies stopped without an answer`].toSorted());
      assertEquals(st.calls, 0, "nothing read in this process when there is a maker");
    } finally {
      await Deno.remove(program);
    }
  }, 1);
});

Deno.test("label copies: a maker's program that never answers is ended after its time, said in words, and no program is left running", async () => {
  await database(async (root) => {
    const { read, drawnOn } = reading();
    useLabelCopyAsks({ read, drawnOn, reader: () => READER });
    const program = await Deno.makeTempFile({ prefix: "albula-never-answers-", suffix: ".ts" });
    try {
      await Deno.writeTextFile(program, `for await (const _ of Deno.stdin.readable) { for (;;) { /* caught in a file */ } }\n`);
      useLabelCopyMaker(new URL(`file://${program}`));
      makerPatience.answerMs = 1500;
      const t0 = performance.now();
      const done = await labelCopiesSoon(root, "all");
      assert(performance.now() - t0 < 15_000, "the job ended");
      assertEquals(done.failed, [`${SEG}: the program that makes the copies stopped without an answer (it gave no answer in time and was ended)`]);
      assertEquals(await runs(program), false, "the program is gone");
    } finally {
      await Deno.remove(program);
    }
  });
});

Deno.test("label copies: Stop asked while the maker's program does not answer ends it after a short while; the job is stopped and says what it left", async () => {
  await database(async (root) => {
    const { read, drawnOn } = reading();
    useLabelCopyAsks({ read, drawnOn, reader: () => READER });
    const program = await Deno.makeTempFile({ prefix: "albula-never-answers-", suffix: ".ts" });
    try {
      await Deno.writeTextFile(program, `for await (const _ of Deno.stdin.readable) { for (;;) { /* caught in a file */ } }\n`);
      useLabelCopyMaker(new URL(`file://${program}`));
      makerPatience.stopMs = 1000;
      const ended = labelCopiesSoon(root, "all");
      let job: string | undefined;
      for (let i = 0; i < 100 && !job; i++) { await new Promise((r) => setTimeout(r, 50)); job = runningJobs().find((j) => /Making segmentations' working copies/.test(j.what))?.id; }
      assert(job, "the job is on the list");
      await new Promise((r) => setTimeout(r, 2500)); // the quiet moment after an opening passes; the first segmentation is with the maker
      assertEquals(askStop(job), "asked");
      const done = await ended;
      assertEquals([done.made, done.stopped, done.failed.length], [[], true, 1]);
      assert(/was ended when the job was stopped/.test(done.failed[0]), done.failed[0]);
      assertEquals(await runs(program), false, "the program is gone");
      // The two not begun are still without a copy, and the next asking finds them.
      assertEquals((await labelCopiesNeeded(root, READER)).need.length, 3);
    } finally {
      await Deno.remove(program);
    }
  }, 2);
});

Deno.test("label copies: a maker's program that cannot be started ends the job at once, every segmentation said as not made, in one job", async () => {
  await database(async (root) => {
    const { read, drawnOn } = reading();
    useLabelCopyAsks({ read, drawnOn, reader: () => READER });
    useLabelCopyMaker(new URL("file:///no/such/place/maker.ts"));
    const exec = Deno.execPath;
    // The program that would run it is not where it was (an update while Albula runs).
    (Deno as { execPath: () => string }).execPath = () => "/no/such/deno";
    try {
      const done = await labelCopiesSoon(root, "all");
      assertEquals(done.failed.toSorted(), [SEG, `${SEG}1`, `${SEG}2`].map((u) => `${u}: the program that makes the copies could not be started`).toSorted());
      assertEquals(runningJobs().filter((j) => /Making segmentations' working copies/.test(j.what)), []);
    } finally {
      (Deno as { execPath: () => string }).execPath = exec;
    }
  }, 2);
});

Deno.test("label copies: a database whose folder is being renamed is not asked again at once (the server keeps answering); asked later, the copies are made", async () => {
  await database(async (root) => {
    const { st, read, drawnOn } = reading();
    useLabelCopyAsks({ read, drawnOn, reader: () => READER });
    const endRename = beginRename(root);
    let fired = false;
    const timer = setTimeout(() => { fired = true; }, 200);
    try {
      assertEquals(await labelCopiesSoon(root, [{ series: SEG }]), { made: [], kept: 0, none: [], failed: [], stopped: false });
      await new Promise((r) => setTimeout(r, 400));
      assert(fired, "other work went on: nothing asks again without end");
      assertEquals(st.calls, 0);
    } finally {
      clearTimeout(timer);
      endRename();
    }
    assertEquals((await labelCopiesSoon(root, "all")).none.length, 1);
  });
});

Deno.test("label copies: a database that cannot be written is said once and not read through", async () => {
  await database(async (root) => {
    const { st, read, drawnOn } = reading();
    useLabelCopyAsks({ read, drawnOn, reader: () => READER });
    await Deno.chmod(root, 0o500);
    const done = await labelCopiesSoon(root, "all");
    assertEquals(done.failed, ["3 segmentations: the database's folder cannot be written, so no working copies were made"]);
    assertEquals([done.made, done.none, st.calls], [[], [], 0]);
  }, 2);
});
