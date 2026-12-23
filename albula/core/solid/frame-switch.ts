// ONE FIELD FOR A SERIES IN TIME IN 3D (Albula version 2, step 7 piece 5, 2026-11-27; version 1's render/series-field.ts at
// the branch v1, Steve's cine design carried to Albula's own fields; STEP-7.md, R3-6). Page code. Nothing medical.
//
// Each frame of a series with segmentations in time keeps its own solid look (its merged labels, its smoothed copy: one
// field each, core/solid/solid-look.ts); this stands in the 3D view for all of them and shows one at a time. A step points it
// at another frame's field: when that field's shader code is the same as the one shown (the frames of a series normally
// are), the view only rebuilds its bind group (SceneRenderer.refreshBindings) and sends the uniforms again: no field swapped
// in the view, no shader compiled, nothing uploaded. When it is not the same (the frames' fields made differently), the
// view is built again, as version 1 re-composed it.
//
// Version 1's SeriesField forwarded the Field interface by hand; the solid look's field (colorize-field.ts) has many more
// members the views and the renderer read (its solid pass, its smoothed copy, its counts), so this forwards every member to
// the frame shown. Version 1's also kept the `transform` written on it for every frame after; nothing in version 2 writes on
// a field today (the renderer only reads `transform`), but what is written on the stand-in is kept the same way, so a
// writer added later reaches every frame (the critic of piece 5, finding 9).

import type { Field } from "../../steve/render/fields.ts";
import type { ColorizeField } from "./colorize-field.ts";

/** What makes two fields interchangeable under one compiled shader and one bind-group layout (version 1's). */
export function shaderSignature(f: Field): string {
  return [
    f.kind, f.bindingCount, f.uniformFloats(), f.usesSampler ?? f.bindingCount > 0, !!f.providesSkip, !!f.intervalSampling,
    f.clippable ?? true, !!f.ghost, f.structMembers(0), f.declareBindings(0, 100), f.samplingWGSL(0), f.providesSkip ? f.skipWGSL?.(0) ?? "" : "",
    (f as { isSolid?: () => boolean }).isSolid?.() === true,
  ].join("\u0001");
}

export class FrameSwitch {
  #current: ColorizeField;
  #sig: string;
  /** What was written on the stand-in (nothing writes on a field today), given to every frame shown after. */
  #written = new Map<PropertyKey, unknown>();
  /** The stand-in: one object for the views, whatever frame it shows. */
  readonly field: ColorizeField;

  constructor(first: ColorizeField) {
    this.#current = first;
    this.#sig = shaderSignature(first);
    // deno-lint-ignore no-this-alias
    const self = this;
    this.field = new Proxy({} as ColorizeField, {
      get(_t, k) {
        const c = self.#current as unknown as Record<PropertyKey, unknown>;
        const v = c[k];
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(self.#current) : v;
      },
      set(_t, k, v) {
        self.#written.set(k, v);
        (self.#current as unknown as Record<PropertyKey, unknown>)[k] = v;
        return true;
      },
      has(_t, k) { return k in (self.#current as object); },
    });
  }

  /** The frame's field shown now. */
  get shown(): ColorizeField { return this.#current; }

  /** Show `f` (another frame's field): "same" when it is shown already; "rebind" when a new bind group is enough; "rebuild"
   *  when its shader differs, so the view must be built again. */
  show(f: ColorizeField): "same" | "rebind" | "rebuild" {
    if (f === this.#current) {
      // The field shown may have changed in place (its solid look turned on): its signature taken again.
      const sig = shaderSignature(f);
      if (sig === this.#sig) return "same";
      this.#sig = sig;
      return "rebuild";
    }
    for (const [k, v] of this.#written) (f as unknown as Record<PropertyKey, unknown>)[k] = v;
    const sig = shaderSignature(f);
    const how = sig === this.#sig ? "rebind" : "rebuild";
    this.#current = f;
    this.#sig = sig;
    return how;
  }
}
