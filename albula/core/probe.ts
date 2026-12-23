// THE DATA PROBE, THE CORE'S (Albula version 2, step 4 part 3b; Ron, 2026-11-17, 22:18: "there are two parts: 2d and
// 3d. 2d could be done now"; 22:20: "It should be functioning according to the v2 archtecture, the user side should be as
// close to v1 as possible"). Page code. Nothing medical.
//
// WHAT IS UNDER THE POINTER IN A SLICE VIEW: the point in the patient's coordinates, and a row for each image drawn there
// with its value and its voxel in its own grid (a scan of another grid has another voxel at the same point: version 1's
// render/demos/probe-box.ts header). The views say where the pointer is and what the view draws (core/views/views.ts);
// the probe reads each image's value from the core's own copy of its voxels, the voxel nearest the point, as the slice
// shows it with Interpolate off. Other modules add their rows through the probe (`addRows`), as they add actions on a scan
// (core/scan-actions.ts): segmentations, fiber tracts, when they come. A module that does not run adds nothing; one whose
// rows fail is skipped, never the probe (version 1's render/demos/probe-extras.ts).
//
// Slicer's Data Probe does the same at the same place (Modules/Scripted/DataProbe: the view's position, then each layer's
// voxel and value, then a line from each displayable manager); version 1 converged on it, and this keeps version 1's face
// (core/frame/probe-box.ts). The 3D view's probe comes when the 3D view draws (step 4 part 5 or after).

import type { Core } from "./core.ts";
import type { ScanData } from "./kinds.ts";

export type Vec3 = [number, number, number];

/** An image drawn in the view the pointer is over. */
export interface ProbeImage {
  /** The scan's entry in the core. */
  scan: string;
  /** Its name for people. */
  name: string;
  /** Which of the view's layers, as Slicer labels them: B (background), F (foreground: the overlay), L (labels). */
  layer: "B" | "F" | "L";
}

/** A row for an image: its value at the point, in its own grid. */
export interface ProbeImageRow {
  kind: "image";
  scan: string;
  source: string;
  layer: "B" | "F" | "L";
  /** The voxel nearest the point, in the image's own grid. */
  ijk: Vec3;
  /** The stored value there, in the image's own units. */
  value: number;
}

/** A row a module adds (a segment found there, a tract passing). */
export interface ProbeModuleRow {
  /** A swatch, 0..1 red, green, blue. */
  color?: Vec3;
  text: string;
  /** Where it comes from, the line under it. */
  source: string;
  /** The voxel the row was read at, in its own grid (a segmentation's structure: version 1 showed it). */
  ijk?: Vec3;
  /** A line saying what is not there ("no structure here"), shown as version 1 showed it: dimmed, its source in brackets
   *  on the same line. */
  none?: boolean;
}

/** What is under the pointer. */
export interface ProbeReading {
  /** The view's name (Red, Yellow, Green). */
  cell: string;
  /** The point, in the patient's right, anterior, superior (mm). */
  ras: Vec3;
  /** One row per image drawn there, outside none. */
  images: ProbeImageRow[];
  /** The rows the modules added. */
  rows: ProbeModuleRow[];
}

/** What a module is asked at each point: the point, the view and what the view draws there (so a module can answer for
 *  what is shown, never reaching around for it: critic 2026-11-17, qa/2026-11-17-data-probe.md finding 8); it answers
 *  with its rows. */
export type ProbeRows = (at: {
  cell: string;
  ras: Vec3;
  images: readonly ProbeImage[];
  /** On a solid structure in a 3D view: the entries drawn there (the segmentations the solid look drew; step 6 piece 3a),
   *  and a module names only those. Not given on a slice. */
  drawn?: readonly string[];
}) => ProbeModuleRow[];

