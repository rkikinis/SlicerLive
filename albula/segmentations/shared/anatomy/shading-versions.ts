// THE SHADING, BY VERSION -- how a structure in the 3D view takes the light (Albula version 2, step 6 piece 3b, 2026-11-22):
// version 1's render/shading-versions.ts at the branch v1, its list, its current version and its finish lookup (their
// code as version 1's, but for the import and the comment on the table below); finishNumbers is version 2's; its packing for the graphics card and its shader are the core's (core/solid/finish.ts), which draws
// the finishes it is handed as plain numbers (kinds.ts `finishes`). Version 1's words:
//
// Ron, 2026-09-25: "Please make sure that this and everything else is as modular as possible and also versioned." Like
// the color schemes (palettes.ts): each version is a number, the old ones stay, Settings chooses, and a saved scene records
// the one it was made with, so any state can be got back.
//
//   v1  every structure lit alike: one ambient / diffuse / highlight for all (the lighting preset), 2026-09-23.
//   v2  each structure lit as its tissue: Michael Halle's finishes (his tissue palettes, materials.yaml › finishes,
//       per structure in palette-v2.json), a physically based highlight -- a GGX base layer and clear coat, sheen,
//       subsurface softening. Mike, 2026-09-25: "consider using a physically based rendering shader and the shader styles
//       that were chosen by Claude for the palette." Ron: "Mikes shading yes, if there is no significant slowdown."
//       Measured on the solid look, 800 x 800, public C3N-00704: 30.9 ms a frame without, 32.5 with (five rounds each;
//       the rounds without ranged 28.9-34.3).

import { type Finish, paletteFinish } from "./palettes.ts";

/** `label` and `what` are the words a person sees (the 3D view's Shading row, Settings), what it looks like, not how it is
 *  done (Ron, 2026-09-25: "for the tooltips the what is important not the how"). */
export interface ShadingVersion { version: number; name: string; date: string; label: string; what: string }
export const SHADINGS: readonly ShadingVersion[] = [
  { version: 1, name: "Every structure lit alike", date: "2026-09-23", label: "Uniform",
    what: "Uniform: every structure takes the light the same way." },
  { version: 2, name: "Tissue finishes (Michael Halle's palettes, physically based)", date: "2026-09-25", label: "Per tissue",
    what: "Per tissue: each tissue takes the light as it does in life: a wet sheen on organs, satin on muscle, matte bone." },
];
export const LATEST_SHADING = SHADINGS[SHADINGS.length - 1].version;

/** Which table of finishes a shading version reads (palette-v2.json's for v2). */
const FINISH_TABLE: Record<number, number> = { 2: 2 };

let current = LATEST_SHADING;
const listeners = new Set<() => void>();
export function shadingVersion(): number { return current; }
export function setShadingVersion(v: number): void {
  const next = SHADINGS.some((s) => s.version === v) ? v : LATEST_SHADING;
  if (next === current) return;
  current = next;
  for (const f of listeners) f();
}
export function onShadingVersion(f: () => void): () => void { listeners.add(f); return () => listeners.delete(f); }

/** A structure's finish under a shading version (catalog key), or undefined: lit as every structure is. The table is the
 *  shading version's, never the color scheme in use (critic 2026-11-22, piece 3b plan, finding 10). */
export function finishFor(key: string | undefined, version = current): Finish | undefined {
  const t = FINISH_TABLE[version];
  return t ? paletteFinish(key, t) : undefined;
}

/** Seven numbers a structure for the core (kinds.ts `finishes`): the finish's, or -1 seven times. */
export function finishNumbers(f: Finish | undefined): number[] {
  return f ? [f.roughness, f.ior, f.coat, f.coatRoughness, f.sheen, f.subsurface, f.metallic] : [-1, -1, -1, -1, -1, -1, -1];
}
