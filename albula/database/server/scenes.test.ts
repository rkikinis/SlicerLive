// SAVING A SCENE AND KEEPING ITS VERSIONS (scenes.ts; step 5 pieces 4 and 5), on a throwaway copy of the test database: a
// new scene is its first version, saved again its next one with the one before kept; a save over a newer version is
// refused and writes nothing; the versions' table is made by the first save and by nothing that only reads; a series an
// earlier version uses stays; a move takes a scene's earlier versions with it.

import { assert, assertEquals, assertRejects } from "jsr:@std/assert";
import { createRecord, openRecord, RECORD_FILE, hasTable } from "./record.ts";
import { moveAll, SHARED_FILE } from "./move.ts";
import { allSceneVersions, deleteScene, deleteSceneVersion, describeScene, discardDraft, keepWork, newUid, renameScene, SCENE_DESCRIPTION_MOST, saveScene, sceneDraft, scenePicture, sceneVersionDocument, sceneVersions } from "./scenes.ts";
import { deleteSeries } from "./write.ts";
import { removeTransferred, transferSeries } from "./transfer.ts";
import { browse, sceneDocument } from "./database.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

async function copy(): Promise<{ top: string; db: string; done: () => Promise<void> }> {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula scenes " });
  await Deno.mkdir(`${top}/databases`);
  for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
  await moveAll(`${top}/databases`);
  return { top, db: `${top}/databases/Test Data`, done: () => Deno.remove(top, { recursive: true }) };
}
const read = <T>(db: string, fn: (d: ReturnType<typeof openRecord>) => T) => { const d = openRecord(db); try { return fn(d); } finally { d.close(); } };
const spoil = (db: string, fn: (d: ReturnType<typeof openRecord>) => void) => { const d = openRecord(db, true); try { fn(d); } finally { d.close(); } };

Deno.test("scenes: a new identifier is 2.25 and a 128-bit number; two are not the same", () => {
  const a = newUid(), b = newUid();
  assert(/^2\.25\.[1-9][0-9]{0,38}$/.test(a), a);
  assert(a !== b && a.length <= 64);
});

Deno.test("scenes: a new scene is version 1; saved again, version 2, the first kept; a save over a newer version refused, nothing written; the table only made by a save", async () => {
  const c = await copy();
  try {
    assert(!read(c.db, (d) => hasTable(d, "scene_versions")), "opening and reading makes no table");
    const study = read(c.db, (d) => (d.prepare("SELECT study FROM scenes LIMIT 1").get() as { study: string }).study);
    const doc = { mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: {} };
    const first = saveScene(c.db, { name: "Test scene", study, document: doc, producer: "test", origin: "local" }, () => "2026-11-19T22:00:00Z");
    assert(first.ok);
    assertEquals(first.v, 1);
    assert(!read(c.db, (d) => hasTable(d, "scene_versions")), "a first save keeps nothing earlier");
    const stored1 = sceneDocument(c.db, first.uid)!;
    assertEquals([stored1.name, stored1.v, stored1.document.uid, stored1.document.v], ["Test scene", 1, first.uid, 1]);
    const second = saveScene(c.db, { uid: first.uid, fromV: 1, name: "Test scene, renamed", study, document: { ...doc, nodes: { a: 1 } }, producer: "test", origin: "local" });
    assert(second.ok);
    assertEquals(second.v, 2);
    assertEquals(sceneVersions(c.db, first.uid).map((v) => [v.v, v.name]), [[1, "Test scene"]]);
    assertEquals(sceneDocument(c.db, first.uid)!.document.nodes, { a: 1 });
    // A window that opened version 1 saves over version 2: refused, nothing written.
    const before = read(c.db, (d) => JSON.stringify(d.prepare("SELECT * FROM scenes WHERE uid = ?").get(first.uid)));
    const late = saveScene(c.db, { uid: first.uid, fromV: 1, name: "late", study, document: doc, producer: "test", origin: "local" });
    assert(!late.ok && late.why.includes("changed elsewhere"), JSON.stringify(late));
    assertEquals(read(c.db, (d) => JSON.stringify(d.prepare("SELECT * FROM scenes WHERE uid = ?").get(first.uid))), before);
    assertEquals(sceneVersions(c.db, first.uid).length, 1);
    // Saved again without saying which version it was made from: refused, nothing written (critic, piece 4a, finding 11).
    const blind = saveScene(c.db, { uid: first.uid, name: "blind", study, document: doc, producer: "test", origin: "local" });
    assert(!blind.ok && blind.why.includes("which version"), JSON.stringify(blind));
    // No name: refused in words.
    const unnamed = saveScene(c.db, { name: "  ", study, document: doc, producer: "test", origin: "local" });
    assert(!unnamed.ok && unnamed.why.includes("name"));
  } finally {
    await c.done();
  }
});

