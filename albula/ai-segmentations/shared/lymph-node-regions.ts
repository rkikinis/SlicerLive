// THE LYMPH NODE NETWORKS THAT LOOK ONLY WHERE THEIR NODES LIE (Ron, 2026-12-22: "region limit: yes"), unless told
// otherwise: LNQ's four. How: server/lymph_node_regions.py, which takes the body and 20 mm to mean that; the body and
// 5 mm is the whole body.

export function looksInItsRegion(task: string | undefined): boolean {
  return /^lnq:(mediastinal|axillary|abdominopelvic|inguinal)-v1$/.test(task ?? "");
}

/** Where such a run looked, and what the resident is told of it. */
export interface Looked { limited: boolean; words: string }

const ELSEWHERE = "To look at the rest of the body, choose “The body + 5 mm” under Field of view (Advanced), then run it again.";

/** The words for a result (`why`: why the whole body was looked at). */
export function lookedWords(limited: boolean, why: string): Looked {
  return { limited, words: limited ? `Looked only where these lymph nodes lie. ${ELSEWHERE}` : `Looked at the whole body: ${why}.` };
}

/** The notes for a run on every frame: the last frame's, and where the others looked, if not the same (the day's critic, finding 3). */
export function framesNotes(last: string[], looked: (string | undefined)[]): string[] {
  const all = [...new Set(looked.filter((x): x is string => !!x))];
  return all.length < 2 ? last : [...last.filter((n) => !all.includes(n)), ...all.map((w) => `Some frames: ${w}`)];
}

/** The words when nothing was found. */
export function nothingFound(looked: Looked | undefined): string {
  return looked?.limited ? `The network found nothing where these lymph nodes lie. ${ELSEWHERE}` : `The network found nothing in this scan.${looked ? ` ${looked.words}` : ""}`;
}
