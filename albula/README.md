# Albula

A viewer for medical images that runs on the reader's own computer: scans, segmentations and scenes, in slices and in 3D, for the
clinician and the clinical researcher. By Ron Kikinis, built on [SlicerLive](https://github.com/pieper/SlicerLive) (Steve Pieper), 3D Slicer
and [haversack](https://github.com/mhalle/haversack) (Michael Halle). Written with AI assistance (Claude), under human direction.

**Research software. Not reviewed or approved by any regulatory body, and not for clinical use** (see `NOTICE` at the top).

## What is here

The program's own code, as a snapshot of the line it is developed on:

- `core/`: what every part shares: the open scans, segmentations and views, the drawing of slices and 3D, the page's frame, the local server.
- The modules, each with its page part and its server part: `database/`, `load-save/`, `scenes/`, `volumes/` (window and level), `volume-rendering/`,
  `segmentations/`, `ai-segmentations/`, `sequences/`. `io/` reads and writes DICOM. Four of them have their manual page beside them (`manual.md`).
- `steve/`: files of SlicerLive copied unchanged. `vendor/`: other people's programs, each with its license beside it.

The folders outside `albula/` are SlicerLive's, and an earlier state of Albula on them.

## Not here yet

**Albula cannot be built from this branch alone.** The build, which also installs haversack and runs the tests, is kept elsewhere for now. The
tests that read scans need databases that are not included. No scans are in this repository.

License: Apache 2.0 (`LICENSE`); third-party files carry their own.
