// TEXT IN A DICOM SEQUENCE, read as the file declares it. VERSION 2'S COPY (2026-11-23, SCORES-PLAN.md piece 4b) of
// `utf8InsideSequence` and its table from this checkout's logic/readers/dicom-series.ts (version 1's, unchanged since the
// branch v1 for these lines), for the DICOM segmentation reader (dicom-seg-read.ts). Unchanged.
//
// WHY IT EXISTS, from version 1's note: dcmjs 0.41.0 read text inside a sequence as Latin-1, so UTF-8 names came back garbled (dcmjs-org/dcmjs#508, filed
// from version 1 on 2026-09-05, and #503; the fix, dcmjs PR #520, was not merged on 2026-09-26). The vendored dcmjs is
// 0.49.2 now (albula/vendor/dcmjs/): whether it still needs this is to be checked before it is removed (TRACKING-LIST.md).

export function utf8InsideSequence(s: string, specificCharacterSet?: unknown): string {
  // Only when the file declares UTF-8: a genuine Latin-1 name from an ISO_IR 100 file that happens
  // to parse as UTF-8 ("Ã©") must stay what it is (second critic, 2026-09-17, finding 19).
  if (specificCharacterSet !== undefined && !/ISO_IR 192|ISO 2022 IR 192/.test(String(specificCharacterSet))) return s;
  if (!/[^\u0000-\u007f]/.test(s)) return s;
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    // dcmjs decodes as Windows-1252, not Latin-1: bytes 0x80-0x9F come back as the characters of
    // that code page (0x9C as "œ"), so those are mapped back before the UTF-8 read.
    const b = c <= 0xff ? c : CP1252_BACK.get(c);
    if (b === undefined) return s;        // beyond both: not the case this handles
    bytes[i] = b;
  }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return s; }
}
const CP1252_BACK = new Map<number, number>(
  [0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
   0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178]
    .map((cp, i) => [cp, 0x80 + i] as [number, number]),
);
