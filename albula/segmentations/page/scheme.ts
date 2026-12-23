// THE COLOR SCHEME, CHOSEN IN SETTINGS (Albula version 2, step 6 piece 4, third part, 2026-11-21; version 1's Settings ›
// General › Colors, render/demos/settings-dialog.ts at the branch v1). Page code, the Segmentations module's.
//
// Version 1: the scheme Albula's colors come from, and what "Use Albula's colors" applies; "Earlier versions stay
// available." (Ron, 2026-09-25: "All of these settings should be versioned.") Kept in the module's part of the settings file
// (its server half; requests.ts). At the start, as version 1's: a scheme made for a picture goes back to the newest regular
// one, and the settings are written so; one from a newer Albula is left in the settings and the newest is shown; each said
// on the status line (version 1 said them; critic 2026-11-21, piece 4c, finding 2).
//
// WHERE IT IS SHOWN: a Settings page of the module's own, "Segmentations", as Slicer's Segmentations module adds one
// (qSlicerSegmentationsModule.cxx:174-179 in Slicer's source; Ron, 2026-11-17: "We should follow Slicer precedence where
// meaningful"; critic 2026-11-21, piece 4c, finding 4: the first placement, Appearance, rested on a wrong premise).

import type { SettingsPlace } from "../../core/settings-place.ts";
import { LATEST_PALETTE, PALETTES, paletteVersion, schemeAtStart, setPaletteVersion } from "../shared/anatomy/palettes.ts";
import { keepScheme, readScheme } from "./requests.ts";

/** A scheme in the settings from a newer Albula, left there (shown on the Settings page). */
let fromNewer: number | undefined;

/** At the start: the scheme kept, as version 1 read it; what was done, said through `say` (the status line). */
export async function startScheme(say: (text: string) => void): Promise<void> {
  const saved = await readScheme();
  if (saved === undefined) return;
  const at = schemeAtStart(saved);
  setPaletteVersion(at.version);
  if (at.unknown) {
    fromNewer = saved;
    say(`Colors: the settings name color scheme v${saved}, from a newer Albula; this one shows v${LATEST_PALETTE} and leaves the setting as it is.`);
  } else if (at.moved) {
    const why = await keepScheme(at.version);
    say(`Colors: color scheme v${saved} was for a picture; back to v${at.version}.${why ? ` ${why}` : ""}`);
  }
}

/** The module's own Settings page, with the scheme (version 1's row, its words). */
export function addSchemePage(place: SettingsPlace, owner: string): void {
  place.addPage(owner, "Segmentations", () => {
    const box = document.createElement("div");
    box.innerHTML = `<label class="sl-settings-row" title="The colors Albula gives the structures it knows: what “Use Albula's colors” brings a segmentation to. Earlier versions stay available.">
        <span class="sl-settings-name">Color scheme</span><select class="sl-settings-scheme" style="max-width:100%;min-width:0"></select></label>
      <p class="sl-hint">Saved segmentations and scenes keep the colors they were saved with.</p>
      <p class="sl-hint sl-settings-scheme-said"${fromNewer === undefined ? " hidden" : ""}>${fromNewer === undefined ? "" : `The settings name scheme v${fromNewer}, from a newer Albula; it is left there, and v${LATEST_PALETTE} is shown.`}</p>`;
    const sel = box.querySelector("select") as HTMLSelectElement, said = box.querySelector(".sl-settings-scheme-said") as HTMLElement;
    for (const p of [...PALETTES].reverse()) {
      const o = document.createElement("option");
      o.value = String(p.version);
      o.textContent = `v${p.version} — ${p.name} (${p.date})`;
      sel.appendChild(o);
    }
    sel.value = String(paletteVersion());
    sel.addEventListener("change", async () => {
      setPaletteVersion(Number(sel.value));
      fromNewer = undefined;
      const why = await keepScheme(Number(sel.value));
      said.hidden = !why;
      said.textContent = why ?? "";
    });
    return box;
  });
}
