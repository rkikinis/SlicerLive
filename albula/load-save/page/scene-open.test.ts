// OPENING A SAVED SCENE (load-save/page/scene-open.ts; step 5 piece 3a), its parts that need no window: when a scene was
// saved, as version 1 said it; which series a scene opens as scans; the one line said after opening. (The opening itself,
// in the app: the face check in WebKit and the pane.)

import { assertEquals } from "../../core/testing.testing.ts";
import { afterVersionDeleted, openedLine, scanSeriesOf, sceneWhen } from "./scene-open.ts";
import type { SceneParts } from "../shared/scene-form.ts";

Deno.test("scene opening: when it was saved, as version 1 said it (today with the time, else the month and day)", () => {
  const now = new Date(2026, 10, 19, 16, 40);
  assertEquals(sceneWhen(new Date(2026, 10, 19, 14, 32).toISOString(), now), "today 14:32");
  assertEquals(sceneWhen("2026-10-29T13:12:34.693Z", now), "Oct 29");
  assertEquals(sceneWhen(undefined, now), "");
  assertEquals(sceneWhen("not a date", now), "");
});

Deno.test("scene opening: the series it opens as scans, each once, in order; a segmentation's left to its step", () => {
  const parts = { holds: {
    n6: { id: "n6", type: "image", dicom: { seriesInstanceUID: "2.25.10" } },
    n7: { id: "n7", type: "image", dicom: { seriesInstanceUID: "2.25.10" } }, // a second phase of the same series
    n8: { id: "n8", type: "image", dicom: { seriesInstanceUID: "2.25.11" } },
    n9: { id: "n9", type: "segmentation", dicom: { seriesInstanceUID: "2.25.12" } },
  } } as unknown as SceneParts;
  assertEquals(scanSeriesOf(parts), ["2.25.10", "2.25.11"]);
});

Deno.test("scene opening: the one line says what, how long, and what it cannot show yet (it or they)", () => {
  assertEquals(openedLine("MR-head", 0.13, ["a segmentation"]), "Opened “MR-head” in 0.1 s. It also holds a segmentation, which Albula does not show yet; it stays in the scene.");
  assertEquals(openedLine("Heart", 2.2, ["10 segmentations", "a volume rendering", "a sequence of volumes"]),
    "Opened “Heart” in 2.2 s. It also holds 10 segmentations, a volume rendering and a sequence of volumes, which Albula does not show yet; they stay in the scene.");
  assertEquals(openedLine("CT", 1, []), "Opened “CT” in 1.0 s.");
});

Deno.test("scene opening: a version deleted while the scene is open (critic 2026-11-20, piece 6, findings 2, 8 and 11)", () => {
  // The newest deleted while an earlier version is on screen and that one becomes the newest: still a change not saved.
  assertEquals(afterVersionDeleted({ v: 6, shown: 5 }, 6, 5), { v: 5, changed: true });
  // The newest deleted while it is on screen: what is on screen is a change against the one before.
  assertEquals(afterVersionDeleted({ v: 6 }, 6, 5), { v: 5, changed: true });
  // The version on screen deleted: no version on screen any more, a change against the newest.
  assertEquals(afterVersionDeleted({ v: 6, shown: 4 }, 4, 6), { v: 6, changed: true });
  // Another version deleted: nothing changes, and the newest is not taken from the answer (another window may have saved),
  // so a save made elsewhere is still asked about.
  assertEquals(afterVersionDeleted({ v: 5 }, 3, 6), { v: 5 });
  assertEquals(afterVersionDeleted({ v: 6, shown: 4 }, 3, 6), { v: 6, shown: 4 });
  // The newest deleted, an earlier one still on screen and still older than the new newest: it stays the earlier one.
  assertEquals(afterVersionDeleted({ v: 6, shown: 3 }, 6, 5), { v: 5, shown: 3 });
});
