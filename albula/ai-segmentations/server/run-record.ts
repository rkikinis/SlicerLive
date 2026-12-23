// A RUN'S RECORD, as a saved segmentation keeps it (Albula version 2, step 6 piece 4c-1; SCORES-PLAN.md in version 2's
// folder, "Piece 4c, the design before building"). Version 1's `runProvenanceOf` (logic/ai-result.ts at the branch v1,
// :150-169) and its shape (`RunProvenance`, logic/export-dicom-seg.ts at the branch v1, :143-163): the server and its
// version, the task, the engine, the device and number type, whether haversack had it already, the weights (folder,
// version, folds, digest), the input's digests, the timings, haversack's job and when. The DICOM writer reads this shape
// (io/server/dicom-seg.ts, its run line).
//
// AS VERSION 1 KEPT IT, values included ("unknown" where haversack wrote it; only an engine's own version is left out when
// unknown, as version 1 did), with three differences:
// - **No folders.** A value that is a whole path (it starts with "/", "~", a drive letter or "\\") is cut to its last part.
//   A path inside a longer phrase is not looked for; haversack 0.16 gives a weights' folder by its name and plain words
//   elsewhere (the piece 4c-1 critic, finding 11). Version 1 also kept haversack's whole account (`options`), which names
//   folders of this computer: left out.
// - **Text only.** haversack gives folds as numbers (hv/network.py available_folds) and version 1 kept them so; the
//   Databases module's save takes text only (its address check refuses the whole save otherwise), so a number is written
//   as its digits: "folds 0", as version 1's files read (the critic, finding 1).
// - **Albula's own version** (`albula`) is the page's build stamp, which this server does not know: not kept here.

/** Version 1's run record. */
export interface RunRecord {
  server?: string; haversack?: string; task?: string; engine?: string; device?: string; dtype?: string; cached?: boolean;
  models?: { folder?: string; version?: string; folds?: string[]; sha256?: string }[];
  input?: string[]; timings?: Record<string, number>; job?: string; at?: string;
  /** How the result was brought onto the scan's grid: "linear" (sub-voxel edges, version 1's and since 2026-11-27,
   *  evening) or "nearest" (each of the network's voxels a block, 2026-11-22 to 11-27); haversack's account says it. The
   *  critic of 2026-11-27, back to version 1, finding 3: the two sit side by side in the databases. */
  interp?: string;
  /** Where a lymph node network looked (lymph_node_regions.py, 2026-12-22): only the region of its nodes, or the whole body
   *  and why. None for any other network. */
  region?: string;
}

/** Where a lymph node network looked, from haversack's account of the run: undefined for a run that was not asked for its
 *  region (`asked`). `why` is one of lymph_node_regions.py's own phrases. NO ACCOUNT, though asked: haversack without that file
 *  (not started by Albula, or its start file refused), or a result it kept from before; both looked at the whole body, and the
 *  notice and the saved record say it alike (the day's critic of 2026-12-22, findings 2 and 11). */
export function regionOf(provenance: Record<string, unknown> | undefined, asked = false, kept = false): { limited: true; how?: string } | { limited: false; why: string } | undefined {
  const a = provenance?.albula_region as { limited?: unknown; tiles?: unknown; of?: unknown; why?: unknown; rule?: unknown; organs?: unknown } | undefined;
  if (!a || typeof a !== "object" || typeof a.limited !== "boolean") {
    return asked ? { limited: false, why: kept ? "the segmentation server had this result from an earlier run, on the whole body" : "this segmentation server does not say where these nodes lie" } : undefined;
  }
  if (!a.limited) return { limited: false, why: text(a.why) ?? "its region could not be used" };
  const how = [Number.isInteger(a.tiles) && Number.isInteger(a.of) ? `${a.tiles} of ${a.of} tiles` : undefined, text(a.organs) && `organs by ${text(a.organs)}`, text(a.rule) && `rule ${text(a.rule)}`].filter(Boolean).join(", ");
  return { limited: true, ...(how ? { how } : {}) };
}

