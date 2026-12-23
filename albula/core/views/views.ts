// The views, in the core (Albula version 2, step 3a, 2026-11-13): today's default layout (Four-Up, views/layouts.ts),
// three slice views and the 3D view, looking as version 1's (render/moduleserver/live-views.ts, its cells: the colored
// edge, the label, the slice bar above each slice view). Runs in the page.
//
// Each slice view draws a scan it gets from the core (core/slice-view.ts): the views hold entries, never data. Which scan
// a view shows is chosen from outside (the Scenes list, the gear's Image, a load); with nothing chosen a view is empty.
// The 3D view is there and empty until Volumes (step 4) gives it the camera and the slice planes.
//
// A slice view's plain left-drag is offered to one module at a time (takeLeftDrag): the Window / Level module takes it
// (step 4, part 1, 2026-11-17). A right-click with no movement opens the core's view menu, the modules' lines (part 3).
// Pan and zoom, Slicer's mouse (part 4): a right-drag zooms, Ctrl or ⌘ with the wheel zooms about the pointer, a
// middle-drag or Shift with a left-drag pans; where each view looks is the core's (kinds.ts VIEW_PLACE), one line in the
// session's record per drag. The overlay (part 5; Ron, 2026-11-18: "overlay", Slicer's foreground layer): a second open
// scan drawn over the first, chosen in the gear with how much of the image underneath shows through. The crosshair
// (part 5c): the other views' crossing lines, dragged; Shift with a move. The layouts (part 5d): setLayout, the toolbar's
// menu (layout-menu.ts). Not here yet, and where it comes: the slice shown in 3D, step 4; the heart's and a line's planes,
// when their modules move (they offer them through the slice bar's planeGroups).

import type { Gpu } from "../../steve/render/device.ts";
import type { Core, Drag, Hold } from "../core.ts";
import { CAMERA, type CameraData, type DisplayData, SCAN, type ScanData, type SegmentationData, SERIES_PLAYER, VIEW_3D, type View3DData, VIEW_PLACE, type ViewPlaceData } from "../kinds.ts";
import { fitKeepingDirection, fittedCamera, LOOK_FROM, lookFromSide, type Plane3D, planeBoxes, type Side, ThreeDView } from "./three-d.ts";
import { TurnMeter } from "./turn-meter.ts";
import { iconHtml, type IconName } from "../frame/pictures.ts";
import { background3D, onBackground3D, setBackground3D } from "./three-d-background.ts";
import { BACKGROUNDS, type BackgroundName } from "../background.ts";
import { mountThreeDSettings, type ThreeDSettings } from "./three-d-settings.ts";
import type { SettingRow, ThreeDSettingsPlace } from "./three-d-settings-place.ts";
import { drawOrientationMarker, MARKER_AXES, MARKER_BOX, markerDirections } from "./orientation-marker.ts";
import { bottomLine, CORNER, cornerLines, cornerTop, fitText } from "./corner-names.ts";
import { clearWarnings, cutShortWarning, leftOutWarning, setWarning, thinWarning } from "../warnings.ts";
import { CameraInteractor } from "../../steve/render/vtk-interactor.ts";
import { VtkCamera } from "../../steve/render/vtk-camera.ts";
import { limits, panBy, type Place, wheelFactor, zoomAt, zoomDrag } from "./view-place.ts";
import { SliceView } from "../slice-view.ts";
import type { Keys } from "../keys.ts";
import { facing, type Plane, planeFields, planeName, planeOf, preset, type PresetName, rightHanded, rotatePlane, rotatePoint, rotateToVolumeAxes, samePlane } from "../plane.ts";
import { cellsFor, cellsKept, DEFAULT_LAYOUT, layout, type LayoutCell, LAYOUTS, splitBoundary } from "./layouts.ts";
import { MAX_FRAMES_KEPT, type SolidInput, SolidLook } from "../solid/solid-look.ts";
import { solidScratchBytes } from "../solid/solid-scratch.ts";
import { onSolidLabelsVersion } from "../solid/solid-label-versions.ts";
import { pickSolid } from "../solid/solid-pick.ts";
import { MaxLook } from "../volume/max-look.ts";
import { TransferLook } from "../volume/transfer-look.ts";
import { type PreviewCurve, setTransferPreviewer } from "../volume/transfer-preview.ts";
import { transferOf } from "../volume/transfer.ts";
import { onStartingTransfer } from "../volume/transfer-start.ts";
import { maximumRangeOf, onMaximumRange } from "../volume/max-range.ts";
import { onMaximumMask } from "../volume/max-mask.ts";
import { onViewNotes, viewNotes } from "./view-notes.ts";
import { onShownUnit, shownUnitOf } from "../shown-unit.ts";
import type { ColorizeField } from "../solid/colorize-field.ts";
import type { Field } from "../../steve/render/fields.ts";
import { drawnIn, isScoutView, type Place as ScanPlace, rowsOf, type RowView } from "./rows.ts";
import { afterFirst, BAR, barAt, barsIn, countedName, firstPass, overlapsOf, type Pass, secondsAfter, showsOverlap, sRange } from "./scout-bars.ts";
import { type HeadPart, newer, rowHeads, type RowShown, type StudyFacts } from "./row-heads.ts";
import { mountSliceController, type PlaneGroup, type SliceController } from "./slice-bar.ts";
import type { Probe, Vec3 } from "../probe.ts";
import type { ViewMenu } from "../view-menu.ts";
import { onRightClick, openViewMenu } from "../frame/view-menu-box.ts";
import { setWorkBannerHost, startWork, type Work, type WorkBannerOpts } from "../frame/working.ts";
import { chosenAt, drawnWith, frameChosen, memberForFrame, memberOf, seriesPlays } from "../series-info.ts";

/** A scan that can be shown: its entry in the core, the entry of its display settings, and its name for people. */

/** VERSION 1'S PICTURE QUALITIES (render/moduleserver/live-views.ts at the branch v1, :438: "1" Best, "0.7" Balanced, "0.5"
 *  Fastest): the fraction of the 3D view's pixels drawn along each side. */
const QUALITIES: readonly { scale: number; label: string; tip: string }[] = [
  { scale: 1, label: "Best", tip: "Every pixel drawn: the sharpest, the slowest" },
  { scale: 0.7, label: "Balanced", tip: "About half the pixels, smoothed to the view's size: about twice as fast, hardly different" },
  { scale: 0.5, label: "Fastest", tip: "A quarter of the pixels: about four times as fast, softer" },
];
export interface ViewImage { scan: string; display: string; name: string }

export interface ViewsOptions {
  /** The scans open now, for the gear's Image menu (in the order the Scenes list shows them). */
  images(): ViewImage[];
  /** THE SEGMENTATIONS OPEN NOW, BACK TO FRONT (step 6 piece 2): each by its two entries in the core (its labels; how it is
   *  shown). Every slice view draws every one shown in the slices, each through its own grid, over whatever scan it shows
   *  (version 1: render/livescene.ts at the branch v1, pushOverlays). None while no module gives them. */
  segmentations?(): { segmentation: string; display: string }[];
  /** THE SERIES A SCAN IS A VOLUME OF (its Series Instance UID; none for a scan not from a series): a scout view's bars are
   *  the passes of the series its row shows (scout-bars.ts; Two Studies, 2026-12-11). */
  seriesOf?(scan: string): string | undefined;
  /** WHERE A SCAN LIES: its frame of reference, its study, its series, as far as known. In a layout of two or more rows, a
   *  segmentation is drawn in the rows that show a scan where its own scan lies (rows.ts). */
  placeOf?(scan: string): ScanPlace | undefined;
  /** WHAT THE DATABASE SAYS OF A SCAN'S STUDY (its date, time, description, patient; row-heads.ts): the header over each row
   *  of Two Studies. None for a scan from a file, and until the database has answered (then placesChanged). */
  studyOf?(scan: string): StudyFacts | undefined;
  /** EVERY VOLUME OF A SERIES OPEN NOW, in the series' order (its passes), each with its label (its scan time): the bars on
   *  a scout view (core/views/scout-bars.ts; Two Studies, 2026-12-11). */
  passes?(series: string): { scan: string; display: string; name: string; label: string; timeSec?: number; parts?: { scan?: string; label: string; timeSec?: number }[] }[];
  /** THE FIRST ACQUISITION OF A SERIES, as first seen open (its clock time and label): what relative times count from,
   *  kept when that acquisition is closed. */
  firstOf?(series: string): { timeSec: number; label: string } | undefined;
  /** THE STACK A PASS IS PART OF (Two Studies piece 4; STACK-PLAN.md): in a layout of two or more rows, where a pass would
   *  go, its stack goes. */
  stackOf?(scan: string): ViewImage | undefined;
  /** WHERE A STACK'S PASSES OVERLAP (Ron, 2026-12-11: "one switch per row"): which it shows there and the others, by
   *  label; and the switch, which makes the stack again with the other shown, in every view showing it. */
  overlapOf?(scan: string): { shown: string[]; other: string[]; overlap: "lower" | "upper" } | undefined;
  flipOverlap?(scan: string): void;
  /** A SEGMENTATION ON A PASS OF A STACK, drawn in 3D on the stack's grid (core/solid/solid-look.ts SolidInput onto). */
  ontoOf?(segmentation: string): SolidInput["onto"];
  /** Planes the modules offer on every slice view's orientation menu. */
  planeGroups?(): PlaneGroup[];
  /** Told when what a view shows changes (the Scenes list redraws). */
  onChange?(): void;
  /** Told when something could not be shown, in words for the person. */
  onProblem?(text: string): void;
  /** The core's data probe (core/probe.ts): told where the pointer is over a slice view and what the view draws there. */
  probe?: Probe;
  /** The core's right-click menu (core/view-menu.ts): asked at a right-click with no movement in a slice view. */
  menu?: ViewMenu;
  /** The layout to start in (a Slicer layout id, layouts.ts); none or unknown: Four-Up. */
  layout?: number;
  /** WHERE THE BOUNDARY BETWEEN THE VIEWS WAS DRAGGED, per layout (a Slicer layout id), as a fraction of the view area
   *  (layouts.ts splitBoundary, cellsFor); a layout not listed has its own. */
  splits?: Record<number, number>;
  /** Told when a drag of that boundary ends, or a double-click gives the layout its own back (`at` none), to keep it. */
  onSplit?(layout: number, at: number | undefined): void;
  /** The module column, where a slice view's gear opens its panel (Ron, 2026-11-18: the mockup, "yes"). */
  gearHost?: HTMLElement;
  /** The modules' lines in a 3D view's settings (core/views/three-d-settings-place.ts), shown after the views' own. */
  settings3D?: ThreeDSettingsPlace;
  /** The core's reminders of the mouse and keys (core/keys.ts): the views add theirs for "slice views" and "3D views". */
  keys?: Keys;
}

/** Slicer's Interaction on the slice intersections: handles on the crossing lines; which ones. */
export interface Intersections { interactive: boolean; translate: boolean; rotate: boolean }

/** A drag a module began on a slice view (`takeLeftDrag`): told each move, with how far the pointer has gone since the
 *  last move in the view's own pixels (y up, as Slicer's display coordinates) and the view's size; its end at release;
 *  its cancel at Escape. */
export interface ViewDrag { move(dx: number, dy: number, size: { w: number; h: number }): void; end(): void; cancel(): void }

/** Where a drag was pressed, for a taker that draws on the view (Window / Level's "Select region"): the press in the
 *  view's own pixels from its top left, the view's element to draw over, its size, and the slice view (where a pixel
 *  falls in the volume: `viewToTex`). */
export interface DragPress {
  at: { x: number; y: number };
  el: HTMLElement;
  size: { w: number; h: number };
  /** Where a pixel of the view (0 to 1 from its top left) falls in the dragged image's scan (normalized texture
   *  coordinates): the overlay's when the overlay is the image dragged (step 4 part 5). */
  toTex(u: number, v: number): [number, number, number];
}

/** Who takes a slice view's plain left-drag, and what it does at the press: a drag, or nothing (nothing shown, say). */
export interface LeftDragTaker {
  owner: string;
  /** A mode that takes every press while it lasts (Select region, a placing mode): its press comes before a crossing line's
   *  (version 1 gave placing the press first; critic 2026-11-18, qa/2026-11-18-step-4-part-5c.md finding 2). */
  mode?: boolean;
  begin(view: { name: string; image: ViewImage; press?: DragPress }): ViewDrag | undefined;
}

export interface Views {
  /** A SLICE VIEW'S PLAIN LEFT-DRAG, OFFERED TO ONE MODULE (step 4; Ron, 2026-11-17, 13:17, "A": a plain left-drag in a
   *  slice view changes window and level, always; the Window / Level module takes it). Takers stack: the last to take it
   *  has it, and the function given back lets go, handing it to the one before (Select region takes it for one rectangle;
   *  a placing mode, markups later, for its time). The same taker twice is refused. */
  takeLeftDrag(taker: LeftDragTaker): () => void;
  /** The views of the layout, in its order. */
  /** The layout's views; `group`: Slicer's view group, given when not 0 (Three over Three's lower row is 1). */
  cells(): { name: string; kind: "slice" | "3d"; group?: number }[];
  /** The views the layout keeps, shown or hidden: its own and its pair's (layouts.ts cellsKept; Two Studies and its Simple
   *  one), as `cells`. */
  keptCells(): { name: string; kind: "slice" | "3d"; group?: number }[];
  /** The layout shown (a Slicer layout id, layouts.ts). */
  layout(): number;
  /** Slicer's Interaction on the slice intersections (step 4 part 6): whether the crossing lines have handles, and which. */
  intersections(): Intersections;
  /** Turns the handles on or off, or some of them; the views drawn again. */
  setIntersections(x: Partial<Intersections>): void;
  /** Shows another layout: its views made the first time, the others hidden with what they show (the toolbar's layout
   *  menu, step 4 part 5). */
  setLayout(id: number): void;
  /** LINK VIEWS (Ron, 2026-12-12; mockups/comparing-two-studies-2026-12-12.html): on, the two rows' slices, zoom, pan and 3D
   *  views move together, keeping the shift between the rows' crossing points at the click. Returns why not, or nothing. */
  linkViews(on: boolean): string | undefined;
  /** The shift kept while linked (mm, from the upper row's crossing point to the lower's), or nothing. */
  viewsLinked(): { shift: [number, number, number] } | undefined;
  /** How many rows (view groups) the layout has. */
  rowCount(): number;
  /** Told when Link views goes on or off (also by itself, at a change of layout). */
  onLinkChange(fn: () => void): () => void;
  /** TOLD WHEN THE LAYOUT CHANGES, from the menu, a scene's opening or a key (CORE-DESIGN-PLAN.md, seventh draft, piece
   *  A4; the slim-core review, finding 9: the link switches looked again only after a click anywhere, so a scene opened in
   *  two rows showed them at the next click). Returns a function that stops telling. */
  onLayoutChange(fn: () => void): () => void;
  /** Shows a scan in one slice view, keeping the view's slice position and where it looks (the gear's Image, R/Y/G). False
   *  when the core did not give it (the scan was closed meanwhile). */
  show(cell: string, image: ViewImage): Promise<boolean>;
  /** Shows a scan in every slice view (what a load does), each view starting where Slicer puts a new volume. */
  showEverywhere(image: ViewImage): Promise<boolean>;
  /** The scan a view shows, or null. */
  shown(cell: string): string | null;
  /** The scan drawn over it (the overlay), or null. */
  overlay(cell: string): string | null;
  /** Every view showing this scan lets go of it and is empty (the scan is being closed). */
  forget(scan: string): void;
  /** SCANS MADE READY ON THE GRAPHICS CARD WITHOUT BEING SHOWN (step 7 piece 7; STEP-7.md, R1-9): each scan's texture made,
   *  one after another in the order given, so a view shown it later draws at once (version 1 prepared the frames of a series
   *  that plays before the first Play, load-panel.ts:1249-1269 at the branch v1). The texture stays with the scan's entry,
   *  as a shown one does, and goes when the scan is closed. `progress` is told before each scan (its place and the count);
   *  what was made ready is given back. A scan closed meanwhile is passed over. */
  prepare(scans: readonly string[], progress?: (i: number, n: number) => void): Promise<number>;
  /** The 3D views' own textures on the card (bytes, from their sizes): the solid look's (every frame kept ready counted)
   *  and the projections' own (a scan past 65,504, core/volume/max-look.ts; since 2026-12-16), which the core's ledger does
   *  not list (they are the views', not entries). For the checks and the memory record (piece 7). */
  solidBytes(): number;
  /** One slice view lets go of what it shows and is empty. */
  clear(cell: string): void;
  /** Takes the window and level from the core again and draws. */
  refresh(): void;
  /** A scan's name changed (renamed in Scenes): the names in the slice views' corners are written again. */
  namesChanged(): void;
  /** The segmentations open changed (one opened, closed, or put in another order): every slice view takes the list again
   *  and draws (step 6 piece 2). */
  segmentationsChanged(): void;
  /** Where a scan lies (ViewsOptions.placeOf) became known: each row takes its segmentations again. */
  placesChanged(): void;
  /** A VIEW'S NAME AS THE SCREEN SHOWS ITS ROW (Two Studies, newest on top; row-heads.ts): with the rows drawn the other way
   *  round, a view of the lower group is on top, and is named as its partner there ("Red+" drawn on top is saved as "Red"),
   *  so a saved scene keeps the order seen. Otherwise the name itself. */
  shownRowName(cell: string): string;
  /** The rows drawn in the layout's own order again, and no order waiting to be decided (a scene opened keeps its own). */
  putRowsInOrder(): void;
  /** Every slice view lets go of one segmentation at once (it is being closed: whoever shows it lets go first). */
  forgetSegmentation(segmentation: string): void;
  /** One slice view, for checks of what it draws. */
  sliceView(cell: string): SliceView | undefined;
  /** Where a slice view looks, as the core keeps it (step 4 part 4). */
  place(cell: string): ViewPlaceData | undefined;
  /** Where a 3D view's camera is, as the core keeps it ("3D", "3D-2"; step 4 part 5e). */
  camera(cell: string): CameraData | undefined;
  /** How a 3D view shows what it shows, as the core keeps it (its look, its background; step 6 piece 3b-2a); by the
   *  layout's key ("1", "2") or the cell's name. */
  settings3D(cell: string): View3DData | undefined;
  /** Puts a 3D view's settings back (a saved scene opened), one line in the record by `by`. False when there is no such
   *  view or a value is refused. */
  restoreSettings3D(cell: string, settings: Partial<View3DData>, by: string): boolean;
  /** FOR MEASURING (2026-11-22, the scores' cost; the page's ?check only): the first 3D view drawn `n` times as it stands,
   *  each frame waited for on the graphics card; the median and the slowest in ms, and the picture's size. */
  time3D(n: number): Promise<{ median: number; max: number; w: number; h: number } | undefined>;
  /** PUTTING BACK HOW A SCENE WAS SHOWN (step 5 piece 3b, a saved scene opened; version 1's restore,
   *  `render/demos/scene-restore.ts` at v1): a slice view's overlay chosen (none: null); its place in the core (plane,
   *  slice position, center, field of view, overlay strength, shown in 3D), one line in the session's record named `by`;
   *  a 3D view's camera ("1", "2": the layout's 3D views). False for a view this layout does not have, or a change the
   *  core refused (its reason said through onProblem). */
  showOver(cell: string, image: ViewImage | null): Promise<boolean>;
  restorePlace(cell: string, place: Partial<ViewPlaceData>, by: string, name?: string, saved?: { width: number; height: number }): boolean;
  restoreCamera(cell: string, camera: CameraData, by: string): boolean;
  /** EVERY VIEW SHOWN FRAMED ON A BOX in the patient (Merge's review, step 6 piece 6; version 1's __frameTo,
   *  render/moduleserver/live-views.ts at the branch v1, its frameCellTo and fitCameraTo): each slice view with a scan
   *  centered on the box and zoomed to it (both of its extents in the view's plane, version 1's fitFovToVolume, here for any
   *  plane), its slice through `through` or the box's middle, onto one of the scan's slices; each 3D view's camera fitted to
   *  the box, its direction kept. One line in the session's record each, named `by`. */
  frameTo(lo: [number, number, number], hi: [number, number, number], through: [number, number, number] | undefined, by: string): void;
  /** WHAT A SAVE NEEDS OF A SLICE VIEW BESIDE ITS PLACE (step 5 piece 4): its shape (width over height, when on screen) and
   *  a saved plane's name while its plane is that one. */
  shape(cell: string): { aspect?: number; planeName?: string; frame?: { centerR: number; centerA: number; centerS: number; fieldOfView: number } };
  /** The 3D views of every layout made so far ("1", "2"), for their cameras. */
  threeDViews(): string[];
  /** THE PICTURE A SAVED SCENE KEEPS (step 5 piece 4c; version 1's __scenePicture, render/moduleserver/live-views.ts at v1):
   *  the 3D view as it is now, or with `slices`, or when no 3D view is shown with something in it, the whole layout. Small
   *  (480 pixels on its long side, JPEG): a row's picture, not a figure. None when nothing is shown. */
  picture(o?: { slices?: boolean }): Promise<Blob | null>;
  /** Everything let go and taken off the page. */
  close(): void;
}

/** The timing marks of a step and of the 3D look's updates (step 7 piece 7), taken only for the checks (?check): the page
 *  keeps every mark until it is cleared, and these come at every frame of a play (the critic of piece 7, finding 9). */
const MEASURE = typeof location !== "undefined" && new URLSearchParams(location.search).has("check");

const ORIENT: Record<NonNullable<LayoutCell["orientation"]>, PresetName> = { Axial: "axial", Sagittal: "sagittal", Coronal: "coronal" };

/** WHERE A PLANE CHOSEN IN A VIEW PASSES (near Slicer's SetOrientation, vtkMRMLSliceNode.cxx:269-291, where the three
 *  directions change and the SliceToRAS origin stays; here the point the view looked at, pan included: SliceView.lookPoint):
 *  the slice position along `to`'s normal through it, from the core's place of an empty view (its center on its slice);
 *  none when the place has no slice. */
function throughPlaceOf(pl: ViewPlaceData | undefined, to: Plane): number | undefined {
  const from = planeOf(pl as unknown as Record<string, unknown>);
  if (!pl || pl.sliceMm === undefined || !from) return undefined;
  const c = [pl.centerR, pl.centerA, pl.centerS], n = from.normal;
  const k = pl.sliceMm - (c[0] * n[0] + c[1] * n[1] + c[2] * n[2]);
  const p = [c[0] + n[0] * k, c[1] + n[1] * k, c[2] + n[2] * k];
  return p[0] * to.normal[0] + p[1] * to.normal[1] + p[2] * to.normal[2];
}

interface SliceCell {
  name: string;
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: GPUCanvasContext;
  /** The plane a view of this cell starts in when the core holds none: the layout's, then the one last chosen. */
  start: Plane;
  /** A SAVED PLANE'S NAME (step 5 piece 3b; Ron, 2026-11-18: "Saved plane, with its name"): the bar shows it while the
   *  view's plane is the one named ("four-chamber", "short-axis"); once the plane is turned or another chosen, the plane is
   *  named as Slicer names it (Reformat, or a starting plane). Not in the core, whose appearance values are numbers. */
  named?: { name: string; plane: Plane };
  view?: SliceView;
  image?: ViewImage;
  bar?: SliceController;
  /** The bar's listeners: called when the view's plane or scan changes. */
  listeners: Set<() => void>;
  /** Counts the requests to show something here; only the latest one shows, when two overlap. */
  asked: number;
  /** The scan a show under way is opening (its texture not on the card yet), so closing that scan stops it. */
  pending?: string;
  /** The view's hold on its place in the core (kinds.ts VIEW_PLACE): where it looks, kept whatever scan it shows. */
  place: Hold;
  /** The scan drawn over the one underneath (the gear's Overlay), if any. */
  overlay?: ViewImage;
  /** The overlay chosen and on its way to the card, not drawn yet (`image` none: None was chosen). */
  overlayPending?: { image?: ViewImage };
  /** Counts the overlay requests; only the latest one speaks (critic 2026-11-18, part 5c, finding 4). */
  overlayAsk: number;
  /** Slicer's view group: crossing lines and the Shift jump stay within it (Three over Three's lower row is group 1). */
  group: number;
  /** Over the image: the other slices' crossing lines (step 4 part 5c). */
  lines: HTMLCanvasElement;
  /** A SCOUT VIEW'S BARS (Two Studies; scout-bars.ts): hidden with its Bars button; as last drawn, for a click. */
  barsHidden?: boolean;
  bars?: import("./scout-bars.ts").Bar[];
}

/** Lays the views out in `main` (the frame's view area) and keeps them fitted to it. `onResize` is the frame's
 *  onMainResize. */
