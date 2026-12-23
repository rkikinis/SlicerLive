// ONE CONTRAST RUN AS ONE STACK (stack.ts; STACK-PLAN.md in the records).
import { joins, runsOf, stackVoxels, type StackInput, type StackPass } from "./stack.ts";
import { assertEquals } from "../../core/testing.testing.ts";

// The grids of PD-1-Lung-00011's 2007-06-18 run as their copies keep them (5 mm, k up the body, S origin the lowest).
const grid = (s0: number, n: number, step = 5, x0 = 198.2): number[] => [-0.781, 0, 0, x0, 0, -0.781, 0, 181.6, 0, 0, step, s0, 0, 0, 0, 1];
const pass = (scan: string, s0: number, n: number, timeSec?: number, extra: Partial<StackPass> = {}): StackPass =>
  ({ scan, dims: [512, 512, n], ijkToRAS: grid(s0, n), ...(timeSec !== undefined ? { timeSec } : {}), ...extra });
const chest = pass("chest", -362.25, 74, 36574.93), abdomen = pass("abdomen", -687.25, 91, 36610.35);
const kidneys = pass("kidneys", -462, 29, 36743.25), bladder = pass("bladder", -632.25, 27, 36927.23);

Deno.test("stack: 2007-06-18, chest and abdomen form a run; the kidneys (0.25 mm off the lattice, minutes later) and the bladder stay their own", () => {
  assertEquals(runsOf([kidneys, abdomen, bladder, chest]), [["chest", "abdomen"]]);
});

Deno.test("stack: 2007-07-28, chest, abdomen and pelvis form a run (pelvis touching the abdomen's lowest slice)", () => {
  const c = pass("c", -315, 62, 62107), a = pass("a", -475, 58, 62141), p = pass("p", -725, 51, 62168);
  const k = pass("k", -475, 38, 62277), b = pass("b", -675, 36, 62467);
  assertEquals(runsOf([c, a, p, k, b]), [["c", "a", "p"]]);
});

Deno.test("stack: not joined when a minute or more apart, going up the body, on another grid, with a gap, or without a time", () => {
  assertEquals(joins(chest, chest, { ...abdomen, timeSec: chest.timeSec! + 60 }), false);
  assertEquals(joins(chest, chest, { ...abdomen, timeSec: chest.timeSec! + 59 }), true);
  assertEquals(joins(abdomen, abdomen, { ...chest, timeSec: abdomen.timeSec! + 10 }), false); // up the body
  assertEquals(joins(chest, chest, { ...abdomen, ijkToRAS: grid(-687.25, 91, 5, 190) }), false); // moved in-plane
  assertEquals(joins(chest, chest, { ...abdomen, ijkToRAS: grid(-687.25, 91, 2.5) }), false); // another spacing
  assertEquals(joins(chest, chest, pass("low", -900, 50, 36600)), false); // a gap: its top -655, the chest's bottom -362
  assertEquals(joins(chest, chest, pass("next", -617.25, 51, 36600)), true); // its top -367.25: the slice just under
  assertEquals(joins(chest, chest, { ...abdomen, timeSec: undefined }), false);
  assertEquals(runsOf([chest]), []);
});

Deno.test("stack: the voxels, top down, the lower pass in the overlap by default, the upper when asked; each slice's pass", () => {
  // Two small passes, 2 x 1 voxels a slice, 1 mm apart, k up the body. Upper: S 0..3 (4 slices); lower: S -2..1.
  const m = (s0: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, s0, 0, 0, 0, 1];
  const up: StackInput = { scan: "u", dims: [2, 1, 4], ijkToRAS: m(0), timeSec: 0, voxels: new Int16Array([10, 10, 11, 11, 12, 12, 13, 13]) };
  const lo: StackInput = { scan: "l", dims: [2, 1, 4], ijkToRAS: m(-2), timeSec: 30, voxels: new Int16Array([-2, -2, -1, -1, 0, 0, 1, 1]) };
  const a = stackVoxels([up, lo]);
  assertEquals(a.dims, [2, 1, 6]);
  assertEquals(a.ijkToRAS, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 3, 0, 0, 0, 1]);
  // Top down: S 3, 2 from the upper pass; S 1, 0 (overlap) from the lower; S -1, -2 from the lower.
  assertEquals([...a.voxels], [13, 13, 12, 12, 1, 1, 0, 0, -1, -1, -2, -2]);
  assertEquals([...a.from], [0, 0, 1, 1, 1, 1]);
  const b = stackVoxels([up, lo], "upper");
  assertEquals([...b.voxels], [13, 13, 12, 12, 11, 11, 10, 10, -1, -1, -2, -2]);
  assertEquals([...b.from], [0, 0, 0, 0, 1, 1]);
  assertEquals(b.voxels instanceof Int16Array, true);
});

