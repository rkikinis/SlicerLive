// THE SYSTEM'S SAVE PANEL, THE PAGE'S HALF (system-panel.ts; step 6 piece 5e): without the window's bindings there is no
// panel (Save as file… keeps its own window); with them, the server's answer is handed to the window piece by piece and
// the file kept; cancelled or failed, the window is told to drop it (nothing left behind). The window is stood in for
// here; its own half is tested in tools/build.test.ts ("the window's save panel …"). The name offered in the panel.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { hasSystemPanel, writeChosen } from "./system-panel.ts";
import { panelFileStem } from "../shared/file-name.ts";

type G = Record<string, unknown>;
function standIn() {
  const got: { written: number[]; closed: boolean[] } = { written: [], closed: [] };
  let bytes = 0;
  const g = globalThis as unknown as G;
  g.albulaSavePanel = () => Promise.resolve({ cancelled: true });
  g.albulaFileOpen = () => Promise.resolve({ ok: true });
  g.albulaFileWrite = (_t: string, b64: string) => { const n = atob(b64).length; bytes += n; got.written.push(n); return Promise.resolve({ ok: true, bytes }); };
  g.albulaFileClose = (_t: string, keep: boolean) => { got.closed.push(keep); return Promise.resolve(keep ? { ok: true, file: "x.seg.nrrd", folder: "/Volumes/Stick", bytes } : { ok: true, cancelled: true }); };
  return { got, gone: () => { for (const k of ["albulaSavePanel", "albulaFileOpen", "albulaFileWrite", "albulaFileClose"]) delete g[k]; } };
}

Deno.test("the system's Save panel from the page: none without the window's bindings; the file handed over piece by piece and kept; cancelled, dropped", async () => {
  assert(!hasSystemPanel());
  const s = standIn();
  try {
    assert(hasSystemPanel());
    // 9 MB in pieces of 1 MB: handed over in pieces of at most 4 MB, then kept.
    const body = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < 9; i++) c.enqueue(new Uint8Array(1 << 20).fill(i)); c.close(); } });
    const r = await writeChosen("t", new Response(body), new AbortController().signal);
    assertEquals(r, { file: "x.seg.nrrd", folder: "/Volumes/Stick", bytes: 9 << 20 });
    assert(s.got.written.every((n) => n <= 5 << 20) && s.got.written.reduce((a, b) => a + b, 0) === 9 << 20, String(s.got.written));
    assertEquals(s.got.closed, [true]);
    // Cancelled: the window told to drop it.
    s.got.closed.length = 0;
    const stop = new AbortController();
    stop.abort();
    let threw = false;
    try { await writeChosen("t", new Response(new Uint8Array(10)), stop.signal); } catch { threw = true; }
    assert(threw, "a cancelled file is not kept");
    assertEquals(s.got.closed, [false]);
  } finally {
    s.gone();
  }
});

Deno.test("the name offered in the Save panel: the segmentation's as it reads, only what no disk takes changed", () => {
  assertEquals(panelFileStem("TotalSegmentator:total of CT CTPA (40% ASIR)"), "TotalSegmentator-total of CT CTPA (40% ASIR)");
  assertEquals(panelFileStem("Liver/Spleen"), "Liver-Spleen");
  assertEquals(panelFileStem(".hidden"), "hidden");
  assertEquals(panelFileStem("   "), "Segmentation");
  assertEquals(panelFileStem("肝臓"), "肝臓");
});
