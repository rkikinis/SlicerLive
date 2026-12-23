// THE AI SEGMENTATIONS PANEL (piece 3c, 2026-11-22; SCORES-PLAN.md "Piece 3c, the panel"; Ron, 21:07: "For all of task 3:
// v1 was fine. The primary objective is full adaptation to the new core architecture"; 22:09-22:10, the simpler mockup,
// mockups/ai-segmentations-simple-2026-11-22.html in version 2's folder, approved: "Correct").
//
// THE FACE IS THREE ROWS: the scan (the one in view, the newest open: Slicer's rule; a menu only when several are open), the
// network (preset for the scan's modality: TotalSegmentator for a CT, its MR network for an MR; then the last one chosen for
// that modality, kept in this browser), and Segment, the one yellow button. Everything else is a state of that button (the
// bar with Stop while it runs; one line in its place when the server is not ready), a notice when the result arrives
// (wherever the person is: the multitasking resident, Ron 22:0x), the jobs icon and the 3D view's banner, or under
// Advanced (Field of view, this session's runs, About this network…). Version 1's panel (render/demos/ai-seg-panel.ts at
// the branch v1) is the reference for what each part does: the license terms at Segment, its network names in words, its
// result's name, its Recent.

import { framesNotes, looksInItsRegion } from "../shared/lymph-node-regions.ts";
import { type AppShell, openLink } from "../../core/frame/frame.ts";
import { startWork, type Work } from "../../core/frame/working.ts";
import type { ScanAction } from "../../core/scan-actions.ts";
import type { Core } from "../../core/core.ts";
import { SERIES_INFO } from "../../core/kinds.ts";
import { frameChosen, heartbeatPhases, isShownFrame, seriesOf } from "../../core/series-info.ts";
import { ask } from "./asks.ts";
import { filesMissing } from "../shared/model-files.ts";
import { licenseFor, outputRestriction } from "./model-license.ts";
import { parseTask } from "./task-name.ts";
import { attributionOf, formatCite, licenseLine, primaryCite } from "./attribution.ts";
import { openResult, ranOn, scanOfRun } from "./open-result.ts";
import { openNetworkBrowser } from "./network-browser.ts";
import { listRuns, type Network, type NetworkRecord, readNetwork, readNetworks, readStatus, type Run, startRun, type Status, stopRun } from "./requests.ts";

export const AI_SEGMENTATIONS = "ai-segmentations";

/** The preset network for a modality (Ron's choice for a CT: TotalSegmentator, the full network, 2026-11-22). */
const PRESET: Record<string, string> = { CT: "ts.v2:total", MR: "ts.v2:total_mr" };
const KEPT = (modality: string) => `albula.ai-segmentations.network.${modality || "other"}`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** A network in words a person knows: "TotalSegmentator: total", not "ts.v2:total" (version 1's plainTask). */
export function plainTask(task: string): string {
  const p = parseTask(task);
  return `${licenseFor(task)?.project ?? (p.ecosystem || p.name)}${p.ecosystem ? `: ${p.name.replace(/_/g, " ")}` : ""}`;
}

/** THE NETWORK FOR A SCAN: the last one chosen for its modality (kept in this browser), else the preset for it; a scan
 *  whose modality is not known (a volume file), or none, takes the CT preset; else the first offered. Only one offered. */
export function chooseNetwork(offered: readonly string[], modality: string, kept: string | undefined): string | undefined {
  if (kept && offered.includes(kept)) return kept;
  for (const p of [PRESET[modality], PRESET.CT]) if (p && offered.includes(p)) return p;
  return offered[0];
}

/** The series' short label: its name without the patient and the day ("CT CTPA (40% ASIR)"; version 1's name for a
 *  result). The series' name is "<patient> · <modality and description> · <day>" (scenes/page/open-scans.ts seriesName). */
export function shortLabel(s: { seriesName: string; label: string; patient: string }): string {
  const parts = s.seriesName.split(" · ").filter((x) => x !== s.patient.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(x));
  const base = parts.join(" · ") || s.seriesName;
  return s.label ? `${base} · ${s.label}` : base;
}

/** A scan in words for a button: its series' name without the patient, the day kept, and its frame if any
 *  ("CT CHEST W CONTRAST · 2019-03-02"). Nothing open: "the scan in view". */
export function scanWords(s: { seriesName: string; label: string; patient: string } | undefined): string {
  if (!s) return "the scan in view";
  const parts = s.seriesName.split(" · ").filter((x) => x !== s.patient.trim());
  const base = parts.join(" · ") || s.seriesName;
  return s.label ? `${base} · ${s.label}` : base;
}

/** Where "Run the ticked" runs, in words: the scan, or every frame of its series when Every frame is chosen (`frames`, their
 *  number). */
export function runWhereWords(s: Parameters<typeof scanWords>[0], frames?: number): string {
  return frames ? `every frame (${frames}) of “${scanWords(s)}”` : `“${scanWords(s)}”`;
}

/** THE TERMS AT SEGMENT (version 1's acceptLicense): asked once per project a session; every time where the results are
 *  restricted; never for a network whose terms ask nothing. */
export function asksTerms(task: string, accepted: ReadonlySet<string>): boolean {
  const lic = licenseFor(task);
  return !!lic && (!accepted.has(lic.project) || !!outputRestriction(task));
}

/** The field of view sent: none where the network does not take it; else the one chosen, else the body and 20 mm on a CT
 *  (the whole scan otherwise). 0 is the whole scan. */
export function fieldOfView(takesIt: boolean, modality: string | undefined, chosen: 0 | 5 | 20 | undefined): 0 | 5 | 20 {
  if (!takesIt) return 0;
  return chosen ?? (modality === "CT" ? 20 : 0);
}

/** ms as "42s", "3m07s", "1h02m" (version 1's hms). */
const hms = (ms: number) => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
};

