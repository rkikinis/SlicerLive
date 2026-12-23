// AN AI RESULT, FROM ITS RUN TO WHAT A SAVE WRITES AND WHAT A SCENE THEN KEEPS (step 6 piece 4c-1; the piece's critic,
// finding 7: nothing tested what the result keeps). The AI module's opening (ai-segmentations/page/open-result.ts) with its
// server stood in for (a run as the page gets it from GET runs; its result's bytes), then the Segmentations
// list's toSave and savedAs, then the node a scene's save makes of it (Load / Save's segmentation-nodes.ts).

import { Core } from "../core/core.ts";
import { SCAN, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { askWith } from "../ai-segmentations/page/asks.ts";
import { openResult } from "../ai-segmentations/page/open-result.ts";
import type { Run } from "../ai-segmentations/page/requests.ts";
import { segmentationNodes } from "../load-save/page/segmentation-nodes.ts";
import type { SceneParts } from "../load-save/shared/scene-form.ts";

const dims: [number, number, number] = [8, 8, 4];
const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const n = dims[0] * dims[1] * dims[2];

/** The module's server, stood in for: the result onto the scan's grid (two structures, as haversack named them in its
 *  .seg.nrrd). */
function serverStandIn(): () => void {
  const before = globalThis.fetch, hadLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { value: { href: "http://albula.test/" }, configurable: true });
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/api/ai-segmentations/result/")) {
      const head = new TextEncoder().encode(JSON.stringify({ count: 1, network: "ts:total", notes: [], structures: [
        { value: 1, fileValue: 5, name: "liver", layer: 0 }, { value: 2, fileValue: 1, name: "spleen", layer: 0 },
      ] }));
      const l = new Uint8Array(n);
      l[0] = 1; l[1] = 2;
      const out = new Uint8Array(4 + head.length + n);
      new DataView(out.buffer).setUint32(0, head.length, true);
      out.set(head, 4);
      out.set(l, 4 + head.length);
      return new Response(out, { headers: { "content-type": "application/octet-stream" } });
    }
    return new Response("not stood in for", { status: 404 });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = before;
    if (hadLocation) Object.defineProperty(globalThis, "location", hadLocation);
    else delete (globalThis as { location?: unknown }).location;
  };
}

Deno.test("AI result to save: the opening keeps the network and the run's record; toSave gives them with the network's names; savedAs makes it the database's, and a scene's node of it carries neither the .seg.nrrd's fields nor the network's names", async () => {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const a = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "the Scenes module", { dims, ijkToRAS }, "CT");
  if (!a.ok) throw new Error(a.reason);
  const scanList = [{ scan: a.id, display: "d", database: "DB", series: "CT-SERIES", volume: 0, volumes: 1, label: "", patient: "", seriesName: "CT" }];
  const scans = { list: () => scanList, volumeOf: (s: string) => s === a.id ? { dims, ijkToRAS } : undefined };
  // deno-lint-ignore no-explicit-any
  askWith(((name: string) => {
    if (name === "the scans open now") return () => scans;
    if (name === "the segmentations open now") return () => segs;
    throw new Error(`not stood in for: ${name}`);
  }) as any);
  const restore = serverStandIn();
  try {
    // A run as the page gets it (the server's forPage: no file paths).
    const record = { server: "haversack", haversack: "0.16.0", task: "ts:total", engine: "nnunetv2", models: [{ folder: "Dataset291", version: "unknown", folds: ["0"] }], job: "j1", at: "2026-11-23T20:00:00.000Z", cached: false };
    const run: Run = { run: "r1", job: "job1", network: "ts:total", database: "DB", series: "CT-SERIES", volume: 0, scanName: "CT", state: "done", notes: [], record };
    const o = await openResult(run);
    assert(o.ok, JSON.stringify(o));
    const id = o.segmentation;
    assertEquals(segs.unsaved().map((x) => x.segmentation), [id]);
    const t = segs.toSave(id);
    assert(t.ok, JSON.stringify(t));
    assertEquals([t.save.scan, t.save.name, t.save.algorithmName, t.save.algorithmType, t.save.run], [a.id, "ts:total of CT", "ts:total", "AUTOMATIC", record]);
    assertEquals(t.save.structures.map((x) => [x.labelValue, x.name, x.networkName, x.code]), [[1, "Liver", "liver", "SCT:10200004"], [2, "Spleen", "spleen", "SCT:78961009"]]);
    // Saved: the database's, named as stored.
    assert(segs.savedAs(id, { database: "DB", series: "2.25.7", study: "2.25.8", sop: "2.25.9", sopClass: "1.2.840.10008.5.1.4.1.1.66.7", name: "ts:total of CT" }).ok);
    assertEquals(segs.unsaved(), []);
    const st = segs.stateOf(id)!;
    assertEquals(st.structures.map((x) => x.kept), [{ networkName: "liver", structure: "liver", fileLabel: "Liver" }, { networkName: "spleen", structure: "spleen", fileLabel: "Spleen" }]);
    // The scene's node: its DICOM identity; no origin (ticket, record, run), no network names, no .seg.nrrd numbers.
    const parts = { holds: { n1: { id: "n1", type: "image", dicom: { seriesInstanceUID: "CT-SERIES" } } }, shown: { nodes: {} } } as unknown as SceneParts;
    const out = segmentationNodes(parts, "DB", [{ scan: a.id, display: "d", name: "CT", series: "CT-SERIES", volume: 0, volumes: 1, label: "" }], segs);
    const node = Object.values(out.holds).find((x) => x.type === "segmentation")!;
    assertEquals(node.dicom, { kind: "dicom-seg", seriesInstanceUID: "2.25.7", studyInstanceUID: "2.25.8", sopClassUID: "1.2.840.10008.5.1.4.1.1.66.7", instances: ["2.25.9"] });
    const text = JSON.stringify(node);
    // (Each structure's key, "liver", is version 1's `structure` field, kept as for any segmentation.)
    assert(!/origin|scoresTicket|networkName|fileValue|haversack|aiRun/.test(text), text);
    assertEquals((node.segments as { fileLabel?: string }[]).map((x) => x.fileLabel), ["Liver", "Spleen"]);
    segs.closeAll();
  } finally {
    restore();
  }
});
