// INTERPOLATE OFF REACHES INTO STEVE'S SLICE RENDERER BY NAME (core/slice-view.ts setNearest; Ron, 2026-11-17, 19:53): his
// fields are private in TypeScript only, so a newer copy of his files that renames them would make Interpolate fail
// at run time. This test reads his file and fails first, naming what changed.

import { assert } from "./testing.testing.ts";

Deno.test("Steve's slice renderer still has the linear and nearest samplers and the binding Interpolate switches", async () => {
  // The renderer the view uses: Albula's copy, his file plus marked blocks (core/slice-renderer-copy.test.ts keeps it his).
  const text = await Deno.readTextFile(new URL("./slice-renderer.ts", import.meta.url));
  for (const [what, re] of [
    ["the linear sampler", /private sampler: GPUSampler;/],
    ["the nearest sampler", /private nnSampler: GPUSampler;/],
    ["the binding built from them", /private rebind\(\)/],
    ["the image sampled through `sampler` at binding 1", /\{ binding: 1, resource: this\.sampler \}/],
    ["the scan's texture", /private scalarTex\?: GPUTexture;/],
  ] as const) assert(re.test(text), `Steve's slice renderer no longer has ${what} as core/slice-view.ts setNearest expects`);
});
