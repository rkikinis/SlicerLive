// A SEGMENTATION'S WORKING COPY AT AN OPENING (segmentation.ts with label-copy.ts; LABELS-COPY-PLAN.md step 2): a reading of
// the file notes that a copy is wanted and the copy is made afterwards, from a reading of its own; the page is then told
// where it is; a valid copy is kept, one on another grid is kept and not served for the grid asked, one the page could
// not read is made again; a file that changes while it is read gets none. A database of its own in a temporary folder
// (a record file with one segmentation), the Format repository's reading stood in for.

import { assert, assertEquals } from "jsr:@std/assert";
import { createRecord } from "./record.ts";
import { labelCopiesMade, labelCopyFor, readSegmentation } from "./segmentation.ts";
import { readLabelCopy } from "./label-copy.ts";

const READER = "dicom-seg-test-1";
const GRID = { dims: [40, 30, 20] as [number, number, number], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1] };
const OTHER = { dims: [20, 30, 20] as [number, number, number], ijkToRAS: [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1] };
const SEG = "2.25.77";

async function database<T>(fn: (root: string, file: string) => Promise<T>): Promise<T> {
  const dir = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula-seg-copy-" }));
  try {
    await Deno.mkdir(`${dir}/SlicerAlbula-SEG`);
    await Deno.writeFile(`${dir}/SlicerAlbula-SEG/${SEG}.dcm`, new Uint8Array(500).fill(3));
    const db = createRecord(`${dir}/albula.sqlite`);
    try {
      db.prepare("INSERT INTO patients (id, name) VALUES (1, 'Test')").run();
      db.prepare("INSERT INTO studies (uid, patient) VALUES ('1.2', 1)").run();
      db.prepare("INSERT INTO series (uid, study, modality) VALUES (?, '1.2', 'SEG')").run(SEG);
      db.prepare("INSERT INTO images (sop, series, file) VALUES ('2.25.770', ?, ?)").run(SEG, `SlicerAlbula-SEG/${SEG}.dcm`);
    } finally { db.close(); }
    return await fn(dir, `${dir}/SlicerAlbula-SEG/${SEG}.dcm`);
  } finally {
    await labelCopiesMade(); // nothing wanted left for the next test
    await Deno.remove(dir, { recursive: true });
  }
}

/** The Format repository's reading, stood in for: the grid's size with a few voxels; counts its calls; `then` runs while it reads. */
function reading(then?: () => Promise<void>) {
  const st = { calls: 0 };
  const read = async (_file: string, g: { dims: [number, number, number] }) => {
    st.calls++;
    await then?.();
    const layer = new Uint8Array(g.dims[0] * g.dims[1] * g.dims[2]);
    layer[7] = 2;
    return { ok: true as const, layers: [layer], notes: ["a note"], ms: 1, writtenBy: "Albula 2", structures: [{ value: 2, label: "Spleen", codes: {}, color: [0, 1, 0], empty: false }] };
  };
  return { st, read };
}

Deno.test("an opening without a copy reads the file, and the copy is made afterwards from a reading of its own; the page is then told where it is, and reads what the file gave", async () => {
  await database(async (root) => {
    const { st, read } = reading();
    assertEquals(await labelCopyFor(root, SEG, GRID, READER), { ok: false, why: "this segmentation has no working copy yet", absent: true });
    const r = await readSegmentation(root, SEG, GRID, read, { reader: READER });
    assert(r.ok);
    assertEquals(st.calls, 1, "the opening's reading; the copy is not made yet");
    assertEquals((await labelCopyFor(root, SEG, GRID, READER)).ok, false);
    const made = await labelCopiesMade();
    assert(made.length === 1 && /^2\.25\.77: made: 1 of 1 pieces/.test(made[0]), made.join("; "));
    assertEquals(st.calls, 2, "a reading of its own for the copy");
    assertEquals(await labelCopyFor(root, SEG, GRID, READER), { ok: true, copy: `SlicerAlbula-Labels/${SEG}.zarr` });
    const back = await readLabelCopy(`${root}/SlicerAlbula-Labels/${SEG}.zarr`);
    assertEquals([back.layers.length, back.layers[0][7], back.structures, back.notes, back.writtenBy, back.reader], [1, 2, r.structures, ["a note"], "Albula 2", READER]);
    // Another reader in use: the copy is stale for the page.
    const stale = await labelCopyFor(root, SEG, GRID, "dicom-seg-test-2");
    assert(!stale.ok && /another reader/.test(stale.why), JSON.stringify(stale));
  });
});

Deno.test("a valid copy is kept; one on another grid is kept too and not given for the grid asked; one the page could not read is made again", async () => {
  await database(async (root) => {
    const { st, read } = reading();
    await readSegmentation(root, SEG, GRID, read, { reader: READER });
    await labelCopiesMade();
    // Read from the file again (as when the page had no reader of copies): the copy is valid, kept, not read for again.
    await readSegmentation(root, SEG, GRID, read, { reader: READER });
    assertEquals(await labelCopiesMade(), [`${SEG}: kept: valid`]);
    assertEquals(st.calls, 3);
    // The same segmentation opened on another scan: the file is read for it; the copy stays the first grid's.
    const other = await labelCopyFor(root, SEG, OTHER, READER);
    assert(!other.ok && /another grid/.test(other.why), JSON.stringify(other));
    await readSegmentation(root, SEG, OTHER, read, { reader: READER });
    assertEquals(await labelCopiesMade(), [`${SEG}: kept: on another grid`]);
    assertEquals((await labelCopyFor(root, SEG, GRID, READER)).ok, true);
    // The page could not read the copy: made again, though the server judges it valid.
    await readSegmentation(root, SEG, GRID, read, { reader: READER, again: true });
    const again = await labelCopiesMade();
    assert(/made: 1 of 1 pieces/.test(again[0]), again.join("; "));
  });
});