Deno.test("scenes: a rename is in place, no version added, and every version takes the name; a database only read gets no table (step 5 piece 4b)", async () => {
  const c = await copy();
  try {
    const [uid, v] = read(c.db, (d) => { const r = d.prepare("SELECT uid, v FROM scenes LIMIT 1").get() as { uid: string; v: number }; return [r.uid, r.v]; });
    // Renamed before it was ever saved again here: no versions' table made.
    const r1 = renameScene(c.db, uid, "  First name  ");
    assert(r1.ok && r1.name === "First name", JSON.stringify(r1));
    assert(!read(c.db, (d) => hasTable(d, "scene_versions")), "a rename makes no table");
    const s1 = sceneDocument(c.db, uid)!;
    assertEquals([s1.name, s1.v, s1.document.name], ["First name", v, "First name"]);
    // Saved again (one earlier version kept), then renamed: the earlier version takes the name too, no version added.
    const study = read(c.db, (d) => (d.prepare("SELECT study FROM scenes WHERE uid = ?").get(uid) as { study: string }).study);
    assert(saveScene(c.db, { uid, fromV: v, name: "First name", study, document: s1.document, producer: "test", origin: "local" }).ok);
    const r2 = renameScene(c.db, uid, "Second name");
    assert(r2.ok);
    assertEquals(sceneDocument(c.db, uid)!.v, v + 1);
    assertEquals(sceneVersions(c.db, uid).map((x) => [x.v, x.name]), [[v, "Second name"]]);
    const kept = read(c.db, (d) => JSON.parse(new TextDecoder().decode((d.prepare("SELECT document FROM scene_versions WHERE scene = ?").get(uid) as { document: Uint8Array }).document)));
    assertEquals(kept.name, "Second name");
    // No name, or no such scene: refused in words.
    const r3 = renameScene(c.db, uid, "  ");
    assert(!r3.ok && r3.why.includes("name"));
    const r4 = renameScene(c.db, "2.25.1", "x");
    assert(!r4.ok && r4.why.includes("no longer"));
    // An earlier version that cannot be read is skipped, the rest renamed; a newest that cannot be read (not JSON, or not an
    // object) refuses in words and is left as it is (critic, piece 4b, finding 5).
    spoil(c.db, (d) => d.prepare("UPDATE scene_versions SET document = ? WHERE scene = ?").run(new TextEncoder().encode("{damaged"), uid));
    const r5 = renameScene(c.db, uid, "Third name");
    assert(r5.ok, JSON.stringify(r5));
    assertEquals(sceneDocument(c.db, uid)!.name, "Third name");
    for (const bad of ["garbage", "null", "[1,2]"]) {
      spoil(c.db, (d) => d.prepare("UPDATE scenes SET document = ? WHERE uid = ?").run(new TextEncoder().encode(bad), uid));
      const r6 = renameScene(c.db, uid, "Fourth name");
      assert(!r6.ok && r6.why.includes("cannot be read"), `${bad}: ${JSON.stringify(r6)}`);
      assertEquals(read(c.db, (d) => new TextDecoder().decode((d.prepare("SELECT document FROM scenes WHERE uid = ?").get(uid) as { document: Uint8Array }).document)), bad);
    }
  } finally {
    await c.done();
  }
});

Deno.test("scenes: a series only an earlier version of a scene uses stays (Ron, 11-08: a series kept while a version uses it)", async () => {
  const c = await copy();
  try {
    const [study, free] = read(c.db, (d) => {
      const st = (d.prepare("SELECT study FROM scenes LIMIT 1").get() as { study: string }).study;
      const used = new Set<string>();
      for (const r of d.prepare("SELECT document FROM scenes").all() as { document: Uint8Array }[]) {
        const doc = JSON.parse(new TextDecoder().decode(r.document));
        for (const n of Object.values(doc.nodes ?? {}) as Record<string, Record<string, unknown>>[]) { const s = (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID; if (typeof s === "string") used.add(s); }
      }
      return [st, (d.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid).find((u) => !used.has(u))!];
    });
    assert(free, "a series no scene uses");
    const named = { mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: { n1: { id: "n1", type: "image", dicom: { seriesInstanceUID: free } } } };
    const s1 = saveScene(c.db, { name: "uses it", study, document: named, producer: "test", origin: "local" });
    assert(s1.ok);
    const s2 = saveScene(c.db, { uid: s1.uid, fromV: 1, name: "uses it", study, document: { mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: {} }, producer: "test", origin: "local" });
    assert(s2.ok);
    await assertRejects(() => deleteSeries(c.db, [free], { trash: async (p) => { await Deno.remove(p); } }), Error, "the scene “uses it” (version 1)");
  } finally {
    await c.done();
  }
});

Deno.test("scenes: a move between databases takes a scene's earlier versions with it, and out of the first", async () => {
  const c = await copy();
  try {
    await Deno.mkdir(`${c.top}/databases/Second`);
    createRecord(`${c.top}/databases/Second/${RECORD_FILE}`).close();
    const from = { name: "Test Data", folder: c.db }, to = { name: "Second", folder: `${c.top}/databases/Second` };
    const [uid, v] = read(c.db, (d) => { const r = d.prepare("SELECT uid, v FROM scenes LIMIT 1").get() as { uid: string; v: number }; return [r.uid, r.v]; });
    const study = read(c.db, (d) => (d.prepare("SELECT study FROM scenes WHERE uid = ?").get(uid) as { study: string }).study);
    const doc = sceneDocument(c.db, uid)!.document;
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const saved = saveScene(c.db, { uid, fromV: v, name: "saved again", study, document: doc, producer: "test", origin: "local", picture: jpeg });
    assert(saved.ok);
    const all = read(c.db, (d) => (d.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid));
    const mv = await transferSeries(from, to, all, { move: true, scenes: true });
    await removeTransferred(from, to, mv, { trash: async (p: string) => { await Deno.remove(p); } });
    assertEquals(sceneVersions(to.folder, uid).map((x) => x.v), [v]);
    assertEquals(sceneVersions(from.folder, uid), []);
    // Its picture went with it, and out of the first (step 5 piece 4c).
    assertEquals(scenePicture(to.folder, uid), jpeg);
    assertEquals(scenePicture(from.folder, uid), undefined);
  } finally {
    await c.done();
  }
});

Deno.test("scenes: each version keeps the picture taken at its save, in the same step; one that is not a JPEG, or too large, is left out and said (step 5 piece 4c)", async () => {
  const c = await copy();
  try {
    const study = read(c.db, (d) => (d.prepare("SELECT study FROM scenes LIMIT 1").get() as { study: string }).study);
    const doc = { mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: {} };
    assert(!read(c.db, (d) => hasTable(d, "scene_pictures")), "opening and reading makes no table");
    const one = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]), two = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 2]);
    const first = saveScene(c.db, { name: "With a picture", study, document: doc, producer: "test", origin: "local", picture: one });
    assert(first.ok && !first.pictureLeftOut);
    const second = saveScene(c.db, { uid: first.uid, fromV: 1, name: "With a picture", study, document: doc, producer: "test", origin: "local", picture: two });
    assert(second.ok);
    assertEquals(scenePicture(c.db, first.uid), two, "the newest version's");
    assertEquals(scenePicture(c.db, first.uid, 1), one, "the first version's, kept");
    // Not a JPEG: the scene is saved, its picture left out and said.
    const png = saveScene(c.db, { uid: first.uid, fromV: 2, name: "With a picture", study, document: doc, producer: "test", origin: "local", picture: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) });
    assert(png.ok && png.v === 3 && png.pictureLeftOut?.includes("not a JPEG"), JSON.stringify(png));
    assertEquals(scenePicture(c.db, first.uid), undefined);
    const big = new Uint8Array(2_000_001); big.set([0xff, 0xd8, 0xff]);
    const large = saveScene(c.db, { uid: first.uid, fromV: 3, name: "With a picture", study, document: doc, producer: "test", origin: "local", picture: big });
    assert(large.ok && large.pictureLeftOut?.includes("2 MB"), JSON.stringify(large));
    // A refused save keeps no picture either.
    const late = saveScene(c.db, { uid: first.uid, fromV: 1, name: "late", study, document: doc, producer: "test", origin: "local", picture: one });
    assert(!late.ok);
    assertEquals(read(c.db, (d) => (d.prepare("SELECT count(*) AS n FROM scene_pictures WHERE scene = ?").get(first.uid) as { n: number }).n), 2);
  } finally {
    await c.done();
  }
});

