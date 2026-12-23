// A SCAN DRAWN SEE-THROUGH THROUGH ITS TRANSFER FUNCTION, ON THE CORE'S OWN COPY OF IT ON THE CARD (Albula version 2,
// 2026-12-16; Ron: "Please port the volume rendering module from v1, so I could play with transfer functions";
// VOLUME-RENDERING-PORT.md). Page code, the core's, and nothing medical.
//
// THE DRAWING IS STEVE'S, UNCHANGED: his ImageField (steve/render/fields.ts), the field version 1's volume rendering drew
// with (render/livescene.ts at the branch v1): each value looked up in 256 colors and opacities over a span, the opacity
// taken per length (its unit), lit by the value's gradient with ambient, diffuse, specular and shininess. Its WGSL, its
// uniform block's members and its bindings are taken from his class at run time (`ImageField.prototype`), so a change of
// his is a change here; transfer-field.test.ts compares this field's program and numbers with an ImageField's of the same
// scan. Its kind is his, "img": the 3D renderer sums it with the other fields, as his does.
//
// WHAT DIFFERS FROM HIS CLASS: where the voxels come from. His ImageField puts its own 32-bit copy of the scan on the card;
// this one reads the core's (core.ts texture: one 16-bit copy of each scan shared by every view, whole numbers exact to
// 2048, the nearest even number above, as the slices draw it). So a scan in 3D costs only its 256 colors on the card. A value
// past 65,504 is held at 65,504 there (core.ts texture), so a scan whose values reach past it (one counted in large units) draws
// its highest values as 65,504; the projection divides such a scan into a texture of its own (max-look.ts), this field does
// not yet (compliance check 2026-12-16, finding 6). Never
// destroyed here: the texture is the core's.

import { type Field, ImageField } from "../../steve/render/fields.ts";
import { type Mat4, patientToTextureFromIjkToRAS, spacingFromIjkToRAS, type Vec3, volumeAABBFromIjkToRAS } from "../../steve/render/mat4.ts";

export interface TransferFieldOpts {
  /** The scan's values on the card: the core's r16float 3D texture of `dims`, read here, never destroyed here. */
  texture: GPUTexture;
  dims: [number, number, number];
  /** The scan's grid (row-major 4 x 4, voxel centers to the patient). */
  ijkToRAS: ArrayLike<number>;
  /** 256 colors and opacities (rgba, 0 to 255 each) and the span of values they are looked up over. */
  lut: Uint8Array;
  span: [number, number];
  /** The texture's values are the scan's times `scale` (a texture of the caller's own for a scan past 65,504; 1: the core's
   *  own); the span is multiplied the same, so the colors fall where they do on the scan's own values. */
  scale?: number;
  /** The texture is the field's to destroy (a scaled one), not the core's. */
  owned?: boolean;
  /** Ambient, diffuse, specular, shininess. */
  light: [number, number, number, number];
  /** The length over which an opacity counts in full, in mm (transfer.ts opacityUnit). */
  unit: number;
}

/** Steve's ImageField's program, taken from his class: what it writes does not depend on the field it is asked of. */
const his = ImageField.prototype;

export class TransferField implements Field {
  /** Steve's kind: the renderer sums it with the others (steve/render/fields.ts ImageField). */
  readonly kind = "img";
  readonly bindingCount = 2; // the scan (3D) and its 256 colors (2D), as his
  readonly #dev: GPUDevice;
  readonly #tex: GPUTexture;
  readonly #lut: GPUTexture;
  readonly #p2t: Mat4;
  readonly #box: [Vec3, Vec3];
  readonly #step: number;
  #span: [number, number];
  #scale = 1;
  #owned = false;
  #light: [number, number, number, number];
  readonly #unit: number;

  constructor(dev: GPUDevice, o: TransferFieldOpts) {
    this.#dev = dev;
    this.#tex = o.texture;
    this.#lut = dev.createTexture({ size: [256, 1], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    dev.queue.writeTexture({ texture: this.#lut }, o.lut, { bytesPerRow: 256 * 4 }, [256, 1]);
    this.#p2t = patientToTextureFromIjkToRAS(o.ijkToRAS, o.dims);
    this.#box = volumeAABBFromIjkToRAS(o.ijkToRAS, o.dims);
    this.#step = Math.min(...spacingFromIjkToRAS(o.ijkToRAS));
    this.#scale = o.scale ?? 1;
    this.#owned = !!o.owned;
    this.#span = [o.span[0] * this.#scale, o.span[1] * this.#scale];
    this.#light = [o.light[0], o.light[1], o.light[2], o.light[3]];
    this.#unit = o.unit;
  }

  /** New colors and opacities, in place (his setLUT and setClim): sent at the next drawing, nothing built again. */
  setTransfer(lut: Uint8Array, span: [number, number]): void {
    this.#dev.queue.writeTexture({ texture: this.#lut }, lut, { bytesPerRow: 256 * 4 }, [256, 1]);
    this.#span = [span[0] * this.#scale, span[1] * this.#scale];
  }
  /** A new light (his setShade). */
  setLight(light: [number, number, number, number]): void { this.#light = [light[0], light[1], light[2], light[3]]; }
  span(): [number, number] { return [this.#span[0] / this.#scale, this.#span[1] / this.#scale]; }

  uniformFloats(): number { return his.uniformFloats.call(this); }
  aabb(): [Vec3, Vec3] { return this.#box; }
  sampleStep(): number { return this.#step; }
  structMembers(s: number): string { return his.structMembers.call(this, s); }
  declareBindings(s: number, base: number): string { return his.declareBindings.call(this, s, base); }
  samplingWGSL(s: number): string { return his.samplingWGSL.call(this, s); }

  /** His block, as his fillUniforms packs it: the patient-to-texture matrix, the span, the light, the unit (the core's
   *  texture holds the values themselves: his normScale is 1). */
  fillUniforms(out: Float32Array, off: number): void {
    out.set(this.#p2t, off);
    out[off + 16] = this.#span[0]; out[off + 17] = this.#span[1];
    out[off + 20] = this.#light[0]; out[off + 21] = this.#light[1]; out[off + 22] = this.#light[2]; out[off + 23] = this.#light[3];
    out[off + 24] = this.#unit;
  }

  bindEntries(_s: number, base: number): GPUBindGroupEntry[] {
    return [
      { binding: base, resource: this.#tex.createView() },
      { binding: base + 1, resource: this.#lut.createView() },
    ];
  }

  /** The bytes of its own texture on the card (the 256 colors; the scan's are the core's). */
  bytes(): number { return 256 * 4 + (this.#owned ? this.#tex.width * this.#tex.height * this.#tex.depthOrArrayLayers * 2 : 0); }

  /** Lets go of its colors; the scan's texture is the core's. */
  destroy(): void { this.#lut.destroy(); if (this.#owned) this.#tex.destroy(); }
}
