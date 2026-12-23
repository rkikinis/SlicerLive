// PUTTING BACK HOW THINGS WERE SHOWN (Albula version 2, step 5 piece 3b): the layout, then each slice view's scan, its
// overlay and its place, then each scan's display settings, the 3D views' cameras last (version 1's order,
// `render/demos/scene-restore.ts` at v1). The core's, used by the page's `present` (page/main.ts) for Load / Save, which says
// what to put back (load-save/shared/scene-look.ts); it knows nothing of how a scene is stored. The views' places, the scans'
// display settings and the 3D cameras are the core's, each one line in the session's record named `by`; the layout, the
// scans shown and the overlays are the views' own (as when a person chooses them; critic 2026-11-19, piece 3b, finding 10),
// and a saved plane's name is kept by the views, outside the core. What could not be put back is said, in words.

import type { Core } from "../core.ts";
import { type CameraData, type DisplayData, SERIES_INFO, type SeriesInfoData, type SeriesPlayerData, type View3DData, type ViewPlaceData } from "../kinds.ts";
import type { ViewImage, Views } from "./views.ts";
import { chosenAt, seriesOf } from "../series-info.ts";
import { cellsKept } from "./layouts.ts";

export interface Look {
  layout?: number;
  /** `planeName`: a saved plane's own name ("four-chamber"), shown on the view's bar while its plane is that one. */
  views: { cell: string; background?: string; overlay?: string | null; place?: Partial<ViewPlaceData>; planeName?: string; savedSize?: { width: number; height: number } }[];
  displays: { display: string; patch: Partial<DisplayData> }[];
  /** `settings`: how that 3D view shows what it shows (its look, its orientation marker; step 6 piece 3b-2a). `camera`
   *  none: the scene's camera could not be read; its settings are put back all the same. */
  cameras: { cell: string; camera?: CameraData; settings?: Partial<View3DData> }[];
  /** Each series' speed, looping and real time, by a frame of it (step 7 piece 6; version 1's sequence browser). */
  players?: { scan: string; speed?: number; looped?: number; realTime?: number }[];
}

/** Puts `look` back; gives back what could not be, in words. `images`: the scans open now, to show by their ids. */
export async function applyLook(views: Views, core: Core, look: Look, images: ViewImage[], by: string): Promise<string[]> {
  const missed: string[] = [];
  const image = (scan: string | undefined) => scan ? images.find((i) => i.scan === scan) : undefined;
  // LINK VIEWS OFF FIRST: its shift belongs to the studies shown before, and each view put back would move its partner in the
  // other row by it (the critic of 2026-12-16, finding 1). A scene does not keep it (TWO-ROWS-PLAN piece 5).
  views.linkViews(false);
  if (look.layout !== undefined) views.setLayout(look.layout);
  // THE FRAME PUT BACK FIRST (step 7 piece 1; STEP-7.md, R6-1; version 1's restore put the frame first, scene-restore.ts
  // :172-183 at v1): a view the scene shows a frame of a series in names the frame it was saved on; the series' player is
  // set to it before the views are put back, so every view asked for a frame of that series shows that one. The first
  // view naming a series decides it, underneath, else over it (an overlay alone: the critic of piece 1, finding 7); the
  // same rule as the display's values (load-save/shared/scene-look.ts, finding 1).
  // ITS SPEED AND LOOPING (step 7 piece 6; version 1's browser's playbackRateFps and playbackLooped).
  for (const p of look.players ?? []) {
    const s = seriesOf(core, p.scan);
    if (!s) continue;
    const patch = { ...(p.speed !== undefined ? { speed: p.speed } : {}), ...(p.looped !== undefined ? { looped: p.looped } : {}), ...(p.realTime !== undefined ? { realTime: p.realTime } : {}) };
    if (Object.keys(patch).length) { const r = core.setAppearance(s.info.player, patch, by); if (!r.ok) missed.push(`how a series plays (${r.reason})`); }
  }
  const framed = new Set<string>();
  for (const v of look.views) {
    for (const id of [v.background, v.overlay]) {
      const s = id ? seriesOf(core, id) : undefined;
      if (!s || framed.has(s.id)) continue;
      framed.add(s.id);
      if (s.at !== chosenAt(s)) {
        const r = core.setAppearance(s.info.player, { frame: s.at }, by);
        if (!r.ok) missed.push(`the frame shown of a series (${r.reason})`);
      }
    }
  }
  const cells = new Set(views.cells().filter((c) => c.kind === "slice").map((c) => c.name));
  for (const v of look.views) {
    // A VIEW THE LAYOUT HIDES is put back too, when the views have it (version 1 and Slicer keep every slice view whatever
    // the layout; finding 5); one never made stays unmade, and nothing is said of it.
    if (!cells.has(v.cell)) {
      const hidden = image(v.background);
      if (hidden) await views.show(v.cell, hidden); // its scan too, when the views have it (critic, rerun: leftover)
      // And what is drawn over it (a PET over the CT in a hidden coronal view; the critic of 2026-12-16, finding 5).
      if (hidden && v.overlay !== undefined) await views.showOver(v.cell, v.overlay === null ? null : image(v.overlay) ?? null);
      if (v.place && Object.keys(v.place).length) views.restorePlace(v.cell, v.place, by, v.planeName, v.savedSize);
      continue;
    }
    const bg = image(v.background);
    if (v.background && !bg) missed.push(`the scan in the ${v.cell} view`);
    if (bg && !(await views.show(v.cell, bg))) missed.push(`the scan in the ${v.cell} view`);
    if (v.overlay !== undefined) {
      const fg = v.overlay === null ? null : image(v.overlay) ?? null;
      if (!(await views.showOver(v.cell, fg)) && fg) missed.push(`the scan over the ${v.cell} view`);
    }
    if (v.place && Object.keys(v.place).length && !views.restorePlace(v.cell, v.place, by, v.planeName, v.savedSize)) missed.push(`where the ${v.cell} view looked`);
  }
  for (const d of look.displays) {
    const r = core.setAppearance(d.display, d.patch as Record<string, unknown>, by);
    if (!r.ok) missed.push(`a scan's window and level (${r.reason})`);
  }
  views.refresh();
  for (const c of look.cameras) {
    if (c.camera && !views.restoreCamera(c.cell, c.camera, by)) missed.push("the 3D view's camera");
    if (c.settings && !views.restoreSettings3D(c.cell, c.settings, by)) missed.push("the 3D view's look");
  }
  // A 3D VIEW THE SCENE DOES NOT NAME (a layout with two, a scene with a part for one) takes the settings the scene gives
  // its first: the views are peers, and the layout made it before the scene's look arrived, as the first view was then
  // (the critic of 2026-11-24, the settings' part 1, finding 5: two views saved alike opened different).
  const first = look.cameras.find((c) => c.settings)?.settings, named = new Set(look.cameras.map((c) => c.cell));
  if (first) for (const name of views.threeDViews()) if (!named.has(name)) views.restoreSettings3D(name, first, by);
  return missed;
}

