// A SCENE'S FILE READ ON A HELPER THREAD (step 5 piece 8c; STEP-5-PIECE-8BC.md, decision 4: "A"). Two messages:
//   { read: path }        the file read with Steve Pieper's reader (logic/mrcom/read.ts: every piece checked against its
//                          name), the scene file given back whole (version 1's converter, logic/scene/mrcom-scene.ts), with
//                          the fields the package added to its nodes taken off again (their `packedFields`); the pieces stay
//                          here, so the server's own thread never holds them;
//   { segs: {...} }       for a scene added to a database that does not hold its segmentations, or opened to look at (into
//                          the scratch place, before the copies; 2026-12-03, TRACKING-LIST 44): each one's own DICOM file,
//                          carried in the scene's file (scene-file.ts), written into the folder as it was;
//   { copies: [...] }     for a scene opened to look at only, last (the pieces are let go after it): each scan written as a
//                          working copy in the scratch place, in
//                          the database module's own form (convert.ts): its pieces unpacked, packed with zstd under the names
//                          of their raw bytes, with the record its working copy at home had (its `albulaCopy`: its name, its
//                          reader's facts, its label, its window and level). A copy made from the same file before is used
//                          again (its name is made from the file's and the series' identifiers).
// Version 1's code is loaded at run time, as the converter's readers are (convert.ts).

import * as zlib from "node:zlib";
import { ALBULA_EXT_VERSION, DATA_TYPE, HEADERS_ABSENT, ZSTD_LEVEL } from "./convert.ts";
import { CONVERTER } from "./copies.ts";
import { localStamp } from "../../core/local-time.ts";

const me = globalThis as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, t?: Transferable[]): void };
// deno-lint-ignore no-explicit-any
type Any = any;
type Obj = Record<string, unknown>;
const at = (p: string) => new URL(`../../../${p}`, import.meta.url).href;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const zstd = (b: Uint8Array) =>
  new Uint8Array((zlib as unknown as { zstdCompressSync(b: Uint8Array, o: unknown): Uint8Array }).zstdCompressSync(b, { params: { [(zlib.constants as Record<string, number>).ZSTD_c_compressionLevel]: ZSTD_LEVEL } }));

let blobs: Map<string, Uint8Array> | undefined;
let packedNodes: Record<string, Obj> = {};
const piece = (h: string) => blobs?.get(h) ?? blobs?.get(h.replace(/^sha256-/, ""));

/** One scan to write: the copy's id, the series it stands for in the file, its name, and the scene's image nodes that are its
 *  volumes, in the order of the copy (one node per volume; nodes naming the same volume share it). */
interface CopyJob { id: string; old: string; name: string; volumes: string[] }

/** What the server's thread is told of each node's added fields (not its pieces). */
export interface PackedInfo { copy?: Obj; seg?: Obj; segCarried?: boolean; zarr?: boolean }

