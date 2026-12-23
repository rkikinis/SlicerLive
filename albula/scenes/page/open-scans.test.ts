// THE SCANS OPEN NOW (scenes/page/open-scans.ts), tested (critic 2026-11-13: "Tests missing for: OpenScans"). Opens real
// working copies from the databases (read only): the small MR of two volumes and CON04's T1, both in "Brain tumor test
// cases". The copy is handed to the list as the database module would hand it (the server's own half is server.test.ts).

import { Core } from "../../core/core.ts";
import { standardRegistry } from "../../core/kinds.ts";
import { assert, assertEquals, copyOf, SMALL } from "../../core/testing.testing.ts";
import { OpenScans, dayOf, distinctLabels, realDescription, seriesName, slicePosition } from "./open-scans.ts";
import { warnings } from "../../core/warnings.ts";

const T1 = { database: "Brain tumor test cases", series: "2.25.133289030894218843999280441456670977474" };

// A series' working copy, as the database module hands it (Ron, 2026-11-17, 10:47, "A": whoever opens asks the database
// for the copy, then hands it to this list): read from the databases on disk, as the server would serve it.
const openSeries = async (open: OpenScans, database: string, series: string, patient: string, n: typeof name) =>
  await open.openCopy(series === "no-copy" ? new URL("file:///nowhere/no-copy.zarr/") : await copyOf(database, series), { database, series, patient, name: n });

const name: { description: string; modality: string; number: number; patientId: string; date: string } = { description: "T1_mprage", modality: "MR", number: 3, patientId: "sub-CON04", date: "20260906.0" };
const users = (core: Core, id: string) => core.ledger().find((r) => r.id === id)?.users ?? [];

Deno.test("open scans: a series of two volumes opens as two, named, held once each, and said once", async () => {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  let changes = 0;
  open.onChange(() => changes++);
  const r = await openSeries(open, SMALL.database, SMALL.series, "sub-X", { ...name, description: "MPRAGE" });
  assert(r.ok, JSON.stringify(r));
  assertEquals(r.scans.length, SMALL.volumes);
  assertEquals(r.scans.map((s) => [s.volume, s.volumes, s.patient, s.database, s.series]), [[0, 2, "sub-X", SMALL.database, SMALL.series], [1, 2, "sub-X", SMALL.database, SMALL.series]]);
  assertEquals(changes, 1, "one change for the whole series, not one per volume");
  // Named for people: whose, what, when; each volume of a series by its label.
  for (const s of r.scans) assert(open.nameOf(s.scan).startsWith("sub-CON04 · MR MPRAGE · 2026-09-06 · "), open.nameOf(s.scan));
  assert(open.isOpen(SMALL.database, SMALL.series));
  assert(!open.isOpen("Test Data", SMALL.series), "the same series in another database is another series");
  // The list holds each scan and its display settings, nothing else holds them.
  for (const s of r.scans) {
    assertEquals(users(core, s.scan), ["open scans"]);
    assertEquals(users(core, s.display), ["open scans"]);
  }
  // The series' own name and each volume's label are kept (2026-11-15: a series of many volumes is one item in Save);
  // renamed as one, each volume is "<the new name> · <its label>".
  assertEquals(r.scans.map((s) => s.seriesName), ["sub-CON04 · MR MPRAGE · 2026-09-06", "sub-CON04 · MR MPRAGE · 2026-09-06"]);
  assert(r.scans.every((s) => s.label && open.nameOf(s.scan) === `${s.seriesName} · ${s.label}`));
  assert(open.renameSeries(SMALL.database, SMALL.series, " both echoes "));
  assertEquals(open.list().map((s) => [s.seriesName, open.nameOf(s.scan)]), r.scans.map((s) => ["both echoes", `both echoes · ${s.label}`]));
  assert(!open.renameSeries(SMALL.database, SMALL.series, "  "), "an empty name");
  assert(!open.renameSeries("Test Data", SMALL.series, "x"), "a series not open");
  open.closeAll();
  assertEquals(open.list(), []);
});

