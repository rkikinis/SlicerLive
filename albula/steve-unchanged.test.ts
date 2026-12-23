// Steve's files in albula/steve/ are exactly his, from the commit named in albula/steve/README.md, and they are exactly
// what his scene class, his slice renderer and his 3D view's files need: no file missing, none extra. The vendored zstd decoder is the one
// whose checksum its README gives.

import { assert, assertEquals } from "jsr:@std/assert";

const COMMIT = "3f1b1813b5bbe32fddb11a6fc8cc03a3d7573902";
const HERE = decodeURIComponent(new URL(".", import.meta.url).pathname).replace(/\/$/, "");
const STEVE = `${HERE}/steve`;
const REPO = HERE.slice(0, HERE.lastIndexOf("/"));

async function run(cmd: string, args: string[]): Promise<Uint8Array> {
  const r = await new Deno.Command(cmd, { args, stdout: "piped", stderr: "piped" }).output();
  assert(r.success, `${cmd} ${args.join(" ")}: ${new TextDecoder().decode(r.stderr)}`);
  return r.stdout;
}

async function files(dir: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(`${dir}/${rel}`)) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory) out.push(...await files(dir, p));
    else out.push(p);
  }
  return out.sort();
}

Deno.test("steve: every copied file is byte for byte his, at the commit named", async () => {
  const copied = (await files(STEVE)).filter((f) => f !== "README.md");
  assert(copied.length > 0);
  for (const f of copied) {
    const his = await run("git", ["-C", REPO, "show", `${COMMIT}:${f}`]);
    const ours = await Deno.readFile(`${STEVE}/${f}`);
    assertEquals(ours, his, `${f} differs from ${COMMIT.slice(0, 7)}`);
  }
  assert((await Deno.readTextFile(`${STEVE}/README.md`)).includes(COMMIT), "the README does not name the commit");
});

Deno.test("steve: the copied files are exactly what his scene and slice renderer import, nothing missing, nothing extra", async () => {
  const want = new Set<string>();
  // His 3D renderer, his slice plane in 3D and his port of Slicer's 3D camera and its mouse (step 4 part 5, the 3D view).
  // (His 3D renderer is used through Albula's marked copy, core/scene-renderer.ts, checked against his file at the commit by
  // core/slice-renderer-copy.test.ts; its original is not kept here, as the build type-checks every file here.)
  // His hanging protocols, the presentation part of a scene (step 5). His SUV, for a PET scan (2026-12-16).
  for (const entry of ["render/livescene.ts", "render/slice-renderer.ts", "render/slice-plane-field.ts", "render/vtk-camera.ts", "render/vtk-interactor.ts", "logic/hanging-protocol.ts", "logic/pet/suv.ts"]) {
    const info = JSON.parse(new TextDecoder().decode(await run(Deno.execPath(), ["info", "--json", "--no-config", "--no-remote", `${STEVE}/${entry}`])));
    for (const m of info.modules as { specifier: string; error?: string }[]) {
      assert(!m.error, `${m.specifier}: ${m.error}`);
      assert(m.specifier.startsWith("file://"), `${entry} imports something from outside: ${m.specifier}`);
      want.add(decodeURIComponent(new URL(m.specifier).pathname).slice(STEVE.length + 1));
    }
  }
  assertEquals((await files(STEVE)).filter((f) => f !== "README.md"), [...want].sort());
});

Deno.test("vendor: the zstd decoder is the one its README names", async () => {
  const readme = await Deno.readTextFile(`${HERE}/vendor/zstddec/README.md`);
  const want = /`zstddec\.mjs` \| `([0-9a-f]{64})`/.exec(readme)?.[1];
  assert(want, "the README gives no checksum");
  const got = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await Deno.readFile(`${HERE}/vendor/zstddec/zstddec.mjs`)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  assertEquals(got, want);
});

Deno.test("vendor: dcmjs is the build its README names (version 1's pinned checksum)", async () => {
  const readme = await Deno.readTextFile(`${HERE}/vendor/dcmjs/README.md`);
  for (const f of ["dcmjs.es.js", "dcmjs.d.ts"]) {
    const want = new RegExp(`\`${f.replace(".", "\\.")}\` \\| \`([0-9a-f]{64})\``).exec(readme)?.[1];
    assert(want, `the README gives no checksum for ${f}`);
    const got = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await Deno.readFile(`${HERE}/vendor/dcmjs/${f}`)))]
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    assertEquals(got, want, f);
  }
  // And the README's checksum is version 1's pin (logic/dcmjs-version.ts:22 at the branch v1), not one written to match.
  assert(readme.includes("1ce83476e02069b2832018a3dca5696cac5a140326df149917bbd64f756dfea7"));
});
