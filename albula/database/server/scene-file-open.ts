// OPENING A SCENE'S FILE (Albula version 2, step 5 piece 8c; STEP-5-PIECE-8BC.md, Ron, 2026-11-20, decision 4: "A"). A file
// Package… wrote (scene-file.ts) is opened one of two ways:
//   - THE CURRENT DATABASE HOLDS EVERY SCAN AND SERIES THE SCENE NAMES (its scans and their first instances, the series an
//     add-on's state names, such as a tract set): the scene opens there as a saved scene on those series. Its segmentations
//     the database does not hold yet are taken in from the file under their own identifiers, with what they were made from
//     (Ron, 2026-11-20, 17:10: "Carry them"; as Slicer takes in an MRB's segmentations unchanged). Nothing of the scans'
//     voxels is kept: the database has the scans. The scene itself:
//       . the same scene there already (the same identifier, the same content, its name aside: a scene renamed at home is the
//         same scene), newest or an earlier version: that one is opened, nothing added;
//       . this same file opened before (its bundle's identifier, kept as the added scene's origin): the scene it added is
//         opened, nothing added again;
//       . otherwise it is added: under its own identifier when the database has no scene of it, else beside it as a new
//         scene, "<name> (from a file)". Its copy in DICOM is written (scene-copy.ts).
//   - OTHERWISE, AS SLICER OPENS A SCENE FILE, WITHOUT A DATABASE: each scan is written as a working copy in the scratch place
//     (the scans only looked at, dropped when Albula quits), with the record its copy had at home (its name, its label, its
//     window and level), and each segmentation it carries entered in the scratch place's record file (2026-12-03,
//     TRACKING-LIST 44), the scene's look put back on them by the page; it can be looked at, not saved or kept. Bringing a
//     scene and its scans into a database is a step of its own, to be planned.
// The file is read on a helper thread (open-worker.ts), which also writes the copies and the segmentations' files: the
// server's own thread never holds the voxels. Before it is read, the memory it needs is compared with the Mac's free memory
// less what other big jobs were given (decision 3; memory.ts), and before copies are written, the disk's free room.

import { openRecord, realFolder, hasTable } from "./record.ts";
import { COPY_FOLDER } from "./copies.ts";
import { newUid } from "./scenes.ts";
import { keepSceneCopy } from "./scene-copy.ts";
import { addSeries, oneStep, type FileMeta } from "./write.ts";
import { freeDisk, gb, reserveMemory } from "./memory.ts";
import type { PackedInfo } from "./open-worker.ts";
import type { CarriedSeg } from "./scene-file.ts";
import { localStamp } from "../../core/local-time.ts";

type Obj = Record<string, unknown>;

/** Memory needed to open a scene's file, as a multiple of its size (measured 2026-11-20, 15:25, the heart's 955 MB file opened
 *  to look at: 17.1 s, peak 4.2 GB, 4.4 times; 6 with a margin, and for the segmentations' files written from it). */
const MEMORY_PER_BYTE = 6;
/** HOW FAR INTO A FILE ITS MARKER IS LOOKED FOR. The marker (the private creator "MRCOM.MRSON.1") comes after the list of
 *  every image the scene names (Referenced Series, group 0008, written before the private group), so it moves back as the
 *  scene grows: at byte 12,364 in the heart's file of 2026-11-20, at 307,154 in its file of 2026-12-03 (2,675 images; the
 *  critic of 2026-12-03, finding 1: a 64 KB look missed it for any scene of more than about 550 images, and the file went
 *  into the database as one image). Read in steps until the marker, or until the pixel data's tag (7FE0,0010), which comes
 *  after every other element of a DICOM file, so no marker can follow it; at most this much. */
const MARKER_LIMIT = 256 * 1024 * 1024;
const STEP = 1024 * 1024;

export type SceneFileOpened =
  | { ok: true; kind: "database"; uid: string; name: string; added: boolean; version?: number; segmentations?: number; copyLeft?: string }
  | { ok: true; kind: "look"; name: string; document: Obj; scans: { id: string; name: string; volumes: number }[] }
  | { ok: false; why: string };

