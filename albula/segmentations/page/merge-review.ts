// MERGE'S REVIEW OF THE PAIRS, ONE AT A TIME (Albula version 2, step 6 piece 6, 2026-11-26). Page code. Version 1's review
// (render/demos/merge-segmentations.ts at the branch v1, startReview, showPair, endReview), moved onto version 2's core: the
// same screen, bar, words and steps. What differs, and why (STEP-6.md, "Piece 6, Merge: the plan"):
//   - The screen is the core's: its layout (Four-Up and back), its views framed on the pair's box (Views.frameTo, version
//     1's __frameTo), each view's place and camera kept and put back; the module column and the bar through the window's
//     frame (the host). The segmentations' switches and colors through the module's own list (appearance only).
//   - "Claimed by both" is opened through the module's own opening and closed at the end; never unsaved work.
//   - The pair is drawn in the review's colors even where a structure is in a folded group of the anatomy tree (drawn in the
//     group's one color): version 1's review predates the folding, which covered its colors (seen 2026-11-26, the heart in
//     its group's pink). The folding is left as it is and drawn again at the end.
//   - Version 1 switched volume rendering off during the review (it rebuilt 1.2 GB at every step); version 2 has none yet
//     (step 10).
//   - The drawing order: "claimed by both" is put in front of the others on its scan (drawInFront), where version 1 set its
//     zOrder to 1000.
// Version 1's words follow.
//
// REVIEW THE PAIRS ONE AT A TIME. Ron, 2026-09-21: "In order to make decisions, I would need to inspect each pair in cross
// sections. Four up would be the right layout. I would want only the pair at hand visible over the cross sections and in 3d,
// make a decision and step to the next structure." And: "a bar for text and buttons taking up about 20% of the window on
// top ... maximize the image display area and zoom to the extent of the structures inspected."
//
// The whole window becomes the review: the module column goes, a bar takes the top fifth, the layout is Four-Up, every
// segmentation but the two structures of the pair is hidden, the slices are zoomed to the two structures and positioned
// through their shared voxels, the 3D view is fitted to the same two. One color scheme for every pair; the shared voxels are
// one temporary segmentation (one segment per pair, yellow) so they draw over the two colors. Nothing touches the voxels:
// the review sets decisions and display, and Back to the list -- a separate click, so a person at the bottom of the list
// can go back over pairs (Ron) -- puts everything back.

import { lendScreen } from "../../core/screen-lent.ts";
import type { Views } from "../../core/views/views.ts";
import type { CameraData, ViewPlaceData } from "../../core/kinds.ts";
import { type MergeInput, type Overlap, overlapGeometry, type OverlapGeometry, overlapKey, sharedLabelmap, structureKey, type VoxelBox, type Winner } from "./merge.ts";
import type { OpenSegmentations } from "./open-segmentations.ts";

type Vec3 = [number, number, number];
/** The review's one color scheme, for every pair (Ron: "one color scheme for all the comparisons"). */
const REVIEW_A: Vec3 = [224 / 255, 138 / 255, 60 / 255]; // the first segmentation's structure: orange
const REVIEW_B: Vec3 = [79 / 255, 143 / 255, 214 / 255]; // the second's: blue
const REVIEW_SHARED: Vec3 = [248 / 255, 215 / 255, 100 / 255]; // claimed by both: yellow, over the two
/** Slicer's Four-Up (core/views/layouts.ts). */
export const FOUR_UP = 3;
/** Its name in the session's record. */
const BY = "Merge's review";

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n: number) => n.toLocaleString();

/** ijk (voxel center) -> RAS through a row-major 4x4. */
const ijkToRas = (m: number[], p: Vec3): Vec3 => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];
/** The RAS box around a voxel box (all eight corners, half a voxel out). */
export const rasBoxOf = (m: number[], b: VoxelBox): [Vec3, Vec3] => {
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const i of [b[0] - 0.5, b[3] + 0.5]) for (const j of [b[1] - 0.5, b[4] + 0.5]) for (const k of [b[2] - 0.5, b[5] + 0.5]) {
    const r = ijkToRas(m, [i, j, k]);
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], r[a]); hi[a] = Math.max(hi[a], r[a]); }
  }
  return [lo, hi];
};
const unionBox = (a: VoxelBox, b: VoxelBox): VoxelBox => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])];

