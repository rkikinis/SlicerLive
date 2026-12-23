// THE READER OF DICOM SEGMENTATIONS HAS A NAME AND A NUMBER (read-dicom-seg.ts; LABELS-COPY-PLAN.md step 2): the one in use
// is on the list of its versions with its reason, and is what the I/O module's service says.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { DICOM_SEG_READER, DICOM_SEG_READERS } from "./read-dicom-seg.ts";
import { offerIo } from "./offers.ts";

Deno.test("io: the reader of DICOM segmentations names itself, and its name is on its list of versions with a reason", () => {
  assert(/^albula-dicom-seg-\d+$/.test(DICOM_SEG_READER));
  assert(DICOM_SEG_READERS[DICOM_SEG_READER]?.why.length > 20);
  let named: unknown;
  // deno-lint-ignore no-explicit-any
  offerIo(((offers: any) => { named = offers["name the reader of DICOM segmentations"].run(); return offers; }) as any);
  assertEquals(named, DICOM_SEG_READER);
});

Deno.test("io: the reader's number moved when its reading changed for files it read before (critic 2026-12-13, finding 2): the reader that refuses a file off its scan's voxels is not the one that folded it", () => {
  // read-dicom-seg.ts: the number moves whenever what a reading gives can change for a file it read before. Since 2026-12-13
  // a file not on its scan's voxels is refused (it was folded or holed), so copies made by the reader before are stale.
  assert((DICOM_SEG_READER as string) !== "albula-dicom-seg-1", "the reader that folded such files");
  assert(DICOM_SEG_READERS[DICOM_SEG_READER].since >= "2026-12-13");
  assert("albula-dicom-seg-1" in DICOM_SEG_READERS, "the earlier reader stays on the list, with its reason");
});

Deno.test("io: the reader's number moved again when its notes changed (the critic of 2026-12-13, morning fixes, finding 4): the reader that said empty frames inside the scan lie outside it is not the one in use", () => {
  assert((DICOM_SEG_READER as string) !== "albula-dicom-seg-2", "the reader whose general path counted empty frames as outside");
  assert("albula-dicom-seg-2" in DICOM_SEG_READERS, "the earlier reader stays on the list, with its reason");
});

Deno.test("io: the reader's number moved again when its label maps changed (the critic of the afternoon fixes, 2026-12-13, finding 2): the reader that dropped a frame crossing the scan's slices by its middle is not the one in use", () => {
  assert((DICOM_SEG_READER as string) !== "albula-dicom-seg-3", "the reader that judged a frame crossing the scan's slices by its middle");
  assert("albula-dicom-seg-3" in DICOM_SEG_READERS, "the earlier reader stays on the list, with its reason");
});
