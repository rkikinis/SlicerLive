// THE SEGMENTATIONS MODULE'S SERVER HALF POSTS ITS ONE SERVICE (AI-AT-IMPORT-PLAN.md service 6) and answers in the color
// scheme the page would use with the same setting: the one kept; a picture's or an unknown one, the newest; none, the newest.
// That the answer is the page's own naming, coloring and coding: segmentations/page/network-structures.test.ts.

import { assertEquals } from "../../core/testing.testing.ts";
import { Services } from "../../core/services.ts";
import type { AppServices, Catalog } from "../../catalog.ts";
import type { SegmentationsServerOffers } from "./declaration.ts";
import { offerSegmentations } from "./offers.ts";
import { atPaletteVersion, LATEST_PALETTE, PALETTES } from "../shared/anatomy/palettes.ts";
import { networkResultForSave } from "../shared/network-structures.ts";

Deno.test("segmentations, server: a network's structures named, colored and coded in the color scheme kept in Settings", async () => {
  let kept: number | undefined;
  const s: AppServices = new Services<Catalog>();
  offerSegmentations(s.posterFor<SegmentationsServerOffers>("the Segmentations module"), () => Promise.resolve(kept));
  assertEquals(s.list().map((p) => [p.name, p.owner]), [["name, color and code a network's structures", "the Segmentations module"]]);
  const run = s.ask("name, color and code a network's structures", 1);
  const structures = [{ value: 1, name: "liver", color: [0.1, 0.2, 0.3] as [number, number, number] }, { value: 2, name: "vertebrae_L1" }, { value: 3, name: "brain" }];
  const picture = PALETTES.find((p) => p.forPictures)!.version;
  const first = PALETTES[0].version;
  for (const [setting, used] of [[undefined, LATEST_PALETTE], [first, first], [picture, LATEST_PALETTE], [999, LATEST_PALETTE]] as [number | undefined, number][]) {
    kept = setting;
    const r = await run("ts.v2:total", structures);
    assertEquals(r.colorScheme, used, `setting ${setting}`);
    const { colorScheme: _c, ...rest } = r;
    assertEquals(rest, atPaletteVersion(used, () => networkResultForSave("ts.v2:total", structures)), `setting ${setting}`);
  }
  // What the page refuses, refused in words (the critic of step 3, finding 6).
  for (const [bad, words] of [
    [[{ value: 1, name: "a" }, { value: 1, name: "b" }], "A structure is numbered twice, or outside 1 to 255."],
    [[{ value: 256, name: "a" }], "A structure is numbered twice, or outside 1 to 255."],
    [[{ value: 1, name: "a", color: [2, 0, 0] }], "A structure's color is not three numbers from 0 to 1."],
    [Array.from({ length: 256 }, (_, k) => ({ value: (k % 255) + 1, name: `s${k}` })), "It has 256 structures; a segmentation holds at most 255."],
  ] as [{ value: number; name: string; color?: [number, number, number] }[], string][]) {
    let said = "";
    try { await run("ts.v2:total", bad); } catch (e) { said = (e as Error).message; }
    assertEquals(said, words);
  }
  // The schemes differ where it counts: the first and the newest give the liver another color.
  kept = first;
  const a = (await run("ts.v2:total", structures)).structures[0].color;
  kept = undefined;
  const b = (await run("ts.v2:total", structures)).structures[0].color;
  assertEquals(a.join() === b.join(), false, `${a} and ${b}`);
});
