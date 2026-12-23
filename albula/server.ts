// THE NEW APP'S OWN SMALL SERVER, PUT TOGETHER (Albula version 2; SERVER-CORE.md): the core's door and key, the page's
// files and the log (core/server/door.ts, core/server/log.ts), the table of addresses each module
// claims its addresses in (core/server/addresses.ts), and the catalog of services each module posts its offers in
// (core/services.ts). This file only puts them together and starts them. No other app's settings. Runs in Deno,
// on this Mac only (127.0.0.1).
//
//   started by the build tool (build.ts --serve), with Deno's limits and inside the Mac's sandbox, both made from one list
//   of what it may do (the build tool's server-limits.ts): albula/server.ts --page <the built page's folder> [--port 8792]
//
// Writing: the database module writes into the databases' folders, and its scratch place into the Mac's temporary folder
// (database/server/scratch.ts); Load / Save writes into Downloads; the core writes the log and the start key
// into the settings folder. It reads anywhere: what the person chooses is not known in advance (step 3a). What protects:
// core/server/door.ts, "WHAT PROTECTS".
//
// Addresses:
//   Every address below is under /<door>/ (doorOf: the secret part of the address, new at every start); "/" means
//   "/<door>/". Nothing outside the door is served.
//   /?key=<the page's key>                  the start link: lets this browser in (a cookie), then the page
//   /                                       the page (index.html); everything below only for a browser let in
//   /<file>                                 a file of the built page
//   /manual/<page>.html?key=<the key>      the start link at a page of the manual (MANUAL.md): lets in, then that page
//   /pictures/…                             the frame's pictures, beside the page
//   /manual/<page>.html, /manual/pages.json the manual's pages, made at build time beside the page (MANUAL.md)
//   /copies/<database>/<series>.zarr/…      a file of a series' working copy, read only
//   /api/databases                          the databases, the current one marked (JSON)
//   /api/databases/<database>/patients      its patients
//   /api/databases/<database>/studies       its studies (?patient=<id> for one patient's)
//   /api/databases/<database>/series        a study's series (?study=<uid>)
//   POST /api/databases/<database>/open/<series>   what the core reads: the copy's address, and a notice if one was made
//   /api/databases/<database>/explain/<series>   what a series is, in plain words (its row's tooltip)
//   /api/databases/<database>/browse        everything the database window shows (series, made from, cohorts, scenes)
//   POST /api/databases/<database>/cohort {"name", "add": [{level, uid}], "remove": […]} or {"name", "delete": true}
//   POST /api/databases/<database>/collection {"series": [uid…], "value": …}   a person's word for the collection
//   POST /api/databases/<database>/delete {"series": [uid…]}   deleted, the files to the Trash (the module's rules)
//   POST /api/files/choose {"prompt"}          the Mac's open panel: files or folders, as tokens (Load / Save's Choose…)
//   POST /api/files/upload?name=<file>          a file the page holds (dropped on the views), as a token
//   POST /api/files/look {"tokens"}            what the tokens name, nothing done: counts, database folders with their
//                                               size and the free space, packages (so the page asks only what applies)
//   POST /api/files/take-in {"tokens", "addTo"?}  the files the tokens name, taken in (load-save/server/take-in.ts)
//   POST /api/files/take-database {"token", "move"}  a database folder taken in whole, moved or copied as answered
//   POST /api/files/save-as {database, series, frame, name, format}   Save as…: a volume of a series' working copy written
//                                               here as NRRD, packed NRRD or NIfTI at the top of Downloads, slab by slab
//   POST /api/files/save?name=<file>           a file the page made (Save › As a file…), written at the top of Downloads
//                                               (load-save/server/save-file.ts): {name, bytes, inICloud}
//   The scratch place (files only looked at) is served as the database "~scratch": its copies, its series opened.
//   POST /_log                                 a line of the log (core/server/log.ts): a file per session in the settings
//   GET/POST /api/log                           folder's "logs", kept 7 days at first; the earlier sessions read, the days set
//   POST /api/databases/current {"name": …}        makes that database the current one (the chooser on Load / Save's
//                                                   face); kept in the settings
//   /api/manage/…                               Manage databases (step 3b): database/server/manage-api.ts lists them
//   /api/transfer/…                             Transfer between databases (step 3b): database/server/transfer-api.ts

