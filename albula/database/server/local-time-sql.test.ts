// The time rule (2026-11-21; core/local-time.ts) in SQLite: julianday() reads both stored forms, old UTC ("Z") and new local
// with its offset, and a time with no zone as UTC, as momentOf does; none for empty text.

import { assertEquals } from "jsr:@std/assert";
import { DatabaseSync } from "node:sqlite";
import { momentOf } from "../../core/local-time.ts";

Deno.test("local time in SQLite: julianday compares old UTC and new local times by moment, reads no zone as UTC, and gives none for empty text", () => {
  const old = "2026-11-21T03:00:00.000Z", later = "2026-11-20T23:00:00.000-05:00", bare = "2026-11-21T03:00:00.000";
  const db = new DatabaseSync(":memory:");
  try {
    const r = db.prepare("SELECT julianday(?) > julianday(?) AS after, julianday(?) AS none, julianday(?) = julianday(?) AS same").get(later, old, "", bare, old) as { after: number; none: number | null; same: number };
    assertEquals([r.after, r.none, r.same], [1, null, 1]);
    assertEquals(momentOf(bare), momentOf(old), "the code reads no zone as SQLite does");
  } finally {
    db.close();
  }
});
