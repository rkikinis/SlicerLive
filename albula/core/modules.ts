// THE MODULES THAT RUN, AS THE PAGE ASKS FOR THEM (Albula version 2; Ron, 2026-11-10/11: a module is switched off or on
// in Settings, taking effect at the next start; 2026-11-17, "A": switching off a module others need switches them off
// too, after showing which). The page's half of core/server/modules.ts: the page starts only the halves of the modules
// that run, and Settings › Modules reads and changes the list here. One of the few files of ours that send requests
// (albula/names.test.ts); a change carries the page's key (core/page-key.ts).

import { keyed } from "./page-key.ts";

/** A module as the server says it: its facts, whether it runs now (and why not), and whether it will at the next start. */
export interface ModuleNow {
  /** Its folder's name ("load-save"). */
  id: string;
  /** Its name for people ("Load / Save"). */
  title: string;
  /** The modules it needs. */
  needs: string[];
  halves: ("server" | "page")[];
  runs: boolean;
  /** Why it does not run, in words. */
  why?: string;
  /** On at the next start. */
  next: boolean;
  /** Always on: shown without a switch (Ron, 2026-11-22, 19:32, "Always on, no switch"). */
  alwaysOn?: boolean;
  /** The services its page half offers, by name (for the page's catalog, when it does not run). */
  pageOffers: string[];
}

/** Every module, and whether a change waits for the next start. */
export interface ModulesNow { modules: ModuleNow[]; pending: boolean;
  /** "Restart now" can work: the program that started Albula starts it again. */
  restartable: boolean }

const address = () => new URL("api/modules", location.href);

/** The modules of this Albula, as the server says them now. */
export async function modulesNow(): Promise<ModulesNow> {
  // The browser's own words when the server does not answer ("Failed to fetch", "Load failed") said as what happened
  // (critic 2026-11-17, finding 10).
  const r = await fetch(address()).catch(() => undefined);
  if (!r) throw new Error("Albula's server does not answer: it may have been quit.");
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body?.why ?? `Albula could not say which modules run (the server answered ${r.status}).`);
  return body as ModulesNow;
}

/** Switches off, from the next start, exactly the modules `off` names (every module needing one of them among them). */
export async function switchOff(off: string[]): Promise<({ ok: true } & ModulesNow) | { ok: false; why: string }> {
  const r = await fetch(address(), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ off }) })).catch(() => undefined);
  if (!r) return { ok: false, why: "Albula's server does not answer: it may have been quit. Nothing was changed." };
  const body = await r.json().catch(() => ({ ok: false, why: `The server answered ${r.status}. Nothing was changed.` }));
  return body;
}

/** What runs in the background now, in its own words (the core's list of jobs), for what a restart would stop; none when
 *  the list cannot be read. */
export async function runningJobs(): Promise<string[]> {
  try {
    const r = await fetch(new URL("api/jobs", location.href), { cache: "no-store" });
    const body = await r.json() as { jobs: { what: string; state: string }[] };
    return body.jobs.filter((j) => j.state === "running").map((j) => j.what);
  } catch {
    return [];
  }
}

/** "RESTART NOW" (Ron, 2026-11-17, "A": Albula opens again in the same tab; the server's half is
 *  core/server/restart.ts): the server gives this page the next start's link and stops; the page waits until that start
 *  answers (at most `waitMs`), then goes on to it here. Gives back only when it did not: why, in words. `onWaiting`: told
 *  once the server has stopped and the next start is awaited. */
export async function restartNow(o: { onWaiting?: () => void; waitMs?: number } = {}): Promise<string> {
  let link: string;
  try {
    const r = await fetch(new URL("api/restart", location.href), keyed({ method: "POST" }));
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.ok || typeof body.link !== "string") return body.why ?? `Albula did not start again (the server answered ${r.status}).`;
    link = body.link;
  } catch (e) {
    return `Albula did not start again: ${(e as Error).message}`;
  }
  o.onWaiting?.();
  const until = Date.now() + (o.waitMs ?? 60_000);
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 500));
    try {
      // The next start answers its own link (the start before answers it "not let in", 403).
      const r = await fetch(link, { cache: "no-store" });
      if (r.ok) { location.replace(link); return ""; }
    } catch { /* not listening yet */ }
  }
  return "Albula did not start again within a minute. Start it again from where it was started; this window can then be closed.";
}
