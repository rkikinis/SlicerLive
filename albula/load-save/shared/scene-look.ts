// HOW A SAVED SCENE WAS SHOWN, AS VERSION 2'S VIEWS AND CORE HOLD IT (Albula version 2, step 5 piece 3b). Shared by Load /
// Save's halves; plain data, no window. From a scene read in its two parts (scene-form.ts) and the scans its series opened
// as, it says what to put back, in version 1's order (`render/demos/scene-restore.ts` at v1: the layout, then the views and
// their composites, then the displays, the camera last), and what it could not put back, in words. Load / Save asks for it
// to be applied (the page's `present`, core/views/look.ts); nothing here touches a view.
//
// FROM STEVE'S NODES, AS VERSION 1 DREW THEM (version 1's profile; critic 2026-11-19, piece 3b, findings 1-3): a slice
// view's `sliceToRAS` (a 4 by 4 matrix stored row by row: the fourth column the point at the view's middle) and
// `fieldOfView` (mm across the width and height; two or three numbers, as version 1 read it) become the core's place
// (kinds.ts VIEW_PLACE):
//   - A VIEW SAVED AS AXIAL, CORONAL OR SAGITTAL is version 2's starting plane of that name (plane.ts PRESETS, Steve's
//     radiological planes): version 1 drew such a view from its name and never from the columns it saved, which hold the
//     patient's right (sagittal: anterior) at screen right; drawn from them, 63 of the 78 saved views came back mirrored.
//   - A TILTED VIEW (the heart's short axis, four-chamber, two-chamber; a Reformat) is the columns' plane (right, up,
//     normal), as version 1 drew it, made exact again (plane.ts orthonormal: saved to 1e-9, the core checks to 1e-6), with
//     its own name kept for its bar (Ron, 11-18: "Saved plane, with its name"), as the file keys it; the bar shows version
//     1's words for it ("Short axis").
//   - The slice position: the point's distance along the plane's normal (version 1's own `offset`, to 0.01 mm in all 78);
//     the point is the view's center.
//   - The zoom as version 1 drew it: the saved width and height go to the view, which turns them into version 1's zoom
//     against the fit at the saved shape and reads back the core's height at its own shape (views.restorePlace,
//     slice-view.ts placeAsSaved); here the saved height stands for a view not on screen yet. The composite's
// background and foreground, the scans each view shows and over it; its foreground strength, the overlay's. A view's
// `visibleIn3D`, its slice shown in 3D. An image's display: window, level, Interpolate, the threshold. The camera: where it
// is, what it looks at, up on the screen.
//
// WHICH SCAN AN IMAGE IS: its series, opened; for a series of many volumes (a diffusion scan, the heart's phases), the
// volume whose label is the image's `frameLabel` ("t 1 · b 0", "213 ms"), else the image's place among the series' images.

import type { CameraData, DisplayData, View3DData, ViewPlaceData } from "../../core/kinds.ts";
import { orthonormal, planeFields, type Plane, preset } from "../../core/plane.ts";
import { COLOR_TABLE_VERSIONS, COLOR_TABLES_VERSION } from "../../core/color-tables.ts";
import { layout as layoutOf } from "../../core/views/layouts.ts";
import { frameInTime } from "../../core/zarr-copy.ts";
import { protocolFromNodes, type SceneNode, type SceneParts } from "./scene-form.ts";

/** A scan open now, as the look needs it. */
export interface LookScan { scan: string; display: string; name: string; series: string; volume: number; volumes: number; label: string; timing?: { kind?: string } }

/** What to put back. */
export interface SceneLook {
  /** The layout (Slicer's id), when the scene names one this version has. */
  layout?: number;
  /** Each slice view: the scan underneath and over it (by the open scan's id; none: the view stays as it is), its place, a
   *  saved plane's own name, and the width and height it was saved with (for version 1's zoom at the view's shape). */
  views: { cell: string; background?: string; overlay?: string | null; place?: Partial<ViewPlaceData>; planeName?: string; savedSize?: { width: number; height: number } }[];
  /** Each scan's display settings. */
  displays: { display: string; patch: Partial<DisplayData> }[];
  /** Each 3D view's camera ("1", "2", in the layout's 3D views' order), and its look (`settings`: Illustration unless the
   *  scene says Realistic, so a scene opens the same whatever was shown before). */
  cameras: { cell: string; camera?: CameraData; settings?: Partial<View3DData> }[];
  /** HOW EACH TISSUE TAKES THE LIGHT, when the scene says it (version 1's `shadingVersion` on its 3D view; step 6 piece
   *  3b-2a): the Segmentations module's, put back by the page; a scene that says none leaves it as it is, as version 1 did
   *  (render/demos/scene-restore.ts :247 at the branch v1). */
  shadingVersion?: number;
  /** Each series' speed, looping and real time, by a frame of it (step 7 piece 6; version 1's sequence browser). */
  players?: { scan: string; speed?: number; looped?: number; realTime?: number }[];
  /** What could not be put back, in words. */
  missed: string[];
}

