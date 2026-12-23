// THE HEADER OVER EACH ROW of Two Studies (mockups/row-header-2026-12-11.html, version 2 after its critic; Ron, 2026-12-11,
// "yes, build it as drawn"): one line per row, the date first, then how far apart the two rows are, the acquisition times,
// and the study's name from the scanner, cut first when the line does not fit. Two patients: the patient after the date,
// and no "later / earlier". Two series of one study: "same study". Two studies of one day: "same day". The text alone here;
// views.ts draws it and decides which row goes on top.

/** What the database says of a scan's study (ViewsOptions.studyOf): each none when not known. `date`: YYYY-MM-DD. */
export interface StudyFacts { study?: string; date?: string; time?: string; description?: string; patient?: string }

/** One row as views.ts sees it: the study's facts (none for a scan from a file, or not known yet), the name of the scan
 *  the row shows (said in place of the study's name when there are no facts), and its times as written ("17:15:07,
 *  17:15:41, 17:16:08" or "+0 s, +34 s, +1 min 1 s from 17:15:07"). */
export interface RowShown { facts?: StudyFacts; name: string; times: string }

/** A piece of a header: bold for the date and, with two patients, the patient. */
export interface HeadPart { text: string; bold?: boolean }

/** Days from `a` to `b` (both YYYY-MM-DD), whole days of the calendar. */
export function daysBetween(a: string, b: string): number | undefined {
  const t = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) : NaN;
  const n = Math.round((t(b) - t(a)) / 86400000);
  return Number.isFinite(n) ? n : undefined;
}

/** "40 days later", "1 day earlier", "same day". */
export function apart(days: number): string {
  if (days === 0) return "same day";
  const n = Math.abs(days);
  return `${n} day${n === 1 ? "" : "s"} ${days > 0 ? "later" : "earlier"}`;
}

/** The header of every row, in the rows' order; a row showing nothing has none (an empty list). How far apart is said
 *  only with exactly two rows showing something. */
export function rowHeads(rows: (RowShown | undefined)[]): HeadPart[][] {
  const shown = rows.filter((r): r is RowShown => !!r);
  const patients = new Set(shown.map((r) => r.facts?.patient).filter((p): p is string => !!p));
  const twoPatients = patients.size > 1;
  return rows.map((r) => {
    if (!r) return [];
    const parts: HeadPart[] = [];
    const f = r.facts;
    if (f) parts.push(f.date ? { text: f.date, bold: true } : { text: "date not known" });
    if (twoPatients && f?.patient) parts.push({ text: f.patient, bold: true });
    const other = shown.length === 2 ? shown.find((x) => x !== r) : undefined;
    // How far apart only between studies of one patient: the same, or neither known (code critic, finding 8: a patient
    // known in one row only gave "3373 days later").
    if (!twoPatients && f && other?.facts && (f.patient ?? "") === (other.facts.patient ?? "")) {
      if (f.study && f.study === other.facts.study) parts.push({ text: "same study" });
      else if (f.date && other.facts.date) {
        const d = daysBetween(other.facts.date, f.date);
        if (d !== undefined) parts.push({ text: apart(d) });
      }
    }
    if (r.times) parts.push({ text: r.times });
    const what = f ? f.description : r.name;
    if (what) parts.push({ text: what });
    return parts;
  });
}

/** Which of two studies is the newer: 1 when `b` is, -1 when `a` is, 0 when it cannot be said (a date missing, or the same
 *  date and time). The time as the record holds it (DICOM's HHMMSS.frac, or with colons). */
export function newer(a: StudyFacts | undefined, b: StudyFacts | undefined): number {
  if (!a?.date || !b?.date) return 0;
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  // DICOM's TM: HHMMSS.frac, the minutes and seconds optional ("1015" is 10:15); with colons in some records (code critic,
  // finding 7: "1015" ranked before "093000", "171507" not equal to "171507.000000").
  const t = (x?: string) => {
    const [w, f = ""] = (x ?? "").replace(/:/g, "").trim().split(".");
    return /^\d{2,6}$/.test(w) ? parseFloat(`${w.padEnd(6, "0")}.${f || "0"}`) : NaN;
  };
  const ta = t(a.time), tb = t(b.time);
  if (!Number.isFinite(ta) || !Number.isFinite(tb) || ta === tb) return 0;
  return ta < tb ? 1 : -1;
}
