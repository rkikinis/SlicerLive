# The anatomy tree and the names it reads (version 2's copy)

Copied 2026-11-21 from version 1's `logic/anatomy/` at commit e79c74d (version 1's code as kept in logic/; the branch v1 holds the same, but for comments in segment-naming.ts) (Ron, 2026-11-21: "Version 2 needs to be
selfcontained. What you need from v1 you take and copy. Also, adjust to the new architecture and make improvements"):
`hierarchy.ts`, `catalogue.ts`, `terminology.ts`, `overrides.ts`, `definitions.ts`, and the tables they read,
`totalsegmentator.json`, `harmonized.json`, `freesurfer.json` (unchanged); later the same night `palette-v2.json`
(its "source" line reworded: it named version 1's tool by its workspace path, which version 2's code may not) and
`freesurfer-codes.json` (unchanged). `brain.ts` is the part of
`logic/import-jobs/brain-structures-rule.ts` the module uses. Each `.ts` file says what changed in its first lines.

Where the tables come from is said in version 1's files (`catalogue.ts`, and the builders `build-totalsegmentator.ts`,
`build-harmonized.ts`, `build-freesurfer.ts` in version 1's `logic/anatomy/`, not copied: they make the tables, they are
not used to read them).

Added 2026-11-27, evening, with AI segmentations' network browser: `regions.ts` (the body's regions of structures, offered
to other modules as the service "place structures in the body's regions"), its table `concept-regions.json` and its test,
from version 1's `logic/anatomy/` at the tip of the branch v1 (2f03a08), unchanged but for their headers. Its comment's
`concept-regions.csv` is the curated table as Ron keeps it; this `.json` is what is read.
