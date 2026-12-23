// Saving a segmentation into a database (step 6 piece 4b-2; SCORES-PLAN.md in version 2's folder): the Databases module's
// save with the Format repository's real writer, on a throwaway copy of the database kept for the tests. The file lands in
// SlicerAlbula-SEG/, recorded under its scan; it reads back onto the scan's grid with its structures, colors and network
// names; a second save of the same name is "(2)", also two at once; names cut in the writer's unit; the run beside it; a
// record that refuses, or a scan gone meanwhile, leaves no file; the scratch place, a wrong grid and a
// series that is not one are refused in words.

import { assert, assertEquals, assertMatch } from "jsr:@std/assert";
import { openRecord } from "./database/server/record.ts";
import { moveAll, SHARED_FILE } from "./database/server/move.ts";
import { seriesForScene } from "./database/server/database.ts";
import { freeName, namesOnThisVolume, saveSegmentation, SEG_FOLDER } from "./database/server/save-segmentation.ts";
import { writeDicomSeg } from "./io/server/write-dicom-seg.ts";
import { readDicomSeg } from "./io/server/read-dicom-seg.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

Deno.test("save a segmentation: the name, cut to 64 characters and given (2), (3) when taken", () => {
  assertEquals(freeName("ts.v2:total of CT", []), "ts.v2:total of CT");
  assertEquals(freeName("ts.v2:total of CT", ["ts.v2:total of CT"]), "ts.v2:total of CT (2)");
  assertEquals(freeName("ts.v2:total of CT", ["ts.v2:total of CT", "ts.v2:total of CT (2)"]), "ts.v2:total of CT (3)");
  const long = "x".repeat(70);
  assertEquals(freeName(long, []), "x".repeat(64));
  assertEquals(freeName(long, ["x".repeat(64)]), `${"x".repeat(60)} (2)`);
  assertEquals(freeName("  a   b  ", []), "a b");
});

Deno.test("save a segmentation: on a series of several phases, a name is taken only on its own phase (step 7 piece 6; TRACKING-LIST 33): an AI run on every frame keeps one name", async () => {
  const refs: Record<string, string[]> = { a: ["p0-1", "p0-2"], b: ["p1-1"], c: [], d: ["p0-9"] };
  const all = [{ name: "ts:heart of CT", uid: "a" }, { name: "ts:heart of CT", uid: "b" }, { name: "lungs", uid: "x" }];
  const refsOf = async (u: string) => { if (u === "bad") throw new Error("unreadable"); return refs[u] ?? []; };
  // Phase 2's images: neither a nor b lies on it, so the name is free there.
  assertEquals(await namesOnThisVolume(all, "ts:heart of CT", ["p2-1"], refsOf), ["lungs"]);
  assertEquals(freeName("ts:heart of CT", await namesOnThisVolume(all, "ts:heart of CT", ["p2-1"], refsOf)), "ts:heart of CT");
  // Phase 0's: a lies there, so "(2)".
  assertEquals(freeName("ts:heart of CT", await namesOnThisVolume(all, "ts:heart of CT", ["p0-1"], refsOf)), "ts:heart of CT (2)");
  // A file naming no image, or one that cannot be read, counts on every phase.
  assertEquals(await namesOnThisVolume([{ name: "ts:heart of CT", uid: "c" }, { name: "ts:heart of CT (2)", uid: "bad" }], "ts:heart of CT", ["p2-1"], refsOf), ["ts:heart of CT", "ts:heart of CT (2)"]);
});

