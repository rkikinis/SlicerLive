// A NEW SCENE FROM WHAT IS ON SCREEN, AND THE SCANS A SAVE ADDS TO OR TAKES OUT OF A SCENE (Albula version 2, step 5 piece
// 4d). Shared by Load / Save's halves; plain data, no window, nothing medical.
//
// VERSION 1'S FORM, AS VERSION 2 READS IT (its writer, `logic/scene/write.ts`, on this branch too, and the 26 saved scenes):
// an image node per volume open, with its grid and, in Steve Pieper's descriptor form, its series and its instances slice
// for slice (frame numbers beside them for a multi-frame file, `logic/instance-key.ts`), and a digest of the set; a display
// node per image; the layout; a view node per view, a composite per slice view, a camera per 3D view. The nodes here are
// the skeleton: how the scene is shown is then written into them by the same function every save uses (scene-look.ts
// partsWithLook), so a new scene and a scene saved again are written one way. Where the instances come from: the scan's
// working copy, as the converter's reader found them (the database module's "describe a series for a scene").
// WHAT VERSION 1 ALSO WROTE AND THIS DOES NOT, each with its reason (critic 2026-11-20, piece 4d, finding 7): the content
// digest over the volume's pieces and the voxel shape (`digest`, `voxelShape`: nothing in version 2 reads them; the
// instances name the volume); sequence and sequence-browser nodes for a series of many volumes (sequences come with step
// 7; each volume is its own image node meanwhile, named by its place in the series, `frameIndex`, and the copy's own label);
// the slice spacing in a slice view's third field-of-view number (1 here; version 2 draws from the first two).

import type { SceneNode, SceneParts } from "./scene-form.ts";

/** One volume of a series as a new scene names it (the database module's answer). */
export interface VolumeForScene {
  volume: number;
  label: string;
  dims: number[];
  ijkToRAS: number[];
  seriesInstanceUID: string;
  studyInstanceUID: string;
  modality?: string;
  sopInstanceUIDs: string[];
  frameNumbers?: number[];
}

/** A scan on screen to put into a scene: which volume of its series, of how many, its label, and what the database says of
 *  that volume. */
export interface ScanForScene { series: string; volume: number; volumes: number; label: string; from: VolumeForScene }

/** An open scan as a save sees it (Load / Save's list of open scans, with its patient). */
export interface OpenForScene { scan: string; display: string; name: string; series: string; volume: number; volumes: number; label: string; patient: string }

/** The views on screen, as a save reads them (scene-look.ts OnScreen): the layout, each slice view by name, each 3D view. */
export interface ViewsOnScreen { layout: number; views: { cell: string }[]; cameras: { cell: string }[] }

