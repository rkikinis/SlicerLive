// SAVING A SCENE AND KEEPING ITS VERSIONS, IN THE RECORD FILE (Albula version 2, step 5 pieces 4 and 5; the database module
// is the one writer of a database: Ron, 2026-11-12). A scene's newest version is its row in `scenes`, as before (every
// reader of a scene is unchanged); each earlier version is a row in `scene_versions`, kept until a person deletes it.
//
// RON'S RULES FOR SAVING (2026-11-08, version 1's record of saving scenes, answered "1 yes 2 yes 3
// yes 4 by hand"): Save adds a version and never overwrites; a series is kept while any version uses it (the delete guard,
// write.ts, reads the versions too); old versions go only by hand. VERSION 1'S CONFLICT RULE (its scene design, section 6:
// "a save writes v = loaded v + 1 … if the file on disk has a v higher than the one this window loaded, the save asks"):
// a save names the version it was made from; if the scene has moved on since, the save is refused in words, and nothing
// is written.
//
// THE TABLE IS MADE ON FIRST USE (2026-11-19): only a save makes `scene_versions`; a database only read or opened is not
// changed. Every reader takes its absence as "no earlier versions". The record file's format number stays 1: the table is
// an addition no older reader trips over (move.ts and transfer.ts copy tables by name).

import type { DatabaseSync } from "node:sqlite";
import { hasTable, openRecord, realFolder } from "./record.ts";
import { oneStep } from "./write.ts";
import { localStamp, momentOf } from "../../core/local-time.ts";

/** The earlier versions' table, made on first use. */
export const VERSIONS_TABLE = `CREATE TABLE IF NOT EXISTS scene_versions (scene TEXT NOT NULL, v INTEGER NOT NULL, name TEXT NOT NULL,
  producer TEXT NOT NULL, produced_at TEXT NOT NULL, origin TEXT NOT NULL, document BLOB NOT NULL, PRIMARY KEY (scene, v))`;

/** EACH VERSION'S PICTURE (step 5 piece 4c; version 1's `<uid>.versions/v0004.jpg`, desktop/scene-versions.ts at v1: "its
 *  picture, taken at the save (small; the row's and the look's)"; Ron, 2026-11-08: "By image, I meant the screenshot taken at
 *  the time the scene was saved"). A table of its own, made by the first picture saved, as the versions' table is; kept in
 *  the same step as the version it shows. */
export const PICTURES_TABLE = `CREATE TABLE IF NOT EXISTS scene_pictures (scene TEXT NOT NULL, v INTEGER NOT NULL, picture BLOB NOT NULL,
  PRIMARY KEY (scene, v))`;
/** THE CONTINUOUS STATES, the unsaved work (step 5 piece 7; version 1's `<uid>.work/<UTC stamp>.mrson.json`,
 *  desktop/scene-versions.ts at v1; Ron, 2026-11-08: "continous sving until the user saves a view. At that point the continous
 *  viws leading up to the saved view can be removed", and "keep as draft"). A table of its own, made by the first state kept.
 *  `at`: when the database kept it (its order); `captured_at`: when the window took it. */
export const WORK_TABLE = `CREATE TABLE IF NOT EXISTS scene_work (scene TEXT NOT NULL, at TEXT NOT NULL, captured_at TEXT NOT NULL,
  document BLOB NOT NULL, PRIMARY KEY (scene, at))`;

/** Version 1's limits for a version's picture: a JPEG of at most 2 MB (desktop/scene-versions.ts at v1, putPicture). */
export const PICTURE_MAX_BYTES = 2_000_000;
/** Why a picture cannot be kept, in words; none when it can. */
export function pictureProblem(b: Uint8Array): string | undefined {
  if (b.byteLength > PICTURE_MAX_BYTES) return "the picture is larger than 2 MB";
  if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) return "the picture is not a JPEG";
  return undefined;
}

/** A new DICOM identifier of the 2.25 form (PS3.5 B.2: a random 128-bit number in decimal), as version 1 made a scene's. */
export function newUid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // a version 4 UUID, as PS3.5 B.2 derives it
  b[8] = (b[8] & 0x3f) | 0x80;
  let n = 0n;
  for (const x of b) n = (n << 8n) | BigInt(x);
  return `2.25.${n}`;
}

export interface SceneToSave {
  /** The scene saved again (its identifier), or none for a new scene. */
  uid?: string;
  /** The version this one was made from (the one opened, or saved last): a save over a newer one is refused. */
  fromV?: number;
  name: string;
  /** The study it is listed under (its first), and every study it names. */
  study: string;
  document: Record<string, unknown>;
  producer: string;
  origin: string;
  /** The picture taken at the save (a small JPEG), kept with this version. */
  picture?: Uint8Array;
}

