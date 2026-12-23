// THE CORE'S OWN PART OF THE SETTINGS FILE (Albula version 2; Ron, 2026-11-17 morning, v2 DECISIONS: "Each module owns its
// part of the settings file", "Each module's part of the settings file carries its own version"): which modules are
// switched off (Ron, 2026-11-10/11: a module is switched off or on in Settings, taking effect at the next start; 2026-11-17,
// "A": switching off a module others need switches them off too, after showing which). Stored under "core":
//   { "core": { "version": 2, "off": ["load-save"], "layout": 16 } }
// VERSION 2 (2026-11-20, step 5 piece 4d): the views' layout too, as version 1 kept it in its settings file (`[Layout] id`;
// TRACKING-LIST.md, "Where the layout is remembered"), so it is the same in every browser and after a start.
// VERSION 3 (2026-11-20, night): the pictures' size (Ron: "24 is good, use it for all icons"; "yes, make it a setting"),
// 16, 24 or 32 pixels (core/icon-sizes.ts), shown in Settings › Appearance.
// VERSION 5 (2026-11-25): the module Albula starts in (Ron: "Welcome to start with an option to change by user"; Settings ›
// Modules › "Startup module", core/frame/start-module.ts): none stored, the first module (Welcome); "last", the module
// used last; or a module's panel with the name it had when chosen (to say which, when it no longer runs). In the settings
// file, as version 1 kept its "Open the module I was in" and Slicer keeps its "Default startup module", so it holds
// however Albula is started (the day's second critic, finding 3: in the browser's storage Albula's own window, a start
// from the Terminal and a browser tab each had their own).
// (The choice holds however Albula is started; "the module used last" itself is still each window's own, kept in its
// storage: the night critic of 2026-11-25, finding 4.)
// VERSION 7 (2026-12-12, night; CORE-DESIGN-PLAN.md, seventh draft, piece A9; the slim-core review, finding 3): the 3D views'
// background chosen for all views and new windows (Light blue, Black or White; core/views/three-d-background.ts), kept here
// as the layout is, instead of in one browser only.
// Written as each module's part is (the core's settings.ts, one change at a time; entries this code does not know kept).
// The shape and every version kept are here, the core having no declaration; checked by the type check as the modules'
// parts are (core/versions.ts). Used by server.ts, the core's own addresses (appearance.ts) and the tests (the build's check,
// tools/build-lib.ts).

import { changePart, type Part, readPart } from "../../settings.ts";
import { logDaysChecked } from "./log.ts";
import type { NoProblems, VersionProblems } from "../versions.ts";

import { ICON_SIZES, type IconSize } from "../icon-sizes.ts";
export { ICON_SIZES, type IconSize };

/** The module Albula starts in, as stored: the one used last, or one by its panel's id and its name when chosen. */
export type StartModuleKept = "last" | { id: string; title: string };

/** The 3D views' backgrounds a setting may name (core/background.ts BACKGROUNDS, written out: a name added there is not
 *  stored until this version's list says so). */
export const BACKGROUND_NAMES = ["light blue", "black", "white"] as const;

/** The core's part, version 7. */
export interface CoreSettings {
  version: 7;
  /** The modules switched off, by their folder's name ("load-save"); none stored: every module on. */
  off?: string[];
  /** The views' layout last chosen, by Slicer's number (core/views/layouts.ts); none stored: the default. */
  layout?: number;
  /** The pictures' size in pixels; none stored: DEFAULT_ICON_SIZE. */
  iconSize?: IconSize;
  /** Where the boundary between the views was dragged, per layout (its Slicer number as text), a fraction of the view area
   *  from 0.1 to 0.9 (version 1 kept it beside the layout, `[Layout] split.<id>`); a layout not listed has its own. */
  splits?: Record<string, number>;
  /** The module Albula starts in; none stored: the first module (Welcome). */
  startModule?: StartModuleKept;
  /** The days the log keeps its earlier sessions, 1 to 90 (core/server/log.ts); none stored: 7. */
  logDays?: number;
  /** The 3D views' background chosen for all views and new windows (piece A9); none stored: Light blue (Slicer's). */
  background3d?: "light blue" | "black" | "white";
}

/** Every version of the core's part, kept. Version 1: 2026-11-17, which modules are switched off. Version 2: 2026-11-20,
 *  the layout too. Version 3: 2026-11-20, night, the pictures' size too. Version 4: 2026-11-21, night, the dragged boundary
 *  between the views, per layout. Version 5: 2026-11-25, the module Albula starts in. Version 6: 2026-11-26, the days the
 *  log keeps (Ron: "User can change the duration"). Version 7: 2026-12-12, the 3D views' background (piece A9). */
