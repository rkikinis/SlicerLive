// THE CURVE A MODULE GIVES A SCAN TO START WITH, IN 3D (Albula version 2, 2026-12-16; Ron: "Please port the volume
// rendering module from v1, so I could play with transfer functions"; VOLUME-RENDERING-PORT.md). Page code, the core's, and
// nothing medical: for a scan drawn see-through through its transfer function (its display's look3D 2,
// core/volume/transfer-look.ts) whose display holds no curve of its own, the module that knows what kind of scan it is may
// give the curve it starts with, and the span of values its colors are looked up over. Version 1 did this in its Volume
// Rendering module (render/demos/tf-editor.ts at the branch v1, setLook3D and startingPreset); the same pattern as
// max-range.ts, where a module gives a projection's range.
//
// One writer: the Volume Rendering module (volume-rendering/page/register.ts), at its start. A module switched off stops
// at the next start of Albula (core/frame/settings-window.ts), so it is never taken away while Albula runs; with the module
// off, nothing is given and every scan starts with the core's ramp. Kept per core (a WeakMap: gone with the core), read by
// transfer.ts; those watching are told when it changes.

import type { Core } from "../core.ts";

/** A transfer function as a module gives it: the stored form of core/kinds.ts DisplayData (colors: value, red, green, blue
 *  for each point; opacities: value, opacity; light: ambient, diffuse, specular, shininess), the span of values the colors
 *  are looked up over (`span`, low to high, in the scan's own values), and the module's number for the curve (`preset`). */
export interface TransferGiven {
  colors: number[];
  opacities: number[];
  light: number[];
  span: [number, number];
  preset?: number;
}

/** What a module gives for scan `scan`: a curve to start with, or only the span (`colors` and the rest empty: the core's
 *  ramp, looked up over that span), or nothing. */
export type StartingTransfer = (scan: string) => Partial<TransferGiven> | undefined;

const byCore = new WeakMap<Core, { given?: StartingTransfer; watchers: Set<() => void> }>();
const of = (core: Core) => {
  let r = byCore.get(core);
  if (!r) byCore.set(core, r = { watchers: new Set() });
  return r;
};

/** Gives (or, with none, takes away) the starting curves; those watching are told. */
export function setStartingTransfer(core: Core, f: StartingTransfer | undefined): void {
  const m = of(core);
  if (m.given === f) return;
  m.given = f;
  for (const w of [...m.watchers]) w();
}

/** What the module gives scan `scan` to start with, if anything. */
export function startingTransferOf(core: Core, scan: string): ReturnType<StartingTransfer> {
  return byCore.get(core)?.given?.(scan);
}

/** Told whenever the module giving the starting curves changes; gives the way to stop. */
export function onStartingTransfer(core: Core, f: () => void): () => void {
  const m = of(core);
  m.watchers.add(f);
  return () => m.watchers.delete(f);
}
