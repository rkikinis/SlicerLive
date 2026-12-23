// A SCAN'S FINGERPRINT (the core's check that nothing changed its voxels around it, core.ts): the SHA-256 of each 64 MB
// of its bytes, then of those together. In parts so that memory shared with the helper threads (which the engine does
// not fingerprint) is copied 64 MB at a time, never whole. The same function on the page and in a helper thread
// (unpack-worker.ts), so both give the same answer. Each part is read when its turn comes, so the fingerprint holds the
// voxels as they were while it ran, not at one moment (critic 2026-11-14, finding 3). Page code: no Deno.

const hexOf = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const isShared = (b: ArrayBufferLike) => typeof SharedArrayBuffer === "function" && b instanceof SharedArrayBuffer;

export async function fingerprint(bytes: ArrayBufferView): Promise<string> {
  const all = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const step = 64 << 20, parts: string[] = [];
  const scratch = isShared(bytes.buffer) ? new Uint8Array(Math.min(step, Math.max(1, all.byteLength))) : undefined;
  for (let at = 0; at === 0 || at < all.byteLength; at += step) {
    const part = all.subarray(at, Math.min(at + step, all.byteLength));
    let mine: Uint8Array<ArrayBuffer>;
    if (scratch) { mine = scratch.subarray(0, part.byteLength); mine.set(part); } else mine = part as Uint8Array<ArrayBuffer>;
    parts.push(hexOf(await crypto.subtle.digest("SHA-256", mine)));
  }
  return hexOf(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join(""))));
}
