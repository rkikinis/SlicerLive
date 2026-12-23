import { assertEquals } from "../../core/testing.testing.ts";
import { filesMissing } from "./model-files.ts";

Deno.test("a network's model files are missing when haversack says so in either of its two ways; nothing said is not missing", () => {
  assertEquals(filesMissing({ weights_installed: [{ installed: true }, { installed: false }] }), true);
  assertEquals(filesMissing({ materialized: false }), true);          // LNQ, MOOSE, DKFZ before their first run
  assertEquals(filesMissing({ weights_installed: [{ installed: true }] }), false);
  assertEquals(filesMissing({ materialized: true, weights_installed: [{}] }), false);
  assertEquals([filesMissing({}), filesMissing(undefined), filesMissing(null)], [false, false, false]);
});
