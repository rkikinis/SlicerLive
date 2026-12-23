// THE CONNECTION TO HAVERSACK (Albula version 2, 2026-11-22; SCORES-PLAN.md, piece 2). Runs in Deno, never in the page.
//
// haversack (Michael Halle's segmentation server, github.com/mhalle/haversack) listens on this computer, 8790 unless the
// start says otherwise (ALBULA_HAVERSACK_PORT). Every job needs
// its password, which haversack makes at its start and leaves in a file only the person can read,
// `<its cache>/serve/<port>.token` (haversack cache_admin.py:47-54, 335-337).
//
// THE PASSWORD IS READ FROM THAT FILE BY THE SERVER, AND NEVER SENT TO THE PAGE (Ron, 2026-11-22, 12:54: "Read that one
// file"; version 1's proxy, its reasons: anything the page holds is one script away from someone else, and a password that
// can spend the graphics card's time is worth having). Albula's sandbox lets the server read those files alone
// (tools/server-limits.ts); the start says where they are (ALBULA_HAVERSACK_TOKENS). Read at every request, so a
// haversack started again, with a new password, is used without starting Albula again.
//
// WHAT IS PASSED ON: only what the AI segmentations panel asks (passedOn below). Anything else is refused.

/** haversack's API, its first edition: the first part of every address it answers (the same across its releases). */
export const HAVERSACK_API = "v1";

/** The haversack release Albula was tested with (Ron, 2026-11-22: "shouldn't haversack version by its own? I.e. 0.16?"):
 *  another is said, not refused. */
export const TESTED_RELEASE = "0.17.0";

/** Where haversack listens: ALBULA_HAVERSACK_PORT (for a second haversack under test, as version 1's HAVERSACK_PORT was),
 *  else 8790. */
export function haversackPort(): number {
  const p = Number(Deno.env.get("ALBULA_HAVERSACK_PORT") ?? "");
  return Number.isInteger(p) && p > 0 && p < 65536 ? p : 8790;
}

/** The commit GitHub's tag v0.17.0 names (the GitHub API, 2026-12-22; 0.16.0 until then): Albula's start installs haversack from the commit, so
 *  the code installed cannot change under Albula with a tag moved (critic 2026-11-22, qa/2026-11-22-haversack-start.md,
 *  finding 5). A new release tested: TESTED_RELEASE and this, together. */
export const HAVERSACK_COMMIT = "a21061e4eb5b12c7b8340fba3c0bd8a2803b9661";

/** The extras haversack is installed with: version 1's (desktop/haversack-proxy.ts at the branch v1, :116-126): `synthstrip`
 *  only on a Mac with Apple's command line developer tools (the extra builds `surfa` from its source; without a compiler the
 *  build fails and takes the whole server with it). Elsewhere `serve,remote`. */
export function haversackExtras(developerTools: boolean): string {
  return developerTools ? "serve,remote,synthstrip" : "serve,remote";
}

/** What Albula's start installs (into Albula's own folder, once: tools/haversack-start.ts). */
export function installSpec(extras: string): string {
  return `haversack[${extras}] @ git+https://github.com/mhalle/haversack@${HAVERSACK_COMMIT}`;
}

/** haversack's own arguments: on the port Albula asks, with --allow-transpose (without it haversack refuses
 *  dentalsegmentator and the totalvibe networks; version 1's). */
export function serveArgs(port: number): string[] {
  return ["serve", "--port", String(port), "--allow-transpose"];
}

/** haversack is started by this file, which offers more models than haversack's own catalogs (the DKFZ's coronary arteries;
 *  Ron, 2026-12-22: "yes b2") and limits the lymph node networks to their region (lymph_node_regions.py), then runs haversack's command line as it is. */
export const MODELS_FILE = "haversack-models.py";

/** The line that starts haversack in a terminal, said when Albula cannot start it (on Windows, for now): version 1's
 *  (desktop/haversack-proxy.ts at the branch v1, :137), its release from GitHub (it is not on PyPI: critic 2026-11-22,
 *  qa/2026-11-22-haversack-connection.md, finding 1), with Python 3.12, on the port Albula asks. */
export function startCommand(port: number, extras = "serve,remote"): string {
  return `uvx ${startArgs(port, extras).map((a) => (/[\s"@\[]/.test(a) ? `"${a}"` : a)).join(" ")}`;
}

/** The same line as uvx's arguments. */
export function startArgs(port: number, extras = "serve,remote"): string[] {
  return ["--python", "3.12", "--from", `haversack[${extras}] @ git+https://github.com/mhalle/haversack@v${TESTED_RELEASE}`, "haversack", ...serveArgs(port)];
}

