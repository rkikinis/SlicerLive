// THE MEMBERS ON SCREEN WHEN A SCENE WAS SAVED (Albula version 2, the review that ends step 7, 2026-11-28; version 1's
// memberAt and companionItem, logic/sequences.ts:272-292 at the branch v1). Plain code, shared by both halves. Nothing medical.
//
// A scene's sequence browser names the frame shown (`selectedItemNumber` of its first sequence, the master) and, for each
// companion sequence (a segmentation in time), a `proxy`. Version 1 never moved a companion's proxy when the frame changed
// (its selectFrame updates only the master's), so in a scene version 1 saved, a companion's proxy can be a member of another
// frame: in "Beating heart with coronaries" the coronaries' proxy is the hidden 250 ms member while the 213 ms frame is shown
// (the whole-system review of 2026-11-28, qa/2026-11-28-review-6-whole-system.md, finding 1). Version 1 chose the member by
// the frame, not by the proxy: the companion's member at the master's frame (the same index, else the latest earlier, else
// the first). So does this.

interface SceneNodeLike { type?: unknown; items?: unknown; sequences?: unknown; selectedItemNumber?: unknown }
interface Item { index?: unknown; node?: unknown }

/** The member of `companion` for the master's `sel`-th frame: the same index, else the latest earlier, else the first
 *  (version 1's memberAt). */
export function memberAt(companion: SceneNodeLike, master: SceneNodeLike, sel: number): string | undefined {
  const order = new Map(((master.items as Item[] | undefined) ?? []).map((it, i) => [String(it.index), i]));
  const items = ((companion.items as Item[] | undefined) ?? []).filter((it) => order.has(String(it.index)))
    .sort((a, b) => order.get(String(a.index))! - order.get(String(b.index))!);
  if (!items.length) return undefined;
  let best = items[0];
  for (const it of items) if (order.get(String(it.index))! <= sel) best = it;
  return typeof best.node === "string" ? best.node : undefined;
}

/** For every sequence browser of a scene (`browsers`, in its shown nodes) and its companions (`holds`, the sequences), the
 *  member each companion shows at the browser's frame, by version 1's rule. */
export function membersOnScreen(browsers: Iterable<SceneNodeLike>, holds: Record<string, SceneNodeLike>): Set<string> {
  const out = new Set<string>();
  for (const b of browsers) {
    if (b.type !== "sequenceBrowser") continue;
    const synced = Array.isArray(b.sequences) ? b.sequences as { sequence?: unknown }[] : [];
    const master = synced[0] ? holds[String(synced[0].sequence)] : undefined;
    if (!master) continue;
    const n = ((master.items as Item[] | undefined) ?? []).length;
    const sel = Math.max(0, Math.min(n - 1, typeof b.selectedItemNumber === "number" ? b.selectedItemNumber : 0));
    for (const e of synced.slice(1)) {
      const companion = holds[String(e.sequence)];
      const m = companion ? memberAt(companion, master, sel) : undefined;
      if (m) out.add(m);
    }
  }
  return out;
}
