// A STRUCTURE'S COLOR, CHOSEN FROM ALBULA'S BOX OF SWATCHES (color-chooser.ts; TRACKING-LIST.md item 96, 2026-12-15): the
// LNQ lymph nodes' blue is there, as Albula draws their files' color; a swatch clicked reaches the structure's color in the
// core's record, through the restyle the panel's color click uses; Escape and a click outside change nothing. On a
// stand-in document (the tests run without a page); the box's look is checked in the app.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { Core } from "../../core/core.ts";
import { SCAN, standardRegistry } from "../../core/kinds.ts";
// A color as a file gives it (not whole numbers): the LNQ files' stored Lab as Albula's reader turned it on 2026-12-15.
// Whether the reader still gives the swatch's blue is held at the top of albula/ (lnq-blue.test.ts), where a test may use
// the server's code; this page test may not (the nightly critic of 2026-12-15, finding 10).
const READ_LNQ: [number, number, number] = [0.27498549703636244, 0.4870090998648055, 0.9999999999999999];
import { OpenSegmentations } from "./open-segmentations.ts";
import { closeColorChooser, LNQ_BLUE, openColorChooser, PER_ROW, type Rgb255, swatches, swatchIndexOf } from "./color-chooser.ts";

/** A stand-in element: what the box uses of one. */
class El {
  className = ""; title = ""; textContent = ""; type = ""; value = "";
  style: Record<string, string> = {};
  children: El[] = [];
  parentElement: El | null = null;
  attrs: Record<string, string> = {};
  listeners: Record<string, ((e: unknown) => void)[]> = {};
  focused = false;
  constructor(readonly tag: string, readonly doc: Doc) {}
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: (e: unknown) => void) { (this.listeners[t] ??= []).push(f); }
  appendChild(c: El) { c.parentElement = this; this.children.push(c); return c; }
  append(...cs: El[]) { for (const c of cs) this.appendChild(c); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((x) => x !== this); this.parentElement = null; }
  contains(n: El): boolean { return n === this || this.children.some((c) => c.contains(n)); }
  getBoundingClientRect() { return { left: 10, top: 10, right: 21, bottom: 21, width: 11, height: 11 }; }
  focus() { this.focused = true; this.doc.activeElement = this; }
  click() { this.fire("click", { target: this }); }
  fire(t: string, e: Record<string, unknown>) { for (const f of this.listeners[t] ?? []) f({ stopPropagation() {}, preventDefault() {}, ...e }); }
  all(): El[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}
class Doc {
  body = new El("body", this);
  activeElement: El | null = null;
  defaultView = { innerWidth: 1600, innerHeight: 1000 };
  listeners: Record<string, ((e: unknown) => void)[]> = {};
  createElement(tag: string) { return new El(tag, this); }
  addEventListener(t: string, f: (e: unknown) => void) { (this.listeners[t] ??= []).push(f); }
  removeEventListener(t: string, f: (e: unknown) => void) { this.listeners[t] = (this.listeners[t] ?? []).filter((x) => x !== f); }
  fire(t: string, e: Record<string, unknown>) { for (const f of [...(this.listeners[t] ?? [])]) f({ stopPropagation() {}, preventDefault() {}, ...e }); }
  box() { return this.body.children.find((c) => c.className === "sl-color-chooser"); }
  swatchEls() { return (this.box()?.all() ?? []).filter((c) => c.className.startsWith("sl-color-swatch")); }
}

/** One open segmentation of two structures, the first in the LNQ blue as its file gives it (Albula's reading), the second
 *  in gray. */
