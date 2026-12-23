// THE WELCOME PANEL (Albula version 2, step 4; Ron, 2026-11-19: "yes, build the Welcome panel now"). Version 1's, as it was
// (`render/demos/slicer-app.ts`:1212-1328 at the branch v1, 2f03a08; Ron, 11-18: "V1 is your reference. Deviate only where
// the new architecture requires it"; 11-19, where version 1 and Slicer differ: "v1"). Its styles are version 1's, already
// in the core's frame.css (.sl-not-clinical, .sl-welcome-logo, .sl-welcome-dev). Like version 1's, it belongs to the
// application (page/), not to a module: it names what the application is and the modules it has.
//
// WHERE IT DIFFERS FROM VERSION 1, AND WHY (each a fact of version 2 today, or its architecture):
//   - "What you can do in Albula" lists only what this version has: each item names the modules it needs, and is shown
//     when every one of them runs (version 2 brings version 1's modules over one at a time, roadmap steps 5 to 10; a list
//     naming modules not there would send the resident looking for them). Each item's words are version 1's. What an item
//     or the first paragraph says that version 2 cannot do yet is left out of the words, marked in the code with the step
//     that brings it (critic 2026-11-19, qa/2026-11-19-welcome.md finding 2; dimmed words with a tooltip were still read
//     as said, rerun R3). When a step brings it, its mark goes and the words are shown.
//   - "Views and navigation": version 1's sentence ended "the gear in the 3D view sets lighting and what the scene
//     shows"; version 2's says what its settings buttons open (the slice views' since step 4, the 3D view's since step 6
//     piece 3b-2a, 2026-11-24: the look, the shading, the background; lighting is not a control, as in version 1 since
//     2026-09-25, and what the scene shows is the Scenes module's list).
//   - Load data…'s tooltip leaves out "saved scenes" (they come with scenes, step 5); the button is shown when Load / Save
//     runs (modules can be switched off in version 2).
//   - The Keyboard shortcuts… window collates every line of the core's mouse-and-keys service (core/keys.ts), grouped by
//     where they apply, one list whose columns line up (Ron, 2026-11-19: "in each module the module specific and a
//     collation in welcome"). Version 1's window was a table of its four application keys with their 3D Slicer names
//     (Command-S, -W, -O, -comma; `render/demos/scene-control.ts` SHORTCUTS at v1), 260 pixels high, its button's tooltip
//     "The keyboard shortcuts, as in 3D Slicer". Version 2 has Command-A today (under "Albula") and Command-O (under Load /
//     Save, with its drop and double-click); save and close come with scenes (step 5), Settings' key later, and join the
//     window when they come. 420 pixels high: it holds more lines.
//   - "For developers": version 2 is not published yet; the words say what the published copies are (version 1) and the
//     application's link goes to the repository (tracking list).

import type { AppShell } from "../core/frame/frame.ts";
import { openFloatingWindow } from "../core/frame/floating-window.ts";
import { keysHtml } from "../core/frame/keys-box.ts";
import type { Keys, KeysWhere } from "../core/keys.ts";

export const WELCOME = "welcome"; // version 1's id

/** Version 1's "What you can do in Albula", item by item, each with the panels (by their version 1 ids, which version 2
 *  keeps) it needs. A part version 2 cannot do yet is marked `<span data-later="when">` and left out (notYet). */
export const CAN_DO: readonly { needs: readonly string[]; html: string }[] = [
  { needs: ["add-data"], html: `<b>Open a case</b> from a DICOM database (Load / Save). Scans from a disc, a USB stick or
              an export go into a database in one step. NRRD and NIfTI files open too, and so does a scene packaged on another
              computer (Files…).` },
  { needs: ["ai-segmentations"], html: `<b>Segment it automatically</b> &mdash; TotalSegmentator, MOOSE and others (AI
              Segmentations)<span data-later="with the Segment Editor, step 8"> &mdash; or <b>by hand</b>: paint, erase, threshold, grow from seeds, or
              click on a structure to outline it (Segment Editor)</span>.` },
  { needs: ["segmentations"], html: `<b>Read the result</b>: every structure named and grouped by anatomy, following
              <i>Terminologia Anatomica</i>, so a 111-structure body scan is a tree you can open
              rather than a list you have to search.` },
  { needs: ["segmentations"], html: `<b>See it in 3D</b>: the anatomy solid, as an illustration or realistic, straight from
              its segmentation<span data-needs="volume-rendering">; the scan itself as a volume rendering (Volume Rendering)</span><span data-later="with the colorized volume">; vessels inside their organs</span>.<span data-later="with the glasses, later">
              With VITURE glasses plugged in, the VR/AR button in the 3D view shows it in the glasses, following your head.</span>` },
  { needs: [], html: `<b>Point at anything</b> and the probe names it, in the slices and in 3D, with the
              image value at that point.<span data-later="with Markups, step 10"> <b>Mark and measure</b> with points, lines, angles,
              curves, closed curves, boxes and name cards (Markups).</span>` },
  { needs: ["sequences"], html: `<b>Play a time series</b>: a gated cardiac CT as a beating heart (Sequences).` },
  { needs: ["diffusion"], html: `<b>Diffusion MRI</b> of a brain tumor patient: the nerve fiber tracts near the tumor,
              named (Diffusion).` },
  { needs: ["add-data", "data"], html: `<b>Keep it</b>: save to the DICOM database &mdash; segmentations recorded as made from
              the scan they came from &mdash; or as files; save the scene, so a case comes back as it
              was on screen; package a scene to take it to another computer.` },
];

