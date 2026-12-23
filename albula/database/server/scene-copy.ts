// THE SCENE'S COPY IN DICOM, KEPT IN STEP WITH ITS NEWEST VERSION (Albula version 2, step 5 piece 8a). Version 1's
// `desktop/scene-mrcom.ts` (storeSceneAsMrcom, syncSceneMrcom), moved into the database module, the one writer of a
// database. Ron, 2026-10-29: the scenes "must be converted to the new format"; a scene's DICOM object holds "only the final
// version, if there is more than one of the same thing". So a database holds ONE object per scene, written from its newest
// version: after a save, a rename, and a delete of the newest version; it goes with the scene (scenes.ts deleteScene).
//
// THE OBJECT: Steve Pieper's MRCOM scene bundle in reference mode (his writer, `logic/mrcom/write.ts`), through version 1's
// converter (`logic/scene/mrcom-scene.ts`): one DICOM Secondary Capture whose private block carries the whole scene file
// (every field that is not a node travels in one node of Albula's own type), naming its scans by their DICOM identifiers
// and carrying none of their voxels (tens of kilobytes). Checked 2026-11-20 on every saved scene of the six databases and
// on a scene saved by version 2 (27 of 27 read back identical, 5 to 79 ms each). Version 1's code is loaded at run time, as
// the converter's readers are (convert.ts).
//
// WHO CALLS IT (version 1's five callers): a save, a rename, a delete of the newest version (addresses.ts), and a scene that
// arrives by a copy or a move (transfer.ts; version 1's importScene). A scene's delete takes its copies (scenes.ts).
//
// ORDER, AND WHERE IT DIFFERS FROM VERSION 1: after a save the new object is written first and the old one taken out after,
// so a failure leaves the copy of the version before, which still exists (version 1 took the old out first). After a rename
// or a delete of the newest version a failure takes the old one out (`dropOnFailure`), as version 1 did: it would show a
// name or a version that no longer is (critic 2026-11-20, piece 8a, finding 6). The archive's rule is version 1's: a listed
// object is replaced in the list by the new one (Ron: "only the final version"), the new one listed before the old is taken
// out, so the list never holds neither (finding 4). A failure never fails the save, rename or delete that asked for it: it
// is said to the caller, who says it to the person after a save (version 1's notice) and logs it otherwise.
//
// ONE AT A TIME PER DATABASE (finding 2 and 3: a save and a rename, or a copy and a scene's delete, at once left two copies,
// or one tied to a scene that was gone): every writing of a copy and every delete of a scene takes its turn (`copyTurn`).

import { joined, sceneObjectParts } from "./image-comments.ts";
import { openRecord, realFolder } from "./record.ts";
import { addSeries, deleteSeries, inArchive, oneStep, setAttribute } from "./write.ts";
import { localStamp } from "../../core/local-time.ts";

/** Where the objects go, inside the database folder (version 1's). */
export const MRCOM_FOLDER = "SlicerAlbula-Scenes/MRCOM";
/** The series attribute that ties an object to its scene: the scene's identifier (version 1's). */
export const SCENE_UID_KEY = "sceneUID";

// deno-lint-ignore no-explicit-any
type Any = any;
type Obj = Record<string, unknown>;
const at = (p: string) => new URL(`../../../${p}`, import.meta.url).href;
let v1: Promise<{ sceneToMrcom: Any; uidsInExtensions: Any; dicomIO: Any }> | undefined;
/** Version 1's converter and DICOM library, loaded once (the library handed over first, as version 1's server did). */
function converter() {
  v1 ??= (async () => {
    const [io, dcmjs, scene]: Any[] = await Promise.all(["logic/dicom-io.ts", "logic/dcmjs.ts", "logic/scene/mrcom-scene.ts"].map((p) => import(at(p))));
    io.setDicomLibrary(dcmjs.default);
    return { sceneToMrcom: scene.sceneToMrcom, uidsInExtensions: scene.uidsInExtensions, dicomIO: io.dicomIO };
  })();
  return v1;
}

/** A file's SOP class from its file meta information (group 0002, always explicit VR little endian), read from its first
 *  bytes without parsing the file (version 1's `sopClassOf`: a diffusion file is hundreds of megabytes). */
export async function sopClassOf(path: string): Promise<string | undefined> {
  const f = await Deno.open(path).catch(() => undefined);
  if (!f) return undefined;
  try {
    const head = new Uint8Array(4096);
    const n = await f.read(head) ?? 0;
    if (n < 132 || String.fromCharCode(...head.subarray(128, 132)) !== "DICM") return undefined;
    const v = new DataView(head.buffer, 0, n);
    let p = 132;
    while (p + 8 <= n && v.getUint16(p, true) === 0x0002) {
      const el = v.getUint16(p + 2, true), vr = String.fromCharCode(head[p + 4], head[p + 5]);
      const long = ["OB", "OD", "OF", "OL", "OW", "SQ", "UC", "UN", "UR", "UT", "OV"].includes(vr);
      const len = long ? v.getUint32(p + 8, true) : v.getUint16(p + 6, true);
      const start = p + (long ? 12 : 8);
      if (el === 0x0002) return new TextDecoder().decode(head.subarray(start, Math.min(start + len, n))).replace(/[\0 ]+$/, "");
      p = start + len;
    }
    return undefined;
  } finally {
    f.close();
  }
}

