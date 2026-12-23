// THE OPACITY CURVE ON A CANVAS, WITH ITS ZOOM (Albula version 2, 2026-12-16; VOLUME-RENDERING-PORT.md). Carried from
// version 1's transfer-function editor (render/demos/tf-editor.ts at the branch v1: drawCurve, drawZoom, mountZoom,
// mountCanvasEditing), as it drew and answered:
//   - the colors as a ramp along the bottom (16 px: "a hairline rather than ... the color ramp it is"), the opacity curve
//     above it in the accent yellow, its points as dots, the one under the pointer large with a white ring ("Without this
//     the only way to discover the grab radius is to miss");
//   - ONE MAPPING between values and pixels for the drawing and the press (Ron: "clicking on them to grab them changes the
//     shape of the mouse pointer. Because of this, I end up creating new control points accidentally");
//   - a press on empty space adds a point, but never the second press of a double-click (`detail`: "a double-click that
//     misses now does nothing at all rather than something unwanted"); a press on a point drags it; a double-click on a
//     point removes it;
//   - the zoom under it, two handles on a bar (Ron: "in MR you sometimes need fine control. In Slicer we have those double
//     headed sliders, which allow zoom in on an area of the transfer function"); the bar drags as a whole, a double-click
//     shows all.
// Pointer events with the pointer captured, where version 1 listened on the window for the drag's length; the same.
//
// It draws and reports; what a press means for the scan's curve is the panel's (panel.ts), through the core.

/** The canvas's own size (drawn wider by the page; the mapping scales the pointer). */
export const W = 260, H = 132, PAD = 6, BAR = 16, ZH = 22;
/** The grab radius, in the canvas's own pixels. */
export const GRAB = 14;

export interface CurveHooks {
  /** The curve as it is now: colors (value, r, g, b, …) and opacities (value, opacity, …). */
  now(): { colors: readonly number[]; opacities: readonly number[] };
  /** The whole axis, low to high value (before the zoom). */
  axis(): [number, number];
  /** A press on empty space: a point to add. */
  add(value: number, opacity: number): void;
  /** A point pressed (its drag begins), moved to a value and opacity, let go. */
  grab(i: number): void;
  move(i: number, value: number, opacity: number): void;
  release(): void;
  /** A double-click on a point. */
  remove(i: number): void;
}

/** A color token of the page's style sheet, or the fallback. */
const token = (name: string, dflt: string) => (globalThis.getComputedStyle?.(document.documentElement).getPropertyValue(name).trim() || dflt);

export interface CurveCanvas {
  /** Draws the curve and the zoom again (the scan's curve changed). */
  draw(): void;
  /** The part of the axis shown, as fractions 0 to 1 (kept by the panel across its redraws). */
  zoom: [number, number];
}