/** A path's last part; anything else as it is. */
function noFolder(t: string): string {
  return /^(\/|~|[A-Za-z]:[\\/]|\\\\)/.test(t) ? t.split(/[\\/]/).filter(Boolean).pop() ?? "" : t;
}

/** A value as text (a number as its digits), without folders; nothing for anything else or an empty one. */
function text(v: unknown): string | undefined {
  const t = typeof v === "number" && Number.isFinite(v) ? String(v) : typeof v === "string" ? v.trim() : undefined;
  return t ? noFolder(t) || undefined : undefined;
}

/** A value haversack gave, unless it is none ("unknown", "none", "n/a"): version 1's `known`, for an engine's version. */
function known(v: unknown): string | undefined {
  const t = text(v);
  return t && !/^(unknown|none|n\/?a)$/i.test(t) ? t : undefined;
}

/** The record of a finished run, from haversack's account of it (`provenance`), the job's facts, the network asked for
 *  and haversack's own version from its health answer (`haversack`; an engine's account, FastSurfer's, does not carry it:
 *  version 1's `extra.haversack`, the critic's finding 2); none when haversack gave no account (as version 1). */
export function runRecordOf(task: string, provenance: Record<string, unknown> | undefined, job: { id: string; cached?: boolean; inputs?: string[]; timings?: Record<string, number>; haversack?: string; region?: ReturnType<typeof regionOf> }, at = new Date()): RunRecord | undefined {
  if (!provenance) return undefined;
  const pv = provenance as { models?: unknown; lineage?: unknown; device?: unknown; dtype?: unknown; haversack?: unknown; engine?: unknown; fastsurfer_version?: unknown; network?: unknown; interp?: unknown };
  const models: NonNullable<RunRecord["models"]> = [];
  for (const m of Array.isArray(pv.models) ? pv.models as Record<string, unknown>[] : []) {
    if (!m || typeof m !== "object") continue;
    const folds = Array.isArray(m.folds) ? (m.folds as unknown[]).map(text).filter((x): x is string => !!x) : undefined;
    const [folder, version, sha256] = [text(m.folder), text(m.version), text(m.sha256)];
    models.push({ ...(folder ? { folder } : {}), ...(version ? { version } : {}), ...(folds?.length ? { folds } : {}), ...(sha256 ? { sha256 } : {}) });
  }
  // AN ENGINE WITH NO WEIGHTS LISTED (FastSurfer): the engine itself as the model, with its version (version 1's).
  const engine = text(pv.engine);
  if (!models.length && engine) {
    const version = known(pv.fastsurfer_version);
    models.push({ folder: text(typeof pv.network === "string" ? pv.network.replace(/\s*\(.*$/, "") : undefined) ?? engine, ...(version ? { version } : {}) });
  }
  const lineage = text(pv.lineage) ?? engine;
  const haversack = text(pv.haversack) ?? text(job.haversack);
  const [device, dtype, interp] = [text(pv.device), text(pv.dtype), text(pv.interp)];
  const where = job.region ?? regionOf(provenance);
  const region = !where ? undefined : where.limited ? `only the region of its nodes${where.how ? ` (${where.how})` : ""}` : `the whole body, since ${where.why}`;
  const inputs = (job.inputs ?? []).map(text).filter((x): x is string => !!x);
  return {
    server: "haversack", ...(haversack ? { haversack } : {}), task,
    ...(lineage ? { engine: lineage } : {}), ...(device ? { device } : {}), ...(dtype ? { dtype } : {}),
    cached: job.cached === true,
    ...(models.length ? { models } : {}),
    ...(inputs.length ? { input: inputs } : {}),
    ...(job.timings && Object.keys(job.timings).length ? { timings: job.timings } : {}),
    ...(interp ? { interp } : {}), ...(region ? { region } : {}),
    job: job.id, at: at.toISOString(),
  };
}