/** Is this file a scene's file (an MRCOM bundle: its private creator, before its pixel data)? */
export async function isSceneFile(path: string): Promise<boolean> {
  const f = await Deno.open(path).catch(() => undefined);
  if (!f) return false;
  try {
    const want = new TextEncoder().encode("MRCOM.MRSON.1");
    // (7FE0,0010) little endian, then its VR, O (OB or OW), as Steve's writer writes it (explicit VR; private group 4D43
    // comes before it, logic/mrcom/format.ts:17): 5 bytes no element before it holds by chance.
    const pixels = [0xe0, 0x7f, 0x10, 0x00, 0x4f];
    const keep = Math.max(want.length, pixels.length) - 1; // carried from one step to the next, so nothing is cut in two
    let buf = new Uint8Array(0), read = 0, first = true;
    while (read < MARKER_LIMIT) {
      const chunk = new Uint8Array(STEP);
      let n = 0;
      while (n < STEP) { const r = await f.read(chunk.subarray(n)); if (!r) break; n += r; }
      if (!n) return false;
      read += n;
      const joined = new Uint8Array(buf.length + n);
      joined.set(buf); joined.set(chunk.subarray(0, n), buf.length);
      let from = 0;
      if (first) {
        if (n < 132 || String.fromCharCode(...joined.subarray(128, 132)) !== "DICM") return false;
        from = 132;
        first = false;
      }
      const at = (needle: number[] | Uint8Array, i: number) => { for (let k = 0; k < needle.length; k++) if (joined[i + k] !== needle[k]) return false; return true; };
      // Whichever comes first: the marker (a scene's file) or the pixel data (no marker after it).
      for (let i = from; i + want.length <= joined.length; i++) {
        if (at(want, i)) return true;
        if (i + pixels.length <= joined.length && at(pixels, i)) return false;
      }
      if (n < STEP) return false;
      buf = joined.slice(joined.length - keep);
    }
    return false;
  } finally {
    f.close();
  }
}

/** A scene's content for comparing: its identifier, version, name and description aside, keys in one order. */
function content(d: Obj): string {
  // The scene's description is left aside as the name is (step 5 piece 9): a file packaged before it changed is still the
  // same scene.
  const { uid: _u, v: _v, name: _n, sceneDescription: _d, ...rest } = d;
  const sorted = (x: unknown): unknown => Array.isArray(x) ? x.map(sorted) : x && typeof x === "object"
    ? Object.fromEntries(Object.keys(x as Obj).sort().map((k) => [k, sorted((x as Obj)[k])])) : x;
  return JSON.stringify(sorted(rest));
}

/** A DICOM identifier made from text, the same each time (2.25 and 128 bits of its sha256). */
async function uidFrom(text: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).subarray(0, 16);
  return `2.25.${BigInt("0x" + [...h].map((x) => x.toString(16).padStart(2, "0")).join("")).toString()}`;
}

/**
 * OPENS THE SCENE'S FILE AT `path`: into the database in `current` (its folder) when it holds every scan and series the scene
 * names, else to look at, its scans as working copies in the scratch place `scratch`. `producer`: the build (for the copy in
 * DICOM).
 */
