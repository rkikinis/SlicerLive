// THE CORE'S TEMPORARY FOLDER, where the scratch places go. Moved out of settings.ts on 2026-11-17: it is not a setting
// (it comes from the environment), and since that day a module uses settings.ts only in its own server/settings.ts (Ron,
// 2026-11-17 morning, "Each module owns its part of the settings file"); the database module's scratch.ts needs this.
// The application's core owns its temporary folder, as Slicer's does (qSlicerCoreApplication::defaultTemporaryPath,
// Base/QTCore/qSlicerCoreApplication.cxx:1560-1571).

/** The environment variable that moves the folder of the scratch places (for tests). */
export const SCRATCH_DIR_VARIABLE = "ALBULA_SCRATCH_DIR";

/** Where the scratch places go (files only looked at: their working copies; made and dropped by the database module, database/server/scratch.ts): ALBULA_SCRATCH_DIR
 *  if set, otherwise "albula" in the Mac's temporary folder ($TMPDIR, else /tmp). Not the settings folder (Ron,
 *  2026-11-13, "I like your proposal"): other programs keep their temporary work in the temporary folder -- Mike's
 *  haversack its jobs in $TMPDIR/haversack-serve (serve.py:7422, version 0.16.0), Slicer in $TMPDIR/Slicer-<user>
 *  (qSlicerCoreApplication.cxx:1560-1571) -- and their settings apart. */
export function scratchTop(): string {
  const redirected = Deno.env.get(SCRATCH_DIR_VARIABLE);
  if (redirected !== undefined) {
    const folder = redirected.replace(/\/+$/, "");
    if (folder === "") throw new Error(`${SCRATCH_DIR_VARIABLE} is set but empty, so the scratch folder is not known.`);
    return folder;
  }
  return `${(Deno.env.get("TMPDIR") || "/tmp").replace(/\/+$/, "")}/albula`;
}
