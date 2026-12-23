// THE 3D VIEW'S CAMERA BUTTONS (core/views/three-d.ts; Ron, 2026-11-24: "just transfer from frozen"): version 1's look
// from the six sides (the point looked at and the distance kept), its Fit (the direction kept, the distance fitted to
// what is drawn); and the turn meter copied from version 1 (turn-meter.ts). No graphics card needed. (Slicer's Center
// went with its button on 2026-11-24: Fit centers and fits.)

import { assert, assertEquals } from "../testing.testing.ts";
import { fitKeepingDirection, LOOK_FROM, lookFromSide, type Side } from "./three-d.ts";
import { MIN_PICTURES, TurnMeter } from "./turn-meter.ts";

const cam = { posR: 10, posA: 320, posS: -40, focR: 10, focA: 20, focS: -40, upR: 0, upA: 0, upS: 1 };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const dist = (c: typeof cam) => Math.hypot(c.posR - c.focR, c.posA - c.focA, c.posS - c.focS);
const square = (c: typeof cam) => near((c.posR - c.focR) * c.upR + (c.posA - c.focA) * c.upA + (c.posS - c.focS) * c.upS, 0, 1e-6);

Deno.test("look from a side: the point looked at and the distance are kept, the camera sits on that side, its up square to its direction", () => {
  for (const k of Object.keys(LOOK_FROM) as Side[]) {
    const c = lookFromSide(cam, k);
    assertEquals([c.focR, c.focA, c.focS], [10, 20, -40], k);
    assert(near(dist(c), 300), `${k}: ${dist(c)}`);
    const d = LOOK_FROM[k].dir;
    assertEquals([c.posR - c.focR, c.posA - c.focA, c.posS - c.focS].map((x) => Math.round(x)), d.map((x) => x * 300), k);
    assert(square(c), k);
  }
  // No distance (bad saved data): Slicer's default, 500 mm.
  assert(near(dist(lookFromSide({ ...cam, posA: 20 }, "R")), 500));
});

Deno.test("Fit: the direction is kept, the point looked at is the middle of what is drawn, the distance fits its sphere in the 30 degree view (the narrower angle of a tall view); nothing drawn, nothing done; a camera with no usable up gets one", () => {
  const box = [{ lo: [0, 0, 0] as [number, number, number], hi: [200, 100, 400] as [number, number, number] }];
  const c = fitKeepingDirection(lookFromSide(cam, "L"), box)!;
  assertEquals([c.focR, c.focA, c.focS], [100, 50, 200]);
  const r = Math.hypot(200, 100, 400) / 2;
  assert(near(dist(c), r / Math.sin(15 * Math.PI / 180), 1e-6), String(dist(c)));
  assert(c.posR < c.focR && near(c.posA, c.focA) && near(c.posS, c.focS), "still from the left");
  const tall = fitKeepingDirection(cam, box, 0.5)!;
  assert(dist(tall) > dist(c) * 1.9, "a tall view stands back for its narrower angle");
  assertEquals(fitKeepingDirection(cam, []), undefined);
  // Looking along superior with an up along it too: a square up is found (the critic of 2026-11-24, finding 14).
  const bad = { posR: 0, posA: 0, posS: 900, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 };
  const f = fitKeepingDirection(bad, box)!;
  assert(square(f) && near(Math.hypot(f.upR, f.upA, f.upS), 1), JSON.stringify(f));
});

Deno.test("the turn meter: nothing for a turn too short; new pictures a second from the first change to the last picture; how long a movement waited", () => {
  const m = new TurnMeter();
  for (let i = 0; i < MIN_PICTURES - 1; i++) m.picture(1000 + i * 100, 1050 + i * 100);
  assertEquals(m.reading(), null);
  for (let i = MIN_PICTURES - 1; i < 10; i++) m.picture(1000 + i * 100, 1050 + i * 100);
  const r = m.reading()!;
  assertEquals(r.pictures, 10);
  assert(near(r.seconds, 0.95) && near(r.perSecond, 10 / 0.95), JSON.stringify(r));
  assertEquals([r.followMs, r.longestGapMs], [50, 100]);
  // Five pictures in a tenth of a second: too short a turn to say.
  const s = new TurnMeter();
  for (let i = 0; i < 5; i++) s.picture(i * 20, i * 20 + 10);
  assertEquals(s.reading(), null);
});
