// VERSION 1'S RULES OF A SERIES IN TIME (Albula version 2, step 7, 2026-11-26; Ron, 16:02: "no change of the interface and
// functionality just adaptation to the new architecture"; STEP-7.md, piece 1). Copied unchanged from version 1's
// logic/sequences.ts at the branch v1 (2f03a08): its pure rules only (the frames' index values, their times, real-time playback,
// the share of a heartbeat), with the types they use; whether a series plays is the core's, and changed (core/series-info.ts
// seriesPlays: the index must also be a time in ms; step 7 piece 7); version 1's scene-node code is replaced by the
// core's two kinds (STEP-7.md, "The design"). `FrameTiming` is version 1's (logic/readers/dicom-series.ts), as the working
// copies keep it (database/server/convert.ts). Nothing medical beyond what the scanner said of each frame.

/** When a frame IS, as far as the scanner said (version 1's logic/readers/dicom-series.ts FrameTiming, its fields used here). */
export interface FrameTiming {
  index: number;
  count: number;
  label: string;
  bpm?: number;
  delayMs?: number;
  timeSec?: number;
}

/** One frame: its index value (the label's number), its image node, and WHEN it is, in seconds. */
export interface SequenceItem { index: string; node: string; time?: number }

/**
 * Playing at the TRUE rate. A gated cardiac sequence's frames sit at their R-wave delays inside
 * one heartbeat (60 / bpm seconds), so a loop is one beat: the frames go by at their delays and the
 * last one holds until the next R-wave. A clock sequence (bolus monitoring: one slice every 0.9 s)
 * loops over its acquisition times plus one more gap at the end.
 */
export interface RealTimeSchedule {
  kind: "cardiac" | "clock";
  /** Seconds from the start of the loop, one per frame, ascending. */
  times: number[];
  /** Seconds one loop takes. */
  period: number;
  bpm?: number;
}

/** The schedule a sequence node supports, or null when the scanner did not say when its frames are. */
export function realTimeSchedule(seq: { items?: SequenceItem[]; heartRateBpm?: number } | undefined): RealTimeSchedule | null {
  const items = seq?.items ?? [];
  if (items.length < 2 || items.some((it) => typeof it.time !== "number" || !Number.isFinite(it.time))) return null;
  const times = items.map((it) => it.time as number);
  if (times.some((t, i) => i > 0 && t < times[i - 1])) return null;
  const bpm = seq?.heartRateBpm;
  if (bpm && bpm > 0) {
    const period = 60 / bpm;
    return times[times.length - 1] < period ? { kind: "cardiac", times, period, bpm } : null;
  }
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const gap = gaps[Math.floor(gaps.length / 2)] || 1;
  return { kind: "clock", times, period: times[times.length - 1] + gap };
}

/** Which frame is due `elapsed` seconds into real-time playback: the latest whose time has come, the last one before the loop's first. */
export function frameAtElapsed(s: RealTimeSchedule, elapsed: number): number {
  const phase = elapsed - Math.floor(elapsed / s.period) * s.period;
  let k = -1;
  // 1e-6 s of slack: the times were divided out of milliseconds and the modulo above is not exact.
  for (let i = 0; i < s.times.length; i++) if (s.times[i] <= phase + 1e-6) k = i;
  return k < 0 ? s.times.length - 1 : k;
}

/** "36 % of R-R at 86 bpm", for a cardiac frame; empty when the sequence is not one. */
export function heartbeatFraction(seq: { heartRateBpm?: number } | undefined, item: SequenceItem | undefined): string {
  const bpm = seq?.heartRateBpm;
  if (!bpm || !item || typeof item.time !== "number") return "";
  return `${Math.round((item.time / (60 / bpm)) * 100)} % of R-R at ${bpm} bpm`;
}

/** The numeric value a frame label carries ("250 ms" -> 250), or its ordinal when it has none. */
export function indexOf(label: string, ordinal: number): { value: string; numeric: boolean } {
  const m = /(-?\d+(?:\.\d+)?)/.exec(label);
  return m ? { value: m[1], numeric: true } : { value: String(ordinal), numeric: false };
}

/**
 * A frame's time in seconds for the sequence node: the R-wave delay when the frame has one (a
 * cardiac phase), else seconds since the first frame's acquisition (a clock sequence). Nothing when
 * the scanner said neither, and the sequence then has no real-time schedule.
 */
export function frameTime(timing: FrameTiming[] | undefined, i: number): { time?: number } {
  const t = timing?.[i];
  if (!t) return {};
  if (typeof t.delayMs === "number") return { time: t.delayMs / 1000 };
  const first = timing?.find((x) => typeof x.timeSec === "number")?.timeSec;
  if (typeof t.timeSec === "number" && typeof first === "number") return { time: Math.round((t.timeSec - first) * 1000) / 1000 };
  return {};
}

// Whether a series plays (version 1's sequencePlays) is the core's: core/series-info.ts seriesPlays (step 7 piece 7), read
// by the views and the opening alike.

