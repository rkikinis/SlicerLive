// KEEP A HIDDEN PAGE AWAKE (keep-awake.ts): what is said and logged when the page is hidden and shown again, on a stand-in
// document and audio element (the tests run without a page; critic 2026-12-13, finding 14).

import { assertEquals } from "../testing.testing.ts";
import { keepPageAwakeWhileHidden } from "./keep-awake.ts";

/** A stand-in page: hidden or not, its visibility listeners, and one audio element whose play() the test settles. */
function standIn() {
  const listeners: (() => void)[] = [];
  let pending: { resolve: () => void; reject: (e: unknown) => void } | undefined;
  const audio = {
    src: "", loop: false, volume: 1,
    play: () => new Promise<void>((resolve, reject) => { pending = { resolve, reject }; }),
    // Pausing before play() has begun cuts it short, as WebKit does: the promise rejects with AbortError.
    pause: () => { pending?.reject(new DOMException("The play() request was interrupted by a call to pause().", "AbortError")); pending = undefined; },
  };
  const doc = { hidden: false, addEventListener: (_: string, f: () => void) => listeners.push(f), createElement: () => audio };
  const set = (hidden: boolean) => { doc.hidden = hidden; for (const f of listeners) f(); };
  return { doc, set, settle: (e?: unknown) => { const p = pending; pending = undefined; if (e) p?.reject(e); else p?.resolve(); } };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

Deno.test("keep-awake: hidden and shown again before the sound began is no refusal, and nothing is said stopped that never played; a refusal is said once; a sound that played is logged both ways (critic 2026-12-13, finding 14)", async () => {
  const before = (globalThis as { document?: unknown }).document;
  try {
    for (const c of ["quick", "refused", "played"] as const) {
      const s = standIn();
      (globalThis as { document?: unknown }).document = s.doc;
      const said: string[] = [], logged: string[] = [];
      keepPageAwakeWhileHidden((why) => said.push(why), { note: (l) => logged.push(l) });
      s.set(true);
      if (c === "refused") s.settle(new DOMException("not allowed", "NotAllowedError"));
      if (c === "played") s.settle();
      await tick();
      s.set(false);
      await tick();
      if (c === "quick") { assertEquals(said, []); assertEquals(logged, []); }
      if (c === "refused") { assertEquals(said.length, 1); assertEquals(logged, []); }
      if (c === "played") { assertEquals(said, []); assertEquals(logged, ["keeping awake while hidden: silence playing", "visible again: silence stopped"]); }
    }
  } finally {
    (globalThis as { document?: unknown }).document = before;
  }
});
