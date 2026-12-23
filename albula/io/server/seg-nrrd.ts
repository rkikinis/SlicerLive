// A SEGMENTATION FILE (.seg.nrrd) READ ONTO A SCAN'S GRID (the I/O module, 2026-11-22; Ron, 15:17, "Yes D"; SCORES-PLAN.md,
// piece 3: haversack's result). Version 1 read it in the page (render/nrrd.ts parseNrrdSeg, logic/ai-result.ts at the branch
// v1); here on the server, for the AI segmentations module, as the Databases module reads a DICOM segmentation onto a scan.
//
// WHAT IS READ: the NRRD header (type, dimension 3, or 4 with a first axis of layers; sizes; space, space directions, space
// origin; encoding raw or gzip; endian) and Slicer's segment table (SegmentN_Name, _LabelValue, _Layer, _Color), then the
// voxels. ON THE SCAN'S GRID, OR REFUSED (critic 2026-11-22, qa/2026-11-22-ai-panel-plan.md, finding 3: nothing stopped a
// mirrored segmentation): the file's space turned into RAS (LPS: x and y turned), its axes must be the scan's (the same
// direction and spacing, within a thousandth), its first voxel on a voxel of the scan, and the whole inside the scan; a
// file that lies otherwise is refused in words, never resampled (leave the data: resampling labels changes them). A file
// smaller than the scan (cropped) is placed at its offset; the rest is 0.
//
// THE NUMBERS: each label value of the file becomes a byte (1 to 255), in the order of the segment table (version 1's
// packLabelsToByte: a value is an identity, not an index; FastSurfer's go to 2035); more than 255 is refused in words.

import type { SegFileRead, SegFileStructure } from "./declaration.ts";

const TYPES: Record<string, { bytes: number; get: (v: DataView, o: number, le: boolean) => number }> = {
  "uchar": { bytes: 1, get: (v, o) => v.getUint8(o) }, "unsigned char": { bytes: 1, get: (v, o) => v.getUint8(o) }, "uint8": { bytes: 1, get: (v, o) => v.getUint8(o) },
  "signed char": { bytes: 1, get: (v, o) => v.getInt8(o) }, "int8": { bytes: 1, get: (v, o) => v.getInt8(o) },
  "short": { bytes: 2, get: (v, o, le) => v.getInt16(o, le) }, "int16": { bytes: 2, get: (v, o, le) => v.getInt16(o, le) },
  "ushort": { bytes: 2, get: (v, o, le) => v.getUint16(o, le) }, "unsigned short": { bytes: 2, get: (v, o, le) => v.getUint16(o, le) }, "uint16": { bytes: 2, get: (v, o, le) => v.getUint16(o, le) },
  "int": { bytes: 4, get: (v, o, le) => v.getInt32(o, le) }, "int32": { bytes: 4, get: (v, o, le) => v.getInt32(o, le) },
  "uint": { bytes: 4, get: (v, o, le) => v.getUint32(o, le) }, "unsigned int": { bytes: 4, get: (v, o, le) => v.getUint32(o, le) }, "uint32": { bytes: 4, get: (v, o, le) => v.getUint32(o, le) },
};

const vec = (s: string) => /\(([^)]*)\)/.exec(s)?.[1].split(",").map(Number);

type Grid = { dims: [number, number, number]; ijkToRAS: number[] };

/** Reads the .seg.nrrd `file` onto the scan grid `grid` (its size, and where each voxel's centre is, 4 x 4 row by row, RAS),
 *  ON A HELPER THREAD (seg-nrrd-worker.ts; critic 2026-11-22, qa/2026-11-22-io-module-second-step.md, finding 5: on the
 *  server's own thread a full-size CT's result kept it from answering for 4 s), as the Databases module reads a DICOM
 *  segmentation. */