Deno.test("open scans: rename trims, refuses an empty name and a scan not open, and is recorded by the core", async () => {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  const r = await openSeries(open, T1.database, T1.series, "sub-CON04", name);
  assert(r.ok, JSON.stringify(r));
  const id = r.scans[0].scan;
  assertEquals(open.nameOf(id), "sub-CON04 · MR T1_mprage · 2026-09-06");
  let changes = 0;
  open.onChange(() => changes++);
  assert(open.rename(id, "  before surgery  "));
  assertEquals(open.nameOf(id), "before surgery");
  assert(!open.rename(id, "   "), "an empty name");
  assert(!open.rename("not-open", "x"), "a scan not open");
  assertEquals(open.nameOf(id), "before surgery");
  assertEquals(changes, 1);
  const rec = core.record().filter((x) => x.id === id && x.what === "renamed");
  // Named at loading (Ron, 2026-11-14): the record says "renamed" only for the person's rename.
  assertEquals(rec.map((x) => [x.by, x.before, x.after]), [["open scans", "sub-CON04 · MR T1_mprage · 2026-09-06", "before surgery"]]);
  // Its database renamed (Manage databases, 2026-11-15): the open scan says the new name; another name changes nothing.
  open.databaseRenamed("No such database", "x");
  assertEquals(changes, 1);
  open.databaseRenamed(T1.database, "Renamed database");
  assertEquals([open.list()[0].database, changes, open.isOpen("Renamed database", T1.series)], ["Renamed database", 2, true]);
  open.closeAll();
});

Deno.test("open scans: a scan opened from a file, put into a database (step 6 piece 4d), names that series from then on; the scan, its name and its holds are the same; a series' scan is not re-pointed", async () => {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  // A file's working copy is opened like a series' (the scratch place, the file's id); here the T1's copy stands in for it.
  const r = await open.openCopy(await copyOf(T1.database, T1.series), { database: "~scratch", series: "file-abc", patient: "", name: "head.nrrd" });
  assert(r.ok, JSON.stringify(r));
  const id = r.scans[0].scan;
  let changes = 0;
  open.onChange(() => changes++);
  assert(open.filePutInto(id, { database: "Main", series: "2.25.77", patient: "head-1", modality: "MR" }));
  assertEquals([open.list()[0].database, open.list()[0].series, open.list()[0].patient, open.list()[0].volume, open.list()[0].modality, open.nameOf(id), changes], ["Main", "2.25.77", "head-1", 0, "MR", "head.nrrd", 1]);
  assertEquals(users(core, id).length, 1, "held once, as before");
  // Not again (it is a series' scan now), nor a scan not open.
  assert(!open.filePutInto(id, { database: "Other", series: "2.25.78", patient: "x", modality: "CT" }));
  assert(!open.filePutInto("not-open", { database: "Main", series: "2.25.79", patient: "x", modality: "CT" }));
  open.closeAll();
});

Deno.test("open scans: closing tells the views first, then lets go; a whole series closes in one; the core holds nothing after", async () => {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  const a = await openSeries(open, SMALL.database, SMALL.series, "sub-X", name);
  const b = await openSeries(open, T1.database, T1.series, "sub-CON04", name);
  assert(a.ok && b.ok);
  assertEquals(open.list().length, 3);
  // A view showing the scan is told while the scan is still open and held (so it lets go first).
  const told: { scan: string; stillListed: boolean; held: string[] }[] = [];
  open.onClosing((scan) => told.push({ scan, stillListed: open.list().some((s) => s.scan === scan), held: users(core, scan) }));
  const t1 = b.scans[0].scan;
  open.close(t1);
  assertEquals(told, [{ scan: t1, stillListed: true, held: ["open scans"] }]);
  assertEquals(users(core, t1), [], "the list still holds the closed scan");
  assert(!open.isOpen(T1.database, T1.series));
  open.close(t1); // twice: nothing happens
  assertEquals(told.length, 1);
  // The two volumes of the small series, in one call (the Scenes list's "Remove the whole series").
  open.closeAll(a.scans.map((s) => s.scan));
  assertEquals(told.map((x) => x.scan), [t1, ...a.scans.map((s) => s.scan)]);
  assertEquals(open.list(), []);
  core.dropSpares(0);
  assertEquals(core.ledger().filter((r) => r.users.length), [], "something is still held");
});

