// A STRUCTURE'S FINISH, AS THE CORE IS HANDED IT (Albula version 2, step 6 piece 3a, 2026-11-22). Plain numbers: how a
// surface takes the light. Which structure has which finish is the Segmentations module's (Michael Halle's tissue palettes,
// segmentations/shared/anatomy/palettes.ts paletteFinish), handed with the colors (piece 3b); the core only draws it.
// encodeFinish and finishWgsl are version 1's render/shading-versions.ts at the tip of the branch v1 (2f03a08), unchanged;
// its versions of shading and its reading of the color schemes stay with the module (piece 3b).

/** Version 1's Finish (logic/anatomy/palettes.ts), its fields as they were. */
export interface Finish { name: string; roughness: number; ior: number; coat: number; coatRoughness: number; sheen: number; subsurface: number; metallic: number }

/**
 * A finish packed as two texels of an rgba8 texture (rows 2 and 3 of a field's palette texture): (roughness, clear
 * coat, coat roughness, sheen) and (subsurface, head-on reflectance x10, metallic, 255 = has a finish). All zeros =
 * no finish. The head-on reflectance is Fresnel's ((ior - 1) / (ior + 1))^2, 0.02-0.06 for tissue.
 */
export function encodeFinish(f: Finish | undefined): Uint8Array {
  const out = new Uint8Array(8);
  if (!f) return out;
  const b = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  const f0 = ((f.ior - 1) / (f.ior + 1)) ** 2;
  out.set([b(f.roughness), b(f.coat), b(f.coatRoughness), b(f.sheen), b(f.subsurface), b(f0 * 10), b(f.metallic), 255]);
  return out;
}

/** The WGSL that lights a finish, as a function called `name` (each field names its own copy, so two fields in one
 *  shader do not collide). Returns the highlight to add to the lit body color. */
export function finishWgsl(name: string): string {
  return `/** A FINISH'S HIGHLIGHT, physically based: the base layer and a clear coat (the wet film on living tissue) each a
 *  GGX lobe with Smith shadowing and Schlick's Fresnel, and sheen as a soft rim of the tissue's own color at grazing
 *  angles. m0 = (roughness, coat, coat roughness, sheen), m1 = (subsurface, reflectance x10, metallic, -). Two-sided,
 *  as the rest of the lighting. A roughness floor of 0.35: the normal comes from a smoothed voxel field, and a sharper
 *  highlight shows its slice steps as ridges (0.25 did, on the sternum, 2026-09-25). */
fn ${name}(n0 : vec3<f32>, v : vec3<f32>, k : vec3<f32>, albedo : vec3<f32>, m0 : vec4<f32>, m1 : vec4<f32>) -> vec3<f32> {
  let n = select(-n0, n0, dot(n0, v) >= 0.0);
  let ndv = max(dot(n, v), 1e-3);
  let ndl = max(dot(n, k), 0.0);
  let sheen = m0.a * 0.6 * pow(1.0 - ndv, 3.0) * albedo;
  if (ndl <= 0.0) { return sheen; }
  let h = normalize(k + v);
  let ndh = max(dot(n, h), 0.0);
  let vdh = max(dot(v, h), 0.0);
  let fres = pow(1.0 - vdh, 5.0);
  let f0 = mix(vec3<f32>(m1.g * 0.1), albedo, m1.b);
  let r = max(m0.r, 0.35); let a2 = r * r * r * r;
  let dd = ndh * ndh * (a2 - 1.0) + 1.0;
  let kk = (r + 1.0) * (r + 1.0) / 8.0;
  let g = (ndv / (ndv * (1.0 - kk) + kk)) * (ndl / (ndl * (1.0 - kk) + kk));
  let specBase = (a2 / (3.14159265 * dd * dd)) * g * (f0 + (vec3<f32>(1.0) - f0) * fres) / (4.0 * ndv);
  let cr = max(m0.b, 0.35); let ca2 = cr * cr * cr * cr;
  let cd = ndh * ndh * (ca2 - 1.0) + 1.0;
  let kc = (cr + 1.0) * (cr + 1.0) / 8.0;
  let gc = (ndv / (ndv * (1.0 - kc) + kc)) * (ndl / (ndl * (1.0 - kc) + kc));
  let fc = 0.04 + 0.96 * fres;
  let specCoat = m0.g * (ca2 / (3.14159265 * cd * cd)) * gc * fc / (4.0 * ndv);
  return specBase * (1.0 - m0.g * fc) + vec3<f32>(specCoat) + sheen;
}
`;
}
