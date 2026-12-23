// Albula version 2 core: WHAT THE PICTURE DOES NOT SHOW, ONE LIST (2026-11-25). Ron, on the status line's "Too thin or
// small to draw in 3D…": "what will the resident know when reading" it; "what am I missing and what can I do about it?";
// "How about an exclamation sign/ icon to turn on or off a pop up?"; "a single icon in the top bar? Consolidated"; "Yes,
// consistent with the jobs icon" (version 2's DECISIONS.md, 2026-11-25 evening; mockups/warnings-icon-2026-11-25.html).
//
// THE ONE HOLDER of the warnings that the picture is incomplete or could mislead: each is set by whoever knows it holds
// (the 3D view's solid look, the slice views), under a key of its own, and taken away when it no longer holds. The
// warnings icon (frame/warnings-icon.ts) shows them, with the log. Page code with no window of its own: tested without one.

import { logLine } from "./log.ts";
import { onScreenBack, screenLent } from "./screen-lent.ts";

/** One warning: the view it concerns, what the picture does not show, the structures or segmentations it names (each
 *  line whole), and what the person can do. */
export interface Warning {
  where: string;
  what: string;
  list?: string[];
  canDo: string;
}

const held = new Map<string, Warning>();
const watchers = new Set<() => void>();
let sig = "";

/** WHILE THE SCREEN IS LENT (core/screen-lent.ts: Merge's review) the warnings are the scene's, kept as they were; what is
 *  set or taken away meanwhile waits here, the last word for each key, and is applied when the screen is given back, so a
 *  warning the review took away and gave back is not new on the badge nor written to the log again (the night critic of
 *  2026-11-26, finding 5). */
const waiting = new Map<string, Warning | undefined>();
onScreenBack(() => {
  const all = [...waiting];
  waiting.clear();
  for (const [k, w] of all) setWarning(k, w);
});

/** Sets the warning `key`, or takes it away (undefined). Those watching are told only when the list changed. */
export function setWarning(key: string, w: Warning | undefined): void {
  if (screenLent() !== undefined) { waiting.set(key, w ? { ...w, ...(w.list ? { list: [...w.list] } : {}) } : undefined); return; }
  // EACH WARNING NEW OR CHANGED GOES TO THE LOG TOO (Ron, 2026-11-26: one icon for the warnings and the log), under its
  // key, so the badge counts it once while it holds.
  if (w && JSON.stringify(held.get(key)) !== JSON.stringify(w)) {
    // The first five of its list, and how many more (the pop-up has them all; the critic of 2026-11-26, finding 10).
    const list = w.list ?? [];
    logLine("warning", `${w.where}: ${w.what}${list.length ? ` ${list.slice(0, 5).join("; ")}${list.length > 5 ? `; and ${list.length - 5} more` : ""}` : ""}`, key);
  }
  if (w) held.set(key, { ...w, ...(w.list ? { list: [...w.list] } : {}) });
  else held.delete(key);
  const now = JSON.stringify([...held.entries()]);
  if (now === sig) return;
  sig = now;
  for (const f of [...watchers]) f();
}

/** Takes away every warning whose key begins with `prefix` (a view closed). */
export function clearWarnings(prefix: string): void {
  for (const k of [...held.keys()]) if (k.startsWith(prefix)) setWarning(k, undefined);
}

/** The warnings now, in the order they were first set. */
export function warnings(): (Warning & { key: string })[] {
  return [...held.entries()].map(([key, w]) => ({ key, ...w, ...(w.list ? { list: [...w.list] } : {}) }));
}

/** Told when the list changes; returns the stop. */
export function onWarnings(f: () => void): () => void {
  watchers.add(f);
  return () => { watchers.delete(f); };
}

/** THE 3D VIEW'S WARNING of structures the fast way's smoothing leaves out (the solid look's count: more than 5 % of a
 *  structure's voxels not in the picture, some entirely). In a resident's words: what is missing, and what helps. */
export function thinWarning(thin: readonly { name: string; missing: number }[]): Warning | undefined {
  if (!thin.length) return undefined;
  const n = thin.length;
  return {
    where: "3D view",
    what: `${n === 1 ? "1 structure is" : `${n} structures are`} only partly in 3D, or not at all: too thin or small for the smoothed surfaces.`,
    list: thin.map((x) => x.missing >= 0.995 ? `${x.name}: not in 3D` : `${x.name}: ${Math.max(1, Math.round(100 * x.missing))} % missing`),
    // No choice to offer since 2026-11-27, evening (the Anatomy in 3D row is gone: Ron, "go back to v1").
    canDo: "Look at them in the slice views.",
  };
}

/** THE 3D VIEW'S WARNING of segmentations or structures left out of 3D altogether (version 2's limits), each with its
 *  reason. */
export function leftOutWarning(left: readonly string[]): Warning | undefined {
  if (!left.length) return undefined;
  return {
    where: "3D view",
    what: "Not drawn in 3D:",
    list: [...left],
    canDo: "They are shown in the slice views. Where a reason says how, hiding some segmentations or structures brings them in.",
  };
}

/** A SCAN WHOSE SLICES ARE NOT EVENLY SPACED (a gap or an overlap in the acquisition; the reader's finding): the volume is
 *  on a regular grid anyway, so its positions are off. Each uneven volume of a series (its label, empty for a series of
 *  one), where its worst slice lies in the slice views' words ("S: 37.0 mm"), and by how much. The night critic of
 *  2026-11-26, finding 2: no slice number, which nothing on screen shows; a gap moves every slice between the scan's ends,
 *  most near it, so not "near it" only. Version 1 said no more than this (load-panel.ts:1315-1319 at v1). */
export function spacingWarning(name: string, volumes: readonly { volume: string; at: { letter: string; mm: number } | undefined; offMm: number }[]): Warning {
  const where = (v: { at: { letter: string; mm: number } | undefined }) => v.at ? ` at ${v.at.letter}: ${v.at.mm.toFixed(1)} mm` : "";
  const one = volumes.length === 1 ? volumes[0] : undefined;
  return {
    where: "Slice views and 3D",
    what: one
      ? `The slices of ${name}${one.volume ? ` (${one.volume})` : ""} are not evenly spaced (a gap or an overlap in the acquisition): positions are off by up to ${one.offMm.toFixed(1)} mm${where(one)}, less towards the ends of the scan.`
      : `The slices of ${name} are not evenly spaced in ${volumes.length} of its volumes (a gap or an overlap in the acquisition): positions are off, most where the list says, less towards the ends of the scan.`,
    ...(one ? {} : { list: volumes.map((v) => `${v.volume || "volume"}: up to ${v.offMm.toFixed(1)} mm${where(v)}`) }),
    canDo: "Measurements and outlines there are off by as much, and so is a segmentation saved from this scan.",
  };
}

/** THE SLICE VIEWS' WARNING of segmentations some of whose overlapping structures are not drawn: the graphics card could
 *  not take all their label maps (views.ts). */
export function cutShortWarning(names: readonly string[]): Warning | undefined {
  if (!names.length) return undefined;
  return {
    where: "Slice views",
    what: "Some of their structures that overlap others are not drawn in the slice views: this computer's graphics card cannot hold them all for a scan with this many slices.",
    list: [...names],
    // The limit is the graphics card's, per segmentation (its layers of overlapping structures times the scan's slices:
    // slice-view.ts, core.ts #uploadLabels); hiding other segmentations does not change it. Nothing in Albula does yet;
    // what another computer would do is not known (the critic, finding 6), so it is not said.
    canDo: "Nothing in Albula changes this yet. Their other structures are drawn.",
  };
}
