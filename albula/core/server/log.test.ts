// THE LOG, a service of the core (core/server/log.ts; Ron, 2026-11-26): a file per session, the files of before taken in
// once, the earlier sessions kept so many days (the newest always), read back by kind, the days set and refused.

import { assert, assertEquals } from "jsr:@std/assert";
import { Addresses } from "./addresses.ts";
import { claimLog, earlierSessions, logDaysChecked, logLine, newLogSession, parseLine, prune, readSession } from "./log.ts";
import { SETTINGS_DIR_VARIABLE } from "./settings-folder.ts";

async function inFolder(f: (dir: string) => Promise<void>) {
  const dir = await Deno.makeTempDir({ prefix: "albula-log-" });
  const before = Deno.env.get(SETTINGS_DIR_VARIABLE);
  Deno.env.set(SETTINGS_DIR_VARIABLE, dir);
  try { await f(dir); } finally {
    if (before === undefined) Deno.env.delete(SETTINGS_DIR_VARIABLE); else Deno.env.set(SETTINGS_DIR_VARIABLE, before);
    await Deno.remove(dir, { recursive: true });
  }
}
const DAY = 86_400_000;

Deno.test("log: a line read back; the files of before taken in once, their lines as messages and details", async () => {
  await inFolder(async (dir) => {
    await Deno.writeTextFile(`${dir}/albula-session.previous.log`, "2026-11-25T16:38:38.257-05:00 Opens Mediastinal lymph nodes now\n2026-11-25T16:38:39.000-05:00 timing: read the copy 233 ms\n");
    await Deno.writeTextFile(`${dir}/albula-session.log`, "2026-11-25T20:49:28.967-05:00 Opened a scene\n");
    await newLogSession(7);
    assertEquals(await Deno.stat(`${dir}/albula-session.log`).then(() => true, () => false), false, "taken in");
    const earlier = await earlierSessions();
    assertEquals(earlier.map((s) => [s.id, s.start, s.lines]), [
      ["albula-2026-11-25T20-49-28", "2026-11-25T20:49:28.967-05:00", 1],
      ["albula-2026-11-25T16-38-38", "2026-11-25T16:38:38.257-05:00", 2],
    ]);
    assertEquals((await readSession("albula-2026-11-25T16-38-38"))!.map((l) => l.kind), ["message", "details"]);
    await logLine("warning", "3D view: two\nlines\tand a tab");
    await logLine("message", "Opened");
    const now = (await readSession("current"))!;
    assertEquals(now.map((l) => [l.kind, l.text]), [["warning", "3D view: two lines and a tab"], ["message", "Opened"]]);
    assertEquals(await readSession("albula-x"), undefined, "no such session");
    assertEquals(await readSession("../settings"), undefined, "not a session's name");
    // Begun again: this session becomes an earlier one, newest first.
    await newLogSession(7);
    assertEquals((await earlierSessions()).length, 3);
    assertEquals(await readSession("current"), []);
  });
});

Deno.test("log: the earlier sessions older than the days kept removed; the newest earlier one always kept", async () => {
  await inFolder(async (dir) => {
    await Deno.mkdir(`${dir}/logs`);
    const old = (id: string, daysAgo: number) => Deno.writeTextFile(`${dir}/logs/${id}.log`, "2026-11-01T10:00:00.000-05:00 [message] x\n")
      .then(() => Deno.utime(`${dir}/logs/${id}.log`, new Date(Date.now() - daysAgo * DAY), new Date(Date.now() - daysAgo * DAY)));
    await old("albula-2026-11-01T10-00-00", 25);
    await old("albula-2026-11-10T10-00-00", 16);
    await old("albula-2026-11-20T10-00-00", 6);
    await newLogSession(7);
    assertEquals((await earlierSessions()).map((s) => s.id), ["albula-2026-11-20T10-00-00"]);
    await prune(1);
    assertEquals((await earlierSessions()).map((s) => s.id), ["albula-2026-11-20T10-00-00"], "the newest earlier session kept, however old");
    // The newest by its time, not its name's clock (a time zone changed: the critic of 2026-11-26, finding 7); an earlier
    // session with no lines goes; one with lines is never the empty one's victim (finding 12).
    await old("albula-2026-11-21T23-00-00", 3);
    await Deno.utime(`${dir}/logs/albula-2026-11-20T10-00-00.log`, new Date(Date.now() - 2 * DAY), new Date(Date.now() - 2 * DAY));
    await Deno.writeTextFile(`${dir}/logs/albula-2026-11-22T10-00-00.log`, "");
    await prune(1);
    assertEquals((await earlierSessions()).map((s) => s.id), ["albula-2026-11-20T10-00-00"]);
    assertEquals(parseLine("not a line"), undefined);
  });
});

