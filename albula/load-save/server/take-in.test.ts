// FILES…' SORTING (take-in.ts): what the chosen files and folders are taken as. A segmentation file (.seg.nrrd, Slicer's)
// is an NRRD by its ending, so it is told apart before the volume files would take it as a scan: chosen by itself, and
// inside a chosen folder (critic 2026-12-13, finding 11: the path of 2026-12-12 had no test). The asks of the other
// modules are stood in for; nothing is read but the temporary folder's names.

import { assertEquals } from "../../core/testing.testing.ts";
import type { Ask } from "./asks.ts";
import { look, remember } from "./take-in.ts";

Deno.test("Files…: a .seg.nrrd is a segmentation file, not a scan, chosen by itself and inside a chosen folder; a .nrrd is a scan", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula take-in " });
  try {
    await Deno.mkdir(`${tmp}/folder`);
    for (const f of ["Liver & spleen.seg.nrrd", "head.nrrd", "folder/organs.SEG.NRRD", "folder/chest.nrrd", "folder/1.dcm"]) await Deno.writeTextFile(`${tmp}/${f}`, "x");
    const ask = ((name: string) => {
      if (name === "say what a folder is") return () => Promise.resolve({ kind: "folder" });
      if (name === "list the files under a folder") return (p: string) => Promise.resolve({ files: [`${p}/organs.SEG.NRRD`, `${p}/chest.nrrd`, `${p}/1.dcm`], left: [] });
      if (name === "say whether a file is a scene's file") return () => Promise.resolve(false);
      throw new Error(`not stood in for: ${name}`);
    }) as unknown as Ask;
    const tokens = await Promise.all([`${tmp}/Liver & spleen.seg.nrrd`, `${tmp}/head.nrrd`, `${tmp}/folder`].map(async (p) => (await remember(p)).token));
    const l = await look(ask, tokens, tmp);
    assertEquals([l.segmentationFiles, l.volumeFiles, l.dicom, l.sceneFiles, l.problems.length], [2, 2, 1, 0, 0]);
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});
