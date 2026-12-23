// Albula version 2 core: THE ORIENTATION MARKER OF A 3D VIEW (step 6 piece 3b-2c, 2026-11-25): version 1's, its drawing as
// it was (render/moduleserver/live-views.ts at the branch v1, :334-377; Ron then: "anatomical orientation on off in the
// lower left corner of the image (again, slicer)"; "The orientation marker has a visibility problem."; "I hate saturated
// colors and I hate poor contrast."). Three short arrows from one point, toward the patient's right (R), front (A) and
// head (S), as the camera sees them, on a faint disc so they read over anything. Slicer's 3D view has the same choice
// (vtkMRMLAbstractViewNode's OrientationMarkerType: none, cube, human, axes); this is its "axes".
//
// What differs from version 1: the directions come from the camera's own right and up (version 1 took two points through
// its perspective projection; at the point looked at the two agree), so the marker needs no projection and is the same
// under any lens; and it is drawn on a small canvas of its own in the view's corner, not on an overlay over the whole
// view (version 2's 3D view has none). Page code; nothing medical beyond the three letters.

type Vec3 = readonly [number, number, number];
export interface MarkerCamera { posR: number; posA: number; posS: number; focR: number; focA: number; focS: number; upR: number; upA: number; upS: number }

/** The marker's three axes, in version 1's order, with the CSS variable of each one's color and its fallback. */
export const MARKER_AXES: readonly { letter: "R" | "A" | "S"; axis: Vec3; color: string; fallback: string }[] = [
  { letter: "R", axis: [1, 0, 0], color: "--sl-axis-r", fallback: "#b3453f" },
  { letter: "A", axis: [0, 1, 0], color: "--sl-axis-a", fallback: "#2f7d46" },
  { letter: "S", axis: [0, 0, 1], color: "--sl-axis-s", fallback: "#3a5fa8" },
];

/** The marker's box in the view's lower left corner, in CSS pixels: version 1's glyph of 34 px with 14 px of room, on
 *  every side of its middle. */
export const MARKER_BOX = 2 * (34 + 14);

/** WHERE EACH AXIS POINTS ON THE SCREEN for a camera: x to the right, y down, of length 1; (0, 0) for an axis that points
 *  straight at the camera or away from it (it has no direction on the screen and is not drawn). */
export function markerDirections(cam: MarkerCamera): { letter: "R" | "A" | "S"; dx: number; dy: number }[] {
  const f = [cam.focR - cam.posR, cam.focA - cam.posA, cam.focS - cam.posS];
  const fl = Math.hypot(f[0], f[1], f[2]) || 1;
  const n = [f[0] / fl, f[1] / fl, f[2] / fl];
  const up = [cam.upR, cam.upA, cam.upS];
  // The screen's right: the direction looked in, crossed with up; the screen's up: square to both.
  const r = [n[1] * up[2] - n[2] * up[1], n[2] * up[0] - n[0] * up[2], n[0] * up[1] - n[1] * up[0]];
  const rl = Math.hypot(r[0], r[1], r[2]) || 1;
  const right = [r[0] / rl, r[1] / rl, r[2] / rl];
  const u = [right[1] * n[2] - right[2] * n[1], right[2] * n[0] - right[0] * n[2], right[0] * n[1] - right[1] * n[0]];
  return MARKER_AXES.map(({ letter, axis }) => {
    const x = axis[0] * right[0] + axis[1] * right[1] + axis[2] * right[2];
    const y = -(axis[0] * u[0] + axis[1] * u[1] + axis[2] * u[2]);
    const l = Math.hypot(x, y);
    return l < 1e-6 ? { letter, dx: 0, dy: 0 } : { letter, dx: x / l, dy: y / l };
  });
}

/** Draws the marker on its own canvas (MARKER_BOX CSS pixels square, `dpr` canvas pixels each): version 1's drawing.
 *  `colors`: each letter's color, the letters' halo (the view's ink, mostly opaque) and the disc behind. */
export function drawOrientationMarker(g: CanvasRenderingContext2D, dpr: number, dirs: readonly { letter: string; dx: number; dy: number }[],
  colors: { axis: Record<string, string>; halo: string; disc: string }): void {
  const box = MARKER_BOX * dpr, size = 34 * dpr, cx = box / 2, cy = box / 2;
  g.clearRect(0, 0, box, box);
  g.save();
  // A faint disc behind the glyph, so it does not depend on whatever is drawn under it.
  g.fillStyle = colors.disc;
  g.beginPath(); g.arc(cx, cy, size * 1.18, 0, Math.PI * 2); g.fill();
  g.lineWidth = 2.5 * dpr; g.font = `bold ${11 * dpr}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
  for (const d of dirs) {
    if (d.dx === 0 && d.dy === 0) continue;
    const col = colors.axis[d.letter];
    g.strokeStyle = col; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + d.dx * size * 0.72, cy + d.dy * size * 0.72); g.stroke();
    // The letter carries a light halo, which lets a dark glyph sit on a dark disc and on a pale gradient alike.
    const lx = cx + d.dx * size * 0.95, ly = cy + d.dy * size * 0.95;
    g.lineWidth = 3 * dpr; g.strokeStyle = colors.halo;
    g.strokeText(d.letter, lx, ly);
    g.fillStyle = col; g.fillText(d.letter, lx, ly);
    g.lineWidth = 2.5 * dpr;
  }
  g.restore();
}
