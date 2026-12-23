import { assert, assertEquals, assertThrows } from "../testing.testing.ts";
import { runPermission, writePlace } from "./write-place.ts";

Deno.test("a database whose folder path holds a comma: the program starts above its place and names it relatively (Ron 2026-12-12, the comma: B)", async () => {
  // The real thing: a child Deno started this way writes inside its place under a comma-named folder, and not outside.
  const top = await Deno.makeTempDir({ prefix: "db,comma-" });
  const place = `${top}/inner, too/stage`;
  await Deno.mkdir(place, { recursive: true });
  const w = writePlace(place);
  assert(w.cwd && w.flag === "--allow-write=stage");
  // The temporary folder is under a link on macOS (/var is /private/var): the program is handed the path without links.
  const code = `Deno.writeTextFileSync(${JSON.stringify(w.toReal(place) + "/x.txt")}, "in"); try { Deno.writeTextFileSync(${JSON.stringify(w.toReal(top + "/inner, too") + "/y.txt")}, "out"); console.log("LEAK"); } catch { console.log("refused"); }`;
  // (`deno eval` runs with every permission, so the child is a script run with `deno run`, as Albula's programs are.)
  const script = await Deno.makeTempFile({ suffix: ".ts" });
  await Deno.writeTextFile(script, code);
  const out = await new Deno.Command(Deno.execPath(), { args: ["run", "--no-config", w.flag, script], cwd: w.cwd, stdout: "piped", stderr: "piped" }).output();
  await Deno.remove(script);
  const said = new TextDecoder().decode(out.stdout).trim() || new TextDecoder().decode(out.stderr).trim();
  assertEquals(said, "refused");
  assertEquals(await Deno.readTextFile(`${place}/x.txt`), "in");
  assert(!(await Deno.stat(`${top}/inner, too/y.txt`).then(() => true, () => false)));
  await Deno.remove(top, { recursive: true });
});

Deno.test("every program starts in the folder above its place, comma or not, the place named relatively, the paths turned without links; a place whose own name holds a comma: started in it, named \".\" (Ron 2026-12-12, 18:41; 2026-12-13, \"b\")", async () => {
  // The temporary folder lies under a link on macOS (/var is /private/var): the starting folder is the real one.
  const top = await Deno.makeTempDir({ prefix: "albula above " });
  try {
    const place = `${top}/db/SlicerAlbula-Labels`;
    await Deno.mkdir(place, { recursive: true });
    const real = Deno.realPathSync(`${top}/db`);
    const w = writePlace(place);
    assertEquals([w.cwd, w.flag], [real, "--allow-write=SlicerAlbula-Labels"]);
    assertEquals([w.toReal(`${top}/db`), w.toReal(`${top}/db/SlicerAlbula-Labels/x.zarr`), w.toReal("/elsewhere/y")], [real, `${real}/SlicerAlbula-Labels/x.zarr`, "/elsewhere/y"]);
    // A trailing slash changes nothing.
    assertEquals(writePlace(`${place}/`).flag, "--allow-write=SlicerAlbula-Labels");
    // The place's own name holds a comma: the program starts in the place, named "."; tried with a child Deno, it writes
    // there and not in the folder named by the part before the comma.
    await Deno.mkdir(`${top}/db/a,b`);
    await Deno.mkdir(`${top}/db/a`);
    const own = writePlace(`${top}/db/a,b`);
    assertEquals([own.cwd, own.flag], [`${real}/a,b`, "--allow-write=."]);
    const script = `${top}/probe.ts`;
    await Deno.writeTextFile(script, `const out: boolean[] = []; for (const p of ${JSON.stringify([own.toReal(`${top}/db/a,b/x`), `${real}/a/y`])}) { try { Deno.writeTextFileSync(p, "x"); out.push(true); } catch { out.push(false); } } console.log(JSON.stringify(out));`);
    const out = await new Deno.Command(Deno.execPath(), { args: ["run", "--no-config", own.flag, script], cwd: own.cwd, stdout: "piped", stderr: "piped" }).output();
    assertEquals(new TextDecoder().decode(out.stdout).trim() || new TextDecoder().decode(out.stderr).trim(), "[true,false]");
    // A place under a folder that does not exist: the program cannot be started there, and says so.
    assertThrows(() => writePlace(`${top}/not made/x`));
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});

Deno.test("a program kept under a folder whose path holds a comma (Albula's own folder moved there): named by its file name, found first on the PATH, started; another program still refused (critic 2026-12-13, finding 1)", async () => {
  // Without a comma nothing changes.
  assertEquals(runPermission("/a/b/dcm2niix"), { flag: "--allow-run=/a/b/dcm2niix" });
  assertThrows(() => runPermission("/a/b/dcm,2niix"));
  const top = await Deno.makeTempDir({ prefix: "albula, moved " });
  try {
    // A small script stands for dcm2niix (a copy of a system program is stopped by macOS's signature check).
    const program = `${top}/vendor, too/dcm2niix`;
    await Deno.mkdir(`${top}/vendor, too`);
    await Deno.writeTextFile(program, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const rp = runPermission(program);
    assertEquals(rp.flag, "--allow-run=dcm2niix");
    const script = `${top}/probe.ts`;
    await Deno.writeTextFile(script, `const out: string[] = [];
      for (const p of [${JSON.stringify(program)}, "/bin/echo"]) { try { out.push(String((await new Deno.Command(p, { args: ["x"], stdout: "null" }).output()).success)); } catch (e) { out.push((e as Error).name); } }
      console.log(out.join(" "));`);
    const out = await new Deno.Command(Deno.execPath(), { args: ["run", "--no-config", rp.flag, script], env: rp.env, stdout: "piped", stderr: "piped" }).output();
    assertEquals(new TextDecoder().decode(out.stdout).trim() || new TextDecoder().decode(out.stderr).trim(), "true NotCapable");
  } finally {
    await Deno.remove(top, { recursive: true });
  }
});
