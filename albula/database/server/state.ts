// WHERE THE DATABASES ARE AND WHICH IS CURRENT, the database module's own state (Albula version 2; SERVER-CORE.md item 3:
// "the database module's; other modules ask it"). ONE OBJECT, made once when the server starts and shared by everything
// of the module that needs it: its answers, Manage databases, its services to other modules (offers.ts), and its
// background work (background.ts). Before 2026-11-16 evening the background work had a copy of its own, read at start, so
// a database added during the session got no copy of its record file when Albula quit (completeness review,
// qa/2026-11-16-server-core-completeness.md finding 9).
//
// ONE WRITER (critic 2026-11-16 overnight, qa/2026-11-16-overnight-cleanups.md findings 1 and 2): every change to the
// lists and to the database Albula opens goes through `change`, which keeps it (in the settings, in the app) and then
// makes it the state's. Before, Manage wrote the settings itself and then read the settings' lists back over the state,
// and choosing a database went through a second way of its own; in the app the two agreed, but a server given a state of
// its own (a test's) lost its lists at the first change.


/** What a change touches: the database Albula opens, the databases listed from elsewhere, those switched off. */
export interface DatabaseLists {
  current?: string;
  others?: string[];
  notInUse?: string[];
}

/** The databases folder (`top`) and the lists (from the settings; tests give their own), where a change to the lists is
 *  kept (the settings in the app, settings.ts `keepInSettings`; a stand-in in the tests), and the Trash (a stand-in in the
 *  tests). Made from the settings by settings.ts `stateFromSettings`, which only the server (server.ts) and the tests
 *  call: no other file of a module may use its settings.ts (the build's check, tools/build-lib.ts halvesProblems). */
export interface DatabaseState extends DatabaseLists {
  top: string;
  /** Called only by `change`, the lists' one writer. */
  keep: (change: DatabaseLists) => Promise<void>;
  trash?: (path: string) => Promise<void>;
}

/** The lists as they are, for a change to be made from. */
export type ListsNow = { current?: string; others: string[]; notInUse: string[] };

const turns = new WeakMap<DatabaseState, Promise<unknown>>();

/** THE ONE WRITER of the lists. `fn` gets the lists as they are once every change begun before it has finished, and
 *  returns what to change (or nothing). The change is kept first, then made the state's, so a change that could not be
 *  kept leaves the state as it was. One at a time per state, as the settings' own writes are (settings.ts). */
export function change(state: DatabaseState, fn: (now: ListsNow) => DatabaseLists | undefined): Promise<void> {
  const work = async () => {
    const c = fn({ current: state.current, others: [...(state.others ?? [])], notInUse: [...(state.notInUse ?? [])] });
    if (!c || !Object.keys(c).length) return;
    await state.keep(c);
    Object.assign(state, c);
  };
  const mine = (turns.get(state) ?? Promise.resolve()).then(work, work);
  turns.set(state, mine.catch(() => {}));
  return mine;
}
