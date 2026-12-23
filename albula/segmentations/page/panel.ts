// THE SEGMENTATIONS PANEL (Albula version 2, step 6 piece 4; Ron, 2026-11-21: "Yes, build it", on the mockup
// mockups/segmentations-panel-2026-11-21.html). Page code. Carried from version 1's render/demos/segmentations-panel.ts (the
// branch v1), which is the reference (Ron, 2026-11-18: "V1 is your reference. Deviate only where the new architecture
// requires it"). Its comments that say why are kept below, shortened; version 1's file has them whole.
//
// VERSION 1'S DESIGN (Ron, 2026-09-05, after reading Slicer's Segmentations module and rejecting its flat table): "an example
// of how I would like it to look like is in the openantomybrowser of Mike halle ... The selection and visibility will be in
// the columns. If I toggle visibility of a parent, it affects all children. Branches are collapsible." Each segmentation is
// a root, chosen from a list ("Selecting from a list of roots is a scalable approach"); its structures are shown as the
// anatomy tree (version 1's, copied into the module: shared/anatomy/), with the eyes, the see-through buttons and the color chips in fixed columns on the left ("I
// would prefer to have all the eyes and color boxes in two colums on the left").
//
// WHAT DIFFERS FROM VERSION 1, AND WHY:
//   - It works on what the core holds through the module's list of segmentations open now (open-segmentations.ts), not on
//     the scene's nodes: the architecture of version 2 (the core holds; a module asks the core).
//   - Renaming as the Finder does (the mockup's mark): a click chooses a row, a click on the chosen row's name or Return
//     renames (F2 in Windows and Linux); also in ⋯. Version 1 did the same here, without the key.
//   - Waiting for their step, shown dashed and doing nothing (the mockup's marks): Edit and New segmentation (the Segment
//     Editor, step 8). Merge… since piece 6 (2026-11-26): version 1's window (merge-window.ts).
//   - Second part (2026-11-21, night): Use Albula's colors under the tree; Advanced with Named in and New term… (version 1's,
//     the terminologies held by the module). The color scheme is chosen in Settings since piece 4c (scheme.ts; it needed the module's own part
//     of the settings file); the newest scheme is used, as version 1's default.
//   - Not here, as the mockup says: Move to… and the "N selected" line (version 1's only said "not built yet").
//   - Since 2026-12-13, [2D] and [3D] at the end of every row of All structures (Ron: "or just 2D and 3D"; "a"), version 1's
//     R Y G 3D of the Scene panel cut to two: each structure shown in the slices and in 3D on its own, in every segmentation
//     holding it (slices-and-3d.ts, which says how they agree with the eye). R, Y and G come with per-view display.

import type { AppShell } from "../../core/frame/frame.ts";
import { iconHtml } from "../../core/frame/pictures.ts";
import { eyeSvg } from "../../core/frame/eye.ts";
import { addRowMenu, isRenameKey, makeNameEditable, renameKeyName, startEditing } from "../../core/frame/row-actions.ts";
import { actionsFor, type ScanAction } from "../../core/scan-actions.ts";
import { keepScroll } from "../../core/frame/panel-scroll.ts";
import { type AnatomyNode, buildSegmentTree, leaves, type SceneSegment } from "../shared/anatomy/hierarchy.ts";
import { definitionFor } from "../shared/anatomy/definitions.ts";
import { describeCorrections } from "../shared/anatomy/overrides.ts";
import { isBrainResult } from "../shared/anatomy/brain.ts";
import { paletteVersion } from "../shared/anatomy/palettes.ts";
import { addTerm, mintCode, newTerminology, proposeColour, type TerminologySource } from "../shared/anatomy/terminology.ts";
import type { FoldedGroup, OpenSegmentations } from "./open-segmentations.ts";
import type { SegmentationLook } from "./declaration.ts";
import { counterpartsOf, switchesFor } from "./link-rows.ts";
import { anyDrawnIn, drawnIn, eyeOpened, switchView, type View } from "./slices-and-3d.ts";
import { framesSaid, oneRowEach, twoLines } from "./in-time.ts";
import { byStructure, placesBySegmentation, SHOW_CHOICES, shownIn, shownUnder } from "./by-structure.ts";
import { isLymphNodes } from "./open-segmentations.ts";
import { linkSegmentations, onLinkSegmentations, setLinkSegmentations } from "../../core/links.ts";
import { openMergeWindow } from "./merge-window.ts";
import { openColorChooser } from "./color-chooser.ts";
import type { MergeHost } from "./merge-review.ts";

/** See-through, per structure, in 3D (version 1: 30% at first; 40% since 2026-09-24, Ron: "The lungs and liver are too
 *  transparent. Can you increase opacity in the entire segmentations module by 10%"). */
export const SEE_THROUGH = 0.4;
/** A segmentation with this many structures or fewer arrives with its tree open (Ron, 2026-09-23: "yes, build it with 20"). */
export const OPEN_AT_ARRIVAL_MAX = 20;

/** WHAT THE SHOW / HIDE ALL EYE SAYS AND DOES (version 1's show-hide-all.ts, unchanged; Ron: "can you add a turn off/on all
 *  button to the segmentations display?"): one button, by the rows' own rule (anything shown: the click hides; nothing
 *  shown: it shows), acting on what the list shows (with a search typed, the matches: "Hide these 24"). */
export function showHideAllState(
  shown: readonly { labelValue?: number; visible?: boolean }[],
  filtered: boolean,
): { label: string; title: string; show: boolean; labels: number[] } {
  const labels = shown.map((x) => x.labelValue).filter((v): v is number => typeof v === "number");
  const anyVisible = shown.some((x) => x.visible !== false);
  const show = !anyVisible;
  const n = shown.length;
  const label = show ? (filtered ? `Show these ${n}` : "Show all") : (filtered ? `Hide these ${n}` : "Hide all");
  return { label, title: show ? "Show every structure in the list below" : "Hide every structure in the list below", show, labels };
}

/** THE GROUPS FOLDED TO THE SYSTEMS (version 1's overviewOf): every group below the top level. "One rule holds everywhere --
 *  folded is one color, open is the leaf colors -- and one button moves the whole tree between the two" (Ron, 2026-09-22). */
export function overviewOf(nodes: readonly AnatomyNode[]): Set<string> {
  const out = new Set<string>();
  const walk = (n: AnatomyNode, depth: number) => {
    if (n.children.length && depth >= 1) out.add(n.id);
    for (const c of n.children) walk(c, depth + 1);
  };
  for (const n of nodes) walk(n, 0);
  return out;
}

/** A SCENE'S FOLDED GROUPS READ BACK INTO THE TREE (version 1's closedFromGroups): a group's set of numbers names the branch it
 *  was (Ron, 2026-09-22: "The scene does not fully recover the segmentations settings that I had at save time"). */
export function closedFromGroups(tree: readonly AnatomyNode[], groups: readonly { labels: number[] }[]): Set<string> | null {
  if (!groups.length) return null;
  const want = groups.map((g) => [...g.labels].sort((a, b) => a - b).join(","));
  const out = new Set<string>();
  const walk = (n: AnatomyNode) => {
    if (n.children.length) {
      const mine = leaves([n]).map((l) => l.labelValue).filter((v): v is number => typeof v === "number").sort((a, b) => a - b).join(",");
      if (want.includes(mine)) { out.add(n.id); return; }
    }
    for (const c of n.children) walk(c);
  };
  for (const n of tree) walk(n);
  return out.size ? out : null;
}

/** THE FOLDED GROUPS THE VIEWS DRAW IN ONE COLOR (version 1's publishMergesFor): the outermost closed branch with more than one
 *  structure, in its group's color; with a search typed, none (a search draws every branch open, and the picture follows:
 *  critic 2026-09-22, 3.1). */
export function foldedGroups(tree: readonly AnatomyNode[], closed: ReadonlySet<string>, searching: boolean): FoldedGroup[] {
  const out: FoldedGroup[] = [];
  const walk = (n: AnatomyNode, underClosed: boolean) => {
    const shut = !searching && closed.has(n.id) && n.children.length > 0;
    if (shut && !underClosed && n.color) {
      const labels = leaves([n]).map((l) => l.labelValue).filter((v): v is number => typeof v === "number");
      if (labels.length > 1) out.push({ labels, color: [...n.color] });
    }
    for (const c of n.children) walk(c, underClosed || shut);
  };
  for (const n of tree) walk(n, false);
  return out;
}

// SEARCH: EVERY WORD, ANYWHERE ON THE ROW'S PATH, IN ANY ORDER (Ron, 2026-09-21: "robust to large caps and small caps and find
// substrings in the middle of the name"; "left pec" finds the left pectoralis major under its "Left" parent).
const words = (f: string) => f.trim().toLowerCase().split(/\s+/).filter(Boolean);
function matchesPath(n: AnatomyNode, ws: string[], path: string): boolean {
  if (!ws.length) return true;
  const own = `${path} ${n.name.toLowerCase()}`;
  if (ws.every((w) => own.includes(w))) return true;
  return n.children.some((c) => matchesPath(c, ws, own));
}
/** The structures the search leaves, with their ancestors' names counted (version 1's matchingLeaves). */
export function matchingLeaves(nodes: readonly AnatomyNode[], f: string): AnatomyNode[] {
  const ws = words(f), out: AnatomyNode[] = [];
  const walk = (n: AnatomyNode, path: string) => {
    const own = `${path} ${n.name.toLowerCase()}`;
    if (!n.children.length) { if (!ws.length || ws.every((w) => own.includes(w))) out.push(n); return; }
    if (ws.length && ws.every((w) => own.includes(w))) { for (const l of leaves([n])) out.push(l); return; }
    // A structure that is also a parent (the lateral ventricle, parent of its inferior horn) is one of the structures too.
    if (n.labelValue !== undefined && (!ws.length || ws.every((w) => own.includes(w)))) out.push(n);
    for (const c of n.children) walk(c, own);
  };
  for (const n of nodes) walk(n, "");
  return out;
}

