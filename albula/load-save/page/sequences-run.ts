// WHETHER THE SEQUENCES MODULE RUNS (Albula version 2, step 7 piece 6, 2026-11-27; Ron: "go ahead with the next steps", the
// beating heart scene for demos). Page code. Set once by page/main.ts. When it runs, a scene's segmentations that belong to
// a sequence (version 1's members, each on its frame) are opened and saved like the others, and the Sequences module joins
// them into one segmentation in time by their name; when it does not, they stay as they were, as before (each said).

let running = false;
/** Told by page/main.ts at the start. */
export function setSequencesRunning(on: boolean): void { running = on; }
/** Whether the Sequences module runs. */
export function sequencesRunning(): boolean { return running; }
