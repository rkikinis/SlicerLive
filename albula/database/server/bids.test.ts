// Step 2's test of one BIDS subject into a database (STEP-2.md item 7): the subject's scans become DICOM series in a new,
// empty database, each with its working copy; a second run adds nothing. The dataset is a local copy of OpenNeuro
// ds001226 (its folder in ALBULA_BIDS_SAMPLE; the build sets it), one healthy subject, so nothing is downloaded.

import { assert, assertEquals } from "jsr:@std/assert";
import { createRecord, openRecord, RECORD_FILE } from "./record.ts";
import { copyState } from "./copies.ts";
import { importBidsSubject } from "./bids.ts";

const SAMPLE = Deno.env.get("ALBULA_BIDS_SAMPLE");
/** As version 1's test cases give it (desktop/test-cases.ts TEST_CASES): DICOM requires it for a diffusion object. */
const OPTS = { session: "preop", agency: "IEC" as const, agencyReason: "acquired at Ghent University Hospital, Belgium (EU: IEC 60601-2-33)" };

Deno.test("bids: a subject's scans become series with their working copies; a second run adds nothing", async () => {
  if (!SAMPLE) throw new Error("ALBULA_BIDS_SAMPLE is not set: the folder of a local copy of OpenNeuro ds001226.");
  const top = await Deno.makeTempDir({ prefix: "albula bids " });
  try {
    const db = `${top}/BIDS test`;
    await Deno.mkdir(db);
    createRecord(`${db}/${RECORD_FILE}`).close();
    const r = await importBidsSubject(db, SAMPLE, "CON01", OPTS);
    assertEquals(r.failed, 0, JSON.stringify(r.objects));
    assert(r.objects.length >= 2, JSON.stringify(r.objects));
    const rec = openRecord(db);
    try {
      for (const o of r.objects) {
        assertEquals((rec.prepare("SELECT COUNT(*) AS n FROM images WHERE series = ?").get(o.seriesInstanceUID) as { n: number }).n, o.files);
        assertEquals(await copyState(rec, db, o.seriesInstanceUID), { valid: true }, `${o.role}: its working copy`);
      }
    } finally {
      rec.close();
    }
    const again = await importBidsSubject(db, SAMPLE, "CON01", OPTS);
    assertEquals(again.objects.map((o) => o.result), r.objects.map(() => "already"));
    assertEquals(await Deno.stat(`${db}/SlicerAlbula-Import`).then(() => true, () => false), false, "the staging folder is gone");
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});
