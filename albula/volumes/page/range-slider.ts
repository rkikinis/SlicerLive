// ONE SLIDER WITH TWO HANDLES, the low and the high end of what is shown (Albula version 2, step 4, part 2; Ron,
// 2026-11-17, 20:39, "a": the panel takes Slicer's controls, whose window and level slider is one ctkDoubleRangeSlider,
// Libs/MRML/Widgets/Resources/UI/qMRMLWindowLevelWidget.ui:78). A web page has no such control, so this is the module's
// own: a track, the span between the handles filled, two handles (16 px, never smaller than the text: Ron's rule of
// controls visible at arm's length). Dragging the span between the handles moves both (the level, the window kept).
// Dragging a handle: with `symmetric` (Slicer's Auto and Manual, qMRMLWindowLevelWidget.cxx:166-182, CTK's symmetric
// moves) both ends move apart or together around a fixed middle, so only the window changes; without it (Manual
// Min/Max) that end alone. Each move is told (`input`), and the end (`change`): a release, a lost pointer, the window
// losing focus, an arrow key let go; so a drag, or a key held, is one change in the core (critic 2026-11-17,
// qa/2026-11-17-step-4-part-2.md findings 3, 7 and 10).

export interface RangeSlider {
  el: HTMLElement;
  /** Shows these ends, within the slider's own range, without telling anyone. */
  set(lo: number, hi: number): void;
  /** The slider's own range (Slicer's "…" button). */
  setBounds(min: number, max: number): void;
  /** Handles moving around a fixed middle (Auto, Manual) or each on its own (Manual Min/Max). */
  setSymmetric(on: boolean): void;
  bounds(): [number, number];
}

const STYLE = `
.sl-rs { position: relative; height: 22px; margin: 4px 8px; touch-action: none; user-select: none; -webkit-user-select: none; }
.sl-rs-track { position: absolute; left: 0; right: 0; top: 9px; height: 4px; border-radius: 2px; background: var(--sl-line-strong); }
.sl-rs-span { position: absolute; top: 7px; height: 8px; border-radius: 4px; background: var(--sl-accent-wash); border: 1px solid var(--sl-accent); cursor: grab; box-sizing: border-box; }
.sl-rs-h { position: absolute; top: 3px; width: 16px; height: 16px; margin-left: -8px; border-radius: 50%; background: var(--sl-fg, #fbf9f5); border: 2px solid var(--sl-accent); box-sizing: border-box; cursor: ew-resize; }
.sl-rs-h:focus-visible { outline: 2px solid var(--sl-accent); outline-offset: 2px; }
.sl-wl-pair { white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; margin-right: 8px; }
.sl-wl-pair > .sl-num { width: 8ch; }
`;

/** A slider from `min` to `max`, showing [`lo`, `hi`]; `onInput(lo, hi)` at each move, `onChange()` at the release. */
export function rangeSlider(o: { min: number; max: number; lo: number; hi: number; symmetric?: boolean; title?: string; onInput(lo: number, hi: number): void; onChange(): void }): RangeSlider {
  if (!document.getElementById("sl-rs-style")) {
    const s = document.createElement("style");
    s.id = "sl-rs-style";
    s.textContent = STYLE;
    document.head.appendChild(s);
  }
  const el = document.createElement("div");
  el.className = "sl-rs";
  if (o.title) el.title = o.title;
  el.innerHTML = `<div class="sl-rs-track"></div><div class="sl-rs-span"></div><div class="sl-rs-h" tabindex="0" aria-label="Low end" role="slider"></div><div class="sl-rs-h" tabindex="0" aria-label="High end" role="slider"></div>`;
  const span = el.querySelector(".sl-rs-span") as HTMLElement;
  const [hLo, hHi] = [...el.querySelectorAll<HTMLElement>(".sl-rs-h")];
  let min = o.min, max = o.max, lo = o.lo, hi = o.hi, symmetric = !!o.symmetric;
  const frac = (v: number) => max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0;
  const draw = () => {
    hLo.style.left = `${frac(lo) * 100}%`;
    hHi.style.left = `${frac(hi) * 100}%`;
    span.style.left = `${frac(lo) * 100}%`;
    span.style.width = `${(frac(hi) - frac(lo)) * 100}%`;
    hLo.setAttribute("aria-valuenow", String(lo));
    hHi.setAttribute("aria-valuenow", String(hi));
  };
  const valueAt = (clientX: number) => {
    const r = el.getBoundingClientRect();
    return min + Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width))) * (max - min);
  };
  const grab = (which: "lo" | "hi" | "both") => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const start = valueAt(e.clientX), lo0 = lo, hi0 = hi;
    const mid = (lo0 + hi0) / 2;
    let done = false;
    const move = (m: PointerEvent) => {
      if ((m.buttons & 1) === 0) { up(); return; }
      const v = valueAt(m.clientX);
      if (which === "both") {
        // The span: both ends by the pointer's way, however far the window reaches past the slider's ends (finding 1:
        // a window wider than the slider made the level jump by the overhang).
        const d = v - start;
        lo = lo0 + d; hi = hi0 + d;
      } else if (symmetric) {
        const half = Math.max(Math.abs(v - mid), (max - min) * 1e-6);
        lo = mid - half; hi = mid + half;
      } else if (which === "lo") lo = Math.min(v, hi);
      else hi = Math.max(v, lo);
      draw();
      o.onInput(lo, hi);
    };
    const up = () => {
      if (done) return;
      done = true;
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("lostpointercapture", up);
      globalThis.removeEventListener("blur", up);
      o.onChange();
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("lostpointercapture", up);
    globalThis.addEventListener("blur", up);
  };
  hLo.addEventListener("pointerdown", grab("lo"));
  hHi.addEventListener("pointerdown", grab("hi"));
  span.addEventListener("pointerdown", grab("both"));
  // The keys: left and right move a handle by a hundredth of the slider's range (Shift: a tenth), symmetric as the mouse;
  // a key held and let go is one change (finding 10: a line per press).
  for (const [h, which] of [[hLo, "lo"], [hHi, "hi"]] as const) {
    let held = false;
    h.addEventListener("keydown", (k) => {
      const step = (max - min) / (k.shiftKey ? 10 : 100) * (k.key === "ArrowRight" || k.key === "ArrowUp" ? 1 : k.key === "ArrowLeft" || k.key === "ArrowDown" ? -1 : 0);
      if (!step) return;
      k.preventDefault();
      if (symmetric) {
        const m = (lo + hi) / 2, half = Math.max((hi - lo) / 2 + (which === "hi" ? step : -step), (max - min) * 1e-6);
        lo = m - half; hi = m + half;
      } else if (which === "lo") lo = Math.min(lo + step, hi); else hi = Math.max(hi + step, lo);
      held = true;
      draw();
      o.onInput(lo, hi);
    });
    const release = () => { if (held) { held = false; o.onChange(); } };
    h.addEventListener("keyup", release);
    h.addEventListener("blur", release);
  }
  draw();
  return {
    el,
    set(a, b) { lo = a; hi = b; draw(); },
    setBounds(a, b) { if (b > a) { min = a; max = b; draw(); } },
    setSymmetric(on) { symmetric = on; },
    bounds: () => [min, max],
  };
}
