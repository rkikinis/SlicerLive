// THE VOLUME RENDERING MODULE'S PRESETS AND ITS EDITS OF A TRANSFER FUNCTION (presets.ts, transfer.ts; 2026-12-16): the
// presets as version 1 had them (render/ct-vr-presets.ts at the branch v1), each with a fixed number of its own; which
// scan is a CT and what it starts with; Shift, Colors, Opacity, a point added, moved within its neighbors and removed, as
// version 1's panel did them (render/demos/tf-editor.ts at the branch v1); each written in the form the core checks.

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { Core } from "../../core/core.ts";
import { DISPLAY, standardRegistry } from "../../core/kinds.ts";
import { CT_VR_PRESETS, DEFAULT_PRESET, LIGHT_PRESETS, lightPresetOf, presetOf } from "./presets.ts";
import { colorsShifted, CT_SPAN, gained, lightWarning, looksLikeHounsfield, patchOf, presetCurve, shiftReach, shifted, startingFor, withoutPoint, withPoint, withPointMoved } from "./transfer.ts";

Deno.test("Volume Rendering presets: version 1's thirteen, in its order, each a number of its own; every one a transfer function the core takes; Albula's Soft Tissue the CT's start", () => {
  assertEquals(CT_VR_PRESETS.map((p) => p.name), ["CT-AAA", "CT-Bone", "CT-Bones", "CT-Cardiac", "CT-Chest-Contrast-Enhanced", "CT-Coronary-Arteries", "CT-Fat", "CT-Lung", "CT-MIP", "CT-Muscle", "CT-Pulmonary-Arteries", "Albula-Soft-Tissue", "CT-Soft-Tissue"]);
  assertEquals(CT_VR_PRESETS.map((p) => p.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  // Spot checks of version 1's numbers.
  assertEquals(presetOf(2)!.opacityTF, [[-3024.0, 0.0], [-16.446, 0.0], [641.385, 0.7157], [3071.0, 0.7059]]);
  assertEquals(presetOf(12)!.colorTF[0], [-2048.0, 0.549, 0.251, 0.149]);
  assertEquals(presetOf(12)!.light, [0.35, 0.70, 0.05, 10]);
  assertEquals(presetOf(DEFAULT_PRESET)!.label, "Soft Tissue (flesh)");
  const core = new Core(standardRegistry());
  const d = core.add(DISPLAY.name, { window: 400, level: 40 }, "test");
  assert(d.ok);
  for (const p of CT_VR_PRESETS) {
    const r = core.setAppearance(d.id, patchOf(presetCurve(p)), "test");
    assert(r.ok, `${p.name}: ${!r.ok && r.reason}`);
  }
  assertEquals(LIGHT_PRESETS.map((l) => [l.name, l.shade]), [["Matte", [0.4, 0.7, 0, 1]], ["Standard", [0.35, 0.7, 0.05, 10]], ["Glossy", [0.3, 0.7, 0.15, 20]]]);
  assertEquals([lightPresetOf([0.35, 0.7, 0.05, 10]), lightPresetOf([0.35, 0.7, 0.06, 10])], [1, -1]);
});

Deno.test("Volume Rendering: a CT by its modality, else by values below -200; a CT starts with Soft Tissue over -1000 to 1600, any other scan with the core's ramp; Shift reaches 500 on a CT, a fifth of the span elsewhere", () => {
  assertEquals([looksLikeHounsfield(undefined, "CT"), looksLikeHounsfield([-1024, 3000], "MR"), looksLikeHounsfield([-1024, 3000]), looksLikeHounsfield([0, 4000]), looksLikeHounsfield(undefined)], [true, false, true, false, false]);
  const s = startingFor(true)!;
  assertEquals([s.preset, s.span, s.light], [12, [-1000, 1600], [0.35, 0.7, 0.05, 10]]);
  assertEquals(s.opacities, presetOf(12)!.opacityTF.flat());
  assertEquals(CT_SPAN, [-1000, 1600]);
  assertEquals(startingFor(false), undefined);
  assertEquals([shiftReach([-1000, 1600], true), shiftReach([0, 1000], false), shiftReach([0, 0.5], false)], [500, 200, 0.1]);
});

Deno.test("Volume Rendering edits: Shift moves every point, Colors only the colors, Opacity multiplies from the curve it began with and holds at 0 and 1; a point added in order, moved no further than a value short of its neighbors, removed but never below two", () => {
  const c = { colors: [0, 0, 0, 0, 100, 1, 1, 1], opacities: [0, 0, 50, 0.4, 100, 0.8], light: [0.35, 0.7, 0.05, 10], preset: 2 };
  assertEquals(shifted(c, 10), { ...c, colors: [10, 0, 0, 0, 110, 1, 1, 1], opacities: [10, 0, 60, 0.4, 110, 0.8] });
  assertEquals(colorsShifted(c, -5), { ...c, colors: [-5, 0, 0, 0, 95, 1, 1, 1] });
  assertEquals(gained(c, 2).opacities, [0, 0, 50, 0.8, 100, 1]);
  assertEquals(gained(gained(c, 2), 0.5).opacities, [0, 0, 50, 0.4, 100, 0.5], "from the curve it is given: a second gain on a held curve does not restore it");
  assertEquals(gained(c, 1).opacities, c.opacities, "from the base the panel keeps, going past 1 and back gives the curve again");
  assertEquals(withPoint(c.opacities, 75, 1.4), [0, 0, 50, 0.4, 75, 1, 100, 0.8]);
  assertEquals(withPointMoved(c.opacities, 1, 500, -1, [-1000, 1000]), [0, 0, 99, 0, 100, 0.8]);
  assertEquals(withPointMoved(c.opacities, 1, -500, 0.5, [-1000, 1000]), [0, 0, 1, 0.5, 100, 0.8]);
  assertEquals(withPointMoved(c.opacities, 0, -5000, 0.2, [-1000, 1000]), [-1000, 0.2, 50, 0.4, 100, 0.8]);
  assertEquals(withPointMoved(c.opacities, 2, 5000, 1, [-1000, 1000]), [0, 0, 50, 0.4, 1000, 1]);
  assertEquals(withoutPoint(c.opacities, 1), [0, 0, 100, 0.8]);
  assertEquals(withoutPoint([0, 0, 100, 1], 0), undefined);
  assertEquals(patchOf(c), { transferColors: c.colors, transferOpacities: c.opacities, transferLight: c.light, transferPreset: 2 });
  // Version 1's warning under the lights.
  assertEquals(lightWarning([0.35, 0.7, 0.05, 10]), "");
  assert(lightWarning([1, 0.5, 0, 1]).startsWith("Ambient is 1.00"));
  assert(lightWarning([0.2, 0.5, 0, 1]).startsWith("Ambient + diffuse = 0.70"));
});
