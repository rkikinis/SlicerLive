// THE LOG, THE PAGE'S ONE WRITER (Albula version 2, 2026-11-26; the service is the core's server half, core/server/log.ts).
// Every line the page has for the log goes through `logLine`: the status line's messages (frame.ts), the warnings that
// the picture is incomplete (core/warnings.ts), the timings and the window's notes as details. Page code with no window
// of its own (it only fetches): tested without one.
//
// WHAT THE PERSON HAS NOT SEEN (Ron, 2026-11-26: the icon has a badge; "a": it counts the warnings that hold now and
// what was added to the log since the pop-up was last opened; 10:11, "The triangle should just notify and let the user
// classify", and "a": what is new is every notice in the corner and every warning about the picture, not the status
// line or the details): each is remembered (a warning by its key) until the pop-up is opened (`markSeen`). The warnings
// icon counts those whose key no longer holds beside those that hold, so a warning is never counted twice.

import { keyed } from "./page-key.ts";

export type LogKind = "message" | "notice" | "warning" | "details";

const unseen = new Set<string>();
const watchers = new Set<() => void>();
let lines = 0, n = 0;

/** A line for the log. `key`: a warning's key (the warnings list's), so the badge does not count it twice. */
export function logLine(kind: LogKind, text: string, key?: string): void {
  lines++;
  if (kind === "warning" || kind === "notice") unseen.add(key ?? `log:${++n}`);
  try {
    const loc = (globalThis as { location?: Location }).location;
    if (loc && /^https?:$/.test(loc.protocol)) {
      void fetch(new URL("_log", loc.href), keyed({ method: "POST", body: JSON.stringify({ kind, text }), keepalive: true })).catch(() => {});
    }
  } catch { /* a page that cannot log must still work */ }
  for (const f of [...watchers]) f();
}

/** The notices and warnings written to the log since the pop-up was last opened, by key. */
export function unseenNews(): ReadonlySet<string> {
  return unseen;
}

/** One was seen where it showed: a notice the person answered or closed (the critic of 2026-11-26, finding 8: an
 *  answered question lit the triangle). */
export function seen(key: string): void {
  if (!unseen.delete(key)) return;
  for (const f of [...watchers]) f();
}

/** The lines this window wrote (to know when the pop-up's log has news). */
export function linesWritten(): number {
  return lines;
}

/** The pop-up was opened: the warnings in the log have been seen. */
export function markSeen(): void {
  if (!unseen.size) return;
  unseen.clear();
  for (const f of [...watchers]) f();
}

/** Told at every line written and at every `markSeen`; returns the stop. */
export function onLog(f: () => void): () => void {
  watchers.add(f);
  return () => { watchers.delete(f); };
}
