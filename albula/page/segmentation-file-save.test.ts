// A SEGMENTATION SAVED AS A FILE, THE PAGE'S HALF (load-save/page/save-segmentation-as.ts; step 6 piece 5d): what is sent for
// one segmentation (all its structures for a .seg.nrrd; those shown for surfaces, all when none is: version 1's rule), its
// scan's grid; and which segmentations are shown in 3D (switched on, on in 3D, not see-through, a structure shown) for
// "Everything shown in 3D". The Segmentations module is real; the scans open and the database are stood in for.

import { Core } from "../core/core.ts";
import { SCAN, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { askWith } from "../load-save/page/asks.ts";
import { foldedColors, segmentationPart, shownIn3D, structuresForSurfaces } from "../load-save/page/save-segmentation-as.ts";

const dims: [number, number, number] = [4, 4, 2];
const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1];
const n = 32;

Deno.test("Save as file for a segmentation: all structures for .seg.nrrd, those shown for surfaces; what is shown in 3D", () => {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const a = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "CT");
  if (!a.ok) throw new Error(a.reason);
  // deno-lint-ignore no-explicit-any
  askWith(((name: string) => { if (name === "the segmentations open now") return () => segs; throw new Error(`not stood in for: ${name}`); }) as any);
  const open = { list: () => [], volumeOf: () => ({ dims, ijkToRAS, data: new Int16Array(n), dtype: "<i2", name: "CT" }) };
  const make = (name: string) => {
    const l = new Uint8Array(n);
    l[0] = 1; l[5] = 2;
    const r = segs.open({ scan: a.id, name, layers: [l], visible: true, opacity: 1, database: "Main", series: "",
      structures: [{ value: 1, name: "Liver", color: [1, 0, 0], visible: true, opacity: 1, kept: {} }, { value: 2, name: "Spleen", color: [0, 1, 0], visible: true, opacity: 1, kept: {} }], kept: {} });
    if (!r.ok) throw new Error(r.why);
    return r.open.segmentation;
  };
  const x = make("one"), y = make("two");
  // Spleen hidden in "one".
  assert(segs.restyle(x, { structures: [{ value: 2, visible: false }] }).ok);
  // deno-lint-ignore no-explicit-any
  const px = segmentationPart(open as any, x, true), nx = segmentationPart(open as any, x, false);
  assert(!("why" in px) && !("why" in nx));
  assertEquals([px.part.structures.map((s) => s.name), nx.part.structures.map((s) => s.name)], [["Liver"], ["Liver", "Spleen"]]);
  assertEquals(px.part.ijkToRAS, ijkToRAS);
  assertEquals(structuresForSurfaces([{ visible: false, opacity: 1 }, { visible: true, opacity: 0 }]).length, 2, "none shown: all");
  assertEquals(shownIn3D(segs).map((s) => [s.id, s.structures]), [[x, 1], [y, 2]]);
  // "two" off in 3D: not shown there.
  assert(segs.restyle(y, { structures: [], visible3D: false }).ok);
  assertEquals(shownIn3D(segs).map((s) => s.id), [x]);
  // A folded group's color, as the views show it, in the surfaces (version 1's colorOf; the 5d-1 critic, finding 5); the
  // .seg.nrrd keeps each structure's own.
  assert(segs.restyle(y, { structures: [], kept: { mergedGroups: [{ labels: [1, 2], color: [0, 0, 255] }] } }).ok);
  // deno-lint-ignore no-explicit-any
  const fy = segmentationPart(open as any, y, true), ny = segmentationPart(open as any, y, false);
  assert(!("why" in fy) && !("why" in ny));
  assertEquals([fy.part.structures.map((s) => s.color), ny.part.structures.map((s) => s.color)], [[[0, 0, 1], [0, 0, 1]], [[1, 0, 0], [0, 1, 0]]]);
  assertEquals(foldedColors([{ labels: [3], color: [1, 0, 0] }, { labels: [3], color: [0, 1, 0] }, { labels: [4], color: "red" }]), new Map([[3, [0, 1, 0]]]));
  segs.closeAll();
});
