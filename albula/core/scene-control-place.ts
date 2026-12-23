// THE SCENE CONTROL, OFFERED THROUGH THE CORE (Albula version 2, step 5 piece 4b). Page code. Nothing medical.
//
// Version 1 had one scene control, the same button and menu in three places: the toolbar's middle, the Scenes module's "In
// this scene" line, and Load / Save (`render/demos/scene-control.ts` at v1). In version 2, Load / Save saves and opens
// scenes (Ron, 2026-11-19, about 16:25: "Keep strict rule"), and no module reaches into another: Load / Save fills this
// place once with what makes its control, and the toolbar (the page) and the Scenes module ask the place for one, without
// knowing which module made it, as the list of actions on open scans does (core/scan-actions.ts; Ron, 2026-11-17, 12:15,
// "A"). A module that does not run fills nothing: there is then no control to show, and nothing is shown.
//
// THE SAVED SCENES' ROWS TOO (step 5 piece 6a): version 1's Scenes module listed the database's saved scenes, a row each,
// with the look beside the panel (`render/demos/scenes-face.ts` at v1). In version 2 the Scenes module shows them, and Load
// / Save, which saves and opens scenes, makes them (Ron, 2026-11-19, "Keep strict rule": the rows "through a list in the
// core that Load / Save fills"). The same module fills both.

/** Where a control is put: version 1's two options. */
export interface SceneControlOptions {
  /** Never the colored button here (version 1: where the place already has its one yellow). */
  neverColored?: boolean;
  /** The menu opens above the button (default: below, or above when there is no room). */
  up?: boolean;
}

/** The saved scenes' rows, once put into a host element: read again on asking; their look closed (the panel hidden). */
export interface SceneRowsHandle { refresh(): void; close(): void }

/** The core's place for the scene control, made once by the page (page/main.ts). */
export class SceneControlPlace {
  #owner: string | undefined;
  #make: ((o: SceneControlOptions) => HTMLElement) | undefined;

  /** `owner` fills the place; a second module filling it is refused (one scene control). */
  fill(owner: string, make: (o: SceneControlOptions) => HTMLElement): void {
    if (this.#make || (this.#owner && this.#owner !== owner)) throw new Error(`Two modules offer the scene control: ${this.#owner} and ${owner}.`);
    this.#owner = owner;
    this.#make = make;
  }

  /** A new control, to be put where the asker wants it; nothing when no module filled the place. */
  make(o: SceneControlOptions = {}): HTMLElement | undefined {
    return this.#make?.(o);
  }

  #rows: ((host: HTMLElement) => SceneRowsHandle) | undefined;
  /** `owner` offers the saved scenes' rows (the module that offers the control). */
  fillRows(owner: string, mount: (host: HTMLElement) => SceneRowsHandle): void {
    if (this.#owner && this.#owner !== owner) throw new Error(`Two modules offer the scenes: ${this.#owner} and ${owner}.`);
    if (this.#rows) throw new Error(`${owner} offers the saved scenes' rows twice.`);
    this.#owner = owner;
    this.#rows = mount;
  }

  /** The saved scenes' rows, put into `host`; nothing when no module filled the place. */
  rows(host: HTMLElement): SceneRowsHandle | undefined {
    return this.#rows?.(host);
  }

  /** The module that filled it, for the record. */
  owner(): string | undefined {
    return this.#owner;
  }
}
