// THE DATA PROBE (core/probe.ts; step 4 part 3b): at a point, each image's value and voxel in its own grid, read from the
// core's own voxels; nothing outside; the rows the modules add, a module whose rows fail skipped; told only on a change.

import { Core } from "./core.ts";
import { type ScanData, standardRegistry } from "./kinds.ts";
import { Probe, type ProbeReading, voxelAt } from "./probe.ts";
import { assert, assertEquals, copyOf, SMALL } from "./testing.testing.ts";
import { probeHtml, rasText, valueText } from "./frame/probe-box.ts";

const at = (m: ArrayLike<number>, i: number, j: number, k: number): [number, number, number] => [
  m[0] * i + m[1] * j + m[2] * k + m[3], m[4] * i + m[5] * j + m[6] * k + m[7], m[8] * i + m[9] * j + m[10] * k + m[11]];

Deno.test("data probe: the voxel nearest a point, each image in its own grid, the stored value; nothing outside", async () => {
  const core = new Core(standardRegistry());
  const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  const d = core.read<ScanData>(r.scan)!.data;
  const [nx, ny, nz] = d.dims;
  const probe = new Probe(core);
  const seen: (ProbeReading | null)[] = [];
  probe.watch((x) => seen.push(x));
  assertEquals(seen, [null]);
  // At voxel centers, and a little off them (less than half a voxel): that voxel and its stored value.
  for (const [i, j, k] of [[0, 0, 0], [nx - 1, ny - 1, nz - 1], [48, 50, 30], [12, 80, 5]]) {
    for (const off of [0, 0.3, -0.4]) {
      const ras = at(d.ijkToRAS, i + off, j - off, k + off);
      const p = probe.point({ cell: "Red", ras, images: [{ scan: r.scan.id, name: "the small MR", layer: "B" }] })!;
      assertEquals(p.images.map((x) => [x.ijk, x.value, x.layer, x.source]), [[[i, j, k], d.voxels[(k * ny + j) * nx + i], "B", "the small MR"]]);
    }
  }
  // Half a voxel and more outside the grid: no row, and with no module's row nothing at all ("point at a slice", as
  // version 1 clears its reading off the image).
  for (const ijk of [[-0.6, 10, 10], [10, ny - 0.4, 10], [10, 10, nz + 3]]) {
    assertEquals(probe.point({ cell: "Red", ras: at(d.ijkToRAS, ijk[0], ijk[1], ijk[2]), images: [{ scan: r.scan.id, name: "x", layer: "B" }] }), null);
  }
  assert(probeHtml(null).includes("point at a slice"));
  assertEquals(voxelAt(d.ijkToRAS, d.dims, at(d.ijkToRAS, -0.49, 0, 0)), [0, 0, 0]);
  // An oblique grid, made up (rotated about two axes, uneven spacing, an origin away from 0): every voxel center and a
  // point near it come back to that voxel.
  const [c1, s1, c2, s2] = [Math.cos(0.3), Math.sin(0.3), Math.cos(-0.7), Math.sin(-0.7)];
  const obl = [0.9 * c1, -1.2 * s1 * c2, 2.5 * s1 * s2, -40, 0.9 * s1, 1.2 * c1 * c2, -2.5 * c1 * s2, 17, 0, 1.2 * s2, 2.5 * c2, 63, 0, 0, 0, 1];
  for (const v of [[0, 0, 0], [9, 3, 7], [4, 11, 2]]) {
    assertEquals(voxelAt(obl, [10, 12, 8], at(obl, v[0] + 0.3, v[1] - 0.2, v[2] + 0.45)), v);
  }
  assertEquals(voxelAt(obl, [10, 12, 8], at(obl, 10.6, 0, 0)), undefined);
  // Its own hold let go each time: the scan is held by the loader alone.
  assertEquals(core.ledger().find((x) => x.id === r.scan.id)!.users, ["loader"]);
  // Over no slice view.
  assertEquals(probe.point(null), null);
  assertEquals(seen.at(-1), null);
});

Deno.test("data probe: rows a module adds at each point; a module whose rows fail is skipped; told only when it changes", async () => {
  const core = new Core(standardRegistry());
  const r = await core.loadScan(await copyOf(SMALL.database, SMALL.series), 0, "loader");
  if ("ok" in r) throw new Error(r.reason);
  const d = core.read<ScanData>(r.scan)!.data;
  const probe = new Probe(core);
  let told = 0;
  probe.watch(() => told++);
  const asked: string[][] = [];
  const off = probe.addRows("tracts", ({ ras, images }) => {
    asked.push(images.map((i) => i.scan));
    return ras[0] > -1e9 ? [{ text: "corticospinal tract, left", source: "Fiber tracts", color: [1, 0, 0] }] : [];
  });
  probe.addRows("broken", () => { throw new Error("a module's fault"); });
  const where = { cell: "Yellow", ras: at(d.ijkToRAS, 40, 40, 30), images: [{ scan: r.scan.id, name: "the small MR", layer: "B" as const }] };
  const p = probe.point(where)!;
  assertEquals(p.rows, [{ text: "corticospinal tract, left", source: "Fiber tracts", color: [1, 0, 0] }]);
  // A module is told what the view draws there.
  assertEquals(asked.at(-1), [r.scan.id]);
  const html = probeHtml(p);
  assert(html.includes("corticospinal tract, left") && html.includes("Fiber tracts") && html.includes("rgb(255,0,0)"), html);
  const t = told;
  probe.point(where); // the same point again: nothing new to tell
  assertEquals(told, t);
  off();
  assertEquals(probe.point(where)!.rows, []);
  assertEquals(told, t + 1);
  // A renamed scan: its new name at the next reading.
  assertEquals(probe.point({ ...where, images: [{ ...where.images[0], name: "renamed" }] })!.images[0].source, "renamed");
  // A closed scan reads as nothing, not as an error.
  assert(core.release(r.scan).ok);
  assertEquals(probe.point(where), null);
});

Deno.test("data probe's box: version 1's words (position letters by sign, integers as integers, floats to three places)", () => {
  assertEquals(rasText([12.34, -5, -0.04]), "R 12.3  P 5.0  I 0.0");
  assertEquals([valueText(-27), valueText(2.5), valueText(1234.56789), valueText(NaN), valueText(undefined)], ["-27", "2.5", "1234.568", "—", "—"]);
  // Below 1, four significant digits: a diffusion map's values stay readable (version 1 showed 0.0004 as "0").
  assertEquals([valueText(0.123456), valueText(0.0004), valueText(-0.0002), valueText(0.00071234)], ["0.1235", "0.0004", "-0.0002", "0.0007123"]);
  assert(probeHtml(null).includes("point at a slice"));
  // A name is data, never markup.
  const p = { cell: "Red", ras: [0, 0, 0] as [number, number, number], images: [{ kind: "image" as const, scan: "s", source: "<b>x</b>", layer: "B" as const, ijk: [1, 2, 3] as [number, number, number], value: 7 }], rows: [] };
  assert(probeHtml(p).includes("&lt;b&gt;x&lt;/b&gt;") && probeHtml(p).includes("1, 2, 3"));
});