import { jobsAnswer } from "./core/server/jobs.ts";
import { type ModulesFile, modulesAnswer, type NotRunning, readModules, type SwitchedOffStore, whatRuns } from "./core/server/modules.ts";
import { readCoreSettings, writeIconSize, writeLayout, writeLogDays, writeSplit, writeBackground3D, writeStartModule, writeSwitchedOff } from "./core/server/settings.ts";
import { layoutAnswer, type LayoutStore } from "./core/server/layout.ts";
import { appearanceAnswer, type AppearanceStore } from "./core/server/appearance.ts";
import { restartAnswer } from "./core/server/restart.ts";
import { macTrash, type Trash } from "./core/server/trash.ts";
import { settingsFile, settingsFolder } from "./core/server/settings-folder.ts";
import { carryDatabaseSettingsForward, databasesFolder, DEFAULT_DATABASES, readDatabaseSettings, stateFromSettings } from "./database/server/settings.ts";
import { carryLoadSaveSettingsForward, downloadsFolder, readLoadSaveSettings } from "./load-save/server/settings.ts";
import { clearStaleParts } from "./load-save/server/save-file.ts";
import { clearScratchLeftovers, dropScratch, dropScratchNow } from "./database/server/scratch.ts";
import { startBackground } from "./database/server/background.ts";
import { Addresses } from "./core/server/addresses.ts";
import { door, newPageKey, startKey, startLink } from "./core/server/door.ts";
import { claimLog, type LogDaysStore, newLogSession } from "./core/server/log.ts";
import { claimDatabase } from "./database/server/addresses.ts";
import { claimLoadSave } from "./load-save/server/addresses.ts";
import { claimSegmentations } from "./segmentations/server/addresses.ts";
import { claimAiSegmentations } from "./ai-segmentations/server/addresses.ts";
import { askWith as askAi } from "./ai-segmentations/server/asks.ts";
import { startImportJobIfOn } from "./ai-segmentations/server/import-switch.ts";
import { readAiSegmentationsSettings, writeAiSegmentationsSettings } from "./ai-segmentations/server/settings.ts";
import type { AiSegmentationsServerAsks } from "./ai-segmentations/server/declaration.ts";
import { readSegmentationsSettings, writeColorScheme } from "./segmentations/server/settings.ts";
import { offerSegmentations } from "./segmentations/server/offers.ts";
import type { SegmentationsServerOffers } from "./segmentations/server/declaration.ts";
import { Services } from "./core/services.ts";
import type { AppServices, Catalog } from "./catalog.ts";
import { offerDatabase } from "./database/server/offers.ts";
import { offerIo } from "./io/server/offers.ts";
import type { IoOffers } from "./io/server/declaration.ts";
import { askWith as askDatabase } from "./database/server/asks.ts";
import type { DatabaseAsks } from "./database/server/declaration.ts";
import type { DatabaseOffers } from "./database/server/declaration.ts";
import type { LoadSaveAsks } from "./load-save/server/declaration.ts";
import type { DatabaseState } from "./database/server/state.ts";

/** What the server is given: the database module's one state (where the databases are and which is current; the Trash,
 *  a stand-in in the tests), shared with its background work; the page's key (tests give one; otherwise a new random
 *  one); and where Save › As a file… writes (settings.ts downloadsFolder; tests give a folder of their own). */
export interface ServerPlaces {
  /** The port Albula listens on (the AI segmentations module: a haversack looked for there is Albula itself). */
  ownPort?: number;
  /** The database module's state; none when the module does not run (switched off). */
  databases?: DatabaseState;
  key?: string;
  downloads?: string;
  /** THE MODULES OF THIS START (core/server/modules.ts): the build's list, which run, and where those switched off are
   *  kept. None (the tests of single addresses): every module runs, and the list's addresses are not claimed. */
  modules?: { file: ModulesFile; running: { on: string[]; notRunning: NotRunning[] }; store: SwitchedOffStore };
  /** "RESTART NOW" (core/server/restart.ts; Ron, 2026-11-17, "A": in the same tab): this start's port and settings folder,
   *  whether the program that started it starts it again, and what a quit does. None: the address is not claimed. */
  restart?: Parameters<typeof restartAnswer>[0];
  /** THE VIEWS' LAYOUT IN THE SETTINGS FILE (core/server/layout.ts; step 5 piece 4d). None: the address is not claimed. */
  layout?: LayoutStore;
  /** HOW ALBULA LOOKS IN THE SETTINGS FILE (core/server/appearance.ts): the pictures' size. None: not claimed. */
  appearance?: AppearanceStore;
  /** THE DAYS THE LOG KEEPS, in the settings file (core/server/log.ts). None: kept in memory, 7 at first. */
  logDays?: LogDaysStore;
  /** THE MAC'S TRASH, THE CORE'S (core/server/trash.ts; Ron, 2026-11-17, 12:15, "A"): handed to the modules that put
   *  things there. None: the core's own (the tests give a stand-in, or the database module's state carries one). */
  trash?: Trash;
}

