// EVERY VERSION OF THE SEGMENTATIONS MODULE'S PART OF THE SETTINGS FILE, KEPT (Ron, 2026-11-17 morning: "Each module's part of
// the settings file carries its own version", checked by the build as the services' versions are). Types only.
//
// TO CHANGE IT: raise its version in declaration.ts, keep the new shape here beside the old, and give settings.ts the step
// that carries the old entries forward.

import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { SegmentationsSettings } from "./declaration.ts";

// THE CHECK: the build's type check refuses this line while the part differs from the shape kept for its version.
export type SegmentationsSettingsChecked = NoProblems<VersionProblems<{ "the Segmentations module's settings": SegmentationsSettings }, { "the Segmentations module's settings": SegmentationsSettingsKept }>>;

/** Every version of the part. Version 1: 2026-11-21, the color scheme. */
export interface SegmentationsSettingsKept {
  1: { version: 1; colorScheme?: number };
}
