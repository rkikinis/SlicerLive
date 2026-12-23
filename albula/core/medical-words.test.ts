// THE CORE'S MEDICAL WORDS, COUNTED, THE COUNT ONLY ALLOWED TO FALL (CORE-DESIGN-PLAN.md, seventh draft, piece A2; the
// slim-core review, qa/2026-12-12-slim-core-review.md, findings 2 and 4; its critic, finding 16). Ron, 2026-11-10: "The
// core knows nothing medical, and modules bring their own kinds of data" ("I really mean B"). Until the pieces that move
// Two Studies, the scouts, the segmentations and the series out of the core are built, the words that say medical things
// are counted here, file by file, so their number cannot grow without anyone seeing it.
//
// THE COUNTING RULE, written first (the plan's text):
// - The files: every .ts file under albula/core/ except *.test.ts, *.testing.ts, *.solo.ts and *.d.ts (the review's
//   rule for code).
// - Comments are left out: // to the end of the line and /* ... */, doc comments included, wherever they stand outside a
//   string. Strings and templates are kept (they are what the person reads); so are regular expressions (code).
// - Words are matched without regard to case, anywhere, inside names too (isScoutView and SERIES_INFO count), each
//   occurrence once, by the patterns in WORDS below. "Patient" is not counted: the views show a scan in the patient's
//   coordinates, which is the core's (CORE-IN-OUT, "showing a scan").
// - The list (LIST below) was written on 2026-12-12 from this test's own count, at SlicerLive dd6f99a. A file over its
//   count fails; a file not on the list with any word fails; a count that falls fails too, until the new count is written
//   into the list in the same commit, so the list stays tight. A fall made by renaming alone (the same code under a new
//   name) is not a fall: the night's critic reads each lowered line.
// - WHAT IS COUNTED IS WORDS, not medical knowledge (critic 2026-12-13, finding 7): a file can know medical things with
//   none of the words in its code (core/views/scout-bars.ts, Two Studies' scout bars, counts zero: its five "scout" are
//   all in comments), and a rename lowers a count without moving any knowledge. The count shows where the words are; the
//   pieces that move the knowledge out are judged by what the code does.

import { assert, assertEquals } from "./testing.testing.ts";

const CORE = decodeURIComponent(new URL(".", import.meta.url).pathname).replace(/\/$/, "");

/** The words, by the plan's patterns (piece A2). */
const WORDS: Record<string, RegExp> = {
  study: /stud(y|ies)/gi,
  scout: /scout/gi,
  localizer: /locali[sz]er/gi,
  segmentation: /segmentation/gi,
  series: /series/gi,
  dicom: /dicom/gi,
  "ai model": /ai[ _-]?model/gi,
  network: /network/gi,
  contrast: /contrast/gi,
  inject: /inject/gi,
  anatom: /anatom/gi,
  tissue: /tissue/gi,
  "frame of reference": /frame[ _-]?of[ _-]?reference/gi,
  // THE PET WORDS (PET-CT-PLAN.md, "Where it lives": the guard "gains pet, suv, nac, uptake, attenuat and radio, so none can
  // creep into the core"), added 2026-12-16 when the PET work first touched the core (the nightly critic of 2026-12-15,
  // finding 13). "nac" only as a word of its own: inside other words it is everywhere ("inactive", "ScanAction").
  pet: /pet/gi,
  suv: /suv/gi,
  nac: /(?<![a-z])nac(?![a-z])/gi,
  uptake: /uptake/gi,
  attenuat: /attenuat/gi,
  radio: /radio/gi,
};

/** Each core file's count of each word, by the rule above, at SlicerLive dd6f99a (2026-12-12): 96 files, 31 with a word.
 *  Only lower numbers may be written here, never higher; a file leaves the list when its last word goes.
 *  Lowered since, each with why (the night's critic reads each): core/frame/frame.ts, segmentation 3 to 0, off the list
 *  (piece B2: the three timings' names that held the word went to Load / Save and the database module, their owners);
 *  core/zarr-copy.ts, scout 3 to 2 (piece C2: its import of the views' scout code, "./views/scout-bars.ts", is gone; the
 *  same code now reads facing from core/plane.ts, so the reader of copies no longer depends on the views). That is a
 *  dependency removed, not a medical word gone: the word went with the import's path, and the reader still fits a
 *  scout's window to the reference scout (critic 2026-12-13, finding 7). The 2 stays because the count is 2.
 *  The PET words, counted 2026-12-16 at their first entry (WORDS above): color-tables.ts, pet 18 (Slicer's PET color tables'
 *  names and ids, copied as Slicer has them); slice-renderer.ts, pet 5, suv 2, uptake 2 (Steve's comments inside his
 *  shaders' text, which is a string). None in the projection's files (core/volume/), whose PET knowledge is the Scenes
 *  module's (scenes/shared/suv.ts) and moves to the PET module. */
