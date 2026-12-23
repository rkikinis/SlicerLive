// The words of Load / Save's two lists (load-save/page/list-pop.ts), tested: what a database holds is read from its
// description however it was kept, a database or scene without one still has its row, what a person typed cannot become part
// of the page, and the search looks in the name, the day and the description.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { databaseRow, databaseWords, dayOfScene, sceneRow, scenesAlike, scenesFound } from "./list-pop.ts";

const db = (o: { name?: string; description?: string; current?: boolean; patients?: number }) =>
  ({ name: o.name ?? "Ostrava", description: o.description, current: !!o.current, counts: { patients: o.patients ?? 60, studies: 60, series: 220 } }) as unknown as Parameters<typeof databaseRow>[0];

Deno.test("list of databases: what one holds is read from its description, however it was kept", () => {
  assertEquals(databaseWords(db({ description: JSON.stringify({ holds: " Abdominal CTs ", patientData: false }) })), { holds: "Abdominal CTs", patientData: false });
  assertEquals(databaseWords(db({ description: "plain words" })).holds, "plain words");
  assertEquals(databaseWords(db({})).holds, "");
  assertEquals(databaseWords(db({ description: "null" })).holds, "null");
});

Deno.test("list of databases: a row says the name, the patients and what it holds; without a description it says so", () => {
  const row = databaseRow(db({ description: JSON.stringify({ holds: "Abdominal CTs", patientData: false }), current: true }));
  for (const want of ['data-name="Ostrava"', "60 patients", "Abdominal CTs", "public data", "sl-pick-cur", 'aria-selected="true"']) assert(row.includes(want), want);
  const bare = databaseRow(db({ patients: 1 }));
  assert(bare.includes("1 patient<") && bare.includes("No description yet") && !bare.includes("sl-pick-cur"));
});

Deno.test("lists: what a person typed stays words", () => {
  const nasty = `<img src=x onerror="a()">&`;
  for (const row of [databaseRow(db({ name: nasty, description: nasty })), sceneRow({ uid: nasty, name: nasty, v: 1, produced_at: "", sceneDescription: nasty }, false, nasty)]) {
    assert(!row.includes("<img"), row);
    assertEquals((row.match(/<button/g) ?? []).length, 1);
    assert(!/onerror="/.test(row), row);
  }
});

Deno.test("list of scenes: the day is local and whole; no time, no day", () => {
  assertEquals(dayOfScene("2026-12-22T07:30:52.671"), "2026-12-22");
  assertEquals(dayOfScene(""), "");
  assertEquals(dayOfScene("not a time"), "");
});

Deno.test("list of scenes: the search looks in the name, the day and the description, every word", () => {
  const all = [
    { uid: "1", name: "Coronaries: three networks", v: 5, produced_at: "2026-12-22T07:30:52", sceneDescription: "one shown at a time" },
    { uid: "2", name: "PSMA", v: 1, produced_at: "2026-12-16T15:16:17", sceneDescription: "lesions in blue" },
    { uid: "3", name: "MR-head", v: 3, produced_at: "2026-10-29T13:11:00" },
  ];
  const ids = (t: string) => scenesFound(all, t).map((s) => s.uid).join();
  assertEquals(ids(""), "1,2,3");
  assertEquals(ids("  BLUE "), "2");
  assertEquals(ids("2026-12"), "1,2");
  assertEquals(ids("coronaries time"), "1");
  assertEquals(ids("coronaries blue"), "");
});

Deno.test("list of scenes: two with one name and day say the time, the others the day alone", () => {
  const s = (uid: string, name: string, at: string) => ({ uid, name, v: 1, produced_at: at });
  const all = [s("1", "PAT16", "2026-12-22T13:03:10"), s("2", "PAT16", "2026-12-22T13:01:00"), s("3", "PAT16", "2026-12-21T13:01:00"), s("4", "Head", "2026-12-22T13:01:00")];
  const alike = scenesAlike(all);
  assertEquals([...alike].sort(), ["1", "2"]);
  assert(sceneRow(all[0], false, "", alike.has("1")).includes("2026-12-22 13:03<"));
  assert(sceneRow(all[3], false, "", alike.has("4")).includes("2026-12-22<"));
});
