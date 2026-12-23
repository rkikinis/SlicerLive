// TRANSFER BETWEEN DATABASES: copy or move series from one database to another (step 2, STEP-2.md item 7). Moved from
// version 1's desktop/db-transfer.ts, with its rules (Ron, 2026-10-02: "There should be a user accessible copy/move
// patient or study from one db to the other"): an original scan is never held twice in one database; a move is
// careful -- nothing leaves the first database until every image has arrived and been read back identical, and then
// only on a second press; every transfer is recorded in BOTH databases.
//   1. COPY through the import (import.ts): the same layout, "already there" by SOPInstanceUID.
//   2. CHECK every image: the file the target's catalog names for it, byte for byte against the source's, and never the
//      same file under two names.
//   3. CARRY what DICOM does not hold: the "made from" records (both ends in the target) and series attributes of the
//      series that arrived whole, and the scenes of their studies. Each database has its own record file now, so there is
//      always something to carry (version 1's shared file made it nothing between two databases in one folder).
//   4. RECORD, in both record files (table `transfers`): what happened, no more.
//   5. A move's removal is a separate call (`removeTransferred`), for the series step 2 found whole and identical,
//      checked again first; a series a scene staying behind uses stays; then the scenes that went with them.
// A move takes along the results made from its scans (a result stays with what it was made from).
// A scene's versions go with it (below, where its rows are moved); its unsaved work does not (said where the scenes are
// moved).

import { everySceneDocument, hasTable, openRecord, realFolder } from "./record.ts";
import { describeIn, onlyDescriptionDiffers, PICTURES_TABLE, VERSIONS_TABLE } from "./scenes.ts";
import { backfillSeries, movedFromVersion1, recordSource } from "./provenance.ts";
import { importFilesWithin, type ImportProgress } from "./import.ts";
import { deleteSeries, inArchive, normalPath, oneStep, seriesNamedByScene } from "./write.ts";
import { keepSceneCopy } from "./scene-copy.ts";
import { localStamp } from "../../core/local-time.ts";

const UID = /^[0-9][0-9.]{0,63}$/;

export interface TransferSide { name: string; folder: string }
export interface TransferProgress { phase: "reading" | "copying" | "checking" | "carrying" | "ready" | "removing" | "done"; series: number; seriesDone: number; images?: number; imagesDone?: number }
export interface TransferredSeries { uid: string; study: string; patientID: string; patientName: string; modality: string; description: string; instances: number }
export interface TransferResult {
  series: TransferredSeries[];
  withTheirScans: number;
  added: number;
  instances: number;
  already: number;
  identical: string[];
  differ: { uid: string; description: string; missing: number; different: number; same?: number }[];
  failed: { uid: string; description: string; error: string }[];
  madeFrom: number;
  attributes: number;
  scenes: number;
  /** Every scene of the source the target now holds (copied now or before): a move takes them along. */
  scenesThere: string[];
  notes: string[];
  ms: number;
}
export interface RemoveResult { series: number; files: number; scenes: number; outside: { description: string; files: number }[]; kept: { uid: string; description: string; reason: string }[] }

type Rec = ReturnType<typeof openRecord>;
const withRead = <T>(folder: string, fn: (db: Rec) => T): T => {
  const db = openRecord(folder);
  try {
    return fn(db);
  } finally {
    db.close();
  }
};
const marks = (n: number) => Array.from({ length: n }, () => "?").join(",");

export function describe(folder: string, uids: string[]): TransferredSeries[] {
  if (!uids.length) return [];
  return withRead(folder, (db) => db.prepare(`SELECT s.uid, s.study, COALESCE(p.patient_id, '') AS patientID, COALESCE(p.name, '') AS patientName,
    COALESCE(s.modality, '') AS modality, COALESCE(s.description, '') AS description, (SELECT COUNT(*) FROM images i WHERE i.series = s.uid) AS instances
    FROM series s LEFT JOIN studies st ON st.uid = s.study LEFT JOIN patients p ON p.id = st.patient WHERE s.uid IN (${marks(uids.length)})`).all(...uids) as unknown as TransferredSeries[]);
}

