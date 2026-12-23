// THE ORIENTATION MARKER'S DIRECTIONS (core/views/orientation-marker.ts; step 6 piece 3b-2c), without a window: where the
// patient's right, front and head point on the screen for a camera.

import { assert, assertEquals } from "../testing.testing.ts";
import { markerDirections } from "./orientation-marker.ts";

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const of = (cam: Parameters<typeof markerDirections>[0]) => Object.fromEntries(markerDirections(cam).map((d) => [d.letter, [d.dx, d.dy]]));

Deno.test("orientation marker: facing the patient from the front, right is on the screen's left, the head is up, front has no direction; from the left side front is on the left; from above right is on the right, from below on the left", () => {
  // Slicer's starting camera: in front of the patient (anterior), looking back, the head up.
  const front = of({ posR: 0, posA: 500, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 });
  assert(near(front.R[0], -1) && near(front.R[1], 0), JSON.stringify(front));
  assert(near(front.S[0], 0) && near(front.S[1], -1), JSON.stringify(front));
  assertEquals(front.A, [0, 0]);
  // From the patient's left side: the front is on the screen's left, the head still up, right has no direction.
  const left = of({ posR: -500, posA: 0, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 });
  assert(near(left.A[0], -1) && near(left.A[1], 0), JSON.stringify(left));
  assert(near(left.S[1], -1), JSON.stringify(left));
  assertEquals(left.R, [0, 0]);
  // From above (the head), the front up on the screen: right is on the screen's right (an axial slice is shown from the
  // feet, where right is on the left: the other way round); the head has no direction.
  const above = of({ posR: 0, posA: 0, posS: 500, focR: 0, focA: 0, focS: 0, upR: 0, upA: 1, upS: 0 });
  assert(near(above.A[1], -1) && near(above.R[0], 1), JSON.stringify(above));
  assertEquals(above.S, [0, 0]);
  // From below (the feet), as an axial slice is shown: right is on the screen's left.
  const below = of({ posR: 0, posA: 0, posS: -500, focR: 0, focA: 0, focS: 0, upR: 0, upA: 1, upS: 0 });
  assert(near(below.A[1], -1) && near(below.R[0], -1), JSON.stringify(below));
});

Deno.test("orientation marker: an oblique camera gives three directions of length 1; where the camera stands does not matter, only where it looks", () => {
  const cam = { posR: 300, posA: 400, posS: 200, focR: 10, focA: 20, focS: -40, upR: 0, upA: 0, upS: 1 };
  const d = markerDirections(cam);
  for (const x of d) assert(near(Math.hypot(x.dx, x.dy), 1), JSON.stringify(x));
  // The same direction of view from twice as far, and moved sideways: the same marker.
  const far = markerDirections({ ...cam, posR: 10 + 2 * 290, posA: 20 + 2 * 380, posS: -40 + 2 * 240 });
  for (let i = 0; i < 3; i++) assert(near(d[i].dx, far[i].dx) && near(d[i].dy, far[i].dy), `${d[i].letter}`);
  // The head points up on the screen while up is the head.
  assert(d[2].dy < 0 && near(d[2].dx, 0), JSON.stringify(d[2]));
});