Deno.test("stack: 2007-06-18 at 2.5 mm (the scenes' reconstruction) is a run; two phases of one region are not; another voxel type is not", () => {
  const g = (s0: number) => [-0.781, 0, 0, 198.2, 0, -0.781, 0, 181.6, 0, 0, 2.5, s0, 0, 0, 0, 1];
  const c = { scan: "c", dims: [512, 512, 147] as const, ijkToRAS: g(-362.25), timeSec: 36574.93 };
  const a = { scan: "a", dims: [512, 512, 181] as const, ijkToRAS: g(-687.25), timeSec: 36610.35 };
  assertEquals(runsOf([c, a]), [["c", "a"]]); // the chest keeps 96 of its 147 slices
  // An arterial liver pass (-300 to -100) and a portal venous one starting just below (-350 to -110), 40 s later: the
  // first would keep 4 of its 81 slices; not stacked (critic of the plan, finding 5).
  const art = { scan: "art", dims: [512, 512, 81] as const, ijkToRAS: g(-300), timeSec: 1000 };
  const pv = { scan: "pv", dims: [512, 512, 97] as const, ijkToRAS: g(-350), timeSec: 1040 };
  assertEquals(runsOf([art, pv]), []);
  assertEquals(runsOf([{ ...c, dtype: "<i2" }, { ...a, dtype: "<u2" }]), []);
});

Deno.test("stack: a pass whose spacing is a little off is not joined (its last slice off the lattice; code critic of 2026-12-11, finding 13)", () => {
  const g = (s0: number, step: number) => [-0.781, 0, 0, 198.2, 0, -0.781, 0, 181.6, 0, 0, step, s0, 0, 0, 0, 1];
  const c = { scan: "c", dims: [512, 512, 147] as const, ijkToRAS: g(-362.25, 2.5), timeSec: 0 };
  const a = { scan: "a", dims: [512, 512, 181] as const, ijkToRAS: g(-687.25, 2.54), timeSec: 36 };
  assertEquals(runsOf([c, a]), []);
});

// PD-1-LUNG-00016, 2009-07-31 (Siemens, "CH AX 3 PV"; Ron, 2026-12-12: "yes, do it"): the chest pass and, 40 s later, the
// abdomen-pelvis pass 1.4 mm off the chest's 2.5 mm lattice join; the later pass, 2 min 32 s after, stays its own.
Deno.test("stack: a pass off the run's lattice joins and is resampled onto it; a later pass stays its own (PD-1-Lung-00016)", () => {
  const g = (s0: number) => [-0.82, 0, 0, 210, 0, -0.82, 0, 374, 0, 0, 2.5, s0, 0, 0, 0, 1];
  const chest16: StackPass = { scan: "chest", dims: [512, 512, 137], ijkToRAS: g(-630.2), timeSec: 36589.6 };
  const abdomen16: StackPass = { scan: "abdomen", dims: [512, 512, 224], ijkToRAS: g(-1039.1), timeSec: 36629.3 };
  const later16: StackPass = { scan: "later", dims: [512, 512, 139], ijkToRAS: g(-916.9), timeSec: 36781.8 };
  assertEquals(runsOf([chest16, abdomen16, later16]), [["chest", "abdomen"]]);
  // The values: an upper pass on the lattice (S 4, 6.5 … ) and a lower one 1 mm off it (S -2, 0.5, 3), one voxel a slice.
  const m = (s0: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2.5, s0, 0, 0, 0, 1];
  const up: StackInput = { scan: "u", dims: [1, 1, 2], ijkToRAS: m(4), timeSec: 0, voxels: new Int16Array([40, 65]) };
  const lo: StackInput = { scan: "l", dims: [1, 1, 3], ijkToRAS: m(-2), timeSec: 30, voxels: new Int16Array([-20, 5, 30]) };
  const s = stackVoxels([up, lo]);
  // The lattice from S 6.5 down by 2.5: 6.5, 4, 1.5, -1 (the lower pass reaches -2 to 3: 1.5 and -1 lie between its slices).
  assertEquals(s.ijkToRAS[11], 6.5);
  assertEquals([...s.voxels], [65, 40, 15, -10]); // 1.5: 0.6 of the way from 0.5 (5) to 3 (30); -1: 0.4 from -2 (-20) to 0.5 (5)
  assertEquals([...s.from], [0, 0, 1, 1]);
});
