// THE CIELab OF AN sRGB COLOR, AS DICOM CODES IT (version 2's copy, 2026-11-21, of the function rgbToDicomLab in version 1's
// logic/export-dicom-seg.ts at commit ee961e4 (version 1's code as kept in logic/), unchanged): what segment-colours.ts measures color distances with. Copied
// alone, so the colors need not load the DICOM SEG writer. Which white point a DICOM SEG written by version 2 uses is the
// database module's (D50, Ron, 2026-11-21); this one is version 1's distance, kept so the colors compare as before.

export function rgbToDicomLab(rgb: [number, number, number]): [number, number, number] {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = rgb.map((c) => lin(Math.max(0, Math.min(1, c))));
  // sRGB -> XYZ (D65), then XYZ -> Lab against the D65 white point. FULL PRECISION constants, and
  // the white point taken from the matrix itself: with the usual 4-digit ones the rows do not sum to
  // the white point, so neutral gray comes out with a degree or two of chroma -- a "gray" segment
  // that is faintly green. Cheap to get exactly right, so it is.
  const x = (0.4123907992659595 * r + 0.35758433938387796 * g + 0.1804807884018343 * b) / 0.9504559270516716;
  const y = (0.21263900587151036 * r + 0.7151686787677559 * g + 0.07219231536073371 * b) / 1.0;
  const z = (0.019330818715591851 * r + 0.11919477979462599 * g + 0.9505321522496606 * b) / 1.0890577507598784;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = [f(x), f(y), f(z)];
  const L = 116 * fy - 16, A = 500 * (fx - fy), B = 200 * (fy - fz);
  // DICOM stores L in 0..0xFFFF over 0..100, and a/b in 0..0xFFFF over -128..127.
  const enc = (v: number, lo: number, hi: number) =>
    Math.round(Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 0xFFFF);
  return [enc(L, 0, 100), enc(A, -128, 127), enc(B, -128, 127)];
}