/** A link from the server's record, kept only when it is a web address (piece 3c's critic, finding 10). */
export function webLink(u: unknown): string | undefined {
  if (typeof u !== "string") return undefined;
  try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : undefined; } catch { return undefined; }
}

/** A run still going. */
const going = (r: Run) => r.state === "waiting" || r.state === "running";

/** `actions`: the core's list of actions on open segmentations (core/scan-actions.ts): those offered on arrival that apply
 *  to a result (Load / Save's Save to DICOM, step 6 piece 4c-2) are the notice's first buttons.
 *  `core`: read for a series in time (core/series-info.ts; step 7 piece 1): a series is listed once, by its frame chosen,
 *  and a series chosen stays chosen while it plays. */
export function registerAiSegmentationsPanel(shell: AppShell, actions?: { for(item: string): readonly ScanAction[] }, core?: Core): void {
  let root: HTMLElement | undefined;
  let status: Status = { ok: false, starting: true, why: "Asking the segmentation server…" };
  let offered: Network[] = [];
  let rereadNetworks = true;
  const networks = () => offered.map((n) => n.name);
  let chosenScan: string | undefined;
  let record: NetworkRecord | undefined;
  let recordFor = "";
  let pickerOpen = false, filter = "";
  let advOpen = false;
  /** The network window's "Run the ticked", repainted when where it runs may have changed (critic 2026-12-13, finding 8). */
  let repaintRunWhere: (() => void) | undefined;
  /** The Field of view chosen. A lymph node network's own choice holds for that scan only (its notice sends the person here;
   *  the day's critic of 2026-12-22, finding 12: it stayed for every network and every patient after); the others' as before. */
  const chosen = new Map<string, 0 | 5 | 20>();
  const viewKey = (net: string | undefined, s: Listed | undefined) => looksInItsRegion(net) ? `nodes ${s?.scan ?? ""}` : "";
  const viewOf = (takesIt: boolean, net: string | undefined, s: Listed | undefined) => fieldOfView(takesIt, s?.modality, chosen.get(viewKey(net, s)));
  let runs: Run[] = [];
  let listed = false;
  /** THE RUNS FOLLOWED, MORE THAN ONE (piece 3c's critic, findings 2 and 3; version 1's queue): each one started here, and
   *  each still going when the page was loaded again, picked up at the first listing (version 1 re-attached too). */
  const followed = new Map<string, { work?: Work; stopping?: boolean }>();
  const handled = new Set<string>();
  const accepted = new Set<string>();
  let starting = false;
  const opening = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const scans = () => ask("the scans open now", 7)();
  /** The scans to list: a series once, by its frame chosen. */
  const scansListed = () => scans().list().filter((s) => !core || isShownFrame(core, s.scan));
  /** The scan in view: the one chosen while still open (a series' frame chosen now), else the newest open (Slicer's rule). */
  const scan = () => {
    const list = scansListed();
    const ch = chosenScan && core ? frameChosen(core, chosenScan) : chosenScan;
    return list.find((s) => s.scan === ch) ?? list[list.length - 1];
  };
  const kept = (modality: string) => { try { return localStorage.getItem(KEPT(modality)) ?? undefined; } catch { return undefined; } };
  const network = (): string | undefined => chooseNetwork(networks(), scan()?.modality ?? "", kept(scan()?.modality ?? ""));
  const takes = (opt: string) => Object.values(record?.parameters ?? {}).some((p) => opt in (p?.properties ?? {}));
  const firstRun = () => filesMissing(record);
  /** Segment can work: the server is there and nothing stands in the way (its password found: finding 6). */
  const ready = () => status.ok && !status.why;
  /** The run going on the scan in view, the newest: the face's bar. Runs on other scans go on, said by the jobs icon and
   *  under Advanced. */
  const runHere = (): Run | undefined => {
    const s = scan();
    if (!s) return undefined;
    // A run on every frame (below): its run now, on whichever frame, while the series is in view.
    if (batch?.current && batch.series && seriesHere()?.id === batch.series) { const b = runs.find((r) => r.run === batch!.current && going(r)); if (b) return b; }
    return runs.filter((r) => followed.has(r.run) && going(r) && scanOfRun(r, [s]) === s).at(-1);
  };

  // ── A SERIES IN TIME (step 7; Ron, 2026-11-27, 14:20 to 14:25: "Let's do the run on each time point"; "I agree with you") ──
  type Listed = ReturnType<typeof scansListed>[number];
  /** The series the scan in view is a frame of, with its frames as open scans in their order; nothing for a scan of one. */
  const seriesHere = (): { id: string; frames: Listed[]; plays: boolean } | undefined => {
    const s = scan();
    const si = s && core ? seriesOf(core, s.scan) : undefined;
    if (!si) return undefined;
    const all = scans().list();
    const frames = si.info.frames.map((f) => all.find((x) => x.scan === f)).filter((x): x is Listed => !!x);
    return frames.length === si.info.frames.length ? { id: si.id, frames, plays: heartbeatPhases(si.info) } : undefined;
  };
  /** The person's choice per series, This frame or Every frame; none: Every frame for a heartbeat's phases, else This frame. */
  const everyChosen = new Map<string, boolean>();
  const every = () => { const h = seriesHere(); return !!h && (everyChosen.get(h.id) ?? h.plays); };
  /** A RESULT ON A FRAME IS NAMED AFTER ITS SERIES, without the frame: the results of one network on the frames of a series
   *  carry one name and join one segmentation in time (the Sequences module joins by name, version 1's rule). */
  const nameFor = (s: Listed) => core && seriesOf(core, s.scan) ? shortLabel({ ...s, label: "" }) : shortLabel(s);
  /** HOW LONG A NETWORK TOOK HERE (version 1's lastComputedMs, the network browser's "Last run here"): the longest run that
   *  actually ran on this computer, by the server's own count of its work (its record's `timings.total`: not the model
   *  files' download, the wait behind another run or the result's fetch; the critic of the browser, finding 2), not one
   *  the server had already; kept in this browser, by the network's name without its version (version 1's). */
  const RAN = "albula.ai-segmentations.longest-run";
  const unversioned = (task: string) => task.replace(/^([a-z0-9]+)\.v\d+:/i, "$1:");
  const longestRun = (task: string): number | undefined => { try { const v = (JSON.parse(localStorage.getItem(RAN) ?? "{}") as Record<string, number>)[unversioned(task)]; return typeof v === "number" ? v : undefined; } catch { return undefined; } };
  const noteRun = (r: Run) => {
    const total = (r.record?.timings as Record<string, unknown> | undefined)?.total;
    if (r.state !== "done" || r.cached || typeof total !== "number" || !(total > 0)) return;
    const ms = total * 1000, key = unversioned(r.network);
    try { const m = JSON.parse(localStorage.getItem(RAN) ?? "{}") as Record<string, number>; if (!(m[key] >= ms)) { m[key] = ms; localStorage.setItem(RAN, JSON.stringify(m)); } } catch { /* this browser keeps nothing */ }
  };
  /** RUNS ONE AFTER ANOTHER: a network on every frame, in the frames' order, or several networks ticked in the network
   *  browser (version 1's "Run the ticked"), each on the frame or on every frame; Stop stops the run going and those
   *  waiting. `series`: the series of a run on every frame. */
  let batch: { series?: string; steps: { scan: Listed; network: string; env?: 5 | 20 }[]; at: number; current?: string; stopped: boolean; results: { network: string; segmentation: string; looked?: string }[] } | undefined;
  /** Where a batch is, in words: "frame 2 of 5" for one network on the frames, else "2 of 3". */
  const stepWord = (b: NonNullable<typeof batch>) => b.steps.length < 2 ? "" : b.steps.every((x) => x.network === b.steps[0].network) ? `frame ${b.at + 1} of ${b.steps.length}` : `${b.at + 1} of ${b.steps.length}`;

  /** One check at a time (the panel shown, a network chosen and the timer can each ask for one); a check asked for while
   *  one runs is made right after it. The next check is set whatever happens in this one (finding 4). */
  let polling = false, again = false;
  async function poll(): Promise<void> {
    if (polling) { again = true; return; }
    polling = true;
    clearTimeout(timer);
    try { await check(); } catch (e) { console.error("AI segmentations panel:", e); }
    finally {
      polling = false;
      const busy = followed.size > 0 || !!status.starting;
      if (busy || shell.activePanel() === AI_SEGMENTATIONS) timer = setTimeout(() => void poll(), busy ? 1000 : 5000);
    }
    if (again) { again = false; void poll(); }
  }
  async function check(): Promise<void> {
    status = await readStatus();
    if (status.ok && (rereadNetworks || !offered.length)) { offered = await readNetworks(); rereadNetworks = false; }
    const net = network();
    if (net && net !== recordFor && status.ok) { recordFor = net; record = undefined; record = await readNetwork(net); }
    const now = await listRuns().then((x) => ({ ok: true as const, x })).catch(() => ({ ok: false as const }));
    if (now.ok) {
      runs = now.x;
      // The first listing of this page: runs still going are followed again; runs already ended were said before.
      if (!listed) { listed = true; for (const r of runs) if (going(r)) followed.set(r.run, {}); else handled.add(r.run); }
      await follow();
    }
    refresh();
  }

  /** The runs followed: each one's banner; at its end, its result opened and said (version 1's arrival). */
  async function follow(): Promise<void> {
    for (const [id, f] of [...followed]) {
      const r = runs.find((x) => x.run === id);
      // The server no longer lists it (it was started again under this page): said, not followed for ever (finding 5).
      if (!r) {
        f.work?.done(false);
        followed.delete(id);
        shell.notify({ title: "An AI segmentation was lost", body: "<p>The segmentation server was started again while it ran. Run it again.</p>" });
        continue;
      }
      if (going(r)) {
        // Version 1's banner, at the top of the 3D view: the network and the scan, a moving bar, Stop; no count (the panel's
        // bar has the step and the percent).
        // The frame it runs on, for a series in time (the result's name has none: the critic, finding 8).
        const fl = scanOfRun(r, scans().list())?.label;
        if (!f.work) f.work = startWork({ title: `AI segmentation: ${plainTask(r.network)} on ${r.scanName}${fl && !r.scanName.endsWith(fl) ? ` · ${fl}` : ""}`, stop: () => void stop(r.run), stopTitle: "Stops this run. The scan stays as it was" });
        continue;
      }
      followed.delete(id);
      // The line stays until the result is opened (version 1's: until the labels were in the scene; the banner's critic,
      // finding 5).
      if (!handled.has(id)) {
        handled.add(id);
        f.work?.say(`AI segmentation: opening ${r.network}'s result`);
        // In a run on every frame, one notice at the end, not one a frame.
        // In a run of several networks, one notice a network (version 1's: each lands as it finishes).
        const quiet = !!batch && batch.current === id && r.state === "done" && !batch.stopped && batch.at + 1 < batch.steps.length && batch.steps[batch.at + 1].network === r.network;
        await arrived(r, quiet).catch((e) => shell.notify({ title: `${r.network}: the result was not opened`, body: `<p>${esc(String((e as Error)?.message ?? e))}</p>` }));
      }
      f.work?.done(r.state === "done");
      nextOfBatch(r);
    }
  }

  /** THE NOTICE, WHEREVER THE PERSON IS (the approved mockup; version 1's words: "<network>: N structures", on which scan,
   *  in what time, not saved yet). */
  async function arrived(r: Run, quiet = false): Promise<void> {
    const took = r.started ? ` in ${hms(Date.now() - r.started)}` : "";
    noteRun(r);
    if (r.state === "done") {
      // In a series by the scan the run lies on (also a run listed again after a reload: the critic, finding 4).
      const sc = scanOfRun(r, scans().list());
      const o = await openResult(r, !!(core && sc && seriesOf(core, sc.scan)));
      if (o.ok && batch?.current === r.run) batch.results.push({ network: r.network, segmentation: o.segmentation, looked: r.looked?.words });
      if (o.ok && quiet) { shell.setStatus(`${r.network}: ${batch ? stepWord(batch) : ""} done, ${o.structures} structures; the next is running.`); return; }
      if (o.ok) {
        // VERSION 1'S NOTICE (the mockup's state 1): Save to DICOM writes it into its scan's database; Show; Later leaves it
        // open, not saved (the Scene button's yellow and Save stay the way to it).
        const offered = (actions?.for(o.segmentation) ?? []).filter((a) => a.onArrival);
        // The end of a run on every frame: its actions on every frame's result, not the last one's alone (the critic,
        // finding 5).
        const mine = batch?.current === r.run ? batch.results.filter((x) => x.network === r.network).map((x) => x.segmentation) : [];
        const all = mine.length > 1 ? mine : [o.segmentation];
        shell.notify({ title: all.length > 1 ? `${r.network}: ${all.length} frames, ${o.structures} structures` : `${r.network}: ${o.structures} structures`,
          body: `<p>On <b>${esc(r.scanName)}</b>${took}. It is open in Segmentations as “${esc(o.name)}”; not saved yet.</p>${(all.length > 1 ? framesNotes(o.notes, batch!.results.filter((x) => x.network === r.network).map((x) => x.looked)) : o.notes).map((n) => `<p>${esc(n)}</p>`).join("")}`,
          actions: [
            // Its promise kept, so the button says "Saving…", then "Saved ✓" or "Not saved" (version 1's notice).
            ...offered.map((a, i) => ({ label: a.label, primary: i === 0, busyLabel: "Saving…", doneLabel: "Saved ✓", failedLabel: "Not saved", onClick: () => a.run(all) })),
            { label: "Show", primary: !offered.length, onClick: () => void shell.showPanel("segmentations") },
            { label: "Later", onClick: () => {} },
          ] });
      } else shell.notify({ title: `${r.network}: the result was not opened`, body: `<p>${esc(o.why)}</p>` });
    } else if (r.state === "failed") shell.notify({ title: `${r.network} did not finish`, body: `<p>${esc(r.why ?? "")}</p>` });
    else shell.setStatus(`${r.network}: stopped; nothing was opened.`);
  }

  /** Stop: said at once on the bar ("Stopping…", version 1's "canceling…"; finding 9). */
  async function stop(run: string): Promise<void> {
    const f = followed.get(run);
    if (f) { f.stopping = true; f.work?.unstoppable(); }
    // Stop in a run on every frame stops those waiting too.
    if (batch?.current === run) batch.stopped = true;
    refresh();
    await stopRun(run);
  }

  /** THE TERMS (version 1's acceptLicense): asked once per project a session; re-stated every time where the results are
   *  restricted. False when they were not accepted. */
  async function termsAccepted(net: string): Promise<boolean> {
    const lic = licenseFor(net);
    const restriction = outputRestriction(net);
    if (!lic || !asksTerms(net, accepted)) return true;
    const ok = await shell.confirm({
      title: `${lic.project}: ${lic.use ?? "academic, non-commercial use"}`, ok: "I agree, segment", cancel: "Cancel",
      body: `<p>This network is ${lic.use ? "by " : ""}<b>${esc(lic.project)}</b>, free for ${esc(lic.use ?? "academic use")} only.</p>` +
        (restriction ? `<p><b>${esc(restriction)}</b></p>` : "") +
        `<dl>${lic.terms.map((t) => `<dt>${esc(t.title)}</dt><dd>${esc(t.text)}</dd>`).join("")}</dl>` +
        `<p>Full terms: <a href="${esc(lic.url)}">${esc(lic.url)}</a></p>`,
    });
    if (ok) accepted.add(lic.project);
    return ok;
  }

  /** SEVERAL NETWORKS IN A ROW (version 1's network browser, "Run the ticked"; Ron, 2026-09-14: "yes to tick several networks
   *  and run them in a row"): each on the scan in view, or on every frame when Every frame is chosen; the terms asked once a
   *  project, as for one. */
  async function runMany(names: string[]): Promise<void> {
    const s = scan();
    if (!s) { shell.setStatus("Open a scan first."); return; }
    if (!ready()) { shell.setStatus(`Not run: ${status.why ?? "the segmentation server is not ready yet"}.`); return; }
    if (!names.length) return;
    if (batch) { shell.setStatus(`Runs one after another are going (${batch.steps[batch.at].network}, ${stepWord(batch)}); stop them first.`); return; }
    const nets: string[] = [];
    for (const n of names) if (await termsAccepted(n)) nets.push(n);
    if (!nets.length) { shell.setStatus("Not run: the terms were not accepted."); return; }
    const h = every() ? seriesHere() : undefined;
    const frames = h ? h.frames : [s];
    // The Field of view as the panel holds it (each network takes it or not: the server sends only what a network takes).
    // Not a second time where it runs now (version 1's enqueue refused the same run twice; the critic, finding 4).
    const running = (n: string, f: Listed) => runs.some((r) => going(r) && r.network === n && scanOfRun(r, [f]) === f);
    const steps = nets.flatMap((n) => frames.filter((f) => !running(n, f)).map((f) => ({ scan: f, network: n, env: viewOf(true, n, f) || undefined })));
    if (!steps.length) { shell.setStatus("Those networks are running on it already."); return; }
    batch = { ...(h ? { series: h.id } : {}), steps, at: 0, stopped: false, results: [] };
    shell.setStatus(`${nets.length === 1 ? "1 network" : `${nets.length} networks`} queued on ${h ? `${frames.length} frames of ` : ""}${shortLabel(s)}.`);
    await startOne(batch.steps[0].scan, batch.steps[0].network, batch.steps[0].env, true);
    refresh();
    void poll();
  }

  async function segment(): Promise<void> {
    // ONE CLICK, ONE RUN (finding 1; version 1's guard after Ron's 2026-09-22 complaint): the button is held from the click
    // until the run is listed.
    if (starting) return;
    starting = true;
    refresh();
    try {
      const s = scan(), net = network();
      if (!s || !net || !ready()) return;
      if (!await termsAccepted(net)) { shell.setStatus("Not run: the terms were not accepted."); return; }
      const env = viewOf(takes("envelope_mm"), net, s) || undefined;
      const h = every() ? seriesHere() : undefined;
      // One run on every frame at a time (the critic, finding 3).
      if (h && batch) { shell.setStatus(`Runs one after another are going (${batch.steps[batch.at].network}, ${stepWord(batch)}); stop them first, or choose This frame.`); return; }
      if (h) { batch = { series: h.id, steps: h.frames.map((f) => ({ scan: f, network: net, env })), at: 0, stopped: false, results: [] }; await startOne(h.frames[0], net, env, true); }
      else await startOne(s, net, env);
    } finally {
      starting = false;
      refresh();
      void poll();
    }
  }

  /** One run on scan `s`; in a run on every frame, it is the batch's run now. */
  async function startOne(s: Listed, net: string, env?: 5 | 20, ofBatch = false): Promise<void> {
    const r = await startRun({ database: s.database, series: s.series, volume: s.volume, network: net, scanName: nameFor(s), ...(env ? { envelopeMm: env } : {}) });
    if (!r.ok) { shell.notify({ title: "Not run", body: `<p>${esc(r.why)}</p>` }); if (ofBatch) batch = undefined; return; }
    followed.set(r.run.run, {});
    ranOn(r.run.run, s.scan);
    runs = [...runs, r.run];
    // Only a run of the batch is the batch's (a run on another scan meanwhile is its own: the critic, finding 3).
    if (ofBatch && batch) batch.current = r.run.run;
  }

  /** A run of a batch ended: the next one begun, or the batch ended. A run that did not finish, or was stopped, ends the
   *  rest of ITS network's frames; the next network ticked still runs (version 1's queue: one job a network; the critic of
   *  the browser, finding 1). Stop on a run of several networks stops them all (said in Help). */
  function nextOfBatch(r: Run): void {
    if (!batch || batch.current !== r.run) return;
    const b = batch, n = b.steps.length;
    const one = b.steps.every((x) => x.network === b.steps[0].network);
    let next = b.at + 1;
    const failed = r.state !== "done";
    if (failed && !b.stopped) while (next < n && b.steps[next].network === r.network) next++;
    const said = (k: number) => one ? `${b.steps[0].network}: ${k} of ${n} frames done` : `${k} of ${n} runs done`;
    const done = b.at + (r.state === "done" ? 1 : 0);
    // Its scan closed meanwhile (the series closed): the batch ends with what was done (the critic, finding 6).
    const stillOpen = next < n && scans().list().some((x) => x.scan === b.steps[next].scan.scan);
    if (!b.stopped && next < n && stillOpen) {
      if (failed) shell.setStatus(`${r.network} did not finish${next > b.at + 1 ? "; its other frames were not run" : ""}; the next network runs.`);
      b.at = next;
      void startOne(b.steps[b.at].scan, b.steps[b.at].network, b.steps[b.at].env, true).finally(() => { refresh(); void poll(); });
      return;
    }
    if (!b.stopped && next < n && !stillOpen) { shell.setStatus(`${said(done)}; ${one ? "the series" : "its scan"} was closed, the others were not run.`); batch = undefined; return; }
    if (failed || b.stopped) shell.setStatus(`${said(done)}; the others were not run.`);
    batch = undefined;
  }

  /** Version 1's bar: the step, the percent, the time since Segment; its words dark over the filled part. */
  function runBar(r: Run): string {
    const pct = r.of ? Math.max(0, Math.min(100, Math.round(100 * (r.done ?? 0) / r.of))) : 0;
    const frame = batch?.current === r.run && stepWord(batch) ? `${stepWord(batch)} · ` : "";
    const words = esc(`${frame}${r.line ?? "Waiting"} · ${pct}% · ${hms(Date.now() - (r.started ?? Date.now()))}`);
    return `<div class="sl-ai-runbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" title="${esc(r.network)}"><div class="sl-ai-runbar-fill" style="width:${pct}%"></div><span class="sl-ai-runbar-text">${words}</span><span class="sl-ai-runbar-text sl-ai-runbar-on" style="clip-path:inset(0 ${100 - pct}% 0 0)">${words}</span></div>`;
  }

  /** What the panel shows, but for the bar's step, percent and time: redrawn only when this changes, so a menu open in the
   *  panel stays open and Stop stays under the pointer while a run goes (the bar is updated in place). */
  let drawn = "";
  const shape = () => JSON.stringify([status.ok, status.why, status.note, status.start, offered.length, recordFor, !!record, firstRun(),
    [...followed].map(([k, f]) => [k, !!f.stopping]), starting, [...opening],
    runs.map((x) => [x.run, x.state]), scansListed().map((x) => x.scan), chosenScan]);
  function refresh(): void {
    if (shape() !== drawn) { render(); return; }
    const r = runHere();
    const bar = root?.querySelector(".sl-ai-runbar");
    if (r && bar) bar.outerHTML = runBar(r);
  }

  function render(): void {
    repaintRunWhere?.();
    drawn = shape();
    if (!root) return;
    root.innerHTML = "";
    const list = scansListed();
    const s = scan();
    const net = network();
    const sec = shell.section(root, "Segment", { open: true, band: "green" });
    // SCAN: its name; a menu only when several are open.
    const sc = shell.row(sec, "Scan", { wide: true });
    if (!list.length) sc.innerHTML = `<span class="sl-hint">No scan is open: open one in Load / Save.</span>`;
    else if (list.length === 1) sc.innerHTML = `<span title="${esc(scans().nameOf(list[0].scan))}">${esc(shortLabel(list[0]))}</span>`;
    else {
      sc.innerHTML = `<select class="sl-ai-input" title="The scan the network runs on">${list.map((x) => `<option value="${esc(x.scan)}"${x.scan === s?.scan ? " selected" : ""}>${esc(shortLabel(x))}</option>`).join("")}</select>`;
      sc.querySelector("select")!.addEventListener("change", (e) => { chosenScan = (e.target as HTMLSelectElement).value; recordFor = ""; record = undefined; repaintRunWhere?.(); void poll(); });
    }
    // FRAMES, for a series in time (Ron's mockup of 2026-11-27, 14:25): This frame, or Every frame.
    const h = seriesHere();
    if (h) {
      const fr = shell.row(sec, "Frames", { wide: true });
      const on = every();
      fr.innerHTML = `<label title="Runs the network on the frame shown"><input type="radio" name="sl-ai-frames" value="one"${on ? "" : " checked"}> This frame</label> ` +
        `<label title="Runs the network on every frame of the series, one after another; the results join one segmentation in time"><input type="radio" name="sl-ai-frames" value="all"${on ? " checked" : ""}> Every frame (${h.frames.length})</label>`;
      fr.querySelectorAll<HTMLInputElement>("input").forEach((i) => i.addEventListener("change", () => { everyChosen.set(h.id, i.value === "all"); render(); }));
    }
    // NETWORK: preset for the scan; searchable.
    // An ordinary row, as version 1's: on a wide one the list (twice the button's width, frame.css) ran past the panel and
    // shifted it sideways. "First run takes longer" is said by Segment's tooltip and the bar (the mockup).
    const nc = shell.row(sec, "Network");
    // THE TABLE VIEW OF THE SAME LIST (version 1's Browse…; Ron, 2026-09-11: "We have over 70 networks ... I know for most
    // not what they are doing ... Faceted search would be good so I can select head, mr or such"): the picker is for a name
    // you know, the browser for finding one by modality, region, structure or family.
    const bv = nc.parentElement?.querySelector(".sl-r-value") as HTMLElement | null;
    if (offered.length && bv) {
      (nc.parentElement as HTMLElement).style.gridTemplateColumns = "92px 1fr auto";
      bv.innerHTML = `<button type="button" class="sl-ai-browse" title="All ${offered.length} networks in a table: modality, body region, structures, family, whether it runs here. Narrow by any of them.">Browse…</button>`;
      bv.querySelector("button")!.addEventListener("click", () => openNetworkBrowser({
        catalog: offered, selected: net ?? "",
        regions: ask("place structures in the body's regions", 1)(),
        lastRunMs: (task) => longestRun(task),
        onOpenUrl: (url) => openLink(url),
        onChoose: (name) => {
          try { localStorage.setItem(KEPT(s?.modality ?? ""), name); } catch { /* this browser keeps nothing */ }
          pickerOpen = false; filter = ""; record = undefined; recordFor = ""; void poll();
          shell.setStatus(`Network: ${name}; Segment runs it.`);
        },
        onRunMany: (names) => void runMany(names),
        // THE SCAN NAMED (Ron, 2026-12-12, the to-do review's question 7, "a"): the button said "the scan in view" but ran
        // on the Scan chooser's scan; with passes or two studies open the two differ. It now names the scan, with its day
        // (two studies of one patient often differ only by the day). Read at each paint, and repainted when the panel
        // draws again or the chooser changes, so it names the scan the click runs on (critic 2026-12-13, finding 8).
        runWhere: () => { const h = every() ? seriesHere() : undefined; return runWhereWords(scan(), h?.frames.length); },
        whereChanged: (repaint) => { repaintRunWhere = repaint; },
      }));
    }
    if (offered.length) {
      // VERSION 1'S PICKER: the networks by their own names, one list; where the server describes a network, its line is
      // the tooltip and is searched too.
      shell.searchablePicker(nc, {
        options: offered.map((n) => ({ value: n.name, label: n.name, ...(n.description ? { tip: n.description, search: n.description } : {}) })),
        selected: net, open: pickerOpen, filter, placeholder: "", emptyLabel: `no match for "${filter}"`,
        onOpenChange: (o) => { pickerOpen = o; render(); }, onFilterChange: (f) => { filter = f; render(); },
        onSelect: (v) => {
          try { localStorage.setItem(KEPT(s?.modality ?? ""), v); } catch { /* this browser keeps nothing */ }
          pickerOpen = false; filter = ""; record = undefined; recordFor = ""; void poll();
        },
      });
    } else nc.innerHTML = `<span class="sl-hint">${status.ok ? "The segmentation server offers no network." : "…"}</span>`;
    // SEGMENT, ITS BAR, OR WHY NOT.
    const acts = shell.actions(sec);
    const r = runHere();
    if (r) {
      const stopping = !!followed.get(r.run)?.stopping;
      acts.innerHTML = runBar(r) +
        `<button type="button" class="sl-tool sl-ai-stop"${stopping ? " disabled" : ""} title="Stops this run. The scan stays as it was">${stopping ? "Stopping…" : "Stop"}</button>`;
      acts.querySelector(".sl-ai-stop")!.addEventListener("click", () => void stop(r.run));
    } else if (!ready()) {
      acts.innerHTML = `<p class="sl-hint sl-ai-progress">${esc(status.why ?? "The segmentation server is not ready.")}${status.start ? `<br><code class="sl-ai-cmd">${esc(status.start)}</code>` : ""}</p>`;
    } else {
      const why = !s ? "Open a scan first" : !net ? "No network" : "";
      acts.innerHTML = `<button type="button" class="sl-primary sl-ai-run"${why || starting ? " disabled" : ""} title="${why || `Runs ${esc(net!)} on ${every() ? "every frame of this series, one after another; the results join one segmentation in time" : "this scan"}; the result opens in Segmentations by itself${firstRun() ? ". Its first run here takes longer: its model files are downloaded once" : ""}`}">${starting ? "Starting…" : every() ? `Segment ${seriesHere()?.frames.length ?? ""} frames` : "Segment"}</button>`;
      acts.querySelector(".sl-ai-run")!.addEventListener("click", () => void segment());
    }
    // ADVANCED, FOLDED: Field of view, this session's runs, About this network….
    const adv = shell.section(root, "Advanced", { open: advOpen, band: "none" });
    const fold = adv.closest("details");
    fold?.addEventListener("toggle", () => { advOpen = (fold as HTMLDetailsElement).open; });
    if (takes("envelope_mm")) {
      const fv = shell.row(adv, "Field of view", { wide: true });
      const cur = viewOf(true, network(), s);
      const own = looksInItsRegion(network());
      fv.innerHTML = `<select class="sl-ai-envelope" title="${own ? "Where these lymph nodes lie, found from the organs around them: faster, the same result there, nothing marked elsewhere" : "Only the body and a margin around it: faster, nothing of the body left out"}">` +
        `<option value="20"${cur === 20 ? " selected" : ""}>${own ? "Where these nodes lie" : "The body + 20 mm"}</option><option value="5"${cur === 5 ? " selected" : ""}>The body + 5 mm</option><option value="0"${cur === 0 ? " selected" : ""}>The whole scan</option></select>`;
      fv.querySelector("select")!.addEventListener("change", (e) => { chosen.set(viewKey(network(), s), Number((e.target as HTMLSelectElement).value) as 0 | 5 | 20); });
    }
    // THIS SESSION'S RUNS: those going (any scan), then those ended, newest first.
    if (runs.length) {
      const rr = shell.row(adv, "This session", { wide: true });
      const mark = (x: Run) => going(x) ? "⟳" : x.state === "done" ? "✓" : x.state === "failed" ? "✕" : "■";
      rr.innerHTML = [...runs.filter(going), ...runs.filter((x) => !going(x))].reverse().map((x) => `<div class="sl-row sl-ai-job"><span class="sl-ai-job-name">${mark(x)} ${esc(x.network)} <span class="sl-hint">on ${esc(x.scanName)}</span></span>` +
        (going(x) ? `<span class="sl-hint">${x.state === "waiting" ? "waiting" : "running"}</span>`
          : x.state === "done" ? `<button type="button" class="sl-tool" data-open="${esc(x.run)}"${opening.has(x.run) ? " disabled" : ""} title="Opens this result again on its scan">${opening.has(x.run) ? "Opening…" : "Open"}</button>`
          : `<span class="sl-hint" title="${esc(x.why ?? "")}">${x.state === "failed" ? "failed" : "stopped"}</span>`) + `</div>`).join("");
      rr.querySelectorAll<HTMLButtonElement>("[data-open]").forEach((b) => b.addEventListener("click", async () => {
        const run = runs.find((x) => x.run === b.dataset.open);
        if (!run || opening.has(run.run)) return;
        opening.add(run.run);
        refresh();
        try {
          const o = await openResult(run);
          if (o.ok) shell.notify({ title: `${o.name} is open`, ttl: 4000, offerOnly: true, actions: [{ label: "Show", onClick: () => shell.showPanel("segmentations") }] });
          else shell.notify({ title: "Not opened", body: `<p>${esc(o.why)}</p>` });
        } catch (e) {
          shell.notify({ title: "Not opened", body: `<p>${esc(String((e as Error)?.message ?? e))}</p>` });
        } finally { opening.delete(run.run); refresh(); }
      }));
    }
    // A haversack release not yet tried with Albula: said here, where it matters to whoever looks into a failure.
    if (status.note) { const n = document.createElement("p"); n.className = "sl-hint"; n.textContent = status.note; adv.appendChild(n); }
    const about = shell.actions(adv);
    about.innerHTML = `<button type="button" class="sl-tool sl-ai-about"${net ? "" : " disabled"} title="Who made this network, its paper and its terms">About this network…</button>`;
    about.querySelector(".sl-ai-about")!.addEventListener("click", () => void aboutNetwork());
  }

  /** Who made the chosen network, its paper, its terms (version 1's attribution block, behind a button). */
  async function aboutNetwork(): Promise<void> {
    const net = network();
    if (!net) return;
    const a = record?.name === net ? attributionOf(record) : null;
    const cite = a ? primaryCite(a) : undefined;
    const lic = licenseFor(net);
    const repo = webLink(a?.repository);
    const n = Number(record?.name === net ? record?.n_structures : undefined);
    await shell.confirm({
      title: plainTask(net), ok: "Close", cancel: "",   // one answer (frame.ts confirm)
      body: (a ? `<p>${esc(a.title ?? plainTask(net))}${a.description ? `: ${esc(a.description)}` : ""}</p>` : "") +
        (cite ? `<p>${esc(formatCite(cite))}${cite.doi ? ` <a href="https://doi.org/${encodeURI(cite.doi)}">Paper</a>` : ""}</p>` : "") +
        (repo ? `<p><a href="${esc(repo)}">Project page</a></p>` : "") +
        `<p>${esc(a ? licenseLine(a) : lic ? `${lic.project}: ${lic.use ?? "academic, non-commercial use"}` : "")}${lic ? ` <a href="${esc(lic.url)}">Terms</a>` : ""}</p>` +
        `<p class="sl-hint">${esc(net)}${Number.isFinite(n) && n > 0 ? ` · ${n} structures` : ""}${record?.name === net && record?.modality ? ` · ${esc(String(record.modality))}` : ""}</p>`,
    });
  }

  // A scan opened or closed: the network may change with it; its record is read again before it is used (finding 11).
  scans().onChange(() => { recordFor = ""; record = undefined; render(); void poll(); });
  // A series' information made or let go: the series listed once (it may come after the list's own notice: R6-2).
  core?.onListChange((_id, kind) => { if (kind === SERIES_INFO.name) render(); });

  shell.registerPanel({
    id: AI_SEGMENTATIONS,
    title: "AI segmentations",
    // Version 1's picture (render/demos/icon-set.ts MODULES at v1: "SlicerDataSymbols/SlicerAIsparkles.svg"): without one the
    // toolbar's module button was blank (Ron's screenshot, 2026-11-27; TRACKING-LIST 31).
    icon: "SlicerDataSymbols/SlicerAIsparkles.svg",
    groups: ["Segmentation"],
    order: 1,
    manual: "ai-segmentations",
    tip: "Finds structures in a scan with a trained network; the result opens in Segmentations",
    help: `<p>Finds a network's structures in the scan in view and opens them in <b>Segmentations</b>. The <b>Network</b> is preset
      for the kind of scan: TotalSegmentator for a CT, its MR network for an MR (and for a file whose kind of scan is not
      known, the CT one); the last one you chose for that kind of scan after that. <b>Segment</b> runs it; the button shows how
      far it has come; a line at the top of the 3D view (with Stop) and the jobs icon say that it runs. You can go elsewhere: when it is done, the result opens by itself and a
      notice says so.</p>
      <p><b>Browse…</b> beside the network lists every network in a table: its kind of scan, the body regions its structures
      lie in, how many structures, its family, whether it runs here, how long it took here, its paper. The chips narrow it by kind of scan, region, family or whether it runs here, the box by a name, a family or a
      structure's name. <b>Use</b> chooses one. Tick several and <b>Run the ticked</b> runs them one after another (on every
      frame when Every frame is chosen); Stop stops the one running and those waiting.</p>
      <p><b>Coronary arteries.</b> On a CT angiogram of the heart: <b>dkfz:175_coronaries</b> (German Cancer Research Center;
      non-commercial use only). It draws the arteries much wider than they are: do not measure them on it.</p>
      <p><b>Why the first time takes longer.</b> AI segmentations runs on this computer. Two things take longer the first
      time, and only the first time: Albula's first start gets the segmentation program ready, and a network's first run
      downloads its model files. After that, no internet is needed. The scans stay on this computer.</p>
      <p><b>Smooth results.</b> A network often looks at a scan on a coarser grid than the scan's; its result is brought onto
      the scan smoothly, its edges between the network's voxels, not along them. Measurements are of that result.</p>
      <p><b>A series in time</b> (the phases of a heartbeat): <b>Frames</b> chooses This frame or Every frame; every frame runs
      one after another and the results join one segmentation, which follows the frames as they play.</p>
      <p><b>Advanced</b>: the Field of view (on a CT, the body and 20 mm around it: faster, nothing of the body left out; the four
      lymph node networks look only where their nodes lie, and mark nothing elsewhere: the notice says so, and “The body + 5 mm”
      looks at the whole body), this
      session's runs (open one again), and who made the network.</p>
      <p><b>Saving.</b> A result arrives not saved, and the Scene button turns yellow. <b>Save</b> (in the Scene menu) writes it
      into the database its scan is in, under that scan, then saves the scene; <b>Save to DICOM</b>, in the notice or in its ⋯
      in Segmentations, writes it alone. A result on a scan opened from a file: the scan goes
      into a database first, after one question (whose scan it is).</p>
`,
    // Version 1's, unchanged (render/demos/ai-seg-panel.ts at the branch v1).
    acknowledgements: [
      `<b>haversack</b> — Michael Halle, <a href="https://github.com/mhalle/haversack">github.com/mhalle/haversack</a>.
       One command and one REST API in front of TotalSegmentator, MOOSE, MRSegmentator, stock nnU-Net,
       FastSurfer and SynthStrip, on Apple Silicon, CUDA or CPU. Every network offered here is reached
       through it.`,
      `<b>TotalSegmentator</b> — Wasserthal J., Breit H., Meyer M., Pradella M., Hinck D., Sauter A., et al.
       <i>TotalSegmentator: Robust Segmentation of 104 Anatomic Structures in CT Images.</i>
       Radiology: Artificial Intelligence 5(5), 2023. doi:10.1148/ryai.230024. Its published
       terminology is also where the structure names and colors in this module come from.`,
      `<b>MOOSE</b> — Shiyam Sundar L. K., et al. <i>Fully Automated, Semantic Segmentation of
       Whole-Body 18F-FDG PET/CT Images Based on Data-Centric Artificial Intelligence.</i>
       Journal of Nuclear Medicine 63(12), 2022. doi:10.2967/jnumed.122.264063`,
      `<b>nnU-Net</b>, the method behind every task offered here — Isensee F., Jaeger P. F.,
       Kohl S. A. A., Petersen J., Maier-Hein K. H. <i>nnU-Net: a self-configuring method for deep
       learning-based biomedical image segmentation.</i> Nature Methods 18(2), 2020.
       doi:10.1038/s41592-020-01008-z`,
      `On comparing these models to each other — Giebeler L., Krishnaswamy D., Clunie D.,
       Wasserthal J., Shiyam Sundar L. K., Diaz-Pinto A., Maier-Hein K. H., Xu M., Menze B.,
       Pieper S., Kikinis R., Fedorov A. <i>In search of truth: evaluating concordance of AI-based
       anatomy segmentation models.</i> Journal of Medical Imaging 13(6), 2026.
       doi:10.1117/1.JMI.13.6.062204`,
    ],
    // Shown again: the network list read again too (a network added to the server meanwhile; finding 11).
    onShow: () => { rereadNetworks = true; void poll(); },
    mount(el) { root = el; render(); void poll(); },
  });
}
