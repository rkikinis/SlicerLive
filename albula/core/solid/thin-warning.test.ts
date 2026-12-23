// THE THIN COUNT REACHES THE WARNINGS (core/solid/solid-look.ts onMissing; core/warnings.ts), with a graphics card and no
// window. From the night critic of 2026-11-25 on the warnings icon (version 2's qa/2026-11-25-warnings-icon-critic.md),
// its scratch tests B and C made into checks: the thin structure is named by the version that drops it, not by the one that
// draws it as painted; a structure hidden renumbers the others, and no name is given to another's number (finding 2).
import { assert } from "../testing.testing.ts";
import { initDevice } from "../../steve/render/device.ts";
import { Core } from "../core.ts";
import { DISPLAY, SCAN, SEGMENTATION, SEGMENTATION_DISPLAY, type SegmentationData, type SegmentationDisplayData, standardRegistry } from "../kinds.ts";
import { SolidLook } from "./solid-look.ts";
import { START_SOLID_LABELS, setSolidLabelsVersion } from "./solid-label-versions.ts";

const gpu = await initDevice();
type V3 = [number, number, number];
const grid = (dims: V3, mm: number, origin: V3) => ({ dims, ijkToRAS: [mm, 0, 0, origin[0], 0, mm, 0, origin[1], 0, 0, mm, origin[2], 0, 0, 0, 1] });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function world() {
  const core = new Core(standardRegistry());
  const G = grid([32, 32, 32], 1, [-15.5, -15.5, -15.5]);
  const disp = core.add(DISPLAY.name, { window: 100, level: 50, look3D: 0 }, "test");
  if (!disp.ok) throw new Error();
  const scan = core.add(SCAN.name, { voxels: new Int16Array(32 ** 3), ...G }, "test", { dims: G.dims, ijkToRAS: G.ijkToRAS, refs: { display: [disp.id] } }, "scan");
  if (!scan.ok) throw new Error();
  const add = (labels: Uint8Array, name: string, names: string[]) => {
    const structures = names.map((n, i) => ({ value: i + 1, name: n }));
    const s = core.add(SEGMENTATION.name, { voxels: labels, layers: [labels], ...G, scan: scan.id, structures } satisfies SegmentationData, "test", {}, name);
    const d = core.add(SEGMENTATION_DISPLAY.name, { visible: 1, visible3D: 1, opacity: 1, colors: names.flatMap(() => [1, 0, 0]), structureVisible: names.map(() => 1), structureOpacity: names.map(() => 1) } satisfies SegmentationDisplayData, "test");
    if (!s.ok || !d.ok) throw new Error();
    return { segmentation: s.id, display: d.id };
  };
  return { core, G, add };
}

// A cube (thick: drawn) as structure 1 "cube"; a plate one voxel thin as structure 2 "plate" (dropped by the smoothing).
function cubeAndPlate() {
  const L = new Uint8Array(32 ** 3);
  for (let k = 0; k < 32; k++) for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
    const at = (k * 32 + j) * 32 + i;
    if (i >= 8 && i < 24 && j >= 12 && j < 28 && k >= 8 && k < 24) L[at] = 1;
  }
  return L;
}
function plateOnly() {
  const L = new Uint8Array(32 ** 3);
  for (let k = 8; k < 24; k++) for (let i = 0; i < 6; i++) L[(k * 32 + 30) * 32 + i] = 1;
  return L;
}

/** Waits until the field has counted (it counts after a drawing's smoothed copy is made). */
async function until(f: () => boolean, ms = 8000) { const end = Date.now() + ms; while (!f() && Date.now() < end) await sleep(100); }

Deno.test("thin count: the thin structure is named by the version that drops it (v3), and not by the one that draws it as painted (v7)", async () => {
  for (const v of [3, 7]) {
    setSolidLabelsVersion(v);
    const w = world();
    const total = w.add(cubeAndPlate(), "total", ["cube"]);
    const nodes = w.add(plateOnly(), "nodes", ["node"]);
    const solid = new SolidLook(w.core, gpu.device);
    let last: { name: string; missing: number }[] = [];
    solid.onMissing = (m) => { last = m.thin; };
    await solid.update([total, nodes]);
    if (v >= 7) {
      // Small structures whole (Ron, 2026-11-26): the plate drawn as painted, nothing named.
      await new Promise((r) => setTimeout(r, 2500));
      assert(!last.some((x) => x.name === "node"), `version ${v}: ${JSON.stringify(last)}`);
      solid.close();
      continue;
    }
    await until(() => last.some((x) => x.name === "node"));
    assert(last.some((x) => x.name === "node" && x.missing > 0.9), `version ${v}: ${JSON.stringify(last)}`);
    solid.close();
  }
  setSolidLabelsVersion(START_SOLID_LABELS);
});

Deno.test("thin count: a structure hidden renumbers the others; the list never names a structure by another's number, and follows once counted again", async () => {
  setSolidLabelsVersion(3); // the version that drops thin structures (v7 draws them as painted)
  const w = world();
  const L = cubeAndPlate();
  for (let k = 8; k < 24; k++) for (let i = 0; i < 6; i++) L[(k * 32 + 30) * 32 + i] = 2;
  for (let k = 8; k < 24; k++) for (let i = 26; i < 32; i++) L[(k * 32 + 30) * 32 + i] = 3;
  const seg = w.add(L, "A", ["cube", "plate", "thin2"]);
  const solid = new SolidLook(w.core, gpu.device);
  const told: string[][] = [];
  solid.onMissing = (m) => told.push(m.thin.map((x) => x.name));
  await solid.update([seg]);
  await until(() => (told.at(-1) ?? []).length === 2);
  assert(JSON.stringify([...(told.at(-1) ?? [])].sort()) === JSON.stringify(["plate", "thin2"]), JSON.stringify(told));
  w.core.setAppearance(seg.display, { structureVisible: [1, 0, 1] }, "test");
  await solid.update([seg]);
  await until(() => JSON.stringify(told.at(-1)) === JSON.stringify(["thin2"]));
  for (const t of told) for (const n of t) assert(["plate", "thin2"].includes(n), `a structure named by another's number: ${JSON.stringify(told)}`);
  assert(JSON.stringify(told.at(-1)) === JSON.stringify(["thin2"]), JSON.stringify(told));
  solid.close();
  setSolidLabelsVersion(START_SOLID_LABELS);
});
