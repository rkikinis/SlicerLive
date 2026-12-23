// WHAT THE DATABASE MODULE OFFERS OTHER MODULES, posted in the core's catalog of services (declaration.ts says what each
// takes and gives back, its version and its sentence; SERVER-CORE.md item 5). Each is the module's own function, or a
// few lines around one, so that no other module needs to know the database's folders by name (its record file, its
// copies folder) or where the databases are (the module's own state, state.ts, bound here).

import type { Poster } from "../../catalog.ts";
import { within } from "../../core/server/answers.ts";
import type { DatabaseOffers } from "./declaration.ts";
import type { DatabaseState } from "./state.ts";
import { filesUnder, importFiles } from "./import.ts";
import { bringDatabase, inspectFolder, whereItWouldGo } from "./package.ts";
import { copySoon, folderOf, listDatabases, seriesFiles } from "./database.ts";
import { copyOfVolumeFile } from "./convert.ts";
import { COPY_FOLDER } from "./copies.ts";
import { keepDroppedFile, SCRATCH, scratchFolder, scratchIfMade } from "./scratch.ts";
import { useDatabase } from "./busy.ts";
import { dropSceneFile, writeSceneFile } from "./scene-file.ts";
import { madeFromSeries, seriesReadySince } from "./series-ready.ts";
import { saveUnderScan } from "./save-segmentation.ts";
import { claimSeries, rememberOutcome } from "./job-records.ts";
import type { Ask } from "./asks.ts";
import { isSceneFile, openSceneFile } from "./scene-file-open.ts";

/** Posts every service the database module offers (the type check refuses one left out, or a sentence or version not
 *  the declaration's), each answering from `state`, the module's one record of where the databases are. `ask`: the module's
 *  asks of the I/O module, for the services that write or read segmentations (asked when they run, not when posted). */
