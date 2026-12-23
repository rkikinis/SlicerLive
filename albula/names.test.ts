// No file of the new app names another app's settings folder, an installed app, the databases' folder (other than through
// the one default setting in settings.ts), a version folder or the workspace's folders. Where things are is a setting,
// never written into the code (Ron's decision for version 2, 2026-11-11).
//
// The words searched for are spelled in pieces here, so this file does not name them itself.
// Not searched: albula/steve/ and albula/vendor/, other people's files copied unchanged (steve-unchanged.test.ts checks
// them byte for byte against their source); Steve's mention his own repository by name.

import { assert, assertEquals } from "jsr:@std/assert";

const ROOT = decodeURIComponent(new URL(".", import.meta.url).pathname).replace(/\/$/, "");
const OTHER_APP = ["slicer", "live"].join(""); // the frozen app's settings folder and its environment variables
const DATABASES = ["Slicer", "Albula", "Databases"].join("");

/** What a line may not hold, with what it would mean. A version is matched only in a path's form (a slash before it,
 *  or a hyphen on either side; examples in the second test), so an ordinary variable or a look's version is not one. */
const FORBIDDEN: [RegExp, string][] = [
  // The settings folder and the environment variables, in the forms they are written (step 3a: the frame carried into
  // the core credits Steve's project by its name, in Help and in its comments, which is not a folder).
  [new RegExp(`\\.config/${OTHER_APP}|${OTHER_APP}[_/]|${OTHER_APP}\\.ini`, "i"), "the frozen app's settings folder"],
  [new RegExp(["/Appli", "cations"].join("")), "the installed apps' folder"],
  [/\.app(\/|["'`\s]|$)/, "an app bundle"],
  [new RegExp(["Fro", "zen \\d{4}"].join("")), "the frozen app's name"],
  [new RegExp(["albula-", "frozen"].join(""), "i"), "the frozen app's tag"],
  [/\/v\d+(?=\/|["'`\s]|$)|\w-v\d+(?=\/)|(?<!\blnq:[a-z]*)\w-v\d+(?=["'`\s]|$)|(?<![-\w])v\d+-/, "a version folder"], // but LNQ's networks have such names
  [new RegExp(["Con", "tents/"].join("")), "a workspace folder"],
  [/reference\s+lib=/, "a library reference (it would undo the page/Deno split of the type check)"],
  [/(from|import\()\s*["']albula(\/[^"']*)?["']/, "the bare name for version 1's add-on interface"],
];

/** A page on GitHub (a repository, a branch of it) is not a folder on this computer: taken out of a line before it is searched
 *  (2026-12-22, the links to Albula's own published branches). Everything else on the line is still searched. */
const withoutGithub = (line: string) => line.replace(/https:\/\/github\.com\/[\w.-]+(\/[\w.-]+)*/g, "");

const COPIED = new Set(["steve", "vendor"]);

async function files(): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string) {
    for await (const e of Deno.readDir(dir)) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory) { if (!(dir === ROOT && COPIED.has(e.name))) await walk(p); }
      else if (e.isFile) out.push(p);
    }
  }
  await walk(ROOT);
  return out.sort();
}

Deno.test("names: no file in albula/ names another app's folder, an installed app, a version folder or the workspace", async () => {
  const found: string[] = [];
  const all = await files();
  assert(all.length >= 6, `found ${all.length} files in ${ROOT}`);
  for (const f of all) {
    const rel = f.slice(ROOT.length + 1);
    for (const [re, what] of FORBIDDEN) if (re.test(rel)) found.push(`${rel}: its file name names ${what}`);
    const lines = (await Deno.readTextFile(f)).split("\n");
    lines.forEach((line, i) => {
      for (const [re, what] of FORBIDDEN) if (re.test(withoutGithub(line))) found.push(`${rel}:${i + 1} names ${what}: ${line.trim()}`);
    });
  }
  assertEquals(found, []);
});

Deno.test("names: the patterns catch what they are for, and pass ordinary code", () => {
  const caught = (line: string) => FORBIDDEN.filter(([re]) => re.test(withoutGithub(line))).map(([, what]) => what);
  for (const line of [
    `const p = "~/.config/${OTHER_APP}/settings.ini";`,
    `const a = "${["/Appli", "cations"].join("")}/Something${".a" + "pp"}";`,
    `const d = "/Users/x/${["Con", "tents"].join("")}/${"v"}1/docs";`,
    `const o = "run/${"v"}2-build";`,
    `const d = "~/Databases-${"v"}2/x";`,
    `const d = "x/lnq:mediastinal/Databases-${"v"}2";`,
    `const d = "lnq:mediastinal-${"v"}1/x";`,
    `/// <reference ${"lib"}="deno.ns" />`,
    `import { x } from "${"albula"}/testing";`,
    `const db = Deno.env.get("${OTHER_APP.toUpperCase()}_DB");`,
    `const f = home + "/.config/${OTHER_APP}";`,
    `see https://github.com/someone/${OTHER_APP}/tree/x-${"v"}2 and "~/Databases-${"v"}2/x"`,
    `https://example.org/Databases-${"v"}2/x`,
  ]) assert(caught(line).length > 0, `not caught: ${line}`);
  for (const line of [
    `for (const v0 of slot.segs.values()) {}`,
    `const look = palettes.v1;`,
    `if (task === "lnq:mediastinal-${"v"}1") return;`,
    `if (version === "v2") return;`,
    `const verts = [v1, v2, v3];`,
    `import { readSettings } from "./settings.ts";`,
    `deno test --v8-flags=--expose-gc`,
    `<a href="https://github.com/pieper/${["Slicer", "Live"].join("")}"><b>${["Slicer", "Live"].join("")}</b></a>,`,
  ]) assertEquals(caught(line), [], `caught wrongly: ${line}`);
});

Deno.test("names: the workspace's databases folder is named once, as what version 1 of the setting meant; the default has no version", async () => {
  const hits: string[] = [];
  for (const f of await files()) {
    const rel = f.slice(ROOT.length + 1);
    (await Deno.readTextFile(f)).split("\n").forEach((line, i) => {
      if (line.includes(DATABASES)) hits.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assertEquals(hits.length, 1, hits.join("\n"));
  // The database module's own setting since 2026-11-17 (Ron: "Each module owns its part of the settings file"); since
  // 2026-11-29 only as what a missing folder meant in version 1 of it, which the step to version 2 writes in.
  assert(/^database\/server\/settings\.ts:\d+: export const VERSION_1_DEFAULT = "~\//.test(hits[0]), `not the version 1 line: ${hits[0]}`);
  const { DEFAULT_DATABASES, VERSION_1_DEFAULT } = await import("./database/server/settings.ts");
  assertEquals(VERSION_1_DEFAULT, `~/${DATABASES}-latest`);
  // Ron, 2026-11-29: "unversioned is ok". No version, no pointer, not the frozen app's folder.
  assertEquals(DEFAULT_DATABASES, "~/AlbulaDatabases");
});

/** Which of our files may import which of Steve's: the scene only in the core, his renderer only in the slice view, his
 *  device setup where a graphics card is opened. Nothing of ours imports his readers (render/zarr.ts, and scene-volume.ts's
 *  loadSceneVolumeField, which fetch data their own way) or anything else of his; scene-volume.ts is imported only for its
 *  plain lookup of a transfer function's colors (lutFromTransferFunctions, 2026-12-16), which version 1 used too. */
const MAY_IMPORT_STEVE: Record<string, string[]> = {
  "core/core.ts": ["render/livescene.ts", "render/mrson.ts", "render/liveops.ts"],
  // Version 1's tests of Steve's code, brought over in the review that ends step 7 (2026-11-28; tests, finding 1).
  "core/steve-hanging-protocol.test.ts": ["logic/hanging-protocol.ts"],
  "core/steve-transforms.test.ts": ["render/mrson.ts", "logic/transforms.ts"],
  "core/slice-view.ts": ["render/device.ts", "render/mat4.ts"], // his slice renderer through Albula's copy (2026-11-18)
  "core/slice-renderer.ts": ["render/device.ts", "render/mat4.ts"], // Albula's copy of his slice renderer, his imports (step 4 part 5b)
  "core/scene-renderer.ts": ["render/device.ts", "render/fields.ts", "render/mat4.ts"], // Albula's copy of his 3D renderer, his imports (step 4 part 5e)
  "core/solid/label-ray.ts": ["render/device.ts", "render/mat4.ts"], // version 1's label ray, its types (step 6 piece 3a)
  "core/solid/colorize-field.ts": ["render/fields.ts", "render/mat4.ts"], // the solid look, version 1's copy, his field interface and geometry (step 6 piece 3a)
  "core/views/three-d.ts": ["render/device.ts", "render/fields.ts", "render/mat4.ts"], // the 3D view (step 4 part 5e; its slices version 1's quads since 2026-11-18; the solid look's fields, step 6 piece 3a)
  "core/slice-renderer-copy.test.ts": [], // reads his file as text, imports nothing of his
  "core/views/views.ts": ["render/device.ts", "render/vtk-camera.ts", "render/vtk-interactor.ts", "render/fields.ts"], // the 3D view: his port of Slicer's camera and its mouse (step 4 part 5e); his field interface, the 3D views' fields (2026-12-15)
  "core/volume/max-field.ts": ["render/fields.ts", "render/mat4.ts"], // a volume drawn as a maximum along the ray: his field interface and geometry, as the solid look's (2026-12-15)
  "core/volume/max-look.ts": ["render/fields.ts"], // the same: which field draws which scan (2026-12-15)
  "core/volume/max-look.test.ts": ["render/device.ts"], // the graphics card for it, as the solid look's test (2026-12-15)
  "core/volume/transfer.ts": ["render/scene-volume.ts", "render/mat4.ts"], // a scan's transfer function: his lookup of its 256 colors (lutFromTransferFunctions, as version 1) and his grid's voxel size (2026-12-16)
  "core/volume/transfer-field.ts": ["render/fields.ts", "render/mat4.ts"], // a scan drawn through its transfer function: his ImageField's own program, and his geometry (2026-12-16)
  "core/volume/transfer-look.ts": ["render/fields.ts"], // the same: which field draws which scan, as max-look.ts (2026-12-16)
  "core/volume/transfer-field.test.ts": ["render/device.ts", "render/fields.ts"], // the graphics card, and his ImageField to compare the field's program with (2026-12-16)
  "core/volume/gpu.testing.ts": ["render/device.ts"], // the graphics card for the 3D tests, a module's included (2026-12-16)
  "page/main.ts": ["render/device.ts"],
  "page/release-webkit.ts": ["render/device.ts"],
  "core/view.test.ts": ["render/device.ts"],
  "core/place.test.ts": ["render/device.ts"], // the graphics card for the slice views, as view.test.ts (2026-11-13)
  "core/overlay.test.ts": ["render/device.ts"], // the same, for the overlay (step 4 part 5, 2026-11-18)
  "core/segmentation-view.test.ts": ["render/device.ts"], // the same, for segmentations in the slice views (step 6 piece 2)
  "core/three-d.test.ts": ["render/device.ts"], // the same, for the 3D view (step 4 part 5e)
  "core/solid/solid-look.test.ts": ["render/device.ts"], // the same, for the solid look (step 6 piece 3a)
  "core/solid/thin-warning.test.ts": ["render/device.ts"], // the thin count reaching the warnings icon, with a card (2026-11-25)
  "core/solid/small-whole.test.ts": ["render/device.ts"], // small structures whole in 3D, with a card (2026-11-26)
  "core/solid/frame-groups.test.ts": ["render/device.ts"], // the same, for a series in time in 3D (step 7 piece 5)
  "core/solid/frame-switch.ts": ["render/fields.ts"], // one field for a series' frames, his field interface (step 7 piece 5; version 1's series-field.ts)
  "core/release.testing.ts": ["render/device.ts"],
  "core/core.test.ts": ["render/livescene.ts"],
  // His hanging protocols, the presentation part of a saved scene (step 5 piece 1).
  "load-save/shared/scene-form.ts": ["logic/hanging-protocol.ts"],
  "load-save/shared/scene-form.test.ts": ["logic/hanging-protocol.ts"],
  // His SUV from the DICOM header, for a PET scan's projection in 3D (2026-12-16; PET-CT-PLAN.md piece 1, minimal).
  "scenes/shared/suv.ts": ["logic/pet/suv.ts"],
};

Deno.test("names: the import graph -- only the core reaches Steve's scene, and nothing of ours reaches his readers", async () => {
  const found: string[] = [];
  let edges = 0;
  // ONE `deno info` OF A ROOT IMPORTING EVERY FILE, not one per file (the tests made faster, step 1, the workspace's
  // TESTS-FASTER-PLAN.md): each file's own entry is the same as from a run on it alone (compared on all 245 files,
  // 2026-11-21: none differed; 0.2 s against 18.9 s).
  const ts = (await files()).filter((f) => f.endsWith(".ts"));
  const root = await Deno.makeTempFile({ prefix: "albula names graph ", suffix: ".ts" });
  let info: { modules: { specifier: string; dependencies?: { code?: { specifier: string }; type?: { specifier: string } }[] }[] };
  try {
    await Deno.writeTextFile(root, ts.map((f) => { const u = new URL("file:///"); u.pathname = f; return `import ${JSON.stringify(u.href)};`; }).join("\n") + "\n");
    const r = await new Deno.Command(Deno.execPath(), { args: ["info", "--json", "--no-config", "--no-remote", root], stdout: "piped", stderr: "piped" }).output();
    assert(r.success, `deno info: ${new TextDecoder().decode(r.stderr)}`);
    info = JSON.parse(new TextDecoder().decode(r.stdout));
  } finally {
    await Deno.remove(root).catch(() => {});
  }
  for (const f of ts) {
    const rel = f.slice(ROOT.length + 1);
    // A file Deno cannot read has an error in its entry and no imports, as from a run on it alone (never read then either).
    const me = info.modules.find((m) => m.specifier.startsWith("file://") && decodeURIComponent(new URL(m.specifier).pathname) === f);
    for (const d of me?.dependencies ?? []) {
      for (const target of [d.code?.specifier, d.type?.specifier]) {
        if (!target?.startsWith("file://")) continue;
        const path = decodeURIComponent(new URL(target).pathname);
        if (!path.startsWith(`${ROOT}/steve/`)) continue;
        edges++;
        const his = path.slice(`${ROOT}/steve/`.length);
        if (!(MAY_IMPORT_STEVE[rel] ?? []).includes(his)) found.push(`${rel} imports steve/${his}`);
      }
    }
  }
  assert(edges > 0, "no import of Steve's files was seen at all");
  assertEquals(found, []);
});

/** THE CORE'S REQUESTS OF ITS OWN ADDRESSES, each file held to its address alone (critic 2026-12-13, finding 10: an entry in
 *  the list below let the whole file ask any address): a line of these files that calls fetch must ask this address. */
const FETCH_ONLY: Record<string, RegExp> = {
  "core/frame/icon-size.ts": /\bfetch\s*\(\s*new URL\(\s*"api\/appearance"/,
  "core/frame/start-module.ts": /\bfetch\s*\(\s*new URL\(\s*"api\/appearance"/,
  "core/views/three-d-background.ts": /\bfetch\s*\(\s*new URL\(\s*"api\/appearance"/,
  "core/views/layout-menu.ts": /\bfetch\s*\(\s*new URL\(\s*"api\/layout"/,
};

/** The lines of a file that call fetch or open a connection, outside comments; for a file of FETCH_ONLY, those that ask
 *  another address than its own. */
function connections(rel: string, text: string): string[] {
  const found: string[] = [];
  text.split("\n").forEach((line, i) => {
    // A comment is not a call (Steve's 3D renderer's text says "fetch (no filtering)" in one; critic 2026-11-18, part 5e,
    // finding 10: the whole file had been let off for it).
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
    if (!/\bfetch\s*\(|XMLHttpRequest|new\s+WebSocket|EventSource\s*\(/.test(line)) return;
    const only = FETCH_ONLY[rel];
    if (only && only.test(line) && !/XMLHttpRequest|new\s+WebSocket|EventSource\s*\(/.test(line) && (line.match(/\bfetch\s*\(/g) ?? []).length === 1) return;
    found.push(`${rel}:${i + 1}: ${line.trim()}`);
  });
  return found;
}

Deno.test("names: the core's requests of its own addresses are held to that address: another address asked from the same file is found (critic 2026-12-13, finding 10)", () => {
  const own = `const r = await fetch(new URL("api/appearance", location.href), { cache: "no-store" });`;
  assertEquals(connections("core/views/three-d-background.ts", own), []);
  assertEquals(connections("core/views/three-d-background.ts", `${own}\nawait fetch(new URL("api/jobs", location.href));\nawait fetch("https://example.org/");`).length, 2);
  assertEquals(connections("core/views/three-d-background.ts", `await fetch(new URL("api/appearance", location.href)).then(() => fetch("https://example.org/"));`).length, 1);
  assertEquals(connections("core/views/layout-menu.ts", own).length, 1);
  assertEquals(connections("core/views/layout-menu.ts", `const r = await fetch(new URL("api/layout", location.href));`), []);
});

Deno.test("names: no file of ours calls fetch or opens a connection, except the reader of working copies and its helper threads, the page's requests of the database module and of Load / Save, the test-case download and the frame's log and links", async () => {
  const found: string[] = [];
  for (const f of await files()) {
    const rel = f.slice(ROOT.length + 1);
    // The copies' reader; the page's requests (the database module's and Load / Save's); the public test-case download (asked for by the person).
    // And the frame's two requests to its own server (step 3a): a link opened in the default browser (the log's lines, there
    // until 2026-11-26, are core/log.ts's now: the page's one writer of the log; the warnings icon reads the log and sets
    // its days through the core's address, core/frame/warnings-icon.ts);
    // and the core's list of the modules that run (core/modules.ts, 2026-11-17) and of the jobs (core/frame/jobs-icon.ts);
    // and the restart's test, which asks the server it started on this Mac (127.0.0.1) to restart (core/server/restart.test.ts);
    // (Not here since 2026-12-13, held to their own address instead, FETCH_ONLY above: the core's layout, the pictures'
    // size, the module Albula starts in and the 3D views' background, each kept in the settings file through the core's
    // address: core/views/layout-menu.ts, core/frame/icon-size.ts, core/frame/start-module.ts, core/views/three-d-background.ts.)
    // and the Segmentations module's page requests of its own address, its color scheme (2026-11-21);
    // and the AI segmentations module's connection to haversack on this Mac (2026-11-22, SCORES-PLAN.md piece 2), and its
    // run, which sends a scan to it and fetches the result (piece 3a).
    // and the reader of segmentations' working copies (database/page/label-copy-read.ts, 2026-11-24, LABELS-COPY-PLAN.md
    // step 2), a reader of working copies as zarr-copy.ts is.
    if (rel === "ai-segmentations/server/addresses.ts" || rel === "ai-segmentations/server/run.ts" || rel === "ai-segmentations/page/requests.ts" || rel === "ai-segmentations/server/addresses.test.ts" || rel === "core/zarr-copy.ts" || rel === "database/page/label-copy-read.ts" || rel === "core/unpack-worker.ts" || rel === "database/page/requests.ts" || rel === "load-save/page/requests.ts" || rel === "database/server/test-cases.ts" || rel === "names.test.ts" || rel === "core/frame/frame.ts" || rel === "core/modules.ts" || rel === "core/frame/jobs-icon.ts" || rel === "core/server/restart.test.ts" || rel === "segmentations/page/requests.ts" || rel === "core/log.ts" || rel === "core/frame/warnings-icon.ts") continue;
    found.push(...connections(rel, await Deno.readTextFile(f)));
  }
  assertEquals(found, []);
});

Deno.test("names: Slicer's catalog file is named only by the move from version 1 (Ron, 2026-11-12: \"drop Slicer's catalog file entirely\")", async () => {
  const word = ["ctk", "DICOM"].join("");
  const found: string[] = [];
  for (const f of await files()) {
    const rel = f.slice(ROOT.length + 1);
    // And Files…' drop, which names a dropped Slicer database folder as a database (step 3a; it reads nothing of it).
    if (rel === "database/server/move.ts" || rel === "names.test.ts" || rel === "load-save/page/files.ts") continue;
    (await Deno.readTextFile(f)).split("\n").forEach((line, i) => {
      if (line.includes(word)) found.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assertEquals(found, []);
});