export interface CoreSettingsKept {
  1: { version: 1; off?: string[] };
  2: { version: 2; off?: string[]; layout?: number };
  // Written out, not the live list (critic 2026-11-20, finding 2: a size added there changed this shape unseen).
  3: { version: 3; off?: string[]; layout?: number; iconSize?: 16 | 24 | 32 };
  4: { version: 4; off?: string[]; layout?: number; iconSize?: 16 | 24 | 32; splits?: Record<string, number> };
  5: { version: 5; off?: string[]; layout?: number; iconSize?: 16 | 24 | 32; splits?: Record<string, number>; startModule?: "last" | { id: string; title: string } };
  6: { version: 6; off?: string[]; layout?: number; iconSize?: 16 | 24 | 32; splits?: Record<string, number>; startModule?: "last" | { id: string; title: string }; logDays?: number };
  7: { version: 7; off?: string[]; layout?: number; iconSize?: 16 | 24 | 32; splits?: Record<string, number>; startModule?: "last" | { id: string; title: string }; logDays?: number; background3d?: "light blue" | "black" | "white" };
}

// THE CHECK: the type check refuses this line while the part differs from the shape kept for its version.
export type CoreSettingsChecked = NoProblems<VersionProblems<{ "the core's settings": CoreSettings }, { "the core's settings": CoreSettingsKept }>>;

/** The part's name in the settings file. */
export const PART = "core";

/** The part in the person's words, for the messages. */
const LABEL = "on which modules are switched off, the views' layout, the icon size, the startup module, the days the log keeps and the 3D views' background";

/** The version of the part this code writes and reads. */
export const VERSION: CoreSettings["version"] = 7;

/** The steps from each older version to the next: one required by the type for every older version kept. Version 1 to 2
 *  adds nothing (no layout stored: the default); 2 to 3 the same (no size stored: the default). */
const STEPS: { [V in Exclude<keyof CoreSettingsKept, CoreSettings["version"]>]: (old: CoreSettingsKept[V]) => Record<string, unknown> } = {
  1: (old) => ({ ...old, version: 2 }),
  2: (old) => ({ ...old, version: 3 }),
  3: (old) => ({ ...old, version: 4 }),
  4: (old) => ({ ...old, version: 5 }),
  5: (old) => ({ ...old, version: 6 }),
  6: (old) => ({ ...old, version: 7 }),
};

/** A stored startup module read: "last", or a panel's id (letters, digits, - and _) with a name; anything else is none. */
export function startModuleChecked(v: unknown): StartModuleKept | undefined {
  if (v === "last") return "last";
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const { id, title } = v as { id?: unknown; title?: unknown };
    if (typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id)) return { id, title: typeof title === "string" && title.trim() ? title.trim().slice(0, 80) : id };
  }
  return undefined;
}

function checked(p: Record<string, unknown>): Omit<CoreSettings, "version"> {
  const out: Omit<CoreSettings, "version"> = {};
  if ("off" in p && p.off !== undefined) {
    if (!Array.isArray(p.off) || !p.off.every((x) => typeof x === "string" && x !== "")) {
      throw new Error(`Albula's settings ${LABEL} could not be read: "off" is not a list of modules. They were left as they are.`);
    }
    out.off = [...new Set(p.off as string[])];
  }
  // A layout that is not a whole number is not a layout: left out (the default shown), the rest read.
  if (Number.isInteger(p.layout) && (p.layout as number) >= 0) out.layout = p.layout as number;
  // A size Albula does not offer is not one: left out (the default shown), the rest read.
  if ((ICON_SIZES as readonly unknown[]).includes(p.iconSize)) out.iconSize = p.iconSize as IconSize;
  // A boundary that is not a fraction from 0.1 to 0.9 of a layout by its number is not one: left out, the rest read.
  if (p.splits && typeof p.splits === "object" && !Array.isArray(p.splits)) {
    const ok = Object.entries(p.splits as Record<string, unknown>).filter(([k, v]) => /^\d+$/.test(k) && typeof v === "number" && v >= 0.1 && v <= 0.9);
    if (ok.length) out.splits = Object.fromEntries(ok) as Record<string, number>;
  }
  // A startup module that is not one: left out (Albula starts in the first module), the rest read.
  const start = startModuleChecked(p.startModule);
  if (start) out.startModule = start;
  // Days the log keeps that are not a whole number from 1 to 90 are not: left out (7), the rest read.
  const days = logDaysChecked(p.logDays);
  if (days !== undefined) out.logDays = days;
  // A background that is not one of the three: left out (Light blue), the rest read.
  if ((BACKGROUND_NAMES as readonly unknown[]).includes(p.background3d)) out.background3d = p.background3d as CoreSettings["background3d"];
  return out;
}

function known(p: Part): Record<string, unknown> {
  if (p.version === VERSION) return p;
  if (p.version > VERSION) {
    throw new Error(`Albula's settings ${LABEL} were written by a newer Albula (their version ${p.version}; this one reads up to version ${VERSION}). They were left as they are.`);
  }
  let at: Record<string, unknown> = p, v = p.version;
  while (v < VERSION) {
    const step = (STEPS as Record<number, ((old: never) => Record<string, unknown>) | undefined>)[v];
    if (!step) throw new Error(`Albula's settings ${LABEL} have a version no Albula wrote (version ${p.version}). They were left as they are.`);
    at = step(at as never);
    v++;
  }
  return at;
}