export function offerDatabase(post: Poster<DatabaseOffers>, state: DatabaseState, ask: Ask): ReturnType<Poster<DatabaseOffers>> {
  return post({
    "list the databases": { version: 2, what: "The databases, by name, with where each is and whether it is in use.", run: (opts?) => listDatabases(state, opts) },
    "find a database's folder by its name": { version: 1, what: "A database's folder, by its name; the scratch place's too, by the name “say the scratch place's name” gives.", run: (name) => folderByName(name, state) },
    "say where the databases are": { version: 1, what: "The databases folder, and every listed database's folder.", run: async () => ({ folder: state.top, databases: (await listDatabases(state, { counts: false })).map((d) => d.folder) }) },
    "say the scratch place's name": { version: 1, what: "The name the scratch place goes by where a database's name would be; it is never on the list of databases.", run: () => SCRATCH },
    "the scratch place": { version: 1, what: "The place of the scans only looked at, made at the first need: a database-shaped folder, dropped when Albula quits.", run: scratchFolder },
    "keep a dropped file": { version: 1, what: "A file a page dropped, kept in the scratch place; its path.", run: keepDroppedFile },
    "add scans to a database": { version: 1, what: "Scans (DICOM files) added to a database, or named where they are, grouped into series.", run: importFiles },
    "list the files under a folder": { version: 1, what: "The files under a folder that could be scans, and those left out, with why.", run: filesUnder },
    "say what a folder is": { version: 1, what: "Whether a folder is a database (Albula's or Slicer's), and its name.", run: (path) => inspectFolder(path, state) },
    "say where a database would go": { version: 1, what: "Where a database of that name would go in the databases folder.", run: (name) => whereItWouldGo(name, state) },
    "bring a database in whole": { version: 1, what: "A database folder brought in whole, moved or copied.", run: (from, name, move, opts?) => bringDatabase(from, name, move, { ...opts, where: state }) },
    "make working copies soon": { version: 1, what: "The working copies of these series begun now, in the background.", run: copySoon },
    "make the working copy of a volume file": { version: 1, what: "The working copy of a volume file (NRRD, NIfTI), made in a database's copies under the id given.", run: (database, file, id) =>
      copyOfVolumeFile(file, `${database}/${COPY_FOLDER}`, id) },
    "list a series' files": { version: 1, what: "A series' original files as received, full paths.", run: seriesFiles },
    "write a scene as one file": { version: 1, what: "A saved scene written as one file to share (Steve Pieper's MRCOM format: the scene, its scans' and segmentations' voxels), in the core's temporary place; its path, or why not in plain words.", run: writeSceneFile },
    "say whether a file is a scene's file": { version: 1, what: "Whether a file is a scene's file (one written by Package…, or another MRCOM scene bundle).", run: isSceneFile },
    "open a scene's file": { version: 2, what: "A scene's file opened: into the current database when it holds every scan and series the scene names (the scene found there, newest or an earlier version, or added there with the segmentations it carries that the database lacks), else its scans written as working copies in the scratch place, and the segmentations it carries entered there, to look at; what to open, or why not in plain words.", run: openSceneFile },
    "remove a scene's file": { version: 1, what: "A scene's file made by “write a scene as one file” removed from the core's temporary place, once it was copied where it goes.", run: dropSceneFile },
    "find a series' working copy": { version: 1, what: "The folder of a series' working copy in a database, if it is there.", run: async (database, series) => {
      const zarr = `${database}/${COPY_FOLDER}`, folder = `${zarr}/${series}.zarr`;
      return await within(zarr, database) && await within(folder, zarr) ? folder : undefined;
    } },
    "hold a database in use": { version: 1, what: "The database held in use (not renamed, moved to the Trash or given back a daily copy) until the end that comes back is called; refused in plain words while its folder is being changed.", run: (folder, what) => useDatabase(folder, what) },
    // The import job's (AI-AT-IMPORT-PLAN.md services 1 to 5; series-ready.ts, save-segmentation.ts, job-records.ts).
    "list the series made ready since a time": { version: 1, what: "The series of a database whose working copy was first made after a look (a former answer's count, or a time), each study with every series of it that has a working copy (of a modality, if one is asked), with their volumes, what each was made from and values of its first file, or that its copy could not be read just then; the look to ask from next, and the database's jobs running in it now.", run: seriesReadySince },
    "list what was made from a series": { version: 1, what: "What was made from a series of a database (each with its kind, name, what made it and the volume it lies on, or why that is not known), what the series was itself made from, and the outcomes jobs remembered for it, each with whether it is still of its volume.", run: (folder, series) => madeFromSeries(folder, series, ask("name the reader of DICOM segmentations", 1)(), (file) => ask("say what a DICOM segmentation was drawn on", 2)(file)) },
    "save a segmentation under its scan": { version: 1, what: "A segmentation saved into the database its scan is in, under that scan, as the Save button saves it (a DICOM file the database lists, its working copy made next); in a job of its own, or inside the asker's job; what it is stored as, or why not.", run: (seg, database, opts?) => saveUnderScan(seg, database, ask, { inJob: !!opts?.inJob }) },
    "remember a job's outcome for a series": { version: 1, what: "A job's outcome for one volume of a series kept in the database's record (the last one per job), with the job's rules version, why, and what images that volume holds; read back with “list what was made from a series”.", run: rememberOutcome },
    "claim a series for a job": { version: 1, what: "A series of a database claimed for a job for some minutes, so no other claim of the same job (another Albula sharing the database, or this one again) does the same work; renewed (saying whether it is still held) and ended by the asker, or ended when its time is up; refused with who holds it.", run: claimSeries },
  });
}

/** A database's folder by its name, the scratch place ("~scratch") included: the one way the module's answers and other
 *  modules find it. */
export async function folderByName(name: string, state: DatabaseState): Promise<string | undefined> {
  return name === SCRATCH ? scratchIfMade() : await folderOf(name, state);
}
