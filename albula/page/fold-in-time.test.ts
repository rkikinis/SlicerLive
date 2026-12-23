// ONE GROUPING ON EVERY FRAME, AND A GROUP IN ITS STRUCTURE'S COLOR (Albula version 2, 2026-11-27; Ron: "Yes" to every
// frame of a segmentation in time folded as the frame on screen; "first frame is still turquoise"). The page's parts as
// page/main.ts wires them (the core, the Segmentations module's list and panel, the Sequences module's series maker), the
// panel on a stand-in for the page's elements: the critic's harness of that evening (qa/2026-11-27-frame-grouping-critic.md),
// its findings made checks.

import { Core } from "../core/core.ts";
import { DISPLAY, SCAN, SERIES_INFO, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { registerSegmentationsPanel } from "../segmentations/page/panel.ts";
import { SeriesMaker } from "../sequences/page/series-maker.ts";
import { LATEST_PALETTE, setPaletteVersion } from "../segmentations/shared/anatomy/palettes.ts";

// ── a fake DOM, enough for the panel ──
class El {
  tagName: string; children: El[] = []; parentElement: El | null = null; listeners: Record<string, ((e: unknown) => void)[]> = {};
  className = ""; textContent = ""; title = ""; dataset: Record<string, string> = {}; value = ""; disabled = false; type = ""; tabIndex = 0;
  scrollTop = 0; scrollLeft = 0; style: Record<string, unknown> = { setProperty() {}, height: "" };
  #html = "";
  classList = { add: (c: string) => { this.className += " " + c; }, remove: () => {}, toggle: () => {}, contains: (c: string) => this.className.split(" ").includes(c) };
  constructor(t: string) { this.tagName = t; }
  get innerHTML() { return this.#html; }
  set innerHTML(v: string) { this.#html = v; if (v === "") this.children = []; }
  append(...xs: (El | string)[]) { for (const x of xs) if (x instanceof El) { x.parentElement = this; this.children.push(x); } }
  appendChild(x: El) { this.append(x); return x; }
  prepend(...xs: El[]) { for (const x of xs) { x.parentElement = this; this.children.unshift(x); } }
  replaceChildren(...xs: El[]) { this.children = []; this.append(...xs); }
  insertAdjacentHTML() {}
  insertBefore(x: El) { this.append(x); return x; }
  all(): El[] { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll() { return this.all(); }
  querySelector() { return null; }
  contains(x: El) { return this.all().includes(x); }
  addEventListener(t: string, f: (e: unknown) => void) { (this.listeners[t] ??= []).push(f); }
  removeEventListener() {}
  setAttribute() {}
  removeAttribute() {}
  focus() {}
  blur() {}
  remove() {}
  closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  get options() { return []; }
  get childNodes() { return this.children; }
  nodeType = 1;
  get firstChild() { return this.children[0] ?? null; }
  fire(t: string, e: Record<string, unknown> = {}) { for (const f of this.listeners[t] ?? []) f({ stopPropagation() {}, preventDefault() {}, metaKey: false, ctrlKey: false, ...e }); }
}
const g = globalThis as unknown as Record<string, unknown>;
g.document = { createElement: (t: string) => new El(t), activeElement: null, body: new El("body") };
const raf: (() => void)[] = [];
g.requestAnimationFrame = (f: () => void) => { raf.push(f); return raf.length; };
const flush = () => { while (raf.length) raf.shift()!(); };

function world(n: number) {
  const core = new Core(standardRegistry());
  const scans = Array.from({ length: n }, (_, v) => {
    const d = core.add(DISPLAY.name, { window: 100 + v, level: 50 }, "test", {}, `d${v}`);
    const s = core.add(SCAN.name, { voxels: new Int16Array(8), dims: [2, 2, 2], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, "test", { dims: [2, 2, 2], ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], refs: { display: [d.ok ? d.id : ""] } }, `v${v}`);
    if (!d.ok || !s.ok) throw new Error("scan");
    const sid = s.id, did = d.id;
    return { scan: sid, display: did, database: "DB", series: "S", patient: "p", volume: v, volumes: n, seriesName: "ZF", label: `${200 + v * 50} ms`, copyLabel: `${200 + v * 50} ms`, timing: { index: v, count: n, label: `${200 + v * 50} ms`, delayMs: 200 + v * 50 } };
  });
  const fns = new Set<() => void>();
  const open = { list: () => scans.map((s) => ({ ...s })), onChange: (f: () => void) => { fns.add(f); return () => fns.delete(f); } };
  return { core, scans, open, tell: () => { for (const f of fns) f(); } };
}

const TS = ["heart", "atrial_appendage_left", "aorta", "pulmonary_vein", "superior_vena_cava", "inferior_vena_cava", "esophagus", "trachea", "sternum",
  "liver", "spleen", "stomach", "lung_upper_lobe_left", "lung_lower_lobe_left", "lung_upper_lobe_right", "lung_middle_lobe_right", "lung_lower_lobe_right",
  ...Array.from({ length: 6 }, (_, i) => `rib_left_${i + 1}`), ...Array.from({ length: 6 }, (_, i) => `rib_right_${i + 1}`),
  "vertebrae_T5", "vertebrae_T6", "vertebrae_T7"];
const TURQ: [number, number, number] = [0.25, 0.8, 0.8];

function setupAll(names = TS) {
  setPaletteVersion(LATEST_PALETTE);
  const w = world(3);
  const segs = new OpenSegmentations(w.core);
  let panelDef: { mount(el: El): void } | undefined;
  const shell = {
    setStatus() {}, confirm: async () => true,
    registerPanel(p: { mount(el: El): void }) { panelDef = p; },
    section(root: El, title: string) { const s = new El("section"); s.className = `sec-${title}`; root.appendChild(s); return s; },
    actions(parent: El) { const a = new El("div"); parent.appendChild(a); return a; }, // Show's row (2026-12-12)
  };
  const panel = registerSegmentationsPanel(shell as never, segs, undefined, undefined);
  const maker = new SeriesMaker(w.core, w.open as never, undefined, undefined, segs as never);
  w.tell();
  const info = w.core.listOf(SERIES_INFO.name)[0].id;
  const openAi = (frame: number, list = names, server = true) => {
    const r = segs.open({
      scan: w.scans[frame].scan, name: "ts.v2:total of ZF", layers: [new Uint8Array(8)], visible: true, opacity: 1,
      structures: list.map((nm, i) => ({ value: i + 1, name: nm, color: (server && nm === "heart" ? TURQ : [((i * 37) % 255) / 255, ((i * 91) % 255) / 255, ((i * 53) % 255) / 255]) as [number, number, number], visible: true, opacity: 1, kept: { fileLabel: nm, networkName: nm, fileValue: i + 1 } })),
      database: "DB", series: "", kept: { model: "ts.v2:total", origin: { madeBy: "haversack" } }, fromFile: true,
    });
    if (!r.ok) throw new Error(r.why);
    segs.useAlbulaColors(r.open.segmentation);
    return r.open.segmentation as string;
  };
  const root = new El("div");
  const mount = () => { panelDef!.mount(root); };
  const step = (to: number) => {
    maker.beforeFrame(info, to);
    const p = w.core.peek<{ player: string }>(info)!.player;
    const r = w.core.setAppearance(p, { frame: to }, "the player");
    if (!r.ok) throw new Error(r.reason);
  };
  const foldBtn = () => root.all().find((e) => e.tagName === "button" && (e.textContent === "Open all" || e.textContent === "Fold groups"));
  // One segmentation's tree; not the list of all structures above it (2026-12-12).
  const rows = () => root.all().filter((e) => e.className.startsWith("sl-anat-row") && !e.className.includes("sl-all-row"));
  const twistyOf = (rowName: string) => {
    const row = rows().find((r) => r.all().some((x) => x.className.startsWith("sl-anat-name") && x.textContent === rowName));
    return row?.all().find((x) => x.className === "sl-anat-twisty");
  };
  const look = (id: string) => segs.lookOf(id)!;
  const st = (id: string) => segs.list().find((x: { segmentation: string }) => x.segmentation === id)!;
  const valueOf = (id: string, nm: string) => st(id).structures.find((x: { kept: { fileLabel?: string } }) => x.kept.fileLabel === nm)!.value as number;
  const idx = (id: string, nm: string) => st(id).structures.findIndex((x: { kept: { fileLabel?: string } }) => x.kept.fileLabel === nm);
  const colorAt = (id: string, nm: string, which: "colors" | "foldColors") => { const i = idx(id, nm); return (look(id)[which] as number[]).slice(3 * i, 3 * i + 3).map((v) => +v.toFixed(3)); };
  return { w, segs, panel, maker, info, openAi, root, mount, step, foldBtn, rows, twistyOf, flush, look, st, valueOf, colorAt };
}

const opts = { sanitizeOps: false, sanitizeResources: false };
const groupsOf = (s: { kept: { mergedGroups?: { labels: number[]; color: number[] }[] } }) => (s.kept.mergedGroups ?? []).map((g) => [...g.labels].sort((a, b) => a - b).join(","));

Deno.test({ name: "a group in its structure's color: an AI result folded on arrival in the server's colors, then given Albula's: the Heart group takes the heart's new color, the folding kept (\"Open all\")", ...opts, fn: () => {
  const h = setupAll();
  h.mount();
  const f0 = h.openAi(0);
  h.flush(); h.panel.refresh(); h.flush();
  assertEquals(h.colorAt(f0, "heart", "foldColors"), h.colorAt(f0, "heart", "colors"));
  assert(JSON.stringify(h.colorAt(f0, "heart", "foldColors")) !== JSON.stringify(TURQ), "not the server's turquoise");
  assertEquals(h.foldBtn()?.textContent, "Open all");
} });

Deno.test({ name: "Merge's review: its colors on a structure of a folded group draw no group color and are not kept in the groups; the groups come back after", ...opts, fn: () => {
  const h = setupAll();
  const f0 = h.openAi(0);
  h.flush();
  const heart = h.valueOf(f0, "heart");
  const before = JSON.stringify(h.st(f0).kept.mergedGroups);
  const was = h.colorAt(f0, "heart", "colors");
  h.segs.drawFolds(f0, false);
  h.segs.restyle(f0, { structures: [{ value: heart, color: [0.9, 0.1, 0.1] }] });
  assert(!(h.look(f0).foldColors as number[]).some((x) => x >= 0), "no group drawn during the review");
  assertEquals(JSON.stringify(h.st(f0).kept.mergedGroups), before);
  h.segs.restyle(f0, { structures: [{ value: heart, color: was as [number, number, number] }] });
  h.segs.drawFolds(f0, true);
  assertEquals(h.colorAt(f0, "heart", "foldColors"), was);
} });

Deno.test({ name: "one grouping on every frame: a joining frame folded as the frame on screen; a color handed over at a step is the group's color too", ...opts, fn: async () => {
  const h = setupAll();
  h.mount();
  const f0 = h.openAi(0);
  const f1 = h.openAi(1);
  await Promise.resolve();
  h.flush();
  assertEquals(groupsOf(h.st(f1)), groupsOf(h.st(f0)));
  h.segs.restyle(f0, { structures: [{ value: h.valueOf(f0, "heart"), color: TURQ }] });
  h.step(1);
  assertEquals(h.colorAt(f1, "heart", "colors"), TURQ);
  assertEquals(h.colorAt(f1, "heart", "foldColors"), TURQ, "the tree and the picture agree");
} });

Deno.test({ name: "one grouping on every frame: a row folded or opened in the panel reaches every frame at once; a step never undoes it", ...opts, fn: async () => {
  const h = setupAll();
  h.mount();
  const f0 = h.openAi(0);
  const f1 = h.openAi(1);
  await Promise.resolve();
  h.flush();
  h.step(1);
  h.panel.refresh(); h.flush();
  const before = groupsOf(h.st(f0));
  const tw = h.twistyOf("Digestive system") ?? h.twistyOf("Rib cage");
  assert(tw, "a folded row to open");
  tw.fire("click");
  h.flush();
  const after = groupsOf(h.st(f0));
  assert(JSON.stringify(after) !== JSON.stringify(before), "the click changed the folding");
  assertEquals(groupsOf(h.st(f1)), after, "the frame on screen folded with it");
  h.step(0);
  h.step(1);
  assertEquals([groupsOf(h.st(f0)), groupsOf(h.st(f1))], [after, after], "kept through the steps");
} });

Deno.test({ name: "[2D] and [3D] on All structures, driven on the panel (2026-12-13): a group's 2D brings what is under it alone into the slices from a segmentation shown in 3D only; Show › All structures does not then flood the slices; Tumor follow-up puts the switches back; 2D again on and off leaves 3D and the eyes alone", ...opts, fn: () => {
  const h = setupAll();
  h.mount();
  const f0 = h.openAi(0);
  h.flush();
  assertEquals([h.look(f0).visible, h.look(f0).visible3D], [0, 1]); // opened from its file: 3D only
  const allRows = () => h.root.all().filter((e) => e.className.includes("sl-all-row"));
  const top = allRows()[0];
  const name = top.all().find((x) => x.className.startsWith("sl-anat-name"))!.textContent;
  const rowNamed = () => allRows().find((r) => r.all().some((x) => x.className.startsWith("sl-anat-name") && x.textContent === name))!;
  const button = (view: string) => rowNamed().all().find((x) => x.className === "sl-anat-view" && x.textContent === view)!;
  const count = Number(top.all().find((x) => x.className === "sl-anat-count")?.textContent);
  assert(count > 0 && count < TS.length, `the first row is a group of some structures: ${name}, ${count}`);
  const sum = (xs: number[] | undefined) => (xs ?? []).reduce((a, b) => a + b, 0);
  button("2D").fire("click");
  h.flush();
  // The segmentation on in the slices, only the group's structures in them; 3D as it was.
  assertEquals([h.look(f0).visible, h.look(f0).visible3D, sum(h.look(f0).structureVisible2D), sum(h.look(f0).structureVisible3D ?? TS.map(() => 1))], [1, 1, count, TS.length]);
  // Show › All structures: every eye open, each structure's switches kept: the slices not flooded.
  const show = (label: string) => h.root.all().find((x) => x.tagName === "button" && x.className === "sl-tool" && x.textContent === label)!;
  show("All structures").fire("click");
  h.flush();
  assertEquals([h.look(f0).visible, sum(h.look(f0).structureVisible2D), sum(h.look(f0).structureVisible)], [1, count, TS.length]);
  // Tumor follow-up: says where (not a lymph node network: 3D only) and puts every structure's switches on again.
  show("Tumor follow-up").fire("click");
  h.flush();
  assertEquals([h.look(f0).visible, h.look(f0).visible3D, sum(h.look(f0).structureVisible2D)], [0, 1, TS.length]);
  // All structures again, then 2D on and off on the row: 3D and the eyes left as they were.
  show("All structures").fire("click");
  h.flush();
  button("2D").fire("click");
  h.flush();
  assertEquals([h.look(f0).visible, sum(h.look(f0).structureVisible2D)], [1, count]);
  button("2D").fire("click");
  h.flush();
  assertEquals([sum(h.look(f0).structureVisible2D), sum(h.look(f0).structureVisible), h.look(f0).visible3D], [0, TS.length, 1]);
  // 3D off on the row: the group's structures now drawn nowhere, so their eyes close (their switches kept).
  button("3D").fire("click");
  h.flush();
  assertEquals([sum(h.look(f0).structureVisible), sum(h.look(f0).structureVisible3D ?? TS.map(() => 1))], [TS.length - count, TS.length]);
  h.maker.close();
} });

/** The rows of the Segmentations list: [first line, second line, the eye's words]. */
const segRows = (root: El) => root.all().filter((e) => e.className.split(" ").includes("sl-seg-root")).map((r) => ({
  row: r, name: r.all().find((x) => x.className.startsWith("sl-seg-root-name"))!.textContent,
  when: r.all().find((x) => x.className === "sl-seg-root-when")?.textContent ?? "",
  eye: r.all().find((x) => x.className.startsWith("sl-anat-eye"))!,
}));

Deno.test({ name: "one row for a segmentation in time (Ron, 2026-12-21, \"let's do a\"): two frames' are one row, saying the frame on screen, in place at a step; its eye off on one frame and on again on the next brings 3D back; All structures' eye says hidden and brings it back; renamed, every frame's is", ...opts, fn: async () => {
  const h = setupAll();
  h.mount();
  const f0 = h.openAi(0), f1 = h.openAi(1);
  await Promise.resolve();
  h.flush(); h.panel.refresh(); h.flush();
  assertEquals(segRows(h.root).map((r) => [r.name, r.when]), [["ts.v2:total", "ZF · 2 of 3 frames · 200 ms"]]);
  h.segs.restyle(f0, { structures: [], visible: true, visible3D: true });
  h.flush();
  const before = segRows(h.root)[0].row;
  h.step(1);
  assertEquals(segRows(h.root)[0].when, "ZF · 2 of 3 frames · 250 ms", "said at the step, before any redraw");
  assert(segRows(h.root)[0].row === before, "the row not drawn again for a step");
  h.step(0); h.flush();
  // The eye: hidden on one frame, shown on the next.
  segRows(h.root)[0].eye.fire("click"); h.flush();
  assertEquals([h.look(f0).visible, h.look(f0).visible3D], [0, 0]);
  h.step(1); h.flush();
  assertEquals([h.look(f1).visible, h.look(f1).visible3D], [0, 0]);
  segRows(h.root)[0].eye.fire("click"); h.flush();
  assertEquals([h.look(f1).visible, h.look(f1).visible3D], [1, 1], "in 3D again (TRACKING-LIST 53)");
  // All structures: hidden by the row's eye, its rows say hidden, and a click brings it back.
  segRows(h.root)[0].eye.fire("click"); h.flush();
  const top = () => h.root.all().filter((e) => e.className.includes("sl-all-row"))[0].all().find((x) => x.className.startsWith("sl-anat-eye"))!;
  assert(top().className.includes("sl-anat-off"), "All structures says hidden");
  assert(top().title.includes("in 1 segmentation"), top().title);
  top().fire("click"); h.flush();
  assertEquals([h.look(f1).visible, h.look(f1).visible3D], [1, 1]);
  assert(!top().className.includes("sl-anat-off"));
  // Show › Nothing, then the row's eye: it says hidden, and its click shows it whole.
  h.root.all().find((x) => x.tagName === "button" && x.className === "sl-tool" && x.textContent === "Nothing")!.fire("click"); h.flush();
  assert(segRows(h.root)[0].eye.className.includes("sl-anat-off"), "nothing drawn is said hidden");
  segRows(h.root)[0].eye.fire("click"); h.flush();
  assert(h.look(f1).structureVisible.every((v) => v === 1));
  // One name.
  assert(h.segs.rename(f1, "Organs · by TotalSegmentator").ok);
  assertEquals([h.segs.nameOf(f0), h.segs.nameOf(f1)], ["Organs · by TotalSegmentator", "Organs · by TotalSegmentator"]);
  h.maker.close();
} });

Deno.test({ name: "every eye of the panel says what is drawn (the critic of 2026-12-21, findings 1, 5 and 7): a segmentation hidden by its row's eye reads hidden under Structures too, and one structure's eye there brings it back with that structure alone; a structure given a new name has it on every frame; a frame's result made again after a rename takes the name", ...opts, fn: async () => {
  const h = setupAll(["heart", "aorta"]);
  h.mount();
  const f0 = h.openAi(0), f1 = h.openAi(1);
  await Promise.resolve();
  h.flush(); h.panel.refresh(); h.flush();
  h.segs.restyle(f0, { structures: [], visible: true, visible3D: true }); h.flush();
  const treeEye = (name: string) => h.rows().find((r) => r.all().some((x) => x.className.startsWith("sl-anat-name") && x.textContent === name))!.all().find((x) => x.className.startsWith("sl-anat-eye"))!;
  assertEquals(treeEye("Aorta").title, "Hide");
  segRows(h.root)[0].eye.fire("click"); h.flush();
  assertEquals(treeEye("Aorta").title, "Show");
  treeEye("Aorta").fire("click"); h.flush();
  const aorta = h.valueOf(f0, "aorta"), heart = h.valueOf(f0, "heart");
  const shown = () => h.segs.stateOf(f0)!.structures.filter((x) => x.visible).map((x) => x.value);
  assertEquals([h.look(f0).visible, h.look(f0).visible3D, shown()], [1, 1, [aorta]]);
  assert(!shown().includes(heart));
  assert(h.segs.nameStructures(f0, [aorta], { name: "Aortic root", color: [1, 0, 0], structure: "aortic_root" }).ok);
  for (const f of [f0, f1]) assert(h.st(f).structures.some((x: { name: string }) => x.name === "Aortic root"), "named on every frame");
  assert(h.segs.rename(f0, "Large vessels").ok);
  const f2 = h.openAi(2, ["heart", "aorta"]);
  await Promise.resolve(); await Promise.resolve();
  h.flush();
  assertEquals(h.segs.nameOf(f2), "Large vessels");
  assertEquals(segRows(h.root).length, 1);
  h.maker.close();
} });
