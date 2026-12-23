// THE SCANS DRAWN IN 3D AS THE BRIGHTEST VALUE ALONG EACH LINE OF SIGHT (Albula version 2, 2026-12-15, night; Ron: "a mip
// like volume rendering for the pet with LN as opaque structures would work for seeing where the segmentations are relative
// to the pet"). Page code, the core's, and nothing medical: a scan whose In 3D is "the maximum" (its display's look3D,
// IN3D_MAXIMUM) gets a MaxField (max-field.ts), which the 3D views draw beside the solid look's fields; the solid shapes
// drawn on such a scan are drawn whole in front of it (scene-renderer.ts; 2026-12-16). WHICH scans are offered the choice is the Scenes module's (today:
// a scan whose modality is PT); the core draws any scan given it.
//
// THE LOOK, for now one, fixed: black ink whose opacity rises with the value, from none at 0 to full at the scan's 99.9th
// percentile (its robust maximum: a few very bright voxels do not set the scale), on white (the 3D view draws white
// behind it whatever its background, core/views/three-d.ts; the nightly critic of 2026-12-15, finding 2): the inverted
// gray of a printed projection, dark where the value is high. (A scan whose 99.9th percentile is 0 or below: from its
// lowest value to its highest.) A MODULE MAY GIVE THE RANGE (max-range.ts; 2026-12-16): for a PET scan with SUV, the Scenes
// module gives SUV 0 to 5 in the scan's own values (Ron's answer of 2026-12-15); the range given is used, and a change of it
// draws the scan again.
//
// VALUES PAST THE CARD'S RANGE: the core keeps a scan on the card as 16-bit half-floats, held at 65,504 (core.ts texture).
// With the range's top at most 65,504 the core's texture is read: only values above the top are held, and they are drawn
// fully either way, so the picture is NEARLY the one the exact values give: between a held voxel and its neighbor the
// sampled value is lower than the exact ones give, so the edge of the hottest spots is drawn about a tenth of a voxel
// thinner (the PSMA PET's 947 voxels above 65,504; the nightly critic of 2026-12-15, finding 11). With the top above it, the scan's values divided by the
// top are put on the card in a texture of this look's own, for as long as it is drawn, and said once in the page's log.
//
// One writer: the scan's display (look3D) is written by whoever offers the choice, through the core; this only reads it.

import type { Core, Hold } from "../core.ts";
import { type DisplayData, type ScanData } from "../kinds.ts";
import { halfBits } from "../core.ts";
import { MaxField } from "./max-field.ts";
import { EDGE, HIDDEN, hiddenOnGrid, hideSpill, markEdges, maskKey, maximumMaskOf } from "./max-mask.ts";
import { maximumRangeOf } from "./max-range.ts";
import type { Field } from "../../steve/render/fields.ts";

/** A scan's In 3D drawn as the brightest value along each line of sight (kinds.ts look3D). */
export const IN3D_MAXIMUM = 4;
/** The share of a scan's voxels at or below the top of the range drawn (its robust maximum). */
export const TOP_FRACTION = 0.999;
/** The largest value a 16-bit half-float holds (core.ts halfBits). */
export const CARD_LARGEST = 65504;

/** A scan's values times `scale` as half-floats in a texture of the caller's own, its left-out voxels (`mask`, max-mask.ts)
 *  nothing and their border `mark` (negative): the projection of a scan with parts left out. */
