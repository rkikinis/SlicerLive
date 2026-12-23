// THE SCENES MODULE'S "IN THIS SCENE" LIST (Albula version 2, step 3a, 2026-11-13; STEP-3.md item 5, brought forward from
// step 5 because with several scans open the person must choose which each slice view shows, and close one). Carried from
// version 1's render/demos/load-panel.ts, the Scenes module (at 200fe11, lines 3668-4100), looking as today's rows: the
// name (renamed as the Finder does, below), R Y G and the layout's other slice views, R+ Y+ G+ or 4 (shown in that slice view or not; "Link slice
// views" makes one click act on all of its view group: Three over Three's two rows are two groups), and ⋯ or a right-click with Rename and Remove from scene (which closes the scan; anything in a database stays).
//
// The database's saved scenes, a row each, and the look beside the panel: made by the module that saves scenes (Load / Save)
// through the core's place (step 5 piece 6a). Not here yet, each with its step: markups and other rows (steps 9 and on).
// A SERIES IN TIME IS ONE ROW (step 7 piece 1; version 1's currentFrames): with the Sequences module, a series of several
// volumes shows once, "<name> (n frames · <the frame's label>)", at the frame shown; its row renames the series and its
// Remove closes every frame; under it, each segmentation in time once, by its member for the frame shown (piece 4).
// Without the Sequences module, each volume a row of its own, as before.
//
// SEGMENTATIONS (step 6 piece 4; Ron, 2026-11-21, "Yes, build it", on mockups/segmentations-panel-2026-11-21.html): version 1's
// rows (load-panel.ts at the branch v1, 3800-4020), read from the core, asking no module (the strict rule; STEP-6.md):
//   - under each scan, "In 3D": Off, Volume (the scan itself, see-through; below), Solid (the anatomy of its
//     segmentations as solid shapes; dashed while the scan has none); kept in the scan's display settings in the core;
//     VOLUME ON A PET SCAN (modality PT; 2026-12-15, night, Ron: "a mip like volume rendering for the pet with LN as opaque
//     structures"): the brightest value along each line of sight, a maximum intensity projection as Slicer's Volume
//     Rendering draws it (its technique "Maximum Intensity Projection"), in inverted gray, with the scan's segmentations
//     shown in 3D drawn solid within it (the core's look3D 4, core/volume/max-look.ts); VOLUME ON ANY OTHER SCAN (2026-12-16,
//     Ron: "port the volume rendering module from v1"): the scan drawn see-through through its transfer function, version 1's
//     volume rendering (the core's look3D 2, core/volume/transfer-look.ts; its curve set in the Volume Rendering module);
//   - under it, each segmentation of the scan, with 2D and 3D (shown in the slices, in 3D) and a grip; listed in the order
//     they are drawn, a lower row over a higher one (the mockup's mark: version 1 listed them as they came until one was
//     dragged); a drag onto another of the same scan takes its place;
//   - ⋯ and a right-click: Rename, and what other modules add (the Segmentations module's Remove from scene) through the
//     core's list of actions on segmentations.
// RENAMING AS THE FINDER DOES, every row (the mockup's mark; version 1 renamed these rows on any click): a click chooses a
// row, a click on the chosen row's name or Return renames it (F2 in Windows and Linux); also in ⋯.

import { type AppShell } from "../../core/frame/frame.ts";
import { iconHtml } from "../../core/frame/pictures.ts";
import { addRowMenu, isRenameKey, makeNameEditable, renameKeyName, startEditing } from "../../core/frame/row-actions.ts";
import type { Core } from "../../core/core.ts";
import { type DisplayData, SEGMENTATION, type SegmentationDisplayData, SERIES_INFO, SERIES_PLAYER } from "../../core/kinds.ts";
import { frameChosen, framesWith, isShownFrame, memberOf, memberShown, shownMember } from "../../core/series-info.ts";
import { unsavedWorkOn } from "../../core/unsaved-work.ts";

import { fitList } from "../../core/frame/fit-list.ts";
import { keepScroll } from "../../core/frame/panel-scroll.ts";
import type { Views } from "../../core/views/views.ts";
import type { OpenScans } from "./open-scans.ts";
import { actionsFor, type ScanAction } from "../../core/scan-actions.ts";
import type { SceneControlPlace } from "../../core/scene-control-place.ts";
import { IN3D_MAXIMUM } from "../../core/volume/max-look.ts";
import { IN3D_VOLUME } from "../../core/volume/transfer-look.ts";
import { OrganUptake } from "./organ-uptake-row.ts";

export const SCENES = "data"; // today's id

/** WHAT A SCAN SHOWS IN 3D NOW, the In 3D row's lit choice (version 1's look3DOf with nothing volume-rendered): the choice kept
 *  (core/kinds.ts look3D), or version 1's default, Solid with a segmentation, else Off; Solid with none is Off; Volume
 *  (look3D 2, 2026-12-16) and the brightest value along each line of sight (look3D 4, a PET scan's Volume) light Volume.
 *  1 Off, 2 Volume, 3 Solid. */
export function shownLook3D(kept: number | undefined, hasSegmentations: boolean): 1 | 2 | 3 {
  if (kept === IN3D_MAXIMUM || kept === IN3D_VOLUME) return 2;
  const l = !kept ? (hasSegmentations ? 3 : 1) : kept;
  return l === 3 && hasSegmentations ? 3 : 1;
}

