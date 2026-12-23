// The new app's small server: it serves the page and the working copies, read only, and nothing outside them.
// Tested on temporary folders standing for the page and the databases.

import { runningJobs } from "./core/server/jobs.ts";
import { remakeAllCopies } from "./database/server/current-copies.testing.ts";
import { readSession } from "./core/server/log.ts";

/** A TEST'S FOLDER GOES ONLY WHEN NO JOB WRITES INTO IT ANY MORE (2026-11-24). Taking a series in, a transfer and the
 *  start each begin jobs that go on after the request has answered (the working copies, the segmentations' label copies);
 *  a folder removed under one failed with "Directory not empty" now and then (the Transfer test at 16:5x, the Files…
 *  test at 22:35, each once in several runs). Every test of this file removes its folder through here: the jobs waited
 *  for (up to 30 s; a job still running then fails the test: it is stuck), then the folder, tried again briefly if a file
 *  was still being closed. */
async function removeWhenQuiet(folder: string): Promise<void> {
  for (let i = 0; i < 300 && runningJobs().length; i++) await new Promise((r) => setTimeout(r, 100));
  if (runningJobs().length) throw new Error(`Jobs still running after 30 s: ${JSON.stringify(runningJobs())}`);
  for (let i = 0; ; i++) {
    try { await Deno.remove(folder, { recursive: true }); return; }
    catch (e) { if (i >= 20 || e instanceof Deno.errors.NotFound) { if (e instanceof Deno.errors.NotFound) return; throw e; } await new Promise((r) => setTimeout(r, 100)); }
  }
}
import { assert, assertEquals } from "jsr:@std/assert";
import { addresses, handler as serverOf, startOn } from "./server.ts";
import { doorOf, newPageKey, START_WORDS, startKey, startLink } from "./core/server/door.ts";
import { Addresses } from "./core/server/addresses.ts";

/** The server for a test: its own databases folder, a stand-in for keeping the current database and for the Trash. */
const handler = (page: string, dbs: string, hosts: string[], w: { key?: string; trash?: (path: string) => Promise<void>; downloads?: string } = {}, keep: (change: { current?: string }) => Promise<void> = async () => {}) =>
  serverOf(page, hosts, { databases: { top: dbs, keep, trash: w.trash }, trash: w.trash, key: w.key, downloads: w.downloads });

/** A browser let in by the start link: every request goes through this start's door (the secret part of the address,
 *  core/server/door.ts doorOf) and carries the key's cookie, as the browser sends it. */
const letIn = (h: (req: Request) => Promise<Response>, key: string) => async (req: Request) => {
  const url = new URL(req.url);
  url.pathname = `/${await doorOf(key)}${url.pathname}`;
  const headers = new Headers(req.headers);
  headers.set("cookie", `albula-key-${url.port || "80"}=${key}`);
  return h(new Request(url, { method: req.method, headers, body: req.body, redirect: req.redirect }));
};
import { createRecord } from "./database/server/record.ts";
import { localStamp } from "./core/local-time.ts";

