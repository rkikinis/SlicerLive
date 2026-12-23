// THE SCENE'S ONE FILE BUILT ON A HELPER THREAD (step 5 piece 8b): Steve Pieper's MRCOM writer (logic/mrcom/write.ts) in
// its embed mode, through version 1's converter (logic/scene/mrcom-scene.ts: the whole scene file travels, every field that
// is not a node in one node of Albula's own type). His writer builds the whole file as one buffer (measured on the heart's
// scene: 3.8 s; memory at the end of the build about 7 times the file), so it runs here, off the server's own thread, and
// writes the file itself: the server's own thread never holds it (its memory is still the server process's). Version 1's code is loaded at run time, as the converter's
// readers are (convert.ts).

const me = globalThis as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, t?: Transferable[]): void };
// deno-lint-ignore no-explicit-any
type Any = any;
const at = (p: string) => new URL(`../../../${p}`, import.meta.url).href;

interface Job {
  doc: Record<string, unknown>;
  uid: string;
  reference: Uint8Array;
  /** Each named series' SOP class, read from its own first file (version 1's referencedSeries takes them). */
  classes: Record<string, string>;
  /** Series an add-on's state names that the file does not carry (a tract set): named in its references all the same. */
  extra: { seriesInstanceUID: string; sopClassUID?: string; instances: string[] }[];
  blobs: [string, Uint8Array][];
  seriesDescription: string;
  /** When the scene's newest version was saved: the object is dated by it (image-comments.ts). */
  savedAt?: string;
  producerVersion: string;
  maxBytes: number;
  out: string;
}

me.onmessage = async (e: MessageEvent<Job>) => {
  const j = e.data;
  if (Deno.env.get("ALBULA_DEBUG_BUNDLE")) console.error(`[bundle] message: ${j.blobs?.length} pieces`);
  try {
    const [io, dcmjs, scene, writer]: Any[] = await Promise.all(["logic/dicom-io.ts", "logic/dcmjs.ts", "logic/scene/mrcom-scene.ts", "logic/mrcom/write.ts"].map((p) => import(at(p))));
    const comments = await import("./image-comments.ts");
    io.setDicomLibrary(dcmjs.default);
    if (Deno.env.get("ALBULA_DEBUG_BUNDLE")) console.error("[bundle] modules loaded");
    const blobs = new Map(j.blobs);
    const t0 = performance.now();
    const w = await writer.writeMrcomBundle({
      nodes: scene.sceneToNodes({ ...j.doc, uid: j.uid }),
      mode: "embed",
      blobs: (h: string) => Promise.resolve(blobs.get(h) ?? null),
      reference: { bytes: j.reference, referencedSeries: scene.referencedSeries(j.doc, j.classes, j.extra) },
      seriesDescription: scene.fitLO(j.seriesDescription),
      producer: "SlicerAlbula",
      producerVersion: scene.fitLO(j.producerVersion),
      maxBytes: j.maxBytes,
    });
    blobs.clear();
    if (w.missingBlobs.length) throw new Error(`${w.missingBlobs.length} pieces could not be put in the file`);
    // THE SCENE'S DESCRIPTION in Image Comments, after "NOT FOR CLINICAL USE" (step 5 piece 9), and its
    // times in local time (the time rule, 2026-11-21; image-comments.ts): written in pieces, so the file is never copied whole.
    const parts = comments.sceneObjectParts(w.bytes, typeof j.doc.sceneDescription === "string" ? j.doc.sceneDescription : undefined, { savedAt: j.savedAt });
    const f = await Deno.open(j.out, { write: true, create: true, truncate: true });
    try {
      for (const p of parts) {
        let off = 0;
        while (off < p.length) off += await f.write(p.subarray(off));
      }
    } finally {
      f.close();
    }
    me.postMessage({ bytes: parts.reduce((n, p) => n + p.length, 0), pieces: w.embeddedBlobs, buildMs: Math.round(performance.now() - t0) });
  } catch (err) {
    me.postMessage({ error: (err as Error).message });
  }
};
