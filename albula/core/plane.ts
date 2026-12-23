// A SLICE VIEW'S PLANE, ANY PLANE (Albula version 2, step 4 part 6; Ron, 2026-11-18, evening: "the reason I raised it now
// is to make sure the 2D viewers are not hardwired to orthogonal views along the main axes"; his answer "in the core").
// Page and core code, nothing medical.
//
// SLICER'S FORM (read in its source, ~/Documents/slicer_arm/Slicer): a slice node holds its plane as SliceToRAS, whose
// first three columns are the screen's right, the screen's up and the direction through the screen, in the patient
// (vtkMRMLSliceNode.h:28-33, :76). Axial, Sagittal and Coronal are named matrices; any other plane is named "Reformat"
// (vtkMRMLSliceNode.cxx GetOrientation, :384-395; matched to 0.001, vtkAddonMathUtilities.h MatrixAreEqual). The three
// directions are kept, not two, because a plane may be left- or right-handed (Slicer's axial is left-handed, its
// sagittal and coronal right-handed: GetAxialSliceToRASMatrix and the others, :523-600; RotateToAxes keeps the
// handedness, :1862-1946).
//
// VERSION 2'S STARTING PLANES ARE STEVE'S (core/slice-renderer.ts BASES, :297-300, "matching Slicer's default
// Axial/Coronal/Sagittal sliceToRAS presets"): the same right and up as Slicer's; for sagittal his direction through the
// screen points to the patient's right where Slicer's points to the left (:551-565 above), so the sagittal slice number
// version 2 shows is the patient's right in mm. Kept so; a plane is named by its right and up, which fix it but for
// that sign.

export type Vec3 = [number, number, number];

/** A plane's three directions in the patient (right, anterior, superior; each of length 1, at right angles). */
export interface Plane { right: Vec3; up: Vec3; normal: Vec3 }

/** The named starting planes (Steve's BASES, Slicer's presets but for the sagittal normal's sign; see above). */
export const PRESETS = {
  axial: { right: [-1, 0, 0], up: [0, 1, 0], normal: [0, 0, 1] },
  coronal: { right: [-1, 0, 0], up: [0, 0, 1], normal: [0, 1, 0] },
  sagittal: { right: [0, -1, 0], up: [0, 0, 1], normal: [1, 0, 0] },
} as const satisfies Record<string, Plane>;

export type PresetName = keyof typeof PRESETS;

/** A fresh copy of a named starting plane. */
export function preset(name: PresetName): Plane {
  const p = PRESETS[name];
  return { right: [...p.right] as Vec3, up: [...p.up] as Vec3, normal: [...p.normal] as Vec3 };
}

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: readonly number[], b: readonly number[]): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const near = (a: readonly number[], b: readonly number[], tol: number) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;

/** THE PLANE'S NAME, SLICER'S WAY (Ron: "if no name is available do it as in slcier"): the starting plane it is (its
 *  right and up within 0.001, Slicer's tolerance), else "reformat". */
export function planeName(p: Plane): PresetName | "reformat" {
  for (const n of Object.keys(PRESETS) as PresetName[]) if (near(p.right, PRESETS[n].right, 1e-3) && near(p.up, PRESETS[n].up, 1e-3)) return n;
  return "reformat";
}

/** Is it a plane: each direction of length 1 and at right angles to the others, to `tol`? */
export function isPlane(p: Plane, tol = 1e-6): boolean {
  const ok = (v: readonly number[]) => v.length === 3 && v.every(Number.isFinite) && Math.abs(Math.hypot(v[0], v[1], v[2]) - 1) <= tol;
  return ok(p.right) && ok(p.up) && ok(p.normal) && Math.abs(dot(p.right, p.up)) <= tol && Math.abs(dot(p.right, p.normal)) <= tol && Math.abs(dot(p.up, p.normal)) <= tol;
}

/** The core's fields for a plane (kinds.ts VIEW_PLACE). */
export function planeFields(p: Plane): { rightR: number; rightA: number; rightS: number; upR: number; upA: number; upS: number; normalR: number; normalA: number; normalS: number } {
  return { rightR: p.right[0], rightA: p.right[1], rightS: p.right[2], upR: p.up[0], upA: p.up[1], upS: p.up[2], normalR: p.normal[0], normalA: p.normal[1], normalS: p.normal[2] };
}

/** The plane in the core's fields, if all nine are there. */
export function planeOf(d: Readonly<Record<string, unknown>> | undefined): Plane | undefined {
  if (!d) return undefined;
  const k = ["rightR", "rightA", "rightS", "upR", "upA", "upS", "normalR", "normalA", "normalS"];
  if (!k.every((x) => typeof d[x] === "number" && Number.isFinite(d[x]))) return undefined;
  const v = k.map((x) => d[x] as number);
  return { right: [v[0], v[1], v[2]], up: [v[3], v[4], v[5]], normal: [v[6], v[7], v[8]] };
}

/** The same plane (to 1e-9)? */
export function samePlane(a: Plane, b: Plane): boolean {
  return near(a.right, b.right, 1e-9) && near(a.up, b.up, 1e-9) && near(a.normal, b.normal, 1e-9);
}

