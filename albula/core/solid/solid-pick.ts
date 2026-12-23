// WHAT THE POINTER IS ON IN A 3D VIEW WITH THE SOLID LOOK (Albula version 2, step 6 piece 3a, second part, 2026-11-22).
// Page code, the core's.
//
// VERSION 1, WITH THE SOLID LOOK ON, MARCHED THE WHOLE RAY (pickRas3d, render/moduleserver/live-views.ts at the branch v1:
// its surface route ran only over model files, which version 2 does not draw): the first structure drawn along the
// pointer's ray, asked of the labels (label-ray.ts), never of the picture's opacity -- the answer does not change with an
// opacity slider, and a see-through structure in front is the one named (Ron, version 1: "the probe should show me what is
// visible. Period"). Version 1's 3D probe did not pick the slices shown in 3D; version 2's does (step 4 part 5e), so here
// a slice nearer than the structure wins and the slice's point is read (critic 2026-11-22, piece 3a pick, findings 1 and
// 4: the first version of this took a surface route over the slices and gave a different name with a slice shown far
// away, and the structure behind a slice a voxel in front of it).
//
// The step is a quarter of the finest voxel of the grids drawn (version 1's near a surface; along the whole ray it took
// a voxel, here a quarter so a structure at a grid's face, or a thin one, is met where it is drawn). Version 1's fallbacks,
// the opacity pick of a volume and the objects of an extension, come with volume rendering and the extensions (step 10).

import type { Vec3 } from "../probe.ts";
import type { SolidLook } from "./solid-look.ts";

/** The structure under the pointer and the segmentations drawn solid (the probe names only those), or null: no
 *  structure on the ray, or a slice in 3D at `sliceMm` along it nearer than the first one. */
export async function pickSolid(solid: SolidLook, ray: { origin: Vec3; dir: Vec3 }, sliceMm?: number): Promise<{ ras: Vec3; drawn: string[] } | null> {
  const vox = solid.voxel();
  if (vox === undefined) return null;
  const hit = await solid.firstAlong(ray.origin, ray.dir, vox * 0.25);
  if (!hit || (sliceMm !== undefined && hit.tMm >= sliceMm)) return null;
  return { ras: hit.ras, drawn: solid.drawnSegmentations() };
}
