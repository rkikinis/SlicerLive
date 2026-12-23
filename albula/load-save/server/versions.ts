// EVERY VERSION OF LOAD / SAVE'S PART OF THE SETTINGS FILE, KEPT (Ron, 2026-11-17 morning, v2 DECISIONS: "Each module's
// part of the settings file carries its own version", checked by the build as the services' versions are). Types only:
// nothing here runs. The type check compares the part as declared (declaration.ts, LoadSaveSettings) with the shape kept
// here for its version, and stops the build when they differ, naming it and what to do (core/versions.ts).
//
// TO CHANGE IT: raise its version in declaration.ts, keep the new shape here beside the old, and give settings.ts in this
// folder the step that carries the old entries forward.

import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { LoadSaveSettings } from "./declaration.ts";

// THE CHECK: the build's type check refuses this line while the part differs from the shape kept for its version.
export type LoadSaveSettingsChecked = NoProblems<VersionProblems<{ "Load / Save's settings": LoadSaveSettings }, { "Load / Save's settings": LoadSaveSettingsKept }>>;

/** Every version of Load / Save's part of the settings file. Version 1: 2026-11-17, the one entry that sat at the top of
 *  the file before (where Save › As a file… writes). */
export interface LoadSaveSettingsKept {
  1: { version: 1; downloads?: string };
}