Deno.test("save a segmentation: into SlicerAlbula-SEG under its scan; read back as written; (2); a refused record leaves no file; refusals in words", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula save seg " });
  const scratchBefore = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SCRATCH_DIR", `${top}/scratch`);
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    let rec = openRecord(db);
    const scan = (rec.prepare(`SELECT c.series FROM copies c JOIN series s ON s.uid = c.series
      WHERE upper(s.modality) IN ('CT','MR') ORDER BY c.series LIMIT 1`).get() as { series: string }).series;
    rec.close();
    const listed = await seriesForScene(db, scan);
    assert(listed.ok, JSON.stringify(listed));
    const vol = listed.volumes[0];
    const dims = vol.dims as [number, number, number];
    const n = dims[0] * dims[1] * dims[2];
    const labels = new Uint8Array(n);
    const z = Math.floor(dims[2] / 2), plane = dims[0] * dims[1];
    for (let i = 0; i < 200; i++) labels[z * plane + i] = 1;
    for (let i = 300; i < 500; i++) labels[z * plane + i] = 2;
    const blue: [number, number, number] = [0.2, 0.4, 0.9], red: [number, number, number] = [0.9, 0.2, 0.1];
    const structures = [{ labelValue: 1, name: "Liver", color: blue, networkName: "liver" }, { labelValue: 2, name: "Spleen", color: red, networkName: "spleen" }];
    const seg = { folder: db, series: scan, volume: 0, labels, dims, structures, name: "ts.v2:total of the test scan", algorithmName: "ts.v2:total", algorithmType: "AUTOMATIC" as const };

    const a = await saveSegmentation(seg, writeDicomSeg);
    assert(a.ok, JSON.stringify(a));
    assertEquals(a.name, "ts.v2:total of the test scan");
    assertEquals(a.file, `${SEG_FOLDER}/${a.sop}.dcm`);
    rec = openRecord(db);
    const row = rec.prepare("SELECT modality, description, study FROM series WHERE uid = ?").get(a.series) as { modality: string; description: string; study: string };
    assertEquals([row.modality, row.description], ["SEG", a.name]);
    assertEquals(rec.prepare("SELECT file FROM images WHERE series = ?").all(a.series).map((r) => (r as { file: string }).file), [a.file]);
    assertEquals((rec.prepare("SELECT parent FROM made_from WHERE child = ? AND kind <> 'note'").get(a.series) as { parent: string }).parent, scan);
    rec.close();

    // Read back onto the scan's grid: the same voxels, colors and network names.
    const back = await readDicomSeg(`${db}/${a.file}`, { dims, ijkToRAS: vol.ijkToRAS });
    assert(back.ok, JSON.stringify(back));
    assertEquals(back.layers.length, 1);
    assertEquals(back.layers[0], labels);
    for (const [v, want, net] of [[1, blue, "liver"], [2, red, "spleen"]] as const) {
      const s = back.structures.find((x) => x.value === v)!;
      assert(s.color.every((c, i) => Math.abs(c - want[i]) < 0.002), `${s.label}: ${s.color}`);
      assertEquals(s.networkName, net);
    }

    // THE MAP'S GRID SENT (version 3; the 4d critic, finding 8): the scan's own is taken; the same size numbered from the
    // other end, or moved, is refused before anything is written.
    const onGrid = await saveSegmentation({ ...seg, name: "on the grid", ijkToRAS: vol.ijkToRAS }, writeDicomSeg);
    assert(onGrid.ok, JSON.stringify(onGrid));
    const flipped = [...vol.ijkToRAS];
    for (const r of [0, 1, 2]) { flipped[r * 4 + 3] += flipped[r * 4 + 2] * (dims[2] - 1); flipped[r * 4 + 2] = -flipped[r * 4 + 2]; }
    const off = await saveSegmentation({ ...seg, name: "numbered the other way", ijkToRAS: flipped }, writeDicomSeg);
    assertEquals(off, { ok: false, why: "The segmentation does not lie on its scan's voxels as the database holds them; nothing was saved." });

    // The same name again: "(2)", a series of its own.
    const b = await saveSegmentation(seg, writeDicomSeg);
    assert(b.ok, JSON.stringify(b));
    assertEquals(b.name, "ts.v2:total of the test scan (2)");
    assert(b.series !== a.series);

    // AN IMAGE OF THE SCAN MISSING FROM THE DISK: named, where it was expected (Ron, 2026-11-23, 17:04: "if its a missing
    // file, point to it"); nothing written.
    rec = openRecord(db);
    const one = (rec.prepare("SELECT file FROM images WHERE series = ? AND file IS NOT NULL ORDER BY file LIMIT 1").get(scan) as { file: string }).file;
    rec.close();
    const onePath = one.startsWith("/") ? one : `${db}/${one}`;
    await Deno.rename(onePath, `${onePath}.away`);
    try {
      const missing = await saveSegmentation(seg, writeDicomSeg);
      assert(!missing.ok && missing.reason === "file-missing" && missing.file === one && missing.why.includes(one), JSON.stringify(missing));
    } finally {
      await Deno.rename(`${onePath}.away`, onePath);
    }

    // THE RUN, IN THE SERIES' ATTRIBUTES (version 1's; the 4b critic, finding 7).
    const run = { server: "haversack", task: "ts.v2:total", models: [{ folder: "Dataset291_TotalSegmentator_part1", version: "2.0" }] };
    const withRun = await saveSegmentation({ ...seg, run }, writeDicomSeg);
    assert(withRun.ok);
    rec = openRecord(db);
    assertEquals(rec.prepare("SELECT value, source FROM attributes WHERE series = ? AND key = 'run'").get(withRun.series), { value: JSON.stringify(run), source: "haversack" });
    rec.close();

    // NAMES (the 4b critic, findings 3 and 11): cut in the writer's unit without splitting a character; the answer names
    // what is stored; "(2)" kept; a backslash, DICOM's separator of values, made "/".
    const wide = "\u{1D400}".repeat(40);
    const w1 = await saveSegmentation({ ...seg, name: wide }, writeDicomSeg);
    const w2 = await saveSegmentation({ ...seg, name: wide }, writeDicomSeg);
    assert(w1.ok && w2.ok);
    assertEquals(w1.name, "\u{1D400}".repeat(32));
    assertEquals(w2.name, `${"\u{1D400}".repeat(30)} (2)`);
    const slash = await saveSegmentation({ ...seg, name: "left\\right" }, writeDicomSeg);
    assert(slash.ok && slash.name === "left/right", JSON.stringify(slash));
    rec = openRecord(db);
    for (const x of [w1, w2, slash]) if (x.ok) assertEquals((rec.prepare("SELECT description FROM series WHERE uid = ?").get(x.series) as { description: string }).description, x.name);
    rec.close();

    // TWO SAVES AT ONCE, ONE NAME (the 4b critic, finding 1): the second waits, and is "(2)".
    const [p1, p2] = await Promise.all([saveSegmentation({ ...seg, name: "at once" }, writeDicomSeg), saveSegmentation({ ...seg, name: "at once" }, writeDicomSeg)]);
    assert(p1.ok && p2.ok);
    assertEquals([p1.name, p2.name].sort(), ["at once", "at once (2)"]);

    // THE SCAN GONE BEFORE THE RECORD (the 4b critic, finding 2): refused, the file taken back out.
    const beforeGone = [...Deno.readDirSync(`${db}/${SEG_FOLDER}`)].map((x) => x.name).sort();
    const gone = await saveSegmentation(seg, async (x) => {
      const w = await writeDicomSeg(x);
      const r = openRecord(db, true);
      try { r.prepare("UPDATE series SET uid = ? WHERE uid = ?").run(`${scan}.9`, scan); } finally { r.close(); }
      return w;
    });
    { const r = openRecord(db, true); try { r.prepare("UPDATE series SET uid = ? WHERE uid = ?").run(scan, `${scan}.9`); } finally { r.close(); } }
    assert(!gone.ok && /no longer in this database/.test(gone.why), JSON.stringify(gone));
    assertEquals([...Deno.readDirSync(`${db}/${SEG_FOLDER}`)].map((x) => x.name).sort(), beforeGone);
    // No temporary file is left, and none would show (a dot first).
    assert([...Deno.readDirSync(`${db}/${SEG_FOLDER}`)].every((x) => !x.name.endsWith(".part")));

    // A record that refuses (a study the database does not hold): the file is taken back out.
    const before = [...Deno.readDirSync(`${db}/${SEG_FOLDER}`)].map((e) => e.name).sort();
    const refused = await saveSegmentation(seg, async (s) => {
      const w = await writeDicomSeg(s);
      return w.ok ? { ...w, index: { ...w.index, studyInstanceUID: "1.2.3.4.5.6.7.8.9" } } : w;
    });
    assert(!refused.ok);
    assert(/nothing was saved/.test(refused.why), refused.why);
    assertEquals([...Deno.readDirSync(`${db}/${SEG_FOLDER}`)].map((e) => e.name).sort(), before);

    // Refusals before any writing, in words.
    const scratch = await saveSegmentation(seg, writeDicomSeg, db);
    assert(!scratch.ok && /only being looked at/.test(scratch.why), JSON.stringify(scratch));
    const grid = await saveSegmentation({ ...seg, dims: [dims[0], dims[1], dims[2] + 1] }, writeDicomSeg);
    assert(!grid.ok && /not on its scan's grid/.test(grid.why), JSON.stringify(grid));
    const notSeries = await saveSegmentation({ ...seg, series: "a/../b" }, writeDicomSeg);
    assertEquals(notSeries, { ok: false, why: "That is not a series." });
    const noVolume = await saveSegmentation({ ...seg, volume: 99 }, writeDicomSeg);
    assert(!noVolume.ok && /not in this series/.test(noVolume.why), JSON.stringify(noVolume));
  } finally {
    if (scratchBefore === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR"); else Deno.env.set("ALBULA_SCRATCH_DIR", scratchBefore);
    await Deno.remove(top, { recursive: true }).catch(() => {});
  }
});