Deno.test("scenes: a series as a new scene names it, from its working copy: the grid and every instance in slice order (step 5 piece 4d); a series with no copy said in words", async () => {
  const c = await copy();
  try {
    const { seriesForScene } = await import("./database.ts");
    const t1 = read(c.db, (d) => (d.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series);
    const r = await seriesForScene(c.db, t1);
    assert(r.ok, JSON.stringify(r));
    assertEquals(r.volumes.length, 1);
    const v = r.volumes[0];
    assertEquals([v.volume, v.seriesInstanceUID, v.ijkToRAS.length, v.dims.length], [0, t1, 16, 3]);
    assertEquals(v.sopInstanceUIDs.length, v.dims[2], "one instance per slice");
    const inCatalog = read(c.db, (d) => (d.prepare("SELECT sop FROM images WHERE series = ?").all(t1) as { sop: string }[]).map((x) => x.sop).sort());
    assertEquals([...v.sopInstanceUIDs].sort(), inCatalog, "the instances are the catalog's");
    assert(v.frameNumbers === undefined, "a series of single-frame files names no frames");
    const none = await seriesForScene(c.db, "2.25.1");
    assert(!none.ok && none.why.includes("could not be listed in the scene"), JSON.stringify(none));
  } finally {
    await c.done();
  }
});

Deno.test("scenes: every version listed newest first with its description and picture; one version's document read; a version deleted by hand, the newest's going making the one before the scene, the only version refused, what went kept in the reports (step 5 piece 6a)", async () => {
  const c = await copy();
  try {
    const study = read(c.db, (d) => (d.prepare("SELECT study FROM scenes LIMIT 1").get() as { study: string }).study);
    const doc = (n: number, description?: string) => ({ mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: { n } , ...(description ? { description } : {}) });
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 7]);
    const a = saveScene(c.db, { name: "Versions", study, document: doc(1, "first"), producer: "t", origin: "local" });
    assert(a.ok);
    const only = deleteSceneVersion(c.db, a.uid, 1);
    assert(!only.ok && only.why.includes("only version"), JSON.stringify(only));
    const b = saveScene(c.db, { uid: a.uid, fromV: 1, name: "Versions", study, document: doc(2), producer: "t", origin: "local", picture: jpeg });
    const d3 = saveScene(c.db, { uid: a.uid, fromV: 2, name: "Versions", study, document: doc(3, "third"), producer: "t", origin: "local" });
    assert(b.ok && d3.ok);
    assertEquals(allSceneVersions(c.db, a.uid).map((x) => [x.v, x.description ?? "", x.picture]), [[3, "third", false], [2, "", true], [1, "first", false]]);
    assertEquals(sceneVersionDocument(c.db, a.uid, 2)?.document.nodes, { n: 2 });
    assertEquals([sceneVersionDocument(c.db, a.uid, 3)?.newest, sceneVersionDocument(c.db, a.uid, 9)], [3, undefined]);
    // An earlier version deleted: the others stay, its picture goes.
    const del2 = deleteSceneVersion(c.db, a.uid, 2);
    assert(del2.ok && del2.newest === 3);
    assertEquals(allSceneVersions(c.db, a.uid).map((x) => x.v), [3, 1]);
    assertEquals(scenePicture(c.db, a.uid, 2), undefined);
    // The newest deleted: the one before becomes the scene.
    const del3 = deleteSceneVersion(c.db, a.uid, 3);
    assert(del3.ok && del3.newest === 1);
    assertEquals(sceneDocument(c.db, a.uid)?.v, 1);
    assertEquals(sceneDocument(c.db, a.uid)?.document.nodes, { n: 1 });
    assertEquals(read(c.db, (d) => (d.prepare("SELECT count(*) AS n FROM reports WHERE kind = 'scene version deleted'").get() as { n: number }).n), 2);
    // A save after it follows the newest left.
    const again = saveScene(c.db, { uid: a.uid, fromV: 1, name: "Versions", study, document: doc(4), producer: "t", origin: "local" });
    assert(again.ok && again.v === 2, JSON.stringify(again));
  } finally {
    await c.done();
  }
});