/** WHAT VOLUME DRAWS FOR A SCAN OF THIS MODALITY (2026-12-15, night), as the core's look3D: a PET scan (DICOM modality PT),
 *  the brightest value along each line of sight (IN3D_MAXIMUM); any other, the scan see-through through its transfer
 *  function (IN3D_VOLUME, 2026-12-16; version 1's volume rendering). This
 *  rule, and the PET scan's SUV (../shared/suv.ts, open-scans.ts), are the Scenes module's only until the PET module is made
 *  (PET-CT-PLAN.md, "Where it lives"); they move there with it. */
export function volumeLook(modality: string | undefined): number | undefined {
  return modality === "PT" ? IN3D_MAXIMUM : IN3D_VOLUME;
}

/** A DROP IN THE DRAWING ORDER (version 1's drag, load-panel.ts at the branch v1): `ids` back to front; the one dragged takes
 *  the place of the one it is dropped on, after it when dragged down the list, before it when dragged up. Gives the new
 *  order. */
export function orderAfterDrop<T>(ids: readonly T[], from: T, to: T): T[] {
  const a = ids.indexOf(from), o = ids.indexOf(to);
  if (a < 0 || o < 0 || a === o) return [...ids];
  const order = ids.filter((x) => x !== from);
  order.splice(order.indexOf(to) + (a < o ? 1 : 0), 0, from);
  return order;
}

const SLICE_VIEWS: { name: string; token: string }[] = [
  { name: "Red", token: "--sl-view-red" }, { name: "Yellow", token: "--sl-view-yellow" }, { name: "Green", token: "--sl-view-green" },
];
/** THE VIEW TOGGLES ON A SCAN'S ROW: Red, Yellow and Green always (version 1's), then every other slice view of the layout
 *  shown, in Slicer's colors (Red+, Yellow+, Green+ of Three over Three and Four over Four; Slice4 of Two over Two; the scout
 *  views of Two Studies in gray, each after its row's three). Without them the second
 *  row of Three over Three could not be given a scan of its own (2026-12-10: two studies, one row each; Ron: "if this turns
 *  out to be a bug or a missing feature"). Each toggle's letter: the view's initial, with its "+"; Slice4 its "4". */
export function viewToggles(cells: readonly { name: string; kind: "slice" | "3d"; group?: number }[]): { name: string; token: string; label: string }[] {
  const order = ["Red", "Yellow", "Green", "Scout", "Red+", "Yellow+", "Green+", "Scout+", "Slice4"];
  const inLayout = cells.filter((c) => c.kind === "slice").map((c) => c.name);
  const names = [...SLICE_VIEWS.map((v) => v.name), ...inLayout.filter((n) => !SLICE_VIEWS.some((v) => v.name === n))];
  names.sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)));
  return names.map((name) => ({
    name,
    token: `--sl-view-${name.toLowerCase().replace("+", "-plus")}`,
    label: name === "Slice4" ? "4" : name.endsWith("+") ? `${name[0]}+` : name[0],
  }));
}

/** The views one click acts on with Link slice views on: every slice view of `view`'s group (Slicer's view group; a view not
 *  in the layout is in group 0, with Red, Yellow and Green). A scout view (Two Studies) is not linked: it holds the row's
 *  scout, not the scan the cross sections show; a click on its own toggle acts on it alone. */
