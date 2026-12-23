// HOW ALBULA LOOKS AND STARTS, KEPT IN THE SETTINGS FILE (Albula version 2; Ron, 2026-11-20, night: the pictures' size, "24 is
// good, use it for all icons", "yes, make it a setting", in the settings file and not the ledger; 2026-11-25: the module
// Albula starts in, "Welcome to start with an option to change by user"). The core's address for both; the values live
// in the core's part of the settings file (settings.ts, version 5), as the layout's does (layout.ts).
//    GET  /api/appearance                       {"iconSize": n, "startModule": "last" | {"id","title"}}, each only when chosen
//    POST /api/appearance {"iconSize": n}        kept for the next start (only from Albula's own page with its key: the core's door)
//    POST /api/appearance {"startModule": v}     the same; null: the first module (Welcome) again
//    POST /api/appearance {"background3d": n}    the 3D views' background for all views and new windows, the same (piece A9)
// GET also says "background3d" when one was chosen.

import { ICON_SIZES } from "../icon-sizes.ts";
import { BACKGROUND_NAMES, type StartModuleKept, startModuleChecked } from "./settings.ts";

/** Where the choices are kept (server.ts hands the core's part of the settings). */
export interface AppearanceStore {
  read(): Promise<number | undefined>;
  write(iconSize: number): Promise<void>;
  readStart(): Promise<StartModuleKept | undefined>;
  writeStart(start: StartModuleKept | undefined): Promise<void>;
  /** The 3D views' background for all views and new windows (CORE-DESIGN-PLAN.md, seventh draft, piece A9). */
  readBackground(): Promise<string | undefined>;
  writeBackground(name: string): Promise<void>;
}

export function appearanceAnswer(store: AppearanceStore): (req: Request, url: URL, rest: string[]) => Promise<Response> {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });
  const inWords = (e: unknown) => json({ ok: false, why: `${(e as Error)?.message ?? String(e)}` }, 409);
  return async (req, _url, rest) => {
    if (rest.filter((p) => p !== "").length) return json({ error: "Not here." }, 404);
    if (req.method === "GET") {
      try {
        const iconSize = await store.read(), startModule = await store.readStart(), background3d = await store.readBackground();
        return json({ ...(iconSize === undefined ? {} : { iconSize }), ...(startModule === undefined ? {} : { startModule }), ...(background3d === undefined ? {} : { background3d }) });
      } catch (e) { return inWords(e); }
    }
    if (req.method === "POST") {
      const body = await req.json().catch(() => null) as { iconSize?: unknown; startModule?: unknown; background3d?: unknown } | null;
      // The 3D views' background: its own request (piece A9).
      if (body && "background3d" in body) {
        if (!(BACKGROUND_NAMES as readonly unknown[]).includes(body.background3d)) return json({ ok: false, why: "That is not one of the backgrounds; nothing was changed." }, 400);
        try { await store.writeBackground(body.background3d as string); return json({ ok: true }); } catch (e) { return inWords(e); }
      }
      // The startup module: its own request (the page sends one thing at a time).
      if (body && "startModule" in body) {
        const start = body.startModule === null ? undefined : startModuleChecked(body.startModule);
        if (body.startModule !== null && !start) return json({ ok: false, why: "That is not a module to start in; nothing was changed." }, 400);
        try { await store.writeStart(start); return json({ ok: true }); } catch (e) { return inWords(e); }
      }
      if (!(ICON_SIZES as readonly unknown[]).includes(body?.iconSize)) return json({ ok: false, why: "That is not one of the sizes; nothing was changed." }, 400);
      try { await store.write(body!.iconSize as number); return json({ ok: true }); } catch (e) { return inWords(e); }
    }
    return json({ error: "Not here." }, 405);
  };
}