Deno.test("scenes: a saved scene deleted from the database window: its row, versions and pictures gone, its DICOM object's file to the Trash, never a series it names; what went kept in the reports (step 5 piece 6b)", async () => {
  const c = await copy();
  const bin = await Deno.makeTempDir({ prefix: "albula trash " });
  try {
    const [uid, study] = read(c.db, (d) => { const r = d.prepare("SELECT uid, study FROM scenes LIMIT 1").get() as { uid: string; study: string }; return [r.uid, r.study]; });
    const objects = read(c.db, (d) => (d.prepare("SELECT series FROM attributes WHERE key = 'sceneUID' AND value = ?").all(uid) as { series: string }[]).map((x) => x.series));
    assertEquals(objects.length, 1, "the test database's scene has its DICOM object");
    const doc = sceneDocument(c.db, uid)!.document;
    const again = saveScene(c.db, { uid, fromV: sceneDocument(c.db, uid)!.v, name: "To go", study, document: doc, producer: "t", origin: "local", picture: new Uint8Array([0xff, 0xd8, 0xff, 1]) });
    assert(again.ok);
    const seriesBefore = read(c.db, (d) => (d.prepare("SELECT count(*) AS n FROM series").get() as { n: number }).n);
    const trashed: string[] = [];
    const r = await deleteScene(c.db, uid, { trash: async (p) => { trashed.push(p); await Deno.rename(p, `${bin}/${trashed.length}`); } });
    assert(r.ok && !r.objectLeft, JSON.stringify(r));
    assertEquals(sceneDocument(c.db, uid), undefined);
    assertEquals(allSceneVersions(c.db, uid), []);
    assertEquals(scenePicture(c.db, uid, again.ok ? again.v : 0), undefined);
    assertEquals(read(c.db, (d) => (d.prepare("SELECT count(*) AS n FROM series").get() as { n: number }).n), seriesBefore - 1, "only its DICOM object's series went");
    assert(trashed.some((p) => p.includes("SlicerAlbula-Scenes")), JSON.stringify(trashed));
    assertEquals(read(c.db, (d) => (d.prepare("SELECT count(*) AS n FROM reports WHERE kind = 'scene deleted'").get() as { n: number }).n), 1);
    const gone = await deleteScene(c.db, uid);
    assert(!gone.ok && gone.why.includes("no longer"));
  } finally {
    await Deno.remove(bin, { recursive: true }).catch(() => {});
    await c.done();
  }
});

Deno.test("scenes: a scene whose DICOM object is on the archive's list is not deleted, nothing goes (version 1's rule; critic 2026-11-20, piece 6, finding 3); the database lists every study a scene names (finding 4)", async () => {
  const c = await copy();
  try {
    const uid = read(c.db, (d) => (d.prepare("SELECT uid FROM scenes LIMIT 1").get() as { uid: string }).uid);
    const object = read(c.db, (d) => (d.prepare("SELECT series FROM attributes WHERE key = 'sceneUID' AND value = ?").get(uid) as { series: string }).series);
    const file = read(c.db, (d) => (d.prepare("SELECT file FROM images WHERE series = ?").get(object) as { file: string }).file);
    spoil(c.db, (d) => d.prepare("INSERT INTO archive (op, path, added, note) VALUES ('add', ?, ?, 'test')").run(file, new Date().toISOString()));
    const trashed: string[] = [];
    const r = await deleteScene(c.db, uid, { trash: async (p) => { trashed.push(p); } });
    assert(!r.ok && r.why.includes("archive") && !r.why.includes("/"), JSON.stringify(r));
    assert(sceneDocument(c.db, uid), "the scene stays");
    assert(read(c.db, (d) => d.prepare("SELECT 1 FROM series WHERE uid = ?").get(object)), "its object stays");
    assertEquals(trashed, []);
    assertEquals(read(c.db, (d) => (d.prepare("SELECT count(*) AS n FROM reports WHERE kind = 'scene deleted'").get() as { n: number }).n), 0);
    const { browse } = await import("./database.ts");
    const listed = browse(c.db).scenes.find((x) => x.uid === uid) as { studies?: string[]; study: string } | undefined;
    assert(listed?.studies?.length && listed.studies.includes(listed.study), JSON.stringify(listed));
  } finally {
    await c.done();
  }
});