/** A SCENE'S FOLDED GROUPS, or none: a list with at least one group (version 1 read an empty list as none, `(mergedGroups ??
 *  []).length`; critic 2026-11-21, piece 4a, finding 9). */
export function sceneGroups(kept: Record<string, unknown>): FoldedGroup[] | undefined {
  const g = kept.mergedGroups;
  return Array.isArray(g) && g.length ? g as FoldedGroup[] : undefined;
}

/** WHAT IS FOLDED WHEN A SEGMENTATION ARRIVES (version 1's closedFor): the scene's folded groups read back; else open when it
 *  has 20 structures or fewer (Ron, 2026-09-23: "yes, build it with 20") or is a brain (Ron, 2026-10-20: "the freesurfer
 *  parcels are colorized"); else folded to its systems. */
export function arrivalClosed(tree: readonly AnatomyNode[], groups: FoldedGroup[] | undefined, brain: boolean): Set<string> {
  return closedFromGroups(tree, groups ?? []) ?? (leaves(tree).length <= OPEN_AT_ARRIVAL_MAX || brain ? new Set<string>() : new Set(overviewOf(tree)));
}

/** Every number at or under a node: what a group's eye acts on. */
const labelsUnder = (n: AnatomyNode): number[] => leaves([n]).map((x) => x.labelValue).filter((v): v is number => v !== undefined);

/** The panel's id (Load / Save is handed it, to show it when a scene with segmentations opens: version 1's). */
export const SEGMENTATIONS = "segmentations";

/** Registers the panel. `open`: the module's list of segmentations open now. `onStatus`: the status line. */
/** `actions`: the core's list of actions on open segmentations (core/scan-actions.ts), whose others' actions that apply to a
 *  segmentation its ⋯ shows between Rename and Remove from scene (Load / Save's Save to DICOM, step 6 piece 4c-2). */
/** REMOVE FROM SCENE, THE MODULE'S OWN ACTION ON OPEN SEGMENTATIONS, registered by the module itself (CORE-DESIGN-PLAN.md,
 *  seventh draft, piece B3; the 11-28 review, finding 4: page/main.ts added it for the module): the core's list of actions
 *  on open segmentations (core/scan-actions.ts) lists it once the panel is registered, and it runs the panel's remove (one
 *  not saved in a database asks first) for each segmentation chosen. The Scenes list's rows, the Segmentations ⋯ and the AI
 *  notice show it. */
export function addRemoveFromScene(actions: { add(owner: string, a: Omit<ScanAction, "owner">): void }, remove: (segmentation: string) => Promise<void>): void {
  actions.add("the Segmentations module", { label: "Remove from scene", title: "Unloads it from this session. Anything saved to the DICOM database stays there.", run: (ids) => { for (const id of ids) void remove(id); } });
}

