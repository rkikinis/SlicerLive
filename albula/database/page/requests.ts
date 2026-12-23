// THE PAGE'S REQUESTS TO THE DATABASE MODULE (its page half, database/page/; moved here 2026-11-16 from page/database.ts,
// SERVER-CORE.md item 4, with Load / Save's own requests split off into load-save/page/requests.ts). It asks the module's
// server half (database/server/, the /api/databases, /api/manage and /api/transfer addresses) and nothing else. It knows
// no database's layout: it gets lists to show and, for a series, the address of the working copy the core reads. One of
// the few files of ours that send requests (albula/names.test.ts). Every request that changes something carries the
// page's key (core/page-key.ts).

import type { Unpacker } from "../../core/unpack.ts";
import { type LabelCopyRead, readLabelCopy } from "./label-copy-read.ts";
import { keyed } from "../../core/page-key.ts";
import type { SeriesPictures, Browse, CohortChange, Database, Deleted, Opened, SavedScene, SceneDescribed, SceneRenamed, SceneSaved, SceneToSave, SceneDeleted, SceneVersion, SceneVersionDeleted, SceneVersionRead, SeriesForScene, SeriesPlace, WorkKept, SceneDraft, DraftDiscarded, ScanGrid, SegmentationRead, SegmentationSaved, SegmentationToSave, FileScanPut, FileScanToPut } from "./declaration.ts";
export type { Browse, BrowseScene, BrowseSeries, Database, Deleted, Opened } from "./declaration.ts";

export interface Study { uid: string; patient: number; date: string | number | null; time: string | null; description: string | null; modalities: string | null; series: number }
export interface Series { uid: string; number: number | string | null; description: string | null; modality: string | null; images: number; copy: number | null; not_a_scan: string | null }

const base = () => new URL("api/databases/", location.href);

async function get<T>(path: string): Promise<T> {
  const r = await fetch(new URL(path, base()));
  const body = await r.json();
  if (!r.ok) throw new Error(body?.error ?? `The database module answered ${r.status}.`);
  return body as T;
}

export interface Patient { id: number; name: string | null; patient_id: string | null; birth_date: string | number | null; sex: string | null; age: string | null; studies: number }

export const databases = () => get<Database[]>("");
export const patientsOf = (db: string) => get<Patient[]>(`${encodeURIComponent(db)}/patients`);
export const studiesOf = (db: string) => get<Study[]>(`${encodeURIComponent(db)}/studies`);
export const seriesOf = (db: string, study: string) => get<Series[]>(`${encodeURIComponent(db)}/series?study=${encodeURIComponent(study)}`);

export const browseDatabase = (db: string) => get<Browse>(`${encodeURIComponent(db)}/browse`);

/** A scene saved (step 5 piece 4): a new one, or its next version, the one before kept; or why not, in words. */
export async function saveScene(db: string, scene: SceneToSave): Promise<SceneSaved> {
  const r = await post<SceneSaved>(`${encodeURIComponent(db)}/scene`, scene);
  return "error" in r ? { ok: false, why: r.error } : r;
}

/** A saved scene renamed, in place, no new version (step 5 piece 4b): its name after, or why not, in words. */
export async function renameSavedScene(db: string, scene: string, name: string): Promise<SceneRenamed> {
  const r = await post<SceneRenamed>(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/name`, { name });
  return "error" in r ? { ok: false, why: r.error } : r;
}

/** A saved scene's description changed, in place, no new version (step 5 piece 9): the text after, or why not, in words. */
export async function describeSavedScene(db: string, scene: string, description: string): Promise<SceneDescribed> {
  const r = await post<SceneDescribed>(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/description`, { description });
  return "error" in r ? { ok: false, why: r.error } : r;
}

