// LOAD / SAVE'S REQUESTS TO ITS SERVER HALF (load-save/server/addresses.ts, the /api/files/ addresses): Files… (what the
// person chooses or drops, looked at and taken in) and Save as…. Split off on 2026-11-16 from the page's one file of
// requests (page/database.ts, now the database module's database/page/requests.ts; SERVER-CORE.md item 4). One of the few
// files of ours that send requests (albula/names.test.ts). Every request carries the page's key (core/page-key.ts).

import { keyed } from "../../core/page-key.ts";

export interface TakenSeries { database: string; uid: string; description: string; modality: string; patientID: string; patientName: string; instances: number; studyUID: string }
export interface TakenIn {
  series: TakenSeries[];
  volumes: { database: string; uid: string; name: string }[];
  imported?: { series: unknown[]; alreadySeries: unknown[]; patients: number; instances: number; already: number; skipped: { file: string; reason: string }[]; skippedCount: number; failed: { uid: string; description: string; error: string }[]; notes: string[]; stopped?: boolean };
  into?: string;
  /** Scenes' files among the files chosen (step 5 piece 8c), each opened by its token. */
  sceneFiles: { token: string; name: string }[];
  /** Segmentation files (.seg.nrrd) among the files chosen (Ron, 2026-12-12), each opened by its token onto its scan. */
  segmentationFiles?: { token: string; name: string }[];
  problems: string[];
}

const files = () => new URL("api/files/", location.href);
async function postFiles<T>(path: string, init: RequestInit): Promise<T> {
  const r = await fetch(new URL(path, files()), keyed({ method: "POST", ...init }));
  const body = await r.json().catch(() => ({}));
  if (!r.ok && !(body && "why" in body)) throw new Error(body?.error ?? `The server answered ${r.status}.`);
  return body as T;
}

/** The Mac's open panel, files or folders; nothing when the person cancels. */
export async function chooseOnMac(prompt: string): Promise<{ token: string; name: string; folder: boolean }[] | undefined> {
  const r = await postFiles<{ chosen?: { token: string; name: string; folder: boolean }[]; cancelled?: boolean }>("choose",
    { headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt }) });
  return r.chosen;
}

/** What was chosen, nothing done yet: so the person is asked only what applies. */
export interface Looked {
  dicom: number;
  volumeFiles: number;
  databases: { token: string; name: string; bytes: number; free?: number; listedAs: string | null; from: string; to: string }[];
  packages: string[];
  /** Scenes' files chosen (Package…'s; step 5 piece 8c). */
  sceneFiles: number;
  /** Segmentation files (.seg.nrrd) chosen. */
  segmentationFiles?: number;
  problems: string[];
}
export const lookAt = (tokens: string[]) => postFiles<Looked>("look", { headers: { "content-type": "application/json" }, body: JSON.stringify({ tokens }) });

/** A database folder taken in whole, moved or copied; its name on the list, or why not. */
export const takeDatabase = (token: string, move: boolean) =>
  postFiles<{ ok: true; name: string; originalStays: boolean } | { ok: false; why: string }>("take-database", { headers: { "content-type": "application/json" }, body: JSON.stringify({ token, move }) })
    .catch((e) => ({ ok: false as const, why: (e as Error).message }));

/** A file the page made (Save › As a file…), written by the server at the top of Downloads: its name there (" 2" added when
 *  one of that name was there), its size, and whether that Downloads is in iCloud Drive. */
export const saveToDownloads = (name: string, bytes: Uint8Array) =>
  postFiles<{ name: string; bytes: number; inICloud: boolean }>(`save?name=${encodeURIComponent(name)}`, { body: bytes as Uint8Array<ArrayBuffer> });

/** Save as… to a file (2026-11-15): a volume of a series' working copy, written by the server at the top of Downloads
 *  from the copy (load-save/server/save-as.ts); its name there, its size, whether that Downloads is in iCloud Drive. */
export const saveAsFile = (o: { database: string; series: string; frame: number; name: string; format: string; facts?: Record<string, unknown>; subject?: Record<string, unknown> }) =>
  postFiles<{ name: string; bytes: number; inICloud: boolean; files: number }>("save-as", { headers: { "content-type": "application/json" }, body: JSON.stringify(o) });

/** SAVE AS… FOR SEGMENTATIONS (step 6 piece 5d; load-save/server/segmentation-file.ts): a JSON head's length (4 bytes), the
 *  head, the label maps one after the other; the file's name at the top of Downloads, its size, what is in it. */
export function saveSegmentationAsFile(head: Record<string, unknown>, maps: Uint8Array[], signal?: AbortSignal) {
  const h = new TextEncoder().encode(JSON.stringify(head));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, h.byteLength, true);
  return postFiles<{ name: string; bytes: number; inICloud: boolean; note: string }>("save-segmentation-as", { headers: { "content-type": "application/octet-stream" }, body: new Blob([len, h, ...maps as BlobPart[]]), ...(signal ? { signal } : {}) });
}

