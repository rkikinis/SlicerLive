// THE MERGE WINDOW (Albula version 2, step 6 piece 6, 2026-11-26; Ron, 16:02: "no change of the interface and functionality
// just adaptation to the new architecture"). Page code. Version 1's render/demos/merge-segmentations.ts at the branch v1,
// moved onto version 2's core: the same window, words, buttons and defaults. What differs, and why (STEP-6.md, "Piece 6,
// Merge: the plan"):
//   - It works on the Segmentations module's list of what is open (open-segmentations.ts), not on the scene's nodes; the
//     labels are read from the core and never changed; the result is opened through the module's own opening, as an AI
//     result is, not saved in a database until the person saves it.
//   - A segmentation whose structures overlap one another (a second label map in the core) is refused, with why: version 1
//     could not hold one, and the merge would drop voxels without saying so.
//   - Grow from seeds' "Outside" class, which version 1 left out of every merge, comes with the editor (step 8).
//   - The review of the pairs (the second part of this piece) is in merge-review.ts.
//   - An input's network is its `origin.task`, else its `model` (one opened from the database or a scene keeps it there).
//   - Escape does not close the window while its review is on (version 1 closed it, dropping every decision).
//   - Fixed from version 1 on the way: a click on a row's "wins" no longer counts as a tick (version 1's tick handler took
//     every input of the row, the radio's too, and put an empty entry into the order); every name is escaped, the settled
//     rows' and the review bar's too.
// Version 1's header follows.
//
// The Merge window: several segmentations of one volume become one new segmentation.
//
// Ron: "Moose does everything separate: abdominal organs, cardiac, digestive system. How do I merge them once they are
// listed in segmentations?" And on the voxels two networks both claim: "it will require user input at runtime."
//
// So: tick the segmentations, in the order that should win where nothing else is said; Find overlaps counts, per pair of
// structures, the voxels both claim and puts a choice beside each; Merge writes one labelmap and one segment list, as a NEW
// segmentation derived from the inputs. The inputs stay. The logic is in merge.ts; this is the window.

import { openFloatingWindow } from "../../core/frame/floating-window.ts";
import { runAction } from "../../core/frame/frame.ts";
import { countContested, findOverlaps, type MergeInput, mergeLabelmaps, type Overlap, overlapKey, structureKey, type Winner } from "./merge.ts";
import type { OpenSegmentations } from "./open-segmentations.ts";
import { type MergeHost, startReview } from "./merge-review.ts";

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n: number) => n.toLocaleString();

/** One segmentation the window lists (version 1's MergeRoot): the core's entry, its name, the scan it lies on, its
 *  structures with their colors and catalog keys. */
export interface MergeRoot { id: string; name: string; /** Of one in time, its frame ("250 ms"). */ frame?: string; sourceId: string; segments: { labelValue: number; name: string; color: [number, number, number]; structure?: string }[] }

/** The segmentations open now, as the window lists them (in the module's order). */
export function mergeRoots(open: OpenSegmentations): MergeRoot[] {
  const out: MergeRoot[] = [];
  for (const s of open.list()) {
    const st = open.stateOf(s.segmentation);
    if (!st) continue;
    out.push({
      id: s.segmentation, name: st.name, ...(open.frameOf(s.segmentation) ? { frame: open.frameOf(s.segmentation) } : {}), sourceId: s.scan,
      segments: st.structures.map((x) => ({ labelValue: x.value, name: x.name, color: x.color, ...(typeof x.kept.structure === "string" && x.kept.structure ? { structure: x.kept.structure } : {}) })),
    });
  }
  return out;
}

/** THE LABELS OF THE TICKED ONES, as version 1's loadInputs gave them: the first label map of each, its structures, its
 *  network (`origin.task`). A segmentation not open any more, or with structures that overlap one another, is refused. */
export function mergeInputs(open: OpenSegmentations, roots: readonly MergeRoot[], order: readonly string[]): MergeInput[] {
  const out: MergeInput[] = [];
  for (const id of order) {
    const r = roots.find((x) => x.id === id), labels = open.labelsOf(id), st = open.stateOf(id);
    if (!r || !labels || !st) throw new Error(`"${r?.name ?? "A segmentation"}" is no longer open`);
    if (labels.layers.length > 1) throw new Error(`Some structures of "${r.name}" overlap one another; Merge takes only segmentations whose structures do not overlap`);
    // ITS NETWORK: what made it (an AI result opened this session: `origin.task`), else the model it was opened with (one
    // from the database window or a scene: `model`), so the merged file names its networks and is not written as drawn by
    // hand (version 1's MergeInput.task; its critic 2026-09-17, finding 7; this one's, 2026-11-26, finding 1).
    const task = (st.kept.origin as { task?: unknown } | undefined)?.task ?? st.kept.model;
    out.push({ id, name: r.name, labelmap: labels.layers[0], segments: r.segments.map((s) => ({ ...s })), ...(typeof task === "string" && task ? { task } : {}) });
  }
  return out;
}

