// A SLICE VIEW'S PLACE CARRIED TO ANOTHER SCAN (critic 2026-11-13, finding 5; "Tests missing for: the views ... the place
// kept"). The views (core/views/views.ts) carry the orientation and the slice position in mm from the view they replace,
// and where the view looks in its plane is the core's place of the view (kinds.ts VIEW_PLACE, step 4 part 4: its center
// and field of view in mm, as version 1 kept them, Ron, 2026-11-14, "yes"); that glue needs a page and is left to the
// WebKit test. Tested here: the slice view's part, which the glue relies on -- the position in mm goes over as it was, the
// same place shows the same point at the view's middle and the same mm across its height on two scans of different
// extent, and a position outside the new scan is brought to its edge (the range is the outer faces of the end voxels,
// Steve's volumeAABBFromIjkToRAS, so the end slice is what shows there). Two real scans of different extent: CON04's T1
// and the small MR, in "Brain tumor test cases" (read only). Needs the graphics card (Deno's WebGPU).

import { initDevice } from "../steve/render/device.ts";
import { Core } from "./core.ts";
import { standardRegistry } from "./kinds.ts";
import { SliceView } from "./slice-view.ts";
import { planeName, preset, rotatePlane } from "./plane.ts";
import { assert, assertEquals, copyOf, SMALL } from "./testing.testing.ts";

const gpu = await initDevice();
const T1 = { database: "Brain tumor test cases", series: "2.25.133289030894218843999280441456670977474" };