export function mountViews(
  main: HTMLElement,
  onResize: (fn: (r: DOMRect) => void) => () => void,
  core: Core,
  gpu: Gpu,
  opts: ViewsOptions,
): Views {
  const format = navigator.gpu.getPreferredCanvasFormat();
  const srgb = `${format}-srgb` as GPUTextureFormat;
  let layoutId = LAYOUTS[opts.layout ?? -1] ? opts.layout! : DEFAULT_LAYOUT;
  const slices = new Map<string, SliceCell>();
  /** A SCAN'S OR A SEGMENTATION'S DATA, read through a hold of a moment: `core.peek` gives only copy kinds, and these two
   *  are pointer kinds (core.ts peek; found 2026-12-11 by the stack's test: the scout's bars, a scout's one-slice check and
   *  each row's segmentations read nothing through peek). */
  const held = <D>(id: string): Readonly<D> | undefined => {
    const h = core.use<D>(id, "the views (a look)");
    if (!h) return undefined;
    try { return h.data; } finally { core.release(h.hold); }
  };
  /** A segmentation some of whose overlapping structures the card could not take, said once (critic 2026-11-21, piece 2,
   *  finding 1). */
  // WHAT THE PICTURE DOES NOT SHOW is the warnings icon's (core/warnings.ts; Ron, 2026-11-25: "a single icon in the top
  // bar? Consolidated"): the segmentations some of whose structures no slice view could take, from every slice view,
  // set again after each takes its list, taken away when none is left. `v` is kept for the callers' shape.
  const sayCutShort = (_v?: SliceView) => {
    const ids = new Set([...slices.values()].flatMap((c) => c.view?.cutShort() ?? []));
    setWarning("slices:cut", cutShortWarning([...ids].map((id) => core.nameOf(id) ?? "a segmentation")));
  };
  // A SEGMENTATION'S LOOK CHANGED (its colors, a structure shown or hidden, its opacity; step 6 piece 2): every view drawing
  // it takes it again and draws.
  const stopSegmentationLooks = core.watchAppearance((id) => {
    for (const c of slices.values()) if (c.view?.segmentations().some((x) => x.display === id)) { c.view.refreshSegmentations(); draw(c); }
    // The solid look follows a segmentation's look, and a scan's In 3D (its display's look3D).
    // A frame of a series is drawn with the series' display (core/series-info.ts drawnWith; step 7 piece 1).
    if ((opts.segmentations?.() ?? []).some((x) => x.display === id) || core.listOf(SCAN.name).some((e) => drawnWith(core, e.id) === id)) refreshSolid();
  });
  // A SERIES' FRAME CHANGED (step 7 piece 2; STEP-7.md, "A step writes the frame"): every slice view showing a frame of that
  // series, underneath or over, takes the frame shown in place (SliceView.swapScan: its renderer, plane and place kept; a
  // drag in it goes on), with the series' display. Not the views' change, which rebuilds the Scenes list: the lists follow
  // the player themselves, in place. A step asked while one is on its way overtakes it (the view's own counter).
  const stopFrames = core.watchAppearance((id) => {
    if (!core.listOf(SERIES_PLAYER.name).some((e) => e.id === id)) return;
    // A step's cost in each view, from the player's write to the frame in the view (step 7 piece 7; read by the checks).
    const t0 = performance.now();
    for (const c of slices.values()) {
      // The view's own scan (what it draws), not the cell's name for it: a step back to it overtakes one still on its way.
      const bg = c.view?.scan();
      const to = bg ? frameChosen(core, bg) : undefined;
      const toNow = c.view && bg && c.image ? frameChosen(core, c.image.scan) : undefined;
      if (c.view && bg && to && (to !== bg || toNow !== c.image?.scan)) {
        const display = drawnWith(core, to) ?? c.image!.display;
        const view = c.view;
        // THE VIEWS NAME WHAT THE VIEW DRAWS (2026-11-18): the cell names the frame once the view has it (finding 5).
        void view.swapScan(to, display).then((ok) => {
          if (!ok || c.view !== view || view.scan() !== to) return;
          c.image = { scan: to, display, name: core.nameOf(to) ?? c.image?.name ?? "" };
          draw(c);
          for (const l of c.listeners) l();
          if (MEASURE) performance.measure?.("albula: a step in a view", { start: t0, end: performance.now(), detail: { cell: c.name } });
        });
      }
      // An overlay of the series: the frame shown, even while the one before is on its way (a later request overtakes it);
      // a step does not end a window and level drag in the view (findings 3).
      const fg = c.overlayPending?.image?.scan ?? c.overlay?.scan;
      const fgTo = fg ? frameChosen(core, fg) : undefined;
      if (fg && fgTo && fgTo !== fg) {
        const was = c.overlayPending?.image ?? c.overlay!;
        void overlayIn(c, { scan: fgTo, display: drawnWith(core, fgTo) ?? was.display, name: core.nameOf(fgTo) ?? was.name }, true).then(() => draw(c));
      }
    }
  });

  // THE SOLID LOOK IN THE 3D VIEWS (step 6 piece 3a; version 1's, core/solid/solid-look.ts): read again from the core when
  // what it draws may have changed, at most once per turn of the page's work; every 3D view given its fields.
  const solid = new SolidLook(core, gpu.device);
  solid.onMissing = (m) => { setWarning("3d:left", leftOutWarning(m.left)); setWarning("3d:thin", thinWarning(m.thin)); };
  solid.onChanged = () => draw3D();
  // THE ROOM FOR ITS FRAMES KEPT READY (TRACKING-LIST 37 and 117; 2026-12-22): WebKit ends a page above 16 GB, its share of
  // the graphics card counted, so the looks take what is left of PAGE_ROOM beside what the core holds.
  const PAGE_ROOM = 13e9;
  solid.room = () => PAGE_ROOM - maxLook.bytes() - transferLook.bytes() - solidScratchBytes(gpu.device) - core.ledger().reduce((n, e) => n + e.bytes.page + e.bytes.card, 0);
  // A SCAN DRAWN AS THE BRIGHTEST VALUE ALONG EACH LINE OF SIGHT (its In 3D, look3D 4; core/volume/max-look.ts, 2026-12-15):
  // its field beside the solid look's, made in the same update; the scans asked are those open (opts.images, each by the
  // display it is drawn with).
  const maxLook = new MaxLook(core, gpu.device);
  maxLook.onScaled = (scan, top) => console.info(`Albula: 3D: ${core.nameOf(scan) ?? "a scan"}'s values reach past what the graphics card holds (65,504); for its projection they are put on the card divided by its top, ${top}.`);
  const maxList = () => opts.images().map((i) => ({ scan: i.scan, display: i.display }));
  // A SCAN DRAWN SEE-THROUGH THROUGH ITS TRANSFER FUNCTION (its In 3D Volume, look3D 2; core/volume/transfer-look.ts,
  // 2026-12-16, version 1's volume rendering): its field beside the others, made in the same update, from the same scans.
  const transferLook = new TransferLook(core, gpu.device);
  // PICTURES OF A SCAN THROUGH OTHER CURVES (core/volume/transfer-preview.ts; version 1's Review presets…): in one frame,
  // the first 3D view shown drawn through each curve and copied at once (a WebGPU canvas is read only in the task that drew
  // it, as picture() below), a square from its middle; then the scan's own curve again and the views drawn as before.
  // Nothing written. None for a scan not drawn see-through, or with no 3D view shown.
  setTransferPreviewer(core, async (scan: string, curves: readonly PreviewCurve[], size: number) => {
    // OFF SCREEN (WebKit copies a WebGPU canvas once a frame: thirteen draws on the 3D view's own canvas gave two pictures):
    // each curve drawn at the 3D view's camera into a square picture of its own on the card, all in one go, then read back.
    // Nothing flashes on screen; the scan's own curve is sent back before any wait.
    const none = () => curves.map(() => null);
    const t = [...threeD.values()].find((x) => x.el.style.display !== "none" && x.canvas.width > 0 && x.canvas.height > 0);
    const img = opts.images().find((i) => i.scan === scan);
    const display = img?.display ? core.peek<DisplayData>(img.display) : undefined;
    if (closed || !t || !display || !transferLook.fields().some((f) => transferLook.scanOf(f) === scan)) return none();
    // The scan's values (its span, for a curve over its own values) through a hold of the pictures' own, let go below.
    const held = core.use<ScanData>(scan, "the 3D views' pictures of a scan through other curves");
    if (!held) return none();
    const px = Math.max(64, Math.min(512, Math.round(size * 2 / 64) * 64)); // a multiple of 64: rows of whole 256 bytes
    const planes = planes3D(), cam = cameraNow(t), dev = gpu.device;
    const made: ({ tex: GPUTexture; buf: GPUBuffer } | null)[] = [];
    try {
      for (const c of curves) {
        const tr = transferOf(core, scan, held.data, { ...display, transferColors: [...c.colors], transferOpacities: [...c.opacities], transferLight: [...c.light] });
        if (!transferLook.showFor(scan, tr)) { made.push(null); continue; }
        const tex = dev.createTexture({ size: [px, px], format: srgb, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
        t.view.draw(tex.createView(), px, px, planesFor(t, planes), cam);
        const buf = dev.createBuffer({ size: px * px * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const enc = dev.createCommandEncoder();
        enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: px * 4 }, [px, px]);
        dev.queue.submit([enc.finish()]);
        made.push({ tex, buf });
      }
    } finally {
      transferLook.restore(scan, display);
      core.release(held.hold);
      draw3D();
    }
    const bgra = format.startsWith("bgra");
    return await Promise.all(made.map(async (m) => {
      if (!m) return null;
      try {
        await m.buf.mapAsync(GPUMapMode.READ);
        const src = new Uint8Array(m.buf.getMappedRange());
        const pix = new Uint8ClampedArray(px * px * 4);
        for (let i = 0; i < pix.length; i += 4) {
          pix[i] = src[i + (bgra ? 2 : 0)]; pix[i + 1] = src[i + 1]; pix[i + 2] = src[i + (bgra ? 0 : 2)]; pix[i + 3] = 255;
        }
        const pic = document.createElement("canvas");
        pic.width = pic.height = px;
        pic.getContext("2d")!.putImageData(new ImageData(pix, px, px), 0, 0);
        return pic;
      } catch { return null; } finally { m.buf.destroy(); m.tex.destroy(); }
    }));
  });
  // THE 3D PICTURE QUALITY, one for every 3D view (version 1's sl-3d-quality-2, its Balanced the default), kept in this
  // browser as version 1 kept it.
  const QUALITY_KEY = "albula.3d-quality";
  let quality3D = 0.7;
  try { const q = Number(localStorage.getItem(QUALITY_KEY)); if (QUALITIES.some((x) => x.scale === q)) quality3D = q; } catch { /* not remembered */ }
  const setQuality3D = (q: number) => {
    if (!QUALITIES.some((x) => x.scale === q) || q === quality3D) return;
    quality3D = q;
    try { localStorage.setItem(QUALITY_KEY, String(q)); } catch { /* not remembered */ }
    for (const t of threeD.values()) t.view.setScale(q);
    for (const f of settingsWatchers) f();
    draw3D();
  };
  /** Every field the 3D views draw: the solid look's, then the projections', then the volume renderings'. */
  const fields3D = (): Field[] => [...solid.fields(), ...maxLook.fields(), ...transferLook.fields()];
  // A PROJECTION DRAWN ON THE SCAN'S OWN RANGE WHERE ITS MODULE SAYS WHY NOT ON ITS UNITS' (core/volume/max-range.ts;
  // 2026-12-16): said in the warnings, the scan named, while it is drawn so.
  const fmt = (x: number) => Math.abs(x) >= 100 ? Math.round(x).toLocaleString("en-US") : String(Math.round(x * 100) / 100);
  const maxNotice = () => {
    const list = maxLook.fields().flatMap((f) => {
      const scan = maxLook.scanOf(f), r = scan ? maxLook.rangeOf(scan) : undefined, why = scan ? maximumRangeOf(core, scan)?.why : undefined;
      return scan && r && !r.given && why ? [`${core.nameOf(scan) ?? "A scan"}: drawn from ${fmt(r.range[0])} to ${fmt(r.range[1])} in its own values. ${why}`] : [];
    });
    setWarning("3d:projection-range", list.length ? {
      where: "3D view", what: "Drawn on the scan's own range (0 to the value 99.9 % of its voxels are at or below):", list,
      canDo: "Nothing to change here: what the scan's files do not record cannot be added; the projection is still drawn.",
    } : undefined);
  };
  // A range given, changed or taken away (the module that opened the scan): the 3D look taken again.
  const stopMaxRange = onMaximumRange(core, () => refreshSolid());
  // Parts left out of a projection given, changed or taken away (core/volume/max-mask.ts): the 3D look taken again.
  const stopMaxMask = onMaximumMask(core, () => refreshSolid());
  // The modules' lines on the 3D views (view-notes.ts), written again when they change.
  const drawNotes = () => {
    const text = viewNotes(core).join(" · ");
    for (const t of threeD.values()) if (t.note) { t.note.textContent = text; t.note.hidden = !text; }
  };
  const stopNotes = onViewNotes(core, drawNotes);
  // The module giving the volume renderings' starting curves came or went (core/volume/transfer-start.ts): taken again.
  const stopStartingTransfer = onStartingTransfer(core, () => refreshSolid());
  // A scan's values shown in a module's unit, given or taken away (core/shown-unit.ts): the slice views' bottom lines again.
  const stopShownUnit = onShownUnit(core, () => { for (const c of slices.values()) draw(c); });
  // ONE UPDATE AT A TIME (critic 2026-11-22, piece 3a, findings 2 and 3): asked again while one runs, it runs once more after
  // it, with the list as it is then; what an update took away is destroyed once every 3D view has the new fields.
  let solidPending = false, solidRunning = false, solidAgain = false;
  const refreshSolid = () => {
    if (closed) return;
    if (solidRunning) { solidAgain = true; return; }
    if (solidPending) return;
    solidPending = true;
    queueMicrotask(async () => {
      solidPending = false;
      solidRunning = true;
      try {
        do {
          solidAgain = false;
          const t0 = performance.now();
          await solid.update(solidList());
          if (closed) return;
          await maxLook.update(maxList()); // the projections (core/volume/max-look.ts)
          if (closed) return;
          await transferLook.update(maxList()); // the volume renderings (core/volume/transfer-look.ts), from the same scans
          if (closed) return;
          // A series' stand-in showing another frame (step 7 piece 5): a new bind group, or the view built again.
          const fs = fields3D(), how = solid.takeSwitch();
          for (const t of threeD.values()) {
            // Built anew with new fields: the frame shown is in it already (one build, not two).
            if (!t.view.setFields(fieldsFor(t, fs))) { if (how === "rebind") t.view.rebind(); else if (how === "rebuild") t.view.rebuild(); }
            clearFps(t); // what is drawn changed: the last fps no longer says it
          }
          solid.settle();
          maxLook.settle();
          transferLook.settle();
          maxNotice();
          draw3D();
          // Its cost, how the 3D views took it (a step: "rebind"; step 7 piece 7, read by the checks).
          if (MEASURE) performance.measure?.("albula: the 3D look updated", { start: t0, end: performance.now(), detail: { how: how ?? "none" } });
        } while (solidAgain && !closed);
      } finally {
        solidRunning = false;
        aheadSoon();
      }
    });
  };
  // EVERY OTHER FRAME'S 3D LOOK MADE AHEAD (step 7 piece 7; version 1's colorFrames, render/livescene.ts:3241-3285 at the
  // branch v1): 800 ms after the 3D look settles, each frame of a series that plays whose look is not made yet is made,
  // "Preparing the series in 3D" counted in phases on the 3D view (Ron, 2026-10-17: "tell the user that you are working"; the
  // banner shows only when it takes more than a moment, core/frame/working.ts). Without it each frame's merged labels and
  // smoothed copy were made the first time Play reached it, about 150 to 220 ms each on the heart.
  // A FRAME'S LIST is the list drawn now with each member of that series' companions taken at that frame, drawn with the
  // look of the member on screen (version 1: "the look on screen ... the shown frame's"); the hand-over gives the member
  // arriving at a step that same look and place, so the step finds its frame made (a member whose structures differ is
  // merged again then). Each series that plays its own frames, the others' as drawn now (version 1 colored each sequence).
  // Made in the 3D look's made-ahead mode: what is drawn, the pick, the probe and the warnings stay those of the frames on
  // screen (the critic of piece 7, findings 5 and 6). Between the 3D look's updates, one at a time: a step or any change
  // asked meanwhile ends the pass, which comes again once things settle.
  // NOT FOR A SERIES OF MORE FRAMES THAN THE 3D LOOK KEEPS (MAX_FRAMES_KEPT and the one shown): Play would let each go before
  // it comes round again, so made ahead they are only cost (finding 2).
  const AHEAD_SETTLE_MS = 800;
  let aheadTimer: ReturnType<typeof setTimeout> | undefined;
  const aheadSoon = () => { clearTimeout(aheadTimer); if (!closed) aheadTimer = setTimeout(() => void lookAhead(), AHEAD_SETTLE_MS); };
  const framesAhead = (now: readonly SolidInput[]): SolidInput[][] => {
    const seen = new Set([now.map((x) => x.segmentation).join(",")]);
    const out: SolidInput[][] = [];
    const series = new Map<string, NonNullable<ReturnType<typeof memberOf>>>();
    for (const x of now) { const m = memberOf(core, x.segmentation); if (m && !series.has(m.info) && seriesPlays(m.series)) series.set(m.info, m); }
    for (const m0 of series.values()) {
      const n = m0.series.frames.length, at = chosenAt({ info: m0.series, player: m0.player });
      if (n - 1 > MAX_FRAMES_KEPT) continue;
      for (let d = 1; d < n; d++) {
        const f = (at + d) % n;
        const list = now.map((x) => {
          const m = memberOf(core, x.segmentation);
          const seg = m && m.info === m0.info ? memberForFrame(m.series, m.k, f) : undefined;
          return seg ? { segmentation: seg, display: x.display } : x;
        });
        const key = list.map((x) => x.segmentation).join(",");
        if (!seen.has(key)) { seen.add(key); out.push(list); }
      }
    }
    return out;
  };
  const lookAhead = async () => {
    if (closed) return;
    if (solidRunning || solidPending) { aheadSoon(); return; }
    // Only for a 3D view that is shown (version 1's: the series shown in 3D); a 3D view shown later asks again (setLayout).
    if (![...threeD.values()].some((t) => t.el.style.display !== "none" && t.canvas.width && t.canvas.height)) return;
    const lists = framesAhead(opts.segmentations?.() ?? []);
    if (!lists.length) return;
    solidRunning = true;
    let work: Work | undefined;
    try {
      for (let i = 0; i < lists.length && !closed && !solidAgain; i++) {
        // ONLY WHILE THERE IS ROOM (TRACKING-LIST 37): the frames after are made when Play or a step reaches them.
        if (!solid.roomForAnother()) break;
        const groups = solid.frameCount();
        await solid.update(withRows(lists[i]), true); // with their rows, as the frame drawn will be (code critic, finding 7)
        // A phase made (a frame's group new): the banner, counted (version 1 opened it only then).
        if (solid.frameCount() > groups) work ??= startWork({ title: "Preparing the series in 3D", unit: "phases", total: lists.length });
        work?.step(i + 1, lists.length);
      }
      if (closed) return;
      // Back to what is drawn now (asked again: a change during the pass is in it), as refreshSolid does.
      const t0 = performance.now();
      await solid.update(solidList());
      if (closed) return;
      await maxLook.update(maxList());
      if (closed) return;
      await transferLook.update(maxList());
      if (closed) return;
      const fs = fields3D(), how = solid.takeSwitch();
      for (const t of threeD.values()) {
        if (!t.view.setFields(fieldsFor(t, fs))) { if (how === "rebind") t.view.rebind(); else if (how === "rebuild") t.view.rebuild(); }
        clearFps(t);
      }
      solid.settle();
      maxLook.settle();
      transferLook.settle();
      maxNotice();
      draw3D();
      if (MEASURE) performance.measure?.("albula: the 3D look updated", { start: t0, end: performance.now(), detail: { how: how ?? "none" } });
    } finally {
      work?.done(true);
      solidRunning = false;
      if (solidAgain && !closed) { solidAgain = false; refreshSolid(); }
    }
  };
  // THE SURFACES CHOICE (the 3D view's settings; core/solid/solid-label-versions.ts): every field is made again with it.
  const stopSolidVersion = onSolidLabelsVersion(() => { solid.remake(); refreshSolid(); });
  // A SCAN ADDED OR LET GO (a scene opened with a projection in 3D, core/volume/max-look.ts): the 3D look taken again.
  const stopScanList = core.onListChange((_id, kind) => { if (kind === SCAN.name) refreshSolid(); });
  const elements: HTMLElement[] = [];
  let closed = false;

  const makeCell = (name: string, label: string, color: string) => {
    const el = document.createElement("div");
    el.className = "lv-cell";
    el.dataset.cell = name;
    // The view's color on its edge and its bar (frame.css reads --sl-cell), for every view, Slicer's extra ones too
    // (finding 3: Slice4 had the accent yellow).
    el.style.setProperty("--sl-cell", color);
    el.style.cssText += ";position:absolute;display:none;overflow:hidden;background:var(--sl-view-bg)";
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;background:var(--sl-view-canvas);touch-action:none";
    el.append(canvas);
    const lab = document.createElement("div");
    lab.textContent = label;
    lab.className = "lv-cell-label";
    lab.style.cssText = `position:absolute;top:4px;left:6px;font:700 11px system-ui;pointer-events:none;opacity:.85;color:${color}`;
    el.append(lab);
    main.append(el);
    elements.push(el);
    return { el, canvas };
  };

  // Draws are asked for and done once per frame, so a slider dragged across 300 slices draws at the screen's pace.
  const dirty = new Set<SliceCell>();
  let frame = 0;
  /** One slice view drawn now, from the core's place (the frame's loop, and a picture taken: step 5 piece 4c). */
  const drawSliceNow = (d: SliceCell) => {
    if (!d.view || !d.canvas.width || !d.canvas.height || d.el.style.display === "none") return; // a hidden view: drawn when shown (finding 10)
    const pl = placeOf(d);
    // THE CORE'S PLANE AND SLICE POSITION (step 4 part 6: any plane; the position is along that plane's normal).
    // None in the core (a place that never had one, or a drag that added it taken back): the cell's starting plane
    // (finding 7: Escape left a turned plane on screen the core did not hold).
    const pp = planeOf(pl as unknown as Record<string, unknown>) ?? d.start;
    d.view.setPlaneTo(pp, Number.NaN);
    if (pl?.sliceMm !== undefined) d.view.setOffsetMm(pl.sliceMm);
    d.view.applyPlace(pl, d.canvas.width / d.canvas.height);
    d.view.setOverlayOpacity(pl?.overlayOpacity ?? 0);
    d.view.draw(d.ctx.getCurrentTexture().createView({ format: srgb }), d.canvas.width, d.canvas.height);
    if (pointer?.c === d) probeAt();
  };
  const draw = (c: SliceCell) => {
    dirty.add(c);
    if (frame || closed) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      for (const d of dirty) drawSliceNow(d);
      dirty.clear();
      // Every view's crossing lines follow every slice's position, so all are drawn again; the 3D views too, as their
      // planes are the slices drawn just now.
      for (const x of slices.values()) drawLines(x);
      if (threeD.size) drawAll3D();
    });
  };
  // THE DATA PROBE (step 4 part 3b): where the pointer is over a slice view, in the view's own 0..1 (top left), told to
  // the core's probe with what the view draws; read again after every drawing of that view under a still pointer (the
  // wheel, the slice bar, another scan shown), once the drawing has set the view's frame (viewToTex reads the last one).
  // A pointer outside the view (a drag carried past its edge) reads as nothing; a view resized forgets the pointer until it
  // moves again (critic 2026-11-17, qa/2026-11-17-data-probe.md findings 4, 5). The scan's name is the one it has now
  // (renamed in Scenes, finding 2).
  let pointer: { c: SliceCell; u: number; v: number } | null = null;
  const probeAt = () => {
    if (!opts.probe) return;
    const c = pointer?.c;
    if (!pointer || !c?.view || !c.image || pointer.u < 0 || pointer.u > 1 || pointer.v < 0 || pointer.v > 1) { opts.probe.point(null); return; }
    opts.probe.point({ cell: c.name, ras: c.view.viewToRas(pointer.u, pointer.v), images: layersOf(c) });
  };
  /** What a view draws, for the probe and the menu: the scan underneath (B) and the overlay (F), by the names they have
   *  now (renamed in Scenes). */
  const layersOf = (c: SliceCell): { scan: string; name: string; layer: "B" | "F" }[] => {
    const named = (i: ViewImage) => timedName(i.scan, opts.images().find((x) => x.scan === i.scan)?.name ?? i.name);
    const out: { scan: string; name: string; layer: "B" | "F" }[] = [];
    if (c.image) out.push({ scan: c.image.scan, name: named(c.image), layer: "B" });
    if (c.overlay && c.view?.overlay() === c.overlay.scan) out.push({ scan: c.overlay.scan, name: named(c.overlay), layer: "F" });
    return out;
  };
  const changed = (c: SliceCell) => {
    for (const fn of c.listeners) fn();
    draw(c);
    linkFollow(c);
  };

  // LINK VIEWS (Ron, 2026-12-12: "Where is the link button so that slice position and camera and zoom are linked between
  // study 1 and 2?"; the proposal comparing-two-studies-2026-12-12.html, approved: "I like your mockup and your thinking
  // about initial alignment. The user can always overwrite"; "yes, build the linking switches"). On, the rows move together
  // keeping ONE shift, taken at the click from the point where each row's three views cross (the person lines up a landmark
  // first, Shift and a move in each row). A slice view is paired with the other row's view of the same plane (parallel
  // within a degree), whatever its name; a scout is never linked (a picture through the body). Slicer links one view group
  // at one position (vtkMRMLSliceLinkLogic.cxx:340-375); across rows with a shift is Albula's, the reason written there.
  // Its place in the other row is worked out from the shift each time, never by adding steps (the critic of 12-12, finding 7).
  let linked: { shift: [number, number, number] } | undefined;
  let linkFollowing = false;
  const linkListeners = new Set<() => void>();
  const linkSaid = () => { for (const fn of linkListeners) fn(); };
  const layoutListeners = new Set<() => void>(); // piece A4: told at the end of setLayout

  const rowsInLayout = () => new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0)).size;
  /** A view through the body with a scan in it (not a picture through the whole body), shown or not. */
  const throughBody = (x: SliceCell) => !isScoutView(x.name) && !!x.view && !!x.image;
  const linkable = (x: SliceCell) => throughBody(x) && x.el.style.display !== "none" && layout(layoutId).cells.some((lc) => lc.view === x.name);
  /** Where a row's three views cross: n_i · p = d_i for three planes far from parallel (Cramer's rule). */
  const crossingOf = (g: number): [number, number, number] | undefined => {
    // The row's views shown first, then those its layout keeps hidden with a scan (Two Studies, Simple shows one slice view a
    // row; its hidden coronal and sagittal views give the crossing).
    const kept = new Set(cellsKept(layoutId).map((lc) => lc.view));
    const vs = [...slices.values()].filter((x) => x.group === g && (linkable(x) || (throughBody(x) && kept.has(x.name))))
      .sort((p, q) => Number(linkable(q)) - Number(linkable(p)));
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) for (let k = j + 1; k < vs.length; k++) {
      const [a, b, c] = [vs[i].view!.normal(), vs[j].view!.normal(), vs[k].view!.normal()];
      const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      if (Math.abs(det) < 0.1) continue;
      const d = [vs[i].view!.offsetMm(), vs[j].view!.offsetMm(), vs[k].view!.offsetMm()];
      const solve = (col: number) => {
        const m = [a, b, c].map((r, ri) => r.map((v, ci) => (ci === col ? d[ri] : v)));
        return (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])) / det;
      };
      return [solve(0), solve(1), solve(2)];
    }
    return undefined;
  };
  /** The shift from row `from` to row `to` (the kept shift runs from the upper row, group 0, to the lower, group 1). */
  const shiftBetween = (from: number, to: number): [number, number, number] => {
    const s = linked!.shift, k = from === to ? 0 : from < to ? 1 : -1;
    return [s[0] * k, s[1] * k, s[2] * k];
  };
  function linkFollow(c: SliceCell) {
    if (!linked || linkFollowing || !linkable(c)) return;
    const n = c.view!.normal();
    linkFollowing = true;
    try {
      for (const p of slices.values()) {
        if (p === c || p.group === c.group || !linkable(p)) continue;
        const np = p.view!.normal(), cos = dot(n, np);
        if (Math.abs(cos) < 0.9998) continue; // not the same plane (within about a degree)
        const s = shiftBetween(c.group, p.group), sign = cos > 0 ? 1 : -1;
        p.view!.setOffsetMm(sign * (c.view!.offsetMm() + dot(n, s)));
        const pl = placeOf(c);
        const patch: Partial<ViewPlaceData> = { sliceMm: p.view!.offsetMm(), ...planeFields(p.view!.planeNow()) };
        if (pl && !pl.fitted) Object.assign(patch, { fitted: 0, centerR: pl.centerR + s[0], centerA: pl.centerA + s[1], centerS: pl.centerS + s[2], fieldOfView: pl.fieldOfView });
        run(p, "linked", `${p.name} view: linked to ${c.name}`, patch);
        changed(p);
      }
    } finally { linkFollowing = false; }
  }
  /** The 3D views follow one another: the same direction and zoom, centered on the matching point. */
  function linkFollow3D(id: string) {
    if (!linked || linkFollowing) return;
    const t = [...threeD.values()].find((x) => x.cam.id === id);
    const cam = t && camOf(t);
    if (!t || !cam) return;
    linkFollowing = true;
    try {
      for (const o of threeD.values()) {
        if (o === t || group3D(o) === group3D(t)) continue;
        const s = shiftBetween(group3D(t), group3D(o));
        core.setAppearance(o.cam.id, { fitted: 0, posR: cam.posR + s[0], posA: cam.posA + s[1], posS: cam.posS + s[2],
          focR: cam.focR + s[0], focA: cam.focA + s[1], focS: cam.focS + s[2], upR: cam.upR, upA: cam.upA, upS: cam.upS }, `${o.name} view: linked to ${t.name}`);
      }
    } finally { linkFollowing = false; }
  }

  // Who takes a slice view's plain left-drag: the last to take it (a placing mode over the Window / Level module), each
  // giving it back to the one before; and the drag under way (one at a time).
  const takers: LeftDragTaker[] = [];
  let dragging: { cell: string; scan: string; end(): void; cancel(): void } | undefined;
  /** Every view showing a scan with these display settings takes them from the core again and draws (a drag's move
   *  changes the scan's window and level, shown in every view that shows it). */
  const redrawShowing = (display: string) => {
    for (const x of slices.values()) if (x.image?.display === display || x.overlay?.display === display) { x.view?.refresh(); draw(x); }
  };

  /** A DRAG IN A SLICE VIEW, FROM THE PRESS TO THE RELEASE (the left-drag a module takes; a pan; a zoom): the view holds the
   *  pointer, each move is told, the release ends it, Escape cancels it (Ron, 2026-11-17, 13:50, "B": Escape only, for every
   *  drag). NEVER LEFT OPEN (critic 2026-11-17, qa/2026-11-17-step-4-part-1.md finding 1: a release the webview never
   *  delivered left window and level following the mouse with no button held, every later drag refused and a closed scan
   *  held; version 1's records say this webview drops releases, v1/docs/upstream-for-steve-2026-09-10.md:53): it ends when a
   *  move comes with its button up (`button`: 1 left, 2 right, 4 middle), when the view loses the pointer, when the window
   *  loses focus or the page is hidden; a cancelled pointer (a touch taken away) cancels it. Only the pointer that pressed
   *  drives it (finding 6d). `scan`: the scan it changes, so closing that scan cancels it (views.forget); none for a pan or
   *  a zoom. */
  /** Shift pressed since the last drag ended: Shift with a move jumps the slices only then (Slicer's guard against a Shift
   *  still held from a Shift-drag). */
  // Armed at the start and when the pointer leaves a view, as Slicer (its ModifierKeyPressedSinceLastClickAndDrag starts
  // true and is set on leaving: finding 8).
  let shiftArmed = true;
  /** The scan a load is showing now, for a view a layout brings during it. */
  let loading: ViewImage | undefined;
  const onShift = (k: KeyboardEvent) => { if (k.key === "Shift" && !k.repeat && !dragging) shiftArmed = true; };
  document.addEventListener("keydown", onShift, true);
  const follow = (c: { name: string; canvas: HTMLCanvasElement }, e: PointerEvent, button: number, scan: string, h: { move(m: PointerEvent): void; end(): void; cancel(): void }) => {
    const canvas = c.canvas, id = e.pointerId;
    try { canvas.setPointerCapture(id); } catch { /* a pointer the browser no longer knows: the button checks still end it */ }
    const finish = (how: "end" | "cancel") => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("lostpointercapture", onUp);
      document.removeEventListener("keydown", onKey, true);
      globalThis.removeEventListener("blur", onAway);
      document.removeEventListener("visibilitychange", onHidden);
      try { if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id); } catch { /* gone */ }
      dragging = undefined;
      shiftArmed = false; // a drag ended: Shift must be pressed again to jump the slices (finding 1)
      if (how === "end") h.end(); else h.cancel();
    };
    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== id) return;
      if ((m.buttons & button) === 0) { finish("end"); return; } // the release was missed: the button is up
      h.move(m);
    };
    const onUp = (u: PointerEvent) => { if (u.pointerId === id) finish("end"); };
    const onCancel = (u: PointerEvent) => { if (u.pointerId === id) finish("cancel"); };
    const onAway = () => finish("end");
    const onHidden = () => { if (document.visibilityState === "hidden") finish("end"); };
    const onKey = (k: KeyboardEvent) => {
      if (k.key !== "Escape") return;
      k.preventDefault();
      k.stopPropagation();
      finish("cancel");
    };
    dragging = { cell: c.name, scan, end: () => finish("end"), cancel: () => finish("cancel") };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onCancel);
    canvas.addEventListener("lostpointercapture", onUp);
    document.addEventListener("keydown", onKey, true);
    globalThis.addEventListener("blur", onAway);
    document.addEventListener("visibilitychange", onHidden);
  };

  // WHERE EACH VIEW LOOKS (step 4 part 4): the core's place of the view, read at every drawing; fitted until a pan or a
  // zoom, then its center and field of view in mm.
  const placeOf = (c: SliceCell) => core.read<ViewPlaceData>(c.place)?.data;
  /** Where a view looks now in mm, a fitted view's too, and the field of view's limits (widened to take in where it looks:
   *  a place kept from a scan of another size); `seen`, for a fitted view, where the screen shows it looking, for the
   *  record's "before" (critic 2026-11-18, qa/2026-11-18-step-4-part-4.md findings 3, 8). Nothing with no scan shown. */
  const lookNow = (c: SliceCell): { at: Place; l: { min: number; max: number }; seen?: ViewPlaceData } | undefined => {
    if (!c.view || !c.canvas.clientWidth || !c.canvas.clientHeight) return undefined;
    const aspect = c.canvas.clientWidth / c.canvas.clientHeight, p = placeOf(c);
    c.view.applyPlace(p, aspect);
    const now = c.view.place(aspect);
    const from = p && !p.fitted ? p : now;
    const at = { centerR: from.centerR, centerA: from.centerA, centerS: from.centerS, fieldOfView: from.fieldOfView };
    return { at, l: limits(now.fittedFieldOfView, at.fieldOfView), seen: p && !p.fitted ? undefined : { fitted: 1, ...at } };
  };
  /** A view fitted to its scan, with the center and field of view that gives at its size now, for the record (Fit, a
   *  load); `fitted` alone with no scan or no size. */
  const fittedPlace = (c: SliceCell): Partial<ViewPlaceData> & { fitted: number } => {
    if (!c.view || !c.canvas.clientWidth || !c.canvas.clientHeight) return { fitted: 1 };
    const aspect = c.canvas.clientWidth / c.canvas.clientHeight;
    c.view.applyPlace({ fitted: 1, centerR: 0, centerA: 0, centerS: 0, fieldOfView: 1 }, aspect);
    const n = c.view.place(aspect);
    return { fitted: 1, centerR: n.centerR, centerA: n.centerA, centerS: n.centerS, fieldOfView: n.fieldOfView };
  };
  // CTRL OR ⌘ WITH THE WHEEL: a run of turns is one change, recorded when the wheel has rested 0.4 s (as a key held on the
  // panel's slider is one change); a press in a view, another view's turn, or the view emptied ends it first.
  let wheel: { c: SliceCell; g: Drag; timer: number } | undefined;
  const endWheel = () => {
    if (!wheel) return;
    const w = wheel;
    wheel = undefined;
    clearTimeout(w.timer);
    w.g.end();
  };
  const zoomWheel = (c: SliceCell, e: WheelEvent) => {
    if (dragging || e.deltaY === 0) return;
    if (wheel && wheel.c !== c) endWheel();
    // A run of this view's See-through or slice steps ends first: one drag at a time on the view's place (critic
    // 2026-11-18, finding 6: the wheel's zoom did nothing for 0.4 s after the slider).
    if (!wheel) endRuns(c);
    const look = lookNow(c);
    if (!look) return;
    const box = c.canvas.getBoundingClientRect();
    const next = zoomAt(look.at, wheelFactor(e.deltaY, e.deltaMode, box.height), (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, box.width, box.height, c.view!.plane(), look.l);
    for (let tries = 0; tries < 2; tries++) {
      if (!wheel) {
        const g = core.beginDrag(c.place.id, `${c.name} view: zoom`, look.seen ? { ...look.seen } : undefined);
        if (!g.ok) return;
        wheel = { c, g, timer: 0 };
      }
      // A change from elsewhere (the gear's Fit) ends the run in the core; then a new one begins.
      if (wheel.g.move({ fitted: 0, ...next }).ok) break;
      clearTimeout(wheel.timer);
      wheel = undefined;
    }
    if (!wheel) return;
    clearTimeout(wheel.timer);
    wheel.timer = setTimeout(endWheel, 400);
    draw(c);
    linkFollow(c); // Link views: the paired view of the other row zooms too (Ron, 2026-12-13: "not linked for zoom and pan")
  };

  /** Puts `image` over the scan underneath in cell `c`, or takes the overlay away (undefined). */
  // THE OVERLAY THE VIEWS NAME IS THE ONE THE VIEW DRAWS (critic 2026-11-18, qa/2026-11-18-step-4-part-5ab.md finding 4: the
  // views named the new one while its texture was still on its way and the view drew the old one, so a press paired one
  // image with the other's grid): the cell's overlay changes when the view has it; the one on its way is `overlayPending`,
  // so closing that scan stops it (views.forget), as a scan on its way underneath is stopped.
  // A LATER CHOICE OVERTAKES AN EARLIER ONE SILENTLY (finding 4): only the latest request of a cell speaks, and only to say
  // a scan is no longer open when it is not.
  const overlayIn = async (c: SliceCell, asked: ViewImage | undefined, step = false): Promise<boolean> => {
    // A frame of a series overlaid: the frame chosen, with the series' display (step 7 piece 1, as showIn).
    const chosen = asked ? frameChosen(core, asked.scan) : undefined;
    const image: ViewImage | undefined = asked && chosen ? { scan: chosen, display: drawnWith(core, chosen) ?? asked.display, name: chosen === asked.scan ? asked.name : core.nameOf(chosen) ?? asked.name } : undefined;
    if (c.overlay?.scan === image?.scan && !c.overlayPending) return true;
    if (dragging?.cell === c.name && !step) dragging.end();
    const ask = ++c.overlayAsk;
    if (!c.view) { c.overlayPending = undefined; c.overlay = image; changed(c); return true; }
    c.overlayPending = { image };
    changed(c); // the gear names the choice at once (finding 7)
    const ok = await c.view.setOverlay(image?.scan ?? null, image?.display);
    if (ask !== c.overlayAsk) return false; // overtaken: a later choice speaks
    c.overlayPending = undefined;
    if (ok) c.overlay = image;
    else if (image && !opts.images().some((i) => i.scan === image.scan)) opts.onProblem?.(`${image.name} could not be shown over the image: it is no longer open.`);
    changed(c);
    return ok;
  };
  // THE CROSSING LINES (step 4 part 5c; version 1's, render/moduleserver/live-views.ts:3735-3800, Ron's words there: "It
  // would be nice to be able to drag the crosshairs to position the slices"; "if I grab the crossing, then it would be nice
  // if both would be grabed"): in each slice view, in each other view's color, where that view's slice cuts this one;
  // always shown, as in version 1. A plain left-drag within a few pixels of a line moves that slice through the point under
  // the pointer, at the crossing both; anywhere else the left-drag stays window and level. Shift with a move (no button)
  // moves every other view's slice through the point under the pointer: Slicer's crosshair jump
  // (vtkMRMLSliceIntersectionWidget.cxx, Shift with a move) and version 1's (render/demos/crosshair.ts).
  const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Where the other views' slices cut view `c`, from its top left, 0 to 1, in its last drawing. */
  const linesIn = (c: SliceCell): { t: SliceCell; a: [number, number]; b: [number, number] }[] => {
    if (!c.view || !c.image) return [];
    const p00 = c.view.viewToRas(0, 0), p10 = c.view.viewToRas(1, 0), p01 = c.view.viewToRas(0, 1);
    const out: { t: SliceCell; a: [number, number]; b: [number, number] }[] = [];
    for (const t of slices.values()) {
      // A SCOUT GIVES NO LINE (Ron, 2026-12-12: "The scouts are an entire volume, not a slice. Showing their location as a line
      // is misleading and wrong"): a projection through the body, not a plane; the other views' lines on it stay.
      if (t === c || !t.view || !t.image || t.el.style.display === "none" || t.group !== c.group || isScoutView(t.name)) continue;
      const n = t.view.normal(), d = t.view.offsetMm();
      // The other plane, n · x = d, across this view: f(u, v) = f0 + fu u + fv v, zero along the line.
      const f0 = dot(n, p00) - d, fu = dot(n, p10) - dot(n, p00), fv = dot(n, p01) - dot(n, p00);
      const pts: [number, number][] = [];
      if (Math.abs(fv) > 1e-9) for (const u of [0, 1]) { const v = -(f0 + fu * u) / fv; if (v >= 0 && v <= 1) pts.push([u, v]); }
      if (Math.abs(fu) > 1e-9) for (const v of [0, 1]) { const u = -(f0 + fv * v) / fu; if (u >= 0 && u <= 1) pts.push([u, v]); }
      let best: [[number, number], [number, number]] | undefined, far = 0;
      for (const p of pts) for (const q of pts) { const dd = Math.hypot(p[0] - q[0], p[1] - q[1]); if (dd > far) { far = dd; best = [p, q]; } }
      if (best) out.push({ t, a: best[0], b: best[1] });
    }
    return out;
  };
  /** The lines within reach of a point of view `c` (CSS pixels from its top left), nearest first: grabbing at the crossing
   *  grabs both. */
  const linesAt = (c: SliceCell, x: number, y: number, reach = 6): SliceCell[] => {
    const w = c.canvas.clientWidth, h = c.canvas.clientHeight;
    const near: { t: SliceCell; d: number }[] = [];
    for (const ln of linesIn(c)) {
      const ax = ln.a[0] * w, ay = ln.a[1] * h, bx = ln.b[0] * w, by = ln.b[1] * h, dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      if (len2 < 1e-9) continue;
      const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      const d = Math.hypot(x - (ax + k * dx), y - (ay + k * dy));
      if (d < reach) near.push({ t: ln.t, d });
    }
    return near.sort((a, b) => a.d - b.d).map((x) => x.t);
  };
  /** WHERE THE LINES CROSS IN VIEW `c` (Slicer's GetSliceIntersectionPoint, vtkMRMLSliceIntersectionRepresentation2D.cxx
   *  :711-760: the mean of where the lines cross, two by two), from its top left, 0 to 1; with one line, the point on it
   *  nearest the view's middle; none without a line. */
  const crossingIn = (c: SliceCell, lns = linesIn(c)): [number, number] | undefined => {
    if (!lns.length) return undefined;
    const w = Math.max(1, c.canvas.clientWidth), h = Math.max(1, c.canvas.clientHeight);
    const hits: [number, number][] = [];
    for (let i = 0; i < lns.length; i++) for (let j = i + 1; j < lns.length; j++) {
      const p = lns[i], q = lns[j];
      const x1 = p.a[0] * w, y1 = p.a[1] * h, x2 = p.b[0] * w, y2 = p.b[1] * h, x3 = q.a[0] * w, y3 = q.a[1] * h, x4 = q.b[0] * w, y4 = q.b[1] * h;
      const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
      // Two lines crossing under 3 degrees are taken as parallel, not crossing (Slicer's angleThresholdForParallel,
      // vtkMRMLSliceIntersectionRepresentation2D.cxx:742-748; critic 2026-11-18, part 6, finding 1).
      const ang = Math.acos(Math.min(1, Math.abs(((x2 - x1) * (x4 - x3) + (y2 - y1) * (y4 - y3)) / (Math.hypot(x2 - x1, y2 - y1) * Math.hypot(x4 - x3, y4 - y3) || 1))));
      if (Math.abs(den) < 1e-9 || ang < 3 * Math.PI / 180) continue;
      const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
      hits.push([(x1 + t * (x2 - x1)) / w, (y1 + t * (y2 - y1)) / h]);
    }
    if (hits.length) return [hits.reduce((s, p) => s + p[0], 0) / hits.length, hits.reduce((s, p) => s + p[1], 0) / hits.length];
    const ln = lns[0], ax = ln.a[0] * w, ay = ln.a[1] * h, dx = ln.b[0] * w - ax, dy = ln.b[1] * h - ay, l2 = dx * dx + dy * dy;
    const k = l2 > 0 ? Math.max(0, Math.min(1, ((w / 2 - ax) * dx + (h / 2 - ay) * dy) / l2)) : 0;
    return [(ax + k * dx) / w, (ay + k * dy) / h];
  };
  /** TURNING THE OTHER VIEWS' PLANES FROM VIEW `c` (step 4 part 6; Slicer's Ctrl+Alt with a left-drag and its rotation
   *  handles, vtkMRMLSliceIntersectionWidget.cxx :1064-1120 and :1996-2026): about the point where the lines cross, around
   *  this view's direction through the screen, by the angle the pointer turns about that point on the screen (the sign by
   *  this plane's handedness, Slicer's rotationDirection). Each view whose line crosses this one (its view group, shown) is
   *  one drag on its place in the core, one line in the record each; Escape puts them back. False when nothing crosses. */
  const turnFrom = (c: SliceCell, e: PointerEvent, how: string): boolean => {
    if (!c.view) return false;
    const lns = linesIn(c), at = crossingIn(c, lns);
    if (!at) return false;
    const box = c.canvas.getBoundingClientRect();
    const center = c.view.viewToRas(at[0], at[1]);
    const mine = c.view.planeNow(), axis = mine.normal, sign = rightHanded(mine) ? 1 : -1;
    const cx = box.left + at[0] * box.width, cy = box.top + at[1] * box.height;
    const angleOf = (m: PointerEvent) => Math.atan2(-(m.clientY - cy), m.clientX - cx); // the screen's up is +y, Slicer's display
    const a0 = angleOf(e);
    // A wheel run (in any view) and the turned views' runs end before their drags begin (finding 4: a zoom's run held a
    // view, which then was not turned, without a word).
    endWheel();
    for (const ln of lns) endRuns(ln.t);
    // SLICER TURNS EACH SLICE'S WHOLE PLANE ABOUT THE CENTER (its TransformIntersectingSlices multiplies each SliceToRAS by
    // the turn, vtkMRMLSliceIntersectionRepresentation2D.cxx:782-817): each view's own slice point and the point it looks
    // at are turned, so two parallel slices stay apart (critic 2026-11-18, part 6, finding 1: every plane was put through
    // the crossing). A fitted view is first held at the field of view and the place it shows, as Slicer keeps them (finding
    // 2: it was refitted at every move, the image shrinking as the plane turned).
    const turning = lns.map((ln) => {
      const t = ln.t, pl = placeOf(t);
      if (!t.view) return undefined;
      const aspect = t.canvas.width / Math.max(1, t.canvas.height);
      const look = t.view.lookPoint(aspect);
      const at = pl && !pl.fitted ? { centerR: pl.centerR, centerA: pl.centerA, centerS: pl.centerS, fieldOfView: pl.fieldOfView } : (() => { const p = t.view!.place(aspect); return { centerR: p.centerR, centerA: p.centerA, centerS: p.centerS, fieldOfView: p.fieldOfView }; })();
      const g = core.beginDrag(t.place.id, `${t.name} view: plane turned (${how} in ${c.name})`);
      return g.ok ? { t, g, plane: t.view.planeNow(), look, at } : undefined;
    }).filter((x): x is { t: SliceCell; g: Drag; plane: Plane; look: [number, number, number]; at: { centerR: number; centerA: number; centerS: number; fieldOfView: number } } => !!x);
    if (!turning.length) return false;
    grabbed = { c, targets: turning.map((x) => x.t) };
    drawLines(c);
    follow(c, e, 1, "", {
      move: (m) => {
        const angle = sign * (angleOf(m) - a0);
        // No turn (a wobble back to where it began): nothing changed, so nothing is recorded and a fitted view stays fitted
        // (critic's rerun on 89ed53f, finding 2's side effect).
        if (Math.abs(angle) < 1e-9) { for (const x of turning) if (x.g.move({ ...x.g.start }).ok) changed(x.t); return; }
        for (const x of turning) {
          if (!x.t.view) continue;
          const plane = rotatePlane(x.plane, axis, angle);
          const mid = rotatePoint([x.at.centerR, x.at.centerA, x.at.centerS], center, axis, angle);
          const p = rotatePoint(x.look, center, axis, angle); // the view's own slice point, turned with its plane
          x.t.view.setPlaneTo(plane, dot(plane.normal, p));
          const patch: Partial<ViewPlaceData> = { ...planeFields(plane), sliceMm: x.t.view.offsetMm(), fitted: 0, centerR: mid[0], centerA: mid[1], centerS: mid[2], fieldOfView: x.at.fieldOfView };
          if (x.g.move(patch).ok) changed(x.t);
        }
      },
      end: () => { for (const x of turning) { x.g.end(); changed(x.t); } grabbed = null; drawLines(c); },
      cancel: () => { for (const x of turning) { x.g.cancel(); changed(x.t); } grabbed = null; drawLines(c); },
    });
    return true;
  };
  /** SLICER'S "INTERACTION" ON THE SLICE INTERSECTIONS (its toolbar's Slice intersections menu, qSlicerViewersToolBar.cxx
   *  :236-290: Interaction off at first, Translate and Rotate on, vtkMRMLSliceDisplayNode.h:221-223). One for every view, as
   *  Slicer's is the application's. */
  const inter = { interactive: false, translate: true, rotate: true };
  /** The pointer over a slice view, for showing its handles when near (Slicer's NearbyVisible; its own default,
   *  NeverVisible, vtkMRMLSliceDisplayNode.h:227, would show nothing: Ron's rule that controls are seen at arm's length). */
  let hover: { c: SliceCell; x: number; y: number } | null = null;
  type Handle = { kind: "rotate" | "offset" | "translate"; t: SliceCell; x: number; y: number; along: [number, number] };
  /** WHERE THE HANDLES ARE IN VIEW `c`, CSS pixels from its top left (vtkMRMLSliceIntersectionInteractionRepresentation.cxx
   *  :1650-1830): on each line a rotation handle near each end (3% of the view in, its FOV_HANDLES_MARGIN), a slice-offset
   *  handle halfway between it and the crossing, both only where that half of the line is longer than 50 pixels
   *  (HANDLES_MIN_LINE_LENGTH); one translation handle at the crossing. None while Interaction is off. */
  const handlesIn = (c: SliceCell): Handle[] => {
    if (!inter.interactive || !c.view) return [];
    const lns = linesIn(c), at = crossingIn(c, lns);
    if (!at) return [];
    const w = c.canvas.clientWidth, h = c.canvas.clientHeight, X = [at[0] * w, at[1] * h], margin = 0.03 * Math.min(w, h);
    const out: Handle[] = [];
    if (inter.translate) out.push({ kind: "translate", t: lns[0].t, x: X[0], y: X[1], along: [1, 0] });
    for (const ln of lns) for (const end of [ln.a, ln.b]) {
      const ex = end[0] * w, ey = end[1] * h, dx = ex - X[0], dy = ey - X[1], len = Math.hypot(dx, dy);
      if (!(len > 50 + margin)) continue;
      const ux = dx / len, uy = dy / len, rx = ex - ux * margin, ry = ey - uy * margin;
      if (inter.rotate) out.push({ kind: "rotate", t: ln.t, x: rx, y: ry, along: [ux, uy] });
      if (inter.translate) out.push({ kind: "offset", t: ln.t, x: (rx + X[0]) / 2, y: (ry + X[1]) / 2, along: [ux, uy] });
    }
    return out;
  };
  /** THE SLICE VIEWS' OWN MOUSE AND KEYS, given to the core's reminders (core/keys.ts; Ron, 2026-11-18: "reminders of
   *  keyboard shortcuts such as ctrl+alt", "a service that modules and viewers should use"); the handles' lines while
   *  Interaction is on. The left-drag's window and level is the Volumes module's, in its own lines. */
  const addSliceKeys = () => {
    opts.keys?.add("slice views", "the slice views", [
      { keys: "Wheel", does: "the next or previous slice", tip: "Turn the mouse wheel over a slice view to step through its slices" },
      { keys: "Ctrl with the wheel", does: "zoom at the pointer", tip: "Hold Ctrl (Command on a Mac) and turn the wheel: the image grows or shrinks around the point under the pointer" },
      { keys: "Right-drag", does: "zoom", tip: "Hold the right button and drag up or down to zoom in or out" },
      { keys: "Shift with a left-drag", does: "pan", tip: "Hold Shift and drag with the left button to slide the image; a middle-drag does the same" },
      { keys: "Drag a colored line", does: "move that view's slice", tip: "Each colored line is where another view's slice cuts this one; drag it to move that slice" },
      { keys: "Shift with a move", does: "every other slice to the pointer", tip: "Hold Shift and move the pointer: the other views' slices pass through the point under it" },
      { keys: "Ctrl+Alt with a drag", does: "turn the other views' planes", tip: "Hold Ctrl and Alt (Command and Option on a Mac) and drag around the crossing: the other views tilt about it" },
      ...(inter.interactive ? [
        ...(inter.rotate ? [{ keys: "Drag a curved arrow", does: "turn the planes", tip: "The curved arrows near the lines' ends turn the other views' planes about the crossing" }] : []),
        ...(inter.translate ? [
          { keys: "Drag a straight arrow", does: "move that slice", tip: "The double arrows on a line move that view's slice" },
          { keys: "Drag the white circle", does: "move the crossing", tip: "The circle where the lines cross moves every crossing slice through the pointer" },
        ] : []),
      ] : []),
      { keys: "Escape during a drag", does: "put it back", tip: "Press Escape before letting go: what the drag changed goes back" },
      { keys: "Right-click", does: "the view's menu", tip: "A right-click without moving opens the menu of what is under the pointer" },
      { keys: "Double-click", does: "this view alone, or the layout back", tip: "Double-click a view: it fills the view area; double-click it again to put the layout back" },
      // TWO STUDIES AND THE ACQUISITIONS OF ONE SERIES: each thing its own entry (the UI critic of 2026-12-11, finding 6: the
      // line over a row and the scout's switches were told only inside the tip of "Click a bar on a scout").
      { keys: "Click Overlap", does: "show the other acquisition where two overlap", tip: "Where two acquisitions overlap (a chest and an abdomen scanned seconds apart), one of them shows. Overlap, top right of a view that shows the overlap, names it by its scan time; a click shows the other one there, in every view of that series" },
      { keys: "Click a bar on a scout", does: "show that acquisition in the row", tip: "Two Studies: each bar on a scout is one acquisition's stretch of the body; where two overlap, the bar is darker. A click shows that acquisition in the row's views" },
      { keys: "Bars, Relative times", does: "the scout's two switches", tip: "Bottom right of a scout. Bars hides or shows the bars. Relative times counts each acquisition's time from the first of its series instead of the clock, in both rows" },
      { keys: "The line over a row", does: "says which study the row shows", tip: "Two Studies: the study's date, how many days later or earlier than the other row's, the acquisition times and the study's name. When a second study is opened, the newer one goes on top; a saved scene opens in the order it was saved in" },
    ]);
  };
  addSliceKeys();
  // THE 3D VIEWS' MOUSE AND KEYS (Slicer's 3D mouse, Steve's port, as part 5e built it; finding 12: none were given).
  opts.keys?.add("3D views", "the 3D views", [
    { keys: "Left-drag", does: "turn the view", tip: "Drag with the left button to turn the 3D view around what it shows" },
    { keys: "Shift with a left-drag", does: "pan", tip: "Hold Shift and drag to slide the view; a middle-drag does the same" },
    { keys: "Ctrl with a left-drag", does: "spin", tip: "Hold Ctrl (Command on a Mac) and drag to spin the view about the direction you look in" },
    { keys: "Right-drag or the wheel", does: "zoom", tip: "Drag with the right button, or turn the wheel, to come closer or go back" },
    { keys: "Escape during a drag", does: "put it back", tip: "Press Escape before letting go: the view goes back to where it was" },
    { keys: "Double-click", does: "this view alone, or the layout back", tip: "Double-click a view: it fills the view area; double-click it again to put the layout back" },
  ]);
  /** The handle under a point (CSS pixels), within its size and 2 pixels more, the nearest. */
  const handleAt = (c: SliceCell, x: number, y: number): Handle | undefined => {
    let best: Handle | undefined, d = Infinity;
    for (const hd of handlesIn(c)) {
      const r = hd.kind === "translate" ? 11 : hd.kind === "rotate" ? 16 : 14, dd = Math.hypot(x - hd.x, y - hd.y);
      if (dd <= r && dd < d) { d = dd; best = hd; }
    }
    return best;
  };
  /** The lines under the pointer or being dragged, drawn stronger: it is clear what a press would grab. */
  let grabbed: { c: SliceCell; targets: SliceCell[] } | null = null;
  /** THE CROSS-SECTION VIEW OF A SCOUT'S ROW WHOSE SERIES THE SCOUT SPEAKS FOR: the first showing a scan of more than one
   *  slice (seen 2026-12-11 on Ron's stopgap scene: a scout image in the row's first view gave the scout's own series, so no
   *  bars and no Relative times). */
  // In the layout's order, as on screen (seen 2026-12-11, 16:27: in the order the views were made, the row's right-hand
  // view, one acquisition of the stack, spoke for the row; TRACKING-LIST 71).
  const rowShownIn = (g: number) => layout(layoutId).cells.map((lc) => slices.get(lc.view)).find((x): x is SliceCell => !!x && x.group === g && !isScoutView(x.name) && !!x.image
    && !(held<ScanData>(x.image.scan)?.dims.some((d) => d === 1) ?? false));
  const rowShown = (c: SliceCell) => rowShownIn(c.group);
  /** The passes of the series a scout view's row shows (its first cross-section view's), each with the stretch it covers. */
  const scoutPasses = (c: SliceCell): Pass[] => {
    const shown = rowShown(c);
    const series = shown?.image ? opts.seriesOf?.(shown.image.scan) : undefined;
    if (!series) return [];
    return (opts.passes?.(series) ?? []).flatMap((p) => {
      const d = held<ScanData>(p.scan);
      if (!d) return [];
      const [lo, hi] = sRange(d.dims, d.ijkToRAS);
      return [{ ...p, lo, hi }];
    });
  };
  /** RELATIVE TIMES (scout-bars.ts; Ron, 2026-12-07 and 2026-12-11, "it would be good to switch between the two"): off when
   *  Albula starts, one switch for both rows, each acquisition counted from the first acquisition of its own series (the
   *  first seen open: `opts.firstOf`, so closing that one does not move the count; critic of 12-11, finding 1). Its button
   *  is on the scout views, so it counts only while the layout has one. */
  let fromFirst = false;
  const countingFromFirst = () => fromFirst && layout(layoutId).cells.some((lc) => isScoutView(lc.view));
  /** The first acquisition of a series: as `firstOf` remembers it, else the first of those open now. */
  const firstOfSeries = (series: string): { timeSec: number; label: string } | undefined => {
    const kept = opts.firstOf?.(series);
    if (kept) return kept;
    const f = firstPass(opts.passes?.(series) ?? []);
    return f ? { timeSec: f.timeSec!, label: f.label } : undefined;
  };
  /** A scan's time after its series' first acquisition, and its clock label; none when it is not a timed acquisition of a
   *  series of two or more. */
  const timeAfterFirst = (scan: string): { after: number; clock: string; first: string; parts?: string[] } | undefined => {
    const series = opts.seriesOf?.(scan);
    const passes = series ? opts.passes?.(series) ?? [] : [];
    const me = passes.find((p) => p.scan === scan);
    const first = series && passes.length ? firstOfSeries(series) : undefined;
    if (!first || me?.timeSec === undefined || (passes.length < 2 && !me.parts && !opts.firstOf?.(series!))) return undefined;
    return { after: secondsAfter(me.timeSec, first.timeSec), clock: me.label, first: first.label,
      // A stack's: "+0 s + 34 s + 1 min 1 s" (the sign once; code critic of 2026-12-11, finding 15).
      ...(me.parts ? { parts: me.parts.map((p, i) => p.timeSec === undefined ? p.label : afterFirst(secondsAfter(p.timeSec, first.timeSec)).replace(i ? /^\+/ : /^$/, "")) } : {}) };
  };
  /** The counted time as written: a stack's, each of its passes' ("+0 s + 35 s"). */
  const countedOf = (t: { after: number; parts?: string[] }) => t.parts ? t.parts.join(" + ") : afterFirst(t.after);
  /** A name as the views write it with the switch on (scout-bars.ts countedName). */
  const timedName = (scan: string, name: string): string => {
    const t = countingFromFirst() ? timeAfterFirst(scan) : undefined;
    return t ? countedName(name, t.clock, countedOf(t)) : name;
  };
  /** The first acquisition a scout view's row counts from (the series its row shows). */
  const rowFirst = (c: SliceCell) => {
    const shown = rowShown(c);
    const series = shown?.image ? opts.seriesOf?.(shown.image.scan) : undefined;
    const ps = series ? opts.passes?.(series) ?? [] : [];
    // A run of two shown as one stack is one entry, and still has times to count (code critic of 2026-12-11, finding 15).
    return series && (ps.length > 1 || ps.some((p) => p.parts)) ? firstOfSeries(series) : undefined;
  };
  /** THE TIMES IN A ROW'S HEADER (row-heads.ts): those of what the row shows, a stack's passes each, in time order (not the
   *  series' other acquisitions: the kidneys' and the bladder's are bars on the scout, not in the header, as drawn): their
   *  clock times ("17:15:07, 17:15:41, 17:16:08"), or with Relative times on, counted from the series' first ("+0 s, +34 s,
   *  +1 min 1 s from 17:15:07"; mockups/row-header-2026-12-11.html). */
  const rowTimes = (scan: string): string => {
    const series = opts.seriesOf?.(scan);
    if (!series) return "";
    const all = opts.passes?.(series) ?? [];
    const me = all.find((p) => p.scan === scan);
    // One acquisition of a stack shown alone (a scene's view): its own time (TRACKING-LIST 71).
    const part = me ? undefined : all.flatMap((p) => p.parts ?? []).find((q) => q.scan === scan);
    if (!me && !part) return "";
    const flat = me ? (me.parts ? [...me.parts] : [{ label: me.label, timeSec: me.timeSec }]) : [part!];
    if (flat.every((p) => p.timeSec !== undefined)) flat.sort((a, b) => a.timeSec! - b.timeSec!);
    const first = countingFromFirst() && (flat.length > 1 || (opts.passes?.(series) ?? []).length > 1) ? firstOfSeries(series) : undefined;
    if (first) return `${flat.map((p) => p.timeSec === undefined ? p.label : afterFirst(secondsAfter(p.timeSec, first.timeSec))).join(", ")} from ${first.label}`;
    return flat.map((p) => p.label).filter(Boolean).join(", ");
  };
  /** THE HEADER OVER EACH ROW AND WHICH ROW IS ON TOP (Two Studies; mockups/row-header-2026-12-11.html; Ron, 2026-12-11,
   *  "yes, build it as drawn"): a layout marked `rowHeads` (layouts.ts) has a line over each row. When a second study is
   *  opened into an empty row, the newer of the two is drawn on top, once both dates are known; nothing else moves a row: a
   *  scene opened keeps its own order (putRowsInOrder). The rows are swapped where they are drawn, not in what they hold, so
   *  each row's settings, places and cameras go with its study. */
  const HEAD = 20;
  let rowsSwapped = false, orderPending = false;
  const heads = new Map<number, HTMLElement>();
  const groupsNow = () => [...new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0))].sort((a, b) => a - b);
  const swappedNow = () => rowsSwapped && !!layout(layoutId).rowHeads && groupsNow().length === 2;
  const headEl = (g: number) => {
    let el = heads.get(g);
    if (!el) { el = document.createElement("div"); el.className = "sl-row-head"; el.style.display = "none"; main.append(el); heads.set(g, el); }
    return el;
  };
  const drawRowHeads = () => {
    if (!layout(layoutId).rowHeads) return;
    const gs = groupsNow();
    const shownOf = (g: number): RowShown | undefined => {
      const x = rowShownIn(g);
      if (!x?.image) return undefined;
      const facts = opts.studyOf?.(x.image.scan);
      return { ...(facts ? { facts } : {}), name: core.nameOf(x.image.scan) ?? x.image.name, times: rowTimes(x.image.scan) };
    };
    const rows = gs.map(shownOf);
    // Nothing shown in any row: the layout's own order again, so the next study opened goes on top (code critic of
    // 2026-12-11, finding 1).
    if (rows.every((r) => !r)) {
      orderPending = false;
      if (rowsSwapped) { rowsSwapped = false; if (lastRect) place(lastRect); }
    }
    if (orderPending && gs.length === 2) {
      // Still waiting for the database's answer on a row's study: decided when it comes (placesChanged).
      const waiting = (g: number, r: RowShown | undefined) => !!r && !r.facts && !!opts.seriesOf?.(rowShownIn(g)!.image!.scan);
      if (!rows[0] || !rows[1]) orderPending = false;
      else if (!waiting(gs[0], rows[0]) && !waiting(gs[1], rows[1])) {
        orderPending = false;
        const n = newer(rows[0].facts, rows[1].facts);
        if (n !== 0 && rowsSwapped !== (n > 0)) { rowsSwapped = n > 0; if (lastRect) place(lastRect); }
      }
    }
    const said = rowHeads(rows);
    gs.forEach((g, i) => {
      const el = headEl(g), parts: HeadPart[] = said[i] ?? [];
      // A row showing nothing has no header (the mockup); its band stays, so the views do not move.
      el.style.visibility = parts.length ? "" : "hidden";
      const key = JSON.stringify(parts);
      if (el.dataset.said === key) return;
      el.dataset.said = key;
      el.replaceChildren(...parts.flatMap((p, j) => {
        const sp = document.createElement("span");
        sp.textContent = p.text;
        if (p.bold) sp.className = "sl-row-head-bold";
        if (j === parts.length - 1 && parts.length > 1) sp.classList.add("sl-row-head-last");
        if (!j) return [sp];
        const dot = document.createElement("span"); dot.className = "sl-row-head-dot"; dot.textContent = "·";
        return [dot, sp];
      }));
      el.title = parts.map((p) => p.text).join(" · ");
    });
  };
  /** A CLICK ON A BAR: the pass shown in every cross-section view of the scout's row, each where it is; a view across the
   *  long axis (axial) whose level the pass does not reach goes to the pass's middle (TWO-ROWS-PLAN.md piece 3). */
  const showPassInRow = (c: SliceCell, pass: Pass) => {
    const by = `${c.name} view: a click on the acquisition ${pass.label || pass.name}`;
    const row = [...slices.values()].filter((x) => x.group === c.group && !isScoutView(x.name) && layout(layoutId).cells.some((lc) => lc.view === x.name));
    for (const x of row) {
      void showIn(x, { scan: pass.scan, display: pass.display, name: pass.name }, true, by).then((ok) => {
        const v = x.view;
        if (!ok || !v) return;
        const n = v.normal();
        if (Math.abs(n[2]) < 0.9) return;
        const s = v.offsetMm() * Math.sign(n[2]);
        if (s < pass.lo || s > pass.hi) slice(x, ((pass.lo + pass.hi) / 2) * Math.sign(n[2]), by, "slice (to the acquisition)");
      });
    }
  };
  /** WHERE A STACK'S PASSES OVERLAP, in S (scout-bars.ts overlapsOf): each stretch, the pass a slice there shows and the
   *  other; none for a scan that is not a stack, or whose passes do not overlap by more than a slice (open-scans.ts). */
  const overlapsIn = (scan: string) => {
    const o = opts.overlapOf?.(scan);
    const series = o ? opts.seriesOf?.(scan) : undefined;
    const me = series ? (opts.passes?.(series) ?? []).find((p) => p.scan === scan) : undefined;
    if (!o || !me?.parts) return [];
    const parts = me.parts.flatMap((p) => {
      const d = p.scan ? held<ScanData>(p.scan) : undefined;
      if (!d) return [];
      const [lo, hi] = sRange(d.dims, d.ijkToRAS);
      return [{ ...p, lo, hi, step: Math.abs(d.ijkToRAS[10]) }];
    });
    return overlapsOf(parts, o.overlap);
  };
  /** A pass's scan time as the views write it now: counted from its series' first with Relative times on, else its clock. */
  const timeSaid = (scan: string, p: { label: string; timeSec?: number }): string => {
    const series = countingFromFirst() ? opts.seriesOf?.(scan) : undefined;
    const first = series ? firstOfSeries(series) : undefined;
    return first && p.timeSec !== undefined ? afterFirst(secondsAfter(p.timeSec, first.timeSec)) : p.label;
  };
  /** THE OVERLAP SWITCH (mockups/overlap-button-2026-12-11.html; Ron, 2026-12-11, "yes, build it as drawn"): on a
   *  cross-section view of the layout, top right under the names of what it shows (`top`, CSS pixels), only while the view
   *  shows part of an overlap of its stack's passes (an axial view: its slice in one; a coronal or sagittal: the stretch it
   *  shows). Named by the scan time of the pass shown there; a click makes the stack again with the other one shown there:
   *  every view showing that stack follows, the other row's too when it shows the same series (the choice is the stack's). */
  const placeOverlap = (c: SliceCell, top: number) => {
    const obtn = c.el.querySelector(".sl-overlap") as HTMLElement | null;
    if (!obtn) return;
    const scan = c.image && c.view && layout(layoutId).cells.some((lc) => lc.view === c.name) ? c.image.scan : undefined;
    let seen: ReturnType<typeof overlapsIn> = [];
    if (scan) {
      const ss = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => c.view!.viewToRas(u, v)[2]);
      seen = overlapsIn(scan).filter((o) => showsOverlap(Math.min(...ss), Math.max(...ss), o));
    }
    obtn.hidden = !seen.length;
    if (!seen.length) return;
    const said = (ps: { label: string; timeSec?: number }[]) => [...new Set(ps.map((p) => timeSaid(scan!, p)))];
    const shown = said(seen.map((o) => o.shown)), other = said(seen.map((o) => o.other));
    const text = `Overlap: ${shown.join(", ")}`;
    if (obtn.textContent !== text) obtn.textContent = text;
    obtn.style.top = `${top}px`;
    // Each overlap said apart, so with two the middle acquisition is not on both sides of one sentence (code critic of the
    // switch, 2026-12-11, finding 3). No "stack" or "row" on screen (finding 6; the choice is the series' stack's: finding 2).
    obtn.title = seen.map((o) => `Where the acquisitions at ${timeSaid(scan!, o.other)} and ${timeSaid(scan!, o.shown)} overlap, the one at ${timeSaid(scan!, o.shown)} shows`).join("; ") +
      `. Click to show the other one there instead, in every view of this series`;
  };
  /** Draws a scout view's bars (scout-bars.ts) on its lines' canvas, and keeps them for a click; the pass the row shows
   *  now drawn whole, the others fainter. */
  const drawBars = (c: SliceCell, g: CanvasRenderingContext2D, dpr: number) => {
    c.bars = [];
    const btn = c.el.querySelector(".sl-scout-bars") as HTMLElement | null;
    if (btn) btn.hidden = !c.image; // no Bars button on an empty scout view (finding 11)
    const tbtn = c.el.querySelector(".sl-scout-times") as HTMLElement | null;
    if (tbtn) {
      // Only where there are times to count: a row whose series has two or more timed passes.
      const first = rowFirst(c);
      tbtn.hidden = !c.image || !first;
      tbtn.textContent = `${fromFirst ? "\u2611" : "\u2610"} Relative times`;
      tbtn.setAttribute("aria-pressed", String(fromFirst));
      tbtn.title = first
        ? `Counts each acquisition's time from the first of its series (here ${first.label}) instead of the clock, in both rows. The injection time is not known, so these are not times after the injection`
        : "Times counted from the first acquisition of the series";
    }
    if (!isScoutView(c.name) || c.barsHidden || !c.view || !c.image) return;
    const w = c.canvas.clientWidth, h = c.canvas.clientHeight;
    const p00 = c.view.viewToRas(0, 0), p10 = c.view.viewToRas(1, 0), p01 = c.view.viewToRas(0, 1);
    c.bars = barsIn(scoutPasses(c), p00[2], p10[2] - p00[2], p01[2] - p00[2], w, h);
    const inRow = new Set([...slices.values()].filter((x) => x.group === c.group && !isScoutView(x.name) && x.image).map((x) => x.image!.scan));
    g.save();
    g.font = `600 ${12 * dpr}px system-ui`;
    g.textBaseline = "middle";
    for (const b of c.bars) {
      g.globalAlpha = inRow.has(b.pass.scan) ? 0.85 : 0.5;
      g.fillStyle = "#cfc6b8";
      g.beginPath();
      g.roundRect(b.x * dpr, b.y * dpr, b.w * dpr, b.h * dpr, 2 * dpr);
      g.fill();
      // Where its passes overlap, darker: where the Overlap switch acts (mockups/overlap-button-2026-12-11.html).
      // In CSS pixels as barsIn places the bars (S at (u, v) is s00 + u dSu + v dSv).
      const dark: [number, number][] = [];
      {
        const u = (b.x + b.w / 2) / w, yOf = (s: number) => ((s - p00[2] - u * (p10[2] - p00[2])) / (p01[2] - p00[2])) * h;
        for (const o of overlapsIn(b.pass.scan)) {
          const ya = Math.max(b.y, Math.min(yOf(o.hi), yOf(o.lo))), yb = Math.min(b.y + b.h, Math.max(yOf(o.hi), yOf(o.lo)));
          dark.push([ya, Math.max(2, yb - ya)]);
          g.fillStyle = "#605a50";
          g.fillRect(b.x * dpr, ya * dpr, b.w * dpr, Math.max(2, yb - ya) * dpr);
        }
      }
      // Its scan time along it, from the top, as the mockup wrote it: dark on the bar, light where it crosses the darker
      // stretch (code critic of the switch, 2026-12-11, finding 1: dark on dark read at about 2.6 to 1).
      const said = (() => { const t = countingFromFirst() ? timeAfterFirst(b.pass.scan) : undefined; return t ? countedOf(t) : b.pass.label || b.pass.name; })();
      // The dark ink everywhere on the bar but the darker stretches (even-odd: the bar less those), the light ink in them.
      for (const [ink, clips] of [["#1d1712", [[b.y, b.h], ...dark]], ["#f4efe8", dark]] as const) {
        if (!clips.length) continue;
        g.save();
        g.beginPath();
        for (const [y0, hh] of clips) g.rect(b.x * dpr, y0 * dpr, b.w * dpr, hh * dpr);
        g.clip("evenodd");
        g.translate((b.x + b.w / 2) * dpr, (b.y + 4) * dpr);
        g.rotate(Math.PI / 2);
        g.globalAlpha = 1;
        g.fillStyle = ink;
        g.fillText(said, 0, 0);
        g.restore();
      }
    }
    g.restore();
  };
  const drawLines = (c: SliceCell) => {
    const ov = c.lines, w = c.canvas.width, h = c.canvas.height;
    if (ov.width !== w || ov.height !== h) { ov.width = w; ov.height = h; }
    const g = ov.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, w, h);
    const dpr = w / Math.max(1, c.canvas.clientWidth);
    const css = getComputedStyle(c.el);
    for (const ln of linesIn(c)) {
      const strong = grabbed?.c === c && grabbed.targets.includes(ln.t);
      g.strokeStyle = css.getPropertyValue(colorVar(ln.t.name)).trim() || "#ffffff";
      g.globalAlpha = strong ? 1 : 0.75;
      g.lineWidth = (strong ? 2.5 : 1) * dpr;
      g.beginPath();
      g.moveTo(ln.a[0] * w, ln.a[1] * h);
      g.lineTo(ln.b[0] * w, ln.b[1] * h);
      g.stroke();
    }
    g.globalAlpha = 1;
    drawBars(c, g, dpr);
    // THE NAMES OF WHAT THE VIEW SHOWS, top left under its band (corner-names.ts; version 1's, 2026-11-25): by the names
    // they have now (renamed in Scenes). Under the band as it is now: its height follows the pictures' size.
    const names = cornerLines(layersOf(c));
    if (isScoutView(c.name) && countingFromFirst() && c.image) {
      const first = rowFirst(c);
      // Ron, 2026-12-11: "if there is no information about when the contrast was injected [...] let the user know". Albula
      // reads no injection time from the files yet (DICOM's Contrast/Bolus Start Time: TRACKING-LIST 68), so it is said.
      // Short, so they fit a scout view at a laptop's width (interface critic of 2026-12-11, finding 2: the second was cut).
      if (first) names.push(`From ${first.label}, the first acquisition`, "Injection time not known");
    }
    {
      const band = c.el.querySelector(".sl-slice-bar") as HTMLElement | null;
      placeOverlap(c, cornerTop(band && band.offsetHeight ? band.offsetTop + band.offsetHeight : undefined) + Math.max(1, names.length) * CORNER.line + 4);
    }
    // And bottom left, where the slice is and the window and level in use (version 1's second line; Ron's picture of the
    // frozen app, 2026-11-25).
    const below = c.view && c.image ? bottomLine(c.view.orientation(), c.view.offsetMm(), c.view.windowLevel(), shownUnitOf(core, c.image.scan)) : "";
    if (names.length || below) {
      g.save(); // the edge's round joins and width are the names' alone: the handles below draw with the canvas's own
      g.font = `${CORNER.font * dpr}px system-ui`; g.textAlign = "left"; g.textBaseline = "top";
      g.fillStyle = css.getPropertyValue("--sl-view-ink").trim() || "#ffffff";
      const room = w - 2 * CORNER.left * dpr;
      const band = c.el.querySelector(".sl-slice-bar") as HTMLElement | null;
      const top = cornerTop(band && band.offsetHeight ? band.offsetTop + band.offsetHeight : undefined);
      // A thin dark edge under the letters, so they can be read over a bright image (Ron, 2026-11-25, on the mockup).
      const ink = g.fillStyle;
      g.strokeStyle = css.getPropertyValue("--sl-view-ink-on").trim() || "#000000";
      g.lineWidth = CORNER.edge * dpr; g.lineJoin = "round";
      names.forEach((t, i) => {
        const text = fitText(t, room, (x) => g.measureText(x).width), x = CORNER.left * dpr, y = (top + i * CORNER.line) * dpr;
        g.globalAlpha = CORNER.edgeAlpha; g.strokeText(text, x, y);
        g.globalAlpha = CORNER.alpha; g.fillStyle = ink; g.fillText(text, x, y);
      });
      if (below) {
        const text = fitText(below, room, (x) => g.measureText(x).width), x = CORNER.left * dpr, y = h - CORNER.bottom * dpr;
        g.textBaseline = "bottom";
        g.globalAlpha = CORNER.edgeAlpha; g.strokeText(text, x, y);
        g.globalAlpha = CORNER.alpha; g.fillStyle = ink; g.fillText(text, x, y);
      }
      g.restore();
    }
    // The handles, while the pointer is over this view or a drag of its is on (Slicer's colors: the translation handle
    // black with white inside, the others in their line's color).
    // NEAR, AS SLICER'S NearbyVisible (finding 11: they were shown wherever the pointer was over the view): while the
    // pointer is within 60 pixels of one, or a handle's drag is on; never while a mode takes the presses.
    const hs = inter.interactive && !takers.at(-1)?.mode ? handlesIn(c) : [];
    const near = hover?.c === c && hs.some((hd) => Math.hypot(hd.x - hover!.x, hd.y - hover!.y) <= 60);
    if (hs.length && near && !dragging) { // hidden during a drag, as Slicer's (critic's rerun on 89ed53f, finding 11)
      for (const hd of hs) {
        const x = hd.x * dpr, y = hd.y * dpr, col = css.getPropertyValue(colorVar(hd.t.name)).trim() || "#ffffff";
        g.lineWidth = 2.5 * dpr;
        if (hd.kind === "translate") {
          g.fillStyle = "#000"; g.beginPath(); g.arc(x, y, 9 * dpr, 0, 2 * Math.PI); g.fill();
          g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 7 * dpr, 0, 2 * Math.PI); g.fill();
        } else if (hd.kind === "rotate") {
          // A curved arrow across the line's end: an arc with a head at each end.
          const a = Math.atan2(hd.along[1], hd.along[0]), r = 14 * dpr; // larger than Slicer's 10: seen at arm's length
          g.strokeStyle = col; g.fillStyle = col;
          g.beginPath(); g.arc(x - hd.along[0] * r, y - hd.along[1] * r, r, a - 0.9, a + 0.9); g.stroke();
          for (const s of [-1, 1]) {
            const ang = a + s * 0.9, px = x - hd.along[0] * r + r * Math.cos(ang), py = y - hd.along[1] * r + r * Math.sin(ang);
            const tx = -Math.sin(ang) * s, ty = Math.cos(ang) * s;
            g.beginPath(); g.moveTo(px + tx * 7 * dpr, py + ty * 7 * dpr); g.lineTo(px - ty * 5 * dpr, py + tx * 5 * dpr); g.lineTo(px + ty * 5 * dpr, py - tx * 5 * dpr); g.closePath(); g.fill();
          }
        } else {
          // A double arrow across the line: the slice moves that way.
          const nx = -hd.along[1], ny = hd.along[0], l = 13 * dpr;
          g.strokeStyle = col; g.fillStyle = col;
          g.beginPath(); g.moveTo(x - nx * l, y - ny * l); g.lineTo(x + nx * l, y + ny * l); g.stroke();
          for (const s of [-1, 1]) {
            const px = x + nx * l * s, py = y + ny * l * s;
            g.beginPath(); g.moveTo(px + nx * 6 * dpr * s, py + ny * 6 * dpr * s); g.lineTo(px - ny * 5 * dpr, py + nx * 5 * dpr); g.lineTo(px + ny * 5 * dpr, py - nx * 5 * dpr); g.closePath(); g.fill();
          }
        }
      }
    }
  };

  /** A RUN OF CHANGES TO A VIEW'S PLACE IS ONE LINE IN THE RECORD (the See-through slider, the wheel's and the slice bar's
   *  slice steps, Shift with a move): a drag on the view's entry begun at the first, moved at each, ended when they have
   *  rested 0.4 s (as a key held on a slider is one change), or at once by `endRuns`. A change from elsewhere ends a run in
   *  the core; the next change begins another. */
  const runs = new Map<string, { c: SliceCell; g: Drag; timer: number }>();
  const endRun = (key: string) => {
    const r = runs.get(key);
    if (!r) return;
    runs.delete(key);
    clearTimeout(r.timer);
    r.g.end();
  };
  /** Ends every run of cell `c`, or of every cell. */
  const endRuns = (c?: SliceCell) => { for (const [k, r] of [...runs]) if (!c || r.c === c) endRun(k); };
  const run = (c: SliceCell, what: string, by: string, patch: Partial<ViewPlaceData>) => {
    const key = `${c.name}|${what}`;
    // The wheel's zoom run of this view ends first, and another run of it (finding 6: a See-through move during a wheel zoom
    // was dropped while the slider showed it).
    if (wheel?.c === c) endWheel();
    for (const [k, r] of [...runs]) if (r.c === c && k !== key) endRun(k);
    for (let tries = 0; tries < 2; tries++) {
      let r = runs.get(key);
      if (!r) {
        const g = core.beginDrag(c.place.id, by);
        if (!g.ok) return;
        r = { c, g, timer: 0 };
        runs.set(key, r);
      }
      if (r.g.move(patch).ok) break;
      clearTimeout(r.timer);
      runs.delete(key);
    }
    const r = runs.get(key);
    if (!r) return;
    clearTimeout(r.timer);
    r.timer = setTimeout(() => endRun(key), 400);
  };
  /** How strongly the overlay shows in cell `c`. */
  const strength = (c: SliceCell, a: number) => {
    run(c, "see-through", `${c.name} view: See-through`, { overlayOpacity: Math.max(0, Math.min(1, a)) });
    changed(c); // its bar's See-through and an open gear panel follow, whichever control moved it
  };
  /** Moves cell `c`'s slice to `mm` along its normal (brought into its scan), through the core. */
  /** Moves cell `c`'s slice to `mm` along its normal, through the core: `what` names the run (the wheel and the slice bar,
   *  Shift with a move), so a run of one is not recorded under another's name (finding 9). */
  const slice = (c: SliceCell, mm: number, by: string, what = "slice") => {
    if (!c.view) return;
    c.view.setOffsetMm(mm);
    run(c, what, by, { sliceMm: c.view.offsetMm(), ...planeFields(c.view.planeNow()) });
    changed(c);
  };

  // THE CELLS OF EVERY LAYOUT CHOSEN (step 4 part 5, the layout menu): each view is made the first time a layout has it and
  // kept after (Slicer keeps a view's slice node when the layout leaves it out), hidden while the layout leaves it out,
  // with what it shows and where it looks.
  // THE 3D VIEWS (step 4 part 5e): each draws, through Steve's renderer (three-d.ts), the slices whose 3D button is on, as
  // seen from its camera; the camera is the core's (kinds.ts CAMERA), one line in the record a drag or a run of the wheel;
  // Slicer's mouse through Steve's port of it (vtkMRMLCameraWidget: a left-drag rotates, Shift with it or a middle-drag
  // pans, Control with it spins, a right-drag or the wheel zooms); Fit in the view's bar fits it again; the data probe reads
  // where the pointer meets a slice in 3D.
  interface Cell3D { name: string; el: HTMLElement; canvas: HTMLCanvasElement; ctx: GPUCanvasContext; view: ThreeDView; cam: Hold; set: Hold; settings?: ThreeDSettings; marker?: HTMLCanvasElement; repick(): void; said?: HTMLElement; note?: HTMLElement; fps?: HTMLElement; fpsSize?: string; turn?: { meter: TurnMeter; change: number | null; pending: number; ending: boolean; shownAt: number } }
  const FPS_TITLE = "New pictures a second while you turn the view; shown after a turn of half a second";
  const threeD = new Map<string, Cell3D>();
  // A 3D VIEW'S SETTINGS (step 6 piece 3b-2a): its look and its background are the core's, in the view's own entry
  // (kinds.ts VIEW_3D); the renderer is told when they change, whoever changed them (the view's panel, Settings, a scene
  // opened).
  const BG_NAMES = Object.keys(BACKGROUNDS) as BackgroundName[];
  const settingsOf = (t: Cell3D): View3DData => core.read<View3DData>(t.set)?.data ?? { drawing: 1, background: 0, marker: 0 };
  const applySettings3D = (t: Cell3D) => {
    const d = settingsOf(t);
    t.view.setDrawingLook(d.drawing === 1);
    t.view.setBackground(BG_NAMES[d.background] ?? "light blue");
    if (t.marker) t.marker.hidden = d.marker !== 1;
  };
  /** THE ORIENTATION MARKER (step 6 piece 3b-2c; orientation-marker.ts, version 1's drawing): drawn again with the view,
   *  from where its camera looks, when it is shown. Its colors are the theme's (frame.css). */
  const drawMarker3D = (t: Cell3D) => {
    const cv = t.marker;
    if (!cv || cv.hidden) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1), px = Math.round(MARKER_BOX * dpr);
    if (cv.width !== px || cv.height !== px) { cv.width = px; cv.height = px; }
    const g = cv.getContext("2d");
    if (!g) return;
    const css = getComputedStyle(t.el), token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    drawOrientationMarker(g, dpr, markerDirections(cameraNow(t)), {
      axis: Object.fromEntries(MARKER_AXES.map((a) => [a.letter, token(a.color, a.fallback)])),
      halo: "rgba(255, 255, 255, 0.85)", // the view's ink (white on the image), mostly opaque, as version 1's ink(0.85)
      disc: token("--sl-view-scrim", "rgba(16,18,26,.34)"),
    });
  };
  const settingsWatchers = new Set<() => void>();
  // Link views: a 3D view's camera changed, the other row's follows (linkFollow3D).
  const stopLink3D = core.watchAppearance((id) => linkFollow3D(id));
  const stopSettings3D = core.watchAppearance((id) => {
    const t = [...threeD.values()].find((x) => x.set.id === id);
    if (!t) return;
    applySettings3D(t);
    draw3D();
    for (const f of settingsWatchers) f();
  });
  /** One setting changed: for every 3D view there is (the ones a layout hides too: they are peers, and come back looking
   *  like the others), or that view alone; one line in the record for each view changed. */
  const setSetting3D = (t: Cell3D, patch: Partial<View3DData>, all: boolean, words: string) => {
    for (const x of all ? [...threeD.values()] : [t]) {
      const now = settingsOf(x) as unknown as Record<string, number>;
      if (Object.entries(patch).every(([k, v]) => now[k] === v)) continue;
      const r = core.setAppearance(x.set.id, patch as Record<string, unknown>, `${x.name} view: ${words}`);
      if (!r.ok) opts.onProblem?.(`3D view: ${r.reason}`);
    }
  };
  // THE BACKGROUND OF EVERY 3D VIEW HAS ONE HOLDER (three-d-background.ts: what Settings › 3D view shows, and what a new
  // window starts with): chosen there, or in a view's panel for all 3D views, it goes through it, and every view's
  // entry follows here (the settings plan's critic, 2026-11-24, finding 5). A CHOICE FOR ONE VIEW ALONE ("All 3D views"
  // off) is that view's entry's alone: Settings then still shows the background of all, and says that a single view
  // can have another (its tooltip).
  const stopBackground = onBackground3D((n) => {
    const any = [...threeD.values()][0];
    if (any) setSetting3D(any, { background: Math.max(0, BG_NAMES.indexOf(n)) }, true, `${BACKGROUNDS[n].label} background`);
  });
  const several3D = () => layout(layoutId).cells.filter((lc) => lc.kind === "3d").length > 1;
  let wasSeveral3D: boolean | undefined;
  /** A view's color, as a CSS variable's name: --sl-view-red, --sl-view-red-plus for Slicer's Red+ (frame.css). */
  const colorVar = (name: string) => `--sl-view-${name.toLowerCase().replace("+", "-plus")}`;
  /** The slices shown in 3D: the slice views shown in the layout whose 3D button is on. */
  const planes3D = (): Plane3D[] => {
    const out: Plane3D[] = [];
    // Every slice view with its 3D button on, the layout's or not: Slicer keeps a slice shown in 3D whatever the layout
    // (critic 2026-11-18, qa/2026-11-18-step-4-part-5e.md finding 1: One-Up 3D could never show one).
    for (const c of slices.values()) {
      // A slice whose 3D button is off lets go of its picture, as version 1 destroyed it (critic, slices in 3D, finding 3).
      if (!c.view || (placeOf(c)?.in3D ?? 0) !== 1) { c.view?.releasePicture3D(); continue; }
      const p = c.view.picture3D();
      if (p) out.push({ key: c.name, ...p });
    }
    return out;
  };
  // EACH ROW ITS OWN (core/views/rows.ts; Two Studies, 2026-12-11): which rows a segmentation is drawn in, from the
  // series the layout's slice views show; a 3D view's row is its cell's view group.
  const rowViews = (): RowView[] => layout(layoutId).cells.filter((lc) => lc.kind === "slice").map((lc) => {
    const s = slices.get(lc.view)?.image?.scan;
    return { group: lc.group ?? 0, place: s ? opts.placeOf?.(s) : undefined, scout: isScoutView(lc.view) };
  });
  /** ANOTHER TIME OF THE SAME SERIES IN ROW `g` (STACK-PLAN.md): the row shows an acquisition or stack of `scan`'s series of
   *  passes, but neither `scan` nor its stack. The kidneys scanned two minutes after the run are not drawn over the run. */
  const otherTimeIn = (scan: string, g: number): boolean => {
    const series = opts.seriesOf?.(scan);
    const passes = series ? opts.passes?.(series) ?? [] : [];
    if (passes.length < 2) return false;
    const mine = opts.stackOf?.(scan)?.scan;
    const cells = layout(layoutId).cells;
    const shown = [...slices.values()].filter((c) => c.group === g && !isScoutView(c.name) && c.image && cells.some((lc) => lc.view === c.name)).map((c) => c.image!.scan);
    const ofSeries = shown.filter((x) => passes.some((p) => p.scan === x));
    return ofSeries.length > 0 && !ofSeries.some((x) => x === scan || x === mine);
  };
  const rowsOfSegmentation = (seg: string, views = rowViews(), groups = new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0))) => {
    const on = held<SegmentationData>(seg)?.scan;
    const r = rowsOf(on ? opts.placeOf?.(on) : undefined, views, groups);
    return r && on ? new Set([...r].filter((g) => !otherTimeIn(on, g))) : r;
  };
  /** The segmentations a slice view draws: those of its row (all, in a layout of one row); none in a scout view. */
  const segsFor = (c: SliceCell) => {
    const groups = new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0));
    // A PASS OF THE STACK THIS VIEW SHOWS: its segmentations drawn only where the stack shows that pass (seen 2026-12-11:
    // both passes' drawn in the overlap made a light band).
    const clipped = (l: { segmentation: string; display: string }[]) => l.map((s): { segmentation: string; display: string; clip?: readonly [number, number] } => {
      const onto = c.image ? opts.ontoOf?.(s.segmentation) : undefined;
      return onto?.clip && onto.stack === c.image?.scan ? { ...s, clip: onto.clip } : s;
    });
    if (groups.size < 2) return clipped(opts.segmentations?.() ?? []); // one row: every one, nothing asked (code critic, finding 12)
    const views = rowViews();
    return clipped((opts.segmentations?.() ?? []).filter((s) => drawnIn(rowsOfSegmentation(s.segmentation, views, groups), c.group, isScoutView(c.name))));
  };
  const group3D = (t: Cell3D) => layout(layoutId).cells.find((lc) => lc.kind === "3d" && (lc.view === "1" ? "3D" : `3D-${lc.view}`) === t.name)?.group ?? 0;
  /** The solid look's fields a 3D view draws: those of segmentations of its row. */
  const fieldsFor = (t: Cell3D, fs: readonly Field[]): Field[] => {
    const groups = new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0));
    if (groups.size < 2) return [...fs];
    const views = rowViews();
    const g = group3D(t);
    return fs.filter((f) => {
      // A projection (core/volume/max-look.ts): in the rows that show its scan, as a segmentation of that scan would be.
      const scan = maxLook.scanOf(f) ?? transferLook.scanOf(f);
      if (scan) { const r = rowsOf(opts.placeOf?.(scan), views, groups); return drawnIn(r && new Set([...r].filter((x) => !otherTimeIn(scan, x))), g); }
      const segs = solid.segmentationsOf(f as ColorizeField); return !segs.length || segs.some((s) => drawnIn(rowsOfSegmentation(s, views, groups), g));
    });
  };
  /** The slices a 3D view shows: in a layout of two or more rows, its own row's. */
  const planesFor = (t: Cell3D, planes: Plane3D[]) => {
    const groups = new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0));
    if (groups.size < 2) return planes;
    const g = group3D(t);
    return planes.filter((p) => (slices.get(p.key)?.group ?? 0) === g);
  };
  /** The segmentations for the solid look, each with its rows as a key (rows.ts), so its two-grid limit is each row's. */
  const withRows = (list: readonly { segmentation: string; display: string }[]) => {
    const groups = new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0));
    if (groups.size < 2) return [...list];
    const views = rowViews();
    return list.flatMap((s) => {
      const r = rowsOfSegmentation(s.segmentation, views, groups);
      // In no row (another time of what its row shows): not drawn at all, so it takes no grid of the card's.
      if (r && !r.size) return [];
      return [r ? { ...s, rows: [...r].sort((a, b) => a - b) } : s];
    });
  };
  // Onto its stack's grid only while a view shows the stack (code critic of 2026-12-11, finding 1: in a layout showing the
  // passes, 3D drew them cut at the stack's seam).
  const stacksShown = () => new Set([...slices.values()].map((c) => c.image?.scan).filter((x): x is string => !!x));
  const solidList = () => {
    const shown = stacksShown();
    return withRows(opts.segmentations?.() ?? []).map((x) => { const onto = opts.ontoOf?.(x.segmentation); return onto && shown.has(onto.stack) ? { ...x, onto } : x; });
  };
  let shownBefore = "";
  /** What the views show changed (a scan shown or cleared, the layout): each view takes its row's segmentations again, and
   *  each 3D view its row's fields. */
  let rowsBefore = false;
  const applyRows = () => {
    for (const c of slices.values()) {
      const v = c.view;
      if (!v || !opts.segmentations) continue;
      const want = segsFor(c), have = v.segmentations();
      const clipOf = (x: { clip?: readonly [number, number] }) => x.clip ? x.clip.join(",") : "";
      if (want.length === have.length && want.every((w, i) => have[i]?.segmentation === w.segmentation && have[i]?.display === w.display && clipOf(have[i]) === clipOf(w))) continue;
      void v.setSegmentations(want).then(() => { if (c.view === v) { draw(c); sayCutShort(v); } });
    }
    // The rows' grids counted again (the two-grid limit is each row's), then each 3D view its row's fields; in a layout of
    // one row, and none before it, nothing to count again (code critic, finding 12).
    const several = new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0)).size > 1;
    // What the views show decides which segmentations go onto a stack's grid (solidList): taken again when it changes.
    const shownNow = [...stacksShown()].sort().join(",");
    const shownChanged = !!opts.ontoOf && shownNow !== shownBefore;
    shownBefore = shownNow;
    if (several || rowsBefore || shownChanged) refreshSolid();
    rowsBefore = several;
    for (const x of slices.values()) if (isScoutView(x.name)) drawLines(x); // its bars: the pass the row shows
    drawRowHeads();
    scoutsToRows();
  };
  /** EACH SCOUT WITH ITS OWN STUDY'S ROW, AFTER THE LAYOUT IS CHANGED (TRACKING-LIST 71, seen 2026-12-11: a scene saved in
   *  Three over Three, then Two Studies, put study 1's scout over study 2's row): two scout views each showing the other
   *  row's study's scout swap them; a scout over the other row, whose own scout view is empty, moves there. Once, for the
   *  change of layout (`scoutsDue`): a scout the person or a scene then puts in a view stays there (the critic of
   *  2026-12-11, finding 6: it ran after every show, and undid a click on a scout's view button). Not while a swap is
   *  under way. */
  let matchingScouts = false, scoutsDue = false;
  const scoutsToRows = () => {
    if (matchingScouts || !scoutsDue) return;
    const shownScouts = layout(layoutId).cells.map((lc) => slices.get(lc.view)).filter((c): c is SliceCell => !!c && isScoutView(c.name));
    if (shownScouts.length < 2) return;
    const studyOf = (scan?: string) => scan ? opts.placeOf?.(scan)?.study : undefined;
    const rowStudy = (g: number) => studyOf(rowShownIn(g)?.image?.scan);
    // Every study known (they are asked of the database once): then this look is the one for the change of layout.
    const known = shownScouts.every((c) => !c.image || studyOf(c.image.scan)) && shownScouts.every((c) => !rowShownIn(c.group)?.image || rowStudy(c.group));
    if (known) scoutsDue = false;
    for (const c of shownScouts) {
      const mine = rowStudy(c.group), has = studyOf(c.image?.scan);
      if (!c.image || !has || has === mine) continue;
      const home = shownScouts.find((o) => o !== c && rowStudy(o.group) === has);
      if (!home) continue;
      const theirs = home.image && studyOf(home.image.scan) === mine ? home.image : undefined;
      if (home.image && !theirs) continue; // its own row's scout view already shows another scout: left as it is
      matchingScouts = true;
      const a = c.image;
      void Promise.all([showIn(home, a, false, "the scout to its study's row"), theirs ? showIn(c, theirs, false, "the scout to its study's row") : Promise.resolve(empty(c))])
        .finally(() => { matchingScouts = false; applyRows(); opts.onChange?.(); });
      return;
    }
  };
  const camOf = (t: Cell3D) => core.read<CameraData>(t.cam)?.data;
  const aspectOf = (t: Cell3D) => t.canvas.clientWidth && t.canvas.clientHeight ? t.canvas.clientWidth / t.canvas.clientHeight : 1;
  /** Where a 3D view's camera is now: the core's (Slicer's default until a load fits it). */
  const cameraNow = (t: Cell3D): Omit<CameraData, "fitted"> => {
    const c = camOf(t);
    return c ?? fittedCamera([]);
  };
  /** The 3D views drawn at the next frame (after the slices, whose planes they show). */
  const draw3D = () => { const first = [...slices.values()][0]; if (first) draw(first); };
  const drawAll3D = () => {
    // The pictures only when a 3D view is shown (finding 5: drawn at every slice drawing even with none).
    if (![...threeD.values()].some((t) => t.el.style.display !== "none" && t.canvas.width && t.canvas.height)) { for (const t of threeD.values()) t.view.release(); return; }
    const planes = planes3D();
    for (const t of threeD.values()) {
      // A hidden 3D view keeps no renderer of the scans' textures (finding 7).
      if (t.el.style.display === "none" || !t.canvas.width || !t.canvas.height) { t.view.release(); continue; }
      t.view.draw(t.ctx.getCurrentTexture().createView({ format: srgb }), t.canvas.width, t.canvas.height, planesFor(t, planes), cameraNow(t));
      drawMarker3D(t);
      turnDrawn(t);
      t.repick();
    }
  };
  /** A LOAD fits each 3D view's camera to the scan loaded, from the front (version 1 fitted its 3D view at a load; Slicer's
   *  source was not read for it), one line in the record each; the camera is the core's numbers from then on (finding 6:
   *  "fitted" kept Slicer's default as its numbers). */
  const fit3DTo = (scanBox: { lo: [number, number, number]; hi: [number, number, number] }, by: string, rows?: ReadonlySet<number>) => {
    for (const t of threeD.values()) if (!rows || rows.has(group3D(t))) core.setAppearance(t.cam.id, { fitted: 0, ...fittedCamera([scanBox], aspectOf(t)) }, by);
    draw3D();
  };
  /** WHERE A SCAN OPENED GOES (code critic of Two Studies, finding 4: a scout filled the cross sections, a second study
   *  emptied the first). In a layout of one row: every slice view but a scout view, as before. In two or more rows: a scout
   *  (a scan of one slice) to the scout view of the row showing its study, else to the first scout view showing nothing; any
   *  other scan to the first row whose views show nothing, else the rows showing its study (rows.ts), else every row. */
  const loadTargets = (image: ViewImage): { cells: SliceCell[]; rows?: ReadonlySet<number>; newRow?: boolean } => {
    const cells = layout(layoutId).cells, groups = [...new Set(cells.map((lc) => lc.group ?? 0))].sort((a, b) => a - b);
    const all = [...slices.values()];
    if (groups.length < 2) return { cells: all.filter((c) => !isScoutView(c.name)) };
    // The row's views the layout keeps hidden too (a layout of a pair, layouts.ts cellsKept): a study opened in Two Studies,
    // Simple is in its row's scout, coronal and sagittal views when the full one is chosen (TRACKING-LIST 107).
    const shownCells = cellsKept(layoutId).filter((lc) => lc.kind === "slice").map((lc) => slices.get(lc.view)).filter((c): c is SliceCell => !!c);
    const one = held<ScanData>(image.scan)?.dims.some((d) => d === 1) ?? false;
    const scouts = shownCells.filter((c) => isScoutView(c.name));
    const rowsOfImage = rowsOf(opts.placeOf?.(image.scan), rowViews(), new Set(groups));
    if (one && scouts.length) {
      // The scout view of the row showing its study first, then an empty one (TRACKING-LIST 71: the first empty one put
      // study 1's scout over study 2's row).
      const empty = scouts.find((c) => !c.image && (!rowsOfImage || rowsOfImage.has(c.group))) ?? scouts.find((c) => !c.image);
      const to = scouts.find((c) => rowsOfImage?.has(c.group)) ?? empty;
      if (to) return { cells: [to], rows: new Set<number>() };
      // No scout view for it (both hold a study's scout and its own row is not known): it stays out of the views. A picture
      // through the body never goes into the cross sections of every row (Ron, 2026-12-12, PD-1-Lung-00016: a Siemens
      // localizer opened with its scans filled every cross section and hid both CTs; TRACKING-LIST 88).
      return { cells: [], rows: new Set<number>() };
    }
    const rowCells = (g: number) => shownCells.filter((c) => c.group === g && !isScoutView(c.name));
    // The first empty row as drawn: with the rows swapped (newest on top), the lower group is on top (code critic of the
    // row header, finding 1).
    const emptyRow = (swappedNow() ? [...groups].reverse() : groups).find((g) => rowCells(g).every((c) => !c.image));
    const rows = emptyRow !== undefined ? new Set([emptyRow]) : rowsOfImage ?? new Set(groups);
    // A study into an empty row while another row shows one: which goes on top is decided (drawRowHeads).
    const newRow = emptyRow !== undefined && groups.some((g) => g !== emptyRow && rowCells(g).some((c) => !!c.image));
    return { cells: [...rows].flatMap(rowCells), rows, newRow };
  };
  const cameraPatch = (cam: VtkCamera): Partial<CameraData> => {
    const st = cam.state();
    return { fitted: 0, posR: st.position[0], posA: st.position[1], posS: st.position[2], focR: st.focalPoint[0], focA: st.focalPoint[1], focS: st.focalPoint[2], upR: st.viewUp[0], upA: st.viewUp[1], upS: st.viewUp[2] };
  };
  /** WHAT IS DRAWN IN 3D, as boxes, for Fit (version 1's sceneBounds, LV:1552-1581): the solid look's grids; with none,
   *  the slices shown in 3D; with nothing in 3D at all, the scans of the slice views, as version 1 fell back to (LV:1577-
   *  1579: "fitting to nothing would leave the camera wherever it happened to be"). Ron, 2026-11-24: "nothing is shown"
   *  was said with four segmentations drawn, since only the slices counted. */
  const drawnBoxes = (t?: Cell3D): { lo: [number, number, number]; hi: [number, number, number] }[] => {
    // A 3D VIEW'S OWN (Two Studies, 2026-12-11): what its row draws, and its row's scans.
    const fs = fields3D();
    const boxes = (t ? fieldsFor(t, fs) : fs).map((f) => { const [lo, hi] = f.aabb(); return { lo: [lo[0], lo[1], lo[2]] as [number, number, number], hi: [hi[0], hi[1], hi[2]] as [number, number, number] }; });
    if (boxes.length) return boxes;
    const planes = planeBoxes(t ? planesFor(t, planes3D()) : planes3D());
    if (planes.length) return planes;
    const scans = new Map<string, { lo: [number, number, number]; hi: [number, number, number] }>();
    const g = t ? group3D(t) : undefined, rows = new Set(layout(layoutId).cells.map((lc) => lc.group ?? 0)).size > 1;
    for (const c of slices.values()) {
      if (g !== undefined && rows && c.group !== g) continue; const b = c.image && c.view?.bounds(); if (c.image && b && !scans.has(c.image.scan)) scans.set(c.image.scan, b); }
    return [...scans.values()];
  };
  // NEW PICTURES A SECOND WHILE THE VIEW MOVES (version 1's: render/turn-meter.ts, counted in render/demos/accum-loop.ts
  // :205-226 and :311-317, shown at LV:470-480). A turn is a drag on the camera or a run of the wheel. Each picture is
  // counted when the card has finished it, with the oldest change it is the first to show, the last one of the turn too.
  // The reading is shown a few times a second while it moves and stays after it; nothing is shown for a turn too short
  // (half a second, five pictures) or one put back with Escape; it is taken away when the view's size or what is drawn in
  // 3D changes (version 1: "taken away when the size, the quality or the scene changes").
  const showFps = (t: Cell3D, r: ReturnType<TurnMeter["reading"]>) => {
    if (!t.fps || !r) return;
    t.fps.textContent = `${r.perSecond.toFixed(0)} fps`;
    t.fps.title = `The last turn of the view: ${r.perSecond.toFixed(0)} new pictures a second (${r.pictures} in ${r.seconds.toFixed(1)} s). ` +
      `A movement of the mouse showed after about ${r.followMs.toFixed(0)} ms (1 in 10 after more than ${r.followWorstMs.toFixed(0)} ms); ` +
      `the longest wait between two pictures was ${r.longestGapMs.toFixed(0)} ms.`;
  };
  const clearFps = (t: Cell3D) => { if (t.fps && !t.turn) { t.fps.textContent = ""; t.fps.title = FPS_TITLE; } };
  const turnStart = (t: Cell3D) => { t.turn = { meter: new TurnMeter(), change: null, pending: 0, ending: false, shownAt: 0 }; };
  const turnChanged = (t: Cell3D) => { if (t.turn && t.turn.change === null) t.turn.change = performance.now(); };
  const turnDone = (t: Cell3D, turn: NonNullable<Cell3D["turn"]>) => {
    if (turn.ending && turn.pending === 0 && turn.change === null) { if (t.turn === turn) t.turn = undefined; showFps(t, turn.meter.reading()); }
  };
  const turnDrawn = (t: Cell3D) => {
    // The view's size changed: the last reading no longer says how this view draws.
    const size = `${t.canvas.width}x${t.canvas.height}`;
    if (t.fpsSize !== size) { t.fpsSize = size; clearFps(t); }
    const turn = t.turn;
    if (!turn || turn.change === null) return;
    const at = turn.change;
    turn.change = null;
    turn.pending++;
    void gpu.device.queue.onSubmittedWorkDone().then(() => {
      const now = performance.now();
      turn.meter.picture(at, now);
      turn.pending--;
      if (!turn.ending && t.turn === turn && now - turn.shownAt > 250) { turn.shownAt = now; showFps(t, turn.meter.reading()); }
      turnDone(t, turn);
    });
  };
  /** The turn over: its reading stays once its last picture is finished; `cancelled` (Escape), nothing is said of it. */
  const turnEnd = (t: Cell3D, cancelled = false) => {
    const turn = t.turn;
    if (!turn) return;
    if (cancelled) { t.turn = undefined; return; }
    turn.ending = true;
    turnDone(t, turn);
  };
  const add3D = (name: string) => {
    if (threeD.has(name)) return;
    const { el, canvas } = makeCell(name, name === "1" ? "3D" : `3D ${name}`, "var(--sl-view-3d)");
    el.dataset.cell = name === "1" ? "3D" : `3D-${name}`;
    const ctx = canvas.getContext("webgpu") as unknown as GPUCanvasContext;
    ctx.configure({ device: gpu.device, format, viewFormats: [srgb], alphaMode: "opaque" });
    const placed = core.add(CAMERA.name, { fitted: 0, ...fittedCamera([]) } satisfies CameraData, `view 3D ${name}`, {}, name === "1" ? "3D view" : `3D view ${name}`);
    if (!placed.ok) throw new Error(placed.reason);
    // THE DATA PROBE IN 3D: where the pointer meets a slice shown in 3D, one pick at a time, the latest pointer; picked
    // again after every drawing under a still pointer (finding 10: it went stale).
    let want: { u: number; v: number } | null = null, picking = false, over: { u: number; v: number } | null = null;
    const pickNext = async () => {
      if (picking || !want || !opts.probe) return;
      picking = true;
      const at = want;
      want = null;
      // With the solid look: the first structure drawn on the ray, unless a slice is nearer (core/solid/solid-pick.ts).
      let ras: Vec3 | null, drawn: string[] | undefined;
      const rr = solid.voxel() !== undefined ? t.view.rayAt(at.u, at.v) : undefined;
      if (rr) {
        const sliceMm = await t.view.sliceDistance(at.u, at.v);
        const hit = await pickSolid(solid, rr, sliceMm);
        ras = hit ? hit.ras : sliceMm !== undefined ? [rr.origin[0] + rr.dir[0] * sliceMm, rr.origin[1] + rr.dir[1] * sliceMm, rr.origin[2] + rr.dir[2] * sliceMm] : null;
        drawn = hit?.drawn;
      } else ras = await t.view.pick(at.u, at.v);
      picking = false;
      // The scans of the slices in 3D, without drawing their pictures again (finding 5).
      const images = [...slices.values()].filter((c) => c.view && (placeOf(c)?.in3D ?? 0) === 1).map((c) => c.image).filter((i): i is ViewImage => !!i)
        .filter((i, k, all) => all.findIndex((x) => x.scan === i.scan) === k)
        .map((i) => ({ scan: i.scan, name: opts.images().find((x) => x.scan === i.scan)?.name ?? i.name, layer: "B" as const }));
      if (over) opts.probe.point(ras ? { cell: t.name, ras: [ras[0], ras[1], ras[2]], images, ...(drawn ? { drawn } : {}) } : null);
      if (want) void pickNext();
    };
    // ITS SETTINGS: as the first 3D view's are now (the 3D views are peers, as the slice views; a view added by a layout
    // looks like the one beside it), else Illustration (version 1's start) on the background chosen in Settings.
    const first = threeD.get("1");
    const settled = core.add(VIEW_3D.name, (first ? { ...settingsOf(first) } : { drawing: 1, background: Math.max(0, BG_NAMES.indexOf(background3D())), marker: 0 }) satisfies View3DData,
      `view 3D ${name}`, {}, name === "1" ? "3D view settings" : `3D view ${name} settings`);
    if (!settled.ok) throw new Error(settled.reason);
    const t: Cell3D = { name: el.dataset.cell!, el, canvas, ctx, view: new ThreeDView(gpu, srgb), cam: placed.hold, set: settled.hold, repick: () => { if (over) { want = over; void pickNext(); } } };
    t.view.setScale(quality3D); // the picture quality chosen (one for every 3D view)
    // The orientation marker's own small canvas in the lower left corner (shown when the view's settings say so); the
    // mouse goes through it to the view.
    const marker = document.createElement("canvas");
    marker.className = "sl-3d-marker";
    marker.hidden = true;
    el.append(marker);
    t.marker = marker;
    applySettings3D(t);
    threeD.set(name, t);
    t.view.setFields(fieldsFor(t, fields3D())); // the solid look, if one is drawn (step 6 piece 3a): its row's
    // VERSION 1'S BAR ACROSS THE TOP (render/moduleserver/live-views.ts at the branch v1, LV:1903-1940; Ron, 2026-11-24:
    // "the buttons for center and the 6 cardinal directions in the upper left are missing. Again, just transfer from
    // frozen"): Fit ("Center and fit the view to the data"), then look from R, A, S, L, P, I (Wendy Plesniak's pictures,
    // the letters in the tooltips), then the frames a second of the last turn. Orthographic waits: this camera has no
    // parallel projection yet.
    // AS THE FROZEN APP DRAWS IT (Ron, 2026-11-24, 17:45, on the bar begun after the view's name, with a separate Center
    // button at the right: "why is there an empty space to the left of the bar? You could just take the appearance
    // straight from the frozen version. Same on the right side. the center does not make sense"): one band from the
    // view's left edge to its right, the buttons from the left. NO CENTER BUTTON (Slicer's "Center the view", kept beside
    // Fit until then): Fit centers and fits. The view's name is not drawn over the band. A LONE 3D VIEW SAYS NO NAME, as
    // the frozen app's one view; IN A LAYOUT WITH TWO OR MORE, EACH SAYS ITS OWN ("3D 1", "3D 2") in its band (version
    // 2's own: the frozen app has one 3D view; the critic of this change, finding 4: both named or neither). `place`
    // shows and hides the names with the layout.
    el.querySelector<HTMLElement>(".lv-cell-label")!.hidden = true;
    const bar = document.createElement("div");
    bar.className = "sl-3d-bar";
    // The right button zooms on the view; on its band there is no menu either (the critic, finding 7).
    bar.addEventListener("contextmenu", (e) => e.preventDefault());
    // THE BAND'S LEFT PART (the name, Fit, the six sides, the fps) GIVES WAY IN A NARROW VIEW; THE SETTINGS BUTTON STAYS
    // (the settings plan's critic, finding 9: at the right end it was the first thing a narrow view cut off, with no
    // other way to the settings).
    const left = document.createElement("div");
    left.className = "sl-3d-bar-left";
    const said = document.createElement("span");
    said.className = "sl-3d-name";
    said.textContent = `3D ${name}`;
    said.hidden = true;
    t.said = said;
    left.append(said);
    bar.append(left);
    // A MODULE'S LINE ON THE 3D VIEWS (view-notes.ts): under the band, top left; none, hidden.
    const note = document.createElement("div");
    note.className = "sl-3d-note";
    note.hidden = true;
    el.append(note);
    t.note = note;
    drawNotes();
    const barButton = (icon: IconName, letter: string, title: string, run: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sl-tool sl-3d-bar-btn";
      b.title = title;
      b.setAttribute("aria-label", title);
      // A BOX AROUND THE PICTURE, at every size chosen in Settings, as the frozen app's (a 24 x 22 button around its 20
      // px picture, theme.css :1482 at the branch v1) and as the slice bars' here (.sl-pic-only). Without a picture
      // (icons off), version 1's 20 x 16 box around the letter. (The critic of this change, finding 1: the boxes were
      // the letter's under a larger picture, and at the largest size a press near one's edge went to its neighbor.)
      const pic = iconHtml(icon);
      b.innerHTML = pic || letter;
      if (pic) b.classList.add("sl-pic-only");
      b.addEventListener("click", () => { endRun3(); run(); });
      left.append(b);
    };
    barButton("fit3d", "⤢", "Center and fit the view to the data", () => {
      const c = fitKeepingDirection(cameraNow(t), drawnBoxes(t), aspectOf(t));
      if (!c) { opts.onProblem?.("Nothing to fit the 3D view to: open a scan first."); return; }
      core.setAppearance(t.cam.id, { fitted: 0, ...c }, `${t.name} view: Fit`);
      draw3D();
    });
    const ICON: Record<Side, IconName> = { R: "fromR", A: "fromA", S: "fromS", L: "fromL", P: "fromP", I: "fromI" };
    for (const k of ["R", "A", "S", "L", "P", "I"] as Side[]) {
      barButton(ICON[k], k, `Look from ${LOOK_FROM[k].words} (${k})`, () => {
        core.setAppearance(t.cam.id, { fitted: 0, ...lookFromSide(cameraNow(t), k) }, `${t.name} view: look from ${k}`);
        draw3D();
      });
    }
    t.fps = document.createElement("span");
    t.fps.className = "sl-3d-fps";
    t.fps.title = FPS_TITLE;
    left.append(t.fps);
    // THE VIEW'S SETTINGS, at the band's right end: the slice views' button, the slice views' panel (three-d-settings.ts).
    const choice = (v: number, label: string, tip: string) => ({ value: String(v), label, tip });
    const ownRows = (): SettingRow[] => [
      // THE PICTURE QUALITY (version 1's, on the gear's face: Best, Balanced, Fastest; Balanced the default, Ron 2026-10-15;
      // brought back 2026-12-16 after "only 16fps", D3 of 2026-12-13): one for every 3D view, kept in this browser.
      { id: "quality", label: "Picture quality", tip: "How finely the 3D view is drawn. It stays as chosen while you look and turn.", as: "buttons", everyView: true,
        choices: QUALITIES.map((q) => ({ value: String(q.scale), label: q.label, tip: q.tip })),
        value: () => String(quality3D),
        set: (v) => { setQuality3D(Number(v)); } },
      { id: "look", label: "Look", tip: "How the anatomy looks", as: "buttons",
        choices: [choice(1, "Illustration", "As in an atlas: matte colors, thin dark outlines"), choice(0, "Realistic", "A realistic model: shading and highlights, no outlines")],
        value: () => String(settingsOf(t).drawing),
        set: (v, all) => setSetting3D(t, { drawing: v === "1" ? 1 : 0 }, all, `Look ${v === "1" ? "Illustration" : "Realistic"}`) },
      { id: "background", label: "Background", tip: "What is behind the anatomy (white while a scan is drawn as its brightest value along each line of sight)", as: "menu", advanced: true,
        choices: BG_NAMES.map((n, i) => choice(i, BACKGROUNDS[n].label, n === "light blue" ? "Light blue, darker above (as in 3D Slicer)" : `${BACKGROUNDS[n].label}`)),
        value: () => String(settingsOf(t).background),
        set: (v, all) => { const i = Number(v); if (!BG_NAMES[i]) return; if (all) setBackground3D(BG_NAMES[i]); else setSetting3D(t, { background: i }, false, `${BACKGROUNDS[BG_NAMES[i]].label} background`); } },
      { id: "marker", label: "Orientation marker", tip: "Three arrows in the view's lower left corner: toward the patient's right (R), front (A) and head (S)", as: "check", advanced: true,
        value: () => String(settingsOf(t).marker),
        set: (v, all) => setSetting3D(t, { marker: v === "1" ? 1 : 0 }, all, `Orientation marker ${v === "1" ? "on" : "off"}`) },
    ];
    t.settings = mountThreeDSettings(bar, el, {
      name: () => several3D() ? `3D view (3D ${name})` : "3D view",
      // The views' own lines, then the modules' (a module's line under Advanced goes after the views' there).
      rows: () => { const own = ownRows(), theirs = opts.settings3D?.rows() ?? []; return [...own.filter((r) => !r.advanced), ...theirs.filter((r) => !r.advanced), ...theirs.filter((r) => r.advanced), ...own.filter((r) => r.advanced)]; },
      several: several3D,
      onChange: (cb) => { settingsWatchers.add(cb); const stop = opts.settings3D?.watch(cb); return () => { settingsWatchers.delete(cb); stop?.(); }; },
    }, opts.gearHost);
    el.append(bar);
    // The wheel zooms (Slicer's step, 1.1 to the power 2 a notch, as Steve's port), each event its share by its size, so a
    // trackpad's many small turns do not multiply it (finding 5); a run of turns one line in the record.
    let run3: { g: Drag; timer: number } | undefined;
    const endRun3 = () => { const r = run3; run3 = undefined; if (r) { clearTimeout(r.timer); r.g.end(); turnEnd(t); } };
    // THE MOUSE: one drag on the camera through the core; Escape puts it back.
    canvas.addEventListener("pointerdown", (e) => {
      if (dragging || (e.button !== 0 && e.button !== 1 && e.button !== 2)) return;
      endRun3(); // a wheel run ends first: one drag at a time on the camera (finding 5)
      const box = canvas.getBoundingClientRect();
      const now = cameraNow(t);
      const cam = new VtkCamera([now.posR, now.posA, now.posS], [now.focR, now.focA, now.focS], [now.upR, now.upA, now.upS], 30);
      const g = core.beginDrag(t.cam.id, `${t.name} view: camera`);
      if (!g.ok) return;
      e.preventDefault();
      turnStart(t);
      const inter = new CameraInteractor(cam);
      inter.start(e.button as 0 | 1 | 2, e.clientX - box.left, e.clientY - box.top, box.height, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey });
      const armed = shiftArmed; // a 3D drag leaves the slice views' Shift jump as it was (finding 10)
      follow(t, e, e.button === 1 ? 4 : e.button === 2 ? 2 : 1, "", {
        move: (m) => {
          inter.move(m.clientX - box.left, m.clientY - box.top, box.width, box.height);
          if (g.move(cameraPatch(cam)).ok) { turnChanged(t); draw3D(); }
        },
        end: () => { shiftArmed = armed; inter.end(); g.end(); draw3D(); turnEnd(t); },
        cancel: () => { shiftArmed = armed; inter.end(); g.cancel(); draw3D(); turnEnd(t, true); },
      });
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault()); // the right button zooms; no menu in 3D yet
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (dragging || e.deltaY === 0) return;
      const now = cameraNow(t);
      if (!run3) {
        const g = core.beginDrag(t.cam.id, `${t.name} view: zoom`);
        if (!g.ok) return;
        run3 = { g, timer: 0 };
        turnStart(t); // a run of the wheel is a turn too, as version 1 counted it
      }
      const cam = new VtkCamera([now.posR, now.posA, now.posS], [now.focR, now.focA, now.focS], [now.upR, now.upA, now.upS], 30);
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
      cam.dolly(Math.pow(1.21, -Math.sign(px) * Math.min(1, Math.abs(px) / 100)));
      const r = run3;
      clearTimeout(r.timer);
      if (!r.g.move(cameraPatch(cam)).ok) { run3 = undefined; turnEnd(t, true); return; }
      r.timer = setTimeout(() => { if (run3 === r) endRun3(); }, 400);
      turnChanged(t);
      draw3D();
    }, { passive: false });
    canvas.addEventListener("pointermove", (e) => {
      if (e.buttons !== 0) return;
      const box = canvas.getBoundingClientRect();
      over = want = { u: (e.clientX - box.left) / box.width, v: (e.clientY - box.top) / box.height };
      void pickNext();
    });
    canvas.addEventListener("pointerleave", () => { over = want = null; opts.probe?.point(null); });
  };
  const addSlice = (lc: LayoutCell) => {
    if (slices.has(lc.view)) return;
    const { el, canvas } = makeCell(lc.view, lc.view, `var(${colorVar(lc.view)}, var(--sl-fg-muted))`);
    const ctx = canvas.getContext("webgpu") as unknown as GPUCanvasContext;
    ctx.configure({ device: gpu.device, format, viewFormats: [srgb], alphaMode: "opaque" });
    const placed = core.add(VIEW_PLACE.name, { fitted: 1, centerR: 0, centerA: 0, centerS: 0, fieldOfView: 1, overlayOpacity: 0 } satisfies ViewPlaceData, `view ${lc.view}`, {}, `${lc.view} view`);
    if (!placed.ok) throw new Error(placed.reason);
    const lines = document.createElement("canvas");
    lines.className = "lv-cell-lines";
    lines.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none";
    canvas.after(lines);
    const c: SliceCell = { name: lc.view, el, canvas, ctx, start: preset(ORIENT[lc.orientation ?? "Axial"]), listeners: new Set(), asked: 0, place: placed.hold, lines, overlayAsk: 0, group: lc.group ?? 0 };
    slices.set(c.name, c);
    // THE OVERLAP SWITCH (placed and named in placeOverlap, above), top right of a cross-section view; hidden until it
    // shows part of an overlap of its stack's passes.
    if (!isScoutView(c.name)) {
      const obtn = document.createElement("button");
      obtn.className = "sl-overlap";
      obtn.hidden = true;
      obtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (c.image) opts.flipOverlap?.(c.image.scan);
      });
      obtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.append(obtn);
    }
    // A SCOUT VIEW (Two Studies): its Bars button, bottom right, and a click on a bar (scout-bars.ts). The click is taken
    // before the view's own mouse (the capture phase on its cell), so a bar is never a drag.
    if (isScoutView(c.name)) {
      const btn = document.createElement("button");
      btn.className = "sl-scout-bars";
      btn.textContent = "\u2611 Bars";
      btn.setAttribute("aria-pressed", "true");
      btn.title = "Each acquisition's stretch of the body, drawn on the scout; a click on a bar shows that acquisition in this row's views. Click here to hide or show the bars";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        c.barsHidden = !c.barsHidden;
        btn.setAttribute("aria-pressed", String(!c.barsHidden));
        btn.textContent = `${c.barsHidden ? "\u2610" : "\u2611"} Bars`;
        drawLines(c);
      });
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.append(btn);
      // TIMES FROM THE FIRST PASS: one switch for every row (above); every view's names and every scout's bars written again.
      const tbtn = document.createElement("button");
      tbtn.className = "sl-scout-times";
      tbtn.setAttribute("aria-pressed", "false");
      tbtn.addEventListener("click", (e) => {
        e.stopPropagation();
        fromFirst = !fromFirst;
        for (const x of slices.values()) drawLines(x);
        drawRowHeads();
      });
      tbtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.append(tbtn);
      // A plain press on the picture only: not with Shift, Control, Alt or Command (the view's own drags), not on its bar or
      // its menus (code critic, finding 11); a double-click on a bar does not fill the screen with the scout.
      const onBar = (e: MouseEvent) => {
        if (e.button !== 0 || e.target !== canvas || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !c.bars?.length) return undefined;
        const box = canvas.getBoundingClientRect();
        return barAt(c.bars, e.clientX - box.left, e.clientY - box.top);
      };
      el.addEventListener("pointerdown", (e) => {
        const bar = onBar(e);
        if (!bar) return;
        e.preventDefault();
        e.stopPropagation();
        showPassInRow(c, bar.pass);
        // LINK VIEWS: the other row shows its acquisition covering the same stretch of the body (Ron, 2026-12-13: "the grey
        // bars in the scout views are not linked"). Matched by how much the two stretches overlap against their union along
        // S, the rows' shift applied, so a kidney or bladder acquisition finds its counterpart rather than the long one around
        // it; none below a third.
        if (linked) {
          for (const p of slices.values()) {
            if (p === c || p.group === c.group || !p.bars?.length) continue; // only a view with bars (a one-slice picture of the body) has them
            const dS = shiftBetween(c.group, p.group)[2], lo = bar.pass.lo + dS, hi = bar.pass.hi + dS;
            let best: Pass | undefined, bestFit = 1 / 3, second = 0;
            for (const b of p.bars) {
              const inter = Math.min(hi, b.pass.hi) - Math.max(lo, b.pass.lo), union = Math.max(hi, b.pass.hi) - Math.min(lo, b.pass.lo);
              const fit = union > 0 ? inter / union : 0;
              if (fit > bestFit) { second = Math.max(second, bestFit === 1 / 3 ? 0 : bestFit); bestFit = fit; best = b.pass; }
              else second = Math.max(second, fit);
            }
            // Only a clear match moves the other row: two stretches fitting nearly as well (PD-1-Lung-00011's pelvis, 0.520
            // against 0.514; the critic of 2026-12-13, finding 1) leave it as it is rather than guess.
            if (best && second < 0.85 * bestFit) showPassInRow(p, best);
          }
        }
      }, { capture: true });
      el.addEventListener("dblclick", (e) => { if (onBar(e)) e.stopPropagation(); }, { capture: true });
    }
    // A CROSSING LINE GRABBED (step 4 part 5c): a plain left press within a few pixels of a line moves that view's slice
    // through the point under the pointer, at the crossing both; one drag on each moved view's place in the core, one line
    // in the record each, Escape putting them back. Listened for before the window and level drag, which it then stops.
    // CTRL+ALT WITH A LEFT-DRAG (⌘⌥ on the Mac, where Slicer's Ctrl is ⌘ and a Control-click is a right-click): the other
    // views' planes turned about the crossing (step 4 part 6, Slicer's; turnFrom above).
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !e.altKey || !(e.ctrlKey || e.metaKey) || e.shiftKey || !c.view || dragging) return;
      if (takers.at(-1)?.mode) return;
      // The press is the turn's even where no lines cross: nothing happens then, as in Slicer (finding 6: it fell through
      // to the Ctrl-drag zoom).
      e.preventDefault();
      e.stopImmediatePropagation();
      turnFrom(c, e, "Ctrl+Alt with a drag");
    });
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !c.view || dragging) return;
      if (takers.at(-1)?.mode) return; // Select region (a mode) takes the press first
      const box = canvas.getBoundingClientRect();
      // SLICER'S HANDLES ON THE CROSSING LINES, when its Interaction is on (step 4 part 6; handlesIn below): a rotation
      // handle turns the planes as Ctrl+Alt does; a slice-offset handle moves its slice; the translation handle at the
      // crossing moves every crossing slice through the pointer.
      const hit = handleAt(c, e.clientX - box.left, e.clientY - box.top);
      if (hit?.kind === "rotate") {
        if (!turnFrom(c, e, "its rotation handle")) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        endWheel();
        return;
      }
      const targets = hit?.kind === "offset" ? [hit.t] : hit?.kind === "translate" ? linesIn(c).map((l) => l.t) : linesAt(c, e.clientX - box.left, e.clientY - box.top);
      if (!targets.length) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      endWheel();
      const how = hit ? `its ${hit.kind === "offset" ? "slice-offset" : "translation"} handle` : "its line";
      // Runs on the moved views end BEFORE their drags begin: one drag at a time on a view's place (finding 3: a Shift
      // move, then grabbing the crossing within 0.4 s, moved nothing).
      for (const t of targets) endRuns(t);
      const moving = targets.map((t) => ({ t, g: core.beginDrag(t.place.id, `${t.name} view: slice (${how} dragged in ${c.name})`) }))
        .filter((x): x is { t: SliceCell; g: Drag } => x.g.ok);
      grabbed = { c, targets };
      drawLines(c);
      follow(c, e, 1, "", {
        move: (m) => {
          if (!c.view) return;
          const ras = c.view.viewToRas((m.clientX - box.left) / box.width, (m.clientY - box.top) / box.height);
          for (const { t, g } of moving) {
            if (!t.view) continue;
            t.view.setOffsetMm(dot(t.view.normal(), ras));
            if (g.move({ sliceMm: t.view.offsetMm() }).ok) changed(t);
          }
        },
        end: () => { for (const { t, g } of moving) { g.end(); changed(t); } grabbed = null; drawLines(c); },
        cancel: () => { for (const { t, g } of moving) { g.cancel(); changed(t); } grabbed = null; drawLines(c); },
      });
    });
    // Over a line with no button: the line drawn stronger and the pointer a move cursor. SHIFT WITH A MOVE: every other
    // view's slice through the point under the pointer (a run of moves, one line in the record for each view).
    canvas.addEventListener("pointermove", (e) => {
      if (e.buttons !== 0 || !c.view || dragging) return;
      const box = canvas.getBoundingClientRect();
      if (e.shiftKey) {
        // Only after Shift was pressed since the last drag: a Shift still held from a Shift-drag's pan moves nothing
        // (Slicer's "stuck" modifier, vtkMRMLSliceIntersectionWidget.cxx:829-830, :1470-1474; finding 1).
        if (!shiftArmed) return;
        const ras = c.view.viewToRas((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
        // And the row's views its layout keeps hidden (Two Studies, Simple: its coronal and sagittal; layouts.ts cellsKept), as
        // Slicer jumps every slice node of the view group whatever the layout shows: Link views lines the rows up from them
        // (crossingOf; the critic of 2026-12-16, finding 2).
        const kept = new Set(cellsKept(layoutId).map((lc) => lc.view));
        for (const t of slices.values()) if (t !== c && t.view && (t.el.style.display !== "none" || (kept.has(t.name) && throughBody(t))) && t.group === c.group) slice(t, dot(t.view.normal(), ras), `${t.name} view: slice (Shift in ${c.name})`, "shift");
        return;
      }
      // A mode that takes the presses (Select region): no line offered under the pointer (finding 9).
      hover = { c, x: e.clientX - box.left, y: e.clientY - box.top };
      const hit = takers.at(-1)?.mode ? undefined : handleAt(c, hover.x, hover.y);
      if (hit) {
        canvas.style.cursor = hit.kind === "rotate" ? "grab" : "move";
        grabbed = { c, targets: hit.kind === "translate" ? linesIn(c).map((l) => l.t) : [hit.t] };
        drawLines(c);
        return;
      }
      if (inter.interactive) drawLines(c); // the handles come and go as the pointer nears them
      const targets = takers.at(-1)?.mode ? [] : linesAt(c, e.clientX - box.left, e.clientY - box.top);
      const was = grabbed?.c === c ? grabbed.targets.map((t) => t.name).join() : "";
      grabbed = targets.length ? { c, targets } : grabbed?.c === c ? null : grabbed;
      canvas.style.cursor = targets.length ? "move" : "";
      if (was !== targets.map((t) => t.name).join()) drawLines(c);
    });
    canvas.addEventListener("pointerleave", () => {
      if (hover?.c === c) { hover = null; if (inter.interactive) drawLines(c); }
      if (!dragging) shiftArmed = true;
      if (grabbed?.c === c && !dragging) { grabbed = null; canvas.style.cursor = ""; drawLines(c); }
    });
    // A PLAIN LEFT-DRAG (no key held: Shift or Control with it pan or zoom, below): given to the module that holds it, which
    // begins its drag on the core at the press; each move told with the pointer's way since the last, in the view's
    // pixels, y up, with the size of the image's part of the view (the slice bar on top left out, as Slicer's view is the
    // render window alone: critic 2026-11-17, qa/2026-11-17-step-4-part-1.md finding 6c); the release ends it; Escape
    // cancels it; never left open (`follow`). The scan pressed on is the one dragged, whatever the view shows later
    // (finding 3), and the drag ends if that view is emptied or shows another scan, and is cancelled if the scan is closed
    // (views.forget).
    canvas.addEventListener("pointerdown", (e) => {
      const taker = takers.at(-1);
      if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !taker || !c.image || dragging) return;
      const box = canvas.getBoundingClientRect();
      // The image changed: the overlay where it is drawn at the press, else the one underneath (Slicer's rule,
      // SliceView.layerAt; step 4 part 5).
      const view = c.view;
      const layer = view ? view.layerAt((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height) : "B";
      const image = layer === "F" && c.overlay ? c.overlay : c.image;
      const d = taker.begin({ name: c.name, image, press: view ? { at: { x: e.clientX - box.left, y: e.clientY - box.top }, el: c.el, size: { w: canvas.clientWidth, h: canvas.clientHeight }, toTex: (u, v) => view.viewToTexOf(layer, u, v) } : undefined });
      if (!d) return;
      e.preventDefault();
      endWheel();
      let last = { x: e.clientX, y: e.clientY };
      const size = () => ({ w: canvas.clientWidth, h: Math.max(1, canvas.clientHeight - (c.bar?.el.offsetHeight ?? 0)) });
      follow(c, e, 1, image.scan, {
        move: (m) => {
          const dx = m.clientX - last.x, dy = -(m.clientY - last.y);
          last = { x: m.clientX, y: m.clientY };
          if (dx || dy) { d.move(dx, dy, size()); redrawShowing(image.display); }
        },
        end: () => { d.end(); redrawShowing(image.display); },
        cancel: () => { d.cancel(); redrawShowing(image.display); },
      });
    });
    // PAN AND ZOOM, SLICER'S MOUSE (step 4 part 4; vtkMRMLSliceIntersectionWidget.cxx, the arithmetic in view-place.ts): a
    // right-drag zooms about the view's middle, down zooms in; a middle-drag, or Shift with a left-drag, pans; with no other
    // key, or Option, as Slicer (:199-203, :213-220). OUR OWN: Control with a left-drag zooms too, a Mac's right-click being
    // Control with the left button (the menu takes it so, view-menu-box.ts). Each is one drag on the view's place in the core:
    // one line in the session's record at the release, nothing recorded if nothing changed, Escape back to where it began.
    // A right press zooms only once the pointer has moved more than 2 pixels: a right-click with no movement opens the
    // view's menu instead (Slicer's rule, :235; version 1's allowance for a hand's tremor), never both; the zoom's cursor
    // shows only then (critic 2026-11-18, finding 10). A PAN IS WORKED OUT FROM THE PRESS, not added up move by move, so a
    // hand back where it pressed is exactly where it began and records nothing (finding 1; the same arithmetic, the field of
    // view being fixed while panning).
    canvas.addEventListener("pointerdown", (e) => {
      const zoom = (e.button === 2 || (e.button === 0 && e.ctrlKey)) && !e.shiftKey && !e.metaKey;
      const pan = (e.button === 1 && !e.shiftKey && !e.ctrlKey && !e.metaKey) || (e.button === 0 && e.shiftKey && !e.ctrlKey && !e.metaKey);
      if (!(zoom || pan) || dragging) return;
      endWheel();
      endRuns(c); // a See-through or slice run of this view ends first (finding 6)
      const look = lookNow(c);
      if (!look) return;
      const g = core.beginDrag(c.place.id, `${c.name} view: ${zoom ? "zoom" : "pan"}`, look.seen ? { ...look.seen } : undefined);
      if (!g.ok) return;
      e.preventDefault();
      const press = { x: e.clientX, y: e.clientY };
      const plane = c.view!.plane();
      let at = look.at, going = !zoom;
      if (going) canvas.style.cursor = "grabbing";
      follow(c, e, e.button === 1 ? 4 : e.button === 2 ? 2 : 1, "", {
        move: (m) => {
          const h = canvas.clientHeight || 1;
          if (!going && Math.hypot(m.clientX - press.x, m.clientY - press.y) <= 2) return;
          if (!going) canvas.style.cursor = "ns-resize";
          going = true;
          at = zoom ? zoomDrag(look.at, at, -(m.clientY - press.y), h, look.l) : panBy(look.at, m.clientX - press.x, -(m.clientY - press.y), h, plane);
          // Back where it began (a sideways right-drag zooms by nothing): the place as it began, fitted if it was, so the
          // release records nothing.
          const same = at.centerR === look.at.centerR && at.centerA === look.at.centerA && at.centerS === look.at.centerS && at.fieldOfView === look.at.fieldOfView;
          if (g.move(same ? { ...g.start } : { fitted: 0, ...at }).ok) { draw(c); linkFollow(c); } // Link views follows (Ron, 2026-12-13)
        },
        end: () => { canvas.style.cursor = ""; g.end(); draw(c); },
        cancel: () => { canvas.style.cursor = ""; g.cancel(); draw(c); },
      });
    });
    canvas.addEventListener("pointermove", (e) => {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      pointer = { c, u: (e.clientX - box.left) / box.width, v: (e.clientY - box.top) / box.height };
      probeAt();
    });
    canvas.addEventListener("pointerleave", () => { if (pointer?.c === c) { pointer = null; probeAt(); } });
    // A RIGHT-CLICK WITH NO MOVEMENT OPENS THE VIEW'S MENU (step 4 part 3; Slicer's rule and version 1's, STEP-4.md "Part
    // 3's right button"): the lines the modules give through the core for what is under the pointer (the point, and the
    // image the view draws there). A right-drag opens nothing: it zooms (part 4). The browser's own menu never shows.
    onRightClick(canvas, (cx, cy) => {
      const box = canvas.getBoundingClientRect();
      const u = (cx - box.left) / box.width, v = (cy - box.top) / box.height;
      if (!opts.menu || !c.view || !c.image || !(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return;
      openViewMenu(cx, cy, opts.menu.at({ cell: c.name, ras: c.view.viewToRas(u, v), images: layersOf(c), edited: c.view.layerAt(u, v) }));
    });
    // The wheel moves the slice one step at a time, as today: forward (deltaY < 0) one step down the normal
    // (render/demos/slice-control.ts step(fwd), live-views.ts `cur + stepMm * (fwd ? -1 : 1)`; critic 2026-11-13,
    // finding 4).
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (!c.view) return;
      // Ctrl or ⌘ with the wheel zooms (a trackpad's pinch arrives so); the plain wheel steps the slice.
      if (e.ctrlKey || e.metaKey) { zoomWheel(c, e); return; }
      if (e.deltaY === 0) return;
      c.view.step(e.deltaY < 0 ? -1 : 1);
      slice(c, c.view.offsetMm(), `${c.name} view: slice`);
    }, { passive: false });
    c.bar = mountSliceController(el, c.name, {
      // A scout view names what it shows, a frontal or a lateral picture through the body, not a plane (Ron, 2026-12-12).
      projection: () => {
        if (!isScoutView(c.name) || !c.view || !c.image) return undefined;
        const { ijkToRAS: m, dims } = c.view.scanGrid();
        if (!dims.some((d) => d === 1)) return undefined;
        const f = facing(dims, m);
        return f === "frontal" ? "Frontal" : f === "lateral" ? "Lateral" : undefined;
      },
      orientation: () => {
        const now = c.view?.planeNow() ?? planeOf(placeOf(c) as unknown as Record<string, unknown>) ?? c.start;
        if (c.named && samePlane(c.named.plane, now)) return c.named.name as ReturnType<typeof planeName>;
        return c.view?.orientation() ?? planeName(now);
      },
      offset: () => c.view?.offsetMm() ?? null,
      range: () => c.view?.offsetRange() ?? null,
      setOffset: (mm) => slice(c, mm, `${c.name} view: slice`, "bar"),
      // The handle let go: its run ends, one line in the record per drag of the handle (finding 11).
      offsetDone: () => endRun(`${c.name}|bar`),
      // A See-through slider let go: its run ends, in every view it moved (finding 8).
      layersDone: (all) => { for (const t of all ? [...slices.values()] : [c]) endRun(`${t.name}|see-through`); },
      // The gear's Fit: the view fitted to its scan again, one line in the session's record (if it was not fitted).
      fit: () => {
        if (wheel?.c === c) endWheel();
        core.setAppearance(c.place.id, fittedPlace(c), `${c.name} view: Fit`);
        draw(c);
      },
      setOrientation: (o) => {
        if (o === "reformat") return; // the plane it shows: nothing to change
        if (o !== "axial" && o !== "coronal" && o !== "sagittal") {
          opts.onProblem?.("That plane is not offered yet.");
          return;
        }
        // A STARTING PLANE CHOSEN, NEAR SLICER'S WAY (step 4 part 6; vtkMRMLSliceNode.cxx SetOrientation, :269-291, keeps
        // the SliceToRAS origin, which a pan does not move; here the point the view looks at, pan included): the plane's
        // three directions change and the new slice passes through that point (before
        // part 6 each of the three axes remembered its own slice). One line in the record; an empty view records the
        // plane, its slice through the point its place looked at (none: a scan shown later starts at its middle slice).
        const to = preset(o);
        c.start = to;
        endRuns(c);
        if (c.view) {
          const at = c.view.lookPoint(c.canvas.width / Math.max(1, c.canvas.height));
          c.view.setPlaneTo(to, at[0] * to.normal[0] + at[1] * to.normal[1] + at[2] * to.normal[2]);
          core.setAppearance(c.place.id, { sliceMm: c.view.offsetMm(), ...planeFields(to) }, `${c.name} view: ${o}`);
        } else {
          const through = throughPlaceOf(placeOf(c), to);
          core.setAppearance(c.place.id, { ...planeFields(to), ...(through !== undefined ? { sliceMm: through } : {}) }, `${c.name} view: ${o}`);
        }
        changed(c);
      },
      planeGroups: () => opts.planeGroups?.() ?? [],
      // SLICER'S ROTATE TO VOLUME PLANE (its slice controller, qMRMLSliceControllerWidget.cxx:177, :1966-1977; step 4 part
      // 6): the plane turned to the scan's own slices nearest it, its handedness kept (plane.ts rotateToVolumeAxes), through
      // the point the view looks at; one line in the record. A scan of one slice keeps that slice's plane through the
      // screen (Slicer's forceSlicePlaneToSingleSlice).
      rotateToVolume: () => {
        if (!c.view) { opts.onProblem?.("Rotate to volume plane: this view shows no scan."); return; }
        const { ijkToRAS, dims } = c.view.scanGrid();
        const single = dims.findIndex((d) => d === 1);
        const to = rotateToVolumeAxes(c.view.planeNow(), ijkToRAS, single >= 0 ? single : undefined);
        const at = c.view.lookPoint(c.canvas.width / Math.max(1, c.canvas.height));
        endRuns(c);
        c.view.setPlaneTo(to, at[0] * to.normal[0] + at[1] * to.normal[1] + at[2] * to.normal[2]);
        // On one of the scan's own slices, not between two (Slicer's SnapSliceOffsetToIJK after RotateSliceToLowestVolumeAxes,
        // vtkMRMLSliceLogic.cxx:2714-2715; version 1 snapped every slice move; finding 3).
        c.view.snapToVoxel();
        c.start = to;
        core.setAppearance(c.place.id, { sliceMm: c.view.offsetMm(), ...planeFields(to) }, `${c.name} view: Rotate to volume plane`);
        changed(c);
      },
      // THE SLICE'S 3D BUTTON (version 1's, Wendy Plesniak's picture; Slicer's slice controller's eye): this slice shown in
      // the 3D views, or not, one line in the record.
      in3D: () => (placeOf(c)?.in3D ?? 0) === 1,
      toggle3D: () => {
        const on = (placeOf(c)?.in3D ?? 0) === 1 ? 0 : 1;
        core.setAppearance(c.place.id, { in3D: on }, `${c.name} view: in 3D`);
        // Link views: the paired view of the other row (the same plane within about a degree, as linkFollow pairs them)
        // shows or hides its slice in 3D too (Ron, 2026-12-13: "show the slice in 3d is not linked either").
        if (linked && linkable(c)) {
          const n = c.view!.normal();
          for (const p of slices.values()) {
            if (p === c || p.group === c.group || !linkable(p) || Math.abs(dot(n, p.view!.normal())) < 0.9998) continue;
            if ((placeOf(p)?.in3D ?? 0) !== on) {
              core.setAppearance(p.place.id, { in3D: on }, `${p.name} view: in 3D, linked to ${c.name}`);
              for (const fn of p.listeners) fn(); // its bar's 3D button shows the new state too (Ron, 2026-12-13: "only highlighting the icon that was pressed")
            }
          }
        }
        draw3D();
      },
      // The overlay told only while the view draws it (finding 8: a view emptied under its overlay kept naming it).
      layers: () => ({ images: opts.images().map((i) => ({ id: i.scan, name: i.name })), background: c.image?.scan ?? null, foreground: c.overlayPending ? c.overlayPending.image?.scan ?? null : c.view ? c.overlay?.scan ?? null : null, opacity: placeOf(c)?.overlayOpacity ?? 0 }),
      // THE GEAR'S IMAGE, OVERLAY AND SEE-THROUGH, for this view or every slice view (Ron, 2026-10-01: "either tweaking one
      // or tweaking all"). How strongly the overlay shows is the view's, in the core: a slider moved is one change, recorded
      // when it has rested 0.4 s, as the wheel's zoom.
      setLayers: (change, all) => {
        const targets = all ? [...slices.values()] : [c];
        if (change.background) {
          const image = opts.images().find((i) => i.scan === change.background);
          if (image) void Promise.all(targets.map((t) => showIn(t, image)));
        }
        if (change.foreground !== undefined) {
          const image = change.foreground ? opts.images().find((i) => i.scan === change.foreground) : undefined;
          if (change.foreground && !image) return;
          void Promise.all(targets.map((t) => overlayIn(t, image)));
          // An overlay chosen where none showed starts half strong in EVERY view it goes to, each by its own strength
          // (finding 2: the gear judged by its own view alone, and the others could get it at none).
          if (image) for (const t of targets) if ((placeOf(t)?.overlayOpacity ?? 0) < 0.05) strength(t, 0.5);
        } else if (change.opacity !== undefined) for (const t of targets) strength(t, change.opacity);
      },
      onChange: (cb) => {
        c.listeners.add(cb);
        return () => c.listeners.delete(cb);
      },
    }, opts.gearHost);
    // The bar names the view; the label under it would be covered (today's: hidden once the bar is there).
    (el.querySelector(".lv-cell-label") as HTMLElement).style.display = "none";
  };
  // Red, Yellow and Green always (hidden when the layout leaves them out), so a load always has its views to show in, as
  // Slicer keeps its three slice nodes whatever the layout; then the layout's own.
  // A layout of a pair (Two Studies and its Simple one): the other's views too, hidden (layouts.ts cellsKept).
  for (const lc of [...layout(DEFAULT_LAYOUT).cells, ...cellsKept(layoutId)]) if (lc.kind === "3d") add3D(lc.view); else addSlice(lc);

  // THE BOUNDARY BETWEEN THE VIEWS, DRAGGED (version 1's handle, render/demos/slicer-app.ts at the branch v1, "W2b"; Ron, then:
  // "Having a grab bar allowing to change the border between 3d view and slice viewers would be great"; 2026-11-21, for
  // version 2: "in v1 I can move the partition between the 2d viewers and the 3d viewer"). Kept per layout: a width dragged
  // in Widescreen is not a height in Conventional. A layout with no two-band division (one view, an even grid) has no
  // boundary, and the handle hides. A double-click gives the layout its own back. Move and up are on the window, not the
  // 10-pixel handle (version 1: a webview drops pointer capture).
  const splits = new Map<number, number>(Object.entries(opts.splits ?? {}).map(([k, v]) => [Number(k), v] as [number, number]).filter(([k, v]) => LAYOUTS[k] && Number.isFinite(v)));
  const handle = document.createElement("div");
  handle.className = "sl-view-split";
  handle.setAttribute("role", "separator");
  handle.title = "Drag to resize the views · double-click to restore the layout's own split";
  main.appendChild(handle);
  const placeHandle = (r: DOMRect) => {
    const b = splitBoundary(layoutId);
    if (!b || maximized) { handle.style.display = "none"; return; }
    const at = Math.max(0.1, Math.min(0.9, splits.get(layoutId) ?? b.at));
    handle.dataset.axis = b.axis;
    // Centered on the boundary: the 10-pixel target straddles the seam (version 1).
    handle.style.cssText = b.axis === "row"
      ? `display:block;left:0;width:100%;height:10px;top:${at * r.height - 5}px;cursor:row-resize`
      : `display:block;top:0;height:100%;width:10px;left:${at * r.width - 5}px;cursor:col-resize`;
  };
  let splitDrag = false;
  handle.addEventListener("pointerdown", (e) => {
    if (!splitBoundary(layoutId)) return;
    splitDrag = true;
    try { globalThis.getSelection?.()?.removeAllRanges(); } catch { /* not fatal */ }
    document.body.style.userSelect = "none";
    document.body.style.cursor = splitBoundary(layoutId)?.axis === "row" ? "row-resize" : "col-resize";
    e.preventDefault();
  });
  globalThis.addEventListener("pointermove", (e) => {
    if (!splitDrag || !lastRect) return;
    const b = splitBoundary(layoutId);
    if (!b) return;
    const r = main.getBoundingClientRect();
    const f = b.axis === "row" ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    splits.set(layoutId, Math.max(0.1, Math.min(0.9, f)));
    place(lastRect);
  });
  const endSplit = () => {
    if (!splitDrag) return;
    splitDrag = false;
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    opts.onSplit?.(layoutId, splits.get(layoutId)); // once the drag ends, not at every move
  };
  globalThis.addEventListener("pointerup", endSplit);
  globalThis.addEventListener("pointercancel", endSplit);
  handle.addEventListener("dblclick", () => {
    splits.delete(layoutId);
    if (lastRect) place(lastRect);
    opts.onSplit?.(layoutId, undefined);
  });
  main.addEventListener("dblclick", (e) => {
    // On a view's picture only (its band, its settings and the split handle keep their own clicks).
    if (!(e.target instanceof HTMLCanvasElement)) return;
    const name = [...slices].find(([, c]) => c.el.contains(e.target as Node))?.[0] ?? [...threeD].find(([, t]) => t.el.contains(e.target as Node))?.[0];
    if (!name || !lastRect) return;
    maximized = maximized === name ? undefined : name;
    place(lastRect);
  });

  let lastRect: DOMRect | undefined;
  // A DOUBLE-CLICK ON A VIEW FILLS THE VIEW AREA WITH IT, and another double-click puts the layout back (version 1's
  // toggleMaximize, render/moduleserver/live-views.ts:3938, :4031-4033 at the branch v1; the review of 2026-11-28, finding
  // 2.2). Not a layout of its own: the layout chosen stays, and choosing one ends it.
  let maximized: string | undefined;
  const place = (r: DOMRect) => {
    lastRect = r;
    const all = cellsFor(layoutId, r.width, r.height, 0, 0, splits.get(layoutId));
    if (maximized && !all.some((lc) => lc.view === maximized)) maximized = undefined;
    let cells = maximized ? all.filter((lc) => lc.view === maximized).map((lc) => ({ ...lc, px: { x: 0, y: 0, w: r.width, h: r.height } })) : all;
    // THE HEADER OVER EACH ROW (drawRowHeads): each row's band loses its top HEAD pixels to it; with the rows swapped, each
    // group is drawn in the other's band.
    const withHeads = !maximized && !!layout(layoutId).rowHeads;
    const gs = groupsNow();
    if (withHeads) {
      const bands = new Map(gs.map((g) => {
        const cs = all.filter((lc) => (lc.group ?? 0) === g), y = Math.min(...cs.map((lc) => lc.px.y));
        return [g, { y, h: Math.max(...cs.map((lc) => lc.px.y + lc.px.h)) - y }] as const;
      }));
      const to = (g: number) => bands.get(swappedNow() ? gs[gs.length - 1 - gs.indexOf(g)] : g)!;
      cells = cells.map((lc) => {
        const g = lc.group ?? 0, from = bands.get(g)!, t = to(g), f = from.h > 0 ? Math.max(0, t.h - HEAD) / from.h : 1;
        return { ...lc, px: { ...lc.px, y: t.y + HEAD + (lc.px.y - from.y) * f, h: lc.px.h * f } };
      });
      for (const g of gs) Object.assign(headEl(g).style, { display: "flex", left: "0px", top: `${Math.round(to(g).y)}px`, width: `${Math.round(r.width)}px`, height: `${HEAD}px` });
    }
    for (const [g, el] of heads) if (!withHeads || !gs.includes(g)) el.style.display = "none";
    placeHandle(r);
    if (pointer) { pointer = null; probeAt(); }
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    // The layout's cells shown and sized; every other view hidden, keeping what it shows.
    const inLayout = new Set(cells.map((lc) => lc.view));
    // A view the layout hides closes its gear's panel, pinned or not (critic 2026-11-18, the gear rework, finding 4).
    for (const [name, x] of slices) if (!inLayout.has(name)) { x.el.style.display = "none"; x.bar?.close(); }
    // A 3D view the layout hides closes its settings panel too, pinned or not.
    for (const [name, t] of threeD) if (!inLayout.has(name)) { t.el.style.display = "none"; t.settings?.close(); }
    // Two or more 3D views in the layout: each says its name in its band; a lone one says none. An open settings panel
    // follows (its head's name, "All 3D views").
    // Only when that changed (a resize comes here at every step; the critic of part 1, finding 12).
    const several = several3D();
    for (const t of threeD.values()) if (t.said) t.said.hidden = !several;
    if (several !== wasSeveral3D) {
      wasSeveral3D = several;
      for (const t of threeD.values()) t.settings?.refresh(true);
    }
    for (const lc of cells) {
      const el = lc.kind === "3d" ? threeD.get(lc.view)?.el : slices.get(lc.view)?.el;
      if (!el) continue;
      const x = Math.round(lc.px.x), y = Math.round(lc.px.y), w = Math.round(lc.px.x + lc.px.w) - x, h = Math.round(lc.px.y + lc.px.h) - y;
      Object.assign(el.style, { display: "block", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      const t3 = lc.kind === "3d" ? threeD.get(lc.view) : undefined;
      if (t3) {
        const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
        if (t3.canvas.width !== cw || t3.canvas.height !== ch) { t3.canvas.width = cw; t3.canvas.height = ch; }
        draw3D();
        continue;
      }
      const c = slices.get(lc.view);
      if (!c) continue;
      const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
      if (c.canvas.width !== cw || c.canvas.height !== ch) {
        c.canvas.width = cw;
        c.canvas.height = ch;
      }
      draw(c);
    }
    // The banners go with the layout to the view they belong on (version 1's critic 2026-10-17, finding 5).
    placeBanners();
    drawRowHeads();
  };
  // ── "WORKING…" ACROSS THE TOP OF THE 3D VIEW (version 1's, render/moduleserver/live-views.ts at the branch v1, its banners;
  // Ron, 2026-10-17: "The banner on the 3D view only"; ported 2026-11-22 for the AI segmentations panel, piece 3c, which
  // found that nothing in version 2 hosted the core's work banner, core/frame/working.ts). Every piece of work that may take
  // more than a moment says so here, with its bar and Stop. Where: the 3D view when it is shown, else the first slice view
  // shown (version 1's critic, finding 11: a layout without the 3D view still says what is going on).
  const banners = document.createElement("div"); banners.className = "sl-view-banners";
  const placeBanners = () => {
    const shown = (el: HTMLElement) => el.style.display !== "none" && el.isConnected;
    const host = [...threeD.values()].find((t) => shown(t.el))?.el ?? [...slices.values()].find((c) => shown(c.el))?.el;
    if (host && banners.parentElement !== host) host.appendChild(banners);
  };
  const viewBanner = (opts: WorkBannerOpts) => {
    const el = document.createElement("div"); el.className = "sl-glasses-strip sl-view-banner";
    let cur = opts;
    // UPDATED IN PLACE, not rebuilt (version 1's critic 2026-10-17, findings 1 and 11: a tick replaced Stop under the
    // pointer). The buttons are made again only when the set of actions changes.
    const b = document.createElement("b");
    const bar = document.createElement("span"); bar.className = "sl-view-bar";
    const fill = document.createElement("i"); bar.append(fill);
    const hint = document.createElement("span"); hint.className = "sl-glasses-strip-hint";
    const acts = document.createElement("span"); acts.style.cssText = "display:contents";
    el.append(b, bar, hint, acts);
    let actsKey = "";
    const paint = () => {
      if (b.textContent !== cur.title) b.textContent = cur.title;
      bar.style.display = cur.progress === undefined ? "none" : "";
      bar.classList.toggle("sl-indeterminate", cur.progress === null);
      const w = typeof cur.progress === "number" ? `${Math.round(Math.max(0, Math.min(1, cur.progress)) * 100)}%` : "";
      if (fill.style.width !== w) fill.style.width = w;
      hint.style.display = cur.hint ? "" : "none";
      if (hint.textContent !== (cur.hint ?? "")) hint.textContent = cur.hint ?? "";
      const key = JSON.stringify((cur.actions ?? []).map((a) => [a.label, a.title]));
      if (key !== actsKey) {
        actsKey = key;
        acts.replaceChildren(...(cur.actions ?? []).map((a) => {
          const btn = document.createElement("button"); btn.type = "button"; btn.textContent = a.label; if (a.title) btn.title = a.title;
          // The current action's handler, looked up at the click, so an update need not replace the button.
          btn.addEventListener("click", () => { (cur.actions ?? []).find((x) => x.label === a.label)?.onClick(); btn.blur(); });
          return btn;
        }));
      }
    };
    paint(); placeBanners(); banners.append(el);
    return { update: (o: Partial<WorkBannerOpts>) => { cur = { ...cur, ...o }; paint(); }, close: () => el.remove() };
  };
  setWorkBannerHost((o) => viewBanner(o));
  const stopResize = onResize(place);

  /** A view lets go of what it shows and is cleared to its background, not left showing the last picture. */
  function empty(c: SliceCell) {
    // A drag pressed in this view ends with it (critic 2026-11-17, finding 3); a run of the wheel's zoom too.
    if (dragging?.cell === c.name) dragging.end();
    if (wheel?.c === c) endWheel();
    // Its slice position stays in the core with where it looks, for a scan shown here later (critic 2026-11-18, finding 7:
    // the next scan had got the closed one's pan and zoom but its own middle slice).
    endRuns(c);
    c.lines.getContext("2d")?.clearRect(0, 0, c.lines.width, c.lines.height);
    c.asked++;
    c.view?.close();
    c.view = undefined;
    c.image = undefined;
    // Its slice's lines leave the other views.
    for (const x of slices.values()) drawLines(x);
    const pass = gpu.device.createCommandEncoder();
    pass.beginRenderPass({ colorAttachments: [{ view: c.ctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }] }).end();
    gpu.device.queue.submit([pass.finish()]);
    for (const fn of c.listeners) fn();
    if (pointer?.c === c) probeAt();
  }

  /** Puts `image` in cell `c`: the new view is opened before the old one is let go, so the core never drops a scan
   *  that the cell is about to show again. */
  async function showIn(c: SliceCell, asked: ViewImage, keepPlace = true, by = "a load"): Promise<boolean> {
    if (closed) return false;
    // A VIEW ASKED TO SHOW ANY FRAME OF A SERIES SHOWS THE FRAME CHOSEN, with the series' display (step 7 piece 1; STEP-7.md,
    // R6-1): every path comes here (a scene's views, the openers' first volume, the gear, a Scenes row).
    const chosen = frameChosen(core, asked.scan);
    const image: ViewImage = chosen === asked.scan ? { ...asked, display: drawnWith(core, chosen) ?? asked.display }
      : { scan: chosen, display: drawnWith(core, chosen) ?? asked.display, name: core.nameOf(chosen) ?? asked.name };
    if (c.image?.scan === image.scan && c.view) return true;
    const ask = ++c.asked;
    c.pending = image.scan;
    const view = await SliceView.open(core, gpu, image.scan, image.display, `view ${c.name}`, srgb);
    if (ask === c.asked) c.pending = undefined;
    if (!view) {
      opts.onProblem?.(`${image.name} could not be shown: it is no longer open.`);
      return false;
    }
    if (closed || ask !== c.asked) {
      view.close();
      return false;
    }
    // A drag pressed in this view ends before another scan is shown in it (critic 2026-11-17, finding 3).
    if (dragging?.cell === c.name) dragging.end();
    const old = c.view;
    // ANOTHER SCAN IN THE SAME VIEW keeps the view's place, as today (the composite's background changes; the slice
    // node, its offset and its zoom stay; critic 2026-11-13, finding 5): the orientation and the slice position in mm are
    // carried over, a position outside the new scan brought to its nearest slice. Where the view looks in its plane is the
    // core's place of the view, kept in mm whatever scan it shows (Ron, 2026-11-14, "yes", version 1's way: to be looked at
    // again on the screen now that pan and zoom work); a fitted view fits the new scan.
    // A LOAD (keepPlace false) starts the view where Slicer puts a volume just loaded: the middle voxel, fitted; one line
    // in the record if the view was not fitted.
    // The plane: the core's (any plane, step 4 part 6), else the old view's, else the cell's starting plane; at the slice
    // where Slicer puts a volume just loaded until the core's or the old view's position is put in.
    const kept = placeOf(c);
    view.setPlaneTo(planeOf(kept as unknown as Record<string, unknown>) ?? old?.planeNow() ?? c.start);
    // The slice position is the core's (the view's place, sliceMm), put in at every drawing; a view whose place has none
    // yet carries the old view's.
    if (keepPlace && kept?.sliceMm !== undefined) view.setOffsetMm(kept.sliceMm);
    else if (keepPlace && old) view.setOffsetMm(old.offsetMm());
    // The overlay stays over the new scan (Slicer's composite keeps its foreground when the background changes): the one
    // on its way if one is, else the one drawn (finding 4: the one just replaced came back); the request on its way to the
    // old view is overtaken.
    const fg = c.overlayPending ? c.overlayPending.image : c.overlay;
    if (c.overlayPending) { c.overlayAsk++; c.overlayPending = undefined; }
    let shownFg: ViewImage | undefined;
    if (fg) {
      if (await view.setOverlay(fg.scan, fg.display)) shownFg = fg;
      if (closed || ask !== c.asked) {
        view.close();
        return false;
      }
    }
    // The segmentations open, drawn in the new view as in the old (step 6 piece 2).
    if (opts.segmentations) {
      await view.setSegmentations(segsFor(c));
      if (closed || ask !== c.asked) {
        view.close();
        return false;
      }
    }
    // The overlay named from now, with the view that draws it (finding 6: named before, a press paired it with the old
    // view's grid while the new one was on its way).
    c.overlay = shownFg;
    c.view = view;
    c.image = image;
    // Segmentations opened or closed while the new view was on its way reach it now (critic 2026-11-21, piece 2, finding 5:
    // they went to the old view only, and a closed one stayed drawn and held).
    if (opts.segmentations) void view.setSegmentations(segsFor(c)).then(() => { if (c.view === view) { draw(c); sayCutShort(view); } });
    // An overlay chosen while the new view was on its way goes to the new view (critic 2026-11-18, part 5e, finding 8: it
    // went to the old one and was lost with it).
    // (Set while the await above ran: the type check cannot see it.)
    const pend = c.overlayPending as { image?: ViewImage } | undefined;
    if (pend) { c.overlayPending = undefined; c.overlayAsk++; void overlayIn(c, pend.image); }
    old?.close();
    if (!keepPlace) {
      if (wheel?.c === c) endWheel();
      if (dragging?.cell === c.name) dragging.end();
      endRuns(c);
      core.setAppearance(c.place.id, { ...fittedPlace(c), sliceMm: view.offsetMm(), ...planeFields(view.planeNow()) }, by);
    }
    // A SCOUT VIEW SHOWS ITS SCOUT IN THE SCOUT'S OWN PLANE (critic of TWO-ROWS-PLAN, finding 6: a side view in a coronal
    // view is cut edge-on): a scan of one slice turns the view to the standard plane nearest that slice (front, side or
    // top), Slicer's names and directions (a side view as the sagittal views draw it, front on the left).
    if (isScoutView(c.name)) {
      const { ijkToRAS: m, dims } = view.scanGrid();
      const single = dims.findIndex((d) => d === 1);
      if (single >= 0) {
        // One rule for which way a scout faces (scout-bars.ts facing: the critic of 2026-12-11, finding 14).
        const f = facing(dims, m);
        const to = preset(ORIENT[f === "lateral" ? "Sagittal" : f === "frontal" ? "Coronal" : "Axial"]);
        if (!samePlane(view.planeNow(), to)) {
          const at = [m[3], m[7], m[11]];
          view.setPlaneTo(to, at[0] * to.normal[0] + at[1] * to.normal[1] + at[2] * to.normal[2]);
          view.snapToVoxel();
          c.start = to;
          core.setAppearance(c.place.id, { ...fittedPlace(c), sliceMm: view.offsetMm(), ...planeFields(to) }, `${c.name} view: the scout's own plane`);
        }
      }
    }
    changed(c);
    applyRows();
    opts.onChange?.();
    // A STEP WHILE THE VIEW WAS ON ITS WAY (the critic of piece 2, finding 4): the frame shown now, in place.
    const now = frameChosen(core, image.scan);
    if (now !== image.scan) {
      const display = drawnWith(core, now) ?? image.display;
      void view.swapScan(now, display).then((ok) => { if (ok && c.view === view && view.scan() === now) { c.image = { scan: now, display, name: core.nameOf(now) ?? image.name }; draw(c); for (const l of c.listeners) l(); } });
    }
    return true;
  }

  return {
    takeLeftDrag(taker) {
      // The last to take it has it; giving it back hands it to the one before (critic, finding 4: a placing mode takes it
      // for its time). A drag under way of the one giving it back is cancelled, and the views drawn again.
      if (takers.includes(taker)) throw new Error(`${taker.owner} has taken a slice view's left-drag already.`);
      takers.push(taker);
      return () => {
        const i = takers.indexOf(taker);
        if (i < 0) return;
        if (i === takers.length - 1) dragging?.cancel();
        takers.splice(i, 1);
      };
    },
    cells: () => layout(layoutId).cells.map((lc) => ({ name: lc.kind === "3d" ? (lc.view === "1" ? "3D" : `3D-${lc.view}`) : lc.view, kind: lc.kind, ...(lc.group ? { group: lc.group } : {}) })),
    keptCells: () => cellsKept(layoutId).map((lc) => ({ name: lc.kind === "3d" ? (lc.view === "1" ? "3D" : `3D-${lc.view}`) : lc.view, kind: lc.kind, ...(lc.group ? { group: lc.group } : {}) })),
    layout: () => layoutId,
    linkViews(on) {
      if (!on) { if (linked) { linked = undefined; linkSaid(); } return undefined; }
      if (rowsInLayout() < 2) return "Link views needs a layout of two rows or more";
      const a = crossingOf(0), b = crossingOf(1);
      if (!a || !b) return "Link views needs a scan in each row's three views";
      linked = { shift: [b[0] - a[0], b[1] - a[1], b[2] - a[2]] };
      linkSaid();
      return undefined;
    },
    viewsLinked: () => (linked ? { shift: [...linked.shift] as [number, number, number] } : undefined),
    rowCount: () => rowsInLayout(),
    onLinkChange(fn) { linkListeners.add(fn); return () => linkListeners.delete(fn); },
    onLayoutChange(fn) { layoutListeners.add(fn); return () => layoutListeners.delete(fn); },
    intersections() {
      return { ...inter };
    },
    setIntersections(x) {
      for (const k of ["interactive", "translate", "rotate"] as const) if (typeof x[k] === "boolean") inter[k] = x[k]!;
      addSliceKeys();
      for (const c of slices.values()) drawLines(c);
    },
    setLayout(id) {
      if (!LAYOUTS[id] || id === layoutId || closed) return;
      // Link views goes off by itself, its rows gone (the proposal); not between the two layouts of a pair, whose rows
      // are the same views (Two Studies and its Simple one: TRACKING-LIST 107, "without loosing the configuration").
      const pairSwitch = layout(layoutId).pair === id;
      layoutId = id;
      if (linked && !pairSwitch) { linked = undefined; linkSaid(); }
      maximized = undefined;
      const fresh: SliceCell[] = [];
      for (const lc of cellsKept(id)) {
        if (lc.kind === "3d") { add3D(lc.view); continue; }
        if (!slices.has(lc.view)) { addSlice(lc); fresh.push(slices.get(lc.view)!); }
      }
      if (lastRect) place(lastRect);
      // A view the layout brings for the first time shows the scan the other views show, fitted at its middle slice, as
      // after a load (Slicer shows the scene's background volume in a new slice view).
      // The scan being loaded if a load is under way (finding 7: a layout chosen during one left the new views empty or on
      // the previous scan), else the one the other views show.
      // In a layout of rows, a new view shows its own row's scan (the other row's study is not its row's).
      const shownElsewhere = loading ?? [...slices.values()].find((x) => x.image && !fresh.includes(x))?.image;
      const rowScan = (c: SliceCell) => [...slices.values()].find((x) => x.group === c.group && !fresh.includes(x) && throughBody(x))?.image;
      for (const c of fresh) {
        const img = loading ?? rowScan(c) ?? shownElsewhere; // the scan being loaded first (finding 7 of its critic; 2026-12-16, finding 6)
        if (img) void showIn(c, img, false, `${c.name} view: the layout ${layout(id).name}`);
      }
      scoutsDue = true; // each scout to its own study's row, once (scoutsToRows)
      for (const x of slices.values()) drawLines(x);
      // A 3D view brought in by the layout: a series' other frames made ahead for it (the critic of piece 7, finding 7).
      aheadSoon();
      applyRows();
      opts.onChange?.();
      for (const fn of layoutListeners) fn(); // piece A4: the link switches, shown with two rows or more
    },
    show: (cell, image) => {
      const c = slices.get(cell);
      scoutsDue = false; // a scan put in a view by the person or a scene stays where it is put (scoutsToRows)
      return c ? showIn(c, image) : Promise.resolve(false);
    },
    // A load: each view starts where Slicer puts a volume just loaded (the middle voxel, fitted), as today.
    showEverywhere: async (image) => {
      // A pass of a stack: its stack, in every layout (STACK-PLAN.md; Ron, 2026-12-11, "yes, every layout").
      image = opts.stackOf?.(image.scan) ?? image;
      loading = image;
      try {
        // Not in a scout view (Two Studies): it holds the row's scout, put there by its own toggle (critic of TWO-ROWS-PLAN,
        // finding 10: a scan opened filled both scouts).
        const { cells: to, rows, newRow } = loadTargets(image);
        const ok = (await Promise.all(to.map((c) => showIn(c, image, false)))).every(Boolean);
        if (ok && newRow && layout(layoutId).rowHeads) { orderPending = true; drawRowHeads(); }
        const box = to.find((c) => c.image?.scan === image.scan)?.view?.bounds();
        if (ok && box && rows?.size !== 0) fit3DTo(box, "a load", rows);
        return ok;
      } finally { if (loading === image) loading = undefined; }
    },
    shown: (cell) => slices.get(cell)?.image?.scan ?? null,
    overlay: (cell) => { const c = slices.get(cell); return c?.view ? c.overlay?.scan ?? null : null; },
    solidBytes: () => solid.bytes() + maxLook.bytes() + transferLook.bytes(),
    async prepare(scans, progress) {
      let made = 0;
      for (let i = 0; i < scans.length; i++) {
        if (closed) break;
        // A scan closed meanwhile is no longer given (its last hold gone), and not said.
        const s = core.use(scans[i], "the views (made ready)");
        if (!s) continue;
        progress?.(i, scans.length);
        try {
          if (s.kind === "scan" && await core.texture(s.hold, gpu.device)) made++;
        } finally {
          core.release(s.hold);
        }
      }
      return made;
    },
    forget(scan) {
      // A drag of this scan is cancelled first: the scan is being closed, and the drag's hold would keep it.
      if (dragging?.scan === scan) dragging.cancel();
      // Its projection in 3D lets go of it now too (its hold would keep it), and the 3D views are given their fields again.
      const maxGone = maxLook.forget(scan), transferGone = transferLook.forget(scan);
      if (maxGone || transferGone) refreshSolid();
      // A view still opening this scan stops too (its show sees that it was overtaken and lets go).
      for (const c of slices.values()) if (c.pending === scan) { c.asked++; c.pending = undefined; }
      // An overlay of this scan is taken away; the view keeps what is underneath.
      for (const c of slices.values()) {
        // One on its way stopped, the one drawn left as it is (finding 4); the one drawn taken away if it is this scan.
        if (c.overlayPending?.image?.scan === scan) { c.overlayAsk++; c.overlayPending = undefined; c.view?.cancelOverlayRequest(); changed(c); }
        // The one drawn taken away; one on its way to replace it goes on (finding 6).
        if (c.overlay?.scan === scan) { c.overlay = undefined; c.view?.dropDrawnOverlay(); changed(c); }
      }
      const showing = [...slices.values()].filter((c) => c.image?.scan === scan);
      for (const c of showing) empty(c);
      if (showing.length) { applyRows(); opts.onChange?.(); }
    },
    clear(cell) {
      const c = slices.get(cell);
      if (!c?.image) return;
      empty(c);
      applyRows();
      opts.onChange?.();
    },
    refresh() {
      for (const c of slices.values()) {
        c.view?.refresh();
        draw(c);
      }
    },
    namesChanged() {
      for (const c of slices.values()) drawLines(c);
      drawRowHeads();
    },
    /** Where a scan lies became known (placeOf; main.ts asks the database): the rows taken again. */
    placesChanged() { applyRows(); },
    shownRowName(cell) {
      if (!swappedNow()) return cell;
      const cs = layout(layoutId).cells, lc = cs.find((x) => x.view === cell);
      if (!lc) return cell;
      const gs = groupsNow(), g = lc.group ?? 0, og = gs[gs.length - 1 - gs.indexOf(g)];
      const mine = cs.filter((x) => (x.group ?? 0) === g), theirs = cs.filter((x) => (x.group ?? 0) === og);
      return theirs[mine.indexOf(lc)]?.view ?? cell;
    },
    putRowsInOrder() {
      orderPending = false;
      if (rowsSwapped) { rowsSwapped = false; if (lastRect) place(lastRect); }
    },
    segmentationsChanged() {
      refreshSolid();
      for (const c of slices.values()) {
        const v = c.view;
        if (!v) continue;
        void v.setSegmentations(segsFor(c)).then(() => { if (c.view === v) { draw(c); sayCutShort(v); } });
      }
    },
    forgetSegmentation(segmentation) {
      solid.forget(segmentation);
      refreshSolid();
      for (const c of slices.values()) if (c.view?.segmentations().some((x) => x.segmentation === segmentation)) { c.view.forgetSegmentation(segmentation); draw(c); }
      sayCutShort(); // a segmentation closed is no longer named
    },
    sliceView: (cell) => slices.get(cell)?.view,
    // By the layout's key ("1", "2": threeDViews, restoreCamera) or the cell's name ("3D", "3D-2"; critic 2026-11-19, piece 4a,
    // finding 1: the capture asked by key and got nothing).
    camera: (cell) => { const t = threeD.get(cell) ?? [...threeD.values()].find((x) => x.name === cell); return t ? camOf(t) : undefined; },
    settings3D: (cell) => { const t = threeD.get(cell) ?? [...threeD.values()].find((x) => x.name === cell); return t ? { ...settingsOf(t) } : undefined; },
    restoreSettings3D(cell, settings, by) {
      const t = threeD.get(cell) ?? [...threeD.values()].find((x) => x.name === cell);
      if (!t) return false;
      const r = core.setAppearance(t.set.id, settings as Record<string, unknown>, by);
      if (!r.ok) { opts.onProblem?.(`3D view: ${r.reason}`); return false; }
      return true;
    },
    async time3D(n) {
      const t = [...threeD.values()].find((x) => x.el.style.display !== "none" && x.canvas.width && x.canvas.height);
      if (!t) return undefined;
      const planes = planes3D(), cam = cameraNow(t), ms: number[] = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        t.view.draw(t.ctx.getCurrentTexture().createView({ format: srgb }), t.canvas.width, t.canvas.height, planes, cam);
        await gpu.device.queue.onSubmittedWorkDone();
        ms.push(performance.now() - t0);
      }
      ms.sort((a, b) => a - b);
      return { median: ms[ms.length >> 1], max: ms[ms.length - 1], w: t.canvas.width, h: t.canvas.height };
    },
    shape(cell) {
      const c = slices.get(cell);
      if (!c) return {};
      const now = c.view?.planeNow() ?? planeOf(placeOf(c) as unknown as Record<string, unknown>) ?? c.start;
      const on = c.canvas.width > 0 && c.canvas.height > 0 && c.el.style.display !== "none";
      // The frame as drawn now (a fitted view's center and height are the fit's, not the core's record; finding 6).
      const f = on && c.view && c.image ? c.view.place(c.canvas.width / c.canvas.height) : undefined;
      return {
        ...(on ? { aspect: c.canvas.width / c.canvas.height } : {}),
        ...(f && f.fieldOfView > 0 ? { frame: { centerR: f.centerR, centerA: f.centerA, centerS: f.centerS, fieldOfView: f.fieldOfView } } : {}),
        ...(c.named && samePlane(c.named.plane, now) ? { planeName: c.named.name } : {}),
      };
    },
    threeDViews: () => [...threeD.keys()],
    showOver: (cell, image) => {
      const c = slices.get(cell);
      return c ? overlayIn(c, image ?? undefined) : Promise.resolve(false);
    },
    restorePlace(cell, place, by, name, saved) {
      const c = slices.get(cell);
      if (!c) return false;
      endRuns(c);
      // A SHOWING STILL ON ITS WAY (the layout's own first showing of a new view) is overtaken: the scene's place wins
      // whatever the order of arrival (critic 2026-11-19, piece 3b, finding 6).
      c.asked++;
      c.pending = undefined;
      // VERSION 1'S ZOOM, AT THIS VIEW'S SHAPE (finding 3): with the plane and slice on the view, the saved width and
      // height as version 1 drew them, read back as the core's center and height. A view not on screen (no size yet)
      // keeps the saved height.
      const plane = planeOf(place as unknown as Record<string, unknown>);
      let patch: Partial<ViewPlaceData> = place;
      // On screen only (critic, rerun R1: a never-shown canvas is 300 by 150, and a hidden one keeps its last shape).
      const onScreen = c.el.style.display !== "none" && c.el.clientWidth > 0 && c.el.clientHeight > 0 && c.canvas.width > 0 && c.canvas.height > 0;
      if (saved && c.view && c.image && plane && onScreen && place.centerR !== undefined && place.centerA !== undefined && place.centerS !== undefined) {
        c.view.setPlaneTo(plane, Number.NaN);
        if (place.sliceMm !== undefined) c.view.setOffsetMm(place.sliceMm);
        const q = c.view.placeAsSaved([place.centerR, place.centerA, place.centerS], saved.width, saved.height, c.canvas.width / c.canvas.height);
        if (q.fieldOfView > 0) patch = { ...place, centerR: q.centerR, centerA: q.centerA, centerS: q.centerS, fieldOfView: q.fieldOfView };
      }
      const r = core.setAppearance(c.place.id, patch as Record<string, unknown>, by);
      if (!r.ok) { opts.onProblem?.(`${cell} view: ${r.reason}`); return false; }
      // The plane on the view at once, so its bar names the plane put back, not the one before (it reached the view only
      // at the next drawing).
      const p = planeOf(placeOf(c) as unknown as Record<string, unknown>);
      if (p && c.view) { c.view.setPlaneTo(p, Number.NaN); const pl = placeOf(c); if (pl?.sliceMm !== undefined) c.view.setOffsetMm(pl.sliceMm); }
      c.named = name && p ? { name, plane: p } : undefined;
      changed(c);
      draw(c);
      return true;
    },
    frameTo(lo, hi, through, by) {
      const mid: [number, number, number] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      const at = through ?? mid;
      const extent = (d: readonly number[]) => Math.abs(d[0]) * (hi[0] - lo[0]) + Math.abs(d[1]) * (hi[1] - lo[1]) + Math.abs(d[2]) * (hi[2] - lo[2]);
      for (const c of slices.values()) {
        if (c.el.style.display === "none" || !c.view || !c.canvas.clientWidth || !c.canvas.clientHeight) continue;
        const aspect = c.canvas.clientWidth / c.canvas.clientHeight;
        const { uDir, vDir } = c.view.plane(), n = c.view.normal();
        // Both extents covered, the slack letterboxed (version 1's fitFovToVolume: "Fit both axes"); at least a millimeter.
        const fieldOfView = Math.max(1, extent(vDir), extent(uDir) / aspect);
        // Onto one of the scan's own slices, as version 1's patchNativeOffset snapped it.
        c.view.setOffsetMm(at[0] * n[0] + at[1] * n[1] + at[2] * n[2]);
        c.view.snapToVoxel();
        this.restorePlace(c.name, { fitted: 0, centerR: mid[0], centerA: mid[1], centerS: mid[2], fieldOfView, sliceMm: c.view.offsetMm() }, by);
      }
      for (const [name, t] of threeD) {
        if (t.el.style.display === "none" || !t.canvas.clientWidth || !t.canvas.clientHeight) continue;
        const f = fitKeepingDirection(cameraNow(t), [{ lo, hi }], t.canvas.clientWidth / t.canvas.clientHeight);
        if (f) this.restoreCamera(name, { ...f, fitted: 0 }, by);
      }
    },
    restoreCamera(cell, camera, by) {
      // By the layout's key ("1") or the view's name ("3D"), as `camera` reads it (Merge's review read by name and put back
      // nothing: seen in its trial, 2026-11-26).
      const t = threeD.get(cell) ?? [...threeD.values()].find((x) => x.name === cell);
      if (!t) return false;
      const r = core.setAppearance(t.cam.id, camera as unknown as Record<string, unknown>, by);
      if (!r.ok) { opts.onProblem?.(`3D view: ${r.reason}`); return false; }
      draw3D();
      return true;
    },
    place: (cell) => {
      const c = slices.get(cell);
      return c ? placeOf(c) : undefined;
    },
    picture(o = {}) {
      // EVERY VIEW TAKEN IS DRAWN AND COPIED IN ONE FRAME: a WebGPU canvas's picture can be read only in the task that drew
      // it, so each is drawn again here and copied at once, with its crossing lines over it.
      return new Promise<Blob | null>((resolve) => {
        requestAnimationFrame(() => {
          if (closed) { resolve(null); return; }
          const shown = (el: HTMLElement, cv: HTMLCanvasElement) => el.style.display !== "none" && cv.width > 0 && cv.height > 0;
          const threes = [...threeD.values()].filter((t) => shown(t.el, t.canvas));
          const only3d = !o.slices && threes.length > 0 && planes3D().length > 0;
          const parts: { el: HTMLElement; layers: HTMLCanvasElement[] }[] = [];
          // A view with no scan is in the picture as its background, as on the screen (version 1's; critic 2026-11-20, piece
          // 4c, finding 8).
          for (const c of slices.values()) {
            if (only3d || !shown(c.el, c.canvas)) continue;
            if (c.view) { drawSliceNow(c); drawLines(c); }
            parts.push({ el: c.el, layers: c.view ? [c.canvas, c.lines] : [] });
          }
          if (threes.length) drawAll3D();
          // A 3D view with its orientation marker, when shown, as on the screen.
          for (const t of threes) parts.push({ el: t.el, layers: [t.canvas, ...(t.marker && !t.marker.hidden ? [t.marker] : [])] });
          if (!parts.length) { resolve(null); return; }
          const boxes = parts.map((p) => p.el.getBoundingClientRect());
          const x0 = Math.min(...boxes.map((b) => b.left)), y0 = Math.min(...boxes.map((b) => b.top));
          const x1 = Math.max(...boxes.map((b) => b.right)), y1 = Math.max(...boxes.map((b) => b.bottom));
          const k = Math.min(1, 480 / Math.max(x1 - x0, y1 - y0, 1));
          const out = document.createElement("canvas");
          out.width = Math.max(1, Math.round((x1 - x0) * k));
          out.height = Math.max(1, Math.round((y1 - y0) * k));
          const g = out.getContext("2d")!;
          g.imageSmoothingQuality = "high";
          g.fillStyle = getComputedStyle(main).getPropertyValue("--sl-view-bg").trim() || "#000";
          g.fillRect(0, 0, out.width, out.height);
          for (const p of parts) {
            for (const cv of p.layers) {
              const r = cv.getBoundingClientRect();
              if (r.width > 0 && r.height > 0) g.drawImage(cv, (r.left - x0) * k, (r.top - y0) * k, r.width * k, r.height * k);
            }
          }
          out.toBlob((blob) => resolve(blob), "image/jpeg", 0.85);
          // EVERY VIEW DRAWN AGAIN AT THE NEXT FRAME (TRACKING-LIST 73; seen 2026-12-11 at a save in Three over Three: after
          // their canvases were copied, the views stayed on screen darker and harder, as with a narrow window, while their
          // labels said the window they had; no setting had changed, and a view drawn again was right). Seen, not
          // explained for certain: it looks as if the app's WebKit then shows the copied canvas without its sRGB view's
          // encoding, until it is drawn again.
          for (const c of slices.values()) if (c.view) draw(c);
          if (!dirty.size && threes.length) requestAnimationFrame(() => { if (!closed) drawAll3D(); });
        });
      });
    },
    close() {
      if (closed) return;
      closed = true;
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(aheadTimer);
      stopSegmentationLooks();
      stopFrames();
      stopSolidVersion();
      stopScanList();
      stopMaxRange();
      stopMaxMask();
      stopNotes();
      stopStartingTransfer();
      stopShownUnit();
      setTransferPreviewer(core, undefined);
      clearWarnings("3d:"); clearWarnings("slices:");
      stopResize();
      setWorkBannerHost(null);
      banners.remove();
      for (const el of heads.values()) el.remove();
      endWheel();
      endRuns();
      document.removeEventListener("keydown", onShift, true);
      stopBackground();
      stopSettings3D(); stopLink3D();
      for (const t of threeD.values()) t.settings?.detach();
      for (const t of threeD.values()) { t.view.close(); core.release(t.cam); core.release(t.set); } // finding 10; the settings' entry too
      solid.close();
      maxLook.close();
      transferLook.close();
      for (const c of slices.values()) {
        c.bar?.detach();
        c.view?.close();
        core.release(c.place);
      }
      for (const el of elements) el.remove();
      slices.clear();
    },
  };
}