/** WHAT MERGE OPENS (version 1's createSegmentationFromLabelmap with Merge's options): the merged labels on the first one's
 *  scan, the structures that have voxels (version 1 listed no structure without one), named as version 1 named it, not saved
 *  in a database, with version 1's record of what made it. The inputs by name and series: version 1's node ids last only
 *  the session in version 2. */
export function openMerged(open: OpenSegmentations, inputs: readonly MergeInput[], r: ReturnType<typeof mergeLabelmaps>, decisions: ReadonlyMap<string, Winner>, leaveOut: ReadonlySet<string>, scanLabel: (scan: string) => string): { ok: true; id: string; name: string; structures: number } | { ok: false; why: string } {
  const first = open.list().find((s) => s.segmentation === inputs[0]?.id);
  if (!first) return { ok: false, why: "The first segmentation is no longer open" };
  // EVERY INPUT STILL OPEN, WITH THE LABELS IT WAS READ WITH: the labels in hand are the core's own memory, which it hands
  // on once let go (the critic of Merge, 2026-11-26, finding 5).
  for (const i of inputs) if (open.labelsOf(i.id)?.layers[0] !== i.labelmap) return { ok: false, why: `"${i.name}" is no longer open as it was when the overlaps were found; find them again` };
  const sourceName = scanLabel(first.scan);
  const names = inputs.map((i) => i.name.replace(/ of .*$/, ""));
  const name = `merged: ${names.join(" + ")}${sourceName ? ` of ${sourceName}` : ""}`;
  const seen = new Uint8Array(256);
  for (let i = 0; i < r.labelmap.length; i++) seen[r.labelmap[i]] = 1;
  const kept = r.segments.filter((s) => seen[s.labelValue] === 1);
  const series = (id: string) => open.list().find((s) => s.segmentation === id)?.series ?? "";
  const opened = open.open({
    scan: first.scan, name, layers: [r.labelmap], visible: true, opacity: 1,
    structures: kept.map((s) => ({ value: s.labelValue, name: s.name, color: [...s.color] as [number, number, number], visible: true, opacity: 1, kept: s.structure ? { structure: s.structure } : {} })),
    database: first.database, series: "",
    kept: {
      origin: {
        local: true,
        // Derived from the inputs, and the decisions written down with it, so the result can say where each voxel's owner
        // came from; the inputs' networks travel with the result, so the SEG can say what made it (version 1's critic,
        // 2026-09-17, finding 7).
        merged: inputs.map((i) => ({ name: i.name, ...(series(i.id) ? { series: series(i.id) } : {}) })),
        decisions: Object.fromEntries(decisions), contested: r.contested,
        ...(leaveOut.size ? { leftOut: [...leaveOut] } : {}),
        ...(inputs.some((i) => i.task) ? { task: inputs.map((i) => i.task).filter(Boolean).join(" + ") } : {}),
      },
    },
  });
  if (!opened.ok) return { ok: false, why: opened.why };
  return { ok: true, id: opened.open.segmentation, name, structures: kept.length };
}

export interface MergeOptions {
  open: OpenSegmentations;
  status: (s: string) => void;
  /** The new segmentation's entry, once it is open. */
  onMerged: (segmentation: string) => void;
  /** What Merge asks of the page around it: the scan's short label, and for the review the views (merge-review.ts). */
  host: MergeHost;
}

