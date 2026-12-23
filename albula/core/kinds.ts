// The type registry: every kind of data the core knows, and what each kind declares about itself. Runs in the page.
//
// A kind declares every one of these, with no default, so a test that applies only to some kinds can ask the kind and
// a new kind is never skipped by accident (core/core.test.ts, the kinds test, fails on a kind that leaves one out).

import { colorTables } from "./color-tables.ts";
import { isPlane, planeOf } from "./plane.ts";

export interface Kind<D = unknown> {
  /** The kind's name, as the ledger shows it. */
  readonly name: string;
  /** "pointer": every user gets the core's own object (large data, never changed in place). "copy": every user gets
   *  a frozen copy of its own (small data). Decided by the kind, never by the size of one piece. */
  readonly sharing: "pointer" | "copy";
  /** Can a change make a new version of it? Scans: never (original data is not changed). */
  readonly changeable: boolean;
  /** Is a change to it appearance only (recorded, but no new version, and the data it shows is untouched)? */
  readonly appearance: boolean;
  /** The fields an appearance change may set (empty for kinds that are not appearance). */
  readonly appearanceFields: readonly string[];
  /** THE FIELDS THAT HOLD ONE NUMBER FOR EACH OF SEVERAL THINGS (step 6 piece 1; critic 2026-11-21, step 6 plan round 5,
   *  P10): a segmentation's structures, up to 255 of them, each with its color, visibility and opacity. A list of finite
   *  numbers, set whole by an appearance change as a named number is. Empty for every kind before step 6. */
  readonly appearanceLists: readonly string[];
  /** What is wrong with a value for one of those fields, in words, or nothing: every field is a finite number already
   *  (the core checks that); this says which numbers (critic 2026-11-17, part 2, finding 5). */
  appearanceProblem(field: string, value: number, whole?: Readonly<Record<string, unknown>>): string | undefined;
  /** The same for a list field (every entry a finite number already). */
  appearanceListProblem(field: string, value: readonly number[], whole?: Readonly<Record<string, unknown>>): string | undefined;
  /** Can a slice view draw it? */
  readonly drawable: boolean;
  /** The bytes this piece holds on the page. */
  bytes(data: D): number;
}

const DECLARED = ["name", "sharing", "changeable", "appearance", "appearanceFields", "appearanceLists", "appearanceProblem", "appearanceListProblem", "drawable"] as const;

/** What a kind left out of its declaration, if anything. */
export function undeclared(kind: Partial<Kind>): string[] {
  return DECLARED.filter((k) => kind[k] === undefined || kind[k] === null);
}

export class Registry {
  #kinds = new Map<string, Kind>();