export type CopyKept = { ok: true; series: string; replaced: string[] } | { ok: false; why: string };

/** Each database's turns: a writing of a scene's copy, or a scene's delete, runs when the one before it has finished. */
const turns = new Map<string, Promise<unknown>>();
export function copyTurn<T>(folder: string, work: () => Promise<T>): Promise<T> {
  let key: string;
  try { key = realFolder(folder); } catch { key = folder; }
  const p = (turns.get(key) ?? Promise.resolve()).then(work, work);
  turns.set(key, p.catch(() => {}));
  return p;
}

/**
 * WRITES THE SCENE'S COPY IN DICOM FROM ITS NEWEST VERSION and takes out the one it replaces. `producer`: the build that
 * saved it (its version, cut to fit); empty, the one the newest version names. Nothing for a scene no longer in the
 * database (its delete took the copy).
 */
export function keepSceneCopy(folder: string, uid: string, producer: string, opts: { trash?: (path: string) => Promise<void>; dropOnFailure?: boolean } = {}): Promise<CopyKept> {
  return copyTurn(folder, async () => {
    const r = await writeCopy(folder, uid, producer, opts);
    // A RENAME OR A DELETED NEWEST VERSION: a copy that could not be written is not left showing what no longer is.
    if (!r.ok && opts.dropOnFailure) {
      try {
        const root = realFolder(folder);
        const db = openRecord(root);
        let old: string[];
        try { old = (db.prepare("SELECT series FROM attributes WHERE key = ? AND value = ?").all(SCENE_UID_KEY, uid) as { series: string }[]).map((x) => x.series); } finally { db.close(); }
        if (old.length) await deleteSeries(root, old, { trash: opts.trash });
      } catch (e) {
        console.error(`scene ${uid}: its copy in DICOM could not be taken out either: ${(e as Error).message}`);
      }
    }
    return r;
  });
}

