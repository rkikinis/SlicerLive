// WHAT LOAD / SAVE'S PAGE HALF ASKS OTHER MODULES FOR, through the page's catalog of services, by what each does (Ron,
// 2026-11-17 morning, "The page halves also reach other modules only through the core": "A"; as load-save/server/asks.ts
// for the server half). Its page half imports no other module's files: the types it uses come from the page's catalog
// (page/catalog.ts), the functions from the asker it is given when it is registered (face.ts registerLoadSave). One page
// is one Load / Save, so the asker is kept here once.
//
// OPENING A SERIES (Ron, 2026-11-17, 10:47, "A"): Load / Save asks the database module for the series' working copy, then
// hands it to Scenes' list of scans open, which asks nobody.

import type { PageAsker, PageCatalog } from "../../page/catalog.ts";
import type { LoadSavePageAsks } from "./declaration.ts";

let asker: PageAsker<LoadSavePageAsks> | undefined;

/** Load / Save is given its asker (page/main.ts, through registerLoadSave). */
export function askWith(a: PageAsker<LoadSavePageAsks>): void {
  asker = a;
}

/** The service `name`, at the version Load / Save was written for: only a name its declaration lists. */
export function ask<N extends keyof LoadSavePageAsks & keyof PageCatalog & string>(name: N, version: LoadSavePageAsks[N] & PageCatalog[N]["version"]): PageCatalog[N]["run"] {
  if (!asker) throw new Error("Load / Save asked for another module's service before it was started.");
  return asker(name, version);
}

// The types Load / Save uses, as the services declare them.
export type Database = Awaited<ReturnType<PageCatalog["list the databases"]["run"]>>[number];
export type Browse = Awaited<ReturnType<PageCatalog["read what a database holds"]["run"]>>;
export type BrowseScene = Browse["scenes"][number];
export type BrowseSeries = Browse["series"][number];
export type OpenScans = ReturnType<PageCatalog["the scans open now"]["run"]>;
export type OpenScan = ReturnType<OpenScans["list"]>[number];
export type OpenResult = Awaited<ReturnType<OpenScans["openCopy"]>>;
export type SeriesName = Exclude<Parameters<OpenScans["openCopy"]>[1]["name"], string>;

export type SegmentationsOpen = ReturnType<PageCatalog["the segmentations open now"]["run"]>;
/** How one is shown now, as the Segmentations module says it (its service's version 3 and later). */
export type SegmentationState = NonNullable<ReturnType<SegmentationsOpen["stateOf"]>>;
export type ScanGrid = Parameters<PageCatalog["read a segmentation onto a scan's grid"]["run"]>[2];

// The functions, each one ask, named as Load / Save's code named them before.
export const databases = () => ask("list the databases", 1)();
export const chooseDatabase = (name: string) => ask("choose the current database", 1)(name);
export const browseDatabase = (database: string) => ask("read what a database holds", 3)(database);
export const readSavedScene = (database: string, scene: string) => ask("read a saved scene", 1)(database, scene);
export const seriesForScene = (database: string, series: string) => ask("describe a series for a scene", 1)(database, series);
export const sceneVersionsOf = (database: string, scene: string) => ask("list a saved scene's versions", 1)(database, scene);
export const readSceneVersion = (database: string, scene: string, v: number) => ask("read a version of a saved scene", 1)(database, scene, v);
export const scenePictureAddress = (database: string, scene: string, v: number) => ask("say where a scene's picture is", 1)(database, scene, v);
export const deleteSavedScene = (database: string, scene: string) => ask("delete a saved scene", 1)(database, scene);
export const deleteSceneVersionIn = (database: string, scene: string, v: number) => ask("delete a version of a saved scene", 1)(database, scene, v);
export const renameSceneIn = (database: string, scene: string, name: string) => ask("rename a saved scene", 1)(database, scene, name);
export const describeSceneIn = (database: string, scene: string, description: string) => ask("change a saved scene's description", 1)(database, scene, description);
export const keepSceneWork = (database: string, scene: string, document: Record<string, unknown>, capturedAt: string) => ask("keep a scene's unsaved work", 1)(database, scene, document, capturedAt);
export const sceneDraftOf = (database: string, scene: string) => ask("read a scene's unsaved work", 1)(database, scene);
export const discardSceneDraft = (database: string, scene: string) => ask("discard a scene's unsaved work", 1)(database, scene);
export const saveSceneTo = (database: string, scene: Parameters<PageCatalog["save a scene"]["run"]>[1]) => ask("save a scene", 3)(database, scene);
export const explainFromDatabase = (database: string, series: string) => ask("explain a series", 1)(database, series);
export const setCollection = (database: string, series: string[], value: string) => ask("set the collection of series", 1)(database, series, value);
export const changeCohort = (database: string, change: Parameters<PageCatalog["change a cohort"]["run"]>[1]) => ask("change a cohort", 1)(database, change);
export const deleteFromDatabase = (database: string, series: string[]) => ask("delete series from a database", 1)(database, series);
export const scratchName = () => ask("say the scratch place's name", 1)();
export type FileScanToPut = Parameters<PageCatalog["put a file's scan into a database"]["run"]>[1];
export const putFileScanInto = (database: string, scan: FileScanToPut) => ask("put a file's scan into a database", 1)(database, scan);
export const mountManage = (...a: Parameters<PageCatalog["show Manage databases"]["run"]>) => ask("show Manage databases", 1)(...a);
export const openTransferWindow = (...a: Parameters<PageCatalog["open the Transfer window"]["run"]>) => ask("open the Transfer window", 1)(...a);
export const dayOf = (date: string | number | null | undefined) => ask("say a DICOM date as a day", 1)(date);
export const realDescription = (description?: string | null) => ask("say a series' description", 1)(description);

