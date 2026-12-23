// A DATABASE PLACE THE SERVER WAS NOT ALLOWED TO WRITE IS SAID IN CHECK WITH ITS REASON (not-writable.ts; the critic of
// 2026-12-13, comma and SEG reader, finding 4: said only in the terminal or the Dock app's log, and Check gave "a disc, a
// stick or a shared folder that may only be read"). A database of its own in a temporary folder (an empty record file).

import { assert, assertEquals } from "jsr:@std/assert";
import { createRecord } from "./record.ts";
import { checkDatabase } from "./check.ts";
import { NOT_WRITABLE, whyNotWritable } from "./not-writable.ts";

Deno.test("database: a place the server was not allowed to write is known with its reason, as the database or a folder of databases; any other is not", async () => {
  const top = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula not writable " }));
  try {
    await Deno.mkdir(`${top}/Ext, 1/db`, { recursive: true });
    const told = JSON.stringify([{ place: `${top}/Ext, 1`, why: "its path has a comma in “Ext, 1”, and …" }]);
    assertEquals(whyNotWritable(`${top}/Ext, 1/db`, told), "its path has a comma in “Ext, 1”, and …");
    assertEquals(whyNotWritable(`${top}/Ext, 1`, told), "its path has a comma in “Ext, 1”, and …");
    assertEquals(whyNotWritable(`${top}/Ext, 10`, told), undefined);
    assertEquals(whyNotWritable(`${top}/Ext, 1/db`, undefined), undefined);
    assertEquals(whyNotWritable(`${top}/Ext, 1/db`, "not json"), undefined);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("database: a Windows place the server was not allowed to write is found with its backslashes, a database inside it too, whatever the capitals (the critic of 2026-12-13, morning fixes, finding 7)", () => {
  const told = JSON.stringify([{ place: "C:\\Users\\ron\\Data, 2026\\databases", why: "its path has a comma in “Data, 2026”, and …" }]);
  assertEquals(whyNotWritable("C:\\Users\\ron\\Data, 2026\\databases\\Main", told), "its path has a comma in “Data, 2026”, and …");
  assertEquals(whyNotWritable("C:\\Users\\ron\\Data, 2026\\databases", told), "its path has a comma in “Data, 2026”, and …");
  assertEquals(whyNotWritable("c:\\users\\Ron\\Data, 2026\\Databases\\Main\\", told), "its path has a comma in “Data, 2026”, and …");
  assertEquals(whyNotWritable("C:/Users/ron/Data, 2026/databases/Main", told), "its path has a comma in “Data, 2026”, and …");
  assertEquals(whyNotWritable("C:\\Users\\ron\\Data, 2026\\databases2", told), undefined);
  assertEquals(whyNotWritable("D:\\Users\\ron\\Data, 2026\\databases\\Main", told), undefined);
});

Deno.test("database: Check of a database the server was not allowed to write says the reason, fixes nothing, and keeps no report", async () => {
  const top = Deno.realPathSync(await Deno.makeTempDir({ prefix: "albula not writable check " }));
  const before = Deno.env.get(NOT_WRITABLE);
  try {
    const root = `${top}/Ext, 1/db`;
    await Deno.mkdir(root, { recursive: true });
    createRecord(`${root}/albula.sqlite`).close();
    Deno.env.set(NOT_WRITABLE, JSON.stringify([{ place: root, why: "its path reaches “Ext, 1”, whose name has a comma, through a link" }]));
    const r = await checkDatabase(root, { fix: true, pieces: false });
    const said = r.problems.map((p) => p.what);
    assert(said.includes("Albula may not write in this database's folder: its path reaches “Ext, 1”, whose name has a comma, through a link. Check reports what it finds and fixes nothing; nothing can be added to it until then."), said.join(" | "));
    assert(!said.some((w) => /a disc, a stick/.test(w)), "not the other reason");
  } finally {
    if (before === undefined) Deno.env.delete(NOT_WRITABLE); else Deno.env.set(NOT_WRITABLE, before);
    await Deno.remove(top, { recursive: true });
  }
});
