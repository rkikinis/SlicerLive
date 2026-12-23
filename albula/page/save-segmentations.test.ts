// THE SEGMENTATIONS NOT SAVED YET, WRITTEN BY LOAD / SAVE (load-save/page/save-segmentations.ts; step 6 piece 4c-2): the
// Segmentations module's list (real), the scans open and the database module's save stood in for. One at a time, into each
// scan's database; one on a scan in no database left out and named; a failure stops the rest; what is saved is the
// database's afterwards.

import { Core } from "../core/core.ts";
import { SCAN, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { askWith } from "../load-save/page/asks.ts";
import { failureWords, savable, saveSegmentations, savedWords, shortScanName } from "../load-save/page/save-segmentations.ts";

const dims: [number, number, number] = [4, 4, 2];
const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const n = dims[0] * dims[1] * dims[2];

function world(fail?: (name: string) => string | undefined) {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const scans: { scan: string; database: string; series: string; volume: number; seriesName: string }[] = [];
  for (const [db, series, name] of [["Main", "1.2.3", "CT CTPA"], ["Albula scratch", "file-abc", "head.nrrd"], ["Other", "4.5.6", "MR T1"]]) {
    const a = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, name);
    if (!a.ok) throw new Error(a.reason);
    scans.push({ scan: a.id, database: db, series, volume: 0, seriesName: name });
  }
  const sent: Record<string, unknown>[] = [];
  let k = 0;
  // deno-lint-ignore no-explicit-any
  askWith(((name: string) => {
    if (name === "the segmentations open now") return () => segs;
    if (name === "say the scratch place's name") return () => "Albula scratch";
    if (name === "save a segmentation into a database") return async (seg: Record<string, unknown>) => {
      sent.push(seg);
      const why = fail?.(String(seg.name));
      if (why) return { ok: false, why, ...(why === "full" ? { reason: "disk-full", need: 3_400_000 } : {}), ...(why === "missing" ? { reason: "file-missing", file: "dicom/1.2.3/IM42.dcm" } : {}) };
      k++;
      return { ok: true, name: `${seg.name}${seg.name === "taken" ? " (2)" : ""}`, series: `2.25.${k}0`, study: `2.25.${k}1`, sop: `2.25.${k}2`, sopClass: "1.2.840.10008.5.1.4.1.1.66.7", file: "x", segments: 1, unlistedVoxels: 0, ms: 1 };
    };
    throw new Error(`not stood in for: ${name}`);
  }) as any);
  const open = { list: () => scans.map((x) => ({ ...x, label: "", patient: "" })), nameOf: (s: string) => scans.find((x) => x.scan === s)?.seriesName ?? "",
    volumeOf: () => ({ dims, ijkToRAS, data: new Int16Array(n), dtype: "<i2", name: "" }) };
  const result = (scan: number, name: string, extra: Record<string, unknown> = {}) => {
    const l = new Uint8Array(n);
    l[0] = 1;
    const r = segs.open({ scan: scans[scan].scan, name, layers: [l], visible: true, opacity: 1, database: scans[scan].database, series: "",
      structures: [{ value: 1, name: "Liver", color: [1, 0, 0], visible: true, opacity: 1, kept: { networkName: "liver" } }],
      kept: { model: "ts:total", origin: { madeBy: "haversack", task: "ts:total", algorithmType: "AUTOMATIC", ...extra } } });
    if (!r.ok) throw new Error(r.why);
    return r.open.segmentation;
  };
  // deno-lint-ignore no-explicit-any
  return { segs, open: open as any, result, sent, scans };
}

