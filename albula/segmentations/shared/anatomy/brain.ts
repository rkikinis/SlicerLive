// WHICH SEGMENTATIONS ARE A BRAIN'S STRUCTURES, by their name (version 2, step 6 piece 4). Copied from version 1's
// logic/import-jobs/brain-structures-rule.ts (albula-dev), only what the Segmentations module uses: the names version 1's
// brain job gave its results, which arrive with their tree open (Ron, 2026-10-20: "the freesurfer parcels are colorized").

/** The task version 1's brain job ran, which names its results "<task> of <series>". */
export const BRAIN_TASK = "fastsurfer:asegdkt";
/** The name the job used before (version 1's EARLIER_NAMES). */
const EARLIER_NAMES = ["fastsurfer:brain"];

/** Whether a segmentation's name says it is a brain job's result. */
export const isBrainResult = (description: string | undefined | null) =>
  !!description && [BRAIN_TASK, ...EARLIER_NAMES].some((t) => description.startsWith(`${t} of`));
