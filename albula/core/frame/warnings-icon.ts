// THE WARNINGS ICON, WITH THE LOG (Albula version 2, 2026-11-25; the log 2026-11-26). Ron, on the status line's "Too thin
// or small to draw in 3D…": "what am I missing and what can I do about it?"; "How about an exclamation sign/ icon to turn
// on or off a pop up?"; "a single icon in the top bar? Consolidated"; "Yes, consistent with the jobs icon"; on the mockup
// (version 2's mockups/warnings-icon-2026-11-25.html), "Yes". 2026-11-26 (version 2's DECISIONS.md; the mockup
// mockups/log-and-archive-2026-11-26.html): the log has "a archive that holds about a week's worth of data. User can
// change the duration. Archive is reachable from the popup when you open the log for the current session"; "could we
// unify this and the log icon to one and use the triangle with exclamation point"; the archive's button beside Copy; the
// days at the top of the archive; the badge in the style of his picture; it counts "a": the warnings that hold now and
// the warnings added to the log since the pop-up was last opened. Then "yes" to build it.
//
// The core's: it shows the core's one list of what the picture does not show (core/warnings.ts) and the core's log
// (core/log.ts writes, core/server/log.ts keeps and reads), and knows nothing of where a warning comes from.
//
//   dimmed                  nothing to warn about, nothing new in the log
//   bright, with the count  so many warnings that hold, and notices and warnings in the log not yet seen (10:11, Ron: "The
//                           triangle should just notify and let the user classify")
//
// A click turns the pop-up on, another turns it off: it stays while the person works, and follows the list as it changes.
// On top, the warnings that hold now; below, this session's log (All or Warnings; Details adds the timings), with
// "Earlier sessions ›" and Copy. The earlier sessions (the archive) in the same pop-up, the days kept at its top. Slicer's
// own warning picture (Wendy Plesniak's set, frame/pictures.ts). Its place: the right end of the toolbar, after the jobs
// icon.

import { decorate } from "./pictures.ts";
import { onWarnings, warnings } from "../warnings.ts";
import { linesWritten, markSeen, onLog, unseenNews } from "../log.ts";
import { keyed } from "../page-key.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Lines of a warning's list shown before "all N". */
const FIRST = 3;

interface Line { t: string; kind: "message" | "notice" | "warning" | "details"; text: string }
interface Session { id: string; start: string; end: string; lines: number }

/** "20:49:28" from a stored time ("2026-11-25T20:49:28.967-05:00"), as it was written (local). */
const clock = (t: string) => t.slice(11, 19);
/** "Wednesday, Nov 25" from a stored time's day, as it was written. */
export function dayOf(t: string): string {
  const [y, m, d] = t.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });
}

/** The badge's number (Ron, 2026-11-26, "a" twice): the warnings that hold, and the notices and warnings added to the log
 *  since it was last opened that are not among them. */
export function badgeCount(held: readonly string[], unseen: ReadonlySet<string>): number {
  const now = new Set(held);
  return now.size + [...unseen].filter((k) => !now.has(k)).length;
}