function setup() {
  const core = new Core(standardRegistry());
  const open = new OpenSegmentations(core);
  const dims: [number, number, number] = [2, 1, 1], ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const scan = core.add(SCAN.name, { voxels: new Int16Array(2), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "PET");
  assert(scan.ok);
  const lnq = READ_LNQ;
  const r = open.open({
    scan: scan.id, name: "Tumor lesions", layers: [new Uint8Array([1, 2])], visible: true, opacity: 1, database: "Test", series: "2.25.1",
    structures: [
      { value: 1, name: "Tumor lesions", color: lnq, visible: true, opacity: 1, kept: {} },
      { value: 2, name: "Other", color: [0.5, 0.5, 0.5], visible: true, opacity: 1, kept: {} },
    ],
    kept: {},
  });
  assert(r.ok, JSON.stringify(r));
  const id = r.open.segmentation;
  const colorOf = (value: number) => { const i = open.list().find((x) => x.segmentation === id)!.structures.findIndex((x) => x.value === value); return open.lookOf(id)!.colors.slice(3 * i, 3 * i + 3); };
  // What the panel's color click does with the color chosen (panel.ts setColor, its own segmentation's part).
  const setColor = (value: number) => (rgb: Rgb255) => open.restyle(id, { structures: [{ value, color: [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255] }] });
  return { colorOf, setColor, lnq };
}

Deno.test("color chooser: 16 to 24 swatches, the LNQ lymph nodes' blue first (held against the reader by lnq-blue.test.ts); a color read from a file, not whole numbers, is its swatch; the others are Albula's scheme's", () => {
  const list = swatches();
  assert(list.length >= 16 && list.length <= 24, String(list.length));
  assertEquals(list[0].rgb, LNQ_BLUE);
  const read = READ_LNQ.map((v) => Math.round(v * 255));
  assertEquals(read, [...LNQ_BLUE]);
  // A color read from the file (not whole numbers) is the swatch.
  assertEquals(swatchIndexOf(list, READ_LNQ.map((v) => v * 255)), 0);
  // No two alike.
  assertEquals(new Set(list.map((s) => s.rgb.join(","))).size, list.length);
  for (const s of list) assert(s.rgb.every((v) => Number.isInteger(v) && v >= 0 && v <= 255), s.name);
});

Deno.test("color chooser: the color now is marked; a swatch clicked reaches the structure's color in the core's record and the box closes", () => {
  const { colorOf, setColor, lnq } = setup();
  const doc = new Doc(), chip = doc.createElement("span");
  // The LNQ structure's color clicked: its swatch is marked as the color now, and has the focus.
  openColorChooser(chip as unknown as HTMLElement, lnq.map((v) => Math.round(v * 255)), setColor(1), doc as unknown as Document);
  const marked = doc.swatchEls().filter((b) => b.className.includes("sl-color-now"));
  assertEquals(marked.length, 1);
  assertEquals(doc.swatchEls().indexOf(marked[0]), 0);
  assert(marked[0].focused);
  closeColorChooser();
  // The gray structure's color clicked: nothing marked; the LNQ blue chosen.
  openColorChooser(chip as unknown as HTMLElement, [128, 128, 128], setColor(2), doc as unknown as Document);
  assertEquals(doc.swatchEls().filter((b) => b.className.includes("sl-color-now")).length, 0);
  doc.swatchEls()[0].click();
  assertEquals(doc.box(), undefined);
  assertEquals(colorOf(2).map((v) => Math.round(v * 255)), [...LNQ_BLUE]);
  // Another swatch, the last.
  openColorChooser(chip as unknown as HTMLElement, LNQ_BLUE, setColor(2), doc as unknown as Document);
  const last = swatches().at(-1)!;
  doc.swatchEls().at(-1)!.click();
  assertEquals(colorOf(2).map((v) => Math.round(v * 255)), last.rgb);
  assertEquals(doc.listeners.keydown?.length ?? 0, 0);
  assertEquals(doc.listeners.pointerdown?.length ?? 0, 0);
});

Deno.test("color chooser: Escape, a press outside, or a second click on the same color closes the box and changes nothing; a click inside it does not close it", () => {
  const { colorOf, setColor } = setup();
  const doc = new Doc(), chip = doc.createElement("span"), elsewhere = doc.createElement("div");
  doc.body.append(chip, elsewhere);
  const before = colorOf(2);
  const open = () => openColorChooser(chip as unknown as HTMLElement, [128, 128, 128], setColor(2), doc as unknown as Document);

  open();
  assert(doc.box());
  doc.fire("keydown", { key: "Escape" });
  assertEquals(doc.box(), undefined);

  open();
  doc.fire("pointerdown", { target: doc.swatchEls()[3] });
  assert(doc.box(), "a click inside keeps it open");
  doc.fire("pointerdown", { target: elsewhere });
  assertEquals(doc.box(), undefined);

  open();
  doc.fire("pointerdown", { target: chip });
  assert(doc.box(), "the color's own press does not close it: its click does");
  open();
  assertEquals(doc.box(), undefined);

  assertEquals(colorOf(2), before);
  assertEquals(doc.listeners.keydown?.length ?? 0, 0);
  assertEquals(doc.listeners.pointerdown?.length ?? 0, 0);
});

Deno.test("color chooser: Other colors… is the color input itself, inside the box, clicked by the person (WebKit bug 227698: an input made during a click and clicked by script opens nothing; TRACKING-LIST 109); its change gives the color; nothing is left in the page after (the nightly critic of 2026-12-15, finding 6)", () => {
  const { colorOf, setColor } = setup();
  const doc = new Doc(), chip = doc.createElement("span");
  openColorChooser(chip as unknown as HTMLElement, [128, 128, 128], setColor(2), doc as unknown as Document);
  const all = doc.box()!.all();
  assertEquals(all.filter((c) => c.tag === "button").length, swatches().length, "a button that is not a swatch");
  const inputs = all.filter((c) => c.tag === "input");
  assertEquals(inputs.length, 1, "one color input, in the box");
  const pick = inputs[0] as unknown as { type: string; value: string; fire(t: string): void };
  assertEquals([pick.type, pick.value], ["color", "#808080"], "the color now");
  pick.value = "#467cff";
  pick.fire("change");
  assertEquals(colorOf(2), [70 / 255, 124 / 255, 1]);
  assertEquals(doc.body.children.length, 0, "the box and its input gone");
  assertEquals(doc.listeners.keydown?.length ?? 0, 0);
  assertEquals(doc.listeners.pointerdown?.length ?? 0, 0);
});

Deno.test("color chooser: a press anywhere outside closes it, even where the press is cancelled (the views cancel theirs, so no mouse event follows; the nightly critic of 2026-12-15, finding 7); the mouse's own event is not what it listens to", () => {
  const { setColor } = setup();
  const doc = new Doc(), chip = doc.createElement("span"), view = doc.createElement("canvas");
  doc.body.append(chip, view);
  openColorChooser(chip as unknown as HTMLElement, [128, 128, 128], setColor(2), doc as unknown as Document);
  assertEquals(doc.listeners.mousedown?.length ?? 0, 0);
  doc.fire("pointerdown", { target: view, defaultPrevented: true });
  assertEquals(doc.box(), undefined);
});

Deno.test("color chooser from the keyboard (the nightly critic of 2026-12-15, finding 8): the arrows across and down the six-wide grid, Home and End, Tab round within the box; Return on a swatch gives it; a choice or Escape gives the focus back to the color", () => {
  const { colorOf, setColor } = setup();
  const doc = new Doc(), chip = doc.createElement("span");
  doc.body.append(chip);
  const key = (k: string, shiftKey = false) => doc.fire("keydown", { key: k, shiftKey });
  const focusedAt = () => doc.swatchEls().findIndex((b) => b === doc.activeElement);
  openColorChooser(chip as unknown as HTMLElement, [128, 128, 128], setColor(2), doc as unknown as Document);
  assertEquals(focusedAt(), 0);
  key("ArrowRight"); assertEquals(focusedAt(), 1);
  key("ArrowDown"); assertEquals(focusedAt(), 1 + PER_ROW);
  key("ArrowUp"); key("ArrowLeft"); assertEquals(focusedAt(), 0);
  key("ArrowLeft"); assertEquals(focusedAt(), 0, "the first stays the first");
  key("End"); assertEquals(focusedAt(), swatches().length - 1);
  const onOther = () => (doc.activeElement as unknown as { tag?: string } | null)?.tag === "input";
  key("Tab"); assertEquals(onOther(), true, "Tab past the last swatch goes to Other colors…");
  key("Tab"); assertEquals(focusedAt(), 0, "and past it comes round to the first");
  key("Tab", true); assertEquals(onOther(), true);
  key("Tab", true); assertEquals(focusedAt(), swatches().length - 1);
  key("Home"); key("ArrowRight"); key("ArrowRight");
  // Return on a focused button is its click (the browser's); the stand-in clicks it.
  (doc.activeElement as El).click();
  assertEquals(colorOf(2).map((v) => Math.round(v * 255)), swatches()[2].rgb);
  assert(doc.activeElement === chip, "the focus is not back on the color");
  openColorChooser(chip as unknown as HTMLElement, [128, 128, 128], setColor(2), doc as unknown as Document);
  key("ArrowRight");
  key("Escape");
  assertEquals(doc.box(), undefined);
  assert(doc.activeElement === chip, "Escape: the focus is not back on the color");
});
