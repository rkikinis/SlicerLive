// ONE ROW FOR A SEGMENTATION IN TIME (in-time.ts; Ron, 2026-12-21: "let's do a"): which rows, and what they say.

import { assertEquals } from "../../core/testing.testing.ts";
import { framesSaid, oneRowEach, twoLines } from "./in-time.ts";

Deno.test("one row each: a family once, where its first member stands, by the member on screen; one in no series as it is; a member on screen that is not open gives way to one that is", () => {
  const families: Record<string, string[]> = { a0: ["a0", "a1"], a1: ["a0", "a1"], b0: ["b0", "b1"], b1: ["b0", "b1"] };
  const inTime = (id: string) => families[id] ? { members: families[id], frames: 2, shown: "250 ms" } : undefined;
  const at = (frame: number) => (id: string) => families[id]?.[frame] ?? id;
  const ids = ["a0", "liver", "b0", "a1", "b1"];
  assertEquals(oneRowEach(ids, inTime, at(0)), ["a0", "liver", "b0"]);
  assertEquals(oneRowEach(ids, inTime, at(1)), ["a1", "liver", "b1"]);
  assertEquals(oneRowEach(["a0"], (_id) => ({ members: ["a0"], frames: 2, shown: "213 ms" }), () => "closed"), ["a0"]);
  assertEquals(oneRowEach([], inTime, at(0)), []);
});

Deno.test("one row each: the frames said, and how many have their own", () => {
  assertEquals(framesSaid({ members: ["a", "b"], frames: 2, shown: "213 ms" }), "2 frames · 213 ms");
  assertEquals(framesSaid({ members: ["a", "b"], frames: 5, shown: "250 ms" }), "2 of 5 frames · 250 ms");
});

Deno.test("one row each: a name on two lines: at its first dot, a network's at “of”; a person's own name is not cut at “of”", () => {
  assertEquals(twoLines("Coronary arteries · TotalSegmentator, older model"), ["Coronary arteries", "TotalSegmentator, older model"]);
  assertEquals(twoLines("ts:heartchambers_highres of CT ZF  200ms - 400ms"), ["ts:heartchambers_highres", "CT ZF  200ms - 400ms"]);
  assertEquals(twoLines("Tumor of the liver"), ["Tumor of the liver", ""]);
  assertEquals(twoLines("liver"), ["liver", ""]);
});
