// A segmentation file read onto its scan's grid (step 6 piece 1): a real saved one, read only, from the real databases as the
// build gives them to the tests. Since piece 4b (2026-11-23) the file is read by the Format repository; here it is stood in
// for, and this module's part is tested: the file found in the record, handed over, the answer carried whole; the refusals.
// The reading itself is tested in io/server/read-dicom-seg.test.ts, on the same file.

import { assert, assertEquals } from "jsr:@std/assert";
import { isGrid, readSegmentation, segmentationStream } from "./segmentation.ts";

const TEST_DATABASES = Deno.env.get("ALBULA_TEST_DATABASES");
if (!TEST_DATABASES) throw new Error("ALBULA_TEST_DATABASES is not set: the databases folder the build gives the tests (build.ts --test sets it).");
// By its real path, as the module names its files (the suite names the databases through a link).
const DB = Deno.realPathSync(`${TEST_DATABASES}/SlicerAlbulaMain`);
// FastSurfer's brain parts of ds000113 sub-01 on its cropped T1 (the scene "MR ds000113-sub-01 · MR T1w 3D TFE 0.67 mm ·
// 2026-09-06 (cropped)", its node n10 on n6): the T1's grid as the scene keeps it.
const SEG = "2.25.626356207957164629638824286815024830347";
const T1 = "2.25.242078663563792927835791768164";
const GRID = {
  dims: [230, 321, 250] as [number, number, number],
  ijkToRAS: [-0.6932803392410218, 0.04502234980461785, -0.07984750997749754, 86.845076433292, 0.03229822590943327, 0.6558801531791552, 0.11540934251372852, -105.992403949788, 0.09065778553485582, 0.11062861233949212, -0.6517280945341579, 54.4773909276657, 0, 0, 0, 1],
};

// The Format repository's reading, stood in for: a map of the grid's size and three structures; the network name a file
// written by version 2 carries is passed to the page (its service's version 3, piece 4c-1).
const n = GRID.dims[0] * GRID.dims[1] * GRID.dims[2];
const asked: string[] = [];
const standIn = async (file: string, g: { dims: [number, number, number] }) => {
  asked.push(file);
  const layer = new Uint8Array(g.dims[0] * g.dims[1] * g.dims[2]);
  layer[5] = 1;
  return { ok: true as const, layers: [layer], notes: [], ms: 1, writtenBy: "SlicerAlbula", sopClassUID: "1.2.840.10008.5.1.4.1.1.66.7",
    structures: [{ value: 1, label: "White matter", codes: { type: { scheme: "SCT", value: "68523003" } }, color: [1, 1, 1], empty: false, networkName: "wm" }] };
};

Deno.test("a segmentation read onto its scan's grid: its file found in the record and handed to the Format repository; the answer's bytes carry it whole", async () => {
  const r = await readSegmentation(DB, SEG, GRID, standIn);
  assert(r.ok, JSON.stringify(r));
  assert(asked.length === 1 && asked[0].startsWith(DB) && asked[0].endsWith(".dcm"), asked[0]);
  assertEquals(r.layers.map((l) => l.length), [n]);
  assertEquals(r.structures, [{ value: 1, label: "White matter", codes: { type: { scheme: "SCT", value: "68523003" } }, color: [1, 1, 1], empty: false, networkName: "wm" }]);
  assertEquals([r.writtenBy, r.sopClassUID], ["SlicerAlbula", "1.2.840.10008.5.1.4.1.1.66.7"]);
  // The bytes: head length, head, the map.
  const bytes = new Uint8Array(await new Response(segmentationStream(r)).arrayBuffer());
  const len = new DataView(bytes.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len)));
  assertEquals([head.ok, head.layers, head.structures.length, head.structures[0].networkName], [true, 1, r.structures.length, "wm"]);
  assertEquals(bytes.length, 4 + len + n);
  assertEquals(bytes.subarray(4 + len), r.layers[0]);
  // The Format repository's refusal is passed on as it is.
  assertEquals(await readSegmentation(DB, SEG, GRID, async () => ({ ok: false, why: "Its file could not be read." })), { ok: false, why: "Its file could not be read." });
});

Deno.test("a segmentation that is not one, or not there, is said in plain words without asking the Format repository; a grid that is not one is refused", async () => {
  asked.length = 0;
  const notSeg = await readSegmentation(DB, T1, GRID, standIn);
  assertEquals(notSeg, { ok: false, why: "This series is not a segmentation." });
  const none = await readSegmentation(DB, "2.25.1", GRID, standIn);
  assert(!none.ok && /not in the database/.test(none.why));
  assertEquals(asked, []);
  for (const bad of [undefined, {}, { dims: [1, 2], ijkToRAS: GRID.ijkToRAS }, { dims: [1, 2, 0], ijkToRAS: GRID.ijkToRAS }, { dims: GRID.dims, ijkToRAS: [1, 2, 3] }, { dims: GRID.dims, ijkToRAS: [...GRID.ijkToRAS.slice(0, 15), NaN] }]) {
    assert(!isGrid(bad), JSON.stringify(bad));
  }
  assert(isGrid(GRID));
});
