// WHICH SCAN A SEGMENTATION FROM THE DATABASE WINDOW GOES ON (Albula version 2, step 6 piece 5b, 2026-11-22). Page code,
// Load / Save's (and, at the end, why a segmentation file opened from Files… went on no scan). Version 1's rule
// (render/demos/load-panel.ts at the branch v1, :735-745 and :850-865): the series it was made from, by the provenance record; where there is none, the study: a segmentation is always in the same study as the
// series it was drawn on, and with one scan in that study, that is the answer. The file itself names its series, read
// with it; when that is another scan, it is placed again there (`replaceOn`). Since 2026-12-13 a reading off a scan's voxels
// is refused, so a refused reading is followed by the scan its file names, wherever it is (`scanToTryAgain`), or, when it
// names no series, by asking the study's scans which it names by images (`namedAmong`).

/** A row of the database window, as far as this needs it. */
export interface SeriesRow { seriesInstanceUID: string; studyInstanceUID?: string; modality?: string }

/** What a person filters by is what a study IS; a segmentation, a report and the like are what it HAS (the window's IMAGING). */
const IMAGING = (m: string | undefined) => !!m && !/^(SEG|SR|PR|OT|KO|DOC|RTSTRUCT|RTDOSE|RTPLAN|REG|FID)$/.test(m);

/** The series a segmentation may have been drawn on, the likeliest first: the one it was made from, else the scans of its
 *  study (those open now first). Empty: none known. */
export function drawnOnCandidates(seg: SeriesRow, rows: readonly SeriesRow[], parentOf: ReadonlyMap<string, string>, isOpen: (series: string) => boolean): string[] {
  const parent = parentOf.get(seg.seriesInstanceUID);
  if (parent) return [parent];
  if (!seg.studyInstanceUID) return [];
  const inStudy = rows.filter((r) => r.studyInstanceUID === seg.studyInstanceUID && IMAGING(r.modality) && !parentOf.has(r.seriesInstanceUID)).map((r) => r.seriesInstanceUID);
  return [...inStudy.filter(isOpen), ...inStudy.filter((s) => !isOpen(s))];
}

/** THE SCAN ITS FILE NAMES, WHEN THE GUESS WAS REFUSED (2026-12-13): a reading off a scan's voxels is refused since then
 *  (SEGMENTATION-OWN-GRID-PLAN.md piece 2), so a segmentation read first on its study's first scan, as a guess, is no longer
 *  read there and then placed again by `replaceOn`. The study's other scans, the likeliest first, are asked instead whether
 *  the file names their images (`names`, which opens none of them); the first that it does, or none. */
export async function namedAmong(candidates: readonly string[], guessed: string, names: (series: string) => Promise<boolean>): Promise<string | undefined> {
  for (const c of candidates) if (c !== guessed && await names(c)) return c;
  return undefined;
}

/** WHERE TO READ A SEGMENTATION AGAIN WHEN ITS FIRST READING WAS REFUSED (the critic of 2026-12-13, comma and SEG reader,
 *  finding 3: the fallback above ran only without a made-from record, only among the study's underived scans, and only by
 *  images, where `replaceOn` had reached any scan the file names). `named`: the series the file names (the Databases
 *  module's "say which volume a segmentation was drawn on", version 2), asked once, record or not; the database holds it:
 *  read there; it does not: `notHere`, said. When the file names no series: the study's scans by the images it names
 *  (`namedAmong`; `candidates` with derived scans such as crops). Nothing: no other scan to try. */
export async function scanToTryAgain(named: string | undefined, guessed: string, rows: readonly SeriesRow[], candidates: readonly string[],
  names: (series: string) => Promise<boolean>): Promise<{ series: string } | { notHere: string } | undefined> {
  if (named) {
    if (named === guessed) return undefined;
    return rows.some((r) => r.seriesInstanceUID === named) ? { series: named } : { notHere: named };
  }
  const c = await namedAmong(candidates, guessed, names);
  return c ? { series: c } : undefined;
}

/** The series the file names, when it is another than the one it was read onto and the database holds it. */
export function replaceOn(read: { referencedSeriesUID?: string }, onto: string, rows: readonly SeriesRow[]): string | undefined {
  const named = read.referencedSeriesUID;
  return named && named !== onto && rows.some((r) => r.seriesInstanceUID === named) ? named : undefined;
}

// A SEGMENTATION FILE (.seg.nrrd) OPENED FROM FILES… goes on the open scan whose voxels it lies on, the newest first
// (files.ts openSegmentationFile). When it lies on none, why is said for every scan tried, by name (critic 2026-12-13,
// finding 4: only the last refusal was kept, so a damaged file that lay on the newest scan was explained by an older
// scan's grid, and no scan was named).

/** A scan's name as the person knows it: the series' name, and the volume's label for one of many. */
export const scanName = (s: { seriesName: string; label: string }): string => [s.seriesName, s.label].filter(Boolean).join(" · ") || "a scan without a name";

/** Why a segmentation file was not opened, in plain lines: each scan tried with its own refusal; one reason that every
 *  scan gave (one about the file itself, or the same grid) said once, with the scans named. */
