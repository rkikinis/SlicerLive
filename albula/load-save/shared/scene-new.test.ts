// A NEW SCENE FROM WHAT IS ON SCREEN, AND SCANS ADDED TO A SCENE (scene-new.ts; step 5 piece 4d), tested without a window:
// the skeleton in version 1's form, filled by the save's own function, written and read back whole; a multi-frame volume
// named with its frame numbers; a volume held already not added twice.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { addScans, emptyScene, type OpenForScene, type ScanForScene, scansToChange, withoutImages } from "./scene-new.ts";
import { partsWithLook, placeFromSaved, sceneLook, scansOfImages } from "./scene-look.ts";
import { readScene, writeScene } from "./scene-form.ts";

const vol = (series: string, volume: number, label: string, frames?: number[]): ScanForScene["from"] => ({
  volume, label, dims: [4, 4, 3], ijkToRAS: [1, 0, 0, -2, 0, 1, 0, -2, 0, 0, 1, -1, 0, 0, 0, 1], seriesInstanceUID: series,
  studyInstanceUID: "2.25.7", modality: "MR", sopInstanceUIDs: frames ? ["2.25.90", "2.25.90", "2.25.90"] : ["2.25.81", "2.25.82", "2.25.83"],
  ...(frames ? { frameNumbers: frames } : {}),
});

Deno.test("new scene: the views on screen as version 1's nodes; the scans as images with their instances; saved, written and read back whole, the same look", async () => {
  const place = { ...placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 5, 0, 0, 0, 1], [200, 200])!.place };
  const screen = {
    layout: 16,
    views: [{ cell: "Red", background: "s1", place, aspect: 1 }, { cell: "Yellow", background: "s2", place, aspect: 1 }, { cell: "Green" }],
    displays: [{ display: "x1", data: { window: 400, level: 40 } }, { display: "x2", data: { window: 900, level: 300 } }],
    cameras: [{ cell: "1", camera: { fitted: 0, posR: 0, posA: -400, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 } }],
  };
  const scans = [
    { scan: "s1", display: "x1", name: "T1", series: "2.25.10", volume: 0, volumes: 1, label: "" },
    { scan: "s2", display: "x2", name: "fMRI", series: "2.25.20", volume: 1, volumes: 3, label: "2 of 3" },
  ];
  const empty = emptyScene("T1", screen);
  const parts0 = await addScans(empty, [
    { series: "2.25.10", volume: 0, volumes: 1, label: "", from: vol("2.25.10", 0, "1 of 1") },
    { series: "2.25.20", volume: 1, volumes: 3, label: "2 of 3", from: vol("2.25.20", 1, "2 of 3", [4, 5, 6]) },
  ]);
  const images = Object.values(parts0.holds).filter((n) => n.type === "image");
  assertEquals(images.length, 2);
  const fmri = images.find((n) => (n.dicom as Record<string, unknown>).seriesInstanceUID === "2.25.20")!;
  assertEquals([fmri.frameIndex, fmri.frameLabel, (fmri.dicom as Record<string, unknown>).frameNumbers], [1, "2 of 3", [4, 5, 6]], "a volume of many by its place and the copy's label");
  assert(typeof (fmri.dicom as Record<string, unknown>).instancesDigest === "string");
  assertEquals([parts0.study, parts0.studies], [{ studyInstanceUID: "2.25.7" }, ["2.25.7"]]);
  // Added again: nothing twice.
  const again = await addScans(parts0, [{ series: "2.25.10", volume: 0, volumes: 1, label: "", from: vol("2.25.10", 0, "1 of 1") }]);
  assertEquals(Object.keys(again.holds).length, 2);
  // The save's own function fills it; the document passes the checks and reads back.
  const { parts, missed } = partsWithLook(parts0, screen, scans);
  assertEquals(missed, []);
  assert(parts.shown.protocol, "a protocol, as a view shows a series");
  const doc = writeScene({ ...parts, v: 1, source: { producer: "test", producedAt: "2026-11-20T00:00:00Z", origin: "local" } });
  const back = readScene({ ...doc, uid: "2.25.1" });
  const look = sceneLook(back, scans, new Set([16]));
  assertEquals(look.layout, 16);
  assertEquals(look.views.find((v) => v.cell === "Red")?.background, "s1");
  assertEquals(look.views.find((v) => v.cell === "Yellow")?.background, "s2", "the fMRI's second volume, by its label");
  assertEquals(look.displays.find((d) => d.display === "x2")?.patch.window, 900);
  assertEquals(look.cameras.length, 1);
});