// A COPY OPENED IN PART (version 7; the critic of the afternoon fixes, 2026-12-13, finding 4): a segmentation on a closed
// pass opened the whole series again, every pass open already read a second time and closed at once.
Deno.test("open scans: only the volumes asked for are opened; the volumes of the series open already are not read again; none of them in the copy is said", async () => {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  const copy = await copyOf(SMALL.database, SMALL.series);
  const from = { database: SMALL.database, series: SMALL.series, patient: "sub-X", name };
  const second = await open.openCopy(copy, { ...from, volumes: [1] });
  assert(second.ok, JSON.stringify(second));
  assertEquals(second.scans.map((s) => [s.volume, s.volumes]), [[1, 2]]);
  const scansHeld = () => core.ledger().filter((r) => r.users.length && open.list().some((s) => s.scan === r.id)).length;
  assertEquals([open.list().length, scansHeld()], [1, 1]);
  // The first, closed, opened alone: the second stays the scan it was, not read again.
  const first = await open.openCopy(copy, { ...from, volumes: [0] });
  assert(first.ok, JSON.stringify(first));
  assertEquals(first.scans.map((s) => s.volume), [0]);
  assertEquals(open.list().map((s) => s.scan).sort(), [first.scans[0].scan, second.scans[0].scan].sort());
  assertEquals(scansHeld(), 2);
  const none = await open.openCopy(copy, { ...from, volumes: [5] });
  assertEquals(none, { ok: false, why: "None of the volumes asked for is in the working copy." });
  assertEquals(open.list().length, 2);
  open.closeAll();
  core.dropSpares(0);
  assertEquals(core.ledger().filter((r) => r.users.length), []);
});

Deno.test("open scans: a working copy that cannot be read says why, and nothing is left open", async () => {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  let changes = 0;
  open.onChange(() => changes++);
  // (A series not in the database is the database module's answer now, before this list is asked: server.test.ts.)
  const noCopy = await openSeries(open, SMALL.database, "no-copy", "", name);
  assert(!noCopy.ok && noCopy.why.length > 0, JSON.stringify(noCopy));
  assertEquals([open.list(), changes], [[], 0]);
  assertEquals(core.ledger().filter((r) => r.users.length), []);
});

Deno.test("open scans: the words of a name -- empty descriptions, both date forms, no patient", () => {
  for (const d of ["none", "= NONE =", "n/a", "NA", "unknown", "^", "---", "  "]) assertEquals(realDescription(d), "", d);
  assertEquals(realDescription(" T1 "), "T1");
  assertEquals([dayOf("20260906"), dayOf(20260906.0), dayOf("20260906.0"), dayOf("2026-09-10"), dayOf("2026"), dayOf(null)], ["2026-09-06", "2026-09-06", "2026-09-06", "2026-09-10", "", ""]);
  assertEquals(seriesName({ description: "none", modality: "CT", number: 4, patientName: "Doe^Jane^" }), "Doe Jane · CT series 4");
  assertEquals(seriesName({ description: null, modality: null, number: null }), "DICOM series");
});


Deno.test("open scans: volumes sharing a label are told apart by their place in the series; a label of its own is kept", () => {
  // sub-PAT01's PA series: two repeats of the b 0 image (Ron, 2026-11-18: "Check why the diffusion series is listed twice").
  assertEquals(distinctLabels(["b 0", "b 0"]), ["b 0, 1 of 2", "b 0, 2 of 2"]);
  assertEquals(distinctLabels(["b 0", "b 1000", "b 0"]), ["b 0, 1 of 3", "b 1000", "b 0, 3 of 3"]);
  assertEquals(distinctLabels(["", "", "b 0"]), ["", "", "b 0"]);
  assertEquals(distinctLabels(["T1"]), ["T1"]);
});

