// The members on screen when a scene was saved (scene-members.ts; version 1's memberAt): by the frame, not by the proxy.
import { assertEquals } from "../../core/testing.testing.ts";
import { memberAt, membersOnScreen } from "./scene-members.ts";

const master = { type: "sequence", items: [0, 213, 250, 300, 350].map((t, i) => ({ index: String(t), node: `ct${i}` })) };
const coronaries = { type: "sequence", items: [0, 213, 250, 300, 350].map((t, i) => ({ index: String(t), node: `cor${i}` })) };

Deno.test("scene members: the companion's member at the frame shown, whatever its proxy (version 1's heart: proxy on 250 ms, frame 213 ms)", () => {
  const browser = { type: "sequenceBrowser", selectedItemNumber: 1, sequences: [{ sequence: "m", proxy: "ct1" }, { sequence: "c", proxy: "cor2" }] };
  assertEquals([...membersOnScreen([browser], { m: master, c: coronaries })], ["cor1"]);
});

Deno.test("scene members: a companion without the frame's index takes the latest earlier one, else its first; none when it shares no index", () => {
  const sparse = { items: [{ index: "0", node: "a" }, { index: "300", node: "b" }] };
  assertEquals([memberAt(sparse, master, 2), memberAt(sparse, master, 4), memberAt(sparse, master, 0)], ["a", "b", "a"]);
  assertEquals(memberAt({ items: [{ index: "250", node: "x" }] }, master, 0), "x");
  assertEquals(memberAt({ items: [{ index: "999", node: "y" }] }, master, 0), undefined);
});

Deno.test("scene members: the heart as version 1 saved it, frame 0 (213 ms) of 213 to 400 ms, the coronaries' proxy on the hidden 250 ms member", () => {
  const ct = { items: [213, 250, 300, 350, 400].map((t) => ({ index: String(t), node: `ct${t}` })) };
  const cor = { items: [213, 250, 300, 350, 400].map((t) => ({ index: String(t), node: `cor${t}` })) };
  const ch = { items: [213, 250, 300, 350, 400].map((t) => ({ index: String(t), node: `ch${t}` })) };
  const browser = { type: "sequenceBrowser", selectedItemNumber: 0, sequences: [{ sequence: "m", proxy: "ct213" }, { sequence: "ch", proxy: "ch213" }, { sequence: "c", proxy: "cor250" }] };
  assertEquals([...membersOnScreen([browser], { m: ct, ch, c: cor })].sort(), ["ch213", "cor213"]);
  // No frame number saved: the first; one past the end: the last.
  assertEquals([...membersOnScreen([{ ...browser, selectedItemNumber: undefined }], { m: ct, ch, c: cor })].sort(), ["ch213", "cor213"]);
  assertEquals([...membersOnScreen([{ ...browser, selectedItemNumber: 9 }], { m: ct, ch, c: cor })].sort(), ["ch400", "cor400"]);
});
