// WHERE A SERIES LIES (database.ts seriesPlace; Two Studies, 2026-12-11): a series' study and frame of reference, and
// (version 2) the study's date, time, description and patient, as the record holds them; none for a series it does not hold. Read from a copy of the version 1 database kept for the tests.
import { assert, assertEquals } from "jsr:@std/assert";
import { openRecord } from "./record.ts";
import { moveAll, SHARED_FILE } from "./move.ts";
import { seriesPlace } from "./database.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

Deno.test("series place: a series' study and frame of reference as the record holds them; none for a series not held", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula series place " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    const d = openRecord(db);
    type Row = { uid: string; study: string; f: string | null; date: unknown; time: unknown; description: string | null; pid: string | null; pname: string | null };
    const rows = (() => { try { return d.prepare(`SELECT se.uid, se.study, se.frame_of_reference AS f, st.date, st.time, st.description, p.patient_id AS pid, p.name AS pname
      FROM series se JOIN studies st ON st.uid = se.study JOIN patients p ON p.id = st.patient ORDER BY se.uid LIMIT 5`).all() as Row[]; } finally { d.close(); } })();
    assert(rows.length > 0, "the test database holds series");
    // Version 2 (the header over each row): the study's date, time and description and the patient, as the record holds
    // them (text, trimmed; none when empty); the patient by its ID, else its name with DICOM's carets as spaces.
    const text = (v: unknown) => v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim();
    for (const r of rows) {
      const got = seriesPlace(db, r.uid);
      assertEquals(got, { study: r.study, frameOfReference: r.f, studyDate: text(r.date), studyTime: text(r.time), studyDescription: text(r.description),
        patient: text(r.pid) ?? (text(r.pname)?.replace(/\^+$/, "").replace(/\^/g, " ").trim() || null) });
    }
    assert(rows.some((r) => text(r.date) !== null), "some study in the test database has a date");
    assertEquals(seriesPlace(db, "2.25.0"), undefined);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});
