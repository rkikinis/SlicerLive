// WHETHER A NETWORK'S MODEL FILES ARE STILL TO BE GOT, from haversack's record of it: one answer for the run, the panel and the
// table of networks (the critic of 2026-12-22, qa/2026-12-22-dkfz-model-critic.md, finding 1: each read only the first of the
// two signs, so a first run of LNQ's, MOOSE's or DKFZ's networks said neither that it downloads nor, without internet, why
// it failed).

/** True when haversack says so in either way: a model file listed as `installed: false` (TotalSegmentator's), or the whole
 *  network as not here yet, `materialized: false` (the catalogs whose record comes from the model itself). Nothing said is
 *  not missing (version 1's rule, logic/haversack.ts weightPresent): FastSurfer and SynthStrip carry their own. */
export function filesMissing(record: { weights_installed?: unknown; materialized?: unknown } | null | undefined): boolean {
  if (!record) return false;
  const listed = Array.isArray(record.weights_installed) ? record.weights_installed as ({ installed?: unknown } | null)[] : [];
  return listed.some((w) => w?.installed === false) || record.materialized === false;
}
