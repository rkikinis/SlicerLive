// WHAT EVERY ANSWER OF THE SERVER USES, the server's core (Albula version 2, 2026-11-16; SERVER-CORE.md): answers in
// JSON, plain names in an address, a real path inside another, a file served as it is. Runs in Deno. Nothing medical.

export const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json",
  ".txt": "text/plain; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".md": "text/plain; charset=utf-8",
};

/** A path made of plain names only: no "." or ".." or other hidden names, no empty parts, no slash inside a name. */
export function plain(parts: string[]): boolean {
  return parts.length > 0 && parts.every((p) => p !== "" && !p.startsWith(".") && !/[\/\\\0]/.test(p));
}

/** Is `inner`'s real path inside `outer`'s real path? False if either is missing. */
export async function within(inner: string, outer: string): Promise<boolean> {
  try {
    const [i, o] = [await Deno.realPath(inner), await Deno.realPath(outer)];
    return i.startsWith(`${o}/`);
  } catch {
    return false;
  }
}

export const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });

/** THE PAGE ISOLATED FROM OTHER SITES (2026-11-14, Ron: "Parallelize wherever it gains us something"): with these, the
 *  browser lets the page share memory with its helper threads (a SharedArrayBuffer), so they put a copy's pieces in place
 *  themselves (core/zarr-copy.ts). Nothing of another site may be loaded into the page or open it, and this server's
 *  files may be loaded only by its own pages. */
export const ISOLATED = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin" };

/** A file served as it is, to a reading (GET, HEAD): its type, never inside another site's frame (critic 2026-11-13 night,
 *  finding 13: a covering layer could lead a click), isolated from other sites; a picture opened on its own runs nothing
 *  (an SVG may hold a script). `change` may change the bytes before they go (the page's key into the page). The caller
 *  has checked that the file is where it may be served from. */
export async function serveFile(req: Request, file: string, change?: (bytes: Uint8Array) => Uint8Array): Promise<Response> {
  try {
    const read = await Deno.readFile(file);
    const body = change ? change(read) : read;
    const ext = file.slice(file.lastIndexOf("."));
    const headers: Record<string, string> = { "content-type": TYPES[ext] ?? "application/octet-stream", "cache-control": "no-cache", "content-security-policy": "frame-ancestors 'none'", "x-frame-options": "DENY", ...ISOLATED };
    if (ext === ".svg") headers["content-security-policy"] = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";
    return new Response(req.method === "HEAD" ? null : body as BodyInit, { headers });
  } catch (e) {
    if (e instanceof Deno.errors.NotFound || e instanceof Deno.errors.IsADirectory) return new Response("Not here.", { status: 404 });
    return new Response("Could not be read.", { status: 500 });
  }
}
