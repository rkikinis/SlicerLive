// ACTIONS ON AN OPEN SCAN, OFFERED THROUGH THE CORE (Albula version 2; Ron, 2026-11-17, 12:15, "A, your recommendation":
// "through the core, the Slicer way"; critic qa/2026-11-17-module-switching.md finding 5). Page code. Nothing medical.
//
// Slicer lets each module add actions to an item's right-click menu through the core's data tree: every module's
// subject hierarchy plugin gives its `itemContextMenuActions` (Base/QTGUI qSlicerSubjectHierarchyAbstractPlugin.h:148;
// Markups, Segmentations, Transforms and Volumes do, read in the local source). Here the same: a module adds an action on
// open scans (Load / Save its Save as…), and the list of open scans (Scenes' ⋯) shows whatever was added, without knowing
// which module added it. A module that does not run adds nothing. Before, page/main.ts handed Scenes Load / Save's Save
// as… directly, around the page's catalog.

/** One action on open scans: its words, its tooltip, and what it does with the scans it is given. */
export interface ScanAction {
  /** The module that added it, for the record. */
  owner: string;
  label: string;
  title: string;
  /** Does it; a promise when it takes time, so a button can say "Saving…" until it ends (step 6 piece 4c-2). */
  run(scans: string[]): void | Promise<unknown>;
  /** WHICH IT APPLIES TO (step 6 piece 4c-2; SCORES-PLAN.md, "4c-2"): a menu shows it only for an item it applies to (Save to
   *  DICOM, for a segmentation not saved yet), as Slicer's plugins show an action only for the items they can act on
   *  (qSlicerSubjectHierarchyAbstractPlugin::showContextMenuActionsForItem). None: every item. */
  appliesTo?(item: string): boolean;
  /** ON EVERY FRAME'S OF A SEGMENTATION IN TIME (2026-12-21: one row in the lists stands for all of them): Save to DICOM writes
   *  every frame's. Not said: on the one on screen. */
  everyFrame?: boolean;
  /** Offered where a new one arrives (the AI segmentations notice), not only in the menus. */
  onArrival?: boolean;
}

/** THE ACTIONS A ROW OFFERS FOR A SEGMENTATION, each with what it runs on: `shownNow` (the member on screen, asked again at
 *  the click: the heart may have stepped since the menu opened), or, for an action that says `everyFrame`, those of its
 *  `members` it applies to. The Segmentations and the Scenes lists ask it. */
export function actionsFor(actions: { for(item: string): readonly ScanAction[] } | undefined, shownNow: () => string, members: readonly string[]): { owner: string; label: string; title: string; run(): void | Promise<unknown> }[] {
  if (!actions) return [];
  const shown = shownNow();
  const out = new Map<string, { a: ScanAction; on: string[] }>();
  for (const m of [shown, ...members.filter((x) => x !== shown)]) {
    for (const a of actions.for(m)) {
      if (m !== shown && !a.everyFrame) continue;
      const had = out.get(a.label);
      if (had) had.on.push(m); else out.set(a.label, { a, on: [m] });
    }
  }
  return [...out.values()].map(({ a, on }) => ({ owner: a.owner, label: a.label, title: a.title, run: () => a.run(a.everyFrame ? on : [shownNow()]) }));
}

/** The core's list of actions on open scans, made once by the page (page/main.ts). The same list for the actions on open
 *  segmentations (step 6 piece 4: the Segmentations module adds Remove from scene, which the Scenes list's rows show;
 *  STEP-6.md, "as Load / Save's Save as file… is shown on open scans"), made with `what` "segmentations". */
export class ScanActions {
  #list: ScanAction[] = [];
  #what: string;
  constructor(what = "scans") {
    this.#what = what;
  }

  /** `owner` adds an action; the same label twice is refused (one action per word on the menu). */
  add(owner: string, a: Omit<ScanAction, "owner">): void {
    const there = this.#list.find((x) => x.label === a.label);
    if (there) throw new Error(`Two modules add the action “${a.label}” on ${this.#what}: ${there.owner} and ${owner}.`);
    this.#list.push({ ...a, owner });
  }

  /** Every action added, in the order added. */
  list(): readonly ScanAction[] {
    return [...this.#list];
  }

  /** The actions that apply to `item`, in the order added. */
  for(item: string): readonly ScanAction[] {
    return this.#list.filter((a) => { try { return a.appliesTo?.(item) ?? true; } catch { return false; } });
  }
}