async function viewOf(core: Core, database: string, series: string, user: string): Promise<SliceView> {
  const r = await core.loadScan(await copyOf(database, series), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  const v = await SliceView.open(core, gpu, r.scan.id, r.display.id, user);
  if (!v) throw new Error("the view did not open");
  return v;
}

/** What views.ts does when another scan replaces one in a cell (showIn, keepPlace); the place is the cell's, in the core. */
function carry(from: SliceView, to: SliceView) {
  to.setPlaneTo(from.planeNow(), Number.NaN);
  to.setOffsetMm(from.offsetMm());
}

const W = 300, H = 200;
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

Deno.test("place: another scan in a view keeps the orientation, the slice position and where it looks, in mm", async () => {
  const core = new Core(standardRegistry());
  const t1 = await viewOf(core, T1.database, T1.series, "view Red");
  const small = await viewOf(core, SMALL.database, SMALL.series, "view Red, next");
  for (const orient of ["axial", "coronal", "sagittal"] as const) {
    t1.setPlane(orient, 0.5);
    // A position inside both scans (both cover the middle of the head), moved off the middle by whole steps.
    const both = { min: Math.max(t1.offsetRange().min, small.offsetRange().min), max: Math.min(t1.offsetRange().max, small.offsetRange().max) };
    assert(both.max > both.min, `${orient}: the two scans do not overlap`);
    t1.setOffsetMm(both.min + 0.37 * (both.max - both.min));
    carry(t1, small);
    assertEquals(small.orientation(), orient);
    assert(Math.abs(small.offsetMm() - t1.offsetMm()) < 1e-6, `${orient}: ${small.offsetMm()} mm after, ${t1.offsetMm()} mm before`);
    // The same place (zoomed, off the middle) on both: the same point at the view's middle in the plane, the same mm across.
    const place = { fitted: 0, centerR: 7.5, centerA: -12.25, centerS: 20, fieldOfView: 96 };
    const seen = [];
    for (const v of [t1, small]) {
      v.applyPlace(place, W / H);
      await v.renderToRGBA(W, H);
      const { uDir, vDir } = v.plane();
      const mid = v.viewToRas(0.5, 0.5), top = v.viewToRas(0.5, 0), bottom = v.viewToRas(0.5, 1), left = v.viewToRas(0, 0.5), right = v.viewToRas(1, 0.5);
      seen.push({ u: dot(mid, uDir), v: dot(mid, vDir), high: Math.hypot(top[0] - bottom[0], top[1] - bottom[1], top[2] - bottom[2]), wide: Math.hypot(right[0] - left[0], right[1] - left[1], right[2] - left[2]) });
      const c = [place.centerR, place.centerA, place.centerS];
      assert(Math.abs(dot(mid, uDir) - dot(c, uDir)) < 1e-3 && Math.abs(dot(mid, vDir) - dot(c, vDir)) < 1e-3, `${orient}: the middle is not the place's center`);
      // Where the view says it looks is the place given.
      const back = v.place(W / H);
      assert(Math.abs(back.fieldOfView - 96) < 1e-6, `${orient}: the field of view read back ${back.fieldOfView}`);
    }
    for (const k of ["u", "v", "high", "wide"] as const) assert(Math.abs(seen[0][k] - seen[1][k]) < 1e-3, `${orient}: ${k} ${seen[0][k]} and ${seen[1][k]}`);
    assert(Math.abs(seen[0].high - 96) < 1e-3 && Math.abs(seen[0].wide - 96 * W / H) < 1e-3, `${orient}: ${seen[0].high} by ${seen[0].wide} mm`);
    // Fitted, each scan fits its own extent.
    for (const v of [t1, small]) v.applyPlace({ ...place, fitted: 1 }, W / H);
    assert(Math.abs(t1.place(W / H).fieldOfView - small.place(W / H).fieldOfView) > 1, `${orient}: the two scans fit the same`);
  }
  t1.close();
  small.close();
});

Deno.test("place: a position outside the new scan goes to its edge (the outer face of its end slice); a load starts in the middle", async () => {
  const core = new Core(standardRegistry());
  const t1 = await viewOf(core, T1.database, T1.series, "view Red");
  const small = await viewOf(core, SMALL.database, SMALL.series, "view Red, next");
  for (const orient of ["axial", "coronal", "sagittal"] as const) {
    small.setPlane(orient, 0.5);
    const r = small.offsetRange();
    small.setOffsetMm(r.max + 50);
    assertEquals(small.offsetMm(), r.max, `${orient}: past the top`);
    small.setOffsetMm(r.min - 50);
    assertEquals(small.offsetMm(), r.min, `${orient}: past the bottom`);
  }
  // A view just opened (a load: showEverywhere carries nothing) is at the middle of the scan in every orientation, as
  // Slicer puts a volume just loaded (slicerDefaultOffset01; within half a step of the middle).
  const fresh = await viewOf(core, T1.database, T1.series, "view Yellow");
  for (const orient of ["axial", "coronal", "sagittal"] as const) {
    fresh.setPlaneTo(preset(orient));
    const r = fresh.offsetRange();
    assert(Math.abs(fresh.offsetMm() - (r.min + r.max) / 2) <= r.step, `${orient}: ${fresh.offsetMm()} mm, the middle is ${(r.min + r.max) / 2}`);
  }
  for (const v of [t1, small, fresh]) v.close();
});

Deno.test("place: a tilted plane is drawn and reported as it is: its middle on the plane at the slice position, its edges along its right and up, the scan drawn there, a Reformat by name (step 4 part 6)", async () => {
  const core = new Core(standardRegistry());
  const v = await viewOf(core, T1.database, T1.series, "view Red");
  // The axial plane turned 25 degrees about the anterior direction, then 10 about the right.
  const tilted = rotatePlane(rotatePlane(preset("axial"), [0, 1, 0], 25 * Math.PI / 180), [1, 0, 0], 10 * Math.PI / 180);
  v.setPlaneTo(tilted);
  assertEquals(v.orientation(), "reformat");
  assertEquals(planeName(v.planeNow()), "reformat");
  const r = v.offsetRange();
  v.setOffsetMm(r.min + 0.55 * (r.max - r.min));
  v.applyPlace(undefined, W / H);
  const px = await v.renderToRGBA(W, H);
  // The scan is drawn: many pixels lit in the middle third.
  let lit = 0;
  for (let y = Math.floor(H / 3); y < Math.floor(2 * H / 3); y++) for (let x = Math.floor(W / 3); x < Math.floor(2 * W / 3); x++) if (px[(y * W + x) * 4] > 20) lit++;
  assert(lit > (W * H / 9) * 0.3, `only ${lit} pixels lit in the middle`);
  const n = v.normal(), mid = v.viewToRas(0.5, 0.5);
  assert(Math.abs(dot(mid, n) - v.offsetMm()) < 1e-3, `the middle is ${dot(mid, n) - v.offsetMm()} mm off the slice`);
  const left = v.viewToRas(0, 0.5), right = v.viewToRas(1, 0.5), top = v.viewToRas(0.5, 0), bottom = v.viewToRas(0.5, 1);
  const across = [right[0] - left[0], right[1] - left[1], right[2] - left[2]], down = [bottom[0] - top[0], bottom[1] - top[1], bottom[2] - top[2]];
  const la = Math.hypot(across[0], across[1], across[2]), ld = Math.hypot(down[0], down[1], down[2]);
  assert(Math.abs(dot(across, tilted.right) / la - 1) < 1e-6, "left to right runs along the plane's right");
  assert(Math.abs(dot(down, tilted.up) / ld + 1) < 1e-6, "top to bottom runs against the plane's up");
  // Back to a starting plane by name: Axial again.
  v.setPlaneTo(preset("axial"));
  assertEquals(v.orientation(), "axial");
  v.close();
});
