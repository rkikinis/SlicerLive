// THE SEGMENTATIONS MODULE'S ADDRESS (Albula version 2, step 6 piece 4, third part): the color scheme kept in its part of
// the settings file, read at the page's start and written when Settings changes it.
//    GET  /api/segmentations/colors              {"scheme": n} or {} when none was chosen
//    POST /api/segmentations/colors {"scheme": n} kept for the next start (only from Albula's own page with its key: the
//                                                 core's door)

import type { Addresses } from "../../core/server/addresses.ts";

/** Where the scheme is kept (server.ts hands the module's part of the settings). */
export interface SchemeStore { read(): Promise<number | undefined>; write(scheme: number): Promise<void> }

/** The module claims its address. */
export function claimSegmentations(table: Addresses, store: SchemeStore): void {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });
  table.claim("the Segmentations module (colors)", "api/segmentations", async (req, _url, rest) => {
    if (rest.filter((p) => p !== "").join("/") !== "colors") return json({ error: "Not here." }, 404);
    if (req.method === "GET") {
      try { const scheme = await store.read(); return json(scheme === undefined ? {} : { scheme }); } catch (e) { return json({ ok: false, why: (e as Error).message }, 409); }
    }
    if (req.method === "POST") {
      const body = await req.json().catch(() => null) as { scheme?: unknown } | null;
      if (!Number.isInteger(body?.scheme) || (body!.scheme as number) < 1) return json({ ok: false, why: "That is not one of the color schemes; nothing was changed." }, 400);
      try { await store.write(body!.scheme as number); return json({ ok: true }); } catch (e) { return json({ ok: false, why: (e as Error).message }, 409); }
    }
    return json({ error: "Not here." }, 405);
  });
}
