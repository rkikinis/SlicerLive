// PAN AND ZOOM IN A SLICE VIEW, SLICER'S ARITHMETIC (Albula version 2, step 4 part 4; Ron, 2026-11-18, "go"). Page code,
// nothing drawn here: where a view looks after a pan or a zoom, in mm, from where it looked before. The view's place is the
// core's (kinds.ts VIEW_PLACE: its in-plane center and its field of view across its height); the views
// (core/views/views.ts) take the mouse and call these.
//
// Read in Slicer's source (Libs/MRML/DisplayableManager/vtkMRMLSliceIntersectionWidget.cxx):
// - A PAN (Shift with a left-drag, or a middle-drag, :213-221) moves the view's center against the pointer by the pointer's
//   way in mm (ProcessTranslateSlice, :1383-1401): the anatomy under the pointer follows it.
// - A ZOOM WITH THE RIGHT BUTTON (:200-201) scales the field of view by (height + way up since the press) / height, about
//   the view's center (ProcessZoomSlice, :1405-1426): dragging down zooms in, dragging up zooms out.
// - CTRL WITH THE WHEEL (:205-206; on a Mac Qt gives ⌘ as Ctrl) scales the field of view by 0.8 forward and 1.2 back, the
//   point under the pointer kept where it is (ScaleZoom, :1429-1465). Slicer fires whole steps, VTK adding the turns up to
//   120 units a step (QVTKInteractorAdapter.cxx:343-357). HERE, OUR OWN: each wheel event zooms by its share of a step,
//   Slicer's whole step at a turn of 100 pixels, never more at once, so a trackpad's many small turns zoom smoothly
//   (version 1 zoomed continuously too, by its own factor). What a mouse's notch sends in the app's WebKit, and whether a
//   trackpad's pinch arrives there as Ctrl with the wheel (Chromium sends it so), was not observed (critic 2026-11-18,
//   finding 6; on the tracking list).
// - THE LIMITS are Steve's renderer's (steve/render/slice-renderer.ts:663, zoom 0.2 to 50 times the fitted view); Slicer has
//   none but a field of view above 0.

export type Vec3 = [number, number, number];

/** A view's in-plane place: the point at its middle (right, anterior, superior, mm) and its field of view across its height
 *  (mm). */
export interface Place { centerR: number; centerA: number; centerS: number; fieldOfView: number }

/** The view's plane: its rightward and upward directions on the screen, in the patient (unit vectors). */
export interface Plane { uDir: Vec3; vDir: Vec3 }

/** The field of view a view may have: from 1/50 to 5 times the fitted one (Steve's renderer's 0.2 to 50 times zoom),
 *  widened to take in `now`, the field of view the view has (a place kept from a scan of another size: a drag that adds
 *  nothing changes nothing; critic 2026-11-18, finding 8). */
export function limits(fittedFov: number, now = fittedFov): { min: number; max: number } {
  return { min: Math.min(fittedFov / 50, now), max: Math.max(fittedFov * 5, now) };
}

const clamp = (x: number, l: { min: number; max: number }) => Math.max(l.min, Math.min(l.max, x));

/** A pan: the pointer moved `dx` right and `dyUp` up, in the view's pixels; the view `h` pixels high. */
export function panBy(p: Place, dx: number, dyUp: number, h: number, b: Plane): Place {
  const mm = p.fieldOfView / h;
  const du = -dx * mm, dv = -dyUp * mm;
  return {
    centerR: p.centerR + b.uDir[0] * du + b.vDir[0] * dv,
    centerA: p.centerA + b.uDir[1] * du + b.vDir[1] * dv,
    centerS: p.centerS + b.uDir[2] * du + b.vDir[2] * dv,
    fieldOfView: p.fieldOfView,
  };
}

/** A zoom with the right button: the pointer `dyUp` pixels up from the press (down is negative), the view `h` pixels high;
 *  `start` where the view looked at the press, `last` where the drag has taken it so far. Once the way down reaches the
 *  view's height Slicer sets nothing, so the view stays where the drag had taken it (critic 2026-11-18,
 *  qa/2026-11-18-step-4-part-4.md finding 2: it jumped back to the start). */
export function zoomDrag(start: Place, last: Place, dyUp: number, h: number, l: { min: number; max: number }): Place {
  const percent = (h + dyUp) / h;
  if (!(percent > 0)) return last;
  return { ...start, fieldOfView: clamp(start.fieldOfView * percent, l) };
}

/** A zoom by `factor` (below 1 zooms in) with the point under the pointer kept: the pointer at `u`, `v` of the view (0 to 1
 *  from its top left), the view `w` by `h` pixels. */
export function zoomAt(p: Place, factor: number, u: number, v: number, w: number, h: number, b: Plane, l: { min: number; max: number }): Place {
  const fov = clamp(p.fieldOfView * factor, l);
  const f = fov / p.fieldOfView;
  // The pointer's distance from the view's middle, in mm along the view's right and up.
  const du = (u - 0.5) * p.fieldOfView * (w / h), dv = (0.5 - v) * p.fieldOfView;
  const k = 1 - f;
  return {
    centerR: p.centerR + (b.uDir[0] * du + b.vDir[0] * dv) * k,
    centerA: p.centerA + (b.uDir[1] * du + b.vDir[1] * dv) * k,
    centerS: p.centerS + (b.uDir[2] * du + b.vDir[2] * dv) * k,
    fieldOfView: fov,
  };
}

/** The factor one wheel event zooms by: forward (deltaY below 0) zooms in. `deltaMode` and the view's height `h` turn
 *  lines and pages into pixels. */
export function wheelFactor(deltaY: number, deltaMode: number, h: number): number {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? h : 1);
  // Slicer's two steps are not each other's inverse (0.8 in, 1.2 out); each side reaches its own at 100 pixels.
  return px < 0 ? Math.max(0.8, Math.exp(px * Math.log(1.25) / 100)) : Math.min(1.2, Math.exp(px * Math.log(1.2) / 100));
}