/** What is on screen, for a save (step 5 piece 4): the layout; each slice view of every layout made so far, its scan and
 *  overlay, its place, its shape and a saved plane's name; each scan's display settings; each 3D view's camera. Reads only:
 *  the core's values as they are. `displays`: the open scans' display entries. */
export interface Captured {
  layout: number;
  views: { cell: string; background?: string; overlay?: string; place?: ViewPlaceData; aspect?: number; planeName?: string; frame?: { centerR: number; centerA: number; centerS: number; fieldOfView: number } }[];
  displays: { display: string; data: DisplayData }[];
  /** `settings`: how that 3D view shows what it shows (its look; step 6 piece 3b-2a). */
  cameras: { cell: string; camera: CameraData; settings?: Partial<View3DData> }[];
  /** EACH SERIES' PLAYER (step 7 piece 6; version 1's sequence browser's rate, looping and real time), by its frames, and
   *  the series itself (its index, times, pictures, segmentations in time), for a save to write its sequence nodes. */
  players: { scans: string[]; speed: number; looped: number; realTime: number; series: CapturedSeries }[];
}

/** A series in time as captured (plain data; the core's series information without its player). */
export interface CapturedSeries {
  indexValues: string[]; times: (number | null)[]; indexName: string; indexUnit: string; indexType: string; bpm?: number;
  documents: { series: string; name: string }[];
  companions: { name: string; members: { index: string; segmentation: string }[] }[];
}

export function captureLook(views: Views, core: Core, displays: string[]): Captured {
  const slices = new Set(views.cells().filter((c) => c.kind === "slice").map((c) => c.name));
  // Every slice view the views have made: the ones this layout shows, and Red, Yellow, Green always (Slicer keeps them).
  for (const n of ["Red", "Yellow", "Green"]) if (views.place(n)) slices.add(n);
  // And the views a layout of a pair keeps hidden (Two Studies and its Simple one, layouts.ts cellsKept): a scene saved in
  // either puts both back (TRACKING-LIST 107).
  for (const c of cellsKept(views.layout())) if (c.kind === "slice" && views.place(c.view)) slices.add(c.view);
  const out: Captured = { layout: views.layout(), views: [], displays: [], cameras: [], players: [] };
  for (const cell of slices) {
    const place = views.place(cell);
    const shape = views.shape(cell);
    out.views.push({
      cell,
      ...(views.shown(cell) ? { background: views.shown(cell)! } : {}),
      ...(views.overlay(cell) ? { overlay: views.overlay(cell)! } : {}),
      ...(place ? { place } : {}),
      ...shape,
    });
  }
  for (const d of displays) {
    const w = core.use<DisplayData>(d, "a scene saved");
    if (!w) continue;
    try { out.displays.push({ display: d, data: { ...w.data } }); } finally { core.release(w.hold); }
  }
  for (const name of views.threeDViews()) {
    const cam = views.camera(name);
    const settings = views.settings3D(name);
    if (cam) out.cameras.push({ cell: name, camera: { ...cam }, ...(settings ? { settings } : {}) });
  }
  for (const e of core.listOf(SERIES_INFO.name)) {
    const info = core.peek<SeriesInfoData>(e.id), p = info ? core.peek<SeriesPlayerData>(info.player) : undefined;
    if (info && p && info.frames.length) {
      out.players.push({
        scans: [...info.frames], speed: p.speed, looped: p.looped, realTime: p.realTime,
        series: {
          indexValues: [...info.indexValues], times: [...info.times], indexName: info.indexName, indexUnit: info.indexUnit, indexType: info.indexType,
          ...(info.bpm ? { bpm: info.bpm } : {}), documents: info.documents.map((d) => ({ ...d })),
          companions: info.companions.map((c) => ({ name: c.name, members: c.members.map((m) => ({ ...m })) })),
        },
      });
    }
  }
  return out;
}