/** `pictureLeftOut`: the scene was saved, its picture was not, and why (version 1 kept a save whose picture failed). */
export type SaveResult = { ok: true; uid: string; v: number; producedAt: string; pictureLeftOut?: string } | { ok: false; why: string };

/** Saves a scene: a new one as its first version; one saved before as its next version, the one before kept. The document
 *  is written with its identifier, version, name and time set here, so the stored copy says what the row says. */
export function saveScene(folder: string, s: SceneToSave, now = () => localStamp()): SaveResult {
  if (!s.name.trim()) return { ok: false, why: "A scene needs a name." };
  if (!s.study) return { ok: false, why: "A scene belongs to a study; none was named." };
  // The description's limit, as describeScene's (critic 2026-11-21, piece 9, finding 7): only a new scene's counts here, a
  // scene saved again keeps the stored one.
  const given = s.document.sceneDescription;
  if (!s.uid && typeof given === "string" && given.trim().length > SCENE_DESCRIPTION_MOST) return { ok: false, why: `A scene's description holds up to ${SCENE_DESCRIPTION_MOST} characters (a line or two); this one has ${given.trim().length}. Shorten it.` };
  const pictureLeftOut = s.picture ? pictureProblem(s.picture) : undefined;
  const keepPicture = (db: DatabaseSync, uid: string, v: number) => {
    if (!s.picture || pictureLeftOut) return;
    db.exec(PICTURES_TABLE);
    db.prepare("INSERT OR REPLACE INTO scene_pictures (scene, v, picture) VALUES (?,?,?)").run(uid, v, s.picture);
  };
  const said = pictureLeftOut ? { pictureLeftOut } : {};
  return oneStep(folder, (db) => {
    const at = now();
    if (s.uid) {
      const row = db.prepare("SELECT uid, name, producer, produced_at, v, origin, document FROM scenes WHERE uid = ?").get(s.uid) as
        { uid: string; name: string; producer: string; produced_at: string; v: number; origin: string; document: Uint8Array } | undefined;
      if (!row) return { ok: false, why: "This scene is no longer in the database (it was deleted, or the database was changed); save it as a new scene." } as SaveResult;
      if (s.fromV === undefined) return { ok: false, why: "A scene saved again must say which version it was made from; nothing was written." } as SaveResult;
      if (row.v !== s.fromV) {
        // "Changed", not "saved again": a version deleted elsewhere moves the newest too (critic 2026-11-20, piece 6, finding 10).
        return { ok: false, why: `This scene was changed elsewhere since you opened it (saved again, or a version deleted; its newest is now version ${row.v}); nothing was written. Save it as a new scene or as its newest version, or open it again.` } as SaveResult;
      }
      db.exec(VERSIONS_TABLE);
      db.prepare("INSERT OR IGNORE INTO scene_versions (scene, v, name, producer, produced_at, origin, document) VALUES (?,?,?,?,?,?,?)")
        .run(row.uid, row.v, row.name, row.producer, row.produced_at, row.origin, row.document);
      const v = row.v + 1;
      // THE SCENE'S DESCRIPTION IS THE DATABASE'S (step 5 piece 9): describeScene is its one writer for a scene saved before,
      // so a save carries the stored one, not the copy the page read when it opened the scene (changed since in the
      // database window, it would be written back). A new scene (Save as…) takes the document's.
      const stored = describedIn(row.document);
      const { sceneDescription: _given, ...rest } = s.document;
      const doc = new TextEncoder().encode(JSON.stringify({ ...rest, ...(stored ? { sceneDescription: stored } : {}), uid: row.uid, v, name: s.name }));
      db.prepare("UPDATE scenes SET study = ?, name = ?, producer = ?, produced_at = ?, v = ?, origin = ?, document = ? WHERE uid = ?")
        .run(s.study, s.name, s.producer, at, v, s.origin, doc, row.uid);
      keepPicture(db, row.uid, v);
      // ONE STEP BEHIND (version 1's keepVersion and pruneWork): the continuous states older than the version before this one
      // go; those that led to it stay until the next save.
      if (hasTable(db, "scene_work")) db.prepare("DELETE FROM scene_work WHERE scene = ? AND julianday(at) < julianday(?)").run(row.uid, row.produced_at);
      return { ok: true, uid: row.uid, v, producedAt: at, ...said } as SaveResult;
    }
    const uid = newUid();
    const doc = new TextEncoder().encode(JSON.stringify({ ...s.document, uid, v: 1, name: s.name }));
    db.prepare("INSERT INTO scenes (uid, study, name, producer, produced_at, v, origin, document) VALUES (?,?,?,?,?,?,?,?)")
      .run(uid, s.study, s.name, s.producer, at, 1, s.origin, doc);
    keepPicture(db, uid, 1);
    return { ok: true, uid, v: 1, producedAt: at, ...said } as SaveResult;
  });
}