/** The items whose panels are all registered, each part not yet there left out, and each part marked
 *  `<span data-needs="panel">` left out unless that panel is registered too (Volume Rendering, 2026-12-16). */
export function canDo(registered: ReadonlySet<string>): string[] {
  return CAN_DO.filter((c) => c.needs.every((n) => registered.has(n)))
    .map((c) => notYet(c.html).replace(/<span data-needs="([^"]*)">([^]*?)<\/span>/g, (_m, id: string, part: string) => registered.has(id) ? part : ""));
}

/** `<span data-later="when">…</span>` → left out (the marked parts hold no nested spans). */
export function notYet(html: string): string {
  return html.replace(/<span data-later="[^"]*">[^]*?<\/span>/g, "");
}

/** A place's heading in the Keyboard shortcuts window: "slice views" → "Slice views"; a module's name as it is. */
export function placeTitle(where: KeysWhere): string {
  return where.charAt(0).toUpperCase() + where.slice(1);
}

/** The Keyboard shortcuts window's body: every place's lines, each under its heading. */
export function shortcutsHtml(keys: Keys, mac?: boolean): string {
  const places = keys.places();
  const parts = places.map((w) => `<div class="sl-ix-head">${placeTitle(w).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</div>${keysHtml(keys.linesFor(w), mac)}`);
  // One grid for all of them, so the columns line up (frame.css .sl-keys-all; critic 2026-11-19, finding 9).
  return `${parts.length ? `<div class="sl-keys-all">${parts.join("")}</div>` : `<p class="sl-hint">None yet.</p>`}
    <p class="sl-hint">The mouse and keys of the views and the modules, gathered here; each module also lists its own in its
    Help. Hover over a line for what it does in plain words.</p>`;
}

/** Registers the panel; `refresh` paints what the modules that run can do (main.ts calls it once they are registered:
 *  Welcome is registered first, so it is shown before they are). */
