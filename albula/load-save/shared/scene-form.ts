// A SAVED SCENE IN TWO PARTS (Albula version 2, step 5 piece 1; Ron, 2026-11-12: "yes, two parts at step 5. I think that
// having two clean concepts will help us keep things tidy and reduce spaghetti code"; the workspace's plan for step 5).
// Shared by Load / Save's page and server halves (Ron, 2026-11-19, about 16:25: Load / Save saves and opens scenes). Plain data, no window, nothing medical.
//
// THE TWO PARTS, OVER STEVE'S NODES. A scene stays a document in Steve Pieper's scene format (mrson: an envelope and its
// nodes; version 1's profile `albula-scene/2`, logic/scene/profile.ts), so his DICOM scene object (MRCOM), which carries
// those nodes, and his validator keep working (Ron, 2026-09-24: diverging from Steve's code is allowed, losing his designs
// is not). The two parts are named over the nodes, every node in exactly one, by its type:
//   - WHAT THE SCENE HOLDS: the data, by DICOM identity: images, segmentations, sequences, markups, transforms. A type
//     the profile does not know is refused, as version 1's checker refused it (scene-check.ts).
//   - HOW IT IS SHOWN: Steve's hanging protocol (steve/logic/hanging-protocol.ts), named and versioned, saying what each
//     view shows by role; and the nodes for what his protocol cannot hold (Ron, 11-10: the scene remembers "both" the
//     protocol by name and the exact arrangement): the layout (his grid cannot hold Conventional or Conventional
//     Widescreen, which 25 of the 26 saved scenes use), each view with its plane, place and field of view, the slice
//     composites, window and level, the volume rendering and its transfer function, the camera, the sequence's playback.
//   THE SPLIT IS BY WHOLE NODE (critic 2026-11-19, piece 1, finding 9): a node that carries both what it is and how it
//   looks stays whole with the data: a segmentation (its opacity, visibility, colors), a markup (its color, glyph), an
//   image (its look in 3D). Splitting them is for the step that shows each (segmentations at step 6, markups at 10).
//
// ONE PROTOCOL PER SCENE AT STEP 5, A DEVIATION WITH ITS REASON: Ron decided protocols versioned, the most recent the
// default, remembered by name; there is no list of protocols to choose from yet (Steve's LNQ protocols are not here), so
// each scene carries its own, named and versioned in our wrapper (his format has no version field). ITS ROLES ARE THE
// SCENE'S SERIES (roadmap: "the scene says which of its series fills each"), one role per series, "series 1", "series 2"
// in node order: the heart's five phases of one CT are one role (critic, finding 5). A view's role is its background's
// series and its overlay's; the 3D view's is the series its visible volume rendering shows, else the first series a slice
// view shows; a view showing nothing is left out of the protocol (the layout keeps it). The viewports in the layout's own
// order, row by row (Four-Up: Red, 3D, Yellow, Green), as his grid reads them (critic, finding 4); a tilted view named by
// the starting plane it lies closest to, its exact plane kept in its view node. Every protocol written passes his own
// check first (critic, finding 2: a view whose overlay is its background, a scene with no name, were written and then
// refused on reading).
//
// VERSIONED (Ron, 2026-09-25: "modular and versioned"): FORM 3, profile `albula-scene/3`. Form 2 (`albula-scene/2`,
// version 1's, the 26 saved scenes) is read and turned into the two parts; the stored document is never rewritten in
// place: a save writes form 3 as a new version (piece 5). What this version cannot show yet is kept unchanged and written
// back (Ron, 2026-11-19: "Keep them (Recommended)"). Form 1 (`albula-scene/1`, before 2026-10-29) is not read: none is
// stored in a database, its copies are kept outside them (the carried profile still lists it, as version 1's did).
// WHAT MAKES A FORM 3 SCENE WHOLE depends on protocolFromNodes and SHOWN_TYPES below (the protocol is there exactly when
// they make one, every node in the part its type says): a change to either comes as a new form, so scenes already saved
// keep opening (critic 2026-11-19, piece 1, second rerun, S3).

