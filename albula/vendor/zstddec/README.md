# zstd decoder, vendored

`zstddec` 0.3.1 by Don McCurdy (https://github.com/donmccurdy/zstddec): the reference Zstandard decoder (Yann Collet,
Facebook) compiled to WebAssembly and embedded in `zstddec.mjs`. `LICENSE` holds both licenses (the wrapper MIT, the
decoder BSD-3-Clause). Never fetched at run time.

Copied unchanged on 2026-11-11 from this repository's `render/vendor/zstddec/` (version 1 of Albula vendored it on
2026-09-23; its README there has the measurements). `albula/core/zarr-copy.ts` uses it to unpack the pieces of a series'
working copy.

| file | sha256 |
|---|---|
| `zstddec.mjs` | `0757a0bb9bfbc5ae968f7eae0d6cdd6083da1e2e45d23e3af34d1a27e062fb80` |
