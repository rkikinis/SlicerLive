// THE VIEWS' LAYOUT, KEPT IN THE SETTINGS FILE (Albula version 2, step 5 piece 4d; version 1 kept it there, `[Layout] id`,
// and in every scene; TRACKING-LIST.md, "Where the layout is remembered"). The core's address for it; the value lives in
// the core's part of the settings file (settings.ts, version 2).
//    GET  /api/layout              {"layout": n, "splits": {"<n>": f}}, each when there is one
//    POST /api/layout {"layout": n}   kept for the next start (only from Albula's own page with its key: the core's door)
//    POST /api/layout {"split": {"layout": n, "at": f}}   the boundary between the views dragged in layout n (f from 0.1 to
//                                  0.9), or given back to the layout's own ("at" left out); 2026-11-21, version 1's `split.<id>`

/** Where the layout is kept (server.ts hands the core's part of the settings). */
export interface LayoutStore {
  read(): Promise<number | undefined>;
  write(layout: number): Promise<void>;
  /** The dragged boundaries, per layout (none: every layout its own). */
  readSplits?(): Promise<Record<string, number> | undefined>;
  writeSplit?(layout: number, at: number | undefined): Promise<void>;
}

export function layoutAnswer(store: LayoutStore): (req: Request, url: URL, rest: string[]) => Promise<Response> {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });
  const inWords = (e: unknown) => json({ ok: false, why: `${(e as Error)?.message ?? String(e)}` }, 409);
  return async (req, _url, rest) => {
    if (rest.filter((p) => p !== "").length) return json({ error: "Not here." }, 404);
    if (req.method === "GET") {
      try {
        const layout = await store.read(), splits = await store.readSplits?.();
        return json({ ...(layout === undefined ? {} : { layout }), ...(splits && Object.keys(splits).length ? { splits } : {}) });
      } catch (e) { return inWords(e); }
    }
    if (req.method === "POST") {
      const body = await req.json().catch(() => null) as { layout?: unknown; split?: { layout?: unknown; at?: unknown } } | null;
      if (body && typeof body.split === "object" && body.split) {
        const { layout, at } = body.split;
        if (!Number.isInteger(layout) || (layout as number) < 0) return json({ ok: false, why: "That is not one of the layouts; nothing was changed." }, 400);
        if (at !== undefined && !(typeof at === "number" && at >= 0.1 && at <= 0.9)) return json({ ok: false, why: "That is not a place between the views; nothing was changed." }, 400);
        if (!store.writeSplit) return json({ error: "Not here." }, 404);
        try { await store.writeSplit(layout as number, at as number | undefined); return json({ ok: true }); } catch (e) { return inWords(e); }
      }
      if (!Number.isInteger(body?.layout) || (body!.layout as number) < 0) return json({ ok: false, why: "That is not one of the layouts; nothing was changed." }, 400);
      try { await store.write(body!.layout as number); return json({ ok: true }); } catch (e) { return inWords(e); }
    }
    return json({ error: "Not here." }, 405);
  };
}
