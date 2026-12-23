// THE I/O MODULE POSTS WHAT IT OFFERS (declaration.ts), every service at once, as declared.

import type { Poster } from "../../catalog.ts";
import type { IoOffers } from "./declaration.ts";
import { copyAsNrrd } from "./copy-as-nrrd.ts";
import { readSegNrrd } from "./seg-nrrd.ts";
import { writeDicomSeg } from "./write-dicom-seg.ts";
import { DICOM_SEG_READER, readDicomSeg } from "./read-dicom-seg.ts";
import { writeSegNrrd } from "./seg-nrrd-write.ts";
import { writeSurfaces } from "./surfaces.ts";
import { readPictures } from "./dicom-picture.ts";
import { segmentationReferences } from "./seg-refs.ts";

export function offerIo(post: Poster<IoOffers>): ReturnType<Poster<IoOffers>> {
  return post({
    "read a segmentation file onto a scan's grid": { version: 1, what: "A segmentation file (.seg.nrrd, Slicer's) read onto a scan's grid: its label maps on that grid (each value a byte, in its table's order), each structure's name, color and layer; refused in words when it does not lie on the scan's voxels (never resampled).", run: readSegNrrd },
    "write a scan's working copy as an NRRD file": { version: 1, what: "A volume of a scan's working copy (its folder, which volume) as an NRRD file, raw or packed: its name, the stream of its bytes, and their number when not packed; or why not.", run: copyAsNrrd },
    "say what a DICOM segmentation was drawn on": { version: 2, what: "The series and the images a DICOM segmentation file (its full path) names as drawn on, from its Referenced Series Sequence, else its frames' sources; and each frame's source image with its frame number, where the file gives one (an image of a multi-frame scan holds every volume's frames).", run: segmentationReferences },
    "read pictures from DICOM files": { version: 1, what: "Pictures among DICOM files (the files named, full paths): each uncompressed 8-bit picture, RGB or gray, as RGBA with its size, in instance order, and why the others were not read.", run: readPictures },
    "write a segmentation as DICOM": { version: 1, what: "A segmentation written as a DICOM SEG (version 1's writer): handed the scan's own DICOM files, one label map on its grid, the structures with their codes and network names, and what made it; the file's bytes and the row a database's record needs, or why not.", run: writeDicomSeg },
    "write a segmentation as a .seg.nrrd file": { version: 1, what: "A segmentation written as a .seg.nrrd file (Slicer's segmentation file; version 1's writer, with the keys Slicer's reader needs): one label map on its grid, the structures with their names and colors; the file's pieces, raw or packed.", run: writeSegNrrd },
    "write segmentations' surfaces as STL or OBJ": { version: 1, what: "Segmentations' surfaces written as one STL or OBJ file (version 1's surface nets, in a worker): each segmentation's label map on its grid and the structures to make, closed for 3D printing or not; the file's pieces and what is in it, or why not.", run: writeSurfaces },
    "read a DICOM segmentation onto a scan's grid": { version: 2, what: "A DICOM segmentation file read onto a scan's grid (and, when the grid straightened them, where the scan's files put its slices): its label maps (lossless: a further map where structures overlap), each structure's number, label, codes, color (against the white point the file's mark says) and, for a file version 2 wrote, its network name; the file's DICOM identity; or why not, in words, when it does not lie on the scan's voxels.", run: readDicomSeg },
    "name the reader of DICOM segmentations": { version: 1, what: "The name and number of the reader that reads DICOM segmentation files now; what was made from an earlier reader's reading (a working copy) is out of date.", run: () => DICOM_SEG_READER },
  });
}
