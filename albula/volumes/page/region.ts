// "SELECT REGION": WINDOW AND LEVEL FROM A RECTANGLE DRAWN IN A SLICE VIEW (Albula version 2, step 4, part 2; Ron,
// 2026-11-17, 20:39, "a": Slicer's controls, "Select region" a panel button that arms the next drag in a slice view to
// draw a rectangle, then ends; the plain left-drag otherwise stays window and level, 13:17).
//
// AS SLICER (vtkMRMLWindowLevelWidget.cxx:600-645, read in its source): the values of the slice under the rectangle, and
// from them VTK's auto range (vtkImageHistogramStatistics.cxx:60-144, read in VTK's source in the local Slicer build):
// the 1st and 99th percentiles, widened by 10% of their span at each end, kept within the lowest and highest value there;
// then window = high - low, level = their middle. (Slicer's comment at :640 says "expanded by 1%"; VTK's code widens by
// 10%, its default expansion factor 0.1, and the code is what runs.) THE VALUES, AS SLICER GATHERS THEM (:596-631): the
// rectangle's four corners turned into the volume's voxel indices, the box around them, every voxel of the scan in that
// box (each once); on a grid aligned with the view that is the voxels under the rectangle in the slice shown, on a
// tilted grid the box takes in the neighboring slices too. (Until 2026-11-17 evening this read one value per view pixel;
// critic, part 2, finding 8.) Slicer's second mode, "Select region - centered" (the rectangle grown from the press
// outward, :524-529), is not built.

import type { Core } from "../../core/core.ts";
import type { ScanData } from "../../core/kinds.ts";
import type { DragPress, Views } from "../../core/views/views.ts";

/** VTK's auto range of values: the 1st and 99th percentiles widened by 10% of their span, within the lowest and highest. */
export function autoRange(values: ArrayLike<number>): [number, number] | undefined {
  const v = Float64Array.from(values).filter(Number.isFinite).sort();
  if (!v.length) return undefined;
  const at = (p: number) => v[Math.min(v.length - 1, Math.max(0, Math.floor(v.length * p)))];
  const lo = at(0.01), hi = at(0.99), grow = 0.1 * (hi - lo);
  return [Math.max(lo - grow, v[0]), Math.min(hi + grow, v[v.length - 1])];
}

/** The voxel box Slicer takes for a rectangle (corners in voxel indices, voxel centers at whole numbers; each bound
 *  floored, clamped to the scan), or undefined when it holds no voxel. */
export function boxUnder(corners: [number, number, number][], dims: [number, number, number]): [number, number, number, number, number, number] | undefined {
  const b: number[] = [];
  for (let a = 0; a < 3; a++) {
    const v = corners.map((c) => c[a]);
    const lo = Math.max(Math.floor(Math.min(...v)), 0), hi = Math.min(Math.floor(Math.max(...v)), dims[a] - 1);
    if (hi < lo) return undefined;
    b.push(lo, hi);
  }
  return b as [number, number, number, number, number, number];
}

/** The values under a rectangle of a slice view, from (x0, y0) to (x1, y1) in the view's pixels: every voxel in the box
 *  around its corners, as Slicer. */
export function valuesUnder(press: DragPress, scan: ScanData, x0: number, y0: number, x1: number, y1: number): ArrayLike<number> {
  const [nx, ny, nz] = scan.dims;
  // The texture places voxel i's center at (i + 0.5) / n: as an index with centers at whole numbers, t * n - 0.5.
  const ijk = (x: number, y: number): [number, number, number] => {
    const t = press.toTex(x / press.size.w, y / press.size.h);
    return [t[0] * nx - 0.5, t[1] * ny - 0.5, t[2] * nz - 0.5];
  };
  const box = boxUnder([ijk(x0, y0), ijk(x1, y0), ijk(x1, y1), ijk(x0, y1)], scan.dims);
  if (!box) return [];
  const [i0, i1, j0, j1, k0, k1] = box;
  const out = new Float64Array((i1 - i0 + 1) * (j1 - j0 + 1) * (k1 - k0 + 1));
  let n = 0;
  for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) {
    const row = (k * ny + j) * nx;
    for (let i = i0; i <= i1; i++) out[n++] = scan.voxels[row + i];
  }
  return out;
}

/** Arms "Select region": the next plain left-drag in a slice view draws a rectangle; at its release the shown scan's
 *  window and level are set from the values under it, one change through the core; Escape draws nothing. Either way the
 *  left-drag is given back to window and level. Gives back the function that disarms it. */
export function armRegion(core: Core, views: Views, o: { by: string; nameOf(scan: string): string; done(said: string): void }): () => void {
  let letGo = () => {};
  // Escape while armed and no rectangle begun ends it too (critic finding 4b); during a drag the views' own Escape cancels
  // the drag first and stops the key there.
  const onKey = (k: KeyboardEvent) => { if (k.key === "Escape") { off(); o.done("Select region ended: nothing drawn."); } };
  const off = () => { document.removeEventListener("keydown", onKey); letGo(); };
  document.addEventListener("keydown", onKey);
  letGo = views.takeLeftDrag({
    owner: `${o.by} (Select region)`,
    mode: true,
    begin: ({ image, press }) => {
      if (!press) return undefined;
      const box = document.createElement("div");
      box.style.cssText = "position:absolute;border:1px dashed var(--sl-accent);background:var(--sl-accent-wash);pointer-events:none;z-index:5";
      press.el.appendChild(box);
      let x = press.at.x, y = press.at.y;
      const draw = () => {
        box.style.left = `${Math.min(press.at.x, x)}px`;
        box.style.top = `${Math.min(press.at.y, y)}px`;
        box.style.width = `${Math.abs(x - press.at.x)}px`;
        box.style.height = `${Math.abs(y - press.at.y)}px`;
      };
      draw();
      const finish = () => { box.remove(); off(); };
      return {
        move: (dx, dy) => { x += dx; y -= dy; draw(); },
        end: () => {
          const scan = core.use<ScanData>(image.scan, "Select region");
          try {
            const values = scan ? valuesUnder(press, scan.data, press.at.x, press.at.y, x, y) : [];
            const r = autoRange(values);
            if (!r || r[1] <= r[0]) { o.done("Select region ended: the rectangle held no image, or one value only. Press Select region to draw another."); return; }
            const set = core.setAppearance(image.display, { window: r[1] - r[0], level: (r[0] + r[1]) / 2 }, o.by);
            const g = (v: number) => String(Number(v.toPrecision(6)));
            o.done(set.ok ? `${o.nameOf(image.scan)}: window ${g(r[1] - r[0])}, level ${g((r[0] + r[1]) / 2)}, from the ${values.length.toLocaleString("en-US")} voxels in the rectangle` : `Not set: ${set.reason}`);
          } finally {
            if (scan) core.release(scan.hold);
            finish();
            views.refresh();
          }
        },
        cancel: () => { o.done("Select region ended: nothing drawn."); finish(); },
      };
    },
  });
  return off;
}
