// THE RECORD FILE'S FORMAT AND THE COLUMNS ADDED TO IT (record.ts RECORD_FORMAT, ADDED_COLUMNS; the critic of the afternoon
// fixes, 2026-12-13, finding 3). A column added to an existing table moves the format unless it falls under the written
// exception (may be empty; an older Albula reads a row holding it as valid and leaves it alone). `copies.made_by` was added
// without the rule saying so; now every `ADD COLUMN` in the code must be listed there, and may not be NOT NULL.

import { assert, assertEquals } from "jsr:@std/assert";
import { ADDED_COLUMNS } from "./record.ts";

Deno.test("record: every column the code adds to an existing table is listed under the record format's written exception, and may be empty", async () => {
  const added: string[] = [];
  const walk = async (dir: URL) => {
    for await (const e of Deno.readDir(dir)) {
      if (e.isDirectory && e.name !== "vendor") await walk(new URL(`${e.name}/`, dir));
      else if (e.isFile && e.name.endsWith(".ts") && !e.name.includes(".test.") && !e.name.includes(".testing.")) {
        const text = await Deno.readTextFile(new URL(e.name, dir));
        for (const m of text.matchAll(/ALTER TABLE (\w+) ADD COLUMN (\w+)([^"`'\n]*)/gi)) {
          added.push(`${m[1]}.${m[2]}`);
          assert(!/NOT NULL/i.test(m[3]), `${m[1]}.${m[2]} may not be empty: it moves the record's format (record.ts)`);
        }
      }
    }
  };
  await walk(new URL("../../", import.meta.url));
  const listed = Object.entries(ADDED_COLUMNS).flatMap(([t, cs]) => cs.map((c) => `${t}.${c}`));
  assertEquals([...new Set(added)].sort(), listed.sort(), "a column added to an existing table is listed in record.ts ADDED_COLUMNS, with its check, or the format moves");
});