const LIST: Record<string, Partial<Record<keyof typeof WORDS, number>>> = {
  "color-tables.ts": { dicom: 2, pet: 18 },
  "core.ts": { segmentation: 4 },
  "frame/gpu-lost.ts": { segmentation: 3, series: 1 },
  "frame/jobs-icon.ts": { network: 1 },
  "frame/keep-awake.ts": { study: 1 },
  "frame/pictures.ts": { study: 9, segmentation: 2, dicom: 1 }, // 9 since 2026-12-16 (the srcs line's two spellings made one)
  "frame/settings-window.ts": { anatom: 1 },
  "kinds.ts": { segmentation: 15, series: 14 },
  "links.ts": { segmentation: 7 },
  "local-time.ts": { dicom: 1 },
  "scene-renderer.ts": { anatom: 2 },
  "series-info.ts": { segmentation: 11, series: 46 },
  "slice-renderer.ts": { segmentation: 14, dicom: 1, pet: 5, suv: 2, uptake: 2 },
  "slice-view.ts": { segmentation: 47 },
  "solid/colorize-field.ts": { segmentation: 1, anatom: 1, tissue: 1 },
  "solid/finish.ts": { tissue: 2 },
  "solid/solid-label-versions.ts": { segmentation: 2, "ai model": 4, network: 7 },
  "solid/solid-look.ts": { segmentation: 31, series: 17 },
  "solid/solid-pick.ts": { segmentation: 1 },
  "views/layouts.ts": { study: 1, scout: 2 },
  "views/link-switches.ts": { segmentation: 14, "ai model": 2 },
  "views/look.ts": { segmentation: 1, series: 17 },
  "views/row-heads.ts": { study: 9 },
  "views/rows.ts": { study: 2, scout: 6, series: 2 },
  "views/slice-bar.ts": { scout: 1, anatom: 1 },
  "views/three-d-settings.ts": { anatom: 1 },
  "views/views.ts": { study: 22, scout: 60, segmentation: 54, series: 69, inject: 3, anatom: 2 },
  "warnings.ts": { segmentation: 2 },
  "zarr-copy.ts": { scout: 2, localizer: 4, dicom: 3 },
};

/** The code without its comments: line comments and block comments outside strings, templates and regular expressions. A "/" starts a
 *  regular expression where a value is expected (after an operator, a bracket or a keyword such as return), else it
 *  divides. */
const KEYWORDS = new Set(["return", "typeof", "case", "in", "of", "new", "delete", "void", "throw", "else", "yield", "await", "instanceof", "do"]);

function withoutComments(src: string): string {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  const code = (inTemplate: boolean) => {
    let depth = 0, prev = "", word = "", inWord = false;
    while (i < n) {
      const c = src[i], d = src[i + 1];
      if (c === "/" && d === "/") { while (i < n && src[i] !== "\n") i++; continue; }
      if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; out.push(" "); continue; }
      if (c === '"' || c === "'") {
        out.push(c); i++;
        while (i < n && src[i] !== c && src[i] !== "\n") { if (src[i] === "\\") { out.push(src[i]); i++; } out.push(src[i]); i++; }
        if (i < n) { out.push(src[i]); i++; }
        prev = "a"; word = ""; inWord = false; continue;
      }
      if (c === "`") { out.push(c); i++; template(); prev = "a"; word = ""; inWord = false; continue; }
      if (c === "/") {
        const regexHere = prev === "" || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || KEYWORDS.has(word);
        if (regexHere) {
          out.push(c); i++;
          let cls = false;
          while (i < n && src[i] !== "\n") {
            const x = src[i];
            if (x === "\\") { out.push(x, src[i + 1] ?? ""); i += 2; continue; }
            if (x === "[") cls = true; else if (x === "]") cls = false;
            else if (x === "/" && !cls) break;
            out.push(x); i++;
          }
          if (i < n && src[i] === "/") { out.push("/"); i++; }
          while (i < n && /[a-z]/i.test(src[i])) { out.push(src[i]); i++; }
          prev = "a"; word = ""; inWord = false; continue;
        }
      }
      if (c === "{") depth++;
      if (c === "}") { if (inTemplate && depth === 0) return; depth--; }
      out.push(c); i++;
      if (/\s/.test(c)) { inWord = false; continue; }
      if (/[A-Za-z0-9_$]/.test(c)) { word = inWord ? word + c : c; inWord = true; prev = "a"; } else { word = ""; inWord = false; prev = c; }
      // A word ends at the next non-word character; prev "a" stands for an identifier or a number unless it is a keyword.
    }
  };
  const template = () => {
    while (i < n) {
      const c = src[i];
      if (c === "\\") { out.push(c, src[i + 1] ?? ""); i += 2; continue; }
      if (c === "`") { out.push(c); i++; return; }
      if (c === "$" && src[i + 1] === "{") { out.push("${"); i += 2; code(true); out.push("}"); i++; continue; }
      out.push(c); i++;
    }
  };
  code(false);
  return out.join("");
}