const nums = (v: unknown, n: number): number[] | undefined =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? v as number[] : undefined;
const ref = (n: SceneNode | undefined, key: string): string | undefined => {
  const r = (n?.refs as Record<string, unknown> | undefined)?.[key];
  return Array.isArray(r) && typeof r[0] === "string" ? r[0] : undefined;
};
const seriesOf = (n: SceneNode | undefined) => {
  const s = (n?.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID;
  return typeof s === "string" ? s : undefined;
};

/** A slice view's place, as version 1 drew it, from its saved name, SliceToRAS and field of view; none when the matrix is
 *  not whole. A starting plane by its name; any other the columns' plane, with its own name (`name`) when it has one. */
export function placeFromSaved(orientation: unknown, sliceToRAS: unknown, fieldOfView: unknown): { place: Partial<ViewPlaceData>; savedSize?: { width: number; height: number }; name?: string } | undefined {
  const m = nums(sliceToRAS, 16);
  if (!m) return undefined;
  const o = typeof orientation === "string" ? orientation.trim() : "";
  const starting = (["axial", "coronal", "sagittal"] as const).find((x) => x === o.toLowerCase());
  let p: Plane;
  if (starting) p = preset(starting);
  else {
    const raw: Plane = { right: [m[0], m[4], m[8]], up: [m[1], m[5], m[9]], normal: [m[2], m[6], m[10]] };
    if ([raw.right, raw.up, raw.normal].some((v) => Math.hypot(v[0], v[1], v[2]) < 1e-6)) return undefined;
    p = orthonormal(raw);
  }
  const at = [m[3], m[7], m[11]];
  const f = Array.isArray(fieldOfView) && fieldOfView.length >= 2 && fieldOfView.slice(0, 2).every((x) => typeof x === "number" && x > 0) ? fieldOfView as number[] : undefined;
  const place: Partial<ViewPlaceData> = {
    centerR: at[0], centerA: at[1], centerS: at[2],
    sliceMm: at[0] * p.normal[0] + at[1] * p.normal[1] + at[2] * p.normal[2],
    ...planeFields(p),
    ...(f ? { fitted: 0, fieldOfView: f[1] } : {}),
  };
  // The name as the file keys it ("four-chamber"), so a save writes it back as version 1 did and a module that offers the
  // plane knows it; the bar says it in version 1's words (slice-bar.ts ORIENT_LABEL; critic, rerun R3).
  const name = !starting && o && o.toLowerCase() !== "reformat" ? o : undefined;
  return { place, ...(f ? { savedSize: { width: f[0], height: f[1] } } : {}), ...(name ? { name } : {}) };
}

/** The core's place from a SliceToRAS and field of view alone, as a tilted plane (kept for the tests of the matrix). */
export function placeFromSlicer(sliceToRAS: unknown, fieldOfView: unknown): Partial<ViewPlaceData> | undefined {
  const r = placeFromSaved("", sliceToRAS, fieldOfView);
  return r && r.savedSize ? r.place : undefined;
}

/** Which open scan each image node is (image id → open scan), and the images that are not open. */
export function scansOfImages(parts: SceneParts, open: LookScan[]): { byImage: Map<string, LookScan>; notOpen: string[] } {
  const byImage = new Map<string, LookScan>();
  const notOpen: string[] = [];
  const images = Object.values(parts.holds).filter((n) => n.type === "image");
  const place = new Map<string, number>(); // an image's place among its series' images
  for (const n of images) {
    const s = seriesOf(n);
    if (!s) continue;
    const k = place.get(s) ?? 0;
    place.set(s, k + 1);
    const vols = open.filter((x) => x.series === s);
    if (!vols.length) { notOpen.push(n.id); continue; }
    const label = typeof n.frameLabel === "string" ? n.frameLabel : undefined;
    // BY ITS VOLUME'S PLACE IN THE SERIES WHERE THE SCENE SAYS IT (`frameIndex`, written since step 5 piece 4d: the copy's
    // labels repeat in 165 of 202 multi-volume copies; critic 2026-11-20, piece 4d, finding 6); else by its label; by its
    // place among the scene's nodes only when it has neither (finding 8: version 1 wrote the nodes in name order, "t 1",
    // "t 10", "t 100", so a place among them is not the volume's). One volume open matches a node only when it is that
    // volume (critic 2026-11-20, piece 4d, finding 3: a removed volume took the remaining one's window).
    const at = typeof n.frameIndex === "number" ? n.frameIndex : undefined;
    const one = vols.length === 1 && (at === undefined ? !label || vols[0].label === label || vols[0].volumes === 1 : vols[0].volume === at) ? vols[0] : undefined;
    const hit = one ?? (at !== undefined ? vols.find((x) => x.volume === at) : label ? vols.find((x) => x.label === label) : vols.find((x) => x.volume === k));
    if (hit) byImage.set(n.id, hit);
    else notOpen.push(n.id);
  }
  return { byImage, notOpen };
}

/** A 3D view node's key among the views' 3D views ("1", "2", "1+"; the views' threeDViews), from its layout name as Albula
 *  writes it (scene-new.ts: "3D" the first, "3D-<key>" the others) or Slicer's own ("1", "1+"); none when it says neither.
 *  (Two Studies, 2026-12-11: the second row's 3D view is Slicer's "1+", so the views' place in the scene, "2", did not
 *  name it, and its camera was neither saved nor put back.) */
export function key3D(node: SceneNode): string | undefined {
  const l = String(node.layoutName ?? "");
  if (l === "3D") return "1";
  const m = /^3D-(.+)$/.exec(l);
  if (m) return m[1];
  return /^\d+\+?$/.test(l) ? l : undefined;
}

/** The scene's 3D view nodes, each with the 3D view of the layout it stands for: its own key when the layout has that view,
 *  else the layout's next 3D view no node names, in order (a scene made in Dual 3D opened in Four over Four: "2" stands
 *  for "1+"), else its own key or its place ("1", "2"). */
export function threeDKeys(nodes: readonly SceneNode[], layoutKeys: readonly string[]): string[] {
  const own = nodes.map(key3D);
  const free = layoutKeys.filter((k) => !own.includes(k));
  return own.map((k, i) => k !== undefined && layoutKeys.includes(k) ? k : free.shift() ?? k ?? String(i + 1));
}

/** What to put back of how a scene was shown, from its parts and the scans now open; `layouts`, the layout ids this version
 *  has. */
export function sceneLook(parts: SceneParts, open: LookScan[], layouts: ReadonlySet<number>): SceneLook {
  const shown = Object.values(parts.shown.nodes);
  const { byImage } = scansOfImages(parts, open);
  const missed: string[] = [];
  const look: SceneLook = { views: [], displays: [], cameras: [], missed };
  const layoutNode = shown.find((n) => n.type === "layout");
  const id = Number(layoutNode?.arrangement);
  if (layoutNode && Number.isInteger(id)) {
    if (layouts.has(id)) look.layout = id;
    else missed.push("its layout, which Albula does not have");
  }
  const composites = new Map(shown.filter((n) => n.type === "sliceComposite").map((n) => [String(n.layoutName ?? ""), n]));
  let n3d = 0;
  const keys3D = threeDKeys(shown.filter((n) => n.type === "view" && n.kind === "3d"), layoutOf(look.layout ?? id).cells.filter((c) => c.kind === "3d").map((c) => c.view));
  for (const v of shown.filter((n) => n.type === "view")) {
    if (v.kind === "3d") {
      const key = keys3D[n3d];
      n3d++;
      const cam = shown.find((c) => c.id === ref(v, "camera")) ?? (n3d === 1 ? shown.find((c) => c.type === "camera") : undefined);
      const pos = nums(cam?.position, 3), foc = nums(cam?.focalPoint, 3), up = nums(cam?.viewUp, 3);
      if (cam && (cam.parallelProjection === true || (typeof cam.viewAngle === "number" && Math.abs(cam.viewAngle - 30) > 1e-6))) missed.push("the 3D view's lens (this version's camera is a 30-degree perspective)");
      // ITS LOOK (version 1's `drawingLook` on the view; step 6 piece 3b-2a): Realistic when the scene says so, else
      // Illustration, version 1's start. The background is not a scene's (version 1 saved none).
      // ITS ORIENTATION MARKER (version 1's and Slicer's `orientationMarkerType` on the view; piece 3b-2c): shown when the
      // scene says any (Slicer: 1 cube, 2 human, 3 axes; version 2 draws the axes for each), else not.
      const settings: Partial<View3DData> = { drawing: v.drawingLook === false ? 0 : 1, marker: typeof v.orientationMarkerType === "number" && v.orientationMarkerType > 0 ? 1 : 0 };
      if (look.shadingVersion === undefined && typeof v.shadingVersion === "number") look.shadingVersion = v.shadingVersion;
      // The look and the marker are put back whether or not the camera can be (the critic of 2026-11-24, the settings'
      // part 1, finding 3: a scene whose camera was not whole lost its Realistic, and the next save wrote Illustration).
      if (pos && foc && up) look.cameras.push({ cell: key, camera: { fitted: 0, posR: pos[0], posA: pos[1], posS: pos[2], focR: foc[0], focA: foc[1], focS: foc[2], upR: up[0], upA: up[1], upS: up[2] }, settings });
      else { look.cameras.push({ cell: key, settings }); missed.push("the 3D view's camera"); }
      continue;
    }
    const cell = String(v.layoutName ?? "");
    if (!cell) continue;
    const c = composites.get(cell);
    const bgId = ref(c, "background"), fgId = ref(c, "foreground");
    const bg = bgId ? byImage.get(bgId) : undefined, fg = fgId ? byImage.get(fgId) : undefined;
    const saved = placeFromSaved(v.orientation, v.sliceToRAS, v.fieldOfView);
    const place = saved?.place;
    if (!saved && v.sliceToRAS !== undefined) missed.push(`where the ${cell} view looked`);
    const opacity = typeof c?.foregroundOpacity === "number" ? Math.max(0, Math.min(1, c.foregroundOpacity)) : undefined;
    look.views.push({
      cell,
      ...(saved?.name ? { planeName: saved.name } : {}),
      ...(saved?.savedSize ? { savedSize: saved.savedSize } : {}),
      ...(bg ? { background: bg.scan } : {}),
      ...(c ? { overlay: fg && fg.scan !== bg?.scan ? fg.scan : null } : {}),
      place: { ...(place ?? {}), ...(fg && opacity !== undefined ? { overlayOpacity: opacity } : {}), ...(typeof v.visibleIn3D === "boolean" ? { in3D: v.visibleIn3D ? 1 : 0 } : {}) },
    });
    if (bgId && !bg) missed.push(`the scan in the ${cell} view`);
  }
  // Each image's display settings, on the scan it opened as. FRAMES OF A SERIES SHARE ONE DISPLAY (Ron, 2026-11-26, 21:58,
  // "Yes, share"): the values are those saved with THE FRAME PUT BACK, as version 1's restore made the frame on screen's
  // values count (STEP-7.md, R4-1, R6-1). The frame put back is the one rule core/views/look.ts follows too: of each series
  // of several volumes, the frame the first view naming one shows, underneath, else over it (the critic of piece 1,
  // findings 1 and 7). Every view shows that frame; a view the scene showed another frame of the series in is said.
  const scanOf = new Map([...byImage.values()].map((s) => [s.scan, s]));
  const putBack = new Map<string, string>(); // series -> the scan of the frame put back
  for (const v of look.views) {
    for (const id of [v.background, v.overlay]) {
      const s = id ? scanOf.get(id) : undefined;
      // Only frames of a series in time: a pass or a localizer is a volume of its own, shown where the scene showed it
      // (stage 1; the critic of piece 3, finding 4).
      if (s && frameInTime(s) && !putBack.has(s.series)) putBack.set(s.series, s.scan);
    }
  }
  for (const v of look.views) {
    const s = v.background ? scanOf.get(v.background) : undefined;
    const p = s ? putBack.get(s.series) : undefined;
    if (s && p && p !== s.scan) missed.push(`the frame the ${v.cell} view showed (every view shows one frame of a series: ${scanOf.get(p)?.label || "the first named"})`);
  }
  const fromShown = new Set<string>();
  for (const n of Object.values(parts.holds)) {
    if (n.type !== "image") continue;
    const scan = byImage.get(n.id);
    const d = parts.shown.nodes[ref(n, "display") ?? ""];
    if (!scan || !d || d.type !== "scalarVolumeDisplay") continue;
    const patch: Partial<DisplayData> = {};
    if (typeof d.window === "number" && d.window > 0) patch.window = d.window;
    if (typeof d.level === "number" && Number.isFinite(d.level)) patch.level = d.level;
    // WHAT THE SCENE DOES NOT SAY IS ITS DEFAULT, not what the scan showed before (critic 2026-11-20, piece 4c, finding 2: a
    // scan already open in another table kept it when a scene saved without one opened over it, and the next save wrote it
    // in): Interpolate on, no threshold, gray, as core/kinds.ts says of each.
    patch.interpolate = typeof d.interpolate === "boolean" ? (d.interpolate ? 1 : 0) : 1;
    const th = nums(d.threshold, 2);
    patch.thresholdOn = typeof d.applyThreshold === "boolean" ? (d.applyThreshold ? 1 : 0) : 0;
    if (th && th[0] <= th[1]) { patch.thresholdLower = th[0]; patch.thresholdUpper = th[1]; }
    // The color table by its Slicer name, in the version of the list it was saved with (step 5 piece 4c; core/kinds.ts).
    patch.colorTable = 0;
    if (typeof d.colorTable === "string") {
      const version = typeof d.colorTables === "number" ? d.colorTables : COLOR_TABLES_VERSION;
      const at = colorTableIndex(d.colorTable, version);
      // In words, by the table's name where this version knows the list (critic 2026-11-20, piece 4c, finding 7: the
      // identifier reached the screen, and a newer list was said to be a missing table).
      const named = COLOR_TABLE_VERSIONS[version]?.find((t) => t.id === d.colorTable)?.name;
      if (at !== undefined) patch.colorTable = at;
      else if (!COLOR_TABLE_VERSIONS[version]) missed.push("a scan's color table, from a newer Albula (shown in gray)");
      else missed.push(`a scan's color table${named ? ` “${named}”` : ""}, which Albula does not have (shown in gray)`);
    }
    // WHAT THE SCAN SHOWS IN 3D, the Scenes list's "In 3D" (step 6 piece 4; version 1's look3D on the image, render/look3d.ts
    // at v1, where "colored" and "surfaces" are read as "solid"): none is version 1's default, Solid when the scan has a
    // segmentation (0, not chosen). Written back with saving (step 6 piece 5a, partsWithLook). "mip" (2026-12-15): the
    // brightest value along each line of sight (a PET scan's Volume; core/volume/max-look.ts). The word is borrowed from
    // Steve's hanging protocols, where "mip" is a kind of view beside "3d" (steve/logic/hanging-protocol.ts:16, ViewMode), not a scan's
    // look in a 3D view (corrected 2026-12-16, the nightly critic of 2026-12-15, finding 13).
    const l3 = typeof n.look3D === "string" ? n.look3D : "";
    patch.look3D = l3 === "off" ? 1 : l3 === "volume" ? 2 : l3 === "solid" || l3 === "colored" || l3 === "surfaces" ? 3 : l3 === "mip" ? 4 : 0;
    // ITS TRANSFER FUNCTION, how it is drawn see-through in 3D (2026-12-16; core/kinds.ts transferColors and the rest): from
    // version 1's volumeRenderingDisplay node for this image (or, for a frame of a series, the one of its series: version 1
    // moved it from frame to frame) and the transferFunction node it names, as version 1's saved scenes hold them (every
    // one of the 26 in the databases, read 2026-12-16: refs.transferFunction; the light as `shading`). What the scene does not say is the default, the starting curve (empty lists). A
    // volume rendering shown in version 1 is Volume when the image chose no look (version 1 read In 3D back from it).
    const vr = volumeRenderingOf(parts, n);
    const tf = vr ? parts.shown.nodes[transferRef(vr) ?? ""] : undefined;
    const t = tf?.type === "transferFunction" ? transferFromNode(tf) : undefined;
    if (tf?.type === "transferFunction" && !t) missed.push("a volume rendering's colors and opacities, which could not be read (drawn from its start)");
    patch.transferColors = t?.colors ?? [];
    patch.transferOpacities = t?.opacities ?? [];
    patch.transferLight = t?.light ?? [];
    patch.transferPreset = t?.preset ?? 0;
    if (!l3 && vr?.visible === true) patch.look3D = 2;
    // PARTS LEFT OUT OF ITS PROJECTION, as a module chose them (2026-12-16; core/kinds.ts leaveOut and the rest; Ron: "make the
    // scene keep the organ uptake choice"): the image's `leaveOut` ({on, choice, set, grow}, whole numbers); none: all 0.
    Object.assign(patch, leaveOutOf(n));
    if (!Object.keys(patch).length) continue;
    const at = look.displays.findIndex((x) => x.display === scan.display);
    const shown = putBack.get(scan.series) === scan.scan;
    if (at < 0) look.displays.push({ display: scan.display, patch });
    else if (shown && !fromShown.has(scan.display)) look.displays[at] = { display: scan.display, patch };
    if (shown) fromShown.add(scan.display);
  }
  // EACH SEQUENCE BROWSER'S SPEED AND LOOPING (step 7 piece 6; version 1's playbackRateFps, playbackLooped), by the scan of
  // its series' first frame on screen.
  for (const br of shown.filter((n) => n.type === "sequenceBrowser")) {
    const entries = Array.isArray(br.sequences) ? br.sequences as { sequence?: string }[] : [];
    for (const e of entries) {
      const items = (parts.holds[String(e.sequence)]?.items ?? []) as { node?: string }[];
      const scan = items.map((it) => byImage.get(String(it.node))?.scan).find((x) => x);
      if (!scan) continue;
      const speed = typeof br.playbackRateFps === "number" && br.playbackRateFps > 0 && br.playbackRateFps <= 30 ? br.playbackRateFps : undefined;
      const looped = typeof br.playbackLooped === "boolean" ? (br.playbackLooped ? 1 : 0) : undefined;
      const realTime = typeof br.playbackRealTime === "boolean" ? (br.playbackRealTime ? 1 : 0) : undefined;
      (look.players ??= []).push({ scan, ...(speed !== undefined ? { speed } : {}), ...(looped !== undefined ? { looped } : {}), ...(realTime !== undefined ? { realTime } : {}) });
      break;
    }
  }
  return look;
}

/** VERSION 1'S VOLUME RENDERING OF AN IMAGE: the volumeRenderingDisplay node naming it as its volume, else, for a frame of
 *  a series, the one naming another frame of the same series (version 1's one rendering per sequence, moved from frame to
 *  frame: render/demos/tf-editor.ts setVolumeRenderingOn at the branch v1). */
export function volumeRenderingOf(parts: SceneParts, image: SceneNode): SceneNode | undefined {
  const all = Object.values(parts.shown.nodes).filter((x) => x.type === "volumeRenderingDisplay");
  const own = all.find((x) => ref(x, "volume") === image.id);
  if (own || typeof image.sequence !== "string") return own;
  return all.find((x) => { const v = parts.holds[ref(x, "volume") ?? ""]; return !!v && v.sequence === image.sequence; });
}

/** The transferFunction node a volumeRenderingDisplay names: `transferFunction` in version 1's saved scenes (all 26 read
 *  2026-12-16), `property` in its page's own scene (render/demos/tf-editor.ts at the branch v1). */
export const transferRef = (vr: SceneNode): string | undefined => ref(vr, "transferFunction") ?? ref(vr, "property");

/** A transfer function as version 1 saved it (its transferFunction node: colorStops, each a value and its red, green and
 *  blue; scalarOpacity, each a value and its opacity; its light as `shading`, ambient, diffuse, specular and power, or as
 *  `shade`, the four in a list; and, written by version 2, presetNumber), in the core's stored form (core/kinds.ts
 *  DisplayData); none when it cannot be read. The points in the order of their values; colors and opacities held from 0
 *  to 1, shininess from 1 to 128. Its `preset`, version 1's name of the preset, is left to the module (it is not a number). */
export function transferFromNode(tf: SceneNode): { colors: number[]; opacities: number[]; light: number[]; preset: number } | undefined {
  const unit = (x: number) => Math.min(1, Math.max(0, x));
  const cs = Array.isArray(tf.colorStops) ? tf.colorStops as { value?: unknown; rgba?: unknown }[] : [];
  const os = Array.isArray(tf.scalarOpacity) ? tf.scalarOpacity as { value?: unknown; opacity?: unknown }[] : [];
  const colors: number[][] = [], opacities: number[][] = [];
  for (const c of cs) {
    const rgb = Array.isArray(c?.rgba) ? (c.rgba as unknown[]).slice(0, 3) : [];
    if (typeof c?.value !== "number" || !Number.isFinite(c.value) || rgb.length !== 3 || !rgb.every((x) => typeof x === "number" && Number.isFinite(x))) return undefined;
    colors.push([c.value, ...(rgb as number[]).map(unit)]);
  }
  for (const o of os) {
    if (typeof o?.value !== "number" || !Number.isFinite(o.value) || typeof o.opacity !== "number" || !Number.isFinite(o.opacity)) return undefined;
    opacities.push([o.value, unit(o.opacity)]);
  }
  if ((colors.length && colors.length < 2) || (opacities.length && opacities.length < 2)) return undefined;
  colors.sort((a, b) => a[0] - b[0]);
  opacities.sort((a, b) => a[0] - b[0]);
  const sd = tf.shading as Record<string, unknown> | undefined;
  const sh = nums(tf.shade, 4) ?? (sd && typeof sd === "object" ? nums([sd.ambient, sd.diffuse, sd.specular, sd.power], 4) : undefined);
  const light = sh ? [unit(sh[0]), unit(sh[1]), unit(sh[2]), Math.min(128, Math.max(1, sh[3]))] : [];
  const preset = typeof tf.presetNumber === "number" && Number.isInteger(tf.presetNumber) && tf.presetNumber >= 0 ? tf.presetNumber : 0;
  return { colors: colors.flat(), opacities: opacities.flat(), light, preset };
}

/** A color table's place in the list in use, from its Slicer name in the version a scene was saved with; none when this
 *  version has no such table. */
export function colorTableIndex(id: string, version: number): number | undefined {
  const then = COLOR_TABLE_VERSIONS[version]?.find((t) => t.id === id);
  if (!then) return undefined;
  const i = COLOR_TABLE_VERSIONS[COLOR_TABLES_VERSION].findIndex((t) => t.id === then.id);
  return i < 0 ? undefined : i;
}

/** What is on screen, as the save needs it (core/views/look.ts Captured, its plain-data shape). */
export interface OnScreen {
  layout: number;
  views: { cell: string; background?: string; overlay?: string; place?: Partial<ViewPlaceData>; aspect?: number; planeName?: string; frame?: { centerR: number; centerA: number; centerS: number; fieldOfView: number } }[];
  displays: { display: string; data: Partial<DisplayData> }[];
  cameras: { cell: string; camera: CameraData; settings?: Partial<View3DData> }[];
  /** How each tissue takes the light now (the Segmentations module's shading, given by the page when that module runs):
   *  written on every 3D view of the scene, as version 1 wrote it. `shadingsKnown`: the shadings this Albula has; a
   *  scene that names another (from a newer Albula) keeps its own number. */
  shadingVersion?: number;
  shadingsKnown?: readonly number[];
  /** Each series' speed, looping and real time, by its frames (step 7 piece 6), and what it is (`series`: its index, times,
   *  pictures and segmentations in time, as the Sequences module holds them), for a save to write its sequence nodes. */
  players?: { scans: string[]; speed: number; looped: number; realTime: number; series?: SeriesOnScreen }[];
}

/** A SERIES IN TIME AS THE SEQUENCES MODULE HOLDS IT (the core's series information, plain): its frames' index values and
 *  times (seconds), the index's name, unit and type, the heart rate, the scanner's pictures by series, and its segmentations
 *  in time, each member by the open segmentation's id. */
export interface SeriesOnScreen {
  indexValues: readonly string[];
  times: readonly (number | null)[];
  indexName: string;
  indexUnit: string;
  indexType: string;
  bpm?: number;
  documents: readonly { series: string; name: string }[];
  companions: readonly { name: string; members: readonly { index: string; segmentation: string }[] }[];
}

/** WHAT IS ON SCREEN, WRITTEN INTO A SCENE'S PARTS (step 5 piece 4): the scene saved again keeps what it holds as it was
 *  (Ron, 11-19: "Keep them"); how it is shown takes what the screen shows now, in the form version 1 saved (the reverse of
 *  sceneLook): the layout's arrangement; each slice view's SliceToRAS (its plane's right, up and normal as the first three
 *  columns, the point at its middle on its slice as the fourth), its field of view (width and height, mm, at its shape),
 *  its slice position (`offset`), its name ("Axial", "Coronal", "Sagittal" for a starting plane, a saved plane's own key,
 *  else "Reformat", as Slicer names it), its slice shown in 3D; each composite's scans and the overlay's strength; each
 *  scan's window, level, Interpolate, threshold; each 3D view's camera. A scan on screen the scene does not hold (opened
 *  beside it) is not written: saving a scene with new scans comes with new scenes (piece 4b); it is said. Gives the parts
 *  and what could not be written, in words. */
export function partsWithLook(parts: SceneParts, screen: OnScreen, open: LookScan[], keyOf: ReadonlyMap<string, string> = new Map()): { parts: SceneParts; missed: string[] } {
  const missed: string[] = [];
  const nodes: Record<string, SceneNode> = structuredClone(parts.shown.nodes);
  const { byImage } = scansOfImages(parts, open);
  const imageOf = new Map([...byImage].map(([img, s]) => [s.scan, img]));
  const shownList = Object.values(nodes);
  const layout = shownList.find((n) => n.type === "layout");
  if (layout) layout.arrangement = screen.layout;
  const composites = new Map(shownList.filter((n) => n.type === "sliceComposite").map((n) => [String(n.layoutName ?? ""), n]));
  const viewNodes = new Map(shownList.filter((n) => n.type === "view" && n.kind !== "3d").map((n) => [String(n.layoutName ?? ""), n]));
  const notHeld = new Set<string>();
  // A SLICE VIEW THE SCENE HAS NO PART FOR, SHOWING A SCAN (critic 2026-12-10, qa/2026-12-10-view-toggles-critic.md finding 2:
  // a scene first saved in Four-Up, saved again in Three over Three, lost the second row's scans): its view and composite
  // are added, as a new scene has them (scene-new.ts emptyScene), and written below like the others.
  let viewIds = 0;
  const freshId = () => { let id: string; do id = `n${++viewIds}`; while (nodes[id] || parts.holds[id]); return id; };
  for (const v of screen.views) {
    if (!v.background || viewNodes.has(v.cell)) continue;
    const vid = freshId();
    nodes[vid] = { id: vid, type: "view", kind: "slice", name: v.cell, layoutName: v.cell, orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], fieldOfView: [1, 1, 1] } as SceneNode;
    viewNodes.set(v.cell, nodes[vid]);
    if (!composites.has(v.cell)) {
      const cid = freshId();
      nodes[cid] = { id: cid, type: "sliceComposite", layoutName: v.cell, refs: {} } as SceneNode;
      composites.set(v.cell, nodes[cid]);
    }
  }
  for (const v of screen.views) {
    const view = viewNodes.get(v.cell);
    // A FITTED VIEW: its center and height as drawn now, the fit's (the core keeps them only as a record; finding 6).
    const p = v.place && v.place.fitted === 1 && v.frame ? { ...v.place, ...v.frame } : v.place;
    const plane = p ? planeOfPlace(p) : undefined;
    if (view && p && plane && p.sliceMm !== undefined && p.centerR !== undefined && p.centerA !== undefined && p.centerS !== undefined) {
      const c = [p.centerR, p.centerA, p.centerS], n = plane.normal;
      const d = p.sliceMm - (c[0] * n[0] + c[1] * n[1] + c[2] * n[2]);
      const o = [c[0] + d * n[0], c[1] + d * n[1], c[2] + d * n[2]];
      const r = plane.right, u = plane.up;
      view.sliceToRAS = [r[0], u[0], n[0], o[0], r[1], u[1], n[1], o[1], r[2], u[2], n[2], o[2], 0, 0, 0, 1];
      view.offset = p.sliceMm;
      if (p.fieldOfView && p.fieldOfView > 0) {
        const old = Array.isArray(view.fieldOfView) ? view.fieldOfView as number[] : [];
        const aspect = v.aspect ?? (old.length >= 2 && old[1] > 0 ? old[0] / old[1] : 1);
        view.fieldOfView = [p.fieldOfView * aspect, p.fieldOfView, typeof old[2] === "number" ? old[2] : 1];
      }
      const starting = (["axial", "coronal", "sagittal"] as const).find((k) => samePlaneLoose(plane, preset(k)));
      view.orientation = starting ? starting[0].toUpperCase() + starting.slice(1) : v.planeName ?? "Reformat";
      if (p.in3D !== undefined) view.visibleIn3D = p.in3D === 1;
    }
    const comp = composites.get(v.cell);
    if (comp) {
      const bg = v.background ? imageOf.get(v.background) : undefined, fg = v.overlay ? imageOf.get(v.overlay) : undefined;
      if (v.background && !bg) notHeld.add(v.background);
      if (v.overlay && !fg) notHeld.add(v.overlay);
      const refs = { ...(comp.refs as Record<string, string[]> | undefined ?? {}) };
      if (bg) refs.background = [bg]; else if (!v.background) delete refs.background;
      if (fg) refs.foreground = [fg]; else if (!v.overlay) delete refs.foreground;
      comp.refs = refs;
      if (p?.overlayOpacity !== undefined) comp.foregroundOpacity = p.overlayOpacity;
    }
  }
  // Each scan's display settings, on its image's display node.
  const displayOfScan = new Map(open.map((s) => [s.scan, s.display]));
  for (const [img, scan] of byImage) {
    const dn = nodes[ref(parts.holds[img], "display") ?? ""];
    const d = screen.displays.find((x) => x.display === displayOfScan.get(scan.scan))?.data;
    if (!dn || dn.type !== "scalarVolumeDisplay" || !d) continue;
    if (typeof d.window === "number") dn.window = d.window;
    if (typeof d.level === "number") dn.level = d.level;
    if (typeof d.interpolate === "number") dn.interpolate = d.interpolate === 1;
    if (typeof d.thresholdOn === "number") dn.applyThreshold = d.thresholdOn === 1;
    if (typeof d.thresholdLower === "number" && typeof d.thresholdUpper === "number") dn.threshold = [d.thresholdLower, d.thresholdUpper];
    // THE COLOR TABLE (step 5 piece 4c; core/kinds.ts: "which version a saved scene's number means is recorded with the
    // scene"): by its Slicer name (vtkMRMLColorTableNodeRainbow; Steve's scene model names it by a reference to such a node),
    // with the version of the list of tables (core/color-tables.ts). Gray, the default, is written only over a table saved
    // before, so a scene that never had one stays as it was.
    const table = COLOR_TABLE_VERSIONS[COLOR_TABLES_VERSION][d.colorTable ?? 0];
    if (table && (d.colorTable || typeof dn.colorTable === "string")) { dn.colorTable = table.id; dn.colorTables = COLOR_TABLES_VERSION; }
  }
  // WHAT EACH SCAN SHOWS IN 3D, the Scenes list's In 3D (step 6 piece 5a; version 1's look3D on the image): written on a
  // copy of its image when it differs from what the image says (read as sceneLook reads it), so a scene never changed
  // there stays as it was; "not chosen" is never written.
  let holds = parts.holds;
  for (const [img, scan] of byImage) {
    const d = screen.displays.find((x) => x.display === displayOfScan.get(scan.scan))?.data;
    const n = parts.holds[img];
    if (!n || !d || typeof d.look3D !== "number" || d.look3D < 1 || d.look3D > 4) continue;
    const l3 = typeof n.look3D === "string" ? n.look3D : "";
    const read = l3 === "off" ? 1 : l3 === "volume" ? 2 : l3 === "solid" || l3 === "colored" || l3 === "surfaces" ? 3 : l3 === "mip" ? 4 : 0;
    if (d.look3D === read) continue;
    if (holds === parts.holds) holds = { ...parts.holds };
    holds[img] = { ...n, look3D: d.look3D === 1 ? "off" : d.look3D === 2 ? "volume" : d.look3D === 4 ? "mip" : "solid" };
  }
  // WHAT IS LEFT OUT OF EACH SCAN'S PROJECTION (2026-12-16; leaveOutOf): written on its image when it differs from what the
  // image says; all 0 and none on the image: nothing written, so a scene never changed there stays as it was.
  for (const [img, scan] of byImage) {
    const d = screen.displays.find((x) => x.display === displayOfScan.get(scan.scan))?.data;
    const n = (holds === parts.holds ? parts.holds : holds)[img];
    if (!n || !d) continue;
    const now = { on: d.leaveOut ?? 0, choice: d.leaveOutChoice ?? 0, set: d.leaveOutSet ?? 0, grow: d.leaveOutGrow ?? 0 };
    const was = leaveOutOf(n);
    if (now.on === was.leaveOut && now.choice === was.leaveOutChoice && now.set === was.leaveOutSet && now.grow === was.leaveOutGrow) continue;
    if (holds === parts.holds) holds = { ...parts.holds };
    holds[img] = { ...n, leaveOut: now };
  }
  // EACH SCAN'S TRANSFER FUNCTION (2026-12-16), in version 1's form (render/demos/tf-editor.ts at the branch v1): the
  // transferFunction node its volumeRenderingDisplay names (both made when the scene has none for the image, as version 1
  // made them, ids its own), the curve's points, its light and the number of the curve it began from; the rendering shown
  // while its In 3D is Volume. A scan whose display holds no curve of its own gets no curve in the scene (one the scene had
  // is taken away, below: its starting curve is drawn again at an opening), and a rendering the scene shows is hidden when
  // its In 3D is not Volume.
  for (const [img, scan] of byImage) {
    const d = screen.displays.find((x) => x.display === displayOfScan.get(scan.scan))?.data;
    const n = parts.holds[img];
    if (!n || !d) continue;
    const own = !!(d.transferColors?.length || d.transferOpacities?.length || d.transferLight?.length);
    let vr = volumeRenderingOf({ ...parts, shown: { ...parts.shown, nodes } }, n);
    if (!vr && !own) continue;
    const made = !vr;
    if (!vr) {
      const tid = freshId(), vid = freshId();
      nodes[tid] = { id: tid, type: "transferFunction", name: "VR transfer function", colorStops: [], scalarOpacity: [], source: { mrmlClass: "vtkMRMLVolumePropertyNode" } } as SceneNode;
      nodes[vid] = { id: vid, type: "volumeRenderingDisplay", name: "Volume rendering", visible: false, refs: { volume: [img], transferFunction: [tid] }, source: { mrmlClass: "vtkMRMLGPURayCastVolumeMapper" } } as SceneNode;
      vr = nodes[vid];
    }
    // Shown or hidden only when its In 3D differs from what the scene says (read as sceneLook reads it): version 1 showed a
    // series' rendering, colorized, under Solid ("Beating heart with coronaries"), which an unchanged save hid (compliance
    // check 2026-12-16, finding 7).
    const l3 = typeof n.look3D === "string" ? n.look3D : "";
    const was = parts.shown.nodes[vr.id]?.visible === true;
    const read = l3 === "off" ? 1 : l3 === "volume" ? 2 : l3 === "solid" || l3 === "colored" || l3 === "surfaces" ? 3 : l3 === "mip" ? 4 : was ? 2 : 0;
    if (made || (d.look3D ?? 0) !== read) vr.visible = d.look3D === 2;
    const tf = nodes[transferRef(vr) ?? ""];
    if (!tf || tf.type !== "transferFunction") continue;
    const had = transferFromNode(tf);
    // A CURVE PUT BACK TO ITS START (Volume Rendering's Reset where the curve began from no preset: the display's lists
    // emptied) is written as the start: the scene's points and light taken away, as version 1 left a transfer function never
    // given a curve, so the next opening draws the starting curve and not the one reset (compliance check 2026-12-16,
    // finding 3: the scene kept the old curve, and the colored button did not light). A display that holds the curve the
    // scene had changes nothing; a curve the scene holds that cannot be read is left as it is, and so is one an opening
    // could not have put into the display (an image without its display node: sceneLook reads none for it).
    const readable = parts.shown.nodes[ref(n, "display") ?? ""]?.type === "scalarVolumeDisplay";
    if (!own && !(readable && had && (had.colors.length || had.opacities.length || had.light.length))) continue;
    // Version 1's name of the preset, kept only while the curve is still the one the scene had: a curve changed since no
    // longer is that preset, and the number below says which it began from.
    const same = (a: readonly number[] | undefined, b: readonly number[] | undefined) => (a ?? []).length === (b ?? []).length && (a ?? []).every((x, i) => x === b![i]);
    if (typeof tf.preset === "string" && !(had && same(had.colors, d.transferColors) && same(had.opacities, d.transferOpacities))) delete tf.preset;
    const rows = (v: readonly number[] | undefined, per: number) => Array.from({ length: (v?.length ?? 0) / per }, (_, i) => v!.slice(i * per, i * per + per));
    if (d.transferColors?.length) tf.colorStops = rows(d.transferColors, 4).map((r) => ({ value: r[0], rgba: [r[1], r[2], r[3]] }));
    else if (had?.colors.length) tf.colorStops = [];
    if (d.transferOpacities?.length) tf.scalarOpacity = rows(d.transferOpacities, 2).map((r) => ({ value: r[0], opacity: r[1] }));
    else if (had?.opacities.length) tf.scalarOpacity = [];
    // The light in version 1's saved form (`shading`), or as the scene had it (`shade`); none when put back to its start.
    if (d.transferLight?.length === 4) {
      const [ambient, diffuse, specular, power] = d.transferLight;
      if (Array.isArray(tf.shade)) tf.shade = [...d.transferLight];
      else tf.shading = { ...(tf.shading as Record<string, unknown> | undefined ?? {}), ambient, diffuse, specular, power };
    } else if (had?.light.length) { delete tf.shade; delete tf.shading; }
    // The number only where there is one, or the scene had one: a scene of version 1's opened and saved unchanged stays as
    // it was, so the colored button does not light.
    if (typeof d.transferPreset === "number" && (d.transferPreset > 0 || typeof tf.presetNumber === "number")) tf.presetNumber = d.transferPreset;
  }
  // Each 3D view's camera, by the layout's 3D view each node stands for (threeDKeys). A 3D VIEW OF THE LAYOUT THE SCENE HAS
  // NO PART FOR (a scene made in Four-Up saved in Two Studies) is added first, its camera and view node as a new scene has
  // them (scene-new.ts emptyScene), and written below like the others.
  const layoutKeys = layoutOf(screen.layout).cells.filter((c) => c.kind === "3d").map((c) => c.view);
  const threeDs = shownList.filter((n) => n.type === "view" && n.kind === "3d");
  let keys = threeDKeys(threeDs, layoutKeys);
  for (const k of layoutKeys) {
    if (keys.includes(k) || !screen.cameras.some((c) => c.cell === k)) continue;
    const cid = freshId(), vid = freshId();
    nodes[cid] = { id: cid, type: "camera", name: k === "1" ? "3D camera" : `3D camera ${k}`, position: [0, -500, 0], focalPoint: [0, 0, 0], viewUp: [0, 0, 1], viewAngle: 30 } as SceneNode;
    nodes[vid] = { id: vid, type: "view", kind: "3d", name: k === "1" ? "3D" : `3D ${k}`, layoutName: k === "1" ? "3D" : `3D-${k}`, refs: { camera: [cid] } } as SceneNode;
    threeDs.push(nodes[vid]);
    keys = [...keys, k];
  }
  threeDs.forEach((t, i) => {
    const on = screen.cameras.find((c) => c.cell === keys[i]);
    // Its look, on the view's own node as version 1 wrote it (`drawingLook`); written when the screen says it.
    if (on?.settings?.drawing !== undefined) t.drawingLook = on.settings.drawing === 1;
    // Its orientation marker: off is 0; on keeps the scene's own number when it has one (a scene from Slicer may say cube
    // or human), else 3, Slicer's number for the axes that are drawn.
    if (on?.settings?.marker !== undefined) t.orientationMarkerType = on.settings.marker === 1 ? (typeof t.orientationMarkerType === "number" && t.orientationMarkerType > 0 ? t.orientationMarkerType : 3) : 0;
    const kept = typeof t.shadingVersion === "number" && screen.shadingsKnown && !screen.shadingsKnown.includes(t.shadingVersion);
    if (screen.shadingVersion !== undefined && !kept) t.shadingVersion = screen.shadingVersion;
    const cam = on?.camera;
    const node = nodes[ref(t, "camera") ?? ""] ?? (i === 0 ? shownList.find((n) => n.type === "camera") : undefined);
    if (!cam || !node) return;
    node.position = [cam.posR, cam.posA, cam.posS];
    node.focalPoint = [cam.focR, cam.focA, cam.focS];
    node.viewUp = [cam.upR, cam.upA, cam.upS];
  });
  // A 3D VIEW THE LAYOUT SHOWS THAT THE SCENE HAS NO PART FOR (a layout with two, a scene made with one): its camera and
  // look are not written, and that is said, as for a slice view (the settings plan's critic, 2026-11-24, finding 2:
  // nothing was). Counted from the layout: the screen also lists 3D views a layout visited earlier left hidden.
  const shown3D = layoutKeys.length;
  if (shown3D > threeDs.length && threeDs.length > 0) {
    const n = shown3D - threeDs.length;
    missed.push(n === 1 ? "the second 3D view's camera and look (the scene has no part for it)" : `the camera and look of ${n} further 3D views (the scene has no part for them)`);
  }
  // A scan of the scene's database not in it is added before this (Load / Save, step 5 piece 4d); what is left is not the
  // scene's (another database's), said by the caller in its own words.
  void notHeld;
  // THE SEQUENCES AND THEIR BROWSER (step 7 piece 6; version 1's nodes). A member taken out leaves its sequence's items; a
  // sequence left with none leaves the scene and its browser (the critic of piece 6, finding 2: the save was refused, the
  // sequence still naming the member). The browser's frame is the one the first slice view naming a frame of its series
  // shows; each sequence's proxy is its member for that frame by version 1's rule (the same index value, else the latest
  // earlier, else the first: finding 5), so an untouched save writes what it read.
  // EACH SERIES IN TIME ON SCREEN, WRITTEN AS VERSION 1 WROTE IT (step 7 piece 6, its second part): its frames' sequence
  // (made when the scene has none: a scene version 2 wrote before, or a series this save adds), the browser stepping it,
  // and each segmentation in time a companion sequence of its members, each member naming it (version 1's joinSequence,
  // logic/sequences.ts at v1: the companion by the members' name, its items at their frames' index values, in the frames'
  // order). The members are the Sequences module's (`keyOf`: an open segmentation's id to its node here). Without the
  // module (no `series`), the scene's own nodes stay. The critic of 2026-11-28 (qa/2026-11-28-step-7-piece-6b-critic.md):
  //   - A MEMBER THAT DID NOT OPEN stays in its sequence, as the scene had it (finding 1; segmentation-nodes.ts: "one not
  //     opened stays as it was"); only a node the module holds is moved or let go.
  //   - TWO SEGMENTATIONS IN TIME never share a sequence: the second to claim one gets its own (finding 2).
  //   - A NEW KEY is none the scene names anywhere, a node taken out in this save included (finding 4).
  //   - THE INDEX VALUES are the frames' sequence's own, by the frame's place (finding 6: repeated labels).
  //   - The tolerance written for every index, as version 1 did (finding 8).
  const openKeys = new Set(keyOf.values());
  const used = new Set<string>([...Object.keys(parts.holds), ...Object.keys(parts.shown.nodes), ...Object.keys(holds), ...Object.keys(nodes)]);
  const named = (x: unknown): void => {
    if (Array.isArray(x)) { for (const v of x) named(v); return; }
    if (!x || typeof x !== "object") return;
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      if ((k === "node" || k === "sequence" || k === "proxy" || k === "companionOf") && typeof v === "string") used.add(v);
      else if (typeof v === "object") named(v);
    }
  };
  for (const n of [...Object.values(parts.holds), ...Object.values(parts.shown.nodes)]) if (n.type === "sequence" || n.type === "sequenceBrowser") named(n);
  const fresh = () => { let k = used.size + 1; while (used.has(`n${k}`)) k++; used.add(`n${k}`); return `n${k}`; };
  const claimed = new Set<string>();
  for (const pl of screen.players ?? []) {
    const ser = pl.series;
    const imgs = pl.scans.map((sc) => imageOf.get(sc));
    if (!ser || !imgs.length || imgs.some((x) => !x) || imgs.length !== ser.indexValues.length) continue;
    const frameKeys = imgs as string[];
    if (holds === parts.holds) holds = { ...parts.holds };
    const head = { indexName: ser.indexName, indexUnit: ser.indexUnit, indexType: ser.indexType, numericIndexValueTolerance: 0.001 };
    const timeAt = (i: number) => typeof ser.times[i] === "number" ? { time: ser.times[i] } : {};
    let master = Object.entries(holds).find(([, q]) => q.type === "sequence" && !q.companionOf && Array.isArray(q.items) &&
      (q.items as { node?: string }[]).some((it) => frameKeys.includes(String(it.node))))?.[0];
    if (!master) {
      master = fresh();
      holds[master] = {
        id: master, type: "sequence", ...head,
        items: frameKeys.map((node, i) => ({ index: ser.indexValues[i], node, ...timeAt(i) })),
        ...(ser.bpm ? { heartRateBpm: ser.bpm } : {}),
        documents: ser.documents.map((d) => ({ name: d.name, seriesInstanceUID: d.series })),
      } as SceneNode;
    }
    const masterItems = (holds[master].items as { index?: string; node?: string; time?: number }[]) ?? [];
    // Each frame's index value and time as the frames' sequence says them, by the frame's place.
    const itemAt = (i: number) => { const it = masterItems.find((x) => x.node === frameKeys[i]); return { index: it?.index ?? ser.indexValues[i], ...(typeof it?.time === "number" ? { time: it.time } : timeAt(i)) }; };
    const place = new Map(ser.indexValues.map((v, i) => [v, i]));
    const placeOfIndex = new Map(frameKeys.map((_, i) => [String(itemAt(i).index), i]));
    for (const k of frameKeys) if (holds[k] && holds[k].sequence !== master) holds[k] = { ...holds[k], sequence: master };
    let browser = Object.values(nodes).find((n) => n.type === "sequenceBrowser" && (n.sequences as { sequence?: string }[] | undefined)?.[0]?.sequence === master);
    if (!browser) {
      const id = fresh();
      browser = nodes[id] = { id, type: "sequenceBrowser", sequences: [{ sequence: master, playback: true, proxy: frameKeys[0] }], selectedItemNumber: 0, playbackRateFps: pl.speed, playbackLooped: pl.looped === 1 } as SceneNode;
    }
    const entries = [...((browser.sequences as { sequence?: string; playback?: boolean; proxy?: string }[] | undefined) ?? [])];
    for (const c of ser.companions) {
      const members = c.members.map((m) => ({ at: place.get(m.index) ?? -1, node: keyOf.get(m.segmentation) }))
        .filter((m): m is { at: number; node: string } => m.at >= 0 && !!m.node && !!holds[m.node]).sort((a, b) => a.at - b.at);
      if (!members.length) continue;
      // Its sequence: the one a member already names and no other segmentation in time took in this save, else a new one.
      let seq = members.map((m) => holds[m.node].sequence).find((q): q is string => typeof q === "string" && !claimed.has(q) && holds[q]?.type === "sequence" && holds[q].companionOf === master);
      if (!seq) { seq = fresh(); holds[seq] = { id: seq, type: "sequence", ...head, items: [], companionOf: master, documents: [] } as SceneNode; }
      claimed.add(seq);
      // Its members that did not open keep their places, where no member open has taken it.
      const taken = new Set(members.map((m) => m.at));
      const kept = ((holds[seq].items as { index?: string; node?: string }[]) ?? [])
        .filter((it) => it.node && !openKeys.has(it.node) && holds[it.node] && !taken.has(placeOfIndex.get(String(it.index)) ?? -1))
        .map((it) => ({ at: placeOfIndex.get(String(it.index)) ?? Infinity, item: it }));
      // Each item's fields in version 1's order (index, node, time), so an untouched save writes what it read.
      const items = [...members.map((m) => { const { index, ...t } = itemAt(m.at); return { at: m.at, item: { index, node: m.node, ...t } }; }), ...kept].sort((a, b) => a.at - b.at).map((x) => x.item);
      holds[seq] = { ...holds[seq], items };
      for (const m of members) if (holds[m.node].sequence !== seq) holds[m.node] = { ...holds[m.node], sequence: seq };
      if (!entries.some((e) => e.sequence === seq)) entries.push({ sequence: seq, playback: true });
    }
    browser.sequences = entries;
  }
  // A node naming a sequence that is gone, or one the Sequences module holds that its sequence no longer lists (replaced
  // at its frame, or in another), is let go of it; one that did not open stays as it was.
  for (const [k, n] of Object.entries(holds)) {
    if (typeof n.sequence !== "string") continue;
    const q = holds[n.sequence];
    const listed = q?.type === "sequence" && Array.isArray(q.items) && (q.items as { node?: string }[]).some((it) => it.node === k);
    if (listed || (q?.type === "sequence" && !openKeys.has(k))) continue;
    if (holds === parts.holds) holds = { ...parts.holds };
    const { sequence: _s, ...rest } = n;
    holds[k] = rest as SceneNode;
  }
  const nodeAt = (id: string) => holds[id] ?? nodes[id];
  for (const [k, q] of Object.entries(holds)) {
    if (q.type !== "sequence" || !Array.isArray(q.items)) continue;
    const items = (q.items as { node?: string }[]).filter((it) => nodeAt(String(it.node)));
    if (items.length === (q.items as unknown[]).length) continue;
    if (holds === parts.holds) holds = { ...parts.holds };
    if (items.length) holds[k] = { ...q, items }; else delete holds[k];
  }
  for (const br of Object.values(nodes).filter((n) => n.type === "sequenceBrowser")) {
    const entries = (Array.isArray(br.sequences) ? br.sequences as { sequence?: string; proxy?: string }[] : []).filter((e) => e.sequence && holds[e.sequence]);
    const itemsOf = (e: { sequence?: string }) => (holds[String(e.sequence)]?.items ?? []) as { index?: string; node?: string }[];
    const images = entries.find((e) => itemsOf(e).some((it) => nodeAt(String(it.node))?.type === "image"));
    const imgItems = images ? itemsOf(images) : [];
    let at = -1;
    // The background first, then an overlay (a series in time shown only over another scan: the critic of 2026-11-28,
    // finding 4).
    for (const v of [...screen.views.map((w) => w.background), ...screen.views.map((w) => w.overlay)]) { const img = v ? imageOf.get(v) : undefined; const x = img ? imgItems.findIndex((it) => it.node === img) : -1; if (x >= 0) { at = x; break; } }
    if (at < 0 && typeof br.selectedItemNumber === "number") at = br.selectedItemNumber;
    const order = new Map(imgItems.map((it, x) => [String(it.index), x]));
    const memberFor = (its: { index?: string; node?: string }[]) => {
      const want = String(imgItems[at]?.index);
      const same = its.find((it) => String(it.index) === want);
      if (same) return same.node;
      const earlier = its.filter((it) => (order.get(String(it.index)) ?? Infinity) <= at).sort((a, b) => (order.get(String(b.index)) ?? 0) - (order.get(String(a.index)) ?? 0))[0];
      return (earlier ?? its[0])?.node;
    };
    // The frame as saved and a proxy still there: kept as it was (an untouched save writes what it read).
    const sameFrame = at === br.selectedItemNumber;
    if (at >= 0 && at < imgItems.length) br.selectedItemNumber = at;
    // Its speed, looping and real time as the player has them now (version 1's playbackRateFps, playbackLooped,
    // playbackRealTime).
    const pl = screen.players?.find((x) => imgItems.some((it) => x.scans.includes(String(byImage.get(String(it.node))?.scan))));
    if (pl) { br.playbackRateFps = pl.speed; br.playbackLooped = pl.looped === 1; br.playbackRealTime = pl.realTime === 1; }
    // A companion's proxy is always its member for the frame (the critic of 2026-11-28, piece 6b, finding 7: version 1 never
    // moved it, so the heart's file names another frame's coronaries, and the member for the frame was saved hidden).
    br.sequences = entries.map((e) => { const keep = sameFrame && e === images && e.proxy && nodeAt(e.proxy); const p = keep ? e.proxy : at >= 0 ? memberFor(itemsOf(e)) : e.proxy; return p ? { ...e, proxy: p } : e; });
    if (!entries.length) for (const [k, n] of Object.entries(nodes)) if (n === br) delete nodes[k];
    // VERSION 1'S SHAPE FOR THE MEMBERS: the member for the frame as it is shown, every other member hidden (version 1's
    // scene: "a frame's own member is marked hidden whenever another frame is shown"), so the next opening, the member for
    // the frame first, gives the others its look (the critics of piece 6, round 2, findings 1 and 2).
    for (const e of br.sequences as { sequence?: string; proxy?: string }[]) {
      for (const it of itemsOf(e)) {
        const m = holds[String(it.node)];
        if (!m || m.type !== "segmentation" || it.node === e.proxy || (m.visible === false && m.visible3D === false)) continue;
        if (holds === parts.holds) holds = { ...parts.holds };
        holds[String(it.node)] = { ...m, visible: false, visible3D: false };
      }
    }
  }
  // Steve's protocol made again from what is saved (finding 5: it went stale when the views changed); a protocol of the
  // scene's own (id "scene") only: one from a list of protocols, when they come, is the person's choice and stays.
  const keep = parts.shown.protocol && parts.shown.protocol.protocol.id !== "scene";
  const protocol = keep ? parts.shown.protocol : protocolFromNodes({ ...holds, ...nodes });
  return { parts: { ...parts, holds, shown: { protocol, nodes } }, missed };
}

