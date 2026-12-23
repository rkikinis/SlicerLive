// A PAGE ENDED FROM OUTSIDE (page-ended.ts; Ron, 2026-12-22): which notes say so.

import { assertEquals } from "../../core/testing.testing.ts";
import { endedNote, watchPageEnd } from "./page-ended.ts";

Deno.test("a page ended from outside is known by its note without a leaving, with the scene it had open; one that left, no note, or one that cannot be read says nothing", () => {
  const scene = { database: "DB", uid: "1.2", name: "Heart" };
  assertEquals(endedNote(JSON.stringify({ left: false, scene })), { left: false, scene });
  assertEquals(endedNote(JSON.stringify({ left: false })), { left: false });
  assertEquals(endedNote(JSON.stringify({ left: false, scene: { uid: "1.2" } })), { left: false });
  for (const s of [null, "", "{", "3", "null", JSON.stringify({ left: true, scene }), JSON.stringify({ scene })]) assertEquals(endedNote(s), undefined);
});

Deno.test("a page ended from outside: its card offers the scene with its unsaved work first when there is some, else the scene; the scene stays offered through a second end until one is open or the card is closed; an ordinary leaving says nothing (the critic of 2026-12-22, findings 4 and 7)", async () => {
  const kept = new Map<string, string>();
  const g = globalThis as unknown as Record<string, unknown>, had = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } } });
  const add = g.addEventListener;
  let leave = () => {};
  g.addEventListener = (t: string, f: () => void) => { if (t === "pagehide") leave = f; };
  const scene = { database: "DB", uid: "1.2", name: "Heart" };
  type Card = { title: string; body?: string; actions?: { label: string; primary?: boolean; onClick: () => unknown }[] };
  /** One page's life: what it said, and a way to open a scene. */
  const page = async (work?: string) => {
    let card: Card | undefined, open: typeof scene | undefined, told = () => {};
    const opened: boolean[] = [];
    await watchPageEnd({ notify: (o: Card) => { card = o; return () => {}; } } as never, { scene: () => open, onScene: (f) => { told = f; }, work: () => Promise.resolve(work), open: (_s, w) => { opened.push(w); return Promise.resolve(); } });
    return { card, opened, openIt: () => { open = scene; told(); } };
  };
  try {
    const a = await page();
    assertEquals(a.card, undefined, "the first start");
    a.openIt();
    const b = await page();
    assertEquals(b.card?.actions?.map((x) => x.label), ["Open “Heart” again", "Close"]);
    const c = await page("today at 08:01");
    assertEquals(c.card?.actions?.map((x) => x.label), ["Open “Heart” with its changes", "Open it as saved", "Close"]);
    c.card!.actions![0].onClick(); c.card!.actions![1].onClick();
    assertEquals(c.opened, [true, false]);
    c.card!.actions![2].onClick();
    const d = await page();
    assertEquals(d.card?.actions?.map((x) => x.label), ["Close"], "closed: not offered again");
    leave();
    assertEquals((await page()).card, undefined, "left by itself");
  } finally { g.addEventListener = add; if (had) Object.defineProperty(globalThis, "sessionStorage", had); else delete g.sessionStorage; }
});
