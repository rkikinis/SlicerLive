// THE DATABASE MODULE'S ADDRESSES, its server half (Albula version 2; Ron, 2026-11-14: each module registers its
// addresses with the core; SERVER-CORE.md item 3): the databases and what is in them, the working copies' files, Manage
// databases (manage-api.ts) and Transfer between databases (transfer-api.ts). The core (core/server/door.ts,
// core/server/addresses.ts) lets a request that changes something through only from Albula's own page with its key,
// before any answer here runs. A trailing "/" ("api/databases/") names the same thing as without it.
//
//   /copies/<database>/<series>.zarr/…      a file of a series' working copy, read only; served only if its real path
//                                           (every link followed) is inside the real `<database>/SlicerAlbula-Zarr/`
//   /label-copies/<database>/<series>.zarr/…  a file of a segmentation's working copy (2026-11-24, label-copy.ts), read
//                                           only; served only if its real path is inside `<database>/SlicerAlbula-Labels/`
//   POST /api/databases/<database>/segmentation-copy/<series> {dims, ijkToRAS}   is there a valid working copy for this
//                                           grid? its address under label-copies/, or why not (the page then asks for
//                                           segmentation/<series>, with ?copy=again when it found the copy damaged)
//   /api/databases                          the databases, the current one marked (JSON)
//   /api/databases/<database>/patients      its patients
//   /api/databases/<database>/studies       its studies (?patient=<id> for one patient's)
//   /api/databases/<database>/series        a study's series (?study=<uid>)
//   POST /api/databases/<database>/open/<series>   what the core reads: the copy's address, and a notice if one was made
//   GET  /api/databases/<database>/documents/<series>   the pictures the scanner stored with a reconstruction (its ECG; step 7
//                                           piece 3): {"ok": true, "documents": [{series, name, pictures: [{width, height,
//                                           instanceNumber, rgba (base64)}]}], "skipped": [...]}; none for most series
//   GET  /api/databases/<database>/drawn-on/<segmentation>?scan=<series>   which volume of a series of several a DICOM
//                                           segmentation was drawn on (step 7 piece 4): {"ok": true, "volume": n}, no volume
//                                           when its file names none of the series' images
//   POST /api/databases/<database>/segmentation/<series> {"dims", "ijkToRAS"}   a segmentation file read onto the grid of
//                                           the scan it lies on (step 6 piece 1; segmentation.ts): a JSON head's length, the
//                                           head, then the label maps; or why not (JSON)
//   POST /api/databases/<database>/save-segmentation/<series>   a segmentation saved into the database, under the scan it was
//                                           made on (step 6 piece 4b-2; save-segmentation.ts): a JSON head's length (4 bytes,
//                                           little-endian), the head (the volume, the grid's size, the structures, the name,
//                                           what made it), then the label map; what was saved, or why not
//   POST /api/databases/<database>/put-file-scan {"id", "name", "subject"}   a volume file's scan, looked at from the
//                                           scratch place, put into the database as a DICOM series under a patient and study
//                                           of its own (step 6 piece 4d; file-scan.ts): the new series, or why not
//   /api/databases/<database>/explain/<series>   what a series is, in plain words (its row's tooltip)
//   /api/databases/<database>/browse        everything the database window shows (series, made from, cohorts, scenes)
//   /api/databases/<database>/scene/<uid>   a saved scene's document, its name and save count (step 5: Load / Save opens it)
//   /api/databases/<database>/scene-series/<series>   a series as a new scene names it: each volume's grid and instances
//                                           (step 5 piece 4d; database.ts seriesForScene)
//   POST /api/databases/<database>/scene {"uid"?, "fromV"?, "name", "study", "document", "producer", "picture"?}   a scene
//                                           saved: a new one, or its next version, the one before kept, with the picture
//                                           taken at the save (a JPEG in base64; step 5 piece 4c) (scenes.ts)
//   POST /api/databases/<database>/scene/<uid>/name {"name"}   a saved scene renamed, in place (scenes.ts)
//   POST /api/databases/<database>/scene/<uid>/description {"description"}   its description changed, in place (scenes.ts)
//   /api/databases/<database>/scene/<uid>/versions   its versions, newest first (step 5 piece 6a)
//   /api/databases/<database>/scene/<uid>/version/<v>   one version's document
//   /api/databases/<database>/scene/<uid>/picture/<v>   one version's picture (JPEG)
//   POST /api/databases/<database>/scene/<uid>/version/<v>/delete   one version deleted by hand (scenes.ts)
//   POST /api/databases/<database>/scene/<uid>/delete   the scene deleted, its versions too, its DICOM object to the Trash
//   POST /api/databases/<database>/scene/<uid>/work {"document","capturedAt"}   a continuous state kept (step 5 piece 7)
//   /api/databases/<database>/scene/<uid>/draft   the unsaved work after the newest version, or null
//   POST /api/databases/<database>/scene/<uid>/draft/discard   the unsaved work discarded
//   POST /api/databases/<database>/cohort {"name", "add": [{level, uid}], "remove": […]} or {"name", "delete": true}
//   POST /api/databases/<database>/collection {"series": [uid…], "value": …}   a person's word for the collection
//   POST /api/databases/<database>/delete {"series": [uid…]}   deleted, the files to the Trash (the module's rules)
//   POST /api/databases/current {"name": …}        makes that database the current one; kept in the settings
//   /api/manage/…                           Manage databases (manage-api.ts lists them)
//   /api/transfer/…                         Transfer between databases (transfer-api.ts lists them)