/** Mounts the editing on `cv` and the zoom on `zc`; `zoom` is where the zoom starts. */
export function mountCurve(cv: HTMLCanvasElement, zc: HTMLCanvasElement, hooks: CurveHooks, zoom: [number, number] = [0, 1]): CurveCanvas {
  const state: CurveCanvas = { zoom, draw: () => { drawCurve(); drawZoom(); } };
  let hover = -1, drag = -1;
  const range = (): [number, number] => {
    const [lo, hi] = hooks.axis();
    return [lo + (hi - lo) * state.zoom[0], lo + (hi - lo) * state.zoom[1]];
  };
  const X = (v: number) => { const [lo, hi] = range(); return PAD + ((v - lo) / Math.max(1e-6, hi - lo)) * (W - 2 * PAD); };
  const Y = (a: number) => (H - PAD - BAR) - a * (H - 2 * PAD - BAR);
  const toVal = (px: number) => { const [lo, hi] = range(); return lo + ((px - PAD) / (W - 2 * PAD)) * (hi - lo); };
  const toOpac = (py: number) => Math.max(0, Math.min(1, ((H - PAD - BAR) - py) / (H - 2 * PAD - BAR)));
  const points = () => { const o = hooks.now().opacities; return Array.from({ length: o.length / 2 }, (_, i) => [o[2 * i], o[2 * i + 1]] as const); };

  function drawCurve() {
    const g = cv.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, W, H);
    g.fillStyle = token("--sl-view-bg", "#0a0b10"); g.fillRect(0, 0, W, H);
    g.save(); g.beginPath(); g.rect(PAD, 0, W - 2 * PAD, H); g.clip(); // a zoomed-out point stays off the plot
    const c = hooks.now().colors;
    for (let i = 0; i + 4 < c.length; i += 4) {
      const grad = g.createLinearGradient(X(c[i]), 0, X(c[i + 4]), 0);
      grad.addColorStop(0, `rgb(${[c[i + 1], c[i + 2], c[i + 3]].map((v) => Math.round(v * 255)).join(",")})`);
      grad.addColorStop(1, `rgb(${[c[i + 5], c[i + 6], c[i + 7]].map((v) => Math.round(v * 255)).join(",")})`);
      g.fillStyle = grad; g.fillRect(X(c[i]), H - BAR, Math.max(1, X(c[i + 4]) - X(c[i])), BAR);
    }
    g.strokeStyle = token("--sl-line-strong", "rgba(255,255,255,.18)"); g.lineWidth = 1;
    g.strokeRect(PAD + 0.5, H - BAR + 0.5, W - 2 * PAD - 1, BAR - 1);
    const curve = token("--sl-curve", "#EDD54C");
    const p = points();
    g.strokeStyle = curve; g.lineWidth = 1.5; g.beginPath();
    p.forEach(([v, a], i) => { if (i === 0) g.moveTo(X(v), Y(a)); else g.lineTo(X(v), Y(a)); });
    g.stroke();
    g.fillStyle = curve;
    p.forEach(([v, a], i) => {
      const on = i === hover;
      g.beginPath(); g.arc(X(v), Y(a), on ? 6 : 4.5, 0, Math.PI * 2); g.fill();
      if (on) {
        g.strokeStyle = token("--sl-fg", "#ffffff"); g.lineWidth = 1.5;
        g.beginPath(); g.arc(X(v), Y(a), GRAB - 3, 0, Math.PI * 2); g.stroke();
      }
    });
    g.restore();
  }

  function drawZoom() {
    const g = zc.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, W, ZH);
    const x0 = PAD + state.zoom[0] * (W - 2 * PAD), x1 = PAD + state.zoom[1] * (W - 2 * PAD);
    g.fillStyle = token("--sl-surface-2", "#29221c"); g.fillRect(PAD, 8, W - 2 * PAD, 6);
    g.fillStyle = token("--sl-accent", "#f8d764"); g.fillRect(x0, 8, Math.max(2, x1 - x0), 6);
    for (const x of [x0, x1]) {
      g.fillStyle = token("--sl-fg", "#fbf9f5"); g.beginPath(); g.roundRect(x - 7, 2, 14, ZH - 4, 3); g.fill();
      g.strokeStyle = token("--sl-border", "#140f0b"); g.lineWidth = 1; g.stroke();
    }
  }

  // THE CURVE: add, drag, remove.
  const rel = (e: MouseEvent) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (W / r.width), (e.clientY - r.top) * (H / r.height)] as const; };
  const near = (mx: number, my: number) => { const p = points(); for (let i = 0; i < p.length; i++) if (Math.hypot(mx - X(p[i][0]), my - Y(p[i][1])) < GRAB) return i; return -1; };
  cv.addEventListener("pointerdown", (e) => {
    const [mx, my] = rel(e);
    drag = near(mx, my);
    if (drag >= 0) { cv.setPointerCapture?.(e.pointerId); hooks.grab(drag); return; }
    if (e.detail >= 2) return;
    hooks.add(toVal(mx), toOpac(my));
  });
  cv.addEventListener("pointermove", (e) => {
    const [mx, my] = rel(e);
    if (drag >= 0) { hooks.move(drag, toVal(mx), toOpac(my)); return; }
    const i = near(mx, my);
    cv.style.cursor = i >= 0 ? "pointer" : "crosshair";
    if (i !== hover) { hover = i; drawCurve(); }
  });
  const letGo = () => { if (drag < 0) return; drag = -1; hooks.release(); };
  cv.addEventListener("pointerup", letGo);
  cv.addEventListener("pointercancel", letGo);
  cv.addEventListener("pointerleave", () => { if (drag < 0 && hover !== -1) { hover = -1; drawCurve(); } });
  cv.addEventListener("dblclick", (e) => {
    const [mx, my] = rel(e);
    const i = near(mx, my);
    if (i >= 0) hooks.remove(i);
  });

  // THE ZOOM: a handle each end, the bar between them pans, a double-click shows all.
  let grab: "lo" | "hi" | "bar" | null = null, grabAt = 0, grabZoom: [number, number] = [0, 1];
  const zx = (e: MouseEvent) => { const r = zc.getBoundingClientRect(); return (e.clientX - r.left) * (W / r.width); };
  const px = (f: number) => PAD + f * (W - 2 * PAD);
  const fx = (e: MouseEvent) => (zx(e) - PAD) / (W - 2 * PAD);
  zc.addEventListener("pointerdown", (e) => {
    const mx = zx(e), dl = Math.abs(mx - px(state.zoom[0])), dh = Math.abs(mx - px(state.zoom[1]));
    grab = dl <= 10 && dl <= dh ? "lo" : dh <= 10 ? "hi" : mx > px(state.zoom[0]) && mx < px(state.zoom[1]) ? "bar" : null;
    grabAt = fx(e); grabZoom = [state.zoom[0], state.zoom[1]];
    if (grab) zc.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  zc.addEventListener("pointermove", (e) => {
    if (!grab) {
      const mx = zx(e);
      zc.style.cursor = Math.abs(mx - px(state.zoom[0])) <= 10 || Math.abs(mx - px(state.zoom[1])) <= 10 ? "ew-resize" : mx > px(state.zoom[0]) && mx < px(state.zoom[1]) ? "grab" : "default";
      return;
    }
    const f = Math.max(0, Math.min(1, fx(e))), MIN = 0.02;
    if (grab === "lo") state.zoom = [Math.min(f, state.zoom[1] - MIN), state.zoom[1]];
    else if (grab === "hi") state.zoom = [state.zoom[0], Math.max(f, state.zoom[0] + MIN)];
    else { const d = Math.max(-grabZoom[0], Math.min(1 - grabZoom[1], f - grabAt)); state.zoom = [grabZoom[0] + d, grabZoom[1] + d]; }
    state.draw();
  });
  zc.addEventListener("pointerup", () => { grab = null; });
  zc.addEventListener("pointercancel", () => { grab = null; });
  zc.addEventListener("dblclick", () => { state.zoom = [0, 1]; state.draw(); });

  state.draw();
  return state;
}