/** A scene's earlier versions, newest first (none when it has none, or the table was never made). */
export function sceneVersions(folder: string, uid: string): { v: number; name: string; producedAt: string; producer: string }[] {
  const db = openRecord(folder);
  try {
    if (!hasTable(db, "scene_versions")) return [];
    return (db.prepare("SELECT v, name, produced_at, producer FROM scene_versions WHERE scene = ? ORDER BY v DESC").all(uid) as { v: number; name: string; produced_at: string; producer: string }[])
      .map((r) => ({ v: r.v, name: r.name, producedAt: r.produced_at, producer: r.producer }));
  } finally {
    db.close();
  }
}

/** A version's picture, or the newest version's when no number is given; none when it has none (version 1's getPicture). */
export function scenePicture(folder: string, uid: string, v?: number): Uint8Array | undefined {
  const db = openRecord(folder);
  try {
    if (!hasTable(db, "scene_pictures")) return undefined;
    const n = v ?? (db.prepare("SELECT v FROM scenes WHERE uid = ?").get(uid) as { v: number } | undefined)?.v;
    if (n === undefined) return undefined;
    return (db.prepare("SELECT picture FROM scene_pictures WHERE scene = ? AND v = ?").get(uid, n) as { picture: Uint8Array } | undefined)?.picture;
  } finally {
    db.close();
  }
}

/** RENAMES A SAVED SCENE, IN PLACE (version 1's renameScene, `desktop/scenes.ts` at v1): no new version; the name is the
 *  scene's in every version (version 1's critic, 2026-11-08, step 1, finding 13: deleting the newest took a rename back), so
 *  the row, its document and every earlier version's take it. A database never saved into keeps no versions' table and is
 *  given none. */
export function renameScene(folder: string, uid: string, name: string): { ok: true; name: string } | { ok: false; why: string } {
  const n = name.trim();
  if (!n) return { ok: false, why: "A scene needs a name." };
  return oneStep(folder, (db) => {
    const row = db.prepare("SELECT document FROM scenes WHERE uid = ?").get(uid) as { document: Uint8Array } | undefined;
    if (!row) return { ok: false, why: "This scene is no longer in the database (it was deleted, or the database was changed)." } as const;
    // A DOCUMENT THAT CANNOT BE READ IS LEFT AS IT IS (critic 2026-11-19, piece 4b, finding 5): the newest one refuses the
    // rename in words; an earlier one is skipped and the others take the name (version 1's rename skipped a version it could
    // not read).
    const renamed = (doc: Uint8Array): Uint8Array | undefined => {
      try {
        const d = JSON.parse(new TextDecoder().decode(doc));
        return d && typeof d === "object" && !Array.isArray(d) ? new TextEncoder().encode(JSON.stringify({ ...d, name: n })) : undefined;
      } catch {
        return undefined;
      }
    };
    const newest = renamed(row.document);
    if (!newest) return { ok: false, why: "This scene's saved file cannot be read, so it was not renamed. Its scans are still in the database." } as const;
    db.prepare("UPDATE scenes SET name = ?, document = ? WHERE uid = ?").run(n, newest, uid);
    if (hasTable(db, "scene_versions")) {
      for (const v of db.prepare("SELECT v, document FROM scene_versions WHERE scene = ?").all(uid) as { v: number; document: Uint8Array }[]) {
        const d = renamed(v.document);
        if (d) db.prepare("UPDATE scene_versions SET name = ?, document = ? WHERE scene = ? AND v = ?").run(n, d, uid, v.v);
      }
    }
    return { ok: true, name: n } as const;
  });
}

/** The longest description kept, in characters: "a line or two" (Ron's save sheet), well inside DICOM Image Comments' 10,240. */
export const SCENE_DESCRIPTION_MOST = 1000;