import type { HangingProtocol, ViewMode, ViewportSpec } from "../../steve/logic/hanging-protocol.ts";
import { validateProtocol } from "../../steve/logic/hanging-protocol.ts";
import { LAYOUTS } from "../../core/views/layouts.ts";
import { checkScene } from "./scene-check.ts";

/** The profile each form declares in the envelope's `extensionsUsed`. */
export const FORM_PROFILES = { 2: "albula-scene/2", 3: "albula-scene/3" } as const;
export type SceneForm = keyof typeof FORM_PROFILES;
/** The form written now. */
export const FORM_WRITTEN: SceneForm = 3;

/** One of Steve's scene nodes, as stored: its id, its type, its own fields. */
export interface SceneNode { id: string; type: string; [field: string]: unknown }

/** A protocol as a scene keeps it: Steve's protocol, its name and version in our wrapper, and which series fills each role. */
export interface SavedProtocol {
  name: string;
  version: number;
  protocol: HangingProtocol;
  /** Role → the DICOM series that fills it. */
  roles: Record<string, string>;
}

/** A scene, read: the envelope's facts, its two parts, and what rides along unread (add-ons' blocks). */
export interface SceneParts {
  /** The form it was read from. */
  readFrom: SceneForm;
  uid?: string;
  name: string;
  /** A line or two the person wrote at save (version 1's save sheet; the envelope's `description`), kept by a plain Save:
   *  this version's note (Ron, 2026-11-20: each version keeps its own note). */
  description?: string;
  /** THE SCENE'S DESCRIPTION (step 5 piece 9; Ron, 2026-11-20: "your recommendation a": one per scene, kept beside its
   *  name): what the scene shows, carried by every version as the name is, changed in place by the database module
   *  (scenes.ts describeScene), never making a version. */
  sceneDescription?: string;
  v: number;
  source?: Record<string, unknown>;
  study?: Record<string, unknown>;
  studies: string[];
  /** What the scene holds: the data nodes, by id. */
  holds: Record<string, SceneNode>;
  /** How it is shown: the protocol (none when the scene shows no series), and the nodes for what it cannot hold, by id. */
  shown: { protocol: SavedProtocol | null; nodes: Record<string, SceneNode> };
  /** Add-ons' own blocks (version 1's `extensions`), carried unchanged. */
  extensions?: Record<string, unknown>;
  /** The envelope's other profiles (an add-on's, such as `albula-diffusion/1`), kept. */
  otherProfiles: string[];
  /** Envelope fields this version does not know, kept as they were. */
  otherFields: Record<string, unknown>;
  /** The envelope's and the nodes' stored order, so a document written again differs only where the scene does (version
   *  1's writer kept a stable order for the same reason, logic/scene/write.ts). */
  keyOrder: string[];
  order: string[];
}

/** The node types that say how a scene is shown (Steve's mrson types, version 1's profile). Every other type is data. */
export const SHOWN_TYPES: ReadonlySet<string> = new Set([
  "view", "sliceComposite", "scalarVolumeDisplay", "volumeRenderingDisplay", "transferFunction", "camera", "layout", "sequenceBrowser",
]);

const KNOWN_FIELDS = new Set(["mrson", "extensionsUsed", "source", "v", "name", "description", "sceneDescription", "uid", "study", "studies", "nodes", "extensions", "parts"]);

/** Which form a document declares, or why it is not a scene this version reads, in words for the person. */
export function formOf(doc: Record<string, unknown>): SceneForm | string {
  if (!doc || typeof doc !== "object" || doc.mrson !== 0) return "it is not a saved scene";
  const used = Array.isArray(doc.extensionsUsed) ? doc.extensionsUsed : [];
  if (used.includes(FORM_PROFILES[3])) return 3;
  if (used.includes(FORM_PROFILES[2])) return 2;
  const other = used.find((u) => typeof u === "string" && u.startsWith("albula-scene/")) as string | undefined;
  if (other) {
    const n = Number(other.slice("albula-scene/".length));
    if (!Number.isInteger(n)) return "it is not a saved scene of Albula's";
    return n < 2 ? `it was saved in an older form (${other}) that Albula no longer reads` : `it was saved by a newer Albula (${other})`;
  }
  return "it is not a saved scene of Albula's";
}