import { json, plain, serveFile, within } from "../../core/server/answers.ts";
import type { Addresses } from "../../core/server/addresses.ts";
import { browse, documentSeries, explain, seriesFiles, listDatabases, openSeries, patients, sceneDocument, seriesForScene, seriesOf, seriesPlace, studies } from "./database.ts";
import { keepSceneCopy } from "./scene-copy.ts";
import { allSceneVersions, deleteScene, deleteSceneVersion, discardDraft, keepWork, describeScene, renameScene, saveScene, sceneDraft, scenePicture, sceneVersionDocument } from "./scenes.ts";
import { whileUsing } from "./busy.ts";
import { COPY_FOLDER } from "./copies.ts";
import { change, type DatabaseState } from "./state.ts";
import { folderByName } from "./offers.ts";
import { cohorts, deleteCohort, deleteSeries, setAttribute, setCohortMembers } from "./write.ts";
import { manageApi } from "./manage-api.ts";
import { transferApi } from "./transfer-api.ts";
import { STORED_TIME } from "../../core/local-time.ts";
import { isGrid, labelCopyFor, readSegmentation, segmentationStream, placedByCopy } from "./segmentation.ts";
import { LABELS_FOLDER } from "./label-copy.ts";
import { useLabelCopyAsks, useLabelCopyMaker } from "./label-copies.ts";
import type { Ask } from "./asks.ts";
import { saveUnderScan, type SegmentationToSave } from "./save-segmentation.ts";
import { checkSubject, putFileScanAsJob } from "./file-scan.ts";
import { realFolder } from "./record.ts";
import { scratchIfMade } from "./scratch.ts";
import { volumeNamed } from "./drawn-on.ts";

/** The database module claims its addresses. `places`: the module's one state (state.ts), shared with its services and
 *  its background work. `ask`: what it asks the I/O module for (asks.ts; the one module any module may ask).
 *  `labelCopyMaker`: the program that makes segmentations' working copies (label-copies.ts, "in a program of its own"),
 *  from what puts the server together; without it they are made in this process (tests). */
export function claimDatabase(table: Addresses, places: DatabaseState, ask: Ask, opts: { labelCopyMaker?: URL } = {}): void {
  useLabelCopyMaker(opts.labelCopyMaker);
  // What the making of segmentations' working copies asks of the I/O module (label-copies.ts): a reading, the reader's name,
  // the series a file names.
  useLabelCopyAsks({ read: (file, g) => ask("read a DICOM segmentation onto a scan's grid", 2)(file, g), reader: () => ask("name the reader of DICOM segmentations", 1)(),
    drawnOn: (file) => ask("say what a DICOM segmentation was drawn on", 2)(file) });
  const resolve = (name: string) => folderByName(name, places);
  const trimmed = (rest: string[]) => rest.filter((p, i, a) => p !== "" || i < a.length - 1);
  table.claim("the database module", "api/databases", (req, url, rest) => api(req, url, ["databases", ...rest.slice(0, rest.at(-1) === "" ? -1 : undefined)], places, resolve, ask));
  table.claim("the database module (Manage databases)", "api/manage", (req, url, rest) => manageApi(req, url, trimmed(rest), places));
  table.claim("the database module (Transfer between databases)", "api/transfer", (req, url, rest) => transferApi(req, url, trimmed(rest), places));
  table.claim("the database module (working copies)", "copies", async (req, _url, rest) => {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Only reading is served.", { status: 405 });
    if (rest.length < 3 || !plain(rest) || !rest[1].endsWith(".zarr")) return new Response("Not here.", { status: 404 });
    const db = await resolve(rest[0]);
    if (!db) return new Response("Not here.", { status: 404 });
    const zarr = `${db}/${COPY_FOLDER}`, file = `${zarr}/${rest.slice(1).join("/")}`;
    if (!await within(zarr, db) || !await within(file, zarr)) return new Response("Not here.", { status: 404 });
    return await serveFile(req, file);
  });
  // SEGMENTATIONS' WORKING COPIES (LABELS-COPY-PLAN.md step 2), read by the page as the scans' are: reading only, a
  // database on the list, a `.zarr` folder of its label copies, nothing outside it.
  table.claim("the database module (segmentations' working copies)", "label-copies", async (req, _url, rest) => {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Only reading is served.", { status: 405 });
    if (rest.length < 3 || !plain(rest) || !rest[1].endsWith(".zarr")) return new Response("Not here.", { status: 404 });
    const db = await resolve(rest[0]);
    if (!db) return new Response("Not here.", { status: 404 });
    const labels = `${db}/${LABELS_FOLDER}`, file = `${labels}/${rest.slice(1).join("/")}`;
    if (!await within(labels, db) || !await within(file, labels)) return new Response("Not here.", { status: 404 });
    return await serveFile(req, file);
  });
}

