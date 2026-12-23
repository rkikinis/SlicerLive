// A LIST UNDER ITS BUTTON (Load / Save, redesigned; Ron, 2026-12-22, on mockups/load-save-page-2026-12-22.html in version 2's
// folder: "Load save mockup looks good"): the list of databases and the list of scenes open the same way, in the page's top
// layer (inside the column they were cut off by it), and close the same way: a click elsewhere, Escape, the window resized,
// or the button scrolled away from under it. The rows' words are made here too, as plain functions, so they are tested.

import type { BrowseScene, Database } from "./asks.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The pull-down triangle, drawn (15 px; the ▾ letter draws narrower than the text beside it: MODULE-DESIGN-RULES). */
export const CARET = `<svg class="sl-pick-car" viewBox="0 0 15 15" aria-hidden="true"><path d="M1.5 4h12L7.5 12z"/></svg>`;

/** A name, a fact at the right, and at most two lines of what it holds; all of it in the tooltip. */
function rowHtml(o: { data: string; current: boolean; name: string; fact: string; words: string; none?: string; tip: string }): string {
  return `<button type="button" role="option" aria-selected="${o.current}" class="sl-scene-row sl-pick-row${o.current ? " sl-pick-cur" : ""}" ${o.data} title="${esc(o.tip)}">`
    + `<span class="sl-pick-name">${esc(o.name)}</span><span class="sl-pick-fact">${esc(o.fact)}</span>`
    + (o.words ? `<span class="sl-pick-words">${esc(o.words)}</span>` : o.none ? `<span class="sl-pick-words sl-pick-none">${esc(o.none)}</span>` : "") + `</button>`;
}

/** What a database holds, from its description (kept as JSON in the record file; an older one is plain words). */
export function databaseWords(d: Pick<Database, "description">): { holds: string; patientData?: boolean } {
  try {
    const w = JSON.parse(d.description || "{}") as { holds?: string; patientData?: boolean } | null;
    return w && typeof w === "object" ? { holds: (w.holds ?? "").trim(), patientData: w.patientData } : { holds: d.description ?? "" };
  } catch { return { holds: (d.description ?? "").trim() }; }
}

export function databaseRow(d: Pick<Database, "name" | "description" | "current" | "counts">): string {
  const w = databaseWords(d), n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const patients = n(d.counts.patients, "patient", "patients");
  return rowHtml({ data: `data-name="${esc(d.name)}"`, current: !!d.current, name: d.name, fact: patients, words: w.holds, none: "No description yet",
    tip: [w.holds, `${patients}, ${d.counts.series} series${w.patientData === false ? "; public data" : w.patientData ? "; not public" : ""}`].filter(Boolean).join("\n") });
}

/** The day a scene was saved, in local time; with the time of day where two would read the same. */
export function dayOfScene(iso?: string, time = false): string {
  const d = iso ? new Date(iso) : undefined, two = (k: number) => String(k).padStart(2, "0");
  return d && !isNaN(d.getTime()) ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}${time ? ` ${two(d.getHours())}:${two(d.getMinutes())}` : ""}` : "";
}

type SceneOfList = Pick<BrowseScene, "uid" | "name" | "v" | "produced_at" | "sceneDescription">;
/** The scenes that share their name and day with another: their rows say the time too (MODULE-DESIGN-RULES, "where results must
 *  be told apart"; critic 2026-12-22, finding 8). */
export function scenesAlike(all: readonly SceneOfList[]): Set<string> {
  const by = new Map<string, string[]>();
  for (const s of all) { const k = JSON.stringify([s.name, dayOfScene(s.produced_at)]); by.set(k, [...(by.get(k) ?? []), s.uid]); }
  return new Set([...by.values()].filter((u) => u.length > 1).flat());
}
export function sceneRow(s: SceneOfList, current: boolean, tip: string, time = false): string {
  return rowHtml({ data: `data-uid="${esc(s.uid)}"`, current, name: s.name, fact: dayOfScene(s.produced_at, time), words: (s.sceneDescription ?? "").trim(), tip });
}

/** The scenes a search leaves: every word typed is in the name, the day or the description. */
export function scenesFound<T extends SceneOfList>(all: readonly T[], typed: string): T[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((s) => { const t = `${s.name} ${dayOfScene(s.produced_at)} ${s.sceneDescription ?? ""}`.toLowerCase(); return words.every((w) => t.includes(w)); });
}

export interface ListPop { el: HTMLElement; close(): void }

/** Opens an empty list under `btn`; the caller fills `el`. */
export function openListPop(btn: HTMLElement, o: { className?: string; label: string; onClose?(): void }): ListPop {
  const pop = document.createElement("div");
  pop.className = `sl-scene-pop sl-pick-pop${o.className ? ` ${o.className}` : ""}`;
  pop.setAttribute("aria-label", o.label);
  const r = btn.getBoundingClientRect(), top0 = r.top;
  const width = Math.min(Math.max(r.width, 442), innerWidth - 8);
  pop.style.width = `${width}px`;
  pop.style.left = `${Math.max(4, Math.min(r.left, innerWidth - width - 4))}px`;
  const below = innerHeight - r.bottom - 12, above = r.top - 12;
  if (below < 240 && above > below) { pop.style.bottom = `${innerHeight - r.top + 4}px`; pop.style.maxHeight = `${above}px`; }
  else { pop.style.top = `${r.bottom + 4}px`; pop.style.maxHeight = `${Math.max(160, below)}px`; }
  const inside = (e: Event) => pop.contains(e.target as Node) || btn.contains(e.target as Node);
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    pop.remove();
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", key, true);
    document.removeEventListener("scroll", scrolled, true); removeEventListener("resize", close);
    o.onClose?.();
  };
  const outside = (e: Event) => { if (!inside(e)) close(); };
  const scrolled = (e: Event) => { if (!pop.contains(e.target as Node) && Math.abs(btn.getBoundingClientRect().top - top0) > 2) close(); };
  // Escape closes it; the arrows go through the rows, from the search box too.
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); btn.focus(); return; }
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !inside(e)) return;
    const rows = [...pop.querySelectorAll<HTMLElement>(".sl-pick-row")];
    if (!rows.length) return;
    e.preventDefault();
    const at = rows.indexOf(document.activeElement as HTMLElement), cur = rows.findIndex((x) => x.classList.contains("sl-pick-cur"));
    const to = at < 0 ? Math.max(0, cur) : Math.max(0, Math.min(rows.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
    rows[to].focus();
  };
  // The keyboard goes to the list (Safari's engine, Albula's own window, does not give a clicked button the keyboard, so the
  // arrows had nowhere to go: finding 7).
  pop.tabIndex = -1;
  document.body.appendChild(pop);
  pop.focus({ preventScroll: true });
  btn.setAttribute("aria-expanded", "true");
  document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", key, true);
  document.addEventListener("scroll", scrolled, true); addEventListener("resize", close);
  return { el: pop, close };
}
