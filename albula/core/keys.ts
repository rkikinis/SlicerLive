// REMINDERS OF THE MOUSE AND KEYS, THE CORE'S SERVICE (Albula version 2, step 4 part 6; Ron, 2026-11-18: "remember that we
// should have reminders of keyboard shortcuts such as ctrl+alt. Check on v1", then "again the cheatsheet is a service that
// modules and viewers should use. It should use the v2 architecture"). Page code, nothing medical.
//
// VERSION 1'S RULE AND CODE (its design rules, "Every tool shows its mouse and keys"; Ron, 2026-10-31: "cheatsheets in every
// effect to remind the user of modifiers, with tool tips explaining in layperson's terms"; its line, CheatLine in
// render/demos/seg-tools/registry.ts at the branch v1, kept as it was: keys, does, tip): each thing that answers the mouse
// or keys lists them, the action on the left, what it does in a few words on the right, a tooltip saying it in plain
// words; one shared part draws it the same way everywhere (core/frame/keys-box.ts, version 1's list). Version 1 also had a
// Keyboard shortcuts window opened from its Welcome module (its working record, 2026-09-25): here too, page/welcome.ts,
// collating every place's lines (Ron, 2026-11-19: "in each module the module specific and a collation in welcome"). WHERE VERSION 2 DIFFERS, AS ITS ARCHITECTURE ASKS: version 1's lines lived in each tool of the Segment Editor;
// here they are the core's page service (Ron: "the cheatsheet is a service that modules and viewers should use"), so the
// views and every module add theirs the same way.
//
// THE CORE'S WAY, as its right-click menu and data probe (core/view-menu.ts, core/probe.ts): made once by the page
// (page/main.ts), handed to the views and to each module's page half; each adds its lines for where they apply ("slice
// views", "3D views", or its own name) and shows the lines of where it is; nobody holds another's lines.

/** One line of a cheatsheet, version 1's CheatLine: the mouse or key action (written the Windows way, "Ctrl+Alt"; shown in
 *  the words of the computer, keyWords), what it does in a few words, and a tooltip in plain words. */
export interface KeyLine { keys: string; does: string; tip: string }

/** Where lines apply: the slice views, the 3D views, or a module by its name. */
export type KeysWhere = "slice views" | "3D views" | (string & {});

export class Keys {
  #lines = new Map<string, { owner: string; lines: KeyLine[] }[]>();
  #listeners = new Set<() => void>();

  /** Adds `owner`'s lines for `where`, replacing what it added there before; returns the taking back. */
  add(where: KeysWhere, owner: string, lines: readonly KeyLine[]): () => void {
    const list = (this.#lines.get(where) ?? []).filter((x) => x.owner !== owner);
    const entry = { owner, lines: lines.map((l) => ({ ...l })) };
    list.push(entry);
    this.#lines.set(where, list);
    this.#changed();
    return () => {
      const now = this.#lines.get(where) ?? [];
      this.#lines.set(where, now.filter((x) => x !== entry));
      this.#changed();
    };
  }

  /** Every line for `where`, in the order the owners added them. */
  linesFor(where: KeysWhere): KeyLine[] {
    return (this.#lines.get(where) ?? []).flatMap((x) => x.lines.map((l) => ({ ...l })));
  }

  /** Every place that has lines, in the order lines were first added there (the Welcome panel's Keyboard shortcuts
   *  window collates them; Ron, 2026-11-19: "in each module the module specific and a collation in welcome"). */
  places(): KeysWhere[] {
    return [...this.#lines].filter(([, list]) => list.some((x) => x.lines.length)).map(([where]) => where);
  }

  /** Told when lines are added or taken back; returns the stop. */
  onChange(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  #changed() {
    for (const fn of this.#listeners) fn();
  }
}

/** Is it a Mac (its keys named Command and Option)? */
export function onMac(): boolean {
  const n = globalThis.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined;
  return /mac/i.test(n?.userAgentData?.platform ?? n?.platform ?? "");
}

/** KEYS IN THE WORDS OF THE COMPUTER IT RUNS ON, IN WORDS AS VERSION 1 WROTE THEM ("Shift-click", "Option-drag"; critic
 *  2026-11-18, part 6, finding 10: symbols had replaced them): on a Mac, Ctrl is Command (Slicer's Ctrl is Command there,
 *  as Qt maps it, and a Control-click is a right-click) and Alt is Option. */
export function keyWords(keys: string, mac = onMac()): string {
  if (!mac) return keys;
  return keys.replace(/\bCtrl\b/g, "Command").replace(/\bAlt\b/g, "Option");
}
