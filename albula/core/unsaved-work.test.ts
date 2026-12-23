// WORK NOT SAVED, ASKED ABOUT BEFORE IT CAN GO (core/unsaved-work.ts; step 5 pieces 4b and 4c): what each module says, whether
// it can all be saved from here, and saving it before a restart, a save that does not happen left said.

import { assert, assertEquals } from "./testing.testing.ts";
import { addUnsavedWork, canSaveUnsavedWork, saveUnsavedWork, unsavedWork, unsavedWorkOn, unsavedWorkWithoutSave } from "./unsaved-work.ts";

Deno.test("unsaved work: said by each module; saved before a restart where a module can; what is still not saved said after", async () => {
  let sceneChanged = true, other = true;
  const offScene = addUnsavedWork(() => sceneChanged ? ["the changes to the scene “A”"] : [], async () => { sceneChanged = false; return true; });
  assertEquals(unsavedWork(), ["the changes to the scene “A”"]);
  assert(canSaveUnsavedWork());
  assertEquals(await saveUnsavedWork(), [], "saved, nothing left");
  // A module that cannot save from here: said, and Save, then restart is not offered.
  sceneChanged = true;
  const offOther = addUnsavedWork(() => other ? ["a drawing"] : []);
  assert(!canSaveUnsavedWork());
  // What cannot be saved, said apart, so what can is still offered (critic 2026-11-22, the AI result opened, finding 4).
  assertEquals(unsavedWorkWithoutSave(), ["a drawing"]);
  // A save that does not happen (refused, or Cancel to a question): still said after.
  offScene();
  const offRefused = addUnsavedWork(() => ["the changes to the scene “B”"], async () => false);
  other = false;
  assertEquals(await saveUnsavedWork(), ["the changes to the scene “B”"]);
  offRefused();
  offOther();
  assertEquals(unsavedWork(), []);
});

Deno.test("unsaved work: one press, one attempt: the first save that fails stops the rest, so a refused write is not tried again by the next module (step 6 piece 4c-2; its critic, finding 8)", async () => {
  const tried: string[] = [];
  const a = addUnsavedWork(() => ["A"], async () => { tried.push("A"); return false; });
  const b = addUnsavedWork(() => ["B"], async () => { tried.push("B"); return true; });
  try {
    const left = await saveUnsavedWork();
    assertEquals(tried, ["A"]);
    assertEquals(left.filter((x) => x === "A" || x === "B"), ["A", "B"]);
  } finally {
    a();
    b();
  }
});

Deno.test("unsaved work by the scans it lies on (step 7 piece 1): named before scans are closed; what lies on no scan (the scene's own changes) left out, named when everything is asked", () => {
  const segs = [{ name: "“heart, 250 ms”, a segmentation not saved in a database", scan: "s2" }, { name: "“liver”, a segmentation not saved in a database", scan: "s9" }];
  const offSegs = addUnsavedWork(() => segs.map((x) => x.name), undefined, (scans) => segs.filter((x) => scans.includes(x.scan)).map((x) => x.name));
  const offScene = addUnsavedWork(() => ["the changes to the scene “CT HEART”"]);
  assertEquals(unsavedWorkOn(["s1", "s2", "s3"]), [segs[0].name]);
  assertEquals(unsavedWorkOn([]), []);
  assertEquals(unsavedWorkOn(["s4"]), []);
  assertEquals(unsavedWork().length, 3);
  offSegs();
  offScene();
  assertEquals(unsavedWorkOn(["s2"]), []);
});
