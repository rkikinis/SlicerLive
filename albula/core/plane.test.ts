// A SLICE VIEW'S PLANE, ANY PLANE (core/plane.ts; step 4 part 6), tested: Slicer's names, the checks, turning a plane, and
// Slicer's Rotate to volume plane.

import { assert, assertEquals } from "./testing.testing.ts";
import { facing, isPlane, planeName, preset, rightHanded, rotatePlane, rotatePoint, rotateToVolumeAxes, samePlane } from "./plane.ts";

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const close = (a: readonly number[], b: readonly number[], tol = 1e-9) => a.every((x, i) => Math.abs(x - b[i]) <= tol);

Deno.test("plane: the three starting planes are planes and named so; a plane turned is a Reformat until it is a starting plane again (Slicer's names, 0.001)", () => {
  for (const n of ["axial", "coronal", "sagittal"] as const) {
    assert(isPlane(preset(n)), n);
    assertEquals(planeName(preset(n)), n);
  }
  // Slicer's axial is left-handed, its coronal right-handed (vtkMRMLSliceNode.cxx :523-600); Steve's sagittal points
  // its normal to the patient's right, left-handed (plane.ts).
  assertEquals(rightHanded(preset("axial")), false);
  assertEquals(rightHanded(preset("coronal")), true);
  const t = rotatePlane(preset("axial"), [0, 1, 0], 0.2);
  assert(isPlane(t));
  assertEquals(planeName(t), "reformat");
  assertEquals(planeName(rotatePlane(preset("axial"), [0, 1, 0], 0.0005)), "axial", "within Slicer's 0.001");
  // A full turn comes back, handedness kept.
  let p = preset("sagittal");
  for (let i = 0; i < 360; i++) p = rotatePlane(p, [0.6, 0, 0.8], Math.PI / 180);
  assert(close(p.right, preset("sagittal").right, 1e-9) && close(p.up, preset("sagittal").up, 1e-9) && close(p.normal, preset("sagittal").normal, 1e-9), JSON.stringify(p));
  assertEquals(rightHanded(p), rightHanded(preset("sagittal")));
});

Deno.test("plane: isPlane refuses a direction not of length 1, two not at right angles, and a number that is not one", () => {
  assert(!isPlane({ right: [-2, 0, 0], up: [0, 1, 0], normal: [0, 0, 1] }));
  assert(!isPlane({ right: [-1, 0, 0], up: [0.6, 0.8, 0], normal: [0, 0, 1] }));
  assert(!isPlane({ right: [Number.NaN, 0, 0], up: [0, 1, 0], normal: [0, 0, 1] }));
});

Deno.test("plane: a point turned about a line through a center stays on the circle about it, the center still", () => {
  const c = [10, 20, 30], q = rotatePoint([11, 20, 30], c, [0, 0, 1], Math.PI / 2);
  assert(close(q, [10, 21, 30]), JSON.stringify(q));
  assert(close(rotatePoint(c, c, [0, 0, 1], 1), c));
});

Deno.test("plane: Rotate to volume plane turns a plane to the scan's own slices nearest it, its handedness kept (Slicer's RotateToAxes)", () => {
  // A scan whose rows lean 20 degrees about the superior axis (an oblique acquisition), 0.5 mm voxels.
  const a = 20 * Math.PI / 180, s = 0.5;
  const ijkToRAS = [-Math.cos(a) * s, Math.sin(a) * s, 0, 0, Math.sin(a) * s, Math.cos(a) * s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
  const r = rotateToVolumeAxes(preset("axial"), ijkToRAS);
  assert(isPlane(r));
  assert(close(r.right, [-Math.cos(a), Math.sin(a), 0], 1e-9), JSON.stringify(r.right));
  assert(close(r.up, [Math.sin(a), Math.cos(a), 0], 1e-9), JSON.stringify(r.up));
  assertEquals(rightHanded(r), rightHanded(preset("axial")));
  assert(close(r.normal, [0, 0, 1], 1e-9), "the axial normal stays superior");
  // A scan lined up with the patient: the starting plane comes back.
  const straight = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  assert(samePlane(rotateToVolumeAxes(rotatePlane(preset("coronal"), [0, 0, 1], 0.3), straight), preset("coronal")));
});

Deno.test("plane: two parallel slices turned together about a center between them stay as far apart (Slicer turns each whole plane; critic 2026-11-18, part 6, finding 1)", () => {
  // Two over Two: Red at S 0 and Slice4 at S 20, both axial; turned 1 degree from the Green view about its normal (anterior),
  // about a center at S 10 between them, as views.ts turnFrom does: each plane's own point turned with it.
  const axis = [0, 1, 0], center = [0, 0, 10], angle = Math.PI / 180;
  const slice = (look: number[]) => { const p = rotatePlane(preset("axial"), axis, angle); return dot(p.normal, rotatePoint(look, center, axis, angle)); };
  const a = slice([0, 0, 0]), b = slice([0, 0, 20]);
  assert(Math.abs(b - a - 20) < 1e-9, `${a} and ${b}`);
});

Deno.test("plane: which way a one-picture scan looks, from its grid: frontal along A-P, lateral along R-L, axial along S-I (facing, moved here from the scout's bars, piece C2)", () => {
  // The direction of its axis of one slice decides (k when it is the one of size 1; `ijkToRAS` row-major).
  assertEquals(facing([512, 512, 1], [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1]), "frontal"); // k along A
  assertEquals(facing([512, 512, 1], [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]), "lateral"); // k along R
  assertEquals(facing([512, 512, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), "axial"); // k along S
  assertEquals(facing([512, 1, 512], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), "frontal"); // j the axis of one slice, along A
});