Deno.test("save a segmentation: what the page sends is checked before anything is written (the address's reading)", async () => {
  const { segmentationHead } = await import("./database/server/addresses.ts");
  const send = (head: unknown, labels: Uint8Array) => {
    const h = new TextEncoder().encode(JSON.stringify(head));
    const out = new Uint8Array(4 + h.length + labels.length);
    new DataView(out.buffer).setUint32(0, h.length, true);
    out.set(h, 4);
    out.set(labels, 4 + h.length);
    return out;
  };
  const good = { volume: 0, dims: [2, 2, 2], name: "a", structures: [{ labelValue: 1, name: "Liver", color: [1, 0, 0], networkName: "liver", stray: "x" }], algorithmType: "AUTOMATIC", scores: "0123456789abcdef0123456789abcdef", run: { network: "ts.v2:total" } };
  const r = segmentationHead(send(good, new Uint8Array(8)));
  assert(r);
  assertEquals(r.head.structures, [{ labelValue: 1, name: "Liver", color: [1, 0, 0], networkName: "liver" }]);
  // A scores' ticket sent is not taken (the AI model's scores were taken out, 2026-11-28).
  assertEquals(["scores" in r.head, r.head.algorithmType, r.labels.length], [false, "AUTOMATIC", 8]);
  // Refused: a label map not the grid's size, a grid that is not one, a structure numbered past 255 or twice, no name, a
  // run not of its shape; a ticket that is not one goes on as sent (the save says so); an unknown algorithm type left out;
  // a folder in the run cut to its last part (the 4b critic, findings 9 and 10).
  assertEquals(segmentationHead(send(good, new Uint8Array(7))), undefined);
  assertEquals(segmentationHead(send({ ...good, dims: [2, 2] }, new Uint8Array(4))), undefined);
  assertEquals(segmentationHead(send({ ...good, structures: [{ labelValue: 256, name: "x" }] }, new Uint8Array(8))), undefined);
  assertEquals(segmentationHead(send({ ...good, name: 3 }, new Uint8Array(8))), undefined);
  assertEquals(segmentationHead(new Uint8Array([200, 0, 0, 0, 1])), undefined);
  assertEquals(segmentationHead(send({ ...good, structures: [{ labelValue: 1, name: "A" }, { labelValue: 1, name: "B" }] }, new Uint8Array(8))), undefined);
  assertEquals(segmentationHead(send({ ...good, run: { models: "x" } }, new Uint8Array(8))), undefined);
  const loose = segmentationHead(send({ ...good, algorithmType: "GUESSED" }, new Uint8Array(8)));
  assert(loose && loose.head.algorithmType === undefined);
  const foldered = segmentationHead(send({ ...good, run: { engine: "/Users/someone/secret/folder", models: [{ folder: "C:\\weights\\Dataset291" }], input: ["~/scans/ct.nrrd"] } }, new Uint8Array(8)));
  assertEquals(foldered?.head.run, { engine: "folder", models: [{ folder: "Dataset291" }], input: ["ct.nrrd"] });
});

