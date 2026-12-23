// VERSION 1'S SCENE PROFILE, CARRIED OVER (Albula version 2, step 5 piece 1; Ron, 2026-11-18: "Don't reinvent the wheel.
// Use v1 code whereever it is meaningful"): `logic/scene/profile.ts` at the branch v1 (2f03a08, unchanged on albula-dev),
// what a saved scene may contain, as data, read by the checker carried beside it (scene-check.ts). Changed from version
// 1's file, and only this: form 3 (`albula-scene/3`, scene-form.ts) is among the profiles read; its header (this) and the
// structure-file writer (toStructureFile, for the sync with Steve's validator, which stays in version 1's file) left out;
// "millimetres" spelled the American way, as everything a person reads (layouts.ts did the same in its carried copy).
// Version 1's header, as it was, but for the workspace paths, named in words:
//
// THE ALBULA SCENE PROFILE, albula-scene/2 (version 1 still read) -- what a saved scene may contain, as data, so the
// checker (check.ts), the writer (write.ts) and the loader read one definition and cannot drift.
//
// Steve Pieper's mrson core (github.com/pieper/mrson, structure/mrson-core.struct.json, 2026-08-03)
// holds thirteen node types in a closed union. Albula's scene needs three more and a handful of
// fields on the core's types (version 1's scene design, section 4). Under his governance new data enters
// through a profile, named and versioned, that a scene declares in `extensionsUsed`; how a profile
// adds a TYPE his validator accepts is asked of him (2026-09-20) -- until then this is Albula's
// own checker, to be synced with his when he answers (Ron: "let's do our own checker and sync once
// we hear back from him").

// VERSION 2 (2026-10-29, Ron: the three scenes he keeps "must be converted to the new format"): the `dicom` block in
// Steve's descriptor form (mrson/schema/bulk.schema.json "dicom": `kind` and the ordered `instances`), the size note under
// `voxelShape` instead of `zarr` (which his schema reads as "the voxels are here"), and every segment named. Version 1
// files are still read; only version 2 is written.

export const PROFILE_ID = "albula-scene/2";
/** Every profile a scene may declare and still be read. */
export const PROFILES_READ = ["albula-scene/1", PROFILE_ID, "albula-scene/3"] as const; // ALBULA VERSION 2: form 3 read (scene-form.ts)
export const MRSON_VERSION = 0;

/** A field's kind, enough to check a value's shape. */
export type Kind =
  | "string" | "number" | "boolean" | "int"
  | "vec3" | "matrix16" | "rgba" | "numbers" | "strings"
  | "ref" | "refs"            // a node id, a list of node ids -- checked to resolve
  | "code"                    // {scheme, value, meaning?}
  | "object" | "array";

export interface FieldSpec { kind: Kind; required?: boolean; /** where the field comes from */ from: "core" | "profile"; note?: string }

/** The node types a scene may hold, with the fields the checker knows. Unknown fields pass (open
 *  objects, as in Steve's core); unknown TYPES do not. */