/** A stored document's scene description, or none (a document that cannot be read has none). */
function describedIn(doc: Uint8Array): string | undefined {
  try {
    const d = JSON.parse(new TextDecoder().decode(doc));
    return typeof d?.sceneDescription === "string" && d.sceneDescription ? d.sceneDescription as string : undefined;
  } catch {
    return undefined;
  }
}

/** A SAVED SCENE'S DESCRIPTION CHANGED, IN PLACE (step 5 piece 9; Ron, 2026-11-20, on the mockup
 *  mockups/save-as-descriptions-2026-11-20.html: one description per scene, kept as its name is): every version takes it,
 *  none is added, as renameScene does. Empty removes it. The text after, or why not, in words. */
export function describeScene(folder: string, uid: string, text: string): { ok: true; description: string } | { ok: false; why: string } {
  const t = text.trim();
  if (t.length > SCENE_DESCRIPTION_MOST) return { ok: false, why: `A scene's description holds up to ${SCENE_DESCRIPTION_MOST} characters (a line or two); this one has ${t.length}. Shorten it.` };
  return oneStep(folder, (db) => describeIn(db, uid, t));
}

/** describeScene's work inside a write already open (a copy between databases brings a description along: transfer.ts). */
export function describeIn(db: DatabaseSync, uid: string, t: string): { ok: true; description: string } | { ok: false; why: string } {
  {
    const row = db.prepare("SELECT document FROM scenes WHERE uid = ?").get(uid) as { document: Uint8Array } | undefined;
    if (!row) return { ok: false, why: "This scene is no longer in the database (it was deleted, or the database was changed)." } as const;
    // A document that cannot be read is left as it is, as a rename leaves it: the newest refuses in words, an earlier one is
    // skipped.
    const described = (doc: Uint8Array): Uint8Array | undefined => {
      try {
        const d = JSON.parse(new TextDecoder().decode(doc));
        if (!d || typeof d !== "object" || Array.isArray(d)) return undefined;
        const { sceneDescription: _old, ...rest } = d;
        return new TextEncoder().encode(JSON.stringify(t ? { ...rest, sceneDescription: t } : rest));
      } catch {
        return undefined;
      }
    };
    const newest = described(row.document);
    if (!newest) return { ok: false, why: "This scene's saved file cannot be read, so its description was not changed. Its scans are still in the database." } as const;
    db.prepare("UPDATE scenes SET document = ? WHERE uid = ?").run(newest, uid);
    if (hasTable(db, "scene_versions")) {
      for (const v of db.prepare("SELECT v, document FROM scene_versions WHERE scene = ?").all(uid) as { v: number; document: Uint8Array }[]) {
        const d = described(v.document);
        if (d) db.prepare("UPDATE scene_versions SET document = ? WHERE scene = ? AND v = ?").run(d, uid, v.v);
      }
    }
    // ITS UNSAVED WORK TOO (critic 2026-11-21, piece 9, finding 5: "Continue where I left off" brought the old description
    // back, and Save as… started with it): the description is the scene's, not the state's.
    if (hasTable(db, "scene_work")) {
      for (const w of db.prepare("SELECT at, document FROM scene_work WHERE scene = ?").all(uid) as { at: string; document: Uint8Array }[]) {
        const d = described(w.document);
        if (d) db.prepare("UPDATE scene_work SET document = ? WHERE scene = ? AND at = ?").run(d, uid, w.at);
      }
    }
    return { ok: true, description: t } as const;
  }
}

/** TWO DOCUMENTS OF ONE SCENE THAT DIFFER ONLY IN ITS DESCRIPTION (step 5 piece 9; critic 2026-11-21, finding 1: a scene
 *  copied to another database, then described, was left behind by a move as "not the same document"): the description
 *  the first one has, when that is all; undefined when they differ otherwise, or are the same. */
export function onlyDescriptionDiffers(here: Uint8Array, there: Uint8Array): { description: string } | undefined {
  try {
    const a = JSON.parse(new TextDecoder().decode(here)), b = JSON.parse(new TextDecoder().decode(there));
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return undefined;
    const { sceneDescription: da, ...ra } = a, { sceneDescription: db, ...rb } = b;
    if ((da ?? "") === (db ?? "") || JSON.stringify(ra) !== JSON.stringify(rb)) return undefined;
    return { description: typeof da === "string" ? da : "" };
  } catch {
    return undefined;
  }
}

/** One version of a saved scene, as its list shows it (step 5 piece 6a; version 1's listVersions, desktop/scene-versions.ts at
 *  v1): its number, name, description, when and by what it was saved, and whether it has a picture. */
export interface SceneVersion { v: number; name: string; description?: string; producedAt: string; producer: string; picture: boolean }

