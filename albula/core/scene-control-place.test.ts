// THE SCENE CONTROL THROUGH THE CORE (core/scene-control-place.ts; step 5 piece 4b): filled by one module, made for any
// asker with its options; a second filler refused; nothing made while the place is empty.

import { assertEquals, assertThrows } from "./testing.testing.ts";
import { SceneControlPlace } from "./scene-control-place.ts";

Deno.test("scene control place: empty makes nothing; filled, makes one per ask with the asker's options; a second filler refused", () => {
  const p = new SceneControlPlace();
  assertEquals(p.make(), undefined);
  assertEquals(p.owner(), undefined);
  const asked: unknown[] = [];
  p.fill("Load / Save", (o) => { asked.push(o); return { made: asked.length } as unknown as HTMLElement; });
  assertEquals(p.owner(), "Load / Save");
  assertEquals(p.make({ up: true }) as unknown, { made: 1 });
  assertEquals(p.make() as unknown, { made: 2 });
  assertEquals(asked, [{ up: true }, {}]);
  assertEquals(assertThrows(() => p.fill("another module", () => ({}) as HTMLElement)).message, "Two modules offer the scene control: Load / Save and another module.");
});

Deno.test("scene control place: the saved scenes' rows, offered by the same module, put into the asker's host; another module refused (step 5 piece 6a)", () => {
  const p = new SceneControlPlace();
  assertEquals(p.rows({} as HTMLElement), undefined);
  p.fill("Load / Save", () => ({}) as HTMLElement);
  const hosts: unknown[] = [];
  p.fillRows("Load / Save", (h) => { hosts.push(h); return { refresh() {}, close() {} }; });
  const h = { id: "host" } as unknown as HTMLElement;
  assertEquals(typeof p.rows(h)?.refresh, "function");
  assertEquals(hosts, [h]);
  assertEquals(assertThrows(() => p.fillRows("Load / Save", () => ({ refresh() {}, close() {} }))).message, "Load / Save offers the saved scenes' rows twice.");
  const q = new SceneControlPlace();
  q.fill("Load / Save", () => ({}) as HTMLElement);
  assertEquals(assertThrows(() => q.fillRows("another module", () => ({ refresh() {}, close() {} }))).message, "Two modules offer the scenes: Load / Save and another module.");
});
