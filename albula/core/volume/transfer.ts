// A SCAN'S TRANSFER FUNCTION AS IT IS DRAWN (Albula version 2, 2026-12-16; Ron: "Please port the volume rendering module
// from v1, so I could play with transfer functions"; VOLUME-RENDERING-PORT.md). Page code, the core's, and nothing medical:
// which colors and how see-through each value of a scan is drawn in 3D, read from the scan's display (core/kinds.ts
// DisplayData transferColors, transferOpacities, transferLight), else from what the module that knows the scan gives it to
// start with (transfer-start.ts), else version 1's ramp from the scan's own window and level.
//
// VERSION 1'S, carried here:
//   - the ramp, render/window-level-preset.ts windowLevelPreset at the branch v1 (Ron: "w/L settings are a good start
//     point"; "an heuristic is better as MRI signal intensities are not standardized"): gray from black at the window's low
//     end to white at its high end; see-through below a quarter of the window, a little opaque at its middle, mostly at its
//     top. Its constants unchanged;
//   - the light it was drawn with when it came on, the Standard of render/light-presets.ts (render/demos/tf-editor.ts
//     showOnLoad: "the app's own specular over the preset's ambient/diffuse"; Ron, 2026-09-23: "too dark, too shiny");
//   - the span its colors are looked up over: the scan's own lowest to highest value, unless the module gives another
//     (render/livescene.ts climOf at the branch v1);
//   - the opacity's unit, render/livescene.ts presetUnit at the branch v1: VTK's 1 mm, which Slicer's presets are written
//     for, held between a quarter of a voxel and four voxels of the scan's own grid (Ron, 2026-10-20: "did you forget about
//     scales?");
//   - the 256 colors looked up, Steve's lutFromTransferFunctions (steve/render/scene-volume.ts), which version 1 used.

import type { Core } from "../core.ts";
import type { DisplayData, ScanData } from "../kinds.ts";
import { startingTransferOf } from "./transfer-start.ts";
import { lutFromTransferFunctions } from "../../steve/render/scene-volume.ts";
import { spacingFromIjkToRAS } from "../../steve/render/mat4.ts";

/** Where the ramp starts inside the window, as a share of it: below, see-through (version 1's RAMP_START). */
export const RAMP_START = 0.25;
/** The ramp's opacity at the window's middle (version 1's RAMP_MID). */
export const RAMP_MID = 0.15;
/** The ramp's opacity at the window's top (version 1's RAMP_PEAK). */
export const RAMP_PEAK = 0.85;
/** The light a transfer function is drawn with when none is given: ambient, diffuse, specular, shininess (version 1's
 *  Standard, render/light-presets.ts: "a faint highlight: enough to read curvature without shine"). */
export const STANDARD_LIGHT: readonly [number, number, number, number] = [0.35, 0.70, 0.05, 10];

/** A transfer function as it is drawn: the stored lists, the span the colors are looked up over, the module's number for
 *  the curve it began from (0: none), and whether the scan's display holds it (`kept`) or it is the starting one. */
export interface Transfer {
  colors: number[];
  opacities: number[];
  light: [number, number, number, number];
  span: [number, number];
  preset: number;
  kept: boolean;
}

/** Version 1's ramp from a window and level (windowLevelPreset): colors and opacities in the stored form. */
export function windowRamp(window: number, level: number): { colors: number[]; opacities: number[] } {
  const w = Math.max(1e-6, window);
  const lo = level - w / 2, hi = level + w / 2;
  return {
    colors: [lo, 0, 0, 0, hi, 1, 1, 1],
    opacities: [lo, 0, lo + w * RAMP_START, 0, level, RAMP_MID, hi, RAMP_PEAK],
  };
}

const ranges = new WeakMap<ArrayLike<number>, [number, number]>();
/** A scan's lowest and highest value: the reader's, else counted once and kept with the voxels. */
export function valuesOf(d: ScanData): [number, number] {
  if (d.range && d.range[1] >= d.range[0]) return [d.range[0], d.range[1]];
  const had = ranges.get(d.voxels);
  if (had) return had;
  let lo = Infinity, hi = -Infinity;
  const v = d.voxels;
  for (let i = 0; i < v.length; i++) { const x = v[i]; if (x < lo) lo = x; if (x > hi) hi = x; }
  const r: [number, number] = lo <= hi ? [lo, hi] : [0, 1];
  ranges.set(d.voxels, r);
  return r;
}

const list = (v: readonly number[] | undefined): number[] | undefined => v && v.length ? [...v] : undefined;

/** How scan `scan` is drawn see-through: its display's lists where it has them, the rest from its starting curve. */
export function transferOf(core: Core, scan: string, scanData: ScanData, display: DisplayData): Transfer {
  const given = startingTransferOf(core, scan);
  const ramp = windowRamp(display.window, display.level);
  const colors = list(display.transferColors) ?? list(given?.colors) ?? ramp.colors;
  const opacities = list(display.transferOpacities) ?? list(given?.opacities) ?? ramp.opacities;
  const l = list(display.transferLight) ?? list(given?.light) ?? [...STANDARD_LIGHT];
  let span = given?.span && given.span[1] > given.span[0] ? given.span : valuesOf(scanData);
  if (!(span[1] > span[0])) span = [span[0], span[0] + 1];
  const kept = !!(list(display.transferColors) || list(display.transferOpacities) || list(display.transferLight));
  // The number of the curve it began from: the display's for a curve it holds; for the starting curve, the starting one's
  // (a display read from a saved scene holds 0 with no curve: the CT's Soft Tissue was named "From its window and level";
  // compliance check 2026-12-16, finding 2).
  const preset = kept ? display.transferPreset ?? 0 : given?.preset ?? 0;
  return { colors, opacities, light: [l[0], l[1], l[2], l[3]], span: [span[0], span[1]], preset, kept };
}

/** The 256 colors and opacities a transfer function looks its values up in, over its span (Steve's, as version 1). */
export function lutOf(t: Pick<Transfer, "colors" | "opacities" | "span">): Uint8Array {
  const rows = (v: readonly number[], per: number) => Array.from({ length: v.length / per }, (_, i) => v.slice(i * per, i * per + per));
  return lutFromTransferFunctions(rows(t.colors, 4), rows(t.opacities, 2), t.span);
}

/** The length over which an opacity counts in full, in mm: version 1's 1 mm held between a quarter of a voxel and four
 *  voxels of the scan's finest step (presetUnit with scene-scale.ts tuned). */
export function opacityUnit(ijkToRAS: ArrayLike<number>): number {
  const voxel = Math.min(...spacingFromIjkToRAS(ijkToRAS));
  if (!(voxel > 0)) return 1;
  return Math.min(Math.max(1, 0.25 * voxel), 4 * voxel);
}