/** EVERY VERSION OF A SAVED SCENE, newest first: the newest (its row) and each earlier one. None when the scene is not here. */
export function allSceneVersions(folder: string, uid: string): SceneVersion[] {
  const db = openRecord(folder);
  try {
    const row = db.prepare("SELECT v, name, produced_at, producer, document FROM scenes WHERE uid = ?").get(uid) as
      { v: number; name: string; produced_at: string; producer: string; document: Uint8Array } | undefined;
    if (!row) return [];
    const pictures = new Set(hasTable(db, "scene_pictures")
      ? (db.prepare("SELECT v FROM scene_pictures WHERE scene = ?").all(uid) as { v: number }[]).map((r) => r.v) : []);
    const described = (doc: Uint8Array) => {
      try { const d = JSON.parse(new TextDecoder().decode(doc)); return typeof d?.description === "string" && d.description ? d.description as string : undefined; } catch { return undefined; }
    };
    const one = (r: { v: number; name: string; produced_at: string; producer: string; document: Uint8Array }): SceneVersion => {
      const description = described(r.document);
      return { v: r.v, name: r.name, ...(description ? { description } : {}), producedAt: r.produced_at, producer: r.producer, picture: pictures.has(r.v) };
    };
    const earlier = hasTable(db, "scene_versions")
      ? db.prepare("SELECT v, name, produced_at, producer, document FROM scene_versions WHERE scene = ? ORDER BY v DESC").all(uid) as { v: number; name: string; produced_at: string; producer: string; document: Uint8Array }[]
      : [];
    return [one(row), ...earlier.filter((e) => e.v !== row.v).map(one)];
  } finally {
    db.close();
  }
}

/** A version's document, as stored (the newest's from its row, an earlier one's from the versions' table); none when there
 *  is no such version or it cannot be read. */
export function sceneVersionDocument(folder: string, uid: string, v: number): { uid: string; name: string; v: number; newest: number; document: Record<string, unknown> } | undefined {
  const db = openRecord(folder);
  try {
    const row = db.prepare("SELECT v FROM scenes WHERE uid = ?").get(uid) as { v: number } | undefined;
    if (!row) return undefined;
    const r = (row.v === v
      ? db.prepare("SELECT name, document FROM scenes WHERE uid = ?").get(uid)
      : hasTable(db, "scene_versions") ? db.prepare("SELECT name, document FROM scene_versions WHERE scene = ? AND v = ?").get(uid, v) : undefined) as
      { name: string; document: Uint8Array } | undefined;
    if (!r) return undefined;
    try {
      const document = JSON.parse(new TextDecoder().decode(r.document));
      return document && typeof document === "object" && !Array.isArray(document) ? { uid, name: r.name, v, newest: row.v, document } : undefined;
    } catch {
      return undefined;
    }
  } finally {
    db.close();
  }
}

/** DELETES ONE VERSION OF A SAVED SCENE, BY HAND (step 5 piece 6a; Ron, 2026-11-08: "old versions go only by hand"; version
 *  1's deleteVersion). The newest deleted, the one before it becomes the scene's row, so the scene opens as that one. The
 *  scene's only version is not deleted here (that is deleting the scene, from the database window). What goes is kept in
 *  the record file's reports, as a scene moved out is (transfer.ts), and said in `removed`. Gives the newest version left. */
