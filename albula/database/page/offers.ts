// WHAT THE DATABASE MODULE'S PAGE HALF OFFERS OTHER MODULES' PAGE HALVES, posted in the page's catalog of services
// (declaration.ts says what each takes and gives back, its version and its sentence; Ron, 2026-11-17 morning, "The page
// halves also reach other modules only through the core": "A"). Each is the page half's own function.

import type { PagePoster } from "../../page/catalog.ts";
import type { DatabasePageOffers } from "./declaration.ts";
import { browseDatabase, changeCohort, chooseDatabase, databases, deleteFromDatabase, explainFromDatabase, lookedAtCopy, openSeries, readSavedScene, readSceneVersion, describeSavedScene, renameSavedScene, saveScene, SCRATCH, sceneVersionsOf, scenePictureAddress, deleteSceneVersionIn, deleteSavedScene, discardSceneDraft, keepSceneWork, sceneDraftOf, seriesForScene, seriesPlace, setCollection, readDocuments, drawnOnVolume, readSegmentation, saveSegmentation, putFileScan, labelCopiesWith, useLabelCopies } from "./requests.ts";
import type { Unpacker } from "../../core/unpack.ts";
import { mountManage } from "./manage.ts";
import { openTransferWindow } from "./transfer-window.ts";

/** Posts every service the database module's page half offers (the type check refuses one left out, or a sentence or
 *  version not the declaration's). */
/** THE DATABASE MODULE'S TIMINGS in the session's log (CORE-DESIGN-PLAN.md, seventh draft, piece B2): measured in
 *  label-copy-read.ts. */
export const DATABASE_PAGE_TIMINGS: readonly string[] = ["a segmentation's copy read"];

