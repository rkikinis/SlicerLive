// WORK NOT SAVED, ASKED ABOUT BEFORE IT CAN GO (Albula version 2, step 5 piece 4b; critic 2026-11-19, piece 4b, finding 3).
// Page code. Nothing medical.
//
// A module that holds work not saved yet says so here (Load / Save: the open scene's changes), without knowing who asks;
// the frame asks before it stops Albula (Settings › Restart now), and the browser's own question is asked when the tab or
// window is closed or reloaded. A deliberate leave that has already asked (a restart the person confirmed) is not asked
// again. Version 1 sent the last state as a draft instead (its continuous saving, step 5 piece 7 here).

interface Source { say: () => string[]; save?: () => Promise<boolean>; on?: (scans: readonly string[]) => string[] }
const sources = new Set<Source>();
let leaving = false;
let watching = false;

/** A module says what it holds that is not saved, in words ("the changes to the scene “X”"); none when nothing; and, when it
 *  can, how to save it (step 5 piece 4c: "Restart now" offers the open scene first). `on`: of what it holds, what lies on
 *  these scans, in the same words (step 7 piece 1: asked before scans are closed, STEP-7.md "Unsaved segmentations");
 *  none when it holds nothing that lies on a scan (Load / Save's changes to the scene). Gives back what takes it away. */
export function addUnsavedWork(say: () => string[], save?: () => Promise<boolean>, on?: (scans: readonly string[]) => string[]): () => void {
  const src: Source = { say, save, on };
  sources.add(src);
  if (!watching && typeof addEventListener === "function") {
    watching = true;
    addEventListener("beforeunload", (e) => {
      if (leaving || !unsavedWork().length) return;
      e.preventDefault();
      e.returnValue = "";
    });
  }
  return () => sources.delete(src);
}

/** Everything not saved, in words, from every module that said. */
export function unsavedWork(): string[] {
  return [...sources].flatMap((x) => { try { return x.say(); } catch { return []; } });
}

/** WHAT IS NOT SAVED AND LIES ON THESE SCANS, in words (step 7 piece 1; STEP-7.md, R4-4, R6-5): asked before they are
 *  closed (Remove from scene, another patient's scans, a scene opened over them), so what would go with them is named. An
 *  item on no scan (the scene's own changes) is left out here and named only when everything is asked for. */
export function unsavedWorkOn(scans: readonly string[]): string[] {
  if (!scans.length) return [];
  return [...sources].flatMap((x) => { try { return x.on?.(scans) ?? []; } catch { return []; } });
}

/** What is not saved and cannot be saved from here (its module said no way), in words: lost on leaving (critic 2026-11-22,
 *  qa/2026-11-22-ai-result-opened.md, finding 4: one such item hid "Save, then restart" for everything else). */
export function unsavedWorkWithoutSave(): string[] {
  return [...sources].filter((x) => !x.save).flatMap((x) => { try { return x.say(); } catch { return []; } });
}
/** Can everything not saved be saved from here (each module that holds some said how)? */
export function canSaveUnsavedWork(): boolean {
  return [...sources].every((x) => { try { return !x.say().length || !!x.save; } catch { return true; } });
}

/** Saves what each module holds unsaved, one after another, each its own way; gives back what is still not saved after,
 *  in words (none: all saved). ONE PRESS, ONE ATTEMPT (step 6 piece 4c-2; its critic, finding 8): the first save that does
 *  not succeed stops the rest (its module has said why), so the same refused write is not tried again by the next. */
export async function saveUnsavedWork(): Promise<string[]> {
  for (const x of [...sources]) {
    let words: string[] = [];
    try { words = x.say(); } catch { /* says nothing */ }
    if (words.length && x.save && !(await x.save().catch(() => false))) break;
  }
  return unsavedWork();
}

/** The person was asked and chose to go (a restart): the browser does not ask again. `false` when the leave did not
 *  happen after all. */
export function leaveWithoutAsking(on = true): void {
  leaving = on;
}
