// The page's program (Albula version 2). It runs in the browser: it is type checked with the browser's types and
// WebGPU's, without Deno's (the build checks page code on its own). __BUILD_ID__ is put in by the build (esbuild
// --define); a bundle made any other way says "not stamped".
//
// Step 3a (2026-11-13): the window's frame (core/frame), today's default layout of views (core/views: Four-Up, three
// slice views and the 3D view), Load / Save (load-save/) and the Scenes module's In this scene list (scenes/), on the
// core and the database module. The modules are filed under today's headings, in today's order; the bar has today's
// Load / Save, find, before and after buttons.
// Imports in the new code are relative ("./x.ts"). The bare name "albula" in the repository's deno.jsonc is version 1's
// add-on interface (sdk/albula.ts), not this folder.

import { setSequencesRunning } from "../load-save/page/sequences-run.ts";
import { initDevice } from "../steve/render/device.ts";
import { watchGraphicsCard } from "../core/frame/gpu-lost.ts";
import { keepPageAwakeWhileHidden } from "../core/frame/keep-awake.ts";
import { Core } from "../core/core.ts";
import { workerUnpacker } from "../core/unpack.ts";
import { maximumMaskOf } from "../core/volume/max-mask.ts";
import { type DisplayData, SCAN, type ScanData, type SegmentationData, type SegmentationDisplayData, SERIES_INFO, SERIES_PLAYER, standardRegistry } from "../core/kinds.ts";
import { drawnMatches } from "../core/drawn.ts";
import { mountAppShell } from "../core/frame/frame.ts";
import { decorate, iconsOn, type IconName } from "../core/frame/pictures.ts";
import { mountViews } from "../core/views/views.ts";
import { startBackground3D } from "../core/views/three-d-background.ts";
import { firstPass, shownFirst } from "../core/views/scout-bars.ts";
import { type ProbeModuleRow, voxelAt } from "../core/probe.ts";
import { keepSplit, mountLayoutMenu, rememberedLayout, settingsLayout, settingsSplits } from "../core/views/layout-menu.ts";
import { mountLinkSwitches } from "../core/views/link-switches.ts";
import { mountIntersectionsMenu } from "../core/views/intersections-menu.ts";
import { applyLook, captureLook, type Look } from "../core/views/look.ts";
import { Keys } from "../core/keys.ts";
import { registerWelcome } from "./welcome.ts";
import { type ModuleNow, modulesNow } from "../core/modules.ts";
import { mountSettingsButton } from "../core/frame/settings-window.ts";
import { SettingsPlace } from "../core/settings-place.ts";
import { addSchemePage, startScheme } from "../segmentations/page/scheme.ts";
import { addShadingRow } from "../segmentations/page/shading-row.ts";
import { setShadingVersion, SHADINGS, shadingVersion } from "../segmentations/shared/anatomy/shading-versions.ts";
import { ThreeDSettingsPlace } from "../core/views/three-d-settings-place.ts";
import { startIconSize } from "../core/frame/icon-size.ts";
import { loadStartChoice } from "../core/frame/start-module.ts";
import { mountJobsIcon } from "../core/frame/jobs-icon.ts";
import { mountWarningsIcon } from "../core/frame/warnings-icon.ts";
import { Services } from "../core/services.ts";
import type { DeclaredOnPage, PageCatalog, PageServices } from "./catalog.ts";
import { offerDatabasePage } from "../database/page/offers.ts";
import type { DatabasePageOffers } from "../database/page/declaration.ts";
import { offerScenesPage } from "../scenes/page/offers.ts";
import type { ScenesPageOffers } from "../scenes/page/declaration.ts";
import { offerSegmentationsPage } from "../segmentations/page/offers.ts";
import type { SegmentationsPageOffers } from "../segmentations/page/declaration.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { registerSegmentationsPanel, SEGMENTATIONS } from "../segmentations/page/panel.ts";
import type { LoadSavePageAsks } from "../load-save/page/declaration.ts";
import type { AiSegmentationsPageAsks } from "../ai-segmentations/page/declaration.ts";
import { askWith as askAiSegmentations } from "../ai-segmentations/page/asks.ts";
import { registerAiSegmentationsPanel, shortLabel } from "../ai-segmentations/page/panel.ts";
import { listRuns as aiListRuns, startRun as aiStartRun } from "../ai-segmentations/page/requests.ts";
import { openResult as aiOpenResult } from "../ai-segmentations/page/open-result.ts";
import { dayOf, OpenScans } from "../scenes/page/open-scans.ts";
import type { StudyFacts } from "../core/views/row-heads.ts";
import { SceneControlPlace } from "../core/scene-control-place.ts";
import { registerScenesList, SCENES } from "../scenes/page/list.ts";
import { LOAD_SAVE, registerLoadSave } from "../load-save/page/face.ts";
import { ScanActions } from "../core/scan-actions.ts";
import { Probe } from "../core/probe.ts";
import { mountProbeBox } from "../core/frame/probe-box.ts";
import { takeWindowLevelDrag } from "../volumes/page/drag.ts";
import { registerWindowLevelPanel } from "../volumes/page/panel.ts";
import { ViewMenu } from "../core/view-menu.ts";
import { WINDOW_LEVEL_MENU, windowLevelMenu } from "../volumes/page/menu.ts";
import { VIEW_MENU_MODULES } from "./view-menu-modules.ts";
import type { VolumesPageAsks } from "../volumes/page/declaration.ts";
import type { VolumeRenderingPageAsks } from "../volume-rendering/page/declaration.ts";
import { registerVolumeRendering } from "../volume-rendering/page/register.ts";
import type { SequencesPageAsks } from "../sequences/page/declaration.ts";
import { makeFramesReady, SeriesMaker } from "../sequences/page/series-maker.ts";
import { SeriesPlayer } from "../sequences/page/player.ts";
import { mountTransport } from "../sequences/page/transport.ts";
import { registerSequencesPanel } from "../sequences/page/panel.ts";
import { isShownFrame, memberShown, shownMember } from "../core/series-info.ts";

declare const __BUILD_ID__: string;

/** The first acquisition of each series seen open this session (core/views/views.ts firstOf). */
const firstSeen = new Map<string, { timeSec: number; label: string }>();

export const BUILD_ID: string = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "not stamped";

// The build line (the build's own test runs this program against a stand-in that has this line alone).
const line = document.querySelector("#build");
if (line) line.textContent = `Build: ${BUILD_ID}`;

/** Today's module headings, in today's order; "" is the pinned top (version 1's app-shell GROUP_ORDER). */
const GROUP_ORDER = ["", "Data", "Display", "Segmentation", "Geometry"];

