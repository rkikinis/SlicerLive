// THE 3D VIEWS' BACKGROUND, THE CHOICE (Albula version 2, step 4; Ron, 2026-11-18: "I prefer the light blue Slicer gradient
// as the default background, with other options such as black and white that would naturally fit in settings"). Page
// code, the core's. One of Slicer's three (core/background.ts), Light blue by default; chosen on Settings' "3D view" page
// (version 1's page of that name); every 3D view follows at once.
// KEPT IN THE SETTINGS FILE SINCE 2026-12-12 (CORE-DESIGN-PLAN.md, seventh draft, piece A9; the slim-core review, finding 3,
// as the plan corrects it): the choice for new views and new windows lives in the core's part of the settings file (the
// core's address api/appearance), as the layout has since 2026-11-20, and in this browser as well, so a view made before
// the server answers has it (layout-menu.ts and icon-size.ts do the same). A choice remembered only in a browser before
// this is taken into the settings file once, at the start, when the file has none (backgroundAtStart). Each 3D view's own
// background already goes through the core and is recorded (views.ts setSetting3D); a choice made while no 3D view exists
// is kept here and in the file, and the next 3D view made takes it, its entry added through the core (views.ts).

import { BACKGROUNDS, type BackgroundName } from "../background.ts";
import { keyed } from "../page-key.ts";

const KEY = "albula.background3d";
const listeners = new Set<(n: BackgroundName) => void>();

/** The background chosen in this window, when one was: what holds when the browser keeps nothing (a private window), so
 *  Settings shows what the views have (the settings' critic of 2026-11-24, part 1, finding 2). */
let chosen: BackgroundName | undefined;

/** The background chosen, Light blue (Slicer's) when none was. */
export function background3D(): BackgroundName {
  if (chosen) return chosen;
  try {
    const v = localStorage.getItem(KEY);
    return v && Object.hasOwn(BACKGROUNDS, v) ? v as BackgroundName : "light blue"; // its own names only (finding 7)
  } catch {
    return "light blue"; // a private window: not remembered
  }
}

/** Chooses the background: remembered here and in the settings file, and every 3D view told. */
export function setBackground3D(n: BackgroundName): void {
  chosen = n;
  try { localStorage.setItem(KEY, n); } catch { /* not remembered */ }
  void keep(n);
  for (const fn of listeners) fn(n);
}

const isName = (v: unknown): v is BackgroundName => typeof v === "string" && Object.hasOwn(BACKGROUNDS, v);

/** The choice kept in the settings file (piece A9); what could not be kept is said in the page's console, the choice
 *  holding in this window and browser. */
async function keep(n: BackgroundName): Promise<void> {
  const r = await fetch(new URL("api/appearance", location.href), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ background3d: n }) })).catch(() => undefined);
  if (!r) { console.warn("Albula: the 3D views' background is kept in this browser only: the server does not answer."); return; }
  if (r.status === 404) return; // a server that does not keep it: this browser does
  const b = await r.json().catch(() => ({})) as { ok?: boolean; why?: string };
  if (!b.ok) console.warn(`Albula: the 3D views' background is kept in this browser only: ${b.why ?? `the server answered ${r.status}`}.`);
}

/** AT THE START (piece A9), from what the settings file keeps and what this browser remembered: the background to use, and
 *  the one to write into the settings file (a browser's choice from before, taken once, when the file holds none). */
export function backgroundAtStart(kept: unknown, browser: unknown): { use: BackgroundName; keep?: BackgroundName } {
  if (isName(kept)) return { use: kept };
  if (isName(browser)) return { use: browser, keep: browser };
  return { use: "light blue" };
}

/** At the start, before the views are made: the settings file's choice (or a browser's from before, taken into the file
 *  once); the views made after this take it. A server that does not answer leaves this browser's. */
export async function startBackground3D(): Promise<void> {
  const r = await fetch(new URL("api/appearance", location.href), { cache: "no-store" }).catch(() => undefined);
  if (!r?.ok) return;
  const kept = (await r.json().catch(() => ({})) as { background3d?: unknown }).background3d;
  let browser: string | null = null;
  try { browser = localStorage.getItem(KEY); } catch { /* not remembered here */ }
  const at = backgroundAtStart(kept, browser);
  if (at.keep) void keep(at.keep);
  if (at.use !== background3D()) { chosen = at.use; for (const fn of listeners) fn(at.use); }
  else chosen = at.use;
  try { localStorage.setItem(KEY, at.use); } catch { /* not remembered here */ }
}

/** Told when the background is chosen; returns the stop. */
export function onBackground3D(fn: (n: BackgroundName) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
