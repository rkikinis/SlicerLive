// Albula version 2 core (step 3a, 2026-11-13): carried from version 1's render/demos/fit-list.ts (at 200fe11), unchanged except
// for where it finds the pictures (the core's own set, pictures.ts), where it uses any.
//
// A LIST IN A MODULE FITS ITS SPACE, AND THE PERSON CAN CHANGE IT (Ron, 2026-10-15, on Scenes' "In this scene" box,
// capped at 220 px with a scroll bar above a column of empty space: "Lots of empty space but still a scroll bar. No resize
// option and no automatic resize. We should have both. Scrolling is mouse work. interactive resize for when the user
// does not like the default."). The workspace's MODULE-DESIGN-RULES.md (version 1's docs) has the rule.
//
//   - AUTOMATIC: the list is as tall as its rows, until the module column would scroll; then it gives up exactly what
//     the column lacks, never below `min`. Measured again when the rows change or the column changes size.
//   - BY HAND: a grip under the list drags its height; the height is remembered per list (this browser only). A
//     double-click on the grip goes back to automatic.

const MIN = 96;
const storeKey = (key: string) => `sl-list-height:${key}`;
const readStored = (key: string): number | null => {
  try { const v = Number(localStorage.getItem(storeKey(key))); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
};
const writeStored = (key: string, h: number | null) => {
  try { if (h === null) localStorage.removeItem(storeKey(key)); else localStorage.setItem(storeKey(key), String(Math.round(h))); } catch { /* private window: not remembered */ }
};

/** WHERE EACH LIST WAS SCROLLED TO, by its key: a module draws itself again after a click, the list is a new element,
 *  and it came back at the top (Ron, 2026-10-16, the diffusion module's Shown list: "when I scroll down and click on
 *  visibility, the scroll bar resets. very annoying"). The new list of the same key starts where the old one was. */
const scrolledTo = new Map<string, number>();

/** The nearest ancestor that scrolls vertically (the module column), or null. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll") return p;
  }
  return null;
}

/**
 * The column's empty space under its content, in px (0 when it is full or scrolls). Pure, for the test: `height` the
 * column's own (clientHeight), `kids` its children in order, each with its bottom edge measured from the top of the
 * column's content and whether it is on screen.
 *
 * ONLY WHAT IS ON SCREEN COUNTS (Ron, 2026-11-25, on the Scenes module: "the scrollbars were flickering"). Version 2's
 * module column holds every module's panel and all but one are hidden. A hidden element measures as nothing at the page's
 * corner, so with a hidden panel last the column seemed to have its whole height free: the list took its full height, the
 * column overflowed and got its scroll bar, the list gave the overflow back, the scroll bar went, and so on at every
 * picture, whenever the list fit the column only when shortened. Measured in the Dock app's engine before the fix: 144 px
 * and 213 px in turn, frame after frame (version 2's qa/2026-11-25-list-flicker.md).
 */
export function freeUnder(height: number, kids: { bottom: number; shown: boolean }[]): number {
  for (let i = kids.length - 1; i >= 0; i--) if (kids[i].shown) return Math.max(0, height - kids[i].bottom);
  return 0;
}

/** What freeBelow reads of a column and of its children: an element, or the test's stand-in. */
export interface ColumnLike {
  clientHeight: number;
  scrollTop: number;
  getBoundingClientRect(): { top: number };
  children: ArrayLike<{ offsetParent?: unknown; getBoundingClientRect(): { bottom: number } }>;
}

/** The column's empty space under its last child that is on screen (freeUnder), in whole px, rounded down. On screen:
 *  the child has an offsetParent (a hidden module panel has none). Exported for the test, which hands it a column whose
 *  last child is hidden (the fault of 2026-11-25; its critic, finding 4: a test of freeUnder alone passed with the fault
 *  put back). */
export function freeBelow(col: ColumnLike): number {
  const top = col.getBoundingClientRect().top - col.scrollTop;
  return Math.floor(freeUnder(col.clientHeight, Array.from(col.children, (k) => ({
    bottom: k.getBoundingClientRect().bottom - top,
    shown: k.offsetParent !== null && k.offsetParent !== undefined,
  }))));
}

/**
 * The automatic height: everything the list holds, less what the column would have to scroll. Pure, for the test:
 * `natural` the list's full height, `overflow` how much taller the column's content is than the column with the list at
 * full height.
 */
export function autoHeight(natural: number, overflow: number, min = MIN): number {
  // WHOLE PIXELS (critic 2026-11-25, the flicker's fix, finding 3): a height with a fraction is read back rounded, so the
  // next measurement differed from it and the list took turns between the two at every picture.
  return Math.round(Math.max(Math.min(natural, min), natural - Math.max(0, overflow)));
}

/** Fit `list` (a scrolling box in a module) to its space, with a grip to change its height. `key` names it for memory. */
/** `opts.scrollKey`: what the remembered scroll position belongs to, when the same list shows different things (a list
 *  per patient under one key): another patient's list then opens at its own top, not 500 px down (critic 2026-10-16,
 *  tonight's fixes, finding 5). The height stays per `key`. */
export function fitList(list: HTMLElement, key: string, opts: { min?: number; scrollKey?: string } = {}): void {
  const min = opts.min ?? MIN;
  const scrollKey = opts.scrollKey ? `${key}|${opts.scrollKey}` : key;
  list.style.overflowY = "auto";
  const grip = document.createElement("div");
  grip.className = "sl-fit-grip";
  grip.title = "Drag to make the list taller or shorter. Double-click: fit it to the space again.";
  grip.setAttribute("role", "separator");
  grip.setAttribute("aria-orientation", "horizontal");
  // A LIST MAY BE HANDED OVER BEFORE IT IS ON THE PAGE (a module building its rows), and a module that draws itself
  // again throws the old list away (critic 2026-10-15, diffusion v3, finding 17: 19 listeners after a few redraws): the
  // grip and the column are found when the list arrives, and everything is let go when it leaves.
  let queued = false, arrived = false, held = false, col: HTMLElement | null = null;
  const apply = () => {
    queued = false;
    if (held) return;                                 // the grip is being dragged: the hand decides (see the grip below)
    if (!list.isConnected) { if (arrived) release(); return; }
    if (!arrived) {
      arrived = true;
      if (!grip.isConnected) list.after(grip);
      col = scroller(list);
      if (col) ro.observe(col);
      if (list.parentElement) ro.observe(list.parentElement);
      // THE COLUMN'S CHILD THAT HOLDS THE LIST (the module's panel): when something else in it gets shorter, the list may
      // grow back (critic 2026-11-25, the flicker's fix, finding 2: nothing measured then).
      for (let p: HTMLElement | null = list; p && col; p = p.parentElement) if (p.parentElement === col) { ro.observe(p); break; }
    }
    if (list.offsetParent === null) return;          // not on screen: measured when it is
    const byHand = readStored(key);
    if (byHand !== null) { list.style.maxHeight = `${Math.max(min, byHand)}px`; putBack(); return; }
    // MEASURED WITHOUT TOUCHING THE LIST: its full height is its scrollHeight already, and the column's overflow at that
    // height is the overflow now plus what the list would grow by. Taking the list to full height for a moment stopped a
    // scroll in progress at every change of a row (critic 2026-10-16, tonight's fixes, finding 6: the Scenes list changes
    // at every step of the heart). Written only when it changes.
    const natural = list.scrollHeight;
    // THE COLUMN'S FREE SPACE COUNTS TOO (critic 2026-11-07, Load / Save, finding 12): scrollHeight is never below
    // clientHeight, so a column with room to spare measured an overflow of 0, and a list that had once been shrunk (a box
    // opened above it) could never grow back. Below the column's last child that is on screen is room the list may take.
    const overflowNow = col ? col.scrollHeight - col.clientHeight : 0;
    const overflow = col ? (overflowNow > 0 ? overflowNow : -freeBelow(col)) + Math.max(0, natural - list.clientHeight) : 0;
    const want = `${autoHeight(natural, overflow, min)}px`;
    if (list.style.maxHeight !== want) list.style.maxHeight = want;
    putBack();
  };
  // Once, when the list is first measured on screen: its height is set, so the old scroll position fits.
  let putBackDone = false;
  const putBack = () => {
    if (putBackDone) return;
    putBackDone = true;
    const y = scrolledTo.get(scrollKey);
    if (y) list.scrollTop = y;
  };
  list.addEventListener("scroll", () => { if (putBackDone && list.isConnected) scrolledTo.set(scrollKey, list.scrollTop); }, { passive: true });
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(apply); } };

  // Rows added or removed, the column or the window resized, the module shown again.
  const mo = new MutationObserver(later);
  mo.observe(list, { childList: true, subtree: true });
  const ro = new ResizeObserver(later);
  ro.observe(list);
  addEventListener("resize", later);
  const release = () => { mo.disconnect(); ro.disconnect(); removeEventListener("resize", later); };
  later();

  // THE GRIP (after the critic of 2026-11-25, the flicker's fix, finding 1). A press without a drag changes nothing: it
  // used to store the height of the moment and so turned the automatic fit off without a sign. While the grip is held
  // the automatic fit stands back: it used to write the old height again at the next picture, under the hand. What is
  // stored is the height set, not the box measured with its border.
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try { grip.setPointerCapture(e.pointerId); } catch { /* a pointer that cannot be captured still drags over the grip */ }
    const y0 = e.clientY, h0 = list.clientHeight;
    let moved = false, set = h0;
    held = true;
    const move = (m: PointerEvent) => {
      if (!moved && Math.abs(m.clientY - y0) < 2) return;
      moved = true;
      set = Math.round(Math.max(min, h0 + m.clientY - y0));
      list.style.maxHeight = `${set}px`;
    };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      held = false;
      if (moved) writeStored(key, set); else later();
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  });
  grip.addEventListener("dblclick", () => { writeStored(key, null); apply(); });
}
