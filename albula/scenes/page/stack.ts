// ONE CONTRAST RUN AS ONE STACK (Two Studies, piece 4; STACK-PLAN.md in the records). Pure: which passes of a series form a
// run, and the run's voxels on one grid. Ron, 2026-12-11, 06:47 EST: acquisitions of one series taken one right after
// another (less than a minute apart), each reaching further down the body, form one stack; the later ones stay their
// own. 2026-12-06, 20:51: where two overlap, the lower pass (the abdomen), switchable. Display only: the passes stay as
// they are; the stack is made from them.

/** A pass as the rule needs it: its grid and its clock time. */
export interface StackPass {
  scan: string;
  dims: readonly [number, number, number];
  ijkToRAS: readonly number[];
  timeSec?: number;
  /** The voxels' type, when known: a pass joins only a run of the same type. */
  dtype?: string;
}

/** Less than this many seconds after the run's last pass. */
export const RUN_GAP_S = 60;
/** How close two grids' in-plane columns and origins must be, in mm. */
const SAME_MM = 0.01;
/** How close a pass's slices must lie to the run's lattice, in mm. */
const ON_LATTICE_MM = 0.05;

const col = (m: readonly number[], c: number) => [m[c], m[4 + c], m[8 + c]];
const near = (a: readonly number[], b: readonly number[], tol: number) => a.every((x, i) => Math.abs(x - b[i]) <= tol);

/** The S of each slice's center: the slices must be stacked along S (an axial scan); else nothing. */
function sOf(p: StackPass): { s0: number; step: number } | undefined {
  const k = col(p.ijkToRAS, 2);
  // The slice direction along S alone (an axial scan): a tilted gantry or a coronal series is not stacked.
  if (Math.abs(k[0]) > SAME_MM || Math.abs(k[1]) > SAME_MM || Math.abs(k[2]) < 1e-6) return undefined;
  return { s0: p.ijkToRAS[11], step: k[2] };
}
/** Lowest and highest slice center along S. */
function span(p: StackPass): [number, number] | undefined {
  const s = sOf(p);
  if (!s) return undefined;
  const a = s.s0, b = s.s0 + s.step * (p.dims[2] - 1);
  return [Math.min(a, b), Math.max(a, b)];
}

/** Can `next` join a run whose last pass is `last` and whose first is `first` (the lattice's)? */
export function joins(first: StackPass, last: StackPass, next: StackPass): boolean {
  if (last.timeSec === undefined || next.timeSec === undefined) return false;
  const dt = next.timeSec - last.timeSec;
  if (!(dt >= 0 && dt < RUN_GAP_S)) return false;
  // The same grid across: in-plane size, in-plane columns and in-plane origin.
  if (next.dims[0] !== first.dims[0] || next.dims[1] !== first.dims[1]) return false;
  if (!near(col(next.ijkToRAS, 0), col(first.ijkToRAS, 0), SAME_MM) || !near(col(next.ijkToRAS, 1), col(first.ijkToRAS, 1), SAME_MM)) return false;
  if (!near([next.ijkToRAS[3], next.ijkToRAS[7]], [first.ijkToRAS[3], first.ijkToRAS[7]], SAME_MM)) return false;
  const f = sOf(first), n = sOf(next), sl = span(last), sn = span(next);
  if (!f || !n || !sl || !sn) return false;
  // The same slice spacing (either direction of k): over the pass's whole length it may drift no more than ON_LATTICE_MM
  // (code critic of 2026-12-11, finding 13: 2.54 mm against 2.5 left two slices of the stack empty). Its slices need not lie
  // on the run's lattice: a pass off it is resampled onto it (stackVoxels; Ron, 2026-12-12, PD-1-Lung-00016: the Siemens
  // abdomen pass lies 1.4 mm off the chest pass's 2.5 mm lattice, and "yes, do it").
  if (Math.abs(Math.abs(n.step) - Math.abs(f.step)) * Math.max(1, next.dims[2] - 1) > ON_LATTICE_MM) return false;
  // Further down the body: both ends below the last pass's.
  if (!(sn[0] < sl[0] && sn[1] < sl[1])) return false;
  if (first.dtype && next.dtype && first.dtype !== next.dtype) return false;
  // No gap: its highest slice reaches the last pass's lowest, or the slice just under it.
  if (sn[1] < sl[0] - Math.abs(f.step) - ON_LATTICE_MM) return false;
  // TWO PHASES OF ONE REGION ARE NOT ONE RUN (critic of the plan, finding 5): the last pass, its lower part covered by
  // this one (the lower pass shows in an overlap), keeps at least a third of its length in the stack.
  const kept = Math.max(0, sl[1] - Math.max(sl[0], sn[1]) + Math.abs(f.step) * (sn[1] < sl[0] ? 1 : 0));
  return kept >= (sl[1] - sl[0] + Math.abs(f.step)) / 3;
}

