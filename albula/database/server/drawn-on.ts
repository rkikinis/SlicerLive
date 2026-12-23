// WHICH VOLUME OF A SCAN A SEGMENTATION WAS DRAWN ON, from the images its file names: ONE RULE, IN ONE PLACE (the critic of
// 2026-12-13, morning fixes, findings 2 and 8). The working copies' job (label-copies.ts) and the database window's question
// (addresses.ts "drawn-on") each wrote it out; a fix to one had to be made in both, which the rule "one access point" asks
// never to need.
//
// THE RULE: the volume holding the most of the images the file names (step 7 piece 4: the phase of a series in time). On a
// multi-frame (enhanced) scan every volume lists the same one image for each of its slices, so images alone name every
// volume alike: there the frames decide, each image with its frame number, where the file gives them (Referenced Frame
// Number; the I/O module's "say what a DICOM segmentation was drawn on", version 2). A TIE IS NEVER SETTLED BY ORDER (before,
// the first volume won without a word: on SlicerAlbulaMain's 102-volume MR a file naming volume 37's image was given
// volume 0): it is said, with the volumes, and who asked decides what to do (the job makes no copy; the database window
// says so).
//
// Runs anywhere (no Deno, no DOM): the Databases module's server half uses it.

/** A volume of a scan as its working copy describes it: its images slice for slice, and for a multi-frame file, each
 *  slice's frame number in that image. */
export interface VolumeImages { uids?: readonly string[]; frameNumbers?: readonly number[] }
/** What a segmentation's file names as drawn on: its images, and each source frame with its number where it gives one. */
export interface NamedImages { instances: readonly string[]; frames?: readonly { uid: string; frame: number }[] }
/** The volume named; or the volumes that hold what the file names alike; nothing when it names none of them. */
export type VolumeNamed = { volume: number } | { tied: number[] } | undefined;

const key = (uid: string, frame: number) => `${uid}\u0000${frame}`;

/** THE VOLUME OF `volumes` THE FILE NAMES (`named`), by the rule above. */
export function volumeNamed(volumes: readonly VolumeImages[], named: NamedImages): VolumeNamed {
  const images = new Set(named.instances);
  const frames = new Set((named.frames ?? []).map((f) => key(f.uid, f.frame)));
  const counts = volumes.map((v) => {
    const uids = v.uids ?? [];
    // By frame where both say frames: an image of a multi-frame file is every volume's.
    if (frames.size && v.frameNumbers && v.frameNumbers.length === uids.length) return uids.filter((u, k) => frames.has(key(u, v.frameNumbers![k]))).length;
    return uids.filter((u) => images.has(u)).length;
  });
  const most = Math.max(0, ...counts);
  if (most === 0) return undefined;
  const at = counts.flatMap((n, v) => (n === most ? [v] : []));
  return at.length === 1 ? { volume: at[0] } : { tied: at };
}

/** A tie in words, for the person: the volumes counted from 1, as the screen names them ("volume 2 of 5"). */
export function tiedWords(tied: readonly number[], of: number): string {
  return `its file names images that ${volumesInWords(tied, of)} hold alike, and not which of them it was drawn on`;
}

/** VOLUMES OF A SCAN IN FEW WORDS (the critic of the afternoon fixes, 2026-12-13, finding 5: a tie on a multi-frame scan
 *  listed every volume, "volumes 1, 2, 3, … and 141 of 141", 710 characters). Counted from 1; three or more one after
 *  another as "4 to 9"; more than four such parts, the count and the first three ("57 of the 141 volumes: 2, 4, 6 and
 *  others"). Load / Save's page says the same in the same words (load-save/page/segmentation-scan.ts, its own copy: a page
 *  half reaches no server file; drawn-on-frames.test.ts holds the two the same). */
export function volumesInWords(volumes: readonly number[], of: number): string {
  const n = [...new Set(volumes)].sort((a, b) => a - b).map((v) => v + 1);
  const parts: string[] = [];
  for (let i = 0; i < n.length;) {
    let j = i;
    while (j + 1 < n.length && n[j + 1] === n[j] + 1) j++;
    if (j - i >= 2) parts.push(`${n[i]} to ${n[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(n[k]));
    i = j + 1;
  }
  if (parts.length > 4) return `${n.length} of the ${of} volumes (${parts.slice(0, 3).join(", ")} and others)`;
  return `${n.length === 1 && parts.length === 1 && !parts[0].includes(" to ") ? "volume" : "volumes"} ${parts.length <= 2 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`} of ${of}`;
}
