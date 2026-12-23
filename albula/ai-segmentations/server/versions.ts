// EVERY VERSION OF THE AI SEGMENTATIONS MODULE'S PART OF THE SETTINGS FILE, KEPT (Ron, 2026-11-17 morning: "Each module's part
// of the settings file carries its own version", checked by the build as the services' versions are). Types only.
//
// TO CHANGE IT: raise its version in declaration.ts, keep the new shape here beside the old, and give settings.ts the step
// that carries the old entries forward.

import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { AiSegmentationsSettings } from "./declaration.ts";

// THE CHECK: the build's type check refuses this line while the part differs from the shape kept for its version.
export type AiSegmentationsSettingsChecked = NoProblems<VersionProblems<{ "the AI segmentations module's settings": AiSegmentationsSettings }, { "the AI segmentations module's settings": AiSegmentationsSettingsKept }>>;

/** Every version of the part. Version 1: 2026-12-17, the import job's switch and when it was first on. */
export interface AiSegmentationsSettingsKept {
  1: { version: 1; importJob?: "on" | "off"; importJobSince?: string };
}
