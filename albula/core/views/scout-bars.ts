// THE SCOUT'S BARS (Two Studies; TWO-ROWS-PLAN.md piece 3). Decided 2026-12-07: each acquisition's start and end drawn on
// the scout, as vertical bars on top of the picture, with a switch to hide them ("The vertical bars for the different blocks
// could be on top of the scout, if you can turn them off"); drawn as the mockup drew them (mockups/multi-pass-ct-v3-
// 2026-12-07.html: 14 px wide, light, its scan time written along it). Ron, 2026-12-11: "remember our discussion of using
// the bars in the scout to navigate which series is displayed": a click on a bar shows that pass in the row's views.
// The geometry here; the drawing and the click are the views' (views.ts).

import { facing } from "../plane.ts";
/** A pass of the row's series: the scan, how it is drawn, its name and label (its scan time), and the stretch of the body
 *  it covers along the patient's long axis (S, in mm: its voxel centers' lowest and highest). */
export interface Pass { scan: string; display: string; name: string; label: string; lo: number; hi: number; timeSec?: number }

/** TIMES COUNTED FROM THE FIRST PASS (Ron, 2026-12-07, 07:44: "an option to switch on the timing relative to the first
 *  acquisition, that would make it easier to map to help about phases"; 08:07: from the first scan with contrast, "and say
 *  so"; 2026-12-11: "it would be good to switch between the two"). The files carry no injection time, so the count starts
 *  at the series' first pass (in a series of passes, the first one after the injection). The first pass of a series and
 *  its clock label; none when fewer than two passes have a clock time (nothing to count between). */
export function firstPass<P extends { timeSec?: number; label: string }>(passes: readonly P[]): P | undefined {
  const timed = passes.filter((p) => typeof p.timeSec === "number" && Number.isFinite(p.timeSec));
  if (timed.length < 2) return undefined;
  return timed.reduce((a, b) => b.timeSec! < a.timeSec! ? b : a);
}

/** Seconds from `first` to `t` (seconds since midnight, as the copies keep them), rounded to the whole second after
 *  subtracting: 10:10:10.35 after 10:09:34.93 is 35 (35.4 s), not 36 as the clock labels' whole seconds would say
 *  (TRACKING-LIST 70; the 12-11 row header critic, finding 11); a run across midnight counted across it (the time-of-day
 *  difference taken within half a day either way: critic of 12-11, finding 7). */
export function secondsAfter(t: number, first: number): number {
  let d = t - first;
  if (d > 43200) d -= 86400;
  if (d <= -43200) d += 86400;
  return Math.round(d);
}

/** A NAME WITH ITS CLOCK TIME COUNTED (the views' names with the switch on): the clock time in it, the last place it
 *  appears, replaced by the counted time ("CT · 10:10:10" → "CT · +35 s"; "CT · 10:09:34, 1 of 3" → "CT · +0 s, 1 of
 *  3"); a name without it (renamed in Scenes) keeps itself, the counted time after it (12-07 critic, answer 5). */
export function countedName(name: string, clock: string, counted: string): string {
  const at = clock ? name.lastIndexOf(clock) : -1;
  return at >= 0 ? name.slice(0, at) + counted + name.slice(at + clock.length) : `${name} · ${counted}`;
}

/** A time after (or before) the first pass as people say it, in whole seconds: "+0 s", "+35 s", "+2 min 48 s",
 *  "+3 min", "−2 min 8 s" (the 12-07 mockup's words). */
export function afterFirst(seconds: number): string {
  const t = Math.round(seconds), sign = t < 0 ? "\u2212" : "+", a = Math.abs(t), m = Math.floor(a / 60), s = a % 60;
  return sign + (m ? `${m} min${s ? ` ${s} s` : ""}` : `${s} s`);
}

/** The lowest and highest S of a grid's voxel centers (its eight corners; `ijkToRAS` row-major 4 x 4). */
export function sRange(dims: readonly number[], ijkToRAS: readonly number[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const i of [0, dims[0] - 1]) for (const j of [0, dims[1] - 1]) for (const k of [0, dims[2] - 1]) {
    const s = ijkToRAS[8] * i + ijkToRAS[9] * j + ijkToRAS[10] * k + ijkToRAS[11];
    lo = Math.min(lo, s); hi = Math.max(hi, s);
  }
  return [lo, hi];
}

