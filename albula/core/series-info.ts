// THE ONE READER OF A SERIES' INFORMATION (Albula version 2, step 7 piece 1; STEP-7.md, "What the core adds"). Page code.
// One medical rule: the phases of a heartbeat (heartbeatPhases, below), which the review of 2026-11-28 found here
// (qa/2026-11-28-review-1-core-and-modules.md, finding 5); where it belongs is part of the core's design plan.
//
// The Sequences module writes a series' information and its player into the core (core/kinds.ts, SERIES_INFO and
// SERIES_PLAYER); the views, the solid look, the lists and Load / Save read them here, one copy of each rule instead of a
// copy each (round 3 of the plan's critic). Reads only, without holds (core.peek: both kinds are small frozen copies).
//
// THE DISPLAY A SCAN IS DRAWN WITH (Ron, 2026-11-26, 21:58, "Yes, share"): a frame of a series is drawn with one display, the
// first frame's (the series' display); a scan that is no frame, with its own. The other frames' own display entries stay
// held, unused: each frame's scan names its display in what describes it (`refs.display`, core.ts loadScan) and a scan
// cannot be changed, so letting them go would leave the scan naming an entry that is gone; they hold a few numbers each
// (STEP-7.md, R4-7, R5-9).
//
// THE MEMBER FOR A FRAME (version 1's companionItem and memberAt, logic/sequences.ts:268-291 at the branch v1): the member
// with the same index value, else the latest earlier one (Slicer's default for a missing item keeps the previous), else the
// first. Used from piece 4; the rule is here so it is written once.

import type { Core } from "./core.ts";
import { SCAN, SERIES_INFO, type SeriesInfoData, type SeriesPlayerData } from "./kinds.ts";

/** A series a scan is a frame of: its information's entry, the information, its player's values, and the scan's place. */
export interface SeriesOf {
  id: string;
  info: Readonly<SeriesInfoData>;
  player: Readonly<SeriesPlayerData> | undefined;
  /** The scan's place among the frames, from 0. */
  at: number;
}

/** WHAT IS LOOKED UP OFTEN, KEPT PER CORE (the critic of piece 1, finding 6: the list of open scans asked each scan's series
 *  and display by walking every entry, 2 to 5 ms a call at 306 volumes, on the pointer's moves): which series each scan is
 *  a frame of, and each scan's own display; dropped when a scan or a series' information is added, renamed, released or
 *  changed. The player's values are read fresh each time (a small frozen copy). */
const kept = new WeakMap<Core, { series?: Map<string, string>; display?: Map<string, string | undefined>; members?: Map<string, { info: string; k: number; index: string }> }>();
function cache(core: Core) {
  let c = kept.get(core);
  if (!c) {
    const fresh = { } as { series?: Map<string, string>; display?: Map<string, string | undefined>; members?: Map<string, { info: string; k: number; index: string }> };
    c = fresh;
    kept.set(core, c);
    core.onListChange((_id, kind) => { if (kind === SCAN.name || kind === SERIES_INFO.name) { fresh.series = undefined; fresh.display = undefined; fresh.members = undefined; } });
    core.onChanged((_id, kind) => { if (kind === SERIES_INFO.name) { fresh.series = undefined; fresh.members = undefined; } });
  }
  return c;
}

/** The series `scan` is a frame of, or nothing (a scan of one volume, or with the Sequences module switched off). */
export function seriesOf(core: Core, scan: string): SeriesOf | undefined {
  const c = cache(core);
  if (!c.series) {
    c.series = new Map();
    for (const e of core.listOf(SERIES_INFO.name)) for (const f of core.peek<SeriesInfoData>(e.id)?.frames ?? []) c.series.set(f, e.id);
  }
  const id = c.series.get(scan);
  const info = id ? core.peek<SeriesInfoData>(id) : undefined;
  const at = info ? info.frames.indexOf(scan) : -1;
  return id && info && at >= 0 ? { id, info, player: core.peek<SeriesPlayerData>(info.player), at } : undefined;
}

/** The frame chosen's place in a series (0 when its player says none or is gone). */
export function chosenAt(s: Pick<SeriesOf, "info" | "player">): number {
  const f = s.player?.frame ?? 0;
  return Number.isInteger(f) && f >= 0 && f < s.info.frames.length ? f : 0;
}

/** THE SCAN TO SHOW FOR `scan`: the frame chosen of its series, or `scan` itself when it is no frame. Every view asked to
 *  show any frame of a series shows this one (STEP-7.md, R6-1). */
export function frameChosen(core: Core, scan: string): string {
  const s = seriesOf(core, scan);
  return s ? s.info.frames[chosenAt(s)] : scan;
}

/** Is `scan` the one to show (no frame of a series, or the frame chosen)? */
export function isShownFrame(core: Core, scan: string): boolean {
  return frameChosen(core, scan) === scan;
}

/** A scan's own display entry, as its description names it. */
export function ownDisplay(core: Core, scan: string): string | undefined {
  const c = cache(core);
  if (!c.display) c.display = new Map(core.listOf(SCAN.name).map((e) => [e.id, ((e.describe.refs as { display?: string[] } | undefined)?.display ?? [])[0]]));
  return c.display.get(scan);
}

