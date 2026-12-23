// THE VOLUME RENDERING PRESETS AND THE THREE LIGHTS (Albula version 2, 2026-12-16; VOLUME-RENDERING-PORT.md). Carried
// UNCHANGED from version 1 (render/ct-vr-presets.ts and render/light-presets.ts at the branch v1), but for a number of its
// own for each preset, which a scan's display keeps (core/kinds.ts transferPreset) and a saved scene writes
// (presetNumber): fixed, never reused, so a scene says the same preset whatever the list's order becomes.
//
// Version 1's words on them, kept: Slicer's CT volume-rendering presets, "the exact transfer functions OHIF/vtk.js derive
// their VR presets from (Slicer Modules/Loadable/VolumeRendering/Resources/presets.xml)", a curated CT subset; each carries
// the color and opacity transfer functions in absolute Hounsfield units, and its lighting. And ALBULA'S OWN Soft Tissue:
// CT-Soft-Tissue's opacity with CT-Muscle's warm colors, chosen by Ron on 2026-09-23 from rendered candidates on
// CT-Training-LC003 ("Your proposed"; "Fleshcolor would be nice"), lit with Standard, the default for a CT; no black below
// the skin (Ron, 2026-09-23: "How do I move the color to the left so that darker voxels are not black?").
//
// The lights, version 1's: "Matte", "Standard", "Glossy", the axis (ambient, diffuse, specular, shininess), brighter and far
// less shiny since 2026-09-23 (Ron, on a CT volume rendering: "too dark, too shiny, even standard is very shiny").

/** A transfer function's points as version 1 wrote them: colors [value, r, g, b], opacities [value, a]. */
export type TF = number[][];

export interface CtVrPreset {
  /** Its number, fixed (the display's transferPreset; a saved scene's presetNumber). */
  id: number;
  /** Slicer's preset id (e.g. "CT-Bone"), or Albula's. */
  name: string;
  /** Its name on screen. */
  label: string;
  colorTF: TF;
  opacityTF: TF;
  /** Phong shading on (version 1 kept it; the light is used as given, as version 1's applyPreset did). */
  shade: boolean;
  /** Ambient, diffuse, specular, specular power. */
  light: [number, number, number, number];
}