/** A saved scene's document, as the module stores it (step 5: Load / Save opens it), or why not in words. */
export async function readSavedScene(db: string, scene: string): Promise<SavedScene> {
  try {
    return { ok: true, ...await get<{ uid: string; name: string; v: number; document: Record<string, unknown> }>(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}`) };
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}

/** A saved scene's versions, newest first (step 5 piece 6a). */
export async function sceneVersionsOf(db: string, scene: string): Promise<SceneVersion[]> {
  return (await get<{ versions: SceneVersion[] }>(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/versions`)).versions;
}
/** One version's document (step 5 piece 6a), or why not in words. */
export async function readSceneVersion(db: string, scene: string, v: number): Promise<SceneVersionRead> {
  try {
    return { ok: true, ...await get<{ uid: string; name: string; v: number; newest: number; document: Record<string, unknown> }>(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/version/${v}`) };
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}
/** Where a version's picture is (step 5 piece 6a). */
export function scenePictureAddress(db: string, scene: string, v: number): URL {
  return new URL(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/picture/${v}`, base());
}
/** One version deleted by hand (step 5 piece 6a). */
export async function deleteSceneVersionIn(db: string, scene: string, v: number): Promise<SceneVersionDeleted> {
  const r = await fetch(new URL(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/version/${v}/delete`, base()), keyed({ method: "POST" })).catch(() => undefined);
  if (!r) return { ok: false, why: "Albula's server does not answer; nothing was deleted." };
  return await r.json().catch(() => ({ ok: false, why: `The database module answered ${r.status}; nothing was deleted.` }));
}

/** A saved scene deleted (step 5 piece 6b). */
export async function deleteSavedScene(db: string, scene: string): Promise<SceneDeleted> {
  const r = await fetch(new URL(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/delete`, base()), keyed({ method: "POST" })).catch(() => undefined);
  if (!r) return { ok: false, why: "Albula's server does not answer; nothing was deleted." };
  return await r.json().catch(() => ({ ok: false, why: `The database module answered ${r.status}; nothing was deleted.` }));
}

/** A continuous state kept as the scene's unsaved work (step 5 piece 7). Never throws: a state not kept is said in words. */
export async function keepSceneWork(db: string, scene: string, document: Record<string, unknown>, capturedAt: string): Promise<WorkKept> {
  const r = await fetch(new URL(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/work`, base()),
    keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ document, capturedAt }) })).catch(() => undefined);
  if (!r) return { ok: false, why: "Albula's server does not answer; the work was not kept." };
  return await r.json().catch(() => ({ ok: false, why: `The database module answered ${r.status}; the work was not kept.` }));
}
/** A scene's unsaved work, or none (step 5 piece 7); none too when the database cannot be read. */
export async function sceneDraftOf(db: string, scene: string): Promise<SceneDraft> {
  try {
    return (await get<{ draft: SceneDraft }>(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/draft`)).draft;
  } catch {
    return null;
  }
}
/** A scene's unsaved work discarded (step 5 piece 7). */
export async function discardSceneDraft(db: string, scene: string): Promise<DraftDiscarded> {
  const r = await fetch(new URL(`${encodeURIComponent(db)}/scene/${encodeURIComponent(scene)}/draft/discard`, base()), keyed({ method: "POST" })).catch(() => undefined);
  if (!r) return { ok: false, why: "Albula's server does not answer; nothing was discarded." };
  return await r.json().catch(() => ({ ok: false, why: `The database module answered ${r.status}; nothing was discarded.` }));
}

/** A series as a new scene names it (step 5 piece 4d): each volume's grid and instances, from its working copy; or why not. */
export async function seriesForScene(db: string, series: string): Promise<SeriesForScene> {
  try {
    return await get<SeriesForScene>(`${encodeURIComponent(db)}/scene-series/${encodeURIComponent(series)}`);
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}

/** Where a series lies: its study and its frame of reference, and the study's date, time, description and patient (Two
 *  Studies, 2026-12-11; version 2); or why not. */
export async function seriesPlace(db: string, series: string): Promise<SeriesPlace> {
  try {
    return await get<SeriesPlace>(`${encodeURIComponent(db)}/series-place/${encodeURIComponent(series)}`);
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}

/** What a series is, in plain words (its first file's header read by the module). */
export const explainFromDatabase = async (db: string, series: string) =>
  (await get<{ text: string }>(`${encodeURIComponent(db)}/explain/${encodeURIComponent(series)}`)).text;

async function post<T>(path: string, body: unknown): Promise<T | { error: string }> {
  try {
    const r = await fetch(new URL(path, base()), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    const j = await r.json().catch(() => ({}));
    if (!r.ok && !("why" in j)) return { error: j?.error ?? `The database module answered ${r.status}.` };
    return j as T;
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** A person's word for the collection of these series (empty removes it). Nothing if it worked, else why not. */
export async function setCollection(db: string, series: string[], value: string): Promise<string | undefined> {
  const r = await post<{ ok: true }>(`${encodeURIComponent(db)}/collection`, { series, value });
  return "error" in r ? r.error : undefined;
}

/** Adds and removes cohort members (the cohort is made if new), or deletes the cohort. Answers the cohorts after. */
export const changeCohort = (db: string, c: CohortChange) =>
  post<{ ok: true; cohorts: Browse["cohorts"] }>(`${encodeURIComponent(db)}/cohort`, c);


/** Deletes series from a database: the module's rules (a series a scene uses stays; the archive is never deleted from). */
export async function deleteFromDatabase(db: string, series: string[]): Promise<{ ok: true; deleted: Deleted } | { ok: false; why: string }> {
  const r = await post<{ ok: true; deleted: Deleted } | { ok: false; why: string }>(`${encodeURIComponent(db)}/delete`, { series });
  return "error" in r ? { ok: false, why: r.error } : r;
}

// THE SCRATCH PLACE (the database module's, database/server/scratch.ts): the scans only looked at.
/** The scratch place's name: files only looked at, served as a database that is never on the list (said once, in the
 *  module's shared/ folder). */
export { SCRATCH } from "../shared/scratch-name.ts";

/** Makes a database the current one (kept in the settings). Nothing if it worked, else why not. */
export async function chooseDatabase(name: string): Promise<string | undefined> {
  const r = await fetch(new URL("current", base()), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }));
  if (r.ok) return undefined;
  const body = await r.json().catch(() => ({}));
  return body?.error ?? `The database module answered ${r.status}.`;
}

/** The address of the working copy of a file only looked at (the scratch place's, made when the file was chosen): the
 *  module's own layout of its copies' addresses (before 2026-11-17 Scenes' list built it itself; Ron, 2026-11-17, 10:47,
 *  "A": no address built outside the database module). */
export function lookedAtCopy(db: string, id: string): URL {
  return new URL(`copies/${encodeURIComponent(db)}/${encodeURIComponent(id)}.zarr/`, location.href);
}

/** Asks the module for what the core reads for a series (it may make the working copy first, and says so). */
export async function openSeries(db: string, series: string): Promise<Opened> {
  const r = await fetch(new URL(`${encodeURIComponent(db)}/open/${encodeURIComponent(series)}`, base()), keyed({ method: "POST" }));
  const body = await r.json();
  if (r.ok && body.ok) return { ok: true, copy: new URL(body.copy, location.href), notice: body.notice };
  return { ok: false, why: body.why ?? body.error ?? `The database module answered ${r.status}.` };
}

/** THE READER OF A SEGMENTATION'S WORKING COPY (label-copy-read.ts, this half's own), given the page's helper threads
 *  (core/unpack.ts; page/main.ts hands them over when the page starts). `undefined`: segmentations are read from their
 *  files as before (a page without helpers; the tests may stand in a reader of their own). */
type LabelMapsOf = (copy: URL) => Promise<Pick<LabelCopyRead, "layers" | "structures" | "notes" | "algorithmName" | "referencedSeriesUID" | "writtenBy" | "sopClassUID" | "sopInstanceUID">>;
let labelMapsOf: LabelMapsOf | undefined;
export function useLabelCopies(read: LabelMapsOf | undefined): void { labelMapsOf = read; }
/** The reader with the page's helper threads: what page/main.ts turns on. */
export const labelCopiesWith = (unpack: Unpacker): LabelMapsOf => (copy) => readLabelCopy(copy, unpack, 16);

/** A SEGMENTATION READ ONTO A SCAN'S GRID (step 6 piece 1; database/server/segmentation.ts). FIRST ITS WORKING COPY
 *  (LABELS-COPY-PLAN.md step 2; Ron, 2026-11-24: "They just want the data on the screen. FAST!"): the server says whether
 *  there is a valid one for this grid, and the page reads its pieces (the core's reader); what comes back is what a
 *  reading of the file gives. WITH NO COPY, OR ONE THE PAGE CANNOT READ, THE FILE AS BEFORE: the answer is a JSON head's
 *  length, the head, then the label maps, each the grid's voxel count long; a refusal is JSON. The server makes the copy
 *  after such a reading (`copy=again` when the one there could not be read). */
export async function readSegmentation(db: string, series: string, grid: ScanGrid): Promise<SegmentationRead> {
  let again = false;
  if (labelMapsOf) {
    const t0 = performance.now();
    const c = await fetch(new URL(`${encodeURIComponent(db)}/segmentation-copy/${encodeURIComponent(series)}`, base()),
      keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dims: grid.dims, ijkToRAS: grid.ijkToRAS }) }))
      .then((x) => x.json(), () => undefined).catch(() => undefined) as { ok?: boolean; copy?: string } | undefined;
    if (c?.ok && typeof c.copy === "string") {
      try {
        const m = await labelMapsOf(new URL(c.copy, location.href));
        const n = grid.dims[0] * grid.dims[1] * grid.dims[2];
        if (!m.layers.length || m.layers.some((l) => l.length !== n)) throw new Error("This segmentation's working copy is damaged (its label maps are not the scan's size).");
        // A reading's answer, field by field: nothing more than the service declares (the step's critic, finding 11).
        return {
          ok: true, layers: m.layers, structures: m.structures, notes: m.notes,
          ...(m.algorithmName ? { algorithmName: m.algorithmName } : {}), ...(m.referencedSeriesUID ? { referencedSeriesUID: m.referencedSeriesUID } : {}), ...(m.writtenBy ? { writtenBy: m.writtenBy } : {}),
          ...(m.sopClassUID ? { sopClassUID: m.sopClassUID } : {}), ...(m.sopInstanceUID ? { sopInstanceUID: m.sopInstanceUID } : {}), ms: Math.round(performance.now() - t0),
        };
      } catch (e) {
        // The file is read instead, said in the log. ONLY A COPY THE READER FOUND DAMAGED is made again by the server
        // (finding 4: any failure, a request that did not get through or too little memory, had the whole copy rewritten).
        const why = (e as Error).message;
        console.warn(`Albula: a segmentation's working copy could not be read, its file is read instead: ${why}`);
        again = /working copy is damaged/.test(why);
      }
    }
  }
  const r = await fetch(new URL(`${encodeURIComponent(db)}/segmentation/${encodeURIComponent(series)}${again ? "?copy=again" : ""}`, base()),
    keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dims: grid.dims, ijkToRAS: grid.ijkToRAS }) }));
  if (!r.ok || r.headers.get("content-type") !== "application/octet-stream") {
    const body = await r.json().catch(() => ({}));
    return { ok: false, why: body.why ?? body.error ?? `The database module answered ${r.status}.` };
  }
  const bytes = new Uint8Array(await r.arrayBuffer());
  const n = grid.dims[0] * grid.dims[1] * grid.dims[2];
  const len = bytes.byteLength >= 4 ? new DataView(bytes.buffer).getUint32(0, true) : -1;
  let head: { layers?: number } & Record<string, unknown>;
  try {
    head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len)));
  } catch {
    return { ok: false, why: "The segmentation did not arrive whole; open the scene again." };
  }
  const count = Number(head.layers);
  if (len < 0 || !Number.isInteger(count) || count < 1 || bytes.byteLength !== 4 + len + count * n) return { ok: false, why: "The segmentation did not arrive whole; open the scene again." };
  // Each map its own copy, so letting go of one gives its memory back (a view would keep the whole answer).
  const layers = Array.from({ length: count }, (_, i) => bytes.slice(4 + len + i * n, 4 + len + (i + 1) * n));
  return { ...(head as unknown as Extract<SegmentationRead, { ok: true }>), layers };
}

