// ALBULA'S PRIVATE BLOCK in the DICOM objects Albula writes (PS3.5 §7.8). VERSION 2'S COPY (2026-11-23, SCORES-PLAN.md piece
// 4a) of version 1's logic/albula-private.ts at the branch v1 (2f03a08), with one element added and the creator's layout
// version raised to 2 (version 1's rule: "the creator string carries the layout's version"; its reader takes any version):
//   (0077,1001) UT  the whole provenance line (version 1's; ContentDescription keeps its first 64 characters);
//   (0077,1002) UT  version 2's facts, as JSON: the white point the colors were written against ("D50"; Ron, 2026-11-21),
//                   and each segment's own name from the network that made it, by segment number (so a saved AI result keeps
//                   the network's own names when opened again: the piece 4 plan's critic, finding 2).
// A file whose creator is "SlicerAlbula provenance 1" was written by version 1: its colors are D65 (version 1's writer).
// Version 1's header follows.
//
/**
 * ALBULA'S PRIVATE BLOCK (PS3.5 §7.8), for what no standard attribute of the SEG can hold: the whole provenance line.
 * ContentDescription (0070,0081) is LO, 64 characters (dciodvfy, 2026-09-25); the line is longer on any real network run.
 * Ron, 2026-09-26: "Segmentation provenance: Yes. Standards compliance" -- a 64-character summary in ContentDescription,
 * the full line here. The creator string carries the layout's version (CLAUDE.md, "modular and versioned").
 */
export const ALBULA_PRIVATE = { creatorTag: "00770010", creator: "SlicerAlbula provenance 2", lineTag: "00771001", factsTag: "00771002" } as const;

/** What (0077,1002) holds. */
export interface AlbulaFacts {
  /** The white point the segments' RecommendedDisplayCIELabValue were written against. */
  colors: "D50";
  /** Each segment's own name from the network that made it, by segment number; absent for a segment drawn by hand. */
  names?: Record<string, string>;
}

/**
 * A FILE ALBULA WROTE says so: its SoftwareVersions (0018,1020) names SlicerAlbula, or it carries Albula's private block
 * (any version of the creator string). Critic 2026-10-20, finding 3: matching colors alone took a FreeSurfer or
 * TotalSegmentator result colored from the same public tables for Albula's own, and recolored it on load.
 * `softwareVersions` as dcmjs naturalizes it (a string, or a list for several values); `dict` the raw dataset.
 */
export function writtenByAlbula(softwareVersions: unknown, dict?: Record<string, { Value?: unknown[] } | undefined>): boolean {
  const sv = Array.isArray(softwareVersions) ? softwareVersions : softwareVersions === undefined ? [] : [softwareVersions];
  if (sv.some((v) => /\bSlicerAlbula\b/.test(String(v)))) return true;
  const creator = dict?.[ALBULA_PRIVATE.creatorTag]?.Value?.[0];
  return typeof creator === "string" && creator.trim().startsWith("SlicerAlbula provenance");
}

/** The facts version 2 wrote, when the file has them; undefined for a file version 1 wrote or another program. */
export function albulaFacts(dict?: Record<string, { Value?: unknown[] } | undefined>): AlbulaFacts | undefined {
  const creator = dict?.[ALBULA_PRIVATE.creatorTag]?.Value?.[0];
  if (typeof creator !== "string" || !/^SlicerAlbula provenance [2-9]/.test(creator.trim())) return undefined;
  const raw = dict?.[ALBULA_PRIVATE.factsTag]?.Value?.[0];
  try {
    const f = JSON.parse(typeof raw === "string" ? raw : "") as AlbulaFacts;
    return f && f.colors === "D50" ? f : undefined;
  } catch {
    return undefined;
  }
}
