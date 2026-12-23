// A SCAN'S WORKING COPY AS AN NRRD FILE (io/server/copy-as-nrrd.ts), on the small series of the databases' copy (read only):
// the length said for a raw file is the bytes streamed; a packed stream stopped part way, or never read, ends its helper
// and leaves the server running (critic 2026-11-22, qa/2026-11-22-io-module-second-step.md, findings 1 and 7).

import { assert, assertEquals, copyOf, SMALL } from "../../core/testing.testing.ts";
import { copyAsNrrd } from "./copy-as-nrrd.ts";

Deno.test("copy as NRRD: the raw file's length is what is streamed; a packed stream stopped part way or never read ends cleanly", async () => {
  const copy = decodeURIComponent((await copyOf(SMALL.database, SMALL.series)).pathname);
  const raw = await copyAsNrrd(copy, 0);
  assert(raw.ok && raw.length !== undefined, JSON.stringify(raw));
  if (!raw.ok) return;
  let n = 0;
  for await (const c of raw.stream) n += c.byteLength;
  assertEquals(n, raw.length);
  // Packed, stopped after the first bytes: the helper ends, nothing more is handed on, nothing is left unhandled.
  const gz = await copyAsNrrd(copy, 0, { gzip: true });
  assert(gz.ok && gz.length === undefined, JSON.stringify(gz));
  if (!gz.ok) return;
  const reader = gz.stream.getReader();
  await reader.read();
  await reader.read();
  await reader.cancel("stopped");
  await new Promise((r) => setTimeout(r, 1500));
  // Never read: dropped (cancelled) without a helper left running.
  const idle = await copyAsNrrd(copy, 0, { gzip: true });
  if (idle.ok) await idle.stream.cancel("not wanted");
  await new Promise((r) => setTimeout(r, 300));
});
