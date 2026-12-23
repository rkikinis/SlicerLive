// THE SOLID LOOK'S VERSIONS (solid-label-versions.ts): Albula starts with v7, the newest that can be chosen; the versions
// drawn from an AI model's scores (4, 5, 6, 8) are retired with them (2026-11-28, Ron: "decision A") and refused, whatever
// version was in use. (The scores removal's critic, finding 7: nothing checked this.)
import { assertEquals } from "../testing.testing.ts";
import { LATEST_SOLID_LABELS, SOLID_LABELS, START_SOLID_LABELS, setSolidLabelsVersion, solidLabelsVersion } from "./solid-label-versions.ts";

Deno.test("the solid look's versions: Albula starts with v7, the newest choosable; the retired ones are refused", () => {
  assertEquals([START_SOLID_LABELS, LATEST_SOLID_LABELS, solidLabelsVersion()], [7, 7, 7]);
  assertEquals(SOLID_LABELS.filter((s) => s.retired).map((s) => s.version), [4, 5, 6, 8]);
  try {
    for (const v of [4, 5, 6, 8]) {
      setSolidLabelsVersion(3);
      setSolidLabelsVersion(v);
      assertEquals(solidLabelsVersion(), START_SOLID_LABELS, `version ${v}`);
    }
    setSolidLabelsVersion(3);
    assertEquals(solidLabelsVersion(), 3);
  } finally {
    setSolidLabelsVersion(START_SOLID_LABELS);
  }
});