/** A SEGMENTATION SAVED INTO A DATABASE (step 6 piece 4b-2; database/server/save-segmentation.ts): sent as a JSON head's
 *  length (4 bytes, little-endian), the head, then the label map; the answer is JSON. */
export async function saveSegmentation(seg: SegmentationToSave): Promise<SegmentationSaved> {
  const { database, series, labels, ...rest } = seg;
  const head = new TextEncoder().encode(JSON.stringify(rest));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, head.byteLength, true);
  const r = await fetch(new URL(`${encodeURIComponent(database)}/save-segmentation/${encodeURIComponent(series)}`, base()),
    keyed({ method: "POST", headers: { "content-type": "application/octet-stream" }, body: new Blob([len, head, labels as BlobPart]) }));
  const body = await r.json().catch(() => ({})) as Partial<SegmentationSaved> & { error?: string; why?: string };
  if (body.ok === true) return body as SegmentationSaved;
  return { ok: false, why: body.why ?? body.error ?? `The database module answered ${r.status}; nothing was saved.` };
}

/** A FILE'S SCAN PUT INTO A DATABASE (step 6 piece 4d; database/server/file-scan.ts): the answer is JSON. */
export async function putFileScan(database: string, scan: FileScanToPut): Promise<FileScanPut> {
  const r = await fetch(new URL(`${encodeURIComponent(database)}/put-file-scan`, base()),
    keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(scan) }));
  const body = await r.json().catch(() => ({})) as { ok?: boolean; why?: string; error?: string; reason?: "disk-full" | "memory"; need?: number };
  if (body.ok === true) return body as FileScanPut;
  return { ok: false, why: plainWords(body.why ?? body.error ?? `The database module answered ${r.status}; nothing was saved.`), ...(body.reason ? { reason: body.reason, need: body.need } : {}) };
}