/** The first id a node's `refs[key]` names. */
function ref(n: SceneNode, key: string): string | undefined {
  const r = (n.refs as Record<string, unknown> | undefined)?.[key];
  return Array.isArray(r) && typeof r[0] === "string" ? r[0] : undefined;
}

/** An image or segmentation node's series. */
function seriesOf(n: SceneNode | undefined): string | undefined {
  const s = (n?.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID;
  return typeof s === "string" && s ? s : undefined;
}

const STARTING: Record<string, ViewMode> = { axial: "axial", coronal: "coronal", sagittal: "sagittal" };

/** The starting plane a view's plane lies closest to, by its normal (the third column of Slicer's SliceToRAS, a 4 by 4
 *  matrix stored row by row): the patient's right, sagittal; anterior, coronal; superior, axial. His protocol names no
 *  tilted plane (the heart's short axis, four-chamber and two-chamber views); the view node keeps the exact one. */
function nearestStarting(sliceToRAS: unknown): ViewMode | undefined {
  if (!Array.isArray(sliceToRAS) || sliceToRAS.length !== 16 || !sliceToRAS.every((x) => typeof x === "number")) return undefined;
  const n = [Math.abs(sliceToRAS[2]), Math.abs(sliceToRAS[6]), Math.abs(sliceToRAS[10])];
  const i = n.indexOf(Math.max(...n));
  return (["sagittal", "coronal", "axial"] as const)[i];
}

/** The label of a scene's own protocol: what it is, the same for every scene (the scene's name is held once, in the
 *  envelope). */
export const SCENE_PROTOCOL_LABEL = "As saved with the scene";

/** Steve's protocol for a scene's views, from its nodes (form 2 has none of its own); none when no view shows a series.
 *  Passes his own check. */
export function protocolFromNodes(nodes: Record<string, SceneNode>): SavedProtocol | null {
  const all = Object.values(nodes);
  // One role per series, in the order the series' first image appears.
  const roles: Record<string, string> = {};
  const roleOfSeries = new Map<string, string>();
  for (const n of all) {
    const s = n.type === "image" ? seriesOf(n) : undefined;
    if (s && !roleOfSeries.has(s)) { const r = `series ${roleOfSeries.size + 1}`; roleOfSeries.set(s, r); roles[r] = s; }
  }
  const roleOfNode = (id: string | undefined) => { const s = id ? seriesOf(nodes[id]) : undefined; return s ? roleOfSeries.get(s) : undefined; };
  const composites = new Map(all.filter((n) => n.type === "sliceComposite").map((n) => [String(n.layoutName ?? ""), n]));
  // The views in the layout's own order, row by row (his grid's reading), then any the layout does not place.
  const cells = LAYOUTS[Number((all.find((n) => n.type === "layout") as SceneNode | undefined)?.arrangement)]?.cells ?? [];
  const placed = [...cells].sort((a, b) => a.y - b.y || a.x - b.x).map((c) => c.kind === "3d" ? `3d:${c.view}` : `slice:${c.view}`);
  const views = all.filter((n) => n.type === "view");
  let n3d = 0;
  const keyed = views.map((v) => ({ v, key: v.kind === "3d" ? `3d:${++n3d}` : `slice:${String(v.layoutName ?? "")}` }));
  const rank = (k: string) => { const i = placed.indexOf(k); return i < 0 ? 999 : i; };
  keyed.sort((a, b) => rank(a.key) - rank(b.key));
  // What the slice views show, for the 3D view's role when no volume rendering is shown.
  const bgRole = (v: SceneNode) => { const c = composites.get(String(v.layoutName ?? "")); return c ? roleOfNode(ref(c, "background")) : undefined; };
  const firstShown = keyed.map(({ v }) => v.kind === "3d" ? undefined : bgRole(v)).find(Boolean);
  const rendered = all.find((n) => n.type === "volumeRenderingDisplay" && n.visible === true);
  const labels = new Set<string>();
  const label = (want: string) => { const base = want || "View"; let l = base, i = 2; while (labels.has(l)) l = `${base} ${i++}`; labels.add(l); return l; };
  const viewports: ViewportSpec[] = [];
  for (const { v } of keyed) {
    if (v.kind === "3d") {
      const role = (rendered && roleOfNode(ref(rendered, "volume"))) ?? firstShown;
      if (role) viewports.push({ source: role, view: "3d", label: label(String(v.layoutName ?? v.name ?? "3D")) });
      continue;
    }
    const source = bgRole(v);
    if (!source) continue; // shows nothing: the layout keeps the view, the protocol has nothing to say of it
    const spec: ViewportSpec = {
      source,
      view: STARTING[String(v.orientation ?? "").toLowerCase()] ?? nearestStarting(v.sliceToRAS) ?? "axial",
      label: label(String(v.layoutName ?? v.name ?? "")),
    };
    const c = composites.get(String(v.layoutName ?? ""));
    const over = c ? roleOfNode(ref(c, "foreground")) : undefined;
    if (over && over !== source) spec.overlay = over; // the same series over itself is no overlay (his check refuses it)
    viewports.push(spec);
  }
  if (!viewports.length) return null;
  // THE SCENE'S NAME IS HELD ONCE, in the envelope (critic 2026-11-19, piece 4b, finding 4: a rename, made in place by the
  // database module, left the old name in this copy of it, and Save as wrote the old scene's name into the new one). The
  // scene's own protocol says what it is, not whose it is.
  const protocol = validateProtocol({ id: "scene", label: SCENE_PROTOCOL_LABEL, viewports });
  return { name: SCENE_PROTOCOL_LABEL, version: 1, protocol, roles };
}

/** The problems found in a scene's document, for the record (where, what); none when it is whole. VERSION 1'S CHECKER,
 *  carried over (scene-check.ts: the envelope, every node's id, type and fields, every reference in the file, every image
 *  and segmentation with its series and instances), and for form 3 its parts: every node in the part its type says, the
 *  protocol there when a view shows a series, every role a series the scene holds, every view's role a role. */
export function sceneProblems(doc: Record<string, unknown>): string[] {
  const out = checkScene(doc).map((x) => `${x.where}: ${x.what}`);
  const nodes = doc.nodes as Record<string, SceneNode> | undefined;
  if (!nodes || typeof nodes !== "object" || Array.isArray(nodes)) return out.length ? out : ["file: nodes is missing"];
  const ids = new Set(Object.keys(nodes));
  if (formOf(doc) === 3) {
    const parts = doc.parts as { holds?: unknown; shown?: { protocol?: SavedProtocol | null; nodes?: unknown } } | undefined;
    const holds = Array.isArray(parts?.holds) ? parts!.holds as string[] : undefined;
    const shown = Array.isArray(parts?.shown?.nodes) ? parts!.shown!.nodes as string[] : undefined;
    if (!holds || !shown) return [...out, "file: its two parts are missing"];
    for (const k of ids) {
      const inH = holds.includes(k), inS = shown.includes(k);
      const want = SHOWN_TYPES.has(nodes[k]?.type) ? "shown" : "holds";
      if (inH === inS || (inH ? "holds" : "shown") !== want) out.push(`node ${k}: is not where its kind belongs`);
    }
    for (const k of [...holds, ...shown]) if (!ids.has(k)) out.push(`parts: name ${k}, which is not in the file`);
    const p = parts!.shown!.protocol;
    // The protocol is there exactly when a view shows a series (critic, rerun R4: a missing one read without complaint).
    let made: SavedProtocol | null = null;
    try { made = protocolFromNodes(nodes); } catch { /* reported below */ }
    if (!p !== !made) out.push(p ? "parts: a presentation where no view shows a series" : "parts: the presentation is missing");
    if (p) {
      if (typeof p.name !== "string" || !p.name || !Number.isInteger(p.version) || p.version < 1) out.push("parts: the presentation's name or version is damaged");
      try { validateProtocol(p.protocol); } catch (e) { out.push(`parts: the presentation is damaged (${(e as Error).message})`); }
      const held = new Set(Object.values(nodes).filter((n) => n && !SHOWN_TYPES.has(n.type)).map(seriesOf).filter(Boolean));
      for (const [r, s] of Object.entries(p.roles ?? {})) if (!held.has(s)) out.push(`parts: the role “${r}” is a series the scene does not hold`);
      for (const vp of (p.protocol?.viewports ?? []) as ViewportSpec[]) for (const r of [vp.source, vp.overlay]) if (r && !(r in (p.roles ?? {}))) out.push(`parts: a view shows “${r}”, which no series fills`);
    }
  }
  return out;
}

/** A scene refused: a sentence for the person, the problems for the record (critic, rerun R3: the person cannot act on a
 *  part's number or a field's name; the record keeps them for whoever looks into it). */
export class SceneRefused extends Error {
  constructor(message: string, readonly problems: string[] = []) { super(message); }
}

/** A scene document (form 2 or 3) read into its two parts. Throws SceneRefused, in words for the person, when it cannot
 *  be read. */
export function readScene(doc: Record<string, unknown>): SceneParts {
  const form = formOf(doc);
  if (typeof form === "string") throw new SceneRefused(`This scene cannot be opened: ${form}.`);
  const problems = sceneProblems(doc);
  // What to do, in words a resident knows (Ron, 11-11, confirmed: anything refused says what to do; critic, second rerun,
  // S1); the problems ride with the refusal for whoever records it (piece 3, opening).
  if (problems.length) throw new SceneRefused("This scene cannot be opened: part of it is damaged. Its scans are still in the database: open them with Load / Save › Database….", problems);
  const nodes = doc.nodes as Record<string, SceneNode>;
  const holds: Record<string, SceneNode> = {}, shownNodes: Record<string, SceneNode> = {};
  for (const [k, n] of Object.entries(nodes)) (SHOWN_TYPES.has(n.type) ? shownNodes : holds)[k] = n;
  const name = typeof doc.name === "string" ? doc.name : "";
  const protocol = form === 3
    ? ((doc.parts as { shown: { protocol: SavedProtocol | null } }).shown.protocol ?? null)
    : protocolFromNodes(nodes);
  const otherFields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) if (!KNOWN_FIELDS.has(k)) otherFields[k] = v;
  const used = (doc.extensionsUsed as unknown[]).filter((u): u is string => typeof u === "string");
  return {
    readFrom: form,
    uid: typeof doc.uid === "string" ? doc.uid : undefined,
    name,
    ...(typeof doc.description === "string" && doc.description ? { description: doc.description } : {}),
    ...(typeof doc.sceneDescription === "string" && doc.sceneDescription ? { sceneDescription: doc.sceneDescription } : {}),
    v: typeof doc.v === "number" ? doc.v : 0,
    source: doc.source as Record<string, unknown> | undefined,
    study: doc.study as Record<string, unknown> | undefined,
    studies: Array.isArray(doc.studies) ? doc.studies.filter((s): s is string => typeof s === "string") : [],
    holds,
    shown: { protocol, nodes: shownNodes },
    extensions: doc.extensions as Record<string, unknown> | undefined,
    otherProfiles: used.filter((u) => !u.startsWith("albula-scene/")),
    otherFields,
    keyOrder: Object.keys(doc).filter((k) => k !== "parts"),
    order: Object.keys(nodes),
  };
}

