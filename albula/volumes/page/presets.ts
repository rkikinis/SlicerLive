// THE WINDOW AND LEVEL PRESETS, A NUMBERED TABLE (Albula version 2, step 4; Ron, 2026-11-17, 13:38, "A, your
// recommendation": version 1's eight, as version 1 of a table of its own; his rule of 2026-09-25, "modular and
// versioned": old versions stay, and what is saved records the version it was made with). Version 1's values and names
// as version 1 had them (render/../logic/window-level.ts:57-65, "the set the BIR reader ships, plus common additions");
// Slicer's seven differ (Modules/Loadable/Volumes/Resources/VolumeDisplayPresets.json), and were not chosen.
//
// TO CHANGE THE PRESETS: add a version below, keep the old ones, and make it the latest.

export interface Preset { name: string; window: number; level: number }

/** Every version of the table, by its number. */
export const PRESET_VERSIONS: Readonly<Record<number, readonly Preset[]>> = Object.freeze({
  1: Object.freeze([
    { name: "CT Soft Tissue", window: 400, level: 40 },
    { name: "CT Lung", window: 1500, level: -600 },
    { name: "CT Bone", window: 1800, level: 400 },
    { name: "CT Brain", window: 80, level: 40 },
    { name: "CT Abdomen", window: 350, level: 50 },
    { name: "CT Angio", window: 600, level: 300 },
    { name: "CT Mediastinum", window: 350, level: 40 },
    { name: "PET", window: 10000, level: 5000 },
  ]),
});

/** The version in use. */
export const PRESETS_VERSION = 1;

/** The presets of the version in use. */
export const presets = (): readonly Preset[] => PRESET_VERSIONS[PRESETS_VERSION];
