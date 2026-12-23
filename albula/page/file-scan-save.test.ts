// A FILE'S SCAN PUT INTO A DATABASE FIRST (load-save/page/file-scans.ts and scene-open.ts; step 6 piece 4d; the mockup's
// states 6 and 7): Save to DICOM of a segmentation on a scan opened from a file shows the card; "Save the scan, then the
// segmentation" asks whose it is (the window stood in for), the database module puts the scan in (stood in for), Scenes'
// list (real) then names it as that series, and the segmentation is saved into it, its label map renumbered onto the
// database's grid when the slices came back numbered from the other end. Cancel writes nothing; a failure is said for the
// resident; a file's scan counts as something Save can write; a scene's save offers "without it" only when something else
// can be saved.

import { Core } from "../core/core.ts";
import { SCAN, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { OpenScans } from "../scenes/page/open-scans.ts";
import { askWith } from "../load-save/page/asks.ts";
import { askWhoseWith, fileBase, guessKind, newPatientID, onScreen, whoseDefault } from "../load-save/page/file-scans.ts";
import { savable } from "../load-save/page/save-segmentations.ts";
import { saveOpenScene, saveSegmentationsOnly } from "../load-save/page/scene-open.ts";

const dims: [number, number, number] = [3, 2, 2];
const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 4, 0, 0, 0, 1];
const n = 12;

function world(o: { flipped?: boolean; putFails?: boolean; whose?: "cancel"; tilted?: boolean; ct?: boolean } = {}) {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const open = new OpenScans(core);
  // A scan opened from a file, as Load / Save opens one: its working copy in the scratch place, its series the file's id.
  const a = core.add(SCAN.name, { voxels: new Int16Array(n).map((_, i) => i - 1000), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "head.nrrd");
  if (!a.ok) throw new Error(a.reason);
  const scan = { scan: a.id, display: "d", database: "~scratch", series: "file-abc", patient: "", volume: 0, volumes: 1, seriesName: "head.nrrd", label: "" };
  // Scenes' list with one scan opened from a file, as openCopy fills it (stood in through its methods: its own list is private;
  // filePutInto as Scenes' does it, tested in scenes/page/open-scans.test.ts).
  const list: (typeof scan & { modality?: string })[] = [scan];
  // A CT of a patient in Main beside it (a scene's save can then go on without the file's scan).
  if (o.ct) {
    const c = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "CT");
    if (!c.ok) throw new Error(c.reason);
    list.push({ scan: c.id, display: "d2", database: "Main", series: "1.2.3", patient: "LIDC-1", volume: 0, volumes: 1, seriesName: "CT", label: "" });
  }
  const tilt = o.tilted ? [1, 0, 0, 0, 0, 1, 0.05, 0, 0, 0, 2, 4, 0, 0, 0, 1] : ijkToRAS;
  const scans = Object.assign(Object.create(open), {
    list: () => list,
    nameOf: (s: string) => core.nameOf(s) ?? "",
    volumeOf: (s: string) => s === a.id ? { dims, ijkToRAS: tilt, data: new Int16Array(n).map((_, i) => i - 1000), dtype: "<i2", name: "head.nrrd" } : undefined,
    filePutInto: (s: string, to: { database: string; series: string; patient: string; modality: string }) => {
      const x = list.find((y) => y.scan === s);
      if (!x) return false;
      Object.assign(x, { database: to.database, series: to.series, patient: to.patient, modality: to.modality });
      return true;
    },
  });
  const asked: string[] = [];
  const sent: { labels: Uint8Array; dims: number[]; database: string; series: string }[] = [];
  // In the database the slices come back numbered from the other end when `flipped`.
  const dbGrid = o.flipped ? { dims: [3, 2, 2], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -2, 6, 0, 0, 0, 1] } : { dims: [3, 2, 2], ijkToRAS };
  // deno-lint-ignore no-explicit-any
  askWith(((name: string) => {
    if (name === "the segmentations open now") return () => segs;
    if (name === "say the scratch place's name") return () => "~scratch";
    if (name === "list the databases") return async () => [{ name: "Main", current: true, inUse: false, counts: { patients: 0, studies: 0, series: 0, images: 0 } }];
    if (name === "put a file's scan into a database") return async (database: string, s: { id: string; name: string; subject: { patientID: string; modality: string } }) => {
      asked.push(`put ${s.id} ${s.name} into ${database} as ${s.subject.patientID} ${s.subject.modality}`);
      return o.putFails ? { ok: false, why: "w", reason: "disk-full", need: 2_500_000_000 } : { ok: true, series: "2.25.77", study: "2.25.78", patient: s.subject.patientID, name: s.name, instances: 2, ms: 5 };
    };
    if (name === "describe a series for a scene") return async (database: string, series: string) => {
      asked.push(`grid of ${database} ${series}`);
      return { ok: true, volumes: [{ volume: 0, label: "", ...dbGrid, seriesInstanceUID: series, studyInstanceUID: "2.25.78", sopInstanceUIDs: ["1", "2"] }] };
    };
    if (name === "save a segmentation into a database") return async (seg: { name: string; labels: Uint8Array; dims: number[]; database: string; series: string }) => {
      asked.push(`segmentation ${seg.name} into ${seg.database} ${seg.series}`);
      sent.push(seg);
      return { ok: true, name: seg.name, series: "2.25.90", study: "2.25.78", sop: "2.25.91", sopClass: "1.2.840.10008.5.1.4.1.1.66.7", file: "x", segments: 1, unlistedVoxels: 0, ms: 1 };
    };
    throw new Error(`not stood in for: ${name}`);
  }) as any);
  askWhoseWith(async (_open, f) => {
    asked.push(`whose ${f.file}`);
    return o.whose === "cancel" ? null : { database: "Main", subject: { patientName: "head", patientID: "head-1", studyDescription: "Loaded from head.nrrd", modality: "CT", from: f.file } };
  });
  // A label map with one voxel in the first slice: renumbered, it is in the last.
  const l = new Uint8Array(n);
  l[1] = 1;
  const r = segs.open({ scan: a.id, name: "AI result", layers: [l], visible: true, opacity: 1, database: "~scratch", series: "",
    structures: [{ value: 1, name: "Liver", color: [1, 0, 0], visible: true, opacity: 1, kept: {} }], kept: { origin: { madeBy: "haversack", task: "ts:total" } } });
  if (!r.ok) throw new Error(r.why);
  const said: { notices: { title: string; body?: string; actions?: { label: string; onClick: () => unknown }[]; onClose?: () => void }[]; status: string[] } = { notices: [], status: [] };
  const shell = { notify: (x: (typeof said.notices)[number]) => { said.notices.push(x); return () => {}; }, setStatus: (t: string) => said.status.push(t) };
  // deno-lint-ignore no-explicit-any
  const ctx = { shell, open: scans } as any;
  return { segs, id: r.open.segmentation, asked, sent, said, ctx, list, scans };
}

