// A SEGMENTATION FILE (.seg.nrrd) READ ONTO A SCAN'S GRID (io/server/seg-nrrd.ts): placed at its offset when cropped, in
// the scan's RAS from a file in LPS; numbered in its table's order (values above 255 too); refused in words when mirrored,
// between voxels, outside the scan, or damaged; packed (gzip) read as raw.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { readSegNrrd } from "./seg-nrrd.ts";

// The scan: 4 x 3 x 2 voxels, 2 x 1.5 x 3 mm, RAS axes along +x, +y, +z, its first voxel at (10, 20, 30).
const grid = { dims: [4, 3, 2] as [number, number, number], ijkToRAS: [2, 0, 0, 10, 0, 1.5, 0, 20, 0, 0, 3, 30, 0, 0, 0, 1] };

/** A .seg.nrrd in LPS of `sizes` (x fastest), its first voxel at the scan's voxel `at`, its values `values`, its table. */
async function segFile(dir: string, name: string, o: { sizes: number[]; at: number[]; values: number[]; type?: string; gzip?: boolean; dirs?: string; table?: [string, number][] }) {
  const ras = [10 + 2 * o.at[0], 20 + 1.5 * o.at[1], 30 + 3 * o.at[2]];
  const lps = [-ras[0], -ras[1], ras[2]];
  const type = o.type ?? "unsigned char";
  const lines = ["NRRD0004", `type: ${type}`, "dimension: 3", "space: left-posterior-superior", `sizes: ${o.sizes.join(" ")}`,
    `space directions: ${o.dirs ?? "(-2,0,0) (0,-1.5,0) (0,0,3)"}`, "kinds: domain domain domain", "endian: little",
    `encoding: ${o.gzip ? "gzip" : "raw"}`, `space origin: (${lps.join(",")})`,
    ...(o.table ?? []).flatMap(([n, v], i) => [`Segment${i}_Name:=${n}`, `Segment${i}_LabelValue:=${v}`, `Segment${i}_Layer:=0`, `Segment${i}_Color:=0.5 0.25 1`])];
  const head = new TextEncoder().encode(lines.join("\n") + "\n\n");
  const per = type === "unsigned short" ? 2 : 1;
  let body = new Uint8Array(o.values.length * per);
  const v = new DataView(body.buffer);
  o.values.forEach((x, i) => per === 2 ? v.setUint16(2 * i, x, true) : v.setUint8(i, x));
  if (o.gzip) body = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const out = new Uint8Array(head.length + body.length);
  out.set(head); out.set(body, head.length);
  await Deno.writeFile(`${dir}/${name}`, out);
  return `${dir}/${name}`;
}

