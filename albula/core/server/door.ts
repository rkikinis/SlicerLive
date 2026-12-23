// THE DOOR AND THE KEY, AND THE PAGE'S FILES, the server's core (Albula version 2; SERVER-CORE.md item 1: "the door and
// the key, the page's files, the session log, and the table of addresses"; the log is core/server/log.ts since
// 2026-11-26, not part of the door). Runs in Deno, never in the page. Nothing
// medical. Moved here unchanged from albula/server.ts on 2026-11-16 (the completeness review,
// qa/2026-11-16-server-core-completeness.md finding 5): server.ts now only puts the server together.
//
// WHAT PROTECTS (step 3a; Ron, 2026-11-13 evening; what each part does and does not do, after the critic of that night,
// qa/2026-11-13-server-protection.md):
//   - The Mac's sandbox, around Albula's server and the programs it starts directly (the converter, the Trash command, the
//     open panel's osascript, df): writing only in the databases, the settings and the scratch places (and the Trash);
//     only those programs start; no network beyond this Mac; a short list of well-known secret folders not read; asking
//     other apps to act (Apple Events) refused. Made with Deno's limits from one list (the build tool's server-limits.ts).
//     Deno's limits are a first fence for Albula's server's own code only: a Deno it starts is held by the sandbox alone.
//   - The start link (Ron, 2026-11-14: "Key: yes"; as Jupyter does): nothing is served, not the page and not a read,
//     to a browser that has not been let in. The server prints a link carrying the page's key when it starts
//     (`/<door>/?key=…`); opening it once leaves the key in that browser as a cookie (the cookie readable by no page
//     script -- the key itself is in the page, for its requests; named by the port; until the browser closes) and goes
//     on to the page. So a program that does not have the link gets only the words that say to use it. A new key at
//     every start (startKey), so what was copied or kept stops working when the server stops. THE DOOR (Ron,
//     2026-11-15): Albula is served only under a secret part of the address made from the key (doorOf), and the cookie
//     is limited to it: a browser sends a cookie of 127.0.0.1 to every port, so before the door ANY web site could send
//     the browser to a port where another user of this Mac listens and hand that user the key (reproduced by the critic
//     in Chrome, qa/2026-11-14-start-link.md, finding 1); now the cookie goes only to addresses under the door, which
//     such a site does not know. NOT KEPT OUT: a program of the same user (it can read the key's file, the browser's
//     history and cookies, as with Jupyter).
//   - The check on every request that changes something or shows a window (fromOwnPage): it comes from Albula's server's
//     own page (its Origin) and carries the page's key, which only a browser let in gets (written into the page).
//     The Origin is what keeps other web sites out.
//   - The server's own name and port (no other name, so no "DNS rebinding"); paths made of plain names; files and
//     folders read only by tokens for what the person chose in this session; the page never shown inside another site's
//     frame.
//
// A file is served only if its real path (every link followed) is inside the real page folder, or inside the real
// `<database>/SlicerAlbula-Zarr/` of a listed database; and only to requests addressed to Albula's server by its own name
// and port (a page elsewhere cannot borrow it under another name). Every request that changes something or shows a
// window is a POST, from Albula's server's own page with its key (fromOwnPage); no GET changes anything. Every address is
// listed in albula/server.ts.

import { KEY_HEADER } from "../page-key.ts";
import type { Addresses } from "./addresses.ts";
import { ISOLATED, json, plain, serveFile, within } from "./answers.ts";

/** Albula's server, as one function of a request: the door, the key, the table of addresses (each module's answers, the
 *  page-and-key check made once before any of them runs) and the built page's files. `page`: the built page's folder;
 *  `hosts`: this server's own names with their port; `key`: this start's key; `table`: every module's claims. */
