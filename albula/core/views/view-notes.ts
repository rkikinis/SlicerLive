// A MODULE'S LINE ON THE 3D VIEWS (Albula version 2, 2026-12-16; PET-CT-PLAN.md piece 10, second draft, its critic's finding
// 12: there was no core place for one). Page code, the core's, and nothing medical: a module may put one short line on the
// 3D views, saying what they leave out or how they draw (Ron, 2026-12-16, on organs left out of a PET's projection: "outline
// and label"); the views write it under their band, top left, on a pale yellow (a state, not an alarm: no orange). One line
// per module (its name the key), taken away with none. Kept per core (a WeakMap: gone with the core); the views are told.

import type { Core } from "../core.ts";

const byCore = new WeakMap<Core, { notes: Map<string, string>; watchers: Set<() => void> }>();
const of = (core: Core) => {
  let r = byCore.get(core);
  if (!r) byCore.set(core, r = { notes: new Map(), watchers: new Set() });
  return r;
};

/** Module `owner` puts `text` on the 3D views (none or empty: takes its line away). */
export function setViewNote(core: Core, owner: string, text: string | undefined): void {
  const r = of(core);
  const t = text?.trim() ?? "";
  if ((r.notes.get(owner) ?? "") === t) return;
  if (t) r.notes.set(owner, t); else r.notes.delete(owner);
  for (const f of [...r.watchers]) f();
}

/** The lines on the 3D views now, in the order the modules put them. */
export function viewNotes(core: Core): string[] {
  return [...(byCore.get(core)?.notes.values() ?? [])];
}

/** Told when the lines change; gives the way to stop. */
export function onViewNotes(core: Core, f: () => void): () => void {
  const r = of(core);
  r.watchers.add(f);
  return () => r.watchers.delete(f);
}