export const NODE_TYPES: Record<string, Record<string, FieldSpec>> = {
  // ── Steve's core types, with the profile's fields marked ──
  image: {
    dims: { kind: "numbers", required: true, from: "core" },
    ijkToRAS: { kind: "matrix16", required: true, from: "core" },
    voxelType: { kind: "string", from: "core" },
    comps: { kind: "int", from: "core" },
    frame: { kind: "string", from: "core", note: "the Frame of Reference UID as a named frame; RAS when the series has none" },
    dicom: { kind: "object", required: true, from: "profile", note: "Steve's descriptor (kind dicom-series, the ordered instances; frameNumbers beside them for a multi-frame file), seriesInstanceUID, studyInstanceUID, frameOfReferenceUID; version 1 wrote the first instance only, as sopInstanceUIDs" },
    digest: { kind: "string", from: "profile", note: "sha-256 over the volume's chunk hashes: its content identity" },
    name: { kind: "string", from: "core" },
    refs: { kind: "refs", from: "core" },
  },
  segmentation: {
    referenceImage: { kind: "ref", required: true, from: "core" },
    segments: { kind: "array", required: true, from: "core" },
    dicom: { kind: "object", required: true, from: "profile", note: "Steve's descriptor (kind dicom-seg, its instance), the SEG's seriesInstanceUID (saved as, else loaded from), sopClassUID" },
    zOrder: { kind: "int", from: "profile" },
    hiddenViews: { kind: "strings", from: "profile" },
    fill2D: { kind: "object", from: "profile" },
    outline2D: { kind: "object", from: "profile" },
    visible: { kind: "boolean", from: "core" },
    visible3D: { kind: "boolean", from: "profile" },
    opacity: { kind: "number", from: "profile" },
    name: { kind: "string", from: "core" },
    refs: { kind: "refs", from: "core" },
  },
  transferFunction: {
    colorStops: { kind: "array", from: "core" },
    scalarOpacity: { kind: "array", from: "core" },
    gradientOpacity: { kind: "array", from: "core" },
    shading: { kind: "object", from: "profile", note: "{ambient, diffuse, specular, power}; richer than the core's boolean `shade`" },
    preset: { kind: "string", from: "profile" },
    segmentGroups: { kind: "array", from: "profile" },
    contextOpacity: { kind: "number", from: "profile" },
    ctModulation: { kind: "number", from: "profile" },
    segmentOpacity: { kind: "number", from: "profile" },
    name: { kind: "string", from: "core" },
  },
  scalarVolumeDisplay: {
    visible: { kind: "boolean", from: "core" },
    window: { kind: "number", from: "core" },
    level: { kind: "number", from: "core" },
    interpolate: { kind: "boolean", from: "core" },
    color: { kind: "rgba", from: "core" },
    applyThreshold: { kind: "boolean", from: "profile" },
    threshold: { kind: "numbers", from: "profile" },
    // ALBULA VERSION 2 (form 3, step 5 piece 4c): the color table by its Slicer name, and the version of Albula's list of
    // tables it was chosen from (core/color-tables.ts); version 1 saved none.
    colorTable: { kind: "string", from: "profile", note: "Slicer's color table node name, e.g. vtkMRMLColorTableNodeRainbow" },
    colorTables: { kind: "int", from: "profile", note: "the version of Albula's list of color tables" },
    refs: { kind: "refs", from: "core" },
  },
  volumeRenderingDisplay: {
    visible: { kind: "boolean", from: "core" },
    refs: { kind: "refs", required: true, from: "core", note: "volume, transferFunction (Steve's name for the edge)" },
  },
  view: {
    kind: { kind: "string", required: true, from: "core", note: "slice | 3d" },
    layoutName: { kind: "string", from: "core" },
    orientation: { kind: "string", from: "core", note: "axial, sagittal, coronal, short-axis, two-chamber, four-chamber" },
    sliceToRAS: { kind: "matrix16", from: "core" },
    fieldOfView: { kind: "numbers", from: "core", note: "millimeters, never a function of the window" },
    offset: { kind: "number", from: "profile" },
    drawingLook: { kind: "boolean", from: "profile" },
    shadingVersion: { kind: "int", from: "profile", note: "render/shading-versions.ts: 1 every structure lit alike, 2 tissue finishes" },
    boxVisible: { kind: "boolean", from: "profile" },
    axisLabelsVisible: { kind: "boolean", from: "profile" },
    orientationMarkerType: { kind: "int", from: "profile" },
    lighting: { kind: "string", from: "profile" },
    refs: { kind: "refs", from: "core", note: "camera, for a 3d view" },
    name: { kind: "string", from: "core" },
  },
  camera: {
    position: { kind: "vec3", required: true, from: "core" },
    focalPoint: { kind: "vec3", required: true, from: "core" },
    viewUp: { kind: "vec3", required: true, from: "core" },
    viewAngle: { kind: "number", from: "core" },
    parallelScale: { kind: "number", from: "core" },
    parallelProjection: { kind: "boolean", from: "profile" },
  },
  layout: {
    arrangement: { kind: "int", from: "core" },
    arrangementName: { kind: "string", from: "core" },
    splits: { kind: "object", from: "profile", note: "the sidebar and view splits, as settings.ini keeps them" },
  },
  markup: {
    markupType: { kind: "string", required: true, from: "core" },
    controlPoints: { kind: "array", from: "core" },
    center: { kind: "vec3", from: "core" },
    size: { kind: "vec3", from: "core" },
    orientation: { kind: "matrix16", from: "profile", note: "the crop box's axes" },
    name: { kind: "string", from: "core" },
    drawAs: { kind: "string", from: "profile", note: "\"cards\": a point list drawn as name cards (logic/markups/name-cards.ts); each control point adds description, associatedNodeID (a segmentation), segment (its label value), cardOffset (screen px), visible, locked" },
    showIn: { kind: "object", from: "profile", note: "name cards: { threeD, slices }, where the cards are drawn" },
  },
  transform: {
    transformType: { kind: "string", required: true, from: "core" },
    toParent: { kind: "matrix16", from: "core" },
    name: { kind: "string", from: "core" },
  },
  // ── the profile's own types ──
  sequence: {
    indexName: { kind: "string", from: "profile" },
    indexUnit: { kind: "string", from: "profile" },
    indexType: { kind: "string", from: "profile" },
    numericIndexValueTolerance: { kind: "number", from: "profile" },
    items: { kind: "array", required: true, from: "profile", note: "[{index, node, time}] -- node is a ref" },
    companionOf: { kind: "ref", from: "profile" },
    heartRateBpm: { kind: "number", from: "profile" },
    documents: { kind: "array", from: "profile", note: "[{name, seriesInstanceUID}] -- references, never pictures" },
    name: { kind: "string", from: "core" },
  },
  sequenceBrowser: {
    sequences: { kind: "array", required: true, from: "profile", note: "[{sequence, proxy, playback}] -- sequence and proxy are refs" },
    selectedItemNumber: { kind: "int", from: "profile" },
    playbackRateFps: { kind: "number", from: "profile" },
    playbackLooped: { kind: "boolean", from: "profile" },
    name: { kind: "string", from: "core" },
  },
  sliceComposite: {
    layoutName: { kind: "string", required: true, from: "profile" },
    refs: { kind: "refs", from: "profile", note: "background, foreground, label" },
    foregroundOpacity: { kind: "number", from: "profile" },
    labelOpacity: { kind: "number", from: "profile" },
    compositing: { kind: "int", from: "profile" },
    linkedControl: { kind: "boolean", from: "profile" },
    name: { kind: "string", from: "core" },
  },
};

/** The envelope: what every scene file carries besides its nodes. */
export const ENVELOPE: Record<string, FieldSpec> = {
  mrson: { kind: "int", required: true, from: "core" },
  extensionsUsed: { kind: "strings", required: true, from: "core", note: "must contain albula-scene/2 (or /1, still read)" },
  source: { kind: "object", required: true, from: "core", note: "producer (the build stamp), producedAt (ISO time), origin (the window)" },
  v: { kind: "int", required: true, from: "profile", note: "how many times this scene was saved" },
  name: { kind: "string", required: true, from: "profile" },
  description: { kind: "string", from: "profile", note: "a line or two the person wrote at save (the save sheet), shown with the version" },
  study: { kind: "object", required: true, from: "profile", note: "{ studyInstanceUID } — the first study named; the browser lists the scene under every study in `studies`" },
  studies: { kind: "strings", from: "profile", note: "every StudyInstanceUID the scene names, one patient (a ReMIND case: pre-op MRI, intra-op MRI, intra-op US are three studies)" },
  nodes: { kind: "object", required: true, from: "core" },
  extensions: { kind: "object", from: "core", note: "glTF's pattern: one block per extension, { v, state }, named <name>/<v> in extensionsUsed (logic/scene/extensions.ts)" },
};
