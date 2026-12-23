// THE PROGRAMS THE SERVER MAY START, named once (critic 2026-11-13 night, finding 9: they were named again wherever they
// were used). Each caller in albula/ takes its program from here, and the build tool's list of what the server may do
// (server-limits.ts) takes the same names for Deno's limits and the Mac's sandbox; Deno itself (the
// converter and the other Deno programs) is the running Deno. Nothing else is started.
//
// Not here: the system's `open` (a link in the default browser). It started any app or file through the system's
// launcher, outside the sandbox (critic finding 2), so the page opens links itself (window.open) and the server opens
// none; a window of version 2's own will open them from its own program, as Steve's desktop app does (desktop/main.ts).

/** dcm2niix, its maker's ready-made program for this computer, shipped with Albula (vendor/dcm2niix; stage 1 of
 *  the single copy, the image check: database/server/image-check.ts). Its version is named here once. None for a Linux
 *  on ARM: the maker's release has no such program (said in the vendor folder's README). */
export const DCM2NIIX_VERSION = "v1.0.20260724";
const dcm2niixAt = Deno.build.os === "darwin" ? new URL("./vendor/dcm2niix/mac/dcm2niix", import.meta.url)
  : Deno.build.os === "windows" ? new URL("./vendor/dcm2niix/windows/dcm2niix.exe", import.meta.url)
  : Deno.build.os === "linux" && Deno.build.arch === "x86_64" ? new URL("./vendor/dcm2niix/linux/dcm2niix", import.meta.url)
  : undefined;
const local = (u: URL) => { const p = decodeURIComponent(u.pathname); return Deno.build.os === "windows" ? p.replace(/^\/([A-Za-z]:)/, "$1") : p; };
export const DCM2NIIX: string | undefined = dcm2niixAt ? local(dcm2niixAt) : undefined;

export const PROGRAMS = {
  /** The macOS Trash (Delete…, and a database folder moved in: the original to the Trash). */
  trash: "/usr/bin/trash",
  /** The Mac's own open panel (Files… › Choose…), as a small JavaScript for Automation script. */
  osascript: "/usr/bin/osascript",
  /** The free space on a disk (before a database folder is taken in). */
  df: "/bin/df",
  /** dcm2niix (above), started by the converter's own program for the image check. */
  ...(DCM2NIIX ? { dcm2niix: DCM2NIIX } : {}),
} as const;
