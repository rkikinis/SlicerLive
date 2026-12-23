// Step 2's tests of adding scans from a folder (STEP-2.md item 7), and of "the rebuildable part really is": a series
// taken out of a throwaway copy of the test database and added again from its own DICOM files comes back with the same
// header columns in the catalog (STEP-2.md, "How it is tested"), gets its working copy, and nothing is added twice.

import { assert, assertEquals } from "jsr:@std/assert";
import { CATALOG, openRecord } from "./record.ts";
import { moveAll, SHARED_FILE } from "./move.ts";
import { copyState } from "./copies.ts";
import { deleteSeries } from "./write.ts";
import { filesUnder, head, importFiles } from "./import.ts";
import { DEFLATED_EXPLICIT_VR_LE, deflateRaw } from "./dicom-deflate.ts";
import { meta, text, W } from "./dicom-bytes.testing.ts";

const FIXTURE = Deno.env.get("ALBULA_VERSION1_FIXTURE");

Deno.test("import: a series added from its own DICOM files has the same header columns; its copy is made; nothing twice", async () => {
  if (!FIXTURE) throw new Error("ALBULA_VERSION1_FIXTURE is not set: the folder holding the version 1 database kept for the tests.");
  const top = await Deno.makeTempDir({ prefix: "albula import " });
  try {
    await Deno.mkdir(`${top}/databases`);
    await Deno.mkdir(`${top}/out`);
    for (const n of ["Test Data", SHARED_FILE]) assert((await new Deno.Command("cp", { args: ["-cR", `${FIXTURE}/${n}`, `${top}/databases/`] }).output()).success);
    await moveAll(`${top}/databases`);
    const db = `${top}/databases/Test Data`;
    let rec = openRecord(db);
    const scan = (rec.prepare("SELECT series FROM copies LIMIT 1").get() as { series: string }).series;
    const header = (t: "series" | "studies" | "patients") => [...CATALOG[t].KEY, ...CATALOG[t].HEADER];
    const before = {
      series: rec.prepare(`SELECT ${header("series").join(", ")} FROM series WHERE uid = ?`).get(scan),
      images: (rec.prepare("SELECT COUNT(*) AS n FROM images WHERE series = ?").get(scan) as { n: number }).n,
    };
    const study = (before.series as { study: string }).study;
    const others = (rec.prepare("SELECT COUNT(*) AS n FROM series WHERE study = ? AND uid != ?").get(study, scan) as { n: number }).n;
    const scenes = (rec.prepare("SELECT uid FROM scenes").all() as { uid: string }[]).map((x) => x.uid);
    rec.close();
    assert(others > 0, "its study keeps other series, so the study row stays");

    // Out: its files to a folder of their own (as from a disc).
    const moved: string[] = [];
    // (The test database's scene uses this series; it is taken out as if the scene were leaving with it.)
    await deleteSeries(db, [scan], { leaving: scenes, trash: async (p) => { const to = `${top}/out/${moved.length}.dcm`; await Deno.rename(p, to); moved.push(to); } });
    assertEquals(moved.length, before.images);
    // And back in.
    const { files, left } = await filesUnder(`${top}/out`);
    const r = await importFiles(db, files, { left });
    assertEquals(r.failed, []);
    assertEquals(r.series.map((s) => [s.uid, s.instances]), [[scan, before.images]]);
    assert(r.series[0].copy?.made, JSON.stringify(r.series[0].copy));
    rec = openRecord(db);
    assertEquals(rec.prepare(`SELECT ${header("series").join(", ")} FROM series WHERE uid = ?`).get(scan), before.series);
    assertEquals((rec.prepare("SELECT COUNT(*) AS n FROM images WHERE series = ?").get(scan) as { n: number }).n, before.images);
    assertEquals(await copyState(rec, db, scan), { valid: true });
    rec.close();
    // The originals are left where they were.
    for (const f of moved) assert(await Deno.stat(f).then(() => true, () => false));
    // Again: nothing added twice.
    const again = await importFiles(db, files);
    assertEquals([again.series.length, again.already], [0, before.images]);
    // A file that is not DICOM is said to be so.
    await Deno.writeTextFile(`${top}/out/notes.txt`, "not an image ".repeat(20));
    const third = await importFiles(db, [`${top}/out/notes.txt`]);
    assertEquals(third.skipped.map((s) => s.reason), ["not a DICOM image (no instance, series and study identifiers)"]);
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("import: a deflated file's header is read whether its length is even or was made even with a zero byte, as DICOM asks (2026-12-22: the padded ones were skipped, \"failed to write whole buffer\"); one cut short is refused", async () => {
  const dir = await Deno.makeTempDir({ prefix: "albula deflated " });
  try {
    let odd = 0, even = 0, endsInZero = 0;
    for (let n = 1; n <= 40; n++) {
      const body = new W().el(0x0008, 0x0018, "UI", text("1.2.3.4")).el(0x0008, 0x103e, "LO", text("x".repeat(n))).el(0x0020, 0x000d, "UI", text("1.2.3")).el(0x0020, 0x000e, "UI", text(`1.2.3.${n}`)).bytes();
      const z = await deflateRaw(body);
      if (z.length % 2) odd++; else even++;
      if (z[z.length - 1] === 0) endsInZero++;
      const f = `${dir}/${n}.dcm`;
      await Deno.writeFile(f, new Uint8Array([...meta(DEFLATED_EXPLICIT_VR_LE), ...z, ...(z.length % 2 ? [0] : [])]));
      assertEquals((await head(f)).h.get("0020000E"), `1.2.3.${n}`, `${n}: ${z.length} bytes`);
    }
    // Both kinds, and data whose own last byte is a zero, were among them.
    assert(odd > 5 && even > 5 && endsInZero > 0, `${odd} odd, ${even} even, ${endsInZero} ending in zero`);
    const whole = await Deno.readFile(`${dir}/40.dcm`);
    await Deno.writeFile(`${dir}/cut.dcm`, whole.subarray(0, whole.length - 12));
    assert(await head(`${dir}/cut.dcm`).then(() => false, () => true), "a file cut short was taken");
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
