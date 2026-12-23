// THE LNQ LYMPH NODES' BLUE, AS ALBULA DRAWS THEM (2026-12-15, Ron: "Use the same blue that we are using for the lnq nets";
// moved here 2026-12-16 so a test that may use the server's code holds it against the reader, lnq-blue.test.ts at the top
// of albula/: the nightly critic of 2026-12-15, finding 10). Shared code of the Segmentations module, nothing else in it.
//
// Their DICOM files (written by Albula from the haversack LNQ networks' results, mediastinal and inguinal among them) store
// RecommendedDisplayCIELabValue [35355, 37102, 14443]; Albula's SEG reader reads it against D50 (the file carries Albula's
// version 2 mark) as (0.2750, 0.4870, 1.0), which is 70, 124, 255 on the screen's eight bits. Albula's color scheme has no
// color for these structures, so the file's color is the one drawn.

/** The LNQ files' stored color, DICOM CIELab (0062,000D), as their segments carry it. */
export const LNQ_LAB: readonly [number, number, number] = [35355, 37102, 14443];

/** That color as Albula draws it, 0 to 255. */
export const LNQ_BLUE: readonly [number, number, number] = [70, 124, 255];
