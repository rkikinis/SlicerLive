// THE LOG, THE PAGE'S ONE WRITER, AND THE BADGE (core/log.ts, frame/warnings-icon.ts; Ron, 2026-11-26: one icon for the
// warnings and the log; its badge counts the warnings that hold now and the notices and warnings in the log not yet seen,
// each once; a notice answered where it showed is seen).

import { assertEquals } from "./testing.testing.ts";
import { linesWritten, logLine, markSeen, onLog, unseenNews } from "./log.ts";
import { setWarning, warnings } from "./warnings.ts";
import { badgeCount, dayOf } from "./frame/warnings-icon.ts";

Deno.test("log (page): warnings written are unseen until the pop-up is opened; a warning set is written once per change, under its key", () => {
  markSeen();
  let told = 0;
  const stop = onLog(() => told++);
  const before = linesWritten();
  logLine("message", "Opened a scene");
  logLine("details", "timing: x 3 ms");
  assertEquals([...unseenNews()], [], "the status line and the details are not news");
  logLine("notice", "Could not save: the disk is full");
  assertEquals(unseenNews().size, 1, "a notice is");
  const w = { where: "3D view", what: "Two structures only partly drawn.", list: ["a", "b"], canDo: "Look at the slices." };
  setWarning("3d:thin", w);
  setWarning("3d:thin", { ...w, list: ["a", "b"] }); // the same again: not written again
  assertEquals(linesWritten() - before, 4);
  assertEquals(unseenNews().has("3d:thin"), true);
  // The badge: the one that holds counted once, the other unseen one beside it.
  assertEquals(badgeCount(warnings().map((x) => x.key), unseenNews()), 2);
  markSeen();
  assertEquals(badgeCount(warnings().map((x) => x.key), unseenNews()), 1, "opening leaves the warning that holds");
  setWarning("3d:thin", undefined);
  assertEquals(badgeCount(warnings().map((x) => x.key), unseenNews()), 0);
  assertEquals(told, 5, "told at each of the four lines and at the one markSeen with something unseen");
  stop();
});

Deno.test("log (page): an earlier session's day in words, as written", () => {
  assertEquals(dayOf("2026-11-25T20:49:28.967-05:00"), "Wednesday, Nov 25");
  assertEquals(dayOf("2026-11-01T00:00:00.000+01:00"), "Sunday, Nov 1");
});
