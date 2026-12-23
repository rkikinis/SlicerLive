// VERSION 2'S PORT (2026-11-23, SCORES-PLAN.md piece 4a; the 4a critic, finding 12) of version 1's logic/export-dicom-seg.test.ts
// at the branch v1 (2f03a08): the two bit-packing tests, unchanged. Its D65 color test is gone with version 1's D65 writing
// (version 2's D50 writing is tested in dicom-io.test.ts and dicom-seg.roundtrip.test.ts). Version 1's header follows.
//
// The color conversion is the one piece of the SEG writer that is pure arithmetic, so it is the one
// piece a unit test can pin. The rest needs dcmjs and a real series, and is exercised by the
// round-trip check in the browser (write a SEG, decode it with our own reader, compare voxels).
import { assertEquals } from "jsr:@std/assert@1";
import { setFrameBits } from "./dicom-seg.ts";

// The bug this pins cost a 933 MB export and looked like anatomy: a liver whose bounding box covered
// the whole field of view, structures orbiting the torso. `bit >> 3` and `bit & 7` coerce to SIGNED
// 32-BIT, so past 2^31 bits the index wraps. On a 768 x 768 series that is frame 3,641 — beyond
// every test that existed (172 frames, then 430), and squarely inside a real ts:total run of 13,167.
Deno.test("setFrameBits stays correct past the 2^31-bit mark, where 32-bit operators wrap", () => {
  const sliceLen = 768 * 768;                 // 589,824 bits per frame, a whole number of bytes
  // 3,641 * 589,824 = 2,147,549,184 bits, the first frame past 2^31 (2,147,483,648): a third of the memory frame 12,000 took
  // (885 MB), the same wrap caught (the review of 2026-11-28, tests, finding 5, the milder of its two proposals).
  const frame = 3641;
  const base = frame * (sliceLen / 8);
  const packed = new Uint8Array(base + sliceLen / 8);
  const labels = new Uint8Array(sliceLen);
  for (const i of [0, 1, 7, 8, 9, 63, 64, sliceLen - 1]) labels[i] = 3;

  setFrameBits(packed, labels, 0, 3, frame, sliceLen);

  const isSet = (i: number) => (packed[base + (i >> 3)] >> (i & 7)) & 1;
  for (const i of [0, 1, 7, 8, 9, 63, 64, sliceLen - 1]) {
    assertEquals(isSet(i), 1, `voxel ${i} should be set`);
  }
  for (const i of [2, 6, 10, 65, sliceLen - 2]) assertEquals(isSet(i), 0, `voxel ${i} should be clear`);
  // and NOTHING was written before this frame — the wrap wrote all over the earlier frames
  assertEquals(packed.subarray(0, base).some((b) => b !== 0), false, "no bits landed outside the frame");
});

Deno.test("setFrameBits handles a frame that is not a whole number of bytes", () => {
  const sliceLen = 5;                          // straddles byte boundaries: frames are not aligned
  const packed = new Uint8Array(8);
  const labels = new Uint8Array([1, 0, 1, 0, 1]);
  setFrameBits(packed, labels, 0, 1, 3, sliceLen);   // frame 3 starts at bit 15
  const bitAt = (i: number) => (packed[i >> 3] >> (i & 7)) & 1;
  assertEquals([bitAt(15), bitAt(16), bitAt(17), bitAt(18), bitAt(19)], [1, 0, 1, 0, 1]);
  assertEquals(bitAt(14), 0, "nothing spilled into the previous frame");
});