export const CT_VR_PRESETS: readonly CtVrPreset[] = [
  { id: 1, name: "CT-AAA", label: "CT AAA (angio)", shade: true, light: [0.1, 0.9, 0.2, 10.0],
    colorTF: [[-3024.0, 0.0, 0.0, 0.0], [143.556, 0.6157, 0.3569, 0.1843], [166.222, 0.8824, 0.6039, 0.2902], [214.389, 1.0, 1.0, 1.0], [419.736, 1.0, 0.937, 0.9545], [3071.0, 0.8275, 0.6588, 1.0]],
    opacityTF: [[-3024.0, 0.0], [143.556, 0.0], [166.222, 0.6863], [214.389, 0.6961], [419.736, 0.8333], [3071.0, 0.8039]] },
  { id: 2, name: "CT-Bone", label: "CT Bone", shade: true, light: [0.1, 0.9, 0.2, 10.0],
    colorTF: [[-3024.0, 0.0, 0.0, 0.0], [-16.446, 0.7294, 0.2549, 0.302], [641.385, 0.9059, 0.8157, 0.5529], [3071.0, 1.0, 1.0, 1.0]],
    opacityTF: [[-3024.0, 0.0], [-16.446, 0.0], [641.385, 0.7157], [3071.0, 0.7059]] },
  { id: 3, name: "CT-Bones", label: "CT Bones", shade: true, light: [0.2, 1.0, 0.0, 1.0],
    colorTF: [[-1000.0, 0.3, 0.3, 1.0], [-488.0, 0.3, 1.0, 0.3], [463.28, 1.0, 0.0, 0.0], [659.15, 1.0, 0.9125, 0.0375], [953.0, 1.0, 0.3, 0.3]],
    opacityTF: [[-1000.0, 0.0], [152.19, 0.0], [278.93, 0.1905], [952.0, 0.2]] },
  { id: 4, name: "CT-Cardiac", label: "CT Cardiac", shade: true, light: [0.1, 0.9, 0.2, 10.0],
    colorTF: [[-3024.0, 0.0, 0.0, 0.0], [-77.688, 0.549, 0.251, 0.149], [94.952, 0.8824, 0.6039, 0.2902], [179.052, 1.0, 0.937, 0.9545], [260.439, 0.6157, 0.0, 0.0], [3071.0, 0.8275, 0.6588, 1.0]],
    opacityTF: [[-3024.0, 0.0], [-77.688, 0.0], [94.952, 0.2857], [179.052, 0.5536], [260.439, 0.8482], [3071.0, 0.875]] },
  { id: 5, name: "CT-Chest-Contrast-Enhanced", label: "CT Chest (contrast)", shade: true, light: [0.1, 0.9, 0.2, 10.0],
    colorTF: [[-3024.0, 0.0, 0.0, 0.0], [67.011, 0.549, 0.251, 0.149], [251.105, 0.8824, 0.6039, 0.2902], [439.291, 1.0, 0.937, 0.9545], [3071.0, 0.8275, 0.6588, 1.0]],
    opacityTF: [[-3024.0, 0.0], [67.011, 0.0], [251.105, 0.4464], [439.291, 0.625], [3071.0, 0.6161]] },
  { id: 6, name: "CT-Coronary-Arteries", label: "CT Coronary", shade: false, light: [0.2, 1.0, 0.0, 1.0],
    colorTF: [[-2048.0, 0.0, 0.0, 0.0], [136.47, 0.0, 0.0, 0.0], [159.215, 0.1598, 0.1598, 0.1598], [318.43, 0.7647, 0.7647, 0.7647], [478.693, 1.0, 1.0, 1.0], [3661.0, 1.0, 1.0, 1.0]],
    opacityTF: [[-2048.0, 0.0], [136.47, 0.0], [159.215, 0.2589], [318.43, 0.5714], [478.693, 0.7768], [3661.0, 1.0]] },
  { id: 7, name: "CT-Fat", label: "CT Fat", shade: false, light: [0.2, 1.0, 0.0, 1.0],
    colorTF: [[-1000.0, 0.3, 0.3, 1.0], [-497.5, 0.3, 1.0, 0.3], [-99.0, 0.0, 0.0, 1.0], [-76.946, 0.0, 1.0, 0.0], [-65.481, 0.8354, 0.8889, 0.0165], [83.89, 1.0, 0.0, 0.0], [463.28, 1.0, 0.0, 0.0], [659.15, 1.0, 0.9125, 0.0375], [2952.0, 1.0, 0.3003, 0.2999]],
    opacityTF: [[-1000.0, 0.0], [-100.0, 0.0], [-99.0, 0.15], [-60.0, 0.15], [-59.0, 0.0], [101.2, 0.0], [952.0, 0.0]] },
  { id: 8, name: "CT-Lung", label: "CT Lung", shade: true, light: [0.2, 1.0, 0.0, 1.0],
    colorTF: [[-1000.0, 0.3, 0.3, 1.0], [-600.0, 0.0, 0.0, 1.0], [-530.0, 0.1347, 0.7817, 0.0725], [-460.0, 0.9292, 1.0, 0.1095], [-400.0, 0.8889, 0.2549, 0.024], [2952.0, 1.0, 0.3, 0.3]],
    opacityTF: [[-1000.0, 0.0], [-600.0, 0.0], [-599.0, 0.15], [-400.0, 0.15], [-399.0, 0.0], [2952.0, 0.0]] },
  { id: 9, name: "CT-MIP", label: "CT MIP", shade: true, light: [0.1, 0.9, 0.2, 10.0],
    colorTF: [[-3024.0, 0.0, 0.0, 0.0], [-637.62, 1.0, 1.0, 1.0], [700.0, 1.0, 1.0, 1.0], [3071.0, 1.0, 1.0, 1.0]],
    opacityTF: [[-3024.0, 0.0], [-637.62, 0.0], [700.0, 1.0], [3071.0, 1.0]] },
  { id: 10, name: "CT-Muscle", label: "CT Muscle", shade: true, light: [0.1, 0.9, 0.2, 10.0],
    colorTF: [[-3024.0, 0.0, 0.0, 0.0], [-155.407, 0.549, 0.251, 0.149], [217.641, 0.8824, 0.6039, 0.2902], [419.736, 1.0, 0.937, 0.9545], [3071.0, 0.8275, 0.6588, 1.0]],
    opacityTF: [[-3024.0, 0.0], [-155.407, 0.0], [217.641, 0.6765], [419.736, 0.8333], [3071.0, 0.8039]] },
  { id: 11, name: "CT-Pulmonary-Arteries", label: "CT Pulmonary", shade: true, light: [0.2, 1.0, 0.0, 1.0],
    colorTF: [[-2048.0, 0.0, 0.0, 0.0], [-568.625, 0.0, 0.0, 0.0], [-364.081, 0.3961, 0.302, 0.1804], [-244.813, 0.6118, 0.3529, 0.0706], [18.277, 0.8431, 0.0157, 0.1569], [447.798, 0.7529, 0.7529, 0.7529], [3592.73, 1.0, 1.0, 1.0]],
    opacityTF: [[-2048.0, 0.0], [-568.625, 0.0], [-364.081, 0.0714], [-244.813, 0.4018], [18.277, 0.6071], [447.798, 0.8304], [3592.73, 0.8393]] },
  { id: 12, name: "Albula-Soft-Tissue", label: "Soft Tissue (flesh)", shade: true, light: [0.35, 0.70, 0.05, 10],
    colorTF: [[-2048.0, 0.549, 0.251, 0.149], [-160.0, 0.549, 0.251, 0.149], [240.0, 0.8824, 0.6039, 0.2902], [3661.0, 1.0, 0.937, 0.9545]],
    opacityTF: [[-2048.0, 0.0], [-167.01, 0.0], [-160.0, 1.0], [240.0, 1.0], [3661.0, 1.0]] },
  { id: 13, name: "CT-Soft-Tissue", label: "CT Soft Tissue", shade: false, light: [0.2, 1.0, 0.0, 1.0],
    colorTF: [[-2048.0, 0.0, 0.0, 0.0], [-167.01, 0.0, 0.0, 0.0], [-160.0, 0.0556, 0.0556, 0.0556], [240.0, 1.0, 1.0, 1.0], [3661.0, 1.0, 1.0, 1.0]],
    opacityTF: [[-2048.0, 0.0], [-167.01, 0.0], [-160.0, 1.0], [240.0, 1.0], [3661.0, 1.0]] },
];