export function maskedTexture(device: GPUDevice, d: ScanData, scale: number, mask: Uint8Array, mark: number): GPUTexture {
  const [nx, ny, nz] = d.dims;
  const tex = device.createTexture({ size: [nx, ny, nz], dimension: "3d", format: "r16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  const per = nx * ny, slab = Math.max(1, Math.min(nz, Math.floor((8 << 20) / (per * 2))));
  const h = new Uint16Array(per * slab), zero = halfBits(0), edge = halfBits(Math.max(-CARD_LARGEST, mark));
  for (let z = 0; z < nz; z += slab) {
    const depth = Math.min(slab, nz - z), at = z * per, count = depth * per;
    for (let i = 0; i < count; i++) {
      const m = mask[at + i];
      h[i] = m === EDGE ? edge : m === HIDDEN ? zero : halfBits(Math.max(-CARD_LARGEST, Math.min(CARD_LARGEST, d.voxels[at + i] * scale)));
    }
    device.queue.writeTexture({ texture: tex, origin: { x: 0, y: 0, z } }, h, { bytesPerRow: nx * 2, rowsPerImage: ny }, [nx, ny, depth]);
  }
  return tex;
}

/** A scan's values times `scale`, as half-floats, in a texture of the caller's own (written a slab of slices at a time):
 *  for a scan whose values pass the core's 65,504 (the projection here; the volume rendering, transfer-look.ts). */
export function scaledTexture(device: GPUDevice, d: ScanData, scale: number): GPUTexture {
  const [nx, ny, nz] = d.dims;
  const tex = device.createTexture({ size: [nx, ny, nz], dimension: "3d", format: "r16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  const per = nx * ny, slab = Math.max(1, Math.min(nz, Math.floor((8 << 20) / (per * 2))));
  const h = new Uint16Array(per * slab);
  for (let z = 0; z < nz; z += slab) {
    const depth = Math.min(slab, nz - z), at = z * per, count = depth * per;
    for (let i = 0; i < count; i++) h[i] = halfBits(d.voxels[at + i] * scale);
    device.queue.writeTexture({ texture: tex, origin: { x: 0, y: 0, z } }, h, { bytesPerRow: nx * 2, rowsPerImage: ny }, [nx, ny, depth]);
  }
  return tex;
}

const who = "the 3D maximum";

/** The value at `fraction` of the scan's voxels in order (the voxel at place floor(fraction x n) of them sorted, counting
 *  from 0), exactly, and the lowest and highest; values that are not numbers are left out. Three passes over the voxels and
 *  a sort of one bin of a 65,536-bin histogram: no copy of the scan. */
export function valueAtFraction(v: ArrayLike<number>, fraction: number): { value: number; lowest: number; highest: number } {
  let lo = Infinity, hi = -Infinity, n = 0;
  for (let i = 0; i < v.length; i++) { const x = v[i]; if (x !== x) continue; n++; if (x < lo) lo = x; if (x > hi) hi = x; }
  if (!n) return { value: NaN, lowest: NaN, highest: NaN };
  if (!(hi > lo)) return { value: lo, lowest: lo, highest: hi };
  const B = 65536, k = Math.min(n - 1, Math.floor(fraction * n)), f = B / (hi - lo);
  const count = new Float64Array(B);
  for (let i = 0; i < v.length; i++) { const x = v[i]; if (x !== x) continue; count[Math.min(B - 1, Math.floor((x - lo) * f))]++; }
  let b = 0, before = 0;
  while (before + count[b] <= k) { before += count[b]; b++; }
  const inBin = new Float64Array(count[b]);
  let m = 0;
  for (let i = 0; i < v.length; i++) { const x = v[i]; if (x !== x) continue; if (Math.min(B - 1, Math.floor((x - lo) * f)) === b) inBin[m++] = x; }
  inBin.sort();
  return { value: inBin[k - before], lowest: lo, highest: hi };
}

/** The range drawn: 0 to the 99.9th percentile; or, where that is 0 or below, the lowest to the highest value. */
export function rangeForMaximum(v: ArrayLike<number>): { range: [number, number]; highest: number } {
  const q = valueAtFraction(v, TOP_FRACTION);
  if (q.value > 0) return { range: [0, q.value], highest: q.highest };
  return { range: [q.lowest, q.highest > q.lowest ? q.highest : q.lowest + 1], highest: q.highest };
}

interface Drawn { scan: string; hold: Hold; field: MaxField; mask: string }

export class MaxLook {
  readonly #core: Core;
  readonly #device: GPUDevice;
  #drawn = new Map<string, Drawn>();
  #retired: MaxField[] = [];
  /** The range each scan is drawn with: the one a module gave (max-range.ts), or its own (0 to its 99.9th percentile,
   *  with its highest value). */
  #ranges = new Map<string, { range: [number, number]; highest?: number; given: boolean }>();
  #closed = false;
  #gen = 0;
  /** The scans whose field is being made now (an update waits for its texture), and how often each was forgotten: an
   *  update publishes a field only if its scan was not forgotten while it waited (the nightly critic of 2026-12-15,
   *  finding 5: a PET closed meanwhile stayed in the core, held by this look, and was drawn). */
  #making = new Set<string>();
  #forgotten = new Map<string, number>();
  /** Said once a scan, in the page's log: its values put on the card divided by its top (above the card's range). */
  onScaled?: (scan: string, top: number) => void;

  constructor(core: Core, device: GPUDevice) {
    this.#core = core;
    this.#device = device;
  }

  /** The scans that may be drawn, each with the display it is drawn with: those whose In 3D is IN3D_MAXIMUM are. True when
   *  the fields changed. */
  async update(list: readonly { scan: string; display: string | undefined }[]): Promise<boolean> {
    if (this.#closed) return false;
    const gen = ++this.#gen;
    const want = new Set(list.filter((x) => x.display && this.#core.peek<DisplayData>(x.display)?.look3D === IN3D_MAXIMUM).map((x) => x.scan));
    for (const scan of [...this.#ranges.keys()]) if (!list.some((x) => x.scan === scan)) this.#ranges.delete(scan); // closed
    let changed = false;
    for (const [scan, d] of [...this.#drawn]) {
      // Drawn and still wanted, on the range it should be: kept. A range a module gave, changed or taken away: drawn again.
      const given = maximumRangeOf(this.#core, scan)?.range, used = this.#ranges.get(scan);
      const same = given ? !!used?.given && used.range[0] === given[0] && used.range[1] === given[1] : !used?.given;
      // What is left out (max-mask.ts) changed: drawn again from a new masked copy.
      if (want.has(scan) && same && d.mask === maskKey(maximumMaskOf(this.#core, scan))) continue;
      if (!same) this.#ranges.delete(scan);
      this.#drawn.delete(scan);
      this.#retired.push(d.field);
      this.#core.release(d.hold);
      changed = true;
    }
    for (const scan of want) {
      if (this.#drawn.has(scan)) continue;
      const h = this.#core.use<ScanData>(scan, who);
      if (!h) continue;
      const forgotten = this.#forgotten.get(scan) ?? 0;
      this.#making.add(scan);
      const d = h.data;
      let r = this.#ranges.get(scan);
      const given = maximumRangeOf(this.#core, scan)?.range;
      if (!r || (given ? !(r.given && r.range[0] === given[0] && r.range[1] === given[1]) : r.given)) {
        r = given ? { range: [given[0], given[1]], given: true } : { ...rangeForMaximum(d.voxels), given: false };
        this.#ranges.set(scan, r);
      }
      let field: MaxField | undefined;
      const asked = maximumMaskOf(this.#core, scan), mask = this.#maskFor(d, asked);
      if (mask) {
        // PARTS LEFT OUT (max-mask.ts): a masked copy of the projection's own, its left-out voxels nothing, their border a
        // negative mark; the outline drawn where a line of sight runs along that border for longer than five voxels.
        const most = Math.max(Math.abs(r.range[0]), Math.abs(r.range[1]), 1e-12);
        const scale = most > CARD_LARGEST ? 1 / most : 1;
        const mark = -Math.max(most * scale, 1e-6);
        // A scan with values below 0 would read as the border mark: no outline then, only the parts left out (the build's
        // critic, finding 12; a PET has none).
        let lowest = Infinity;
        for (let i = 0; i < d.voxels.length; i++) if (d.voxels[i] < lowest) lowest = d.voxels[i];
        const outlined = lowest >= 0;
        const m = d.ijkToRAS, voxel = Math.min(...[0, 1, 2].map((c) => Math.hypot(m[c], m[4 + c], m[8 + c]))); // the smallest spacing
        field = new MaxField({ texture: maskedTexture(this.#device, d, scale, mask, outlined ? mark : 0), dims: d.dims, ijkToRAS: d.ijkToRAS, range: r.range, scale, owned: true, edge: outlined ? 5 * voxel : 0 });
      } else if (r.range[1] <= CARD_LARGEST && r.range[0] >= -CARD_LARGEST) {
        const tex = await this.#core.texture(h.hold, this.#device);
        if (tex) field = new MaxField({ texture: tex, dims: d.dims, ijkToRAS: d.ijkToRAS, range: r.range });
      } else {
        const scale = 1 / Math.max(Math.abs(r.range[0]), Math.abs(r.range[1]));
        field = new MaxField({ texture: this.#scaledTexture(d, scale), dims: d.dims, ijkToRAS: d.ijkToRAS, range: r.range, scale, owned: true });
        this.onScaled?.(scan, r.range[1]);
      }
      this.#making.delete(scan);
      // STILL WANTED (CONSTRAINTS.md, the memory rule, part 3): not forgotten (being closed) while the texture was made, the
      // look not closed nor asked again, the scan not drawn by another update meanwhile.
      const stillWanted = (this.#forgotten.get(scan) ?? 0) === forgotten;
      this.#forgotten.delete(scan); // read: an update started later counts from 0 again
      if (!field || !stillWanted || gen !== this.#gen || this.#closed || this.#drawn.has(scan)) { field?.destroy(); this.#core.release(h.hold); continue; }
      // The ask is remembered as asked, made or not (its label map not held: drawn whole, and not made again at every update
      // until the ask changes; the build's critic, finding 3).
      this.#drawn.set(scan, { scan, hold: h.hold, field, mask: maskKey(asked) });
      changed = true;
    }
    return changed;
  }

  /** The mask a module asked for scan data `d` (max-mask.ts), made from its segmentation as the core holds it now; none when
   *  nothing is asked or the segmentation is not held (then the scan is drawn whole). Its time measured in the page's
   *  record. */
  #maskFor(d: ScanData, asked: ReturnType<typeof maximumMaskOf>): Uint8Array | undefined {
    if (!asked) return undefined;
    const g = this.#core.use<{ dims: [number, number, number]; ijkToRAS: number[]; layers: readonly Uint8Array[] }>(asked.labelMap, who);
    if (!g) return undefined;
    try {
      const t0 = performance.now();
      // The labels found once, grown as each part asks: the margin; the faint zone's; the labels themselves and the blur's zone.
      const { faint, spill } = asked;
      const sets = hiddenOnGrid(d.dims, d.ijkToRAS, g.data, asked.labels, [asked.grow, ...(faint ? [faint.grow] : []), ...(spill ? [0, spill.grow] : [])], asked.keep ?? []);
      const inner = sets[0];
      let next = 1;
      if (faint) {
        // THE FAINT ZONE (max-mask.ts MaximumMask faint): out to its wider margin, left out only where the value is below its
        // level.
        const outer = sets[next++], below = faint.below;
        for (let i = 0; i < inner.length; i++) if (!inner[i] && outer[i] && d.voxels[i] < below) inner[i] = HIDDEN;
      }
      // THE BLUR OF THE PARTS' OWN VALUES (max-mask.ts MaximumMask spill, hideSpill).
      if (spill) hideSpill(d.dims, d.ijkToRAS, d.voxels, sets[next], sets[next + 1], inner, spill);
      // The border drawn around what is left out in the end.
      const m = markEdges(d.dims, inner);
      performance.measure("albula: a projection's parts left out", { start: t0 });
      return m;
    } finally { this.#core.release(g.hold); }
  }

  /** The scan's values times `scale`, as half-floats, in a texture of this look's own. */
  #scaledTexture(d: ScanData, scale: number): GPUTexture {
    return scaledTexture(this.#device, d, scale);
  }

  /** A scan being closed: its field let go of now (its hold would keep the scan), destroyed at the next settle; a field
   *  being made for it is not published (its update lets go of the scan when the texture comes). True when it was drawn or
   *  being made: the 3D look is to be taken again. */
  forget(scan: string): boolean {
    this.#ranges.delete(scan);
    const making = this.#making.has(scan);
    if (making) this.#forgotten.set(scan, (this.#forgotten.get(scan) ?? 0) + 1);
    const d = this.#drawn.get(scan);
    if (!d) return making;
    this.#drawn.delete(scan);
    this.#retired.push(d.field);
    this.#core.release(d.hold);
    return true;
  }

  /** The fields drawn now, in the order the scans were first drawn. */
  fields(): MaxField[] {
    return [...this.#drawn.values()].map((d) => d.field);
  }

  /** The scan a field draws, or none (a field not of this look). */
  scanOf(f: Field): string | undefined {
    for (const d of this.#drawn.values()) if (d.field === f) return d.scan;
    return undefined;
  }

  /** The range a scan is drawn with, in its own values; whether a module gave it; with its highest value when it is the
   *  scan's own (for the tests, the log and the warnings). */
  rangeOf(scan: string): { range: [number, number]; highest?: number; given: boolean } | undefined {
    return this.#ranges.get(scan);
  }

  /** THE CARD MEMORY OF ITS OWN (the nightly critic of 2026-12-15, finding 12: "the memory check still names every
   *  copy"): the textures made for scans past 65,504, drawn or waiting to be destroyed, in bytes; the core's own textures
   *  are in the core's ledger. Counted with the 3D look's (views.ts solidBytes). */
  bytes(): number {
    return [...[...this.#drawn.values()].map((d) => d.field), ...this.#retired].reduce((n, f) => n + f.bytes(), 0);
  }

  /** Destroys what the last updates took away: call once the views draw with the fields given now. */
  settle(): void {
    for (const f of this.#retired) f.destroy();
    this.#retired = [];
  }

  close(): void {
    this.#closed = true;
    this.#forgotten.clear();
    for (const d of this.#drawn.values()) { this.#retired.push(d.field); this.#core.release(d.hold); }
    this.#drawn.clear();
    this.settle();
  }
}