  /** Adds a kind. Refused if it leaves a declaration out or its name is taken. */
  register<D>(kind: Kind<D>): void {
    const missing = undeclared(kind as Kind);
    if (missing.length) throw new Error(`The kind "${kind.name}" does not declare: ${missing.join(", ")}.`);
    if (this.#kinds.has(kind.name)) throw new Error(`A kind named "${kind.name}" is already registered.`);
    this.#kinds.set(kind.name, kind as Kind);
  }

  get(name: string): Kind | undefined {
    return this.#kinds.get(name);
  }

  all(): Kind[] {
    return [...this.#kinds.values()];
  }
}

/** A scan: one volume of a series (one array of its working copy). */
export interface ScanData {
  /** The voxels, in the copy's own type (16-bit for a CT), x fastest. */
  voxels: Int16Array | Uint16Array | Uint8Array | Int8Array | Float32Array | Int32Array | Uint32Array;
  dims: [number, number, number];
  ijkToRAS: number[];
  /** The lowest and highest voxel value, when the reader gathered it (step 4: what a drag of window and level is scaled
   *  by, as Slicer scales it by the volume's scalar range). */
  range?: [number, number];
}

export const SCAN: Kind<ScanData> = {
  name: "scan",
  sharing: "pointer",
  changeable: false,
  appearance: false,
  appearanceFields: [],
  appearanceLists: [],
  appearanceListProblem: () => "it has no lists",
  appearanceProblem: () => "a scan has no appearance of its own",
  drawable: true,
  bytes: (d) => d.voxels.byteLength,
};

/** How a scan is shown: window and level (Steve's scalarVolumeDisplay node); and, since step 4 part 2b (Ron, 2026-11-17),
 *  Slicer's Interpolate and the color table. Appearance only. */
export interface DisplayData {
  window: number;
  level: number;
  /** Slicer's Interpolate (vtkMRMLScalarVolumeDisplayNode Interpolate): 1, the slice resampled linearly (the default);
   *  0, nearest neighbor, voxels as squares. None: 1. */
  interpolate?: number;
  /** The color table, by its place in the version in use of core/color-tables.ts; 0, gray. None: 0. (Which version a
   *  saved scene's number means is recorded with the scene, step 5. Steve's scene model holds the same fact as a reference
   *  to a colorTable node and Interpolate as true or false, steve/render/livescene.ts:873-881; his readers do not read
   *  these two fields.) */
  colorTable?: number;
  /** SLICER'S THRESHOLD (vtkMRMLScalarVolumeDisplayNode ApplyThreshold, LowerThreshold, UpperThreshold; step 4 part 5b,
   *  Ron, 2026-11-18, "A"): on (1), a value outside [thresholdLower, thresholdUpper], ends included, is drawn transparent;
   *  off (0) or none, nothing is. Raw values, before the window. */
  thresholdOn?: number;
  thresholdLower?: number;
  thresholdUpper?: number;
  /** WHAT THE SCAN SHOWS IN 3D, the Scenes list's "In 3D" (step 6 piece 4; version 1's look3D, render/look3d.ts at v1):
   *  1 Off, 2 Volume (the scan drawn see-through through its transfer function, core/volume/transfer-look.ts; 2026-12-16), 3 Solid (the anatomy of its segmentations as solid shapes), 4 the brightest
   *  value along each line of sight (a maximum intensity projection, core/volume/max-look.ts; 2026-12-15, the Scenes list's
   *  Volume on a scan whose modality is PT), with its segmentations shown in 3D drawn solid within it. 0 or none: not
   *  chosen, which is version 1's default, Solid when the scan has a segmentation, else Off. */
  look3D?: number;
  /** HOW THE SCAN IS DRAWN SEE-THROUGH IN 3D, ITS TRANSFER FUNCTION (look3D 2; core/volume/transfer-look.ts; 2026-12-16,
   *  version 1's transferFunction node, render/demos/tf-editor.ts at the branch v1): its colors, a value and its red, green
   *  and blue (0 to 1) for each point, the values rising; its opacity, a value and its opacity (0 to 1) for each point,
   *  the values rising; its light, ambient, diffuse and specular (0 to 1) and shininess (1 to 128). Each absent or empty:
   *  the starting one (core/volume/transfer-start.ts, else the ramp from the window and level). Written by the module that
   *  edits it, through the core; a series in time has one, on its display. */
  transferColors?: number[];
  transferOpacities?: number[];
  transferLight?: number[];
  /** Which of the editing module's named starting curves this one began from, by that module's own number (0 or none:
   *  none); the core does not read it. */
  transferPreset?: number;
  /** PARTS LEFT OUT OF ITS PROJECTION, AS A MODULE CHOSE THEM (2026-12-16; core/volume/max-mask.ts): four whole numbers the
   *  module that offers the choice writes through the core and a saved scene keeps (Ron: "make the scene keep the organ
   *  uptake choice"); the core does not read them. `leaveOut` on (1) or off (0); `leaveOutChoice` the module's choice of
   *  list (0: none, its own default); `leaveOutSet` which items of that list, one bit each (0: none chosen, the list's
   *  default); `leaveOutGrow` the margin in the scan's voxels. */
  leaveOut?: number;
  leaveOutChoice?: number;
  leaveOutSet?: number;
  leaveOutGrow?: number;
}

/** A transfer function's points as stored (DisplayData transferColors, transferOpacities): `per` numbers each, a value
 *  first, the values not falling, the rest from 0 to 1; at least two points, or none. */
function pointsProblem(v: readonly number[], per: number, what: string): string | undefined {
  if (!v.length) return undefined;
  if (v.length % per || v.length < 2 * per) return `a transfer function's ${what} is ${per} numbers for each point, at least two points`;
  for (let i = 0; i < v.length; i += per) {
    if (i && v[i] < v[i - per]) return `a transfer function's ${what} points are in the order of their values`;
    for (let k = 1; k < per; k++) if (!(v[i + k] >= 0 && v[i + k] <= 1)) return `a transfer function's ${what} are from 0 to 1`;
  }
  return undefined;
}

export const DISPLAY: Kind<DisplayData> = {
  name: "display settings",
  sharing: "copy",
  changeable: false,
  appearance: true,
  appearanceFields: ["window", "level", "interpolate", "colorTable", "thresholdOn", "thresholdLower", "thresholdUpper", "look3D", "transferPreset", "leaveOut", "leaveOutChoice", "leaveOutSet", "leaveOutGrow"],
  appearanceLists: ["transferColors", "transferOpacities", "transferLight"],
  appearanceListProblem: (field, v) =>
    field === "transferColors" ? pointsProblem(v, 4, "colors")
    : field === "transferOpacities" ? pointsProblem(v, 2, "opacities")
    : field === "transferLight" ? (!v.length || (v.length === 4 && v.slice(0, 3).every((x) => x >= 0 && x <= 1) && v[3] >= 1 && v[3] <= 128) ? undefined
      : "a transfer function's light is ambient, diffuse and specular from 0 to 1, and shininess from 1 to 128")
    : undefined,
  appearanceProblem: (field, v, whole) =>
    field === "window" ? (v > 0 ? undefined : "the window is above 0")
    : field === "transferPreset" ? (Number.isInteger(v) && v >= 0 ? undefined : "a transfer function's starting curve is a whole number from 0")
    : field === "leaveOut" ? (v === 0 || v === 1 ? undefined : "leaving parts out is on (1) or off (0)")
    : field === "leaveOutChoice" || field === "leaveOutSet" || field === "leaveOutGrow" ? (Number.isInteger(v) && v >= 0 && v < 2 ** 30 ? undefined : "what is left out is told in whole numbers from 0")
    : field === "interpolate" ? (v === 0 || v === 1 ? undefined : "Interpolate is on (1) or off (0)")
    : field === "thresholdOn" ? (v === 0 || v === 1 ? undefined : "the threshold is on (1) or off (0)")
    : field === "look3D" ? ([0, 1, 2, 3, 4].includes(v) ? undefined : "what a scan shows in 3D is not chosen (0), Off (1), Volume (2), Solid (3) or the brightest value along each line of sight (4)")
    : field === "thresholdLower" || field === "thresholdUpper"
    ? (typeof whole?.thresholdLower === "number" && typeof whole?.thresholdUpper === "number" && whole.thresholdLower > whole.thresholdUpper
      ? "the threshold's lower end must not be above its upper end" : undefined)
    : field === "colorTable" ? (Number.isInteger(v) && v >= 0 && v < colorTables().length ? undefined : `the color table is one of the ${colorTables().length} listed`)
    : undefined,
  drawable: false,
  bytes: (d) => JSON.stringify(d).length,
};

/** WHERE A SLICE VIEW LOOKS, IN ITS PLANE (Albula version 2, step 4 part 4, pan and zoom; Ron, 2026-11-18, "go"): Slicer's
 *  slice node keeps a view's field of view in mm and its pan as an offset in the plane's own axes (vtkMRMLSliceNode
 *  FieldOfView and XYZOrigin); version 1 kept the view's center as a point in the patient and its field of view for a view
 *  panned or zoomed (live-views.ts at 200fe11, 1008-1012), and so does this. A view entry per slice
 *  view, held by the views. Appearance only: a pan or a zoom is a change of how things look, one line in the session's
 *  record per drag (Ron, 11-12: "yes, same record, one line per drag"; DECISIONS.md, the 11-11 block, item 7).
 *  - `fitted` 1: the view fits the scan it shows (where Slicer puts a volume just loaded, and the gear's Fit); the other
 *    fields then say where it looked when it was fitted, for the record, and are not drawn. 0: the center and field of
 *    view below.
 *  - `centerR`, `centerA`, `centerS`: the point at the view's middle, the patient's right, anterior, superior, in mm. Only
 *    its part in the view's plane is used; where the plane lies along its normal is the slice position, the view's own.
 *  - `fieldOfView`: mm across the view's height (Slicer's FieldOfView[1]; a wider or narrower window keeps it, as Slicer
 *    keeps it at a resize: vtkMRMLSliceLogic.cxx ResizeSliceNode, :2127-2135). OUR OWN: a fitted view fits again at a
 *    resize, as version 2's views did before pan and zoom; Slicer never refits there.
 *  Kept when another scan is shown in the view (Ron, 2026-11-14, "yes", to be looked at again on the screen now that pan
 *  and zoom work) and when the orientation changes. AT AN ORIENTATION CHANGE SLICER DIFFERS (critic 2026-11-18,
 *  qa/2026-11-18-step-4-part-4.md finding 4): it turns the plane only (vtkMRMLSliceNode.cxx SetOrientation, :269-296),
 *  keeping the pan as an offset in the plane's own axes, so a pan to the side in the axial view becomes a pan to the side
 *  in the sagittal one; here the center is a point in the patient, so the part of a pan that lies across the new plane
 *  (toward the patient's right, for a sagittal view) is not shown there. The field of view is kept the same in both. Steve's scene holds the same facts in his slice view node as sliceToRAS and fieldOfView
 *  (steve/render/livescene.ts:541-559); which form the scene keeps is for scenes (step 5). */
export interface ViewPlaceData {
  fitted: number;
  centerR: number;
  centerA: number;
  centerS: number;
  fieldOfView: number;
  /** HOW STRONGLY THE VIEW'S OVERLAY IS DRAWN, 0 to 1 (step 4 part 5; Slicer's slice composite node's ForegroundOpacity;
   *  the gear's See-through is 1 minus it). Which scan is the overlay is the views', as which scan is underneath. None: 0. */
  overlayOpacity?: number;
  /** WHERE THE SLICE IS (step 4 part 5c, the crosshair): the plane's place along its normal, in mm (the slice bar's
   *  number; Slicer's slice node holds it in its SliceToRAS). Every move of it goes through here: the wheel and the slice
   *  bar (a run of turns, one line in the record when it rests), a dragged crossing line and Shift with a move (one line a
   *  drag or a run), an orientation chosen, a load (Ron, 11-12: a view drag is one line in the record). None: the scan's
   *  middle slice, where Slicer puts a volume just loaded. */
  sliceMm?: number;
  /** THE VIEW'S PLANE, ANY PLANE (step 4 part 6; Ron, 2026-11-18, evening: "make sure the 2D viewers are not hardwired to
   *  orthogonal views along the main axes", "in the core"): the screen's right, the screen's up and the direction through
   *  the screen, in the patient, each of length 1 and at right angles (Slicer's SliceToRAS columns, vtkMRMLSliceNode.h
   *  :28-33; core/plane.ts). sliceMm is the place along this plane's normal. Axial, Sagittal and Coronal are named
   *  starting planes (plane.ts PRESETS); any other is a Reformat. Before part 6, an axis number 0-2 stood here
   *  (`orientation`). None: the view's starting plane, from the layout. */
  rightR?: number; rightA?: number; rightS?: number;
  upR?: number; upA?: number; upS?: number;
  normalR?: number; normalA?: number; normalS?: number;
  /** This slice shown in the 3D view (1) or not (0; none: not), Slicer's slice node's SliceVisible; the slice bar's 3D
   *  button (step 4 part 5e). */
  in3D?: number;
}

/** The nine fields of a slice view's plane (plane.ts planeFields). */
const PLANE_FIELDS = ["rightR", "rightA", "rightS", "upR", "upA", "upS", "normalR", "normalA", "normalS"] as const;

/** A plane is all nine fields or none, its three directions of length 1 and at right angles (to 1e-6: a plane turned by a
 *  drag is made exact again, plane.ts orthonormal). */
function planeProblem(field: string, whole: Readonly<Record<string, unknown>> | undefined): string | undefined {
  if (!whole) return undefined;
  const have = PLANE_FIELDS.filter((k) => typeof whole[k] === "number");
  if (!have.length) return undefined;
  void field; // asked for each of the nine fields; the core says one problem once (core.ts)
  const p = planeOf(whole);
  if (!p) return "a slice view's plane is its right, up and normal, all nine numbers";
  return isPlane(p) ? undefined : "a slice view's plane has three directions of length 1, at right angles to each other";
}

export const VIEW_PLACE: Kind<ViewPlaceData> = {
  name: "slice view",
  sharing: "copy",
  changeable: false,
  appearance: true,
  appearanceFields: ["fitted", "centerR", "centerA", "centerS", "fieldOfView", "overlayOpacity", "sliceMm", "in3D", ...PLANE_FIELDS],
  appearanceLists: [],
  appearanceListProblem: () => "it has no lists",
  appearanceProblem: (field, v, whole) =>
    field === "fitted" ? (v === 0 || v === 1 ? undefined : "fitted is yes (1) or no (0)")
    : field === "overlayOpacity" ? (v >= 0 && v <= 1 ? undefined : "the overlay's strength is from 0 to 1")
    : field === "in3D" ? (v === 0 || v === 1 ? undefined : "shown in 3D is yes (1) or no (0)")
    : field === "fieldOfView" ? (v > 0 ? undefined : "the field of view is above 0 mm")
    : (PLANE_FIELDS as readonly string[]).includes(field) ? planeProblem(field, whole)
    : undefined,
  drawable: false,
  bytes: (d) => JSON.stringify(d).length,
};

/** WHERE THE 3D VIEW LOOKS FROM (step 4 part 5e): Slicer's camera node (vtkMRMLCameraNode: position, focal point, view
 *  up; its view angle 30 degrees), one entry per 3D view, held by the views. Appearance only: a rotation, pan or zoom is
 *  one line in the session's record per drag (Ron, 11-12: "yes, same record, one line per drag").
 *  - `fitted` 1: the camera looks at what the 3D view shows from the front, the whole of it in view (Slicer's default
 *    direction, from anterior with superior up); the other fields then say where it looked when last
 *    drawn, for the record, and are not drawn. 0: the camera below.
 *  - `posR`, `posA`, `posS`: where the camera is; `focR`, `focA`, `focS`: the point it looks at; `upR`, `upA`, `upS`: up
 *    on the screen (patient right, anterior, superior, mm). */
export interface CameraData {
  fitted: number;
  posR: number; posA: number; posS: number;
  focR: number; focA: number; focS: number;
  upR: number; upA: number; upS: number;
}

export const CAMERA: Kind<CameraData> = {
  name: "3D view",
  sharing: "copy",
  changeable: false,
  appearance: true,
  appearanceFields: ["fitted", "posR", "posA", "posS", "focR", "focA", "focS", "upR", "upA", "upS"],
  appearanceLists: [],
  appearanceListProblem: () => "it has no lists",
  appearanceProblem: (field, v, whole) => {
    if (field === "fitted") return v === 0 || v === 1 ? undefined : "fitted is yes (1) or no (0)";
    const w = whole as Partial<CameraData> | undefined;
    if (w && field.startsWith("up") && typeof w.upR === "number" && typeof w.upA === "number" && typeof w.upS === "number" && Math.hypot(w.upR, w.upA, w.upS) === 0) return "up on the screen is a direction, not zero";
    if (w && (field.startsWith("pos") || field.startsWith("foc")) && [w.posR, w.posA, w.posS, w.focR, w.focA, w.focS].every((x) => typeof x === "number") &&
      w.posR === w.focR && w.posA === w.focA && w.posS === w.focS) return "the camera is not at the point it looks at";
    // Up on the screen not along the direction looked in (critic 2026-11-18, part 5e, finding 10).
    if (w && [w.posR, w.posA, w.posS, w.focR, w.focA, w.focS, w.upR, w.upA, w.upS].every((x) => typeof x === "number")) {
      const d = [w.focR! - w.posR!, w.focA! - w.posA!, w.focS! - w.posS!], u = [w.upR!, w.upA!, w.upS!];
      const c = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      const dl = Math.hypot(d[0], d[1], d[2]), ul = Math.hypot(u[0], u[1], u[2]);
      if (dl > 0 && ul > 0 && Math.hypot(c[0], c[1], c[2]) < 1e-9 * dl * ul) return "up on the screen is not the direction looked in";
    }
    return undefined;
  },
  drawable: false,
  bytes: (d) => JSON.stringify(d).length,
};

/** HOW A 3D VIEW SHOWS WHAT IT SHOWS (step 6 piece 3b-2a, 2026-11-24): Slicer's view node, which it keeps beside the
 *  camera's (vtkMRMLViewNode and vtkMRMLCameraNode; a saved scene's "view" node of kind 3d beside its "camera" node), one
 *  entry per 3D view, held by the views. Appearance only: a change is one line in the session's record.
 *  Set in the view's settings panel (core/views/three-d-settings.ts).
 *  - `drawing` 1: Illustration, the anatomy as in an atlas (matte colors, a thin dark outline where one structure passes
 *    in front of another); 0: Realistic (shading and highlights, no outlines). Version 1's `drawingLook`.
 *  - `background`: 0 light blue (Slicer's gradient), 1 black, 2 white: core/background.ts's three, in its order.
 *  - `marker` 1: the orientation marker is shown in the view's lower left corner (three arrows: the patient's right,
 *    front and head; core/views/orientation-marker.ts; Slicer's OrientationMarkerType "axes"); 0: not (piece 3b-2c). */
export interface View3DData {
  drawing: number;
  background: number;
  marker: number;
}

export const VIEW_3D: Kind<View3DData> = {
  name: "3D view settings",
  sharing: "copy",
  changeable: false,
  appearance: true,
  appearanceFields: ["drawing", "background", "marker"],
  appearanceLists: [],
  appearanceListProblem: () => "it has no lists",
  appearanceProblem: (field, v) =>
    field === "drawing" ? (v === 0 || v === 1 ? undefined : "the look is Illustration (1) or Realistic (0)")
    : field === "background" ? (v === 0 || v === 1 || v === 2 ? undefined : "the background is light blue (0), black (1) or white (2)")
    : field === "marker" ? (v === 0 || v === 1 ? undefined : "the orientation marker is shown (1) or not (0)")
    : undefined,
  drawable: false,
  bytes: (d) => JSON.stringify(d).length,
};

/** A SEGMENTATION (step 6 piece 1; STEP-6.md, "Where segmentations live in the code"): its label maps on the grid of the
 *  scan it belongs to (version 1 placed every segmentation on its scan's grid: logic/readers/dicom-seg.ts, as the scene's
 *  one file does, database/server/seg-worker.ts), and for each structure its number in the maps and its name, as plain
 *  data without meaning. Nothing medical: a structure's codes, its place in the anatomy tree and the color scheme are the
 *  Segmentations module's (round 5, P5). Never changed in place: Merge makes a new one (the editor, step 8, will change
 *  them).
 *  - `voxels`: the first label map, one structure number per voxel, 0 none; `layers`: every label map, `voxels` first.
 *    Where structures overlap, a voxel claimed a second time is in the next map, so nothing is lost (seg-worker.ts; none
 *    of the 118 saved segmentations overlaps, surveyed 2026-11-20).
 *  - `scan`: the core's entry of the scan it lies on (its grid is that scan's `dims` and `ijkToRAS`, copied here).
 *  - `structures`: each structure, in the order its display's lists follow. */
export interface SegmentationData {
  voxels: Uint8Array;
  layers: readonly Uint8Array[];
  dims: [number, number, number];
  ijkToRAS: number[];
  scan: string;
  structures: readonly { value: number; name: string }[];
}

export const SEGMENTATION: Kind<SegmentationData> = {
  name: "segmentation",
  sharing: "pointer",
  // Changeable since step 6 piece 4: its structures' names, with the same labels (New term…); a new version each time,
  // the labels shared (a pointer kind). Its labels themselves cannot be changed yet (core.ts change; the editor, step 8).
  changeable: true,
  appearance: false,
  appearanceFields: [],
  appearanceLists: [],
  appearanceListProblem: () => "it has no lists",
  appearanceProblem: () => "a segmentation's look is its display's",
  // Drawn in the slice views from piece 2 (STEP-6.md): its labels on the card, one byte a voxel (core.ts texture).
  drawable: true,
  bytes: (d) => d.layers.reduce((n, l) => n + l.byteLength, 0),
};

/** HOW A SEGMENTATION IS SHOWN (step 6 piece 1): what a saved scene puts back for it (version 1's segmentation node:
 *  `visible`, `visible3D`, `opacity`, and each segment's `color`, `visible`, `opacity`). Appearance only: a change is
 *  recorded, never a version, and the labels are untouched (Ron: "Leave the data, modulate the appearance").
 *  - `visible` 1 or 0: shown in the slice views; `visible3D` 1 or 0: in the 3D view; `opacity` 0 to 1, the whole.
 *  - `colors`: red, green and blue, 0 to 1, three numbers for each structure in the segmentation's order;
 *    `structureVisible` 1 or 0 and `structureOpacity` 0 to 1, one number for each. */
export interface SegmentationDisplayData {
  visible: number;
  visible3D: number;
  opacity: number;
  colors: number[];
  structureVisible: number[];
  structureOpacity: number[];
  /** ITS PLACE IN THE DRAWING ORDER among the segmentations of its scan, 0 at the back (step 6 piece 4; version 1's
   *  zOrder): the Scenes list shows them in it and a drag changes it. Set by the Segmentations module when one opens. */
  order?: number;
  /** A FOLDED GROUP DRAWN IN ONE COLOR (step 6 piece 4; version 1's mergedGroups, render/livescene.ts at v1): for each
   *  structure, three numbers from 0 to 1, the color of the folded group it is drawn in, or -1 three times for its own.
   *  Appearance only: each structure keeps its own color in `colors`. None: every structure in its own. */
  foldColors?: number[];
  /** HOW EACH STRUCTURE TAKES THE LIGHT IN 3D (step 6 piece 3b; version 1's finishes, Michael Halle's tissue palettes): seven
   *  numbers a structure, its surface's roughness, index of refraction, clear coat, coat roughness, sheen, subsurface and
   *  metallic (each 0 to 1 but the index, 1 to 3), or -1 seven times: lit as every structure is. Plain numbers: which
   *  structure has which is the Segmentations module's. None: every structure lit alike. */
  finishes?: number[];
  /** EACH STRUCTURE IN THE SLICES AND IN 3D ON ITS OWN (2026-12-13; DECISIONS.md, "[2D] and [3D] on every row of All
   *  structures"): 1 or 0 for each structure, beside `structureVisible`, which stays the structure's switch for both (its
   *  eye). Slicer's precedent: a segment's Visible, then Visible2DFill / Visible2DOutline and Visible3D
   *  (Libs/MRML/Core/vtkMRMLSegmentationDisplayNode.h:51-54), a segment drawn in 3D when the display node, the segment and
   *  its 3D switch all say so (Modules/Loadable/Segmentations/MRMLDM/vtkMRMLSegmentationsDisplayableManager3D.cxx:543), in
   *  2D likewise (vtkMRMLSegmentationsDisplayableManager2D.cxx:804-808). Albula's one 2D switch covers fill and outline.
   *  None: 1 for every structure, so every display made before is drawn as it was. Read through `structureIn2D` and
   *  `structureIn3D`. */
  structureVisible2D?: number[];
  structureVisible3D?: number[];
}

/** The switches `structureIn2D` and `structureIn3D` read (a display of the kind above; written out, not named, so the core's
 *  count of medical words does not grow: core/medical-words.test.ts). */
type Switches = { visible: number; visible3D: number; structureVisible: number[]; structureVisible2D?: number[]; structureVisible3D?: number[] };
/** Whether structure `i` (its place in the lists) is drawn in the slice views: the segmentation shown there, the structure
 *  shown, and its own 2D switch on (none: on). */
export function structureIn2D(d: Switches, i: number): boolean {
  return d.visible === 1 && d.structureVisible[i] === 1 && (d.structureVisible2D?.[i] ?? 1) === 1;
}
/** Whether structure `i` is drawn in the 3D views: the segmentation shown in 3D, the structure shown, its own 3D switch on. */
export function structureIn3D(d: Switches, i: number): boolean {
  return d.visible3D === 1 && d.structureVisible[i] === 1 && (d.structureVisible3D?.[i] ?? 1) === 1;
}

const unit = (v: number) => v >= 0 && v <= 1;
export const SEGMENTATION_DISPLAY: Kind<SegmentationDisplayData> = {
  name: "segmentation display",
  sharing: "copy",
  changeable: false,
  appearance: true,
  appearanceFields: ["visible", "visible3D", "opacity", "order"],
  appearanceLists: ["colors", "structureVisible", "structureOpacity", "foldColors", "finishes", "structureVisible2D", "structureVisible3D"],
  appearanceProblem: (field, v) =>
    field === "visible" || field === "visible3D" ? (v === 0 || v === 1 ? undefined : "shown is yes (1) or no (0)")
    : field === "opacity" ? (unit(v) ? undefined : "the opacity is from 0 to 1")
    : field === "order" ? (Number.isInteger(v) && v >= 0 ? undefined : "a place in the drawing order is a whole number from 0")
    : undefined,
  appearanceListProblem: (field, v, whole) => {
    if (field === "foldColors") {
      const n = (whole as Partial<SegmentationDisplayData> | undefined)?.structureVisible?.length;
      if (n !== undefined && v.length !== 3 * n) return "a folded group's color is three numbers for each structure";
      for (let i = 0; i < v.length; i += 3) {
        const c = [v[i], v[i + 1], v[i + 2]];
        if (!(c.every((x) => x === -1) || c.every(unit))) return "a folded group's color is from 0 to 1, or -1 for the structure's own";
      }
      return undefined;
    }
    if (field === "finishes") {
      const n = (whole as Partial<SegmentationDisplayData> | undefined)?.structureVisible?.length;
      if (n !== undefined && v.length !== 7 * n) return "a finish is seven numbers for each structure";
      for (let i = 0; i < v.length; i += 7) {
        const f = v.slice(i, i + 7);
        if (!(f.every((x) => x === -1) || (f.every((x, k) => k === 1 ? x >= 1 && x <= 3 : unit(x))))) return "a finish's numbers are from 0 to 1 (its index of refraction from 1 to 3), or -1 seven times for none";
      }
      return undefined;
    }
    if (field === "structureVisible2D" || field === "structureVisible3D") {
      const n = (whole as { structureVisible?: number[] } | undefined)?.structureVisible?.length;
      if (!v.every((x) => x === 0 || x === 1)) return "a structure is shown in the slices or in 3D (1) or not (0)";
      if (n !== undefined && v.length !== n) return "each structure has one switch for the slices and one for 3D";
      return undefined;
    }
    if (field === "colors" && !v.every(unit)) return "a color's red, green and blue are from 0 to 1";
    if (field === "structureVisible" && !v.every((x) => x === 0 || x === 1)) return "a structure is shown (1) or not (0)";
    if (field === "structureOpacity" && !v.every(unit)) return "a structure's opacity is from 0 to 1";
    // The three lists agree: three colors and one of each other number for each structure.
    const w = whole as Partial<SegmentationDisplayData> | undefined, n = w?.structureVisible?.length;
    if (w && n !== undefined && (w.structureOpacity?.length !== n || w.colors?.length !== 3 * n)) return "each structure has one color (three numbers), one visibility and one opacity";
    // The optional lists agree too (critic 2026-11-22, piece 3b-1a, finding 5).
    if (w && n !== undefined && w.foldColors !== undefined && w.foldColors.length !== 3 * n) return "a folded group's color is three numbers for each structure";
    if (w && n !== undefined && w.finishes !== undefined && w.finishes.length !== 7 * n) return "a finish is seven numbers for each structure";
    return undefined;
  },
  drawable: false,
  bytes: (d) => JSON.stringify(d).length,
};

/** THE INFORMATION ABOUT A SERIES IN TIME (step 7 piece 1; Ron, 2026-11-26, about 19:00, a series in time kept in the core,
 *  one writer, the others read; 2026-11-27: "information about the series"; STEP-7.md, "The design"): which scans are its
 *  frames, in order, with each frame's index value and time, and which segmentation goes with which frame. Made and
 *  changed by the Sequences module only; read by the views, the lists and Load / Save through core/series-info.ts. Plain
 *  data with no meaning here: the rate per minute and the attached series are a number and a list of names, kept because
 *  Load / Save writes them into version 1's sequence node and asks no module (STEP-7.md, R3-11).
 *  - `frames`: the core's scan entries, in the series' order; `indexValues`: each one's index value ("250"); `times`: each
 *    one's time in seconds from the first, or null when the scanner did not say it.
 *  - `indexName`, `indexUnit`, `indexType`: what the index is ("time", "ms", "numeric"), as version 1's sequence node.
 *  - `bpm`: the heart rate the scanner gave, or none.
 *  - `companions`: each a name and its members, each member a segmentation entry and the index value of its frame.
 *  - `documents`: the attached series (the ECG pictures), each by its series id and name, as version 1's sequence node kept
 *    them for a scene; written by a later change.
 *  - `player`: the entry of its player. */
export interface SeriesInfoData {
  frames: readonly string[];
  indexValues: readonly string[];
  times: readonly (number | null)[];
  indexName: string;
  indexUnit: string;
  indexType: string;
  bpm?: number;
  companions: readonly { name: string; members: readonly { index: string; segmentation: string }[] }[];
  documents: readonly { series: string; name: string }[];
  player: string;
}

export const SERIES_INFO: Kind<SeriesInfoData> = {
  name: "series information",
  sharing: "copy",
  changeable: true,
  appearance: false,
  appearanceFields: [],
  appearanceLists: [],
  appearanceListProblem: () => "it has no lists",
  appearanceProblem: () => "a series' information has no appearance; its player has",
  drawable: false,
  bytes: (d) => JSON.stringify(d).length,
};

/** A SERIES' PLAYER (step 7 piece 1; version 1's sequence browser): the frame chosen and how it plays. Appearance only,
 *  numbers only. Written by the transport (the Sequences module), a scene's opening (Load / Save) and, at step 9, the
 *  diffusion module (`offered`), every write recorded.
 *  - `frame`: the frame shown, from 0; `frames`: how many the series has, written once by the Sequences module when it
 *    makes the player (a series' frames never change; it is the only writer of `frames`, which the kind cannot enforce,
 *    since a kind sees only the values it is given: the critic of piece 1, finding 4); a frame beyond them is refused, and
 *    so are fewer frames than the frame shown needs.
 *  - `playing` 1 or 0; `speed`: frames a second, above 0 and up to 30 (version 1's transport; 4 by Ron's word of 9-25);
 *    `realTime` 1 or 0: at the times the scanner gave; `looped` 1 or 0 (kept, as version 1 kept it; it always loops).
 *  - `offered` 1 or 0: offered in the transport (0 for a series a module plays itself, version 1's transport "hidden"). */
export interface SeriesPlayerData {
  frame: number;
  frames: number;
  playing: number;
  speed: number;
  realTime: number;
  looped: number;
  offered: number;
}

const yesNo = (v: number) => v === 0 || v === 1;
export const SERIES_PLAYER: Kind<SeriesPlayerData> = {
  name: "series player",
  sharing: "copy",
  changeable: false,
  appearance: true,
  appearanceFields: ["frame", "frames", "playing", "speed", "realTime", "looped", "offered"],
  appearanceLists: [],
  appearanceListProblem: () => "it has no lists",
  appearanceProblem: (field, v, whole) =>
    field === "frame" ? (Number.isInteger(v) && v >= 0 && (typeof whole?.frames !== "number" || v < whole.frames) ? undefined : `the frame chosen is one of the series' ${typeof whole?.frames === "number" ? whole.frames : ""} frames, counted from 0`.replace("  ", " "))
    : field === "frames" ? (!(Number.isInteger(v) && v >= 1) ? "a series has one frame or more"
      // Not fewer than the frame shown needs (the review of 2026-11-28, core, finding 13: frame 7 of 2 was taken).
      : typeof whole?.frame === "number" && whole.frame >= v ? `the frame shown, ${whole.frame}, is not among ${v} frames` : undefined)
    : field === "speed" ? (v > 0 && v <= 30 ? undefined : "the speed is above 0 and up to 30 frames a second")
    : field === "playing" || field === "realTime" || field === "looped" || field === "offered" ? (yesNo(v) ? undefined : `${field} is yes (1) or no (0)`)
    : undefined,
  drawable: false,
  bytes: (d) => JSON.stringify(d).length,
};

/** The registry with the kinds the app knows. Tests add their own kind to a registry of their own. */
export function standardRegistry(): Registry {
  const r = new Registry();
  r.register(SCAN);
  r.register(DISPLAY);
  r.register(VIEW_PLACE);
  r.register(CAMERA);
  r.register(VIEW_3D);
  r.register(SEGMENTATION);
  r.register(SEGMENTATION_DISPLAY);
  r.register(SERIES_INFO);
  r.register(SERIES_PLAYER);
  return r;
}