/** Image -> file, as a catalog names them, for these series (absolute; `raw` as the row has it). */
function filesBySop(folder: string, uids: string[]): Map<string, { series: string; file: string; raw: string }> {
  const root = realFolder(folder);
  const m = new Map<string, { series: string; file: string; raw: string }>();
  if (!uids.length) return m;
  withRead(root, (db) => {
    for (const r of db.prepare(`SELECT sop, series, file FROM images WHERE series IN (${marks(uids.length)})`).all(...uids) as { sop: string; series: string; file: string | null }[]) {
      if (r.file) m.set(r.sop, { series: r.series, file: r.file.startsWith("/") ? r.file : `${root}/${r.file}`, raw: r.file });
    }
  });
  return m;
}

/** The very same file under two names: one device, one inode. */
export async function sameFile(a: string, b: string): Promise<boolean> {
  const [sa, sb] = await Promise.all([Deno.stat(a), Deno.stat(b)]);
  return sa.dev === sb.dev && sa.ino !== null && sa.ino === sb.ino;
}

/** Byte for byte. */
export async function sameBytes(a: string, b: string): Promise<boolean> {
  const [sa, sb] = await Promise.all([Deno.stat(a), Deno.stat(b)]);
  if (sa.size !== sb.size) return false;
  using fa = await Deno.open(a, { read: true });
  using fb = await Deno.open(b, { read: true });
  const ba = new Uint8Array(1 << 20), bb = new Uint8Array(1 << 20);
  const full = async (f: Deno.FsFile, buf: Uint8Array) => {
    let n = 0;
    while (n < buf.length) {
      const k = await f.read(buf.subarray(n));
      if (!k) break;
      n += k;
    }
    return n;
  };
  for (;;) {
    const na = await full(fa, ba), nb = await full(fb, bb);
    if (na !== nb) return false;
    if (na === 0) return true;
    for (let i = 0; i < na; i++) if (ba[i] !== bb[i]) return false;
  }
}

async function compare(images: [string, { file: string }][], dst: Map<string, { file: string }>): Promise<{ missing: number; different: number; same: number }> {
  let missing = 0, different = 0, same = 0;
  for (const [sop, a] of images) {
    const b = dst.get(sop);
    if (!b) { missing++; continue; }
    if (await sameFile(a.file, b.file).catch(() => false)) { same++; continue; }
    if (!(await sameBytes(a.file, b.file).catch(() => false))) different++;
  }
  return { missing, different, same };
}

/** The results made from these series in this database (children of children too). Not a scene's copy in DICOM: it goes
 *  with its scene, and the receiving database writes its own (scene-copy.ts; critic 2026-11-20, piece 8a, finding 1). */
function resultsMadeFrom(folder: string, uids: string[]): string[] {
  const edges = withRead(folder, (db) => db.prepare("SELECT child, parent FROM made_from WHERE parent IS NOT NULL AND kind <> 'scene'").all() as { child: string; parent: string }[]);
  const kids = new Map<string, string[]>();
  for (const e of edges) kids.set(e.parent, [...(kids.get(e.parent) ?? []), e.child]);
  const seen = new Set(uids), out: string[] = [], stack = [...uids];
  while (stack.length) for (const c of kids.get(stack.pop()!) ?? []) if (!seen.has(c)) { seen.add(c); out.push(c); stack.push(c); }
  const here = new Set(describe(folder, out).map((s) => s.uid));
  return out.filter((u) => here.has(u));
}

const sceneKey = (r: { study: string; name: string; produced_at: string; v: number }) => `${r.study}\u0000${r.name}\u0000${r.produced_at}\u0000${r.v}`;
const patientsOf = (s: TransferredSeries[]) => [...new Map(s.map((x) => [`${x.patientID}\u0000${x.patientName}`, { id: x.patientID, name: x.patientName }])).values()];

function record(folder: string, direction: string, other: TransferSide, what: Record<string, unknown>) {
  oneStep(realFolder(folder), (db) => db.prepare("INSERT INTO transfers (at, direction, other, what) VALUES (?,?,?,?)")
    .run(localStamp(), direction, JSON.stringify({ name: other.name, folder: other.folder }), JSON.stringify(what)));
}