/** WHAT A STEP HANDS FROM MEMBER TO MEMBER (series-maker.ts #apply), apart from the rest of a segmentation node. */
const LOOK_FIELDS = ["visible", "visible3D", "opacity", "zOrder", "mergedGroups"];
const SEGMENT_LOOK = ["color", "visible", "opacity"];
export function splitLook(n: SceneNode): { look: Record<string, unknown>; rest: Record<string, unknown> } {
  const look: Record<string, unknown> = {}, rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(n)) (LOOK_FIELDS.includes(k) ? look : rest)[k] = v;
  if (Array.isArray(n.segments)) {
    const segs = n.segments as Record<string, unknown>[];
    look.segments = segs.map((g) => Object.fromEntries([["labelValue", g.labelValue], ["name", g.name], ...SEGMENT_LOOK.filter((k) => k in g).map((k) => [k, g[k]])]))
      .sort((a, b) => Number(a.labelValue) - Number(b.labelValue));
    rest.segments = segs.map((g) => Object.fromEntries(Object.entries(g).filter(([k]) => !SEGMENT_LOOK.includes(k))))
      .sort((a, b) => Number(a.labelValue) - Number(b.labelValue));
  }
  return { look, rest };
}

/** A copy with every object's fields in name order, so two equal nodes stringify the same. */
function sorted(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(sorted);
  if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted((x as Record<string, unknown>)[k])]));
  return x;
}