/** Albula's server, as one function of a request (the core's door, core/server/door.ts), with every module's addresses. */
export function handler(page: string, hosts: string[], places: ServerPlaces): (req: Request) => Promise<Response> {
  const key = places.key || newPageKey();
  return door(page, hosts, key, addresses(places));
}

/** THE START, ON THE DATABASE MODULE'S ONE STATE: its background work begun on `state`, and the server's answers made on
 *  the same object (completeness review 2026-11-16, finding 9: the background work once had a copy of its own, so a
 *  database listed during the session got no copy at quit). `startWork`: the background work (tests give a stand-in). */
export function startOn(state: DatabaseState | undefined, startWork: (state: DatabaseState) => () => Promise<void> = startBackground) {
  const stop = state ? startWork(state) : () => Promise.resolve();
  return { stop, handler: (page: string, hosts: string[], rest: Omit<ServerPlaces, "databases"> = {}) => handler(page, hosts, { ...rest, databases: state }) };
}

/** WHO ANSWERS WHAT (the table of addresses, core/server/addresses.ts): the core's own (the log), and each
 *  module's claims, made by the module (SERVER-CORE.md items 2 and 3). The scratch place of the scans only looked at is
 *  the database module's (database/server/scratch.ts), served under "~scratch" as any database's working copies. */
export function addresses(places: ServerPlaces): Addresses {
  const t = new Addresses();
  claimLog(t, places.logDays);
  // The core's one list of jobs (core/server/jobs.ts; Ron, 2026-11-17, "One job service in the core"): read by the page,
  // a stop asked only from Albula's own page with its key (the door).
  t.claim("the core (jobs)", "api/jobs", jobsAnswer);
  // The core's catalog of services (core/services.ts): each module posts what it offers others, by what it does,
  // with a poster, and asks with an asker limited to its declaration; no module is given the catalog itself.
  const services: AppServices = new Services<Catalog>();
  // ONLY THE MODULES THAT RUN (Ron, 2026-11-10/11: switched off in Settings, at the next start; core/server/modules.ts):
  // the others post nothing and claim no address; the page is told which run (api/modules).
  const m = places.modules;
  if (m) t.claim("the core (modules)", "api/modules", modulesAnswer(m.file, m.running, m.store, { restartable: places.restart?.restartable }));
  if (places.restart) t.claim("the core (restart)", "api/restart", restartAnswer(places.restart));
  if (places.layout) t.claim("the core (layout)", "api/layout", layoutAnswer(places.layout));
  if (places.appearance) t.claim("the core (appearance)", "api/appearance", appearanceAnswer(places.appearance));
  const runs = (id: string) => !m || m.running.on.includes(id);
  const notRunning = (id: string) => {
    const facts = m!.file.modules.find((x) => x.id === id);
    return { names: Object.keys(facts?.offers.server ?? {}), why: m!.running.notRunning.find((x) => x.id === id)?.why ?? "it is not in this build" };
  };
  const database = runs("database") ? places.databases : undefined;
  if (runs("database") && !database) throw new Error("The database module runs, but the server was given no state for it.");
  // Every module's offers posted, or said not started: `ready` takes nothing less than every service of the app's list
  // (the type check).
  services.ready({
    ...(database ? offerDatabase(services.posterFor<DatabaseOffers>("the database module"), database, askDatabase(services.askerFor<DatabaseAsks>())) : services.notStarted<DatabaseOffers>("the database module", notRunning("database").names, notRunning("database").why)),
    // THE I/O MODULE (Ron, 2026-11-22, 15:17, "Yes D"): format code, asked by any module.
    ...(runs("io") ? offerIo(services.posterFor<IoOffers>("the I/O module")) : services.notStarted<IoOffers>("the I/O module", notRunning("io").names, notRunning("io").why)),
    // THE SEGMENTATIONS MODULE (AI-AT-IMPORT-PLAN.md service 6): a network's structures named, colored and coded as the page
    // does it, in the color scheme kept in its part of the settings.
    ...(runs("segmentations") ? offerSegmentations(services.posterFor<SegmentationsServerOffers>("the Segmentations module"), async () => (await readSegmentationsSettings()).colorScheme)
      : services.notStarted<SegmentationsServerOffers>("the Segmentations module", notRunning("segmentations").names, notRunning("segmentations").why)),
  });
  // Databases asks the I/O module (its DICOM segmentation reader and writer, its pictures): never started without it (critic
  // 2026-11-22, qa/2026-11-22-io-module-first-step.md, finding 6: a module list without it was taken, and every request of
  // it failed).
  if (database && !runs("io")) throw new Error("The database module runs without the I/O module (Format repository) it needs.");
  // The segmentations' working copies are made in a program of their own (label-copies-maker.ts: the memory of the label
  // maps never enters this server).
  if (database) claimDatabase(t, database, askDatabase(services.askerFor<DatabaseAsks>()), { labelCopyMaker: new URL("./label-copies-maker.ts", import.meta.url) });
  // THE SEGMENTATIONS MODULE'S COLOR SCHEME (step 6 piece 4, third part), kept in its part of the settings file.
  if (runs("segmentations")) {
    claimSegmentations(t, { read: async () => (await readSegmentationsSettings()).colorScheme, write: async (n) => { await writeColorScheme(n); } });
  }  // The connection to haversack (2026-11-22, SCORES-PLAN.md piece 2); Albula's own port, so a haversack looked for there is
  // said to be Albula itself.
  if (runs("ai-segmentations")) {
    const ask = database ? askAi(services.askerFor<AiSegmentationsServerAsks>()) : undefined;
    claimAiSegmentations(t, places.ownPort, ask);
    // THE IMPORT JOB (AI-AT-IMPORT-PLAN.md steps 6 and 7): started when its switch is on (import-switch.ts); never where
    // Albula is tested, unless asked.
    if (ask && runs("segmentations")) void startImportJobIfOn(ask, { read: readAiSegmentationsSettings, write: writeAiSegmentationsSettings }, places.ownPort, database?.top).catch((e) => console.error(`The import job did not start: ${(e as Error).message}`));
  }

  if (runs("load-save")) {
    if (!database) throw new Error("Load / Save runs without the database module it needs.");
    // The Trash from the core, not the database module's (critic 2026-11-17, finding 5; Ron, 12:15, "A").
    claimLoadSave(t, services.askerFor<LoadSaveAsks>(), { downloads: places.downloads, trash: places.trash ?? macTrash });
  }
  return t;
}

