// WHERE ALBULA'S SETTINGS FOLDER IS, the core's (Albula version 2): the folder, the settings file's path in it, and how a
// place written in the settings ("~/…") becomes a full path. Used by the log (core/server/log.ts), the start link (server.ts) and the
// settings file's writer (albula/settings.ts). Moved here from settings.ts on 2026-11-17 so that the writer can be kept
// to each module's own server/settings.ts (critic 2026-11-17, qa/2026-11-17-settings-by-module.md finding 3). Runs in
// Deno, never in the page.

/** The environment variable that moves the settings folder (for tests). */
export const SETTINGS_DIR_VARIABLE = "ALBULA_SETTINGS_DIR";

export const FILE_NAME = "settings.json";

function home(): string {
  const h = Deno.env.get("HOME");
  if (!h) throw new Error("The home folder is not known (HOME is not set), so the settings cannot be found.");
  return h.replace(/\/+$/, "");
}

/** The settings folder: ALBULA_SETTINGS_DIR if set, otherwise ~/.config/albula. */
export function settingsFolder(): string {
  const redirected = Deno.env.get(SETTINGS_DIR_VARIABLE);
  if (redirected !== undefined) {
    const folder = redirected.replace(/\/+$/, "");
    if (folder === "") throw new Error(`${SETTINGS_DIR_VARIABLE} is set but empty, so the settings folder is not known.`);
    return folder;
  }
  return `${home()}/.config/albula`;
}

/** The settings file's full path. */
export function settingsFile(): string {
  return `${settingsFolder()}/${FILE_NAME}`;
}

/** A place as written in the settings, as a full path: a leading "~/" replaced by the home folder. */
export function fullPath(place: string): string {
  if (place === "~") return home();
  if (place.startsWith("~/")) return `${home()}/${place.slice(2)}`;
  return place;
}
