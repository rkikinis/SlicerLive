// A VOLUME DRAWN AS THE BRIGHTEST VALUE ALONG EACH LINE OF SIGHT (Albula version 2, 2026-12-15, night; Ron, going to bed:
// "a mip like volume rendering for the pet with LN as opaque structures would work for seeing where the segmentations are
// relative to the pet"). Page code, the core's, and nothing medical: a scan, a range of its values, a color.
//
// SLICER'S PRECEDENT, from its source: Volume Rendering's technique "Maximum Intensity Projection" (vtkMRMLViewNode.h:250-260,
// RaycastTechnique; Modules/Loadable/VolumeRendering/MRMLDM/vtkMRMLVolumeRenderingDisplayableManager.cxx:1298-1302, which
// sets VTK's ray cast mapper to MAXIMUM_INTENSITY_BLEND). VTK's mapper (Slicer's build's VTK, a0bea7a6f5,
// Rendering/VolumeOpenGL2/vtkVolumeShaderComposer.h): the ray stops where the opaque surfaces already drawn are (the depth
// buffer, :3288-3312 and :3333), and the largest value it met is given its color and opacity by the transfer functions once,
// premultiplied (:3099-3116), and laid over what was drawn.
//
// THIS FIELD IS ONE SAMPLE OF THAT: `sample_field_mip<slot>` gives the color and opacity of the value at a point, the
// opacity rising from 0 at the range's low end to `opacity` at its high end, the color fixed ("ink"). The 3D renderer
// (scene-renderer.ts, its ALBULA block "a volume drawn as a maximum along the ray") keeps, per ray, the sample of highest
// opacity, and lays it behind everything else drawn (2026-12-16, Ron: "the segmentations are barely visible"; until then at
// its own depth, as Slicer's, so a brighter organ in front of a lesion was drawn over it): the solid shapes whole in front.
// Black ink over a light background is the inverted gray of a printed projection: dark where the value is high.
//
// THE CARD'S VALUES: the core keeps a scan on the card in 16-bit half-floats, held at 65,504 (core.ts texture). When the
// range's high end is at most that, the core's own texture is read: a value held at 65,504 lies above the high end, where the
// opacity is full either way, so the picture is nearly the same as from the exact values (the samples between a held voxel
// and its neighbor are lower than the exact values give: the hottest spots' edges about a tenth of a voxel thinner). When the high end is above it, this field
// is given a texture of its own, the values multiplied by `scale` (max-look.ts says when), and the range is read in the same
// units.

import type { Field } from "../../steve/render/fields.ts";
import { type Mat4, patientToTextureFromIjkToRAS, spacingFromIjkToRAS, type Vec3, volumeAABBFromIjkToRAS } from "../../steve/render/mat4.ts";

export interface MaxFieldOpts {
  /** The scan's values on the card: an r16float 3D texture of `dims`, read here, never destroyed here unless `owned`. */
  texture: GPUTexture;
  dims: [number, number, number];
  /** The scan's grid (row-major 4 x 4, voxel centers to the patient). */
  ijkToRAS: ArrayLike<number>;
  /** The values drawn: from none at `range[0]` to full at `range[1]`, in the scan's own values. */
  range: [number, number];
  /** What a value on the card is, in the scan's own values times this (1: the core's own texture). */
  scale?: number;
  /** The ink, 0 to 1 each (black: the inverted gray). */
  color?: [number, number, number];
  /** The opacity at the range's high end (1: the brightest drawn fully). */
  opacity?: number;
  /** The texture is this field's own (made for it, max-look.ts): destroyed with it. */
  owned?: boolean;
  /** PARTS LEFT OUT (max-mask.ts; 2026-12-16): the texture is a masked copy, its left-out voxels nothing and their border a
   *  negative mark; a line of sight that runs through the mark for longer than `edge` (in the patient's units, mm) grazes
   *  the left-out part's border, and a thin line is drawn there. None: nothing left out. */
  edge?: number;
}

export class MaxField implements Field {
  /** The renderer composes this kind as a maximum along the ray (scene-renderer.ts). */
  readonly kind = "mip";
  readonly bindingCount = 1;
  readonly #tex: GPUTexture;
  readonly #owned: boolean;
  readonly #bytes: number;
  readonly #p2t: Mat4;
  readonly #box: [Vec3, Vec3];
  readonly #step: number;
  #range: [number, number];
  readonly #scale: number;
  #color: [number, number, number];
  #opacity: number;

  constructor(o: MaxFieldOpts) {
    this.#tex = o.texture;
    this.#owned = !!o.owned;
    this.#bytes = this.#owned ? o.dims[0] * o.dims[1] * o.dims[2] * 2 : 0; // r16float
    this.#p2t = patientToTextureFromIjkToRAS(o.ijkToRAS, o.dims);
    this.#box = volumeAABBFromIjkToRAS(o.ijkToRAS, o.dims);
    this.#step = Math.min(...spacingFromIjkToRAS(o.ijkToRAS));
    this.#range = [o.range[0], o.range[1]];
    this.#scale = o.scale ?? 1;
    this.#color = o.color ?? [0, 0, 0];
    this.#opacity = o.opacity ?? 1;
    this.#edge = o.edge ?? 0;
  }
  readonly #edge: number;

