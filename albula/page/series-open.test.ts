// A SERIES IN TIME OPENED FOR REAL (step 7 piece 1): the list of open scans (the Scenes module) and the Sequences module
// together, as page/main.ts puts them, on the small MR's working copy of two volumes (read only). Here, beside the page
// that assembles them, because a module's test reaches no other module (the build's rule).

import { Core } from "../core/core.ts";
import { SERIES_INFO, standardRegistry } from "../core/kinds.ts";
import { seriesOf } from "../core/series-info.ts";
import { assert, assertEquals, copyOf, SMALL } from "../core/testing.testing.ts";
import { OpenScans } from "../scenes/page/open-scans.ts";
import { SeriesMaker } from "../sequences/page/series-maker.ts";

Deno.test("a real opening: the small MR's two volumes become one series in the notice, before the opening returns; the list and the opening give every frame the first frame's display; closing the series lets the information go", async () => {
  const core = new Core(standardRegistry());
  const open = new OpenScans(core);
  const maker = new SeriesMaker(core, open);
  let atNotice = -1;
  open.onChange(() => { atNotice = core.listOf(SERIES_INFO.name).length; });
  const r = await open.openCopy(await copyOf(SMALL.database, SMALL.series), { database: SMALL.database, series: SMALL.series, patient: "p", name: "small MR" });
  assert(r.ok, JSON.stringify(r));
  assertEquals(r.scans.length, 2);
  assertEquals(atNotice, 1, "made in the opening's notice");
  const s = seriesOf(core, r.scans[1].scan)!;
  assertEquals(s.info.frames, r.scans.map((x) => x.scan));
  assertEquals(r.scans[1].display, r.scans[0].display, "the opening's result reads the series' display");
  assertEquals(open.list().map((x) => x.display), [r.scans[0].display, r.scans[0].display]);
  assertEquals(r.scans.map((x) => typeof x.copyLabel), ["string", "string"]);
  open.closeAll();
  assertEquals(core.listOf(SERIES_INFO.name).length, 0);
  maker.close();
});