/** A bar as drawn: its pass and its rectangle, in CSS pixels from the view's top left. */
export interface Bar { pass: Pass; x: number; y: number; w: number; h: number }

export const BAR = { width: 14, gap: 4, left: 6 } as const;

/** Where each pass's bar lies in a view `w` by `h` CSS pixels, whose S at (u, v) (each 0 to 1 across it) is
 *  s00 + u dSu + v dSv; side by side from the left, in the order given. None when the view does not run along S (an axial
 *  view). */
export function barsIn(passes: readonly Pass[], s00: number, dSu: number, dSv: number, w: number, h: number): Bar[] {
  if (Math.abs(dSv) < 1e-6 || w <= 0 || h <= 0) return [];
  return passes.map((pass, i) => {
    const x = BAR.left + i * (BAR.width + BAR.gap), u = (x + BAR.width / 2) / w;
    const yOf = (s: number) => ((s - s00 - u * dSu) / dSv) * h;
    const a = yOf(pass.lo), b = yOf(pass.hi);
    return { pass, x, y: Math.min(a, b), w: BAR.width, h: Math.abs(b - a) };
  });
}

/** The bar under a point (CSS pixels), with a little room around each: the first that holds it; none. */
export function barAt(bars: readonly Bar[], x: number, y: number, room = 3): Bar | undefined {
  return bars.find((b) => x >= b.x - room && x <= b.x + b.w + room && y >= b.y - room && y <= b.y + b.h + room);
}

/** WHERE A STACK'S PASSES OVERLAP (the Overlap switch; mockups/overlap-button-2026-12-11.html; Ron, 2026-12-11, "yes,
 *  build it as drawn"): each stretch of S two passes next to each other share, from the top down, and the pass a slice
 *  there shows (`choice`: the lower, as a stack opens, or the upper) and the other. Two passes that share one slice only
 *  (study 2's abdomen and pelvis at -475 mm) do not overlap: their ends less than half a slice apart. `step` is a pass's
 *  slice spacing along S. */
export interface Overlap<P> { lo: number; hi: number; shown: P; other: P }
export function overlapsOf<P extends { lo: number; hi: number; step: number }>(parts: readonly P[], choice: "lower" | "upper"): Overlap<P>[] {
  const top = [...parts].sort((a, b) => b.hi - a.hi);
  const out: Overlap<P>[] = [];
  for (let i = 0; i + 1 < top.length; i++) {
    const u = top[i], l = top[i + 1];
    if (l.hi - u.lo <= Math.max(u.step, l.step) / 2) continue;
    out.push({ lo: u.lo, hi: l.hi, shown: choice === "lower" ? l : u, other: choice === "lower" ? u : l });
  }
  return out;
}

/** Whether a view whose S runs from `sMin` to `sMax` across it (one value for an axial view: its slice) shows part of an
 *  overlap. */
export function showsOverlap(sMin: number, sMax: number, o: { lo: number; hi: number }): boolean {
  return sMax >= o.lo && sMin <= o.hi;
}

// Which way a one-picture scan looks (`facing`) is plain geometry, in core/plane.ts since 2026-12-12 (CORE-DESIGN-PLAN.md,
// seventh draft, piece C2; the slim-core review, finding 7: the core's reader of working copies imported it from here).

/** THE SCOUT SHOWN WHEN A SERIES OF SCOUTS IS OPENED (Ron, 2026-12-11: "I would prefer frontal/coronal for both, if
 *  available"): when every scan opened is one picture, the first frontal one; else (or with none frontal) the first, as
 *  before. */
export function shownFirst<S extends { dims: readonly number[]; ijkToRAS: readonly number[] }>(scans: readonly S[]): S | undefined {
  const pictures = scans.length > 1 && scans.every((s) => s.dims.some((d) => d === 1));
  return (pictures ? scans.find((s) => facing(s.dims, s.ijkToRAS) === "frontal") : undefined) ?? scans[0];
}

