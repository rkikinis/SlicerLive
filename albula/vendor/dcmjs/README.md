# dcmjs, vendored

dcmjs (https://github.com/dcmjs-org/dcmjs, MIT, `License.txt`; the bundle also carries pako, MIT and Zlib), the DICOM library: reading and writing DICOM objects.
Branch `mrcom-integration`, commit `b02ee51266cac9388ccd9384a3cde6987e893ce6`, package version 0.49.2, built 2026-10-28
with `rollup -c` on node v22.20.0 (version 1's record of it: `render/vendor/dcmjs/README.md` at the branch v1). Never
fetched at run time.

Copied unchanged on 2026-11-23 from this repository's `render/vendor/dcmjs/` at the branch v1 (SELF-CONTAINED.md, group
3; the Format repository's DICOM writer, SCORES-PLAN.md piece 4, part 0): the ES module build, which Deno loads, and its
types. Version 1's UMD build for the page (`dcmjs.min.js`) is not copied: version 2 reads and writes DICOM on the server.
The checksum is the one version 1 pinned (`logic/dcmjs-version.ts`:22 at the branch v1).

| file | sha256 |
|---|---|
| `dcmjs.es.js` | `1ce83476e02069b2832018a3dca5696cac5a140326df149917bbd64f756dfea7` |
| `dcmjs.d.ts` | `df30b201f4b99aed1b7a44c3b71845dbcd8f71bc5bb2aee726883c1a11ae9b1c` |