/** The database module's answers. Reading is GET; opening a series (which may make its working copy) is POST. */
async function api(req: Request, url: URL, parts: string[], places: DatabaseState, resolve: (name: string) => Promise<string | undefined>, ask: Ask): Promise<Response> {
  if (parts[0] !== "databases" || !parts.every((p) => p !== "" && !p.startsWith(".") && !/[\/\\\0]/.test(p))) return json({ error: "Not here." }, 404);
  try {
    if (parts.length === 1 && req.method === "GET") return json(await listDatabases(places));
    if (parts.length === 2 && parts[1] === "current" && req.method === "POST") {
      const name = (await req.json().catch(() => ({})) as { name?: unknown }).name;
      const all = await listDatabases(places, { counts: false });
      const d = typeof name === "string" ? all.find((x) => x.name === name) : undefined;
      if (!d) return json({ error: "There is no database by that name." }, 404);
      if (!d.inUse) return json({ error: `${d.name} is switched off; switch it on under Manage databases first.` }, 409);
      await change(places, () => ({ current: d.name }));
      return json({ ok: true, current: d.name });
    }
    const folder = parts.length >= 3 ? await resolve(parts[1]) : undefined;
    if (!folder) return json({ error: "There is no database by that name." }, 404);
    if (parts.length === 3 && req.method === "GET") {
      if (parts[2] === "patients") return json(patients(folder));
      if (parts[2] === "studies") {
        const p = url.searchParams.get("patient");
        return json(studies(folder, p === null ? undefined : Number(p)));
      }
      if (parts[2] === "series") return json(seriesOf(folder, url.searchParams.get("study") ?? ""));
      if (parts[2] === "browse") return json(browse(folder));
    }
    // A SERIES AS A NEW SCENE NAMES IT (step 5 piece 4d; database.ts seriesForScene): its volumes, their grids and instances.
    if (parts.length === 4 && parts[2] === "scene-series" && req.method === "GET") {
      return json(await seriesForScene(folder, parts[3])); // its refusal is an answer in words, as a save's
    }
    // WHERE A SERIES LIES (Two Studies, 2026-12-11; database.ts seriesPlace): its study and frame of reference, and the
    // study's date, time, description and patient (version 2).
    if (parts.length === 4 && parts[2] === "series-place" && req.method === "GET") {
      const s = seriesPlace(folder, parts[3]);
      return s ? json({ ok: true, ...s }) : json({ ok: false, why: "This database holds no such series." });
    }
    if (parts.length === 4 && parts[2] === "scene" && req.method === "GET") {
      const s = sceneDocument(folder, parts[3]);
      return s ? json(s) : json({ error: "This database holds no such saved scene, or it cannot be read." }, 404);
    }
    // A SAVED SCENE'S VERSIONS (step 5 piece 6a; scenes.ts): the list, newest first; one version's document; its picture;
    // one version deleted by hand.
    if (parts.length === 5 && parts[2] === "scene" && parts[4] === "versions" && req.method === "GET") {
      return json({ versions: allSceneVersions(folder, parts[3]) });
    }
    if (parts.length === 6 && parts[2] === "scene" && parts[4] === "version" && req.method === "GET") {
      const v = Number(parts[5]);
      const d = Number.isInteger(v) ? sceneVersionDocument(folder, parts[3], v) : undefined;
      return d ? json(d) : json({ error: "This scene has no such version, or it cannot be read." }, 404);
    }
    if (parts.length === 6 && parts[2] === "scene" && parts[4] === "picture" && req.method === "GET") {
      const v = Number(parts[5]);
      const b = Number.isInteger(v) ? scenePicture(folder, parts[3], v) : undefined;
      return b ? new Response(new Uint8Array(b), { headers: { "content-type": "image/jpeg", "cache-control": "no-cache" } }) : json({ error: "This version has no picture." }, 404);
    }
    // A SAVED SCENE DELETED (step 5 piece 6b; scenes.ts deleteScene): its versions and pictures, its DICOM object to the Trash.
    if (parts.length === 5 && parts[2] === "scene" && parts[4] === "delete" && req.method === "POST") {
      return await whileUsing(folder, "a scene of it is being deleted", async () => {
        const r = await deleteScene(folder, parts[3], { trash: places.trash });
        return json(r, r.ok ? 200 : 409);
      }).catch((e) => json({ ok: false, why: (e as Error).message }, 409));
    }
    if (parts.length === 7 && parts[2] === "scene" && parts[4] === "version" && parts[6] === "delete" && req.method === "POST") {
      const v = Number(parts[5]);
      if (!Number.isInteger(v)) return json({ ok: false, why: "That is not a version." }, 400);
      return await whileUsing(folder, "a version of a scene is being deleted", async () => {
        const r = deleteSceneVersion(folder, parts[3], v);
        // The newest deleted: the copy in DICOM follows the version that is now the newest (scene-copy.ts; version 1 logged a
        // failure here).
        if (r.ok && r.newest < v) {
          const c = await keepSceneCopy(folder, parts[3], "", { trash: places.trash, dropOnFailure: true });
          if (!c.ok) console.error(`scene ${parts[3]}: its copy in DICOM: ${c.why}`);
        }
        return json(r, r.ok ? 200 : 409);
      }).catch((e) => json({ ok: false, why: (e as Error).message }, 409));
    }
    // THE UNSAVED WORK (step 5 piece 7; scenes.ts keepWork, sceneDraft, discardDraft): a continuous state kept, the draft read,
    // the draft discarded. A state for a scene no longer here is refused with `gone` (the window then forgets it, version 1).
    if (parts.length === 5 && parts[2] === "scene" && parts[4] === "work" && req.method === "POST") {
      const body = await req.json().catch(() => null) as { document?: unknown; capturedAt?: unknown } | null;
      const doc = body?.document;
      // When it was taken: a time as the window writes it (critic 2026-11-20, piece 7, finding 12: any text was taken), local
      // with its offset since 2026-11-21 (the time rule; its critic, finding 1: the old check wanted UTC's "Z" and refused it).
      if (!doc || typeof doc !== "object" || Array.isArray(doc) || typeof body?.capturedAt !== "string" || !STORED_TIME.test(body.capturedAt)) {
        return json({ ok: false, why: "A state needs its document and when it was taken." }, 400);
      }
      const capturedAt = body.capturedAt;
      return await whileUsing(folder, "a scene's work is being kept", async () => {
        const r = keepWork(folder, parts[3], doc as Record<string, unknown>, capturedAt);
        return json(r, r.ok ? 200 : 409);
      }).catch((e) => json({ ok: false, why: (e as Error).message }, 409));
    }
    if (parts.length === 5 && parts[2] === "scene" && parts[4] === "draft" && req.method === "GET") {
      return json({ draft: sceneDraft(folder, parts[3]) });
    }
    if (parts.length === 6 && parts[2] === "scene" && parts[4] === "draft" && parts[5] === "discard" && req.method === "POST") {
      return await whileUsing(folder, "a scene's unsaved work is being discarded", async () => json({ ok: true, discarded: discardDraft(folder, parts[3]) }))
        .catch((e) => json({ ok: false, why: (e as Error).message }, 409));
    }
    // A SAVED SCENE RENAMED, in place (step 5 piece 4b; scenes.ts renameScene): no new version.
    if (parts.length === 5 && parts[2] === "scene" && parts[4] === "name" && req.method === "POST") {
      const body = await req.json().catch(() => null) as { name?: unknown } | null;
      if (typeof body?.name !== "string") return json({ ok: false, why: "A scene needs a name." }, 400);
      const name = body.name;
      return await whileUsing(folder, "a scene of it is being renamed", async () => {
        const r = renameScene(folder, parts[3], name);
        // The copy in DICOM carries the name (its series description): written again (scene-copy.ts; version 1 logged a failure).
        if (r.ok) {
          const c = await keepSceneCopy(folder, parts[3], "", { trash: places.trash, dropOnFailure: true });
          if (!c.ok) console.error(`scene ${parts[3]}: its copy in DICOM: ${c.why}`);
        }
        return json(r, r.ok ? 200 : 409);
      }).catch((e) => json({ ok: false, why: (e as Error).message }, 409));
    }
    // A SAVED SCENE'S DESCRIPTION CHANGED, in place (step 5 piece 9; scenes.ts describeScene): no new version.
    if (parts.length === 5 && parts[2] === "scene" && parts[4] === "description" && req.method === "POST") {
      const body = await req.json().catch(() => null) as { description?: unknown } | null;
      if (typeof body?.description !== "string") return json({ ok: false, why: "No description was sent." }, 400);
      const text = body.description;
      return await whileUsing(folder, "a scene of it is being described", async () => {
        const r = describeScene(folder, parts[3], text);
        // The copy in DICOM carries it (Image Comments, after "NOT FOR CLINICAL USE"): written again, as after a rename.
        if (r.ok) {
          const c = await keepSceneCopy(folder, parts[3], "", { trash: places.trash, dropOnFailure: true });
          if (!c.ok) console.error(`scene ${parts[3]}: its copy in DICOM: ${c.why}`);
        }
        return json(r, r.ok ? 200 : 409);
      }).catch((e) => json({ ok: false, why: (e as Error).message }, 409));
    }
    if (parts.length === 4 && parts[2] === "explain" && req.method === "GET") {
      const text = await explain(folder, parts[3]);
      return text === undefined ? json({ error: "This series is not in the database." }, 404) : json({ text });
    }
    if (parts.length === 3 && req.method === "POST" && ["cohort", "collection", "delete", "scene"].includes(parts[2])) {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      if (!body || typeof body !== "object") return json({ error: "The request said nothing." }, 400);
      const uids = (v: unknown) => Array.isArray(v) && v.every((u) => typeof u === "string") ? v as string[] : null;
      const members = (v: unknown) => Array.isArray(v) ? v.filter((m) => m && (m.level === "patient" || m.level === "study") && typeof m.uid === "string") as { level: "patient" | "study"; uid: string }[] : [];
      // Each change registered while it runs (database/server/busy.ts; critic 2026-11-16, finding 4), so it is refused in words,
      // not failed in the system's, while the database's folder is renamed or moved to the Trash.
      const using = <T>(what: string, work: () => T | Promise<T>) => whileUsing(folder, what, async () => await work());
      const notNow = (e: unknown) => json({ ok: false, why: (e as Error).message }, 409);
      // A SCENE SAVED (step 5 piece 4): a new one, or the next version of one (scenes.ts saveScene; Ron, 11-08: never
      // overwrites).
      if (parts[2] === "scene") {
        // The picture taken at the save, a JPEG in base64 (step 5 piece 4c); one that cannot be read is left out and said.
        const picture = (v: unknown): Uint8Array | undefined => {
          if (typeof v !== "string" || !v) return undefined;
          try { return Uint8Array.from(atob(v), (ch) => ch.charCodeAt(0)); } catch { return new Uint8Array(0); }
        };
        const doc = body.document;
        if (!doc || typeof doc !== "object" || Array.isArray(doc)) return json({ ok: false, why: "The scene sent was empty." }, 400);
        if (typeof body.name !== "string" || typeof body.study !== "string") return json({ ok: false, why: "A scene needs a name and its study." }, 400);
        return await using("a scene of it is being saved", async () => {
          const producer = typeof body.producer === "string" ? body.producer : "Albula";
          const r = saveScene(folder, {
            uid: typeof body.uid === "string" ? body.uid : undefined, fromV: typeof body.fromV === "number" ? body.fromV : undefined,
            name: String(body.name), study: String(body.study), document: doc as Record<string, unknown>,
            producer, origin: "local",
            picture: picture(body.picture),
          });
          if (!r.ok) return json(r, 409);
          // ITS COPY IN DICOM, from the version just saved (step 5 piece 8a, scene-copy.ts); a failure is said, the save stands.
          const c = await keepSceneCopy(folder, r.uid, producer, { trash: places.trash });
          if (!c.ok) console.error(`scene ${r.uid}: its copy in DICOM: ${c.why}`);
          return json(c.ok ? r : { ...r, copyLeft: c.why });
        }).catch(notNow);
      }
      if (parts[2] === "cohort") {
        if (typeof body.name !== "string" || !body.name.trim()) return json({ error: "A cohort needs a name." }, 400);
        const name = body.name;
        return await using("a cohort of it is being changed", () => {
          if (body.delete === true) deleteCohort(folder, name);
          else setCohortMembers(folder, name, members(body.add), members(body.remove));
          return json({ ok: true, cohorts: cohorts(folder) });
        }).catch(notNow);
      }
      const series = uids(body.series);
      if (!series || !series.length) return json({ error: "No series was named." }, 400);
      if (parts[2] === "collection") {
        if (typeof body.value !== "string") return json({ error: "A collection is a name." }, 400);
        const value = body.value.trim();
        return await using("its series are being named", () => {
          for (const u of series) setAttribute(folder, u, "collection", value, "user");
          return json({ ok: true });
        }).catch(notNow);
      }
      try {
        return json({ ok: true, deleted: await using("series of it are being deleted", () => deleteSeries(folder, series, { trash: places.trash })) });
      } catch (e) {
        return notNow(e);
      }
    }
    // WHICH VOLUME A SEGMENTATION WAS DRAWN ON (step 7 piece 4): the images its file names (read by the I/O module) matched
    // to each volume's images (seriesForScene) by the one rule the working copies' job asks too (drawn-on.ts: by frame on a
    // multi-frame scan; volumes holding what it names alike are said as `tied`, never settled by order: the critic of
    // 2026-12-13, morning fixes, findings 2 and 8). And the series its file names, when it names one (the critic of
    // 2026-12-13, comma and SEG reader, finding 3: the database window opens a segmentation refused on its guessed scan on
    // that one, wherever it is in the database).
    if (parts.length === 4 && parts[2] === "drawn-on" && req.method === "GET") {
      try {
        const scan = new URL(req.url).searchParams.get("scan") ?? "";
        const file = seriesFiles(folder, parts[3])[0];
        if (!file) return json({ ok: true });
        // ITS VALID WORKING COPY SAYS IT, when it lies on this scan: no file read (the critic of 2026-12-13, morning fixes,
        // finding 8: the volume a copy records is the one used; the copy is valid only on that volume, label-copy.ts).
        const placed = scan ? await placedByCopy(folder, parts[3], ask("name the reader of DICOM segmentations", 1)()) : undefined;
        if (placed && placed.scanSeries === scan) return json({ ok: true, volume: placed.scanVolume, ...(placed.series ? { series: placed.series } : {}) });
        const named = await ask("say what a DICOM segmentation was drawn on", 2)(file);
        const series = named.series ? { series: named.series } : {};
        const vols = scan ? await seriesForScene(folder, scan) : undefined;
        if (!vols || !vols.ok) return json({ ok: true, ...series });
        const v = volumeNamed(vols.volumes.map((x) => ({ uids: x.sopInstanceUIDs, ...(x.frameNumbers ? { frameNumbers: x.frameNumbers } : {}) })), named);
        return json({ ok: true, ...(v ? ("tied" in v ? { tied: v.tied } : { volume: v.volume }) : {}), ...series });
      } catch (e) {
        return json({ ok: false, why: `Which phase the segmentation was drawn on could not be read: ${(e as Error).message}` }, 422);
      }
    }
    // THE PICTURES THAT DOCUMENT A SERIES (step 7 piece 3): found by version 1's rule here, read by the I/O module, which
    // holds the DICOM library; the pixels as base64 (two ECG pictures of 512 x 512 are about 2.8 MB).
    if (parts.length === 4 && parts[2] === "documents" && req.method === "GET") {
      try {
        const docs = documentSeries(folder, parts[3]);
        const skipped: string[] = [];
        const documents = [];
        for (const d of docs) {
          const r = await ask("read pictures from DICOM files", 1)(d.files);
          skipped.push(...r.skipped.map((s) => `${d.description}: ${s}`));
          if (r.pictures.length) documents.push({ series: d.series, name: d.description, pictures: r.pictures.map((p) => ({ width: p.width, height: p.height, ...(p.instanceNumber !== undefined ? { instanceNumber: p.instanceNumber } : {}), rgba: base64(p.rgba) })) });
        }
        return json({ ok: true, documents, skipped });
      } catch (e) {
        return json({ ok: false, why: `The pictures stored with this series could not be read: ${(e as Error).message}` }, 422);
      }
    }
    if (parts.length === 4 && parts[2] === "segmentation" && req.method === "POST") {
      const grid = await req.json().catch(() => undefined);
      if (!isGrid(grid)) return json({ ok: false, why: "Albula could not say where the scan lies; open the scene again." }, 400);
      // Its working copy is wanted, and made once the opening is over, from a reading of its own (segmentation.ts);
      // `copy=again`: the page found the copy there damaged.
      const r = await readSegmentation(folder, parts[3], { dims: grid.dims, ijkToRAS: grid.ijkToRAS }, (file, g) => ask("read a DICOM segmentation onto a scan's grid", 2)(file, g),
        { reader: ask("name the reader of DICOM segmentations", 1)(), again: url.searchParams.get("copy") === "again" });
      if (!r.ok) return json(r, 422);
      return new Response(segmentationStream(r), { headers: { "content-type": "application/octet-stream" } });
    }
    if (parts.length === 4 && parts[2] === "segmentation-copy" && req.method === "POST") {
      // IS THERE A WORKING COPY TO READ INSTEAD (LABELS-COPY-PLAN.md step 2)? Its address under label-copies/, or why not.
      const grid = await req.json().catch(() => undefined);
      if (!isGrid(grid)) return json({ ok: false, why: "Albula could not say where the scan lies; open the scene again." }, 400);
      const c = await labelCopyFor(folder, parts[3], { dims: grid.dims, ijkToRAS: grid.ijkToRAS }, ask("name the reader of DICOM segmentations", 1)());
      return json(c.ok ? { ok: true, copy: `label-copies/${encodeURIComponent(parts[1])}/${encodeURIComponent(parts[3])}.zarr/` } : c);
    }
    if (parts.length === 4 && parts[2] === "save-segmentation" && req.method === "POST") {
      const all = new Uint8Array(await req.arrayBuffer());
      const head = segmentationHead(all);
      if (!head) return json({ ok: false, why: "The segmentation sent could not be read; nothing was saved." }, 400);
      // One of the database's jobs, with its memory set aside, then its working copy made (save-segmentation.ts
      // saveUnderScan, the one way in, which the service "save a segmentation under its scan" takes too; step 6 piece 4c-2,
      // AI-AT-IMPORT-PLAN.md service 3).
      try {
        const r = await saveUnderScan({ ...head.head, folder, series: parts[3], labels: head.labels }, parts[1], ask);
        return json(r, r.ok ? 200 : 422);
      } catch (e) {
        return json({ ok: false, why: (e as Error).message }, 409);
      }
    }
    if (parts.length === 3 && parts[2] === "put-file-scan" && req.method === "POST") {
      const body = await req.json().catch(() => undefined) as { id?: unknown; name?: unknown; subject?: Record<string, unknown> } | undefined;
      const subject = checkSubject(body?.subject ?? {});
      if ("why" in subject) return json({ ok: false, why: subject.why }, 400);
      const scratch = await scratchIfMade();
      if (!scratch || typeof body?.id !== "string") return json({ ok: false, why: "This scan is not one opened from a file." }, 400);
      if (realFolderOrNot(scratch) === realFolderOrNot(folder)) return json({ ok: false, why: "A scan is put into a database, not into the scratch place." }, 400);
      const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Volume";
      const r = await putFileScanAsJob({ folder, scratch, id: body.id, name, subject }, parts[1]);
      return json(r, r.ok ? 200 : 422);
    }
    if (parts.length === 4 && parts[2] === "open" && req.method === "POST") {
      const r = await openSeries(folder, parts[3]);
      return json(r.ok ? { ok: true, copy: `copies/${encodeURIComponent(parts[1])}/${encodeURIComponent(r.copy.split("/").pop()!)}/`, notice: r.notice } : r, r.ok ? 200 : 422);
    }
    return json({ error: "Not here." }, 404);
  } catch (e) {
    return json({ error: `The database could not be read: ${(e as Error).message}` }, 500);
  }
}