/** The plane of a place's nine fields, if whole. */
function planeOfPlace(p: Partial<ViewPlaceData>): Plane | undefined {
  const f = [p.rightR, p.rightA, p.rightS, p.upR, p.upA, p.upS, p.normalR, p.normalA, p.normalS];
  if (!f.every((x) => typeof x === "number")) return undefined;
  const v = f as number[];
  return { right: [v[0], v[1], v[2]], up: [v[3], v[4], v[5]], normal: [v[6], v[7], v[8]] };
}

/** The same plane, to a millionth (a saved plane read back is made exact to the core's 1e-6). */
function samePlaneLoose(a: Plane, b: Plane): boolean {
  const d = (x: readonly number[], y: readonly number[]) => Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]);
  return d(a.right, b.right) + d(a.up, b.up) + d(a.normal, b.normal) < 1e-6;
}

/** WHAT IS COMPARED: how a scene is shown, as a save would write it, its name, version and time left out (the name is held
 *  in the envelope only, and a rename is saved at once). A slice view's shape is left out too (critic 2026-11-19, piece 4b,
 *  finding 2: a save writes the field of view at the view's width-to-height ratio, so a window resized, or the module
 *  column dragged, read as a change the person did not make): each view compared as if square. */
export function signatureOf(parts: SceneParts, screen: OnScreen, scans: LookScan[], segmentations: [string, SceneNode][] = []): string {
  const square = { ...screen, views: screen.views.map((v) => ({ ...v, aspect: 1 })) };
  const p = partsWithLook(parts, square, scans).parts;
  // Each image's In 3D too (step 6 piece 5a), which lives with what the scene holds.
  const look3D = Object.entries(p.holds).filter(([, n]) => n.type === "image" && (typeof n.look3D === "string" || n.leaveOut)).map(([k, n]) => `${k}:${n.look3D}:${JSON.stringify(n.leaveOut ?? null)}`).sort();
  // PLAYING IS LOOKING (Ron, 2026-11-28: "just looking"): which frame of a series in time is shown, and the player's speed,
  // looping and real time, are left out of what is compared; a save still writes them (the browser's selectedItemNumber,
  // playbackRateFps, playbackLooped, playbackRealTime, each sequence's proxy). A frame a view names counts as its
  // sequence. A SEGMENTATION IN TIME is compared in two parts (the critic of 2026-11-28, findings 1-3, 5): its LOOK (what
  // the Sequences module hands from member to member at a step: the switches, opacity, drawing order, folded groups, and
  // each structure's color, visibility and opacity; series-maker.ts #apply) once, from the member for the frame; everything
  // else (names, which members there are) for every member, so a step changes nothing compared, and a rename or a member
  // taken out stays a change after it. A sequence no browser lists is compared whole.
  const seqOf = new Map<string, string>();
  for (const [k, q] of Object.entries(p.holds)) if (q.type === "sequence" && Array.isArray(q.items)) for (const it of q.items as { node?: string }[]) if (it.node) seqOf.set(String(it.node), k);
  const proxies = new Set<string>();
  const asSequence = (x: unknown): unknown => typeof x === "string" && seqOf.has(x) ? `sequence ${seqOf.get(x)}` : Array.isArray(x) ? x.map(asSequence) : x;
  // LOOKING IS NOT A CHANGE (Ron, 2026-11-22: "Looking is not a change"): where a slice view stands and how far it is
  // zoomed or moved (its plane's place, its slice, its field of view) and where a 3D view's camera is are left out of what
  // is compared; a save still writes them. Which plane a view shows (its orientation) still counts.
  const nodes: Record<string, SceneNode> = {};
  for (const [k, n] of Object.entries(p.shown.nodes)) {
    if (n.type === "view" && n.kind !== "3d") { const { sliceToRAS: _a, offset: _b, fieldOfView: _c, ...rest } = n; nodes[k] = rest as SceneNode; }
    else if (n.type === "camera") { const { position: _a, focalPoint: _b, viewUp: _c, ...rest } = n; nodes[k] = rest as SceneNode; }
    else if (n.type === "sequenceBrowser") {
      const { selectedItemNumber: _a, playbackRateFps: _b, playbackLooped: _c, playbackRealTime: _d, sequences, ...rest } = n;
      const entries = Array.isArray(sequences) ? sequences as { proxy?: string }[] : [];
      for (const e of entries) if (e.proxy) proxies.add(e.proxy);
      nodes[k] = { ...rest, sequences: entries.map(({ proxy: _p, ...e }) => e) } as SceneNode;
    } else if (n.refs && typeof n.refs === "object") {
      nodes[k] = { ...n, refs: Object.fromEntries(Object.entries(n.refs as Record<string, unknown>).map(([r, v]) => [r, asSequence(v)])) } as SceneNode;
    } else nodes[k] = n;
  }
  const listed = new Set([...proxies].map((x) => seqOf.get(x)));
  const segs = segmentations.flatMap(([k, n]): [string, unknown][] => {
    if (!seqOf.has(k) || !listed.has(seqOf.get(k))) return [[k, n]];
    const { look, rest } = splitLook(n);
    // Compared as the file's node would be read: its fields in any order (members written at different times list them
    // differently), and 3D following 2D where 3D is not said (version 1's rule at an opening).
    const out: [string, unknown][] = [[k, sorted(rest)]];
    if (proxies.has(k)) out.push([`look of sequence ${seqOf.get(k)}`, sorted({ ...look, visible3D: look.visible3D ?? look.visible })]);
    return out;
  }).sort(([a], [b]) => a < b ? -1 : 1);
  return JSON.stringify({ ...p.shown, nodes }) + JSON.stringify(look3D) + JSON.stringify(segs);
}

/** What a scan's image says is left out of its projection (2026-12-16; core/kinds.ts leaveOut and the rest): its `leaveOut`
 *  object's four whole numbers, each 0 where absent or not a whole number from 0. */
export function leaveOutOf(n: SceneNode): { leaveOut: number; leaveOutChoice: number; leaveOutSet: number; leaveOutGrow: number } {
  const o = (n.leaveOut && typeof n.leaveOut === "object" ? n.leaveOut : {}) as Record<string, unknown>;
  const w = (v: unknown, max = 2 ** 30) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < max ? v : 0);
  return { leaveOut: w(o.on, 2), leaveOutChoice: w(o.choice), leaveOutSet: w(o.set), leaveOutGrow: w(o.grow) };
}