Deno.test("new scene: what a save changes of the scans: another patient's left out, a scan taken out dropped with its display and views' references, a volume of many matched only by its own place (critic 2026-11-20, piece 4d, findings 2, 3, 6)", async () => {
  const screen = { layout: 16, views: [{ cell: "Red" }], cameras: [] };
  const parts0 = await addScans(emptyScene("A", screen), [
    { series: "2.25.20", volume: 0, volumes: 2, label: "b 0, 1 of 2", from: vol("2.25.20", 0, "b 0", [1, 2, 3]) },
    { series: "2.25.20", volume: 1, volumes: 2, label: "b 0, 2 of 2", from: vol("2.25.20", 1, "b 0", [4, 5, 6]) },
  ]);
  const o = (scan: string, volume: number, patient = "P1", series = "2.25.20"): OpenForScene =>
    ({ scan, display: `d${scan}`, name: scan, series, volume, volumes: 2, label: `b 0, ${volume + 1} of 2`, patient });
  // Both volumes open: both held, nothing to change; the copy's repeated label does not confuse them.
  const both = [o("s0", 0), o("s1", 1)];
  const m = scansOfImages(parts0, both);
  assertEquals([...m.byImage.values()].map((x) => x.scan).sort(), ["s0", "s1"]);
  // The first taken out of the scene: only the second is open, and it does not stand in for the first.
  const one = [o("s1", 1)];
  const m1 = scansOfImages(parts0, one);
  assertEquals([[...m1.byImage.values()].map((x) => x.scan), m1.notOpen.length], [["s1"], 1]);
  const ch = scansToChange(parts0, one, new Set(m1.byImage.values() as Iterable<OpenForScene>), m1.notOpen);
  assertEquals([ch.add.length, ch.otherPatient.length, ch.drop.length], [0, 0, 1]);
  const after = withoutImages(parts0, ch.drop);
  assertEquals(Object.values(after.holds).filter((n) => n.type === "image").length, 1);
  assertEquals(Object.values(after.shown.nodes).filter((n) => n.type === "scalarVolumeDisplay").length, 1, "its display went with it");
  // Another patient's scan beside the scene: left out, not added.
  const other = [o("s0", 0), o("s1", 1), o("x", 0, "P2", "2.25.99")];
  const m2 = scansOfImages(parts0, other);
  const ch2 = scansToChange(parts0, other, new Set(m2.byImage.values() as Iterable<OpenForScene>), m2.notOpen);
  assertEquals([ch2.add.length, ch2.otherPatient.map((x) => x.scan), ch2.drop.length], [0, ["x"], 0]);
  // The same patient's: added.
  const same = [o("s0", 0), o("s1", 1), o("y", 0, "P1", "2.25.98")];
  const m3 = scansOfImages(parts0, same);
  assertEquals(scansToChange(parts0, same, new Set(m3.byImage.values() as Iterable<OpenForScene>), m3.notOpen).add.map((x) => x.scan), ["y"]);
  // An image another part of the scene uses (a segmentation drawn on it) is not dropped.
  const img0 = Object.values(parts0.holds).find((n) => n.type === "image" && n.frameIndex === 0)!;
  const withSeg = { ...parts0, holds: { ...parts0.holds, seg: { id: "seg", type: "segmentation", referenceImage: img0.id } } };
  assertEquals(scansToChange(withSeg, one, new Set(m1.byImage.values() as Iterable<OpenForScene>), m1.notOpen).drop, []);
});