/** The head and label map of a segmentation sent to be saved (step 6 piece 4b-2), checked; undefined when it cannot be read. */
export function segmentationHead(all: Uint8Array): { head: Omit<SegmentationToSave, "folder" | "series" | "labels">; labels: Uint8Array } | undefined {
  if (all.length < 4) return undefined;
  const n = new DataView(all.buffer, all.byteOffset, all.byteLength).getUint32(0, true);
  if (4 + n > all.length) return undefined;
  let h: Record<string, unknown>;
  try { h = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))); } catch { return undefined; }
  if (!h || typeof h !== "object") return undefined;
  const dims = h.dims;
  if (!Array.isArray(dims) || dims.length !== 3 || !dims.every((d) => Number.isInteger(d) && d > 0)) return undefined;
  const labels = all.subarray(4 + n);
  if (labels.length !== dims[0] * dims[1] * dims[2]) return undefined;
  if (!Number.isInteger(h.volume) || (h.volume as number) < 0 || typeof h.name !== "string" || !Array.isArray(h.structures)) return undefined;
  const str = (v: unknown) => typeof v === "string" ? v : undefined;
  const structures: SegmentationToSave["structures"] = [];
  const numbers = new Set<number>();
  for (const x of h.structures as Record<string, unknown>[]) {
    if (!x || typeof x !== "object" || !Number.isInteger(x.labelValue) || (x.labelValue as number) < 1 || (x.labelValue as number) > 255 || typeof x.name !== "string") return undefined;
    // One structure per number (the 4b critic, finding 9: a second one with the same number was dropped without a word).
    if (numbers.has(x.labelValue as number)) return undefined;
    numbers.add(x.labelValue as number);
    const c = x.color;
    const color = Array.isArray(c) && c.length === 3 && c.every((v) => typeof v === "number" && v >= 0 && v <= 1) ? c as [number, number, number] : undefined;
    structures.push({ labelValue: x.labelValue as number, name: x.name, ...(color ? { color } : {}),
      ...Object.fromEntries((["code", "type", "mod", "category", "networkName"] as const).flatMap((k) => str(x[k]) ? [[k, str(x[k])]] : [])) });
  }
  const type = ["AUTOMATIC", "SEMIAUTOMATIC", "MANUAL"].includes(String(h.algorithmType)) ? h.algorithmType as SegmentationToSave["algorithmType"] : undefined;
  const tables = Array.isArray(h.codeTables) && h.codeTables.every((t) => typeof t === "string") ? h.codeTables as string[] : undefined;
  let run: SegmentationToSave["run"] | undefined;
  if (h.run !== undefined) {
    run = runOf(h.run);
    if (!run) return undefined;
  }
  return {
    head: { volume: h.volume as number, dims: dims as [number, number, number], structures, name: h.name,
      ...(str(h.algorithmName) ? { algorithmName: str(h.algorithmName) } : {}), ...(type ? { algorithmType: type } : {}), ...(h.merged === true ? { merged: true } : {}),
      ...(tables ? { codeTables: tables } : {}), ...(run ? { run } : {}),
      ...(Array.isArray(h.ijkToRAS) && h.ijkToRAS.length === 16 && h.ijkToRAS.every((v) => typeof v === "number" && Number.isFinite(v)) ? { ijkToRAS: h.ijkToRAS as number[] } : {}) },
    labels,
  };
}

