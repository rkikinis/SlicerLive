// THE RANGE A MODULE GIVES A SCAN'S PROJECTION (Albula version 2, 2026-12-16; the nightly critic of 2026-12-15, finding 3:
// Ron's answer of 2026-12-15 is "SUV 0 to 5", and the projection drew 0 to the scan's 99.9th percentile with nothing to change
// it). Page code, the core's, and nothing medical: for a scan drawn as its brightest value along each line of sight
// (max-look.ts), the module that knows the scan's units may give the values drawn from none to full, in the scan's own values,
// with what they are in its words; or, where it cannot, say why, and the core says it in the 3D view's warnings while the
// projection is drawn on its own range (0 to the 99.9th percentile). Today the Scenes module gives it (scenes/page/
// open-scans.ts, from its SUV, scenes/shared/suv.ts); it moves with the PET module.
//
// One writer per scan: the module that opened it, at opening, and it takes it away at closing. Kept per core (a WeakMap:
// gone with the core), read by max-look.ts and the views; those watching are told when it changes.

import type { Core } from "../core.ts";

/** What a module says of a scan's projection: the range drawn (`range`, in the scan's own values, with `said`, what it is
 *  in the module's words, for the tooltip and the log), or, with none, why (`why`, a sentence for the warnings). */
export interface MaximumRange {
  range?: [number, number];
  said?: string;
  why?: string;
}

const byCore = new WeakMap<Core, { ranges: Map<string, MaximumRange>; watchers: Set<() => void> }>();
const of = (core: Core) => {
  let r = byCore.get(core);
  if (!r) byCore.set(core, r = { ranges: new Map(), watchers: new Set() });
  return r;
};

/** Gives (or, with none, takes away) what a module says of scan `scan`'s projection. A range is kept only when both ends are
 *  numbers and the high end is above the low. */
export function setMaximumRange(core: Core, scan: string, r: MaximumRange | undefined): void {
  const m = of(core);
  const ok = r && (!r.range || (Number.isFinite(r.range[0]) && Number.isFinite(r.range[1]) && r.range[1] > r.range[0]));
  const next = ok ? { ...r, ...(r!.range ? { range: [r!.range[0], r!.range[1]] as [number, number] } : {}) } : undefined;
  const before = m.ranges.get(scan);
  if (JSON.stringify(before) === JSON.stringify(next)) return;
  if (next) m.ranges.set(scan, next); else m.ranges.delete(scan);
  for (const f of [...m.watchers]) f();
}

/** What a module said of scan `scan`'s projection, if anything. */
export function maximumRangeOf(core: Core, scan: string): MaximumRange | undefined {
  return byCore.get(core)?.ranges.get(scan);
}

/** Told whenever what is said of any scan's projection changes; gives the way to stop. */
export function onMaximumRange(core: Core, f: () => void): () => void {
  const m = of(core);
  m.watchers.add(f);
  return () => m.watchers.delete(f);
}
