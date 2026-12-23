// A SCAN'S VALUES SHOWN IN ANOTHER UNIT (Albula version 2, 2026-12-16; PET-CT-PLAN.md piece 4, "Window and SUV range shown in
// SUV, stored as the scan's own values"). Page code, the core's, and nothing medical: the module that knows what a scan's
// values mean may say how to show them to people, as a factor and the unit's name ("SUV"); the core shows the window and
// level in that unit (the bottom line of a slice view, corner-names.ts) and keeps every value it stores as the scan's own.
// Today the Scenes module gives it for a PET scan (scenes/page/open-scans.ts, from its SUV, scenes/shared/suv.ts); it moves
// with the PET module, as the projection's range does (core/volume/max-range.ts, the same pattern).
//
// One writer per scan: the module that opened it, at opening; it takes it away at closing. Kept per core (a WeakMap: gone
// with the core); those watching are told when it changes.

import type { Core } from "./core.ts";

/** How a scan's values are shown: each value times `factor`, in `unit` (a short name, "SUV"). */
export interface ShownUnit { factor: number; unit: string }

const byCore = new WeakMap<Core, { units: Map<string, ShownUnit>; watchers: Set<() => void> }>();
const of = (core: Core) => {
  let r = byCore.get(core);
  if (!r) byCore.set(core, r = { units: new Map(), watchers: new Set() });
  return r;
};

/** Gives (or, with none, takes away) how scan `scan`'s values are shown. Kept only with a positive finite factor and a unit. */
export function setShownUnit(core: Core, scan: string, u: ShownUnit | undefined): void {
  const m = of(core);
  const next = u && Number.isFinite(u.factor) && u.factor > 0 && u.unit.trim() ? { factor: u.factor, unit: u.unit.trim() } : undefined;
  const before = m.units.get(scan);
  if (before?.factor === next?.factor && before?.unit === next?.unit) return;
  if (next) m.units.set(scan, next); else m.units.delete(scan);
  for (const f of [...m.watchers]) f();
}

/** How scan `scan`'s values are shown, if a module said. */
export function shownUnitOf(core: Core, scan: string): ShownUnit | undefined {
  return byCore.get(core)?.units.get(scan);
}

/** Told whenever how any scan's values are shown changes; gives the way to stop. */
export function onShownUnit(core: Core, f: () => void): () => void {
  const m = of(core);
  m.watchers.add(f);
  return () => m.watchers.delete(f);
}
