// THE MODULE ALBULA STARTS IN (Albula version 2; Ron, 2026-11-25: "Welcome to start with an option to change by user").
// WHY WELCOME (Ron, the same evening): "The welcome page contains the disclaimer. That is why it should be the default. A
// user can switch the default". The disclaimer is Welcome's first line, "This software is not intended for clinical use."
// Page code, the core's. Albula opens Welcome when it starts; Settings › Modules › "Startup module" offers another
// module, or the one used last. Slicer's Settings › Modules has the same name on the same page, "Default startup module:"
// (Base/QTGUI/Resources/UI/qSlicerSettingsModulesPanel.ui:632 in Slicer's source; kept in its settings,
// qSlicerSettingsModulesPanel.cxx:157, and used at start, Base/QTApp/qSlicerApplicationHelper.hxx:334); Slicer offers no
// "used last". Version 1 had only "Open the module I was in" (Settings › General, on unless switched off:
// render/demos/settings-dialog.ts:42, 191 at the branch v1); that is the choice "last" here.
//
// KEPT IN THE SETTINGS FILE (the core's address api/appearance; core/server/settings.ts, version 5), as the pictures' size
// is (icon-size.ts), and in this window's own storage as well, so the choice is there if the server does not answer. The
// first form kept it in the window's storage alone, and Albula's own window, a start from the Terminal and a browser tab
// each had their own (the second critic of 2026-11-25, finding 3). The page asks the settings file before it registers
// its first module (page/main.ts), so the frame has the choice when it needs it.

import { keyed } from "../page-key.ts";

/** The first module (Welcome); the module used last; or a module by its panel, with the name it had when chosen (to say
 *  which, when it no longer runs: its panel's id is a code name). */
export type StartChoice = { kind: "first" } | { kind: "last" } | { kind: "module"; id: string; title: string };

/** As the settings file and the address hold it: none, "last", or the panel and its name. */
export type StartKept = "last" | { id: string; title: string } | undefined | null;

const KEY = "albula.startModule";
/** Set while this window holds a choice the settings file did not take (the server did not answer, or refused). */
const UNSENT = "albula.startModule.unsent";

/** What is kept, read as a choice; anything else is the first module. */
export function readChoice(kept: unknown): StartChoice {
  if (kept === "last") return { kind: "last" };
  if (kept && typeof kept === "object") {
    const { id, title } = kept as { id?: unknown; title?: unknown };
    if (typeof id === "string" && id) return { kind: "module", id, title: typeof title === "string" && title ? title : id };
  }
  return { kind: "first" };
}

/** A choice as it is kept (none for the first module). */
export function writeChoice(c: StartChoice): StartKept {
  return c.kind === "last" ? "last" : c.kind === "module" ? { id: c.id, title: c.title } : undefined;
}

/** The choice as the settings file gave it, once asked. */
let current: StartChoice | undefined;

const here = (): StartChoice => {
  try { const t = localStorage.getItem(KEY); return readChoice(t ? JSON.parse(t) : undefined); } catch { return { kind: "first" }; }
};
const remember = (c: StartChoice): void => {
  try { const k = writeChoice(c); if (k) localStorage.setItem(KEY, JSON.stringify(k)); else localStorage.removeItem(KEY); } catch { /* not kept here */ }
};

/** The choice in force: the settings file's once asked, else this window's own, else the first module. */
export function startChoice(): StartChoice {
  return current ?? here();
}

/** At the start, before the first module is registered: the settings file's choice. A server that does not answer or
 *  does not keep it: this window's own stands. */
export async function loadStartChoice(): Promise<void> {
  // A CHOICE NOT SENT YET wins over the file's older one, and is sent now (the night critic of 2026-11-25, finding 1: the
  // person was told "kept in this window only", and the next start put the file's older choice over it).
  let unsent = false;
  try { unsent = localStorage.getItem(UNSENT) === "1"; } catch { /* not kept here */ }
  if (unsent) {
    current = here();
    const why = await send(current);
    if (!why) try { localStorage.removeItem(UNSENT); } catch { /* not kept here */ }
    return;
  }
  const r = await fetch(new URL("api/appearance", location.href), { cache: "no-store" }).catch(() => undefined);
  if (!r?.ok) return;
  const b = await r.json().catch(() => undefined) as { startModule?: unknown } | undefined;
  if (!b) return;
  current = readChoice(b.startModule);
  remember(current);
}

/** Chooses: kept in the settings file and in this window; what could not be kept said back. It counts at the next start. */
export async function setStartChoice(c: StartChoice): Promise<string | undefined> {
  current = c;
  remember(c);
  const why = await send(c);
  try { if (why) localStorage.setItem(UNSENT, "1"); else localStorage.removeItem(UNSENT); } catch { /* not kept here */ }
  return why;
}

/** Sends a choice to the settings file; what could not be kept, in words. */
async function send(c: StartChoice): Promise<string | undefined> {
  const r = await fetch(new URL("api/appearance", location.href), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ startModule: writeChoice(c) ?? null }) })).catch(() => undefined);
  if (!r) return "Albula's server does not answer, so the choice is kept in this window only.";
  const b = await r.json().catch(() => ({})) as { ok?: boolean; why?: string };
  return b.ok ? undefined : b.why ?? `The choice is kept in this window only (the server answered ${r.status}).`;
}

/** THE MODULE TO OPEN AFTER THE FIRST ONE, or null to stay in the first (Welcome): `usedLast` is the module that was
 *  open when the window closed. A module that is not there (switched off in Settings) is never opened: the frame stays
 *  in the first. */
export function moduleAtStart(c: StartChoice, usedLast: string | null): string | null {
  return c.kind === "last" ? usedLast : c.kind === "module" ? c.id : null;
}

/** THE MENU'S LINES in Settings, for the modules in the module picker now (`panels`, in the picker's order, the first
 *  one first) and the choice in force. A module chosen that is no longer in the picker is listed by the name it had,
 *  "(not running)", and `gone` says so. */
export function startMenu(panels: readonly { id: string; title: string }[], c: StartChoice): { options: { value: string; words: string; chosen: boolean }[]; gone?: string } {
  if (!panels.length) return { options: [] };
  const first = panels[0], others = panels.slice(1);
  // The first module chosen by its own name is the first module.
  const isFirst = c.kind === "first" || (c.kind === "module" && c.id === first.id);
  const gone = c.kind === "module" && !isFirst && !others.some((p) => p.id === c.id) ? c.title : undefined;
  return {
    options: [
      { value: "", words: first.title, chosen: isFirst },
      ...others.map((p) => ({ value: `module:${p.id}`, words: p.title, chosen: c.kind === "module" && c.id === p.id })),
      ...(gone !== undefined && c.kind === "module" ? [{ value: `module:${c.id}`, words: `${gone} (not running)`, chosen: true }] : []),
      { value: "last", words: "The module used last", chosen: c.kind === "last" },
    ],
    ...(gone !== undefined ? { gone } : {}),
  };
}

/** A menu line's value read back as a choice (`panels` and the choice in force give a module its name). */
export function choiceOfValue(value: string, panels: readonly { id: string; title: string }[], now: StartChoice): StartChoice {
  if (value === "last") return { kind: "last" };
  if (value.startsWith("module:")) {
    const id = value.slice(7);
    return { kind: "module", id, title: panels.find((p) => p.id === id)?.title ?? (now.kind === "module" && now.id === id ? now.title : id) };
  }
  return { kind: "first" };
}