export function registerSegmentationsPanel(shell: AppShell, open: OpenSegmentations, actions?: { for(item: string): readonly ScanAction[]; add(owner: string, a: Omit<ScanAction, "owner">): void }, merge?: MergeHost): { refresh(): void; remove(segmentation: string): Promise<void> } {
  let root: HTMLElement | null = null;
  const status = (s: string) => shell.setStatus(s);
  let chosen = "";
  let filter = "";
  /** Folded branches, per segmentation, by node id (the set holds what is closed; critic 2026-09-22, 3.2: one set for the
   *  panel folded only the chosen one). */
  const closedBy = new Map<string, Set<string>>();
  /** The New term form's state while it is open (version 1's termForm); none when closed. */
  let termForm: { name: string; category: string; target: string; rgb?: [number, number, number] } | null = null;
  /** The chosen segmentation's folded branches and tree, as last drawn. */
  let closed = new Set<string>();
  let lastTree: AnatomyNode[] = [];
  /** Rows chosen in the tree, by node id (a click chooses one, ⌘-click adds one; version 1's selection). */
  const selected = new Set<string>();

  /** A segmentation's structures as the tree reads them: each one's number, name, color and visibility as the core holds
   *  them, and the structure it is (a scene's `structure`, kept by the module; the tree finds its place by it). */
  const segmentsOf = (id: string): (SceneSegment & { opacity: number })[] => {
    const s = open.list().find((x) => x.segmentation === id);
    // As the phase on screen is shown, since the controls change that phase (version 1's shownMember; the night fixes'
    // critic, 2026-11-29, finding 2: the tree read the chosen row's phase while its clicks changed the one on screen).
    const look = open.lookOf(open.shownMemberOf(id)), st = open.stateOf(open.shownMemberOf(id));
    if (!s || !look || !st) return [];
    // SHOWN IS DRAWN, in the slices or in 3D, in every list here (2026-12-21; the critic, finding 1: an open eye under
    // Structures over a segmentation hidden by its own eye).
    const drawn = new Set(st.structures.filter((x) => drawnIn(st, x, "2D") || drawnIn(st, x, "3D")).map((x) => x.value));
    return s.structures.map((x, i) => ({
      labelValue: x.value, name: x.name,
      color: [look.colors[3 * i], look.colors[3 * i + 1], look.colors[3 * i + 2]],
      visible: drawn.has(x.value), opacity: look.structureOpacity[i],
      ...(typeof x.kept.structure === "string" && x.kept.structure ? { structure: x.kept.structure } : {}),
    }));
  };
  // The tree read in the segmentation's own terminology first (its Named in), then the others loaded, then the built-in
  // tables (version 1's context).
  const treeOf = (id: string) => buildSegmentTree(segmentsOf(id), open.namedIn(id), open.terms);
  const modelOf = (id: string): string | undefined => {
    const m = open.list().find((x) => x.segmentation === id)?.kept.model;
    return typeof m === "string" ? m : undefined;
  };
  /** The brain's structures arrive open, every parcel in its own color (Ron, 2026-10-20: "the freesurfer parcels are
   *  colorized"). */
  const arrivesOpen = (id: string) => isBrainResult(open.nameOf(id)) || /^fastsurfer:/.test(modelOf(id) ?? "");
  /** One segmentation's folded state: the scene's; else open when small or a brain, folded to its systems when large. */
  const groupsOf = (id: string) => sceneGroups(open.list().find((x) => x.segmentation === id)?.kept ?? {});
  /** The folded groups as last read or written here, by segmentation: a scene opened again over one gives it new groups,
   *  and the tree is read again from them (critic 2026-11-21, piece 4a, finding 1: the picture took the scene's folding and
   *  the tree kept its own, and the next click undid the scene's). */
  const seen = new Map<string, string>();
  const closedFor = (id: string, tree: AnatomyNode[]): Set<string> => {
    let set = closedBy.get(id);
    if (!set) {
      const groups = groupsOf(id);
      set = arrivalClosed(tree, groups, arrivesOpen(id));
      closedBy.set(id, set);
      seen.set(id, JSON.stringify(groups ?? []));
    }
    return set;
  };
  /** The colors each segmentation's groups were last taken with: a group that is also a structure (the Heart holding the
   *  heart and an auricular appendage) is drawn in that structure's color, so a color changed makes its groups again. */
  const colorsAt = new Map<string, string>();
  const colorsOf = (id: string) => JSON.stringify(open.lookOf(id)?.colors ?? []);
  /** Tells the core which groups of one segmentation draw in one color. `fresh`: its tree made again (its colors changed
   *  since the tree last drawn). */
  const publishFor = (id: string, fresh = false) => {
    const tree = !fresh && id === chosen && lastTree.length ? lastTree : treeOf(id);
    colorsAt.set(id, colorsOf(id));
    const groups = foldedGroups(tree, closedFor(id, tree), id === chosen && filter.trim().length > 0);
    // What is written is recorded first: setFolds says the change at once, and the notice must not take this panel's own
    // write for a scene's (critic 2026-11-21, piece 4a, round 2, R2-1: Open all folded the tree straight back).
    seen.set(id, JSON.stringify(groups.length ? groups : []));
    open.setFolds(id, groups);
  };
  // ONE FOLDED AS ANOTHER IS (2026-11-27; Ron: one grouping on every frame of a segmentation in time): the same rows of the
  // tree folded (the tree's rows are the anatomy's, the same on every frame), those this one has; its groups then in its own
  // structures' colors. The Sequences module asks it at a step, through the list (foldLike).
  const foldAs = (id: string, like: string): boolean => {
    const from = closedBy.get(like) ?? closedFor(like, treeOf(like));
    const ids = new Set<string>();
    const walk = (n: AnatomyNode) => { ids.add(n.id); n.children.forEach(walk); };
    const tree = treeOf(id);
    tree.forEach(walk);
    const next = new Set([...from].filter((x) => ids.has(x)));
    const had = closedBy.get(id);
    if (had && had.size === next.size && [...next].every((x) => had.has(x))) return false;
    closedBy.set(id, next);
    if (id === chosen) closed = next;
    publishFor(id);
    return true;
  };
  open.foldLikeWith((id, like) => { if (foldAs(id, like)) schedule(); });
  /** THE PERSON FOLDED OR OPENED ONE: every member of its segmentation in time with it (one grouping on every frame; the
   *  critic of 2026-11-27, frame grouping, finding 3: a fold made on one member while another frame was shown changed
   *  nothing on screen and the next step undid it). */
  const folded = (id: string) => { publishFor(id); for (const m of open.companionsOf(id)) foldAs(m, id); };

  // ON THE MEMBER ON SCREEN (version 1's setSegmentVisible: `segId = shownMember(live, segId)`, render/demos/
  // segmentations-panel.ts at the branch v1; the whole-system review of 2026-11-28, finding 5): a row of a segmentation in
  // time acts on the phase shown, whichever phase's row it is; the step's hand-over carries the look on from there.
  // LINK ROWS (Ron, 2026-12-11: "build it as drawn", mockups/two-studies-rows-2026-12-10.html; TWO-ROWS-PLAN.md piece 5;
  // his words 2026-12-10: "Linking would allow me to do this once and affect both rows"): with it on, hiding a structure,
  // making it see-through or giving it a color does the same to the structure of the same name in every other segmentation
  // open made by the same network (the other study's row, and the other passes of this one). Matched by the network's name
  // for the structure (recommended; Ron's answer pending, TWO-ROWS-PLAN.md), here alone (counterparts). Off when Albula
  // starts (recommended; pending).
  // Its state is the core's since 2026-12-12 (core/links.ts): the toolbar shows the same switch.
  let linkRows = linkSegmentations();
  onLinkSegmentations(() => { linkRows = linkSegmentations(); schedule(); });
  const networkOf = (id: string) => modelOf(id) ?? "";
  const linkList = () => open.list().map((x) => ({ segmentation: x.segmentation, ...(networkOf(x.segmentation) ? { network: networkOf(x.segmentation) } : {}), structures: x.structures }));
  /** The structures of the same names in every other segmentation of the same network (link-rows.ts). */
  const counterparts = (id: string, labels: readonly number[]) => counterpartsOf(linkList(), id, labels, open.companionsOf(id));
  const hasCounterparts = (id: string) => !!networkOf(id) && open.list().some((x) => x.segmentation !== id && !open.companionsOf(id).includes(x.segmentation) && networkOf(x.segmentation) === networkOf(id));
  /** One change to structures of a segmentation, and with Link rows on to their counterparts. `each` gives a structure's
   *  change from its number; `eachLinked`, when given, a counterpart's, from its segmentation and number. */
  const restyleLinked = (id: string, labels: number[], each: (value: number) => SegmentationLook["structures"][number], eachLinked?: (segmentation: string, value: number) => SegmentationLook["structures"][number]) => {
    void open.restyle(open.shownMemberOf(id), { structures: labels.map(each) });
    if (!linkRows) return;
    for (const c of counterparts(id, labels)) void open.restyle(open.shownMemberOf(c.segmentation), { structures: c.values.map((v) => eachLinked ? eachLinked(c.segmentation, v) : each(v)) });
  };
  /** A STRUCTURE SHOWN OR HIDDEN; WITH LINK SEGMENTATIONS ON, ITS COUNTERPARTS TOO, with its own switches in the slices and in
   *  3D (2026-12-13: link-rows.ts switchesFor), so the other row shows it in the same views. */
  const setVisible = (id: string, labels: number[], visible: boolean) => {
    const from = open.stateOf(open.shownMemberOf(id))?.structures ?? [];
    // SHOWN, EACH IS DRAWN: one in a hidden segmentation brings it back with what was asked for alone (open.showStructures),
    // here and, linked, in the counterparts.
    if (visible) {
      void open.showStructures(open.shownMemberOf(id), labels);
      if (!linkRows) return;
      for (const c of counterparts(id, labels)) {
        const m = open.shownMemberOf(c.segmentation), structures = open.list().find((x) => x.segmentation === c.segmentation)?.structures ?? [];
        void open.restyle(m, { structures: c.values.map((value) => ({ value, visible, ...switchesFor(from, structures, value) })) });
        const st = open.stateOf(m);
        if (st && !st.visible && !st.visible3D) void open.showStructures(m, c.values);
      }
      return;
    }
    restyleLinked(id, labels, (value) => ({ value, visible }),
      (seg, value) => ({ value, visible, ...switchesFor(from, open.list().find((x) => x.segmentation === seg)?.structures ?? [], value) }));
  };
  const setOpacity = (id: string, labels: number[], opacity: number) => restyleLinked(id, labels, (value) => ({ value, opacity }));
  /** A STRUCTURE'S COLOR, chosen (Slicer: a double-click on a segment's color, or a click on its color button, opens the
   *  color chooser when its terminology selector is off, its terminology selector when on, the default;
   *  qMRMLSegmentsTableView onSegmentsTableDoubleClicked; Slicer changes the segment's own color, Albula its look): every
   *  structure under the row clicked. */
  const setColor = (id: string, labels: number[], color: [number, number, number]) => restyleLinked(id, labels, (value) => ({ value, color }));

  /** Remove from scene: closes it; a segmentation not saved in a database asks first (version 1's rule; today every one
   *  open came from a database, until Merge, piece 6). A SEGMENTATION IN TIME GOES WHOLE, every phase, as the Scenes list
   *  removes a series in time whole (the whole-system review of 2026-11-28, finding 2: one phase removed, the next phase's
   *  drawn in its place). */
  const remove = async (id: string) => {
    const s = open.list().find((x) => x.segmentation === id);
    if (!s) return;
    const family = [id, ...open.companionsOf(id)];
    const unsaved = family.filter((m) => !open.list().find((x) => x.segmentation === m)?.series);
    if (unsaved.length) {
      // A segmentation in time goes with every phase: said, with how many of them are lost (the night fixes' critic,
      // finding 6: the question named the row clicked, "It is not saved", whichever phase was not).
      const body = family.length === 1 ? "<p>It is not saved to the DICOM database. Removing it from the scene loses it.</p>"
        : `<p>Every phase of it goes (${family.length}). ${unsaved.length === family.length ? "None of them is" : `${unsaved.length} of them ${unsaved.length === 1 ? "is" : "are"}`} not saved to the DICOM database; removing ${unsaved.length === 1 ? "it" : "them"} from the scene loses ${unsaved.length === 1 ? "it" : "them"}.</p>`;
      const ok = await shell.confirm({ title: `Remove “${open.nameOf(id) ?? "it"}” from the scene?`, ok: "Remove", cancel: "Keep", destructive: true,
        body: `${body}<p>Is this what you meant to do, or was it a click by accident?</p>` });
      if (!ok) return;
    }
    for (const m of family) open.close(m, true); // taken out by the person: the next save leaves it out of the scene (step 6 piece 5a)
  };

  /** A button that waits for a later step: where it will be, dashed, doing nothing (the mockup's marks). */
  const waiting = (label: string, title: string, cls = "sl-tool") => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `${cls} sl-waits`;
    b.textContent = label;
    b.title = title;
    b.setAttribute("aria-disabled", "true");
    return b;
  };

  function rowFor(id: string, n: AnatomyNode, depth: number, out: HTMLElement, look: Map<number, number>, path = "") {
    if (!matchesPath(n, words(filter), path)) return;
    const isClosed = closed.has(n.id) && !filter.trim();
    const all = leaves([n]);
    const on = all.filter((x) => x.visible !== false).length;
    const state = !all.length || on === 0 ? "none" : on === all.length ? "all" : "some";

    const row = document.createElement("div");
    row.className = "sl-anat-row" + (selected.has(n.id) ? " sl-anat-sel" : "");
    row.style.setProperty("--depth", String(depth));
    row.dataset.id = n.id;

    const eye = document.createElement("button");
    eye.className = "sl-anat-eye" + (state === "none" ? " sl-anat-off" : state === "some" ? " sl-anat-mixed" : "");
    eye.type = "button";
    eye.innerHTML = eyeSvg(state === "none" ? "hidden" : state === "some" ? "some" : "shown");
    eye.title = state === "all" ? "Hide" : state === "none" ? "Show" : "Some hidden — click to show all";
    eye.addEventListener("click", (e) => {
      e.stopPropagation();
      const labels = labelsUnder(n);
      if (labels.length) setVisible(id, labels, state !== "all");
    });

    // SEE-THROUGH, the third column (Ron, with lung vessels inside lung lobes: "it would be helpful to make the lung lobes
    // transparent"): on a group it acts on everything under it; a mixed group shows as mixed.
    const ls = labelsUnder(n);
    const k = ls.filter((l) => (look.get(l) ?? 1) < 1).length;
    const cs = k === 0 ? "none" : k === ls.length ? "all" : "some";
    const ghost = document.createElement("button");
    ghost.className = "sl-anat-ghost" + (cs === "all" ? " sl-anat-ghost-on" : cs === "some" ? " sl-anat-ghost-mixed" : "");
    ghost.type = "button";
    ghost.textContent = "◐";
    ghost.title = (cs === "all" ? "Solid again" : cs === "none" ? "See-through in 3D (40%)" : "Some see-through — click to make all see-through");
    ghost.addEventListener("click", (e) => {
      e.stopPropagation();
      if (ls.length) setOpacity(id, ls, cs === "all" ? 1 : SEE_THROUGH);
    });

    const chip = document.createElement("span");
    chip.className = "sl-anat-chip";
    if (n.color) {
      const c = n.color.map((v) => (v <= 1 ? Math.round(v * 255) : Math.round(v)));
      chip.style.background = `rgb(${c[0]},${c[1]},${c[2]})`;
      chip.title = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
      // A CLICK ON THE COLOR CHOOSES ANOTHER (TWO-ROWS-PLAN.md piece 5): Albula's box of swatches beside it, this one
      // marked, the LNQ lymph nodes' blue among them (color-chooser.ts, with Other colors…, the computer's own chooser, since 2026-12-16; once it never appeared in Albula's
      // window, TRACKING-LIST.md item 96); on a structure's row, or an open group's (every structure under it, as its eye
      // acts). Not on a folded group, drawn in its group's color whatever its structures' (code critic, finding 5). FROM THE
      // KEYBOARD TOO (the nightly critic of 2026-12-15, finding 8): reached by Tab, opened with Return or the space bar; after
      // a choice the panel is drawn again, and the focus goes to the same color in it.
      const labels = labelsUnder(n);
      if (labels.length && !(isClosed && n.children.length)) {
        chip.classList.add("sl-anat-chip-pick");
        chip.title = `rgb(${c[0]}, ${c[1]}, ${c[2]}). Click to choose another color${linkRows && hasCounterparts(id) ? " (Link segmentations is on: the others too)" : ""}`;
        chip.setAttribute("role", "button");
        chip.setAttribute("aria-label", `Color of ${n.name}: rgb(${c[0]}, ${c[1]}, ${c[2]})`);
        chip.tabIndex = 0;
        const key = `${id}|${labels.join(",")}`;
        chip.dataset.chip = key;
        const choose = () => openColorChooser(chip, c, (rgb) => {
          setColor(id, labels, [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255]);
          requestAnimationFrame(() => {
            const again = [...document.querySelectorAll<HTMLElement>(".sl-anat-chip-pick")].find((x) => x.dataset.chip === key);
            if (again && document.activeElement !== again) again.focus();
          });
        });
        chip.addEventListener("click", (e) => { e.stopPropagation(); choose(); });
        chip.addEventListener("keydown", (e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          e.stopPropagation();
          choose();
        });
      }
    } else chip.classList.add("sl-anat-chip-none");

    const label = document.createElement("div");
    label.className = "sl-anat-label";
    label.style.setProperty("--depth", String(depth));
    const tw = document.createElement("button");
    tw.className = "sl-anat-twisty";
    tw.type = "button";
    // The full-size triangles, ▶ and ▼ (Ron, three times: "the triangles in segmentations are too small for me").
    tw.textContent = n.children.length ? (isClosed ? "▶" : "▼") : "";
    tw.disabled = !n.children.length;
    if (n.children.length) {
      tw.title = isClosed ? "Expand" : "Collapse";
      // It acts on what the row shows: while a search is typed every branch is drawn open (critic 2026-09-22, 3.1).
      tw.addEventListener("click", (e) => {
        e.stopPropagation();
        if (isClosed) closed.delete(n.id); else closed.add(n.id);
        folded(id);
        render();
      });
    }
    const name = document.createElement("span");
    name.className = "sl-anat-name";
    name.textContent = n.name;
    // WHAT THE LABEL COVERS, where it is known to differ from what the name promises (a rib without its head): the model's
    // definition, observed and sourced (definitions.ts), on the structure's own row.
    if (n.structure) {
      const d = definitionFor(modelOf(id), n.structure);
      if (d) { name.title = `${d.says}\n\n${d.source}`; name.classList.add("sl-anat-defined"); }
    }
    // The number says what it counts (Ron: "What is the meaning of the numbers?"): how many structures are in a group.
    if (n.children.length && n.labelValue === undefined) {
      const count = document.createElement("span");
      count.className = "sl-anat-count";
      count.textContent = String(all.length);
      count.title = `${all.length} structure${all.length === 1 ? "" : "s"} in this group`;
      name.appendChild(count);
    }
    label.append(tw, name);
    row.append(eye, ghost, chip, label);
    row.addEventListener("click", (e) => {
      if (!(e.metaKey || e.ctrlKey)) selected.clear();
      if (selected.has(n.id)) selected.delete(n.id); else selected.add(n.id);
      render();
    });
    out.appendChild(row);
    if (!isClosed) for (const c of n.children) rowFor(id, c, depth + 1, out, look, `${path} ${n.name.toLowerCase()}`);
  }

  // SEGMENTATIONS BY STRUCTURE (Ron, 2026-12-12: "managing segmentations right now is overwhelming"; the mockup
  // segmentation-visibility-2026-12-12.html, "yes, that's the direction", "when ready, build it"; by-structure.ts). Above the
  // list of segmentations: Show, which sets every structure at once, and one list of the structures of every open
  // segmentation, one eye each, reaching that structure wherever it is. Show is three buttons, not the mockup's pop-up: one
  // click instead of two, and no state to keep in step with the eyes (the mockup's critic, finding 9). Not here yet: My
  // choices (kept, updated or saved as new, earlier versions kept, as a scene), see-through and color in this list.
  /** The list of segmentations and one segmentation's tree: folded under the one list of structures until opened, and kept
   *  so across the panel's redraws (it is drawn anew at every change). */
  let oneAtATime = false;
  const remembered = (body: HTMLElement) => {
    const d = body.parentElement as HTMLDetailsElement;
    d.addEventListener("toggle", () => { oneAtATime = d.open; });
  };
  const closedAll = new Set<string>();
  let foldedOnce = false;
  function showAndAllStructures(ids: readonly string[]) {
    const segs = ids.map((id) => ({ segmentation: id, structures: segmentsOf(id) }));
    const list = byStructure(segs);
    /** Each segmentation's switches now, as the phase on screen has them (slices-and-3d.ts). */
    const states = new Map(ids.map((id) => [id, open.stateOf(open.shownMemberOf(id))]));
    /** Whether the structure at `p` is drawn in `view` now. */
    const drawnAt = (p: { segmentation: string; value: number }, view: View) => {
      const st = states.get(p.segmentation), s = st?.structures.find((x) => x.value === p.value);
      return !!st && !!s && drawnIn(st, s, view);
    };
    /** SHOWN IS DRAWN, in the slices or in 3D (2026-12-21; the critic of the one-row mockup, finding 1): the structure's own
     *  eye alone read "shown" while its segmentation was hidden. */
    const isShown = (p: { segmentation: string; value: number }) => drawnAt(p, "2D") || drawnAt(p, "3D");
    /** Shows or hides the list's structures `numbers` wherever they are; shown, each with its own switches as they were, a
     *  hidden segmentation coming back with them alone (open.showStructures). */
    const setAll = (numbers: readonly number[], show: boolean) => {
      for (const [id, values] of placesBySegmentation(list, numbers)) {
        const m = open.shownMemberOf(id); // read at the click
        void (show ? open.showStructures(m, values) : open.restyle(m, { structures: values.map((value) => ({ value, visible: false })) }));
      }
    };
    /** [2D] or [3D] clicked: the list's structures `numbers` shown in `view`, or taken out of it, in every segmentation that
     *  holds them (both rows of Two Studies), each as the phase on screen is (slices-and-3d.ts switchView). */
    const switchAll = (numbers: readonly number[], view: View, on: boolean) => {
      for (const [id, values] of placesBySegmentation(list, numbers)) {
        const m = open.shownMemberOf(id), st = open.stateOf(m); // read now: a phase's earlier member may have just changed it
        if (st) void open.restyle(m, switchView(st, values, view, on));
      }
    };

    const showSec = shell.section(root!, "Show", { open: true, band: "3d" });
    const row = shell.actions(showSec);
    for (const choice of SHOW_CHOICES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sl-tool";
      b.textContent = choice;
      b.title = choice === "Tumor follow-up"
        ? "The lymph nodes, with the bronchi, the spine and its muscles, the heart and large vessels, the kidneys, the hip bones and femurs; the rest hidden"
        : choice === "All structures" ? "Every structure of every segmentation shown" : "Every structure hidden";
      b.addEventListener("click", () => {
        for (const s of segs) {
          // One hidden everywhere comes back, or "All structures" would leave it out (2026-12-21).
          if (choice === "All structures") { void open.showStructures(open.shownMemberOf(s.segmentation), s.structures.map((x) => x.labelValue)); continue; }
          const now = open.stateOf(open.shownMemberOf(s.segmentation)); // read at the click
          // EACH STRUCTURE'S OWN SWITCHES IN THE SLICES AND IN 3D (2026-12-13): Tumor follow-up, which says where (below),
          // puts them on again, so what it shows is shown where its segmentation is; All structures opens every eye and
          // keeps them (eyeOpened: a segmentation brought into the slices for one structure does not flood them with the
          // rest); Nothing closes the eyes and keeps them, for the eyes to give back.
          const values = s.structures.map((x) => {
            const shown = shownUnder(choice, x);
            if (choice === "Tumor follow-up") return { value: x.labelValue, visible: shown, visible2D: true, visible3D: true };
            const own = now?.structures.find((y) => y.value === x.labelValue);
            return shown ? eyeOpened(own ?? { value: x.labelValue }) : { value: x.labelValue, visible: false };
          });
          // Tumor follow-up also says where: the lymph nodes in the slices and in 3D, everything else in 3D only (Ron,
          // 2026-12-12: "Segmentations should be off in the 2d views by default, with the exception of lymph nodes"; then
          // "the blue nodes are not visible in the 2D views", a scene saved with every segmentation in 3D only).
          const where = choice === "Tumor follow-up" ? { visible: isLymphNodes(open.list().find((x) => x.segmentation === s.segmentation) ?? { kept: {} }), visible3D: true } : {};
          if (values.length) void open.restyle(open.shownMemberOf(s.segmentation), { structures: values, ...where });
        }
        status(`Shown: ${choice}.`);
      });
      row.appendChild(b);
    }

    /** A GROUP FOLDED OR OPENED ON THIS LIST, FOLDED OR OPENED IN EVERY SEGMENTATION THAT HOLDS IT (2026-12-16, Ron at a demo:
     *  "When I uncollapse the anatomical hierarchy, the colors are not updated"): the views draw each segmentation's own
     *  folded groups in one color (publishFor), so this list's arrows only redrew the list. One rule on both lists: folded is
     *  one color, open is the leaf colors (Ron, 2026-09-22). The groups' ids are the anatomy's, the same in every tree. */
    const foldEverywhere = (node: string, close: boolean) => {
      for (const id of ids) {
        const tree = treeOf(id);
        let holds = false;
        const walk = (x: AnatomyNode) => { if (x.id === node) holds = true; else x.children.forEach(walk); };
        tree.forEach(walk);
        if (!holds) continue;
        const set = closedFor(id, tree);
        if (close === set.has(node)) continue;
        if (close) set.add(node); else set.delete(node);
        closedBy.set(id, set);
        if (id === chosen) closed = set;
        folded(id);
      }
    };
    const sec = shell.section(root!, "All structures", { open: true, band: "green", note: `${list.segments.length}` });
    const tree = buildSegmentTree(list.segments, undefined, open.terms);
    // Folded to its top rows when first drawn, the lymph nodes open (Ron: "the most useful segmentation results").
    if (!foldedOnce) {
      foldedOnce = true;
      const walk = (n: AnatomyNode) => { if (n.children.length && !/lymph/i.test(n.name)) closedAll.add(n.id); n.children.forEach(walk); };
      tree.forEach(walk);
      const open1 = (n: AnatomyNode): boolean => /lymph/i.test(n.name) || n.children.some(open1);
      const unfoldTo = (n: AnatomyNode) => { if (open1(n)) { closedAll.delete(n.id); n.children.forEach(unfoldTo); } };
      tree.forEach(unfoldTo);
    }
    const draw = (n: AnatomyNode, depth: number) => {
      const numbers = labelsUnder(n);
      const places = numbers.flatMap((v) => list.places.get(v) ?? []);
      const state = shownIn(places, isShown);
      const r = document.createElement("div");
      r.className = "sl-anat-row sl-all-row"; // sl-all-row: told apart from one segmentation's tree (its tests find those)
      r.style.setProperty("--depth", String(depth));
      const eye = document.createElement("button");
      eye.className = "sl-anat-eye" + (state === "none" ? " sl-anat-off" : state === "some" ? " sl-anat-mixed" : "");
      eye.type = "button";
      eye.innerHTML = eyeSvg(state === "none" ? "hidden" : state === "some" ? "some" : "shown");
      const where = new Set(places.map((p) => p.segmentation)).size;
      eye.title = `${state === "all" ? "Hide" : state === "none" ? "Show" : "Some hidden — click to show all"} (in ${where} segmentation${where === 1 ? "" : "s"})`;
      eye.addEventListener("click", (e) => { e.stopPropagation(); if (numbers.length) setAll(numbers, state !== "all"); });
      const chip = document.createElement("span");
      chip.className = "sl-anat-chip";
      if (n.color) {
        const c = n.color.map((v) => (v <= 1 ? Math.round(v * 255) : Math.round(v)));
        chip.style.background = `rgb(${c[0]},${c[1]},${c[2]})`;
      } else chip.classList.add("sl-anat-chip-none");
      const label = document.createElement("div");
      label.className = "sl-anat-label";
      label.style.setProperty("--depth", String(depth));
      const isClosed = closedAll.has(n.id);
      const tw = document.createElement("button");
      tw.className = "sl-anat-twisty";
      tw.type = "button";
      tw.textContent = n.children.length ? (isClosed ? "▶" : "▼") : "";
      tw.disabled = !n.children.length;
      if (n.children.length) {
        tw.title = isClosed ? "Expand" : "Collapse";
        tw.addEventListener("click", (e) => { e.stopPropagation(); if (isClosed) closedAll.delete(n.id); else closedAll.add(n.id); foldEverywhere(n.id, !isClosed); render(); });
      }
      const name = document.createElement("span");
      name.className = "sl-anat-name";
      name.textContent = n.name;
      if (n.children.length && n.labelValue === undefined) {
        const count = document.createElement("span");
        count.className = "sl-anat-count";
        count.textContent = String(numbers.length);
        count.title = `${numbers.length} structure${numbers.length === 1 ? "" : "s"} in this group`;
        name.appendChild(count);
      }
      label.append(tw, name);
      // A CLICK ON THE COLOR CHOOSES ANOTHER HERE TOO (2026-12-16: Ron's first try at Albula choosing the color was on this
      // list, where the square did nothing): Albula's box of swatches, and Other colors…; the color given to the structure in
      // every segmentation that holds it, as its eye acts here. Not on a folded group (drawn in its group's color).
      if (n.color && numbers.length && !(isClosed && n.children.length)) {
        const c = n.color.map((v) => (v <= 1 ? Math.round(v * 255) : Math.round(v)));
        chip.classList.add("sl-anat-chip-pick");
        chip.title = `rgb(${c[0]}, ${c[1]}, ${c[2]}). Click to choose another color (in every segmentation that has it)`;
        chip.setAttribute("role", "button");
        chip.setAttribute("aria-label", `Color of ${n.name}: rgb(${c[0]}, ${c[1]}, ${c[2]})`);
        chip.tabIndex = 0;
        const choose = () => openColorChooser(chip, c, (rgb) => {
          for (const [id, values] of placesBySegmentation(list, numbers)) setColor(id, values, [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255]);
        });
        chip.addEventListener("click", (e) => { e.stopPropagation(); choose(); });
        chip.addEventListener("keydown", (e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          e.stopPropagation();
          choose();
        });
      }
      // [2D] AND [3D] AT THE ROW'S END (slices-and-3d.ts; Ron, 2026-12-13): lit when every structure under the row is drawn
      // there, half-lit when some are, unlit when none; a click shows all of them there, or, when all are, takes them out.
      const viewButton = (view: View) => {
        const state = shownIn(places, (p) => drawnAt(p, view));
        const b = document.createElement("button");
        b.type = "button";
        b.className = "sl-anat-view";
        b.textContent = view;
        b.setAttribute("aria-pressed", state === "all" ? "true" : state === "some" ? "mixed" : "false");
        const there = view === "2D" ? "in the slices" : "in 3D";
        b.title = `${state === "all" ? `Shown ${there} — click to hide it there` : state === "none" ? `Not shown ${there} — click to show it there` : `Some shown ${there} — click to show all there`} (in ${where} segmentation${where === 1 ? "" : "s"})`;
        b.addEventListener("click", (e) => { e.stopPropagation(); if (numbers.length) switchAll(numbers, view, state !== "all"); });
        return b;
      };
      r.append(eye, chip, label, viewButton("2D"), viewButton("3D"));
      sec.appendChild(r);
      if (!isClosed) for (const c of n.children) draw(c, depth + 1);
    };
    for (const n of tree) draw(n, 0);
  }

  function render() { keepScroll(root, renderNow); }

  /** The rows, one for each segmentation, one in time by its member on screen. */
  const rowsNow = () => oneRowEach(open.list().map((x) => x.segmentation), (id) => open.inTime(id), (id) => open.shownMemberOf(id));
  /** The second line of each row in time, for a step to say its frame in place (the panel is not drawn again at a step). */
  let whens: { id: string; say: () => void }[] = [];
  let drawnRows = "";
  /** What the rows and lists were drawn from, apart from which frame is on screen. */
  const shapeOf = (rows: readonly string[]) => JSON.stringify(rows.map((id) => open.list().find((x) => x.segmentation === id)?.structures.map((x) => [x.value, x.name])));

  function renderNow() {
    if (!root) return;
    // ONE ROW EACH, A SEGMENTATION IN TIME BY ITS MEMBER ON SCREEN (in-time.ts; Ron, 2026-12-21, "let's do a").
    const every = open.list();
    const all = rowsNow().map((id) => every.find((r) => r.segmentation === id)!);
    // The one chosen stays chosen while its series plays: its member on screen now.
    if (chosen) chosen = open.shownMemberOf(chosen);
    if (!chosen || !all.some((r) => r.segmentation === chosen)) { chosen = all[0]?.segmentation ?? ""; selected.clear(); }
    root.innerHTML = "";
    whens = [];
    drawnRows = shapeOf(all.map((r) => r.segmentation));
    const h = document.createElement("h2");
    h.innerHTML = `${iconHtml("segmentation", "sl-pic-title")}Segmentations`;
    root.appendChild(h);
    if (!all.length) {
      const p = document.createElement("p");
      p.className = "sl-hint";
      p.textContent = "No segmentations yet. Open a scene that has some, in Load / Save.";
      root.append(p, actionsRow());
      return;
    }

    showAndAllStructures(all.map((r) => r.segmentation));

    // THE ROOTS: a list, not a tree; the things a person picks between. Since 2026-12-12 (segmentations by structure) the
    // one list of structures comes first, above; this list and its tree are for one segmentation at a time.
    const rootsSec = shell.section(root, "Segmentations", { open: oneAtATime, band: "green", note: `${all.length}` });
    remembered(rootsSec);
    rootsSec.tabIndex = -1;
    for (const r of all) {
      const id = r.segmentation;
      const time = open.inTime(id), members = time?.members ?? [id];
      // The phase on screen's switches, as the controls act on it (finding 2).
      const st = open.stateOf(open.shownMemberOf(id)), look = open.lookOf(open.shownMemberOf(id));
      const item = document.createElement("div");
      item.className = "sl-seg-root" + (time ? " sl-seg-root-time" : "") + (id === chosen ? " sl-seg-root-on" : "");
      item.dataset.id = id;
      const getName = () => open.nameOf(open.shownMemberOf(id)) ?? "";
      const nm = document.createElement("span");
      nm.className = "sl-seg-root-name";
      nm.textContent = time ? twoLines(getName())[0] : getName();
      // The full name on hover (Ron, 2026-09-22, having mixed up two lung-vessel sets: "showing that on hover would have
      // prevented me").
      nm.title = getName();
      const commit = (v: string) => { const a = open.rename(id, v); return a.ok ? undefined : a.reason; };
      makeNameEditable(nm, { get: getName, commit, selected: () => chosen === id });
      const cnt = document.createElement("span");
      cnt.className = "sl-hint";
      cnt.textContent = `${r.structures.length}`;
      cnt.title = `${r.structures.length} structure${r.structures.length === 1 ? "" : "s"}`;
      // NOT SAVED YET, QUIETLY (the mockup's state 2): the Scene button's yellow is what asks; ⋯ offers Save to DICOM.
      // One in time, when any frame's is not.
      const notSaved = members.filter((m) => !every.find((x) => x.segmentation === m)?.series).length, unsaved = notSaved > 0;
      const mark = document.createElement("span");
      mark.className = "sl-hint sl-seg-unsaved";
      if (unsaved) { mark.textContent = "not saved"; mark.title = `${members.length > 1 ? `${notSaved} of its ${members.length} frames not` : "Not"} saved in a database yet: Save writes ${notSaved > 1 ? "them" : "it"}, or Save to DICOM in ⋯`; }
      // THE EYE COVERS THE SLICES AND 3D (open-segmentations.ts setShown; Ron, 2026-09-21).
      // As the phase on screen is (finding 5): the eye acts on it, so it says its state.
      // IN THE SLICES, IN 3D ONLY, OR NOWHERE (the UI critic of 2026-12-11, finding 1: one opened in Two Studies is drawn in
      // 3D only, and the eye, reading the slices alone, said "Hidden" beside 3D views full of anatomy; the first click then
      // put it into the slices instead of hiding it). Shown anywhere, a click hides it.
      // WHAT IS DRAWN (2026-12-21): with every structure's eye closed nothing is, and the eye says hidden; its click then
      // opens them (open.setShown).
      const in2D = !!st && anyDrawnIn(st, "2D"), in3D = !!st && anyDrawnIn(st, "3D");
      const shown = in2D || in3D;
      const eye = document.createElement("button");
      // IN THE SLICES ONLY IS SAID TOO (2026-12-21): the open eye over nothing in 3D is what Ron saw ("something is rotten").
      eye.className = "sl-anat-eye" + (in2D && in3D ? "" : shown ? " sl-anat-mixed" : " sl-anat-off");
      eye.type = "button";
      eye.innerHTML = eyeSvg(in2D && in3D ? "shown" : shown ? "some" : "hidden");
      eye.title = in2D && in3D ? "Showing in the views — click to hide" : in3D ? "Showing in 3D only — click to hide" : in2D ? "Showing in the slices only — click to hide" : "Hidden — click to show";
      eye.addEventListener("click", (e) => { e.stopPropagation(); open.setShown(open.shownMemberOf(id), !shown); });
      // SEE-THROUGH FOR THE WHOLE SEGMENTATION (Ron: "each segmentation can be made transparent").
      const ops = look?.structureOpacity ?? [];
      const clearN = ops.filter((o) => o < 1).length;
      const rcs = clearN === 0 ? "none" : clearN === ops.length ? "all" : "some";
      const ghost = document.createElement("button");
      ghost.className = "sl-anat-ghost" + (rcs === "all" ? " sl-anat-ghost-on" : rcs === "some" ? " sl-anat-ghost-mixed" : "");
      ghost.type = "button";
      ghost.textContent = "◐";
      ghost.title = (rcs === "all" ? "Solid again" : rcs === "none" ? "See-through in 3D (40%), every structure" : "Some structures see-through — click to make all see-through");
      ghost.addEventListener("click", (e) => {
        e.stopPropagation();
        setOpacity(id, r.structures.map((x) => x.value), rcs === "all" ? 1 : SEE_THROUGH);
      });
      // THE ONE WAY INTO THE SEGMENT EDITOR (Ron, 2026-09-25), waiting for it (step 8).
      const edit = waiting("Edit", "Comes with the Segment Editor", "sl-seg-edit");
      edit.addEventListener("click", (e) => e.stopPropagation());
      item.append(eye, ghost, nm, ...(unsaved ? [mark] : []), cnt, edit);
      nm.insertAdjacentHTML("beforebegin", iconHtml("segmentation"));
      /** The whole of it in `view`: every structure's own switch for it on, and the eyes open when all were closed. */
      const wholeIn = (view: View) => r.structures.map((x) => ({ value: x.value, ...(view === "2D" ? { visible2D: true } : { visible3D: true }), ...(st?.structures.some((y) => y.visible) ? {} : { visible: true }) }));
      addRowMenu(item, () => [
        { label: "Rename", run: () => startEditing(nm, getName(), commit) },
        // IN THE SLICES TOO, OR 3D ONLY (Slicer's per-segmentation 2D and 3D visibility, qMRMLSegmentationDisplayNodeWidget;
        // Ron, 2026-12-13: "The lnq segmentations don't show in the cross-sections" in a scene saved before the 12-12 rule,
        // and the eye only gives back what was: this is the one way to put one segmentation into the slices or take it out).
        // They read what the eye reads, what is drawn (the critic of 2026-12-21, finding 2).
        in2D
          ? { label: "3D only", title: "Shown in the 3D views only, not in the slices", run: () => void open.restyle(open.shownMemberOf(id), { structures: in3D ? [] : wholeIn("3D"), visible: false, visible3D: true }) }
          // Every structure's own switch in the slices on too (2026-12-13), so the whole segmentation comes into the slices.
          : { label: "Show in the slices too", title: "Shown in the slices as well as in 3D", run: () => void open.restyle(open.shownMemberOf(id), { structures: in3D ? wholeIn("2D") : wholeIn("2D").map((x) => ({ ...x, visible3D: true })), visible: true, visible3D: true }) },
        // In the slices and not in 3D: the way into 3D (2026-12-21; there was none on this row but by way of "3D only").
        ...(in2D && !in3D ? [{ label: "Show in 3D too", title: "Shown in 3D as well as in the slices", run: () => void open.restyle(open.shownMemberOf(id), { structures: wholeIn("3D"), visible: true, visible3D: true }) }] : []),
        // Other modules' actions on it, through the core (Load / Save's Save to DICOM, for one not saved yet): on every frame's
        // where the action says so, else on the one on screen (core/scan-actions.ts actionsFor).
        ...actionsFor(actions, () => open.shownMemberOf(id), members).filter((a) => a.owner !== "the Segmentations module").map((a) => ({ label: a.label, title: a.title, run: () => void Promise.resolve(a.run()).catch(() => {}) })), // said by its own card
        { label: "Remove from scene", title: "Unloads it from this session. Anything saved to the DICOM database stays there.", run: () => void remove(id) },
      ], `“${getName()}”`);
      // ONE IN TIME: the rest of its name and its frames on a second line (in-time.ts), the frame said in place at a step.
      if (time) {
        const when = document.createElement("span");
        when.className = "sl-seg-root-when";
        const say = () => {
          const t = open.inTime(id), [a, b] = twoLines(getName());
          if (t) when.textContent = [b, framesSaid(t)].filter((x) => x).join(" · ");
          if (nm.textContent !== a && !nm.querySelector("input")) nm.textContent = a;
        };
        say();
        when.title = time.members.length === time.frames ? "One for each frame; the one for the frame on screen is shown" : "Made on some of the frames; the others show the nearest earlier one";
        item.appendChild(when);
        whens.push({ id, say });
      }
      // A click on the row already chosen changes nothing and does not redraw (a redraw under a double-click lost the
      // rename field: Ron, 2026-09-22).
      item.addEventListener("click", () => { rootsSec.focus({ preventScroll: true }); if (chosen === id) return; chosen = id; selected.clear(); render(); });
      rootsSec.appendChild(item);
    }
    // RETURN (F2 in Windows and Linux) RENAMES THE CHOSEN ONE, as the Finder does (the mockup's mark).
    rootsSec.addEventListener("keydown", (e) => {
      if (!isRenameKey(e) || (e.target as HTMLElement).closest("input")) return;
      const nm = rootsSec.querySelector<HTMLElement>(`.sl-seg-root[data-id="${CSS.escape(chosen)}"] .sl-seg-root-name`);
      if (!nm) return;
      e.preventDefault();
      startEditing(nm, open.nameOf(open.shownMemberOf(chosen)) ?? "", (v) => { const a = open.rename(chosen, v); return a.ok ? undefined : a.reason; });
    });

    // THE TREE.
    const current = all.find((r) => r.segmentation === chosen)!;
    const treeSec = shell.section(root, "Structures", { open: oneAtATime, band: "green", note: `${current.structures.length}` });
    remembered(treeSec);
    const fresh = all.filter((r) => !closedBy.has(r.segmentation)).map((r) => r.segmentation);
    const tree = treeOf(chosen);
    lastTree = tree;
    closed = closedFor(chosen, tree);
    // A segmentation that arrived with no folding of its own is folded now (version 1: asked before any is folded).
    for (const id of fresh) if (!groupsOf(id)) publishFor(id);
    const opacityOf = new Map(segmentsOf(chosen).map((x) => [x.labelValue, x.opacity]));

    const find = document.createElement("input");
    find.type = "search";
    find.className = "sl-anat-filter sl-search";
    find.title = "Type a structure's name to find it in the tree";
    find.setAttribute("aria-label", "Find a structure");
    find.value = filter;

    // THE EYE AT THE HEAD OF THE EYE COLUMN, Show / Hide all (Ron, 2026-10-21: "I like the eye icon. Its compact and
    // intuitive"); its tooltip says what the click does.
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "sl-anat-eye sl-anat-all";
    let act = showHideAllState([], false);
    const updateAll = () => {
      act = showHideAllState(matchingLeaves(tree, filter.trim().toLowerCase()), filter.trim().length > 0);
      allBtn.innerHTML = eyeSvg(act.show ? "hidden" : "shown");
      allBtn.title = `${act.label}: ${act.title.charAt(0).toLowerCase()}${act.title.slice(1)}`;
      allBtn.setAttribute("aria-label", act.label);
      allBtn.disabled = act.labels.length === 0;
    };
    updateAll();
    allBtn.addEventListener("click", () => { if (act.labels.length) setVisible(chosen, act.labels, act.show); });

    // FOLD GROUPS / OPEN ALL: the label says which of the two the click does (Ron, 2026-09-22: "a toggle between collapsed
    // my way (partially collapsed) and all open").
    const foldBtn = document.createElement("button");
    foldBtn.type = "button";
    foldBtn.className = "sl-tool";
    const overview = overviewOf(tree);
    let allFolded = false;
    const updateFold = () => {
      const searching = filter.trim().length > 0;
      allFolded = overview.size > 0 && [...overview].every((x) => closed.has(x));
      foldBtn.textContent = allFolded ? "Open all" : "Fold groups";
      foldBtn.disabled = overview.size === 0 || searching;
      foldBtn.title = searching ? "Clear the search to fold the tree again"
        : allFolded ? "Show every structure, each in its own color"
        : "Show the systems with their groups folded — a folded group draws as one color";
    };
    updateFold();
    foldBtn.addEventListener("click", () => {
      closed.clear();
      if (!allFolded) for (const x of overview) closed.add(x);
      folded(chosen);
      render();
    });
    const findRow = document.createElement("div");
    findRow.className = "sl-anat-findrow";
    findRow.append(allBtn, find, foldBtn);
    treeSec.appendChild(findRow);
    // LINK ROWS, shown when another segmentation of the same network is open (the other study's row, another pass).
    if (hasCounterparts(chosen)) {
      const lab = document.createElement("label");
      lab.className = "sl-anat-link";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = linkRows;
      box.addEventListener("change", () => { setLinkSegmentations(box.checked); });
      lab.title = `On: hiding a structure, making it see-through or giving it a color does the same to the structure of the same name in every other open segmentation made by ${networkOf(chosen)} (the other row, the other acquisitions). Off: to this segmentation only`;
      lab.append(box, " Link segmentations"); // the name approved 2026-12-12 ("link segmentations visibility"); was "Link rows"
      treeSec.appendChild(lab);
    }

    const list = document.createElement("div");
    list.className = "sl-anat-tree";
    const fillList = () => {
      list.replaceChildren();
      for (const n of tree) rowFor(chosen, n, 0, list, opacityOf);
      if (!list.children.length) {
        const none = document.createElement("p");
        none.className = "sl-hint";
        none.textContent = filter ? `No structure matches “${filter}”.` : "This segmentation has no structures.";
        list.appendChild(none);
      }
    };
    fillList();
    treeSec.appendChild(list);
    // COLORS OTHER THAN ALBULA'S, said once, with the one button (version 1's schemeRow; Ron, 2026-09-25: what arrives keeps
    // its colors, nobody is asked; bringing it to the scheme is a click).
    const off = open.offScheme();
    if (off.length) treeSec.appendChild(schemeRow(off));
    // ITS UNDO (Ron, 2026-11-24, 08:40: "with an undo ability"), while there is something it would put back.
    if (open.colorsToPutBack() > 0) treeSec.appendChild(undoColorsRow());
    treeSec.appendChild(actionsRow());
    // NOT SAVED YET, SAID (the resident rule: "anything ... not saved is said in plain words"; critic 2026-11-21, piece 4a,
    // finding 3): saving a scene keeps its segmentations as they were opened until saving them comes (step 6 piece 5).
    const note = document.createElement("p");
    note.className = "sl-hint";
    note.textContent = "New terms last until Albula is closed or reloaded.";
    treeSec.appendChild(note);
    // A keystroke redraws the list, not the panel, so the search field keeps the focus (Ron, 2026-09-21: "The search in the
    // segmentations module requires a click after each letter. Not workable.").
    find.addEventListener("input", () => { filter = find.value; fillList(); updateAll(); updateFold(); publishFor(chosen); });
    advanced();
  }

  /** ADVANCED (version 1's, under the tree; PALETTE.md of version 1, 2026-09-22: a row here was one more thing between the
   *  search and the tree): Named in, the terminology this segmentation's names are read in; New term…, a term the built-in
   *  tables do not have. Version 1's Export… waits (Ron, 2026-11-21: "Let's leave export for now"). */
  function advanced() {
    if (!root || !chosen) return;
    const adv = shell.section(root, "Advanced", { open: !!termForm, band: "none" });
    const row = document.createElement("div");
    row.className = "sl-anat-findrow sl-anat-termrow";
    const lab = document.createElement("label");
    lab.textContent = "Named in";
    lab.title = "The terminology this segmentation's names are read in. Its codes, colors and categories win over the built-in tables.";
    const sel = document.createElement("select");
    sel.className = "sl-anat-term";
    const contextOf = open.namedIn(chosen);
    const opt = (value: string, text: string) => { const o = document.createElement("option"); o.value = value; o.textContent = text; if (value === (contextOf ?? "")) o.selected = true; sel.appendChild(o); };
    opt("", "built-in tables");
    for (const t of open.terms.list()) opt(t.id, `${t.name}${t.schemes.length ? ` (${t.schemes.join(", ")})` : ""}`);
    sel.addEventListener("change", () => { open.setNamedIn(chosen, sel.value || undefined); });
    // NEW TERM (version 1; Ron, on Slicer's Colors module: "mostly feature complete but not user friendly"): a name, a
    // category, a color; the code is minted (99ALBULA, DICOM's private range); the term goes into a terminology of the
    // person's own, kept with the scene (saving it: piece 5).
    const newBtn = document.createElement("button");
    newBtn.type = "button"; newBtn.className = "sl-tool"; newBtn.textContent = "New term…";
    newBtn.title = "Add a term the built-in tables do not have: a name, a category, a color. The code is minted for you.";
    newBtn.addEventListener("click", () => { termForm = termForm ? null : { name: "", category: "", target: "" }; render(); });
    row.append(lab, sel, newBtn);
    adv.appendChild(row);
    if (termForm) adv.appendChild(buildTermForm(chosen, contextOf));
  }

  /** The New term form (version 1's buildTermForm, its fields and words; the terminologies are the module's, `open.terms`). */
  function buildTermForm(segId: string, contextOf: string | undefined): HTMLElement {
    const f = termForm!;
    const mine = open.terms.list().filter((t) => (t as { editable?: boolean }).editable);
    const box = document.createElement("div");
    box.className = "sl-term-form";
    if (!f.target) f.target = (contextOf && mine.some((t) => t.id === contextOf)) ? contextOf : (mine[0]?.id ?? "new");
    const targetSrc = f.target !== "new" ? open.terms.get(f.target) : undefined;
    const cats = new Set<string>();
    for (const t of [targetSrc, contextOf ? open.terms.get(contextOf) : undefined]) for (const e of Object.values(t?.entries ?? {})) if (e.category) cats.add(e.category);
    const existing = Object.values(targetSrc?.entries ?? {});
    const rgb = f.rgb ?? proposeColour(f.category, f.name || "term", existing);
    const hex = (c: [number, number, number]) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
    const preview = f.name.trim() ? mintCode(f.name).replace(/-[0-9a-z]{4}$/, "-····") : "";
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    box.innerHTML = `<div class="sl-term-title">New term</div>
      <div class="sl-term-grid">
        <label>Name</label><input class="sl-term-name" type="text" value="${esc(f.name)}" autocomplete="off">
        <label>Category</label><input class="sl-term-cat" type="text" list="sl-term-cats" value="${esc(f.category)}" autocomplete="off">
        <datalist id="sl-term-cats">${[...cats].map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
        <label>Color</label><span class="sl-term-colour"><button type="button" class="sl-term-rgb" style="background:${hex(rgb)}" title="${hex(rgb)}. Click to choose another color" aria-label="Color"></button><span class="sl-hint">${f.rgb ? "" : "from the category — click to change"}</span></span>
        <label>Code</label><span class="sl-term-code">${preview ? esc(preview) : "<span class='sl-hint'>minted from the name</span>"}</span>
        <label>Saved to</label><select class="sl-term-target">${mine.map((t) => `<option value="${esc(t.id)}"${t.id === f.target ? " selected" : ""}>${esc(t.name)}</option>`).join("")}<option value="new"${f.target === "new" ? " selected" : ""}>a new terminology of yours</option></select>
      </div>
      <div class="sl-term-actions"><button type="button" class="sl-tool sl-term-cancel">Cancel</button><button type="button" class="sl-primary sl-term-add">Add term</button></div>`;
    const q = <T extends HTMLElement>(sel: string) => box.querySelector(sel) as T;
    const nameIn = q<HTMLInputElement>(".sl-term-name"), catIn = q<HTMLInputElement>(".sl-term-cat"), rgbIn = q<HTMLButtonElement>(".sl-term-rgb"), tgt = q<HTMLSelectElement>(".sl-term-target");
    // A keystroke redraws nothing (the caret would be lost); the form is drawn again only for a category (its color) or a
    // target (its categories), as in version 1.
    nameIn.addEventListener("input", () => { f.name = nameIn.value; q(".sl-term-code").textContent = f.name.trim() ? mintCode(f.name).replace(/-[0-9a-z]{4}$/, "-····") : "minted from the name"; });
    catIn.addEventListener("change", () => { f.category = catIn.value; f.rgb = undefined; render(); });
    // The color from Albula's box of swatches, as a structure's (color-chooser.ts, Other colors… the computer's own since 2026-12-16; once it never appeared in
    // Albula's window, TRACKING-LIST.md item 96). No redraw: the name typed keeps its caret.
    rgbIn.addEventListener("click", (e) => {
      e.stopPropagation();
      openColorChooser(rgbIn, f.rgb ?? rgb, (v) => {
        f.rgb = v;
        rgbIn.style.background = hex(v);
        rgbIn.title = `${hex(v)}. Click to choose another color`;
        const hint = rgbIn.parentElement?.querySelector(".sl-hint");
        if (hint) hint.textContent = "";
      });
    });
    tgt.addEventListener("change", () => { f.target = tgt.value; render(); });
    q(".sl-term-cancel").addEventListener("click", () => { termForm = null; render(); });
    q(".sl-term-add").addEventListener("click", () => {
      const name = nameIn.value.trim();
      if (!name) { status("Segmentations: a term needs a name"); nameIn.focus(); return; }
      const colour = f.rgb ?? proposeColour(catIn.value.trim(), name, existing);
      let src: TerminologySource;
      if (f.target === "new") src = newTerminology(`terminology-user-${Date.now().toString(36)}`, "Your terms");
      else {
        const t = open.terms.get(f.target);
        if (!t) { status("Segmentations: that terminology is gone"); return; }
        src = { ...t, entries: { ...t.entries }, byName: { ...t.byName }, schemes: [...t.schemes] };
      }
      let entry;
      try { entry = addTerm(src, { name, category: catIn.value.trim(), rgb: colour }); } catch (e) { status(`Segmentations: ${(e as Error).message}`); return; }
      open.registerTerms(src);
      // The segmentation reads its names in this terminology from now on, unless it already had one.
      if (!contextOf) open.setNamedIn(segId, src.id);
      // The chosen structures (a group: every structure under it) take the new term's name, color and key.
      const values = new Set<number>();
      const all = leaves(lastTree);
      for (const id of selected) {
        const n = all.find((x) => x.id === id);
        if (n && n.labelValue !== undefined) values.add(n.labelValue);
        else { const g = findNode(lastTree, id); if (g) for (const l of leaves([g])) if (l.labelValue !== undefined) values.add(l.labelValue); }
      }
      if (values.size) {
        const r = open.nameStructures(segId, [...values], { name: entry.name, color: colour.map((v) => v / 255) as [number, number, number], structure: entry.key });
        if (!r.ok) { status(`Segmentations: the structures were not named: ${r.reason}`); return; }
      }
      status(`Segmentations: added "${entry.name}" (${entry.code}) to ${src.name}${values.size ? ` and named ${values.size} structure${values.size === 1 ? "" : "s"}` : ""}`);
      termForm = null;
      render();
    });
    setTimeout(() => { if (document.activeElement !== catIn) nameIn.focus(); }, 0);
    return box;
  }

  const findNode = (nodes: readonly AnatomyNode[], id: string): AnatomyNode | undefined => {
    for (const n of nodes) { if (n.id === id) return n; const c = findNode(n.children, id); if (c) return c; }
    return undefined;
  };

  /** "Use Albula's colors" (version 1's schemeRow): one button, its words plain, the account in its tooltip (Ron,
   *  2026-10-20: "This kind of text should be in the tooltip"); what the person gets first. */
  function schemeRow(off: { segmentation: string; name: string; differ: number }[]): HTMLElement {
    const row = document.createElement("div");
    row.className = "sl-row sl-scheme-row";
    const n = off.reduce((k, o) => k + o.differ, 0);
    const use = document.createElement("button");
    use.type = "button";
    use.className = "sl-tool";
    use.textContent = "Use Albula's colors";
    use.title = `Shows ${off.length === 1 ? "this segmentation" : `these ${off.length} segmentations`} in Albula's colors (color scheme v${paletteVersion()}).` +
      ` ${off.length === 1 ? "It was" : "They were"} saved with other colors for ${n} structure${n === 1 ? "" : "s"} (${off.map((o) => `${o.name}: ${o.differ}`).join("; ")}).` +
      " Nothing else changes; the saved file keeps its own colors; saving the scene keeps these.";
    use.addEventListener("click", () => {
      const k = off.reduce((m, o) => m + open.useAlbulaColors(o.segmentation, true), 0);
      status(`Colors: ${k} structure${k === 1 ? "" : "s"} now in Albula's colors. “Undo Albula's colors” puts the others back.`);
    });
    row.append(use);
    return row;
  }

  /** "Undo Albula's colors": the last Use Albula's colors undone (OpenSegmentations keeps what it changed). */
  function undoColorsRow(): HTMLElement {
    const row = document.createElement("div");
    row.className = "sl-row sl-scheme-row";
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sl-tool";
    b.textContent = "Undo Albula's colors";
    b.title = "Puts back the colors these structures had before Use Albula's colors; one recolored since is left as it is";
    b.addEventListener("click", () => {
      const k = open.putColorsBack();
      status(`Colors: ${k} structure${k === 1 ? "" : "s"} back in the color${k === 1 ? " it" : "s they"} had`);
    });
    row.append(b);
    return row;
  }

  /** SEVERAL INTO ONE (version 1's Merge…, step 6 piece 6): "Moose does everything separate: abdominal organs, cardiac,
   *  digestive system. How do I merge them once they are listed in segmentations?" A voxel operation with a window of its
   *  own (merge-window.ts); the result is a new segmentation, the inputs stay. Yellow: the one thing here that makes
   *  something (version 1 made it plain while an edited row's Save… was the yellow one: that comes with the editor, step 8).
   *  Without what it asks of the page (the views), not offered. */
  function mergeButton(): HTMLElement {
    if (!merge) return waiting("Merge…", "Merge needs the views");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sl-tool sl-primary";
    b.textContent = "Merge…";
    b.title = "Combine two or more of these segmentations into a new one. Where two claim the same voxel, you decide which keeps it.";
    b.disabled = open.list().length < 2;
    const host = merge;
    b.addEventListener("click", () => openMergeWindow({ open, status, host, onMerged: (id) => { chosen = id; selected.clear(); render(); } }));
    return b;
  }

  /** The module's buttons under its last list (version 1's place, kept: the mockup's note). New segmentation waits for the
   *  editor (step 8). */
  function actionsRow(): HTMLElement {
    const row = document.createElement("div");
    row.className = "sl-row sl-anat-actions";
    row.append(
      waiting("New segmentation", "Comes with the Segment Editor"),
      mergeButton(),
    );
    return row;
  }

  // ONLY WHAT THIS PANEL SHOWS, AND AT MOST ONCE A FRAME, or after a quarter second when no frame comes (a hidden window has
  // none: version 1, 2026-09-22).
  let pending = false;
  const schedule = () => {
    if (pending || !root) return;
    pending = true;
    let done = false;
    const run = () => {
      if (done) return;
      // A redraw waits for a name being typed (as the Scenes list; the critic of 2026-12-21, finding 6).
      if (root?.querySelector("input.sl-name-input")) { done = true; setTimeout(() => { pending = false; schedule(); }, 300); return; }
      done = true;
      pending = false;
      if (root) render();
    };
    requestAnimationFrame(run);
    setTimeout(run, 250);
  };
  // ANOTHER COLOR SCHEME CHOSEN IN SETTINGS: the panel says again what differs from it (version 1, 2026-09-26: "Nothing
  // happens" until something else redrew it; palettes.ts says the change).
  globalThis.addEventListener?.("sl-palette-changed", () => schedule());
  // FOLDED ON ARRIVAL EVEN IF THIS PANEL WAS NEVER OPENED (critic 2026-09-22, 3.3): the folding is what the views draw.
  // A scene opened again over one that is open gives it its folding again: the tree reads it again.
  open.onChange(() => {
    for (const s of open.list()) {
      const id = s.segmentation;
      if (closedBy.has(id) && seen.get(id) !== JSON.stringify(sceneGroups(s.kept) ?? [])) closedBy.delete(id);
      // ITS COLORS CHANGED (Albula's colors given to an AI result just opened, a step's hand-over, Use Albula's colors):
      // its groups made again from its tree, the folding kept, so a group that is a structure takes its new color (seen
      // 2026-11-27: the Heart kept the segmentation server's turquoise). Not during Merge's review (its colors are the
      // review's; the groups come back with the review's end).
      if (closedBy.has(id)) { if (colorsAt.get(id) !== colorsOf(id) && open.foldsDrawn(id)) publishFor(id, true); continue; }
      if (sceneGroups(s.kept)) { closedFor(id, treeOf(id)); continue; }
      publishFor(id);
    }
    for (const id of [...closedBy.keys()]) if (!open.list().some((s) => s.segmentation === id)) closedBy.delete(id);
    schedule();
  });

  // AT A STEP OF A SERIES the rows say the new frame in place; drawn again only when the member on screen has other
  // structures than the one drawn (its look is the same: the hand-over, and a change of it comes through onChange).
  open.onShownChange(() => {
    if (!root || !whens.length) return;
    if (shapeOf(rowsNow()) !== drawnRows) { schedule(); return; }
    for (const w of whens) w.say();
  });

  shell.registerPanel({
    id: SEGMENTATIONS,
    title: "Segmentations",
    icon: "SlicerDataSymbols/SlicerSegmentation.svg",
    // Data, not Segmentation (Ron, 2026-09-22: "Segmentations is conceptually something different. Its about organizing
    // data").
    groups: ["Data"],
    order: 3,
    tip: "Every segmented structure, once, as an anatomy tree: show a set at once, show or hide each, see-through, fold groups",
    help: `<p>Everything segmented on the open scans, as an anatomy tree.</p>
      <p><b>Show</b> sets every structure at once: <i>Tumor follow-up</i> shows the lymph nodes with the bronchi, the spine
      and its muscles, the heart and large vessels, the kidneys, the hip bones and femurs, and hides the rest; <i>All
      structures</i>; <i>Nothing</i>.</p>
      <p><b>All structures</b> lists each structure once, whichever AI model, acquisition or study made it; its eye shows or
      hides it everywhere, in a hidden segmentation too. <b>2D</b> and <b>3D</b> at the end of each row show it in the slices and in 3D: lit is shown,
      unlit hidden, half-lit some of a group. A click on a group acts on everything under it, in every segmentation that has
      it (both rows of Two Studies). The data probe gives a structure's volume, and for one in several pieces (lymph nodes) the piece
      under the pointer.</p>
      <p>Folded below, <b>Segmentations</b> lists each segmentation; choose one to see its own structures. To compare two
      results, click one's eye off and the other's on. One made on every frame of a series in time (the phases of a
      heartbeat) is one row, "5 frames · 213 ms": what you do to it holds through the frames.</p>
      <p>A segmentation opened from its file is shown in 3D only, the lymph nodes also in the slices.</p>
      <p>The eye on a group acts on everything under it; ◐ makes structures see-through in 3D; a click on a color (or
      Tab to it and Return) opens Albula's colors to choose from, the LNQ lymph nodes' blue first; the arrow keys move
      among them; <i>Other colors…</i> at the bottom opens your computer's own color chooser. Branches fold, and a folded group is drawn in one color. The search finds a structure wherever it is.</p>
      <p><b>Link segmentations</b> (shown when the same AI model's segmentation of another scan is open, as in the layout Two Studies):
      on, hiding a structure, making it see-through or giving it a color does the same in every one of them; shown, it is
      shown in the same views.</p>
      <p>A click chooses a segmentation; a click on the chosen one's name, or ${renameKeyName()}, renames it; ⋯ or a right-click
      holds Rename, Save to DICOM (for one not saved yet), Save as file… (.seg.nrrd, or its surfaces as STL or OBJ for a 3D
      printer) and Remove from scene.</p>
      <p>A scene opens in the colors it was saved with. Where they are not Albula's, <i>Use Albula's colors</i> under the
      list brings them to Albula's scheme; <i>Undo Albula's colors</i> puts them back.</p>
      <p><i>Merge…</i> combines two or more segmentations of one scan into a new one; the originals stay. Where two claim the
      same voxel, you choose which keeps it, in the list or pair by pair (<i>Review pairs…</i>).</p>
      <p>What is changed here is kept when the scene is saved. One marked “not saved” (an AI result, a merge) is in no database yet:
      Save writes it into the database its scan is in, then the scene; Save to DICOM writes it alone.</p>
      ${describeCorrections()}`,
    acknowledgements: [
      "Terminologia Anatomica (TA2), FIPAT — the containment hierarchy the tree follows",
      "SNOMED CT — the concept identifier each structure carries, as the segmenter asserted it",
      "Open Anatomy Browser (Michael Halle) — the tree-with-columns this is modeled on",
    ],
    onShow: () => render(),
    mount(el) {
      root = el;
      render();
    },
  });
  // The module's own Remove from scene (piece B3).
  if (actions) addRemoveFromScene(actions, remove);
  return { refresh: () => schedule(), remove };
}
