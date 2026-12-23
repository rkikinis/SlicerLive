// A SEGMENTATION AS A .seg.nrrd FILE (the I/O module, step 6 piece 5d; version 1's logic/export.ts exportSegmentation and
// logic/writers/nrrd.ts writeNrrd, at the branch v1): one label map, written in RAS (no flip: space directions are the
// grid's columns, space origin its translation), raw or gzip, with Slicer's segment keys. Three changes from version 1,
// each from Slicer's own reader (Libs/MRML/Core/vtkMRMLSegmentationStorageNode.cxx, Slicer's source on this computer):
//  - segments numbered in order, Segment0, Segment1, …: Slicer counts them until a number is missing (:648), so version
//    1's "label value minus one" lost every segment after a gap;
//  - each segment's _Layer:=0: without it Slicer takes segment n for layer n (:652-658), and a 3D file has one layer
//    (:703), so only the first segment was read;
//  - each segment's _Extent (its voxels' box) and the reference extent offset: without them Slicer warns and uses the
//    whole image (:855-866, :606-611).
// IDs are made unique ("Segment_<number>"); the name keeps the structure's name.

export interface SegFileStructure { labelValue: number; name: string; color: [number, number, number] }

const v3 = (v: number[]) => `(${v.map((x) => (Number.isInteger(x) ? x.toFixed(4) : x.toString())).join(",")})`;
/** A header value on one line, without the characters that would end it. */
const line = (s: string) => s.replace(/[\r\n]/g, " ");

/** Each structure's box of voxels (x0 x1 y0 y1 z0 z1), or none when it has no voxel. */
export function extents(labels: Uint8Array, dims: readonly number[]): Map<number, number[]> {
  const [nx, ny, nz] = dims;
  const box = new Map<number, number[]>();
  let o = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, o++) {
    const v = labels[o];
    if (!v) continue;
    const b = box.get(v);
    if (!b) box.set(v, [i, i, j, j, k, k]);
    else {
      if (i < b[0]) b[0] = i; if (i > b[1]) b[1] = i;
      if (j < b[2]) b[2] = j; if (j > b[3]) b[3] = j;
      if (k < b[4]) b[4] = k; if (k > b[5]) b[5] = k;
    }
  }
  return box;
}

/** The file's bytes: header and voxels (gzip when `packed`). */
export async function writeSegNrrd(s: { labels: Uint8Array; dims: [number, number, number]; ijkToRAS: number[]; structures: SegFileStructure[] }, packed: boolean): Promise<Uint8Array[]> {
  const [nx, ny, nz] = s.dims;
  const col = (c: number) => [s.ijkToRAS[c], s.ijkToRAS[4 + c], s.ijkToRAS[8 + c]];
  const lines = [
    "NRRD0004",
    "# Complete NRRD file format specification at:",
    "# http://teem.sourceforge.net/nrrd/format.html",
    "type: unsigned char",
    "dimension: 3",
    "space: right-anterior-superior",
    `sizes: ${nx} ${ny} ${nz}`,
    `space directions: ${[col(0), col(1), col(2)].map(v3).join(" ")}`,
    "kinds: domain domain domain",
    "endian: little",
    `encoding: ${packed ? "gzip" : "raw"}`,
    `space origin: ${v3([s.ijkToRAS[3], s.ijkToRAS[7], s.ijkToRAS[11]])}`,
    "Segmentation_MasterRepresentation:=Binary labelmap",
    "Segmentation_ContainedRepresentationNames:=Binary labelmap|",
    "Segmentation_ReferenceImageExtentOffset:=0 0 0",
  ];
  const box = extents(s.labels, s.dims);
  s.structures.forEach((x, n) => {
    const p = `Segment${n}`;
    const b = box.get(x.labelValue) ?? [0, -1, 0, -1, 0, -1];
    lines.push(`${p}_ID:=Segment_${x.labelValue}`, `${p}_Name:=${line(x.name)}`, `${p}_LabelValue:=${x.labelValue}`, `${p}_Layer:=0`,
      `${p}_Color:=${x.color.slice(0, 3).map((c) => c.toFixed(6)).join(" ")}`, `${p}_Extent:=${b.join(" ")}`);
  });
  const header = new TextEncoder().encode(lines.join("\n") + "\n\n");
  let body: Uint8Array = s.labels;
  if (packed) body = new Uint8Array(await new Response(new Response(s.labels as BlobPart).body!.pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  return [header, body];
}
