// EACH OWNER NAMES ITS OWN TIMINGS (CORE-DESIGN-PLAN.md, seventh draft, piece B2; the slim-core review, finding 8; the
// 11-28 review, finding 12): the session's log keeps the same thirteen timings it kept from one fixed list in the frame
// (core/frame/frame.ts at SlicerLive dd6f99a), no more and no fewer, now gathered from their owners: the core's own, Load /
// Save's, the database module's, and the page's assembler's (read from page/main.ts, which a test cannot run). The
// measures not logged before (a step in a view, the 3D look updated, and the others) stay out. Page test: it reads the
// modules' lists, which a core test may not.

import { assert, assertEquals } from "../core/testing.testing.ts";
import { CORE_TIMINGS, timingWanted } from "../core/frame/frame.ts";
import { LOAD_SAVE_TIMINGS } from "../load-save/page/face.ts";
import { DATABASE_PAGE_TIMINGS } from "../database/page/offers.ts";

/** The frame's fixed list until piece B2 (frame.ts:495 at dd6f99a), in its order. */
const THIRTEEN = ["a scene opened", "a scene's segmentations read", "a segmentation read", "a segmentation's copy read", "read the copy", "shown in the views",
  "a label map put on the card", "the solid look built", "the solid look's smoothed copy built", "the solid look's labels counted",
  "the solid look's labels written again", "the stack made again", "the overlap switched, on screen"];

Deno.test("timings: the same thirteen timings are logged, gathered from their owners, and the others are not (piece B2)", async () => {
  const main = await Deno.readTextFile(new URL("./main.ts", import.meta.url));
  const m = /logTimings\("the page's assembler", \[([^\]]*)\]\)/.exec(main);
  assert(m, "page/main.ts names no timings of its own");
  const assembler = [...m![1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  const all = [...CORE_TIMINGS, ...LOAD_SAVE_TIMINGS, ...DATABASE_PAGE_TIMINGS, ...assembler];
  assertEquals(new Set(all).size, all.length, "a timing named by two owners");
  assertEquals([...all].sort(), [...THIRTEEN].sort());
  const wanted = new Set(all);
  for (const n of THIRTEEN) assertEquals(timingWanted(`albula: ${n}`, wanted), n);
  for (const n of ["a step in a view", "the 3D look updated", "to the card", "the server's answer", "the core's fingerprint (not waited for)"]) {
    assertEquals(timingWanted(`albula: ${n}`, wanted), undefined, n);
  }
  assertEquals(timingWanted("a scene opened", wanted), undefined); // a measure not marked as Albula's
});