Deno.test("server: serves the page and a copy's files, refuses writing, other folders and climbing out", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula server " });
  try {
    const page = `${tmp}/page`, dbs = `${tmp}/databases`;
    await Deno.mkdir(page);
    await Deno.writeTextFile(`${page}/index.html`, "<p>page</p>");
    await Deno.mkdir(`${dbs}/A db/SlicerAlbula-Zarr/s1.zarr/0`, { recursive: true });
    await Deno.writeTextFile(`${dbs}/A db/SlicerAlbula-Zarr/s1.zarr/zarr.json`, "{}");
    await Deno.writeTextFile(`${dbs}/A db/secret.txt`, "not served");
    createRecord(`${dbs}/A db/albula.sqlite`).close(); // a database is a folder with a record file (step 2)
    await Deno.writeTextFile(`${tmp}/outside.txt`, "not served");
    const KEY1 = newPageKey();
    const h = letIn(handler(page, dbs, ["127.0.0.1"], { key: KEY1 }), KEY1);
    const get = async (path: string, method = "GET") => {
      const r = await h(new Request(`http://127.0.0.1${path}`, { method }));
      return { status: r.status, body: await r.text() };
    };
    // The page, with this server's key written into it (a random one, new at every start: startKey).
    const first = await get("/");
    assertEquals(first.status, 200);
    assertEquals(first.body, `<meta name="albula-key" content="${KEY1}"><p>page</p>`);
    assert(/^[A-Za-z0-9_-]{43}$/.test(KEY1) && newPageKey() !== KEY1, "a key is 43 random letters and digits");
    // Never inside another site's frame.
    const headers = (await h(new Request("http://127.0.0.1/"))).headers;
    assertEquals([headers.get("content-security-policy"), headers.get("x-frame-options")], ["frame-ancestors 'none'", "DENY"]);
    // Isolated from other sites, so the page may share memory with its helper threads.
    assertEquals([headers.get("cross-origin-opener-policy"), headers.get("cross-origin-embedder-policy"), headers.get("cross-origin-resource-policy")], ["same-origin", "require-corp", "same-origin"]);
    assertEquals(await get("/copies/A%20db/s1.zarr/zarr.json"), { status: 200, body: "{}" });
    // A working copy's file is served as the page's are (now by the database module): not cached unchecked, never in
    // another site's frame, isolated from other sites (critic 2026-11-16, third round, finding 12).
    const copyHeaders = (await h(new Request("http://127.0.0.1/copies/A%20db/s1.zarr/zarr.json"))).headers;
    assertEquals(["cache-control", "content-type", "x-frame-options", "cross-origin-opener-policy", "cross-origin-embedder-policy", "cross-origin-resource-policy"].map((n) => copyHeaders.get(n)),
      ["no-cache", "application/json", "DENY", "same-origin", "require-corp", "same-origin"]);
    for (const p of ["/copies/A%20db/secret.txt", "/copies/A%20db/s1.zarr/..%2F..%2Fsecret.txt", "/copies/A%20db/s1.zarr/%2E%2E/%2E%2E/secret.txt",
      "/..%2Foutside.txt", "/copies/A%20db/s1.zarr/0%2F..%2F..%2F..%2Fsecret.txt", "/copies/..%2F..%2Foutside.txt/x.zarr/y", "/copies/A%20db/s1.zarr/0", "/nothing"]) {
      const r = await get(p);
      assert(r.status === 404, `${p} gave ${r.status}: ${r.body}`);
    }
    // A write to a working copy: refused by the core, as every change not from the page with its key (the table of
    // addresses); from the page with its key, refused by the database module: only reading is served.
    for (const m of ["PUT", "POST", "DELETE"]) assertEquals((await get("/copies/A%20db/s1.zarr/zarr.json", m)).status, 403);
    assertEquals(await Deno.readTextFile(`${dbs}/A db/SlicerAlbula-Zarr/s1.zarr/zarr.json`), "{}");
    // Links that lead out: a file in a copy linked to a file outside, and a database folder that is a link to elsewhere.
    await Deno.symlink(`${tmp}/outside.txt`, `${dbs}/A db/SlicerAlbula-Zarr/s1.zarr/linked.json`);
    await Deno.mkdir(`${tmp}/elsewhere/SlicerAlbula-Zarr/s2.zarr`, { recursive: true });
    createRecord(`${tmp}/elsewhere/albula.sqlite`).close();
    await Deno.writeTextFile(`${tmp}/elsewhere/SlicerAlbula-Zarr/s2.zarr/zarr.json`, "not served");
    await Deno.symlink(`${tmp}/elsewhere`, `${dbs}/Linked db`);
    await Deno.symlink(`${tmp}/outside.txt`, `${page}/linked.html`);
    for (const p of ["/copies/A%20db/s1.zarr/linked.json", "/copies/Linked%20db/s2.zarr/zarr.json", "/linked.html"]) {
      const r = await get(p);
      assertEquals(r.status, 404, `${p} was served through a link: ${r.body}`);
    }
    // Only requests addressed to this server by its own name.
    const other = await h(new Request("http://attacker.example/copies/A%20db/s1.zarr/zarr.json"));
    assertEquals(other.status, 403);
    // The frame's pictures (step 3a): the one folder of the page, served at any depth, a picture with no scripts; no
    // other folder of the page, and no climbing out of the pictures.
    await Deno.mkdir(`${page}/pictures/Dark`, { recursive: true });
    await Deno.writeTextFile(`${page}/pictures/Dark/a.svg`, "<svg/>");
    await Deno.mkdir(`${page}/other`);
    await Deno.writeTextFile(`${page}/other/b.svg`, "<svg/>");
    const pic = await h(new Request("http://127.0.0.1/pictures/Dark/a.svg"));
    assertEquals(pic.status, 200);
    assertEquals(pic.headers.get("content-type"), "image/svg+xml");
    assert(pic.headers.get("content-security-policy")?.includes("default-src 'none'"), "a picture is served without a no-scripts rule");
    await pic.body?.cancel();
    for (const p of ["/other/b.svg", "/pictures/..%2Findex.html", "/pictures/%2E%2E/%2E%2E/outside.txt", "/pictures/Dark/..%2F..%2F..%2Foutside.txt"]) {
      const r = await get(p);
      assertEquals(r.status, 404, `${p} gave ${r.status}: ${r.body}`);
    }
    // Choosing the current database (step 3a): only from this app's own page, only a database on the list, kept by the
    // function given (the settings in the app).
    const kept: string[] = [];
    const KEY2 = newPageKey();
    const h2 = letIn(handler(page, dbs, ["127.0.0.1:8790"], { key: KEY2 }, async (c) => { if (c.current) kept.push(c.current); }), KEY2);
    await Deno.mkdir(`${dbs}/B db`);
    createRecord(`${dbs}/B db/albula.sqlite`).close();
    // The page's key, read from the page as the page reads it (core/page-key.ts).
    const key = /content="([^"]+)"/.exec(await (await h2(new Request("http://127.0.0.1:8790/"))).text())![1];
    const choose = (name: unknown, origin?: string, k = key) => h2(new Request("http://127.0.0.1:8790/api/databases/current", {
      method: "POST", body: JSON.stringify({ name }), headers: { ...(origin ? { origin } : {}), ...(k ? { "x-albula-key": k } : {}) } }));
    assertEquals((await choose("B db")).status, 403);
    assertEquals((await choose("B db", "http://attacker.example")).status, 403);
    // The page's own origin is not enough without the key, or with another key (one character changed, or cut short).
    assertEquals((await choose("B db", "http://127.0.0.1:8790", "")).status, 403);
    assertEquals((await choose("B db", "http://127.0.0.1:8790", key.slice(0, -1) + (key.endsWith("A") ? "B" : "A"))).status, 403);
    assertEquals((await choose("B db", "http://127.0.0.1:8790", key.slice(0, -1))).status, 403);
    assertEquals((await choose("No such db", "http://127.0.0.1:8790")).status, 404);
    assertEquals((await choose(42, "http://127.0.0.1:8790")).status, 404);
    assertEquals(kept, []);
    const ok = await choose("B db", "http://127.0.0.1:8790");
    assertEquals([ok.status, await ok.json()], [200, { ok: true, current: "B db" }]);
    assertEquals(kept, ["B db"]);
    const list = await (await h2(new Request("http://127.0.0.1:8790/api/databases"))).json() as { name: string; current: boolean }[];
    assertEquals(list.filter((d) => d.current).map((d) => d.name), ["B db"]);
    // THE DATABASE MODULE'S ONE STATE: the server's start (startOn, as server.ts starts) gives the background work and
    // the answers the same object, and a change through the answers is seen by the background work (completeness review
    // 2026-11-16, finding 9; critic sixth round, finding 4: the earlier test passed on the code before the fix).
    let seen: { current?: string } | undefined;
    const started = startOn({ top: dbs, keep: async () => {} }, (s) => { seen = s; return async () => {}; });
    const KEY3 = newPageKey();
    const h3 = letIn(started.handler(page, ["127.0.0.1:8790"], { key: KEY3 }), KEY3);
    const set = await h3(new Request("http://127.0.0.1:8790/api/databases/current", { method: "POST", body: JSON.stringify({ name: "A db" }), headers: { origin: "http://127.0.0.1:8790", "x-albula-key": KEY3 } }));
    assertEquals([set.status, seen?.current], [200, "A db"]);
  } finally {
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: the database module's answers -- the list, a study's series, and opening a series only from the app's own page", async () => {
  const fixture = Deno.env.get("ALBULA_VERSION1_FIXTURE");
  if (!fixture) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const tmp = await Deno.makeTempDir({ prefix: "albula server api " });
  try {
    const dbs = `${tmp}/databases`, page = `${tmp}/page`;
    await Deno.mkdir(dbs);
    await Deno.mkdir(page);
    for (const n of ["Test Data", "provenance.sqlite"]) {
      assert((await new Deno.Command("cp", { args: ["-cR", `${fixture}/${n}`, `${dbs}/`] }).output()).success);
    }
    const { moveAll } = await import("./database/server/move.ts");
    await moveAll(dbs);
    await remakeAllCopies(dbs); // converter 2: the fixture's copies remade (database/server/current-copies.testing.ts)
    // A stand-in for the Mac's Trash: what the page's delete sends there is listed and removed, never put in the real one.
    const trashed: string[] = [];
    const KEY = "the-key-of-this-test";
    const h = letIn(handler(page, dbs, ["127.0.0.1:1"], { key: KEY, trash: async (p) => { trashed.push(p); await Deno.remove(p, { recursive: true }); } }), KEY);
    const call = async (path: string, init: RequestInit = {}) => {
      const r = await h(new Request(`http://127.0.0.1:1${path}`, init));
      return { status: r.status, body: await r.json() };
    };
    assertEquals((await call("/api/databases/")).status, 200, "with a trailing slash, as the page asks");
    const list = await call("/api/databases");
    assertEquals(list.status, 200);
    assertEquals(list.body.map((d: { name: string; current: boolean }) => [d.name, d.current]), [["Test Data", true]]);
    const studies = (await call("/api/databases/Test%20Data/studies")).body as { uid: string; series: number }[];
    assertEquals(studies.length, 1);
    const series = (await call(`/api/databases/Test%20Data/series?study=${studies[0].uid}`)).body as { uid: string; copy: number | null; modality: string }[];
    assertEquals(series.length, studies[0].series);
    const scan = series.find((s) => s.copy === 1)!;
    assert(scan, "the study has a series with a working copy");
    // Opening writes (it may make a copy), so only from this server's own page.
    assertEquals((await call(`/api/databases/Test%20Data/open/${scan.uid}`, { method: "POST" })).status, 403);
    assertEquals((await call(`/api/databases/Test%20Data/open/${scan.uid}`, { method: "POST", headers: { origin: "http://elsewhere.example" } })).status, 403);
    const opened = await call(`/api/databases/Test%20Data/open/${scan.uid}`, { method: "POST", headers: { origin: "http://127.0.0.1:1", "x-albula-key": KEY } });
    assertEquals(opened, { status: 200, body: { ok: true, copy: `copies/Test%20Data/${scan.uid}.zarr/` } });
    const r = await h(new Request(`http://127.0.0.1:1/${opened.body.copy}zarr.json`));
    assertEquals(r.status, 200);
    assertEquals(JSON.parse(await r.text()).attributes.albula.seriesInstanceUID, scan.uid);
    // A segmentation is not a scan: refused in plain words, nothing made.
    const seg = series.find((s) => s.modality === "SEG");
    if (seg) {
      const no = await call(`/api/databases/Test%20Data/open/${seg.uid}`, { method: "POST", headers: { origin: "http://127.0.0.1:1", "x-albula-key": KEY } });
      assertEquals(no.status, 422);
      assert(/not a scan/.test(no.body.why), no.body.why);
    }
    assertEquals((await call("/api/databases/Nothing/series?study=x")).status, 404);
    // The database window's one read (step 3a): every series with its patient and study, as the lists give them.
    const b = (await call("/api/databases/Test%20Data/browse")).body as { series: { uid: string; study: string; patient_id: string; images: number; frames: number | null }[]; cohorts: unknown[] };
    assertEquals(b.series.map((s) => s.uid).sort(), series.map((s) => s.uid).sort());
    assert(b.series.every((s) => s.study === studies[0].uid && typeof s.patient_id === "string"));
    assertEquals(b.series.find((s) => s.uid === scan.uid)!.frames! >= 1, true);
    // THE UNSAVED WORK THROUGH THE ROUTE, with a time as the window writes it now, local with its offset (critic 2026-11-21,
    // local time, finding 1: the route wanted UTC's "Z" and refused every keep); an old UTC one is taken too; junk refused.
    const sc = (b as unknown as { scenes?: { uid: string }[] }).scenes?.[0];
    assert(sc, "the fixture holds a scene");
    const keep = (capturedAt: string, n: number) => call(`/api/databases/Test%20Data/scene/${sc.uid}/work`, { method: "POST",
      headers: { origin: "http://127.0.0.1:1", "x-albula-key": KEY }, body: JSON.stringify({ document: { mrson: 0, nodes: {}, changed: n }, capturedAt }) });
    const local = await keep(localStamp(new Date(Date.now() + 60_000)), 1);
    assert(local.status === 200 && local.body.ok && "at" in local.body, JSON.stringify(local));
    const utc = await keep(new Date(Date.now() + 120_000).toISOString(), 2);
    assert(utc.status === 200 && utc.body.ok, JSON.stringify(utc));
    assertEquals((await keep("yesterday", 3)).status, 400);
    // What a series is, in plain words, from its name and its first file's header.
    const words = await call(`/api/databases/Test%20Data/explain/${scan.uid}`);
    assertEquals(words.status, 200);
    assert(typeof words.body.text === "string" && words.body.text.length > 20, JSON.stringify(words.body));
    assertEquals((await call("/api/databases/Test%20Data/explain/1.2.3")).status, 404);
    // What changes a database, only from this server's own page; nothing changed when refused.
    const own = { origin: "http://127.0.0.1:1", "content-type": "application/json", "x-albula-key": KEY };
    for (const [what, body] of [["cohort", { name: "Pilot", add: [{ level: "study", uid: studies[0].uid }] }], ["collection", { series: [scan.uid], value: "Mine" }],
      ["delete", { series: [scan.uid] }]] as const) {
      for (const headers of [{}, { origin: "http://elsewhere.example" }] as Record<string, string>[]) {
        assertEquals((await call(`/api/databases/Test%20Data/${what}`, { method: "POST", body: JSON.stringify(body), headers })).status, 403, what);
      }
    }
    assertEquals((await call("/api/databases/Test%20Data/browse")).body.cohorts, []);
    assertEquals((await call("/api/databases/Test%20Data/cohort", { method: "POST", body: JSON.stringify({ name: "Pilot", add: [{ level: "study", uid: studies[0].uid }] }), headers: own })).status, 200);
    assertEquals((await call("/api/databases/Test%20Data/collection", { method: "POST", body: JSON.stringify({ series: [scan.uid], value: "Mine" }), headers: own })).status, 200);
    const b2 = (await call("/api/databases/Test%20Data/browse")).body as { cohorts: { name: string; studies: string[] }[]; attributes: { uid: string; key: string; value: string; source: string }[] };
    assertEquals(b2.cohorts.map((c) => [c.name, c.studies]), [["Pilot", [studies[0].uid]]]);
    assertEquals(b2.attributes.filter((a) => a.key === "collection").map((a) => [a.uid, a.value, a.source]), [[scan.uid, "Mine", "user"]]);
    assertEquals((await call("/api/databases/Test%20Data/cohort", { method: "POST", body: JSON.stringify({ name: "Pilot", delete: true }), headers: own })).status, 200);
    assertEquals((await call("/api/databases/Test%20Data/browse")).body.cohorts, []);
    // Deleting from the app's own page (critic 2026-11-13: tested only for refusal): a series a scene names is refused in
    // plain words and nothing goes; one no scene names goes, its files to the Trash (here the stand-in), the rest stays.
    // In this test database the scan and its segmentation are named by its scene, so what goes is the third series:
    // version 1's DICOM copy of that scene ("Scene: …", one file in SlicerAlbula-Scenes; the scene itself is in the record
    // file and stays). Whether the database window should offer those copies at all is for the scenes step
    // (TRACKING-LIST.md, step 3a findings).
    assertEquals(trashed, [], "the refusals above sent something to the Trash");
    const answers: { uid: string; status: number; body: { ok: boolean; why?: string; deleted?: { series: number; images: number } } }[] = [];
    for (const s of series) {
      const r = await call("/api/databases/Test%20Data/delete", { method: "POST", body: JSON.stringify({ series: [s.uid] }), headers: own });
      answers.push({ uid: s.uid, ...r });
      if (r.status === 200) break;
    }
    const gone = answers.find((a) => a.status === 200);
    assert(gone, `nothing could be deleted: ${JSON.stringify(answers.map((a) => a.body.why))}`);
    for (const a of answers.filter((x) => x !== gone)) assert(a.status === 409 && /scene/.test(a.body.why ?? ""), JSON.stringify(a));
    assertEquals([gone.body.ok, gone.body.deleted!.series], [true, 1]);
    const real = await Deno.realPath(`${dbs}/Test Data`);
    assert(trashed.length > 0 && trashed.every((p) => p.startsWith(`${real}/`)), JSON.stringify(trashed));
    const left = (await call("/api/databases/Test%20Data/browse")).body.series.map((s: { uid: string }) => s.uid).sort();
    assertEquals(left, series.map((s) => s.uid).filter((u) => u !== gone.uid).sort());
  } finally {
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: Files… -- dropped files taken in: a DICOM series and an NRRD only looked at open from the scratch place; added to a database, nothing twice; only from the app's own page", async () => {
  const fixture = Deno.env.get("ALBULA_VERSION1_FIXTURE");
  if (!fixture) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const tmp = await Deno.makeTempDir({ prefix: "albula server files " });
  const settingsBefore = Deno.env.get("ALBULA_SETTINGS_DIR"), scratchBefore = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${tmp}/settings`); // never the real settings
  Deno.env.set("ALBULA_SCRATCH_DIR", `${tmp}/scratch`); // never a running server's scratch places
  try {
    const dbs = `${tmp}/databases`, page = `${tmp}/page`;
    await Deno.mkdir(dbs);
    await Deno.mkdir(page);
    for (const n of ["Test Data", "provenance.sqlite"]) assert((await new Deno.Command("cp", { args: ["-cR", `${fixture}/${n}`, `${dbs}/`] }).output()).success);
    const { moveAll } = await import("./database/server/move.ts");
    await moveAll(dbs);
    await remakeAllCopies(dbs); // converter 2: the fixture's copies remade (database/server/current-copies.testing.ts)
    const KEY = "the-key-of-this-test";
    const raw = handler(page, dbs, ["127.0.0.1:1"], { key: KEY });
    const h = letIn(raw, KEY);
    const own = { origin: "http://127.0.0.1:1", "x-albula-key": KEY };
    const call = async (path: string, init: RequestInit = {}) => {
      const r = await h(new Request(`http://127.0.0.1:1${path}`, init));
      return { status: r.status, body: await r.json() };
    };
    // Dropped: the MR series' 250 files (as a drop sends them, one by one) and a public NRRD (OpenNeuro ds001226).
    const series = "2.25.242078663563792927835791768164";
    const { openRecord } = await import("./database/server/record.ts");
    const rec = openRecord(`${dbs}/Test Data`);
    const dicomFiles = (rec.prepare("SELECT file FROM images WHERE series = ?").all(series) as { file: string }[]).map((r) => `${dbs}/Test Data/${r.file}`);
    rec.close();
    assertEquals(dicomFiles.length, 250);
    const nrrd = Deno.env.get("ALBULA_VOLUME_FILE_SAMPLE");
    if (!nrrd) throw new Error("ALBULA_VOLUME_FILE_SAMPLE is not set: an NRRD file for the tests (the build gives it).");
    // A read does not make the scratch place (critic 2026-11-13 night, finding 10).
    const before = await h(new Request("http://127.0.0.1:1/api/databases/~scratch/patients"));
    assert(before.status >= 400, `a read of the scratch place before it exists gave ${before.status}`);
    await before.body?.cancel();
    assertEquals(await Array.fromAsync(Deno.readDir(`${tmp}/scratch`)).catch(() => []), [], "a read made the scratch place");
    assertEquals((await call("/api/files/upload?name=x.dcm", { method: "POST", body: "x" })).status, 403, "an upload from elsewhere");
    const tokens: string[] = [];
    for (const f of [...dicomFiles, nrrd]) {
      const up = await call(`/api/files/upload?name=${encodeURIComponent(f.split("/").pop()!)}`, { method: "POST", body: await Deno.readFile(f), headers: own });
      assertEquals(up.status, 200, JSON.stringify(up.body));
      tokens.push(up.body.token);
    }
    assertEquals((await call("/api/files/take-in", { method: "POST", body: JSON.stringify({ tokens }) })).status, 403);
    assertEquals((await call("/api/files/take-in", { method: "POST", body: JSON.stringify({ tokens: ["not-a-token"] }), headers: own })).body.problems.length, 1);
    // First a look: what was chosen, nothing done (the page asks only what applies).
    assertEquals((await call("/api/files/look", { method: "POST", body: JSON.stringify({ tokens }) })).status, 403);
    const seen = await call("/api/files/look", { method: "POST", body: JSON.stringify({ tokens }), headers: own });
    assertEquals([seen.body.dicom, seen.body.volumeFiles, seen.body.databases, seen.body.packages], [250, 1, [], []]);
    // Only looked at: into the scratch place, the files named where they are (nothing of them copied).
    const looked = await call("/api/files/take-in", { method: "POST", body: JSON.stringify({ tokens }), headers: own });
    assertEquals(looked.status, 200, JSON.stringify(looked.body));
    assertEquals(looked.body.series.map((s: { database: string; uid: string }) => [s.database, s.uid]), [["~scratch", series]]);
    assertEquals(looked.body.volumes.length, 1);
    assertEquals(looked.body.problems, []);
    const opened = await call(`/api/databases/~scratch/open/${series}`, { method: "POST", headers: own });
    assertEquals(opened.status, 200, JSON.stringify(opened.body));
    for (const path of [`/${opened.body.copy}zarr.json`, `/copies/~scratch/${looked.body.volumes[0].uid}.zarr/zarr.json`]) {
      const r = await h(new Request(`http://127.0.0.1:1${path}`));
      assertEquals(r.status, 200, path);
      await r.body?.cancel();
    }
    const { scratchFolder } = await import("./database/server/scratch.ts");
    const scr = await scratchFolder();
    // In the scratch folder (the Mac's temporary folder when not redirected), nothing of it in the settings folder.
    assert(scr.startsWith(`${tmp}/scratch/scratch-`), scr);
    const inSettings = await Array.fromAsync(Deno.readDir(`${tmp}/settings`)).catch(() => []); // not made yet: nothing there
    assertEquals(inSettings.filter((e) => e.name.startsWith("scratch-")), []);
    const named = openRecord(scr);
    const filesThere = (named.prepare("SELECT file FROM images WHERE series = ?").all(series) as { file: string }[]).map((r) => r.file);
    named.close();
    assertEquals(filesThere.length, 250);
    assert(filesThere.every((f) => f.startsWith(`${scr}/uploads/`)), `copied rather than named in place: ${filesThere[0]}`);
    // Looked at again: the series is listed again, as one already there.
    const again = await call("/api/files/take-in", { method: "POST", body: JSON.stringify({ tokens: tokens.slice(0, -1) }), headers: own });
    assertEquals(again.body.series.map((x: { uid: string }) => x.uid), [series]);
    // Two openings of one series at once are one (a copy is never made twice).
    const { openSeries } = await import("./database/server/database.ts");
    assert(openSeries(scr, series) === openSeries(scr, series));
    // The scratch place is not a database on the list.
    assertEquals((await call("/api/databases")).body.map((d: { name: string }) => d.name), ["Test Data"]);
    // Also added to Test Data, which holds these images already: nothing is copied twice.
    const added = await call("/api/files/take-in", { method: "POST", body: JSON.stringify({ tokens: tokens.slice(0, -1), addTo: "Test Data" }), headers: own });
    assertEquals(added.status, 200, JSON.stringify(added.body));
    assertEquals([added.body.series.length, added.body.imported.series.length, added.body.imported.already, added.body.into], [1, 0, 250, "Test Data"]);
    // A database folder is taken in only on the person's answer, by a chosen folder's token: refused from elsewhere, and
    // an upload's token (a file) is no folder.
    assertEquals((await call("/api/files/take-database", { method: "POST", body: JSON.stringify({ token: tokens[0], move: false }) })).status, 403);
    const notFolder = await call("/api/files/take-database", { method: "POST", body: JSON.stringify({ token: tokens[0], move: false }), headers: own });
    assertEquals([notFolder.status, notFolder.body.ok], [409, false]);
    // Taken in (critic 2026-11-13: "a database folder taken in through the server", untested). A version 1 database
    // elsewhere on the disk, chosen (the open panel stood in for: `remember` is what the panel calls), looked at (its size
    // against the free space, not yet a database), copied in on the answer "copy", and then on the list. The settings
    // name this test's databases folder first, so nothing is brought into the real one.
    const { writeDatabaseSettings } = await import("./database/server/settings.ts");
    await writeDatabaseSettings({ databases: dbs });
    const { remember } = await import("./load-save/server/take-in.ts");
    await Deno.mkdir(`${tmp}/elsewhere`);
    assert((await new Deno.Command("cp", { args: ["-cR", `${fixture}/Test Data`, `${tmp}/elsewhere/Brought In`] }).output()).success);
    const chosenFolder = await remember(`${tmp}/elsewhere/Brought In`);
    assert(chosenFolder.folder);
    const lookedAt = await call("/api/files/look", { method: "POST", body: JSON.stringify({ tokens: [chosenFolder.token] }), headers: own });
    assertEquals(lookedAt.body.databases.length, 1, JSON.stringify(lookedAt.body));
    const [d] = lookedAt.body.databases as { token: string; name: string; bytes: number; free: number; listedAs: string | null; from: string; to: string }[];
    assertEquals([d.token, d.name, d.listedAs, lookedAt.body.dicom], [chosenFolder.token, "Brought In", null, 0]);
    // Where it is and where it would go, for the question (Ron, 2026-11-14: "show both paths").
    assertEquals([d.from, d.to], [`${tmp}/elsewhere/Brought In`, `${dbs}/Brought In`]);
    assert(d.bytes > 1e6 && d.free > d.bytes, JSON.stringify(d));
    const taken = await call("/api/files/take-database", { method: "POST", body: JSON.stringify({ token: chosenFolder.token, move: false }), headers: own });
    assertEquals(taken, { status: 200, body: { ok: true, name: "Brought In", originalStays: false } });
    assertEquals((await call("/api/databases")).body.map((x: { name: string }) => x.name).sort(), ["Brought In", "Test Data"]);
    const { SLICER_CATALOG } = await import("./database/server/move.ts");
    assert(await Deno.stat(`${tmp}/elsewhere/Brought In/${SLICER_CATALOG}`).then(() => true, () => false), "a copy was asked: the original stays");
    // One already on the list is not taken in again.
    const listed = await remember(`${dbs}/Test Data`);
    const twice = await call("/api/files/take-database", { method: "POST", body: JSON.stringify({ token: listed.token, move: false }), headers: own });
    assertEquals([twice.status, twice.body.ok, /already a database/.test(twice.body.why)], [409, false, true]);
    // The log, only from the app's own page, into the settings folder's log (core/server/log.ts).
    assertEquals((await h(new Request("http://127.0.0.1:1/_log", { method: "POST", body: "from elsewhere" }))).status, 403);
    assertEquals((await h(new Request("http://127.0.0.1:1/_log", { method: "POST", body: "a line\u0007", headers: own }))).status, 204);
    assertEquals((await readSession("current"))?.at(-1), { t: (await readSession("current"))!.at(-1)!.t, kind: "message", text: "a line " });
    // The server opens no links (the page does, in the browser; programs.ts says why), even for its own page with its key.
    for (const method of ["GET", "POST"]) {
      const r = await h(new Request("http://127.0.0.1:1/_open?url=https://example.org/", { method, headers: own }));
      assert([404, 405].includes(r.status), `${method} /_open gave ${r.status}`);
      await r.body?.cancel();
    }
    // A page opened before the key changed (its cookie and its key both older): told to use the start link (critic
    // 2026-11-13 night, finding 7, as it stands with the start link).
    const old = await raw(new Request(`http://127.0.0.1:1/${await doorOf("an-older-key")}/api/files/take-in`, { method: "POST", body: JSON.stringify({ tokens: [] }), headers: { ...own, "x-albula-key": "an-older-key", cookie: "albula-key-1=an-older-key" } }));
    assertEquals([old.status, (await old.json()).error], [403, START_WORDS]);
    const { dropScratch } = await import("./database/server/scratch.ts");
    await dropScratch();
    assertEquals([...Deno.readDirSync(`${tmp}/scratch`)].filter((e) => e.name.startsWith("scratch-")).length, 0);
    // A scratch place left by a server that is gone (not touched for ten minutes) is removed at the next start; one in use
    // stays. Both are made here, in the test's own settings folder.
    const { clearScratchLeftovers } = await import("./database/server/scratch.ts");
    await Deno.mkdir(`${tmp}/scratch/scratch-1-old`);
    await Deno.writeTextFile(`${tmp}/scratch/scratch-1-old/alive`, "x");
    await Deno.utime(`${tmp}/scratch/scratch-1-old/alive`, new Date(Date.now() - 3600_000), new Date(Date.now() - 3600_000));
    await Deno.mkdir(`${tmp}/scratch/scratch-2-live`);
    await Deno.writeTextFile(`${tmp}/scratch/scratch-2-live/alive`, "x");
    assertEquals(await clearScratchLeftovers(), 1);
    assertEquals([...Deno.readDirSync(`${tmp}/scratch`)].filter((e) => e.name.startsWith("scratch-")).map((e) => e.name), ["scratch-2-live"]);
  } finally {
    if (settingsBefore === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", settingsBefore);
    if (scratchBefore === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR");
    else Deno.env.set("ALBULA_SCRATCH_DIR", scratchBefore);
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: the start link lets a browser in; nothing is served to one not let in", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula server start " });
  const settingsBefore = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${tmp}/settings`); // the log line below: never into the real settings
  try {
    const page = `${tmp}/page`, dbs = `${tmp}/databases`;
    await Deno.mkdir(page);
    await Deno.writeTextFile(`${page}/index.html`, "<head></head><p>page</p>");
    await Deno.mkdir(`${page}/manual`);
    await Deno.writeTextFile(`${page}/manual/ai-segmentations.html`, "<p>the manual's page</p>");
    await Deno.mkdir(`${dbs}/A db/SlicerAlbula-Zarr/s1.zarr`, { recursive: true });
    await Deno.writeTextFile(`${dbs}/A db/SlicerAlbula-Zarr/s1.zarr/zarr.json`, "{}");
    createRecord(`${dbs}/A db/albula.sqlite`).close();
    const KEY = newPageKey();
    const h = handler(page, dbs, ["127.0.0.1:8790", "localhost:8790"], { key: KEY });
    const at = (path: string, init: RequestInit = {}) => h(new Request(`http://127.0.0.1:8790${path}`, init));
    // Through the door: the secret part of the address, made from this start's key (Ron, 2026-11-15).
    const D = await doorOf(KEY);
    const inDoor = (path: string, init: RequestInit = {}) => at(`/${D}${path}`, init);
    // One name for the browser: localhost goes on to 127.0.0.1, the address kept (critic 2026-11-14, finding 7).
    const local = await h(new Request(`http://localhost:8790/${D}/?key=${KEY}&loads=2`));
    assertEquals([local.status, local.headers.get("location")], [307, `http://127.0.0.1:8790/${D}/?key=${KEY}&loads=2`]);
    // Any address a browser opens gets the words as a page, not as JSON (finding 6).
    const opened = await at("/api/databases", { headers: { accept: "text/html,application/xhtml+xml,*/*" } });
    assertEquals([opened.status, opened.headers.get("content-type")], [403, "text/html; charset=utf-8"]);
    await opened.body?.cancel();
    // Not let in: the page, a file of it, a read, a copy, the log -- all refused; the page's address gets the words, as
    // a page that runs nothing, and never the key.
    const plain = await at("/");
    const words = await plain.text();
    assertEquals(plain.status, 403);
    assert(words.includes(START_WORDS) && !words.includes(KEY), words);
    assert(plain.headers.get("content-security-policy")?.includes("default-src 'none'"));
    for (const p of ["/index.html", "/api/databases", "/copies/A%20db/s1.zarr/zarr.json"]) {
      for (const r of [await at(p), await inDoor(p)]) {
        assertEquals(r.status, 403, p);
        assertEquals((await r.json()).error, START_WORDS);
      }
    }
    assertEquals((await at("/_log", { method: "POST", body: "x", headers: { origin: "http://127.0.0.1:8790" } })).status, 403);
    assertEquals((await inDoor("/_log", { method: "POST", body: "x", headers: { origin: "http://127.0.0.1:8790" } })).status, 403);
    // A wrong key in the link, or the right key in a cookie of another port: still not let in.
    const wrong = await inDoor(`/?key=${KEY.slice(0, -1)}${KEY.endsWith("A") ? "B" : "A"}`);
    assertEquals(wrong.status, 403);
    assert(!wrong.headers.has("set-cookie"));
    await wrong.body?.cancel();
    const otherPort = await inDoor("/", { headers: { cookie: `albula-key-8791=${KEY}` } });
    assertEquals(otherPort.status, 403);
    await otherPort.body?.cancel();
    // The right key without the door: refused, no cookie (the door is part of the start link).
    const noDoor = await at(`/?key=${KEY}`);
    assertEquals(noDoor.status, 403);
    assert(!noDoor.headers.has("set-cookie"));
    await noDoor.body?.cancel();
    // The door without its last "/": on to it.
    const bare = await at(`/${D}?loads=1`);
    assertEquals([bare.status, bare.headers.get("location")], [308, `/${D}/?loads=1`]);
    // The start link: the cookie (no page script reads it, named by the port, for the door only, until the browser
    // closes), then on to the door's address.
    const start = await inDoor(`/?key=${KEY}`);
    assertEquals([start.status, start.headers.get("location")], [303, `/${D}/`]);
    const asking = await inDoor(`/?loads=3&key=${KEY}&series=x`);
    assertEquals(asking.headers.get("location"), `/${D}/?loads=3&series=x`, "what the address asks for besides the key stays");
    const cookie = start.headers.get("set-cookie") ?? "";
    assert(cookie.startsWith(`albula-key-8790=${KEY};`) && /HttpOnly/.test(cookie) && /SameSite=Lax/.test(cookie) && cookie.includes(`Path=/${D}/;`) && !/Max-Age/.test(cookie), cookie);
    // THE MANUAL (MANUAL.md; Ron, 2026-11-23, 03:23): not to a browser not let in; the start link at a manual page lets the
    // browser in and goes on to that page, without the key; a wrong key there refused; only manual pages take the key.
    for (const r of [await inDoor("/manual/ai-segmentations.html"), await inDoor("/manual/ai-segmentations.html", { headers: { accept: "text/html" } })]) { assertEquals(r.status, 403); await r.body?.cancel(); }
    const toManual = await inDoor(`/manual/ai-segmentations.html?key=${KEY}`);
    assertEquals([toManual.status, toManual.headers.get("location")], [303, `/${D}/manual/ai-segmentations.html`]);
    assert((toManual.headers.get("set-cookie") ?? "").startsWith(`albula-key-8790=${KEY};`) && (toManual.headers.get("set-cookie") ?? "").includes(`Path=/${D}/;`));
    const wrongManual = await inDoor(`/manual/ai-segmentations.html?key=${KEY.slice(0, -1)}${KEY.endsWith("A") ? "B" : "A"}`);
    assertEquals(wrongManual.status, 403);
    assert(!wrongManual.headers.has("set-cookie"));
    await wrongManual.body?.cancel();
    // (A "../" is resolved by the URL before the door sees it; these reach the door as written: the manual's critic,
    // finding 8.)
    for (const p of [`/api/databases?key=${KEY}`, `/manual/x.json?key=${KEY}`, `/manual/a/b.html?key=${KEY}`, `/manual/%2e%2e%2findex.html?key=${KEY}`, `/manual/X.html?key=${KEY}`, `/manualx/a.html?key=${KEY}`]) {
      const r = await inDoor(p);
      assert(!r.headers.has("set-cookie"), p);
      await r.body?.cancel();
    }
    // Let in: the page with its key, the reads, a copy.
    const sent = { cookie: `other=1; albula-key-8790=${KEY}` };
    const manualNow = await inDoor("/manual/ai-segmentations.html", { headers: sent });
    assertEquals([manualNow.status, await manualNow.text()], [200, "<p>the manual's page</p>"]);
    const pageNow = await inDoor("/", { headers: sent });
    assertEquals([pageNow.status, await pageNow.text()], [200, `<head><meta name="albula-key" content="${KEY}"></head><p>page</p>`]);
    assertEquals((await inDoor("/api/databases", { headers: sent })).status, 200);
    assertEquals(await (await inDoor("/copies/A%20db/s1.zarr/zarr.json", { headers: sent })).text(), "{}");
    // The key itself is not enough outside the door, nor under another start's door (the other-port gap: a request
    // that does not name the door would not carry the cookie in a browser; here it is refused even with it).
    for (const p of ["/", "/api/databases", `/${await doorOf(newPageKey())}/api/databases`]) {
      const r = await at(p, { headers: sent });
      assertEquals(r.status, 403, p);
      await r.body?.cancel();
    }
    // Let in is not enough to change something: that still needs the page's own origin and key.
    assertEquals((await inDoor("/_log", { method: "POST", body: "x", headers: sent })).status, 403);
    assertEquals((await inDoor("/_log", { method: "POST", body: "x", headers: { ...sent, origin: "http://127.0.0.1:8790", "x-albula-key": KEY } })).status, 204);
    assertEquals((await readSession("current"))?.at(-1)?.text, "x");
  } finally {
    if (settingsBefore === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", settingsBefore);
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: a new key at every start, kept for this start where only this user can read it", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula server key " });
  try {
    const a = await startKey(`${tmp}/settings`, 8790), b = await startKey(`${tmp}/settings`, 8790);
    assert(a !== b && /^[A-Za-z0-9_-]{43}$/.test(b), "a new key at every start");
    assertEquals((await Deno.readTextFile(`${tmp}/settings/page.key`)).trim(), b);
    const start = await Deno.readTextFile(`${tmp}/settings/start.html`);
    assert(start.includes(`url=${await startLink(8790, b)}"`) && start.includes(`/${await doorOf(b)}/?key=`) && !start.includes(a), start);
    assert((await doorOf(a)) !== (await doorOf(b)) && /^[A-Za-z0-9_-]{22}$/.test(await doorOf(b)), "a new door with every key");
    for (const f of ["page.key", "start.html"]) assertEquals((await Deno.stat(`${tmp}/settings/${f}`)).mode! & 0o077, 0, `${f} readable by others`);
  } finally {
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: Manage databases -- listed, made, described, switched off and on, checked, its daily copies, taken off the list and to the Trash; only from the app's own page", async () => {
  const fixture = Deno.env.get("ALBULA_VERSION1_FIXTURE");
  if (!fixture) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const tmp = await Deno.makeTempDir({ prefix: "albula server manage " });
  const settingsBefore = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${tmp}/settings`); // never the real settings
  try {
    const dbs = `${tmp}/databases`, page = `${tmp}/page`;
    await Deno.mkdir(dbs);
    await Deno.mkdir(page);
    for (const n of ["Test Data", "provenance.sqlite"]) assert((await new Deno.Command("cp", { args: ["-cR", `${fixture}/${n}`, `${dbs}/`] }).output()).success);
    const { moveAll } = await import("./database/server/move.ts");
    await moveAll(dbs);
    await remakeAllCopies(dbs); // converter 2: the fixture's copies remade (database/server/current-copies.testing.ts)
    const { writeDatabaseSettings } = await import("./database/server/settings.ts");
    await writeDatabaseSettings({ databases: dbs });
    const trashed: string[] = [];
    const KEY = newPageKey();
    const h = letIn(handler(page, dbs, ["127.0.0.1:1"], { key: KEY, trash: async (p) => { trashed.push(p); await Deno.remove(p, { recursive: true }); } }), KEY);
    const own = { origin: "http://127.0.0.1:1", "content-type": "application/json", "x-albula-key": KEY };
    const call = async (path: string, body?: unknown, headers: Record<string, string> = own) => {
      const r = await h(new Request(`http://127.0.0.1:1/api/manage${path}`, body === undefined ? {} : { method: "POST", body: JSON.stringify(body), headers }));
      return { status: r.status, body: await r.json() };
    };
    const list = async () => (await call("")).body as { folder: string; databases: { name: string; inUse: boolean; description?: { name: string; holds?: string } }[] };
    assertEquals((await list()).databases.map((d) => [d.name, d.inUse]), [["Test Data", true]]);
    // Without the page's own origin and key: refused, nothing made.
    assertEquals((await call("/new", { description: { name: "Mine" } }, { "content-type": "application/json" })).status, 403);
    assertEquals((await list()).databases.length, 1);
    // A new database, in the databases folder, with its description; then described again.
    const made = await call("/new", { description: { name: "Mine", holds: "Two scans of a phantom", patientData: false } });
    assertEquals([made.status, made.body.ok, made.body.name], [200, true, "Mine"]);
    assert((await Deno.stat(`${dbs}/Mine/albula.sqlite`)).isFile);
    assertEquals((await list()).databases.find((d) => d.name === "Mine")?.description?.holds, "Two scans of a phantom");
    assertEquals((await call("/new", { description: { name: "Mine" } })).body.ok, false, "a second of the same name");
    assertEquals((await call("/describe", { name: "Mine", description: { name: "Mine", holds: "A phantom" } })).status, 200);
    assertEquals((await list()).databases.find((d) => d.name === "Mine")?.description?.holds, "A phantom");
    // Switched off and on: the folder untouched; the list of the page's chooser follows.
    assertEquals((await call("/in-use", { name: "Mine", inUse: false })).status, 200);
    assertEquals((await list()).databases.find((d) => d.name === "Mine")?.inUse, false);
    const forChooser = await (await h(new Request("http://127.0.0.1:1/api/databases"))).json() as { name: string; inUse: boolean }[];
    assertEquals(forChooser.find((d) => d.name === "Mine")?.inUse, false);
    assertEquals((await call("/in-use", { name: "Mine", inUse: true })).status, 200);
    // Checked in the background: the job's report when done.
    const job = (await call("/check", { name: "Test Data" })).body.job as string;
    let report: { ok: boolean; problems: unknown[] } | undefined;
    for (let i = 0; i < 600 && !report; i++) {
      const c = await call(`/check/${job}`);
      if (c.body.done) { assertEquals(c.body.error, undefined); report = c.body.report; }
      else await new Promise((r) => setTimeout(r, 200));
    }
    assert(report && Array.isArray(report.problems), JSON.stringify(report));
    // Its daily copies (the check takes one when due).
    const copies = (await call("/copies?name=Test%20Data")).body as { file: string }[];
    assert(Array.isArray(copies), JSON.stringify(copies));
    // Taken off the list (switched off, folder kept), then to the Trash (the stand-in).
    assertEquals((await call("/remove", { name: "Mine", trash: false })).status, 200);
    assertEquals((await list()).databases.find((d) => d.name === "Mine")?.inUse, false);
    assert((await Deno.stat(`${dbs}/Mine`)).isDirectory, "taken off the list, the folder stays");
    assertEquals((await call("/remove", { name: "Mine", trash: true })).body, { ok: true });
    assertEquals(trashed.map((p) => p.split("/").pop()), ["Mine"]);
    assertEquals((await list()).databases.map((d) => d.name), ["Test Data"]);
  } finally {
    if (settingsBefore === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", settingsBefore);
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: Transfer between databases -- copied and read back, a move waits for its second press, then removed; both records; only from the app's own page", async () => {
  const fixture = Deno.env.get("ALBULA_VERSION1_FIXTURE");
  if (!fixture) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const tmp = await Deno.makeTempDir({ prefix: "albula server transfer " });
  const settingsBefore = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${tmp}/settings`);
  try {
    const dbs = `${tmp}/databases`, page = `${tmp}/page`;
    await Deno.mkdir(dbs);
    await Deno.mkdir(page);
    for (const n of ["Test Data", "provenance.sqlite"]) assert((await new Deno.Command("cp", { args: ["-cR", `${fixture}/${n}`, `${dbs}/`] }).output()).success);
    const { moveAll } = await import("./database/server/move.ts");
    await moveAll(dbs);
    await remakeAllCopies(dbs); // converter 2: the fixture's copies remade (database/server/current-copies.testing.ts)
    const { writeDatabaseSettings } = await import("./database/server/settings.ts");
    await writeDatabaseSettings({ databases: dbs });
    const trashed: string[] = [];
    const KEY = newPageKey();
    const h = letIn(handler(page, dbs, ["127.0.0.1:1"], { key: KEY, trash: async (p) => { trashed.push(p); await Deno.remove(p, { recursive: true }); } }), KEY);
    const own = { origin: "http://127.0.0.1:1", "content-type": "application/json", "x-albula-key": KEY };
    const at = async (path: string, body?: unknown, headers: Record<string, string> = own) => {
      const r = await h(new Request(`http://127.0.0.1:1/api${path}`, body === undefined ? {} : { method: "POST", body: JSON.stringify(body), headers }));
      return { status: r.status, body: await r.json() };
    };
    assertEquals((await at("/manage/new", { description: { name: "Work" } })).status, 200);
    const all = (await at("/databases/Test%20Data/browse")).body.series as { uid: string; images: number; modality: string }[];
    const scan = all.find((s) => s.modality === "MR")!;
    assert(scan, JSON.stringify(all.map((s) => s.modality)));
    // Refused from elsewhere.
    assertEquals((await at("/transfer", { from: "Test Data", to: "Work", series: [scan.uid], move: true }, { "content-type": "application/json" })).status, 403);
    // A move: copied, read back, then it waits.
    const job = (await at("/transfer", { from: "Test Data", to: "Work", series: [scan.uid], move: true })).body.job as string;
    const until = async (done: (j: { progress?: { phase: string }; error?: string }) => boolean) => {
      for (let i = 0; i < 600; i++) {
        const j = (await at(`/transfer/${job}`)).body;
        if (done(j) || j.error) return j;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error("the transfer did not finish");
    };
    const ready = await until((j) => j.progress?.phase === "ready");
    const until2 = async (id: string, ok: (j: { progress?: { phase: string }; error?: string }) => boolean) => {
      for (let i = 0; i < 600; i++) {
        const j = (await at(`/transfer/${id}`)).body;
        if (ok(j) || j.error) return j;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error("the transfer did not finish");
    };
    // A move takes the results made from its scans along (transfer.ts): here two, with the MR.
    assertEquals(ready.error, undefined);
    const moved = ready.result.identical as string[];
    assert(moved.includes(scan.uid) && moved.length >= 1, JSON.stringify(moved));
    assertEquals((await at("/transfer")).body.waiting.map((w: { job: string; scans: number }) => [w.job, w.scans]), [[job, moved.length]]);
    const inWork = (await at("/databases/Work/browse")).body.series as { uid: string; images: number }[];
    assertEquals(inWork.find((s) => s.uid === scan.uid)?.images, scan.images);
    assert((await at("/databases/Test%20Data/browse")).body.series.some((s: { uid: string }) => s.uid === scan.uid), "a move removes nothing before the second press");
    // While it waits, neither database may go to the Trash or be switched off (critic 2026-11-14, 3b finding 1).
    const busyTrash = await at("/manage/remove", { name: "Work", trash: true });
    assertEquals([busyTrash.status, /waits for your second press/.test(busyTrash.body.why)], [409, true], JSON.stringify(busyTrash.body));
    assertEquals((await at("/manage/in-use", { name: "Test Data", inUse: false })).status, 409);
    // A second transfer from or into a busy database waits.
    assertEquals((await at("/transfer", { from: "Test Data", to: "Work", series: [scan.uid] })).status, 409);
    // The server started again: the waiting move is read back from the records, not lost (finding 7).
    const { forgetJobs } = await import("./database/server/transfer-api.ts");
    forgetJobs();
    const back = (await at("/transfer")).body.waiting as { job: string; scans: number }[];
    assertEquals(back.length, 1, JSON.stringify(back));
    const job2 = back[0].job;
    // The second press: removed from the first database (its files to the stand-in Trash).
    assertEquals((await at(`/transfer/${job2}/remove`, {})).status, 200);
    const done = await until2(job2, (j) => j.progress?.phase === "done");
    assertEquals(done.result.removed.series + done.result.removed.kept.length, moved.length, JSON.stringify(done.result.removed));
    assert(!(await at("/databases/Test%20Data/browse")).body.series.some((s: { uid: string }) => s.uid === scan.uid), "still in the first database after the second press");
    assert(trashed.length > 0, "nothing went to the Trash");
    assertEquals((await at("/transfer")).body.waiting, []);
    // Both records say it.
    const recWork = (await at("/transfer/record?name=Work")).body as { direction: string }[];
    const recTest = (await at("/transfer/record?name=Test%20Data")).body as { direction: string }[];
    assert(recWork.length >= 1 && recTest.length >= 1, JSON.stringify([recWork, recTest]));
  } finally {
    if (settingsBefore === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", settingsBefore);
    // The working copies of the segmentations that arrived are made in the background, in a program of their own
    // (database/server/label-copies.ts): over before the folder goes.
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: Save › As a file… -- written at the top of Downloads, never over a file there, a plain name only, a part file left behind or a second save of the name taking the next; only from the app's own page", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula server save " });
  try {
    const dbs = `${tmp}/databases`, page = `${tmp}/page`, downloads = `${tmp}/Downloads`;
    await Deno.mkdir(dbs);
    await Deno.mkdir(page);
    await Deno.mkdir(downloads);
    const KEY = newPageKey();
    const h = letIn(handler(page, dbs, ["127.0.0.1:1"], { key: KEY, downloads }), KEY);
    const own = { origin: "http://127.0.0.1:1", "x-albula-key": KEY };
    const save = async (name: string, body: Uint8Array | ReadableStream<Uint8Array>, headers: Record<string, string> = own) => {
      const r = await h(new Request(`http://127.0.0.1:1/api/files/save?name=${encodeURIComponent(name)}`, { method: "POST", body: body as BodyInit, headers }));
      return { status: r.status, body: await r.json() };
    };
    const bytes = new Uint8Array(3_000_000).map((_, i) => i % 251);
    const first = await save("CT_head.nrrd", bytes);
    assertEquals([first.status, first.body.name, first.body.bytes], [200, "CT_head.nrrd", bytes.byteLength], JSON.stringify(first.body));
    assertEquals(await Deno.readFile(`${downloads}/CT_head.nrrd`), bytes);
    // Never over an earlier file, as the Finder names them; a NIfTI packed keeps its two-part ending.
    assertEquals((await save("CT_head.nrrd", new Uint8Array([1]))).body.name, "CT_head 2.nrrd");
    assertEquals(await Deno.readFile(`${downloads}/CT_head.nrrd`), bytes);
    await save("T1.nii.gz", new Uint8Array([1]));
    assertEquals((await save("T1.nii.gz", new Uint8Array([2]))).body.name, "T1 2.nii.gz");
    // A part file a stopped server left behind does not block the name for good: the next name is taken (critic 2026-11-14
    // afternoon, finding 5); and iCloud Drive's stand-in for a file kept in the cloud counts as the file.
    await Deno.writeTextFile(`${downloads}/.albula-MR.nrrd.part`, "left behind");
    assertEquals((await save("MR.nrrd", new Uint8Array([3]))).body.name, "MR 2.nrrd");
    await Deno.writeTextFile(`${downloads}/.PET.nrrd.icloud`, "");
    assertEquals((await save("PET.nrrd", new Uint8Array([4]))).body.name, "PET 2.nrrd");
    // Two saves of one name at once each get a name of their own (finding 6).
    let go!: () => void;
    const slow = new ReadableStream<Uint8Array>({ async start(c) { c.enqueue(new Uint8Array([1])); await new Promise<void>((r) => go = r); c.close(); } });
    const a = save("T2.nrrd", slow);
    await new Promise((r) => setTimeout(r, 50));
    const b = await save("T2.nrrd", new Uint8Array([2]));
    go();
    assertEquals([b.status, b.body.name, (await a).body.name].sort(), [200, "T2 2.nrrd", "T2.nrrd"].sort());
    // The page's name for a scan whose name ends in a period is one the server takes (finding 7): one rule.
    const { plainFileStem } = await import("./load-save/shared/file-name.ts");
    for (const n of ["AX T2 FLAIR.", "3D T1 w/ contrast...", "a..b", "Ünïcode · scan"]) {
      const r = await save(`${plainFileStem(n)}.nrrd`, new Uint8Array([5]));
      assertEquals(r.status, 200, `${n}: ${JSON.stringify(r.body)}`);
    }
    // A path, a hidden name, a name the rule does not make, or another kind of file: refused, nothing written.
    for (const bad of ["../x.nrrd", "a/b.nrrd", ".hidden.nrrd", "x.sh", "x.nrrd/..", "", "AX_T2_FLAIR..nrrd", "a b.nrrd"]) assertEquals((await save(bad, new Uint8Array([1]))).status, 400, bad);
    // Without the page's own key, or from elsewhere: refused.
    assertEquals((await save("y.nrrd", new Uint8Array([1]), { origin: "http://127.0.0.1:1" })).status, 403);
    assertEquals((await save("y.nrrd", new Uint8Array([1]), { origin: "http://elsewhere.example", "x-albula-key": KEY })).status, 403);
    const names: string[] = [];
    for await (const e of Deno.readDir(downloads)) names.push(e.name);
    assertEquals(names.filter((n) => n.endsWith(".part") && n !== ".albula-MR.nrrd.part"), [], "a part file left after a save");
    // A Downloads that is not there: plain words.
    const h2 = letIn(handler(page, dbs, ["127.0.0.1:1"], { key: KEY, downloads: `${tmp}/gone` }), KEY);
    const gone = await h2(new Request(`http://127.0.0.1:1/api/files/save?name=x.nrrd`, { method: "POST", body: new Uint8Array([1]), headers: own }));
    assertEquals(gone.status, 400);
    assert(/is not there, so the file was not saved/.test((await gone.json()).error));
    // Save as…'s refusals in words with what to do, no paths (critic 2026-11-15 save as, finding 7).
    const { createRecord } = await import("./database/server/record.ts");
    await Deno.mkdir(`${dbs}/Work`);
    createRecord(`${dbs}/Work/albula.sqlite`).close();
    const saveAs = async (b: unknown) => {
      const r = await h(new Request("http://127.0.0.1:1/api/files/save-as", { method: "POST", body: JSON.stringify(b), headers: own }));
      return { status: r.status, error: (await r.json()).error as string };
    };
    assertEquals(await saveAs({ database: "Not here", series: "1.2.3", name: "x", format: "nrrd" }),
      { status: 404, error: "The database this scan came from is not available now (renamed, removed or switched off since it was opened), so it was not saved. Open the scan again and save it." });
    assertEquals(await saveAs({ database: "Work", series: "1.2.3", name: "x", format: "nrrd" }),
      { status: 404, error: "Albula's stored copy of this scan is not there, so it was not saved. If the scan is still in its database, Check this database, under Manage databases, makes the copy again from the original files if they are still there." });
  } finally {
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: the table of addresses -- every address a module claims refuses, before its answer runs, a change that does not come from Albula's own page with its key; two claims of one address are refused", async () => {
  // Ron, 2026-11-14: each module registers its addresses with the core, which keeps the page-and-key check in one place.
  // This walks the whole table, so an address claimed later is checked without a test of its own.
  const tmp = await Deno.makeTempDir({ prefix: "albula table " });
  const was = Deno.env.get("ALBULA_SETTINGS_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${tmp}/settings`);
  try {
    const page = `${tmp}/page`, dbs = `${tmp}/databases`;
    await Deno.mkdir(page);
    await Deno.writeTextFile(`${page}/index.html`, "<p>page</p>");
    await Deno.mkdir(`${dbs}/A db`, { recursive: true });
    createRecord(`${dbs}/A db/albula.sqlite`).close();
    const KEY = newPageKey();
    let trashed = 0;
    const places = { top: dbs, key: KEY, keep: async () => {}, trash: async () => { trashed++; } };
    const claims = addresses({ databases: places, key: KEY }).list();
    assertEquals(claims.map((c) => c.parts.join("/")).sort(), ["_log", "api/ai-segmentations", "api/databases", "api/files", "api/jobs", "api/log", "api/manage", "api/segmentations", "api/transfer", "copies", "label-copies"]); // api/log: the log read (2026-11-26); label-copies: segmentations' working copies (2026-11-24); api/jobs: the core's one list of jobs (2026-11-17); api/segmentations: its color scheme (2026-11-21)
    const h = letIn(handler(page, dbs, ["127.0.0.1:1"], { key: KEY, trash: places.trash }), KEY);
    // A browser let in (its cookie), but the request without the page's key, or from another site with it: refused.
    for (const c of claims) {
      for (const headers of [{}, { origin: "http://elsewhere.example", "x-albula-key": KEY }, { origin: "http://127.0.0.1:1" }] as Record<string, string>[]) {
        for (const method of ["POST", "PUT", "DELETE"]) {
          const r = await h(new Request(`http://127.0.0.1:1/${c.parts.join("/")}/A%20db/x`, { method, body: "{}", headers }));
          assertEquals([r.status, (await r.json()).error], [403, "Only Albula's own page may do this."], `${method} /${c.parts.join("/")} ${JSON.stringify(headers)}`);
        }
      }
    }
    assertEquals(trashed, 0);
    assertEquals(((await readSession("current")) ?? []).filter((l) => l.text === "{}").length, 0, "the log was written by a refused request");
    // Two modules claiming one address: refused when the second claims it.
    const t = new Addresses();
    t.claim("one module", "api/x", async () => new Response());
    let words = "";
    try {
      t.claim("another module", "api/x", async () => new Response());
    } catch (e) {
      words = (e as Error).message;
    }
    assertEquals(words, "Two modules claim the address /api/x: one module (/api/x) and another module.");
    // Nor one claim inside another, either way round.
    for (const inside of ["api", "api/x/y"]) {
      words = "";
      try {
        t.claim("a third", inside, async () => new Response());
      } catch (e) {
        words = (e as Error).message;
      }
      assertEquals(words, `Two modules claim the address /${inside}: one module (/api/x) and a third.`);
    }
    assertEquals(t.find(["api", "x", "y"])?.claim.owner, "one module");
    assertEquals([t.find(["api", "z"]), t.find(["other"])], [undefined, undefined]);
  } finally {
    if (was === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", was);
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: two servers in one process -- each one's Load / Save asks its own database module, never the last one made (completeness review 2026-11-16, finding 16)", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula server two " });
  const settingsBefore = Deno.env.get("ALBULA_SETTINGS_DIR"), scratchBefore = Deno.env.get("ALBULA_SCRATCH_DIR");
  Deno.env.set("ALBULA_SETTINGS_DIR", `${tmp}/settings`); // never the real settings
  Deno.env.set("ALBULA_SCRATCH_DIR", `${tmp}/scratch`); // never a running server's scratch places
  try {
    const page = `${tmp}/page`;
    await Deno.mkdir(page);
    for (const [top, name] of [[`${tmp}/one`, "Alpha"], [`${tmp}/two`, "Beta"]]) {
      await Deno.mkdir(`${top}/${name}`, { recursive: true });
      createRecord(`${top}/${name}/albula.sqlite`).close();
    }
    const KEY = "the-key-of-this-test";
    const first = letIn(handler(page, `${tmp}/one`, ["127.0.0.1:1"], { key: KEY }), KEY);
    const second = letIn(handler(page, `${tmp}/two`, ["127.0.0.1:1"], { key: KEY }), KEY); // made after: it was the one asked
    const own = { origin: "http://127.0.0.1:1", "x-albula-key": KEY };
    const takeIn = async (h: typeof first, addTo: string) => {
      const r = await h(new Request("http://127.0.0.1:1/api/files/take-in", { method: "POST", headers: own, body: JSON.stringify({ tokens: ["not chosen"], addTo }) }));
      return { status: r.status, body: await r.json() };
    };
    // Each server's Files… knows its own database, and only its own.
    const a = await takeIn(first, "Alpha");
    assertEquals(a.status, 200, `the first server's Load / Save did not find its own database: ${JSON.stringify(a.body)}`);
    assertEquals((await takeIn(first, "Beta")).body, { error: "There is no database by that name." });
    assertEquals((await takeIn(second, "Beta")).status, 200);
    assertEquals((await takeIn(second, "Alpha")).body, { error: "There is no database by that name." });
  } finally {
    if (settingsBefore === undefined) Deno.env.delete("ALBULA_SETTINGS_DIR");
    else Deno.env.set("ALBULA_SETTINGS_DIR", settingsBefore);
    if (scratchBefore === undefined) Deno.env.delete("ALBULA_SCRATCH_DIR");
    else Deno.env.set("ALBULA_SCRATCH_DIR", scratchBefore);
    await removeWhenQuiet(tmp);
  }
});

Deno.test("server: only the modules that run claim addresses; the core's list of modules says which, and why not (Ron, 2026-11-10/11, 2026-11-17)", async () => {
  const { whatRuns } = await import("./core/server/modules.ts");
  const file: import("./core/server/modules.ts").ModulesFile = { version: 1 as const, modules: [
    { id: "database", title: "Databases", halves: ["page" as const, "server" as const], offers: { server: { "list the databases": 2 } }, asks: { server: { "read a ranked store": 1 } }, needs: ["io"] },
    { id: "io", title: "Format repository", halves: ["server" as const], offers: { server: { "read a ranked store": 1 } }, asks: {}, needs: [], alwaysOn: true },
    { id: "load-save", title: "Load / Save", halves: ["page" as const, "server" as const], offers: {}, asks: {}, needs: ["database"] },
  ] };
  const store = { read: () => Promise.resolve(["database"]), write: () => Promise.resolve() };
  // Everything off but the core: no database's state is needed, nothing of the modules is claimed.
  const off = whatRuns(file, ["database"]);
  const claims = addresses({ key: newPageKey(), modules: { file, running: off, store } }).list().map((c) => c.parts.join("/")).sort();
  assertEquals(claims, ["_log", "api/jobs", "api/log", "api/modules"]);
  // Load / Save alone off: the database module's addresses, not Load / Save's.
  const tmp = await Deno.makeTempDir({ prefix: "albula server modules " });
  try {
    const someOff = whatRuns(file, ["load-save"]);
    const claims2 = addresses({ databases: { top: tmp, keep: async () => {} }, key: newPageKey(), modules: { file, running: someOff, store } }).list().map((c) => c.parts.join("/")).sort();
    assertEquals(claims2, ["_log", "api/databases", "api/jobs", "api/log", "api/manage", "api/modules", "api/transfer", "copies", "label-copies"]);
  } finally {
    await removeWhenQuiet(tmp);
  }
});