export function readSegNrrd(file: string, grid: Grid): Promise<SegFileRead> {
  return new Promise((done) => {
    const w = new Worker(new URL("./seg-nrrd-worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<SegFileRead>) => { w.terminate(); done(e.data); };
    w.onerror = (e) => { e.preventDefault(); w.terminate(); console.error(`seg.nrrd ${file}: ${e.message}`); done({ ok: false, why: "The segmentation's file could not be read." }); };
    w.postMessage({ file, grid });
  });
}

/** The reading itself, on the thread it is called on (the helper's). */
export async function readSegNrrdHere(file: string, grid: Grid): Promise<SegFileRead> {
  const t0 = performance.now();
  let bytes: Uint8Array;
  try { bytes = await Deno.readFile(file); } catch { return { ok: false, why: "The segmentation's file is not there." }; }
  // The header: up to the first empty line.
  // Line ends of either kind (critic 2026-11-22, second step, finding 8: a header written with CR LF was misread).
  if (!new TextDecoder().decode(bytes.subarray(0, 4)).startsWith("NRRD")) return { ok: false, why: "The file is not an NRRD file." };
  let end = -1, gap = 2;
  for (let i = 0; i + 1 < bytes.length && i < 1 << 22; i++) {
    if (bytes[i] === 10 && bytes[i + 1] === 10) { end = i; break; }
    if (bytes[i] === 10 && bytes[i + 1] === 13 && bytes[i + 2] === 10) { end = i; gap = 3; break; }
  }
  if (end < 0) return { ok: false, why: "Its header has no end within 4 MB: the file is damaged, or not one Albula reads." };
  const fields = new Map<string, string>(), keys = new Map<string, string>();
  for (const line of new TextDecoder().decode(bytes.subarray(0, end)).replace(/\r/g, "").split("\n").slice(1)) {
    if (line.startsWith("#") || !line.trim()) continue;
    const kv = /^([^:]+):=(.*)$/.exec(line);
    if (kv) { keys.set(kv[1], kv[2]); continue; }
    const f = /^([^:]+):\s*(.*)$/.exec(line);
    if (f) fields.set(f[1].trim().toLowerCase(), f[2].trim());
  }
  if (fields.has("data file") || fields.has("datafile")) return { ok: false, why: "The file keeps its voxels in another file, which Albula does not read." };
  const type = TYPES[fields.get("type") ?? ""];
  if (!type) return { ok: false, why: `Its voxels are of a type Albula does not read as labels (${fields.get("type") ?? "none"}).` };
  const dim = Number(fields.get("dimension"));
  const sizes = (fields.get("sizes") ?? "").split(/\s+/).map(Number);
  if ((dim !== 3 && dim !== 4) || sizes.length !== dim || sizes.some((s) => !Number.isInteger(s) || s < 1)) return { ok: false, why: "Its size could not be read." };
  // LAYERS FIRST, as Slicer writes them (its space directions "none" first, its first kind "list"); a file with its layer
  // axis elsewhere is refused (finding 2: it was read as layers first).
  const dirTokens = (fields.get("space directions") ?? "").match(/none|\([^)]*\)/g) ?? [];
  if (dim === 4 && dirTokens[0] !== "none") return { ok: false, why: "Its layers are kept along an axis other than the first, which Albula does not read." };
  const nLayers = dim === 4 ? sizes[0] : 1;
  const [fx, fy, fz] = dim === 4 ? sizes.slice(1) : sizes;
  const space = (fields.get("space") ?? "").toLowerCase();
  const flip = space === "left-posterior-superior" || space === "lps" ? [-1, -1, 1] : space === "right-anterior-superior" || space === "ras" ? [1, 1, 1] : undefined;
  if (!flip) return { ok: false, why: `Its place in the patient is given in a space Albula does not read (${space || "none"}).` };
  const dirs = dirTokens.filter((p) => p !== "none").map((p) => vec(p));
  const origin = vec(fields.get("space origin") ?? "");
  if (dirs.length !== 3 || dirs.some((d) => !d || d.length !== 3 || d.some((x) => !Number.isFinite(x))) || !origin || origin.length !== 3) return { ok: false, why: "Its place in the patient could not be read." };
  const fc = dirs.map((d) => d!.map((x, r) => x * flip[r]));   // the file's axes in RAS, i, j, k
  const fo = origin.map((x, r) => x * flip[r]);
  // ON THE SCAN'S GRID: the same axes, the first voxel on one of the scan's, the whole inside.
  const m = grid.ijkToRAS, sc = [0, 1, 2].map((c) => [m[c], m[4 + c], m[8 + c]]), so = [m[3], m[7], m[11]];
  const len = (v: number[]) => Math.hypot(v[0], v[1], v[2]);
  const fsize = [fx, fy, fz];
  for (let c = 0; c < 3; c++) {
    // Close enough that the file's far edge is still within a twentieth of a voxel of the scan's (finding 6: a thousandth of
    // a voxel per voxel let a 768-voxel file drift 0.69 voxel).
    const tol = Math.min(1e-3, 0.05 / Math.max(1, fsize[c])) * len(sc[c]);
    if (sc[c].some((x, r) => Math.abs(x - fc[c][r]) > tol)) {
      return { ok: false, why: "It does not lie on the scan's voxels (its axes are turned, mirrored or of another size): Albula does not move a segmentation's voxels, so it was not opened." };
    }
  }
  // The scan's index of the file's first voxel: solve sc * idx = fo - so.
  const a = sc[0], b = sc[1], c3 = sc[2], d = fo.map((x, r) => x - so[r]);
  const det = a[0] * (b[1] * c3[2] - c3[1] * b[2]) - b[0] * (a[1] * c3[2] - c3[1] * a[2]) + c3[0] * (a[1] * b[2] - b[1] * a[2]);
  if (!det) return { ok: false, why: "The scan's place could not be read." };
  const solve = (col: number) => {
    const M = [a, b, c3].map((v, i) => (i === col ? d : v));
    return (M[0][0] * (M[1][1] * M[2][2] - M[2][1] * M[1][2]) - M[1][0] * (M[0][1] * M[2][2] - M[2][1] * M[0][2]) + M[2][0] * (M[0][1] * M[1][2] - M[1][1] * M[0][2])) / det;
  };
  const off = [solve(0), solve(1), solve(2)];
  if (off.some((x) => Math.abs(x - Math.round(x)) > 1e-2)) return { ok: false, why: "It lies between the scan's voxels: Albula does not move a segmentation's voxels, so it was not opened." };
  const [ox, oy, oz] = off.map(Math.round);
  const [nx, ny, nz] = grid.dims;
  if (ox < 0 || oy < 0 || oz < 0 || ox + fx > nx || oy + fy > ny || oz + fz > nz) return { ok: false, why: "It reaches outside the scan it was made on." };
  // The voxels: raw or gzip, little or big endian.
  const enc = (fields.get("encoding") ?? "raw").toLowerCase();
  let data = bytes.subarray(end + gap);
  if (enc === "gzip" || enc === "gz") {
    try { data = new Uint8Array(await new Response(new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); } catch { return { ok: false, why: "Its voxels could not be unpacked: the file is damaged." }; }
  } else if (enc !== "raw") return { ok: false, why: `Its voxels are kept in a way Albula does not read (${enc}).` };
  const n = fx * fy * fz;
  if (data.length < n * nLayers * type.bytes) return { ok: false, why: "The file is shorter than its size says: it is damaged." };
  const le = (fields.get("endian") ?? "little").toLowerCase() !== "big";
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  // The segment table, and each file value's byte, in its order; values the table does not name after it.
  const table: { name: string; fileValue: number; layer: number; color?: [number, number, number] }[] = [];
  for (let i = 0; keys.has(`Segment${i}_LabelValue`) || keys.has(`Segment${i}_Name`); i++) {
    const col = (keys.get(`Segment${i}_Color`) ?? "").split(/\s+/).map(Number);
    // Slicer's defaults where a key is missing (vtkMRMLSegmentationStorageNode.cxx:650-660, vtkSegment.cxx:68; finding 3):
    // its own layer when the file has layers, and the value 1.
    table.push({ name: keys.get(`Segment${i}_Name`) ?? `Segment ${i + 1}`, fileValue: Number(keys.get(`Segment${i}_LabelValue`) ?? 1), layer: Number(keys.get(`Segment${i}_Layer`) ?? (nLayers > 1 ? i : 0)), ...(col.length === 3 && col.every((x) => x >= 0 && x <= 1) ? { color: col as [number, number, number] } : {}) });
  }
  const notes: string[] = [];
  // FIRST PASS: the values each layer holds (a negative one refused).
  const present: Set<number>[] = Array.from({ length: nLayers }, () => new Set<number>());
  for (let at = 0; at < n * nLayers; at++) {
    const v = type.get(view, at * type.bytes, le);
    if (v === 0) continue;
    if (v < 0) return { ok: false, why: `Its labels hold negative values (${v}): those are not labels, so it was not opened.` };
    present[at % nLayers].add(v);
  }
  // Each value's byte: the table's order first, then the values it does not name, smallest first.
  const byteOf = new Map<string, number>();   // `${layer}:${fileValue}` -> byte
  let next = 1;
  const give = (l: number, v: number) => { if (!byteOf.has(`${l}:${v}`)) byteOf.set(`${l}:${v}`, next++); };
  for (const t of table) if (present[t.layer]?.has(t.fileValue)) give(t.layer, t.fileValue);
  for (let l = 0; l < nLayers; l++) for (const v of [...present[l]].sort((x, y) => x - y)) give(l, v);
  if (next - 1 > 255) return { ok: false, why: `It has ${next - 1} structures, more than the 255 one segmentation holds in Albula.` };
  // SECOND PASS: onto the scan's grid, at the file's offset (dimension 4: the layer axis first, fastest).
  const layers: Uint8Array[] = [];
  for (let l = 0; l < nLayers; l++) {
    const out = new Uint8Array(nx * ny * nz);
    for (let z = 0; z < fz; z++) for (let y = 0; y < fy; y++) {
      const row = ((oz + z) * ny + (oy + y)) * nx + ox;
      for (let x = 0; x < fx; x++) {
        const v = type.get(view, (((z * fy + y) * fx + x) * nLayers + l) * type.bytes, le);
        if (v !== 0) out[row + x] = byteOf.get(`${l}:${v}`)!;
      }
    }
    layers.push(out);
  }
  const structures: SegFileStructure[] = [];
  for (const [k, b] of byteOf) {
    const [l, v] = k.split(":").map(Number);
    const t = table.find((x) => x.layer === l && x.fileValue === v);
    if (!t) notes.push(`A label (${v}) that its table does not name is kept as "Label ${v}".`);
    structures.push({ value: b, fileValue: v, name: t?.name ?? `Label ${v}`, layer: l, ...(t?.color ? { color: t.color } : {}) });
  }
  structures.sort((p, q) => p.value - q.value);
  if (!structures.length) notes.push("It holds no labeled voxel.");
  const empty = table.filter((t) => !byteOf.has(`${t.layer}:${t.fileValue}`));
  if (empty.length) notes.push(`${empty.length === 1 ? "One structure" : `${empty.length} structures`} of its table ${empty.length === 1 ? "has" : "have"} no voxel (${empty.map((t) => t.name).join(", ")}).`);
  return { ok: true, layers, structures, notes, ms: Math.round(performance.now() - t0) };
}