export function door(page: string, hosts: string[], key: string, table: Addresses): (req: Request) => Promise<Response> {
  const doorOfThisStart = doorOf(key);
  return async (req) => {
    const url = new URL(req.url);
    if (!hosts.includes(url.host)) return new Response("Not this server's name.", { status: 403 });
    // ONE NAME FOR THE BROWSER: "localhost" goes on to 127.0.0.1, where the start link's cookie lives (a browser would
    // otherwise have to be let in under each name; critic 2026-11-14, finding 7). Reading only; the page itself always
    // asks 127.0.0.1.
    if (url.hostname === "localhost" && (req.method === "GET" || req.method === "HEAD")) {
      return new Response(null, { status: 307, headers: { location: `http://127.0.0.1:${url.port}${url.pathname}${url.search}`, "cache-control": "no-store" } });
    }
    // THE DOOR (Ron, 2026-11-15: "A", the other-port gap closed; critic qa/2026-11-14-start-link.md, finding 1): Albula
    // is served only under /<door>/, a secret part of the address made from this start's key (doorOf), and the key's
    // cookie is limited to it. A browser sends a cookie of 127.0.0.1 to every port, but only to the addresses its path
    // allows, so a web site steering the browser to another port of this Mac, not knowing the door, gets no key there.
    // Everything outside the door is refused as a browser not let in is.
    const door = await doorOfThisStart;
    if (url.pathname === `/${door}` && (req.method === "GET" || req.method === "HEAD")) {
      return new Response(null, { status: 308, headers: { location: `/${door}/${url.search}`, "cache-control": "no-store" } });
    }
    if (!url.pathname.startsWith(`/${door}/`)) return notLetIn(req, url);
    url.pathname = url.pathname.slice(door.length + 1);
    // The start link: the key as a cookie for this browser, for this door only, until the browser closes (a new key
    // and door at every start), then the page (the key leaves the address bar; anything else the address asks for stays).
    // Also at a page of the manual (MANUAL.md; Ron, 2026-11-23, 03:23, "Hand the browser the key"): the Dock app opens the
    // person's browser there, let in the same way, and it goes on to that page.
    const manualPage = MANUAL_PAGE.test(url.pathname);
    if ((url.pathname === "/" || manualPage) && url.searchParams.has("key") && (req.method === "GET" || req.method === "HEAD")) {
      if (!same(url.searchParams.get("key") ?? "", key)) return startPage(403);
      const rest = new URLSearchParams(url.searchParams);
      rest.delete("key");
      const where = `/${door}${url.pathname}`;
      return new Response(null, { status: 303, headers: { location: rest.size ? `${where}?${rest}` : where, "cache-control": "no-store", "set-cookie": `${keyCookie(url)}=${key}; Path=/${door}/; HttpOnly; SameSite=Lax` } });
    }
    // A browser opening any address gets the words as a page; the page's own requests get them as JSON (critic
    // 2026-11-14, finding 6).
    if (!letIn(req, url, key)) return notLetIn(req, url);
    const parts = url.pathname.split("/").slice(1).map((p) => { try { return decodeURIComponent(p); } catch { return ""; } });
    // THE TABLE OF ADDRESSES (core/server/addresses.ts): the module that claimed the address answers it. A request that is
    // not a reading changes something or shows a window, so it is let through only from Albula's own page with its key,
    // checked here, once, before any module's answer runs (Ron, 2026-11-14: "the page-and-key check in one place").
    const found = table.find(parts);
    if (found) {
      if (req.method !== "GET" && req.method !== "HEAD" && !fromOwnPage(req, hosts, key)) return refused(NOT_FROM_OWN_PAGE);
      return await found.claim.answer(req, url, found.rest);
    }
    if (parts[0] === "api") return json({ error: "Not here." }, 404);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Only reading is served.", { status: 405 });
    // The built page's own files.
    let file: string | undefined;
    if (url.pathname === "/") file = `${page}/index.html`;
    else if (parts.length === 1 && plain(parts)) file = `${page}/${parts[0]}`;
    else if (parts[0] === "pictures" && parts.length >= 2 && plain(parts)) file = `${page}/${parts.join("/")}`;
    // The manual's pages (MANUAL.md), made at build time beside the page.
    else if (parts[0] === "manual" && parts.length === 2 && plain(parts)) file = `${page}/${parts.join("/")}`;
    if (!file || !await within(file, page)) return new Response("Not here.", { status: 404 });
    // The page gets its key (core/page-key.ts), and only the page: index.html of the page folder.
    return await serveFile(req, file, file === `${page}/index.html` ? (bytes) => {
      const html = new TextDecoder().decode(bytes), meta = `<meta name="albula-key" content="${key}">`;
      return new TextEncoder().encode(html.includes("<head>") ? html.replace("<head>", `<head>${meta}`) : meta + html);
    } : undefined);
  };
}

