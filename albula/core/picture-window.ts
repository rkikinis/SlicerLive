// A SCOUT PICTURE'S STARTING WINDOW, FROM ITS OWN HISTOGRAM (Albula version 2; Ron, 2026-12-11: "the two scout views have
// different w/L I like the one in the upper row"; "for the scouts you might want to compare the histograms"; "scout: yes to
// your recommendation"). A scanner's scout (GE's scout, Siemens' topogram) is in units of its own, and the window its file
// carries does not follow them: PD-1-Lung-00011's two studies both say width 500, center 50, and one scout looks right,
// the other washed out. So a picture's window is set so that ITS BODY SHOWS IN THE GRAYS THE REFERENCE SCOUT'S BODY SHOWS
// IN: the look Ron chose (study 2007-07-28's frontal scout at the files' window).
//
// How: the background (air) is told from the body by the threshold that best splits the histogram in two (Otsu's); the
// body's values at fixed percentiles are then laid on the grays the reference body shows at those percentiles, by the
// straight line that fits best (least squares): its slope is the window's width, its start the window's dark end. Display
// only: no voxel changes, and the person's own window and level is one drag away.
//
// ONLY WHERE THE FILES' WINDOW FAILS (the UI critic of 2026-12-11, finding 3; HOW-RON-WORKS, "Robust for blind use": a
// correction checks itself): on three Siemens topograms the files' window was right and this one turned a third of the
// picture black. So the caller (zarr-copy.ts) uses it only for a projection picture (frontal or lateral, not a single
// axial slice) whose files' window washes it out: more than a hundredth of the picture above the window's bright end
// (`washedOut`), or with no window in the files. Every other picture keeps the files' window.
//
// Pure: no core, no page; tested on the real scouts (scenes/page/picture-window.test.ts).

/** The reference look: the gray (0 black to 1 white) the reference scout's body shows at each percentile of its body's
 *  values. Measured on PD-1-Lung-00011, study 2007-07-28, the frontal scout, at width 500 and center 50 (the tool that
 *  made it: scenes/page/picture-window.test.ts, "the reference"). */
export const REFERENCE: readonly (readonly [percentile: number, gray: number])[] = [
  [0.05, -0.026], [0.1, 0.018], [0.2, 0.108], [0.3, 0.184], [0.4, 0.244], [0.5, 0.302], [0.6, 0.366], [0.7, 0.42], [0.8, 0.472],
  [0.9, 0.542], [0.95, 0.598], [0.99, 0.682],
];

const BINS = 4096;

/** The threshold that best splits the values in two groups (Otsu's, on a histogram of 4096 steps from the lowest to the
 *  highest value). */
export function splitInTwo(values: ArrayLike<number>): number | undefined {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < values.length; i++) { const v = values[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!(hi > lo)) return undefined;
  const h = new Float64Array(BINS), k = (BINS - 1) / (hi - lo);
  for (let i = 0; i < values.length; i++) h[Math.round((values[i] - lo) * k)]++;
  let total = 0;
  for (let b = 0; b < BINS; b++) total += b * h[b];
  let w0 = 0, sum0 = 0, best = -1, at = 0;
  for (let b = 0; b < BINS - 1; b++) {
    w0 += h[b]; sum0 += b * h[b];
    const w1 = values.length - w0;
    if (!w0 || !w1) continue;
    const d = sum0 / w0 - (total - sum0) / w1, between = w0 * w1 * d * d;
    if (between > best) { best = between; at = b; }
  }
  return lo + (at + 0.5) / k;
}

/** The values above `above` at the percentiles asked (0 to 1), by a histogram of 4096 steps. */
export function bodyPercentiles(values: ArrayLike<number>, above: number, percentiles: readonly number[]): number[] | undefined {
  let hi = -Infinity, n = 0;
  for (let i = 0; i < values.length; i++) { const v = values[i]; if (v > above) { n++; if (v > hi) hi = v; } }
  if (!n || !(hi > above)) return undefined;
  const h = new Float64Array(BINS), k = (BINS - 1) / (hi - above);
  for (let i = 0; i < values.length; i++) { const v = values[i]; if (v > above) h[Math.round((v - above) * k)]++; }
  const out: number[] = [];
  let b = 0, seen = h[0];
  for (const p of [...percentiles].sort((x, y) => x - y)) {
    const want = p * n;
    while (seen < want && b < BINS - 1) seen += h[++b];
    out.push(above + b / k);
  }
  return out;
}

/** THE WINDOW that shows a picture's body in the reference's grays; none for a picture with no two groups of values, too
 *  little body (under a hundredth of it), or no sensible fit (the caller keeps the window it had). */
export function pictureWindow(values: ArrayLike<number>, reference: readonly (readonly [number, number])[] = REFERENCE): { window: number; level: number } | undefined {
  if (reference.length < 2 || values.length < 100) return undefined;
  const split = splitInTwo(values);
  if (split === undefined) return undefined;
  let body = 0;
  for (let i = 0; i < values.length; i++) if (values[i] > split) body++;
  if (body < values.length / 100) return undefined;
  const v = bodyPercentiles(values, split, reference.map(([p]) => p));
  if (!v) return undefined;
  // value = dark end + width x gray, fitted over the reference's points.
  const g = reference.map(([, gray]) => gray), n = g.length;
  const mg = g.reduce((a, b) => a + b, 0) / n, mv = v.reduce((a, b) => a + b, 0) / n;
  let sgg = 0, sgv = 0;
  for (let i = 0; i < n; i++) { sgg += (g[i] - mg) * (g[i] - mg); sgv += (g[i] - mg) * (v[i] - mv); }
  const width = sgv / sgg;
  if (!(width > 0) || !Number.isFinite(width)) return undefined;
  const dark = mv - width * mg;
  return { window: Math.round(width), level: Math.round(dark + width / 2) };
}

/** The part of a picture (0 to 1) brighter than a window's bright end: shown plain white, its detail lost. */
export function washedOut(values: ArrayLike<number>, window: number, level: number): number {
  const top = level + window / 2;
  let n = 0;
  for (let i = 0; i < values.length; i++) if (values[i] > top) n++;
  return values.length ? n / values.length : 0;
}
/** How much of a picture may be washed out before the files' window is taken to fail. */
export const WASHED_OUT = 0.01;

