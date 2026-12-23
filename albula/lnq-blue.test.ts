// THE LNQ BLUE OF THE SWATCHES IS THE ONE THE READER DRAWS (the nightly critic of 2026-12-15, finding 10): the
// Segmentations module's constant (segmentations/shared/lnq-blue.ts, the color box's first swatch) against the I/O module's
// own Lab-to-RGB conversion of the LNQ files' stored color, as the SEG reader turns it (against D50). At the top of albula/,
// where a test may use a server's code: if the reader's conversion changes, this fails, and the swatch and the drawn LNQ
// color cannot part unseen.

import { assertEquals } from "./core/testing.testing.ts";
import { dicomIO } from "./io/server/dicom-io.ts";
import { LNQ_BLUE, LNQ_LAB } from "./segmentations/shared/lnq-blue.ts";

Deno.test("the LNQ blue: the reader's color of the LNQ files' Lab [35355, 37102, 14443], on the screen's eight bits, is the swatch's", () => {
  const rgb = dicomIO().dicomLabToRgbD50([...LNQ_LAB]);
  assertEquals(rgb.map((v) => Math.round(v * 255)), [...LNQ_BLUE]);
});
