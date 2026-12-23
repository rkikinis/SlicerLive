// THE SCENES LIST'S RULES FOR SEGMENTATIONS (scenes/page/list.ts; step 6 piece 4): what In 3D lights, and where a dropped
// segmentation lands in the drawing order. The rows themselves are checked in the app.

import { assertEquals } from "../../core/testing.testing.ts";
import { linkedViews, orderAfterDrop, shownLook3D, viewToggles, volumeLook } from "./list.ts";

Deno.test("Scenes list: In 3D lights the choice kept, else version 1's default (Solid with a segmentation, else Off); Solid with none lights Off; Volume lights Volume, with or without a segmentation (2026-12-16)", () => {
  assertEquals([shownLook3D(undefined, true), shownLook3D(0, true), shownLook3D(undefined, false), shownLook3D(0, false)], [3, 3, 1, 1]);
  assertEquals([shownLook3D(1, true), shownLook3D(3, true), shownLook3D(3, false), shownLook3D(2, true), shownLook3D(2, false)], [1, 3, 1, 2, 2]);
});

Deno.test("Scenes list: Volume on a PET scan is the brightest value along each line of sight (look3D 4), lit as Volume, with or without a segmentation (2026-12-15); on any other scan, its volume rendering (look3D 2; 2026-12-16)", () => {
  assertEquals([volumeLook("PT"), volumeLook("CT"), volumeLook("MR"), volumeLook(undefined), volumeLook("pt")], [4, 2, 2, 2, 2]);
  assertEquals([shownLook3D(4, true), shownLook3D(4, false)], [2, 2]);
});

Deno.test("Scenes list: a segmentation dropped on another of its scan takes its place, after it dragged down, before it dragged up (version 1's drag)", () => {
  assertEquals(orderAfterDrop(["a", "b", "c"], "a", "c"), ["b", "c", "a"]);
  assertEquals(orderAfterDrop(["a", "b", "c"], "c", "a"), ["c", "a", "b"]);
  assertEquals(orderAfterDrop(["a", "b", "c"], "b", "c"), ["a", "c", "b"]);
  assertEquals(orderAfterDrop(["a", "b", "c"], "b", "b"), ["a", "b", "c"]);
  assertEquals(orderAfterDrop(["a", "b", "c"], "x", "b"), ["a", "b", "c"]);
});

Deno.test("Scenes list: a scan's view toggles are Red, Yellow and Green, then every other slice view of the layout (Three over Three's Red+, Yellow+, Green+; Two over Two's Slice4), in Slicer's colors (2026-12-10)", () => {
  const slice = (name: string) => ({ name, kind: "slice" as const });
  const fourUp = [slice("Red"), { name: "3D", kind: "3d" as const }, slice("Yellow"), slice("Green")];
  assertEquals(viewToggles(fourUp).map((v) => v.label), ["R", "Y", "G"]);
  const threeOverThree = [slice("Red"), slice("Green"), slice("Yellow"), slice("Red+"), slice("Green+"), slice("Yellow+")];
  assertEquals(viewToggles(threeOverThree).map((v) => [v.name, v.label, v.token]), [
    ["Red", "R", "--sl-view-red"], ["Yellow", "Y", "--sl-view-yellow"], ["Green", "G", "--sl-view-green"],
    ["Red+", "R+", "--sl-view-red-plus"], ["Yellow+", "Y+", "--sl-view-yellow-plus"], ["Green+", "G+", "--sl-view-green-plus"],
  ]);
  assertEquals(viewToggles([slice("Red"), slice("Slice4"), slice("Green"), slice("Yellow")]).map((v) => v.label), ["R", "Y", "G", "4"]);
  // Two Studies (2026-12-11): each row's scout after its three.
  const twoStudies = [slice("Scout"), { name: "3D", kind: "3d" as const }, slice("Red"), slice("Green"), slice("Yellow"), slice("Scout+"), { name: "3D-1+", kind: "3d" as const }, slice("Red+"), slice("Green+"), slice("Yellow+")];
  assertEquals(viewToggles(twoStudies).map((v) => [v.label, v.token]), [
    ["R", "--sl-view-red"], ["Y", "--sl-view-yellow"], ["G", "--sl-view-green"], ["S", "--sl-view-scout"],
    ["R+", "--sl-view-red-plus"], ["Y+", "--sl-view-yellow-plus"], ["G+", "--sl-view-green-plus"], ["S+", "--sl-view-scout-plus"],
  ]);
  // One-Up 3D: the three still offered, as before.
  assertEquals(viewToggles([{ name: "3D", kind: "3d" }]).map((v) => v.label), ["R", "Y", "G"]);
});

Deno.test("Scenes list: Link slice views acts within the clicked view's group, as Slicer links (Three over Three's rows are groups 0 and 1; critic 2026-12-10 finding 1)", () => {
  const slice = (name: string, group?: number) => ({ name, kind: "slice" as const, ...(group ? { group } : {}) });
  const threeOverThree = [slice("Red"), slice("Green"), slice("Yellow"), slice("Red+", 1), slice("Green+", 1), slice("Yellow+", 1)];
  assertEquals(linkedViews(threeOverThree, "Green"), ["Red", "Yellow", "Green"]);
  assertEquals(linkedViews(threeOverThree, "Yellow+"), ["Red+", "Yellow+", "Green+"]);
  const fourUp = [slice("Red"), { name: "3D", kind: "3d" as const }, slice("Yellow"), slice("Green")];
  assertEquals(linkedViews(fourUp, "Red"), ["Red", "Yellow", "Green"]);
  assertEquals(linkedViews([slice("Red"), slice("Slice4"), slice("Green"), slice("Yellow")], "Slice4"), ["Red", "Yellow", "Green", "Slice4"]);
  // Two Studies (2026-12-11): the scout views are not linked; a click on one acts on it alone.
  const twoStudies = [slice("Scout"), { name: "3D", kind: "3d" as const }, slice("Red"), slice("Green"), slice("Yellow"), slice("Scout+", 1), { name: "3D-1+", kind: "3d" as const, group: 1 }, slice("Red+", 1), slice("Green+", 1), slice("Yellow+", 1)];
  assertEquals(linkedViews(twoStudies, "Red"), ["Red", "Yellow", "Green"]);
  assertEquals(linkedViews(twoStudies, "Green+"), ["Red+", "Yellow+", "Green+"]);
  assertEquals(linkedViews(twoStudies, "Scout+"), ["Scout+"]);
});
