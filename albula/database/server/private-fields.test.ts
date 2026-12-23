// Step 2's test of the private-fields check (STEP-2.md item 7): on a throwaway copy of the test database, every series
// with files is surveyed from the files the record file lists, and the summary then counts them all as checked.

import { assert, assertEquals } from "jsr:@std/assert";
import { moveAll, SHARED_FILE } from "./move.ts";
import { checkPrivateFields, privateFieldsSummary } from "./private-fields.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

Deno.test("private fields: every series surveyed from the record file's files; the summary counts them checked", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula private " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    await checkPrivateFields(db);
    const s = await privateFieldsSummary(db);
    assertEquals([s.checked + s.cannot, s.toCheck], [s.series, 0]);
    assert(s.series > 0 && s.sample === 8, JSON.stringify(s));
    // Nothing more to do the second time.
    assertEquals((await checkPrivateFields(db)).surveyed, 0);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});
