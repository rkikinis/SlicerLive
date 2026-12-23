// EVERY MODULE'S LINES ON A SLICE VIEW'S RIGHT-CLICK MENU, LISTED (Albula version 2, step 4 part 3; Ron, 2026-11-17, 13:56:
// the menu kept short, "a module going past it refused when Albula is built"). Page code.
//
// A module that adds lines to the views' menu (core/view-menu.ts) is listed here with the most lines it adds at the top
// and a sample of its lines, made with stand-ins that give the most it ever gives. The page makes the menu with this list
// (page/main.ts), and the menu takes lines only from the modules listed, only as many as listed. The build's test
// (page/view-menu-modules.test.ts) checks the list against the ceiling, starts every module's sample and counts its lines
// against what it said, and checks that the page makes its menu with this list and nowhere else makes one, so a module
// going past the ceiling fails the build, not the person's right-click.

import type { ViewMenuLines } from "../core/view-menu.ts";
import { WINDOW_LEVEL_MENU, windowLevelMenu } from "../volumes/page/menu.ts";

export interface ViewMenuModule {
  /** The module's folder (its id). */
  module: string;
  /** Its name on the menu's record (ViewMenu.add's owner). */
  owner: string;
  /** The most lines it adds at the top. */
  most: number;
  /** Its lines with stand-ins that give the most it ever gives. */
  sample(): ViewMenuLines;
}

export const VIEW_MENU_MODULES: readonly ViewMenuModule[] = [
  {
    ...WINDOW_LEVEL_MENU,
    sample: () => windowLevelMenu({ now: () => ({ window: 400, level: 40, auto: false }), automatic() {}, preset() {} }),
  },
];