Deno.test("scenes: times old and new (the time rule, 2026-11-21): a scene saved with an old UTC time and work kept with a new local time later in the day, which sorts first as text: the work is kept and offered, a save keeps it one step behind, and the list is newest first", async () => {
  const c = await copy();
  try {
    const study = read(c.db, (d) => (d.prepare("SELECT study FROM scenes LIMIT 1").get() as { study: string }).study);
    const base = { mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: {} as Record<string, unknown> };
    // Saved at 22:00 in Boston on the 20th, written the old way (UTC, "Z").
    const s1 = saveScene(c.db, { name: "late", study, document: base, producer: "t", origin: "local" }, () => "2026-11-21T03:00:00.000Z");
    assert(s1.ok);
    // Work an hour later, written the new way: as text "2026-11-20T23..." comes before "2026-11-21T03...".
    const changed = { ...base, description: "changed after the save" };
    const k = keepWork(c.db, s1.uid, changed, "2026-11-20T22:59:00.000-05:00", () => "2026-11-20T23:00:00.000-05:00");
    assert(k.ok && "at" in k, `kept, not stale: ${JSON.stringify(k)}`);
    const d = sceneDraft(c.db, s1.uid);
    assertEquals(d?.at, "2026-11-20T23:00:00.000-05:00", "the draft is offered");
    // A save at 23:30 keeps the states that led to it (one step behind), as with times of one form.
    const s2 = saveScene(c.db, { uid: s1.uid, fromV: 1, name: "late", study, document: changed, producer: "t", origin: "local" }, () => "2026-11-20T23:30:00.000-05:00");
    assert(s2.ok && s2.v === 2, JSON.stringify(s2));
    assertEquals(read(c.db, (x) => (x.prepare("SELECT COUNT(*) AS n FROM scene_work WHERE scene = ?").get(s1.uid) as { n: number }).n), 1);
    assertEquals(sceneDraft(c.db, s1.uid), null, "nothing unsaved after the save");
    // The browse list: this scene, saved last, first, though another scene's time sorts after it as text.
    const s3 = saveScene(c.db, { name: "early", study, document: { ...base, description: "other" }, producer: "t", origin: "local" }, () => "2026-11-21T02:00:00.000Z");
    assert(s3.ok);
    const order = browse(c.db).scenes.map((x) => String(x.uid)).filter((u) => u === s1.uid || u === s3.uid);
    assertEquals(order, [s1.uid, s3.uid]);
  } finally {
    await c.done();
  }
});

