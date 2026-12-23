// Albula version 2 core (step 3a, 2026-11-13): carried from version 1's render/demos/row-actions.ts (at 200fe11), unchanged except
// for where it finds the pictures (the core's own set, pictures.ts), and that its listeners wait for a real page (the
// build's test runs the program against a stand-in).
//
// NAMES AND ROW ACTIONS -- the module template's rule (Ron, 2026-10-14: "an easy way (minimum number of clicks, no
// reading directions) to rename"; "This behavior should be part of the template for modules"; the workspace's
// version 1's PALETTE.md, "Names and row actions"; mockup mockups/rename-2026-10-14.html).
//
//   - The name is its own edit field: a pencil on hover, one click turns it into a text box with the old name selected;
//     Enter keeps the new name, Esc or clicking away unchanged cancels.
//   - A ⋯ button at the end of a row holds every other action on it (Remove first).
//   - A right-click on the row opens the same menu.
// In a row that a click SELECTS (Segmentations chooses the tree it shows), the first click selects and a click on the
// name of the row already selected renames it -- as Finder does; the pencil shows only where a click would rename.
//   - A NAME REFUSED IS SAID, ON THE ROW (2026-11-15, Ron approving the mockup mockups/save-rename-2026-11-15.html; the
//     critic of the research, finding 6: a refused name snapped back without a word). `commit` returns nothing when the
//     name is kept, or the refusal in plain words (now or later: a database's rename asks the server). Refused after
//     Enter, the box opens again with the refused name and the words under it, to correct or Esc; refused when the box
//     lost focus, the old name stays and the words show under the row for a while.

/** THE KEY THAT RENAMES THE CHOSEN ROW, as the computer's file manager has it (version 2, step 6 piece 4; the design rules,
 *  2026-11-20, and the approved mockup mockups/segmentations-panel-2026-11-21.html): Return in the Finder on a Mac, F2 in
 *  Windows' Explorer and in Linux's file managers. */
export function isRenameKey(e: KeyboardEvent): boolean {
  const mac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent || "");
  return !e.metaKey && !e.ctrlKey && !e.altKey && (mac ? e.key === "Enter" : e.key === "F2");
}

/** The rename key's name on this computer, for Help and tooltips ("the screen names the key of the computer it runs on"). */
export function renameKeyName(): string {
  const mac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent || "");
  return mac ? "Return" : "F2";
}

/** What `commit` answers: nothing (kept), or why not, in plain words. */
export type RenameAnswer = string | undefined | void;
import { decorate } from "./pictures.ts";

export interface RowAction { label: string; run: () => void; title?: string }

/** Make `nameEl` rename on a click. `selected`, when given, says whether a click should rename now (the row is chosen). */
export function makeNameEditable(nameEl: HTMLElement, opts: { get: () => string; commit: (name: string) => RenameAnswer | Promise<RenameAnswer>; selected?: () => boolean }): void {
  const armed = () => !opts.selected || opts.selected();
  const paint = () => { nameEl.classList.toggle("sl-name-edit", armed()); };
  paint();
  nameEl.addEventListener("mouseenter", paint);
  nameEl.addEventListener("click", (e) => {
    if (!armed()) return;                                   // the row's own click (selection) goes on
    e.stopPropagation();
    startEditing(nameEl, opts.get(), opts.commit);
  });
}

/** Turn `nameEl` into a text box now (the ⋯ menu's Rename uses this too). */
export function startEditing(nameEl: HTMLElement, current: string, commit: (name: string) => RenameAnswer | Promise<RenameAnswer>, tried?: { name: string; why: string }): void {
  if (nameEl.querySelector("input.sl-name-input")) return;
  clearRefusal(nameEl);
  const shown = [...nameEl.childNodes];
  const input = document.createElement("input");
  input.className = "sl-name-input";
  input.value = tried?.name ?? current;
  if (tried) showRefusal(nameEl, tried.why, false);
  input.setAttribute("aria-label", "New name");
  nameEl.replaceChildren(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (keep: boolean | "enter") => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    nameEl.replaceChildren(...shown);
    clearRefusal(nameEl);
    if (!(keep && v && v !== current)) return;
    const said = (why: RenameAnswer) => {
      if (!why) return;
      if (keep === "enter") startEditing(nameEl, current, commit, { name: v, why });
      else showRefusal(nameEl, why, true);
    };
    try {
      const a = commit(v);
      if (a instanceof Promise) a.then(said, (e) => said(`The name was not kept: ${(e as Error).message}`));
      else said(a);
    } catch (e) {
      said(`The name was not kept: ${(e as Error).message}`);
    }
  };
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();                                    // the views' keyboard shortcuts must not see the typing
    if (e.key === "Enter") { e.preventDefault(); finish("enter"); }
    else if (e.key === "Escape") { e.preventDefault(); finish(false); }
  });
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("click", (e) => e.stopPropagation());
  input.addEventListener("dblclick", (e) => e.stopPropagation());
}

/** The words of a refused name, under the row that holds `nameEl` (one at a time per row). `fade`: gone after a while. */
function showRefusal(nameEl: HTMLElement, why: string, fade: boolean): void {
  const row = nameEl.closest(".sl-sh-row, .sl-mdb-row, [data-row]") as HTMLElement | null ?? nameEl.parentElement;
  if (!row) return;
  clearRefusal(nameEl);
  const note = document.createElement("div");
  note.className = "sl-name-refused";
  note.setAttribute("role", "alert");
  note.textContent = why;
  row.insertAdjacentElement("afterend", note);
  refusals.set(nameEl, note);
  if (fade) setTimeout(() => { if (refusals.get(nameEl) === note) clearRefusal(nameEl); }, 8000);
}
const refusals = new WeakMap<HTMLElement, HTMLElement>();
function clearRefusal(nameEl: HTMLElement): void {
  refusals.get(nameEl)?.remove();
  refusals.delete(nameEl);
}

let openMenu: HTMLElement | null = null;
const closeMenu = () => { openMenu?.remove(); openMenu = null; };
if (typeof document !== "undefined" && typeof document.addEventListener === "function") { // not in the build test's stand-in
  document.addEventListener("click", (e) => { if (openMenu && !openMenu.contains(e.target as Node)) closeMenu(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
  document.addEventListener("scroll", closeMenu, true);
}

function showMenu(x: number, y: number, actions: RowAction[]) {
  closeMenu();
  if (!actions.length) return;
  const m = document.createElement("div");
  m.className = "sl-row-menu";
  m.setAttribute("role", "menu");
  for (const a of actions) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "menuitem");
    b.textContent = a.label;
    if (a.title) b.title = a.title;
    b.addEventListener("click", (e) => { e.stopPropagation(); closeMenu(); a.run(); });
    m.appendChild(b);
  }
  document.body.appendChild(m);
  // On screen, below and left of the pointer when there is room.
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 4))}px`;
  m.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 4))}px`;
  openMenu = m;
}

/** A ⋯ button at the end of `row` and the same menu on a right-click. Returns the button. */
export function addRowMenu(row: HTMLElement, actions: () => RowAction[], what = "this"): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "sl-more";
  b.textContent = "⋯";
  b.title = `More for ${what}`;
  b.setAttribute("aria-haspopup", "menu");
  decorate(b, "more", { only: true });   // Wendy Plesniak's "more" (icon set v2; the mockup's lists: "her ⋯")
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    if (openMenu) { closeMenu(); return; }
    const r = b.getBoundingClientRect();
    showMenu(r.left, r.bottom + 2, actions());
  });
  row.appendChild(b);
  row.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); showMenu(e.clientX, e.clientY, actions()); });
  return b;
}