Deno.test("seg.nrrd: a cropped file in LPS placed at its offset on the scan's grid, numbered in its table's order (2035 too), packed or raw; refused when mirrored, between voxels, outside, or damaged (critic 2026-11-22, qa/2026-11-22-ai-panel-plan.md, finding 3)", async () => {
  const dir = await Deno.makeTempDir({ prefix: "albula seg nrrd " });
  try {
    // 2 x 2 x 1 at the scan's voxel (1, 1, 1): values 2035 and 7, the table naming 7 first.
    for (const gzip of [false, true]) {
      const f = await segFile(dir, `crop${gzip}.seg.nrrd`, { sizes: [2, 2, 1], at: [1, 1, 1], values: [2035, 0, 7, 2035], type: "unsigned short", gzip, table: [["seven", 7], ["cortex", 2035], ["empty", 9]] });
      const r = await readSegNrrd(f, grid);
      assert(r.ok, JSON.stringify(r));
      if (!r.ok) return;
      assertEquals(r.structures.map((s) => [s.value, s.fileValue, s.name]), [[1, 7, "seven"], [2, 2035, "cortex"]]);
      assertEquals(r.structures[0].color, [0.5, 0.25, 1]);
      const at = (i: number, j: number, k: number) => r.layers[0][(k * 3 + j) * 4 + i];
      assertEquals([at(1, 1, 1), at(2, 1, 1), at(1, 2, 1), at(2, 2, 1)], [2, 0, 1, 2]);
      assertEquals(r.layers[0].reduce((n, x) => n + (x ? 1 : 0), 0), 3);
      assert(r.notes.some((n) => /empty/.test(n)), r.notes.join("; "));
    }
    // Mirrored (x turned): refused, not resampled.
    const mirror = await segFile(dir, "mirror.seg.nrrd", { sizes: [2, 2, 1], at: [1, 1, 1], values: [1, 1, 1, 1], dirs: "(2,0,0) (0,-1.5,0) (0,0,3)" });
    const m = await readSegNrrd(mirror, grid);
    assert(!m.ok && /does not lie on the scan's voxels/.test(m.why), JSON.stringify(m));
    // Half a voxel off: refused.
    const half = await segFile(dir, "half.seg.nrrd", { sizes: [2, 2, 1], at: [0.5, 1, 1], values: [1, 1, 1, 1] });
    const h = await readSegNrrd(half, grid);
    assert(!h.ok && /between the scan's voxels/.test(h.why), JSON.stringify(h));
    // Outside: refused.
    const out = await segFile(dir, "out.seg.nrrd", { sizes: [2, 2, 2], at: [3, 1, 1], values: Array(8).fill(1) });
    const o = await readSegNrrd(out, grid);
    assert(!o.ok && /outside the scan/.test(o.why), JSON.stringify(o));
    // Shorter than its size: refused.
    const short = await segFile(dir, "short.seg.nrrd", { sizes: [4, 3, 2], at: [0, 0, 0], values: [1, 2, 3] });
    const sh = await readSegNrrd(short, grid);
    assert(!sh.ok && /shorter than its size/.test(sh.why), JSON.stringify(sh));
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

/** The bytes of an NRRD from its header lines and body. */
function nrrd(lines: string[], body: Uint8Array, eol = "\n") {
  const head = new TextEncoder().encode(lines.join(eol) + eol + eol);
  const out = new Uint8Array(head.length + body.length);
  out.set(head); out.set(body, head.length);
  return out;
}

Deno.test("seg.nrrd: an oblique scan's grid; layers first, as Slicer writes them, and layers elsewhere refused; 32-bit big-endian values; CR LF line ends; Slicer's defaults for missing keys (critic 2026-11-22, qa/2026-11-22-io-module-second-step.md, findings 2, 3, 7, 8)", async () => {
  const dir = await Deno.makeTempDir({ prefix: "albula seg nrrd " });
  try {
    // An oblique scan: 2 x 2 x 1, its axes turned 30 degrees about z, 1 mm, its first voxel at (5, 6, 7) RAS.
    const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    const oblique = { dims: [2, 2, 1] as [number, number, number], ijkToRAS: [c, -s, 0, 5, s, c, 0, 6, 0, 0, 1, 7, 0, 0, 0, 1] };
    // In LPS: x and y turned.
    const dirsLps = `(${-c},${-s},0) (${s},${-c},0) (0,0,1)`;
    const base = ["NRRD0004", "dimension: 3", "space: left-posterior-superior", "sizes: 2 2 1", `space directions: ${dirsLps}`, "space origin: (-5,-6,7)", "encoding: raw"];
    await Deno.writeFile(`${dir}/oblique.seg.nrrd`, nrrd([...base, "type: uchar", "Segment0_Name:=a", "Segment0_LabelValue:=3", "Segment0_Layer:=0"], new Uint8Array([3, 0, 0, 3])));
    const ob = await readSegNrrd(`${dir}/oblique.seg.nrrd`, oblique);
    assert(ob.ok && Array.from(ob.layers[0]).join() === "1,0,0,1" && ob.structures[0].name === "a", JSON.stringify(ob));
    // 32-bit, big-endian, CR LF: read as written.
    const big = new Uint8Array(16); const v = new DataView(big.buffer); v.setInt32(0, 70000, false); v.setInt32(12, 70000, false);
    await Deno.writeFile(`${dir}/big.seg.nrrd`, nrrd([...base, "type: int", "endian: big", "Segment0_Name:=b", "Segment0_LabelValue:=70000", "Segment0_Layer:=0"], big, "\r\n"));
    const bg = await readSegNrrd(`${dir}/big.seg.nrrd`, oblique);
    assert(bg.ok && Array.from(bg.layers[0]).join() === "1,0,0,1" && bg.structures[0].name === "b" && bg.structures[0].fileValue === 70000, JSON.stringify(bg));
    // Layers first (Slicer's form): two layers, voxel by voxel; no _Layer or _LabelValue keys (Slicer's defaults: its own
    // layer, the value 1).
    const l4 = ["NRRD0004", "type: uchar", "dimension: 4", "space: left-posterior-superior", "sizes: 2 2 2 1", `space directions: none ${dirsLps}`, "kinds: list domain domain domain", "space origin: (-5,-6,7)", "encoding: raw", "Segment0_Name:=first", "Segment1_Name:=second"];
    await Deno.writeFile(`${dir}/layers.seg.nrrd`, nrrd(l4, new Uint8Array([1, 0, 1, 1, 0, 1, 0, 0])));
    const ly = await readSegNrrd(`${dir}/layers.seg.nrrd`, oblique);
    assert(ly.ok, JSON.stringify(ly));
    if (!ly.ok) return;
    assertEquals(ly.structures.map((x) => [x.name, x.layer]), [["first", 0], ["second", 1]]);
    assertEquals([Array.from(ly.layers[0]).join(), Array.from(ly.layers[1]).join()], ["1,1,0,0", "0,2,2,0"]);
    // Layers last: refused in words, never misread.
    const last = l4.map((x) => x.startsWith("sizes") ? "sizes: 2 2 1 2" : x.startsWith("space directions") ? `space directions: ${dirsLps} none` : x);
    await Deno.writeFile(`${dir}/last.seg.nrrd`, nrrd(last, new Uint8Array(8)));
    const ls = await readSegNrrd(`${dir}/last.seg.nrrd`, oblique);
    assert(!ls.ok && /axis other than the first/.test(ls.why), JSON.stringify(ls));
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