Deno.test("save a segmentation as one of the database's jobs (step 6 piece 4c-2): listed in the core's jobs with its words; the memory asked first (fifteen bytes a voxel), released at the end; refused in words when the Mac has too little", async () => {
  const { saveSegmentationAsJob } = await import("./database/server/save-segmentation.ts");
  const { listJobs } = await import("./core/server/jobs.ts");
  const top = await Deno.makeTempDir({ prefix: "albula save job " });
  try {
    const seg = { folder: `${top}/no database here`, series: "1.2.3", volume: 0, labels: new Uint8Array(1000), dims: [10, 10, 10] as [number, number, number], structures: [{ labelValue: 1, name: "Liver" }], name: "a job's name" };
    const asked: number[] = [];
    let released = 0;
    const refuse = (need: number) => { asked.push(need); return { ok: false as const, free: 2e9, others: true }; };
    const no = await saveSegmentationAsJob(seg, "Main", () => { throw new Error("not reached"); }, undefined, refuse);
    assertEquals(no, { ok: false, reason: "memory", need: 15000, why: "Saving this segmentation needs about 0.0 GB of free memory, and this computer has 2.0 GB free now (other work is running). Close other programs, or wait, then Save again. Nothing was saved." });
    // Fifteen bytes a voxel: the writer's measured peak (5.92 GB for 418 million voxels; the 4c-2 critic, finding 3).
    assertEquals(asked, [15000]);
    assert(!listJobs().some((j) => j.what === "Saving “a job's name” into Main"), "nothing started when refused");
    const give = (need: number) => { asked.push(need); return { ok: true as const, release: () => { released++; } }; };
    // A database that is not there: the save says so, as the job's answer.
    const r = await saveSegmentationAsJob(seg, "Main", () => { throw new Error("not reached"); }, undefined, give);
    assert(!r.ok);
    assertEquals(r, { ok: false, why: "The database this scan is in was not found; nothing was saved." });
    // A refusal ends the job as failed, with its words (the critic, finding 7: it was listed "Done").
    const job = listJobs().find((j) => j.what === "Saving “a job's name” into Main");
    assert(job && job.owner === "the database module", JSON.stringify(listJobs().map((j) => j.what)));
    assertEquals([job.state, job.why], ["failed", "The database this scan is in was not found; nothing was saved."]);
    assertEquals(released, 1);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("save a segmentation inside the asker's job (AI-AT-IMPORT-PLAN service 3; the critic of step 2, findings 7, 10, 11): written and recorded under its scan, the database held meanwhile, no job of its own listed; the memory asked with as much again left; refused in words", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
    const { saveUnderScan } = await import("./database/server/save-segmentation.ts");
  const { usedFor } = await import("./database/server/busy.ts");
  const { listJobs } = await import("./core/server/jobs.ts");
  const { segmentationReferences } = await import("./io/server/seg-refs.ts");
  type Ask = import("./database/server/asks.ts").Ask;
  const top = await Deno.makeTempDir({ prefix: "albula save in job " });
  const scratchBefore = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SCRATCH_DIR", `${top}/scratch`);
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    let rec = openRecord(db);
    const scan = (rec.prepare(`SELECT c.series FROM copies c JOIN series s ON s.uid = c.series WHERE upper(s.modality) IN ('CT','MR') ORDER BY c.series LIMIT 1`).get() as { series: string }).series;
    rec.close();
    const listed = await seriesForScene(db, scan);
    assert(listed.ok);
    const dims = listed.volumes[0].dims as [number, number, number];
    const labels = new Uint8Array(dims[0] * dims[1] * dims[2]);
    for (let i = 0; i < 100; i++) labels[i] = 1;
    // The I/O module's writer and drawn-on reader, asked as the module asks them; the database held while the writer runs.
    let heldDuring: string | undefined;
    const ask = ((name: string) => name === "write a segmentation as DICOM"
      ? (s: Parameters<typeof writeDicomSeg>[0]) => { heldDuring = usedFor(db); return writeDicomSeg(s); }
      : segmentationReferences) as unknown as Ask;
    const asked: { need: number; leave?: number }[] = [];
    let released = 0;
    const give = (need: number, _what: string, o?: { leave?: number }) => { asked.push({ need, leave: o?.leave }); return { ok: true as const, release: () => { released++; } }; };
    const seg = { folder: db, series: scan, volume: 0, labels, dims, structures: [{ labelValue: 1, name: "Liver" }], name: "inside a job", ijkToRAS: listed.volumes[0].ijkToRAS };
    const roomy = async () => 1e12;
    const r = await saveUnderScan(seg, "Test Data", ask, { inJob: true, reserve: give as never, freeDisk: roomy });
    assert(r.ok, JSON.stringify(r));
    assertEquals(heldDuring, "a segmentation is being saved into it");
    assertEquals(usedFor(db), undefined);
    assertEquals([asked, released], [[{ need: 15 * labels.length, leave: 15 * labels.length }], 1]);
    assert(!listJobs().some((j) => j.what.includes("inside a job")), "no job of its own");
    rec = openRecord(db);
    try {
      assertEquals((rec.prepare("SELECT parent FROM made_from WHERE child = ? AND kind <> 'note'").get(r.series) as { parent: string }).parent, scan);
    } finally {
      rec.close();
    }
    // Too little memory, with as much again left: refused in words, nothing listed.
    const refuse = () => ({ ok: false as const, free: 2e9, others: false });
    const no = await saveUnderScan({ ...seg, name: "refused" }, "Test Data", ask, { inJob: true, reserve: refuse, freeDisk: roomy });
    assertEquals(no.ok, false);
    assertMatch((no as { why: string }).why, /with as much again left for what the person does meanwhile.*Nothing was saved; it waits\.$/);
    // The disk almost full (less than 10 GB would be left): it waits, nothing listed, the memory not asked for.
    let memoryAsked = false;
    const full = await saveUnderScan({ ...seg, name: "no room" }, "Test Data", ask, { inJob: true, reserve: (() => { memoryAsked = true; return refuse(); }) as never, freeDisk: async () => 9e9 });
    assertEquals([full.ok, (full as { reason?: string }).reason, memoryAsked], [false, "disk-full", false]);
    assertMatch((full as { why: string }).why, /^The disk that holds Test Data is almost full \(.* free\)\. Nothing was saved; it waits\.$/);
    // A database that is not there: the save's own words.
    const gone = await saveUnderScan({ ...seg, folder: `${top}/no database here` }, "Main", ask, { inJob: true, reserve: give as never, freeDisk: roomy });
    assertEquals(gone, { ok: false, why: "The database this scan is in was not found; nothing was saved." });
  } finally {
    if (scratchBefore === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR"); else Deno.env.set("ALBULA_SCRATCH_DIR", scratchBefore);
    await Deno.remove(top, { recursive: true });
  }
});