async function start(app: HTMLElement) {
  document.querySelector("#build")?.setAttribute("hidden", "");
  const shell = mountAppShell(app, { title: "Albula", build: BUILD_ID, groupOrder: GROUP_ORDER });
  // THE PICTURES' SIZE (Settings › Appearance; Ron, 2026-11-20): this browser's at once, the settings file's when it answers.
  void startIconSize();
  // The module to start in is the settings file's (core/frame/start-module.ts): asked now, waited for before the first
  // module is registered, below.
  const startKnown = loadStartChoice();
  // THE REMINDERS OF THE MOUSE AND KEYS (core/keys.ts; step 4 part 6; Ron, 2026-11-18: "the cheatsheet is a service that
  // modules and viewers should use"): the core's, made once; the views and each module's page half add their lines.
  const keys = new Keys();
  // THE APPLICATION'S OWN KEYS (the frame's, core/frame/frame.ts): listed in the Keyboard shortcuts window under "Albula",
  // first, as version 1's window listed its application keys.
  keys.add("Albula", "the frame", [
    { keys: "Ctrl+A", does: "select the text of the status line or the module panel", tip: "Selects all the text of the status line or of the module panel, whichever you clicked in last, so it can be copied" },
    { keys: "Ctrl+,", does: "open Settings", tip: "Opens the Settings window: which modules run, and Albula's other choices (version 1's key)" },
  ]);

  // THE MODULES THAT RUN (core/modules.ts; Ron, 2026-11-10/11: switched off in Settings, at the next start): only their
  // page halves are started. Not known (the server did not say): none is, and the status line says why.
  let running = new Set<string>();
  let listed: ModuleNow[] = [];
  try {
    listed = (await modulesNow()).modules;
    running = new Set(listed.filter((m) => m.runs).map((m) => m.id));
  } catch (e) {
    shell.setStatus(`${(e as Error).message} The modules are not started; open Albula again.`);
  }
  const runs = (id: string) => running.has(id);

  // THE TOOLBAR'S RIGHT END (Ron, 2026-11-17): Settings, a window (11:30, "A"), and the jobs icon at the very end (08:3x,
  // "a"; 08:58, "A"): the core's, whatever modules run.
  // MODULES' ROWS IN SETTINGS, THROUGH THE CORE (core/settings-place.ts; step 6 piece 4): filled below by the modules that run.
  const settingsPlace = new SettingsPlace();
  // The modules' lines in a 3D view's settings (core/views/three-d-settings-place.ts): filled by the modules below.
  const settings3D = new ThreeDSettingsPlace();
  mountSettingsButton(shell.toolbar, settingsPlace, () => shell.pickerPanels());
  mountJobsIcon(shell.toolbar);
  // What the picture does not show, one icon after the jobs icon (core/frame/warnings-icon.ts; Ron, 2026-11-25).
  mountWarningsIcon(shell.toolbar);

  // THE BAR WITH PICTURES (Ron, 2026-11-07/08: "Just a single load/save in the top menu bringing up the load save
  // module"): Load / Save before the module button; find, before and after after it.
  if (iconsOn()) {
    const barBtn = (name: IconName, word: string, tip: string, act: () => void) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "sl-tool sl-bar-ico"; b.textContent = word; b.title = tip;
      decorate(b, name, { only: true });
      b.addEventListener("click", act);
      return b;
    };
    // The frame's modules bar, through its functions (piece B1; review finding 11), not its class names.
    if (runs("load-save")) shell.modulesBar.beforePicker(barBtn("loadSave", "Load / Save", "Load / Save: open scans and scenes, choose the database, save what is on screen",
      () => void shell.showPanel(LOAD_SAVE)));
    const find = barBtn("findModule", "Find a module", "Find a module by name", () => shell.findModule());
    const back = barBtn("moduleBack", "The module before", "The module before", () => shell.moduleHistory.back());
    const fwd = barBtn("moduleForward", "The module after", "The module after", () => shell.moduleHistory.forward());
    shell.modulesBar.add(find, back, fwd);
    const paintHist = () => { const s = shell.moduleHistory.state(); back.disabled = !s.back; fwd.disabled = !s.forward; };
    shell.moduleHistory.onChange(paintHist);
    paintHist();
  }

  // THE WELCOME PANEL (page/welcome.ts; Ron, 2026-11-19), version 1's: registered first of the modules, so Albula opens on
  // it; another module follows only when one was chosen in Settings › Modules › "Startup module" (2026-11-25: none, a
  // module by name, or the one used last); its Keyboard shortcuts window collates the reminders. AFTER THE WAITS (the module list above,
  // the graphics card below), with the modules in one go, as version 1 registered them (critic 2026-11-19, rerun R5: registered before the waits, Welcome stood with
  // a Load data… that did nothing until the modules came, then gave way to the module reopened).
  let gpu;
  try {
    gpu = await initDevice();
  } catch (e) {
    shell.setStatus(`This window has no graphics card it can use (WebGPU): ${(e as Error).message}`);
    await startKnown;
    registerWelcome(shell, keys).refresh();
    return;
  }
  // The graphics card stopping is said, with Reload now (core/frame/gpu-lost.ts; version 1's).
  watchGraphicsCard(gpu.device, shell);
  // A MINIMIZED OR HIDDEN WINDOW KEEPS ITS STUDY (version 1's, carried 2026-12-12: core/frame/keep-awake.ts): silence
  // played while the page is hidden, so WebKit does not kill it after about four minutes; refused, said once.
  keepPageAwakeWhileHidden((why) => shell.setStatus(`Note: ${why}.`));
  await startKnown;
  const welcome = registerWelcome(shell, keys);
  // Helper threads that unpack a copy's pieces (core/unpack.ts), as many as the frozen app's (8), fewer on a smaller Mac.
  const unpack = workerUnpacker(new URL(`unpack-worker.js?build=${encodeURIComponent(BUILD_ID)}`, location.href),
    Math.max(2, Math.min(8, navigator.hardwareConcurrency || 8)));
  const core = new Core(standardRegistry(), { unpack, away: unpack.fingerprint });
  // The scans open now are the Scenes module's (scenes/page/open-scans.ts): none while it does not run.
  const open = runs("scenes") ? new OpenScans(core) : undefined;
  // The segmentations open now are the Segmentations module's (segmentations/page/open-segmentations.ts; step 6 piece 1):
  // none while it does not run. Each goes when its scan does (the core says when an entry goes).
  const segmentations = runs("segmentations") ? new OpenSegmentations(core) : undefined;
  let scenes: { refresh(): void } | undefined;
  // THE DATA PROBE (core/probe.ts; step 4 part 3b; Ron, 2026-11-17, 22:18 and 22:20): the core's, whatever modules run; its
  // box at the bottom of the module column, version 1's face. The modules add their rows to it as they come.
  const probe = new Probe(core);
  mountProbeBox(shell.sidebar, probe);
  // A SLICE VIEW'S RIGHT-CLICK MENU, THE CORE'S (core/view-menu.ts; step 4 part 3): the modules that run add their lines,
  // each listed in page/view-menu-modules.ts, which the build's test counts against the ceiling; the menu takes lines from
  // the listed modules alone.
  const viewMenu = new ViewMenu(VIEW_MENU_MODULES);
  // THE ASSEMBLER'S OWN TIMINGS in the session's log (piece B2): measured below, in this file, until piece B8 gives the stack
  // and its overlap to the Scenes module.
  shell.logTimings("the page's assembler", ["shown in the views", "the stack made again", "the overlap switched, on screen"]);
  /** When the Overlap switch was pressed, until its views show the stack made again (its time in the log). */
  let overlapAt: number | undefined;
  // THE 3D VIEWS' BACKGROUND FROM THE SETTINGS FILE (core/views/three-d-background.ts; piece A9), read before the views are
  // made, so the first 3D view starts with it.
  await startBackground3D();
  const views = mountViews(shell.main, (fn) => shell.onMainResize(fn), core, gpu, {
    // A series once, by its frame chosen (step 7 piece 1; STEP-7.md, "The lists").
    // The stacks too (one contrast run each, made for display: STACK-PLAN.md), after the scans opened.
    images: () => open ? [...open.list().filter((s) => isShownFrame(core, s.scan)), ...open.stacks()].map((s) => ({ scan: s.scan, display: s.display, name: open.nameOf(s.scan) })) : [],
    // The segmentations open now, drawn in every slice view (step 6 piece 2), in their drawing order (segmentations/page/open-segmentations.ts inDrawOrder).
    segmentations: () => segmentations ? segmentations.inDrawOrder().map((s) => ({ segmentation: s.segmentation, display: s.display })) : [],
    seriesOf: (scan) => scanOrStack(scan)?.series || undefined,
    // A segmentation drawn on its own pass's grid (the same size and place), that pass part of a stack: in 3D on the stack's
    // grid, its slices where the stack shows that pass (STACK-PLAN.md). A segmentation on another grid stays on its own.
    ontoOf: (segmentation) => {
      const seg = heldData<SegmentationData>(segmentation);
      const where = seg && open ? open.placeInStack(seg.scan) : undefined;
      const pass = where ? heldData<ScanData>(seg!.scan) : undefined, st = where ? heldData<ScanData>(where.stack) : undefined;
      if (!where || !pass || !st || pass.dims.some((d, i) => d !== seg!.dims[i]) || pass.ijkToRAS.some((v, i) => Math.abs(v - seg!.ijkToRAS[i]) > 1e-4)) return undefined;
      return { stack: where.stack, dims: [...st.dims] as [number, number, number], ijkToRAS: [...st.ijkToRAS], k0: where.k0, up: where.up, zlo: where.zlo, zhi: where.zhi, order: where.order,
        clip: [where.shown[0] / where.count, (where.shown[1] + 1) / where.count] as [number, number] };
    },
    // THE OVERLAP SWITCH, ONE PER ROW (Ron, 2026-12-11): the stack a view shows, made again with the other pass shown where
    // two overlap; every view that showed it is given the new one (stackViews above).
    overlapOf: (scan) => open?.overlapOf(scan),
    flipOverlap: (scan) => {
      const o = open?.overlapOf(scan);
      if (!o || !open) return;
      // HOW LONG IT TAKES (the plan asked for it measured, 2026-12-11): the stack's voxels made again, and until every view
      // that showed it has the new one and a frame has been drawn (the stack's views, below: the critic of 2026-12-11,
      // finding 9: two frames after the click said nothing of the views), each a line under Details in the log
      // (core/frame/frame.ts, the timings it takes).
      const t0 = performance.now();
      open.setOverlap(scan, o.overlap === "lower" ? "upper" : "lower");
      performance.measure("albula: the stack made again", { start: t0 });
      overlapAt = t0;
    },
    stackOf: (scan) => {
      const st = open?.stackOf(scan), s = st ? open?.stacks().find((x) => x.scan === st) : undefined;
      return s && open ? { scan: s.scan, display: s.display, name: open.nameOf(s.scan) } : undefined;
    },
    placeOf: (scan) => placeOfScan(scan),
    // THE HEADER OVER EACH ROW (Two Studies; mockups/row-header-2026-12-11.html, Ron 12-11 "build it as drawn"): the study's
    // date, time, description and patient as the database holds them, asked with where the series lies; a scan from a file
    // has none (its row says its name).
    studyOf: (scan) => {
      const s = scanOrStack(scan);
      if (!s?.series) return undefined;
      placeOfScan(scan);
      return places.get(`${s.database}|${s.series}`)?.facts;
    },
    // A series' acquisitions: its volumes that are acquisitions of their own (stage 1's kinds, core/zarr-copy.ts), or the
    // one volume of a series of one; not a localizer, not the frames of a series in time or a diffusion scan (code critic,
    // finding 6). Labeled as the copy keeps them (the scan time), else as the list does.
    // The first acquisition of a series, as first seen open: relative times keep counting from it when it is closed (critic
    // of 12-11, finding 1). Remembered for the session; a scene opened without it counts from its first open one.
    firstOf: (series) => {
      const ps = open ? open.list().filter((s) => s.series === series && s.timing?.kind === "acquisition" && s.timing.timeSec !== undefined) : [];
      const now = firstPass(ps.map((s) => ({ timeSec: s.timing!.timeSec, label: s.copyLabel || s.label })));
      const was = firstSeen.get(series);
      if (now && (!was || now.timeSec! < was.timeSec)) firstSeen.set(series, { timeSec: now.timeSec!, label: now.label });
      return firstSeen.get(series);
    },
    // A stack's passes are one entry, at its first pass's place: one bar on the scout (STACK-PLAN.md).
    passes: (series) => {
      if (!open) return [];
      const one = (s: ReturnType<typeof open.list>[number]) => ({ scan: s.scan, display: s.display, name: open.nameOf(s.scan), label: s.copyLabel || s.label, ...(s.timing?.timeSec !== undefined ? { timeSec: s.timing.timeSec } : {}) });
      const own = open.list().filter((s) => s.series === series && (s.timing?.kind === "acquisition" || s.volumes === 1)).sort((a, b) => a.volume - b.volume);
      const stacks = open.stacks().filter((t) => t.series === series);
      const out: (ReturnType<typeof one> & { parts?: { scan: string; label: string; timeSec?: number }[] })[] = [];
      for (const s of own) {
        const st = stacks.find((t) => t.stack?.of.includes(s.scan));
        if (!st) { out.push(one(s)); continue; }
        if (st.stack!.of[0] !== s.scan) continue;
        const parts = st.stack!.of.map((id) => own.find((x) => x.scan === id)).filter((x) => !!x).map((x) => ({ scan: x!.scan, label: x!.copyLabel || x!.label, ...(x!.timing?.timeSec !== undefined ? { timeSec: x!.timing.timeSec } : {}) }));
        out.push({ scan: st.scan, display: st.display, name: open.nameOf(st.scan), label: st.copyLabel || st.label, ...(parts[0]?.timeSec !== undefined ? { timeSec: parts[0].timeSec } : {}), parts });
      }
      return out;
    },
    onChange: () => scenes?.refresh(),
    onProblem: (t) => shell.setStatus(t),
    probe,
    menu: viewMenu,
    layout: (await settingsLayout()) ?? rememberedLayout(), // the settings file's (step 5 piece 4d), else this browser's
    // The dragged boundary between the views, per layout, kept beside the layout (2026-11-21, version 1's split.<id>).
    splits: await settingsSplits(),
    onSplit: (layout, at) => void keepSplit(layout, at).then((why) => { if (why) shell.setStatus(why); }),
    gearHost: shell.sidebar,
    settings3D,
    keys,
  });
  // WHERE EACH SERIES LIES (Two Studies, 2026-12-11; core/views/rows.ts): its frame of reference, else its study, asked of
  // the database module once a series and kept; its series until the answer comes, then the rows taken again.
  const places = new Map<string, { frame?: string; study?: string; facts?: StudyFacts } | null>();
  let askPlace: ((database: string, series: string) => ReturnType<PageCatalog["say where a series lies"]["run"]>) | undefined;
  /** An open scan or a stack, by its entry. */
  /** A scan's or a segmentation's data through a hold of a moment (core.peek gives only copy kinds). */
  function heldData<D>(id: string): Readonly<D> | undefined {
    const h = core.use<D>(id, "the page (a look)");
    if (!h) return undefined;
    try { return h.data; } finally { core.release(h.hold); }
  }
  function scanOrStack(scan: string) {
    return open?.list().find((x) => x.scan === scan) ?? open?.stacks().find((x) => x.scan === scan);
  }
  function placeOfScan(scan: string): { frame?: string; study?: string; series?: string } | undefined {
    const s = scanOrStack(scan);
    if (!s?.series) return undefined;
    const k = `${s.database}|${s.series}`;
    if (!places.has(k) && askPlace) {
      places.set(k, null);
      void askPlace(s.database, s.series).then((r) => {
        places.set(k, r.ok ? { ...(r.frameOfReference ? { frame: r.frameOfReference } : {}), ...(r.study ? { study: r.study } : {}),
          facts: { ...(r.study ? { study: r.study } : {}), ...(dayOf(r.studyDate) ? { date: dayOf(r.studyDate) } : {}), ...(r.studyTime ? { time: r.studyTime } : {}),
            ...(r.studyDescription ? { description: r.studyDescription } : {}), ...(r.patient ? { patient: r.patient } : {}) } } : { facts: {} });
        views.placesChanged();
      }).catch(() => { places.set(k, { facts: {} }); views.placesChanged(); }); // no answer: "date not known", not waiting for ever (code critic, finding 3)
    }
    const p = places.get(k);
    return { ...(p?.frame ? { frame: p.frame } : {}), ...(p?.study ? { study: p.study } : {}), series: `${s.database}|${s.series}` };
  }
  // THE LAYOUT MENU (step 4 part 5): the core's, at the start of the toolbar's right end.
  // The two link switches right after the layout button (Ron, 2026-12-12; core/views/link-switches.ts).
  mountLinkSwitches(shell, views, mountLayoutMenu(shell, views));
  // THE SLICE INTERSECTIONS MENU (step 4 part 6): Slicer's Interaction, Translate and Rotate, and the slice views' mouse and
  // keys; before the layout menu.
  mountIntersectionsMenu(shell, views, keys);
  // THE PAGE'S CATALOG OF SERVICES (core/services.ts, page/catalog.ts; Ron, 2026-11-17 morning, "The page halves also
  // reach other modules only through the core": "A"): each module's page half that runs posts what it offers; one that
  // does not is said not started, with its reason; a module that asks is given an asker, never the catalog.
  const services: PageServices = new Services<PageCatalog>();
  const notStarted = (id: string) => {
    const m = listed.find((x) => x.id === id);
    return { names: m?.pageOffers ?? [], why: m?.why ?? "Albula could not say which modules run" };
  };
  services.ready({
    ...(runs("database") ? offerDatabasePage(services.posterFor<DatabasePageOffers>("the database module"), { unpack, timings: (names) => shell.logTimings("the database module", names) })
      : services.notStarted<DatabasePageOffers>("the database module", notStarted("database").names, notStarted("database").why)),
    ...(open ? offerScenesPage(services.posterFor<ScenesPageOffers>("the Scenes module"), open)
      : services.notStarted<ScenesPageOffers>("the Scenes module", notStarted("scenes").names, notStarted("scenes").why)),
    ...(segmentations ? offerSegmentationsPage(services.posterFor<SegmentationsPageOffers>("the Segmentations module"), segmentations)
      : services.notStarted<SegmentationsPageOffers>("the Segmentations module", notStarted("segmentations").names, notStarted("segmentations").why)),
  });

  // A SERIES IN TIME HELD AS ONE (step 7 piece 1; STEP-7.md): the Sequences module, when it runs, makes each whole series'
  // information in the core as the list of open scans says it is open. Made first of the list's listeners, so the lists
  // that draw in the same notice find it (they draw again when a series' information is added or let go: R6-2).
  // Where a series lies, when the database module runs (above; Two Studies).
  if (runs("database")) askPlace = services.askerFor<DeclaredOnPage<{ "say where a series lies": 2 }>>()("say where a series lies", 2);
  const sequencesAsk = services.askerFor<SequencesPageAsks>();
  // Load / Save opens and saves a scene's sequence members when the Sequences module runs (step 7 piece 6).
  setSequencesRunning(runs("sequences"));
  const _seriesMaker = runs("sequences") && open ? new SeriesMaker(core, sequencesAsk("the scans open now", 7)(),
    // The scanner's pictures of a series (piece 3), when the database module runs.
    runs("database") ? sequencesAsk("read the pictures that document a series", 1) : undefined, (t) => shell.setStatus(t),
    // The segmentations' folded groups, one grouping on every frame (2026-11-27), when the Segmentations module runs.
    runs("segmentations") ? sequencesAsk("the segmentations open now", 13)() : undefined) : undefined;

  // WINDOW AND LEVEL WITH THE MOUSE (step 4; Ron, 2026-11-17, 13:17, "A"): the Window / Level module, when it runs, takes
  // every slice view's plain left-drag.
  // (What gives it back is kept: nothing gives it back today; a placing mode will take the drag over it and hand it back.)
  const _windowLevelLetGo = runs("volumes") ? takeWindowLevelDrag(core, views) : undefined;

  // A STACK LET GO (one of its passes closed: STACK-PLAN.md): the views that showed it are noted before they let go, and
  // given the stack made again from the passes left, else the first pass left (code critic of 2026-12-11, finding 3: they
  // went blank).
  const stackViews = new Map<string, { cells: string[]; of: string[] }>();
  open?.onClosing((scan) => {
    const st = open.stacks().find((t) => t.scan === scan);
    // The views the layout keeps hidden too (Two Studies, Simple: its row's coronal and sagittal; the critic of 2026-12-16, finding 3).
    const cells = st ? views.keptCells().filter((c) => c.kind === "slice" && views.shown(c.name) === scan).map((c) => c.name) : [];
    if (st && cells.length) stackViews.set(scan, { cells, of: st.stack!.of });
  });
  open?.onChange(() => {
    for (const [old, was] of [...stackViews]) {
      const left = open.list().filter((s) => was.of.includes(s.scan));
      // Made again from the same passes (the overlap switched) or from those left; else, still closing, wait for the end.
      const again = open.stacks().find((t) => t.stack!.of.every((x) => was.of.includes(x)));
      if (!again && left.length === was.of.length) continue;
      stackViews.delete(old);
      const next = again ?? left[0];
      if (!next) continue;
      const showing = was.cells.filter((cell) => !views.shown(cell)).map((cell) => views.show(cell, { scan: next.scan, display: next.display, name: open.nameOf(next.scan) }));
      // The Overlap switch's time: until its views have the new stack and the next frame is drawn.
      const t0 = overlapAt;
      overlapAt = undefined;
      if (t0 !== undefined && again) void Promise.all(showing).then(() => requestAnimationFrame(() => performance.measure("albula: the overlap switched, on screen", { start: t0 })));
    }
  });
  // SEGMENTATIONS OFF IN THE CROSS SECTIONS (Ron, 2026-12-11 in Two Studies; 2026-12-12 in every layout, lymph nodes
  // excepted): the Segmentations module's own default (open-segmentations.ts); the page adds no condition.
  // A scan being closed: every view showing it lets go first.
  open?.onClosing((scan) => views.forget(scan));
  // A scan renamed: the slice views' corners say its new name (core/views/corner-names.ts).
  open?.onChange(() => views.namesChanged());
  // The stacks changed (made or let go with their passes): the rows and the 3D grids taken again (STACK-PLAN.md).
  let stacksBefore = "";
  open?.onChange(() => {
    const now = open.stacks().map((t) => t.scan).join(",");
    if (now !== stacksBefore) { stacksBefore = now; views.segmentationsChanged(); views.placesChanged(); }
  });
  // A segmentation opened or closed: the views take the list again; one being closed: they let go of it first.
  segmentations?.onChange(() => views.segmentationsChanged());
  segmentations?.onClosing((s) => views.forgetSegmentation(s));
  // The data probe names the structure under the pointer in each segmentation shown (step 6 piece 2).
  if (segmentations) probe.addRows("the Segmentations module", (at) => segmentations.probeRows(at.ras, at.drawn));
  // A STACK UNDER THE POINTER (STACK-PLAN.md): which acquisition the voxel came from, and its voxel in that acquisition's own
  // grid (critic of the stack plan, finding 12).
  if (open) probe.addRows("the Scenes module", (at) => at.images.flatMap((im) => {
    const st = open.stacks().find((t) => t.scan === im.scan);
    const d = st ? heldData<ScanData>(st.scan) : undefined;
    const ijk = d ? voxelAt(d.ijkToRAS, d.dims, at.ras) : undefined;
    const p = st && ijk ? open.passAt(st.scan, ijk[2]) : undefined;
    const pass = p ? open.list().find((x) => x.scan === p.scan) : undefined;
    return pass && ijk ? [{ text: `From the acquisition ${pass.copyLabel || pass.label}`, source: open.nameOf(pass.scan), ijk: [ijk[0], ijk[1], p!.k] as [number, number, number] }] : [];
  }));

  // A PET SCAN'S SUV UNDER THE POINTER (PET-CT-PLAN.md piece 4; the Scenes module's SUV until the PET module exists,
  // scenes/shared/suv.ts): its value times the scan's factor, "4.21 SUV (body weight)"; without SUV, why, dimmed. A scan of
  // another kind adds nothing.
  if (open) probe.addRows("the Scenes module (SUV)", (at) => at.images.flatMap((im): ProbeModuleRow[] => { const r = open.suvRow(im.scan, at.ras, im.name); return r ? [r] : []; }));

  // What was opened is shown: the first volume of what came, in every slice view (today's load); of a series of scouts the
  // frontal one (Ron, 2026-12-11, "frontal/coronal for both, if available": the files' order gave study 1 its frontal
  // scout and study 2 its lateral).
  // SEVERAL SERIES LOADED AT ONCE INTO A LAYOUT OF ROWS (`each`, a load from the database window; seen 2026-12-11, 17:31:
  // a study's scout and its CT ticked together in Two Studies showed the scout alone, the lateral one): each series is
  // shown, its first volume (a scout series' frontal picture), the scans before the scouts, so a scout finds the row of
  // its study. In a layout of one row, and at a scene's opening (its look places the views), the first only, as before.
  const shown = async (scans: { scan: string; display: string; database?: string; series?: string }[], each = false) => {
    const t = performance.now();
    const withGrid = (l: typeof scans) => l.map((s) => { const d = heldData<ScanData>(s.scan); return { ...s, dims: d?.dims ?? [], ijkToRAS: d?.ijkToRAS ?? [] }; });
    const firstOf = (l: typeof scans) => { const g = withGrid(l); return g.every((x) => x.dims.length) ? shownFirst(g) : l[0]; };
    const groups = new Map<string, typeof scans>();
    for (const s of scans) { const k = `${s.database ?? ""}|${s.series ?? s.scan}`; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(s); }
    const rows = new Set(views.cells().map((c) => c.group ?? 0)).size > 1;
    const lists = [...groups.values()];
    const picture = (l: typeof scans) => withGrid(l).every((x) => x.dims.some((d) => d === 1));
    // Otherwise the first series' own first volume (its frontal picture, were it a scout series: the critic of 2026-12-11,
    // finding 3: judged over everything opened, a scout ticked with a scan showed the lateral).
    // The pictures (scouts) one per study, its frontal one first (Ron, 2026-12-11: "frontal/coronal for both"): a study whose
    // localizers are two series of one picture each (Siemens: "LOC", one front, one side) showed its side picture and then
    // put the front one everywhere (2026-12-12, PD-1-Lung-00016; TRACKING-LIST 88).
    // Where each series lies is asked of the database (placeOfScan); waited for here, at most 3 s, so the scouts and scans
    // go to their own study's row: unknown, a localizer had no row and went everywhere (TRACKING-LIST 88).
    if (each && rows) {
      for (const sc of scans) placeOfScan(sc.scan);
      const known = () => scans.every((sc) => { const x = scanOrStack(sc.scan); return !x?.series || places.get(`${x.database}|${x.series}`) !== null; });
      for (let waited = 0; !known() && waited < 3000; waited += 50) await new Promise((r) => setTimeout(r, 50));
    }
    const studyOf = (l: typeof scans) => (l[0] && placeOfScan(l[0].scan)?.study) ?? `${l[0]?.database ?? ""}|${l[0]?.series ?? l[0]?.scan}`;
    const pictures = new Map<string, typeof scans>();
    for (const l of lists.filter(picture)) { const k = studyOf(l); pictures.set(k, [...(pictures.get(k) ?? []), ...l]); }
    const order = each && rows && lists.length > 1 ? [...lists.filter((l) => !picture(l)), ...pictures.values()] : [lists[0] ?? []];
    for (const l of order) {
      const first = firstOf(l);
      if (first && open) await views.showEverywhere({ scan: first.scan, display: first.display, name: open.nameOf(first.scan) });
    }
    performance.measure?.("albula: shown in the views", { start: t, end: performance.now() });
  };
  // ACTIONS ON OPEN SCANS, THROUGH THE CORE (core/scan-actions.ts; Ron, 2026-11-17, 12:15, "A"): the modules that run add
  // theirs, and the list of open scans shows them; no module is handed another's.
  const actions = new ScanActions();
  // HOW A SAVED SCENE WAS SHOWN, PUT BACK (step 5 piece 3b): through the core, one line in the record per change.
  // The scene's shading too, when it says one and the Segmentations module runs (the module's; step 6 piece 3b-2a).
  // A shading this Albula does not have (a scene from a newer one) is not put back, and that is said; the scene keeps
  // its number at a save (the critic of 2026-11-24, the settings' part 1, finding 4).
  const present = async (look: Look & { shadingVersion?: number }) => {
    const known = typeof look.shadingVersion === "number" && SHADINGS.some((s) => s.version === look.shadingVersion);
    if (segmentations && known) setShadingVersion(look.shadingVersion!);
    // A STACK PUT BACK (STACK-PLAN.md; critic of the plan, finding 3): a scene keeps a view that showed a stack as its first
    // pass (below, at a save); a pass of a stack is shown as its stack again, as when it was
    // opened, in every layout (Ron, 2026-12-11). The overlap choice is not kept yet.
    const asStack = (id: string | null | undefined) => id && open ? open.stacks().find((t) => t.stack?.of[0] === id)?.scan ?? id : id;
    const shownLook: Look = { ...look, views: look.views.map((v) => ({ ...v, ...(v.background ? { background: asStack(v.background)! } : {}), ...(v.overlay ? { overlay: asStack(v.overlay) } : {}) })) };
    const images = open ? [...open.list(), ...open.stacks()].map((s) => ({ scan: s.scan, display: s.display, name: open.nameOf(s.scan) })) : [];
    const missed = await applyLook(views, core, shownLook, images, "a scene opened");
    // The scene's own order of the rows (Two Studies): not the newest on top of a study opened before it.
    views.putRowsInOrder();
    if (segmentations && typeof look.shadingVersion === "number" && !known) missed.push(`its shading (version ${look.shadingVersion}, from a newer Albula)`);
    return missed;
  };
  // WHAT IS ON SCREEN, FOR A SAVE (step 5 piece 4): read through the core.
  // A view showing a stack is kept as showing its first pass (a stack is made for display, never saved); its window and
  // level are that pass's already (STACK-PLAN.md).
  const capture = () => {
    const look = captureLook(views, core, open ? open.list().map((s) => s.display) : []);
    const passOf = (id: string | null | undefined) => id && open ? open.stacks().find((t) => t.scan === id)?.stack?.of[0] ?? id : id;
    look.views = look.views.map((v) => ({ ...v, ...(v.background ? { background: passOf(v.background)! } : {}), ...(v.overlay ? { overlay: passOf(v.overlay)! } : {}) }));
    // THE ORDER OF THE ROWS AS SEEN (Two Studies, newest on top): a view is saved under the name of the place it is drawn in,
    // so the scene opens as it was seen (views.shownRowName).
    look.views = look.views.map((v) => ({ ...v, cell: views.shownRowName(v.cell) }));
    look.cameras = look.cameras.map((c) => ({ ...c, cell: views.shownRowName(c.cell) }));
    return { ...look, ...(segmentations ? { shadingVersion: shadingVersion(), shadingsKnown: SHADINGS.map((s) => s.version) } : {}) };
  };
  // THE SCENE CONTROL, THROUGH THE CORE (core/scene-control-place.ts; step 5 piece 4b): Load / Save fills the place; the
  // toolbar's middle shows it in version 1's Scene zone (its tint "a different meaning", Ron, 2026-09-25), and so does the
  // Scenes module. Nothing is shown when Load / Save does not run.
  const sceneControls = new SceneControlPlace();
  // ACTIONS ON OPEN SEGMENTATIONS, THROUGH THE CORE (step 6 piece 4; as on scans): the Segmentations module adds Remove from
  // scene, Load / Save its Save to DICOM (piece 4c-2); the Scenes list's rows, the Segmentations ⋯ and the AI notice show them.
  const segmentationActions = new ScanActions("segmentations");
  if (open && runs("load-save")) registerLoadSave(shell, { ask: services.askerFor<LoadSavePageAsks>(), actions, shown, present, capture, picture: (o) => views.picture(o), producer: `Albula version 2, build ${BUILD_ID}`, dropTarget: shell.main, listModule: SCENES, ...(segmentations ? { segmentationsModule: SEGMENTATIONS, segmentationActions } : {}), keys, sceneControls, shownNow: (id) => memberShown(core, id), shownMemberOf: (id) => shownMember(core, id) });
  const zone = shell.sceneZone; // the frame's, through its function (piece B1)
  const barControl = sceneControls.make();
  if (barControl) { zone.classList.add("sl-scene-zone"); zone.prepend(barControl); }
  // THE TRANSPORT (step 7 piece 2; version 1's, in the Scene zone after the scene control): the Sequences module's player of
  // a series in time, in every module, whenever one is open.
  const seriesPlayer = _seriesMaker ? new SeriesPlayer(core, (info, frame) => _seriesMaker.beforeFrame(info, frame)) : undefined;
  // SEGMENTATIONS IN TIME (step 7 piece 4): at a step, or when a segmentation joins or leaves a series, the views take the
  // segmentations again (only the member for the frame shown is drawn: open-segmentations.ts inDrawOrder).
  if (_seriesMaker) {
    core.watchAppearance((id) => { if (core.listOf(SERIES_PLAYER.name).some((e) => e.id === id)) views.segmentationsChanged(); });
    // After the notice (a microtask): the reader's cache, told after this listener, is dropped first (the critic of piece 4,
    // finding 6: the views took a list with members not on screen, and their labels went to the card).
    core.onChanged((_id, kind) => { if (kind === SERIES_INFO.name) queueMicrotask(() => views.segmentationsChanged()); });
    // EVERY FRAME OF A SERIES THAT PLAYS READY ON THE CARD BEFORE THE FIRST PLAY: the Sequences module's own (sequences/page/
    // series-maker.ts makeFramesReady; CORE-DESIGN-PLAN.md, seventh draft, piece B4), given the views' prepare and the status line.
    makeFramesReady(core, (frames, step) => views.prepare(frames, step), (t) => shell.setStatus(t));
  }
  if (seriesPlayer) mountTransport(zone, core, seriesPlayer);
  // THE SEQUENCES PANEL (step 7 piece 3; version 1's): the list of what is in time, its pictures, the value over time.
  if (seriesPlayer && _seriesMaker) registerSequencesPanel(shell, { core, player: seriesPlayer, maker: _seriesMaker, probe });
  // AI SEGMENTATIONS' PAGE HALF (piece 3b, 2026-11-22): given its asker; its panel (piece 3c) is registered below.
  if (runs("ai-segmentations")) askAiSegmentations(services.askerFor<AiSegmentationsPageAsks>());
  if (segmentations) {
    // The color scheme, on the module's own Settings page (step 6 piece 4, third part), read before a segmentation can open
    // (critic 2026-11-21, piece 4c, finding 7).
    addSchemePage(settingsPlace, "the Segmentations module");
    // How each tissue takes the light: the module's line in the 3D view's settings (step 6 piece 3b-2a).
    addShadingRow(settings3D, "the Segmentations module");
    // NO "ANATOMY IN 3D" CHOICE SINCE 2026-11-27, EVENING (Ron: "yes. go back to v1"): AI results are made smooth by the
    // segmentation server, as version 1's were, and 3D draws every segmentation one way, as version 1 did. The network's
    // scores and their reading were taken out on 2026-11-28 (Ron: "decision A"; SCORES-PLAN.md, "Taken out").
    await startScheme((t) => shell.setStatus(t));
    // WHAT MERGE ASKS OF THE PAGE (step 6 piece 6): the scan's short label for the result's name (version 1 named it after
    // the volume's own short name; the Segmentations module asks no other module, so the page gives it, the AI results'
    // label); for the review of the pairs, the core's views, the module column hidden, its bar above the views (version 1's
    // place: before the window's body).
    const mergeHost = {
      scanLabel: (scan: string) => { const s = open?.list().find((x) => x.scan === scan); return s ? shortLabel(s) : ""; },
      views, setModulesShown: (shown: boolean) => shell.setSidebarVisible(shown),
      addBar: (bar: HTMLElement) => shell.addBarAboveViews(bar), // the frame's function (piece B1)
    };
    // The panel registers its own Remove from scene (segmentations/page/panel.ts addRemoveFromScene; piece B3).
    registerSegmentationsPanel(shell, segmentations, segmentationActions, mergeHost);
  }
  if (open) scenes = registerScenesList(shell, open, views, {
    // The core for the segmentation rows and In 3D, only while the Segmentations module runs (critic 2026-11-21, piece 4a,
    // finding 16: In 3D said to open a scene for a segmentation that would not open).
    actions, sceneControls, ...(segmentations ? { core, segmentationActions } : {}),
    howToOpen: runs("load-save") ? "Load / Save opens scans: Database… or Files…." : undefined,
  });
  // THE WINDOW / LEVEL PANEL (step 4, part 2a), after Load / Save and Scenes: the frame opens the first panel registered
  // when nothing was open before, which is Welcome (above). The scans open are asked of Scenes through the page's
  // catalog.
  // Its line on the slice views' right-click menu: the panel's own Auto and presets (step 4 part 3).
  if (runs("volumes") && open) {
    const choices = registerWindowLevelPanel(shell, { core, views, ask: services.askerFor<VolumesPageAsks>(), keys });
    viewMenu.add(WINDOW_LEVEL_MENU.owner, windowLevelMenu(choices));
  }
  // VOLUME RENDERING (2026-12-16; version 1's module, VOLUME-RENDERING-PORT.md): its one registration file, given its asker
  // (it asks Scenes for the scans open now); after Window / Level in the Display heading.
  if (runs("volume-rendering") && open) registerVolumeRendering(shell, { core, ask: services.askerFor<VolumeRenderingPageAsks>(), keys });
  // THE AI SEGMENTATIONS PANEL (piece 3c, 2026-11-22): it asks Scenes for the scans open now and opens its results through
  // Segmentations, so it is shown only where both run.
  if (runs("ai-segmentations") && open && segmentations) registerAiSegmentationsPanel(shell, segmentationActions, core);
  // The modules are registered: Welcome lists what they can do.
  welcome.refresh();
  // FOR THE CHECK OF THE FACE IN THE APP'S OWN WEBKIT (STEP-3.md, "How it is tested"; tools/webkit-face.ts), only when
  // the address asks for it (?check): what each slice view drew, against the voxels through the window and level
  // (core/drawn.ts, the same check as the memory test's). Most read only; the AI hooks below start a run and open a
  // result. Beside the face's check, the critics' scripts in qa/ use them (the record, the ledger, the 3D timing).
  if (new URLSearchParams(location.search).has("check")) {
    // The core's record and its ledger of memory, read only (step 7 piece 7: a play is one line; the frames on the card).
    (globalThis as unknown as Record<string, unknown>).__albulaRecord = () => core.record().map((r) => ({ seq: r.seq, by: r.by, id: r.id, what: r.what }));
    (globalThis as unknown as Record<string, unknown>).__albulaLedger = () => core.ledger();
    (globalThis as unknown as Record<string, unknown>).__albulaSolidBytes = () => views.solidBytes();
    // The window and level a view's scan is shown with, as the core holds them (step 4: the face test drags in WebKit).
    (globalThis as unknown as Record<string, unknown>).__albulaDisplay = (cell: string, layer: "B" | "F" = "B") => {
      const scan = layer === "F" ? views.overlay(cell) : views.shown(cell);
      const display = scan ? scanOrStack(scan)?.display : undefined;
      const w = display ? core.use<DisplayData>(display, "face-check") : undefined;
      try { return w ? { window: w.data.window, level: w.data.level } : null; } finally { if (w) core.release(w.hold); }
    };
    // THE SEGMENTATIONS HELD (step 6 piece 1): each one's name, its scan's name, its structures, and the voxels its label maps
    // mark, as the core holds them, with how it is shown. Reads only, through holds of the check's own.
    (globalThis as unknown as Record<string, unknown>).__albulaSegmentations = () => (segmentations?.list() ?? []).map((s) => {
      const g = core.use<SegmentationData>(s.segmentation, "face-check"), d = core.use<SegmentationDisplayData>(s.display, "face-check");
      try {
        let marked = 0;
        for (const l of g?.data.layers ?? []) for (let i = 0; i < l.length; i++) if (l[i]) marked++;
        return { name: core.nameOf(s.segmentation), scan: core.nameOf(s.scan), structures: g?.data.structures.length, names: s.structures.map((x) => [x.value, x.name, x.kept.structure ?? null]), folded: Array.isArray(s.kept.mergedGroups) ? (s.kept.mergedGroups as { labels: number[] }[]).map((g) => g.labels) : [], layers: g?.data.layers.length, marked, dims: g?.data.dims, display: d?.data, kept: Object.keys(s.kept) };
      } finally {
        if (g) core.release(g.hold);
        if (d) core.release(d.hold);
      }
    });
    // Where a slice view looks, as the core keeps it (step 4 part 4: the face test pans and zooms in WebKit).
    (globalThis as unknown as Record<string, unknown>).__albulaPlace = (cell: string) => views.place(cell) ?? null;
    // The scan a slice view shows (none: null), shown or hidden (TRACKING-LIST 107: the two Two Studies layouts switched).
    (globalThis as unknown as Record<string, unknown>).__albulaShown = (cell: string) => views.shown(cell) ?? null;
    // What each scan's projection is asked to leave out (core/volume/max-mask.ts), for the organ-uptake checks.
    (globalThis as unknown as Record<string, unknown>).__albulaMaskAsks = () => core.listOf(SCAN.name).map((e) => ({ scan: e.name, ask: maximumMaskOf(core, e.id) ?? null })).filter((x) => x.ask);
    // Where a 3D view's camera is, as the core keeps it (step 4 part 5e).
    (globalThis as unknown as Record<string, unknown>).__albulaCamera = (cell: string) => views.camera(cell) ?? null;
    // The views as they are now, the slices with them, as a picture (the scene's picture, views.picture; 480 pixels on its
    // long side): a check of what is on screen, as a data address (2026-11-26, Merge's review).
    (globalThis as unknown as Record<string, unknown>).__albulaPicture = async () => {
      const b = await views.picture({ slices: true });
      return b ? await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(b); }) : null;
    };
    // How a 3D view shows what it shows, as the core keeps it (step 6 piece 3b-2a: its look, its background).
    (globalThis as unknown as Record<string, unknown>).__albulaSettings3D = (cell: string) => views.settings3D(cell) ?? null;
    // The first 3D view's drawing time, measured (2026-11-22: the scores' cost, in WebKit and in Chromium).
    (globalThis as unknown as Record<string, unknown>).__albulaTime3D = (n = 30) => views.time3D(n);
    // AI SEGMENTATIONS (piece 3b): a run started and a result opened without the panel, for the critics' scripts.
    if (runs("ai-segmentations")) {
      (globalThis as unknown as Record<string, unknown>).__albulaAiRun = (o: Parameters<typeof aiStartRun>[0]) => aiStartRun(o);
      (globalThis as unknown as Record<string, unknown>).__albulaAiOpen = async (run: string) => {
        const r = (await aiListRuns()).find((x) => x.run === run);
        return r ? await aiOpenResult(r) : { ok: false, why: "no such run" };
      };
    }
    // A slice view's plane normal (step 4 part 5c: the crosshair check compares a slice position with the point under the
    // pointer along it, sign and all).
    (globalThis as unknown as Record<string, unknown>).__albulaNormal = (cell: string) => views.sliceView(cell)?.normal() ?? null;
    // A voxel of a view's scan, as the core holds it: its stored value, where its center is in the patient, and half the
    // voxel's diagonal (step 4 part 3b: the face test checks the data probe against it, without the probe's own math).
    (globalThis as unknown as Record<string, unknown>).__albulaVoxel = (cell: string, ijk: number[]) => {
      const scan = views.shown(cell);
      const d = scan ? core.use<ScanData>(scan, "face-check") : undefined;
      try {
        if (!d) return null;
        const m = d.data.ijkToRAS, [i, j, k] = ijk, [nx, ny] = d.data.dims;
        const ras = [0, 1, 2].map((r) => m[r * 4] * i + m[r * 4 + 1] * j + m[r * 4 + 2] * k + m[r * 4 + 3]);
        const half = 0.5 * Math.hypot(...[0, 1, 2].map((c) => Math.hypot(m[c], m[4 + c], m[8 + c])));
        return { value: d.data.voxels[(k * ny + j) * nx + i], ras, half };
      } finally {
        if (d) core.release(d.hold);
      }
    };
    (globalThis as unknown as Record<string, unknown>).__albulaDrawn = () => Promise.all(views.cells().filter((c) => c.kind === "slice").map(async (c) => {
      const scan = views.shown(c.name), view = views.sliceView(c.name);
      const display = scan ? scanOrStack(scan)?.display : undefined;
      // A hold of the check's own for the time of the check, let go after (core.use, core.release).
      const d = scan ? core.use<ScanData>(scan, "face-check") : undefined, w = display ? core.use<DisplayData>(display, "face-check") : undefined;
      try {
        if (!view || !d || !w) return { cell: c.name, shown: false };
        return { cell: c.name, shown: true, ...(await drawnMatches(view, d.data, w.data)) };
      } finally {
        if (d) core.release(d.hold);
        if (w) core.release(w.hold);
      }
    }));
  }
}

const app = document.querySelector<HTMLElement>("#app");
if (app) start(app).catch((e) => { console.error(e); const s = document.querySelector(".sl-status"); if (s) s.textContent = `Albula did not start: ${(e as Error).message}`; });
