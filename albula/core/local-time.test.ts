// The time rule (2026-11-21; core/local-time.ts): stored times are local with their offset; old ones are UTC with "Z"; both
// are compared as moments (in SQLite: database/server/local-time-sql.test.ts; this file is page code, no SQLite here).

import { assert, assertEquals } from "./testing.testing.ts";
import { localDay, localShown, localStamp, momentOf, newestFirst } from "./local-time.ts";

Deno.test("local time: a stamp is local with its offset, to the millisecond, and reads back as the same moment", () => {
  for (const t of [Date.parse("2026-11-21T03:07:09.045Z"), Date.parse("2026-07-01T23:59:59.999Z"), Date.now()]) {
    const s = localStamp(new Date(t));
    assert(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/.test(s), s);
    assertEquals(momentOf(s), t);
    const d = new Date(t);
    assertEquals(s.slice(0, 10), localDay(d));
    assertEquals(Number(s.slice(11, 13)), d.getHours(), "the hour is the local one");
  }
  assertEquals(localShown(localStamp(new Date(2026, 10, 21, 7, 42))), "2026-11-21 07:42");
  assertEquals(localShown(""), "");
  assertEquals(localShown("not a time"), "");
});

Deno.test("local time: old UTC times and new local ones sort by moment; a time with no zone is UTC", () => {
  // 22:00 in Boston on the 20th, as an old UTC time, and an hour later as a new local one: as text the later sorts first.
  const old = "2026-11-21T03:00:00.000Z", later = "2026-11-20T23:00:00.000-05:00";
  assert(later < old, "as text they are in the wrong order (the reason for this test)");
  assertEquals([old, later, "", "x"].sort(newestFirst), [later, old, "", "x"]);
  // A time with no zone (the catalog's old rows): UTC, in the code as in SQLite.
  assertEquals(momentOf("2026-11-21T03:00:00.000"), Date.parse(old));
  assertEquals(momentOf("2026-11-21 03:00:00"), Date.parse(old), "a space for the T, as SQLite writes it");
});