if (import.meta.main) {
  const arg = (n: string) => { const i = Deno.args.indexOf(n); return i >= 0 ? Deno.args[i + 1] : undefined; };
  const page = arg("--page");
  if (!page) {
    console.error("Give the built page's folder: --page <folder>");
    Deno.exit(1);
  }
  // 8792 unless asked (Ron, 2026-11-22, 14:39: "ok to move to 8792"): 8790 is haversack's own default, so the two never
  // share a port by default (critic 2026-11-22, qa/2026-11-22-haversack-start.md, finding 3); the Dock's Albula uses 8792.
  const port = Number(arg("--port") ?? 8792);
  // THE SETTINGS, ALL READ BEFORE ANYTHING IS STARTED OR WRITTEN (critic 2026-11-17, qa/2026-11-17-settings-by-module.md
  // finding 6: a refused part stopped the server with a Deno error trace, after the page's key, the start link and the
  // background work were already made). Each module's part carried forward from the file of before 2026-11-17, once
  // (each module's own step; Ron, 2026-11-17 morning, "Each module owns its part of the settings file"), then read. A part
  // that cannot be read stops Albula here, said in plain words with what to do, and nothing else is begun.
  let databases: string | undefined, state: DatabaseState | undefined, downloadsSet: string | undefined;
  let modules: NonNullable<ServerPlaces["modules"]>;
  let file: ModulesFile;
  try {
    file = await readModules(page.replace(/\/+$/, ""));
  } catch (e) {
    console.error(`Albula cannot start: ${(e as Error).message}`);
    Deno.exit(1);
  }
  try {
    // THE MODULES, READ BEFORE ANY OF THEM RUNS (Ron, 2026-11-10: "every module ships a short declaration that Albula reads
    // before running any of its code"; core/server/modules.ts): the build's list of them, from their declarations, and
    // the core's part of the settings, which are switched off. A module switched off, or needing one that is, runs none
    // of its code: not its settings, not its addresses, not its work.
    const running = whatRuns(file, (await readCoreSettings()).off ?? []);
    modules = { file, running, store: { read: async () => (await readCoreSettings()).off ?? [], write: async (off) => { await writeSwitchedOff(off); } } };
    for (const n of running.notRunning) console.log(`Not started: ${n.title}, because ${n.why}.`);
    const runs = (id: string) => running.on.includes(id);
    // EVERY PART READ BEFORE ANY IS CARRIED FORWARD (2026-11-29, the database part's version 2): a part this Albula cannot
    // read stops it here with the file as it was, not after another part's step was written. (The Segmentations module's
    // part is read here for that alone: critic 2026-11-21, piece 4c, finding 3.)
    if (runs("database")) await readDatabaseSettings();
    if (runs("segmentations")) await readSegmentationsSettings();
    if (runs("ai-segmentations")) await readAiSegmentationsSettings();
    if (runs("load-save")) await readLoadSaveSettings();
    if (runs("database")) {
      await carryDatabaseSettingsForward();
      databases = await databasesFolder();
      // THE DATABASE MODULE'S ONE STATE (database/server/state.ts), shared by its answers, its services and its background
      // work, so a database added during the session is in its daily copies and its copies at quit.
      state = await stateFromSettings(databases); // its changes kept in the settings (database/server/settings.ts keepInSettings)
    }
    if (runs("load-save")) {
      await carryLoadSaveSettingsForward();
      downloadsSet = await downloadsFolder();
    }
  } catch (e) {
    console.error(`Albula cannot start. ${(e as Error).message} To start with the settings it reads, use the Albula that wrote them; or move the settings file (${settingsFile()}) to another place, and Albula starts with its defaults: the databases are then looked for in ${DEFAULT_DATABASES}, and those elsewhere stay where they are.`);
    Deno.exit(1);
  }
  // The database module's own work: daily copies of the record files, and a check after the converter changed.
  // A new session in the log; the sessions older than the days kept removed (core/server/log.ts; Ron, 2026-11-26).
  await newLogSession((await readCoreSettings()).logDays);
  const started = startOn(state);
  const stop = started.stop;
  // The scratch place goes however the server stops: Ctrl-C, a quit, or its Terminal window closed (SIGHUP); those left by
  // servers that are gone are removed at start.
  // (The scratch place is the database module's: nothing of it when that module does not run.)
  if (state) await clearScratchLeftovers();
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) Deno.addSignalListener(sig, () => { stop().then(() => state ? dropScratch() : undefined).finally(() => Deno.exit(0)); });
  if (state) globalThis.addEventListener("unload", () => dropScratchNow());
  // The page's key, printed in the start link (a browser not let in by it is served nothing).
  const key = await startKey(settingsFolder(), port);
  // DOWNLOADS ONLY IF THIS SERVER MAY WRITE THERE (critic 2026-11-14 afternoon, finding 5: one the build refused was used,
  // and the first save failed with Deno's own words): asked of Deno's limits, which the build made from the one list.
  let downloads: string | undefined = downloadsSet;
  if (downloads === undefined) { /* Load / Save does not run */ } else if ((await Deno.permissions.query({ name: "write", path: downloads })).state !== "granted") {
    console.log(`Save › As a file… cannot save: this server may not write in ${downloads}.`);
    downloads = undefined;
  } else await clearStaleParts(downloads);
  const link = await startLink(port, key);
  Deno.serve({ hostname: "127.0.0.1", port, onListen: () => console.log(`Albula version 2: ${link}${databases ? ` (databases in ${databases})` : ""}`) },
    started.handler(page.replace(/\/+$/, ""), [`127.0.0.1:${port}`, `localhost:${port}`], { key, downloads, modules, ownPort: port, layout: { read: async () => (await readCoreSettings()).layout, write: async (l) => { await writeLayout(l); }, readSplits: async () => (await readCoreSettings()).splits, writeSplit: async (l, at) => { await writeSplit(l, at); } },
      logDays: { read: async () => (await readCoreSettings()).logDays, write: async (n) => { await writeLogDays(n); } },
      appearance: { read: async () => (await readCoreSettings()).iconSize, write: async (n) => { await writeIconSize(n); }, readStart: async () => (await readCoreSettings()).startModule, writeStart: async (v) => { await writeStartModule(v); },
        readBackground: async () => (await readCoreSettings()).background3d, writeBackground: async (n) => { await writeBackground3D(n); } },
      // "Restart now": only when the program that started this server starts it again (build.ts --serve says so).
      restart: { port, folder: settingsFolder(), restartable: Deno.args.includes("--restartable"), stop: () => stop().then(() => state ? dropScratch() : undefined) } }));
}
