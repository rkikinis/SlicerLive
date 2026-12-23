// THE FRAME'S PLACES AS FUNCTIONS (CORE-DESIGN-PLAN.md, seventh draft, piece B1; the slim-core review, finding 11):
// "a window or question is open", which Load / Save's ⌘S and ⌘W wait for, asked of the frame instead of by its class
// names. Tested on a stand-in document holding elements of the given classes (the tests run without a page).

import { assertEquals } from "../testing.testing.ts";
import { questionOpenIn } from "./frame.ts";

/** A document holding one element of each class named: querySelector answers for a list of ".class" selectors. */
const docWith = (...classes: string[]) => ({
  querySelector: (sel: string) => sel.split(",").map((x) => x.trim()).some((x) => x.startsWith(".") && classes.includes(x.slice(1))) ? {} : null,
});

Deno.test("frame: a window or question is open for each of the three kinds that stop ⌘S and ⌘W, and not for a notice that only offers (piece B1)", () => {
  assertEquals(questionOpenIn(docWith("sl-fw-box")), true); // a floating window (floating-window.ts)
  assertEquals(questionOpenIn(docWith("sl-modal")), true); // a question in the middle (confirm, prompt)
  assertEquals(questionOpenIn(docWith("sl-notice", "sl-notice-question")), true); // a question on a card
  assertEquals(questionOpenIn(docWith("sl-notice")), false); // a notice that only offers (a result's Save to DICOM)
  assertEquals(questionOpenIn(docWith()), false);
});

Deno.test("frame: a timing is logged when wanted, by the name after \"albula: \"; the core's own are wanted from the start (piece B2)", async () => {
  const { CORE_TIMINGS, timingWanted } = await import("./frame.ts");
  const wanted = new Set(CORE_TIMINGS);
  assertEquals(timingWanted("albula: read the copy", wanted), "read the copy");
  assertEquals(timingWanted("albula: the solid look built", wanted), "the solid look built");
  assertEquals(timingWanted("albula: a step in a view", wanted), undefined);
  assertEquals(timingWanted("read the copy", wanted), undefined);
  assertEquals(CORE_TIMINGS.length, 6);
});

Deno.test("frame: the title of a notice, a question or a prompt is plain text (the frame puts it in as text), so no caller escapes it: a file named “Liver & spleen” is not shown as “Liver &amp; spleen” (critic 2026-12-13, finding 15)", async () => {
  const root = decodeURIComponent(new URL("../../", import.meta.url).pathname).replace(/\/$/, "");
  const found: string[] = [];
  const walk = async (dir: string) => {
    for await (const e of Deno.readDir(dir)) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory) { if (!(dir === root && (e.name === "steve" || e.name === "vendor"))) await walk(p); continue; }
      if (!e.name.endsWith(".ts") || e.name.endsWith(".test.ts")) continue;
      const text = await Deno.readTextFile(p);
      // Each call of notify, confirm or prompt with an object: its title's value, up to the next property.
      for (const m of text.matchAll(/\.(notify|confirm|prompt)\(\{/g)) {
        const t = /\btitle:\s*/.exec(text.slice(m.index, m.index + 600));
        if (!t) continue;
        const from = m.index + t.index + t[0].length;
        const rest = text.slice(from, from + 400);
        const end = rest.search(/,\s*(?:\/\/[^\n]*\n\s*)?[A-Za-z]+\??\s*:/);
        const value = end < 0 ? rest.split("\n")[0] : rest.slice(0, end);
        if (/\besc\(/.test(value)) found.push(`${p.slice(root.length + 1)}:${text.slice(0, from).split("\n").length}`);
      }
    }
  };
  await walk(root);
  assertEquals(found, []);
});
