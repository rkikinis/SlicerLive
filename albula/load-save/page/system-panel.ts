// THE SYSTEM'S OWN SAVE PANEL, FROM THE PAGE (Albula version 2, step 6 piece 5e; STEP-6.md "Piece 5e, the design"; Ron,
// 2026-11-24: "Why couldn't we just pop up a finder window and let the user decide? ... like any program on the machine").
// Albula's window (tools/window/open.ts and save-panel.ts, the app itself, outside the server's sandbox) shows the panel
// and writes the file where the person chose; the page asks it through four bindings and hands it the file piece by piece
// as the server sends it. Where the window has no panel (Windows and Linux for now, a browser, the WebKit checks), the
// bindings are missing and Save as file… keeps its own window, writing in Downloads (save-segmentation-as.ts).

/** One format in the panel's list: its ending, its own option (a box under the list), the line on what goes in. */
export interface PanelFormat { id: string; label: string; ending: string; option?: { label: string; on: boolean }; line: string }
export type PanelAnswer = { token: string; file: string; folder: string; format: string; option: boolean } | { cancelled: true } | { error: string };
type Closed = { ok: true; file: string; folder: string; bytes: number } | { ok: true; cancelled: true } | { error: string };

interface Bridge {
  albulaSavePanel(spec: { title: string; name: string; formats: PanelFormat[]; format: string; start?: string }): Promise<PanelAnswer>;
  albulaFileOpen(token: string): Promise<{ ok: true } | { error: string }>;
  albulaFileWrite(token: string, b64: string): Promise<{ ok: true; bytes: number } | { error: string }>;
  albulaFileClose(token: string, keep: boolean): Promise<Closed>;
}
const bridge = () => globalThis as unknown as Partial<Bridge>;

/** Does this window have the system's Save panel? */
export function hasSystemPanel(): boolean {
  const b = bridge();
  return typeof b.albulaSavePanel === "function" && typeof b.albulaFileOpen === "function" && typeof b.albulaFileWrite === "function" && typeof b.albulaFileClose === "function";
}

/** The panel shown: the file chosen (a token the window writes to), or cancelled. */
export async function showSavePanel(spec: { title: string; name: string; formats: PanelFormat[]; format: string; start?: string }): Promise<PanelAnswer> {
  if (!hasSystemPanel()) return { error: "This window has no Save panel." };
  return await bridge().albulaSavePanel!(spec);
}

/** Bytes as base64, the way a binding carries them. */
function toBase64(u: Uint8Array): string {
  const f = (u as unknown as { toBase64?: () => string }).toBase64;
  if (f) return f.call(u);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A piece handed to the window at a time: big enough that the calls are few, small enough to stay light. */
const PIECE = 4 << 20;

/** THE SERVER'S ANSWER WRITTEN WHERE THE PERSON CHOSE: read piece by piece and handed to the window, which writes a hidden
 *  part file and renames it at the end. Cancelled (`signal`) or failed: the part file removed, nothing left behind.
 *  `onBytes` says how far it has come. The file's name, its folder and its size. */
export async function writeChosen(token: string, answer: Response, signal: AbortSignal, onBytes?: (n: number) => void): Promise<{ file: string; folder: string; bytes: number }> {
  const b = bridge();
  const opened = await b.albulaFileOpen!(token);
  if ("error" in opened) throw new Error(opened.error);
  let kept = false;
  const reader = answer.body?.getReader();
  try {
    if (!reader) throw new Error("The server sent nothing.");
    const held: Uint8Array[] = [];
    let heldBytes = 0, written = 0;
    const flush = async () => {
      if (!heldBytes) return;
      const one = new Uint8Array(heldBytes);
      let at = 0;
      for (const h of held) { one.set(h, at); at += h.length; }
      held.length = 0;
      heldBytes = 0;
      const w = await b.albulaFileWrite!(token, toBase64(one));
      if ("error" in w) throw new Error(w.error);
      written = w.bytes;
      onBytes?.(written);
    };
    for (;;) {
      if (signal.aborted) throw new Error("cancelled");
      const { done, value } = await reader.read();
      if (done) break;
      held.push(value);
      heldBytes += value.length;
      if (heldBytes >= PIECE) await flush();
    }
    if (signal.aborted) throw new Error("cancelled");
    await flush();
    const c = await b.albulaFileClose!(token, true);
    kept = true;
    if ("error" in c) throw new Error(c.error);
    if ("cancelled" in c) throw new Error("cancelled");
    return { file: c.file, folder: c.folder, bytes: c.bytes };
  } finally {
    if (!kept) {
      await b.albulaFileClose!(token, false).catch(() => {});
      // The server's answer let go (the 5e critic, finding 6: left unread, the server held the whole file).
      await reader?.cancel().catch(() => {});
    }
  }
}
