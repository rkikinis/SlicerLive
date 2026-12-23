// "RESTART NOW", THE SERVER'S HALF (Albula version 2; Ron, 2026-11-10/11: a module switched on or off takes effect at the
// next start, with "Restart now"; 2026-11-17, "A": Albula opens again in the same browser tab). Runs in Deno. Nothing
// medical.
//
// A new key at every start (Ron, 2026-11-14) means a tab left open is not let into the next start. So the start that is
// asked to restart makes the next start's key itself, leaves it in the settings folder for that start (readable by this
// user only; core/server/door.ts startKey takes it once, within a minute), and gives the next start link to the page
// asking, which only a page let in with this start's key can (the core's door). Then it stops as at a quit, with the
// code that tells the program that started it (the build tool's --serve) to start it again. The page waits until the
// next start answers, and goes on to it in the same tab (core/modules.ts restartNow).

import { HANDED_KEY, handedKeyText, newPageKey, startLink } from "./door.ts";

/** The code a server ends with when it is to be started again. */
export const RESTART_CODE = 75;

/** The core's address for a restart (claimed in the table of addresses by server.ts):
 *    POST /api/restart    the next start link, then this start stops for the next (only from Albula's own page with its
 *                         key: the core's door). Refused in words when nothing would start Albula again.
 *  `restartable`: the program that started this server starts it again (build.ts --serve says so); `stop`: what a quit
 *  does (the background work, the scratch place), then the end of this process with RESTART_CODE (`end`: the tests'). */
export function restartAnswer(o: { port: number; folder: string; restartable: boolean; stop: () => Promise<void>; end?: (code: number) => void }): (req: Request, url: URL, rest: string[]) => Promise<Response> {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  let asked = false;
  return async (req, _url, rest) => {
    if (req.method !== "POST" || rest.some((p) => p !== "")) return json({ error: "Not here." }, 404);
    if (!o.restartable) return json({ ok: false, why: "This Albula was not started in a way that can start it again. Quit it and start it again." }, 409);
    if (asked) return json({ ok: false, why: "Albula is starting again already." }, 409);
    asked = true;
    const key = newPageKey();
    const file = `${o.folder}/${HANDED_KEY}`;
    try {
      await Deno.remove(file).catch(() => {});
      await Deno.writeTextFile(file, handedKeyText(o.port, key), { createNew: true, mode: 0o600 });
    } catch (e) {
      // Not left as "starting again already" (critic 2026-11-17, finding 2): nothing was begun, so it may be asked again.
      asked = false;
      return json({ ok: false, why: `Albula could not start again: ${(e as Error).message} Nothing was stopped.` }, 500);
    }
    const link = await startLink(o.port, key);
    // After the answer has gone: the quit's work, then the end, for the next start.
    setTimeout(() => { o.stop().catch(() => {}).finally(() => (o.end ?? Deno.exit)(RESTART_CODE)); }, 300);
    return json({ ok: true, link });
  };
}