/** THE RUNS OF A SERIES' PASSES: by clock time, each pass joining the run before it when it can (joins); runs of two or
 *  more, each its passes' scans from the top down. Passes with no clock time are never stacked. */
export function runsOf(passes: readonly StackPass[]): string[][] {
  const timed = passes.filter((p) => p.timeSec !== undefined).slice().sort((a, b) => a.timeSec! - b.timeSec!);
  const runs: StackPass[][] = [];
  for (const p of timed) {
    const run = runs.at(-1);
    if (run && joins(run[0], run[run.length - 1], p)) run.push(p);
    else runs.push([p]);
  }
  return runs.filter((r) => r.length > 1).map((r) => r.map((p) => p.scan));
}

type Voxels = Int16Array | Uint16Array | Uint8Array | Int8Array | Float32Array | Int32Array | Uint32Array;
type VoxelCtor = { new (n: number): Voxels };

/** A run's passes with their voxels (one type), from the top down as runsOf gives them. */
export interface StackInput extends StackPass { voxels: Voxels }

/** THE STACK'S GRID AND VOXELS: its slices from the highest to the lowest S (k down the body), the passes' in-plane grid;
 *  each slice from the lowest-reaching pass that has it ("lower", Ron's default) or the highest ("upper"). `from[k]` is
 *  the index (into `passes`) of the pass slice k came from. */
export function stackVoxels(passes: readonly StackInput[], overlap: "lower" | "upper" = "lower"): {
  dims: [number, number, number]; ijkToRAS: number[]; voxels: Voxels; from: Uint8Array;
} {
  const first = passes[0];
  const step = Math.abs(sOf(first)!.step);
  const spans = passes.map((p) => span(p)!);
  const top = Math.max(...spans.map((s) => s[1])), bottom = Math.min(...spans.map((s) => s[0]));
  const nk = Math.round((top - bottom) / step) + 1;
  const [nx, ny] = first.dims;
  const plane = nx * ny;
  const ctor = first.voxels.constructor as unknown as VoxelCtor;
  const voxels = new ctor(plane * nk);
  const from = new Uint8Array(nk);
  // Which pass serves each slice: in the order that makes the chosen one win (written last).
  const order = passes.map((_, i) => i).sort((a, b) => overlap === "lower" ? spans[b][0] - spans[a][0] : spans[a][0] - spans[b][0]);
  // Each slice of the stack's lattice a pass reaches: the pass's own slice when it lies on the lattice (within ON_LATTICE_MM),
  // else the two around it blended by distance (linear along S; display only, as the stack is: the passes stay as they are,
  // and the views read their values from the stack). An integer type is rounded.
  const round = !(first.voxels instanceof Float32Array);
  for (const i of order) {
    const p = passes[i], s = sOf(p)!, [lo, hi] = spans[i];
    const atTop = Math.ceil((top - hi) / step - 1e-6), atBottom = Math.floor((top - lo) / step + 1e-6);
    for (let at = Math.max(0, atTop); at <= Math.min(nk - 1, atBottom); at++) {
      const kf = (top - at * step - s.s0) / s.step;
      const k0 = Math.max(0, Math.min(p.dims[2] - 1, Math.floor(kf + 1e-6))), w = kf - k0;
      if (w * step <= ON_LATTICE_MM || k0 + 1 >= p.dims[2] || (1 - w) * step <= ON_LATTICE_MM) {
        const k = Math.max(0, Math.min(p.dims[2] - 1, Math.round(kf)));
        voxels.set(p.voxels.subarray(k * plane, (k + 1) * plane) as never, at * plane);
      } else {
        const a = p.voxels.subarray(k0 * plane, (k0 + 1) * plane), b = p.voxels.subarray((k0 + 1) * plane, (k0 + 2) * plane);
        for (let v = 0; v < plane; v++) { const x = a[v] * (1 - w) + b[v] * w; voxels[at * plane + v] = round ? Math.round(x) : x; }
      }
      from[at] = i;
    }
  }
  const m = [...first.ijkToRAS];
  // k runs down the body from the top slice: column 2 is (0, 0, -step), the origin's S the top.
  m[2] = 0; m[6] = 0; m[10] = -step; m[11] = top;
  return { dims: [nx, ny, nk], ijkToRAS: m, voxels, from };
}