export function deleteSceneVersion(folder: string, uid: string, v: number, now = () => localStamp()): { ok: true; newest: number } | { ok: false; why: string } {
  return oneStep(folder, (db) => {
    const row = db.prepare("SELECT uid, study, name, producer, produced_at, v, origin, document FROM scenes WHERE uid = ?").get(uid) as
      { uid: string; study: string; name: string; producer: string; produced_at: string; v: number; origin: string; document: Uint8Array } | undefined;
    if (!row) return { ok: false, why: "This scene is no longer in the database." } as const;
    const earlier = hasTable(db, "scene_versions")
      ? db.prepare("SELECT v, name, producer, produced_at, origin, document FROM scene_versions WHERE scene = ? AND v <> ? ORDER BY v DESC").all(uid, row.v) as
        { v: number; name: string; producer: string; produced_at: string; origin: string; document: Uint8Array }[]
      : [];
    const target = v === row.v ? row : earlier.find((e) => e.v === v);
    if (!target) return { ok: false, why: `This scene has no version ${v}.` } as const;
    if (!earlier.length) return { ok: false, why: "This is the scene's only version. To delete the scene itself, use the database window." } as const;
    const at = now();
    db.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'scene version deleted', ?)").run(at, JSON.stringify({ uid, v, name: target.name, document: new TextDecoder().decode(target.document) }));
    db.prepare("INSERT INTO removed (path, bytes, why, at) VALUES (?, ?, ?, ?)").run(`scene ${uid} version ${v}`, target.document.length, "a version deleted by hand; its document is kept in this record file's reports", at);
    // THE STATES THAT LED TO IT GO WITH IT (version 1's removeWorkBetween, its critic 2026-11-08, finding 10): those after the
    // version before it, up to it. The unsaved work after the newest stays.
    if (hasTable(db, "scene_work")) {
      const prevAt = [row, ...earlier].filter((x) => x.v < v).map((x) => x.produced_at).sort((a, b) => momentOf(a) - momentOf(b)).at(-1) ?? "";
      db.prepare("DELETE FROM scene_work WHERE scene = ? AND (? = '' OR julianday(at) > julianday(?)) AND julianday(at) <= julianday(?)").run(uid, prevAt, prevAt, target.produced_at);
    }
    if (v === row.v) {
      // The one before becomes the scene's row.
      const prev = earlier[0];
      db.prepare("UPDATE scenes SET name = ?, producer = ?, produced_at = ?, v = ?, origin = ?, document = ? WHERE uid = ?")
        .run(prev.name, prev.producer, prev.produced_at, prev.v, prev.origin, prev.document, uid);
      db.prepare("DELETE FROM scene_versions WHERE scene = ? AND v = ?").run(uid, prev.v);
    } else {
      db.prepare("DELETE FROM scene_versions WHERE scene = ? AND v = ?").run(uid, v);
    }
    if (hasTable(db, "scene_pictures")) db.prepare("DELETE FROM scene_pictures WHERE scene = ? AND v = ?").run(uid, v);
    return { ok: true, newest: v === row.v ? earlier[0].v : row.v } as const;
  });
}

/** DELETES A SAVED SCENE (step 5 piece 6b; version 1's deleteScene, desktop/scenes.ts at v1, from the database window's
 *  Delete…): its row, every earlier version and their pictures; never a series it names. Its documents are kept in the
 *  record file's reports and the removal said in `removed`, as a version deleted by hand is. Its DICOM object (Steve
 *  Pieper's MRCOM, a series of its own, named by the series attribute `sceneUID`) goes with it, its file to the Trash
 *  (version 1: "its DICOM object goes with it"). An object whose file is on the archive's list refuses the whole delete
 *  before anything goes, as version 1's did (desktop/scenes.ts at v1 :211-214; critic 2026-11-20, piece 6, finding 3). If
 *  the object's own delete fails after the scene went, or the Trash refuses its file, the answer says what is left.
 *  DEVIATION: the scene's versions and pictures do not go to the Trash (version 1's did, where Put Back works): in version
 *  2 they are rows of the record file, not files (piece 5), so the Trash has nothing to hold; the documents are kept in
 *  the reports, the pictures go (finding 7). */
