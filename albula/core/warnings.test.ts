// WHAT THE PICTURE DOES NOT SHOW, ONE LIST (core/warnings.ts), without a window.

import { assert, assertEquals } from "./testing.testing.ts";
import { clearWarnings, cutShortWarning, leftOutWarning, onWarnings, setWarning, spacingWarning, thinWarning, warnings } from "./warnings.ts";

Deno.test("warnings: one list; set, replaced and taken away by key; those watching are told only when it changed; a view's own taken away together", () => {
  let told = 0;
  const stop = onWarnings(() => told++);
  setWarning("3d:thin", { where: "3D view", what: "a", canDo: "b" });
  setWarning("3d:thin", { where: "3D view", what: "a", canDo: "b" });
  assertEquals(told, 1, "the same warning again tells nobody");
  setWarning("slices:cut", { where: "Slice views", what: "c", list: ["X"], canDo: "d" });
  assertEquals(warnings().map((w) => w.key), ["3d:thin", "slices:cut"]);
  setWarning("3d:thin", { where: "3D view", what: "a2", canDo: "b" });
  assertEquals(warnings()[0].what, "a2");
  assertEquals(told, 3);
  setWarning("nothing", undefined);
  assertEquals(told, 3, "taking away what is not there tells nobody");
  clearWarnings("3d:");
  assertEquals(warnings().map((w) => w.key), ["slices:cut"]);
  setWarning("slices:cut", undefined);
  assertEquals(warnings(), []);
  stop();
});

Deno.test("warnings: the thin structures in a resident's words, how much of each is missing, and what helps; none, no warning", () => {
  assertEquals(thinWarning([]), undefined);
  const w = thinWarning([{ name: "inguinal_ln", missing: 0.47 }, { name: "Twelfth rib, right", missing: 0.3 }, { name: "Small vessel", missing: 1 }, { name: "Tiny", missing: 0.001 }])!;
  assertEquals(w.where, "3D view");
  assert(w.what.startsWith("4 structures are only partly in 3D, or not at all"), w.what);
  assertEquals(w.list, ["inguinal_ln: 47 % missing", "Twelfth rib, right: 30 % missing", "Small vessel: not in 3D", "Tiny: 1 % missing"]);
  // No choice offered since 2026-11-27, evening (the Anatomy in 3D row is gone): the slice views.
  assertEquals(w.canDo, "Look at them in the slice views.");
  assert(thinWarning([{ name: "A", missing: 0.2 }])!.what.startsWith("1 structure is "));
  // No code word of the drawing reaches the person.
  for (const t of [w.what, w.canDo, ...(w.list ?? [])]) assert(!/score|voxel|label|rank/i.test(t), t);
});

Deno.test("warnings: what 3D leaves out altogether, and the slice views' structures the graphics card could not take", () => {
  assertEquals(leftOutWarning([]), undefined);
  assertEquals(leftOutWarning(["C (on a third voxel grid; at most two are drawn solid at once)"])!.list, ["C (on a third voxel grid; at most two are drawn solid at once)"]);
  assertEquals(cutShortWarning([]), undefined);
  const c = cutShortWarning(["ts.v2:total of CT CHEST"])!;
  assertEquals([c.where, c.list], ["Slice views", ["ts.v2:total of CT CHEST"]]);
});

Deno.test("warnings: a scan's uneven slice spacing, where and how much (Ron, 2026-11-26: \"q2 yes\")", () => {
  // Where the slice views say it, not a slice number nothing on screen shows; off across the scan, not only near it (the
  // night critic of 2026-11-26, finding 2).
  const s = spacingWarning("CT CHEST", [{ volume: "", at: { letter: "S", mm: 37 }, offMm: 2.46 }]);
  assert(s.what.includes("off by up to 2.5 mm at S: 37.0 mm, less towards the ends"), s.what);
  assert(!/slice \d/.test(s.what) && !s.list, s.what);
  const two = spacingWarning("MR HEART", [{ volume: "0 ms", at: { letter: "S", mm: -12 }, offMm: 1 }, { volume: "250 ms", at: undefined, offMm: 3 }]);
  assertEquals(two.list, ["0 ms: up to 1.0 mm at S: -12.0 mm", "250 ms: up to 3.0 mm"]);
  for (const t of [s.what, s.canDo, two.what]) assert(!/score|voxel|label map|rank/i.test(t), t);
});


Deno.test("warnings: while the screen is lent they stay the scene's; what was taken away and given back meanwhile is not new; a real change is applied at the giving back (the night critic of 2026-11-26, finding 5)", async () => {
  const { lendScreen } = await import("./screen-lent.ts");
  const w = { where: "3D view", what: "Not drawn in 3D:", list: ["a"], canDo: "x" };
  setWarning("lent:a", w);
  let told = 0;
  const stop = onWarnings(() => told++);
  const back = lendScreen("a review");
  setWarning("lent:a", undefined);
  setWarning("lent:b", { ...w, list: ["b"] });
  assertEquals(warnings().filter((x) => x.key.startsWith("lent:")).map((x) => x.key), ["lent:a"], "the scene's, as they were");
  setWarning("lent:a", w);
  assertEquals(told, 0);
  back();
  assertEquals(warnings().filter((x) => x.key.startsWith("lent:")).map((x) => x.key), ["lent:a", "lent:b"]);
  assertEquals(told, 1, "told once, for lent:b only");
  stop();
  clearWarnings("lent:");
});