/** Clicks the card's button `label` once it is up. */
async function click(said: ReturnType<typeof world>["said"], title: RegExp, label: string) {
  for (let i = 0; i < 50 && !said.notices.some((x) => title.test(x.title)); i++) await new Promise((r) => setTimeout(r, 5));
  const card = said.notices.find((x) => title.test(x.title));
  assert(card, JSON.stringify(said.notices.map((x) => x.title)));
  const b = card!.actions?.find((x) => x.label === label);
  assert(b, `${label} in ${card!.actions?.map((x) => x.label).join()}`);
  b!.onClick();
  return card!;
}

Deno.test("part 4d: Save to DICOM on a file's scan: the card, the window, the scan put in and re-pointed, then the segmentation saved into it, its map renumbered onto the database's grid", async () => {
  const w = world({ flipped: true });
  assert(savable(w.ctx.open, w.id), "a segmentation on a file's scan is something Save can write");
  const done = saveSegmentationsOnly(w.ctx, [w.id]);
  const card = await click(w.said, /not in a database/, "Save the scan, then the segmentation");
  assert(/“AI result” was made on <b>head\.nrrd<\/b>, a file\./.test(card.body ?? "") && /To save it, head\.nrrd goes into a database first\./.test(card.body ?? ""), card.body);
  assertEquals(card.actions!.map((x) => x.label), ["Save the scan, then the segmentation", "Cancel"]);
  assert(await done);
  assertEquals(w.asked, ["whose head.nrrd", "put file-abc head.nrrd into Main as head-1 CT", "grid of Main 2.25.77", "segmentation AI result into Main 2.25.77"]);
  assertEquals([w.list[0].database, w.list[0].series, w.list[0].patient], ["Main", "2.25.77", "head-1"]);
  // The voxel in the first slice (index 1) is in the last slice on the database's grid (index 1 + 6); the grid sent is the
  // database's, which its save checks.
  assertEquals(Array.from(w.sent[0].labels).map((v, i) => v ? i : -1).filter((i) => i >= 0), [7]);
  assertEquals((w.sent[0] as unknown as { ijkToRAS: number[] }).ijkToRAS, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -2, 6, 0, 0, 0, 1]);
  assertEquals(w.segs.unsaved(), []);
  // It says the database it went into, so a scene's save names it (the 4d critic, finding 1).
  assertEquals([w.segs.list()[0].database, w.segs.list()[0].series], ["Main", "2.25.90"]);
  w.segs.closeAll();
});