/** The Downloads folder Albula uses (iCloud Drive's when this computer has it), where the system's Save panel starts. */
export async function downloadsFolder(): Promise<string | undefined> {
  const b = await postFiles<{ folder?: unknown }>("downloads-folder", {}).catch(() => ({ folder: undefined }));
  return typeof b.folder === "string" ? b.folder : undefined;
}

/** THE SEGMENTATION'S FILE MADE AND SENT BACK, NOT WRITTEN (step 6 piece 5e): the server's answer, for the window to write
 *  where the person chose in the system's Save panel (system-panel.ts writeChosen). Its body is the file; the error in
 *  words when it could not be made. */
export async function segmentationFileForPage(head: Record<string, unknown>, maps: Uint8Array[], signal: AbortSignal): Promise<Response> {
  const h = new TextEncoder().encode(JSON.stringify(head));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, h.byteLength, true);
  const r = await fetch(new URL("save-segmentation-as?to=page", files()), keyed({ method: "POST", headers: { "content-type": "application/octet-stream" }, body: new Blob([len, h, ...maps as BlobPart[]]), signal }));
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body?.error ?? `The server answered ${r.status}.`);
  }
  return r;
}

/** A saved scene as one file, to share (step 5 piece 8b): made by the database module, written by the server at the top
 *  of Downloads named after the scene; its name there, size, whether that Downloads is in iCloud Drive, the time it took,
 *  and what of the scene could not go in. */
export const packageScene = (o: { database: string; scene: string; producer: string }) =>
  postFiles<{ ok: true; name: string; bytes: number; inICloud: boolean; ms: number; leftOut: string[] }>("package", { headers: { "content-type": "application/json" }, body: JSON.stringify(o) });

/** A SCENE'S FILE OPENED (step 5 piece 8c): into the current database when it holds the scene's series (the scene to open
 *  there), else to look at (its scans' copies in the scratch place, named `database`, and the scene's document). */
export type SceneFileOpened =
  | { ok: true; kind: "database"; uid: string; name: string; added: boolean; version?: number; segmentations?: number; copyLeft?: string }
  | { ok: true; kind: "look"; name: string; document: Record<string, unknown>; scans: { id: string; name: string; volumes: number }[]; database: string }
  | { ok: false; why: string };
export const openSceneFile = (o: { token: string; database?: string; producer: string }) =>
  postFiles<SceneFileOpened>("open-scene", { headers: { "content-type": "application/json" }, body: JSON.stringify(o) });

/** A file the page holds (dropped), sent to the server; its token. */
export const uploadFile = (f: File) => postFiles<{ token: string; name: string }>(`upload?name=${encodeURIComponent(f.name)}`, { body: f });

/** A structure of a segmentation file as read onto a scan (the I/O module's SegFileStructure). */
export interface FileStructure { value: number; fileValue: number; name: string; color?: [number, number, number]; layer: number }
/** A segmentation file (by its token) read onto a scan's grid: its label maps and structures; or why not (it does not lie
 *  on that scan's voxels, say), in words. */
export async function readSegmentationFile(token: string, grid: { dims: [number, number, number]; ijkToRAS: number[] }): Promise<{ ok: true; layers: Uint8Array[]; structures: FileStructure[]; notes: string[] } | { ok: false; why: string }> {
  const r = await fetch(new URL("segmentation-file", files()), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, ...grid }) }));
  if (r.headers.get("content-type") !== "application/octet-stream") {
    const b = await r.json().catch(() => ({})) as { why?: string };
    return { ok: false, why: b.why ?? `The server answered ${r.status}.` };
  }
  const bytes = new Uint8Array(await r.arrayBuffer());
  const len = bytes.byteLength >= 4 ? new DataView(bytes.buffer).getUint32(0, true) : -1;
  let head: Record<string, unknown>;
  try { head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len))); } catch { return { ok: false, why: "The file's reading did not arrive whole." }; }
  const count = Number(head.count), rest = bytes.byteLength - 4 - len;
  if (!Number.isInteger(count) || count < 0 || (count && rest % count)) return { ok: false, why: "The file's reading did not arrive whole." };
  const n = count ? rest / count : 0;
  return { ok: true, layers: [...Array(count).keys()].map((i) => bytes.slice(4 + len + i * n, 4 + len + (i + 1) * n)), structures: (head.structures ?? []) as FileStructure[], notes: (head.notes as string[]) ?? [] };
}

/** What the tokens name, taken in: DICOM into `addTo` (a database's name) or the scratch place. */
export const takeIn = (tokens: string[], addTo?: string) =>
  postFiles<TakenIn>("take-in", { headers: { "content-type": "application/json" }, body: JSON.stringify({ tokens, addTo }) });

