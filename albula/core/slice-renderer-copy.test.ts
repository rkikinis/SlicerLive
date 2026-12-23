// ALBULA'S COPY OF STEVE'S SLICE RENDERER IS HIS FILE PLUS MARKED BLOCKS (core/slice-renderer.ts; Ron, 2026-11-18: "We can
// always replace with Steve's solution when he gets to it"). Removing every ALBULA BEGIN ... ALBULA END block and putting
// back the lines kept in it after //STEVE| must give his steve/render/slice-renderer.ts byte for byte. When his file
// changes, this fails: the copy is made again from his new file, or dropped if his has a threshold of its own.

import { assertEquals } from "./testing.testing.ts";

/** His file, rebuilt from the copy. */
export function steveFrom(copy: string): string {
  const out: string[] = [];
  let inBlock = false;
  for (const line of copy.split("\n")) {
    const t = line.trimStart();
    if (t.startsWith("// ALBULA BEGIN")) { if (inBlock) throw new Error("a block inside a block"); inBlock = true; continue; }
    if (t.startsWith("// ALBULA END")) { if (!inBlock) throw new Error("an end with no beginning"); inBlock = false; continue; }
    if (!inBlock) { out.push(line); continue; }
    const at = line.indexOf("//STEVE|");
    if (at >= 0 && line.slice(0, at).trim() === "") out.push(line.slice(at + "//STEVE|".length));
  }
  if (inBlock) throw new Error("a block with no end");
  return out.join("\n");
}

/** His file: the one in steve/ (kept there), or, for one not kept there, from git at the commit steve/README.md names. */
async function hisFile(theirs: string): Promise<string> {
  try { return await Deno.readTextFile(new URL(theirs, import.meta.url)); } catch { /* not kept in steve/ */ }
  const here = decodeURIComponent(new URL("..", import.meta.url).pathname).replace(/\/$/, "");
  const commit = /commit `([0-9a-f]{40})`/.exec(await Deno.readTextFile(`${here}/steve/README.md`))?.[1];
  if (!commit) throw new Error("steve/README.md names no commit");
  const r = await new Deno.Command("git", { args: ["-C", here.slice(0, here.lastIndexOf("/")), "show", `${commit}:${theirs.slice(theirs.indexOf("render/"))}`], stdout: "piped", stderr: "piped" }).output();
  if (!r.success) throw new Error(new TextDecoder().decode(r.stderr));
  return new TextDecoder().decode(r.stdout);
}

for (const [ours, theirs] of [["./slice-renderer.ts", "../steve/render/slice-renderer.ts"], ["./scene-renderer.ts", "../steve/render/scene-renderer.ts"]]) Deno.test(`Albula's ${ours.slice(2)} is Steve's, byte for byte, but for its marked blocks`, async () => {
  const copy = await Deno.readTextFile(new URL(ours, import.meta.url));
  const his = await hisFile(theirs);
  const rebuilt = steveFrom(copy);
  if (rebuilt !== his) {
    const a = rebuilt.split("\n"), b = his.split("\n");
    const i = a.findIndex((l, k) => l !== b[k]);
    throw new Error(`Steve's ${theirs.slice(16)} is no longer what core/${ours.slice(2)} was made from: first difference at line ${i + 1}:\n  ours: ${a[i]}\n  his:  ${b[i]}`);
  }
  assertEquals(rebuilt, his);
});

Deno.test("the check catches a changed line outside the blocks, and an unmarked line", () => {
  const his = "a\nb\nc";
  const copy = "a\n// ALBULA BEGIN: x\n//STEVE|b\nB2\n// ALBULA END\nc";
  assertEquals(steveFrom(copy), his);
  assertEquals(steveFrom("a\nB2\nc") === his, false);
  assertEquals(steveFrom("a\n// ALBULA BEGIN: x\nB2\n// ALBULA END\nc") === his, false);
});
