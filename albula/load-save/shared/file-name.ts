// THE ONE RULE FOR A FILE NAME SAVED FOR THE PERSON (Save › As a file…): the page makes the name with it, and the server
// accepts only a name it makes (critic 2026-11-14 afternoon, finding 7: the page kept "..", the server refused it, so a
// scan whose name ended in a period could not be saved). Plain code: no page, no Deno.

/** The formats As a file… writes, by their file endings. */
// .dcm: a scan that came as one DICOM file, saved as received (Save as…, 2026-11-15).
// .stl, .obj: a segmentation's surfaces (step 6 piece 5d; a .seg.nrrd ends in .nrrd).
export const VOLUME_ENDINGS = ["nrrd", "nii", "nii.gz", "dcm", "stl", "obj"] as const;

/** A file name's stem made of the scan's name: letters, digits, dots, dashes and underscores; never hidden, never two
 *  dots in a row, never ending in a dot (version 1's plainFileStem, with those two added). */
export function plainFileStem(name: string): string {
  const s = (name || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9.-]+/g, "_")
    .replace(/\.{2,}/g, ".").replace(/^[^A-Za-z0-9]+/, "").slice(0, 120).replace(/[._-]+$/, "");
  return s || "Volume";
}

/** Is `file` a name this rule makes, with one of the volume endings? */
export function isPlainVolumeName(file: string): boolean {
  const ending = VOLUME_ENDINGS.find((e) => file.endsWith(`.${e}`));
  if (!ending) return false;
  const stem = file.slice(0, -(ending.length + 1));
  return stem !== "" && plainFileStem(stem) === stem;
}

/** A file named after a segmentation: its plain name; "Segmentation" when nothing of it is plain (a name in another
 *  alphabet: the 5d-1 critic, finding 6; version 1's surface files fell back to that word). */
export function segmentationFileStem(name: string): string {
  const s = plainFileStem(name);
  return s === "Volume" && !/^\s*volume/i.test(name) ? "Segmentation" : s;
}

/** THE NAME OFFERED IN THE SYSTEM'S SAVE PANEL (step 6 piece 5e; the mockup save-segmentation-panel-2026-11-24.html:
 *  "TotalSegmentator-total of CT CTPA (40% ASIR)"): the segmentation's name as it reads, only what no disk takes in a name changed
 *  (a slash, a colon, a backslash and the like become "-"), never hidden (no leading dot), at most 120 characters. The
 *  person may change it there. "Segmentation" when nothing is left. */
export function panelFileStem(name: string): string {
  const s = (name || "").replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().replace(/^[.\s-]+/, "").slice(0, 120).replace(/[.\s]+$/, "");
  return s || "Segmentation";
}