/** The parts written as a form 3 document: Steve's envelope and nodes, every node unchanged, and the parts named over
 *  them; the envelope and the nodes in their stored order, anything new after. Refuses, in words, to write what could not
 *  be read back. */
export function writeScene(p: SceneParts): Record<string, unknown> {
  const all: Record<string, SceneNode> = { ...p.holds, ...p.shown.nodes };
  const nodes: Record<string, SceneNode> = {};
  for (const k of p.order) if (all[k]) nodes[k] = all[k];
  for (const [k, n] of Object.entries(all)) if (!(k in nodes)) nodes[k] = n;
  const fields: Record<string, unknown> = {
    mrson: 0,
    extensionsUsed: [FORM_PROFILES[FORM_WRITTEN], ...p.otherProfiles],
    ...(p.source ? { source: p.source } : {}),
    v: p.v,
    name: p.name,
    ...(p.description ? { description: p.description } : {}),
    ...(p.sceneDescription ? { sceneDescription: p.sceneDescription } : {}),
    ...(p.uid ? { uid: p.uid } : {}),
    ...(p.study ? { study: p.study } : {}),
    studies: p.studies,
    nodes,
    ...(p.extensions ? { extensions: p.extensions } : {}),
    ...p.otherFields,
  };
  const doc: Record<string, unknown> = {};
  for (const k of p.keyOrder) if (k in fields) doc[k] = fields[k];
  for (const [k, v] of Object.entries(fields)) if (!(k in doc)) doc[k] = v;
  // The scene's own protocol says what it is, not the scene's name (held once, in the envelope; critic 2026-11-19, piece 4b,
  // finding 4, which replaces piece 1's rerun R5: that named it after the scene, and a rename in place left a stale copy).
  // One written before says the fixed words from its next save on.
  const own = p.shown.protocol && p.shown.protocol.protocol.id === "scene"
    ? { ...p.shown.protocol, name: SCENE_PROTOCOL_LABEL, protocol: { ...p.shown.protocol.protocol, label: SCENE_PROTOCOL_LABEL } }
    : p.shown.protocol;
  doc.parts = {
    holds: Object.keys(nodes).filter((k) => k in p.holds),
    shown: { protocol: own, nodes: Object.keys(nodes).filter((k) => k in p.shown.nodes) },
  };
  const problems = sceneProblems(doc);
  if (problems.length) throw new SceneRefused("The scene was not saved, because it would not open again. What is on screen is unchanged.", problems);
  return doc;
}