// THE UNEVEN-SPACING WARNING'S LIFE (the night critic of 2026-11-26, findings 1 and 10, after its probe): set at the opening,
// each uneven volume named, said again with a new name, and gone with the last of its scans, though the database was
// renamed or a file's scan put into one while it was open. A stand-in for the core (its loadScan reports a gap) and a
// working copy of two volumes that says only their labels, so no database is read.
Deno.test("open scans: the uneven-spacing warning goes with its scans, after a database rename or a file put into one; each uneven volume named; a rename said", async () => {
  const dir = await Deno.makeTempDir();
  try {
    await Deno.writeTextFile(`${dir}/zarr.json`, JSON.stringify({ zarr_format: 3, node_type: "group", attributes: { albula: { frames: ["f0", "f1"], labels: ["0 ms", "250 ms"] } } }));
    const copy = new URL(`file://${dir}/`);
    let n = 0;
    const names = new Map<string, string>();
    const core = {
      loadScan: (_c: URL, v: number, _u: string, nm: string) => { const id = `scan${++n}`; names.set(id, nm); return Promise.resolve({ scan: { id }, display: { id: `disp${n}` }, ms: 1, irregularSpacing: { worstMm: v ? 3 : 1, atSlice: 10 } }); },
      read: () => ({ data: { ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, -50, 0, 0, 0, 1] } }),
      release: () => {}, dropSpares: () => {}, nameOf: (id: string) => names.get(id), rename: () => ({ ok: true }), listOf: () => [], onListChange: () => () => {}, onChanged: () => () => {},
    };
    const open = new OpenScans(core as never);
    const r = await open.openCopy(copy, { database: "DB-A", series: "S1", patient: "p", name: "MR HEART" });
    assert(r.ok, JSON.stringify(r));
    const mine = () => warnings().filter((w) => w.key.startsWith("spacing:"));
    assertEquals(mine().length, 1);
    assertEquals(mine()[0].list, ["0 ms: up to 1.0 mm at S: -30.0 mm", "250 ms: up to 3.0 mm at S: -30.0 mm"]);
    assert(open.renameSeries("DB-A", "S1", "the heart"));
    assert(mine()[0].what.includes("The slices of the heart"), mine()[0].what);
    open.databaseRenamed("DB-A", "DB-B");
    open.close(r.scans[0].scan);
    assertEquals(mine().length, 1, "one volume still open");
    assertEquals(mine()[0].what.includes("in 2 of its volumes"), false);
    open.close(r.scans[1].scan);
    assertEquals(mine(), []);
    // A file's scan put into a database, then closed.
    await Deno.writeTextFile(`${dir}/zarr.json`, JSON.stringify({ zarr_format: 3, node_type: "group", attributes: { albula: { frames: ["f0"], labels: [""] } } }));
    const f = await open.openCopy(copy, { database: "scratch", series: "file-123", patient: "", name: "a file" });
    assert(f.ok);
    assertEquals(mine().length, 1);
    assert(open.filePutInto(f.scans[0].scan, { database: "DB-C", series: "1.2.3", patient: "p", modality: "CT" }));
    open.close(f.scans[0].scan);
    assertEquals(mine(), []);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("open scans: where a slice lies, on the axis its slices are stacked along, in the slice views' words", () => {
  assertEquals(slicePosition([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, -50, 0, 0, 0, 1], 10), { letter: "S", mm: -30 });
  assertEquals(slicePosition([1, 0, 0, 0, 0, 0, -3, 20, 0, 1, 0, 0, 0, 0, 0, 1], 4), { letter: "A", mm: 8 });
  assertEquals(slicePosition(undefined, 1), undefined);
});
