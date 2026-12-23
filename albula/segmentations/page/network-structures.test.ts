// THE SERVER'S NAMING, COLORING AND CODING OF A NETWORK'S RESULT IS THE PAGE'S (AI-AT-IMPORT-PLAN.md in version 2's folder,
// build step 3; its critic, finding 18): every structure TotalSegmentator's table knows by its network name (the labels a
// `ts.v2:*` result file gives), and a few it does not, opened as the AI segmentations panel opens a result
// (ai-segmentations/page/open-result.ts: fromFile, each label as file label and network name, the file's color or none),
// given Albula's colors as the opening gives them, and taken as a save writes it (`toSave`), equal, field for field, to
// what the shared function gives the server (shared/network-structures.ts networkResultForSave), in every color scheme for everyday use.

import { Core } from "../../core/core.ts";
import { SCAN, standardRegistry } from "../../core/kinds.ts";
import { assert, assertEquals } from "../../core/testing.testing.ts";
import { OpenSegmentations } from "./open-segmentations.ts";
import { atPaletteVersion, LATEST_PALETTE, PALETTES } from "../shared/anatomy/palettes.ts";
import { type NetworkStructure, networkResultForSave } from "../shared/network-structures.ts";
import ts from "../shared/anatomy/totalsegmentator.json" with { type: "json" };
import fsTable from "../shared/anatomy/freesurfer.json" with { type: "json" };

/** Every network name of the table, then names it does not know; colors as haversack writes some (made up), one with none,
 *  one already the scheme's. */
function resultStructures(): NetworkStructure[] {
  const names = [...Object.keys((ts as { structures: Record<string, unknown> }).structures), "blob_thing", "Lesion 3", "kidney_cyst_left_xx"];
  return names.map((name, i) => ({
    value: i + 1, name,
    ...(i % 7 === 3 ? {} : { color: [((i * 37) % 256) / 255, ((i * 91) % 256) / 255, ((i * 53) % 256) / 255] as [number, number, number] }),
  }));
}

function pageSave(network: string, structures: readonly NetworkStructure[]) {
  const core = new Core(standardRegistry());
  const segs = new OpenSegmentations(core);
  const dims: [number, number, number] = [16, 16, 1];
  const n = dims[0] * dims[1] * dims[2];
  const scan = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, "the Scenes module", { dims, ijkToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, "a CT");
  assert(scan.ok);
  const labels = new Uint8Array(n);
  structures.forEach((s, i) => { labels[i % n] = s.value; });
  // As open-result.ts opens a finished run's result.
  const opened = segs.open({
    scan: scan.id, name: `${network} of CT`, layers: [labels], visible: true, opacity: 1,
    structures: structures.map((s) => ({ value: s.value, name: s.name, color: s.color ?? [0.5, 0.5, 0.5], visible: true, opacity: 1, kept: { fileLabel: s.name, networkName: s.name, fileValue: s.value } })),
    database: "Test", series: "",
    kept: { model: network, origin: { madeBy: "haversack", aiRun: "r1", task: network, algorithmType: "AUTOMATIC" } },
    fromFile: true,
  });
  assert(opened.ok, JSON.stringify(opened));
  segs.useAlbulaColors(opened.open.segmentation);
  const t = segs.toSave(opened.open.segmentation);
  assert(t.ok, JSON.stringify(t));
  return t.save;
}

Deno.test("a network's result named, colored and coded on the server as the page names, colors and codes it, structure for structure, in every color scheme for everyday use", () => {
  const structures = resultStructures();
  assert(structures.length > 100, `${structures.length} structures`);
  // Every scheme for everyday use (1, 2 and 4 on 2026-12-16; the first differs from the newest in most colors).
  const schemes = PALETTES.filter((p) => !p.forPictures).map((p) => p.version);
  assert(schemes.length >= 3 && schemes.includes(LATEST_PALETTE), JSON.stringify(schemes));
  for (const v of schemes) {
    atPaletteVersion(v, () => {
      // In parts of 200 (a segmentation holds at most 255; the table has every task's), each part one result: the colors
      // are settled over a result's structures together, so both sides are given the same parts.
      for (let at = 0; at < structures.length; at += 200) {
        const part = structures.slice(at, at + 200).map((x, k) => ({ ...x, value: k + 1 }));
        for (const network of ["ts.v2:total", "ts:total"]) {
          const page = pageSave(network, part);
          const server = networkResultForSave(network, part);
          assertEquals(server.structures.length, page.structures.length);
          server.structures.forEach((x, i) => assertEquals(x, page.structures[i], `scheme ${v}, ${network}, ${part[i].name}`));
          assertEquals([server.algorithmName, server.algorithmType, server.codeTables], [page.algorithmName, page.algorithmType, page.codeTables]);
        }
      }
    });
  }
  // A FREESURFER-NUMBERED NETWORK (the critic of step 3, finding 2: the test used only TotalSegmentator networks, and did not
  // notice the FreeSurfer rule or the catalog key dropped): FreeSurfer's own labels, under FastSurfer, in every scheme; and
  // in another order, which gives other colors (the colors are settled over the result's structures together: finding 1),
  // the same on both sides.
  const fs = Object.keys((fsTable as { structures: Record<string, unknown> }).structures).slice(0, 200).map((name, k) => ({ value: k + 1, name, ...(k % 5 === 2 ? {} : { color: [((k * 41) % 256) / 255, ((k * 17) % 256) / 255, ((k * 73) % 256) / 255] as [number, number, number] }) }));
  for (const v of schemes) {
    atPaletteVersion(v, () => {
      for (const list of [fs, [...fs].reverse()]) {
        const page = pageSave("fastsurfer:asegdkt", list);
        const server = networkResultForSave("fastsurfer:asegdkt", list);
        server.structures.forEach((x, i) => assertEquals(x, page.structures[i], `scheme ${v}, FastSurfer, ${list[i].name}`));
        assertEquals([server.algorithmName, server.codeTables], [page.algorithmName, page.codeTables]);
      }
    });
  }
  // The test means something: names were changed by the catalog, colors by the scheme, codes found.
  const first = structures.slice(0, 200).map((x, k) => ({ ...x, value: k + 1 }));
  const s = networkResultForSave("ts.v2:total", first).structures;
  assert(s.filter((x, i) => x.name !== first[i].name).length > 100, "named by the catalog");
  assert(s.filter((x, i) => first[i].color && x.color.some((c, k) => c !== first[i].color![k])).length > 50, "colored by the scheme");
  assert(s.filter((x) => x.code).length > 100, "coded");
  const tail = networkResultForSave("ts.v2:total", structures.slice(-3).map((x, k) => ({ ...x, value: k + 1 }))).structures;
  const unknown = tail.find((x) => x.networkName === "blob_thing")!;
  assertEquals([unknown.name, unknown.code], ["blob_thing", undefined]);
});
