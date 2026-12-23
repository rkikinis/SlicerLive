// THE 3D VIEW'S BACKGROUND (Albula version 2, step 4; Ron, 2026-11-18: "I prefer the light blue Slicer gradient as the
// default background, with other options such as black and white that would naturally fit in settings"; "V1 is your
// reference"). Version 1's render/background.ts at the branch v1, its values and its WGSL kept as they were; what version 2
// adds: the three choices by name (Slicer's own three: "Light blue background", "Black background", "White background",
// qMRMLThreeDViewControllerWidget.ui:356-389) and where the choice is kept (core/views/three-d-background.ts).
//
// Version 1's words: the defaults reproduce 3D Slicer's 3D view, a darker blue-violet above fading to light lavender
// below, vtkMRMLViewNode's own class defaults (BackgroundColor 0.756863, 0.764706, 0.909804, #C1C3E8, the BOTTOM;
// BackgroundColor2 0.454902, 0.470588, 0.745098, #7478BE, the TOP: with GradientBackground on, SetBackground is the
// bottom and SetBackground2 the top, vtkViewport.h:131). VTK ramps linearly between the two 8-bit sRGB stops, so the
// shaders mix the stops in sRGB and convert the RESULT to physical light (converting each stop first lands the midtone
// about 6/255 too light).

export type RGB = readonly [number, number, number];

/** 3D Slicer's 3D view background, top stop (vtkMRMLViewNode BackgroundColor2). */
export const SLICER_BG_TOP: RGB = [0.454902, 0.470588, 0.745098];

/** 3D Slicer's 3D view background, bottom stop (vtkMRMLViewNode BackgroundColor). */
export const SLICER_BG_BOTTOM: RGB = [0.756863, 0.764706, 0.909804];

/** The three backgrounds Slicer offers in its 3D view's menu, by name: their top and bottom stops. */
export const BACKGROUNDS = {
  "light blue": { label: "Light blue", top: SLICER_BG_TOP, bottom: SLICER_BG_BOTTOM },
  black: { label: "Black", top: [0, 0, 0] as RGB, bottom: [0, 0, 0] as RGB },
  white: { label: "White", top: [1, 1, 1] as RGB, bottom: [1, 1, 1] as RGB },
} as const;
export type BackgroundName = keyof typeof BACKGROUNDS;

/** `bg_at(y)`: the sRGB background color for destination row `y`, from an `array<vec4<f32>, 2>` uniform ([0] top, [1]
 *  bottom) and the full VIEW height (never a patch's). Version 1's, as it was. */
export function bgAtWgsl(viewHeightExpr: string, uniformName = "u_bg"): string {
  return /* wgsl */ `
fn bg_at(y : f32) -> vec3<f32> {
  let t = clamp(y / max(${viewHeightExpr}, 1.0), 0.0, 1.0);
  return mix(${uniformName}[0].rgb, ${uniformName}[1].rgb, t);
}`;
}

/** Two stops packed as the shaders take them; `w0`, `w1` fill the free `.w` lanes (the accumulating composite keeps its
 *  blend in `[0].w`; a shader with no size of its own reads the view's height from `[1].w`). Version 1's, as it was. */
export function bgUniform(top: RGB, bottom: RGB, w0 = 1, w1 = 1): Float32Array<ArrayBuffer> {
  return new Float32Array([top[0], top[1], top[2], w0, bottom[0], bottom[1], bottom[2], w1]);
}