export function registerWelcome(shell: AppShell, keys: Keys): { refresh(): void } {
  let root: HTMLElement | undefined;
  // Painted once the modules are registered (main.ts says so), not before: painted at the start too, the panel changed
  // under the eye (critic 2026-11-19, finding 8).
  let ready = false;
  const paint = () => {
    if (!root || !ready) return;
    const registered = new Set(shell.panels().map((p) => p.id));
    const list = root.querySelector('[data-part="can-do"]') as HTMLElement | null;
    if (list) {
      const items = canDo(registered);
      list.innerHTML = items.map((h) => `<li>${h}</li>`).join("");
      list.hidden = !items.length;
      (list.previousElementSibling as HTMLElement | null)?.toggleAttribute("hidden", !items.length);
    }
    (root.querySelector('[data-act="welcome-load"]') as HTMLElement | null)?.toggleAttribute("hidden", !registered.has("add-data"));
  };
  const refresh = () => { ready = true; paint(); };
  shell.registerPanel({
    id: WELCOME,
    title: "Welcome",
    order: 0,
    icon: "Modules/CoreToolbarModules/WelcomeModule.svg", // version 1's picture (render/demos/icon-set.ts MODULES at v1)
    tip: "What this application is and how to start",
    help: `<p>What Albula is, what you can do with it, and where to start.</p>`,
    // No acknowledgments here (version 1's reason): they belong to the APPLICATION, and the frame prints them under every
    // module's Help & Acknowledgment.
    mount(el) {
      // VERSION 1'S WORDS AND ORDER (its comments, kept in `render/demos/slicer-app.ts` at v1): Slicer's own sentence, not a
      // paraphrase (Ron: "Use what the popup says in slicer"), large and ABOVE the heading (version 1's constraints: "ON THE
      // WELCOME MODULE, LARGE AND FIRST"); then the logo, the two buttons under it (Ron: "minimize the clicks and
      // travel distance with the mouse"), what it is, what you can do, how to start; the developer detail collapsed.
      el.innerHTML = notYet(`<p class="sl-not-clinical">This software is not intended for clinical use.</p>
        <div class="sl-welcome-logo" role="img" aria-label="SlicerAlbula"></div>
        <p><button class="sl-primary" data-act="welcome-load" title="Opens Load / Save: the DICOM database, or files from disk">Load data…</button>
          <button data-act="welcome-keys" title="The mouse and keys of the views and every module, in a small window">Keyboard shortcuts…</button></p>
        <h2>SlicerAlbula</h2>
        <p>A viewer for medical images and their segmentations. It reads studies from a DICOM
        database, runs automatic segmentation on them, and shows the result as slices and in
        3D &mdash; on this machine, on its own graphics card, with nothing sent anywhere.</p>

        <h3 hidden>What you can do in Albula</h3>
        <ul data-part="can-do" hidden></ul>

        <h3>Views and navigation</h3>
        <p>Three slice views and one 3D view. <b>Wheel</b> scrolls through slices,
        <b>drag</b> orbits the 3D view, <b>shift + move</b> puts the crosshair where the pointer is.
        At the right end of the toolbar the warnings icon is bright, with a count, when the views leave something out
        or could mislead (in 3D, a segmentation left out; slices that are not evenly spaced) or a notice came that you
        have not read. A click shows or hides each warning and what you can do, and below it the
        log: everything Albula told you in this session, to read and copy. <b>Earlier sessions</b> there opens the
        log of the last days (a week at first; the number of days at its top).
        A slice view names what it shows under its controls, at the left: <b>B:</b> the scan, <b>F:</b> its overlay;
        at the bottom left, where the slice is and the window and level in use.
        Each view has its own controls along the top; the 3D view's fit it to the data and look from the six sides,
        and show the pictures a second after a turn. The settings button at the right end of a view's bar opens that
        view's settings at the top of this column: for a slice view the scan shown and an overlay, for the 3D view how
        the anatomy looks (Illustration or Realistic) and, under Advanced, its shading and background.</p>

        <p>Albula starts in this module. <b>Settings › Modules › Startup module</b> chooses another, or the one used
        last.</p>

        <h3>The name</h3>
        <p>The <a href="https://en.wikipedia.org/wiki/Albula_Pass">Albula Pass</a> joins the Rhine
        valley to the Engadin. Mules crossed it in Roman times, grain and wine going up and cheese,
        honey and hides coming back, and the bishops of Chur took a toll on it for centuries. What
        prevented the building of a road was never the summit: it was the gorge below Bergün, first
        blasted open with gunpowder in 1695. The railway of 1903 goes through the mountain instead. The road in the
        logo leads to that pass.</p>

        <details class="sl-welcome-dev"><summary>For developers</summary>
          <p>Albula is built on Steve Pieper's SlicerLive: the scene and its views come from there, and
          everything is drawn with WebGPU on this computer's graphics card. Its server is written for
          Deno. The source is on GitHub: <a href="https://github.com/rkikinis/SlicerAlbula">rkikinis/SlicerAlbula</a>
          (the workspace), the <i>albula</i> branch of <a href="https://github.com/rkikinis/SlicerLive">rkikinis/SlicerLive</a>
          (the application), and <a href="https://github.com/rkikinis/albula-diffusion">rkikinis/albula-diffusion</a>
          (the diffusion extension). What is published there is an earlier Albula; this one is not published yet.</p>
        </details>`);
      // (Its links leave the app through the frame's one listener on the module column, core/frame/frame.ts.)
      el.querySelector('[data-act="welcome-load"]')?.addEventListener("click", () => void shell.showPanel("add-data"));
      el.querySelector('[data-act="welcome-keys"]')?.addEventListener("click", () => openShortcuts(keys));
    },
    // Painted again each time it is shown, once main.ts has said the modules are registered.
    onShow(el) { root = el; paint(); },
  });
  return { refresh };
}

/** Version 1's small window, now with every line of the mouse-and-keys service; kept up to date while it is open. */
export function openShortcuts(keys: Keys) {
  let stop = () => {};
  const { box } = openFloatingWindow({ title: "Keyboard shortcuts", size: { w: 460, h: 420 }, onClose: () => stop() });
  const body = document.createElement("div");
  body.style.cssText = "padding:10px 14px;overflow:auto;";
  const paint = () => { body.innerHTML = shortcutsHtml(keys); };
  paint();
  stop = keys.onChange(paint);
  box.appendChild(body);
}