Deno.test("a file that changes while it is read for its copy gets no copy; a reading that fails gets none; neither is the opening's failure", async () => {
  await database(async (root, file) => {
    // The file is replaced at every reading of it: during the opening's, and during the copy's own.
    const during = reading(async () => { await Deno.writeFile(file, new Uint8Array(500 + during.st.calls)); });
    const r = await readSegmentation(root, SEG, GRID, during.read, { reader: READER });
    assert(r.ok, "the opening is answered all the same");
    assertEquals(await labelCopiesMade(), [`${SEG}: not made: the file changed while it was read`]);
    assertEquals((await labelCopyFor(root, SEG, GRID, READER)).ok, false);
    const first = reading();
    // The copy's own reading fails: said, no copy.
    let n = 0;
    const flaky = async (f: string, g: { dims: [number, number, number] }) => (++n === 1 ? await first.read(f, g) : { ok: false as const, why: "Its file could not be read." });
    await readSegmentation(root, SEG, GRID, flaky, { reader: READER });
    assertEquals(await labelCopiesMade(), [`${SEG}: not made: Its file could not be read.`]);
  });
});

Deno.test("the copies wanted: 'the page found it damaged' is kept when a plain want follows, and the first grid asked stays; a copy is not begun while a reading for an opening is under way", async () => {
  await database(async (root) => {
    const { read } = reading();
    await readSegmentation(root, SEG, GRID, read, { reader: READER });
    await labelCopiesMade();
    // Damaged, said by the page; then the same segmentation read plainly on another grid before the copy is made again.
    await readSegmentation(root, SEG, GRID, read, { reader: READER, again: true });
    await readSegmentation(root, SEG, OTHER, read, { reader: READER });
    const did = await labelCopiesMade();
    assert(did.length === 1 && /made: 1 of 1 pieces/.test(did[0]), did.join("; "));
    assertEquals((await labelCopyFor(root, SEG, GRID, READER)).ok, true, "made again on the first grid asked");
  });
});

Deno.test("the copies wanted: a segmentation deleted while its copy is written leaves no copy; what an earlier write left behind is removed; a database that cannot be written is not tried again", async () => {
  await database(async (root, file) => {
    const { DatabaseSync } = await import("node:sqlite");
    // What a server stopped in the middle left: a part folder and a copy set aside.
    await Deno.mkdir(`${root}/SlicerAlbula-Labels/${SEG}.zarr.part-00000000`, { recursive: true });
    await Deno.mkdir(`${root}/SlicerAlbula-Labels/${SEG}.zarr.old-00000000`, { recursive: true });
    const { read } = reading();
    await readSegmentation(root, SEG, GRID, read, { reader: READER });
    await labelCopiesMade();
    assertEquals([...Deno.readDirSync(`${root}/SlicerAlbula-Labels`)].map((e) => e.name), [`${SEG}.zarr`]);
    // Deleted from the record during its copy's own reading (the copy is made again: the page found it damaged).
    const gone = reading(async () => {
      const db = new DatabaseSync(`${root}/albula.sqlite`);
      try { db.prepare("DELETE FROM images WHERE series = ?").run(SEG); } finally { db.close(); }
    });
    let first = true;
    const deletedDuringCopy = (f: string, g: { dims: [number, number, number] }) => { if (first) { first = false; return read(f, g); } return gone.read(f, g); };
    await readSegmentation(root, SEG, GRID, deletedDuringCopy, { reader: READER, again: true });
    assertEquals(await labelCopiesMade(), [`${SEG}: not made: it was deleted meanwhile`]);
    assertEquals([...Deno.readDirSync(`${root}/SlicerAlbula-Labels`)].map((e) => e.name), []);
    void file;
  });
  // A database whose labels folder cannot be made (a file has its name): said once, not tried again.
  await database(async (root) => {
    await Deno.writeTextFile(`${root}/SlicerAlbula-Labels`, "not a folder");
    const { st, read } = reading();
    const said: string[] = [];
    const log = console.log, err = console.error;
    console.log = (...a: unknown[]) => { said.push(a.join(" ")); };
    console.error = () => {};
    try {
      await readSegmentation(root, SEG, GRID, read, { reader: READER });
      const did = await labelCopiesMade();
      assert(/not made: The working copy of this segmentation was not made/.test(did[0]), did.join("; "));
      assertEquals(st.calls, 2);
      await readSegmentation(root, SEG, GRID, read, { reader: READER });
      assertEquals(await labelCopiesMade(), [], "not wanted again");
      assertEquals(st.calls, 3, "the opening's reading only");
      assert(said.length === 1 && /Not tried again until Albula is started again/.test(said[0]), said.join("; "));
    } finally { console.log = log; console.error = err; }
  });
});