/** What Albula's start is doing about haversack on a port, as the start leaves it for the server (tools/haversack-start.ts;
 *  piece 3d, one writer per file): its own verdict in `<ALBULA_HAVERSACK_STATE>/<port>/start-<ALBULA_HAVERSACK_START>.json`
 *  (the person's own haversack is used; not started, with why, in plain words; it uses, starts, or waits for another
 *  start's install of, the one Albula started),
 *  and for the one Albula started, `<port>/started.json` (installing it, once; starting it; it answered; it ended, with
 *  why). `pid`: the haversack Albula started. */
export interface HaversackState {
  state: "installing" | "starting" | "running" | "ended" | "not-started" | "theirs";
  at: string; port: number; why?: string; pid?: number;
}

/** The start's state for `port`, if it left one. */
export async function haversackState(port: number): Promise<HaversackState | undefined> {
  const folder = Deno.env.get("ALBULA_HAVERSACK_STATE"), start = Deno.env.get("ALBULA_HAVERSACK_START");
  if (!folder || !start || !/^\d+$/.test(start)) return undefined;
  const read = async (file: string) => {
    try {
      const s = JSON.parse(await Deno.readTextFile(`${folder}/${port}/${file}`)) as { state?: unknown; port?: unknown; at?: unknown; why?: unknown; pid?: unknown };
      return s && typeof s.state === "string" && s.port === port ? s : undefined;
    } catch {
      return undefined;
    }
  };
  const own = await read(`start-${start}.json`);
  if (!own) return undefined;
  const pick = (s: typeof own, state: string): HaversackState => ({ state: state as HaversackState["state"], at: String(s.at ?? ""), port, ...(typeof s.why === "string" ? { why: s.why } : {}), ...(typeof s.pid === "number" ? { pid: s.pid } : {}) });
  if (own.state === "uses" || own.state === "starts" || own.state === "waits") {
    const s = await read("started.json");
    return s && ["installing", "starting", "running", "ended"].includes(s.state as string) ? pick(s, s.state as string) : { state: "starting", at: String(own.at ?? ""), port };
  }
  return own.state === "theirs" || own.state === "not-started" ? { state: own.state, at: String(own.at ?? ""), port, ...(typeof own.why === "string" ? { why: own.why } : {}) } : undefined;
}

/** haversack's password for `port`, from its file, with why not when there is none (version 1's tokenFor: a file of another
 *  port is no password; an older bare-token file is read). */
export async function haversackPassword(port: number): Promise<{ token?: string; reason: "ok" | "missing" | "unreadable" | "wrong-port" }> {
  const folder = Deno.env.get("ALBULA_HAVERSACK_TOKENS");
  if (!folder) return { reason: "missing" };
  let raw: string;
  try { raw = await Deno.readTextFile(`${folder}/${port}.token`); } catch { return { reason: "missing" }; }
  try {
    const j = JSON.parse(raw) as { token?: unknown; port?: unknown };
    if (typeof j.port === "number" && j.port !== port) return { reason: "wrong-port" };
    return typeof j.token === "string" && j.token ? { token: j.token, reason: "ok" } : { reason: "unreadable" };
  } catch {
    const line = raw.trim();
    return /^[A-Za-z0-9._~-]{16,}$/.test(line) ? { token: line, reason: "ok" } : { reason: "unreadable" };
  }
}

/** Whether a request may be passed on: its method and its address after haversack's API part. Version 1's calls
 *  (logic/haversack.ts and render/demos/ai-seg-panel.ts at the branch v1), haversack's job list (version 1's rule for a
 *  busy server), and a job's own outputs the panel may show (its events, meta.json, preview.png, statistics.tsv). */
export function passedOn(method: string, rest: readonly string[]): boolean {
  const [a, b, c, d] = rest;
  const n = rest.length;
  const name = (s: string | undefined) => !!s && /^[A-Za-z0-9._:-]+$/.test(s);
  if (method === "GET" || method === "HEAD") {
    if (n === 1 && (a === "health" || a === "version" || a === "tasks" || a === "jobs")) return true;
    if (n === 2 && a === "tasks" && name(b)) return true;
    if (n === 2 && a === "jobs" && name(b)) return true;
    if (n === 3 && a === "jobs" && name(b) && (c === "events" || c === "result" || c === "meta.json" || c === "preview.png" || c === "statistics.tsv")) return true;
    return false;
  }
  // POST jobs is the run's alone (run.ts; the plan's critic, finding 13): only a model download passes.
  if (method === "POST") return n === 3 && a === "tasks" && name(b) && c === "prepare" && d === undefined;
  // DELETE: none; Stop is the core's (the run's critic, finding 13: a job Albula only joined could be someone else's).
  return false;
}