/** A vector turned by `angle` radians about the unit `axis` (Rodrigues). */
export function rotateVec(v: readonly number[], axis: readonly number[], angle: number): Vec3 {
  const c = Math.cos(angle), s = Math.sin(angle), k = dot(axis, v), x = cross(axis, v);
  return [v[0] * c + x[0] * s + axis[0] * k * (1 - c), v[1] * c + x[1] * s + axis[1] * k * (1 - c), v[2] * c + x[2] * s + axis[2] * k * (1 - c)];
}

/** A point turned by `angle` radians about the line through `center` along the unit `axis`. */
export function rotatePoint(p: readonly number[], center: readonly number[], axis: readonly number[], angle: number): Vec3 {
  const r = rotateVec([p[0] - center[0], p[1] - center[1], p[2] - center[2]], axis, angle);
  return [r[0] + center[0], r[1] + center[1], r[2] + center[2]];
}

/** A plane turned by `angle` radians about the unit `axis`, made exactly a plane again (lengths 1, right angles), so a long
 *  drag's rounding does not build up; its handedness kept. */
export function rotatePlane(p: Plane, axis: readonly number[], angle: number): Plane {
  return orthonormal({ right: rotateVec(p.right, axis, angle), up: rotateVec(p.up, axis, angle), normal: rotateVec(p.normal, axis, angle) });
}

/** Lengths 1 and right angles again, the right kept, the up made square to it, the normal along right x up with the
 *  plane's own handedness. */
export function orthonormal(p: Plane): Plane {
  const unit = (v: readonly number[]): Vec3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const right = unit(p.right);
  const k = dot(p.up, right);
  const up = unit([p.up[0] - k * right[0], p.up[1] - k * right[1], p.up[2] - k * right[2]]);
  const n = cross(right, up);
  const handed = dot(n, p.normal) >= 0 ? 1 : -1;
  return { right, up, normal: [n[0] * handed, n[1] * handed, n[2] * handed] };
}

/** Is the plane right-handed (right x up along the normal), as Slicer's determinant test (vtkMRMLSliceIntersectionWidget.cxx
 *  :1100, rotationDirection)? */
export function rightHanded(p: Plane): boolean {
  return dot(cross(p.right, p.up), p.normal) >= 0;
}

/** SLICER'S ROTATE TO VOLUME PLANE (vtkMRMLSliceNode.cxx RotateToVolumePlane and RotateToAxes, :1817-1946): of the scan's
 *  own axes (each column of its ijkToRAS, either way), the pair for the screen's right and up whose sum of angles to the
 *  plane's right, up and direction through the screen (that one either way) is least; the direction through the screen
 *  then from them, with the plane's handedness kept. `ijkToRAS`: row-major 4 x 4. A scan of a single slice keeps its
 *  slice's axis through the screen (Slicer's forceSlicePlaneToSingleSlice): `singleSliceAxis` 0, 1 or 2, none for a
 *  scan of many. */
export function rotateToVolumeAxes(p: Plane, ijkToRAS: ArrayLike<number>, singleSliceAxis?: number): Plane {
  const col = (j: number, sign: number): Vec3 => [ijkToRAS[j] * sign, ijkToRAS[4 + j] * sign, ijkToRAS[8 + j] * sign];
  const angle = (a: readonly number[], b: readonly number[]) => {
    const la = Math.hypot(a[0], a[1], a[2]), lb = Math.hypot(b[0], b[1], b[2]);
    return la > 0 && lb > 0 ? Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (la * lb)))) : Math.PI;
  };
  let best = -1, right: Vec3 = p.right, up: Vec3 = p.up;
  for (let ix = 0; ix < 6; ix++) {
    const ax = ix >> 1;
    if (singleSliceAxis !== undefined && ax === singleSliceAxis) continue;
    for (let iy = 0; iy < 6; iy++) {
      const ay = iy >> 1;
      if (ay === ax || (singleSliceAxis !== undefined && ay === singleSliceAxis)) continue;
      const x = col(ax, ix & 1 ? -1 : 1), y = col(ay, iy & 1 ? -1 : 1), z = cross(x, y);
      let az = angle(z, p.normal);
      if (az > Math.PI / 2) az = Math.PI - az; // the direction through the screen either way
      const d = angle(x, p.right) + angle(y, p.up) + az;
      if (d < best || best < 0) { best = d; right = x; up = y; }
    }
  }
  const unit = (v: Vec3): Vec3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  right = unit(right); up = unit(up);
  const n = rightHanded(p) ? cross(right, up) : cross(up, right);
  return orthonormal({ right, up, normal: unit(n) });
}

/** WHICH WAY A ONE-PICTURE SCAN LOOKS (a projection picture such as a scout): along A-P a frontal (coronal) picture, along
 *  R-L a lateral, along S-I an axial one; from its grid: the direction of its axis of one slice (k when several are;
 *  `ijkToRAS` row-major 4 x 4). Plain geometry, moved here from core/views/scout-bars.ts on 2026-12-12 (CORE-DESIGN-PLAN.md,
 *  seventh draft, piece C2), so the core's reader of working copies uses no code of the views. */
export function facing(dims: readonly number[], ijkToRAS: readonly number[]): "frontal" | "lateral" | "axial" {
  const a = dims[2] === 1 ? 2 : dims[1] === 1 ? 1 : dims[0] === 1 ? 0 : 2;
  const n = [Math.abs(ijkToRAS[a]), Math.abs(ijkToRAS[4 + a]), Math.abs(ijkToRAS[8 + a])];
  return n[1] >= n[0] && n[1] >= n[2] ? "frontal" : n[0] >= n[2] ? "lateral" : "axial";
}
