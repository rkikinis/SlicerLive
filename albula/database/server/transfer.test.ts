// Step 2's tests of transfer between databases (STEP-2.md item 7): a copy arrives whole and identical with its records
// and scenes and is recorded in both; a move removes only on the second step, only what arrived whole, and a scan a
// scene staying behind uses stays. On a throwaway copy of the test database and a new, empty one beside it.

import { assert, assertEquals } from "jsr:@std/assert";
import { createRecord, openRecord, RECORD_FILE } from "./record.ts";
import { moveAll, SHARED_FILE } from "./move.ts";
import { setAttribute } from "./write.ts";
import { readTransfers, removeTransferred, transferSeries } from "./transfer.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

Deno.test("transfer: a copy arrives whole with its records and scenes, recorded in both; a move removes on the second step only", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula transfer " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await Deno.mkdir(`${top}/databases/Second`);
    createRecord(`${top}/databases/Second/${RECORD_FILE}`).close();
    const from = { name: "Test Data", folder: `${top}/databases/Test Data` }, to = { name: "Second", folder: `${top}/databases/Second` };
    const q = <T>(f: string, sql: string, ...a: string[]) => { const d = openRecord(f); try { return d.prepare(sql).all(...a) as T[]; } finally { d.close(); } };
    const all = q<{ uid: string; modality: string }>(from.folder, "SELECT uid, modality FROM series");
    const scan = q<{ series: string }>(from.folder, "SELECT series FROM copies")[0].series;
    setAttribute(from.folder, scan, "collection", "Pilot");

    // A copy of everything, with the scenes.
    const r = await transferSeries(from, to, all.map((s) => s.uid), { scenes: true });
    assertEquals(r.failed, []);
    assertEquals(r.differ, []);
    // Every series but the scene's copy in DICOM, which the second database writes anew (piece 8a).
    const copyUids = q<{ series: string }>(from.folder, "SELECT series FROM attributes WHERE key = 'sceneUID'").map((x) => x.series);
    const scansOnly = all.map((s) => s.uid).filter((u) => !copyUids.includes(u)).sort();
    assertEquals(r.identical.sort(), scansOnly);
    const inSecond = q<{ uid: string }>(to.folder, "SELECT uid FROM series").map((x) => x.uid);
    assertEquals(inSecond.filter((u) => !q<{ series: string }>(to.folder, "SELECT series FROM attributes WHERE key = 'sceneUID'").some((a) => a.series === u)).sort(), scansOnly);
    assertEquals(inSecond.length, scansOnly.length + 1, "and its own copy of the scene");
    assertEquals(q<{ value: string }>(to.folder, "SELECT value FROM attributes WHERE series = ? AND key = 'collection'", scan).map((x) => x.value), ["Pilot"]);
    // Carried: the records whose both ends are now in the target (one whose parent is in another database stays behind).
    const both = q<{ n: number }>(from.folder, "SELECT COUNT(*) AS n FROM made_from WHERE child IN (SELECT uid FROM series) AND (parent IS NULL OR parent IN (SELECT uid FROM series))")[0].n;
    assertEquals(q<{ n: number }>(to.folder, "SELECT COUNT(*) AS n FROM made_from")[0].n, both);
    assert(r.scenes > 0, "the scene came along");
    assertEquals(readTransfers(to.folder).map((t) => t.direction), ["copied in"]);
    assertEquals(readTransfers(from.folder).map((t) => t.direction), ["copied out"]);
    // The copied scan got its working copy in the second database.
    assertEquals(q<{ series: string }>(to.folder, "SELECT series FROM copies").map((x) => x.series).includes(scan), true);
    // Again: nothing twice.
    const again = await transferSeries(from, to, all.map((s) => s.uid), { scenes: true });
    assertEquals([again.added, again.scenes, again.already], [0, 0, q<{ n: number }>(from.folder, "SELECT COUNT(*) AS n FROM images WHERE series NOT IN (SELECT series FROM attributes WHERE key = 'sceneUID')")[0].n]);

    // A move of one scan the scene uses, without its scene: it stays in the first database (the copy stays too).
    const free = all.find((s) => s.uid !== scan && s.modality !== "OT")!;
    const mv = await transferSeries(from, to, [scan], { move: true });
    const trashed: string[] = [];
    const rm = await removeTransferred(from, to, { ...mv, scenesThere: [] }, { trash: async (p) => { trashed.push(p); await Deno.remove(p); } });
    // (A result made from it that no scene uses goes, as in version 1: the scene holds only what it names.)
    assertEquals(q<{ uid: string }>(from.folder, "SELECT uid FROM series WHERE uid = ?", scan).length, 1);
    assert(rm.kept.some((k) => k.uid === scan && /still used by the scene/.test(k.reason)), JSON.stringify(rm.kept));
    // With its scene: it goes, and the scene with it; the second database keeps both.
    const mv2 = await transferSeries(from, to, [scan, ...(free ? [free.uid] : [])], { move: true, scenes: true });
    const rm2 = await removeTransferred(from, to, mv2, { trash: async (p) => { trashed.push(p); await Deno.remove(p); } });
    assert(rm2.series >= 1, JSON.stringify(rm2));
    assertEquals(q<{ uid: string }>(from.folder, "SELECT uid FROM series WHERE uid = ?", scan), []);
    assertEquals(q<{ uid: string }>(to.folder, "SELECT uid FROM series WHERE uid = ?", scan).length, 1);
    assertEquals(readTransfers(from.folder)[0].direction, "moved out");
    assertEquals(readTransfers(to.folder)[0].direction, "move finished");
    assert(trashed.length > 0);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("transfer: a scene whose add-on block holds strings shaped like identifiers that name no series (a version, a decimal, its study) still moves with its series (critic 2026-11-19, qa/2026-11-19-delete-guard.md finding 1)", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula transfer " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await Deno.mkdir(`${top}/databases/Second`);
    createRecord(`${top}/databases/Second/${RECORD_FILE}`).close();
    const from = { name: "Test Data", folder: `${top}/databases/Test Data` }, to = { name: "Second", folder: `${top}/databases/Second` };
    const db = openRecord(from.folder, true);
    const sc = db.prepare("SELECT uid, study, document FROM scenes").all() as { uid: string; study: string; document: Uint8Array }[];
    assertEquals(sc.length, 1);
    const doc = JSON.parse(new TextDecoder().decode(sc[0].document));
    doc.extensions = { "some-addon": { v: 1, state: { version: "0.2.0", opacity: "1.5", study: sc[0].study } } };
    db.prepare("UPDATE scenes SET document = ? WHERE uid = ?").run(new TextEncoder().encode(JSON.stringify(doc)), sc[0].uid);
    const all = (db.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid);
    const copies = (db.prepare("SELECT series FROM attributes WHERE key = 'sceneUID'").all() as { series: string }[]).map((r) => r.series);
    db.close();
    const mv = await transferSeries(from, to, all, { move: true, scenes: true });
    const rm = await removeTransferred(from, to, mv, { trash: async (p: string) => { await Deno.remove(p); } });
    // Every scan, and the scene; its copy in DICOM went with the scene, not as a scan (step 5 piece 8a).
    assertEquals([rm.series, rm.scenes], [all.length - copies.length, 1], JSON.stringify(rm.kept));
    const left = openRecord(from.folder);
    try { assertEquals(left.prepare("SELECT count(*) AS n FROM series").get(), { n: 0 }); } finally { left.close(); }
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("transfer: a scan a scene staying behind names only in its unsaved work stays, with its reason; the move's removal does not fail (critic 2026-11-20, piece 7, finding 2)", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const { keepWork, saveScene } = await import("./scenes.ts");
  const top = await Deno.makeTempDir({ prefix: "albula transfer " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await Deno.mkdir(`${top}/databases/Second`);
    createRecord(`${top}/databases/Second/${RECORD_FILE}`).close();
    const from = { name: "Test Data", folder: `${top}/databases/Test Data` }, to = { name: "Second", folder: `${top}/databases/Second` };
    const q = <T>(f: string, sql: string, ...a: string[]) => { const d = openRecord(f); try { return d.prepare(sql).all(...a) as T[]; } finally { d.close(); } };
    // The test database's own scene names every scan: its nodes are taken out here, so a scan is named only by the unsaved
    // work below (the copy in DICOM, a scene's own series, does not travel as a scan: step 5 piece 8a).
    const w0 = openRecord(from.folder, true);
    try {
      for (const r of w0.prepare("SELECT uid, document FROM scenes").all() as { uid: string; document: Uint8Array }[]) {
        const d = JSON.parse(new TextDecoder().decode(r.document));
        d.nodes = {};
        w0.prepare("UPDATE scenes SET document = ? WHERE uid = ?").run(new TextEncoder().encode(JSON.stringify(d)), r.uid);
      }
    } finally { w0.close(); }
    const docs = q<{ document: Uint8Array }>(from.folder, "SELECT document FROM scenes").map((r) => new TextDecoder().decode(r.document)).join("\n");
    const unnamed = q<{ uid: string }>(from.folder, "SELECT uid FROM series WHERE uid NOT IN (SELECT series FROM attributes WHERE key = 'sceneUID')").map((r) => r.uid).filter((u) => !docs.includes(u));
    assert(unnamed.length >= 1, "a series no saved scene names");
    const study = q<{ study: string }>(from.folder, "SELECT study FROM scenes LIMIT 1")[0].study;
    const named = (u: string) => ({ mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: { n1: { id: "n1", type: "image", dicom: { seriesInstanceUID: u } } } });
    // A scene that stays: its newest version names no moved scan; its unsaved work names the first unnamed one.
    const s = saveScene(from.folder, { name: "stays", study, document: { mrson: 0, extensionsUsed: ["albula-scene/3"], nodes: {} }, producer: "t", origin: "local" });
    assert(s.ok);
    assert(keepWork(from.folder, s.uid, named(unnamed[0]), new Date(Date.now() + 1000).toISOString()).ok);
    const mv = await transferSeries(from, to, unnamed, { move: true });
    const rm = await removeTransferred(from, to, { ...mv, scenesThere: [] }, { trash: async (p) => { await Deno.remove(p); } });
    assertEquals(q<{ uid: string }>(from.folder, "SELECT uid FROM series WHERE uid = ?", unnamed[0]).length, 1, "the scan the unsaved work names stays");
    assert(rm.kept.some((k) => k.uid === unnamed[0] && /still used by the unsaved work of the scene “stays”/.test(k.reason)), JSON.stringify(rm.kept));
    for (const u of unnamed.slice(1)) assertEquals(q<{ uid: string }>(from.folder, "SELECT uid FROM series WHERE uid = ?", u), [], "the others went");
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("transfer: a scene that arrives gets its own copy in DICOM; in a move the old copy goes with its scene, not as a scan result (critic 2026-11-20, piece 8a, finding 1)", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula transfer " });
  try {
    await Deno.mkdir(`${top}/databases`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    await Deno.mkdir(`${top}/databases/Second`);
    createRecord(`${top}/databases/Second/${RECORD_FILE}`).close();
    const from = { name: "Test Data", folder: `${top}/databases/Test Data` }, to = { name: "Second", folder: `${top}/databases/Second` };
    const q = <T>(f: string, sql: string, ...a: string[]) => { const d = openRecord(f); try { return d.prepare(sql).all(...a) as T[]; } finally { d.close(); } };
    const uid = q<{ uid: string }>(from.folder, "SELECT uid FROM scenes")[0].uid;
    const copies = (f: string) => q<{ series: string; file: string }>(f, "SELECT a.series, i.file FROM attributes a JOIN images i ON i.series = a.series WHERE a.key = 'sceneUID' AND a.value = ?", uid);
    const oldCopy = copies(from.folder);
    assertEquals(oldCopy.length, 1);
    const scans = q<{ uid: string }>(from.folder, "SELECT uid FROM series WHERE uid NOT IN (SELECT series FROM attributes WHERE key = 'sceneUID')").map((r) => r.uid);
    const mv = await transferSeries(from, to, scans, { move: true, scenes: true });
    assert(!mv.series.some((s) => s.uid === oldCopy[0].series), "the copy did not travel as a scan result");
    const there = copies(to.folder);
    assertEquals(there.length, 1, "the second database wrote its own copy");
    assert(there[0].file.startsWith("SlicerAlbula-Scenes/MRCOM/"), there[0].file);
    const rm = await removeTransferred(from, to, mv, { trash: async (p) => { await Deno.remove(p); } });
    assert(rm.scenes >= 1, JSON.stringify(rm));
    assertEquals(copies(from.folder), [], "the old copy went with its scene");
    assertEquals(q(from.folder, "SELECT 1 FROM series WHERE uid = ?", oldCopy[0].series), []);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

