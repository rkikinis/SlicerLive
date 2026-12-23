// ONE ROW FOR A SEGMENTATION IN TIME (Ron, 2026-12-21, on the heart's coronaries by three networks, listed twenty times: "How do
// I know which coronary is which and how to turn off one result and turn on a different one. remember our surgical resident
// as user"; then "let's do a", mockups/one-row-per-result-2026-12-21.html). Page code; plain functions, tested in
// in-time.test.ts; the panel (panel.ts) draws the rows.
//
// A DEPARTURE FROM VERSION 1's Segmentations panel, which listed every frame's (render/demos/segmentations-panel.ts:208-211 at
// the branch v1), for the reason above; its Scene list had one row (logic/sequences.ts:220-221 at v1), as version 2's has. As
// Slicer's Segmentations module, which lists the one shown of a sequence (its items are in the sequence's own scene,
// Libs/MRML/Core/vtkMRMLSequenceNode.h:145-148).

/** What the core says of one in time (open-segmentations.ts inTime). */
export interface InTime { members: readonly string[]; frames: number; shown: string }

/** One of each family, where its first member stands in `ids`: the member on screen. The others as they are. */
export function oneRowEach(ids: readonly string[], inTime: (id: string) => InTime | undefined, shownMemberOf: (id: string) => string): string[] {
  const out: string[] = [], done = new Set<string>(), all = new Set(ids);
  for (const id of ids) {
    if (done.has(id)) continue;
    const members = inTime(id)?.members ?? [];
    for (const m of [id, ...members]) done.add(m);
    const shown = shownMemberOf(id);
    out.push(all.has(shown) ? shown : id);
  }
  return out;
}

/** "5 frames · 213 ms", as the Scenes list says it: how many frames have their own, and the frame whose own is drawn; "2 of
 *  5 frames · 250 ms" where some have none (the latest earlier one is drawn there). */
export function framesSaid(t: InTime): string {
  const n = t.members.length;
  return `${n === t.frames ? "" : `${n} of `}${t.frames} frame${t.frames === 1 ? "" : "s"} · ${t.shown}`;
}

/** A NAME ON TWO LINES, so that what tells two apart is not cut at the column's width: what it shows, then the rest (what
 *  made it, or the scan). At " · ", else, for a network's result ("ts.v2:total of CT CHEST"), at " of ". */
export function twoLines(name: string): [string, string] {
  const dot = name.indexOf(" · ");
  if (dot > 0) return [name.slice(0, dot), name.slice(dot + 3).trim()];
  const net = /^([\w.-]+:\S+) of (.+)$/.exec(name);
  return net ? [net[1], net[2].trim()] : [name, ""];
}
