// THE PICTURES' SIZE (Albula version 2; Ron, 2026-11-20, night: "24 is good, use it for all icons", and "yes, make it a
// setting"; "we should also offer a smaller option"). Page code, the core's. One value for every picture, the frame's
// `--sl-pic` (frame.css); 16, 24 or 32 pixels (core/icon-sizes.ts). Chosen in Settings ›
// Appearance (Slicer's name for that page); kept in the settings file (the core's address api/appearance) and in this
// browser as well, so the first picture drawn has its size before the server answers.

import { keyed } from "../page-key.ts";
import { DEFAULT_ICON_SIZE, ICON_SIZES } from "../icon-sizes.ts";

/** The sizes offered (the core's one list, core/icon-sizes.ts), each with its words. */
const WORDS: Record<(typeof ICON_SIZES)[number], string> = { 16: "Small (16 pixels)", 24: "Normal (24 pixels)", 32: "Large (32 pixels)" };
export const ICON_SIZE_CHOICES: readonly { px: number; words: string }[] = ICON_SIZES.map((px) => ({ px, words: WORDS[px] }));
const KEY = "albula.iconSize";
const offered = (n: unknown): n is number => ICON_SIZE_CHOICES.some((c) => c.px === n);

/** The size on screen now (what Settings shows, even where this browser cannot remember it: critic, finding 9). */
let current: number | undefined;

/** Puts the size on every picture now. */
function apply(px: number): void {
  current = px;
  document.documentElement.style.setProperty("--sl-pic", `${px}px`);
}

/** The size in use: the one on screen, else this browser's, else the default. */
export function iconSize(): number {
  if (current !== undefined) return current;
  try {
    const v = Number(localStorage.getItem(KEY));
    return offered(v) ? v : DEFAULT_ICON_SIZE;
  } catch {
    return DEFAULT_ICON_SIZE; // a private window: not remembered here
  }
}

/** At the start: this browser's size at once, then the settings file's when the server says it. */
export async function startIconSize(): Promise<void> {
  apply(iconSize());
  const r = await fetch(new URL("api/appearance", location.href), { cache: "no-store" }).catch(() => undefined);
  const v = r?.ok ? (await r.json().catch(() => ({})) as { iconSize?: unknown }).iconSize : undefined;
  if (offered(v)) { remember(v); apply(v); }
}

function remember(px: number): void {
  try { localStorage.setItem(KEY, String(px)); } catch { /* not remembered here */ }
}

/** Chooses a size: shown at once, kept in this browser and in the settings file; what could not be kept said back. */
export async function setIconSize(px: number): Promise<string | undefined> {
  if (!offered(px)) return "That is not one of the sizes; nothing was changed.";
  apply(px);
  remember(px);
  const r = await fetch(new URL("api/appearance", location.href), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ iconSize: px }) })).catch(() => undefined);
  if (!r) return "Albula's server does not answer, so the size is kept in this browser only.";
  if (r.status === 404) return undefined; // a server that does not keep it: this browser does
  const b = await r.json().catch(() => ({})) as { ok?: boolean; why?: string };
  return b.ok ? undefined : b.why ?? `The size is kept in this browser only (the server answered ${r.status}).`;
}
