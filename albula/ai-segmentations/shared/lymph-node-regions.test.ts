// WHERE A LYMPH NODE NETWORK LOOKED, IN WORDS (shared/lymph-node-regions.ts; the critic of 2026-12-22, findings 2 and 3).

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { framesNotes, lookedWords, looksInItsRegion, nothingFound } from "./lymph-node-regions.ts";

Deno.test("lymph node networks: LNQ's four and no other look only where their nodes lie; an empty result says so and how to look further", () => {
  assertEquals(["lnq:axillary-v1", "lnq:axillary-v2", "ts.v2:total", undefined].map(looksInItsRegion), [true, false, false, false]);
  assert(/found nothing where these lymph nodes lie\. .*“The body \+ 5 mm”/.test(nothingFound(lookedWords(true, ""))));
  assertEquals([nothingFound(lookedWords(false, "x")), nothingFound(undefined)], ["The network found nothing in this scan. Looked at the whole body: x.", "The network found nothing in this scan."]);
  assertEquals(lookedWords(false, "the organs around these nodes were not all found").words, "Looked at the whole body: the organs around these nodes were not all found.");
});

Deno.test("lymph node networks: a run on every frame says where each looked, not the last frame's alone (the day's critic of 2026-12-22, finding 3)", () => {
  const [near, whole] = [lookedWords(true, "").words, lookedWords(false, "x").words];
  assertEquals(framesNotes(["kept", near], [near, near]), ["kept", near]);
  assertEquals(framesNotes(["kept", near], [whole, near]), ["kept", `Some frames: ${whole}`, `Some frames: ${near}`]);
  assertEquals(framesNotes(["kept"], [undefined, undefined]), ["kept"]);
});
