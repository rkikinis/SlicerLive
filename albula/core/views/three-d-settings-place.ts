// MODULES' LINES IN THE 3D VIEW'S SETTINGS, THROUGH THE CORE (Albula version 2, step 6 piece 3b-2a, 2026-11-24). Page code.
// Nothing medical.
//
// The 3D view's settings panel is the core's (core/views/three-d-settings.ts) and no module reaches into it: a module adds
// a line here, and the panel shows whatever lines were added (on its face after its own, under Advanced before its own),
// without knowing which module added them, as
// the modules' rows in Settings (settings-place.ts) and the actions on open scans (scan-actions.ts). A module that does not
// run adds nothing. Version 1's panel held the Shading row itself (render/moduleserver/live-views.ts at the branch v1,
// :2072-2083); in version 2 how a structure takes the light is the Segmentations module's.

export interface SettingChoice { value: string; label: string; tip: string }

/** One line of the panel: a label and its control. */
export interface SettingRow {
  /** Its own short name, for its class (`sl-3s-<id>`) and the checks. */
  id: string;
  label: string;
  /** What it does, in plain words (the label's tooltip). */
  tip: string;
  /** "buttons": every choice a button, side by side (two or three choices); "menu": a menu (more); "check": on or off. */
  as: "buttons" | "menu" | "check";
  /** The choices of "buttons" and "menu". */
  choices?: readonly SettingChoice[];
  /** The value now, of the view whose panel it is: a choice's `value`, or "1" and "0" for a check. */
  value(): string;
  /** Sets it: for every 3D view (`all`) or for the view whose panel it is. */
  set(value: string, all: boolean): void;
  /** It cannot be one view's alone (the same in every 3D view whatever "All 3D views" says); its tooltip says so. */
  everyView?: boolean;
  /** Under Advanced (set once), not on the panel's face. */
  advanced?: boolean;
}

/** The core's place for modules' lines in the 3D view's settings, made once by the page (page/main.ts). */
export class ThreeDSettingsPlace {
  #rows: { owner: string; row: SettingRow }[] = [];
  #watchers = new Set<() => void>();

  /** `owner` adds a line; `onChange` tells the place when what the line shows changed elsewhere (every open panel then
   *  follows). The same id twice is refused. A line may be added after the panels are made. */
  add(owner: string, row: SettingRow, onChange?: (cb: () => void) => () => void): void {
    const there = this.#rows.find((r) => r.row.id === row.id);
    if (there) throw new Error(`Two modules add the 3D view setting “${row.id}”: ${there.owner} and ${owner}.`);
    this.#rows.push({ owner, row });
    onChange?.(() => { for (const w of this.#watchers) w(); });
  }

  /** The lines, in the order added. */
  rows(): SettingRow[] {
    return this.#rows.map((r) => r.row);
  }

  /** Told when any line's value changed elsewhere; returns the stop. */
  watch(cb: () => void): () => void {
    this.#watchers.add(cb);
    return () => { this.#watchers.delete(cb); };
  }
}
