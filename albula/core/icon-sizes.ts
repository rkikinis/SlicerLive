// THE PICTURES' SIZES ALBULA OFFERS, ONE LIST (Ron, 2026-11-20: "24 is good, use it for all icons", "yes, make it a
// setting"): read by the server (core/server/settings.ts, appearance.ts) and the page (core/frame/icon-size.ts), so the two
// cannot drift apart (critic 2026-11-20, qa/2026-11-20-icon-size-setting.md finding 5). In pixels, smallest first.
// Slicer's own icons are about 16, 21-22 and 32 px (its XSmall, Small and Medium folders, read in its source; critic
// 2026-11-20, qa/2026-11-20-icon-size-small.md finding 1: not 24 and 32 as first said); 16 is also the smallest a lone icon
// may be (the design rules, "Visible at arm's length"; Ron, 2026-11-20: "we should also offer a smaller option. Perhaps
// 16 px?"). A KEPT SETTINGS VERSION NAMES ITS SIZES ITSELF (core/server/settings.ts): a size added or removed here is a new
// version of the settings part.

export const ICON_SIZES = [16, 24, 32] as const;
export type IconSize = typeof ICON_SIZES[number];
/** The size when none was chosen (Ron, 2026-11-20: "24 is good"). */
export const DEFAULT_ICON_SIZE: IconSize = 24;
