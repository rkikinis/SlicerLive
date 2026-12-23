// VERSION 2 IS SELF-CONTAINED (Ron, 2026-11-21: "Version 2 needs to be selfcontained. What you need from v1 you take and copy.
// Also, adjust to the new architecture and make improvements"; DECISIONS.md). No file of albula/ uses version 1's code (the
// repository's logic/, render/ or desktop/), by an import or by a path it loads while running. The files that still do are
// listed below while the sweep copies what they use; the list only shrinks: a file not on it that uses version 1 fails, and
// so does one on it that no longer does (take it off).
// Not searched: albula/steve/ and albula/vendor/, other people's files copied unchanged; tests, which may compare with
// version 1.

import { assertEquals } from "jsr:@std/assert";

const ROOT = decodeURIComponent(new URL(".", import.meta.url).pathname).replace(/\/$/, "");

/** Still using version 1, being copied (the sweep after step 6 piece 4, 2026-11-21). */
const NOT_YET = new Set([
  "database/server/bids.ts", "database/server/bundle-worker.ts", "database/server/convert.ts", "database/server/open-worker.ts",
  "database/server/private-fields.ts", "database/server/scene-copy.ts",
  "database/server/seg-worker.ts", "load-save/server/dicom-enhanced.ts",
  // Step 6 piece 4d: version 1's classic image writer, as the BIDS import uses it (SELF-CONTAINED.md).
  "database/server/file-scan.ts",
]);

/** A use of version 1's code on a line of code (not a comment): a quoted path into logic/, render/ or desktop/, reached by
 *  climbing out of albula/ or named from the repository's top (the run-time loaders' `at("logic/…")`). */
const USE = /["'`](?:\.\.\/)*(?:logic|render|desktop)\/[\w./-]+\.(?:ts|js|json)["'`]/;

async function files(): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string) {
    for await (const e of Deno.readDir(dir)) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory) { if (!(dir === ROOT && (e.name === "steve" || e.name === "vendor"))) await walk(p); }
      else if (e.isFile && /\.ts$/.test(e.name) && !/\.(test|testing|solo)\.ts$/.test(e.name)) out.push(p);
    }
  }
  await walk(ROOT);
  return out.sort();
}

Deno.test("self-contained: no file of albula/ uses version 1's code, apart from those still being copied", async () => {
  const using: string[] = [];
  for (const f of await files()) {
    const rel = f.slice(ROOT.length + 1);
    const code = (await Deno.readTextFile(f)).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));
    if (code.some((l) => USE.test(l))) using.push(rel);
  }
  assertEquals(using.filter((f) => !NOT_YET.has(f)), [], "these use version 1's code: copy what they need into version 2");
  assertEquals([...NOT_YET].filter((f) => !using.includes(f)), [], "these no longer use version 1's code: take them off the list");
});