me.onmessage = async (e: MessageEvent<{ read?: string; segs?: { root: string; list: { node: string; file: string }[] }; copies?: { dir: string; jobs: CopyJob[] } }>) => {
  try {
    if (e.data.read) {
      const [io, dcmjs, reader, scene]: Any[] = await Promise.all(["logic/dicom-io.ts", "logic/dcmjs.ts", "logic/mrcom/read.ts", "logic/scene/mrcom-scene.ts"].map((p) => import(at(p))));
      io.setDicomLibrary(dcmjs.default);
      const b = await reader.readMrcomBundle(await Deno.readFile(e.data.read), { screenshot: false });
      const doc = scene.nodesToScene(b.nodes) as Obj | undefined;
      if (!doc) { me.postMessage({ error: "NOT-ALBULA" }); return; }
      blobs = b.blobs;
      // The scene as saved: each node without what the package added (scene-file.ts): the pieces its `blobs` gained
      // (`packedBlobs`), then the fields (`packedFields`).
      packedNodes = { ...(doc.nodes as Record<string, Obj>) };
      const nodes: Record<string, Obj> = {}, info: Record<string, PackedInfo> = {};
      let scanBytes = 0;
      for (const [k, n] of Object.entries(packedNodes)) {
        const rest = { ...n };
        const gained = (n.packedBlobs as string[] | undefined) ?? [];
        if (gained.length && rest.blobs) {
          const kept = { ...(rest.blobs as Obj) };
          for (const g of gained) delete kept[g];
          rest.blobs = kept;
        }
        for (const f of (n.packedFields as string[] | undefined) ?? []) delete rest[f];
        delete rest.packedFields;
        delete rest.packedBlobs;
        nodes[k] = rest;
        const hashes = Object.values((((n.zarr as Obj | undefined)?.chunkHashes) ?? {}) as Record<string, string>);
        if (n.type === "image") scanBytes += hashes.reduce((a, h) => a + (piece(h)?.byteLength ?? 0), 0);
        const segHash = ((n.blobs as Obj | undefined)?.["albula-dicom-1"]) as string | undefined;
        info[k] = { copy: n.albulaCopy as Obj | undefined, seg: n.albulaSeg as Obj | undefined, segCarried: !!(segHash && piece(segHash)), zarr: !!n.zarr };
      }
      const missing = Object.values(packedNodes).filter((n) => n.type === "image" && n.zarr).flatMap((n) => Object.values(((n.zarr as Obj).chunkHashes ?? {}) as Record<string, string>)).filter((h) => !piece(h)).length;
      me.postMessage({ doc: { ...doc, nodes }, info, missing, scanBytes, bundle: String(b.bundleUID ?? ""), referenced: b.referencedSeries ?? [] });
      return;
    }
    if (e.data.segs) {
      const { root, list } = e.data.segs;
      for (const s of list) {
        const h = ((packedNodes[s.node]?.blobs as Obj | undefined)?.["albula-dicom-1"]) as string | undefined;
        const packed = h ? piece(h) : undefined;
        if (!packed) throw new Error(`the file of the segmentation ${s.node} is not in the scene's file`);
        const final = `${root}/${s.file}`, tmp = `${final}.part-${crypto.randomUUID().slice(0, 8)}`;
        await Deno.mkdir(final.slice(0, final.lastIndexOf("/")), { recursive: true });
        try {
          await Deno.writeFile(tmp, new Uint8Array(zlib.inflateSync(packed)), { createNew: true });
          await Deno.rename(tmp, final);
        } catch (err) {
          await Deno.remove(tmp).catch(() => {});
          throw err;
        }
      }
      me.postMessage({ written: list.length });
      return;
    }
    if (e.data.copies) {
      const { dir, jobs } = e.data.copies;
      const made: { id: string; frames: number }[] = [];
      for (const j of jobs) {
        const final = `${dir}/${j.id}.zarr`, tmp = `${final}.part-${crypto.randomUUID().slice(0, 8)}`;
        // Made from this file before (the same name): used again.
        const before = await Deno.readTextFile(`${final}/zarr.json`).then((t) => JSON.parse(t), () => undefined);
        if (before?.attributes?.albula?.frames?.length === j.volumes.length) { made.push({ id: j.id, frames: j.volumes.length }); continue; }
        try {
          const frames: string[] = [], labels: string[] = [];
          for (let f = 0; f < j.volumes.length; f++) {
            const n = packedNodes[j.volumes[f]];
            const z = n.zarr as { shape: number[]; chunks: number[]; chunkGrid: number[]; dtype: string; chunkHashes: Record<string, string> };
            const dataType = DATA_TYPE[z.dtype];
            if (!dataType) throw new Error(`a scan holds ${z.dtype}, which Albula cannot show`);
            const arr = `${tmp}/${f}`;
            const rawHashes: Record<string, string> = {};
            let bytes = 0;
            for (const [key, h] of Object.entries(z.chunkHashes)) {
              const packed = piece(h);
              if (!packed) throw new Error("a piece of a scan is not in the file");
              const raw = new Uint8Array(zlib.inflateSync(packed));
              const [k, jj, i] = key.split(".");
              await Deno.mkdir(`${arr}/c/${k}/${jj}`, { recursive: true });
              const enc = zstd(raw);
              await Deno.writeFile(`${arr}/c/${k}/${jj}/${i}`, enc);
              rawHashes[key] = "sha256-" + hex(await crypto.subtle.digest("SHA-256", raw));
              bytes += enc.byteLength;
            }
            // The record its working copy had at home (`albulaCopy`), the series' identifier given the copy's.
            const home = n.albulaCopy ? JSON.parse(JSON.stringify(n.albulaCopy).split(`"${j.old}"`).join(`"${j.id}"`)) as Obj : undefined;
            const homeFrame = (home?.frame ?? {}) as Obj;
            const dims = n.dims as number[];
            const label = typeof homeFrame.label === "string" ? homeFrame.label : typeof n.frameLabel === "string" ? n.frameLabel : "";
            const all = home && home.volumes === j.volumes.length && homeFrame.index === f;
            await Deno.writeTextFile(`${arr}/zarr.json`, JSON.stringify({
              zarr_format: 3, node_type: "array", shape: z.shape, data_type: dataType,
              chunk_grid: { name: "regular", configuration: { chunk_shape: z.chunks } },
              chunk_key_encoding: { name: "default", configuration: { separator: "/" } }, fill_value: 0,
              codecs: [{ name: "bytes", configuration: { endian: "little" } }, { name: "zstd", configuration: { level: ZSTD_LEVEL, checksum: false } }],
              dimension_names: ["k", "j", "i"],
              attributes: { duckn: { extensions: { albula: {
                version: ALBULA_EXT_VERSION,
                volume: { ...((home?.volume as Obj | undefined) ?? {}), name: j.name, dims, ijkToRAS: n.ijkToRAS, dtype: z.dtype },
                frame: { index: f, label, ...(all && homeFrame.timing ? { timing: homeFrame.timing } : {}) },
                ...(home?.display ? { display: home.display } : {}),
                zarr: { shape: z.shape, chunks: z.chunks, chunkGrid: z.chunkGrid, dtype: z.dtype, bytes, chunkHashes: rawHashes },
              } } } },
            }));
            frames.push(String(f));
            labels.push(label);
          }
          await Deno.writeTextFile(`${tmp}/zarr.json`, JSON.stringify({ zarr_format: 3, node_type: "group", attributes: { albula: {
            version: ALBULA_EXT_VERSION, code: `albula-converter-${CONVERTER}`, file: j.name, frames, labels, headers: HEADERS_ABSENT, writtenAt: localStamp(),
          } } }));
          await Deno.remove(final, { recursive: true }).catch(() => {});
          await Deno.rename(tmp, final);
          made.push({ id: j.id, frames: frames.length });
        } catch (err) {
          await Deno.remove(tmp, { recursive: true }).catch(() => {});
          throw err;
        }
      }
      blobs = undefined;
      me.postMessage({ made });
    }
  } catch (err) {
    me.postMessage({ error: (err as Error).message });
  }
};
