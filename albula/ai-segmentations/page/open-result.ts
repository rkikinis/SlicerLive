// A FINISHED RUN'S RESULT OPENED AS A SEGMENTATION (piece 3b, 2026-11-22; SCORES-PLAN.md "Piece 3b, the result opened";
// version 1's arrival, render/demos/ai-seg-panel.ts and logic/ai-result.ts at the branch v1, on version 2's core, Ron 21:07):
// on the scan it was made on, named "<network> of <series>" ("(2)" for a second, as version 1), its structures named as
// Albula names a file's (`fromFile`, the network as its model), in Albula's colors; not in a database (no
// series: Remove from scene asks first, version 1's rule); the Segmentations module says it as unsaved work while it is open
// (every segmentation not in a database; piece 4c-1).
// A result closed can be opened again from this session's runs (version 1's Recent; the panel, piece 3c).

import { nothingFound } from "../shared/lymph-node-regions.ts";
import { ask } from "./asks.ts";
import { readResult, type Run } from "./requests.ts";

/** THE SCAN A RUN WAS STARTED ON, by the core's entry (step 6 piece 4d; its critic, finding 4): a scan opened from a file
 *  and put into a database while the run went on names another database and series afterwards; it is the same scan. */
const startedOn = new Map<string, string>();
export function ranOn(run: string, scan: string): void { startedOn.set(run, scan); }
/** The open scan of a run: the one it was started on in this window, else the one its database, series and volume name. */
export function scanOfRun<S extends { scan: string; database: string; series: string; volume: number }>(run: Pick<Run, "run" | "database" | "series" | "volume">, open: readonly S[]): S | undefined {
  const id = startedOn.get(run.run);
  return (id ? open.find((s) => s.scan === id) : undefined) ?? open.find((s) => s.database === run.database && s.series === run.series && s.volume === run.volume);
}

/** Opens run `run`'s result: the segmentation's entry and what to know in words; or why not. */
/** `inSeries`: its scan is a frame of a series in time (step 7): its name is not made unique, so the results of one network
 *  on the frames carry one name and join one segmentation in time; on a frame that has one already, the newer replaces the
 *  older in it (version 1's joinSequence). */
export async function openResult(run: Run, inSeries = false): Promise<{ ok: true; segmentation: string; name: string; structures: number; notes: string[] } | { ok: false; why: string }> {
  if (run.state !== "done") return { ok: false, why: "This run has no result." };
  const scans = ask("the scans open now", 7)();
  const find = () => scanOfRun(run, scans.list());
  // Version 1's words: the result belongs to a scan that is not open.
  const scan = find();
  const v = scan ? scans.volumeOf(scan.scan) : undefined;
  if (!scan || !v) return { ok: false, why: "Open the scan this result was made on first, then open the result." };
  const read = await readResult(run.run, { dims: v.dims, ijkToRAS: v.ijkToRAS });
  if (!read.ok) return { ok: false, why: read.why };
  if (!read.structures.length) return { ok: false, why: nothingFound(run.looked) };
  // The scan closed while they came (finding 5): nothing opened.
  const still = find();
  if (!still) return { ok: false, why: "Its scan was closed. Open it again, then open the result." };
  const segs = ask("the segmentations open now", 13)();
  // Version 1's name: the network, then the series' short label (no patient, no date: the tree shows them; v1's
  // ai-seg-panel.ts, "NAMED AFTER THE VOLUME, SHORTLY"); the panel gives the run that label.
  const base = `${run.network} of ${run.scanName}`;
  const taken = new Set(segs.list().map((s) => segs.nameOf(s.segmentation)));
  let name = base;
  if (!inSeries) for (let k = 2; taken.has(name); k++) name = `${base} (${k})`;
  const opened = segs.open({
    scan: still.scan, name, layers: read.layers, visible: true, opacity: 1,
    structures: read.structures.map((s) => ({ value: s.value, name: s.name, color: s.color ?? [0.5, 0.5, 0.5], visible: true, opacity: 1, kept: { fileLabel: s.name, networkName: s.name, fileValue: s.fileValue } })),
    // No series: not in a database (finding 3: the panel's Remove asks first; the scene's save leaves it out, said).
    database: run.database, series: "",
    // WHAT A SAVE WRITES OF IT (piece 4c-1), in version 1's node shape (render/demos/ai-seg-panel.ts at the branch v1,
    // :1296-1303, and slicer-app.ts :380-383): the network as the algorithm (`task`, AUTOMATIC), the run's record (`run`,
    // without folders: the server's run-record.ts); `aiRun`, this session's run.
    kept: {
      model: run.network,
      origin: {
        madeBy: "haversack", aiRun: run.run, task: run.network, algorithmType: "AUTOMATIC",
        ...(run.record ? { run: run.record } : {}),
      },
    },
    fromFile: true,
  });
  if (!opened.ok) return { ok: false, why: opened.why };
  const id = opened.open.segmentation;
  const notes = [...read.notes];
  // Albula's colors (the plan's critic, finding 2: a file's own colors are haversack's, made up).
  segs.useAlbulaColors(id);
  return { ok: true, segmentation: id, name, structures: read.structures.length, notes };
}