async function writeCopy(folder: string, uid: string, producer: string, opts: { trash?: (path: string) => Promise<void> }): Promise<CopyKept> {
  try {
    // Inside the try: a folder gone between the save and this (a disk taken away) is a copy not written, not a save
    // failed (critic 2026-11-20, piece 8a, finding 8).
    const root = realFolder(folder);
    const abs = (f: string) => f.startsWith("/") ? f : `${root}/${f}`;
    const { sceneToMrcom, uidsInExtensions, dicomIO } = await converter();
    // WHAT IS READ, while the record file is open: the scene, the objects it has now and whether they are listed, the
    // reference instance's file, each named series' first file, and the series an extension's state names.
    const db = openRecord(root);
    let got;
    try {
      const row = db.prepare("SELECT name, document, produced_at FROM scenes WHERE uid = ?").get(uid) as { name: string; document: Uint8Array; produced_at: string } | undefined;
      if (!row) return { ok: false, why: "The scene is no longer in the database." };
      const doc = JSON.parse(new TextDecoder().decode(row.document)) as Obj;
      const old = (db.prepare("SELECT series FROM attributes WHERE key = ? AND value = ?").all(SCENE_UID_KEY, uid) as { series: string }[]).map((x) => x.series);
      const oldFiles = old.length ? (db.prepare(`SELECT file FROM images WHERE series IN (${old.map(() => "?").join(",")})`).all(...old) as { file: string | null }[]).map((x) => x.file ?? "").filter(Boolean) : [];
      const nodes = Object.values((doc.nodes as Record<string, Obj> | undefined) ?? {});
      const image = nodes.find((n) => n.type === "image");
      const first = ((image?.dicom as Obj | undefined)?.instances as string[] | undefined)?.[0];
      if (!image || !first) return { ok: false, why: "the scene names no scan by its instances" };
      const refFile = (db.prepare("SELECT file FROM images WHERE sop = ?").get(first) as { file: string | null } | undefined)?.file;
      if (!refFile) return { ok: false, why: `the scene's first scan (instance ${first}) is not in this database` };
      const named = [...new Set(nodes.map((n) => (n.dicom as Obj | undefined)?.seriesInstanceUID as string | undefined).filter((x): x is string => !!x))];
      const firstFiles = new Map(named.map((s) => [s, (db.prepare("SELECT file FROM images WHERE series = ? AND file IS NOT NULL ORDER BY file LIMIT 1").get(s) as { file: string } | undefined)?.file]));
      const extraRows = (uidsInExtensions(doc) as string[]).filter((s) => !named.includes(s))
        .map((s) => ({ series: s, rows: db.prepare("SELECT sop, file FROM images WHERE series = ? ORDER BY sop").all(s) as { sop: string; file: string | null }[] }))
        .filter((x) => x.rows.length);
      got = { name: row.name, savedAt: row.produced_at, doc, image, old, listed: inArchive(db, root, oldFiles).length > 0, refFile, firstFiles, extraRows };
    } finally {
      db.close();
    }
    // Each named series' SOP class, from its own first file (dciodvfy requires it of every referenced instance).
    const classes: Record<string, string> = {};
    for (const [s, f] of got.firstFiles) {
      const c = f ? await sopClassOf(abs(f)) : undefined;
      if (c) classes[s] = c;
    }
    // The series an extension's state names and this database holds (a tract set), referenced with every instance.
    const extra: { seriesInstanceUID: string; sopClassUID?: string; instances: string[] }[] = [];
    for (const x of got.extraRows) extra.push({ seriesInstanceUID: x.series, sopClassUID: x.rows[0].file ? await sopClassOf(abs(x.rows[0].file)) : undefined, instances: x.rows.map((r) => r.sop) });
    const image = got.image;
    // The build as the software version, within LO's 64 characters (version 1: dciodvfy, "Length invalid for this VR");
    // none given (a rename, a version deleted): the build that saved the newest version.
    // Cut at " ·" as version 1 did ("the full stamp stays in the scene"; critic 2026-11-20, piece 8a, finding 10).
    const by = producer || String((got.doc.source as Obj | undefined)?.producer ?? "Albula");
    const version = by.replace(/^Albula version \d+,\s*/, "").replace(/^SlicerAlbula\s+/, "").replace(/\s*·.*$/, "").slice(0, 64);
    const written = await sceneToMrcom({ ...got.doc, uid }, await Deno.readFile(abs(got.refFile)), version, classes, extra);
    // THE SCENE'S DESCRIPTION in Image Comments, after "NOT FOR CLINICAL USE" (step 5 piece 9), and its date and time: its
    // newest version's save, in local time, no zone field (the time rule, 2026-11-21): image-comments.ts.
    const described = typeof got.doc.sceneDescription === "string" ? got.doc.sceneDescription : undefined;
    const w = { ...written, bytes: joined(sceneObjectParts(written.bytes, described, { savedAt: got.savedAt })) };
    await Deno.mkdir(`${root}/${MRCOM_FOLDER}`, { recursive: true });
    const name = `${w.sopInstanceUID}.dcm`, rel = `${MRCOM_FOLDER}/${name}`;
    const tmp = `${root}/${MRCOM_FOLDER}/.${name}.${crypto.randomUUID().slice(0, 8)}.tmp`;
    try {
      await Deno.writeFile(tmp, w.bytes);
      await Deno.rename(tmp, `${root}/${rel}`);
    } catch (e) {
      await Deno.remove(tmp).catch(() => {});
      throw e;
    }
    // FROM HERE ON A FAILURE TAKES THE NEW FILE BACK (version 1: a file the database does not list is an orphan).
    try {
      const ds = (await dicomIO()).readFile(w.bytes.slice().buffer as ArrayBuffer).dict;
      const val = (tag: string) => ds[tag]?.Value?.[0] as string | number | undefined;
      const primary = (image.dicom as Obj).seriesInstanceUID as string;
      await addSeries(root, [{
        file: rel,
        meta: {
          sopInstanceUID: w.sopInstanceUID, seriesInstanceUID: w.seriesInstanceUID, studyInstanceUID: w.studyInstanceUID,
          modality: String(val("00080060") ?? "OT"), seriesNumber: val("00200011"), seriesDate: val("00080021") as string | undefined,
          seriesTime: val("00080031") as string | undefined, seriesDescription: val("0008103E") as string | undefined,
          derivedFrom: { parentSeriesUID: primary, kind: "scene", label: got.name },
        },
      }], { copy: false, source: { how: "written by Albula: a scene's copy in DICOM", from: `the scene ${got.name}` } });
      setAttribute(root, w.seriesInstanceUID, SCENE_UID_KEY, uid, "albula-scene");
      // The new one listed in the archive in the old one's place, before the old is taken out (finding 4); kind as version 1.
      if (got.listed) oneStep(root, (db) => db.prepare("INSERT INTO archive (op, path, kind, added, note) VALUES ('add', ?, 'scene', ?, ?)").run(rel, localStamp(), "the scene's DICOM copy, after its save"));
    } catch (e) {
      // ITS ROWS GO WITH ITS FILE (finding 5: the catalog kept a series whose file was gone).
      await deleteSeries(root, [w.seriesInstanceUID], { trash: async (p) => { await Deno.remove(p); } }).catch(() => Deno.remove(`${root}/${rel}`).catch(() => {}));
      throw e;
    }
    // The old copy out (version 1).
    if (got.old.length) await deleteSeries(root, got.old, { replacingInArchive: true, trash: opts.trash });
    return { ok: true, series: w.seriesInstanceUID, replaced: got.old };
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}
