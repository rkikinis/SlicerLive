// SEGMENTATIONS BY STRUCTURE (by-structure.ts; Ron, 2026-12-12).

import { assertEquals } from "../../core/testing.testing.ts";
import { byStructure, inTumorFollowUp, placesBySegmentation, shownIn } from "./by-structure.ts";
import { lookupStructure } from "../shared/anatomy/segment-naming.ts";

Deno.test("one list: the same structure from two segmentations is one row that knows both places", () => {
  const list = byStructure([
    { segmentation: "chest", structures: [{ labelValue: 5, name: "Liver", structure: "liver", visible: false }, { labelValue: 9, name: "Heart", structure: "heart", visible: true }] },
    { segmentation: "abdomen", structures: [{ labelValue: 3, name: "Liver", structure: "liver", visible: true }] },
  ]);
  assertEquals(list.segments.map((s) => [s.labelValue, s.name, s.visible]), [[1, "Liver", true], [2, "Heart", true]]);
  assertEquals(list.places.get(1), [{ segmentation: "chest", value: 5 }, { segmentation: "abdomen", value: 3 }]);
  assertEquals([...placesBySegmentation(list, [1, 2])], [["chest", [5, 9]], ["abdomen", [3]]]);
  const shown = new Set(["abdomen:3", "chest:9"]);
  assertEquals(shownIn(list.places.get(1)!, (p) => shown.has(`${p.segmentation}:${p.value}`)), "some");
  assertEquals(shownIn(list.places.get(2)!, (p) => shown.has(`${p.segmentation}:${p.value}`)), "all");
});

Deno.test("Tumor follow-up: the lymph nodes and Ron's reference structures; the rest hidden", () => {
  for (const k of ["mediastinal_ln", "retro", "lung_trachea_bronchia", "vertebrae_T10", "sacrum", "autochthon_left", "iliopsoas_right", "gluteus_maximus_left",
    "kidney_left", "aorta", "heart", "superior_vena_cava", "iliac_vena_right", "hip_left", "femur_right"]) assertEquals(inTumorFollowUp({ structure: k }), true, k);
  for (const k of ["lung_vessels", "pulmonary_vein", "lung_upper_lobe_left", "scapula_left", "clavicula_right", "rib_left_3", "sternum", "costal_cartilages", "liver", "spleen", "colon",
    "small_bowel", "stomach", "urinary_bladder", "humerus_left", "esophagus"]) assertEquals(inTumorFollowUp({ structure: k }), false, k);
  assertEquals(inTumorFollowUp({ name: "Mediastinal lymph node" }), true);
  assertEquals(inTumorFollowUp({ name: "Nodule" }), true);
  assertEquals(inTumorFollowUp({ name: "retro" }), true); // saved without its key
  // As a database gives them (the code critic of 2026-12-12, finding 1: the spine hidden), and tumors (finding 2).
  for (const n of [{ structure: "vertebra_T10", name: "T10 vertebra" }, { name: "Gluteus minimus muscle, left" }, { structure: "quadratus_lumborum_left" },
    { name: "Bronchus" }, { name: "Pulmonary artery" }, { name: "Tumor" }, { structure: "liver_tumor" }, { name: "Kidney, left" }, { name: "Common iliac vein, right" }])
    assertEquals(inTumorFollowUp(n), true, JSON.stringify(n));
  for (const n of [{ name: "Pulmonary vein" }, { name: "Blood vessel", structure: "lung_vessels" }, { name: "Liver" }, { name: "Rib, left 3" }, { name: "Scapula, left" }])
    assertEquals(inTumorFollowUp(n), false, JSON.stringify(n));
  assertEquals(inTumorFollowUp({ name: "liver" }), false);
});

Deno.test("LNQ's labels read as lymph nodes with their key, so Tumor follow-up finds them", () => {
  const k = lookupStructure("retro");
  assertEquals([k?.name, k?.key], ["Abdominopelvic lymph nodes", "retro"]);
});
