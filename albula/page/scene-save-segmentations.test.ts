// THE ONE SAVE, SEGMENTATIONS FIRST (load-save/page/scene-open.ts saveOpenScene and saveSegmentationsOnly; step 6 piece
// 4c-2): the segmentations not saved yet are written before the scene; one that fails stops there and the scene is not
// asked to be saved; Save to DICOM writes only those named and not the scene. The window, the views and the database are
// stood in for; the scene's own save is reached only as far as its first refusal here (a window that cannot read the
// screen), which shows the order.

import { Core } from "../core/core.ts";
import { SCAN, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { askWith } from "../load-save/page/asks.ts";
import { saveOpenScene, saveSegmentationsOnly } from "../load-save/page/scene-open.ts";

const dims: [number, number, number] = [4, 4, 2];
const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const n = dims[0] * dims[1] * dims[2];

function world(failing: boolean) {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const a = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "CT");
  if (!a.ok) throw new Error(a.reason);
  const scans = [{ scan: a.id, display: "d", database: "Main", series: "1.2.3", volume: 0, volumes: 1, label: "", patient: "P", seriesName: "CT" }];
  const asked: string[] = [];
  // deno-lint-ignore no-explicit-any
  askWith(((name: string) => {
    if (name === "the segmentations open now") return () => segs;
    if (name === "say the scratch place's name") return () => "Albula scratch";
    if (name === "save a segmentation into a database") return async (seg: { name: string }) => {
      asked.push(`segmentation ${seg.name}`);
      return failing ? { ok: false, why: "The disk that holds this database is full.", reason: "disk-full", need: 2_000_000 } : { ok: true, name: seg.name, series: "2.25.1", study: "2.25.2", sop: "2.25.3", sopClass: "1.2.840.10008.5.1.4.1.1.66.7", file: "x", segments: 1, unlistedVoxels: 0, ms: 1 };
    };
    if (name === "save a scene") return async () => { asked.push("scene"); return { ok: false, why: "not here" }; };
    throw new Error(`not stood in for: ${name}`);
  }) as any);
  const l = new Uint8Array(n);
  l[0] = 1;
  const r = segs.open({ scan: a.id, name: "AI result", layers: [l], visible: true, opacity: 1, database: "Main", series: "",
    structures: [{ value: 1, name: "Liver", color: [1, 0, 0], visible: true, opacity: 1, kept: {} }], kept: { origin: { madeBy: "haversack", task: "ts:total" } } });
  if (!r.ok) throw new Error(r.why);
  const said: { notices: { title: string; body?: string; actions?: { label: string; onClick: () => unknown }[]; onClose?: () => void }[]; status: string[] } = { notices: [], status: [] };
  const shell = { notify: (o: (typeof said.notices)[number]) => said.notices.push(o), setStatus: (t: string) => said.status.push(t) };
  const open = { list: () => scans, nameOf: () => "CT", volumeOf: () => ({ dims, ijkToRAS, data: new Int16Array(n), dtype: "<i2", name: "CT" }) };
  // No capture: the scene's save refuses at its first step, after the segmentations.
  // deno-lint-ignore no-explicit-any
  const ctx = { shell, open } as any;
  return { segs, id: r.open.segmentation, asked, said, ctx };
}

Deno.test("the one save: the segmentations not saved yet are written first, then the scene's save is reached (here it stops at its first step, no screen to read); what was written is said when the scene is then not saved", async () => {
  const w = world(false);
  const ok = await saveOpenScene(w.ctx, {}, { picture: Promise.resolve(null) });
  assert(!ok);
  assertEquals(w.asked, ["segmentation AI result"]);
  assertEquals(w.segs.unsaved(), []);
  assert(w.said.status.some((t) => /cannot read what is on screen/.test(t)), w.said.status.join(" | "));
  assert(w.said.status.some((t) => t === "Written: “AI result” is in Main, under CT. The scene was not saved."), w.said.status.join(" | "));
  w.segs.closeAll();
});

Deno.test("the one save: a segmentation that cannot be written stops the save; the scene is not saved; the card explains it for the resident (the disk full) and offers Don't save it, which saves the scene without it, the result left on screen not saved", async () => {
  const w = world(true);
  const ok = await saveOpenScene(w.ctx, {}, { picture: Promise.resolve(null) });
  assert(!ok);
  assertEquals(w.asked, ["segmentation AI result"]);
  assertEquals(w.segs.unsaved().map((x) => x.segmentation), [w.id]);
  const card = w.said.notices.find((x) => x.title === "Not saved");
  assert(card && /“AI result” could not be saved into Main\./.test(card.body ?? "") && /The disk that holds Main is full; the segmentation needs about 2 MB there/.test(card.body ?? "") && /The scene was not saved; nothing on screen was lost/.test(card.body ?? ""), JSON.stringify(w.said.notices));
  assert(!w.said.status.some((t) => /cannot read what is on screen/.test(t)), "the scene's save was not reached");
  // A question (its × is Cancel), with Don't save it.
  // The disk full: Save as file… first (part 5d; Ron, 17:04, "Save as a file elsewhere").
  assert(card!.onClose && card!.actions?.map((a) => a.label).join() === "Save as file…,Don't save it,Cancel");
  card!.actions![1].onClick();
  for (let i = 0; i < 20 && !w.said.status.some((t) => /cannot read what is on screen/.test(t)); i++) await new Promise((r) => setTimeout(r, 10));
  // The scene's save reached (and refused here for want of a screen), the segmentation not tried again.
  assert(w.said.status.some((t) => /cannot read what is on screen/.test(t)), w.said.status.join(" | "));
  assertEquals(w.asked, ["segmentation AI result"]);
  assertEquals(w.segs.unsaved().map((x) => x.segmentation), [w.id]);
  w.segs.closeAll();
});

Deno.test("Save to DICOM: the one named, without the scene; said where it went", async () => {
  const w = world(false);
  assert(await saveSegmentationsOnly(w.ctx, [w.id]));
  assertEquals(w.asked, ["segmentation AI result"]);
  const card = w.said.notices.find((x) => x.title === "Saved");
  assert(card && /“AI result” is in Main, under CT\./.test(card.body ?? ""), JSON.stringify(w.said.notices));
  w.segs.closeAll();
});