/** WHICH VOLUME A SEGMENTATION WAS DRAWN ON (step 7 piece 4; database/server/addresses.ts "drawn-on"). */
export async function drawnOnVolume(db: string, segmentation: string, scan: string): Promise<{ ok: true; volume?: number; tied?: number[]; series?: string } | { ok: false; why: string }> {
  const r = await fetch(new URL(`${encodeURIComponent(db)}/drawn-on/${encodeURIComponent(segmentation)}?scan=${encodeURIComponent(scan)}`, base()), keyed({ method: "GET" }));
  const body = await r.json().catch(() => ({})) as { ok?: boolean; volume?: number; tied?: unknown; series?: string; why?: string; error?: string };
  if (body.ok !== true) return { ok: false, why: body.why ?? body.error ?? `The database module answered ${r.status}.` };
  const tied = Array.isArray(body.tied) && body.tied.every((v) => Number.isInteger(v)) ? body.tied as number[] : undefined;
  return { ok: true, ...(typeof body.volume === "number" ? { volume: body.volume } : {}), ...(tied ? { tied } : {}), ...(typeof body.series === "string" && body.series ? { series: body.series } : {}) };
}

/** THE PICTURES THAT DOCUMENT A SERIES (step 7 piece 3; database/server/addresses.ts "documents"): read by the server's I/O
 *  module, made PNG pictures here on a canvas, as version 1 made them (render/demos/load-panel.ts:68-87 at v1). */
