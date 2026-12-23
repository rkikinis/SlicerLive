// PAN AND ZOOM, SLICER'S ARITHMETIC (core/views/view-place.ts; step 4 part 4): each against what Slicer's own code does,
// read in vtkMRMLSliceIntersectionWidget.cxx (ProcessTranslateSlice :1383-1401, ProcessZoomSlice :1405-1426, ScaleZoom
// :1429-1465), on an axial plane (right is the patient's left, up is anterior: Steve's radiological axial) and on a tilted
// one.

import { assert, assertEquals } from "../testing.testing.ts";
import { limits, panBy, type Place, type Plane, wheelFactor, zoomAt, zoomDrag } from "./view-place.ts";

const AXIAL: Plane = { uDir: [-1, 0, 0], vDir: [0, 1, 0] };
const s = Math.SQRT1_2;
const TILTED: Plane = { uDir: [s, s, 0], vDir: [0, 0, 1] };
const AT: Place = { centerR: 10, centerA: -20, centerS: 30, fieldOfView: 200 };
const L = limits(200);
const near = (a: number, b: number, what: string) => assert(Math.abs(a - b) < 1e-9, `${what}: ${a}, not ${b}`);

Deno.test("view place: a pan moves the center against the pointer by its way in mm, the anatomy following the pointer", () => {
  // 400 pixels high, 200 mm: half a mm a pixel. Right 10 and up 4 pixels.
  const p = panBy(AT, 10, 4, 400, AXIAL);
  near(p.centerR, 10 + 5, "R"); // right on the screen is the patient's left (-R): the center goes 5 mm to the patient's right
  near(p.centerA, -20 - 2, "A");
  near(p.centerS, 30, "S");
  assertEquals(p.fieldOfView, 200);
  const t = panBy(AT, 10, 0, 400, TILTED);
  near(Math.hypot(t.centerR - AT.centerR, t.centerA - AT.centerA), 5, "the tilted plane's way");
  near(t.centerS, 30, "S on the tilted plane");
});

Deno.test("view place: a right-drag scales the field of view by (height + way up) / height about the view's middle; down zooms in", () => {
  const down = zoomDrag(AT, AT, -100, 400, L);
  near(down.fieldOfView, 150, "100 pixels down in 400");
  assertEquals([down.centerR, down.centerA, down.centerS], [10, -20, 30]);
  near(zoomDrag(AT, AT, 200, 400, L).fieldOfView, 300, "200 pixels up");
  assertEquals(zoomDrag(AT, AT, -399.9, 400, L).fieldOfView, L.min);
  assertEquals(zoomDrag(AT, AT, 10000, 400, L).fieldOfView, L.max);
  // Once the way down reaches the height Slicer sets nothing: the view stays where the drag had taken it, not back at the
  // start (critic 2026-11-18, qa/2026-11-18-step-4-part-4.md finding 2).
  const deep = zoomDrag(AT, AT, -399.9, 400, L);
  assertEquals(zoomDrag(AT, deep, -400, 400, L), deep);
  assertEquals(zoomDrag(AT, deep, -500, 400, L), deep);
  // A sideways drag zooms by nothing, exactly.
  assertEquals(zoomDrag(AT, AT, 0, 400, L), AT);
});

Deno.test("view place: the limits take in the field of view the view has, so a place kept from a bigger scan does not jump", () => {
  const l = limits(50, 400);
  assertEquals([l.min, l.max], [1, 400]);
  assertEquals(zoomDrag({ ...AT, fieldOfView: 400 }, { ...AT, fieldOfView: 400 }, 0, 400, l).fieldOfView, 400);
  assertEquals([limits(200).min, limits(200).max], [4, 1000]);
});

Deno.test("view place: a pan worked out from the press is exactly where it began when the hand is back", () => {
  for (const h of [345, 395, 512]) for (const fov of [262.7, 217.019511896631, 173.6]) {
    const p = { ...AT, fieldOfView: fov };
    assertEquals(panBy(p, 0, 0, h, TILTED), p);
    assertEquals(panBy(p, 0, 0, h, AXIAL), p);
  }
});

Deno.test("view place: Ctrl with the wheel keeps the point under the pointer where it is, Slicer's 0.8 and 1.2 a step", () => {
  assertEquals(wheelFactor(-100, 0, 400), 0.8);
  assertEquals(wheelFactor(-1000, 0, 400), 0.8);
  near(wheelFactor(100, 0, 400), 1.2, "back");
  assert(wheelFactor(-5, 0, 400) > 0.98 && wheelFactor(-5, 0, 400) < 1, "a trackpad's small turn zooms in a little");
  assertEquals(wheelFactor(-1, 1, 400), wheelFactor(-16, 0, 400));
  for (const plane of [AXIAL, TILTED]) {
    const w = 600, h = 400, u = 0.8, v = 0.25;
    // The point under the pointer before, in the patient.
    const under = (p: Place) => {
      const du = (u - 0.5) * p.fieldOfView * (w / h), dv = (0.5 - v) * p.fieldOfView;
      return [0, 1, 2].map((i) => [p.centerR, p.centerA, p.centerS][i] + plane.uDir[i] * du + plane.vDir[i] * dv);
    };
    const z = zoomAt(AT, 0.8, u, v, w, h, plane, L);
    near(z.fieldOfView, 160, "the field of view");
    const a = under(AT), b = under(z);
    for (let i = 0; i < 3; i++) near(b[i], a[i], `the point under the pointer, axis ${i}`);
    // At the limit the factor is what the limit allows, and the point still stays.
    const tight = { ...AT, fieldOfView: L.min * 1.1 };
    const t = zoomAt(tight, 0.5, u, v, w, h, plane, L);
    assertEquals(t.fieldOfView, L.min);
    const c = under(tight), d = under(t);
    for (let i = 0; i < 3; i++) near(d[i], c[i], `at the limit, axis ${i}`);
  }
});
