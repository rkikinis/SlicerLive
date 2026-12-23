// THE COLOR TABLES A SCAN CAN BE SHOWN THROUGH, A NUMBERED TABLE (Albula version 2, step 4, part 2b; Ron, 2026-11-17: the
// Window / Level panel's Advanced; his rule of 2026-09-25, "modular and versioned": old versions stay). Page code, the
// core's: the views draw a scan through its display's color table (core/slice-view.ts). Version 1's tables, byte for
// byte (logic/color-tables.ts; Ron, 2026-11-17, between 22:25 and 22:28: "for now just use v1 LUT's. Take a note to investigate later").
// WHAT THEY ARE, READ AGAINST SLICER'S SOURCE (critic 2026-11-17, qa/2026-11-17-step-4-part-2.md finding 2): Gray,
// Inverted gray and the PET tables are Slicer's (vtkMRMLPETProceduralColorNode.cxx:170-228, point by point); Rainbow,
// Ocean and Iron carry Slicer's names but are version 1's own ramps (Slicer's, vtkMRMLColorTableNode.cxx:920-951: Iron
// red to yellow, Rainbow red at the low end to purple, Ocean blue to cyan); Fire, Cool and Warm are not tables Slicer
// has. Their ids keep version 1's spelling, in Slicer's form, and so are not Slicer's tables. Comparing them with
// Slicer's is on the tracking list (v2/TRACKING-LIST.md). Each table is a ramp over [0, 1] made into 256 colors, which
// Steve's slice renderer uses after the window and level (steve/render/slice-renderer.ts setLayerLUTs).
//
// A display names its table by its place in the version in use (a number, as the core's appearance fields are numbers),
// 0 being gray.

export type RGB = [number, number, number];
export interface ColorTable { id: string; name: string; ramp: (t: number) => RGB; } // t in [0,1]

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
// piecewise-linear ramp through control colors evenly spaced on [0,1]
function pw(stops: RGB[]): (t: number) => RGB {
  const n = stops.length - 1;
  return (t: number) => {
    t = clamp01(t);
    const f = t * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
    const a = stops[i], b = stops[i + 1];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  };
}
// Piecewise-linear ramp through control colors at EXPLICIT 0..255 indices. Slicer's PET procedural
// tables (vtkMRMLPETProceduralColorNode) place their control points unevenly -- PET-Heat spends its
// first 35 indices entirely in black -- so they cannot be expressed with evenly spaced stops.
function pwAt(stops: [number, RGB][]): (t: number) => RGB {
  return (t: number) => {
    const x = clamp01(t) * 255;
    if (x <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      const [xa, a] = stops[i - 1], [xb, b] = stops[i];
      if (x <= xb) {
        const u = xb === xa ? 0 : (x - xa) / (xb - xa);
        return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
      }
    }
    return stops[stops.length - 1][1];
  };
}

// Version 1's Rainbow: low blue to high red (hue 0.667 down to 0). Not Slicer's, which runs red at the low end to purple
// (vtkMRMLColorTableNode.cxx:932-940).
function rainbow(t: number): RGB { return hsv2rgb((1 - clamp01(t)) * 0.6667, 1, 1); }
function hsv2rgb(h: number, s: number, v: number): RGB {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), u = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0: return [v, u, p]; case 1: return [q, v, p]; case 2: return [p, v, u];
    case 3: return [p, q, v]; case 4: return [u, p, v]; default: return [v, p, q];
  }
}