export function notOpenedLines(tried: readonly { scan: string; why: string }[]): string[] {
  if (!tried.length) return ["It lies on none of the open scans' voxels. Open the scan it was drawn on, then open the file again."];
  if (tried.every((t) => t.why === tried[0].why)) return [tried[0].why, `Tried on: ${tried.map((t) => t.scan).join(", ")}.`];
  return tried.map((t) => `${t.scan}: ${t.why}`);
}

// THE PASS OF A SERIES OF SEVERAL A SEGMENTATION GOES ON IN THE DATABASE WINDOW (the critic of 2026-12-13, morning fixes,
// findings 2 and 3; TRACKING-LIST item 63, "lands on the wrong pass"). The Databases module says which volume the file
// names ("say which volume a segmentation was drawn on", version 3: one volume, the volumes that hold what it names alike,
// or none). Before: with any pass of the series open, the segmentation went on whichever pass was open first, under the
// notice "placed on the first volume of its series: its file names none of the series' images", which could be untrue
// twice over (the pass was not the first, and the file did name its pass); a tie went to the first volume without a word.

/** An open pass of a series, as far as this needs it. */
export interface OpenPass { scan: string; volume: number; seriesName: string; label: string }

/** WHERE IT GOES: the pass named, when it is open; `open`, the pass named when it is not (the window opens the series'
 *  passes that are not open, then asks again); else the first open pass, with a notice that names that pass and says why
 *  in true words. `answer`: the Databases module's; `passes`: the series' open passes; `volumes`: how many it has. */
export function passFor(answer: { ok: true; volume?: number; tied?: number[] } | { ok: false; why: string }, passes: readonly OpenPass[], volumes: number):
  { pass: OpenPass; notice?: string } | { open: number } | undefined {
  const sorted = [...passes].sort((a, b) => a.volume - b.volume);
  if (!sorted.length) return undefined;
  if (answer.ok && answer.volume !== undefined) {
    const p = sorted.find((x) => x.volume === answer.volume);
    return p ? { pass: p } : { open: answer.volume };
  }
  if (answer.ok && answer.tied?.length) {
    // What its file names, several volumes hold alike (a multi-frame scan whose file gives no frame numbers): the first of
    // them, said, and the others tried if the reading there is refused (otherPasses).
    const p = sorted.find((x) => answer.tied!.includes(x.volume));
    if (!p) return { open: answer.tied[0] };
    return { pass: p, notice: `placed on ${scanName(p)}: its file names images that ${volumesInWords(answer.tied, volumes)} hold alike, and not which of them it was drawn on` };
  }
  const p = sorted[0];
  return { pass: p, notice: `placed on ${scanName(p)}: ${answer.ok ? "its file names none of the series' images" : answer.why}` };
}

/** VOLUMES OF A SCAN IN FEW WORDS, as the Databases module says them (database/server/drawn-on.ts volumesInWords, the
 *  same rule: a page half reaches no server file; drawn-on-frames.test.ts holds the two the same). The critic of the
 *  afternoon fixes, 2026-12-13, finding 5: a tie listed every volume, up to 141. */
export function volumesInWords(volumes: readonly number[], of: number): string {
  const n = [...new Set(volumes)].sort((a, b) => a - b).map((v) => v + 1);
  const parts: string[] = [];
  for (let i = 0; i < n.length;) {
    let j = i;
    while (j + 1 < n.length && n[j + 1] === n[j] + 1) j++;
    if (j - i >= 2) parts.push(`${n[i]} to ${n[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(n[k]));
    i = j + 1;
  }
  if (parts.length > 4) return `${n.length} of the ${of} volumes (${parts.slice(0, 3).join(", ")} and others)`;
  return `${n.length === 1 && parts.length === 1 && !parts[0].includes(" to ") ? "volume" : "volumes"} ${parts.length <= 2 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`} of ${of}`;
}

/** THE SERIES' CLOSED PASSES, to open when the pass a segmentation lies on is closed (`passFor` gives `open`): every volume
 *  of the series not open now, in order. Only these are opened; the passes open already are not read again (the critic of
 *  the afternoon fixes, 2026-12-13, finding 4: the whole series was opened, every open pass read a second time and closed). */
export function closedPasses(passes: readonly OpenPass[], volumes: number): number[] {
  const open = new Set(passes.map((p) => p.volume));
  return Array.from({ length: volumes }, (_, v) => v).filter((v) => !open.has(v));
}

/** THE SERIES' OTHER PASSES TO READ IT ON, when the reading on `tried` was refused (finding 2: "the retry should try the
 *  series' other volumes"; before, a file naming this series was not tried again anywhere): the volumes that hold what
 *  its file names alike first, then the rest in order; never one already tried. */
export function otherPasses<P extends OpenPass>(tried: readonly string[], passes: readonly P[], tied: readonly number[] = []): P[] {
  const rest = [...passes].filter((p) => !tried.includes(p.scan)).sort((a, b) => a.volume - b.volume);
  return [...rest.filter((p) => tied.includes(p.volume)), ...rest.filter((p) => !tied.includes(p.volume))];
}
