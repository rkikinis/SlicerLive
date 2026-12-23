// THE SHADING, CHOSEN IN THE 3D VIEW'S SETTINGS (Albula version 2, step 6 piece 3b-2a, 2026-11-24; version 1's Shading row
// of its 3D view panel, render/moduleserver/live-views.ts at the branch v1, :2072-2083, its words). Page code, the
// Segmentations module's.
//
// How a structure takes the light is this module's (shared/anatomy/shading-versions.ts: each structure's finish, handed to
// the core as plain numbers); the 3D view's settings panel is the core's. So the module adds its line to the core's place
// for such lines (core/views/three-d-settings-place.ts), as it adds its page to Settings (scheme.ts). A choice is for
// this window; it starts with the newest shading (version 1 kept a default in Settings › 3D view; not carried yet).
//
// THE SAME IN EVERY 3D VIEW: a structure's finish is one set of numbers for the structure, not one per view, so the line
// says so and "All 3D views" does not apply to it.

import type { ThreeDSettingsPlace } from "../../core/views/three-d-settings-place.ts";
import { onShadingVersion, setShadingVersion, SHADINGS, shadingVersion } from "../shared/anatomy/shading-versions.ts";

/** Adds the Shading line, under Advanced. */
export function addShadingRow(place: ThreeDSettingsPlace, owner: string): void {
  place.add(owner, {
    id: "shading",
    label: "Shading",
    tip: "Whether each tissue takes the light its own way.",
    as: "buttons",
    // Version 1's words for each choice (its `what`), without the choice's own name in front.
    choices: SHADINGS.map((s) => ({ value: String(s.version), label: s.label, tip: s.what.replace(/^[^:]+:\s*/, "").replace(/^./, (c) => c.toUpperCase()) })),
    value: () => String(shadingVersion()),
    set: (v) => setShadingVersion(Number(v)),
    everyView: true,
    advanced: true,
  }, onShadingVersion);
}
