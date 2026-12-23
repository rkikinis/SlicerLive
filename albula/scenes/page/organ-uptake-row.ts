// ORGAN UPTAKE ON A PET'S ROW, IN THE SCENES LIST (Albula version 2, 2026-12-16; PET-CT-PLAN.md piece 10, second draft;
// the mockup approved, mockups/normal-uptake-2026-12-16.html; Ron: "outline and label"; the bladder's margin "stop it at the
// prostate and keep the warning"). Page code of the Scenes module, until the PET module exists.
//
// Under a PET's In 3D line, while it is drawn as its brightest value along each line of sight: "Organ uptake: All shown / Some
// left out", and the fold "Which organs": the tracer (from its header, ../shared/organ-uptake.ts tracerOf; chosen by hand when
// the header does not say), one eye per organ, the guideline's reference organs marked, the margin in the PET's voxels with
// its millimeters, what no network finds, the prostate-bed line. All shown at opening. What is left out is asked of the core
// (core/volume/max-mask.ts: display only, the PET's values and SUV unchanged) and said on the 3D views (core/views/
// view-notes.ts). The organs come from a segmentation open on a CT of the same patient holding TotalSegmentator's organs
// (ts.v2:total); the newest when there are several, named on the fold. A scene does not keep the choice yet (said on the fold).

import type { Core } from "../../core/core.ts";
import { type DisplayData, SEGMENTATION, type SegmentationData } from "../../core/kinds.ts";
import { eyeSvg } from "../../core/frame/eye.ts";
import { IN3D_MAXIMUM } from "../../core/volume/max-look.ts";
import { setMaximumMask } from "../../core/volume/max-mask.ts";
import { setViewNote } from "../../core/views/view-notes.ts";
import { CANNOT, CHOSEN, choiceFromNumbers, FAINT, SPILL, holdsOrgans, keyOf, labelsOf, numbersFromChoice, LISTS, MARGIN_STOPS, ORGANS, type Tracer, TRACERS } from "../shared/organ-uptake.ts";
import type { OpenScans } from "./open-scans.ts";