/** `timings`: given by the page, to name the module's timings to the frame (piece B2). */
export function offerDatabasePage(post: PagePoster<DatabasePageOffers>, o: { unpack?: Unpacker; timings?: (names: readonly string[]) => void } = {}): ReturnType<PagePoster<DatabasePageOffers>> {
  o.timings?.(DATABASE_PAGE_TIMINGS);
  // Segmentations' working copies are read with the page's helper threads (core/unpack.ts), when it has them.
  useLabelCopies(o.unpack ? labelCopiesWith(o.unpack) : undefined);
  return post({
    "list the databases": { version: 1, what: "The databases on the list, by name, the current one marked, with their counts.", run: () => databases() },
    "choose the current database": { version: 1, what: "Makes a database the current one (kept in the settings); nothing if it worked, else why not.", run: chooseDatabase },
    "read what a database holds": { version: 3, what: "Everything the database window shows of a database, in one read: its series, what each was made from, its cohorts and its scenes, each scene with every study it names and its description.", run: browseDatabase },
    "explain a series": { version: 1, what: "What a series is, in plain words, from its first file's header.", run: explainFromDatabase },
    "set the collection of series": { version: 1, what: "A person's word for the collection of these series (empty removes it); nothing if it worked, else why not.", run: setCollection },
    "change a cohort": { version: 1, what: "Cohort members added or removed (the cohort made if new), or the cohort deleted; the cohorts after, or why not.", run: changeCohort },
    "delete series from a database": { version: 1, what: "Series deleted from a database by the module's rules (a series a scene uses stays; the archive is never deleted from); what was done, or why not.", run: deleteFromDatabase },
    "open a series' working copy": { version: 1, what: "The address of a series' working copy for the core to read, made first if missing (and said so); or why not.", run: openSeries },
    "find a looked-at file's working copy": { version: 1, what: "The address of the working copy of a file only looked at, made when it was chosen.", run: lookedAtCopy },
    "say the scratch place's name": { version: 1, what: "The name the scratch place goes by where a database's name would be; it is never on the list of databases.", run: () => SCRATCH },
    "show Manage databases": { version: 1, what: "Manage databases drawn into a part of a module's face; drawn again with refresh.", run: mountManage },
    "open the Transfer window": { version: 1, what: "The window for copying or moving scans between databases.", run: (options?) => openTransferWindow(options) },
    "read a saved scene": { version: 1, what: "A saved scene's document as stored, with its name and how many times it was saved; or why not.", run: readSavedScene },
    "save a scene": { version: 3, what: "A scene saved into a database: a new one, or the next version of one saved before, the one before kept, with the picture taken at the save, and its copy in DICOM written from it; its identifier and version, what of the picture or the copy was not kept, or why not.", run: saveScene },
    "say where a series lies": { version: 2, what: "A series' study and frame of reference (the DICOM field that says which scans share one patient coordinate system), the study's date, time and description, and the patient; or why not.", run: seriesPlace },
    "describe a series for a scene": { version: 1, what: "A series as a new scene names it: each volume's grid and, slice for slice, its instances (with frame numbers for a multi-frame file); or why not.", run: seriesForScene },
    "list a saved scene's versions": { version: 1, what: "A saved scene's versions, newest first: each one's number, name, description, when it was saved and whether it has a picture.", run: sceneVersionsOf },
    "read a version of a saved scene": { version: 1, what: "One version of a saved scene, its document as stored, with which version is the newest; or why not.", run: readSceneVersion },
    "say where a scene's picture is": { version: 1, what: "The address of a version's picture, for an image to show.", run: scenePictureAddress },
    "delete a version of a saved scene": { version: 1, what: "One version of a saved scene deleted by hand (never its only one); the newest left, or why not.", run: deleteSceneVersionIn },
    "delete a saved scene": { version: 1, what: "A saved scene deleted from its database with its versions and pictures, its DICOM object to the Trash (never a series it names); its name, or why not.", run: deleteSavedScene },
    "rename a saved scene": { version: 1, what: "A saved scene given another name, in place: every version takes it, none is added; the name after, or why not.", run: renameSavedScene },
    "change a saved scene's description": { version: 1, what: "A saved scene's description changed, in place: every version takes it, none is added; empty removes it; the text after, or why not.", run: describeSavedScene },
    "keep a scene's unsaved work": { version: 1, what: "A continuous state of a saved scene kept as its unsaved work (not one taken before its newest version, not one the same as the last); when it was kept, why it was skipped, or why not.", run: keepSceneWork },
    "read a scene's unsaved work": { version: 1, what: "A saved scene's unsaved work: the newest state kept after its newest version and different from it, with when it was kept; or none.", run: sceneDraftOf },
    "discard a scene's unsaved work": { version: 1, what: "A saved scene's unsaved work discarded (its versions stay); how many states went, or why not.", run: discardSceneDraft },
    "read a segmentation onto a scan's grid": { version: 3, what: "The label maps of a segmentation in a database, read onto the grid of the scan it lies on (lossless: a second map for structures that overlap), with each structure's number, label, codes and color as its file says, and the network's own name for it where Albula wrote one, and its DICOM identity; or why not.", run: readSegmentation },
    "say which volume a segmentation was drawn on": { version: 3, what: "Which volume of a series of several a DICOM segmentation in the database was drawn on (the phase of a series in time), from the images its file names (by frame on a multi-frame scan); none when it names none of them; the volumes that hold what it names alike, when no one does more; and the series its file names, when it names one; or why not.", run: drawnOnVolume },
    "read the pictures that document a series": { version: 1, what: "The pictures the scanner stored with a series (a gated CT's ECG, in a series named \"ECG \" + its description, in the same study), each as a picture to show with its size and its place; none for most series; or why not.", run: readDocuments },
    "put a file's scan into a database": { version: 1, what: "A volume file's scan, opened from the scratch place, put into a database as a DICOM series (one image per slice) under a patient and study of its own, named by the person; the new series, its study and the patient's ID, or why not (the disk full, too little memory).", run: putFileScan },
    "save a segmentation into a database": { version: 4, what: "A segmentation saved into the database its scan is in, under that scan (a DICOM file the database lists, only onto the scan's voxels as the database holds them; a name already used there gets “(2)”); what it is stored as, or why not, with what kind of refusal it is (the disk full, an image missing and which, the scan's copy missing, too little memory).", run: saveSegmentation },
  });
}