export async function deleteScene(folder: string, uid: string, opts: { trash?: (path: string) => Promise<void>; now?: () => string } = {}): Promise<{ ok: true; name: string; objects: number; objectLeft?: string } | { ok: false; why: string }> {
  // IN TURN WITH THE WRITING OF ITS COPY (scene-copy.ts; critic 2026-11-20, piece 8a, finding 3: a copy written while the
  // scene went was left tied to a scene that no longer was).
  const { copyTurn } = await import("./scene-copy.ts");
  return await copyTurn(folder, () => deleteSceneNow(folder, uid, opts));
}
async function deleteSceneNow(folder: string, uid: string, opts: { trash?: (path: string) => Promise<void>; now?: () => string }): Promise<{ ok: true; name: string; objects: number; objectLeft?: string } | { ok: false; why: string }> {
  const at = (opts.now ?? (() => localStamp()))();
  const { deleteSeries, inArchive } = await import("./write.ts");
  const root = realFolder(folder);
  const r = oneStep(root, (db) => {
    const row = db.prepare("SELECT name, v, document FROM scenes WHERE uid = ?").get(uid) as { name: string; v: number; document: Uint8Array } | undefined;
    if (!row) return { ok: false, why: "This scene is no longer in the database." } as const;
    const earlier = hasTable(db, "scene_versions")
      ? db.prepare("SELECT v, document FROM scene_versions WHERE scene = ?").all(uid) as { v: number; document: Uint8Array }[] : [];
    const objects = (db.prepare("SELECT series FROM attributes WHERE key = 'sceneUID' AND value = ?").all(uid) as { series: string }[]).map((x) => x.series);
    const work = hasTable(db, "scene_work") ? (db.prepare("SELECT count(*) AS n FROM scene_work WHERE scene = ?").get(uid) as { n: number }).n : 0;
    if (objects.length) {
      const files = (db.prepare(`SELECT file FROM images WHERE series IN (${objects.map(() => "?").join(",")})`).all(...objects) as { file: string | null }[])
        .map((x) => x.file ?? "").filter(Boolean);
      if (inArchive(db, root, files).length) {
        return { ok: false, why: "This scene's copy in DICOM is kept in the database's archive, which Albula never deletes from, so the scene stays. Nothing was deleted." } as const;
      }
    }
    db.prepare("INSERT INTO reports (at, kind, report) VALUES (?, 'scene deleted', ?)").run(at, JSON.stringify({
      uid, name: row.name, v: row.v, document: new TextDecoder().decode(row.document),
      earlier: earlier.map((e) => ({ v: e.v, document: new TextDecoder().decode(e.document) })),
    }));
    db.prepare("INSERT INTO removed (path, bytes, why, at) VALUES (?, ?, ?, ?)").run(`scene ${uid}`, row.document.length,
      `the scene “${row.name}” deleted, with ${earlier.length} earlier version${earlier.length === 1 ? "" : "s"}${work ? ` and its unsaved work (${work} state${work === 1 ? "" : "s"}, not kept)` : ""}; its documents are kept in this record file's reports`, at);
    db.prepare("DELETE FROM scenes WHERE uid = ?").run(uid);
    if (hasTable(db, "scene_versions")) db.prepare("DELETE FROM scene_versions WHERE scene = ?").run(uid);
    if (hasTable(db, "scene_pictures")) db.prepare("DELETE FROM scene_pictures WHERE scene = ?").run(uid);
    if (hasTable(db, "scene_work")) db.prepare("DELETE FROM scene_work WHERE scene = ?").run(uid); // its unsaved work too (piece 7)
    return { ok: true, name: row.name, objects } as const;
  });
  if (!r.ok) return r;
  if (!r.objects.length) return { ok: true, name: r.name, objects: 0 };
  // The words go to the person who pressed Delete…: what is left and what it means, no file paths (finding 3).
  try {
    const d = await deleteSeries(root, r.objects, { trash: opts.trash });
    if (d.notTrashed.length) return { ok: true, name: r.name, objects: r.objects.length, objectLeft: "Its copy in DICOM was taken out of the database, but the Trash refused its file, so the file is still in the database folder" };
    return { ok: true, name: r.name, objects: r.objects.length };
  } catch {
    return { ok: true, name: r.name, objects: r.objects.length, objectLeft: "Its copy in DICOM is still listed in the database as a series; it can be deleted there" };
  }
}

// ── the unsaved work: continuous states and the draft (step 5 piece 7; version 1's desktop/scene-versions.ts at v1) ──

/** What a state shows, for comparing two: its document without its identifier, version, and when and by what it was written
 *  (version 1's `content`), and without its name (a rename is saved at once, in place: not unsaved work). */
function content(doc: Record<string, unknown> | undefined): string {
  // The scene's description is the scene's, not the state's (step 5 piece 9): left aside, as the name is.
  return doc ? JSON.stringify({ ...doc, uid: undefined, source: undefined, v: undefined, capturedAt: undefined, name: undefined, sceneDescription: undefined }) : "";
}
const parse = (b: Uint8Array | undefined): Record<string, unknown> | undefined => {
  if (!b) return undefined;
  try { return JSON.parse(new TextDecoder().decode(b)) as Record<string, unknown>; } catch { return undefined; }
};

export type WorkKept = { ok: true; at: string } | { ok: true; skipped: "same" | "saved" | "stale" } | { ok: false; why: string; gone?: true };

/** KEEPS A CONTINUOUS STATE of a saved scene as its unsaved work (version 1's putWork): only for a scene this database holds
 *  (its critic 2026-11-08, step 1, finding 1: a state for a deleted scene made a folder no list showed); not one taken before
 *  the newest version (finding 11, by `capturedAt`, the window's time: `stale`); not one that shows what the unsaved work
 *  already shows (finding 6: an idle window wrote 720 identical states a night: `same`), nor what the newest version shows
 *  (nothing is unsaved: `saved`). Its time is the database's.
 *
 *  DEVIATION, with its reason: version 1 kept every state, a file each, since the version before the last. Here a scene's
 *  states are rows of the database's record file, whose space SQLite keeps when rows go (critic 2026-11-20, piece 7, finding 4:
 *  240 states of the 0.8 MB Martinos scene took the file from 2 MB to 150 MB, and it stayed 152 MB after they went). Nothing in
 *  either version reads any state but the newest, so a new state replaces the unsaved work before it: a scene holds at most
 *  two, the unsaved work after its newest version and, one step behind as in version 1, the last state that led to that
 *  version (kept until the next save). The space they free is used again by the next. */
