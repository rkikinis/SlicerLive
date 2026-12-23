// THE REMINDERS OF THE MOUSE AND KEYS (core/keys.ts; step 4 part 6), tested: lines added by owners for a place, replaced
// by the same owner, taken back; listeners told; keys in the Mac's words as version 1 wrote them.

import { assert, assertEquals } from "./testing.testing.ts";
import { Keys, keyWords } from "./keys.ts";
import { keysHtml } from "./frame/keys-box.ts";

Deno.test("keys: owners add lines for a place, the same owner replaces its own, taking back removes them; listeners are told", () => {
  const k = new Keys();
  let told = 0;
  k.onChange(() => told++);
  const back = k.add("slice views", "the slice views", [{ keys: "Wheel", does: "the next slice", tip: "t" }]);
  k.add("slice views", "a module", [{ keys: "Ctrl+Alt with a drag", does: "turn", tip: "t" }]);
  assertEquals(k.linesFor("slice views").map((l) => l.keys), ["Wheel", "Ctrl+Alt with a drag"]);
  k.add("slice views", "the slice views", [{ keys: "Right-drag", does: "zoom", tip: "t" }]);
  assertEquals(k.linesFor("slice views").map((l) => l.keys).sort(), ["Ctrl+Alt with a drag", "Right-drag"]);
  back(); // the first entry, already replaced: nothing more goes
  assertEquals(k.linesFor("slice views").length, 2);
  assertEquals(k.linesFor("3D views"), []);
  assert(told >= 3, `told ${told} times`);
});

Deno.test("keys: in the Mac's words as version 1 wrote them (Command, Option), unchanged elsewhere; drawn as version 1's list", () => {
  assertEquals(keyWords("Ctrl+Alt with a drag", true), "Command+Option with a drag");
  assertEquals(keyWords("Shift with a move", true), "Shift with a move");
  assertEquals(keyWords("Ctrl+Alt with a drag", false), "Ctrl+Alt with a drag");
  const html = keysHtml([{ keys: "Wheel", does: "the next slice", tip: "Turn the <wheel>" }], false);
  assert(html.startsWith('<dl class="sl-keys" aria-label="Mouse and keys"><dt title="Turn the &lt;wheel&gt;">Wheel</dt><dd'), html);
  assertEquals(keysHtml([]), "");
});

Deno.test("keys: the places that have lines, in the order lines first came there; a place whose lines are all taken back is left out", () => {
  const k = new Keys();
  k.add("slice views", "the slice views", [{ keys: "Wheel", does: "the next slice", tip: "t" }]);
  const back = k.add("Window / Level", "the Window / Level module", [{ keys: "Left-drag", does: "window and level", tip: "t" }]);
  k.add("3D views", "the 3D views", [{ keys: "Left-drag", does: "turn", tip: "t" }]);
  assertEquals(k.places(), ["slice views", "Window / Level", "3D views"]);
  back();
  assertEquals(k.places(), ["slice views", "3D views"]);
});
