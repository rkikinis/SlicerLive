// ALBULA'S PAGE ENDED FROM OUTSIDE, SAID AT ITS NEXT START (Ron, 2026-12-22: "Albula is still there, just no content
// visibble"; TRACKING-LIST 118; qa/2026-12-22-heart-memory in version 2's folder). Page code.
//
// WebKit ends a page that passes its memory limit (16 GB on Ron's Mac), or whose process fails, and starts it again empty,
// without a word: the page itself cannot say it, being gone. So the page keeps a note in the window's own session storage,
// which outlives it: the scene open now, and, when it leaves in an ordinary way (a reload, Restart now), that it left. A
// start that finds a note without the leaving was ended from outside: said on a card, with the scene to open again. Opened
// by the person's click, never by itself: a scene too large would end the page again and again. Quitting Albula ends the
// session storage too, so the next launch says nothing.

import type { AppShell } from "../../core/frame/frame.ts";

/** What the page notes of itself. */
export interface PageNote { left: boolean; scene?: { database: string; uid: string; name: string } }
const KEY = "albula:page";

/** The note of a page that did not leave by itself, or nothing (no note, it left, or it cannot be read). */
export function endedNote(stored: string | null): PageNote | undefined {
  if (!stored) return undefined;
  try {
    const n = JSON.parse(stored) as PageNote;
    if (!n || typeof n !== "object" || n.left !== false) return undefined;
    const s = n.scene;
    return { left: false, ...(s && [s.database, s.uid, s.name].every((x) => typeof x === "string" && x) ? { scene: { database: s.database, uid: s.uid, name: s.name } } : {}) };
  } catch { return undefined; }
}

type NotedScene = NonNullable<PageNote["scene"]>;
/** Reads the last page's note, says it when it was ended, and keeps this page's. `scene`: the scene open now; `onScene`:
 *  told when it changes; `work`: when its unsaved work was kept, in words, if it has any; `open`: opens it, as saved or with
 *  that work. Load / Save calls it once, at its start. THE UNSAVED WORK IS OFFERED FIRST when there is some: it is the only
 *  copy of what the person was doing, and the scene opened as saved, the next change would be kept in its place (the critic
 *  of 2026-12-22, finding 4). */
export async function watchPageEnd(shell: Pick<AppShell, "notify">, o: { scene: () => PageNote["scene"]; onScene: (fn: () => void) => void; work: (s: NotedScene) => Promise<string | undefined>; open: (s: NotedScene, withWork: boolean) => Promise<unknown> }): Promise<void> {
  let store: Storage;
  try { store = globalThis.sessionStorage; if (!store) return; } catch { return; } // none here: nothing is noted
  const ended = endedNote(store.getItem(KEY));
  // The scene of the page ended stays noted until one is open or the card is closed: this page may be ended too (finding 7).
  let offered = ended?.scene;
  const note = (left: boolean) => { const s = o.scene() ?? offered; try { store.setItem(KEY, JSON.stringify({ left, ...(s ? { scene: s } : {}) } satisfies PageNote)); } catch { /* full: not noted */ } };
  note(false);
  o.onScene(() => { if (o.scene()) offered = undefined; note(false); });
  addEventListener("pagehide", () => note(true));
  addEventListener("pageshow", (e) => { if ((e as PageTransitionEvent).persisted) note(false); });
  if (!ended) return;
  const s = ended.scene;
  const kept = s ? await o.work(s).catch(() => undefined) : undefined;
  const button = (label: string, withWork: boolean, primary: boolean) => ({ label, primary, busyLabel: "Opening…", doneLabel: "Opened ✓", failedLabel: "Not opened", onClick: () => o.open(s!, withWork) });
  shell.notify({
    title: "Albula had to start again",
    body: `It ran out of memory, or its window failed. What was saved is safe.${kept ? ` Changes to the scene were kept: ${kept}.` : ""}`,
    actions: [
      ...(s && kept ? [button(`Open “${s.name}” with its changes`, true, true), button("Open it as saved", false, false)] : s ? [button(`Open “${s.name}” again`, false, true)] : []),
      { label: "Close", onClick: () => { offered = undefined; note(false); } },
    ],
  });
}