Deno.test("save the segmentations: each not saved yet into its own scan's database, in order; one on a file's scan left out and named; the saved are the database's afterwards", async () => {
  const w = world();
  const a = w.result(0, "taken");
  const file = w.result(1, "on a file");
  const b = w.result(2, "on the MR");
  const said: string[] = [];
  const r = await saveSegmentations(w.open, undefined, (t) => said.push(t));
  assertEquals(w.sent.map((x) => [x.database, x.series, x.volume, x.name, "scores" in x]), [["Main", "1.2.3", 0, "taken", false], ["Other", "4.5.6", 0, "on the MR", false]]);
  // What the save is sent: toSave's answer, the scan named by database, series and volume, not by the core's entry.
  assert(!("scan" in w.sent[0]) && w.sent[0].algorithmName === "ts:total" && (w.sent[0].labels as Uint8Array).length === n);
  assertEquals(said, ["Saving “taken” into Main", "Saving “on the MR” into Other"]);
  assertEquals(r.saved.map((x) => [x.name, x.database, x.scan]), [["taken (2)", "Main", "CT CTPA"], ["on the MR", "Other", "MR T1"]]);
  assertEquals(savedWords(r), ["“taken (2)” is in Main, under CT CTPA.", "“on the MR” is in Other, under MR T1."]);
  assertEquals(r.leftOut.length, 1);
  assert(/“on a file”: it was made on head\.nrrd, which is not in a database/.test(r.leftOut[0]), r.leftOut[0]);
  assertEquals(r.failed, undefined);
  // Saved: the database's (its series, its name as stored); the one on the file still not saved.
  assertEquals(w.segs.unsaved().map((x) => x.segmentation), [file]);
  assertEquals([w.segs.list().find((x) => x.segmentation === a)?.series, w.segs.nameOf(a), w.segs.list().find((x) => x.segmentation === b)?.series], ["2.25.10", "taken (2)", "2.25.20"]);
  w.segs.closeAll();
});

Deno.test("save the segmentations: a write that fails stops the rest, which are named as not tried; what was written stays written; the failed one and the rest stay not saved; `only` saves those named; `skip` leaves out those chosen", async () => {
  const w = world((name) => name === "second" ? "full" : undefined);
  const first = w.result(0, "first"), second = w.result(0, "second"), third = w.result(2, "third");
  const r = await saveSegmentations(w.open);
  assertEquals(r.saved.map((x) => x.name), ["first"]);
  assertEquals(r.failed, { segmentation: second, name: "second", why: "full", reason: "disk-full", need: 3_400_000, database: "Main" });
  assertEquals(r.notTried, ["third"]);
  assertEquals(w.sent.map((x) => x.name), ["first", "second"]);
  assertEquals(w.segs.unsaved().map((x) => x.segmentation), [second, third]);
  // Save to DICOM on one: only it.
  const only = await saveSegmentations(w.open, [third]);
  assertEquals([only.saved.map((x) => x.name), w.sent.map((x) => x.name)], [["third"], ["first", "second", "third"]]);
  assert(w.segs.list().find((x) => x.segmentation === first)?.series);
  // "Don't save it": skipped, the rest saved.
  const fourth = w.result(0, "fourth");
  const skipped = await saveSegmentations(w.open, undefined, undefined, new Set([second]));
  assertEquals(skipped.saved.map((x) => x.name), ["fourth"]);
  assertEquals(w.segs.unsaved().map((x) => x.segmentation), [second]);
  assert(fourth);
  w.segs.closeAll();
});

Deno.test("save the segmentations: what Save can write (a scan in a database), and the failure explained for the resident by its kind (Ron, 2026-11-23, 17:04): the disk full with the room needed, a missing image named, the scan's copy missing; a scan's short name", () => {
  const w = world();
  const a = w.result(0, "on the CT"), file = w.result(1, "on a file");
  assertEquals([savable(w.open, a), savable(w.open, file), savable(w.open, "no such")], [true, false, false]);
  const base = { segmentation: a, name: "X", database: "Main" };
  assertEquals(failureWords({ ...base, why: "w", reason: "disk-full", need: 3_400_000 }), ["“X” could not be saved into Main.", "The disk that holds Main is full; the segmentation needs about 3 MB there.", "Save as file… saves it in your Downloads folder."]);
  assert(failureWords({ ...base, why: "w", reason: "file-missing", file: "dicom/1.2.3/IM42.dcm" })[1].includes("dicom/1.2.3/IM42.dcm, inside the folder of Main"));
  assert(/Check this database makes the copy again/.test(failureWords({ ...base, why: "w", reason: "copy-missing" }).join(" ")));
  assertEquals(failureWords({ ...base, why: "Something else." }), ["“X” could not be saved into Main.", "Something else."]);
  assertEquals(shortScanName({ seriesName: "P1 · CT CTPA (40% ASIR) · 2001-04-10", label: "", patient: "P1" }), "CT CTPA (40% ASIR)");
  w.segs.closeAll();
});