/** THE DISPLAY `scan` IS DRAWN WITH: the series' (its first frame's) for a frame, else its own (above). */
export function drawnWith(core: Core, scan: string): string | undefined {
  const s = seriesOf(core, scan);
  return ownDisplay(core, s ? s.info.frames[0] : scan);
}

/** The frames of the series `scan` belongs to, or just `scan`. */
export function framesWith(core: Core, scan: string): readonly string[] {
  return seriesOf(core, scan)?.info.frames ?? [scan];
}

/** THE MEMBER FOR THE `sel`-th FRAME (version 1's memberAt): of `members` (each with its frame's index value), the one with
 *  the frame's index value, else the latest earlier, else the first; nothing for none. `indexValues`: the series' frames'
 *  index values, in order. */
export function memberAt<M extends { index: string }>(members: readonly M[], indexValues: readonly string[], sel: number): M | undefined {
  const order = new Map(indexValues.map((v, i) => [v, i]));
  const items = members.filter((m) => order.has(m.index)).sort((a, b) => order.get(a.index)! - order.get(b.index)!);
  if (!items.length) return undefined;
  let best = items[0];
  for (const it of items) if (order.get(it.index)! <= sel) best = it;
  return best;
}

// ── SEGMENTATIONS IN TIME (step 7 piece 4; version 1's companions, logic/sequences.ts:205-374 at the branch v1) ──────────

/** The companion a segmentation is a member of: its series' information, the companion's place, the member's index value. */
export interface MemberOf { info: string; series: Readonly<SeriesInfoData>; k: number; index: string; player: Readonly<SeriesPlayerData> | undefined }

export function memberOf(core: Core, segmentation: string): MemberOf | undefined {
  const c = cache(core);
  if (!c.members) {
    c.members = new Map();
    for (const e of core.listOf(SERIES_INFO.name)) {
      const info = core.peek<SeriesInfoData>(e.id);
      info?.companions.forEach((comp, k) => { for (const m of comp.members) c.members!.set(m.segmentation, { info: e.id, k, index: m.index }); });
    }
  }
  const m = c.members.get(segmentation);
  const series = m ? core.peek<SeriesInfoData>(m.info) : undefined;
  return m && series ? { ...m, series, player: core.peek<SeriesPlayerData>(series.player) } : undefined;
}

/** The member of companion `k` of a series for its `frame`-th frame (version 1's rule), or nothing for an empty one. */
export function memberForFrame(series: Readonly<SeriesInfoData>, k: number, frame: number): string | undefined {
  const comp = series.companions[k];
  return comp ? memberAt(comp.members, series.indexValues, frame)?.segmentation : undefined;
}

/** THE MEMBER ON SCREEN of `segmentation`'s companion, or `segmentation` itself when it is no member (version 1's shownMember:
 *  a button acts on the member shown when it is clicked, not the one shown when its row was drawn). */
export function shownMember(core: Core, segmentation: string): string {
  const m = memberOf(core, segmentation);
  if (!m) return segmentation;
  return memberForFrame(m.series, m.k, chosenAt({ info: m.series, player: m.player })) ?? segmentation;
}

/** Is `segmentation` drawn now: no member of a companion, or the member for the frame shown? (No other member of a
 *  companion is drawn: version 1's darkened members, the sixth lit one took the card down, 2026-09-13.) */
export function memberShown(core: Core, segmentation: string): boolean {
  return shownMember(core, segmentation) === segmentation;
}

/** A SERIES THAT PLAYS, whose frames are made ready ahead, on the card and in 3D (version 1's sequencePlays, logic/sequences.ts
 *  at the branch v1; step 7 piece 7): indexed by times in ms rising frame by frame (the beating heart's phases). Version 1's
 *  rule read only rising numbers, and version 1's own reason for it was to leave a diffusion scan's frames until they are
 *  shown (load-panel.ts:1256-1265 at v1: 102 images to the card at a load, "and nothing draws them"); but its labels'
 *  first number also calls a diffusion scan's "t 1 · b 0" and a resting-state fMRI's "1 of 488" rising (the critic of
 *  2026-11-28, piece 7, finding 4). So the index must also be a time, in ms (the unit the series' information gives only
 *  when its labels say ms). "213 #2" is no number. */
export function seriesPlays(info: Readonly<SeriesInfoData>): boolean {
  const idx = info.indexValues.map(Number);
  return info.indexType === "numeric" && info.indexUnit === "ms" && idx.length > 1 && idx.every((v, i) => Number.isFinite(v) && (i === 0 || v > idx[i - 1]));
}

/** THE PHASES OF A HEARTBEAT: a series indexed by its delays after the R-wave (the scanner gave them; the frames named "250
 *  ms"), each frame its own delay. AI segmentations runs on every frame of such a series by default (Ron, 2026-11-27, 14:25:
 *  "a heartbeat"); every other series, This frame. Not version 1's "plays" rule, which takes the first number of a label and
 *  called a diffusion scan's "t 1 · b 0" and a resting-state fMRI's 488 volumes series that play (the critic of 2026-11-27,
 *  AI every frame, finding 1). */
export function heartbeatPhases(info: Readonly<SeriesInfoData>): boolean {
  return info.indexName === "delay after R-wave" && info.indexValues.length > 1 && new Set(info.indexValues).size === info.indexValues.length;
}