/** One file's count of each word (only the words found). */
function countWords(src: string): Record<string, number> {
  const text = withoutComments(src);
  const out: Record<string, number> = {};
  for (const [w, re] of Object.entries(WORDS)) {
    const k = [...text.matchAll(new RegExp(re.source, "gi"))].length;
    if (k) out[w] = k;
  }
  return out;
}

/** What the counts say against the list, in words; none: []. */
function problems(counts: Record<string, Record<string, number>>, list: Record<string, Partial<Record<string, number>>>): string[] {
  const out: string[] = [];
  for (const f of [...new Set([...Object.keys(counts), ...Object.keys(list)])].sort()) {
    const now = counts[f] ?? {}, kept = list[f];
    if (!kept) { out.push(`core/${f} says ${Object.entries(now).map(([w, k]) => `"${w}" ${k} time(s)`).join(", ")}, and is not on the list: the core knows nothing medical (Ron, 2026-11-10); give it to the module whose it is.`); continue; }
    for (const w of Object.keys(WORDS)) {
      const a = now[w] ?? 0, b = kept[w] ?? 0;
      if (a > b) out.push(`core/${f} says "${w}" ${a} time(s), more than the list's ${b}: the core's medical words may only fall; give the new code to the module whose it is.`);
      else if (a < b) out.push(`core/${f} says "${w}" ${a} time(s), fewer than the list's ${b}: write ${a} into the list (core/medical-words.test.ts) in this commit, so it stays tight.`);
    }
  }
  return out;
}

async function coreCounts(): Promise<Record<string, Record<string, number>>> {
  const out: Record<string, Record<string, number>> = {};
  let files = 0;
  async function walk(dir: string) {
    for await (const e of Deno.readDir(dir)) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory) await walk(p);
      else if (e.isFile && e.name.endsWith(".ts") && !/\.(test|testing|solo)\.ts$|\.d\.ts$/.test(e.name)) {
        files++;
        const c = countWords(await Deno.readTextFile(p));
        if (Object.keys(c).length) out[p.slice(CORE.length + 1)] = c;
      }
    }
  }
  await walk(CORE);
  assert(files > 0, "no core file found");
  return out;
}

Deno.test("medical words: the core says no medical word more than the list, and the list is as tight as today's count (piece A2)", async () => {
  assertEquals(problems(await coreCounts(), LIST), []);
});

Deno.test("medical words: a made-up file with one word more fails; a word only in a comment is not counted; a file off the list fails; a fall must be written (piece A2)", () => {
  const list = { "made-up.ts": { scout: 1 } };
  // As listed: nothing to say.
  assertEquals(problems({ "made-up.ts": countWords(`const isScoutView = true;\n`) }, list), []);
  // One word more, inside a string (what the person reads): refused, in words.
  const more = problems({ "made-up.ts": countWords(`const isScoutView = true;\nconst t = "the scout's window";\n`) }, list);
  assertEquals(more.length, 1, more.join("\n"));
  assert(more[0].startsWith(`core/made-up.ts says "scout" 2 time(s), more than the list's 1`), more[0]);
  // A word only in comments, of every kind, is not counted; a "/" that divides or starts a regular expression does not
  // hide the code after it, and a comment's marks inside a string or a template are text.
  const commented = countWords([
    "// the scout's window",
    "/* a segmentation */ const a = 1 / 2; /** the series",
    " * of a study */",
    "const r = /\\/\\//g; const u = \"http://x\"; const t = `${a} // not a comment ${'/*'}`;",
  ].join("\n"));
  assertEquals(commented, {});
  assertEquals(countWords("const a = 4 / 2; const s = 'segmentation'; // series\nconst b = /scout/.test(s) ? `${s}` : 'DICOM';\n"), { scout: 1, segmentation: 1, dicom: 1 }); // (in WORDS' order: this assertEquals compares JSON)
  // A file not on the list, with a word: refused.
  const off = problems({ "other.ts": { study: 1 } }, {});
  assertEquals(off.length, 1);
  assert(off[0].includes("is not on the list"), off[0]);
  // A count that fell: said, so the list is lowered in the same commit.
  const fell = problems({}, list);
  assertEquals(fell.length, 1);
  assert(fell[0].includes("fewer than the list's 1: write 0 into the list"), fell[0]);
});
