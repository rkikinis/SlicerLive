// LINK ROWS' MATCH (Two Studies, 2026-12-11; TWO-ROWS-PLAN.md piece 5): with Link rows on, a change to structures of one
// segmentation goes to the structures of the same names in every other open segmentation made by the same network (the
// other study's row, the other acquisitions of this one), never to the phases of this one in time (they follow by their
// own hand-over). Matched by the network's own name for the structure (recommended; Ron's answer pending: this one place
// changes if he chooses the code).

/** An open segmentation as the match reads it: its id, the network that made it (none: matched with nothing), and its
 *  structures' numbers and names. */
export interface LinkSegmentation { segmentation: string; network?: string; structures: readonly { value: number; name: string }[] }

/** The structures of `labels`' names in every other segmentation of `id`'s network, not those in `skip` (its phases in
 *  time), each with its numbers there; none for a segmentation without a network. */
export function counterpartsOf(all: readonly LinkSegmentation[], id: string, labels: readonly number[], skip: readonly string[] = []): { segmentation: string; values: number[] }[] {
  const mine = all.find((x) => x.segmentation === id);
  if (!mine?.network) return [];
  const names = new Set(labels.map((v) => mine.structures.find((x) => x.value === v)?.name).filter((n): n is string => !!n));
  const out = new Set([id, ...skip]);
  return all.filter((x) => !out.has(x.segmentation) && x.network === mine.network)
    .map((x) => ({ segmentation: x.segmentation, values: x.structures.filter((s) => names.has(s.name)).map((s) => s.value) }))
    .filter((x) => x.values.length);
}

/** WHAT LINK SEGMENTATIONS CARRIES WITH A STRUCTURE'S VISIBILITY (2026-12-13; DECISIONS.md, "[2D] and [3D] on every row of All
 *  structures"): the structure's own switches in the slices and in 3D, from the structure of the same name in the
 *  segmentation changed (`from`), so the other row shows it in the same views; none (on) where `from` has no such name. */
export function switchesFor(from: readonly { name: string; visible2D?: boolean; visible3D?: boolean }[], to: readonly { value: number; name: string }[], value: number): { visible2D?: boolean; visible3D?: boolean } {
  const name = to.find((x) => x.value === value)?.name;
  const s = name === undefined ? undefined : from.find((x) => x.name === name);
  return s ? { visible2D: s.visible2D !== false, visible3D: s.visible3D !== false } : {};
}
