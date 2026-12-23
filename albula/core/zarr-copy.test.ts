// The reader of working copies: it reads what the copy holds, and refuses a piece that is not the piece its name says.
// The damaged copy is made in a temporary folder from the small series' copy (read only); the databases are never
// written.

import { readCopyVolume } from "./zarr-copy.ts";
import { assert, assertEquals, copyOf, SMALL } from "./testing.testing.ts";

async function copyTree(from: string, to: string) {
  await Deno.mkdir(to, { recursive: true });
  for await (const e of Deno.readDir(from)) {
    if (e.isDirectory) await copyTree(`${from}/${e.name}`, `${to}/${e.name}`);
    else if (e.isFile) await Deno.copyFile(`${from}/${e.name}`, `${to}/${e.name}`);
  }
}

Deno.test("reader: both volumes of a series, with their size, geometry and window and level", async () => {
  for (let f = 0; f < SMALL.volumes; f++) {
    const v = await readCopyVolume(await copyOf(SMALL.database, SMALL.series), f);
    assertEquals(v.dims, SMALL.dims);
    assertEquals(v.voxels.byteLength, SMALL.bytes);
    assertEquals(v.ijkToRAS.length, 16);
    assert(v.display.window > 0, JSON.stringify(v.display));
    assert(v.voxels.some((x) => x !== 0), "all voxels are zero");
  }
});

Deno.test("reader: a piece swapped with another volume's is refused, never read as voxels", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula copy " });
  try {
    const src = decodeURIComponent((await copyOf(SMALL.database, SMALL.series)).pathname);
    const dst = `${tmp}/series.zarr`;
    await copyTree(src, dst);
    // Each volume of this series is one piece; swap them (each is the right size, by construction).
    await Deno.rename(`${dst}/0/c/0/0/0`, `${tmp}/piece`);
    await Deno.rename(`${dst}/1/c/0/0/0`, `${dst}/0/c/0/0/0`);
    await Deno.rename(`${tmp}/piece`, `${dst}/1/c/0/0/0`);
    const u = new URL("file:///");
    u.pathname = `${dst}/`;
    for (const f of [0, 1]) {
      let error = "";
      try { await readCopyVolume(u, f); } catch (e) { error = (e as Error).message; }
      assert(/is not the piece its name says/.test(error), `volume ${f}: ${error || "read without a word"}`);
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("reader: a copy whose record lists fewer pieces than its grid, or one outside it, is refused, never read as zeros", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula copy " });
  try {
    const src = decodeURIComponent((await copyOf(SMALL.database, SMALL.series)).pathname);
    const u = new URL("file:///");
    u.pathname = `${tmp}/series.zarr/`;
    const edits: [string, (h: Record<string, string>) => Record<string, string>][] = [
      ["no pieces listed", () => ({})],
      ["a piece outside the grid", (h) => ({ ...h, "1.0.0": h["0.0.0"] })],
    ];
    for (const [what, edit] of edits) {
      await Deno.remove(`${tmp}/series.zarr`, { recursive: true }).catch(() => {});
      await copyTree(src, `${tmp}/series.zarr`);
      const p = `${tmp}/series.zarr/0/zarr.json`;
      const arr = JSON.parse(await Deno.readTextFile(p));
      const z = arr.attributes.duckn.extensions.albula.zarr;
      z.chunkHashes = edit(z.chunkHashes);
      await Deno.writeTextFile(p, JSON.stringify(arr));
      let error = "";
      try { await readCopyVolume(u, 0); } catch (e) { error = (e as Error).message; }
      assert(/does not list its pieces as the grid has them/.test(error), `${what}: ${error || "read without a word"}`);
    }
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("reader: a copy without window and level gets its voxels' full range, not a default of one kind of scan", async () => {
  const tmp = await Deno.makeTempDir({ prefix: "albula copy " });
  try {
    await copyTree(decodeURIComponent((await copyOf(SMALL.database, SMALL.series)).pathname), `${tmp}/series.zarr`);
    const p = `${tmp}/series.zarr/0/zarr.json`;
    const arr = JSON.parse(await Deno.readTextFile(p));
    delete arr.attributes.duckn.extensions.albula.display;
    await Deno.writeTextFile(p, JSON.stringify(arr));
    const u = new URL("file:///");
    u.pathname = `${tmp}/series.zarr/`;
    const v = await readCopyVolume(u, 0);
    let lo = Infinity, hi = -Infinity;
    for (const x of v.voxels) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    assertEquals(v.display, { window: hi - lo, level: (hi + lo) / 2 });
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});

Deno.test("reader: helper threads that cannot run -- the pieces are unpacked here instead, the same voxels (critic 2026-11-14)", async () => {
  const copy = await copyOf(SMALL.database, SMALL.series);
  const here = await readCopyVolume(copy, 0);
  let asked = 0;
  const broken = () => { asked++; return Promise.reject(new Error("The unpacking helper stopped: its program was not found.")); };
  const v = await readCopyVolume(copy, 0, 8, undefined, broken);
  assert(asked >= 1, "the helpers were not asked");
  assertEquals(new Uint8Array(v.voxels.buffer).every((b, i) => b === new Uint8Array(here.voxels.buffer)[i]), true);
  // A piece refused for what it is stays refused, whoever unpacked it.
  const refusing = () => Promise.reject(new Error("A piece of the copy (0/0/0) is not the piece its name says (damaged or replaced)."));
  let said = "";
  await readCopyVolume(copy, 0, 8, undefined, refusing).catch((e) => { said = (e as Error).message; });
  assert(/not the piece its name says/.test(said), said);
});

Deno.test("the DICOM window: the first Window Center and Width the files give, as a number, a string of several or a list; none without both or with a width of 0 (Ron, 2026-12-11)", async () => {
  const { dicomWindow } = await import("./zarr-copy.ts");
  const { assertEquals } = await import("./testing.testing.ts");
  assertEquals(dicomWindow({ WindowCenter: 55, WindowWidth: 500 }), { window: 500, level: 55 });
  assertEquals(dicomWindow({ WindowCenter: "40\\-600", WindowWidth: "400\\1500" }), { window: 400, level: 40 });
  assertEquals(dicomWindow({ WindowCenter: [40, -600], WindowWidth: [400, 1500] }), { window: 400, level: 40 });
  assertEquals(dicomWindow({ WindowCenter: " 55", WindowWidth: "500 " }), { window: 500, level: 55 });
  assertEquals(dicomWindow({ WindowCenter: 55 }), undefined);
  assertEquals(dicomWindow({ WindowCenter: 55, WindowWidth: 0 }), undefined);
  assertEquals(dicomWindow(undefined), undefined);
});
