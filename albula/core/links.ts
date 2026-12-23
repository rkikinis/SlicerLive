// LINK SEGMENTATIONS' ONE STATE (Ron, 2026-12-12: the proposal comparing-two-studies-2026-12-12.html, "Link views and Link
// segmentations in the toolbar after the layout button, each also kept in its module", approved; "We can still in addition
// leave buttons where they are today and update their naming and function to be consistent"). Page code. The switch is
// shown in two places, the toolbar and the Segmentations module; its state is here, in the core, so both read and write
// one place (one writer for each piece of state) and the core needs no module to show it.

let segmentationsLinked = false;
const listeners = new Set<() => void>();

/** Whether a change to a structure goes to the same structure in every other segmentation of the same AI model. */
export function linkSegmentations(): boolean { return segmentationsLinked; }

/** Sets it; every place showing the switch is told. */
export function setLinkSegmentations(on: boolean): void {
  if (on === segmentationsLinked) return;
  segmentationsLinked = on;
  for (const fn of listeners) fn();
}

/** Told when it changes; returns the way to stop. */
export function onLinkSegmentations(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
