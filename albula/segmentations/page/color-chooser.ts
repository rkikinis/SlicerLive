// A STRUCTURE'S COLOR, CHOSEN FROM ALBULA'S OWN COLORS (2026-12-15; TRACKING-LIST.md item 96). Page code.
//
// WHY ITS OWN CHOOSER: the system's color chooser (`<input type="color">`) never appears in Albula's window (found in the
// Web Inspector session of 2026-12-12), so a click on a structure's color did nothing. Ron needed it the evening of
// 2026-12-15: "Use the same blue that we are using for the lnq nets", for the PSMA PET's tumor lesions.
//
// SLICER'S PRECEDENT, loosely: a click on a segment's color opens a color dialog (qMRMLSegmentsTableView). Here a small box
// of swatches opens beside the color clicked: Albula's own colors, each the one its color scheme gives a structure (read
// from the scheme in use when the box opens, so Settings' choice of scheme is followed), and the LNQ lymph nodes' blue.
// The color now is marked; a click on a swatch gives it; Escape or a press outside closes the box and changes nothing.
//
// SINCE 2026-12-16 (the nightly critic of 2026-12-15, findings 6 to 8): no "Other…". It opened the system's chooser, which
// never appears in Albula's window, the only window there is, and each click left a hidden input in the page; a custom
// color waits for a chooser of Albula's own (TRACKING-LIST.md item 96). A press anywhere outside closes the box, in the
// views too (they cancel the press, so the mouse's own event never comes: the box listens for the press itself, as
// Albula's other pop-ups do, core/views/view-panel.ts). From the keyboard: the color is reached by Tab and opened with
// Return or the space bar; the arrows move across the six-wide grid, Home and End to the ends, Tab stays in the box; a
// choice or Escape gives the focus back to the color.

import { lookupStructure } from "../shared/anatomy/segment-naming.ts";
import { LNQ_BLUE as LNQ_BLUE_READ } from "../shared/lnq-blue.ts";

export type Rgb255 = [number, number, number];

/** THE LNQ LYMPH NODES' BLUE, as Albula draws them (../shared/lnq-blue.ts, where a test holds it against the reader). */
export const LNQ_BLUE: Rgb255 = [...LNQ_BLUE_READ];

/** One swatch: what a person reads on it (its tooltip) and its color. */
export interface Swatch { name: string; rgb: Rgb255 }

/** The structures whose colors in Albula's scheme are the swatches, in rows of six: blues, reds and purples, browns to
 *  greens, pale tissues. Each `key` is the catalog's; `name` is what the tooltip says it is the color of. */
const FROM_THE_SCHEME: readonly { key: string; name: string }[] = [
  { key: "inferior_vena_cava", name: "the inferior vena cava" },
  { key: "brachiocephalic_vein_left", name: "the left brachiocephalic vein" },
  { key: "CSF", name: "the cerebrospinal fluid" },
  { key: "costal_cartilages", name: "the costal cartilages" },
  { key: "trachea", name: "the trachea" },
  { key: "portal_vein_and_splenic_vein", name: "the portal vein" },
  { key: "spleen", name: "the spleen" },
  { key: "intracerebral_hemorrhage", name: "a hemorrhage" },
  { key: "aorta", name: "the aorta" },
  { key: "kidney_left", name: "the kidneys" },
  { key: "gluteus_maximus_left", name: "the gluteus maximus" },
  { key: "liver", name: "the liver" },
  { key: "adrenal_gland_left", name: "the adrenal glands" },
  { key: "left_inferior_alveolar_canal", name: "the inferior alveolar nerves" },
  { key: "intermuscular_fat", name: "the fat between the muscles" },
  { key: "liver_lesions", name: "lesions" },
  { key: "gallbladder", name: "the gallbladder" },
  { key: "brain", name: "the brain" },
  { key: "lung", name: "the lungs" },
  { key: "body_extremities", name: "the skin" },
  { key: "spinal_cord", name: "the spinal cord" },
  { key: "sacrum", name: "the sacrum" },
  { key: "femur_left", name: "the femurs" },
];

/** The swatches, the LNQ blue first, then Albula's scheme's colors as the scheme in use gives them (24 in all; one the
 *  scheme does not know is left out). */
export function swatches(): Swatch[] {
  const out: Swatch[] = [{ name: "The LNQ lymph nodes' blue", rgb: [...LNQ_BLUE] }];
  for (const s of FROM_THE_SCHEME) {
    const rgb = lookupStructure(s.key)?.rgb;
    if (rgb && rgb.length >= 3) out.push({ name: `Albula's color for ${s.name}`, rgb: [rgb[0], rgb[1], rgb[2]] });
  }
  return out;
}

/** The swatch a color is (each channel within 1 of it: a color read from a file is not a whole number), or -1. */
export function swatchIndexOf(list: readonly Swatch[], rgb: readonly number[]): number {
  return list.findIndex((s) => s.rgb.every((v, i) => Math.abs(v - rgb[i]) <= 1));
}

/** The swatches in a row of the box (frame.css .sl-color-grid). */
export const PER_ROW = 6;

/** The box open now, if any: one at a time. */
let openBox: { box: HTMLElement; anchor: HTMLElement; close(): void } | null = null;

/** Closes the box if one is open (nothing is chosen). */
export function closeColorChooser(): void { openBox?.close(); }