/** The image's voxel nearest a point (row-major 4 x 4 ijkToRAS), or nothing when the point is outside its grid. */
export function voxelAt(ijkToRAS: ArrayLike<number>, dims: readonly number[], ras: Vec3): Vec3 | undefined {
  // The matrix is an affine one (its last row 0 0 0 1): ijk = A^-1 (ras - t), A its upper 3 x 3, t its last column. Its
  // own few lines here, so the probe reaches none of Steve's files (names.test.ts: only the slice view uses his math).
  const m = ijkToRAS;
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!det) return undefined;
  const x = ras[0] - m[3], y = ras[1] - m[7], z = ras[2] - m[11];
  const p = [
    ((e * i - f * h) * x - (b * i - c * h) * y + (b * f - c * e) * z) / det,
    (-(d * i - f * g) * x + (a * i - c * g) * y - (a * f - c * d) * z) / det,
    ((d * h - e * g) * x - (a * h - b * g) * y + (a * e - b * d) * z) / det,
  ];
  // A voxel's center is a whole index; the nearest is taken, as Slicer's Data Probe does (DataProbe.py:240-258), and as the
  // slice is drawn with Interpolate off. (At an exact half, JavaScript rounds up where Slicer's Python rounds to even.)
  const ijk = p.map((x) => Math.round(x)) as Vec3;
  for (let a = 0; a < 3; a++) if (!(ijk[a] >= 0 && ijk[a] < dims[a])) return undefined;
  return ijk;
}

/** The core's data probe, made once by the page (page/main.ts). */
export class Probe {
  #core: Core;
  #providers = new Map<ProbeRows, string>();
  #watchers = new Set<(r: ProbeReading | null) => void>();
  #now: ProbeReading | null = null;
  #key = "";
  /** The modules whose rows failed, each said once in the console with its fault (the owner given to addRows). */
  #failed = new Set<string>();

  constructor(core: Core) {
    this.#core = core;
  }

  /** `owner` adds rows at every point; gives back the function that takes them away. */
  addRows(owner: string, rows: ProbeRows): () => void {
    this.#providers.set(rows, owner);
    return () => { this.#providers.delete(rows); };
  }

  /** Told every reading, and nothing (null) when the pointer is over no slice; told the current one at once. Gives back
   *  the function that stops it. */
  watch(fn: (r: ProbeReading | null) => void): () => void {
    this.#watchers.add(fn);
    fn(this.#now);
    return () => { this.#watchers.delete(fn); };
  }

  /** The reading now. */
  reading(): ProbeReading | null {
    return this.#now;
  }

  /** The pointer is at `ras` in view `cell`, which draws `images` (the views call it, at every move and after every
   *  drawing under a still pointer); null: over no slice view. A point where no image has a voxel and no module has a row
   *  reads as nothing too, as version 1's ("point at a slice": render/moduleserver/live-views.ts:722, :805). */
  point(at: { cell: string; ras: Vec3; images: ProbeImage[]; drawn?: readonly string[] } | null): ProbeReading | null {
    if (!at) return this.#tell(null);
    const images: ProbeImageRow[] = [];
    for (const im of at.images) {
      // A hold of the probe's own for the read, let go at once: the views hold what they draw.
      const h = this.#core.use<ScanData>(im.scan, "data probe");
      if (!h) continue;
      try {
        const d = h.data;
        const ijk = voxelAt(d.ijkToRAS, d.dims, at.ras);
        if (!ijk) continue;
        const value = d.voxels[(ijk[2] * d.dims[1] + ijk[1]) * d.dims[0] + ijk[0]];
        images.push({ kind: "image", scan: im.scan, source: im.name, layer: im.layer, ijk, value });
      } finally {
        this.#core.release(h.hold);
      }
    }
    const rows: ProbeModuleRow[] = [];
    for (const [p, owner] of this.#providers) {
      // A module's fault is not the probe's: its rows are left out, and said once.
      try { rows.push(...p({ cell: at.cell, ras: at.ras, images: at.images, ...(at.drawn ? { drawn: at.drawn } : {}) })); } catch (e) {
        if (!this.#failed.has(owner)) { this.#failed.add(owner); console.warn(`The data probe left out the rows of ${owner}: ${(e as Error).message}`); }
      }
    }
    if (!images.length && !rows.length) return this.#tell(null);
    return this.#tell({ cell: at.cell, ras: at.ras, images, rows });
  }

  #tell(r: ProbeReading | null): ProbeReading | null {
    // Told only when what it says changed: a pointer moving within one voxel says the same thing.
    const key = r ? `${r.cell}|${r.ras.map((x) => x.toFixed(1)).join(",")}|${r.images.map((i) => `${i.scan}:${i.source}:${i.ijk.join(",")}:${i.value}`).join("|")}|${r.rows.map((x) => x.text + x.source + (x.ijk?.join(",") ?? "")).join("|")}` : "";
    this.#now = r;
    if (key === this.#key) return r;
    this.#key = key;
    for (const fn of this.#watchers) fn(r);
    return r;
  }
}