export async function openSceneFile(path: string, current: string | undefined, scratch: string, producer: string): Promise<SceneFileOpened> {
  const size = (await Deno.stat(path).catch(() => undefined))?.size;
  if (size === undefined) return { ok: false, why: "The file is not there any more." };
  // MEMORY (decision 3): the file read whole and its pieces kept while the copies are written.
  const need = size * MEMORY_PER_BYTE;
  const m = reserveMemory(need, `a scene's file (${path})`);
  if (!m.ok) return { ok: false, why: `Opening this scene's file needs about ${gb(need)} of free memory, and the Mac has ${gb(m.free)} free now${m.others ? " (another scene's file is being made or opened)" : ""}. Close other programs, or wait, then try again.` };
  const w = new Worker(new URL("./open-worker.ts", import.meta.url), { type: "module" });
  const ask = <T>(msg: unknown) => new Promise<T>((resolve) => {
    w.onmessage = (e) => resolve(e.data as T);
    w.onerror = (e) => { e.preventDefault(); resolve({ error: e.message } as T); };
    w.postMessage(msg);
  });
  try {
    const r = await ask<{ doc?: Obj; info?: Record<string, PackedInfo>; missing?: number; scanBytes?: number; bundle?: string; referenced?: { seriesInstanceUID: string; instances: string[] }[]; error?: string }>({ read: path });
    if (r.error === "NOT-ALBULA") return { ok: false, why: "This is a scene's file from another program, which Albula does not open yet." };
    if (r.error || !r.doc) {
      console.error(`a scene's file (${path}): ${r.error}`);
      return { ok: false, why: "This scene's file could not be read: it is damaged, or not complete." };
    }
    const doc = r.doc, info = r.info ?? {};
    const nodes = (doc.nodes as Record<string, Obj> | undefined) ?? {};
    const name = String(doc.name ?? "A scene");
    const seriesOf = (n: Obj) => String((n.dicom as Obj | undefined)?.seriesInstanceUID ?? "");

    // INTO THE CURRENT DATABASE, when it holds every scan and series the scene names; its segmentations held or carried.
    if (current) {
      const root = realFolder(current);
      const segBySeries = new Map<string, { node: string; seg: CarriedSeg }>();
      for (const [id, n] of Object.entries(nodes)) {
        const s = info[id]?.seg as CarriedSeg | undefined;
        if (n.type === "segmentation" && s && info[id]?.segCarried && seriesOf(n)) segBySeries.set(seriesOf(n), { node: id, seg: s });
      }
      const db = openRecord(root);
      const toTake: { node: string; seg: CarriedSeg }[] = [];
      let holds = true;
      try {
        const named = new Map<string, string | undefined>();
        for (const x of r.referenced ?? []) named.set(x.seriesInstanceUID, x.instances[0]);
        for (const n of Object.values(nodes)) {
          const s = seriesOf(n);
          if ((n.type === "image" || n.type === "segmentation") && s && !named.has(s)) named.set(s, ((n.dicom as Obj).instances as string[] | undefined)?.[0]);
        }
        if (![...named.keys()].length) holds = false;
        for (const [s, first] of named) {
          const there = !!db.prepare("SELECT 1 FROM series WHERE uid = ?").get(s) && (!first || !!db.prepare("SELECT 1 FROM images WHERE sop = ?").get(first));
          if (there) continue;
          const c = segBySeries.get(s);
          // A carried segmentation is taken in when its study is held (the study of the scans it was made on).
          if (c && db.prepare("SELECT 1 FROM studies WHERE uid = ?").get(c.seg.series.study) && !db.prepare("SELECT 1 FROM series WHERE uid = ?").get(s)) { toTake.push(c); continue; }
          holds = false;
          break;
        }
      } finally {
        db.close();
      }
      if (holds) {
        // THE SAME SCENE, OR THIS FILE OPENED BEFORE: opened as it is.
        const uid0 = String(doc.uid ?? "");
        const mine = content(doc);
        const origin = r.bundle ? `file:${r.bundle}` : "file";
        const found = (() => {
          const d = openRecord(root);
          try {
            const read = (b: Uint8Array) => { try { return content(JSON.parse(new TextDecoder().decode(b))); } catch { return ""; } };
            const there = uid0 ? d.prepare("SELECT name, document FROM scenes WHERE uid = ?").get(uid0) as { name: string; document: Uint8Array } | undefined : undefined;
            if (there && read(there.document) === mine) return { uid: uid0, name: there.name, there: true };
            if (there && hasTable(d, "scene_versions")) {
              for (const v of d.prepare("SELECT v, document FROM scene_versions WHERE scene = ? ORDER BY v DESC").all(uid0) as { v: number; document: Uint8Array }[]) {
                if (read(v.document) === mine) return { uid: uid0, name: there.name, version: v.v, there: true };
              }
            }
            if (r.bundle) {
              const before = (d.prepare("SELECT uid, name FROM scenes WHERE origin = ?").get(origin) ??
                (hasTable(d, "scene_versions") ? d.prepare("SELECT s.uid, s.name FROM scene_versions v JOIN scenes s ON s.uid = v.scene WHERE v.origin = ? LIMIT 1").get(origin) : undefined)) as { uid: string; name: string } | undefined;
              if (before) return { uid: before.uid, name: before.name, there: true };
            }
            return { there: !!there };
          } finally {
            d.close();
          }
        })();
        if ("uid" in found && found.uid) return { ok: true, kind: "database", uid: found.uid, name: found.name!, added: false, ...(found.version ? { version: found.version } : {}) };

        // ITS SEGMENTATIONS THE DATABASE DOES NOT HOLD, taken in from the file as they were.
        let taken = 0;
        if (toTake.length) {
          // Each its own name, never another's of this scene (the critic of 2026-12-03, finding 7).
          const used = new Set<string>();
          const files: { node: string; file: string }[] = [];
          for (const t of toTake) {
            const want = `SlicerAlbula-SEG/${t.seg.file.replace(/[^A-Za-z0-9._-]/g, "_") || `${t.seg.sop}.dcm`}`;
            const free = !used.has(want) && !(await Deno.lstat(`${root}/${want}`).then(() => true, () => false));
            const file = free ? want : `SlicerAlbula-SEG/${t.seg.sop}-${crypto.randomUUID().slice(0, 8)}.dcm`;
            used.add(file);
            files.push({ node: t.node, file });
          }
          const wrote = await ask<{ written?: number; error?: string }>({ segs: { root, list: files } });
          if (wrote.error) {
            console.error(`a scene's file (${path}): its segmentations: ${wrote.error}`);
            return { ok: false, why: "This scene's segmentations could not be taken out of its file: it is damaged, or not complete. Nothing was added to the database." };
          }
          // A file whose series could not be entered is not left in the database folder unlisted.
          const unlisted = () => Promise.all(files.slice(taken).map((f) => Deno.remove(`${root}/${f.file}`).catch(() => {})));
          try {
            for (let i = 0; i < toTake.length; i++) {
              const { seg } = toTake[i], se = seg.series;
              const meta: FileMeta = {
                sopInstanceUID: seg.sop, seriesInstanceUID: se.uid, studyInstanceUID: se.study, modality: se.modality || "SEG",
                seriesNumber: se.number as number | string | undefined ?? undefined, seriesDate: se.date ?? undefined, seriesTime: se.time ?? undefined,
                seriesDescription: se.description ?? undefined, frameOfReferenceUID: se.frameOfReference ?? undefined,
                ...(seg.madeFrom ? { derivedFrom: { parentSeriesUID: seg.madeFrom.parent, kind: seg.madeFrom.kind, label: seg.madeFrom.label } } : {}),
              };
              await addSeries(root, [{ file: files[i].file, meta }], { source: { how: "from a scene's file", from: path } });
              taken++;
            }
          } catch (e) {
            await unlisted();
            throw e;
          }
        }

        // THE SCENE ADDED: under its own identifier when the database has none of it, else beside it.
        const study = String(((doc.study as Obj | undefined)?.studyInstanceUID) ?? (doc.studies as string[] | undefined)?.[0] ?? "");
        const source = (doc.source as Obj | undefined) ?? {};
        const added = oneStep(root, (d) => {
          const uid = uid0 && !found.there && !d.prepare("SELECT 1 FROM scenes WHERE uid = ?").get(uid0) ? uid0 : newUid();
          const nm = uid === uid0 ? name : `${name} (from a file)`;
          const body = new TextEncoder().encode(JSON.stringify({ ...doc, uid, v: 1, name: nm }));
          d.prepare("INSERT INTO scenes (uid, study, name, producer, produced_at, v, origin, document) VALUES (?,?,?,?,?,?,?,?)")
            .run(uid, study, nm, String(source.producer ?? "Albula"), String(source.producedAt ?? localStamp()), 1, origin, body);
          return { uid, name: nm };
        });
        const c = await keepSceneCopy(root, added.uid, producer);
        if (!c.ok) console.error(`scene ${added.uid}: its copy in DICOM: ${c.why}`);
        return { ok: true, kind: "database", ...added, added: true, ...(taken ? { segmentations: taken } : {}), ...(c.ok ? {} : { copyLeft: c.why }) };
      }
    }

    // TO LOOK AT: each series' volumes the scene shows as one working copy in the scratch place, in the order of its copy at
    // home; the scene's document told where they are (each image node's series and place in it), for this opening only.
    const images = Object.entries(nodes).filter(([, n]) => n.type === "image");
    if (images.some(([id]) => !info[id]?.zarr)) {
      return { ok: false, why: "This scene's file holds only the names of its scans, not the scans themselves, and the current database does not hold them. Open it with the database that holds its scans chosen." };
    }
    if (r.missing) return { ok: false, why: "This scene's file is not complete: some of its scans' pieces are not in it." };
    const room = await freeDisk(scratch);
    const needDisk = (r.scanBytes ?? 0) * 1.5;
    if (room !== undefined && room < needDisk) return { ok: false, why: `Opening this scene's file needs about ${gb(needDisk)} of free disk space, and only ${gb(room)} is free.` }; // Not prescriptive (Ron, 2026-11-24, 07:27)
    // Each series: its volumes the scene shows, one per place in its series (nodes naming the same place share it), in order.
    const bySeries = new Map<string, Map<number, string[]>>();
    images.forEach(([id, n], order) => {
      const s = seriesOf(n) || id;
      const at = (info[id]?.copy?.frame as Obj | undefined)?.index;
      const place = typeof at === "number" ? at : 1e9 + order;
      const m = bySeries.get(s) ?? new Map<number, string[]>();
      m.set(place, [...(m.get(place) ?? []), id]);
      bySeries.set(s, m);
    });
    // Each copy named by an identifier of DICOM's form made from the file's and the series' identifiers (the same each time
    // the file is opened, so its copy is used again), which the scene's document then gives its image nodes: the scene's
    // checker accepts only identifiers of that form (seen in the pane, 2026-11-20).
    const jobs = await Promise.all([...bySeries].map(async ([old, places], k) => {
      const ordered = [...places.keys()].sort((a, b) => a - b).map((p) => places.get(p)!);
      const home = info[ordered[0][0]]?.copy?.volume as Obj | undefined;
      const homeName = typeof home?.name === "string" && home.name.trim() ? home.name.trim() : undefined;
      return {
        id: await uidFrom(`${r.bundle || path}|${old}`), old,
        name: homeName ?? (bySeries.size === 1 ? `${name} · its scan` : `${name} · scan ${k + 1}`),
        volumes: ordered.map((ids) => ids[0]), groups: ordered,
      };
    }));
    // ITS SEGMENTATIONS, TAKEN OUT OF THE FILE INTO THE SCRATCH PLACE (TRACKING-LIST 44; the whole-system review of
    // 2026-11-28, finding 3: opened on another Mac, the scene showed none of them; Ron, 2026-11-20, "2 A", they travel, and
    // "4 A", opened as Slicer opens a scene file, which shows them). As the branch above takes them into a database: each
    // one's own DICOM file written, then entered in the scratch place's own record file under its own identifiers, so the
    // page opens them as for any scene. One the scratch place holds already (this file opened before) is not written again.
    // What it was made from is not entered: the scans here are copies under other identifiers. A failure leaves the scans
    // opened; the page then says the segmentations were not opened. Before the copies: the helper thread lets the file's
    // pieces go once the copies are written (open-worker.ts).
    await takeSegmentationsToLook(scratch, nodes, info, seriesOf, ask, path)
      .catch((e) => console.error(`a scene's file (${path}), opened to look at: its segmentations: ${(e as Error).message}`));

    const made = await ask<{ made?: { id: string; frames: number }[]; error?: string }>({ copies: { dir: `${scratch}/${COPY_FOLDER}`, jobs: jobs.map(({ groups: _g, ...j }) => j) } });
    if (made.error || !made.made) {
      console.error(`a scene's file (${path}): ${made.error}`);
      return { ok: false, why: "This scene's scans could not be taken out of its file: it is damaged, or not complete." };
    }
    const looked: Record<string, Obj> = { ...nodes };
    for (const j of jobs) j.groups.forEach((ids, f) => { for (const id of ids) looked[id] = { ...looked[id], frameIndex: f }; });
    // Each series' identifier given its copy's, EVERYWHERE the document names it (the image nodes, and the parts' roles, which
    // the scene's checker holds to the series the scene holds: seen in the pane, 2026-11-20). A DICOM identifier names one
    // thing only, so its every quoted occurrence is that series.
    let text = JSON.stringify({ ...doc, nodes: looked });
    for (const j of jobs) text = text.split(`"${j.old}"`).join(`"${j.id}"`);
    return {
      ok: true, kind: "look", name, document: JSON.parse(text) as Obj,
      scans: jobs.map((j) => ({ id: j.id, name: j.name, volumes: j.volumes.length })),
    };
  } catch (e) {
    console.error(`a scene's file (${path}): ${(e as Error).message}`);
    return { ok: false, why: "This scene's file could not be opened." };
  } finally {
    w.terminate();
    m.release();
  }
}