/** Copies `uids` from one database to the other, checks every image, carries the records and scenes, records both. */
export async function transferSeries(from: TransferSide, to: TransferSide, uids: string[], opts: { move?: boolean; scenes?: boolean; by?: string; trash?: (p: string) => Promise<void>; onProgress?: (p: TransferProgress) => void } = {}): Promise<TransferResult> {
  const t0 = performance.now();
  if (realFolder(from.folder) === realFolder(to.folder)) throw new Error("The two are the same database (one folder, perhaps under two names).");
  uids = [...new Set(uids)].filter((u) => UID.test(u));
  if (!uids.length) throw new Error("Nothing was chosen.");
  const notes: string[] = [];
  // A SCENE'S COPY IN DICOM IS NOT TRANSFERRED AS A SERIES, even chosen: it goes with its scene, and the receiving database
  // writes its own from the scene (scene-copy.ts; critic 2026-11-20, piece 8a, finding 1).
  const sceneCopies = new Set(withRead(from.folder, (db) => (db.prepare("SELECT series FROM attributes WHERE key = 'sceneUID'").all() as { series: string }[]).map((x) => x.series)));
  const chosenCopies = uids.filter((u) => sceneCopies.has(u));
  if (chosenCopies.length) {
    uids = uids.filter((u) => !sceneCopies.has(u));
    notes.push(`${chosenCopies.length === 1 ? "A scene's copy in DICOM was" : `${chosenCopies.length} scenes' copies in DICOM were`} not copied as ${chosenCopies.length === 1 ? "a series" : "series"}: ${opts.scenes ? `${to.name} writes its own from the scene` : "it goes with its scene"}.`);
    if (!uids.length) throw new Error("Nothing was chosen but scenes' copies in DICOM, which go with their scenes.");
  }
  let withTheirScans = 0;
  if (opts.move) {
    const extra = resultsMadeFrom(from.folder, uids).filter((u) => !uids.includes(u));
    withTheirScans = extra.length;
    uids = [...uids, ...extra];
    if (extra.length) notes.push(`${extra.length === 1 ? "One result" : `${extra.length} results`} made from these scans ${extra.length === 1 ? "goes" : "go"} with them.`);
  }
  const prog: TransferProgress = { phase: "reading", series: uids.length, seriesDone: 0 };
  opts.onProgress?.({ ...prog });
  const series = describe(from.folder, uids);
  const gone = uids.filter((u) => !series.some((s) => s.uid === u));
  if (gone.length) notes.push(`${gone.length} of the chosen scans ${gone.length === 1 ? "is" : "are"} not in ${from.name} any more.`);
  const failed: TransferResult["failed"] = [];

  // 1. Copy.
  const src = filesBySop(from.folder, series.map((s) => s.uid));
  const imp = await importFilesWithin(to.folder, [...new Set([...src.values()].map((v) => v.file))], {
    onProgress: (p: ImportProgress) => {
      if (p.phase === "reading") Object.assign(prog, { phase: "reading", images: p.files, imagesDone: p.read });
      else Object.assign(prog, { phase: "copying", series: p.series, seriesDone: p.seriesDone });
      opts.onProgress?.({ ...prog });
    },
  }, { how: "transfer", from: from.name });
  failed.push(...imp.failed);
  if (imp.skippedCount) notes.push(`${imp.skippedCount} file${imp.skippedCount === 1 ? "" : "s"} of ${from.name} could not be read and ${imp.skippedCount === 1 ? "was" : "were"} not copied.`);
  notes.push(...imp.notes);

  // 2. Check every image.
  Object.assign(prog, { phase: "checking", series: series.length, seriesDone: 0 });
  opts.onProgress?.({ ...prog });
  const dst = filesBySop(to.folder, series.map((s) => s.uid));
  const identical: string[] = [], differ: TransferResult["differ"] = [];
  const bySeries = new Map<string, [string, { series: string; file: string; raw: string }][]>();
  for (const e of src) bySeries.set(e[1].series, [...(bySeries.get(e[1].series) ?? []), e]);
  for (const s of series) {
    const images = bySeries.get(s.uid) ?? [];
    if (!images.length) failed.push({ uid: s.uid, description: s.description, error: `its catalog in ${from.name} names no image files` });
    const c = await compare(images, dst);
    if (c.missing || c.different || c.same) differ.push({ uid: s.uid, description: s.description, missing: c.missing, different: c.different, ...(c.same ? { same: c.same } : {}) });
    else if (images.length && !failed.some((f) => f.uid === s.uid)) identical.push(s.uid);
    prog.seriesDone++;
    opts.onProgress?.({ ...prog });
  }

  // 3. Carry the records of the series that arrived whole, and the scenes of their studies.
  prog.phase = "carrying";
  opts.onProgress?.({ ...prog });
  let madeFrom = 0, attributes = 0, scenes = 0;
  const scenesThere: string[] = [];
  const set = new Set(identical);
  // Where each came from in the first database, read from its record first when it has no rows yet (a database from before
  // stage 1), so the first way in travels with it (the critic of piece 6, finding 2).
  oneStep(realFolder(from.folder), (db) => {
    const has = hasTable(db, "series_source") ? db.prepare("SELECT 1 FROM series_source WHERE series = ? LIMIT 1") : undefined;
    const moved = movedFromVersion1(db);
    for (const u of identical) if (!has?.get(u) && db.prepare("SELECT 1 FROM series WHERE uid = ?").get(u)) backfillSeries(db, u, moved);
  });
  const carried = withRead(from.folder, (db) => ({
    edges: (db.prepare("SELECT * FROM made_from").all() as Record<string, unknown>[]).filter((e) => set.has(String(e.child)) || (e.parent && set.has(String(e.parent)))),
    attrs: (db.prepare("SELECT * FROM attributes").all() as Record<string, unknown>[]).filter((a) => set.has(String(a.series))),
    // Where each came from before (stage 1, piece 6): carried; the transfer's own row is its import's.
    sources: hasTable(db, "series_source") ? (db.prepare("SELECT * FROM series_source ORDER BY id").all() as Record<string, unknown>[]).filter((r) => set.has(String(r.series))) : [],
    scenes: opts.scenes ? db.prepare("SELECT * FROM scenes").all() as Record<string, unknown>[] : [],
    // A scene's earlier versions go with it (step 5 piece 5: kept in `scene_versions`, made on a scene's first save).
    versions: opts.scenes && hasTable(db, "scene_versions") ? db.prepare("SELECT * FROM scene_versions").all() as Record<string, unknown>[] : [],
    // And each version's picture (step 5 piece 4c: `scene_pictures`, made by the first picture saved).
    pictures: opts.scenes && hasTable(db, "scene_pictures") ? db.prepare("SELECT * FROM scene_pictures").all() as Record<string, unknown>[] : [],
  }));
  const studies = new Set(series.map((s) => s.study));
  const arrived: string[] = [];
  const described: string[] = [];
  oneStep(realFolder(to.folder), (db) => {
    const inTarget = (u: unknown) => !!db.prepare("SELECT 1 FROM series WHERE uid = ?").get(String(u));
    for (const e of carried.edges) {
      if (!inTarget(e.child) || (e.parent && !inTarget(e.parent))) continue;
      if (db.prepare("SELECT 1 FROM made_from WHERE child = ? AND COALESCE(parent, '') = COALESCE(?, '') AND kind = ? AND label = ?").get(String(e.child), e.parent as string | null, String(e.kind), String(e.label))) continue;
      db.prepare("INSERT INTO made_from (child, parent, kind, label, detail, author, created_at) VALUES (?,?,?,?,?,?,?)")
        .run(String(e.child), e.parent as string | null, String(e.kind), String(e.label), e.detail as string | null, e.author as string | null, String(e.created_at));
      madeFrom++;
    }
    for (const r of carried.sources) {
      // Carried once: a row the target holds already (same way in, place and time) is not written again; a transfer from
      // the target itself is not a way into it (the critic of piece 6, finding 3).
      if (!inTarget(r.series)) continue;
      if (r.how === "transfer" && r.from_where === to.name) continue;
      if (hasTable(db, "series_source") && db.prepare("SELECT 1 FROM series_source WHERE series = ? AND how = ? AND COALESCE(from_where, '') = COALESCE(?, '') AND at = ?").get(String(r.series), String(r.how), r.from_where as string | null, String(r.at))) continue;
      recordSource(db, String(r.series), { how: String(r.how), ...(r.from_where ? { from: String(r.from_where) } : {}), ...(r.unknown ? { unknown: String(r.unknown) } : {}) }, String(r.at));
    }
    for (const a of carried.attrs) {
      db.prepare("INSERT OR REPLACE INTO attributes (series, key, value, source, recorded) VALUES (?,?,?,?,?)").run(String(a.series), String(a.key), String(a.value), String(a.source), String(a.recorded));
      attributes++;
    }
    const there = new Set((db.prepare("SELECT study, name, produced_at, v FROM scenes").all() as { study: string; name: string; produced_at: string; v: number }[]).map(sceneKey));
    for (const r of carried.scenes as { uid: string; study: string; name: string; producer: string; produced_at: string; v: number; origin: string; document: Uint8Array }[]) {
      if (!studies.has(r.study)) continue;
      // THE SAME SCENE THERE, ITS DESCRIPTION CHANGED HERE SINCE (step 5 piece 9; critic 2026-11-21, finding 1): the
      // description comes along, in every version there, and its copy in DICOM is written again; the scene is there.
      const same = db.prepare("SELECT document FROM scenes WHERE uid = ?").get(r.uid) as { document: Uint8Array } | undefined;
      const newer = same ? onlyDescriptionDiffers(r.document, same.document) : undefined;
      if (newer && describeIn(db, r.uid, newer.description).ok) { scenesThere.push(r.uid); described.push(r.uid); continue; }
      if (there.has(sceneKey(r))) { scenesThere.push(r.uid); continue; }
      if (db.prepare("SELECT 1 FROM scenes WHERE uid = ?").get(r.uid)) { notes.push(`The scene “${r.name}” was not copied: another scene with its identifier is there.`); continue; }
      db.prepare("INSERT INTO scenes (uid, study, name, producer, produced_at, v, origin, document) VALUES (?,?,?,?,?,?,?,?)")
        .run(r.uid, r.study, r.name, r.producer, r.produced_at, r.v, r.origin, r.document);
      const versions = (carried.versions as { scene: string; v: number; name: string; producer: string; produced_at: string; origin: string; document: Uint8Array }[]).filter((x) => x.scene === r.uid);
      if (versions.length) {
        db.exec(VERSIONS_TABLE);
        for (const x of versions) db.prepare("INSERT OR IGNORE INTO scene_versions (scene, v, name, producer, produced_at, origin, document) VALUES (?,?,?,?,?,?,?)")
          .run(x.scene, x.v, x.name, x.producer, x.produced_at, x.origin, x.document);
      }
      const pictures = (carried.pictures as { scene: string; v: number; picture: Uint8Array }[]).filter((x) => x.scene === r.uid);
      if (pictures.length) {
        db.exec(PICTURES_TABLE);
        for (const x of pictures) db.prepare("INSERT OR IGNORE INTO scene_pictures (scene, v, picture) VALUES (?,?,?)").run(x.scene, x.v, x.picture);
      }
      scenes++;
      scenesThere.push(r.uid);
      arrived.push(r.uid);
    }
  });
  // EACH SCENE THAT ARRIVED GETS ITS COPY IN DICOM HERE (version 1's importScene: "an imported scene gets its DICOM object
  // here"; critic 2026-11-20, piece 8a, finding 1).
  for (const uid of [...arrived, ...described]) {
    // A described scene's old copy goes to the Trash as a save's does (it had one; an arriving scene has none there yet).
    const c = await keepSceneCopy(to.folder, uid, "", { trash: opts.trash });
    if (!c.ok) {
      console.error(`scene ${uid}: its copy in DICOM in ${to.name}: ${c.why}`);
      notes.push(`A scene arrived without its copy in DICOM; saving it once in ${to.name} writes it.`);
    }
  }

  // 4. Record, in both.
  const all = series.length, whole = identical.length;
  const base = {
    patients: patientsOf(series), studies: [...studies],
    series: series.map((s) => ({ uid: s.uid, modality: s.modality, description: s.description, instances: s.instances })),
    ...(scenes ? { scenes } : {}),
    checked: whole === all ? `all ${all} scans arrived whole and identical` : `${whole} of ${all} scans arrived whole and identical; ${all - whole} did not`,
    ...(opts.move ? { waiting: `a move: removal from ${from.name} waits for the second press` } : {}),
    by: opts.by ?? "Albula",
  };
  record(to.folder, "copied in", from, base);
  record(from.folder, "copied out", to, base);
  prog.phase = opts.move ? "ready" : "done";
  opts.onProgress?.({ ...prog });
  return { series, withTheirScans, added: imp.series.length, instances: imp.instances, already: imp.already, identical, differ, failed, madeFrom, attributes, scenes, scenesThere, notes, ms: Math.round(performance.now() - t0) };
}

/**
 * A move's second step: takes out of the first database the series `transferSeries` found whole and identical in the
 * second, checked again now; a series a scene staying in the first database uses stays there; then the scenes that went
 * with them.
 */
export async function removeTransferred(from: TransferSide, to: TransferSide, result: TransferResult, opts: { by?: string; trash?: (p: string) => Promise<void> } = {}): Promise<RemoveResult> {
  const kept: RemoveResult["kept"] = [];
  const out: RemoveResult = { series: 0, files: 0, scenes: 0, outside: [], kept };
  if (realFolder(from.folder) === realFolder(to.folder)) {
    for (const uid of result.identical) kept.push({ uid, description: result.series.find((s) => s.uid === uid)?.description ?? "", reason: "the two are the same database" });
    return out;
  }
  const src = filesBySop(from.folder, result.identical), dst = filesBySop(to.folder, result.identical);
  const bySeries = new Map<string, [string, { series: string; file: string; raw: string }][]>();
  for (const e of src) bySeries.set(e[1].series, [...(bySeries.get(e[1].series) ?? []), e]);
  const archived = withRead(from.folder, (db) => {
    const l = new Set<string>();
    for (const a of db.prepare("SELECT op, path FROM archive ORDER BY seq").all() as { op: string; path: string }[]) a.op === "add" ? l.add(normalPath(realFolder(from.folder), a.path)) : l.delete(normalPath(realFolder(from.folder), a.path));
    return l;
  });
  const ok: string[] = [];
  for (const uid of result.identical) {
    const s = result.series.find((x) => x.uid === uid)!;
    const images = bySeries.get(uid) ?? [];
    const c = await compare(images, dst);
    if (!images.length) kept.push({ uid, description: s.description, reason: `no longer in ${from.name}` });
    else if (c.missing || c.different || c.same) kept.push({ uid, description: s.description, reason: `not whole and identical in ${to.name} any more` });
    else if (images.some(([, v]) => archived.has(normalPath(realFolder(from.folder), v.raw)))) kept.push({ uid, description: s.description, reason: `in ${from.name}'s archive, so it stays there (the copy in ${to.name} stays too)` });
    else ok.push(uid);
  }
  // The scenes moving with them: a scene copied to the second database whose scans all leave the first.
  const okSet = new Set(ok);
  const scenesHere = withRead(from.folder, (db) => db.prepare("SELECT uid, name, v, document FROM scenes").all() as { uid: string; name: string; v: number; document: Uint8Array }[]);
  const seriesHere = withRead(from.folder, (db) => new Set((db.prepare("SELECT uid FROM series").all() as { uid: string }[]).map((r) => r.uid)));
  const named = (d: Uint8Array) => seriesNamedByScene(JSON.parse(new TextDecoder().decode(d)), (u) => seriesHere.has(u));
  // A scene's copy in DICOM goes with the scene (below); one listed in the archive, which the app never deletes from, keeps
  // its scene here (version 1's deleteScene refused the same way; critic 2026-11-20, piece 8a, finding 1).
  const copiesOf = withRead(from.folder, (db) => {
    const m = new Map<string, { series: string[]; listed: boolean }>();
    for (const a of db.prepare("SELECT series, value FROM attributes WHERE key = 'sceneUID'").all() as { series: string; value: string }[]) {
      const e = m.get(a.value) ?? { series: [], listed: false };
      e.series.push(a.series);
      const files = (db.prepare("SELECT file FROM images WHERE series = ?").all(a.series) as { file: string | null }[]).map((x) => x.file ?? "").filter(Boolean);
      if (inArchive(db, realFolder(from.folder), files).length) e.listed = true;
      m.set(a.value, e);
    }
    return m;
  });
  const listedCopy = scenesHere.filter((s) => copiesOf.get(s.uid)?.listed && result.scenesThere.includes(s.uid));
  for (const s of listedCopy) kept.push({ uid: s.uid, description: s.name, reason: `its copy in DICOM is in ${from.name}'s archive, so the scene stays there (the one in ${to.name} stays too)` });
  const leaving = scenesHere.filter((s) => result.scenesThere.includes(s.uid) && !listedCopy.includes(s) && named(s.document).every((u) => okSet.has(u))).map((s) => s.uid);
  // One by one: a scan a scene staying here still uses stays, in any of its versions or its unsaved work (the delete guard
  // reads them all, write.ts; critic 2026-11-20, piece 7, finding 2: one named only there failed the whole removal); the
  // others go.
  const staying = withRead(from.folder, (db) => everySceneDocument(db)).filter((d) => !leaving.includes(d.uid));
  for (const s of staying) {
    let names: string[];
    try { names = named(s.document); } catch { continue; } // an unreadable one: the delete guard says so in words
    for (const u of names) if (okSet.has(u)) {
      okSet.delete(u);
      ok.splice(ok.indexOf(u), 1);
      const which = s.v === 0 ? "the unsaved work of the scene" : "the scene";
      kept.push({ uid: u, description: result.series.find((x) => x.uid === u)?.description ?? "", reason: `still used by ${which} “${s.name}” in ${from.name}, so it stays there (the copy in ${to.name} stays too)` });
    }
  }
  const removed: TransferredSeries[] = [];
  if (ok.length) {
    const r = await deleteSeries(from.folder, ok, { leaving, trash: opts.trash, why: `moved to ${to.name}` });
    out.series = r.series;
    out.files = r.files.length;
    for (const uid of ok) removed.push(result.series.find((x) => x.uid === uid)!);
    const rawToSeries = new Map([...src.values()].map((v) => [v.raw, v.series]));
    const outsideBy = new Map<string, number>();
    for (const raw of r.leftInPlace) { const u = rawToSeries.get(raw); if (u) outsideBy.set(u, (outsideBy.get(u) ?? 0) + 1); }
    for (const [u, n] of outsideBy) out.outside.push({ description: result.series.find((x) => x.uid === u)?.description ?? "", files: n });
    // The scenes that went with them: held by the second database, every scan of theirs gone from the first.
    // Only when the second database holds the scene byte for byte; listed as removed, its document kept in the first
    // database's reports so it can be put back (critic 2026-11-12, build, finding 5: version 1 put it in the Trash).
    // Its copy in DICOM goes with it, below (the second database wrote its own when the scene arrived).
    let there = withRead(to.folder, (db) => new Map((db.prepare("SELECT uid, document FROM scenes").all() as { uid: string; document: Uint8Array }[]).map((r) => [r.uid, r.document])));
    // A SCENE THERE THAT DIFFERS ONLY IN ITS DESCRIPTION (step 5 piece 9; critic 2026-11-21, finding 1: the move left it
    // behind as "not the same document"): the description here is the newer, so it goes there first, with its copy in DICOM.
    const toDescribe = leaving.map((uid) => {
      const s = scenesHere.find((x) => x.uid === uid), d = there.get(uid);
      const newer = s && d ? onlyDescriptionDiffers(s.document, d) : undefined;
      return newer ? { uid, description: newer.description } : undefined;
    }).filter((x): x is { uid: string; description: string } => !!x);
    if (toDescribe.length) {
      oneStep(realFolder(to.folder), (db) => { for (const x of toDescribe) describeIn(db, x.uid, x.description); });
      for (const x of toDescribe) {
        const c = await keepSceneCopy(to.folder, x.uid, "", { trash: opts.trash, dropOnFailure: true });
        if (!c.ok) console.error(`scene ${x.uid} in ${to.name}: its copy in DICOM: ${c.why}`);
      }
      there = withRead(to.folder, (db) => new Map((db.prepare("SELECT uid, document FROM scenes").all() as { uid: string; document: Uint8Array }[]).map((r) => [r.uid, r.document])));
    }
    const left: string[] = [];
    const same = (a: Uint8Array | undefined, b: Uint8Array) => !!a && a.length === b.length && a.every((v, i) => v === b[i]);
    oneStep(realFolder(from.folder), (db) => {
      const at = localStamp();
      for (const uid of leaving) {
        const s = scenesHere.find((x) => x.uid === uid)!;
        if (named(s.document).some((u) => db.prepare("SELECT 1 FROM series WHERE uid = ?").get(u))) continue;
        if (!same(there.get(uid), s.document)) { kept.push({ uid, description: s.name, reason: `the scene in ${to.name} is not the same document, so it stays here too` }); continue; }
        db.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'scene moved out', ?)").run(at, JSON.stringify({ uid, name: s.name, to: to.name, document: new TextDecoder().decode(s.document) }));
        const work = hasTable(db, "scene_work") ? (db.prepare("SELECT count(*) AS n FROM scene_work WHERE scene = ?").get(uid) as { n: number }).n : 0;
        db.prepare("INSERT INTO removed (path, bytes, why, at) VALUES (?, ?, ?, ?)").run(`scene ${uid}`, s.document.length, `moved to ${to.name}, where it is byte for byte; its document is kept in this record file's reports${work ? `; its unsaved work (${work} state${work === 1 ? "" : "s"}) was not carried` : ""}`, at); // critic 2026-11-20, piece 7, finding 10
        out.scenes += Number(db.prepare("DELETE FROM scenes WHERE uid = ?").run(uid).changes);
        left.push(uid);
        if (hasTable(db, "scene_versions")) db.prepare("DELETE FROM scene_versions WHERE scene = ?").run(uid); // its earlier versions went with it
        if (hasTable(db, "scene_pictures")) db.prepare("DELETE FROM scene_pictures WHERE scene = ?").run(uid); // and their pictures
        // Its unsaved work is not carried (version 1's carryVersions: "the continuous states (unsaved work) are not carried")
        // and does not stay behind a scene that left (step 5 piece 7).
        if (hasTable(db, "scene_work")) db.prepare("DELETE FROM scene_work WHERE scene = ?").run(uid);
      }
    });
    // THE COPIES IN DICOM OF THE SCENES THAT LEFT go with them (to the Trash); a failure is said, the move stands.
    const copies = left.flatMap((u) => copiesOf.get(u)?.series ?? []);
    if (copies.length) {
      await deleteSeries(from.folder, copies, { leaving: left, trash: opts.trash, why: `moved to ${to.name} with its scene` }).catch((e) => {
        console.error(`the moved scenes' copies in DICOM stayed in ${from.name}: ${(e as Error).message}`);
      });
    }
    const entry = {
      patients: patientsOf(removed), studies: [...new Set(removed.map((s) => s.study))],
      series: removed.map((s) => ({ uid: s.uid, modality: s.modality, description: s.description, instances: s.instances })),
      ...(out.scenes ? { scenes: out.scenes } : {}),
      checked: `each read back whole and identical in ${to.name} just before it was removed from ${from.name}`,
      by: opts.by ?? "Albula",
    };
    record(from.folder, "moved out", to, entry);
    record(to.folder, "move finished", from, entry);
  }
  return out;
}

/** A move the person chose not to finish: said in both records. */
export function recordKept(from: TransferSide, to: TransferSide, result: TransferResult, by = "Albula"): void {
  const entry = { patients: patientsOf(result.series), studies: [...new Set(result.series.map((s) => s.study))],
    series: result.series.map((s) => ({ uid: s.uid, modality: s.modality, description: s.description, instances: s.instances })), checked: "nothing was removed", by };
  record(from.folder, "move not finished: kept in both", to, entry);
  record(to.folder, "move not finished: kept in both", from, entry);
}

/** The newest `limit` entries of a database's record of transfers, newest first. */
export function readTransfers(folder: string, limit = 200): { at: string; direction: string; other: { name: string; folder: string }; what: Record<string, unknown> }[] {
  return withRead(folder, (db) => (db.prepare("SELECT at, direction, other, what FROM transfers ORDER BY rowid DESC LIMIT ?").all(limit) as { at: string; direction: string; other: string; what: string }[])
    .map((r) => ({ at: r.at, direction: r.direction, other: JSON.parse(r.other), what: JSON.parse(r.what) })));
}
