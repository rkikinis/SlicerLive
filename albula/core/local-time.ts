// TIMES IN LOCAL TIME, THE OFFSET KEPT (Ron, 2026-11-21: "utc and local time is a constant source of confusion ... UTC is
// convenient for claude and confusing to humans. for humans converting to local time is an effort."; the rule in the
// workspace's MODULE-DESIGN-RULES.md, Words; the sweep, TIMES-SWEEP.md). The one place a time to be stored is made: local
// time with its offset, ISO 8601 ("2026-11-21T10:08:00.000-05:00"), never a bare UTC time ending in "Z". It reads right as
// it stands and is still exact.
//
// Times stored before 2026-11-21 stay as they are (nothing in a database is rewritten): most are UTC with a "Z"; some have
// no zone at all (the catalog's `added`, about 60,000 rows, and `attributes.recorded`: UTC with the "Z" cut off, by
// version 1 and version 2 alike; its critic, finding 5). The forms do not sort as text, so a stored time is compared as a
// moment: `momentOf` here, `julianday()` in SQLite, both reading a time without a zone as UTC, so the two agree.
// Page-safe (no Deno): the page and the server both use it.

const two = (n: number) => String(n).padStart(2, "0");

/** `d` (now when absent) as local time with its offset, to the millisecond. */
export function localStamp(d: Date = new Date()): string {
  const off = -d.getTimezoneOffset(); // minutes east of UTC
  const sign = off < 0 ? "-" : "+";
  const a = Math.abs(off);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` +
    `.${String(d.getMilliseconds()).padStart(3, "0")}${sign}${two(Math.floor(a / 60))}:${two(a % 60)}`;
}

/** The local day of `d`, YYYY-MM-DD. */
export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** A stored time (either form) as milliseconds since 1970; NaN for none or one that cannot be read. */
export function momentOf(s: string | null | undefined): number {
  if (!s) return NaN;
  // A space for the "T" (SQLite's own form; its critic, finding 4) read as the "T".
  const t = /^\d{4}-\d\d-\d\d \d\d:/.test(s) ? s.replace(" ", "T") : s;
  // A date and time with no zone is UTC (as SQLite's julianday reads it; JavaScript would read it as local).
  return Date.parse(/T\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(t) ? `${t}Z` : t);
}

/** For sort: newest first; unreadable or missing ones last. */
export function newestFirst(a: string | null | undefined, b: string | null | undefined): number {
  const x = momentOf(a), y = momentOf(b);
  return (isNaN(y) ? -Infinity : y) - (isNaN(x) ? -Infinity : x) || 0;
}

/** A stored time (either form) as a person reads it: local "YYYY-MM-DD HH:MM"; empty for none or one that cannot be read. */
export function localShown(s: string | null | undefined): string {
  const t = momentOf(s);
  if (isNaN(t)) return "";
  const d = new Date(t);
  return `${localDay(d)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** DICOM's Timezone Offset From UTC (0008,0201) for `d`: "-0500" in Boston in winter. */
export function dicomOffset(d: Date = new Date()): string {
  const off = -d.getTimezoneOffset(), a = Math.abs(off);
  return `${off < 0 ? "-" : "+"}${two(Math.floor(a / 60))}${two(a % 60)}`;
}

/** The shape of a stored time, either form (local with its offset, or an old UTC one with "Z"): for a request's check. */
export const STORED_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
