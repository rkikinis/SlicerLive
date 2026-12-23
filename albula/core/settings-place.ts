// MODULES' ROWS IN SETTINGS, THROUGH THE CORE (Albula version 2, step 6 piece 4, third part, 2026-11-21; STEP-6.md, its plan's
// critic, round 5, P4: a module's looks and choices shown elsewhere are "put into places in the core that it fills"). Page
// code. Nothing medical.
//
// Version 1's Settings held every module's choices on its pages (render/demos/settings-dialog.ts at the branch v1: Settings ›
// General › Colors, the color scheme). In version 2 the Settings window is the core's (core/frame/settings-window.ts), and no
// module reaches into it: a module adds a row to one of its pages here, and the window shows whatever rows were added,
// without knowing which module added them, as the actions on open scans (scan-actions.ts) and the scene control
// (scene-control-place.ts). A module that does not run adds nothing.

/** The Settings pages a module may add a row to (the window's own; core/frame/settings-window.ts). */
export type SettingsPage = "appearance" | "view3d";

/** One row: who added it, and what makes it (a new element each time the window opens). */
export interface SettingsRow { owner: string; page: SettingsPage; make(): HTMLElement }

/** A page of a module's own (Slicer's way: its Segmentations module adds a Settings page of its own,
 *  qSlicerSegmentationsModule.cxx:174-179 in Slicer's source; critic 2026-11-21, piece 4c, finding 4): its title on the
 *  left, after the core's pages, and what makes it. */
export interface SettingsModulePage { owner: string; title: string; make(): HTMLElement }

/** The core's place for modules' rows and pages in Settings, made once by the page (page/main.ts). */
export class SettingsPlace {
  #rows: SettingsRow[] = [];
  #pages: SettingsModulePage[] = [];

  /** `owner` adds a page of its own, titled `title` (the same title twice is refused: one page per name). */
  addPage(owner: string, title: string, make: () => HTMLElement): void {
    const there = this.#pages.find((p) => p.title === title);
    if (there) throw new Error(`Two modules add the Settings page “${title}”: ${there.owner} and ${owner}.`);
    this.#pages.push({ owner, title, make });
  }

  /** The modules' own pages, in the order added. */
  pages(): readonly SettingsModulePage[] {
    return [...this.#pages];
  }

  /** `owner` adds a row to `page`. */
  add(owner: string, page: SettingsPage, make: () => HTMLElement): void {
    this.#rows.push({ owner, page, make });
  }

  /** The rows of one page, in the order added. */
  rows(page: SettingsPage): readonly SettingsRow[] {
    return this.#rows.filter((r) => r.page === page);
  }
}
