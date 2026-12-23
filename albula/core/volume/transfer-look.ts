// THE SCANS DRAWN SEE-THROUGH IN 3D THROUGH THEIR TRANSFER FUNCTIONS (Albula version 2, 2026-12-16; Ron: "Please port the
// volume rendering module from v1, so I could play with transfer functions"; VOLUME-RENDERING-PORT.md). Page code, the
// core's, and nothing medical: a scan whose In 3D is Volume (its display's look3D, IN3D_VOLUME) gets a TransferField
// (transfer-field.ts), which the 3D views draw beside the solid look's and the projections' fields. Version 1's volume
// rendering manager (render/livescene.ts at the branch v1): a field per scan rendered, each with its own transfer function,
// several at once. Its segmentations are not drawn in 3D while the scan is (version 1's "volume" look, render/look3d.ts:
// "its segmentations not drawn in 3D"; core/solid/solid-look.ts leaves them out).
//
// WHICH scans are offered Volume is the offering module's (the Scenes list, the Volume Rendering module); WHAT CURVE is the
// scan's display's, else the starting one (transfer.ts). A change of the curve, the light or the span is sent to the field
// in place (no new field, nothing built again); a new field only when a scan comes or goes.
//
// One writer: the scan's display is written by the modules, through the core; this only reads it.

import type { Core, Hold } from "../core.ts";
import type { DisplayData, ScanData } from "../kinds.ts";
import type { Field } from "../../steve/render/fields.ts";
import { TransferField } from "./transfer-field.ts";
import { lutOf, opacityUnit, type Transfer, transferOf, valuesOf } from "./transfer.ts";
import { CARD_LARGEST, scaledTexture } from "./max-look.ts";

/** A scan's In 3D drawn see-through through its transfer function (kinds.ts look3D 2, "Volume"). */
export const IN3D_VOLUME = 2;

const who = "the 3D volume rendering";

interface Drawn { scan: string; hold: Hold; data: Readonly<ScanData>; field: TransferField; lut: string; light: string }

export class TransferLook {
  readonly #core: Core;
  readonly #device: GPUDevice;
  #drawn = new Map<string, Drawn>();
  #retired: TransferField[] = [];
  #closed = false;
  #gen = 0;
  /** The scans whose field is being made now, and how often each was forgotten meanwhile (max-look.ts, the same rule: an
   *  update publishes a field only if its scan was not closed while it waited for the texture). */
  #making = new Set<string>();
  #forgotten = new Map<string, number>();

  constructor(core: Core, device: GPUDevice) {
    this.#core = core;
    this.#device = device;
  }

  /** The scans that may be drawn, each with the display it is drawn with: those whose In 3D is IN3D_VOLUME are. Their
   *  curves are sent to their fields as they are now. True when the fields changed (a scan came or went). */
  async update(list: readonly { scan: string; display: string | undefined }[]): Promise<boolean> {
    if (this.#closed) return false;
    const gen = ++this.#gen;
    const displayOf = new Map<string, DisplayData>();
    for (const x of list) {
      const d = x.display ? this.#core.peek<DisplayData>(x.display) : undefined;
      if (d?.look3D === IN3D_VOLUME) displayOf.set(x.scan, d);
    }
    let changed = false;
    for (const [scan, d] of [...this.#drawn]) {
      const shown = displayOf.get(scan);
      if (shown) { this.#follow(d, shown); continue; }
      this.#drawn.delete(scan);
      this.#retired.push(d.field);
      this.#core.release(d.hold);
      changed = true;
    }
    for (const [scan, display] of displayOf) {
      if (this.#drawn.has(scan)) continue;
      const h = this.#core.use<ScanData>(scan, who);
      if (!h) continue;
      const forgotten = this.#forgotten.get(scan) ?? 0;
      this.#making.add(scan);
      const tex = await this.#core.texture(h.hold, this.#device);
      this.#making.delete(scan);
      const stillWanted = (this.#forgotten.get(scan) ?? 0) === forgotten;
      this.#forgotten.delete(scan);
      if (!tex || !stillWanted || gen !== this.#gen || this.#closed || this.#drawn.has(scan)) { this.#core.release(h.hold); continue; }
      // As the display is now (it may have changed while the texture was made).
      const now = list.find((x) => x.scan === scan)?.display;
      const t = transferOf(this.#core, scan, h.data, (now ? this.#core.peek<DisplayData>(now) : undefined) ?? display);
      const lut = lutOf(t);
      // VALUES PAST THE CARD'S 65,504 (the core's copy holds them at 65,504; a PET in Bq/mL; the compliance check of
      // 2026-12-16, finding 6): a texture of this field's own, the values brought down by one factor to just under it (kept
      // near their size, for the lighting's gradients), the span the same; every other scan reads the core's copy.
      const [lo, hi] = valuesOf(h.data), most = Math.max(Math.abs(lo), Math.abs(hi));
      const scale = most > CARD_LARGEST ? (CARD_LARGEST * 0.99) / most : 1;
      const own = scale !== 1 ? scaledTexture(this.#device, h.data, scale) : undefined;
      const field = new TransferField(this.#device, { texture: own ?? tex, dims: h.data.dims, ijkToRAS: h.data.ijkToRAS, lut, span: t.span, light: t.light, unit: opacityUnit(h.data.ijkToRAS), ...(own ? { scale, owned: true } : {}) });
      this.#drawn.set(scan, { scan, hold: h.hold, data: h.data, field, lut: JSON.stringify([t.colors, t.opacities, t.span]), light: t.light.join(",") });
      changed = true;
    }
    return changed;
  }

  /** A drawn scan's curve, light and span as its display says them now: sent to its field when they changed. */
  #follow(d: Drawn, display: DisplayData): void {
    // The scan as held (a scan does not change; its hold keeps it).
    const t = transferOf(this.#core, d.scan, d.data, display);
    const lut = JSON.stringify([t.colors, t.opacities, t.span]), light = t.light.join(",");
    if (lut !== d.lut) { d.field.setTransfer(lutOf(t), t.span); d.lut = lut; }
    if (light !== d.light) { d.field.setLight(t.light); d.light = light; }
  }

  /** Draws scan `scan` through `t` until its own curve is sent again (a picture through another curve, transfer-preview.ts):
   *  false when it is not drawn. The next update, or `restore`, puts its display's curve back. */
  showFor(scan: string, t: Pick<Transfer, "colors" | "opacities" | "span" | "light">): boolean {
    const d = this.#drawn.get(scan);
    if (!d) return false;
    d.field.setTransfer(lutOf(t), t.span);
    d.field.setLight(t.light);
    d.lut = ""; d.light = ""; // so the display's curve is sent again
    return true;
  }

  /** Scan `scan` drawn through its display's curve again (after showFor). */
  restore(scan: string, display: DisplayData): void {
    const d = this.#drawn.get(scan);
    if (d) this.#follow(d, display);
  }

  /** A scan being closed: its field let go of now, destroyed at the next settle; one being made is not published. True
   *  when it was drawn or being made: the 3D look is to be taken again. */
  forget(scan: string): boolean {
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
  fields(): TransferField[] {
    return [...this.#drawn.values()].map((d) => d.field);
  }

  /** The scan a field draws, or none (a field not of this look). */
  scanOf(f: Field): string | undefined {
    for (const d of this.#drawn.values()) if (d.field === f) return d.scan;
    return undefined;
  }

  /** The card memory of its own: the 256 colors of each field, drawn or waiting to be destroyed (the scans' textures are
   *  the core's, in its ledger). */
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