const BY = "the Scenes module";
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** What this list keeps for a PET beside the choice (which the PET's display settings keep, and a saved scene with them):
 *  the fold open, and what was said as left out. */
interface State { open: boolean; said?: string[] }
/** The choice, as the PET's display settings keep it (../shared/organ-uptake.ts choiceFromNumbers). */
interface Choice { out: boolean; tracer?: Tracer; tracerChosen: boolean; organsOut: Set<string>; organsChosen: boolean; margin: number }

export class OrganUptake {
  readonly #core: Core;
  readonly #open: OpenScans;
  readonly #redraw: () => void;
  readonly #say: (s: string) => void;
  #state = new Map<string, State>();

  constructor(core: Core, open: OpenScans, redraw: () => void, say: (s: string) => void) {
    this.#core = core;
    this.#open = open;
    this.#redraw = redraw;
    this.#say = say;
  }

  #peek<D>(id: string): D | undefined {
    const h = this.#core.use<D>(id, BY);
    if (!h) return undefined;
    try { return h.data; } finally { this.#core.release(h.hold); }
  }

  /** The organs' segmentation for a PET: open on a scan of the same patient, holding TotalSegmentator's organs; the newest. */
  #source(pet: string): { id: string; name: string; structures: readonly { value: number; name: string }[] } | undefined {
    const me = this.#open.list().find((x) => x.scan === pet);
    if (!me) return undefined;
    // The same frame of reference (one patient coordinate system: this study's CT), where both headers give it; else the same
    // patient (the build's critic, finding 4: by patient alone, two studies of one patient shared one result).
    const fr = this.#open.frameOf(pet);
    const mine = new Set(this.#open.list().filter((x) => x.scan !== pet && (fr && this.#open.frameOf(x.scan) ? this.#open.frameOf(x.scan) === fr : !!me.patient && x.patient === me.patient)).map((x) => x.scan));
    const found = this.#core.listOf(SEGMENTATION.name).filter((e) => mine.has(e.describe.scan as string)).map((e) => {
      const d = this.#peek<SegmentationData>(e.id);
      return d && holdsOrgans(d.structures) ? { id: e.id, name: e.name ?? "organs", structures: d.structures } : undefined;
    }).filter((x): x is NonNullable<typeof x> => !!x);
    return found.at(-1);
  }

  #stateOf(pet: string): State {
    let s = this.#state.get(pet);
    if (!s) { s = { open: false }; this.#state.set(pet, s); }
    return s;
  }

  #displayOf(pet: string): string | undefined { return this.#open.list().find((x) => x.scan === pet)?.display; }

  /** The choice for a PET, from its display settings (a saved scene's, or as chosen here). */
  #choice(pet: string): Choice {
    const display = this.#displayOf(pet), d = display ? this.#peek<DisplayData>(display) : undefined;
    const c = choiceFromNumbers(d ?? {}, this.#open.tracerOf(pet)?.tracer);
    return { ...c, tracerChosen: (d?.leaveOutChoice ?? 0) > 0, organsChosen: ((d?.leaveOutSet ?? 0) & CHOSEN) !== 0 };
  }

  /** A change of the choice, written to the PET's display settings through the core (one line in the session's record; a
   *  saved scene keeps it, and the scene's Save lights). A new tracer starts its own list. */
  #write(pet: string, change: Partial<Choice>, what: string): void {
    const display = this.#displayOf(pet);
    if (!display) return;
    const c = { ...this.#choice(pet), ...change };
    if (change.tracer !== undefined || change.tracerChosen) { c.organsChosen = false; c.organsOut = new Set(c.tracer ? LISTS[c.tracer].out : []); }
    const r = this.#core.setAppearance(display, numbersFromChoice({ ...c, organsOut: c.organsChosen ? c.organsOut : undefined }), `${BY}: organ uptake, ${what}`);
    if (!r.ok) { this.#say("That was not changed; try again."); console.warn(`Albula: Scenes: organ uptake: ${r.reason}`); }
  }

  /** The PET's voxel size along each axis, in mm. */
  #voxel(pet: string): number[] {
    const m = this.#peek<{ ijkToRAS: number[] }>(pet)?.ijkToRAS;
    return m ? [0, 1, 2].map((c) => Math.hypot(m[c], m[4 + c], m[8 + c])) : [];
  }

  /** What is asked of the core for this PET, as its state is now; and the line on the 3D views. */
  #apply(pet: string): void {
    const s = this.#stateOf(pet), c = this.#choice(pet), src = this.#source(pet);
    const out = c.out && c.tracer && src ? [...c.organsOut].filter((o) => LISTS[c.tracer!].organs.includes(o)) : [];
    const { labels } = src ? labelsOf(src.structures, out) : { labels: [] };
    const stops = src ? src.structures.filter((x) => MARGIN_STOPS.includes(keyOf(x.name))).map((x) => x.value) : [];
    // The faint zone (../shared/organ-uptake.ts FAINT), in the scan's own values through its SUV; none without SUV.
    const fz = c.tracer ? FAINT[c.tracer] : undefined, suv = this.#open.suvOf(pet);
    const faint = fz && suv && "factor" in suv && fz.grow > c.margin ? { grow: fz.grow, below: fz.belowSuv / suv.factor } : undefined;
    // The spill-over (../shared/organ-uptake.ts SPILL), its background floor in the scan's own values; none without SUV.
    const sz = c.tracer ? SPILL[c.tracer] : undefined;
    const spill = sz && suv && "factor" in suv && sz.grow > c.margin ? { grow: sz.grow, sigma: sz.sigmaMm, times: sz.times, floor: sz.floorSuv / suv.factor } : undefined;
    setMaximumMask(this.#core, pet, labels.length && src ? { labelMap: src.id, labels, grow: c.margin, keep: stops, ...(faint ? { faint } : {}), ...(spill ? { spill } : {}) } : undefined);
    s.said = labels.length ? out.filter((o) => labelsOf(src!.structures, [o]).labels.length).map((o) => ORGANS[o].name.toLowerCase()) : [];
    this.#note();
  }

  /** The line on the 3D views: what is left out of each PET (named when there are several; the build's critic, finding 6). */
  #note(): void {
    const active = [...this.#state.entries()].filter(([, s]) => s.said?.length);
    const several = active.length > 1;
    setViewNote(this.#core, BY, active.length ? active.map(([pet, s]) => `Left out${several ? ` of ${this.#open.nameOf(pet)}` : ""}: ${s.said!.join(", ")}`).join(" · ") : undefined);
  }

  /** At each drawing of the list: a PET closed, its ask taken away; one no longer drawn as its projection, or whose organs were
   *  closed or opened, asked again as it is now (the build's critic, findings 2 and 3); the line on the 3D views with them. An
   *  ask the same as before changes nothing (max-mask.ts). */
  sweep(): void {
    const open = new Map(this.#open.list().map((x) => [x.scan, x]));
    for (const pet of [...this.#state.keys()]) if (!open.has(pet)) { setMaximumMask(this.#core, pet, undefined); this.#state.delete(pet); }
    // Every PET open: a saved scene's choice is applied as soon as its PET is listed, not first when its row is touched.
    for (const me of open.values()) {
      if (me.modality !== "PT") continue;
      if (this.#peek<DisplayData>(me.display)?.look3D !== IN3D_MAXIMUM) { setMaximumMask(this.#core, me.scan, undefined); this.#stateOf(me.scan).said = []; continue; }
      this.#apply(me.scan);
    }
    this.#note();
  }

  /** The row's HTML for a scan: nothing unless a PET drawn as its brightest value along each line of sight. */
  html(scan: string, display: string, modality: string | undefined): string {
    if (modality !== "PT" || this.#peek<DisplayData>(display)?.look3D !== IN3D_MAXIMUM) return "";
    const ui = this.#stateOf(scan), s = this.#choice(scan), src = this.#source(scan), said = this.#open.tracerOf(scan)?.said ?? "";
    const vox = this.#voxel(scan), mm = (k: number) => vox.length ? `about ${Math.round(k * Math.min(...vox))} to ${Math.round(k * Math.max(...vox))} mm here` : "";
    const sw = `<div class="sl-sh-look sl-ou" data-ou="${esc(scan)}"><span class="sl-sh-look-l" title="Organs that take up this tracer in everyone, left out of the projection in 3D; the PET's values and SUV are unchanged">Organ uptake</span>` +
      `<button type="button" class="sl-sh-look-b${s.out ? "" : " sl-on"}" data-ou-set="0" aria-pressed="${!s.out}" title="Every organ shown">All shown</button>` +
      `<button type="button" class="sl-sh-look-b${s.out ? " sl-on" : ""}" data-ou-set="1" aria-pressed="${s.out}" title="The organs chosen under Which organs left out of the projection; each keeps an outline">Some left out</button></div>`;
    let body: string;
    const tracerSel = `<div class="sl-ou-line"><span class="sl-ou-l">Tracer</span><select class="sl-ou-tracer" title="The tracer decides which organs take it up normally">` +
      `<option value=""${s.tracer ? "" : " selected"}>Not known: choose one</option>` +
      Object.entries(TRACERS).map(([k, v]) => `<option value="${k}"${k === s.tracer ? " selected" : ""}>${esc(v.label)}</option>`).join("") + `</select></div>` +
      `<div class="sl-ou-hint">${esc(said)}${s.tracer ? ` From the ${esc(TRACERS[s.tracer].guideline)}.` : ""}</div>`;
    if (!src) {
      body = tracerSel + `<div class="sl-ou-hint">The organs come from TotalSegmentator on this study's CT: open the CT and its TotalSegmentator result in Load / Save. If there is none, run TotalSegmentator on the CT in AI segmentations (a few minutes).</div>`;
    } else if (!s.tracer) {
      body = tracerSel;
    } else {
      const L = LISTS[s.tracer];
      const rows = L.organs.map((o) => {
        const isOut = s.organsOut.has(o), found = labelsOf(src.structures, [o]).labels.length > 0;
        const tags = (L.reference.includes(o) ? ` <span class="sl-ou-tag" title="The guideline grades uptake against this organ">reference</span>` : "") +
          (found ? "" : ` <span class="sl-ou-tag" title="Not in this study's organs (outside the CT, or a network not run)">not found</span>`);
        return `<div class="sl-ou-organ${isOut ? " sl-ou-out" : ""}"><button type="button" class="sl-ou-eye" data-ou-organ="${o}" title="${isOut ? "Left out: click to show" : "Shown: click to leave out"}" aria-pressed="${!isOut}">${eyeSvg(isOut ? "hidden" : "shown")}</button><span>${esc(ORGANS[o].name)}</span>${tags}</div>`;
      }).join("");
      body = tracerSel + rows +
        `<div class="sl-ou-line"><span class="sl-ou-l" title="Also left out: this far around each organ, as PET blur and breathing put uptake a little outside the CT's outline">Margin</span><select class="sl-ou-margin">` +
        [0, 1, 2, 3].map((k) => `<option value="${k}"${k === s.margin ? " selected" : ""}>${k ? `${k} PET voxel${k > 1 ? "s" : ""} (${mm(k)})` : "none"}</option>`).join("") + `</select></div>` +
        (FAINT[s.tracer] ? `<div class="sl-ou-hint">Beyond the margin, out to ${FAINT[s.tracer]!.grow} PET voxels (${mm(FAINT[s.tracer]!.grow)}), faint uptake (below SUV ${FAINT[s.tracer]!.belowSuv}) is left out too, so the blur around these organs goes; brighter spots, such as lesions, stay.</div>` : "") +
        (SPILL[s.tracer] ? `<div class="sl-ou-hint">Around a bright organ, such as a kidney, the PET spreads its uptake further: out to ${SPILL[s.tracer]!.grow} PET voxels (${mm(SPILL[s.tracer]!.grow)}), uptake no brighter than that spread is left out too; a spot clearly brighter stays.</div>` : "") +
        `<div class="sl-ou-hint">Organs from “${esc(src.name)}”. Cannot be left out (no network finds them): ${CANNOT}.</div>` +
        (s.organsOut.has("bladder") ? `<div class="sl-ou-warn">With the bladder left out, the prostate bed beside it is hard to read (its margin stops at the prostate).</div>` : "");
    }
    return sw + `<details class="sl-ou-fold" data-ou-fold="${esc(scan)}"${ui.open ? " open" : ""}><summary>Which organs</summary><div class="sl-ou-box">${body}</div></details>`;
  }

  /** Its controls in `root` given their actions. */
  wire(root: HTMLElement): void {
    root.querySelectorAll<HTMLElement>("[data-ou]").forEach((row) => {
      const pet = row.dataset.ou!;
      row.querySelectorAll<HTMLButtonElement>("[data-ou-set]").forEach((b) => b.addEventListener("click", (e) => {
        e.stopPropagation();
        const out = b.dataset.ouSet === "1";
        if (out) this.#stateOf(pet).open = true;
        this.#write(pet, { out }, out ? "some left out" : "all shown");
        this.#apply(pet);
        if (out && !this.#source(pet)) this.#say("No organs to leave out yet: see Which organs");
        this.#redraw();
      }));
    });
    root.querySelectorAll<HTMLDetailsElement>("[data-ou-fold]").forEach((fold) => {
      const pet = fold.dataset.ouFold!;
      fold.addEventListener("toggle", () => { this.#stateOf(pet).open = fold.open; });
      fold.querySelector<HTMLSelectElement>(".sl-ou-tracer")?.addEventListener("change", (e) => {
        const v = (e.target as HTMLSelectElement).value as Tracer | "";
        this.#write(pet, { tracer: v || undefined, tracerChosen: !!v }, "the tracer");
        this.#apply(pet);
        this.#redraw();
      });
      fold.querySelector<HTMLSelectElement>(".sl-ou-margin")?.addEventListener("change", (e) => {
        this.#write(pet, { margin: Number((e.target as HTMLSelectElement).value) }, "the margin");
        this.#apply(pet);
        this.#redraw();
      });
      fold.querySelectorAll<HTMLButtonElement>("[data-ou-organ]").forEach((b) => b.addEventListener("click", (e) => {
        e.stopPropagation();
        const o = b.dataset.ouOrgan!, set = new Set(this.#choice(pet).organsOut);
        if (set.has(o)) set.delete(o); else set.add(o);
        this.#write(pet, { organsOut: set, organsChosen: true }, `${ORGANS[o]?.name ?? o} ${set.has(o) ? "left out" : "shown"}`);
        this.#apply(pet);
        this.#redraw();
      }));
    });
  }
}