/** What a scene holds that version 2 cannot show yet, in plain words for its one line (Ron, 2026-11-19: kept and said);
 *  empty when it shows everything. */
export function notShownYet(p: SceneParts): string[] {
  const all = [...Object.values(p.holds), ...Object.values(p.shown.nodes)];
  const byId = new Map(all.map((n) => [n.id, n]));
  const count = (t: string) => all.filter((n) => n.type === t).length;
  const out: string[] = [];
  const say = (n: number, one: string, many: string) => { if (n) out.push(n === 1 ? one : `${n} ${many}`); };
  say(count("segmentation"), "a segmentation", "segmentations");
  // A volume rendering is shown since 2026-12-16 (core/volume/transfer-look.ts; scene-look.ts reads its transfer function).
  // A sequence by what it plays (critic, finding 10): the heart's phases of its CT, and of two segmentations.
  const seqs = all.filter((n) => n.type === "sequence");
  const of = (t: string) => seqs.filter((s) => byId.get(String(((s.items as Record<string, unknown>[] | undefined) ?? [])[0]?.node))?.type === t).length;
  say(of("image"), "a sequence of volumes", "sequences of volumes");
  say(of("segmentation"), "a sequence of segmentations", "sequences of segmentations");
  say(seqs.length - of("image") - of("segmentation"), "another sequence", "other sequences");
  say(count("markup"), "a markup", "markups");
  say(count("transform"), "a transform", "transforms");
  for (const k of Object.keys(p.extensions ?? {})) out.push(k === "albula-diffusion" ? "the diffusion module's tracts" : `what the add-on “${k}” keeps`);
  return out;
}