export function openMergeWindow(o: MergeOptions): void {
  const roots = mergeRoots(o.open);
  // The window closing (its lights, or Escape) during a review would leave the app rearranged.
  let onWindowClose: (() => void) | undefined;
  // Escape is not the window's while its review is on (it is hidden; closing it dropped every decision: the critic of
  // Merge, 2026-11-26, finding 7; version 1 closed it).
  let reviewing = false;
  const win = openFloatingWindow({ title: "Merge segmentations", size: { w: 820, h: 640 }, zIndex: 2100, onClose: () => onWindowClose?.(), escapeElsewhere: () => reviewing });
  const { box } = win;
  const body = document.createElement("div");
  body.className = "sl-merge";
  body.innerHTML = `
    <div class="sl-merge-scroll">
    <p class="sl-merge-lead">Tick the segmentations to combine. Where two of them claim the same voxel, the one marked <b>wins</b> keeps it — every pair below can still be decided the other way. The result is a new segmentation; these stay as they are.</p>
    <div class="sl-merge-list"></div>
    <div class="sl-merge-overlaps"></div>
    </div>
    <div class="sl-merge-foot">
      <span class="sl-merge-note"></span>
      <button class="sl-merge-find">Find overlaps</button>
      <button class="sl-merge-review" disabled title="Look at each pair in the slices and in 3D, one at a time, and decide">Review pairs…</button>
      <button class="sl-primary sl-merge-go" disabled>Merge</button>
    </div>`;
  box.appendChild(body);
  const q = <T extends Element>(sel: string) => body.querySelector(sel) as T;
  const listEl = q<HTMLElement>(".sl-merge-list"), overlapsEl = q<HTMLElement>(".sl-merge-overlaps"), note = q<HTMLElement>(".sl-merge-note");
  const findBtn = q<HTMLButtonElement>(".sl-merge-find"), goBtn = q<HTMLButtonElement>(".sl-merge-go"), reviewBtn = q<HTMLButtonElement>(".sl-merge-review");

  // Ticked, with the WINNER first: this is the priority. The winner is chosen with a radio on its row, and defaults to the
  // ticked segmentation with the FEWEST structures -- the specialist. Ron, with ts:total (111) and ts:lung_vessels (4)
  // ticked in that order and the window defaulting the other way: "I am confused ... lung vessels replace every voxel where
  // they are." A network that segments four things has looked harder at them than one that segments a hundred and eleven,
  // so it wins by default; the radio says so and changes it in one click.
  const order: string[] = [];
  let winner: string | undefined;
  let winnerChosen = false; // by a click on the radio; until then the default is recomputed on every tick
  const structuresOf = (id: string) => roots.find((r) => r.id === id)?.segments.length ?? 0;
  /** Put the winner first; the rest keep their tick order. */
  const settle = () => {
    if (!winnerChosen || !winner || !order.includes(winner)) {
      winner = order.length ? [...order].sort((a, b) => structuresOf(a) - structuresOf(b))[0] : undefined;
      winnerChosen = false;
    }
    if (winner) { order.splice(order.indexOf(winner), 1); order.unshift(winner); }
  };
  let inputs: MergeInput[] | null = null; // labelmaps in hand, in `order`
  let overlaps: Overlap[] | null = null;
  const decisions = new Map<string, Winner>();
  /** Structures dropped from the result entirely (structureKey). Set in the review. */
  const leaveOut = new Set<string>();

  const sourceOf = (id: string) => roots.find((r) => r.id === id)?.sourceId;
  const firstSource = () => order.length ? sourceOf(order[0]) : undefined;

  function paintList() {
    const src = firstSource();
    listEl.innerHTML = roots.map((r) => {
      const at = order.indexOf(r.id);
      const otherVolume = src !== undefined && r.sourceId !== src;
      const srcName = o.host.scanLabel(r.sourceId);
      // Two controls on one row, so two labels: the tick (checkbox, number, name) and, once two are ticked, "wins" (radio).
      // Not one label around both -- a click on the radio would toggle the checkbox too.
      return `<div class="sl-merge-row${otherVolume ? " sl-merge-row-off" : ""}" title="${otherVolume ? "on a different volume than the first ticked — a merge needs one volume" : srcName ? `on ${escapeHtml(srcName)}` : ""}">
        <label class="sl-merge-tick">
          <input type="checkbox" data-id="${r.id}"${at >= 0 ? " checked" : ""}${otherVolume ? " disabled" : ""}>
          <span class="sl-merge-prio">${at >= 0 ? at + 1 : ""}</span>
          <span class="sl-merge-name">${escapeHtml(r.name)}${r.frame ? ` · ${escapeHtml(r.frame)}` : ""}</span>
        </label>
        ${at >= 0 && order.length >= 2 ? `<label class="sl-merge-wins" title="Where this and another claim the same voxel, this one keeps it"><input type="radio" name="sl-merge-winner" data-win="${r.id}"${r.id === winner ? " checked" : ""}> wins</label>` : ""}
        <span class="sl-merge-n">${r.segments.length} structure${r.segments.length === 1 ? "" : "s"}</span>
      </div>`;
    }).join("");
    listEl.querySelectorAll<HTMLInputElement>("input[data-id]").forEach((c) => c.addEventListener("change", () => {
      const id = c.dataset.id!;
      if (c.checked) order.push(id); else order.splice(order.indexOf(id), 1);
      settle();
      inputs = null; overlaps = null; decisions.clear(); leaveOut.clear();
      paint();
    }));
    listEl.querySelectorAll<HTMLInputElement>("input[data-win]").forEach((rd) => rd.addEventListener("change", () => {
      winner = rd.dataset.win!; winnerChosen = true;
      settle();
      // The labelmaps in hand follow `order`, so a new winner means a new first input: the overlaps are found again (cheap
      // against the read) and every pair defaults to the winner.
      inputs = null; overlaps = null; decisions.clear(); leaveOut.clear();
      paint();
    }));
  }

  function paintOverlaps() {
    if (!overlaps || !inputs) { overlapsEl.innerHTML = ""; return; }
    if (!overlaps.length) {
      overlapsEl.innerHTML = `<p class="sl-merge-ok">No voxel is claimed by more than one of these. Nothing to decide.</p>`;
      return;
    }
    const ins = inputs;
    const nameOf = (input: number, label: number) => ins[input].segments.find((s) => s.labelValue === label)?.name ?? `label ${label}`;
    // Each voxel counted once, whatever the number of claims on it; the pair rows below can add up to more than this when
    // three inputs meet (version 1's critic, 2026-09-17, finding 12).
    const total = countContested(ins);
    overlapsEl.innerHTML = `<p class="sl-merge-lead"><b>${fmt(total)} voxels</b> are claimed by ${ins.length > 2 ? "more than one structure" : "two structures"}, in ${overlaps.length} pair${overlaps.length === 1 ? "" : "s"}. For each, which keeps them${ins.length > 2 ? " (with three or more inputs the decisions are applied in the order the inputs are listed, one pair at a time)" : ""}:</p>
      <div class="sl-merge-bulk">All to: ${ins.map((inp, i) => `<button data-all="${i}">${escapeHtml(inp.name)}</button>`).join(" ")}</div>
      <table class="sl-merge-table"><thead><tr><th class="sl-netb-num">voxels</th><th>from ${ins.length > 2 ? "the earlier" : escapeHtml(ins[0].name)}</th><th></th><th>from ${ins.length > 2 ? "the later" : escapeHtml(ins[1].name)}</th></tr></thead><tbody>` +
      overlaps.map((x) => {
        const key = overlapKey(x), w = decisions.get(key) ?? "a";
        const outA = leaveOut.has(structureKey(x.a.input, x.a.label)), outB = leaveOut.has(structureKey(x.b.input, x.b.label));
        if (outA || outB) {
          return `<tr class="sl-merge-settled">
          <td class="sl-netb-num">${fmt(x.voxels)}</td>
          <td>${outA ? "<s>" : ""}${escapeHtml(nameOf(x.a.input, x.a.label))}${outA ? "</s>" : ""}</td>
          <td class="sl-netb-dim">${outA && outB ? "both left out" : outA ? "left out — the voxels go right" : "left out — the voxels go left"}</td>
          <td>${outB ? "<s>" : ""}${escapeHtml(nameOf(x.b.input, x.b.label))}${outB ? "</s>" : ""}</td>
        </tr>`;
        }
        return `<tr>
          <td class="sl-netb-num">${fmt(x.voxels)}</td>
          <td><label><input type="radio" name="${key}" value="a"${w === "a" ? " checked" : ""}> ${escapeHtml(nameOf(x.a.input, x.a.label))}${ins.length > 2 ? ` <span class="sl-netb-dim">(${escapeHtml(ins[x.a.input].name)})</span>` : ""}</label></td>
          <td class="sl-netb-dim">or</td>
          <td><label><input type="radio" name="${key}" value="b"${w === "b" ? " checked" : ""}> ${escapeHtml(nameOf(x.b.input, x.b.label))}${ins.length > 2 ? ` <span class="sl-netb-dim">(${escapeHtml(ins[x.b.input].name)})</span>` : ""}</label></td>
        </tr>`;
      }).join("") + `</tbody></table>`;
    overlapsEl.querySelectorAll<HTMLInputElement>("input[type=radio]").forEach((r) => r.addEventListener("change", () => {
      decisions.set(r.name, r.value as Winner);
    }));
    overlapsEl.querySelectorAll<HTMLButtonElement>("[data-all]").forEach((b) => b.addEventListener("click", () => {
      const i = +b.dataset.all!;
      for (const x of overlaps!) {
        if (x.a.input === i) decisions.set(overlapKey(x), "a");
        else if (x.b.input === i) decisions.set(overlapKey(x), "b");
      }
      paintOverlaps();
    }));
  }

  function paint() {
    paintList();
    paintOverlaps();
    findBtn.disabled = order.length < 2;
    reviewBtn.disabled = !(overlaps && overlaps.length);
    goBtn.disabled = !(order.length >= 2 && overlaps !== null);
    note.textContent = order.length < 2 ? "tick at least two" : overlaps === null ? `${order.length} ticked — find the overlaps first` : "";
  }

  // The button carries the wait: loading three whole-body labelmaps and comparing them is seconds, and the outcome used to
  // appear only in the status line (Ron, 2026-09-22: "immediate visual feedback ... for every button that can be clicked").
  findBtn.addEventListener("click", () => void runAction(findBtn, () => {
    try {
      const t0 = performance.now();
      inputs = mergeInputs(o.open, roots, order);
      overlaps = findOverlaps(inputs);
      const ms = performance.now() - t0;
      o.status(overlaps.length
        ? `${overlaps.length} overlapping pair${overlaps.length === 1 ? "" : "s"} found in ${(ms / 1000).toFixed(1)}s — choose who keeps the voxels, then Merge`
        : `no overlap between these ${order.length} — checked in ${(ms / 1000).toFixed(1)}s`);
    } catch (e) {
      o.status((e as Error).message);
      inputs = null; overlaps = null;
    }
    paint();
  }, { busyLabel: "Looking…" }).catch(() => {}));

  goBtn.addEventListener("click", () => void runAction(goBtn, () => {
    if (!inputs) return;
    findBtn.disabled = true;
    try {
      const t0 = performance.now();
      const r = mergeLabelmaps(inputs, decisions, leaveOut);
      const made = openMerged(o.open, inputs, r, decisions, leaveOut, o.host.scanLabel);
      if (!made.ok) throw new Error(made.why);
      const ms = performance.now() - t0;
      o.status(`merged ${inputs.length} segmentations into "${made.name}": ${made.structures} structures` +
        (r.unlistedVoxels ? ` — NOTE: ${r.unlistedVoxels.toLocaleString()} voxel claims carried a label no structure is named for and were left out` : "") +
        (r.contested ? `, ${fmt(r.contested)} contested voxels (${fmt(r.wonByLater)} went to the later one by your choice)` : ", no contested voxels") +
        (leaveOut.size ? `, ${leaveOut.size} structure${leaveOut.size === 1 ? "" : "s"} left out (${fmt(r.leftOutVoxels)} voxels)` : "") +
        ` — ${(ms / 1000).toFixed(1)}s. The ${inputs.length} originals are unchanged.`);
      o.onMerged(made.id);
      win.close();
    } catch (e) {
      o.status(`merge failed: ${(e as Error).message}`);
      paint();
      throw e; // so the button says "Not merged", not nothing
    }
  }, { busyLabel: "Merging…", doneLabel: "Merged ✓", failedLabel: "Not merged" }).catch(() => {}));

  // REVIEW THE PAIRS ONE AT A TIME (merge-review.ts): the window steps aside while it lasts, and comes back as it was.
  let review: { end(): void } | null = null;
  reviewBtn.addEventListener("click", () => {
    if (!inputs || !overlaps?.length || review) return;
    reviewBtn.disabled = true;
    win.overlay.style.display = "none";
    reviewing = true;
    review = startReview({
      host: o.host, open: o.open, inputs, overlaps, decisions, leaveOut, status: o.status,
      ended: () => {
        review = null;
        reviewing = false;
        win.overlay.style.display = "";
        paint();
        o.status(`review closed — ${decisions.size} decided, ${leaveOut.size} left out; Merge when ready`);
      },
    }) ?? null;
    if (!review) { reviewing = false; win.overlay.style.display = ""; paint(); }
  });
  onWindowClose = () => review?.end();

  paint();
}