Deno.test("scenes: the unsaved work (step 5 piece 7, version 1's continuous states): kept only for a scene the database holds, not before the newest version, not twice the same; the draft is the newest after the newest version; a save keeps them one step behind; discarded, deleted with a version or the scene; a series a state names stays", async () => {
  const c = await copy();
  try {
    let clock = Date.parse("2026-11-20T12:00:00.000Z");
    const now = () => new Date(clock += 1000).toISOString();
    const [study, free] = read(c.db, (d) => {
      const st = (d.prepare("SELECT study FROM scenes LIMIT 1").get() as { study: string }).study;
      const used = new Set<string>();
      for (const r of d.prepare("SELECT document FROM scenes").all() as { document: Uint8Array }[]) {
        const doc = JSON.parse(new TextDecoder().decode(r.document));
        for (const n of Object.values(doc.nodes ?? {}) as Record<string, Record<string, unknown>>[]) { const s = (n.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID; if (typeof s === "string") used.add(s); }
      }
      return [st, (d.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid).find((u) => !used.has(u))!];
    });
    const base = { mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: {} as Record<string, unknown> };
    const s1 = saveScene(c.db, { name: "work", study, document: base, producer: "t", origin: "local" }, now);
    assert(s1.ok);
    const uid = s1.uid;
    const at = () => new Date(clock + 500).toISOString(); // the window's time, after the database's last
    // Not for a scene the database does not hold; not one taken before the newest version.
    const gone = keepWork(c.db, newUid(), base, at(), now);
    assert(!gone.ok && gone.gone, JSON.stringify(gone));
    assertEquals(keepWork(c.db, uid, base, "2026-01-01T00:00:00.000Z", now), { ok: true, skipped: "stale" });
    assertEquals(sceneDraft(c.db, uid), null, "nothing kept yet");
    // The same as the newest version: nothing unsaved, nothing kept.
    assertEquals(keepWork(c.db, uid, base, at(), now), { ok: true, skipped: "saved" });
    assertEquals(sceneDraft(c.db, uid), null);
    // A change: kept, and the draft; the same again is skipped.
    const changed = { ...base, nodes: { n1: { id: "n1", type: "image", dicom: { seriesInstanceUID: free } } } };
    const k1 = keepWork(c.db, uid, changed, at(), now);
    assert(k1.ok && "at" in k1);
    assertEquals(keepWork(c.db, uid, { ...changed, source: { producedAt: "later" } }, at(), now), { ok: true, skipped: "same" });
    const d1 = sceneDraft(c.db, uid);
    assert(d1 && d1.at === (k1 as { at: string }).at && JSON.stringify(d1.document.nodes) === JSON.stringify(changed.nodes), JSON.stringify(d1));
    // A series only the unsaved work names stays.
    await assertRejects(() => deleteSeries(c.db, [free], { trash: async (p) => { await Deno.remove(p); } }), Error, "the unsaved work of the scene “work”: it stays until that work is saved or discarded");
    // A newer state replaces the unsaved work before it (at most two states a scene: critic 2026-11-20, piece 7, finding 4).
    const changed2 = { ...changed, description: "a second change" };
    assert(keepWork(c.db, uid, changed2, at(), now).ok);
    assertEquals(read(c.db, (d) => (d.prepare("SELECT count(*) AS n FROM scene_work WHERE scene = ?").get(uid) as { n: number }).n), 1);
    assertEquals(sceneDraft(c.db, uid)?.document.description, "a second change");
    // The same as the unsaved work: skipped; the same as a state from before the newest version is not (finding 3), below.
    assertEquals(keepWork(c.db, uid, changed2, at(), now), { ok: true, skipped: "same" });
    // Discarded: the draft goes, the version stays.
    assertEquals(discardDraft(c.db, uid), 1);
    assertEquals(sceneDraft(c.db, uid), null);
    assert(sceneVersionDocument(c.db, uid, 1));
    // One step behind: states before version 2 stay after its save (they led to it), go at the save of version 3.
    const count = () => read(c.db, (d) => (d.prepare("SELECT count(*) AS n FROM scene_work WHERE scene = ?").get(uid) as { n: number }).n);
    assert(keepWork(c.db, uid, changed, at(), now).ok);
    const s2 = saveScene(c.db, { uid, fromV: 1, name: "work", study, document: changed, producer: "t", origin: "local" }, now);
    assert(s2.ok);
    assertEquals(sceneDraft(c.db, uid), null, "saved: no unsaved work");
    assertEquals(count(), 1, "the state that led to version 2 stays one step");
    // The screen back at what the state before version 2 showed, after version 2: kept, and offered (finding 3).
    assertEquals(read(c.db, (d) => (d.prepare("SELECT document FROM scene_work WHERE scene = ?").get(uid) as { document: Uint8Array }).document.length) > 0, true);
    assert("at" in (keepWork(c.db, uid, base, at(), now) as object));
    assert(sceneDraft(c.db, uid), "a change after version 2 is the draft");
    const s3 = saveScene(c.db, { uid, fromV: 2, name: "work", study, document: base, producer: "t", origin: "local" }, now);
    assert(s3.ok);
    assertEquals(count(), 1, "the state before version 2 went; the one that led to version 3 stays");
    // Deleting version 3 takes the states that led to it; deleting the scene takes the rest.
    assert(keepWork(c.db, uid, changed, at(), now).ok);
    assertEquals(count(), 2);
    assert(deleteSceneVersion(c.db, uid, 3, now).ok);
    assertEquals(count(), 1, "the state after version 3 (the draft) stays");
    const del = await deleteScene(c.db, uid, { trash: async () => {} });
    assert(del.ok);
    assertEquals(count(), 0);
  } finally {
    await c.done();
  }
});

Deno.test("scenes: the scene's copy in DICOM follows its newest version (step 5 piece 8a, version 1's syncSceneMrcom): written from it, the old one taken out, listed in the archive in its place when the old was; it reads back as the newest version", async () => {
  const c = await copy();
  const bin = await Deno.makeTempDir({ prefix: "albula trash " });
  try {
    const { keepSceneCopy, SCENE_UID_KEY } = await import("./scene-copy.ts");
    const { inArchive } = await import("./write.ts");
    const [uid, study] = read(c.db, (d) => { const r = d.prepare("SELECT uid, study FROM scenes LIMIT 1").get() as { uid: string; study: string }; return [r.uid, r.study]; });
    const objects = () => read(c.db, (d) => (d.prepare("SELECT series FROM attributes WHERE key = ? AND value = ?").all(SCENE_UID_KEY, uid) as { series: string }[]).map((x) => x.series));
    const filesOf = (s: string) => read(c.db, (d) => (d.prepare("SELECT file FROM images WHERE series = ?").all(s) as { file: string }[]).map((x) => x.file));
    const [old] = objects();
    assert(old, "the test database's scene has its copy");
    // The old copy listed in the archive: the new one takes its place there.
    spoil(c.db, (d) => d.prepare("INSERT INTO archive (op, path, added, note) VALUES ('add', ?, ?, 'test')").run(filesOf(old)[0], new Date().toISOString()));
    const doc = sceneDocument(c.db, uid)!;
    // Saved at a known moment, written later: the copy is dated by the save, in local time (the time rule, 2026-11-21).
    const savedAt = "2026-11-03T03:50:46.000Z";
    const s = saveScene(c.db, { uid, fromV: doc.v, name: "Copied", study, document: doc.document, producer: "Albula version 2, build test", origin: "local" }, () => savedAt);
    assert(s.ok);
    const trashed: string[] = [];
    const k = await keepSceneCopy(c.db, uid, "Albula version 2, build test", { trash: async (p) => { trashed.push(p); await Deno.rename(p, `${bin}/${trashed.length}`); } });
    assert(k.ok, JSON.stringify(k));
    assertEquals(k.replaced, [old]);
    const now = objects();
    assertEquals(now.length, 1);
    assert(now[0] !== old);
    assertEquals(read(c.db, (d) => d.prepare("SELECT 1 FROM series WHERE uid = ?").get(old)), undefined, "the old copy went");
    assertEquals(trashed.length, 1);
    const file = filesOf(now[0])[0];
    assert(file.startsWith("SlicerAlbula-Scenes/MRCOM/"), file);
    assertEquals(read(c.db, (d) => inArchive(d, c.db, [file])), [file], "the new copy is listed in the old one's place");
    assertEquals(read(c.db, (d) => (d.prepare("SELECT parent, kind FROM made_from WHERE child = ?").get(now[0]) as { parent: string; kind: string }).kind), "scene");
    const at = new Date(savedAt), p = (n: number) => String(n).padStart(2, "0");
    assertEquals(read(c.db, (d) => d.prepare("SELECT date, time FROM series WHERE uid = ?").get(now[0]) as { date: string; time: string }),
      { date: `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`, time: `${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}` },
      "listed at its save, in local time");
    // It reads back as the newest version, every field.
    const SL = new URL("../../../", import.meta.url).href;
    const io = await import(`${SL}logic/dicom-io.ts`), dj = await import(`${SL}logic/dcmjs.ts`), sc = await import(`${SL}logic/scene/mrcom-scene.ts`);
    io.setDicomLibrary(dj.default);
    const back = await sc.mrcomToScene(await Deno.readFile(`${c.db}/${file}`));
    const newest = sceneDocument(c.db, uid)!;
    assertEquals(JSON.stringify(back), JSON.stringify({ ...newest.document, uid }));
    assertEquals(newest.name, "Copied");
  } finally {
    await Deno.remove(bin, { recursive: true }).catch(() => {});
    await c.done();
  }
});

Deno.test("scenes: a scene's description (step 5 piece 9): every version takes it, none is added; a save keeps the stored one, whatever the page sent; a new scene takes its own; the copy in DICOM carries it after NOT FOR CLINICAL USE; emptied it goes; too long is refused in words", async () => {
  const c = await copy();
  try {
    const { keepSceneCopy, SCENE_UID_KEY } = await import("./scene-copy.ts");
    const [uid, study] = read(c.db, (d) => { const r = d.prepare("SELECT uid, study FROM scenes LIMIT 1").get() as { uid: string; study: string }; return [r.uid, r.study]; });
    const doc0 = sceneDocument(c.db, uid)!;
    assert(saveScene(c.db, { uid, fromV: doc0.v, name: doc0.name, study, document: doc0.document, producer: "t", origin: "local" }).ok);
    const versions = () => allSceneVersions(c.db, uid).length;
    const n = versions();
    const all = () => read(c.db, (d) => [
      ...(d.prepare("SELECT document FROM scenes WHERE uid = ?").all(uid) as { document: Uint8Array }[]),
      ...(d.prepare("SELECT document FROM scene_versions WHERE scene = ?").all(uid) as { document: Uint8Array }[]),
    ].map((r) => JSON.parse(new TextDecoder().decode(r.document)).sceneDescription));
    const d = describeScene(c.db, uid, "  Right kidney tumor, with arteries and veins  ");
    assert(d.ok);
    assertEquals(d.description, "Right kidney tumor, with arteries and veins");
    assertEquals(versions(), n, "no version added");
    assert(all().length >= 2 && all().every((x) => x === "Right kidney tumor, with arteries and veins"), JSON.stringify(all()));
    // A save of a document read before the change (or carrying another text) keeps the stored description.
    const doc1 = sceneDocument(c.db, uid)!;
    const saved = saveScene(c.db, { uid, fromV: doc1.v, name: doc1.name, study, document: { ...doc0.document, sceneDescription: "old text" }, producer: "t", origin: "local" });
    assert(saved.ok);
    assertEquals((sceneDocument(c.db, uid)!.document as { sceneDescription?: string }).sceneDescription, "Right kidney tumor, with arteries and veins");
    // A new scene (Save as…) takes the document's own.
    const fresh = saveScene(c.db, { name: "Copy", study, document: { ...doc0.document, sceneDescription: "The copy's own" }, producer: "t", origin: "local" });
    assert(fresh.ok);
    assertEquals((sceneDocument(c.db, fresh.uid)!.document as { sceneDescription?: string }).sceneDescription, "The copy's own");
    // The copy in DICOM: Image Comments, the warning first; the scene reads back whole.
    const rm = { trash: async (p: string) => { await Deno.remove(p); } };
    assert((await keepSceneCopy(c.db, uid, "t", rm)).ok);
    const SL = new URL("../../../", import.meta.url).href;
    const io = await import(`${SL}logic/dicom-io.ts`), dj = await import(`${SL}logic/dcmjs.ts`), sc = await import(`${SL}logic/scene/mrcom-scene.ts`);
    io.setDicomLibrary(dj.default);
    const fileOf = () => read(c.db, (db) => {
      const s = (db.prepare("SELECT series FROM attributes WHERE key = ? AND value = ?").get(SCENE_UID_KEY, uid) as { series: string }).series;
      return (db.prepare("SELECT file FROM images WHERE series = ?").get(s) as { file: string }).file;
    });
    const comments = async () => {
      const bytes = await Deno.readFile(`${c.db}/${fileOf()}`);
      const ds = dj.default.data.DicomMessage.readFile(bytes.slice().buffer).dict;
      return { text: String(ds["00204000"]?.Value?.[0] ?? "").trimEnd(), scene: await sc.mrcomToScene(bytes) };
    };
    const one = await comments();
    assertEquals(one.text, "NOT FOR CLINICAL USE. Right kidney tumor, with arteries and veins");
    assertEquals(JSON.stringify(one.scene), JSON.stringify({ ...sceneDocument(c.db, uid)!.document, uid }));
    // Unsaved work keeps the stored description, and takes a new one (critic 2026-11-21, piece 9, finding 5).
    const newest = sceneDocument(c.db, uid)!.document;
    const kept = keepWork(c.db, uid, { ...newest, sceneDescription: "stale", movedSomething: 1 }, new Date().toISOString());
    assert(kept.ok && "at" in kept, JSON.stringify(kept));
    assertEquals((sceneDraft(c.db, uid)!.document as { sceneDescription?: string }).sceneDescription, "Right kidney tumor, with arteries and veins");
    assert(describeScene(c.db, uid, "Changed while work was unsaved").ok);
    assertEquals((sceneDraft(c.db, uid)!.document as { sceneDescription?: string }).sceneDescription, "Changed while work was unsaved");
    // A new scene's description is held to the same limit.
    const tooLong = saveScene(c.db, { name: "Long", study, document: { ...doc0.document, sceneDescription: "x".repeat(SCENE_DESCRIPTION_MOST + 1) }, producer: "t", origin: "local" });
    assert(!tooLong.ok && /up to 1000 characters/.test(tooLong.why));
    // Emptied: gone from every version; the copy says the warning alone.
    assert(describeScene(c.db, uid, "").ok);
    assert(all().every((x) => x === undefined));
    assert((await keepSceneCopy(c.db, uid, "t", rm)).ok);
    assertEquals((await comments()).text, "NOT FOR CLINICAL USE");
    const long = describeScene(c.db, uid, "x".repeat(SCENE_DESCRIPTION_MOST + 1));
    assert(!long.ok && /up to 1000 characters/.test(long.why), JSON.stringify(long));
    const gone = describeScene(c.db, "2.25.1", "x");
    assert(!gone.ok && /no longer in the database/.test(gone.why));
  } finally {
    await c.done();
  }
});

Deno.test("scenes: a scene copied to another database, then described here, is the same scene there (critic 2026-11-21, piece 9, finding 1): a copy again brings the description along; a move takes the scene too, the new description there", async () => {
  const c = await copy();
  try {
    await Deno.mkdir(`${c.top}/databases/Second`);
    createRecord(`${c.top}/databases/Second/${RECORD_FILE}`).close();
    const from = { name: "Test Data", folder: c.db }, to = { name: "Second", folder: `${c.top}/databases/Second` };
    const rm = async (p: string) => { await Deno.remove(p); };
    const uid = read(c.db, (d) => (d.prepare("SELECT uid FROM scenes LIMIT 1").get() as { uid: string }).uid);
    const all = read(c.db, (d) => (d.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid));
    const there = () => (sceneDocument(to.folder, uid)?.document as { sceneDescription?: string } | undefined)?.sceneDescription;
    await transferSeries(from, to, all, { scenes: true, trash: rm });
    assertEquals(there(), undefined);
    assert(describeScene(c.db, uid, "First words").ok);
    const again = await transferSeries(from, to, all, { scenes: true, trash: rm });
    assert(again.scenesThere.includes(uid));
    assertEquals(there(), "First words", "a copy again brings it along");
    assert(describeScene(c.db, uid, "Second words").ok);
    const mv = await transferSeries(from, to, all, { move: true, scenes: true, trash: rm });
    const out = await removeTransferred(from, to, mv, { trash: rm });
    assertEquals(out.kept.filter((k) => k.uid === uid), [], JSON.stringify(out.kept));
    assertEquals(sceneDocument(from.folder, uid), undefined, "the scene left the first database");
    assertEquals(there(), "Second words");
  } finally {
    await c.done();
  }
});

Deno.test("scenes: the copy in DICOM takes turns (critic 2026-11-20, piece 8a, findings 2, 3, 6): two writings at once leave one copy; a delete at the same time leaves none tied to a scene that is gone; a rewrite that fails after a deleted newest version takes the old copy out", async () => {
  const c = await copy();
  try {
    const { keepSceneCopy, SCENE_UID_KEY } = await import("./scene-copy.ts");
    const uid = read(c.db, (d) => (d.prepare("SELECT uid FROM scenes LIMIT 1").get() as { uid: string }).uid);
    const tied = () => read(c.db, (d) => (d.prepare("SELECT series FROM attributes WHERE key = ? AND value = ?").all(SCENE_UID_KEY, uid) as { series: string }[]).map((x) => x.series));
    const rm = { trash: async (p: string) => { await Deno.remove(p); } };
    const [a, b] = await Promise.all([keepSceneCopy(c.db, uid, "t", rm), keepSceneCopy(c.db, uid, "t", rm)]);
    assert(a.ok && b.ok, JSON.stringify([a, b]));
    assertEquals(tied().length, 1, "one copy");
    // A failure with dropOnFailure (the scan's reference file gone): the old copy goes, nothing shows what no longer is.
    const doc = sceneDocument(c.db, uid)!.document as { nodes: Record<string, { type: string; dicom?: { instances?: string[] } }> };
    const first = Object.values(doc.nodes).find((n) => n.type === "image")!.dicom!.instances![0];
    const file = read(c.db, (d) => (d.prepare("SELECT file FROM images WHERE sop = ?").get(first) as { file: string }).file);
    const kept = await Deno.readFile(`${c.db}/${file}`);
    await Deno.remove(`${c.db}/${file}`);
    const f = await keepSceneCopy(c.db, uid, "t", { ...rm, dropOnFailure: true });
    assert(!f.ok);
    assertEquals(tied(), [], "the old copy went");
    await Deno.writeFile(`${c.db}/${file}`, kept);
    // A delete at the same time as a writing: afterward, no copy tied to the scene that went.
    assert((await keepSceneCopy(c.db, uid, "t", rm)).ok);
    const [, del] = await Promise.all([keepSceneCopy(c.db, uid, "t", rm), deleteScene(c.db, uid, rm)]);
    assert(del.ok, JSON.stringify(del));
    assertEquals(tied(), []);
  } finally {
    await c.done();
  }
});
