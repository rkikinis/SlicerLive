// A RUN'S RECORD (ai-segmentations/server/run-record.ts; step 6 piece 4c-1): version 1's runProvenanceOf, without folders,
// on haversack 0.16's own shapes (hv/pipeline.py:340-395, nnU-Net; hv/engines/fastsurfer.py:781-787, FastSurfer).

import { assertEquals } from "../../core/testing.testing.ts";
import { regionOf, runRecordOf } from "./run-record.ts";

const at = new Date("2026-11-23T20:00:00Z");

Deno.test("run record: none without haversack's account; nnU-Net's numeric folds as their digits and 'unknown' kept, as version 1's files read; folders cut", () => {
  assertEquals(runRecordOf("ts:total", undefined, { id: "j" }, at), undefined);
  const nn = { haversack: "0.16.0", lineage: "nnunetv2", device: "mps", dtype: "float16", models: [
    { folder: "/Users/someone/.cache/hv/Dataset291_TotalSegmentator_part1_organs_1559subj", version: "unknown", folds: [0], sha256: null },
    { folder: "C:\\models\\Dataset292", version: "v2.0", folds: ["all"] }, "junk"] };
  assertEquals(runRecordOf("ts:total", nn, { id: "j1", inputs: ["sha256:1"], timings: { predict: 2 }, haversack: "0.15.0" }, at), {
    server: "haversack", haversack: "0.16.0", task: "ts:total", engine: "nnunetv2", device: "mps", dtype: "float16", cached: false,
    models: [{ folder: "Dataset291_TotalSegmentator_part1_organs_1559subj", version: "unknown", folds: ["0"] }, { folder: "Dataset292", version: "v2.0", folds: ["all"] }],
    input: ["sha256:1"], timings: { predict: 2 }, job: "j1", at: "2026-11-23T20:00:00.000Z",
  });
});

Deno.test("run record: FastSurfer's account names no haversack version, so the health answer's is used; the engine is its own model with its version (version 1's); an unknown engine version left out, as version 1", () => {
  const fs = { engine: "fastsurfer", fastsurfer_version: "2.4.2", network: "FastSurfer (VINN)", device: "mps", restore: true };
  assertEquals(runRecordOf("fastsurfer:asegdkt", fs, { id: "j2", cached: true, inputs: ["sha256:1", "sha256:2"], haversack: "0.16.0" }, at), {
    server: "haversack", haversack: "0.16.0", task: "fastsurfer:asegdkt", engine: "fastsurfer", device: "mps", cached: true,
    models: [{ folder: "FastSurfer", version: "2.4.2" }], input: ["sha256:1", "sha256:2"], job: "j2", at: "2026-11-23T20:00:00.000Z",
  });
  assertEquals(runRecordOf("fastsurfer:asegdkt", { ...fs, fastsurfer_version: "unknown" }, { id: "j3" }, at)?.models, [{ folder: "FastSurfer" }]);
});

Deno.test("run record: where a lymph node network looked, only its region or the whole body and why; nothing for a run not asked for it", () => {
  const of = (albula_region?: unknown) => runRecordOf("lnq:mediastinal-v1", { device: "mps", ...(albula_region !== undefined ? { albula_region } : {}) }, { id: "j" }, at)?.region;
  assertEquals(of({ limited: true, rule: "2", tiles: 60, of: 120, organs: "ts.v2:total_fast" }), "only the region of its nodes (60 of 120 tiles, organs by ts.v2:total_fast, rule 2)");
  assertEquals(of({ limited: false, why: "the organs around it were not all found" }), "the whole body, since the organs around it were not all found");
  assertEquals([of(), of("x"), of({})], [undefined, undefined, undefined]);
  // Asked for its region, and no word of it from the server: the record says it as the notice does (the day's critic, finding 2).
  const asked = (kept: boolean) => runRecordOf("lnq:mediastinal-v1", { device: "mps" }, { id: "j", region: regionOf({ device: "mps" }, true, kept) }, at)?.region;
  assertEquals([asked(false), asked(true)], ["the whole body, since this segmentation server does not say where these nodes lie", "the whole body, since the segmentation server had this result from an earlier run, on the whole body"]);
  assertEquals(regionOf(undefined, false), undefined);
});
