// WHAT IS SAID WHEN SCANS OPEN. ANOTHER PATIENT'S SCANS ARE OPEN: asked before more are opened (version 1's askAboutOpen, load-panel.ts; Ron,
// 2026-10-22: "it should ask whether I load a scene or individual series"). Close them, keep them and add, or stop. One
// question for every way in: the database window, Files…, a drop.

import { logLine } from "../../core/log.ts";
import type { AppShell } from "../../core/frame/frame.ts";
import type { OpenScans } from "./asks.ts";
import { unsavedWorkOn } from "../../core/unsaved-work.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** `incoming`: the patients of what is about to open (their Patient IDs, else names). Resolves "go" (nothing to ask, kept,
 *  or closed) or "stop". As today (logic/loaded-elsewhere.ts): the patient is the Patient ID, whatever database the scan
 *  came from; what has no known patient (a volume file) is not counted; a series is one thing however many volumes it
 *  has (critic 2026-11-13, finding 6). `_database` is kept for the callers; the database does not decide. */
export async function askAboutOtherPatients(shell: AppShell, open: OpenScans, _database: string, incoming: Set<string>): Promise<"go" | "stop"> {
  const known = new Set([...incoming].filter(Boolean));
  if (!known.size) return "go";
  const others = open.list().filter((s) => s.patient && !known.has(s.patient));
  if (!others.length) return "go";
  // One per series: its first volume's name stands for it.
  const series = new Map<string, typeof others>();
  for (const s of others) series.set(`${s.database}\u0000${s.series}`, [...(series.get(`${s.database}\u0000${s.series}`) ?? []), s]);
  const items = [...series.values()];
  const named = (list: typeof others) => esc(open.nameOf(list[0].scan)) + (list.length > 1 ? ` (${list.length} volumes)` : "");
  // Closed with its × unanswered: Stop (critic 2026-11-19, piece 3a, finding 6: Load series stayed on "Loading…").
  const choice = await new Promise<"close" | "keep" | "stop">((resolve) => shell.notify({
    onClose: () => resolve("stop"),
    title: `${items.length === 1 ? "One thing" : `${items.length} things`} of another patient ${items.length === 1 ? "is" : "are"} open`,
    body: `<b>${items.slice(0, 4).map(named).join("</b><br><b>")}</b>` + (items.length > 4 ? `<br>… and ${items.length - 4} more` : "") + lostWith(others.map((s) => s.scan)),
    actions: [
      { label: "Close them, then load", primary: true, onClick: () => resolve("close") },
      { label: "Keep them and add", onClick: () => resolve("keep") },
      { label: "Stop", onClick: () => resolve("stop") },
    ],
  }));
  if (choice === "stop") return "stop";
  if (choice === "close") open.closeAll(others.map((s) => s.scan));
  return "go";
}

/** THE SLICES ARE NOT EVENLY SPACED: since 2026-11-26 in the warnings icon (scenes/page/open-scans.ts sets it, by its
 *  series, while it is open; Ron: "q2 yes", by his "Consolidated"), not a card that goes at OK; the session's log keeps
 *  the words (the review of 2026-11-28: they went to the browser's console, which Albula's window does not show). */
export function sayWarnings(_shell: AppShell, warnings: string[]): void {
  for (const w of new Set(warnings)) logLine("details", w);
}

/** WHAT CLOSING THEM WOULD LOSE, named in the question (step 7 piece 1; MODULE-DESIGN-RULES.md:109-112): segmentations on
 *  them not saved in a database (the core's unsaved work by the scans it lies on). Empty when none. */
export function lostWith(scans: readonly string[]): string {
  const lost = unsavedWorkOn(scans);
  return lost.length ? `<br><br>Closing them also closes, and so loses:<br>${lost.map(esc).join("<br>")}` : "";
}
