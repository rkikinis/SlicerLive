// THE ONE PART THAT DRAWS REMINDERS OF THE MOUSE AND KEYS (core/keys.ts; Albula version 2, step 4 part 6), the same way
// wherever they are shown: under a module's controls, in the slice intersections menu, in the Welcome panel's Keyboard
// shortcuts window (page/welcome.ts).
// Version 1's face (render/demos/seg-editor-panel.ts and theme.css .sl-se-cheats at the branch v1): the action on the left,
// what it does on the right, the plain-words tooltip on the line.

import { keyWords, type KeyLine } from "../keys.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The lines as HTML: a list, one row each; nothing when there are none. */
export function keysHtml(lines: readonly KeyLine[], mac?: boolean): string {
  if (!lines.length) return "";
  // Version 1's markup, as it was (render/demos/seg-editor-panel.ts:860-861 at the branch v1), its class named for all.
  return `<dl class="sl-keys" aria-label="Mouse and keys">${lines.map((c) => `<dt title="${esc(c.tip)}">${esc(keyWords(c.keys, mac))}</dt><dd title="${esc(c.tip)}">${esc(c.does)}</dd>`).join("")}</dl>`;
}
