// A SERIES IN TIME'S DRAWING ORDER SAVED WHOLE (step 7 piece 7; the critic of piece 7, finding 1a): a drag on one phase
// moves the segmentations of that phase's scan only, but the order is read back for the series' frames together, and only
// when every one of them has a place; so a save writes the place of every segmentation of every frame once one moved.
import { assertEquals } from "../../core/testing.testing.ts";
import { setSequencesRunning } from "./sequences-run.ts";
import { rememberStates, segmentationNodes } from "./segmentation-nodes.ts";

Deno.test("a drag on one phase writes the place of every segmentation of the series, its other phases' members too", () => {
  setSequencesRunning(true);
  try {
    const frame = (id: string, k: number) => ({ id, type: "image", frameIndex: k, dicom: { seriesInstanceUID: "2.25.20" } });
    const seg = (id: string, img: string, sequence?: string) => ({ id, type: "segmentation", referenceImage: img, ...(sequence ? { sequence } : {}), dicom: { seriesInstanceUID: `SEG-${id}` }, visible: true, segments: [{ id: "s1", labelValue: 1, name: id, color: [1, 0, 0, 1] }] });
    const parts = { holds: { f0: frame("f0", 0), f1: frame("f1", 1), g0: seg("g0", "f0", "sq2"), g1: seg("g1", "f1", "sq2"), v: seg("v", "f0") }, shown: { protocol: null, nodes: {} } } as never;
    const scans = [0, 1].map((v) => ({ scan: `s${v}`, display: "x", name: "CT", series: "2.25.20", volume: v, volumes: 2, label: "" }));
    const st = (name: string, order: number) => ({ name, visible: true, visible3D: true, opacity: 1, order, kept: {}, structures: [{ value: 1, name, color: [1, 0, 0] as [number, number, number], visible: true, opacity: 1, kept: {} }] });
    rememberStates(new Map([["G0", st("g0", 0)], ["V", st("v", 1)], ["G1", st("g1", 2)]]));
    // On phase 0, the one-phase segmentation dragged behind the member there.
    const now = new Map([["G0", st("g0", 1)], ["V", st("v", 0)], ["G1", st("g1", 2)]]);
    const segs = {
      list: () => [
        { segmentation: "G0", database: "DB", series: "SEG-g0", scan: "s0", kept: {} },
        { segmentation: "G1", database: "DB", series: "SEG-g1", scan: "s1", kept: {} },
        { segmentation: "V", database: "DB", series: "SEG-v", scan: "s0", kept: {} },
      ],
      removed: () => [], stateOf: (id: string) => now.get(id),
    } as never;
    const out = segmentationNodes(parts, "DB", scans, segs);
    const z = (k: string) => (out.holds[k] as unknown as { zOrder?: number }).zOrder;
    assertEquals([z("v"), z("g0"), z("g1")], [0, 1, 2], "the member on phase 1 was written without its place");
  } finally {
    setSequencesRunning(false);
  }
});
