// ACTIONS ON AN OPEN SCAN THROUGH THE CORE (core/scan-actions.ts; Ron, 2026-11-17, 12:15, "A"): added by a module, listed
// for any, the same word twice refused.

import { assertEquals, assertThrows } from "./testing.testing.ts";
import { ScanActions } from "./scan-actions.ts";

Deno.test("scan actions: a module adds one, any lists it and runs it on the scans given; the same word twice refused", () => {
  const a = new ScanActions();
  const ran: string[][] = [];
  a.add("Load / Save", { label: "Save as file…", title: "Save it as a file", run: (s) => { ran.push(s); } });
  assertEquals(a.list().map((x) => [x.owner, x.label]), [["Load / Save", "Save as file…"]]);
  a.list()[0].run(["scan-1"]);
  assertEquals(ran, [["scan-1"]]);
  assertEquals(assertThrows(() => a.add("another module", { label: "Save as file…", title: "", run: () => {} })).message, "Two modules add the action “Save as file…” on scans: Load / Save and another module.");
});

Deno.test("segmentation actions (step 6 piece 4c-2): `for` gives those that apply to an item (none said: every item), in the order added; one that throws applies to nothing; onArrival is kept", () => {
  const a = new ScanActions("segmentations");
  const unsaved = new Set(["seg-2"]);
  a.add("the Segmentations module", { label: "Remove from scene", title: "", run: () => {} });
  a.add("Load / Save", { label: "Save to DICOM", title: "", onArrival: true, appliesTo: (id) => unsaved.has(id), run: () => {} });
  a.add("a broken module", { label: "Broken", title: "", appliesTo: () => { throw new Error("no"); }, run: () => {} });
  assertEquals(a.for("seg-1").map((x) => x.label), ["Remove from scene"]);
  assertEquals(a.for("seg-2").map((x) => [x.label, x.onArrival ?? false]), [["Remove from scene", false], ["Save to DICOM", true]]);
  assertEquals(a.list().length, 3);
});