Deno.test("log: its addresses: lines written as text or with their kind, read, the days kept and refused", async () => {
  await inFolder(async () => {
    await newLogSession(7);
    let kept: number | undefined;
    const t = new Addresses();
    claimLog(t, { read: () => Promise.resolve(kept), write: (n) => { kept = n; return Promise.resolve(); } });
    const call = async (path: string, init?: RequestInit) => {
      const u = new URL(`http://x/${path}`);
      const f = t.find(u.pathname.split("/").filter(Boolean))!;
      return await f.claim.answer(new Request(u, init), u, f.rest);
    };
    assertEquals((await call("_log", { method: "POST", body: "plain" })).status, 204);
    assertEquals((await call("_log", { method: "POST", body: JSON.stringify({ kind: "warning", text: "w" }) })).status, 204);
    assertEquals((await call("_log", { method: "POST", body: JSON.stringify({ kind: "shout", text: "s" }) })).status, 204);
    assertEquals((await call("_log", { method: "POST", body: "{not json" })).status, 204);
    const lines = (await (await call("api/log/current")).json()).lines as { kind: string; text: string }[];
    assertEquals(lines.map((l) => [l.kind, l.text]), [["message", "plain"], ["warning", "w"], ["message", "s"], ["message", "{not json"]]);
    const list = await (await call("api/log")).json();
    assertEquals([list.days, list.sessions], [7, []]);
    assert(/^albula-/.test(list.current));
    assertEquals((await call("api/log", { method: "POST", body: JSON.stringify({ days: 30 }) })).status, 200);
    assertEquals([kept, (await (await call("api/log")).json()).days], [30, 30]);
    // Fewer days remove nothing now: at the next start (the mockup; the critic of 2026-11-26, finding 3).
    const before = (await earlierSessions()).length;
    assertEquals((await call("api/log", { method: "POST", body: JSON.stringify({ days: 1 }) })).status, 200);
    assertEquals((await earlierSessions()).length, before);
    assertEquals((await call("api/log", { method: "POST", body: JSON.stringify({ days: 30 }) })).status, 200);
    for (const days of [0, 91, 2.5, "7"]) assertEquals((await call("api/log", { method: "POST", body: JSON.stringify({ days }) })).status, 400, String(days));
    assertEquals(kept, 30, "nothing changed by a refusal");
    assertEquals((await call("api/log/albula-2020-01-01T00-00-00")).status, 404);
    assertEquals([logDaysChecked(1), logDaysChecked(90), logDaysChecked(0)], [1, 90, undefined]);
  });
});

Deno.test("log: a settings folder changed while running (the tests) gets its own session; a log folder that cannot be made does not stop the start", async () => {
  await inFolder(async (one) => {
    await newLogSession(7);
    await logLine("message", "in one");
    await inFolder(async (two) => {
      await logLine("message", "in two");
      assertEquals((await readSession("current"))!.map((l) => l.text), ["in two"]);
      assert((await Deno.readDir(`${two}/logs`)[Symbol.asyncIterator]().next()).value, "a file in the second folder");
    });
    // Back in the first folder, a line begins a session there again (the one before stays among its files).
    await logLine("message", "back in one");
    assertEquals((await readSession("current"))!.map((l) => l.text), ["back in one"]);
    assertEquals((await earlierSessions()).length, 1, "the first session kept as an earlier one in its folder");
    void one;
  });
  await inFolder(async (dir) => {
    await Deno.writeTextFile(`${dir}/logs`, "a file where the folder should be");
    await newLogSession(7); // does not throw
    await logLine("message", "lost, quietly");
    assertEquals(await readSession("current"), []);
  });
});
