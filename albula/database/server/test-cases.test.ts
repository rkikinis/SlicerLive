// Step 2's test of the diffusion sample from the public test cases (STEP-2.md item 7), with nothing downloaded: the
// "bucket" is a local copy of OpenNeuro ds001226 (ALBULA_BIDS_SAMPLE, given as ALBULA_TEST_CASES_SOURCE). Its three
// series arrive with their working copies; pressed again, nothing is fetched or converted, from the record file.

import { assert, assertEquals } from "jsr:@std/assert";
import { createRecord, openRecord, RECORD_FILE } from "./record.ts";

const SAMPLE = Deno.env.get("ALBULA_BIDS_SAMPLE");

Deno.test("test cases: the diffusion sample arrives from a local bucket; pressed again, nothing is fetched", async () => {
  if (!SAMPLE) throw new Error("ALBULA_BIDS_SAMPLE is not set: the folder of a local copy of OpenNeuro ds001226.");
  const top = await Deno.makeTempDir({ prefix: "albula samples " });
  const was = Deno.env.get("ALBULA_TEST_CASES_SOURCE");
  Deno.env.set("ALBULA_TEST_CASES_SOURCE", SAMPLE);
  try {
    const { getDtiSample } = await import("./test-cases.ts");
    const db = `${top}/Sample data`;
    await Deno.mkdir(db);
    createRecord(`${db}/${RECORD_FILE}`).close();
    const r = await getDtiSample(db);
    assertEquals(r.series.map((s) => s.role).sort(), ["T1w", "dwi-AP", "dwi-PA"]);
    const rec = openRecord(db);
    assertEquals((rec.prepare("SELECT COUNT(*) AS n FROM copies").get() as { n: number }).n, 3);
    assert(rec.prepare("SELECT 1 FROM downloads WHERE subject = 'sample CON03'").get(), "the sample is recorded");
    rec.close();
    // Pressed again: nothing downloaded (the local bucket is gone), the same answer from the record file.
    Deno.env.set("ALBULA_TEST_CASES_SOURCE", `${top}/nowhere`);
    const phases: string[] = [];
    const again = await getDtiSample(db, (p) => phases.push(p.phase));
    assertEquals(again, r);
    assertEquals(phases, ["done"]);
    // The downloaded files are gone; only the dataset's three small description files stay.
    assertEquals(await Deno.stat(`${db}/SlicerAlbula-Download/ds001226/sub-CON03`).then(() => true, () => false), false);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_TEST_CASES_SOURCE");
    else Deno.env.set("ALBULA_TEST_CASES_SOURCE", was);
    await Deno.remove(top, { recursive: true });
  }
});