export function mountWarningsIcon(toolbar: HTMLElement): { detach(): void } {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "sl-tool sl-bar-ico sl-warn idle";
  b.textContent = "Warnings and the log";
  decorate(b, "warnings", { only: true });
  const count = document.createElement("span");
  count.className = "sl-warn-count";
  count.hidden = true;
  b.appendChild(count);
  const panel = document.createElement("div");
  panel.className = "sl-warn-panel";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Warnings and the log");
  const warnPart = document.createElement("div");
  const logPart = document.createElement("div");
  logPart.className = "sl-log";
  panel.append(warnPart, logPart);
  toolbar.append(b);
  document.body.appendChild(panel);
  /** The warnings whose whole list is open, by key (kept while the list changes). */
  const opened = new Set<string>();

  // THE LOG'S STATE: which view (this session, the earlier sessions, one of them), the filter, what was read.
  let soon = 0;
  let view: { at: "now" } | { at: "earlier" } | { at: "session"; s: Session } = { at: "now" };
  let only: "all" | "warnings" = "all";
  let details = false;
  let lines: Line[] = [];
  let since = "";
  /** This session's lines already read when the pop-up was last open: those after them are shaded (new). */
  let seenUpTo = -1, newFrom = Infinity;
  let sessions: Session[] = [];
  let days = 7;
  /** A word on the days asked for; and a read that failed (gone at the next read that works: the critic, finding 11). */
  let why = "", readWhy = "";
  let reading = 0;

  const api = (path: string) => new URL(`api/log${path}`, location.href);
  // Warnings: only the warnings; All: the messages and warnings, and the details when Details is on (the critic, finding 12).
  const shown = () => lines.map((l, i) => ({ ...l, i })).filter((l) => only === "warnings" ? l.kind === "warning" : l.kind !== "details" || details);

  const paintBadge = () => {
    const held = warnings().length;
    const n = badgeCount(warnings().map((w) => w.key), unseenNews());
    b.classList.toggle("idle", !n);
    b.classList.toggle("on", n > 0);
    b.setAttribute("aria-expanded", String(!panel.hidden));
    count.hidden = !n;
    count.textContent = n ? String(n) : "";
    b.title = (held ? `What the picture leaves out or could mislead about: ${held === 1 ? "one warning" : `${held} warnings`}.` : "No warnings about the picture.") +
      (n > held ? ` New in the log: ${n - held}.` : "") + " Click to show or hide the warnings and the log.";
  };

  const paintWarnings = () => {
    warnPart.hidden = view.at !== "now";
    if (panel.hidden || view.at !== "now") return;
    const all = warnings();
    warnPart.innerHTML = `<h3>What the picture leaves out or could mislead about</h3>` + (all.length ? all.map((w) => {
      const list = w.list ?? [];
      const whole = opened.has(w.key) || list.length <= FIRST + 1;
      const shownList = whole ? list : list.slice(0, FIRST);
      return `<div class="sl-warn-item"><div class="sl-warn-where">${esc(w.where)}</div><p>${esc(w.what)}</p>` +
        (list.length ? `<ul>${shownList.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` +
          (whole ? "" : `<button type="button" class="sl-tool sl-warn-all" data-key="${esc(w.key)}">All ${list.length}</button>`) : "") +
        `<p><span class="sl-warn-can">You can:</span> ${esc(w.canDo)}</p></div>`;
    }).join("") : `<p>Nothing: the views show everything that is open.</p>`);
  };

  const rowsHtml = (rows: (Line & { i: number })[], shade: boolean) => rows.length
    ? rows.map((l) => `<div class="sl-log-row${l.kind === "warning" ? " warn" : ""}${l.kind === "details" ? " details" : ""}${shade && l.i >= newFrom ? " new" : ""}"><span class="sl-log-t">${esc(clock(l.t))}</span><span class="sl-log-x">${esc(l.text)}</span></div>`).join("")
    : `<p class="sl-log-none">${only === "warnings" ? "No warnings." : shade ? "Nothing yet." : "No lines."}</p>`;
  const filterBar = (back: string) => `<div class="sl-log-bar">${back}` +
    `<button type="button" class="sl-tool sl-log-btn${only === "all" ? " sel" : ""}" data-do="all" aria-pressed="${only === "all"}">All</button>` +
    `<button type="button" class="sl-tool sl-log-btn${only === "warnings" ? " sel" : ""}" data-do="warnings" aria-pressed="${only === "warnings"}">Warnings</button>` +
    `<button type="button" class="sl-tool sl-log-btn${details ? " sel" : ""}" data-do="details" aria-pressed="${details}" title="Also the timings and other notes, for whoever looks into a problem">Details</button>` +
    `<span class="sl-log-sp"></span>` +
    (view.at === "now" ? `<button type="button" class="sl-tool sl-log-btn" data-do="earlier">Earlier sessions ›</button>` : "") +
    `<button type="button" class="sl-tool sl-log-btn" data-do="copy" title="Copies the lines shown, with their times">Copy</button></div>`;
  const spanOf = (s: Session) => `${esc(dayOf(s.start))}, ${esc(s.start.slice(11, 16))} to ${esc(s.end.slice(11, 16))}${s.start.slice(0, 10) !== s.end.slice(0, 10) ? ` (${esc(dayOf(s.end))})` : ""}`;

  const paintLog = () => {
    if (panel.hidden) return;
    const before = logPart.querySelector<HTMLElement>(".sl-log-rows");
    const atBottom = !before || before.scrollTop + before.clientHeight >= before.scrollHeight - 4;
    const top = before?.scrollTop ?? 0;
    const note = [why, readWhy].filter(Boolean).map((w) => `<p class="sl-log-why">${esc(w)}</p>`).join("");
    if (view.at === "now") {
      logPart.innerHTML = `<h3>This session's log${since ? `, since ${esc(since.slice(11, 16))}` : ""}</h3>` + filterBar("") +
        `<div class="sl-log-rows">${rowsHtml(shown(), true)}</div>` + note;
    } else if (view.at === "earlier") {
      logPart.innerHTML = `<h3>Earlier sessions</h3><div class="sl-log-bar"><button type="button" class="sl-tool sl-log-btn" data-do="now">‹ This session</button>` +
        `<span class="sl-log-sp"></span><label class="sl-log-days" title="Sessions older than this are removed when Albula starts">Keep the log for <input type="number" min="1" max="90" step="1" value="${days}"> days</label></div>` + note +
        (sessions.length ? `<div class="sl-log-sessions">${sessions.map((s, i) => `<button type="button" class="sl-tool sl-log-session" data-i="${i}"><span>${spanOf(s)}</span><span class="sl-log-n">${s.lines === 1 ? "1 line" : `${s.lines} lines`}</span></button>`).join("")}</div>`
          : `<p class="sl-log-none">No earlier sessions kept.</p>`);
    } else {
      logPart.innerHTML = `<h3>${spanOf(view.s)}</h3>` + filterBar(`<button type="button" class="sl-tool sl-log-btn" data-do="earlier">‹ Earlier sessions</button>`) +
        `<div class="sl-log-rows">${rowsHtml(shown(), false)}</div>` + note;
    }
    const rows = logPart.querySelector<HTMLElement>(".sl-log-rows");
    if (rows) rows.scrollTop = atBottom ? rows.scrollHeight : top;
  };

  /** Reads what the view shows from the core's log; a later read wins over an earlier one still on its way. */
  const read = async () => {
    const mine = ++reading;
    try {
      if (view.at === "earlier") {
        const r = await fetch(api(""), { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const o = await r.json() as { days: number; sessions: Session[] };
        if (mine !== reading) return;
        sessions = o.sessions; days = o.days; readWhy = "";
      } else {
        const now = view.at === "now";
        const r = await fetch(api(`/${encodeURIComponent(view.at === "session" ? view.s.id : "current")}`), { cache: "no-store" });
        if (mine !== reading) return;
        if (r.status === 404) { lines = []; readWhy = "This session is no longer in the log: it was removed."; return; }
        if (!r.ok) throw new Error(String(r.status));
        const o = await r.json() as { lines: Line[] };
        if (mine !== reading) return;
        lines = o.lines; readWhy = "";
        if (now) {
          since = lines[0]?.t ?? since;
          if (newFrom === Infinity) newFrom = seenUpTo < 0 ? lines.length : seenUpTo;
          seenUpTo = lines.length;
        }
      }
    } catch {
      if (mine === reading) readWhy = "The log could not be read just now.";
    } finally {
      if (mine === reading) paintLog();
    }
  };

  const place = () => {
    const r = b.getBoundingClientRect();
    panel.style.top = `${Math.round(r.bottom + 6)}px`;
    panel.style.right = `${Math.max(8, Math.round(innerWidth - r.right))}px`;
  };
  const show = (to: typeof view) => {
    view = to; why = ""; readWhy = "";
    if (to.at !== "earlier") lines = [];
    // Back on this session, its warnings are on screen: seen (the critic, finding 6).
    if (to.at === "now") markSeen();
    paintWarnings(); paintLog(); void read();
  };
  b.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    clearTimeout(soon); // a read due when it closes would mark unseen warnings seen (the critic, finding 6)
    if (!panel.hidden) {
      place();
      newFrom = Infinity; // set at the first read: the lines after those read when it was last open are shaded
      only = "all"; // what lit the triangle is shown, whatever was chosen last time (the critic of 2026-11-26, finding 3)
      show({ at: "now" });
    }
    paintBadge();
  });

  const copy = async () => {
    const text = shown().map((l) => `${l.t.slice(0, 10)} ${clock(l.t)} ${l.kind === "message" ? "" : `[${l.kind}] `}${l.text}`).join("\n");
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch { /* not here */ }
      ta.remove();
    }
    const btn = logPart.querySelector<HTMLButtonElement>('[data-do="copy"]');
    if (btn) { btn.textContent = ok ? "Copied" : "Not copied"; setTimeout(() => { if (btn.isConnected) btn.textContent = "Copy"; }, 1500); }
  };

  panel.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const key = t.closest<HTMLElement>(".sl-warn-all")?.dataset.key;
    if (key) { opened.add(key); paintWarnings(); return; }
    const s = t.closest<HTMLElement>(".sl-log-session");
    if (s) { const one = sessions[Number(s.dataset.i)]; if (one) show({ at: "session", s: one }); return; }
    const d = t.closest<HTMLElement>("[data-do]")?.dataset.do;
    if (d === "all" || d === "warnings") { only = d; paintLog(); }
    else if (d === "details") { details = !details; paintLog(); }
    else if (d === "copy") void copy();
    else if (d === "earlier") show({ at: "earlier" });
    else if (d === "now") show({ at: "now" });
  });
  panel.addEventListener("change", async (e) => {
    const input = (e.target as HTMLElement).closest<HTMLInputElement>(".sl-log-days input");
    if (!input) return;
    const n = Number(input.value);
    if (!Number.isInteger(n) || n < 1 || n > 90) { why = "The log is kept from 1 to 90 days."; paintLog(); return; }
    try {
      const r = await fetch(api(""), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ days: n }) }));
      const o = await r.json().catch(() => ({})) as { ok?: boolean; why?: string };
      why = r.ok && o.ok ? "" : (o.why ?? "The number of days could not be kept.");
    } catch { why = "The number of days could not be kept."; }
    void read();
  });

  // While the pop-up shows this session, new lines are read in (a little later, once for a burst of lines), and the
  // warnings among them count as seen.
  let lastLines = linesWritten();
  const onNews = () => {
    // On screen, this session's new lines are seen at once: the count does not rise for a moment (the critic, finding 9).
    if (!panel.hidden && view.at === "now" && unseenNews().size) { markSeen(); return; }
    paintBadge();
    if (panel.hidden || view.at !== "now" || linesWritten() === lastLines) return;
    lastLines = linesWritten();
    clearTimeout(soon);
    soon = setTimeout(() => { if (!panel.hidden && view.at === "now") void read(); }, 250);
  };
  const onResize = () => { if (!panel.hidden) place(); };
  // Escape turns it off, as it closes the jobs list (and not while a question takes the key, or the days are typed).
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && !panel.hidden && !document.querySelector(".sl-modal") && !(e.target as HTMLElement | null)?.closest?.(".sl-log-days")) { panel.hidden = true; clearTimeout(soon); paintBadge(); }
  };
  document.addEventListener("keydown", onKey);
  addEventListener("resize", onResize);
  const stopW = onWarnings(() => { paintBadge(); paintWarnings(); });
  const stopL = onLog(onNews);
  paintBadge();
  return { detach() { stopW(); stopL(); clearTimeout(soon); removeEventListener("resize", onResize); document.removeEventListener("keydown", onKey); panel.remove(); b.remove(); } };
}