/** Opens a series: its working copy asked of the database module, then handed to the list of scans open. `volumes`: only
 *  those volumes of it (the closed passes of a series partly open; the critic of the afternoon fixes, finding 4). */
export async function openSeries(open: OpenScans, database: string, series: string, patient: string, name: SeriesName, volumes?: number[]): Promise<OpenResult> {
  const since = performance.now();
  const o = await ask("open a series' working copy", 1)(database, series);
  performance.measure?.("albula: the server's answer", { start: since, end: performance.now() });
  if (!o.ok) return { ok: false, why: o.why };
  return await open.openCopy(o.copy, { database, series, patient, name, notice: o.notice, since, ...(volumes ? { volumes } : {}) });
}

/** A segmentation of a database read onto a scan's grid (step 6 piece 1). */
export const readSegmentation = (database: string, series: string, grid: ScanGrid) => ask("read a segmentation onto a scan's grid", 3)(database, series, grid);
/** Which volume of a series of several a segmentation was drawn on (step 7 piece 4). */
export const drawnOnVolume = (database: string, segmentation: string, scan: string) => ask("say which volume a segmentation was drawn on", 3)(database, segmentation, scan);

/** A segmentation saved into the database its scan is in, under that scan (step 6 piece 4c-2; the database module's save,
 *  piece 4b-2). */
export const saveSegmentationInto = (seg: Parameters<PageCatalog["save a segmentation into a database"]["run"]>[0]) => ask("save a segmentation into a database", 4)(seg);

/** The Segmentations module's list of segmentations open now (step 6 piece 1); nothing, with why, when that module does not
 *  run (its service is then said not started). */
export function segmentationsOpen(): { open: SegmentationsOpen } | { why: string } {
  try {
    return { open: ask("the segmentations open now", 13)() };
  } catch (e) {
    return { why: (e as Error).message };
  }
}

/** Opens a volume file only looked at, from its working copy (made when it was chosen). */
export async function openVolumeFile(open: OpenScans, database: string, id: string, name: string): Promise<OpenResult> {
  return await open.openCopy(ask("find a looked-at file's working copy", 1)(database, id), { database, series: id, patient: "", name });
}

/** A SEGMENTATION IN TIME (step 7 piece 4): is it drawn now (no member of a series' companion, or the member for the frame
 *  shown)? Given by the page (the core's reader, core/series-info.ts memberShown); every one, without the Sequences module.
 *  As a file's rows and "Everything shown in 3D" list a companion once, as version 1's did (its critic R5-6). */
let shownNowFn: (segmentation: string) => boolean = () => true;
export function setShownNow(f: (segmentation: string) => boolean): void { shownNowFn = f; }
export const shownNow = (segmentation: string): boolean => shownNowFn(segmentation);
/** The member of a segmentation in time now shown (itself when it is no member): an action acts on it when clicked (the
 *  critic of step 7 piece 4, finding 3: As a file saved the phase its row was drawn with). */
let shownMemberFn: (segmentation: string) => string = (s) => s;
export function setShownMember(f: (segmentation: string) => string): void { shownMemberFn = f; }
export const shownMemberOf = (segmentation: string): string => shownMemberFn(segmentation);