/** The core's settings as stored; none stored, every module on. */
export async function readCoreSettings(): Promise<CoreSettings> {
  const p = await readPart(PART, LABEL);
  return { version: VERSION, ...(p ? checked(known(p)) : {}) };
}

/** Which modules are switched off from the next start: `off`, the whole list (the page sends the list it shows, its
 *  closure already shown to the person). Other entries of the part are kept. */
export async function writeSwitchedOff(off: string[]): Promise<CoreSettings> {
  const list = checked({ off }).off ?? [];
  await changePart(PART, (now) => {
    const base = now ? { ...known(now) } : {};
    const next: Record<string, unknown> = { ...base, off: list };
    if (!list.length) delete next.off;
    return { part: { ...next, version: VERSION } };
  }, LABEL);
  return await readCoreSettings();
}

/** The views' layout chosen (step 5 piece 4d), kept for the next start; the modules switched off and other entries kept. */
export async function writeLayout(layout: number): Promise<CoreSettings> {
  if (!Number.isInteger(layout) || layout < 0) throw new Error("That is not one of the layouts; nothing was changed.");
  await changePart(PART, (now) => {
    const base = now ? { ...known(now) } : {};
    return { part: { ...base, layout, version: VERSION } };
  }, LABEL);
  return await readCoreSettings();
}

/** The boundary between the views dragged in one layout (a fraction from 0.1 to 0.9), or given back (none), kept for the
 *  next start; the other layouts' and the other entries kept. */
export async function writeSplit(layout: number, at: number | undefined): Promise<CoreSettings> {
  if (!Number.isInteger(layout) || layout < 0) throw new Error("That is not one of the layouts; nothing was changed.");
  if (at !== undefined && !(typeof at === "number" && at >= 0.1 && at <= 0.9)) throw new Error("That is not a place between the views; nothing was changed.");
  await changePart(PART, (now) => {
    const base = now ? { ...known(now) } : {};
    const splits = { ...((base.splits as Record<string, number> | undefined) ?? {}) };
    if (at === undefined) delete splits[String(layout)]; else splits[String(layout)] = Math.round(at * 10000) / 10000;
    const next: Record<string, unknown> & { version: number } = { ...base, splits, version: VERSION };
    if (!Object.keys(splits).length) delete next.splits;
    return { part: next };
  }, LABEL);
  return await readCoreSettings();
}

/** The module Albula starts in (Settings › Modules › "Startup module"), kept for the next start; none: the first module
 *  again. The other entries kept. */
export async function writeStartModule(start: StartModuleKept | undefined): Promise<CoreSettings> {
  if (start !== undefined && !startModuleChecked(start)) throw new Error("That is not a module to start in; nothing was changed.");
  const kept = startModuleChecked(start);
  await changePart(PART, (now) => {
    const base = now ? { ...known(now) } : {};
    const next: Record<string, unknown> & { version: number } = { ...base, version: VERSION };
    if (kept) next.startModule = kept; else delete next.startModule;
    return { part: next };
  }, LABEL);
  return await readCoreSettings();
}

/** The days the log keeps its earlier sessions (chosen at the top of its archive), kept; the other entries kept. */
export async function writeLogDays(days: number): Promise<CoreSettings> {
  const n = logDaysChecked(days);
  if (n === undefined) throw new Error("The log is kept from 1 to 90 days; nothing was changed.");
  await changePart(PART, (now) => {
    const base = now ? { ...known(now) } : {};
    return { part: { ...base, logDays: n, version: VERSION } };
  }, LABEL);
  return await readCoreSettings();
}

/** The pictures' size chosen (Settings › Appearance), kept for the next start; the other entries kept. */
export async function writeIconSize(size: number): Promise<CoreSettings> {
  if (!(ICON_SIZES as readonly number[]).includes(size)) throw new Error("That is not one of the sizes; nothing was changed.");
  await changePart(PART, (now) => {
    const base = now ? { ...known(now) } : {};
    return { part: { ...base, iconSize: size, version: VERSION } };
  }, LABEL);
  return await readCoreSettings();
}

/** The 3D views' background chosen for all views and new windows (piece A9), kept for the next start; the other entries
 *  kept. */
export async function writeBackground3D(name: string): Promise<CoreSettings> {
  if (!(BACKGROUND_NAMES as readonly string[]).includes(name)) throw new Error("That is not one of the backgrounds; nothing was changed.");
  await changePart(PART, (now) => {
    const base = now ? { ...known(now) } : {};
    return { part: { ...base, background3d: name, version: VERSION } };
  }, LABEL);
  return await readCoreSettings();
}
