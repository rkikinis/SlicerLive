// A CONTRAST RUN OPENED FOR REAL AS ONE STACK (STACK-PLAN.md): PD-1-Lung-00011's 2007-06-18 series at 5 mm (four passes:
// chest 10:09:34, abdomen 10:10:10, kidneys 10:12:23, bladder 10:15:27), read only from the real databases as the build
// gives them to the tests.

import { Core } from "../../core/core.ts";
import { type ScanData, standardRegistry } from "../../core/kinds.ts";
import { drawnWith } from "../../core/series-info.ts";
import { assert, assertEquals, copyOf } from "../../core/testing.testing.ts";
import { OpenScans } from "./open-scans.ts";

const RUN = { database: "SlicerAlbulaMain", series: "1.3.6.1.4.1.14519.5.2.1.3098.5025.714701350755520411003850938932" };

Deno.test("a real run: chest and abdomen become one stack, top down, the abdomen in the overlap, drawn with the chest's display; the probe's map back; closing a pass lets the stack go first", async () => {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  const closing: string[] = [];
  open.onClosing((s) => closing.push(s));
  const r = await open.openCopy(await copyOf(RUN.database, RUN.series), { database: RUN.database, series: RUN.series, patient: "p", name: "ST+" });
  assert(r.ok, JSON.stringify(r));
  const byLabel = new Map(open.list().map((s) => [s.copyLabel, s]));
  const chest = byLabel.get("10:09:34")!, abdomen = byLabel.get("10:10:10")!;
  const stacks = open.stacks();
  assertEquals(stacks.length, 1);
  const st = stacks[0];
  assertEquals(st.stack, { of: [chest.scan, abdomen.scan], overlap: "lower" });
  assertEquals(open.nameOf(st.scan), "ST+ · 10:09:34 + 10:10:10");
  assertEquals(open.list().some((s) => s.scan === st.scan), false, "not in the list of scans opened");
  assertEquals(open.stackOf(abdomen.scan), st.scan);
  assertEquals(open.stackOf(byLabel.get("10:12:23")!.scan), undefined, "the kidneys stay their own");
  // Its grid: S from 2.75 (the chest's top) down to -687.25 (the abdomen's bottom), 5 mm: 139 slices.
  const data = (id: string) => { const h = core.use<ScanData>(id, "the test")!; core.release(h.hold); return h.data; }; // a pointer kind: no peek
  const d = data(st.scan), c = data(chest.scan), a = data(abdomen.scan);
  assertEquals(d.dims, [512, 512, 139]);
  assertEquals([d.ijkToRAS[10], d.ijkToRAS[11]], [-5, 2.75]);
  assertEquals(drawnWith(core, st.scan), chest.display, "drawn with the chest's window and level");
  // Slice 0 is the chest's top (its k 73); slice 47 (S -232.25) still the chest's; 48 (S -237.25) the abdomen's top (its k 90).
  const plane = 512 * 512;
  assertEquals(open.passAt(st.scan, 0), { scan: chest.scan, k: 73 });
  assertEquals(open.passAt(st.scan, 47), { scan: chest.scan, k: 26 });
  assertEquals(open.passAt(st.scan, 48), { scan: abdomen.scan, k: 90 });
  assertEquals(open.passAt(st.scan, 138), { scan: abdomen.scan, k: 0 });
  assertEquals(open.passAt(st.scan, 139), undefined);
  for (const [k, from, kk] of [[0, c, 73], [47, c, 26], [48, a, 90], [138, a, 0]] as const) {
    assertEquals(d.voxels.subarray(k * plane, k * plane + 600).join(), from.voxels.subarray(kk * plane, kk * plane + 600).join(), `slice ${k}`);
  }
  assertEquals(open.placeInStack(chest.scan), { stack: st.scan, k0: 73, up: true, zlo: 0, zhi: 73, order: 0, shown: [26, 73], count: 74 }); // all of it, the overlap too
  assertEquals(open.placeInStack(abdomen.scan), { stack: st.scan, k0: 138, up: true, zlo: 48, zhi: 138, order: 1, shown: [0, 90], count: 91 });
  // THE OVERLAP SWITCHED (Ron, 2026-12-11, "one switch per row"): the stack made again with the chest shown where the two
  // overlap; the old one let go first; the 3D order puts the chest last (over the abdomen).
  assertEquals(open.overlapOf(st.scan), { shown: ["10:10:10"], other: ["10:09:34"], overlap: "lower" });
  closing.length = 0;
  const up = open.setOverlap(st.scan, "upper")!;
  assertEquals(closing, [st.scan]);
  assertEquals(open.stacks().map((t) => [t.scan, t.stack!.overlap]), [[up, "upper"]]);
  assertEquals(open.overlapOf(up), { shown: ["10:09:34"], other: ["10:10:10"], overlap: "upper" });
  assertEquals(open.passAt(up, 48), { scan: chest.scan, k: 25 });
  assertEquals(open.passAt(up, 73), { scan: chest.scan, k: 0 });
  assertEquals(open.passAt(up, 74), { scan: abdomen.scan, k: 64 });
  assertEquals([open.placeInStack(chest.scan)!.order, open.placeInStack(abdomen.scan)!.order], [1, 0]);
  const u = data(up);
  assertEquals(u.voxels.subarray(48 * plane, 48 * plane + 600).join(), c.voxels.subarray(25 * plane, 25 * plane + 600).join());
  // A pass closed: the stack goes first (the views let go of it), and is not made again from one pass.
  closing.length = 0;
  open.close(chest.scan);
  assertEquals(closing.slice(0, 2), [up, chest.scan]);
  assertEquals(open.stacks(), []);
  assertEquals(core.listOf("scan").some((e) => e.id === st.scan || e.id === up), false, "let go of in the core");
  open.closeAll();
});

Deno.test("a real run of three (2007-07-28, 5 mm): one stack, one overlap (the pelvis shares one slice only); the pelvis closed, the chest and abdomen stacked again; all closed at once, no stack made on the way (code critic of 2026-12-11, findings 3 and 4)", async () => {
  const series = "1.3.6.1.4.1.14519.5.2.1.3098.5025.329703240812361613275808006191";
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  const r = await open.openCopy(await copyOf(RUN.database, series), { database: RUN.database, series, patient: "p", name: "ST+N12" });
  assert(r.ok, JSON.stringify(r));
  const by = new Map(open.list().map((s) => [s.copyLabel, s.scan]));
  assertEquals(open.stacks().map((t) => t.stack!.of), [[by.get("17:15:07"), by.get("17:15:41"), by.get("17:16:08")]]);
  // The pelvis shares one slice with the abdomen: not an overlap (the Overlap switch's critic, 2026-12-11, finding 4); the
  // chest and the abdomen overlap.
  assertEquals(open.overlapOf(open.stacks()[0].scan), { shown: ["17:15:41"], other: ["17:15:07"], overlap: "lower" });
  open.close(by.get("17:16:08")!);
  assertEquals(open.stacks().map((t) => t.stack!.of), [[by.get("17:15:07"), by.get("17:15:41")]]);
  const before = core.listOf("scan").length;
  open.closeAll();
  assertEquals(open.stacks(), []);
  assertEquals(core.listOf("scan").length, 0, `${before} scans before`);
});
