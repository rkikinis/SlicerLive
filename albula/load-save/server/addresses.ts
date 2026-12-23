// LOAD / SAVE'S ADDRESSES, the module's server half (Albula version 2; Ron, 2026-11-14: each module registers its addresses
// with the core; SERVER-CORE.md item 3): Files… (choose, upload, look, take in, take a database in whole) and Save ›
// As a file… and Save as…. The core (core/server/door.ts, addresses.ts) lets a request that changes something through
// only from Albula's own page with its key, before any answer here runs.
//
//   POST /api/files/choose {"prompt"}          the Mac's open panel: files or folders, as tokens (Load / Save's Choose…)
//   POST /api/files/upload?name=<file>          a file the page holds (dropped on the views), as a token
//   POST /api/files/look {"tokens"}            what the tokens name, nothing done: counts, database folders with their
//                                               size and the free space, packages (so the page asks only what applies)
//   POST /api/files/take-in {"tokens", "addTo"?}  the files the tokens name, taken in (take-in.ts)
//   POST /api/files/take-database {"token", "move"}  a database folder taken in whole, moved or copied as answered
//   POST /api/files/save-as {database, series, frame, name, format}   Save as…: a volume of a series' working copy written
//                                               at the top of Downloads, slab by slab
//   POST /api/files/save-segmentation-as   Save as… for segmentations (step 6 piece 5d; segmentation-file.ts): a JSON head's
//                                               length (4 bytes), the head (format, name, closed, each part's grid and
//                                               structures), the label maps; the file written at the top of Downloads;
//                                               with ?to=page, sent back instead (piece 5e: the window writes it where
//                                               the person chose in the system's Save panel)
//   POST /api/files/downloads-folder         the Downloads folder Albula uses, where the system's Save panel starts
//   POST /api/files/save?name=<file>           a file the page made (Save › As a file…), written at the top of Downloads
//                                               (save-file.ts): {name, bytes, inICloud}
//
// What it needs of the database module (the list, a scan's working copy, holding a database in use) it asks through the
// core's catalog of services (asks.ts; SERVER-CORE.md item 5).

import { json, plain } from "../../core/server/answers.ts";
import type { Addresses } from "../../core/server/addresses.ts";
import type { Asker } from "../../catalog.ts";
import type { LoadSaveAsks } from "./declaration.ts";
import { type Ask, askWith } from "./asks.ts";
import { saveFile } from "./save-file.ts";
import { plainFileStem } from "../shared/file-name.ts";
import { type FileFormat, saveCtSlicesAs, saveEnhancedAs, saveOriginalsAs, saveVolumeAs } from "./save-as.ts";
import { chooseOnMac, chosenPath, look, takeDatabase, takeIn, upload } from "./take-in.ts";
import { makeSegmentationFile, saveSegmentationFile } from "./segmentation-file.ts";

/** What Load / Save's answers are given of where things are: Downloads (where it may write, or nothing) and the Trash (a
 *  stand-in in the tests). Where the databases are it asks the database module (asks.ts). */
export interface LoadSavePlaces { trash?: (path: string) => Promise<void>; downloads?: string }

/** Load / Save claims its addresses, and is given its asker (only what its declaration lists). */
export function claimLoadSave(table: Addresses, asker: Asker<LoadSaveAsks>, places: LoadSavePlaces): void {
  const ask = askWith(asker);
  table.claim("Load / Save (Files…, Save as…)", "api/files", (req, url, rest) => files(req, url, rest, places, ask));
}

/** Files… : each request only from this app's own page (it shows a window, reads what was chosen, writes into a
 *  database or the scratch place). */
