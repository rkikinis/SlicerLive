// The database module posts in the core's catalog every service its declaration names (declaration.ts, offers.ts;
// SERVER-CORE.md item 5). Moved here from the core's own test (core/server/services.test.ts) on 2026-11-16: the core
// uses no module, its tests included (critic, qa/2026-11-16-server-core.md, fourth round, finding 3).

import { assertEquals } from "jsr:@std/assert";
import { Services } from "../../core/services.ts";
import type { AppServices, Catalog } from "../../catalog.ts";
import { offerDatabase } from "./offers.ts";
import type { DatabaseAsks, DatabaseOffers } from "./declaration.ts";
import { askWith } from "./asks.ts";
import { createRecord } from "./record.ts";
import { SCRATCH } from "../shared/scratch-name.ts";

Deno.test("services: the database module posts every service its declaration names, each with its sentence, answering from the module's one state", async () => {
  const s: AppServices = new Services<Catalog>();
  const tmp = await Deno.makeTempDir({ prefix: "albula offers " });
  try {
    await Deno.mkdir(`${tmp}/databases/A db`, { recursive: true });
    createRecord(`${tmp}/databases/A db/albula.sqlite`).close();
    const state = { top: `${tmp}/databases`, keep: async () => {} };
    // Every name the declaration gives is posted: the poster's type requires them all (a test that leaves one out does
    // not type-check); this lists them to see them posted.
    offerDatabase(s.posterFor<DatabaseOffers>("the database module"), state, askWith(s.askerFor<DatabaseAsks>()));
    const posted = s.list();
    const declared: (keyof DatabaseOffers)[] = ["list the databases", "find a database's folder by its name", "say where the databases are", "say the scratch place's name", "the scratch place",
      "keep a dropped file", "add scans to a database", "list the files under a folder", "say what a folder is", "say where a database would go",
      "bring a database in whole", "make working copies soon", "make the working copy of a volume file", "list a series' files",
      "find a series' working copy", "hold a database in use", "write a scene as one file", "remove a scene's file", "say whether a file is a scene's file", "open a scene's file",
      "list the series made ready since a time", "list what was made from a series", "save a segmentation under its scan", "remember a job's outcome for a series", "claim a series for a job"];
    assertEquals(posted.map((p) => p.name).sort(), [...declared].sort());
    for (const p of posted) assertEquals([p.owner, p.what.endsWith(".")], ["the database module", true], p.name);
    // They answer from the state they were given, not from the settings: its databases folder, its databases.
    const real = Deno.realPathSync(`${tmp}/databases`);
    assertEquals((await s.ask("list the databases", 2)({ counts: false })).map((d) => d.name), ["A db"]);
    assertEquals(await s.ask("find a database's folder by its name", 1)("A db"), `${real}/A db`);
    assertEquals(await s.ask("say where the databases are", 1)(), { folder: `${tmp}/databases`, databases: [`${real}/A db`] });
    assertEquals(await s.ask("say where a database would go", 1)("A db"), `${tmp}/databases/A db 2`);
    // The scratch place's name, said once (database/shared/scratch-name.ts), the same both halves take from there.
    assertEquals(s.ask("say the scratch place's name", 1)(), SCRATCH);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});
