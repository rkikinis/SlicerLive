// LINK ROWS' MATCH (link-rows.ts; Two Studies, 2026-12-11).
import { counterpartsOf } from "./link-rows.ts";
import { assertEquals } from "../../core/testing.testing.ts";

Deno.test("Link rows: the structures of the same names in every other segmentation of the same network, by their own numbers there; not another network's, not the phases of this one in time, none without a network (2026-12-11)", () => {
  const ts = (segmentation: string, structures: { value: number; name: string }[]) => ({ segmentation, network: "ts.v2:total", structures });
  const all = [
    ts("top", [{ value: 10, name: "lung upper lobe left" }, { value: 11, name: "lung lower lobe left" }, { value: 20, name: "colon" }]),
    ts("bottom", [{ value: 3, name: "lung upper lobe left" }, { value: 4, name: "colon" }]),
    ts("top, phase 2", [{ value: 10, name: "lung upper lobe left" }]),
    { segmentation: "vessels", network: "ts.v2:lung_vessels", structures: [{ value: 1, name: "lung upper lobe left" }] },
    { segmentation: "made by hand", structures: [{ value: 10, name: "lung upper lobe left" }] },
  ];
  assertEquals(counterpartsOf(all, "top", [10, 11], ["top, phase 2"]), [{ segmentation: "bottom", values: [3] }]);
  assertEquals(counterpartsOf(all, "top", [20]), [{ segmentation: "bottom", values: [4] }]);
  assertEquals(counterpartsOf(all, "bottom", [3]), [{ segmentation: "top", values: [10] }, { segmentation: "top, phase 2", values: [10] }]);
  assertEquals(counterpartsOf(all, "made by hand", [10]), []);
  assertEquals(counterpartsOf(all, "top", [99]), []);
});