Deno.test("part 4d: Cancel on the card or in the window writes nothing; a scan that cannot be put is said for the resident, the segmentation not tried", async () => {
  const a = world();
  const p = saveSegmentationsOnly(a.ctx, [a.id]);
  await click(a.said, /not in a database/, "Cancel");
  assert(!(await p));
  assertEquals(a.asked, []);
  a.segs.closeAll();
  const b = world({ whose: "cancel" });
  const q = saveSegmentationsOnly(b.ctx, [b.id]);
  await click(b.said, /not in a database/, "Save the scan, then the segmentation");
  assert(!(await q));
  assertEquals(b.asked, ["whose head.nrrd"]);
  assertEquals(b.list[0].series, "file-abc");
  b.segs.closeAll();
  const c = world({ putFails: true });
  const r = saveSegmentationsOnly(c.ctx, [c.id]);
  await click(c.said, /not in a database/, "Save the scan, then the segmentation");
  assert(!(await r));
  const failed = c.said.notices.find((x) => x.title === "Not saved");
  assert(failed && /head\.nrrd could not be put into Main\./.test(failed.body ?? "") && /full; the scan needs about 2\.5 GB there/.test(failed.body ?? ""), JSON.stringify(c.said.notices));
  assert(!c.asked.some((x) => x.startsWith("segmentation")));
  assertEquals(c.segs.unsaved().map((x) => x.segmentation), [c.id]);
  c.segs.closeAll();
});

Deno.test("part 4d: a scene's save with only a file's scan open offers no \"without it\" (nothing else could be saved)", async () => {
  const w = world();
  const p = saveOpenScene(w.ctx, {}, undefined);
  const card = await click(w.said, /not in a database/, "Cancel");
  assertEquals(card.actions!.map((x) => x.label), ["Save the scan, then the rest", "Cancel"]);
  assert(!(await p));
  w.segs.closeAll();
});

Deno.test("part 4d: the window's defaults: the file's name without its kind, a new Patient ID with the time, the kind guessed from air", () => {
  assertEquals([fileBase("T1.nii.gz"), fileBase("head.nrrd"), fileBase("x.mha")], ["T1", "head", "x"]);
  assertEquals(newPatientID("head", new Date(2026, 10, 23, 19, 42)), "head-20261123-1942");
  assertEquals([guessKind("MR", new Int16Array([-1000])), guessKind(undefined, new Int16Array([-1000, 0])), guessKind(undefined, new Uint16Array([0, 400])), guessKind(undefined, undefined)], ["MR", "CT", "MR", "MR"]);
});

Deno.test("part 4d: a scan with tilted slices is said on the card, before any window; only going on without it is offered", async () => {
  const w = world({ tilted: true, ct: true });
  const p = saveOpenScene(w.ctx, {}, undefined);
  const card = await click(w.said, /not in a database/, "Cancel");
  assert(/slices are tilted .* It cannot be saved into a database as it is\./.test(card.body ?? ""), card.body);
  assertEquals(card.actions!.map((x) => x.label), ["Save the scene without it", "Cancel"]);
  assert(!(await p));
  assertEquals(w.asked, []);
  w.segs.closeAll();
});

Deno.test("part 4d: a put that fails during a scene's save is explained, with Don't save it, which goes on without that scan", async () => {
  const w = world({ putFails: true, ct: true });
  const p = saveOpenScene(w.ctx, {}, undefined);
  await click(w.said, /not in a database/, "Save the scan, then the rest");
  const failed = await click(w.said, /^Not saved$/, "Don't save it");
  assert(/head\.nrrd could not be put into Main\./.test(failed.body ?? "") && /Don't save it saves the rest without head\.nrrd/.test(failed.body ?? ""), failed.body);
  // The save goes on (here to the scene's sheet, which a test has no window for: it stops there).
  await p.catch(() => {});
  assertEquals(w.list[0].series, "file-abc");
  assert(!w.asked.some((x) => x.startsWith("segmentation")), "its segmentation left out");
  w.segs.closeAll();
});

Deno.test("part 4d: the window starts at the database of the scans on screen and names their patient (a scene is one patient's, in one database)", () => {
  const w = world({ ct: true });
  assertEquals(onScreen(w.ctx.open), { patient: "LIDC-1", database: "Main" });
  const v = world();
  assertEquals(onScreen(v.ctx.open), {});
  w.segs.closeAll();
  v.segs.closeAll();
});

Deno.test("part 4d: the window starts with the patient on screen, the ID and the name the database has for it (Ron, 2026-11-24: \"It's the same patient, same id\"); a patient known only by name, or not in the database, starts a new one", () => {
  const series = [{ patient_id: "C3N-01524", patient_name: "C3N-01524^X" }, { patient_id: "C3N-01524", patient_name: "C3N-01524^Other" }, { patient_id: null, patient_name: "Nameless" }, { patient_id: "P2", patient_name: null }];
  assertEquals(whoseDefault("C3N-01524", series), { patientID: "C3N-01524", patientName: "C3N-01524^X" });
  // A scan without a Patient ID is known on the page by its patient's name: that is no ID to offer.
  assertEquals(whoseDefault("Nameless", series), undefined);
  assertEquals(whoseDefault("P2", series), undefined, "an ID with no name: not paired with the file's name");
  assertEquals(whoseDefault("elsewhere", series), undefined);
  assertEquals(whoseDefault(undefined, series), undefined);
});
