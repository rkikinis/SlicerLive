// THE MODULES OF THIS ALBULA, READ AT START, AND WHICH OF THEM RUN (Albula version 2; Ron, 2026-11-10: "every module ships
// a short declaration that Albula reads before running any of its code"; 2026-11-16 evening, "A": read by Albula at start
// once switching modules on and off is built; 2026-11-10/11: a module is switched off or on in Settings, taking effect at
// the next start; 2026-11-17, "A": switching off a module others need switches them off too, after showing which).
// Runs in Deno. Nothing medical.
//
// The declarations are types, which a running program cannot read; the build reads them (tools/build-lib.ts
// readDeclaration, with Deno's own reader) and writes what they say into the built page's folder, `modules.json`: each
// module's name for people, its halves, what it offers and asks for at which version, and the modules it needs (those
// that offer what it asks for). The server reads that file before it starts any module, with the core's part of the
// settings (core/server/settings.ts: the modules switched off), and starts only the modules that are on; a module that
// needs one switched off is not started either, and the reason is said. The page reads the same answer (GET api/modules)
// and starts only the page halves of the modules that run.

import type { ModuleNow } from "../modules.ts";

/** The file the build writes into the built page's folder. */
export const MODULES_FILE = "modules.json";

/** A module as the build read it from its declarations. */
export interface ModuleFacts {
  /** Its folder's name ("load-save"): what the settings and the code name it by. */
  id: string;
  /** Its name for people ("Load / Save"). */
  title: string;
  /** Its halves: "server", "page", or both. */
  halves: ("server" | "page")[];
  /** What it offers others and asks of others, by half, each service's name with its version. */
  offers: { server?: Record<string, number>; page?: Record<string, number> };
  asks: { server?: Record<string, number>; page?: Record<string, number> };
  /** The modules it needs: those that offer what it asks for (either half), less what it can do without (its declaration's
   *  …AsksIfRunning; Ron, 2026-11-21, "B": Load / Save runs with Segmentations switched off). */
  needs: string[];
  /** ALWAYS ON (Ron, 2026-11-22, 19:32, "Always on, no switch"): a module every module may need, never switched off (the
   *  I/O module); the build marks it. */
  alwaysOn?: boolean;
}

/** The file as the build writes it. */
export interface ModulesFile { version: 1; modules: ModuleFacts[] }

/** Reads the build's list of modules, refusing in words what is not one. */
export async function readModules(page: string): Promise<ModulesFile> {
  const where = `${page}/${MODULES_FILE}`;
  let text: string;
  try {
    text = await Deno.readTextFile(where);
  } catch (e) {
    if (e instanceof Deno.errors.NotFound) throw new Error(`the build left no list of its modules (${where}); build Albula again.`);
    throw e;
  }
  let f: unknown;
  try { f = JSON.parse(text); } catch { throw new Error(`the build's list of its modules (${where}) cannot be read; build Albula again.`); }
  // EXACTLY WHAT THE BUILD WRITES (critic 2026-11-17, qa/2026-11-17-module-switching.md finding 11: a list naming one
  // module twice, or with "offers": null, was taken): each half's services a list of names with whole-number versions.
  const services = (x: unknown) => x === undefined || (!!x && typeof x === "object" && !Array.isArray(x) &&
    Object.values(x).every((v) => Number.isInteger(v)));
  const byHalf = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x) &&
    Object.keys(x).every((k) => k === "server" || k === "page") && services((x as Record<string, unknown>).server) && services((x as Record<string, unknown>).page);
  const ok = (m: unknown): m is ModuleFacts => {
    const x = m as ModuleFacts;
    return !!x && typeof x.id === "string" && x.id !== "" && typeof x.title === "string" && x.title !== "" &&
      Array.isArray(x.halves) && x.halves.every((h) => h === "server" || h === "page") &&
      Array.isArray(x.needs) && x.needs.every((n) => typeof n === "string") && byHalf(x.offers) && byHalf(x.asks) &&
      (x.alwaysOn === undefined || typeof x.alwaysOn === "boolean");
  };
  const file = f as ModulesFile;
  if (!file || file.version !== 1 || !Array.isArray(file.modules) || !file.modules.every(ok)) {
    throw new Error(`the build's list of its modules (${where}) is not one this Albula reads; build Albula again.`);
  }
  const ids = new Set(file.modules.map((m) => m.id));
  if (ids.size !== file.modules.length) throw new Error(`the build's list of its modules (${where}) names a module twice; build Albula again.`);
  for (const m of file.modules) for (const n of m.needs) {
    if (!ids.has(n)) throw new Error(`the build's list of its modules says ${m.title} needs a module it does not list (${n}); build Albula again.`);
  }
  return file;
}

/** Why a module does not run. */
export type NotRunning = { id: string; title: string; why: string };

/** WHICH MODULES RUN, from the modules the build listed and those switched off: every module not switched off, less each
 *  that needs one that does not run (and so on down), each with the reason in words. A module the settings name that this
 *  Albula does not have is ignored here and kept in the settings (`unknown`), so an older build does not lose a newer's
 *  choice. */