/** The preset a CT starts with (version 1's DEFAULT_VR_PRESET, "Albula-Soft-Tissue", since 2026-09-23). */
export const DEFAULT_PRESET = 12;

/** The preset of a number, if any. */
export const presetOf = (id: number | undefined): CtVrPreset | undefined => CT_VR_PRESETS.find((p) => p.id === id);

export interface LightPreset { name: string; why: string; shade: [number, number, number, number] }

/** Version 1's three lights (render/light-presets.ts), their words and numbers unchanged. */
export const LIGHT_PRESETS: readonly LightPreset[] = [
  { name: "Matte", why: "No highlight. Flat colors, as a FreeSurfer-style map is drawn.", shade: [0.40, 0.70, 0.00, 1] },
  { name: "Standard", why: "A faint highlight: enough to read curvature without shine. The volume rendering's default.", shade: [0.35, 0.70, 0.05, 10] },
  { name: "Glossy", why: "A soft highlight, for bone and other hard surfaces. The surfaces' default.", shade: [0.30, 0.70, 0.15, 20] },
];

/** Which light a light vector is, or -1 when it has been moved away from all three (version 1's lightPresetOf). */
export function lightPresetOf(shade: readonly number[]): number {
  return LIGHT_PRESETS.findIndex((p) => p.shade.every((v, i) => Math.abs(v - shade[i]) < 1e-3));
}