export async function readDocuments(db: string, series: string): Promise<SeriesPictures> {
  const r = await fetch(new URL(`${encodeURIComponent(db)}/documents/${encodeURIComponent(series)}`, base()), keyed({ method: "GET" }));
  const body = await r.json().catch(() => ({})) as { ok?: boolean; why?: string; error?: string; skipped?: string[]; documents?: { series: string; name: string; pictures: { width: number; height: number; rgba: string; instanceNumber?: number }[] }[] };
  if (body.ok !== true) return { ok: false, why: body.why ?? body.error ?? `The database module answered ${r.status}.` };
  const documents = (body.documents ?? []).map((d) => ({
    series: d.series, name: d.name || "ECG",
    images: d.pictures.map((p, i) => {
      const bin = atob(p.rgba), rgba = new Uint8ClampedArray(bin.length);
      for (let k = 0; k < bin.length; k++) rgba[k] = bin.charCodeAt(k);
      const c = document.createElement("canvas");
      c.width = p.width; c.height = p.height;
      c.getContext("2d")!.putImageData(new ImageData(rgba, p.width, p.height), 0, 0);
      return { dataUrl: c.toDataURL("image/png"), width: p.width, height: p.height, caption: `${i + 1} of ${d.pictures.length}` };
    }),
  }));
  return { ok: true, documents, skipped: body.skipped ?? [] };
}