/** WHAT MERGE ASKS OF THE PAGE AROUND IT (page/main.ts gives it): a scan's short label, for the result's name (version 1's
 *  volume name: "CT NEPHROGENIC", not the patient and the day; empty when unknown); for the review, the core's views, the
 *  module column hidden and shown (version 1's setSidebarVisible), the bar put above the views and taken away. */
export interface MergeHost {
  scanLabel(scan: string): string;
  views: Pick<Views, "layout" | "setLayout" | "cells" | "place" | "camera" | "restorePlace" | "restoreCamera" | "frameTo">;
  setModulesShown(shown: boolean): void;
  /** Puts the bar at the top of the window, above the views (version 1: before the window's body). */
  addBar(bar: HTMLElement): void;
}

export interface ReviewOptions {
  host: MergeHost;
  open: OpenSegmentations;
  inputs: readonly MergeInput[];
  overlaps: readonly Overlap[];
  /** The window's decisions and structures left out: the review changes them in place. */
  decisions: Map<string, Winner>;
  leaveOut: Set<string>;
  status: (s: string) => void;
  /** Told once everything is put back (Back to the list, or the window closed). */
  ended: () => void;
}

/** One segmentation as it was shown before the review. */
/** Each structure's own switches in the slices and in 3D too (2026-12-13), put back at the end; the pair shown in both. */
interface SegSnapshot { visible: boolean; visible3D: boolean; order?: number; eye: { was3D?: number; unsaid3D?: number; only3D?: boolean }; structures: { value: number; visible: boolean; visible2D: boolean; visible3D: boolean; color: Vec3 }[] }

