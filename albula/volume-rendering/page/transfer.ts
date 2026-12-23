// THE VOLUME RENDERING MODULE'S EDITS OF A TRANSFER FUNCTION, as plain functions on the stored form (core/kinds.ts
// DisplayData: colors value, red, green, blue for each point; opacities value, opacity; light ambient, diffuse, specular,
// shininess). Albula version 2, 2026-12-16; VOLUME-RENDERING-PORT.md. Carried from version 1's panel
// (render/demos/tf-editor.ts at the branch v1), each edit as it did it:
//   - a preset written with its own light (applyPreset: "Lighting travels WITH the preset, as it does in Slicer");
//   - Shift, the whole curve along the values, colors and opacities together (shiftTf; Slicer's Volume Rendering "Shift");
//   - Colors, the color scale alone (shiftColours; Ron: "being able to slide the entire color scale left right without
//     changing the control points");
//   - Opacity, the whole opacity curve pushed up or down from where it was (setOpacityGain; Ron: "global change of
//     opacity: pushing the transfer function up or down"): multiplied, a point at 0 stays at 0, held at 1;
//   - a point added where the person clicks, moved and stopped one value short of its neighbors (Ron: "If I move the
//     control point beyond the one to its left, that one gets dragged. It should block me instead."), removed, never
//     fewer than two ("a transfer function needs at least two points").
// AND WHICH SCAN IS A CT (window-level-preset.ts looksLikeHounsfield; render/livescene.ts climOf at v1): its modality when
// recorded, else values reaching below -200; a CT's colors are looked up over -1000 to 1600 (version 1's CT_WINDOW: "the
// axis must not move with the data"), any other scan's over its own values.

import { type CtVrPreset, DEFAULT_PRESET, presetOf } from "./presets.ts";

/** The stored form of a transfer function (the display's lists and the preset it began from). */
export interface Curve { colors: number[]; opacities: number[]; light: number[]; preset: number }

/** The span a CT's colors are looked up over (version 1's CT_WINDOW, the colorize page's own). */
export const CT_SPAN: readonly [number, number] = [-1000, 1600];

/** Does this scan's scale look like Hounsfield units? Its modality when recorded (CT or not), else whether its values reach
 *  well below 0 (air at about -1000). Version 1's looksLikeHounsfield, "a first cut, and the place to start when the
 *  heuristics are revisited". */
export function looksLikeHounsfield(range: readonly [number, number] | undefined, modality?: string): boolean {
  if (modality) return modality.toUpperCase() === "CT";
  if (!range) return false;
  return range[0] < -200;
}

/** A preset in the stored form, with its own light. */
export function presetCurve(p: CtVrPreset): Curve {
  return { colors: p.colorTF.flat(), opacities: p.opacityTF.flat(), light: [...p.light], preset: p.id };
}

/** What a scan starts with in 3D (version 1's showOnLoad and startingPreset): a CT, Albula's Soft Tissue (its light is
 *  Standard), its colors over the CT span; any other scan nothing of the module's: the core's ramp from its own window and
 *  level, over its own values. */
export function startingFor(hounsfield: boolean): { colors?: number[]; opacities?: number[]; light?: number[]; preset?: number; span?: [number, number] } | undefined {
  if (!hounsfield) return undefined;
  return { ...presetCurve(presetOf(DEFAULT_PRESET)!), span: [CT_SPAN[0], CT_SPAN[1]] };
}

/** How far Shift and Colors reach either way: version 1's 500 on a CT; on any other scan a fifth of the span its colors
 *  are looked up over (a CT's 2,600 gives 520, so the two agree). */
export function shiftReach(span: readonly [number, number], hounsfield: boolean): number {
  if (hounsfield) return 500;
  const w = span[1] - span[0];
  return w > 0 ? Number((w / 5).toPrecision(2)) : 1;
}

/** Every point `per` numbers apart moved by `by` along the values. */
const moved = (v: readonly number[], per: number, by: number) => v.map((x, i) => i % per === 0 ? x + by : x);

/** Shift: colors and opacities together. */
export function shifted(c: Curve, by: number): Curve {
  return { ...c, colors: moved(c.colors, 4, by), opacities: moved(c.opacities, 2, by) };
}

/** Colors: the color points alone. */
export function colorsShifted(c: Curve, by: number): Curve {
  return { ...c, colors: moved(c.colors, 4, by) };
}

/** Opacity: every opacity multiplied by `gain` and held from 0 to 1, from the curve as it was (`base`). */
export function gained(base: Curve, gain: number): Curve {
  return { ...base, opacities: base.opacities.map((x, i) => i % 2 ? Math.max(0, Math.min(1, x * gain)) : x) };
}

/** The opacity points as pairs. */
export const pointsOf = (opacities: readonly number[]): [number, number][] =>
  Array.from({ length: opacities.length / 2 }, (_, i) => [opacities[2 * i], opacities[2 * i + 1]]);

/** A point added at `value` with `opacity` (0 to 1), in the order of the values. */
export function withPoint(opacities: readonly number[], value: number, opacity: number): number[] {
  const p = pointsOf(opacities);
  p.push([value, Math.max(0, Math.min(1, opacity))]);
  p.sort((a, b) => a[0] - b[0]);
  return p.flat();
}

/** Point `i` moved to `value` and `opacity`: stopped one value short of each neighbor's (`step`, 1 on a CT's scale), and
 *  within `ends` for the first and last, so the order of the points never changes under a drag. */
export function withPointMoved(opacities: readonly number[], i: number, value: number, opacity: number, ends: readonly [number, number], step = 1): number[] {
  const p = pointsOf(opacities);
  if (!p[i]) return [...opacities];
  const lo = i > 0 ? p[i - 1][0] + step : ends[0];
  const hi = i < p.length - 1 ? p[i + 1][0] - step : ends[1];
  p[i] = [Math.max(lo, Math.min(hi, value)), Math.max(0, Math.min(1, opacity))];
  return p.flat();
}

/** Point `i` taken away; none when only two are left (a transfer function needs at least two). */
export function withoutPoint(opacities: readonly number[], i: number): number[] | undefined {
  const p = pointsOf(opacities);
  if (p.length <= 2 || !p[i]) return undefined;
  p.splice(i, 1);
  return p.flat();
}

/** The display patch a curve is written as (core/kinds.ts). */
export function patchOf(c: Curve): { transferColors: number[]; transferOpacities: number[]; transferLight: number[]; transferPreset: number } {
  return { transferColors: [...c.colors], transferOpacities: [...c.opacities], transferLight: [...c.light], transferPreset: c.preset };
}

/** The light's warning, version 1's (refreshLightWarn): an ambient of 1 leaves diffuse and specular nothing to do; ambient
 *  and diffuse below 0.95 together, nothing can be brighter than that. Empty when neither. */
export function lightWarning(light: readonly number[]): string {
  const [ka, kd] = light;
  const peak = ka + kd;
  return ka >= 0.995 ? "Ambient is 1.00, which saturates: diffuse and specular have no effect until you lower it."
    : peak < 0.95 ? `Ambient + diffuse = ${peak.toFixed(2)}, so nothing can be brighter than that. Slicer's shaded presets sum to 1.`
    : "";
}