/** sha-256 of a text, as hex. */
async function sha256Hex(text: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A SCENE WITH NOTHING IN IT YET, shaped as the views on screen: the layout, a view and a composite per slice view, a view
 *  and its camera per 3D view (version 1's nodes; their places, scans and cameras are written by the save). */
export function emptyScene(name: string, screen: ViewsOnScreen): SceneParts {
  const shown: Record<string, SceneNode> = {};
  let k = 0;
  const add = (n: Omit<SceneNode, "id">) => { const id = `n${++k}`; shown[id] = { ...n, id } as SceneNode; return id; };
  add({ type: "layout", arrangement: screen.layout });
  for (const v of screen.views) {
    add({ type: "view", kind: "slice", name: v.cell, layoutName: v.cell, orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], fieldOfView: [1, 1, 1] });
    add({ type: "sliceComposite", layoutName: v.cell, refs: {} });
  }
  screen.cameras.forEach((c, i) => {
    const cam = add({ type: "camera", name: i === 0 ? "3D camera" : `3D camera ${i + 1}`, position: [0, -500, 0], focalPoint: [0, 0, 0], viewUp: [0, 0, 1], viewAngle: 30 });
    add({ type: "view", kind: "3d", name: i === 0 ? "3D" : `3D ${c.cell}`, layoutName: i === 0 ? "3D" : `3D-${c.cell}`, refs: { camera: [cam] } });
  });
  return {
    readFrom: 3, name, v: 0, studies: [], holds: {}, shown: { protocol: null, nodes: shown },
    otherProfiles: [], otherFields: {}, keyOrder: [], order: Object.keys(shown),
  };
}

/** SCANS ADDED TO A SCENE: an image node and its display node for each, in version 1's form, with identifiers not yet used
 *  in the scene; the scene's studies take theirs (the first named is its study when it had none). A volume the scene holds
 *  already (its series and label) is not added twice. */
export async function addScans(parts: SceneParts, scans: ScanForScene[]): Promise<SceneParts> {
  const holds = { ...parts.holds };
  const nodes = { ...parts.shown.nodes };
  const used = new Set([...Object.keys(holds), ...Object.keys(nodes)]);
  let k = Math.max(0, ...[...used].map((id) => /^n(\d+)$/.exec(id)?.[1]).filter(Boolean).map(Number));
  const next = () => { let id: string; do id = `n${++k}`; while (used.has(id)); used.add(id); return id; };
  const studies = [...parts.studies];
  const order = [...parts.order];
  const held = (s: ScanForScene) => Object.values(holds).some((n) => n.type === "image" &&
    (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID === s.from.seriesInstanceUID &&
    (s.volumes > 1 ? (typeof n.frameIndex === "number" ? n.frameIndex === s.volume : n.frameLabel === s.label) : true));
  for (const s of scans) {
    if (held(s)) continue;
    const f = s.from;
    const uids = f.sopInstanceUIDs;
    const frames = f.frameNumbers?.length === uids.length ? f.frameNumbers : undefined;
    const keys = uids.map((u, i) => frames ? `${u}#${frames[i]}` : u);
    const image = next(), display = next();
    holds[image] = {
      id: image, type: "image", frame: "RAS", dims: f.dims, ijkToRAS: f.ijkToRAS, comps: 1, refs: { display: [display] },
      dicom: {
        kind: "dicom-series", seriesInstanceUID: f.seriesInstanceUID, studyInstanceUID: f.studyInstanceUID,
        instances: uids, instanceCount: uids.length,
        ...(frames ? { frameNumbers: frames } : {}),
        instancesDigest: await sha256Hex([...keys].sort().join("\n")),
        ...(f.modality ? { modality: f.modality } : {}),
      },
      // A VOLUME OF MANY by the copy's own label and its place in the series (critic 2026-11-20, piece 4d, finding 6: the
      // page's label, "b 0, 1 of 2", is wording of the page's; the copy's labels repeat, so the place says which).
      ...(s.volumes > 1 ? { frameIndex: s.volume, ...(f.label ? { frameLabel: f.label } : {}) } : {}),
    };
    nodes[display] = { id: display, type: "scalarVolumeDisplay", frame: "RAS", visible: true, window: 1, level: 0, interpolate: true, applyThreshold: false, color: [1, 1, 1, 1] };
    order.push(image, display);
    if (f.studyInstanceUID && !studies.includes(f.studyInstanceUID)) studies.push(f.studyInstanceUID);
  }
  const study = parts.study ?? (studies[0] ? { studyInstanceUID: studies[0] } : undefined);
  return { ...parts, holds, shown: { ...parts.shown, nodes }, studies, ...(study ? { study } : {}), order };
}

/** WHAT A SAVE CHANGES OF THE SCANS A SCENE HOLDS (step 5 piece 4d; version 1 saved what was loaded, one patient's): the open
 *  scans of the scene's database it does not hold, of its patient, to add; another patient's, left out and said (version
 *  1: "a scene is one patient's"); the image nodes whose scan is not open, taken out (a scan removed from the scene), unless
 *  another part of the scene uses them (a segmentation drawn on it, a volume rendering of it). The save and the colored
 *  button read the same answer (critic 2026-11-20, piece 4d, findings 2, 3 and 4). `matched`: the open scans the scene
 *  holds (scene-look.ts scansOfImages); `notOpen`: its image nodes whose scan is not open. */
export function scansToChange(parts: SceneParts, open: OpenForScene[], matched: Set<OpenForScene>, notOpen: string[]): { add: OpenForScene[]; otherPatient: OpenForScene[]; drop: string[] } {
  const patient = [...matched][0]?.patient ?? open.find((x) => !matched.has(x))?.patient ?? "";
  const notHeld = open.filter((x) => !matched.has(x));
  const add = notHeld.filter((x) => (x.patient || "") === (patient || ""));
  const otherPatient = notHeld.filter((x) => (x.patient || "") !== (patient || ""));
  const used = new Set<string>();
  const all = [...Object.values(parts.holds), ...Object.values(parts.shown.nodes)];
  for (const n of all) {
    if (n.type === "sliceComposite") continue; // a view showing it does not keep a scan in the scene
    if (typeof n.referenceImage === "string") used.add(n.referenceImage);
    for (const [k, ids] of Object.entries((n.refs as Record<string, unknown> | undefined) ?? {})) {
      if (k === "display") continue;
      if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string") used.add(id);
    }
    for (const it of (n.items as Record<string, unknown>[] | undefined) ?? []) if (typeof it?.node === "string") used.add(it.node);
  }
  return { add, otherPatient, drop: notOpen.filter((id) => !used.has(id)) };
}

/** The scene without these image nodes: their display nodes and every view's reference to them taken out too. */
export function withoutImages(parts: SceneParts, ids: string[]): SceneParts {
  if (!ids.length) return parts;
  const gone = new Set(ids);
  for (const id of ids) for (const d of ((parts.holds[id]?.refs as Record<string, string[]> | undefined)?.display ?? [])) gone.add(d);
  const holds = Object.fromEntries(Object.entries(parts.holds).filter(([k]) => !gone.has(k)));
  const nodes: Record<string, SceneNode> = {};
  for (const [k, n] of Object.entries(parts.shown.nodes)) {
    if (gone.has(k)) continue;
    const refs = n.refs as Record<string, string[]> | undefined;
    if (!refs) { nodes[k] = n; continue; }
    const kept = Object.fromEntries(Object.entries(refs).map(([r, v]) => [r, (v ?? []).filter((x) => !gone.has(x))]).filter(([, v]) => (v as string[]).length));
    nodes[k] = { ...n, refs: kept };
  }
  return { ...parts, holds, shown: { ...parts.shown, nodes }, order: parts.order.filter((k) => !gone.has(k)) };
}