/** THE SYSTEM'S OWN MESSAGES IN PLAIN WORDS (critic 2026-11-14, 3b finding 11: "os error 17: mkdir '/private/…'" and Deno's
 *  "run again with the --allow-write flag" reached the resident): a refusal of the Mac's or of the server's limits is said
 *  as one; the message itself goes to the browser's console for whoever looks into it. */
export function plainWords(m: string): string {
  if (!/os error \d+|--allow-|Requires (read|write|run|net) access|NotCapable|EACCES|ENOENT|EEXIST|Operation not permitted/i.test(m)) return m;
  console.warn(`Albula: ${m}`);
  if (/write/i.test(m) && /allow-write|Requires write access|not permitted|EACCES/i.test(m)) return "Albula may not write there (the Mac or Albula's own limits refused it). Nothing was changed; starting Albula again may help.";
  if (/os error 17|EEXIST|exists/i.test(m)) return "Something of that name is there already. Nothing was changed.";
  if (/os error 2\b|ENOENT|No such file/i.test(m)) return "A folder or file Albula expected is not there (a disk not connected?). Nothing was changed.";
  return "The Mac refused this. Nothing was changed.";
}

// MANAGE DATABASES (step 3b; the server's half is database/server/manage-api.ts, which says what each does).
export interface DbDescription { name: string; holds?: string; patientData?: boolean; approval?: string; contact?: string; source?: string }
export interface ManagedDatabase { name: string; folder: string; current: boolean; inUse: boolean; description?: DbDescription; counts: Database["counts"] }
export interface CheckProblem { what: string; count: number; examples: string[]; action: "fixed" | "for you to decide" | "to fix" | "failed"; remedy?: "missing files" | "stray records" | "put back a daily copy" }
export interface CheckReport { ok: boolean; ms: number; problems: CheckProblem[]; looked: { files: number; series: number; copies: number; records: number }; made: { series: string; ms: number }[] }

const manageBase = () => new URL("api/manage/", location.href);

/** The databases folder, every database, and the folders there not listed. */
export async function managed(): Promise<{ folder: string; databases: ManagedDatabase[]; found: { name: string; folder: string; why: string; listed?: string; bytes?: number; proposed?: string }[] }> {
  const r = await fetch(new URL("api/manage", location.href));
  const body = await r.json();
  if (!r.ok) throw new Error(body?.error ?? `The database module answered ${r.status}.`);
  return body;
}

/** One of Manage databases' changes; its answer, or the reason it was not done. */
export async function manage<T = Record<string, unknown>>(what: "new" | "describe" | "rename" | "copy-in" | "in-use" | "remove" | "check" | "originals" | "put-back", body: unknown): Promise<T> {
  const r = await fetch(new URL(what, manageBase()), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  const answer = await r.json().catch(() => ({}));
  if (!r.ok || answer?.ok === false) throw new Error(answer?.why ?? answer?.error ?? `The database module answered ${r.status}.`);
  return answer as T;
}

/** A check's lines so far, and its report when done. */
export async function checkProgress(job: string): Promise<{ lines: string[]; report?: CheckReport; error?: string; done: boolean }> {
  const r = await fetch(new URL(`check/${encodeURIComponent(job)}`, manageBase()));
  return await r.json();
}

/** A database's daily copies, newest first. */
export async function dailyCopies(name: string): Promise<{ file: string; at: string; bytes: number }[]> {
  const r = await fetch(new URL(`copies?name=${encodeURIComponent(name)}`, manageBase()));
  const body = await r.json();
  if (!r.ok) throw new Error(body?.error ?? `The database module answered ${r.status}.`);
  return body;
}

// TRANSFER BETWEEN DATABASES (step 3b; the server's half is database/server/transfer-api.ts, which says what each does). A
// request that changes something carries the page's key.
export async function transferRequest(path: string, body?: unknown): Promise<Response> {
  const url = new URL(`api/transfer${path ? `/${path}` : ""}`, location.href);
  return body === undefined ? await fetch(url, { cache: "no-store" })
    : await fetch(url, keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
}
