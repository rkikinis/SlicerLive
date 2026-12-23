// A SCENE WRITTEN AS ONE FILE READS ITS SEGMENTATIONS WITH THE I/O MODULE'S READER (database/server/scene-file.ts with
// io/server/read-dicom-seg.ts; here, outside both modules, as a test that uses two; the critic of 2026-12-13, comma and SEG
// reader, finding 6: version 1's reader ran there and folded a file off its scan's voxels into the shared file).

import { assert, assertEquals } from "jsr:@std/assert";
import { remakeAllCopies } from "./database/server/current-copies.testing.ts";
import { openRecord } from "./database/server/record.ts";
import { moveAll, SHARED_FILE } from "./database/server/move.ts";
import { dropSceneFile, writeSceneFile } from "./database/server/scene-file.ts";
import { useLabelCopyAsks } from "./database/server/label-copies.ts";
import { DICOM_SEG_READER, readDicomSeg } from "./io/server/read-dicom-seg.ts";
import { segmentationReferences } from "./io/server/seg-refs.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");
// deno-lint-ignore no-explicit-any
type Any = any;
// The I/O module's reading, as the server gives it to the Databases module (database/server/addresses.ts).
useLabelCopyAsks({ read: readDicomSeg, reader: () => DICOM_SEG_READER, drawnOn: segmentationReferences });

Deno.test("scene file: a segmentation not on its scan's voxels is left out of the scene's file in the opening's words, not folded into it (critic 2026-12-13, comma and SEG reader, finding 6)", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula scene file " });
  const scratch = await Deno.makeTempDir({ prefix: "albula scratch " });
  const before = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SCRATCH_DIR", scratch);
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await remakeAllCopies(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    // The scene's scan said to lie a part of a voxel further on (a scene from elsewhere whose segmentation is not on its scan).
    const d = openRecord(db, true);
    const row = d.prepare("SELECT uid, document FROM scenes LIMIT 1").get() as { uid: string; document: Uint8Array };
    const doc = JSON.parse(new TextDecoder().decode(row.document));
    const segNode = Object.values(doc.nodes as Record<string, Any>).find((n) => n.type === "segmentation");
    const img = doc.nodes[segNode.referenceImage];
    img.ijkToRAS = img.ijkToRAS.map((v: number, i: number) => i === 11 ? v + img.ijkToRAS[10] / 2 : v);
    d.prepare("UPDATE scenes SET document = ? WHERE uid = ?").run(new TextEncoder().encode(JSON.stringify(doc)), row.uid);
    d.close();
    const r = await writeSceneFile(db, row.uid, "Albula version 2, build test");
    assert(r.ok, JSON.stringify(r));
    const name = String(segNode.name ?? segNode.id);
    // (The scan is oblique, so half its third column's height moves the grid by part of a voxel within the frames' plane.)
    assertEquals(r.leftOut, [`the segmentation “${name}” (It does not lie on the scan's voxels (it lies between the scan's voxels, shifted by part of a voxel within the slice): Albula does not move a segmentation's voxels, so it was not opened)`]);
    await dropSceneFile(r.path);
  } finally {
    if (before === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR"); else Deno.env.set("ALBULA_SCRATCH_DIR", before);
    await Deno.remove(top, { recursive: true });
    await Deno.remove(scratch, { recursive: true }).catch(() => {});
  }
});
