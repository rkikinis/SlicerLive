// The header over each row of Two Studies (row-heads.ts; mockups/row-header-2026-12-11.html): the cases the mockup draws.
import { assertEquals } from "../testing.testing.ts";
import { apart, daysBetween, newer, rowHeads } from "./row-heads.ts";

const text = (h: { text: string; bold?: boolean }[]) => h.map((p) => p.bold ? `*${p.text}*` : p.text).join(" · ");

Deno.test("row heads: PD-1-Lung-00011, the newer on top: date, how far apart, the times, the study's name", () => {
  const s2 = { facts: { study: "2", date: "2007-07-28", time: "171507", description: "CAP W CONTRAST", patient: "PD-1-Lung-00011" }, name: "x", times: "17:15:07, 17:15:41, 17:16:08" };
  const s1 = { facts: { study: "1", date: "2007-06-18", time: "100934", description: "CAP W CONTRAST", patient: "PD-1-Lung-00011" }, name: "y", times: "10:09:34, 10:10:10" };
  assertEquals(rowHeads([s2, s1]).map(text), [
    "*2007-07-28* · 40 days later · 17:15:07, 17:15:41, 17:16:08 · CAP W CONTRAST",
    "*2007-06-18* · 40 days earlier · 10:09:34, 10:10:10 · CAP W CONTRAST",
  ]);
  assertEquals(newer(s1.facts, s2.facts), 1);
  assertEquals(newer(s2.facts, s1.facts), -1);
});

Deno.test("row heads: two patients (the patient, no later or earlier); same day; same study; no date; a file; an empty row", () => {
  const a = { facts: { study: "a", date: "2001-04-10", patient: "C3N-00704", description: "CTPA (40% ASIR)" }, name: "", times: "10:41:12" };
  const b = { facts: { study: "b", date: "2010-07-05", patient: "C3L-03960", description: "ABD PELVIS" }, name: "", times: "" };
  assertEquals(rowHeads([a, b]).map(text), ["*2001-04-10* · *C3N-00704* · 10:41:12 · CTPA (40% ASIR)", "*2010-07-05* · *C3L-03960* · ABD PELVIS"]);
  const d1 = { facts: { study: "d1", date: "2003-10-31", time: "142005", patient: "P" }, name: "", times: "" };
  const d2 = { facts: { study: "d2", date: "2003-10-31", time: "110240", patient: "P" }, name: "", times: "" };
  assertEquals(rowHeads([d1, d2]).map(text), ["*2003-10-31* · same day", "*2003-10-31* · same day"]);
  assertEquals(newer(d2.facts, d1.facts), 1);
  const s = { facts: { study: "s", date: "2007-06-18", patient: "P", description: "CAP" }, name: "", times: "" };
  assertEquals(rowHeads([s, { ...s }]).map(text), ["*2007-06-18* · same study · CAP", "*2007-06-18* · same study · CAP"]);
  assertEquals(rowHeads([{ facts: { study: "n", patient: "P" }, name: "", times: "" }, undefined]).map(text), ["date not known", ""]);
  assertEquals(rowHeads([{ name: "brain.nrrd", times: "" }, s]).map(text), ["brain.nrrd", "*2007-06-18* · CAP"]);
  assertEquals(newer({ date: "2007-06-18" }, undefined), 0);
  assertEquals(newer({ date: "2007-06-18", time: "100934" }, { date: "2007-06-18", time: "10:09:34" }), 0);
  assertEquals(newer({ date: "2007-06-18", time: "171507" }, { date: "2007-06-18", time: "171507.000000" }), 0);
  assertEquals(newer({ date: "2007-06-18", time: "093000" }, { date: "2007-06-18", time: "1015" }), 1);
  // A patient known in one row only: no days apart.
  const known = { facts: { study: "k", date: "2007-06-18", patient: "P" }, name: "", times: "" };
  const unknown = { facts: { study: "u", date: "2016-08-01" }, name: "", times: "" };
  assertEquals(rowHeads([known, unknown]).map(text), ["*2007-06-18*", "*2016-08-01*"]);
});

Deno.test("row heads: days between, and how they are said", () => {
  assertEquals(daysBetween("2007-06-18", "2007-07-28"), 40);
  assertEquals(daysBetween("2008-01-01", "2010-01-01"), 731);
  assertEquals(daysBetween("2007-06-18", "x"), undefined);
  assertEquals([apart(1), apart(-1), apart(0), apart(-731)], ["1 day later", "1 day earlier", "same day", "731 days earlier"]);
});