export function linkedViews(cells: readonly { name: string; kind: "slice" | "3d"; group?: number }[], view: string): string[] {
  const groupOf = (name: string) => cells.find((c) => c.name === name)?.group ?? 0;
  const scout = (name: string) => name.startsWith("Scout");
  if (scout(view)) return [view];
  const g = groupOf(view);
  return viewToggles(cells).map((v) => v.name).filter((n) => groupOf(n) === g && !scout(n));
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Registers the module; the returned refresh is called when what the views show changes. */
/** `actions`: the core's list of actions on open scans, which other modules add to (Load / Save its Save as…), shown on
 *  every row's ⋯ (core/scan-actions.ts; Ron, 2026-11-17, 12:15, "A": through the core, the Slicer way).
 *  `howToOpen`: the sentence that says where scans are opened, given by the page only while the module that opens them runs
 *  (2026-11-17: the list named Load / Save when it was switched off). */
/** `sceneControls`: the core's place for the scene control (core/scene-control-place.ts; step 5 piece 4b), filled by the
 *  module that saves scenes; version 1 put it on the "In this scene" line. Nothing is put there while it is empty. */
/** `core` and `segmentationActions` (step 6 piece 4): the segmentations under each scan, read from the core, and the actions
 *  other modules add on them (the Segmentations module's Remove from scene). Without the core, no segmentation rows. */
export function registerScenesList(shell: AppShell, open: OpenScans, views: Views, opts: { actions?: { list(): readonly ScanAction[] }; howToOpen?: string; sceneControls?: SceneControlPlace; core?: Core; segmentationActions?: { list(): readonly ScanAction[]; for(item: string): readonly ScanAction[] } } = {}): { refresh(): void } {
  let refresh: (() => void) | undefined;
  open.onChange(() => later());
  // Another layout: the rows' view toggles follow its slice views.
  const core = opts.core;
  // A segmentation opened, renamed or closed, or shown differently (its 2D, 3D, place in the order; a scan's In 3D): the
  // rows follow, at most once a frame.
  // NEVER UNDER A NAME BEING TYPED: the rebuild waits until the field closes (critic 2026-11-21, piece 4a, finding 2).
  let pending = false;
  let listEl: HTMLElement | undefined;
  const later = () => {
    if (pending) return;
    pending = true;
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      pending = false;
      if (listEl?.querySelector("input.sl-name-input")) { listEl.addEventListener("focusout", () => setTimeout(later, 0), { once: true }); return; }
      refresh?.();
    };
    requestAnimationFrame(run);
    setTimeout(run, 250);
  };
  // ONLY WHAT THE LIST SHOWS, only while it is on screen (shown again, it is read again: onShow): a segmentation opened,
  // renamed or closed; a segmentation's display (2D, 3D, its place in the order); a scan's In 3D. Not a window / level drag,
  // a zoom, a pan or a camera, which change appearance at every move (critic 2026-11-21, piece 4a, finding 2).
  const drawnLook = new Map<string, number | undefined>();
  const shownSegDisplays = new Set<string>();
  // A series' information made or let go (it may come after the list's own notice: STEP-7.md, R6-2), and its frame
  // chosen changed: the series' row names its frame (piece 2 makes this an update in place while it plays).
  core?.onListChange((_id, kind) => { if ((kind === SEGMENTATION.name || kind === SERIES_INFO.name) && shell.activePanel() === SCENES) later(); });
  // A segmentation joining or leaving a series (piece 4): its rows once.
  core?.onChanged((_id, kind) => { if (kind === SERIES_INFO.name && shell.activePanel() === SCENES) later(); });
  core?.watchAppearance((id) => {
    if (shell.activePanel() !== SCENES) return;
    // A STEP OF A SERIES UPDATES ITS ROW IN PLACE (version 1's updateInPlace, load-panel.ts:4023-4055 at v1: "A PLAYING
    // SEQUENCE MUST NOT REBUILD THE LIST", Ron: "the scene panel seems non functional"): the row's frame, its name, R Y G.
    if (core.listOf(SERIES_PLAYER.name).some((p) => p.id === id)) { inPlace?.(); return; }
    if (shownSegDisplays.has(id)) { later(); return; }
    if (drawnLook.has(id) && peek<DisplayData>(id)?.look3D !== drawnLook.get(id)) later();
  });
  /** The data of an entry as the core holds it now, read through a hold of this list's own for the moment of reading. */
  const peek = <D>(id: string): D | undefined => {
    const h = core?.use<D>(id, "the Scenes module");
    if (!h) return undefined;
    try { return h.data; } finally { core!.release(h.hold); }
  };
  /** The segmentations of a scan, in the order they are drawn, back to front (the core's places, set by the Segmentations
   *  module when one opens and by a drag here), each with its display entry and how it is shown. */
  const segmentationsOf = (scan: string) => (core?.listOf(SEGMENTATION.name) ?? [])
    .filter((e) => e.describe.scan === scan)
    .map((e, i) => {
      const display = ((e.describe.refs as { display?: string[] } | undefined)?.display ?? [])[0] ?? "";
      return { id: e.id, name: e.name, display, i, look: peek<SegmentationDisplayData>(display) };
    })
    .filter((x) => x.look)
    .sort((a, b) => ((a.look!.order ?? 0) - (b.look!.order ?? 0)) || (a.i - b.i));
  /** THE SEGMENTATIONS DRAWN ON A SCAN, OR ON ANY FRAME OF ITS SERIES (step 7 piece 7: a series' frames are one scan in the
   *  drawing order, open-segmentations.ts #reorder), only the member for the frame shown of each companion, in the drawing
   *  order across the frames (they were listed frame by frame). */
  const drawnOnSeries = (scan: string) => {
    if (!core) return [];
    const at = new Map(core.listOf(SEGMENTATION.name).map((e, i) => [e.id, i]));
    return framesWith(core, scan).flatMap((f) => segmentationsOf(f)).filter((g) => memberShown(core!, g.id))
      .sort((a, b) => ((a.look!.order ?? 0) - (b.look!.order ?? 0)) || ((at.get(a.id) ?? 0) - (at.get(b.id) ?? 0)));
  };
  /** The row chosen (renamed as the Finder does), by its entry. */
  let chosen = "";
  /** A step of a series: its row brought up to the frame shown, nothing rebuilt (set when the list is mounted). */
  let inPlace: (() => void) | undefined;
  shell.registerPanel({
    id: SCENES,
    title: "Scenes",
    icon: "derived:scenes",
    groups: ["Data"],
    order: 2,
    tip: "What is open: which slice view shows each scan, its name, and closing one",
    help: `<p><b>In this scene</b>: every scan open now, a row each. <b>R Y G</b> say which slice view shows it (also <b>R+ Y+ G+</b>
      in the second row of Three over Three, Four over Four and Two Studies (in Two Studies the newer study is drawn on top, so
      after a newer study was opened R+ Y+ G+ are the top row), <b>4</b> in Two over Two, <b>S S+</b> the scout views
      of Two Studies); a click shows it there, or clears that view. With <b>Link slice
      views</b> on, one click acts on all the views of that row. A click chooses a row, and a click on the
      chosen row's name, or ${renameKeyName()}, renames it; <b>⋯</b> or a right-click holds Rename and Remove from scene, which closes the scan (what is in a database stays
      there). A segmentation on it not saved in a database would go with it: Remove asks first, naming it.</p>
      <p>A <b>series in time</b> (the phases of a heartbeat, a scan of several volumes) is one row, "(5 frames · 250 ms)",
      showing one of its frames; its window and level, color table and threshold hold for every frame. The sequence player in
      the toolbar plays it and steps through it. Its segmentations made on the frames are one row each, "(5 frames · 250 ms)",
      showing the frame's own; what you switch on or off holds through the frames. Rename renames the series; Remove from
      scene removes all its frames.</p>
      <p>A CT taken in <b>several passes</b> in one series (chest, then abdomen, then delayed kidneys) shows each pass as a
      row of its own, named by the time it was scanned; so does a localizer stored with the scan, and bolus-tracking
      images stored with it are a series in time of their own. <b>⋯</b> offers to remove one, or the whole series.</p>
      <p>Under each scan: <b>In 3D</b>, what it shows in the 3D view (Solid: the anatomy of its segmentations as solid
      shapes; <b>Volume</b> on a PET scan: the brightest value along each line of sight, black from SUV 5 (without SUV, the
      warnings say why), its segmentations solid in front of it, on white; switch the slices off in 3D to see all of it; in the
      slice views a PET shows its window in SUV, bottom left, and the data probe its SUV; <b>Organ uptake</b> under it leaves the organs
      that take up its tracer normally out of the projection, from the CT's TotalSegmentator result, each with a gray outline),
      and its <b>segmentations</b>, each shown in the slices (<b>2D</b>) and in 3D (<b>3D</b>) or not. They are
      listed in the order they are drawn: a lower row is drawn over a higher one; drag one to change it.</p>
      <p>What is changed here of a segmentation (its name, 2D, 3D, the order) and each scan's In 3D is kept when the scene
      is saved.</p>
      <p><b>Scene ▾</b> beside the heading saves the scene, renames it, saves it as a new one, opens another of this
      database's scenes, or closes it, as on the toolbar.</p>
      <p><b>The saved scenes</b> of the database in use are under <b>Saved scenes</b> at the top (closed when Albula starts: a
      click on its triangle opens it), a row each, newest first, with the picture taken when each was saved. A click chooses one; <b>return</b> or a double-click opens it; the <b>space bar</b> shows more beside the
      panel: what it holds and its versions, each of which can be opened or deleted.</p>`,
    onShow: () => refresh?.(),
    mount(el) {
      el.innerHTML = `
        <h2>${iconHtml("scenes", "sl-pic-title")}Scenes</h2>
        <details class="sl-scn-saved-box"><summary title="The saved scenes of the database in use, a row each"><h3>Saved scenes</h3></summary><div class="sl-scn-saved"></div></details>
        <div class="sl-scn-results-box">
        <div class="sl-row sl-sh-head"><h3>In this scene</h3><label class="sl-sh-link" title="Off: each letter switches one view. On: all the slice views of that row together."><input type="checkbox" class="sl-sh-link-cb"> Link slice views</label><span class="sl-scene-slot"></span></div>
        <div class="sl-sh"></div></div>`;
      // THE SAVED SCENES, A ROW EACH (step 5 piece 6a; version 1's Scenes module), made by the module that saves scenes,
      // through the core's place; nothing when it does not run. CLOSED WHEN ALBULA STARTS, opened by its triangle (Ron,
      // 2026-12-16: "The list of scenes should be collapsed by default and only visible when needed. Right now it dominates
      // the module"; TRACKING-LIST 108); a <details>, as Help & Acknowledgment (core/frame/frame.ts addHelp). The toolbar's
      // Scene menu lists them too.
      const saved = el.querySelector(".sl-scn-saved") as HTMLElement;
      if (!opts.sceneControls?.rows(saved)) el.querySelector(".sl-scn-saved-box")?.remove();
      // THE SCENE CONTROL, as on the toolbar (version 1's "In this scene" line), when the module that saves scenes runs.
      const control = opts.sceneControls?.make();
      const slot = el.querySelector(".sl-scene-slot") as HTMLElement;
      if (control) slot.replaceWith(control); else slot.remove();
      const shEl = el.querySelector(".sl-sh") as HTMLElement;
      listEl = shEl;
      fitList(shEl, "scene-hierarchy"); // as tall as its rows and the column allow; a grip for another height (Ron, 2026-10-15)
      // Off by default (version 1: linked, one click hid the volume in all three views, which read as "the views broke").
      let linkSlices = false;
      const linkCb = el.querySelector(".sl-sh-link-cb") as HTMLInputElement;
      linkCb.addEventListener("change", () => { linkSlices = linkCb.checked; });

      const toggleView = (scan: string, view: string) => {
        const s = open.list().find((x) => x.scan === scan) ?? open.stacks().find((x) => x.scan === scan);
        if (!s) return;
        const showing = views.shown(view) === scan;
        // LINKED WITHIN THE CLICKED VIEW'S GROUP, as Slicer links (vtkMRMLSliceLinkLogic.cxx:554-588; critic 2026-12-10,
        // qa/2026-12-10-view-toggles-critic.md finding 1): in Three over Three a click in the top row leaves the bottom row's
        // scan alone, so two studies can sit a row each.
        // With the views the layout keeps hidden (Two Studies, Simple: the row's coronal and sagittal; the critic of
        // 2026-12-16, finding 4), so the row shows one scan when the full layout comes back.
        const targets = linkSlices ? linkedViews(views.keptCells(), view) : [view];
        for (const v of targets) {
          if (showing) { if (views.shown(v) === scan) views.clear(v); continue; } // it is on here: clear the view
          void views.show(v, { scan: s.scan, display: s.display, name: open.nameOf(s.scan) });
        }
      };

      // "IN 3D" UNDER EACH SCAN (version 1's lookRow; render/look3d.ts at the branch v1): Off, Volume, Solid, in its words.
      const LOOKS: { value: number; label: string; tip: string }[] = [
        { value: 1, label: "Off", tip: "Nothing of this scan in 3D." },
        { value: 2, label: "Volume", tip: "The scan itself, see-through; its colors and how see-through each value is are set in Volume Rendering" },
        // Version 1's sentence on the Look button (Illustration or Realistic) comes with that button (step 6 piece 3b; critic
        // 2026-11-21, piece 4a, finding 8).
        { value: 3, label: "Solid", tip: `Solid: the anatomy of its segmentations as solid shapes, each structure in its own color. The scan itself is not shown.` },
      ];
      const IN3D_TIP = "What this scan shows in 3D. Volume: the scan itself, see-through (on a PET scan, the brightest value along each line of sight). Solid: the anatomy of its segmentations as solid shapes.";
      // A PET SCAN'S VOLUME (2026-12-15): the maximum intensity projection, its segmentations solid within it.
      // Its range: SUV 0 to 5 (Ron's answer of 2026-12-15), or, without SUV, the scan's own, and why (open-scans.ts suvOf).
      const maxTip = (scan: string | undefined) => {
        const suv = scan ? open.suvOf(scan) : undefined;
        const range = suv && "factor" in suv ? "white at SUV 0, black at SUV 5 and above"
          : `from 0 to the scan's 99.9th percentile${suv && "why" in suv ? ` (${suv.why})` : ""}`;
        return `The brightest value along each line of sight (a maximum intensity projection), in inverted gray on white: dark where the uptake is high, ${range}. Its segmentations shown in 3D are drawn solid within it.`;
      };
      const NEEDS_SEG = "Needs a segmentation of this scan: open a scene that has one, in Load / Save.";
      const lookRow = (display: string, hasSegs: boolean, modality: string | undefined, scan?: string): string => {
        const kept = peek<DisplayData>(display)?.look3D;
        drawnLook.set(display, kept);
        const on = shownLook3D(kept, hasSegs);
        const volume = volumeLook(modality);
        return `<div class="sl-sh-look" data-look-for="${esc(display)}"><span class="sl-sh-look-l" title="${esc(IN3D_TIP)}">In 3D</span>` +
          LOOKS.map((l) => {
            const waits = l.value === 2 && volume === undefined, na = l.value === 3 && !hasSegs;
            // The projection's own words only where Volume is the projection (a PET scan); any other scan's Volume says its
            // volume rendering (compliance check 2026-12-16, finding 4: every scan's Volume said the projection's words).
            const tip = na ? NEEDS_SEG : l.value === 2 && volume === IN3D_MAXIMUM ? maxTip(scan) : l.tip;
            return `<button type="button" class="sl-sh-look-b${on === l.value ? " sl-on" : ""}${na ? " sl-sh-look-na" : ""}${waits ? " sl-waits" : ""}" data-look="${l.value}" aria-pressed="${on === l.value}"${waits ? ` aria-disabled="true"` : ""} title="${esc(tip)}">${l.label}</button>`;
          }).join("") + `</div>`;
      };
      // A SEGMENTATION IN TIME: "<its name> (<members> frames · <its index>)", version 1's row (load-panel.ts at v1; the
      // critic of step 7 piece 4, finding 9).
      const segName = (id: string, name: string) => {
        const m = core ? memberOf(core, id) : undefined;
        return m ? `${name} (${m.series.companions[m.k].members.length} frame${m.series.companions[m.k].members.length === 1 ? "" : "s"} · ${m.index}${m.series.indexUnit ? " " + m.series.indexUnit : ""})` : name;
      };
      /** The members open of the segmentation in time `id` is of, or itself. */
      const membersOf = (id: string) => {
        const m = core ? memberOf(core, id) : undefined, there = new Set(core?.listOf(SEGMENTATION.name).map((e) => e.id));
        return m ? m.series.companions[m.k].members.map((x) => x.segmentation).filter((x) => there.has(x)) : [id];
      };
      const segRow = (sg: ReturnType<typeof segmentationsOf>[number]): string => {
        const v2 = sg.look!.visible === 1, v3 = sg.look!.visible3D === 1;
        return `<div class="sl-sh-row sl-sh-child${sg.id === chosen ? " sl-sh-chosen" : ""}" data-id="${esc(sg.id)}" data-seg="1" draggable="true" title="a segmentation — drag to change which is drawn on top">` +
          `<span class="sl-sh-grip" aria-hidden="true">⠿</span>` +
          `<span class="sl-sh-icon">🎨</span>` +
          `<span class="sl-sh-name">${esc(segName(sg.id, sg.name))}</span>` +
          `<span class="sl-sh-views"><button type="button" class="sl-sh-view${v2 ? "" : " sl-sh-view-off"}" data-vis2d title="2D (slices)">2D</button>` +
          `<button type="button" class="sl-sh-view sl-sh-view-3d${v3 ? "" : " sl-sh-view-off"}" data-view3d title="3D">3D</button></span></div>`;
      };

      // ORGAN UPTAKE ON A PET'S ROW (organ-uptake-row.ts; PET-CT-PLAN.md piece 10): under its In 3D line, while drawn as its
      // brightest value along each line of sight.
      const uptake = core ? new OrganUptake(core, open, () => refresh?.(), (t) => shell.setStatus(t)) : undefined;
      refresh = () => keepScroll(shEl, () => {
        // A SERIES ONCE, BY ITS FRAME CHOSEN (step 7 piece 1; version 1's currentFrames; STEP-7.md, R6-3).
        // A STACK (one contrast run shown as one scan, made for display: STACK-PLAN.md) a row above its first pass.
        const stacks = open.stacks();
        const scans = open.list().filter((s) => !core || isShownFrame(core, s.scan))
          .flatMap((s) => [...stacks.filter((t) => t.stack?.of[0] === s.scan), s]);
        // A segmentation in time once, by its member for the frame shown (piece 4; version 1's currentCompanions).
        const segsByScan = new Map(scans.map((s) => [s.scan, drawnOnSeries(s.scan)]));
        // The row chosen stays chosen while its series plays: its frame chosen now.
        if (core && chosen && !scans.some((s) => s.scan === chosen) && scans.some((s) => s.scan === frameChosen(core, chosen))) chosen = frameChosen(core, chosen);
        drawnLook.clear();
        shownSegDisplays.clear();
        for (const l of segsByScan.values()) for (const x of l) shownSegDisplays.add(x.display);
        const ids = new Set([...scans.map((s) => s.scan), ...[...segsByScan.values()].flat().map((x) => x.id)]);
        if (!ids.has(chosen)) chosen = "";
        shEl.innerHTML = scans.length ? scans.map((s) => {
          // A series held as one: "<its name> (5 frames · 250 ms)", version 1's row (load-panel.ts:3881 at v1).
          const frames = core ? framesWith(core, s.scan).length : 1;
          const name = frames > 1 ? `${s.seriesName} (${frames} frames · ${s.label})` : open.nameOf(s.scan);
          const title = s.stack ? `${s.stack.of.length} acquisitions shown as one scan, one after another down the body; for display only` : frames > 1 ? "a series in time: one of its frames shown" : s.volumes > 1 ? `volume ${s.volume + 1} of ${s.volumes} of its series` : "a volume";
          const controls = viewToggles(views.cells()).map((v) => {
            const on = views.shown(v.name) === s.scan;
            return `<button class="sl-sh-view${on ? "" : " sl-sh-view-off"}" data-view="${esc(v.name)}" style="--sl-vc:var(${v.token})" title="${on ? `Showing in ${esc(v.name)} — click to clear` : `Show in ${esc(v.name)}`}">${esc(v.label)}</button>`;
          }).join("");
          // A stack's window and level are its first acquisition's, and its segmentations are listed under its acquisitions.
          const segs = s.stack ? [] : segsByScan.get(s.scan) ?? [];
          return `<div class="sl-sh-row${s.scan === chosen ? " sl-sh-chosen" : ""}" data-id="${esc(s.scan)}"${frames > 1 ? ` data-series="${esc(s.series)}"` : ""} title="${esc(title)}">` +
            `<span class="sl-sh-icon">🧊</span>` +
            `<span class="sl-sh-name">${esc(name)}</span>` +
            `<span class="sl-sh-views">${controls}</span></div>` +
            (core && !s.stack ? lookRow(s.display, segs.length > 0, s.modality, s.scan) : "") +
            (uptake && !s.stack ? uptake.html(s.scan, s.display, s.modality) : "") +
            segs.map(segRow).join("");
        }).join("") : `<p class="sl-hint">Nothing is open.${opts.howToOpen ? ` ${esc(opts.howToOpen)}` : ""}</p>`;
        // NAMES AND ROW ACTIONS (Ron, 2026-10-14): ⋯ and a right-click open one menu; the chosen row's name renames on a click.
        shEl.querySelectorAll<HTMLElement>(".sl-sh-row").forEach((row) => {
          const id = row.dataset.id!;
          const isSeg = row.dataset.seg === "1";
          const nameEl = row.querySelector(".sl-sh-name") as HTMLElement;
          // A SERIES' ROW RENAMES THE SERIES (step 7 piece 1; R6-3): every frame "<name> · <its label>".
          const me0 = isSeg ? undefined : open.list().find((x) => x.scan === id);
          const stackOf = isSeg ? undefined : stacks.find((t) => t.scan === id)?.stack?.of;
          const asSeries = !!(core && me0 && framesWith(core, id).length > 1);
          const get = () => (isSeg ? core?.nameOf(id) : asSeries ? me0!.seriesName : open.nameOf(id)) || id;
          // A name refused is said on the row (row-actions.ts), never snapped back without a word.
          const commit = (v: string) => {
            if (stackOf) return "A stack is named after its series and its acquisitions' times; rename the series.";
            if (!isSeg && asSeries) return open.renameSeries(me0!.database, me0!.series, v) ? undefined : "The name was not kept.";
            if (!isSeg) return open.rename(id, v) ? undefined : "The name was not kept.";
            const t = v.trim();
            if (!t) return "A name cannot be empty.";
            // EVERY FRAME'S OF ONE IN TIME (2026-12-21): renamed alone, the row's name changed back and forth as the heart played.
            return membersOf(id).every((m) => core!.rename(m, t, "the Scenes module").ok) ? undefined : "The name was not kept.";
          };
          // The row's entry read at the click: a playing series' row changes its frame in place (inPlace).
          makeNameEditable(nameEl, { get, commit, selected: () => chosen === row.dataset.id });
          row.addEventListener("click", () => {
            shEl.focus({ preventScroll: true });
            if (chosen === row.dataset.id) return; // a click on the row already chosen changes nothing (a double-click must not lose the field)
            shEl.querySelector(".sl-sh-chosen")?.classList.remove("sl-sh-chosen");
            row.classList.add("sl-sh-chosen");
            chosen = row.dataset.id!;
          });
          if (isSeg) {
            addRowMenu(row, () => [
              { label: "Rename", run: () => startEditing(nameEl, get(), commit) },
              ...actionsFor(opts.segmentationActions, () => core ? shownMember(core, id) : id, membersOf(id)).map((a) => ({ label: a.label, title: a.title, run: () => void Promise.resolve(a.run()).catch(() => {}) })),
            ], `“${get()}”`);
            return;
          }
          // A SERIES OF MANY VOLUMES IS CLOSED IN ONE (critic 2026-11-13, finding 16: 102 volumes were 102 removals). A series
          // held as one (step 7 piece 1): its row's Remove from scene removes the whole series (version 1 removed one frame and
          // left a broken sequence, a fault not carried: STEP-7.md, "The lists"). Without the Sequences module, as before.
          const me = open.list().find((x) => x.scan === id);
          const siblings = me && me.volumes > 1 ? open.list().filter((x) => x.database === me.database && x.series === me.series) : [];
          const whole = asSeries ? [...framesWith(core!, id)] : [id];
          // WHAT GOES WITH IT, ASKED FIRST (step 7 piece 1; MODULE-DESIGN-RULES.md:109-112, "A final delete asks first … names
          // what goes"; STEP-7.md, "Unsaved segmentations"): segmentations on these scans not saved in a database are closed
          // with them; named, and asked, as As a file's Close asks. Nothing unsaved: removed at once, as before.
          const removeAsking = (scans: string[]) => {
            const lost = unsavedWorkOn(scans);
            if (!lost.length) { open.closeAll(scans); return; }
            // Named, what goes and with what (the critic of piece 1, finding 9); "Keep" is the way back (MODULE-DESIGN-RULES.md:110).
            shell.notify({ title: `Remove “${get()}” from the scene?`, body: `<p>Also closed, and so lost:</p><p>${lost.map(esc).join("<br>")}</p>`,
              actions: [{ label: "Remove", onClick: () => open.closeAll(scans) }, { label: "Keep", primary: true, onClick: () => {} }], onClose: () => {} });
          };
          if (stackOf) {
            addRowMenu(row, () => [
              { label: "Remove from scene", title: `Closes its ${stackOf.length} acquisitions in this session. Anything saved in a database stays there.`, run: () => removeAsking([...stackOf]) },
            ], `“${get()}”`);
            return;
          }
          addRowMenu(row, () => [
            { label: "Rename", run: () => startEditing(nameEl, get(), commit) },
            ...(opts.actions?.list() ?? []).map((a) => ({ label: a.label, title: a.title, run: () => a.run(whole) })),
            { label: "Remove from scene", title: asSeries ? `Closes every frame of this series (${whole.length}) in this session. Anything saved in a database stays there.` : "Closes it in this session. Anything saved in a database stays there.", run: () => removeAsking(whole) },
            ...(!asSeries && siblings.length > 1 ? [{ label: `Remove the whole series (${siblings.length} volumes)`, title: "Closes every volume of this series in this session. Anything saved in a database stays there.", run: () => removeAsking(siblings.map((x) => x.scan)) }] : []),
          ], `“${get()}”`);
        });
        shEl.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((b) => b.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleView((b.closest(".sl-sh-row") as HTMLElement).dataset.id!, b.dataset.view!);
        }));
        // 2D AND 3D OF A SEGMENTATION: set in the core, where the views and the Segmentations module read them.
        const flip = (b: HTMLElement, field: "visible" | "visible3D") => {
          // The member shown when clicked, not when the row was drawn (version 1's shownMember: Ron, 2026-10-17, "the 3D
          // buttons did nothing while the heart played").
          const id = shownMember(core!, (b.closest(".sl-sh-row") as HTMLElement).dataset.id!);
          const sg = core ? segmentationsOf(core.listOf(SEGMENTATION.name).find((e) => e.id === id)?.describe.scan as string ?? "").find((x) => x.id === id) : undefined;
          const now = sg ? peek<SegmentationDisplayData>(sg.display) : undefined;
          if (!sg || !now) return;
          const r = core!.setAppearance(sg.display, { [field]: now[field] === 1 ? 0 : 1 }, "the Scenes module");
          if (!r.ok) { shell.setStatus("That was not changed; try again."); console.warn(`Albula: Scenes: ${r.reason}`); }
        };
        shEl.querySelectorAll<HTMLButtonElement>("[data-vis2d]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); flip(b, "visible"); }));
        shEl.querySelectorAll<HTMLButtonElement>("[data-view3d]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); flip(b, "visible3D"); }));
        uptake?.wire(shEl);
        uptake?.sweep();
        shEl.querySelectorAll<HTMLButtonElement>("[data-look]").forEach((b) => b.addEventListener("click", (e) => {
          e.stopPropagation();
          const display = (b.closest(".sl-sh-look") as HTMLElement).dataset.lookFor!;
          let look = Number(b.dataset.look);
          // The row's scan by its display: a series' frames share one, so the row's own (the frame chosen) is looked for
          // among the rows, which hold every frame's segmentations (step 7 piece 1; the plan's critic 2, In 3D).
          const row = scans.find((x) => x.display === display), scan = row?.scan;
          if (look === 2) {
            // Volume: a PET scan's maximum intensity projection; any other, its volume rendering (2026-12-16).
            const v = volumeLook(row?.modality);
            if (v === undefined) return;
            look = v;
          }
          if (look === 3 && !(scan && segsByScan.get(scan)?.length)) { shell.setStatus(NEEDS_SEG); return; }
          const r = core!.setAppearance(display, { look3D: look }, "the Scenes module");
          if (!r.ok) { shell.setStatus("That was not changed; try again."); console.warn(`Albula: Scenes: ${r.reason}`); }
        }));
        // DRAG: a segmentation dropped on another of the same scan takes its place in the drawing order; every one of the scan
        // gets its place in the core, so the order holds (version 1's drag; Ron, 2026-11-08: "How about just dragging
        // without the arrows?").
        let dragged: string | null = null;
        // THE SCAN A SEGMENTATION LIES ON ITSELF, a series' frames counted as one (step 7 piece 7): the drawing order is kept per
        // scan, a series in time being one scan in it (version 1's drawOrder; the critic of step 7 piece 4, finding 10, when the
        // order was per frame: a drag across frames was taken and changed nothing).
        const scanOf = (id: string) => {
          const scan = core?.listOf(SEGMENTATION.name).find((e) => e.id === id)?.describe.scan as string | undefined;
          return scan && core ? framesWith(core, scan)[0] : scan;
        };
        shEl.querySelectorAll<HTMLElement>(".sl-sh-row[draggable]").forEach((row) => {
          row.addEventListener("dragstart", (e) => { dragged = row.dataset.id!; row.classList.add("sl-dragging"); e.dataTransfer?.setData("text/plain", dragged); });
          row.addEventListener("dragend", () => { row.classList.remove("sl-dragging"); dragged = null; });
          row.addEventListener("dragover", (e) => { if (dragged && dragged !== row.dataset.id && scanOf(dragged) === scanOf(row.dataset.id!)) { e.preventDefault(); row.classList.add("sl-sh-drop"); } });
          row.addEventListener("dragleave", () => row.classList.remove("sl-sh-drop"));
          row.addEventListener("drop", (e) => {
            e.preventDefault();
            row.classList.remove("sl-sh-drop");
            const from = dragged, to = row.dataset.id!;
            const scan = from ? scanOf(from) : undefined;
            if (!from || from === to || !scan || scan !== scanOf(to)) return; // only within one scan's segmentations
            const sibs = drawnOnSeries(scan);
            orderAfterDrop(sibs, sibs.find((x) => x.id === from)!, sibs.find((x) => x.id === to)!)
              .forEach((x, i) => { if (x.look!.order !== i) core!.setAppearance(x.display, { order: i }, "the Scenes module"); });
          });
        });
      });
      inPlace = () => {
        if (shell.activePanel() !== SCENES) return;
        // A segmentation in time's row: the member now shown, its name and its 2D and 3D as it is drawn (the critic of piece 4,
        // finding 4: the buttons kept the member before's state).
        if (core) shEl.querySelectorAll<HTMLElement>(".sl-sh-row[data-seg]").forEach((row) => {
          const now = shownMember(core, row.dataset.id!);
          if (now === row.dataset.id) return;
          row.dataset.id = now;
          const e = core.listOf(SEGMENTATION.name).find((x) => x.id === now);
          const display = ((e?.describe.refs as { display?: string[] } | undefined)?.display ?? [])[0];
          const look = display ? peek<SegmentationDisplayData>(display) : undefined;
          const name = row.querySelector(".sl-sh-name");
          if (e && name && !name.querySelector("input")) name.textContent = segName(now, e.name);
          if (look) {
            row.querySelector("[data-vis2d]")?.classList.toggle("sl-sh-view-off", look.visible !== 1);
            row.querySelector("[data-view3d]")?.classList.toggle("sl-sh-view-off", look.visible3D !== 1);
          }
        });
        shEl.querySelectorAll<HTMLElement>(".sl-sh-row[data-series]").forEach((row) => {
          const was = row.dataset.id!;
          const now = core ? frameChosen(core, was) : was;
          if (now === was) return;
          const s = open.list().find((x) => x.scan === now);
          if (!s) return;
          row.dataset.id = now;
          if (chosen === was) chosen = now;
          const name = row.querySelector(".sl-sh-name");
          if (name && !name.querySelector("input")) name.textContent = `${s.seriesName} (${core ? framesWith(core, now).length : 1} frames · ${s.label})`;
          row.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((b) => {
            const on = views.shown(b.dataset.view!) === now;
            b.classList.toggle("sl-sh-view-off", !on);
            b.title = on ? `Showing in ${b.dataset.view} — click to clear` : `Show in ${b.dataset.view}`;
          });
        });
      };
      // RETURN (F2 in Windows and Linux) RENAMES THE CHOSEN ROW, as the Finder does.
      shEl.tabIndex = -1;
      shEl.addEventListener("keydown", (e) => {
        if (!chosen || !isRenameKey(e) || (e.target as HTMLElement).closest("input")) return;
        const nameEl = shEl.querySelector<HTMLElement>(`.sl-sh-row[data-id="${CSS.escape(chosen)}"] .sl-sh-name`);
        if (!nameEl) return;
        e.preventDefault();
        nameEl.click();
      });
      refresh();
    },
  });
  // Every rebuild, the views' notices included, waits for a name being typed here (critic 2026-11-21, piece 4a, R2-5).
  return { refresh: () => later() };
}