/** A page of the manual, or its contents: /manual/<name>.html (MANUAL.md). */
const MANUAL_PAGE = /^\/manual\/[a-z0-9-]+\.html$/;

/** A request that changes something comes from this server's own page (its Origin), or is refused. */
const fromOwnPage = (req: Request, hosts: string[], key: string) => {
  const origin = req.headers.get("origin");
  return !!origin && hosts.some((h) => origin === `http://${h}`) && hasKey(req, key);
};

/** The refusal of a request that would change something and does not come from Albula's own page with its key. Only a
 *  program other than Albula's page meets it: the page always has its key (a page opened before the key changed is not
 *  let in at all, and is told to use the start link: START_WORDS). */
const NOT_FROM_OWN_PAGE = "Only Albula's own page may do this.";
function refused(words: string): Response {
  return json({ error: words }, 403);
}

/** Does the request carry the page's key? */
const hasKey = (req: Request, key: string) => same(req.headers.get(KEY_HEADER) ?? "", key);

/** The same key? Compared in full whatever the first difference (as haversack's check). */
function same(given: string, key: string): boolean {
  const sent = new TextEncoder().encode(given);
  const want = new TextEncoder().encode(key);
  if (!want.length || sent.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= sent[i] ^ want[i];
  return diff === 0;
}

/** What a browser not let in gets: the words as a page when a browser opens an address, as JSON to a page's request. */
const notLetIn = (req: Request, url: URL) =>
  req.method === "GET" && (req.headers.get("accept") ?? "").includes("text/html") || url.pathname === "/" && req.method !== "POST" ? startPage(403) : json({ error: START_WORDS }, 403);

/** THE DOOR of a start: the secret part of Albula's address, made from that start's key by a one-way function (SHA-256,
 *  the first 22 letters, 132 bits), so it changes with the key, and the door does not give the key away. BUT AGAINST
 *  THE OTHER-PORT GAP THE DOOR IS WORTH AS MUCH AS THE KEY (critic 2026-11-15, finding 3: Chrome and macOS's own cookie
 *  store send the key to another port at /<door>/…): whoever knows the door can steer the browser there. It is in the
 *  address bar, the browser's history and screenshots for as long as this start lasts; so it is kept out of what the
 *  page says (messages name a copy's address from copies/ on), and it ends with the start. */
export async function doorOf(key: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`albula door ${key}`)));
  return btoa(String.fromCharCode(...h)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 22);
}

/** The start link of a start: the door, then the key. */
export const startLink = async (port: number, key: string) => `http://127.0.0.1:${port}/${await doorOf(key)}/?key=${key}`;

/** The cookie that holds the key, named by the port (a cookie is shared by every port of 127.0.0.1; its path, the door,
 *  is what keeps it from the others). */
const keyCookie = (url: URL) => `albula-key-${url.port || "80"}`;

/** A browser let in: it carries the key as the start link left it (or, the page's own requests, in the key header). */
function letIn(req: Request, url: URL, key: string): boolean {
  if (hasKey(req, key)) return true;
  const name = keyCookie(url);
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name && same(part.slice(at + 1).trim(), key)) return true;
  }
  return false;
}