export function whatRuns(file: ModulesFile, off: readonly string[]): { on: string[]; notRunning: NotRunning[]; unknown: string[] } {
  const byId = new Map(file.modules.map((m) => [m.id, m]));
  const notRunning = new Map<string, string>();
  for (const id of off) {
    const m = byId.get(id);
    // One always on is not switched off, whatever the settings say (a settings file written by hand, or before).
    if (m && !m.alwaysOn) notRunning.set(id, "it is switched off in Settings");
  }
  // Down the needs, until nothing more stops; then each one's reason names every module it needs that does not run.
  const stopped = new Set<string>();
  for (let changed = true; changed;) {
    changed = false;
    for (const m of file.modules) {
      if (notRunning.has(m.id) || stopped.has(m.id)) continue;
      if (m.needs.some((n) => notRunning.has(n) || stopped.has(n))) { stopped.add(m.id); changed = true; }
    }
  }
  for (const id of stopped) {
    const gone = byId.get(id)!.needs.filter((n) => notRunning.has(n) || stopped.has(n));
    notRunning.set(id, `it needs ${gone.map((n) => byId.get(n)!.title).join(" and ")}, which ${gone.length > 1 ? "do" : "does"} not run`);
  }
  return {
    on: file.modules.filter((m) => !notRunning.has(m.id)).map((m) => m.id),
    notRunning: file.modules.filter((m) => notRunning.has(m.id)).map((m) => ({ id: m.id, title: m.title, why: notRunning.get(m.id)! })),
    unknown: off.filter((id) => !byId.has(id)),
  };
}

/** Every module that needs `id`, directly or through another: those switched off with it (the sheet's list). */
export function needing(file: ModulesFile, id: string): string[] {
  const out = new Set<string>();
  for (let changed = true; changed;) {
    changed = false;
    for (const m of file.modules) {
      if (out.has(m.id) || m.id === id) continue;
      if (m.needs.some((n) => n === id || out.has(n))) { out.add(m.id); changed = true; }
    }
  }
  return file.modules.filter((m) => out.has(m.id)).map((m) => m.id);
}

/** A list of modules to switch off, checked: each known, and every module that needs one of them in
 *  the list too (the page shows the person which, and sends them all: Ron, 2026-11-17, "A"). A sentence when not. */
export function offProblem(file: ModulesFile, off: readonly string[]): string | undefined {
  const byId = new Map(file.modules.map((m) => [m.id, m]));
  const unknown = off.filter((id) => !byId.has(id));
  if (unknown.length) return `This Albula has no module ${unknown.map((x) => `“${x}”`).join(", ")}.`;
  const always = off.filter((id) => byId.get(id)!.alwaysOn);
  if (always.length) return `${always.map((id) => byId.get(id)!.title).join(" and ")} ${always.length > 1 ? "are" : "is"} always on: every module may need ${always.length > 1 ? "them" : "it"}.`;
  const set = new Set(off);
  for (const id of off) {
    const left = needing(file, id).filter((n) => !set.has(n));
    if (left.length) return `${left.map((n) => byId.get(n)!.title).join(" and ")} ${left.length > 1 ? "need" : "needs"} ${byId.get(id)!.title}: switching off ${byId.get(id)!.title} switches ${left.length > 1 ? "them" : "it"} off too.`;
  }
  return undefined;
}

/** Where the modules switched off are kept (server.ts hands the core's part of the settings). */
export interface SwitchedOffStore { read(): Promise<string[]>; write(off: string[]): Promise<void> }


/** The core's addresses for the modules (claimed in the table of addresses by server.ts):
 *    GET  /api/modules    every module: runs now, why not, on at the next start; and whether a restart is pending
 *    POST /api/modules {"off": [id…]}   the modules switched off from the next start, the whole list (only from Albula's
 *                         own page with its key: the core's door), each module needing one of them in it too
 *  `running`: what whatRuns gave at this start. */
export function modulesAnswer(file: ModulesFile, running: { on: string[]; notRunning: NotRunning[] }, store: SwitchedOffStore, o: { restartable?: boolean } = {}): (req: Request, url: URL, rest: string[]) => Promise<Response> {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });
  const now = async () => {
    const off = await store.read();
    const next = new Set(whatRuns(file, off).on);
    const runs = new Set(running.on);
    const modules: ModuleNow[] = file.modules.map((m) => ({
      id: m.id, title: m.title, needs: m.needs, halves: m.halves,
      runs: runs.has(m.id), why: running.notRunning.find((x) => x.id === m.id)?.why, next: next.has(m.id), pageOffers: Object.keys(m.offers.page ?? {}),
      ...(m.alwaysOn ? { alwaysOn: true } : {}),
    }));
    // `restartable`: "Restart now" can work (the program that started this server starts it again), so the page offers it
    // only then (critic 2026-11-17, finding 10).
    return { modules, pending: modules.some((m) => m.runs !== m.next), restartable: !!o.restartable };
  };
  // A part of the settings that cannot be read or written, said in its words with nothing changed, not as a server error
  // (critic 2026-11-17, finding 1: the page showed "The server answered 500" and kept the box as clicked).
  const inWords = (e: unknown) => json({ ok: false, why: `${(e as Error)?.message ?? String(e)}` }, 409);
  return async (req, _url, rest) => {
    if (rest.filter((p) => p !== "").length) return json({ error: "Not here." }, 404);
    if (req.method === "GET") { try { return json(await now()); } catch (e) { return inWords(e); } }
    if (req.method === "POST") {
      let body: { off?: unknown };
      try { body = await req.json(); } catch { return json({ ok: false, why: "The request could not be read." }, 400); }
      if (!Array.isArray(body.off) || !body.off.every((x) => typeof x === "string")) return json({ ok: false, why: "The request names no modules to switch off." }, 400);
      const off = [...new Set(body.off as string[])];
      const problem = offProblem(file, off);
      if (problem) return json({ ok: false, why: problem }, 409);
      try {
        // Modules the settings name that this Albula does not have stay named (a newer build's choice is kept).
        const kept = (await store.read()).filter((id) => !file.modules.some((m) => m.id === id));
        await store.write([...kept, ...off]);
        return json({ ok: true, ...(await now()) });
      } catch (e) {
        return inWords(e);
      }
    }
    return json({ error: "Not here." }, 404);
  };
}