/** The scene's carried segmentations written into the scratch place and entered in its record file (the look branch of
 *  openSceneFile). Each one the record holds already is left. Says nothing: a failure is logged, and the page says what was
 *  not opened. */
async function takeSegmentationsToLook(scratch: string, nodes: Record<string, Obj>, info: Record<string, PackedInfo>, seriesOf: (n: Obj) => string,
  ask: <T>(msg: unknown) => Promise<T>, path: string): Promise<void> {
  const root = realFolder(scratch);
  const held = (series: string) => {
    const d = openRecord(root);
    try { return !!d.prepare("SELECT 1 FROM series WHERE uid = ?").get(series); } finally { d.close(); }
  };
  const toTake: { node: string; seg: CarriedSeg }[] = [];
  const seen = new Set<string>();
  for (const [id, n] of Object.entries(nodes)) {
    const seg = info[id]?.seg as CarriedSeg | undefined;
    const series = seriesOf(n);
    if (n.type !== "segmentation" || !seg || !info[id]?.segCarried || !series || seen.has(series)) continue;
    seen.add(series);
    if (!held(series)) toTake.push({ node: id, seg });
  }
  if (!toTake.length) return;
  // ONE AT A TIME (the critic of 2026-12-03, finding 2: one that failed lost them all): each written and entered on its
  // own; one that fails is logged and left out, and the page says it was not opened. Each its own name, never another's
  // of this scene (finding 7: two of one name shared one file).
  const used = new Set<string>();
  for (const { node, seg } of toTake) {
    const se = seg.series;
    let file = `SlicerAlbula-SEG/${seg.file.replace(/[^A-Za-z0-9._-]/g, "_") || `${seg.sop}.dcm`}`;
    if (used.has(file) || await Deno.lstat(`${root}/${file}`).then(() => true, () => false)) file = `SlicerAlbula-SEG/${seg.sop}-${crypto.randomUUID().slice(0, 8)}.dcm`;
    used.add(file);
    const wrote = await ask<{ written?: number; error?: string }>({ segs: { root, list: [{ node, file }] } });
    if (wrote.error) {
      console.error(`a scene's file (${path}), opened to look at: a segmentation (${se.uid}): ${wrote.error}`);
      await Deno.remove(`${root}/${file}`).catch(() => {});
      continue;
    }
    try {
      await addSeries(root, [{ file, meta: {
        sopInstanceUID: seg.sop, seriesInstanceUID: se.uid, studyInstanceUID: se.study, modality: se.modality || "SEG",
        seriesNumber: se.number as number | string | undefined ?? undefined, seriesDate: se.date ?? undefined, seriesTime: se.time ?? undefined,
        seriesDescription: se.description ?? undefined, frameOfReferenceUID: se.frameOfReference ?? undefined,
        // The scratch place holds no study of it: one is made, with nothing of the patient (the scene's scans are copies here).
        newStudy: { patientName: "", patientID: "" },
      } }], { source: { how: "from a scene's file, opened to look at", from: path } });
    } catch (e) {
      console.error(`a scene's file (${path}), opened to look at: a segmentation (${se.uid}): ${(e as Error).message}`);
      await Deno.remove(`${root}/${file}`).catch(() => {});
    }
  }
}
