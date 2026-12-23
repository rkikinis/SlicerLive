// DICOM PICTURES (dicom-picture.ts; step 7 piece 3): version 1's tests of pictureFromDataset (logic/readers/dicom-picture.test.ts
// at the branch v1), moved with the reader. Version 1 also kept each picture's ImageType, which nothing read: not carried.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { pictureFromDataset } from "./dicom-picture.ts";

Deno.test("pictures: interleaved RGB, planar RGB, gray and MONOCHROME1 all come out as RGBA", () => {
  const rgb = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9]).buffer;   // 2x2
  const p = pictureFromDataset({ Rows: 2, Columns: 2, SamplesPerPixel: 3, BitsAllocated: 8, PlanarConfiguration: 0, PixelData: rgb, InstanceNumber: 2 });
  assert(typeof p !== "string", p as string);
  assertEquals([...p.rgba.slice(0, 8)], [255, 0, 0, 255, 0, 255, 0, 255]);
  assertEquals(p.instanceNumber, 2);
  const planar = new Uint8Array([1, 2, 3, 4, 10, 20, 30, 40, 100, 200, 300 % 256, 400 % 256]).buffer;
  const q = pictureFromDataset({ Rows: 2, Columns: 2, SamplesPerPixel: 3, BitsAllocated: 8, PlanarConfiguration: 1, PixelData: planar });
  assert(typeof q !== "string");
  assertEquals([...q.rgba.slice(4, 8)], [2, 20, 200, 255]);
  const gray = pictureFromDataset({ Rows: 1, Columns: 2, SamplesPerPixel: 1, BitsAllocated: 8, PhotometricInterpretation: "MONOCHROME1", PixelData: new Uint8Array([0, 55]).buffer });
  assert(typeof gray !== "string");
  assertEquals([...gray.rgba], [255, 255, 255, 255, 200, 200, 200, 255]);
});

Deno.test("pictures: what it will not read, named", () => {
  assertEquals(pictureFromDataset({ Rows: 1, Columns: 1 }), "no pixel data (not an image object)");
  assertEquals(pictureFromDataset({ Rows: 1, Columns: 1, BitsAllocated: 16, PixelData: new Uint8Array(2).buffer }), "16-bit samples (only 8-bit pictures are read)");
  assert(String(pictureFromDataset({ Rows: 4, Columns: 4, SamplesPerPixel: 3, BitsAllocated: 8, PixelData: new Uint8Array(5).buffer }, "1.2.840.10008.1.2.4.50")).startsWith("compressed"));
});