/**
 * Opens the box of swatches beside `anchor`, the color now `current` (0 to 255) marked. `choose` is called with the color
 * picked (0 to 255), once, and the box closes; Escape or a press outside closes it with nothing chosen. A second click on
 * the same `anchor` closes it. A choice or Escape gives the focus back to `anchor`. `doc`: the page's document (a test
 * hands a stand-in).
 */
export function openColorChooser(anchor: HTMLElement, current: readonly number[], choose: (rgb: Rgb255) => void, doc: Document = document): void {
  if (openBox && openBox.anchor === anchor) { openBox.close(); return; }
  openBox?.close();
  const list = swatches();
  const at = swatchIndexOf(list, current);
  const box = doc.createElement("div");
  box.className = "sl-color-chooser";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Choose a color");
  const grid = doc.createElement("div");
  grid.className = "sl-color-grid";
  let done = false;
  const buttons: HTMLElement[] = [];
  /** What Tab goes round: the swatches, then Other colors… (its input). */
  const stops: HTMLElement[] = [];
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); return; }
    // THE GRID FROM THE KEYBOARD: arrows across and down the rows, Home and End, Tab and Shift-Tab round within the box.
    if (e.key === "Tab") {
      const i = stops.indexOf(doc.activeElement as HTMLElement);
      if (i < 0) return;
      e.preventDefault();
      e.stopPropagation();
      stops[(i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
      return;
    }
    const at = buttons.indexOf(doc.activeElement as HTMLElement);
    if (at < 0) return;
    const n = buttons.length;
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "ArrowDown" ? at + PER_ROW
      : e.key === "ArrowUp" ? at - PER_ROW : e.key === "Home" ? 0 : e.key === "End" ? n - 1
      : undefined;
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    buttons[Math.max(0, Math.min(n - 1, to))].focus();
  };
  const onDown = (e: Event) => {
    const t = e.target as Node | null;
    if (t && (box.contains(t) || anchor.contains(t))) return; // the anchor's own click toggles it (above)
    close(false);
  };
  /** Closes the box; `refocus`: the focus back to the color (a choice, Escape; a click on it focuses it itself). */
  function close(refocus: boolean) {
    if (done) return;
    done = true;
    doc.removeEventListener("keydown", onKey, true);
    doc.removeEventListener("pointerdown", onDown, true);
    box.remove();
    if (openBox?.box === box) openBox = null;
    if (refocus) (anchor as { focus?: () => void }).focus?.();
  }
  const give = (rgb: Rgb255) => { close(true); choose(rgb); };
  let first: HTMLElement | null = null;
  list.forEach((s, i) => {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "sl-color-swatch" + (i === at ? " sl-color-now" : "");
    b.style.background = `rgb(${s.rgb[0]},${s.rgb[1]},${s.rgb[2]})`;
    b.title = `${s.name}: rgb(${s.rgb.join(", ")})${i === at ? " (the color now)" : ""}`;
    b.setAttribute("aria-label", s.name);
    if (i === at) b.setAttribute("aria-current", "true");
    b.addEventListener("click", (e) => { e.stopPropagation(); give([...s.rgb]); });
    grid.appendChild(b);
    buttons.push(b);
    if (i === at || (!first && i === 0)) first = b;
  });
  box.append(grid);
  // THE COMPUTER'S OWN COLOR CHOOSER, opened by Albula (Ron, 2026-12-16: "The color swatches are a temporary solution only
  // ... it is not you who picks, but Albula"; TRACKING-LIST 109). The color input IS the button: an <input type=color> laid
  // over "Other colors…", unseen (opacity 0), so the person's own click lands on it. WebKit does not open the chooser for an
  // input made during a click and clicked from the page's code at once (WebKit bug 227698), which is what Albula did until
  // now (the input made at the click, off the window's edge, clicked by script). Inside the box: a press on it keeps the box
  // open; a color chosen closes it; it goes with the box (nothing left in the page).
  const other = doc.createElement("div");
  other.className = "sl-tool sl-color-other";
  other.textContent = "Other colors…";
  const pick = doc.createElement("input");
  pick.type = "color";
  pick.className = "sl-color-input";
  pick.title = "Your computer's own color chooser, for any color";
  pick.setAttribute("aria-label", "Other colors: your computer's own color chooser");
  const hex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  pick.value = `#${hex(current[0] ?? 0)}${hex(current[1] ?? 0)}${hex(current[2] ?? 0)}`;
  pick.addEventListener("change", () => {
    const h = pick.value;
    give([parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  });
  other.appendChild(pick);
  stops.push(...buttons, pick); // reached from the keyboard by Tab; Return or space opens the chooser
  box.append(other);
  doc.body.appendChild(box);
  // Beside the color clicked, below it when there is room, kept on screen.
  const r = anchor.getBoundingClientRect(), w = box.getBoundingClientRect();
  const vw = doc.defaultView?.innerWidth ?? 1e4, vh = doc.defaultView?.innerHeight ?? 1e4;
  const top = r.bottom + 4 + w.height <= vh ? r.bottom + 4 : r.top - 4 - w.height;
  box.style.left = `${Math.max(4, Math.min(r.left, vw - w.width - 4))}px`;
  box.style.top = `${Math.max(4, Math.min(top, vh - w.height - 4))}px`;
  doc.addEventListener("keydown", onKey, true);
  doc.addEventListener("pointerdown", onDown, true);
  openBox = { box, anchor, close: () => close(false) };
  (first as HTMLElement | null)?.focus?.();
}
