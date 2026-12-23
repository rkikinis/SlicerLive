// THE PAGE'S KEY (Ron, 2026-11-13 evening: "add the secret key now"). The server makes a new random key at every start
// (Ron, 2026-11-14), kept in its settings folder, readable by this user only (core/server/door.ts startKey), and writes it into the page it serves (index.html, a
// <meta name="albula-key">); every request of the page that changes something or shows a window carries it in the header
// "x-albula-key", and the server refuses such a request without it. Only a browser let in by the start link gets the
// page, and so the key (Ron, 2026-11-14: "Key: yes"; core/server/door.ts, "WHAT PROTECTS", says what that does and does not keep
// out). The one place the page reads it.

export const KEY_HEADER = "x-albula-key";

/** The key the server wrote into this page; empty when there is none (a page not served by Albula's server). */
export function pageKey(): string {
  try {
    // This file is type-checked on the server's side too (it names the header), where there is no document.
    const doc = (globalThis as { document?: { querySelector(q: string): { getAttribute(n: string): string | null } | null } }).document;
    return doc?.querySelector('meta[name="albula-key"]')?.getAttribute("content") ?? "";
  } catch {
    return "";
  }
}

/** `init` with the page's key added to its headers. */
export function keyed(init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers);
  headers.set(KEY_HEADER, pageKey());
  return { ...init, headers };
}