/** What a browser not let in is told, in words that say what to do. */
// (Critic 2026-11-15 door, finding 2: the earlier words promised the address would work "until Albula stops"; the
// cookie goes when the browser closes, and a browser holding the key at another address is told the same.)
export const START_WORDS = "This window is not let into Albula. Albula has a new key and a new address each time it starts, " +
  "and this window has neither this start's key nor its address, or the browser was closed since. Use the window Albula " +
  "opened when it started, or its start link: the address it printed, which begins with http://127.0.0.1 and ends with " +
  "?key= and a long code. The browser that opens it is let in until it is closed or Albula stops.";

/** The page a browser not let in gets instead of Albula: those words, and nothing that runs. */
function startPage(status: number): Response {
  const html = `<!doctype html><meta charset="utf-8"><title>Albula</title><body style="font:16px -apple-system,sans-serif;` +
    `max-width:36em;margin:4em auto;padding:0 1em;line-height:1.5"><h1 style="font-size:1.4em">Albula</h1><p>${START_WORDS}</p></body>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'", "x-frame-options": "DENY", ...ISOLATED } });
}


/** A NEW KEY AT EVERY START (Ron, 2026-11-14: "yes, new key at every start"; as Jupyter makes a new token each time):
 *  a link copied or kept in a browser's history works only until the server stops (critic 2026-11-14, finding 2). Kept
 *  for this start in the settings folder, readable by this user only: `page.key`, and `start.html`, a page that goes on
 *  to the start link, which the build tool opens in the browser (as Jupyter opens its own such file), so the key is
 *  never on a command line other users of this Mac can see. A page left open from before a restart is told to use the
 *  new link (START_WORDS). */
export async function startKey(folder: string, port: number): Promise<string> {
  await Deno.mkdir(folder, { recursive: true, mode: 0o700 });
  // A RESTART'S KEY (Ron, 2026-11-17, "Restart now" opens Albula again in the same tab: "A"): made by the start before,
  // handed only to the page it had let in (core/server/restart.ts), and taken here once; one older than a minute is not.
  const k = await takeHandedKey(folder, port) ?? newPageKey();
  const link = await startLink(port, k);
  for (const [name, text] of [["page.key", `${k}\n`], ["start.html", `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${link}"><title>Albula</title><p>Opening Albula…</p>\n`]]) {
    await Deno.remove(`${folder}/${name}`).catch(() => {});
    await Deno.writeTextFile(`${folder}/${name}`, text, { createNew: true, mode: 0o600 });
  }
  return k;
}

/** The file the start before leaves this start's key in, for a restart (readable by this user only). */
export const HANDED_KEY = "next.key";

/** What the start before leaves for a restart: the port of the start it is for, then the key (critic 2026-11-17,
 *  qa/2026-11-17-module-switching.md finding 2: another start with the same settings folder, on another port, took it). */
export const handedKeyText = (port: number, key: string) => `${port} ${key}\n`;

/** The key the start before handed on for a restart on `port`, taken (the file removed); one for another port is left
 *  for its own start; none, or one older than a minute: none. */
async function takeHandedKey(folder: string, port: number): Promise<string | undefined> {
  const file = `${folder}/${HANDED_KEY}`;
  try {
    const st = await Deno.lstat(file);
    const [forPort, text = ""] = (await Deno.readTextFile(file)).trim().split(" ");
    if (forPort !== String(port)) return undefined;
    await Deno.remove(file);
    // Its owner the settings folder's (this user's, closed to others); not Deno.uid(), which the server's limits do not
    // grant (2026-11-17: in the sandbox it threw after the file was taken, and the handed key was lost).
    const owner = (await Deno.lstat(folder)).uid;
    const fresh = st.isFile && st.uid === owner && Date.now() - (st.mtime?.getTime() ?? 0) < 60_000;
    return fresh && /^[A-Za-z0-9_-]{40,}$/.test(text) ? text : undefined;
  } catch {
    return undefined;
  }
}

/** A new random key (32 random bytes, as letters and digits). */
export function newPageKey(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