async function files(req: Request, url: URL, parts: string[], places: LoadSavePlaces, ask: Ask): Promise<Response> {
  if (req.method !== "POST" || parts.length !== 1) return json({ error: "Not here." }, 404);
  try {
    if (parts[0] === "downloads-folder") {
      // WHERE THE SYSTEM'S SAVE PANEL STARTS (piece 5e): the Downloads folder Albula uses (iCloud Drive's when this
      // computer has it, or the one named in its settings; Ron, 2026-09-20: "Please use the icloud downloads").
      return json({ folder: places.downloads ?? null });
    }
    if (parts[0] === "choose") {
      const b = await req.json().catch(() => ({})) as { prompt?: unknown };
      const r = await chooseOnMac(String(b.prompt ?? ""));
      return json(r ? { chosen: r } : { cancelled: true });
    }
    if (parts[0] === "save") {
      if (!places.downloads) return json({ error: "Albula may not write in your Downloads folder, so the file was not saved. Albula writes only in your Downloads folder (iCloud Drive's when your Mac has it); the place named for it in Albula's settings was not allowed." }, 409);
      try {
        const r = await saveFile(places.downloads, url.searchParams.get("name") ?? "", req.body);
        return json({ name: r.name, bytes: r.bytes, inICloud: r.inICloud });
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
    }
    if (parts[0] === "save-as") {
      // SAVE AS…, to a file (2026-11-15): a volume of an open scan's working copy, written here from the copy, slab by slab.
      if (!places.downloads) return json({ error: "Albula may not write in your Downloads folder, so the file was not saved. Albula writes only in your Downloads folder (iCloud Drive's when your Mac has it); the place named for it in Albula's settings was not allowed." }, 409);
      const b = await req.json().catch(() => ({})) as { database?: unknown; series?: unknown; frame?: unknown; name?: unknown; format?: unknown };
      const db = typeof b.database === "string" ? await ask("find a database's folder by its name", 1)(b.database) : undefined;
      // Words for the resident, with what to do (critic 2026-11-15 save as, finding 7).
      // A scan only looked at lives in the scratch place, in no database: its words say so (critic 2026-11-15 night, finding 7).
      const lookedAt = b.database === ask("say the scratch place's name", 1)();
      if (!db) return json({ error: lookedAt ? "Albula's stored copy of this scan is gone (Albula was started again since it was opened), so it was not saved. Open the file again, then save it." : "The database this scan came from is not available now (renamed, removed or switched off since it was opened), so it was not saved. Open the scan again and save it." }, 404);
      if (typeof b.series !== "string" || !plain([b.series])) return json({ error: "That is not a series of this database." }, 400);
      const frame = b.frame === undefined ? 0 : typeof b.frame === "number" ? b.frame : NaN; // a number or nothing (critic 2026-11-15 save as, finding 10)
      if (!Number.isInteger(frame) || frame < 0) return json({ error: "That is not a volume of the series." }, 400);
      const folder = await ask("find a series' working copy", 1)(db, b.series);
      if (!folder) return json({ error: lookedAt ? "Albula's stored copy of this scan is not there, so it was not saved. Open the file again, then save it." : "Albula's stored copy of this scan is not there, so it was not saved. If the scan is still in its database, Check this database, under Manage databases, makes the copy again from the original files if they are still there." }, 404);
      try {
        // In use while it is written (the database is not renamed under the save).
        const x = b as { facts?: Record<string, unknown>; subject?: Record<string, unknown> };
        const r = await holding(ask, db, "a scan of it is being saved", () => b.format === "dicom-received"
          ? saveOriginalsAs(places.downloads!, ask("list a series' files", 1)(db, b.series as string), String(b.name ?? "Scan"))
          : b.format === "dicom-ct-slices"
          ? saveCtSlicesAs(places.downloads!, folder, frame, String(b.name ?? "Volume"), x.facts ?? {}, x.subject ?? {}, { lookedAt })
          : b.format === "dicom-enhanced"
          ? saveEnhancedAs(places.downloads!, folder, frame, String(b.name ?? "Volume"), x.facts ?? {}, x.subject ?? {}, { lookedAt })
          : saveVolumeAs(places.downloads!, folder, frame, String(b.name ?? "Volume"), String(b.format) as FileFormat, { lookedAt }, ask("write a scan's working copy as an NRRD file", 1)));
        return json({ name: r.name, bytes: r.bytes, inICloud: r.inICloud, files: "files" in r ? r.files : 1 });
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
    }
    if (parts[0] === "save-segmentation-as" && req.method === "POST" && url.searchParams.get("to") === "page") {
      // THE FILE SENT BACK, NOT WRITTEN (step 6 piece 5e): the page hands it to the window, which writes it where the person
      // chose in the system's Save panel. Its name and what is in it in the answer's headers.
      const r = await makeSegmentationFile(new Uint8Array(await req.arrayBuffer()), {
        segNrrd: ask("write a segmentation as a .seg.nrrd file", 1), surfaces: ask("write segmentations' surfaces as STL or OBJ", 1) }, req.signal);
      if ("error" in r) return json(r, 400);
      let i = 0;
      return new Response(new ReadableStream<Uint8Array>({ pull(c) { if (i < r.chunks.length) c.enqueue(r.chunks[i++]); else c.close(); } }), {
        headers: { "content-type": "application/octet-stream", "content-length": String(r.bytes), "x-albula-file": encodeURIComponent(r.file), "x-albula-note": encodeURIComponent(r.note) },
      });
    }
    if (parts[0] === "save-segmentation-as" && req.method === "POST") {
      if (!places.downloads) return json({ error: "Albula may not write in your Downloads folder, so the file was not saved. Albula writes only in your Downloads folder (iCloud Drive's when this computer has it)." }, 409);
      const r = await saveSegmentationFile(places.downloads, new Uint8Array(await req.arrayBuffer()), {
        segNrrd: ask("write a segmentation as a .seg.nrrd file", 1), surfaces: ask("write segmentations' surfaces as STL or OBJ", 1) }, req.signal);
      return json(r, "error" in r ? 400 : 200);
    }
    if (parts[0] === "package") {
      // A SAVED SCENE AS ONE FILE, TO SHARE (step 5 piece 8b; STEP-5-PIECE-8BC.md): the database module writes it in the core's
      // temporary place; it is copied here to the top of Downloads (the only writer the Mac's sandbox lets write there),
      // named after the scene, and the temporary file removed.
      if (!places.downloads) return json({ error: "Albula may not write in your Downloads folder, so the scene's file was not made. Albula writes only in your Downloads folder (iCloud Drive's when your Mac has it)." }, 409);
      const b = await req.json().catch(() => ({})) as { database?: unknown; scene?: unknown; producer?: unknown; name?: unknown };
      const db = typeof b.database === "string" ? await ask("find a database's folder by its name", 1)(b.database) : undefined;
      if (!db) return json({ error: "The database of this scene is not available now (renamed, removed or switched off), so its file was not made." }, 404);
      if (typeof b.scene !== "string" || !plain([b.scene])) return json({ error: "That is not a scene of this database." }, 400);
      try {
        const t0 = performance.now();
        const r = await holding(ask, db, "a scene of it is being packaged", async () => {
          const made = await ask("write a scene as one file", 1)(db, b.scene as string, typeof b.producer === "string" ? b.producer : "Albula");
          if (!made.ok) return made;
          let f: Deno.FsFile | undefined;
          try {
            f = await Deno.open(made.path);
            const saved = await saveFile(places.downloads!, `${plainFileStem(made.name || "Scene")}.dcm`, f.readable);
            // The time is the whole of it, the copy into Downloads included (critic, finding 10).
            return { ok: true as const, name: saved.name, bytes: saved.bytes, inICloud: saved.inICloud, ms: Math.round(performance.now() - t0), leftOut: made.leftOut };
          } finally {
            try { f?.close(); } catch { /* closed with its stream */ }
            await ask("remove a scene's file", 1)(made.path);
          }
        });
        return r.ok ? json(r) : json({ error: r.why }, 409);
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
    }
    if (parts[0] === "open-scene") {
      // A SCENE'S FILE OPENED (step 5 piece 8c; STEP-5-PIECE-8BC.md, decision 4): the database module decides how, into the
      // current database or to look at, and writes what it needs.
      const b = await req.json().catch(() => ({})) as { token?: unknown; database?: unknown; producer?: unknown };
      const path = typeof b.token === "string" ? chosenPath(b.token) : undefined;
      if (!path) return json({ ok: false, why: "That file was not one chosen in this session." }, 400);
      const current = typeof b.database === "string" ? await ask("find a database's folder by its name", 1)(b.database) : undefined;
      const scratch = await ask("the scratch place", 1)();
      const run = () => ask("open a scene's file", 2)(path, current, scratch, typeof b.producer === "string" ? b.producer : "Albula");
      const r = current ? await holding(ask, current, "a scene's file is being opened into it", run) : await run();
      return json({ ...r, ...(r.ok && r.kind === "look" ? { database: ask("say the scratch place's name", 1)() } : {}) }, r.ok ? 200 : 409);
    }
    if (parts[0] === "upload") {
      if (!req.body) return json({ error: "The file was empty." }, 400);
      return json(await upload(ask, url.searchParams.get("name") ?? "file", req.body));
    }
    if (parts[0] === "look") {
      const b = await req.json().catch(() => ({})) as { tokens?: unknown };
      const tokens = Array.isArray(b.tokens) ? b.tokens.filter((t): t is string => typeof t === "string") : [];
      const w = await ask("say where the databases are", 1)();
      return json(await look(ask, tokens, w.folder, [w.folder, ...w.databases]));
    }
    if (parts[0] === "take-database") {
      const b = await req.json().catch(() => ({})) as { token?: unknown; move?: unknown };
      if (typeof b.token !== "string") return json({ error: "No folder was named." }, 400);
      try {
        return json({ ok: true, ...(await takeDatabase(ask, b.token, b.move === true, places.trash)) });
      } catch (e) {
        return json({ ok: false, why: (e as Error).message }, 409);
      }
    }
    // A SEGMENTATION FILE READ ONTO A SCAN'S GRID (Ron, 2026-12-12, "high priority"; version 1 opened them): the I/O
    // module's reader, on the grid the page gives (the open scan it tries); refused in words when the file does not lie
    // on that scan's voxels (never resampled), so the page can try the next scan. The answer: a head, then the layers.
    if (parts[0] === "segmentation-file") {
      const b = await req.json().catch(() => ({})) as { token?: unknown; dims?: unknown; ijkToRAS?: unknown };
      const path = typeof b.token === "string" ? chosenPath(b.token) : undefined;
      if (!path) return json({ ok: false, why: "That file was not one chosen in this session." }, 404);
      const ok = Array.isArray(b.dims) && b.dims.length === 3 && b.dims.every((x) => Number.isInteger(x) && (x as number) > 0) &&
        Array.isArray(b.ijkToRAS) && b.ijkToRAS.length === 16 && b.ijkToRAS.every((x) => typeof x === "number" && Number.isFinite(x));
      if (!ok) return json({ ok: false, why: "Albula could not say where the scan lies." }, 400);
      const read = await ask("read a segmentation file onto a scan's grid", 1)(path, { dims: b.dims as [number, number, number], ijkToRAS: b.ijkToRAS as number[] });
      if (!read.ok) return json(read);
      const { layers, ...rest } = read;
      const h = new TextEncoder().encode(JSON.stringify({ ...rest, ok: true, count: layers.length }));
      const len = new Uint8Array(4);
      new DataView(len.buffer).setUint32(0, h.byteLength, true);
      const parts2: Uint8Array[] = [len, h, ...layers];
      return new Response(new ReadableStream<Uint8Array>({ pull(c) { const next = parts2.shift(); if (next) c.enqueue(next); else c.close(); } }), { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
    }
    if (parts[0] === "take-in") {
      const b = await req.json().catch(() => ({})) as { tokens?: unknown; addTo?: unknown };
      const tokens = Array.isArray(b.tokens) ? b.tokens.filter((t): t is string => typeof t === "string") : [];
      if (!tokens.length) return json({ error: "Nothing was chosen." }, 400);
      let addTo: { name: string; folder: string } | undefined;
      if (typeof b.addTo === "string" && b.addTo) {
        const d = (await ask("list the databases", 2)({ counts: false })).find((x) => x.name === b.addTo);
        if (!d) return json({ error: "There is no database by that name." }, 404);
        if (!d.inUse) return json({ error: `${d.name} is switched off.` }, 409);
        const folder = d.folder;
        addTo = { name: b.addTo, folder };
      }
      const w = await ask("say where the databases are", 1)();
      const exclude = [w.folder, ...w.databases];
      if (!addTo) return json(await takeIn(ask, tokens, addTo, exclude));
      // In use from the start, while the chosen folders are walked too (critic 2026-11-16, finding 4: the database could
      // be renamed or moved to the Trash during a long walk of a disc, and the import then failed in the system's words).
      try {
        return json(await holding(ask, addTo.folder, "scans are being added to it", () => takeIn(ask, tokens, addTo, exclude)));
      } catch (e) {
        return json({ error: (e as Error).message }, 409);
      }
    }
    return json({ error: "Not here." }, 404);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

/** Load / Save's own work, with the database held in use while it runs (asked of the database module: a begin and an
 *  end, so this work runs between them and not inside the database's answer: one level deep, SERVER-CORE.md item 5). */
async function holding<T>(ask: Ask, database: string, what: string, work: () => Promise<T>): Promise<T> {
  const end = ask("hold a database in use", 1)(database, what);
  try {
    return await work();
  } finally {
    end();
  }
}