/** What made a segmentation, as the page sends it, in the writer's shape (the Format repository's SegMadeBy) or undefined;
 *  a folder in any of its words cut to its last part, so no folder of this computer is written into the file whatever the
 *  page sends (the 4b critic, finding 9; the AI page cleans them first, the second revision, item 2). */
export function runOf(v: unknown): SegmentationToSave["run"] | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  const noFolder = (t: string) => /^(\/|~|[A-Za-z]:[\\/]|\\\\)/.test(t) ? t.split(/[\\/]/).filter(Boolean).pop() ?? "" : t;
  const text = (t: unknown) => typeof t === "string" ? noFolder(t) : undefined;
  const texts = (t: unknown) => Array.isArray(t) && t.every((x) => typeof x === "string") ? (t as string[]).map(noFolder) : undefined;
  const out: Record<string, unknown> = {};
  for (const k of ["server", "haversack", "task", "engine", "device", "dtype", "job", "at", "albula", "rules"]) {
    if (r[k] === undefined) continue;
    const t = text(r[k]);
    if (t === undefined) return undefined;
    out[k] = t;
  }
  if (r.cached !== undefined) { if (typeof r.cached !== "boolean") return undefined; out.cached = r.cached; }
  if (r.input !== undefined) { const t = texts(r.input); if (!t) return undefined; out.input = t; }
  if (r.timings !== undefined) {
    if (!r.timings || typeof r.timings !== "object" || Array.isArray(r.timings) || !Object.values(r.timings).every((n) => typeof n === "number")) return undefined;
    out.timings = r.timings;
  }
  if (r.models !== undefined) {
    if (!Array.isArray(r.models)) return undefined;
    const models: Record<string, unknown>[] = [];
    for (const m of r.models as Record<string, unknown>[]) {
      if (!m || typeof m !== "object" || Array.isArray(m)) return undefined;
      const one: Record<string, unknown> = {};
      for (const k of ["folder", "version", "sha256"]) { if (m[k] === undefined) continue; const t = text(m[k]); if (t === undefined) return undefined; one[k] = t; }
      if (m.folds !== undefined) { const t = texts(m.folds); if (!t) return undefined; one.folds = t; }
      models.push(one);
    }
    out.models = models;
  }
  return out as SegmentationToSave["run"];
}

/** A folder's real path (every link followed), or the path given when it cannot be read. */
function realFolderOrNot(p: string): string {
  try { return realFolder(p); } catch { return p; }
}

/** Bytes as base64, in pieces (a string of 1 MB at once overflows the call's arguments). */
function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
