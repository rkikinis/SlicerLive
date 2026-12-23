// PICTURES OF A SCAN THROUGH OTHER TRANSFER FUNCTIONS, FOR A MODULE TO OFFER AS CHOICES (Albula version 2, 2026-12-16; Ron,
// on version 1's Review presets…: "If you don't do it now, it might be dropped ... Once we have a concept we can do the time
// consuming parts at import"). Page code, the core's, and nothing medical: the 3D views say here how they make small
// pictures of a scan drawn see-through through each of a list of curves, at the 3D view's camera now, and a module asks for
// them (today the Volume Rendering module's Review presets…). Nothing is written: each curve is drawn for the picture only,
// and the scan's own curve is drawn again after. Version 1's __renderVrPresetThumbnails (render/moduleserver/live-views.ts
// at the branch v1). The same pattern as transfer-start.ts.
//
// One writer: the views (core/views/views.ts), while they are open. Kept per core (a WeakMap: gone with the core).

import type { Core } from "../core.ts";

/** A curve to draw, in the stored form of core/kinds.ts DisplayData (colors: value, red, green, blue for each point;
 *  opacities: value, opacity; light: ambient, diffuse, specular, shininess). */
export interface PreviewCurve { colors: number[]; opacities: number[]; light: number[] }

/** Makes the pictures: one square canvas of `size` pixels per curve, or none where it could not (the scan not drawn in 3D,
 *  no 3D view shown). */
export type TransferPreviewer = (scan: string, curves: readonly PreviewCurve[], size: number) => Promise<(HTMLCanvasElement | null)[]>;

const byCore = new WeakMap<Core, TransferPreviewer>();

/** The views give (or, with none, take away) how they make the pictures. */
export function setTransferPreviewer(core: Core, f: TransferPreviewer | undefined): void {
  if (f) byCore.set(core, f); else byCore.delete(core);
}

/** The pictures of scan `scan` through each curve; all none when no views make them. */
export function transferPreviews(core: Core, scan: string, curves: readonly PreviewCurve[], size: number): Promise<(HTMLCanvasElement | null)[]> {
  const f = byCore.get(core);
  return f ? f(scan, curves, size) : Promise.resolve(curves.map(() => null));
}