  /** The values drawn, in the scan's own values (sent at the next drawing; nothing built again). */
  setRange(lo: number, hi: number): void { this.#range = [lo, hi]; }
  range(): [number, number] { return [this.#range[0], this.#range[1]]; }
  setInk(color: [number, number, number], opacity = 1): void { this.#color = [...color]; this.#opacity = opacity; }

  uniformFloats(): number { return 24; } // mat4 (16) + range (4) + ink (4)
  aabb(): [Vec3, Vec3] { return this.#box; }
  sampleStep(): number { return this.#step; }

  structMembers(s: number): string {
    return [
      `  mip${s}_p2t : mat4x4<f32>,`,
      `  mip${s}_range : vec4<f32>,`, // low, high (card units), its own sampling interval (mm), the outline's length (mm; 0 none)
      `  mip${s}_ink : vec4<f32>,`,   // r, g, b, opacity at the high end
    ].join("\n");
  }

  declareBindings(s: number, base: number): string {
    return `@group(0) @binding(${base}) var t_vol_mip${s} : texture_3d<f32>;`;
  }

  samplingWGSL(s: number): string {
    return /* wgsl */ `
fn mip_ink${s}(val : f32) -> vec4<f32> {
  let lo = u_material.mip${s}_range.x; let hi = u_material.mip${s}_range.y;
  let ramp = clamp((val - lo) / max(hi - lo, 1e-20), 0.0, 1.0) * u_material.mip${s}_ink.a;
  // The ramp as the screen shows it: the renderer composes in linear light and the view encodes sRGB, so the opacity is
  // the one that leaves 1 - ramp of a white background on the screen (as VTK's blend, which composes the screen's own
  // values, leaves it; Slicer's projection over a white background is then the same gray).
  let a = 1.0 - srgb2physical(vec3<f32>(1.0 - ramp)).x;
  return vec4<f32>(srgb2physical(u_material.mip${s}_ink.rgb) * a, a);
}
fn sample_field_mip${s}(wp : vec3<f32>, rd : vec3<f32>) -> vec4<f32> {
  let t4 = u_material.mip${s}_p2t * vec4<f32>(transform_point_mip${s}(wp), 1.0);
  let tex = t4.xyz;
  if (any(tex < vec3<f32>(0.0)) || any(tex > vec3<f32>(1.0))) { return vec4<f32>(0.0); }
  return mip_ink${s}(textureSampleLevel(t_vol_mip${s}, s_lin, tex, 0.0).r);
}
// The projection's own sample (scene-renderer.ts, the maximum along the ray): as sample_field_mip, or, on the border of a
// part left out (a negative value of the masked copy, max-mask.ts), alpha -1, which the renderer counts as length along it.
// One read of the texture.
fn mip_take${s}(wp : vec3<f32>, rd : vec3<f32>) -> vec4<f32> {
  let t4 = u_material.mip${s}_p2t * vec4<f32>(transform_point_mip${s}(wp), 1.0);
  let tex = t4.xyz;
  if (any(tex < vec3<f32>(0.0)) || any(tex > vec3<f32>(1.0))) { return vec4<f32>(0.0); }
  let val = textureSampleLevel(t_vol_mip${s}, s_lin, tex, 0.0).r;
  if (u_material.mip${s}_range.w > 0.0 && val < 0.0) { return vec4<f32>(0.0, 0.0, 0.0, -1.0); }
  return mip_ink${s}(val);
}`;
  }

  fillUniforms(out: Float32Array, off: number): void {
    out.set(this.#p2t, off);
    out[off + 16] = this.#range[0] * this.#scale; out[off + 17] = this.#range[1] * this.#scale;
    out[off + 18] = this.#step / 2; // its own sampling interval along the ray (scene-renderer.ts mnext): half its voxel
    out[off + 19] = this.#edge; // the outline's length: a line of sight longer than this on a left-out part's border
    out[off + 20] = this.#color[0]; out[off + 21] = this.#color[1]; out[off + 22] = this.#color[2]; out[off + 23] = this.#opacity;
  }

  bindEntries(_s: number, base: number): GPUBindGroupEntry[] {
    return [{ binding: base, resource: this.#tex.createView() }];
  }

  /** The bytes of its own texture on the card (the core's ledger counts the core's, not this). */
  bytes(): number { return this.#bytes; }

  /** Lets go of the texture if it is this field's own; the core's is the core's. */
  destroy(): void {
    if (this.#owned) this.#tex.destroy();
  }
}
