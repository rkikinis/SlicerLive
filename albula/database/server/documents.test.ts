// THE SERIES THAT DOCUMENT A RECONSTRUCTION (database.ts documentsAmong; step 7 piece 3): version 1's test of
// documentSeriesFor (logic/readers/dicom-picture.test.ts at the branch v1), moved with its rule.

import { assertEquals } from "../../core/testing.testing.ts";
import { documentsAmong } from "./database.ts";

Deno.test("documents: the ECG series named after a reconstruction, in the same study only", () => {
  const row = (uid: string, study: string | null, description: string | null) => ({ uid, study, description });
  const all = [
    row("7", "S", "Cardiac  200ms - 400ms"),
    row("402", "S", "ECG Cardiac  200ms - 400ms"),
    row("401", "S", "ECG Cardiac BestDiast 66%"),
    row("6", "S", "Cardiac BestDiast 66%"),
    row("other", "T", "ECG Cardiac 200ms - 400ms"),
    row("5", "S", "Monitoring"),
  ];
  assertEquals(documentsAmong(all[0], all).map((e) => e.uid), ["402"]);
  assertEquals(documentsAmong(all[3], all).map((e) => e.uid), ["401"]);
  assertEquals(documentsAmong(all[5], all), []);
  assertEquals(documentsAmong(row("n", "S", null), all), []);
});