export function keepWork(folder: string, uid: string, document: Record<string, unknown>, capturedAt: string, now = () => localStamp()): WorkKept {
  return oneStep(folder, (db) => {
    const row = db.prepare("SELECT produced_at, document FROM scenes WHERE uid = ?").get(uid) as { produced_at: string; document: Uint8Array } | undefined;
    if (!row) return { ok: false, why: "This scene is no longer in the database; its work was not kept.", gone: true } as WorkKept;
    if (momentOf(capturedAt) <= momentOf(row.produced_at)) return { ok: true, skipped: "stale" } as WorkKept;
    const draft = hasTable(db, "scene_work")
      ? db.prepare("SELECT document FROM scene_work WHERE scene = ? AND julianday(at) > julianday(?) ORDER BY julianday(at) DESC LIMIT 1").get(uid, row.produced_at) as { document: Uint8Array } | undefined
      : undefined;
    // Compared with the unsaved work there is, else with the newest version (critic, finding 3: a state the same as one from
    // before the newest version was skipped, and nothing was offered).
    if (draft && content(parse(draft.document)) === content(document)) return { ok: true, skipped: "same" } as WorkKept;
    if (!draft && content(parse(row.document)) === content(document)) return { ok: true, skipped: "saved" } as WorkKept;
    db.exec(WORK_TABLE);
    let at = now();
    // Two in the same millisecond: the later one a millisecond on, so neither replaces the other.
    while (db.prepare("SELECT 1 FROM scene_work WHERE scene = ? AND at = ?").get(uid, at)) at = localStamp(new Date(Date.parse(at) + 1));
    db.prepare("DELETE FROM scene_work WHERE scene = ? AND julianday(at) > julianday(?)").run(uid, row.produced_at); // the unsaved work before it
    // The stored description, as a save keeps it (step 5 piece 9: describeScene is its one writer).
    const stored = describedIn(row.document);
    const { sceneDescription: _given, ...rest } = document;
    db.prepare("INSERT INTO scene_work (scene, at, captured_at, document) VALUES (?,?,?,?)")
      .run(uid, at, capturedAt, new TextEncoder().encode(JSON.stringify({ ...rest, ...(stored ? { sceneDescription: stored } : {}), uid })));
    return { ok: true, at } as WorkKept;
  });
}

/** THE DRAFT (version 1's readDraft): the newest continuous state kept after the newest version, unless it shows the same as
 *  that version (its critic, finding 10); none otherwise. */
export function sceneDraft(folder: string, uid: string): { at: string; document: Record<string, unknown> } | null {
  const db = openRecord(folder);
  try {
    if (!hasTable(db, "scene_work")) return null;
    const row = db.prepare("SELECT produced_at, document FROM scenes WHERE uid = ?").get(uid) as { produced_at: string; document: Uint8Array } | undefined;
    if (!row) return null;
    const last = db.prepare("SELECT at, document FROM scene_work WHERE scene = ? AND julianday(at) > julianday(?) ORDER BY julianday(at) DESC LIMIT 1").get(uid, row.produced_at) as { at: string; document: Uint8Array } | undefined;
    const doc = parse(last?.document);
    if (!last || !doc || content(doc) === content(parse(row.document))) return null;
    return { at: last.at, document: doc };
  } finally {
    db.close();
  }
}

/** DISCARDS THE DRAFT (version 1's discardDraft, the offer's "Discard it"): the states kept after the newest version go; the
 *  versions stay. How many went. */
export function discardDraft(folder: string, uid: string): number {
  return oneStep(folder, (db) => {
    if (!hasTable(db, "scene_work")) return 0;
    const row = db.prepare("SELECT produced_at FROM scenes WHERE uid = ?").get(uid) as { produced_at: string } | undefined;
    if (!row) return 0;
    return Number(db.prepare("DELETE FROM scene_work WHERE scene = ? AND julianday(at) > julianday(?)").run(uid, row.produced_at).changes);
  });
}
