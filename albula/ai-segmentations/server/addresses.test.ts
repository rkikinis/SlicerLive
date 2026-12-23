// THE CONNECTION TO HAVERSACK (ai-segmentations/server/haversack.ts, addresses.ts; SCORES-PLAN.md piece 2), against a stand-in
// haversack on a free port of this Mac with its password file in a temporary folder: the password reaches haversack, never
// the page; only version 1's calls pass; a haversack not running is said, with the line that starts it.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { Addresses } from "../../core/server/addresses.ts";
import { claimAiSegmentations } from "./addresses.ts";
import { HAVERSACK_API, passedOn } from "./haversack.ts";

Deno.test("ai segmentations: passed on with haversack's password from its file, never to the page; only version 1's calls; not running said", async () => {
  const seen: { path: string; auth: string | null; method: string; body?: string }[] = [];
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: () => {} }, async (req) => {
    const u = new URL(req.url);
    seen.push({ path: u.pathname + u.search, auth: req.headers.get("authorization"), method: req.method, body: req.method === "POST" ? await req.text() : undefined });
    if (u.pathname.endsWith("/health")) return new Response(JSON.stringify({ name: "haversack", version: "0.17.0" }), { headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ ok: true, path: u.pathname }), { headers: { "content-type": "application/json", "x-secret": "never" } });
  });
  const port = server.addr.port;
  const tokens = await Deno.makeTempDir({ prefix: "albula haversack " });
  const was = { p: Deno.env.get("ALBULA_HAVERSACK_PORT"), t: Deno.env.get("ALBULA_HAVERSACK_TOKENS") };
  try {
    await Deno.writeTextFile(`${tokens}/${port}.token`, JSON.stringify({ token: "s3cret", pid: 1, port }));
    Deno.env.set("ALBULA_HAVERSACK_PORT", String(port));
    Deno.env.set("ALBULA_HAVERSACK_TOKENS", tokens);
    const table = new Addresses();
    claimAiSegmentations(table);
    const ask = async (method: string, path: string, body?: string) => {
      const url = new URL(`http://127.0.0.1/api/ai-segmentations/${path}`);
      const parts = url.pathname.split("/").filter(Boolean);
      const f = table.find(parts)!;
      return await f.claim.answer(new Request(url, { method, body }), url, f.rest);
    };
    const r = await ask("GET", "tasks/ts.v2:total?x=1");
    assertEquals(r.status, 200);
    const text = await r.text();
    assert(!text.includes("s3cret") && !r.headers.has("x-secret") && !r.headers.has("authorization"), "the password or haversack's own headers reached the page");
    assertEquals(seen.at(-1), { path: `/${HAVERSACK_API}/tasks/ts.v2:total?x=1`, auth: "Bearer s3cret", method: "GET", body: undefined });
    // A job submitted: passed on with its body.
    // A job is submitted by the run alone (piece 3a; the plan's critic, finding 13): refused here, never sent; a model
    // download passes.
    const sentBefore = seen.length;
    assertEquals((await ask("POST", "jobs", "task=x")).status, 404);
    assertEquals(seen.length, sentBefore);
    assertEquals((await ask("POST", "tasks/ts.v2:total/prepare", "")).status, 200);
    // A new password (haversack started again): read again at the next request.
    await Deno.writeTextFile(`${tokens}/${port}.token`, JSON.stringify({ token: "n3w", pid: 2, port }));
    await (await ask("GET", "jobs/abc")).body?.cancel();
    assertEquals(seen.at(-1)?.auth, "Bearer n3w");
    // No job deleted through here: Stop is the core's (piece 3a; the run's critic, finding 13).
    const beforeDelete = seen.length;
    assertEquals((await ask("DELETE", "jobs/abc")).status, 404);
    assertEquals(seen.length, beforeDelete);
    // Not version 1's calls: refused here, never sent.
    const before = seen.length;
    for (const [m, p] of [["GET", "segmentations"], ["DELETE", "tasks/x"], ["POST", "tasks/x"], ["GET", "jobs/a/b/c"], ["GET", "v1/tasks"]] as const) {
      assertEquals((await ask(m, p)).status, 404, `${m} ${p}`);
    }
    assertEquals(seen.length, before);
    // The status (version 1's): running, its release, the password found; then a password file of another port.
    const st = await (await ask("GET", "status")).json();
    assertEquals([st.running, st.release, st.tested, st.password, st.note], [true, "0.17.0", "0.17.0", "ok", undefined]);
    await Deno.writeTextFile(`${tokens}/${port}.token`, JSON.stringify({ token: "old", pid: 3, port: port + 1 }));
    const st2 = await (await ask("GET", "status")).json();
    assert(st2.password === "wrong-port" && /password was not found/.test(st2.why), JSON.stringify(st2));
    // Albula on haversack's own port: said, nothing passed on.
    const own = new Addresses();
    claimAiSegmentations(own, port);
    const fo = own.find(["api", "ai-segmentations", "tasks"])!;
    const mine = await fo.claim.answer(new Request("http://127.0.0.1/api/ai-segmentations/tasks"), new URL("http://127.0.0.1/api/ai-segmentations/tasks"), fo.rest);
    assert(mine.status === 503 && /Albula itself is using port/.test((await mine.json()).why));
    // Not running: said, with the line that starts it (version 1's, pinned).
    await server.shutdown();
    const off = await ask("GET", "health");
    assertEquals(off.status, 503);
    const said = await off.json();
    assert(/not running/.test(said.why) && said.start.includes("git+https://github.com/mhalle/haversack@v0.17.0") && said.start.includes(`--port ${port}`) && said.start.includes("--allow-transpose"), JSON.stringify(said));
    // What Albula's start is doing, as it leaves it (tools/haversack-start.ts; critic 2026-11-22, qa/2026-11-22-haversack-start.md,
    // finding 2): installing and starting said as starting; ended said with its why, and no terminal line; a state of another
    // port not read.
    // One writer per file (piece 3d): the start's own verdict, start-<its pid>.json; the started haversack's, started.json.
    Deno.env.set("ALBULA_HAVERSACK_STATE", tokens);
    Deno.env.set("ALBULA_HAVERSACK_START", "4242");
    await Deno.mkdir(`${tokens}/${port}`, { recursive: true });
    const verdict = (v: Record<string, unknown>) => Deno.writeTextFile(`${tokens}/${port}/start-4242.json`, JSON.stringify({ at: "", port, pid: 4242, ...v }));
    const state = (v: Record<string, unknown>) => Deno.writeTextFile(`${tokens}/${port}/started.json`, JSON.stringify({ at: "", port, by: 4242, ...v }));
    // Another start's verdict is not this one's.
    await Deno.writeTextFile(`${tokens}/${port}/start-4243.json`, JSON.stringify({ at: "", port, pid: 4243, state: "not-started", why: "another start's" }));
    let st0 = await (await ask("GET", "status")).json();
    assert(/not running/.test(st0.why) && st0.start, JSON.stringify(st0));
    // Its own verdict: not started, with why.
    await verdict({ state: "not-started", why: "uv is not on this computer" });
    st0 = await (await ask("GET", "status")).json();
    assert(/uv is not/.test(st0.why) && !st0.start, JSON.stringify(st0));
    // It starts the one Albula starts: the started note is read.
    await verdict({ state: "starts" });
    await state({ state: "installing" });
    let st3 = await (await ask("GET", "status")).json();
    assert(st3.starting === true && /being installed/.test(st3.why) && !st3.start, JSON.stringify(st3));
    await state({ state: "ended", why: "The segmentation server (haversack) could not be installed: the internet could not be reached." });
    st3 = await (await ask("GET", "status")).json();
    assert(!st3.starting && /internet could not be reached/.test(st3.why) && !st3.start, JSON.stringify(st3));
    await verdict({ state: "starts", port: port + 1 });
    st3 = await (await ask("GET", "status")).json();
    assert(!st3.starting && /not running/.test(st3.why) && st3.start, JSON.stringify(st3));
  } finally {
    Deno.env.delete("ALBULA_HAVERSACK_STATE");
    Deno.env.delete("ALBULA_HAVERSACK_START");
    await server.shutdown().catch(() => {});
    if (was.p === undefined) Deno.env.delete("ALBULA_HAVERSACK_PORT"); else Deno.env.set("ALBULA_HAVERSACK_PORT", was.p);
    if (was.t === undefined) Deno.env.delete("ALBULA_HAVERSACK_TOKENS"); else Deno.env.set("ALBULA_HAVERSACK_TOKENS", was.t);
    await Deno.remove(tokens, { recursive: true });
  }
});

Deno.test("ai segmentations: the calls passed on are version 1's", () => {
  for (const [m, r] of [["GET", ["health"]], ["GET", ["tasks"]], ["GET", ["tasks", "fastsurfer:asegdkt"]], ["POST", ["tasks", "ts.v2:total", "prepare"]], ["GET", ["jobs", "a1"]], ["GET", ["jobs", "a1", "events"]], ["GET", ["jobs", "a1", "result"]]] as const) assert(passedOn(m, r), `${m} ${r.join("/")}`);
  for (const [m, r] of [["POST", ["jobs"]], ["DELETE", ["jobs", "a1"]], ["GET", ["rankfields"]], ["PUT", ["inputs", "x"]], ["DELETE", ["tasks", "x"]], ["GET", ["jobs", "a1", "secret"]], ["GET", ["tasks", "a/b"]]] as const) assert(!passedOn(m, r), `${m} ${r.join("/")}`);
});
