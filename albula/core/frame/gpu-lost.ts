// THE GRAPHICS CARD STOPPED: SAID, WITH RELOAD NOW (Albula version 2, the review that ends step 7, 2026-11-28; version 1's
// render/device.ts:52-82 and render/demos/slicer-app.ts:767-806 at the branch v1; qa/2026-11-28-review-2-version-1-functions.md,
// finding 1). Page code, the core's. Nothing medical.
//
// Version 1's reason, in its words: "A LOST DEVICE MUST NOT BE SILENT. Ron, three times over one evening: 'the data
// disappeared', 'everything disappeard', 'no images' -- each time with the window still open and the process alive."
// WebGPU says it has stopped in two ways: the device lost (its `lost` promise), and an error nothing caught (the
// "uncapturederror" event). Either is said in the status line and the session's log, and on version 1's card, "The views
// have stopped drawing", with Reload now.
//
// WHERE IT DIFFERS FROM VERSION 1, AND WHY:
//   - The card once per page: an error nothing caught can come at every frame, and version 1's card came again each time.
//     The status line and the log say each one.
//   - What comes back after the reload is said as version 2 keeps it: a scene's changes are kept as its unsaved work at
//     most once a minute (load-save/page/scene-control.ts), shown in Scenes on its row; version 1 wrote what was on screen
//     into the session at the moment of the reload. A finished AI run stays in AI segmentations, under This session.
//   - steve/render/device.ts is Steve's file, kept unchanged (steve-unchanged.test.ts); the listening is here.

import type { AppShell } from "./frame.ts";
import { logLine } from "../log.ts";

/** Listens to `device` for the two ways WebGPU says it has stopped, and says so (once on a card, every time in the log). */
export function watchGraphicsCard(device: GPUDevice, shell: Pick<AppShell, "setStatus" | "confirm">): void {
  let cardShown = false;
  const say = (what: string, detail: string) => {
    logLine("warning", `The graphics card: ${what} (${detail})`, "gpu:stopped");
    shell.setStatus(`${what}: the views have stopped drawing. Reload the window. (${detail})`);
    if (cardShown) return;
    cardShown = true;
    void shell.confirm({
      title: "The views have stopped drawing",
      ok: "Reload now",
      cancel: "Stay",
      body: `<p>Something failed while updating the views: <b>${esc(what)}</b>.</p>
        <p class="sl-hint">${esc(detail)}</p>
        <p>Two causes are known: running out of graphics memory, usually after loading a second large segmentation or a
        long series in time; and the graphics card being too busy for too long, which the system stops.</p>
        <p><b>Reload now</b> starts the window again. A scene's changes come back from its unsaved work, in Scenes on its
        row (kept at most once a minute); a segmentation never saved does not. A finished AI run stays in AI segmentations,
        under This session.</p>`,
    }).then((yes) => { if (yes) location.reload(); });
  };
  // "destroyed" is the page letting the device go itself; anything else is a real loss (version 1's).
  void device.lost.then((info) => { if (info.reason !== "destroyed") say("device lost", `${info.reason}: ${info.message}`); });
  device.addEventListener?.("uncapturederror", (e) => {
    const err = (e as GPUUncapturedErrorEvent).error;
    say("graphics error", String((err as { message?: string })?.message ?? err));
  });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
