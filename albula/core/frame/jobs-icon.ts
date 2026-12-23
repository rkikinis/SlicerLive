// THE JOBS ICON (Albula version 2; Ron, 2026-11-17: "How about a visually distinctive icon that changes color when
// activated. When I click on it, it gives me more information. A little bit like the error log in slicer, but I would
// like a different location. And we do not need to use those colors."; its place "a", the right end of the toolbar; after a
// failure nobody saw, "A, your recommendation"; mockup v2/mockups/jobs-icon-2026-11-17.html). The core's: it reads the
// core's one list of jobs (core/server/jobs.ts, GET api/jobs) and knows nothing of what a job does.
//
//   gray                          nothing runs
//   neutral, full, with the count work runs in the background (it was orange; Ron, 2026-11-20: "orange is the alarm
//                                 color", "running be shown in neutral with a count")
//   plain, with a white count     a job failed while the list was closed; until the list is opened
//
// A click opens the list: what runs, how far it has come, its last line, Stop where it can be stopped; what ended within the
// hour and how. One of the few files of ours that send requests (albula/names.test.ts); a stop carries the page's key.

import { keyed } from "../page-key.ts";
import { decorate } from "./pictures.ts";

/** A job as the core's list gives it (core/server/jobs.ts JobFacts). */
interface Job {
  id: string; what: string; canStop: boolean; stopAsked: boolean; began: string;
  state: "running" | "done" | "failed" | "stopped"; done?: number; of?: number; line?: string; ended?: string; why?: string;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clock = (iso?: string) => iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

/** The jobs icon, put at the end of `toolbar`; it reads the list every second while work runs or the list is open, every
 *  five seconds otherwise. */
export function mountJobsIcon(toolbar: HTMLElement): { refresh(): Promise<void> } {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "sl-tool sl-bar-ico sl-jobs idle";
  b.textContent = "Background work";
  decorate(b, "jobs", { only: true });
  const count = document.createElement("span");
  count.className = "sl-jobs-count";
  count.hidden = true;
  b.appendChild(count);
  const panel = document.createElement("div");
  panel.className = "sl-jobs-panel";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Background work");
  toolbar.append(b);
  document.body.appendChild(panel);

  let jobs: Job[] = [];
  /** The failures shown in an open list: a failure not among them is one nobody saw. */
  const seen = new Set<string>();
  let failedToRead = "";
  /** Why a stop was not done, in words; cleared when the list is opened again. */
  let note = "";

  const paint = () => {
    const running = jobs.filter((j) => j.state === "running");
    const unseen = jobs.filter((j) => j.state === "failed" && !seen.has(j.id));
    b.classList.toggle("idle", !running.length && !unseen.length);
    b.classList.toggle("running", running.length > 0);
    b.classList.toggle("failed", !running.length && unseen.length > 0);
    const n = running.length || unseen.length;
    count.hidden = !n;
    count.textContent = n ? String(n) : "";
    b.title = failedToRead ? `Background work: ${failedToRead}`
      : running.length ? `Background work: ${running.length} running. Click for the list.`
      : unseen.length ? `Background work: ${unseen.length === 1 ? "one job" : `${unseen.length} jobs`} ended with a failure. Click for the list.`
      : "Background work: nothing running. Click for the list.";
    if (panel.hidden) return;
    let h = note ? `<div class="sl-jobs-line sl-jobs-bad">${esc(note)}</div>` : "";
    h += `<h3>Running</h3>`;
    if (failedToRead) h += `<div class="sl-jobs-line">${esc(failedToRead)}</div>`;
    else if (!running.length) h += `<div class="sl-jobs-line">Nothing is running.</div>`;
    for (const j of running) {
      const frac = j.of ? Math.max(0, Math.min(1, (j.done ?? 0) / j.of)) : undefined;
      h += `<div class="sl-jobs-job"><div class="sl-jobs-what"><b>${esc(j.what)}</b>` +
        (j.canStop ? `<button type="button" class="sl-tool" data-stop="${esc(j.id)}"${j.stopAsked ? " disabled" : ""} title="Stops it at its next safe point; what is done stays done">${j.stopAsked ? "Stopping…" : "Stop"}</button>` : "") +
        `</div>${frac === undefined ? "" : `<div class="sl-jobs-meter"><i style="width:${Math.round(frac * 100)}%"></i></div>`}` +
        `<div class="sl-jobs-line">${esc(j.line ?? (j.of ? `${j.done ?? 0} of ${j.of}` : "Working…"))}</div></div>`;
    }
    const ended = jobs.filter((j) => j.state !== "running").reverse();
    if (ended.length) {
      h += `<h3>Ended in the last hour</h3>`;
      for (const j of ended) {
        const how = j.state === "failed" ? `<span class="sl-jobs-bad">Failed: ${esc(j.why ?? "no reason was given")}</span>` : j.state === "stopped" ? "Stopped" : "Done";
        h += `<div class="sl-jobs-job"><div class="sl-jobs-what"><span>${esc(j.what)}</span></div><div class="sl-jobs-line">${how}, ${clock(j.ended)}</div></div>`;
      }
    }
    panel.innerHTML = h;
  };

  const refresh = async () => {
    try {
      const r = await fetch(new URL("api/jobs", location.href), { cache: "no-store" });
      if (!r.ok) throw new Error(`the server answered ${r.status}`);
      jobs = (await r.json()).jobs as Job[];
      failedToRead = "";
    } catch (e) {
      // Not the last look kept, as if work still ran (critic 2026-11-17, qa/2026-11-17-module-switching.md finding 7: it
      // stayed orange with "2 running" when the server was gone): nothing known runs, and the tooltip and list say why.
      jobs = [];
      failedToRead = /fetch|load failed|network/i.test((e as Error).message) ? "Albula's server does not answer: it may have been quit." : `The list of background work could not be read: ${(e as Error).message}.`;
    }
    if (!panel.hidden) for (const j of jobs) if (j.state === "failed") seen.add(j.id);
    paint();
  };

  const place = () => {
    const r = b.getBoundingClientRect();
    panel.style.top = `${Math.round(r.bottom + 6)}px`;
    panel.style.right = `${Math.max(8, Math.round(innerWidth - r.right))}px`;
  };
  b.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) { note = ""; place(); for (const j of jobs) if (j.state === "failed") seen.add(j.id); }
    paint();
  });
  document.addEventListener("mousedown", (e) => { if (!panel.hidden && !panel.contains(e.target as Node) && !b.contains(e.target as Node)) { panel.hidden = true; } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) panel.hidden = true; });
  panel.addEventListener("click", async (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-stop]")?.dataset.stop;
    if (!id) return;
    const r = await fetch(new URL(`api/jobs/${encodeURIComponent(id)}/stop`, location.href), keyed({ method: "POST" })).catch(() => undefined);
    note = !r ? "The stop could not be asked: the server did not answer." : r.ok ? "" : (await r.json().catch(() => ({})))?.why ?? `The server answered ${r.status}.`;
    await refresh();
  });

  const loop = async () => {
    await refresh();
    const busy = !panel.hidden || jobs.some((j) => j.state === "running");
    setTimeout(loop, busy ? 1000 : 5000);
  };
  void loop();
  return { refresh };
}
