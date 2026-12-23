// "RESTART NOW", THE SERVER'S HALF (core/server/restart.ts; Ron, 2026-11-17, "A": Albula opens again in the same tab): the
// next start's key handed only to the page asking, taken once by the next start; a real server asked to restart ends
// with the restart code, and the next start lets in the link it handed out, and only that one.

import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert";
import { doorOf, HANDED_KEY, handedKeyText, startKey, startLink } from "./door.ts";
import { RESTART_CODE, restartAnswer } from "./restart.ts";

const post = (h: (req: Request, url: URL, rest: string[]) => Promise<Response>) => h(new Request("http://x/api/restart", { method: "POST" }), new URL("http://x/api/restart"), []);

Deno.test("restart: refused in words when nothing would start Albula again; otherwise the next link, the quit's work, then the restart code, once", async () => {
  const folder = await Deno.makeTempDir({ prefix: "albula restart " });
  try {
    const refused = await post(restartAnswer({ port: 1, folder, restartable: false, stop: () => Promise.resolve() }));
    assertEquals([refused.status, (await refused.json()).why], [409, "This Albula was not started in a way that can start it again. Quit it and start it again."]);
    const done: string[] = [];
    let ended: (code: number) => void;
    const end = new Promise<number>((r) => ended = r);
    const h = restartAnswer({ port: 8799, folder, restartable: true, stop: () => { done.push("quit's work"); return Promise.resolve(); }, end: (c) => ended(c) });
    const r = await (await post(h)).json();
    assert(r.ok);
    const [forPort, key] = (await Deno.readTextFile(`${folder}/${HANDED_KEY}`)).trim().split(" ");
    assertEquals(forPort, "8799", "the key names the port of the start it is for");
    assertEquals(r.link, await startLink(8799, key));
    assertEquals(((await Deno.stat(`${folder}/${HANDED_KEY}`)).mode ?? 0) & 0o777, 0o600, "readable by this user only");
    assertEquals(await end, RESTART_CODE);
    assertEquals(done, ["quit's work"]);
    assertEquals((await (await post(h)).json()).why, "Albula is starting again already.");
    // When the key cannot be left, nothing is begun and it may be asked again (critic 2026-11-17, finding 2).
    const shut = await Deno.makeTempDir({ prefix: "albula restart shut " });
    await Deno.chmod(shut, 0o500);
    try {
      const h2 = restartAnswer({ port: 8799, folder: shut, restartable: true, stop: () => Promise.reject(new Error("not to be called")), end: () => { throw new Error("not to be ended"); } });
      for (let i = 0; i < 2; i++) {
        const r2 = await post(h2);
        assertEquals(r2.status, 500);
        assert((await r2.json()).why.startsWith("Albula could not start again:"));
      }
    } finally {
      await Deno.chmod(shut, 0o700);
      await Deno.remove(shut, { recursive: true });
    }
    // The next start takes it, once; the one after makes its own.
    assertEquals(await startKey(folder, 8799), key);
    assertNotEquals(await startKey(folder, 8799), key);
    // A key for a start on another port is left for that start (critic 2026-11-17, finding 2: another Albula with the same
    // settings folder took it, and the restarted one refused the page's link).
    await Deno.writeTextFile(`${folder}/${HANDED_KEY}`, handedKeyText(8799, key), { mode: 0o600 });
    assertNotEquals(await startKey(folder, 8800), key);
    assertEquals(await startKey(folder, 8799), key, "still there for its own start");
    // A key left more than a minute ago is not taken.
    await Deno.writeTextFile(`${folder}/${HANDED_KEY}`, handedKeyText(8799, key), { mode: 0o600 });
    const old = new Date(Date.now() - 120_000);
    await Deno.utime(`${folder}/${HANDED_KEY}`, old, old);
    assertNotEquals(await startKey(folder, 8799), key);
  } finally {
    await Deno.remove(folder, { recursive: true });
  }
});

Deno.test("restart: a real server asked to restart ends with the restart code, and the next start lets in the link it handed out", async () => {
  const tmp = await Deno.realPath(await Deno.makeTempDir({ prefix: "albula restart server " }));
  const port = 8800 + Math.floor(Math.random() * 90);
  const start = () => new Deno.Command(Deno.execPath(), {
    // Not -A: the server's own limits grant no system facts (Deno.uid), as the build's do not (2026-11-17: the handed key
    // was lost in the sandbox while this test, run with every permission, passed).
    args: ["run", "--allow-read", "--allow-write", "--allow-net", "--allow-env", "--no-lock", new URL("../../server.ts", import.meta.url).pathname, "--page", `${tmp}/page`, "--port", String(port), "--restartable"],
    env: { ALBULA_SETTINGS_DIR: `${tmp}/settings`, ALBULA_SCRATCH_DIR: `${tmp}/scratch`, NO_COLOR: "1" }, stdout: "piped", stderr: "piped",
  }).spawn();
  const listening = async (p: Deno.ChildProcess) => {
    const reader = p.stdout.pipeThrough(new TextDecoderStream()).getReader();
    let seen = "";
    while (!seen.includes("Albula version 2:")) {
      const { value, done } = await reader.read();
      if (done) throw new Error(`the server ended before listening: ${seen}`);
      seen += value;
    }
    void (async () => { while (!(await reader.read()).done) { /* drained */ } })();
  };
  let second: Deno.ChildProcess | undefined;
  try {
    await Deno.mkdir(`${tmp}/page`);
    await Deno.writeTextFile(`${tmp}/page/index.html`, "<p>page</p>");
    // Only the core runs: no module, so nothing reads databases.
    await Deno.writeTextFile(`${tmp}/page/modules.json`, JSON.stringify({ version: 1, modules: [] }));
    const first = start();
    await listening(first);
    const key = (await Deno.readTextFile(`${tmp}/settings/page.key`)).trim();
    const at = (k: string, path: string) => doorOf(k).then((d) => `http://127.0.0.1:${port}/${d}/${path}`);
    const r = await fetch(await at(key, "api/restart"), { method: "POST", headers: { "x-albula-key": key, origin: `http://127.0.0.1:${port}`, cookie: `albula-key-${port}=${key}` } });
    const { ok, link } = await r.json();
    assert(ok, "asked with this start's key");
    assertEquals((await first.status).code, RESTART_CODE);
    first.stderr.cancel();
    second = start();
    await listening(second);
    const next = (await Deno.readTextFile(`${tmp}/settings/page.key`)).trim();
    assertEquals(link, await startLink(port, next), "the next start took the key handed out");
    const let_in = await fetch(link, { redirect: "manual" });
    assert(let_in.status < 400, `the handed link lets in (${let_in.status})`);
    await let_in.body?.cancel();
    const oldKey = await fetch(await startLink(port, key));
    assertEquals(oldKey.status, 403, "the start before's link does not");
    await oldKey.body?.cancel();
  } finally {
    try { second?.kill("SIGTERM"); await second?.status; second?.stderr.cancel(); } catch { /* ended */ }
    await Deno.remove(tmp, { recursive: true });
  }
});