export const COLOR_TABLES: ColorTable[] = [
  { id: "vtkMRMLColorTableNodeGrey", name: "Gray", ramp: (t) => [clamp01(t), clamp01(t), clamp01(t)] },
  { id: "vtkMRMLColorTableNodeInvertedGrey", name: "Inverted gray", ramp: (t) => [1 - clamp01(t), 1 - clamp01(t), 1 - clamp01(t)] },
  { id: "vtkMRMLColorTableNodeRainbow", name: "Rainbow", ramp: rainbow },
  { id: "vtkMRMLColorTableNodeOcean", name: "Ocean", ramp: pw([[0, 0, 0], [0, 0.25, 0.5], [0, 0.6, 0.85], [0.6, 0.95, 1], [1, 1, 1]]) },
  { id: "vtkMRMLColorTableNodeIron", name: "Iron", ramp: pw([[0, 0, 0], [0.5, 0, 0], [0.9, 0.45, 0], [1, 0.85, 0.2], [1, 1, 1]]) },
  { id: "vtkMRMLColorTableNodeFire", name: "Fire", ramp: pw([[0, 0, 0], [0.7, 0, 0], [1, 0.6, 0], [1, 1, 0], [1, 1, 1]]) },
  { id: "vtkMRMLColorTableNodeCool", name: "Cool", ramp: pw([[0, 1, 1], [0, 0.5, 1], [0.3, 0, 1]]) },
  { id: "vtkMRMLColorTableNodeWarm", name: "Warm", ramp: pw([[0.3, 0, 0], [1, 0.3, 0], [1, 1, 0.3]]) },

  // --- Nuclear medicine -----------------------------------------------------------------------
  // Control points transcribed verbatim from Slicer's
  // Libs/MRML/Core/vtkMRMLPETProceduralColorNode.cxx (vtkColorTransferFunction in RGB space,
  // linear between points, indices 0..255).
  //
  // PET-MIP is the convention EANM v2.0 asks for in response assessment: "a fixed colour scale;
  // for example, from SUV=0 to SUV=10 using an INVERSE LINEAR scale" -- hot reads black on white.
  {
    id: "vtkMRMLPETProceduralColorNodePET-Heat",
    name: "PET-Heat",
    ramp: pwAt([[0, [0, 0, 0]], [35, [0.36, 0, 0]], [38, [0.5, 0, 0]], [50, [0.7, 0.1, 0]], [70, [0.7, 0.5, 0]], [87, [1, 1, 0]], [255, [1, 1, 1]]]),
  },
  {
    id: "vtkMRMLPETProceduralColorNodePET-Rainbow",
    name: "PET-Rainbow",
    ramp: pwAt([[0, [0, 0, 0]], [35, [0, 0, 0.3]], [38, [0.2, 0, 0.3]], [50, [0.5, 0, 0]], [70, [0.7, 0.5, 0]], [87, [1, 1, 0]], [255, [1, 1, 1]]]),
  },
  {
    // Based on Rainbow.lut from the FIJI PET-CT plugin's extraLUT set.
    id: "vtkMRMLPETProceduralColorNodePET-Rainbow2",
    name: "PET-Rainbow2",
    ramp: pwAt([
      [0, [0, 0, 0]], [32, [0.250980392, 0, 0.501960784]], [64, [0, 0, 1]], [96, [0, 1, 0]],
      [160, [1, 1, 0]], [192, [1, 0.752941176, 0]], [255, [1, 0.011764706, 0]],
    ]),
  },
  {
    id: "vtkMRMLPETProceduralColorNodePET-DICOM",
    name: "PET-DICOM",   // DICOM PET Color Palette (PS3.6 B.1.2)
    ramp: pwAt([[0, [0, 0, 0]], [63, [0, 0.501960784, 0.490196078]], [128, [0.501960784, 0, 1]], [192, [1, 0.501960784, 0]], [255, [1, 1, 1]]]),
  },
  {
    id: "vtkMRMLPETProceduralColorNodePET-HotMetalBlue",
    name: "PET-HotMetalBlue",   // DICOM Hot Metal Blue Color Palette (PS3.6 B.1.3)
    ramp: pwAt([
      [0, [0, 0, 0]], [85, [0, 0, 0.654901961]], [102, [0.196078431, 0, 0.784313725]],
      [119, [0.352941176, 0, 0.588235294]], [136, [0.549019608, 0.125490196, 0.196078431]],
      [153, [0.745098039, 0.250980392, 0]], [170, [1, 0.376470588, 0]], [255, [1, 1, 1]],
    ]),
  },
  {
    // "Useful for displaying inverse grey PET data" -- the standalone-PET reading default.
    id: "vtkMRMLPETProceduralColorNodePET-MIP",
    name: "PET-MIP",
    ramp: pwAt([[0, [1, 1, 1]], [255, [0, 0, 0]]]),
  },
];

export function colorTableById(id: string): ColorTable {
  return COLOR_TABLES.find((c) => c.id === id) ?? COLOR_TABLES[0];
}

/** 256-entry RGBA ramp (0..1) for a table -- the shape livescene stores as a `colorTable` node's `entries`. */
export function tableEntries(table: ColorTable | string): number[][] {
  const t = typeof table === "string" ? colorTableById(table) : table;
  const out: number[][] = new Array(256);
  for (let i = 0; i < 256; i++) { const c = t.ramp(i / 255); out[i] = [c[0], c[1], c[2], 1]; }
  return out;
}
export function lut(table: ColorTable | string): Uint8Array {
  const e = tableEntries(table), out = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) { out[i * 4] = Math.round(e[i][0] * 255); out[i * 4 + 1] = Math.round(e[i][1] * 255); out[i * 4 + 2] = Math.round(e[i][2] * 255); out[i * 4 + 3] = 255; }
  return out;
}

/** Every version of the list of tables, by its number: the tables in their order. */
export const COLOR_TABLE_VERSIONS: Readonly<Record<number, readonly ColorTable[]>> = Object.freeze({ 1: Object.freeze([...COLOR_TABLES]) });

/** The version in use. */
export const COLOR_TABLES_VERSION = 1;

/** The tables of the version in use, gray first. */
export const colorTables = (): readonly ColorTable[] => COLOR_TABLE_VERSIONS[COLOR_TABLES_VERSION];
