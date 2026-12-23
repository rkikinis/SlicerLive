// A SLICE VIEW'S RIGHT-CLICK MENU, THE CORE'S (Albula version 2, step 4 part 3; Ron, 2026-11-17, 13:56, "A, your
// recommendation": the presets also on a slice view's right-click menu, and the menu kept short, Slicer's way with a
// ceiling the core keeps). Page code. Nothing medical.
//
// SLICER'S WAY, read in its source: each module's subject hierarchy plugin gives its lines for a view's menu
// (`viewContextMenuActions`, Base/QTGUI qSlicerSubjectHierarchyAbstractPlugin.h) and shows only those for what is under
// the pointer (`showViewContextMenuActionsForItem`); the Volumes plugin gives two, "Window/level presets", which opens a
// submenu, and "Show color legend" (Modules/Loadable/Volumes/SubjectHierarchyPlugins/qSlicerSubjectHierarchyVolumesPlugin.cxx
// :163-224, :286-291). Lines sit in fixed sections in a fixed order (qSlicerSubjectHierarchyAbstractPlugin.h:248-256).
//
// HERE THE SAME: a module adds its lines through the core (as its actions on a scan, core/scan-actions.ts); at each
// right-click it is asked with what is under the pointer (the point, the view, the images the view draws there, as the
// data probe asks). A module that gives more than it said is cut to what it said, and one whose lines fail is left out,
// never the menu (the data probe's rule); each said once in the console. A module that does not run adds nothing.
//
// THE CEILING, HELD BY THE LIST (critic 2026-11-18, qa/2026-11-18-step-4-part-3.md finding 3: a test searching the text
// for calls could be gone around three ways, and past the ceiling Albula did not start). The menu is made with the list of
// the modules that may add lines and the most each adds at the top (page/view-menu-modules.ts); only a listed module can
// add, and only its listed number. The build's test (page/view-menu-modules.test.ts) checks the list against the
// ceiling and starts each module's sample lines; so a module going past it fails the build. At run time nothing stops
// Albula: a list past the ceiling keeps the modules that fit, and a module not listed is refused, each said in the
// console for the module's writer, not on the resident's screen.

import type { ProbeImage, Vec3 } from "./probe.ts";

/** At most this many lines at the top of the menu, all modules together (Ron, 2026-11-17, 13:56: "about ten"). */
export const CEILING = 10;

/** One line of the menu: an action (`checked`: a tick before it; `off`: grayed, its tooltip saying why), a line opening a
 *  submenu, or a heading. */
export type ViewMenuItem =
  | { label: string; run: () => void; title?: string; checked?: boolean; off?: string }
  | { label: string; submenu: ViewMenuItem[]; title?: string }
  | { heading: string };

/** What a module is asked at a right-click: the view, the point (the patient's right, anterior, superior, mm), the
 *  images the view draws there, and which of them a change made there changes (`edited`: the overlay, F, where it is
 *  drawn, else the one underneath, B; Slicer's GetEditableLayerAtWorldPosition; step 4 part 5). None: B. */
export interface ViewMenuAt { cell: string; ras: Vec3; images: readonly ProbeImage[]; edited?: "B" | "F" }

/** A module's lines at a point; none when nothing it offers is under the pointer. */
export type ViewMenuLines = (at: ViewMenuAt) => ViewMenuItem[];

/** A module that may add lines, and the most it adds at the top (more in a submenu). */
export interface ViewMenuEntry { owner: string; most: number }

/** Why a list of modules does not fit the menu, in words for a module's writer; nothing when it fits. */
export function overCeiling(entries: readonly ViewMenuEntry[]): string | undefined {
  const bad = entries.find((x) => !(Number.isInteger(x.most) && x.most >= 1));
  if (bad) return `${bad.owner} must say how many lines it adds to a view's menu, at least 1.`;
  const names = entries.map((x) => x.owner);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) return `${twice} is listed twice for a view's menu.`;
  const used = entries.reduce((n, x) => n + x.most, 0);
  return used > CEILING ? `The modules add ${used} lines to a view's menu, more than its ${CEILING}: put more in a submenu.` : undefined;
}

/** The core's right-click menu of the slice views, made once by the page (page/main.ts) with the list of modules. */
export class ViewMenu {
  #allowed = new Map<string, number>();
  #owners: { owner: string; most: number; lines: ViewMenuLines }[] = [];
  #failed = new Set<string>();
  #over = new Set<string>();

  constructor(entries: readonly ViewMenuEntry[]) {
    // The modules that fit, in the list's order; the rest left out and said (the build's test fails on them first).
    let used = 0;
    for (const e of entries) {
      if (!(Number.isInteger(e.most) && e.most >= 1) || this.#allowed.has(e.owner) || used + e.most > CEILING) {
        console.warn(`A view's menu leaves out ${e.owner}: ${overCeiling(entries) ?? "listed wrongly"}`);
        continue;
      }
      used += e.most;
      this.#allowed.set(e.owner, e.most);
    }
  }

  /** `owner`, a listed module, adds its lines. A module not listed, or adding twice, is refused and said in the console.
   *  Gives back the function that takes them away. */
  add(owner: string, lines: ViewMenuLines): () => void {
    const most = this.#allowed.get(owner);
    if (most === undefined || this.#owners.some((x) => x.owner === owner)) {
      console.warn(most === undefined
        ? `${owner} is not listed for a view's menu (page/view-menu-modules.ts): its lines are left out.`
        : `${owner} has added its lines to a view's menu already.`);
      return () => {};
    }
    const entry = { owner, most, lines };
    this.#owners.push(entry);
    return () => { this.#owners = this.#owners.filter((x) => x !== entry); };
  }

  /** The lines at a point, each module's in the list's order; a module's lines in a section of their own. */
  at(at: ViewMenuAt): ViewMenuItem[][] {
    const order = [...this.#allowed.keys()];
    const sections: ViewMenuItem[][] = [];
    for (const { owner, most, lines } of [...this.#owners].sort((a, b) => order.indexOf(a.owner) - order.indexOf(b.owner))) {
      let got: ViewMenuItem[];
      try { got = lines(at); } catch (e) {
        if (!this.#failed.has(owner)) { this.#failed.add(owner); console.warn(`A view's menu left out the lines of ${owner}: ${(e as Error).message}`); }
        continue;
      }
      // Every line at the top counts, a heading too (it takes a line of the screen as any other).
      const kept = got.slice(0, most);
      if (got.length > most && !this.#over.has(owner)) { this.#over.add(owner); console.warn(`${owner} gave ${got.length} lines for a view's menu, more than its ${most}: the rest were left out.`); }
      if (kept.some((it) => !("heading" in it))) sections.push(kept);
    }
    return sections;
  }

  /** How many lines the listed modules may add together. */
  lines(): number {
    return [...this.#allowed.values()].reduce((n, x) => n + x, 0);
  }
}