/** Starts the review; `end` puts everything back. Undefined when it cannot start (said in the status line). */
export function startReview(o: ReviewOptions): { end(): void } | undefined {
  const { inputs, overlaps, decisions, leaveOut, host, open } = o;
  if (!inputs.length || !overlaps.length) return undefined;
  const labels = open.labelsOf(inputs[0].id);
  const first = open.list().find((s) => s.segmentation === inputs[0].id);
  if (!labels || !first) { o.status("the volume's geometry is not in the scene; cannot review"); return undefined; }
  const t0 = performance.now();
  o.status("measuring where the pairs meet…");
  const geometry: OverlapGeometry = overlapGeometry([...inputs], labels.dims);
  const ijkToRAS = labels.ijkToRAS;
  const order = inputs.map((i) => i.id);

  // What is on screen now, so Back to the list can put it back: every segmentation's switches and colors, the layout, each
  // view's place and camera (those of Four-Up too, kept before they are framed).
  const snapshot = new Map<string, SegSnapshot>();
  for (const s of open.list()) {
    const st = open.stateOf(s.segmentation);
    if (st) snapshot.set(s.segmentation, { visible: st.visible, visible3D: st.visible3D, order: open.orderOf(s.segmentation), eye: open.eyeMemory(s.segmentation), structures: st.structures.map((x) => ({ value: x.value, visible: x.visible, visible2D: x.visible2D !== false, visible3D: x.visible3D !== false, color: [...x.color] as Vec3 })) });
  }
  const layoutId = host.views.layout();
  const places = new Map<string, ViewPlaceData>(), cameras = new Map<string, CameraData>();
  const keepViews = () => {
    for (const c of host.views.cells()) {
      if (c.kind === "slice" && !places.has(c.name)) { const p = host.views.place(c.name); if (p) places.set(c.name, structuredClone(p)); }
      if (c.kind === "3d" && !cameras.has(c.name)) { const k = host.views.camera(c.name); if (k) cameras.set(c.name, { ...k }); }
    }
  };
  keepViews();

  // The shared voxels as one temporary segmentation, drawn over everything.
  let sharedId: string | null = null;
  const shared = sharedLabelmap([...inputs], overlaps);
  const nameOf = (input: number, label: number) => inputs[input].segments.find((x) => x.labelValue === label)?.name ?? `label ${label}`;
  const made = open.open({
    scan: first.scan, name: "claimed by both (merge review)", layers: [shared.labelmap], visible: true, visible3D: false, opacity: 1,
    structures: overlaps.slice(0, shared.marked).map((x, i) => ({ value: i + 1, name: `claimed by both: ${nameOf(x.a.input, x.a.label)} / ${nameOf(x.b.input, x.b.label)}`, color: REVIEW_SHARED, visible: true, opacity: 1, kept: {} })),
    database: first.database, series: "", kept: { origin: { local: true, review: true } },
  });
  // Said with the review's first line, not before it (it was written over at once: the critic of Merge, finding 10).
  let unshared = "";
  if (made.ok) { sharedId = made.open.segmentation; open.drawInFront(sharedId); }
  else unshared = ` — the shared voxels could not be drawn: ${made.why}`;

  // Everything else off; the two inputs on, with every structure hidden until showPair, each in its own color (a folded
  // group's one color would cover the review's: drawFolds).
  for (const [id, snap] of snapshot) {
    if (order.includes(id)) { open.restyle(id, { visible: true, visible3D: true, structures: snap.structures.map((x) => ({ value: x.value, visible: false })) }); open.drawFolds(id, false); }
    else open.restyle(id, { visible: false, visible3D: false, structures: [] });
  }
  // The window out of the way (merge-window.ts), the module column gone, the bar in, Four-Up.
  const bar = document.createElement("div");
  bar.className = "sl-merge-review-bar";
  host.addBar(bar);
  host.setModulesShown(false);
  host.views.setLayout(FOUR_UP);
  // THE SCREEN LENT (core/screen-lent.ts; the critic of Merge, finding 6): the scene's keeping of its unsaved work, its Save,
  // opening and closing wait; what is shown now is not the scene.
  const giveBack = lendScreen("Merge's review is on the screen: finish it with Back to the list first.");
  // AN INPUT CLOSED DURING THE REVIEW (its scan removed, say) ends it, everything put back (finding 2) but the views'
  // places and cameras: what comes next (another patient's series, say) is not framed on the old scans (the night critic of
  // 2026-11-26, finding 6). "Claimed by both" closed by someone else is forgotten.
  const stopWatch = open.onClosing((id) => {
    if (ended) return;
    if (id === sharedId) sharedId = null;
    else if (order.includes(id)) end(false);
  });
  // A SEGMENTATION THAT ARRIVES DURING THE REVIEW (an AI run that finishes) is kept hidden until the screen is given back,
  // and shown then as it came: the review's screen shows only the pair (the night critic of 2026-11-26, finding 4).
  const stopArrivals = open.onChange(() => {
    if (ended) return;
    for (const s of open.list()) {
      if (snapshot.has(s.segmentation) || s.segmentation === sharedId) continue;
      const st = open.stateOf(s.segmentation);
      if (!st) continue;
      snapshot.set(s.segmentation, { visible: st.visible, visible3D: st.visible3D, order: open.orderOf(s.segmentation), eye: open.eyeMemory(s.segmentation), structures: st.structures.map((x) => ({ value: x.value, visible: x.visible, visible2D: x.visible2D !== false, visible3D: x.visible3D !== false, color: [...x.color] as Vec3 })) });
      open.restyle(s.segmentation, { visible: false, visible3D: false, structures: [] });
    }
  });
  let at = 0, ended = false;
  o.status(`review: ${overlaps.length} pairs measured in ${((performance.now() - t0) / 1000).toFixed(1)}s${unshared}`);

  function showPair(i: number) {
    if (ended) return;
    at = Math.max(0, Math.min(overlaps.length - 1, i));
    const x = overlaps[at], key = overlapKey(x);
    const idA = inputs[x.a.input].id, idB = inputs[x.b.input].id;
    // Only the pair: every structure of the two inputs off, the two on in the review colors; one write per segmentation.
    const showOnly = (id: string, keep: Map<number, Vec3>) => {
      const st = open.stateOf(id);
      if (!st) return;
      open.restyle(id, { structures: st.structures.map((sg) => { const c = keep.get(sg.value); return c ? { value: sg.value, visible: true, visible2D: true, visible3D: true, color: c } : { value: sg.value, visible: false }; }) });
    };
    const keepA = new Map<number, Vec3>([[x.a.label, REVIEW_A]]), keepB = new Map<number, Vec3>([[x.b.label, REVIEW_B]]);
    if (idA === idB) { keepA.set(x.b.label, REVIEW_B); showOnly(idA, keepA); }
    else { for (const id of order) showOnly(id, id === idA ? keepA : id === idB ? keepB : new Map()); }
    if (sharedId) showOnly(sharedId, new Map([[at + 1, REVIEW_SHARED]]));
    // Frame: zoomed to the two structures, positioned through their shared voxels.
    const ba = geometry.boxes.get(structureKey(x.a.input, x.a.label)), bb = geometry.boxes.get(structureKey(x.b.input, x.b.label));
    const c = geometry.centroids.get(key);
    if (ba && bb) {
      const [lo, hi] = rasBoxOf(ijkToRAS, unionBox(ba, bb));
      host.views.frameTo(lo, hi, c ? ijkToRas(ijkToRAS, c) : undefined, BY);
    }
    // The bar.
    const outA = leaveOut.has(structureKey(x.a.input, x.a.label)), outB = leaveOut.has(structureKey(x.b.input, x.b.label));
    const settled = outA || outB;
    const w = decisions.get(key) ?? "a";
    const decided = overlaps.filter((y) => decisions.has(overlapKey(y)) || leaveOut.has(structureKey(y.a.input, y.a.label)) || leaveOut.has(structureKey(y.b.input, y.b.label))).length;
    const sw = (rgb: Vec3) => `<span class="sl-merge-sw" style="background:rgb(${rgb.map((v) => Math.round(v * 255)).join(",")})"></span>`;
    bar.innerHTML = `
      <div class="sl-merge-step"><span class="sl-merge-step-n">Pair ${at + 1} of ${overlaps.length}</span>
        <span class="sl-netb-dim">${fmt(x.voxels)} voxels claimed by both · largest first${at >= shared.marked ? " · not drawn in yellow (more than 255 pairs)" : ""}</span>
        <span class="sl-netb-dim">${decided} decided · ${overlaps.length - decided} to go</span></div>
      <div class="sl-merge-pair">
        <div class="sl-merge-side">
          <div class="sl-netb-dim">from ${escapeHtml(inputs[x.a.input].name)}</div>
          <label><input type="radio" name="sl-merge-rv" value="a"${w === "a" ? " checked" : ""}${settled ? " disabled" : ""}> ${sw(REVIEW_A)}${outA ? "<s>" : ""}${escapeHtml(nameOf(x.a.input, x.a.label))}${outA ? "</s>" : ""}</label>
          <label class="sl-merge-drop"><input type="checkbox" data-out="${structureKey(x.a.input, x.a.label)}"${outA ? " checked" : ""}> leave this structure out of the merge entirely</label>
        </div>
        <div class="sl-netb-dim">${settled ? (outA && outB ? "both left out" : outA ? "left out — the voxels go to the right" : "left out — the voxels go to the left") : "or"}</div>
        <div class="sl-merge-side">
          <div class="sl-netb-dim">from ${escapeHtml(inputs[x.b.input].name)}</div>
          <label><input type="radio" name="sl-merge-rv" value="b"${w === "b" ? " checked" : ""}${settled ? " disabled" : ""}> ${sw(REVIEW_B)}${outB ? "<s>" : ""}${escapeHtml(nameOf(x.b.input, x.b.label))}${outB ? "</s>" : ""}</label>
          <label class="sl-merge-drop"><input type="checkbox" data-out="${structureKey(x.b.input, x.b.label)}"${outB ? " checked" : ""}> leave this structure out of the merge entirely</label>
        </div>
      </div>
      <div class="sl-merge-btns">
        <div><button data-act="prev"${at === 0 ? " disabled" : ""}>◀ Previous</button> <button data-act="skip"${at === overlaps.length - 1 ? " disabled" : ""}>Skip</button> <button class="sl-primary" data-act="decide">${settled ? "Next ▶" : at === overlaps.length - 1 ? "Decide" : "Decide and next ▶"}</button></div>
        <div><button data-act="back">Back to the list</button></div>
        <div class="sl-netb-dim">${sw(REVIEW_A)} first · ${sw(REVIEW_B)} second · ${sw(REVIEW_SHARED)} claimed by both</div>
      </div>`;
    bar.querySelectorAll<HTMLInputElement>("input[data-out]").forEach((cb) => cb.addEventListener("change", () => {
      if (cb.checked) leaveOut.add(cb.dataset.out!); else leaveOut.delete(cb.dataset.out!);
      showPair(at);
    }));
    bar.querySelector<HTMLButtonElement>("[data-act=prev]")!.addEventListener("click", () => showPair(at - 1));
    bar.querySelector<HTMLButtonElement>("[data-act=skip]")!.addEventListener("click", () => showPair(at + 1));
    bar.querySelector<HTMLButtonElement>("[data-act=decide]")!.addEventListener("click", () => {
      if (!settled) {
        const v = bar.querySelector<HTMLInputElement>("input[name=sl-merge-rv]:checked")?.value as Winner | undefined;
        if (v) decisions.set(key, v);
      }
      // The last pair stays: leaving is its own click (Ron).
      showPair(at < overlaps.length - 1 ? at + 1 : at);
    });
    bar.querySelector<HTMLButtonElement>("[data-act=back]")!.addEventListener("click", () => end());
  }

  function end(putViewsBack = true) {
    if (ended) return;
    ended = true;
    stopArrivals();
    if (sharedId) open.close(sharedId);
    for (const [id, snap] of snapshot) {
      if (!open.stateOf(id)) continue;
      open.restyle(id, { visible: snap.visible, visible3D: snap.visible3D, structures: snap.structures.map((x) => ({ value: x.value, visible: x.visible, visible2D: x.visible2D, visible3D: x.visible3D, color: x.color })) });
      // The places in the drawing order "claimed by both"'s opening renumbered (the module orders a scan's segmentations at
      // each opening), as they were.
      if (snap.order !== undefined) open.setOrder(id, snap.order);
      if (order.includes(id)) open.drawFolds(id, true);
      // What the panel's eye remembered, which the switches above made it forget (finding 3).
      open.putEyeMemory(id, snap.eye);
    }
    bar.remove();
    host.setModulesShown(true);
    host.views.setLayout(layoutId);
    // The views as they were: after the layout, so the views that come back are framed as before.
    if (putViewsBack) {
      for (const [cell, p] of places) host.views.restorePlace(cell, p, BY);
      for (const [cell, k] of cameras) host.views.restoreCamera(cell, k, BY);
    }
    stopWatch();
    giveBack();
    o.ended();
  }

  // THE FIRST PAIR ONCE FOUR-UP HAS ITS SIZES: views it makes the first time have none until laid out, and frameTo frames
  // only views with a size (finding 4); their places kept then, to be put back.
  let firstShown = false;
  const first0 = () => { if (firstShown || ended) return; firstShown = true; keepViews(); showPair(0); };
  requestAnimationFrame(() => requestAnimationFrame(first0));
  setTimeout(first0, 250);
  return { end };
}
