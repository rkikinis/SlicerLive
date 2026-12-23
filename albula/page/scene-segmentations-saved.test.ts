// THE SAVED SCENES' SEGMENTATIONS, OPENED AND SAVED UNTOUCHED, COME BACK AS THEY WERE (step 6 piece 5a; its plan's answer 3
// and its critic's finding 7: a test on the saved scenes' real nodes). Every segmentation node of every saved scene in the
// databases the build gives the tests (ALBULA_TEST_DATABASES, read only: sqlite3 -readonly, as tools/check-saved-scenes.ts
// reads them) is opened by Load / Save's real opening into the real Segmentations list and core; only the database's read
// of the file is stood in for, giving each node's own structures. A save that changes nothing must give back the scene's
// own node, every field and every segment as it was (load-save/page/segmentation-nodes.ts).

import { Core } from "../core/core.ts";
import { SCAN, standardRegistry } from "../core/kinds.ts";
import { assert, assertEquals } from "../core/testing.testing.ts";
import { OpenSegmentations } from "../segmentations/page/open-segmentations.ts";
import { askWith } from "../load-save/page/asks.ts";
import { openSceneSegmentations } from "../load-save/page/scene-open.ts";
import { segmentationNodes } from "../load-save/page/segmentation-nodes.ts";
import { readScene, type SceneParts } from "../load-save/shared/scene-form.ts";

const top = Deno.env.get("ALBULA_TEST_DATABASES");
const sql = (db: string, q: string) => {
  const r = new Deno.Command("/usr/bin/sqlite3", { args: ["-readonly", "-json", db, q], stdout: "piped", stderr: "piped" }).outputSync();
  if (!r.success) throw new Error(new TextDecoder().decode(r.stderr));
  const t = new TextDecoder().decode(r.stdout).trim();
  return t ? JSON.parse(t) as Record<string, unknown>[] : [];
};

Deno.test({
  name: "the saved scenes' segmentations: opened and saved with nothing changed, every node comes back as the scene holds it",
  ignore: !top || Deno.build.os === "windows",
  fn: async () => {
    const dims: [number, number, number] = [8, 8, 4];
    const ijkToRAS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const n = dims[0] * dims[1] * dims[2];
    let scenes = 0, nodes = 0, opened = 0;
    for (const e of [...Deno.readDirSync(top!)].filter((e) => e.isDirectory && !e.name.startsWith("."))) {
      const file = `${top}/${e.name}/albula.sqlite`;
      try { Deno.statSync(file); } catch { continue; }
      for (const row of sql(file, "SELECT name, CAST(document AS TEXT) AS doc FROM scenes ORDER BY name")) {
        let parts: SceneParts;
        try { parts = readScene(JSON.parse(String(row.doc))); } catch { continue; }
        const segNodes = Object.entries(parts.holds).filter(([, x]) => x.type === "segmentation" && !x.sequence);
        if (!segNodes.length) continue;
        scenes++;
        // Each image's series open as one scan on a small grid; the file read gives each node's own structures.
        const core = new Core(standardRegistry());
        const segs = new OpenSegmentations(core);
        const series = [...new Set(Object.values(parts.holds).filter((x) => x.type === "image").map((x) => String((x.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID ?? "")).filter(Boolean))];
        const scanList = series.map((s, i) => {
          const a = core.add(SCAN.name, { voxels: new Int16Array(n), dims, ijkToRAS }, "test", { dims, ijkToRAS }, `scan ${i}`);
          assert(a.ok);
          return { scan: a.id, display: `d${i}`, database: e.name, series: s, volume: 0, volumes: 1, label: "", patient: "", seriesName: s };
        });
        const open = { list: () => scanList, nameOf: () => "scan", volumeOf: (id: string) => scanList.some((x) => x.scan === id) ? { dims, ijkToRAS, data: new Int16Array(n), dtype: "<i2", name: "scan" } : undefined };
        let reads = 0;
        const bySeries = new Map(segNodes.map(([, x]) => [String((x.dicom as Record<string, unknown> | undefined)?.seriesInstanceUID ?? ""), x]));
        // deno-lint-ignore no-explicit-any
        askWith(((name: string) => {
          if (name === "the segmentations open now") return () => segs;
          if (name === "read a segmentation onto a scan's grid") {
            return (_db: string, s: string) => {
              const node = bySeries.get(s);
              const listed = ((node?.segments ?? []) as Record<string, unknown>[]).filter((x) => typeof x.labelValue === "number" && x.labelValue >= 1 && x.labelValue <= 255);
              const values = [...new Set(listed.map((x) => x.labelValue as number))];
              const structures = values.map((v) => ({ value: v, label: `label ${v}`, codes: {}, color: [0.5, 0.5, 0.5], empty: false }));
              // Each later one larger (more voxels labeled), so the drawing order of a scan's segmentations changes as they
              // open, as it did with the real files (critic 2026-11-22, piece 5a, finding 3).
              reads++;
              const layer = new Uint8Array(n);
              if (values.length) layer.fill(values[0], 0, Math.min(n, reads));
              return Promise.resolve({ ok: true, layers: [layer], structures, notes: [], ms: 1 });
            };
          }
          throw new Error(`not stood in for: ${name}`);
        }) as any);
        // deno-lint-ignore no-explicit-any
        const r = await openSceneSegmentations(open as any, e.name, parts);
        opened += r.opened;
        const out = segmentationNodes(parts, e.name, scanList.map((x) => ({ ...x, name: "scan" })), segs);
        for (const [key, node] of segNodes) {
          nodes++;
          assert(out.holds[key] === node, `${e.name} › ${row.name} › ${String(node.name)}: a save with nothing changed rewrote it: ${JSON.stringify(out.holds[key]).slice(0, 300)}`);
        }
      }
    }
    console.log(`  ${scenes} scenes with segmentations, ${nodes} segmentation nodes, ${opened} opened; every one written back as it was`);
    assert(scenes > 0 && opened > 0, "no saved scene's segmentation was opened");
    assertEquals(nodes > 0, true);
  },
});
