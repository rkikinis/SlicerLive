// HOW A SAVED SCENE WAS SHOWN, AS VERSION 2 HOLDS IT (scene-look.ts; step 5 piece 3b), tested without a window: a view
// saved as Axial, Coronal or Sagittal as version 2's starting plane of that name (version 1 drew it from its name, not
// from the columns it saved); a tilted view's SliceToRAS as the core's plane, with its name in version 1's words; a field
// of view of two or three numbers; each image's scan by its series and its volume's label; the layout, the composites, the
// displays and the camera; what cannot be put back said. On the heart's saved scene's shape. All 26 saved scenes go
// through it in the workspace's tools/check-saved-scenes.ts (read only).

import { assert, assertEquals } from "../../core/testing.testing.ts";
import { placeFromSaved, placeFromSlicer, sceneLook } from "./scene-look.ts";
import { planeOf, preset, samePlane } from "../../core/plane.ts";
import type { SceneNode, SceneParts } from "./scene-form.ts";

/** A display with no transfer function of its own: its starting curve. */
const NO_CURVE = { transferColors: [], transferOpacities: [], transferLight: [], transferPreset: 0 };
/** Nothing left out of a projection: what a scene without the image's leaveOut puts back (2026-12-16). */
const NOTHING_LEFT_OUT = { leaveOut: 0, leaveOutChoice: 0, leaveOutSet: 0, leaveOutGrow: 0 };

Deno.test("scene look: Slicer's SliceToRAS and field of view as the core's place (the heart's four-chamber view as saved)", () => {
  // As stored in "Beating heart with coronaries" (SlicerAlbulaMain, saved 2026-10-29), its Green view.
  const m = [0.6569554706820809, 0.7039644653860279, 0.26989542607211714, -27.68847559448316, -0.6991355210213814, 0.7028163373524989, -0.1313724445862985, 236.65636466014936, 0.28216844753984666, 0.10238763316036999, -0.9538856009966659, 1696.333563156843, 0, 0, 0, 1];
  const p = placeFromSlicer(m, [178.46307736743572, 178.46307736743572, 1])!;
  assertEquals(p.fitted, 0);
  assertEquals(p.fieldOfView, 178.46307736743572);
  assertEquals([p.centerR, p.centerA, p.centerS], [-27.68847559448316, 236.65636466014936, 1696.333563156843]);
  assert(Math.abs(p.sliceMm! - -1656.6712784528515) < 1e-6, `${p.sliceMm}`); // version 1's own offset for it
  assert(Math.abs(p.normalS! - -0.9538856009966659) < 1e-6);
  assertEquals(placeFromSlicer(m.slice(0, 15), [1, 1, 1]), undefined);
  assertEquals(placeFromSlicer(m, [100, 0, 1]), undefined);
});

Deno.test("scene look: the layout, each view's scan, overlay and its strength, a plane's own name, the displays, the camera; each phase its volume by label", () => {
  const img = (id: string, frameLabel?: string) => ({ id, type: "image", ...(frameLabel ? { frameLabel } : {}), dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: [`d${id}`] } });
  const parts = {
    holds: { a: { ...img("a", "213 ms"), look3D: "colored" }, b: img("b", "250 ms"), c: { id: "c", type: "image", dicom: { seriesInstanceUID: "2.25.11" } } },
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 16 },
      V: { id: "V", type: "view", kind: "slice", layoutName: "Green", orientation: "four-chamber", sliceToRAS: [1, 0, 0, 0, 0, 0, 1, 5, 0, 1, 0, 0, 0, 0, 0, 1], fieldOfView: [200, 150, 1], visibleIn3D: true },
      C: { id: "C", type: "sliceComposite", layoutName: "Green", refs: { background: ["b"], foreground: ["c"] }, foregroundOpacity: 0.3 },
      T: { id: "T", type: "view", kind: "3d", layoutName: "3D", refs: { camera: ["K"] } },
      K: { id: "K", type: "camera", position: [0, 500, 0], focalPoint: [0, 0, 0], viewUp: [0, 0, 1] },
      da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40, interpolate: true, applyThreshold: true, threshold: [-100, 300] },
      db: { id: "db", type: "scalarVolumeDisplay", window: 800, level: 100 },
    } },
  } as unknown as SceneParts;
  const open = [
    { scan: "s1", display: "x1", name: "CT · 213 ms", series: "2.25.10", volume: 0, volumes: 2, label: "213 ms" },
    { scan: "s2", display: "x2", name: "CT · 250 ms", series: "2.25.10", volume: 1, volumes: 2, label: "250 ms" },
    { scan: "s3", display: "x3", name: "MR", series: "2.25.11", volume: 0, volumes: 1, label: "" },
  ];
  const look = sceneLook(parts, open, new Set([3, 16]));
  assertEquals(look.layout, 16);
  assertEquals(look.views.length, 1);
  const v = look.views[0];
  assertEquals([v.cell, v.background, v.overlay, v.planeName, v.place!.overlayOpacity, v.place!.in3D, v.place!.fieldOfView, v.place!.sliceMm], ["Green", "s2", "s3", "four-chamber", 0.3, 1, 150, 5]);
  assertEquals(v.savedSize, { width: 200, height: 150 });
  assertEquals(look.displays, [
    // In 3D (step 6 piece 4): version 1's "colored" is read as Solid (3); none is not chosen (0).
    // No volume rendering in the scene: the starting curve (empty lists, 2026-12-16).
    { display: "x1", patch: { window: 400, level: 40, interpolate: 1, thresholdOn: 1, thresholdLower: -100, thresholdUpper: 300, colorTable: 0, look3D: 3, ...NO_CURVE, ...NOTHING_LEFT_OUT } },
    { display: "x2", patch: { window: 800, level: 100, interpolate: 1, thresholdOn: 0, colorTable: 0, look3D: 0, ...NO_CURVE, ...NOTHING_LEFT_OUT } },
  ]);
  // The 3D view's look with its camera (step 6 piece 3b-2a): Illustration where the scene says nothing, Realistic where it
  // says so.
  assertEquals(look.cameras, [{ cell: "1", camera: { fitted: 0, posR: 0, posA: 500, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 }, settings: { drawing: 1, marker: 0 } }]);
  const realistic = structuredClone(parts) as SceneParts;
  (realistic.shown.nodes.T as Record<string, unknown>).drawingLook = false;
  assertEquals(sceneLook(realistic, open, new Set([16])).cameras[0].settings, { drawing: 0, marker: 0 });
  // Its orientation marker: shown when the scene says any kind of one (Slicer's 1 cube, 2 human, 3 axes).
  (realistic.shown.nodes.T as Record<string, unknown>).orientationMarkerType = 1;
  assertEquals(sceneLook(realistic, open, new Set([16])).cameras[0].settings, { drawing: 0, marker: 1 });
  // The scene's shading, when it says one (version 1's `shadingVersion` on the view); none said, none given.
  assertEquals(look.shadingVersion, undefined);
  (realistic.shown.nodes.T as Record<string, unknown>).shadingVersion = 1;
  assertEquals(sceneLook(realistic, open, new Set([16])).shadingVersion, 1);
  assertEquals(look.missed, []);
  // A layout this version does not have, and a scan not open: said.
  const less = sceneLook({ ...parts, shown: { ...parts.shown, nodes: { ...parts.shown.nodes, L: { id: "L", type: "layout", arrangement: 99 } } } } as unknown as SceneParts, open.slice(2), new Set([3, 16]));
  assertEquals(less.layout, undefined);
  assertEquals(less.missed, ["its layout, which Albula does not have", "the scan in the Green view"]);
});

Deno.test("scene look: a view saved as Axial, Coronal or Sagittal comes back as version 2's starting plane, not mirrored; a field of view of two numbers is read (critic 2026-11-19, piece 3b, findings 1 and 2)", () => {
  // Version 1's saved Axial view: the identity columns (screen right the patient's right), the point at S 12.
  const axial = placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 12, 0, 0, 0, 1], [300, 300, 1])!;
  assert(samePlane(planeOf(axial.place as unknown as Record<string, unknown>)!, preset("axial")), JSON.stringify(axial.place));
  assertEquals([axial.place.sliceMm, axial.name], [12, undefined]);
  // Version 1's saved Sagittal view (screen right anterior), the point at R -4.12; a field of view of two numbers.
  const sag = placeFromSaved("Sagittal", [0, 0, 1, -4.12, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1], [537.8, 522.5])!;
  const p = preset("sagittal");
  assert(samePlane(planeOf(sag.place as unknown as Record<string, unknown>)!, p));
  assert(Math.abs(sag.place.sliceMm! - -4.12 * p.normal[0]) < 1e-9, `${sag.place.sliceMm}`);
  assertEquals(sag.savedSize, { width: 537.8, height: 522.5 });
  // No field of view: the plane and slice still come back.
  const bare = placeFromSaved("Coronal", [1, 0, 0, 0, 0, 0, 1, 7, 0, 1, 0, 0, 0, 0, 0, 1], undefined)!;
  assertEquals([bare.place.fieldOfView, bare.savedSize], [undefined, undefined]);
  assert(samePlane(planeOf(bare.place as unknown as Record<string, unknown>)!, preset("coronal")));
});

Deno.test("scene look, saved: what is on screen written into the scene in version 1's form; read again, the same look; a scan beside the scene not written", async () => {
  const { partsWithLook } = await import("./scene-look.ts");
  const img = (id: string, frameLabel?: string) => ({ id, type: "image", ...(frameLabel ? { frameLabel } : {}), dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: [`d${id}`] } });
  const parts = {
    holds: { a: img("a") },
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 16 },
      V: { id: "V", type: "view", kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], fieldOfView: [300, 200, 1] },
      C: { id: "C", type: "sliceComposite", layoutName: "Red", refs: { background: ["a"] } },
      da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 },
    } },
  } as unknown as SceneParts;
  const open = [{ scan: "s1", display: "x1", name: "CT", series: "2.25.10", volume: 0, volumes: 1, label: "" }, { scan: "s9", display: "x9", name: "MR", series: "2.25.99", volume: 0, volumes: 1, label: "" }];
  const turned = { ...placeFromSaved("Coronal", [1, 0, 0, 0, 0, 0, 1, 7, 0, 1, 0, 0, 0, 0, 0, 1], [240, 160])!.place };
  const screen = { layout: 3, views: [{ cell: "Red", background: "s1", overlay: "s9", place: turned, aspect: 1.5 }], displays: [{ display: "x1", data: { window: 900, level: 100 } }], cameras: [] };
  const { parts: saved, missed } = partsWithLook(parts, screen, open);
  const v = saved.shown.nodes.V as Record<string, unknown>;
  assertEquals([v.orientation, (v.fieldOfView as number[])[0], (v.fieldOfView as number[])[1], (saved.shown.nodes.L as Record<string, unknown>).arrangement], ["Coronal", 240, 160, 3]);
  assertEquals([(saved.shown.nodes.da as Record<string, unknown>).window, (saved.shown.nodes.da as Record<string, unknown>).level], [900, 100]);
  assertEquals(missed, [], "a scan beside the scene is the caller's to say (Load / Save adds its database's, step 5 piece 4d)");
  const again = sceneLook(saved, open, new Set([3, 16])).views[0];
  assert(samePlane(planeOf(again.place as unknown as Record<string, unknown>)!, preset("coronal")));
  assertEquals([again.place!.sliceMm, again.savedSize], [turned.sliceMm, { width: 240, height: 160 }]);
  assertEquals(parts.shown.nodes.L, { id: "L", type: "layout", arrangement: 16 }, "the scene read is not changed by a save");
});

Deno.test("scene look, saved again in another layout: a slice view the scene had no part for, showing one of its scans, is added and kept (Three over Three's second row on a scene first saved in Four-Up; critic 2026-12-10 finding 2)", async () => {
  const { partsWithLook } = await import("./scene-look.ts");
  const img = (id: string, uid: string) => ({ id, type: "image", dicom: { seriesInstanceUID: uid }, refs: { display: [`d${id}`] } });
  const parts = {
    holds: { a: img("a", "2.25.10"), b: img("b", "2.25.20") },
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 3 },
      n1: { id: "n1", type: "view", kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], fieldOfView: [300, 200, 1] },
      n2: { id: "n2", type: "sliceComposite", layoutName: "Red", refs: { background: ["a"] } },
      da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 },
      db: { id: "db", type: "scalarVolumeDisplay", window: 400, level: 40 },
    } },
  } as unknown as SceneParts;
  const open = [{ scan: "s1", display: "x1", name: "CT 1", series: "2.25.10", volume: 0, volumes: 1, label: "" }, { scan: "s2", display: "x2", name: "CT 2", series: "2.25.20", volume: 0, volumes: 1, label: "" }];
  const at = placeFromSaved("Coronal", [1, 0, 0, 0, 0, 0, 1, 7, 0, 1, 0, 0, 0, 0, 0, 1], [240, 160])!.place;
  const screen = { layout: 21, views: [{ cell: "Red", background: "s1", place: at, aspect: 1.5 }, { cell: "Red+", background: "s2", place: at, aspect: 1.5 }, { cell: "Green+" }], displays: [], cameras: [] };
  const { parts: saved, missed } = partsWithLook(parts, screen, open);
  assertEquals(missed, []);
  const nodes = Object.values(saved.shown.nodes) as Record<string, unknown>[];
  const comp = nodes.find((n) => n.type === "sliceComposite" && n.layoutName === "Red+");
  assertEquals((comp?.refs as Record<string, string[]>)?.background, ["b"]);
  assertEquals(nodes.find((n) => n.type === "view" && n.layoutName === "Red+")?.orientation, "Coronal");
  assert(!nodes.some((n) => n.layoutName === "Green+"), "an empty view the scene has no part for is not added");
  assertEquals(new Set(nodes.map((n) => n.id)).size, nodes.length, "every node its own id");
  assertEquals(Object.keys(parts.shown.nodes).length, 5, "the scene read is not changed by a save");
});

Deno.test("scene look, 3D views by their key (Two Studies, 2026-12-11): the second row's 3D view \"1+\" is saved and put back; a scene with one 3D view saved in a layout with two gets the second's view and camera; a scene from Dual 3D opened in Four over Four gives its \"2\" to \"1+\"", async () => {
  const { partsWithLook, sceneLook, key3D, threeDKeys } = await import("./scene-look.ts");
  const v3 = (layoutName: string) => ({ type: "view", kind: "3d", layoutName }) as unknown as SceneNode;
  assertEquals([key3D(v3("3D")), key3D(v3("3D-2")), key3D(v3("3D-1+")), key3D(v3("1+")), key3D(v3("other"))], ["1", "2", "1+", "1+", undefined]);
  assertEquals(threeDKeys([v3("3D"), v3("3D-2")], ["1", "1+"]), ["1", "1+"]);
  assertEquals(threeDKeys([v3("3D"), v3("3D-2")], ["1", "2"]), ["1", "2"]);
  assertEquals(threeDKeys([v3("3D"), v3("3D-2")], ["1"]), ["1", "2"]);
  const cam = (posR: number) => ({ fitted: 0, posR, posA: -500, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 });
  const parts = {
    holds: {},
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 3 },
      c1: { id: "c1", type: "camera", position: [0, -500, 0], focalPoint: [0, 0, 0], viewUp: [0, 0, 1], viewAngle: 30 },
      v1: { id: "v1", type: "view", kind: "3d", name: "3D", layoutName: "3D", refs: { camera: ["c1"] } },
    } },
  } as unknown as SceneParts;
  const screen = { layout: 501, views: [], displays: [], cameras: [{ cell: "1", camera: cam(11) }, { cell: "1+", camera: cam(22) }] };
  const { parts: saved, missed } = partsWithLook(parts, screen, []);
  assertEquals(missed, []);
  const nodes = Object.values(saved.shown.nodes) as Record<string, unknown>[];
  const second = nodes.find((n) => n.type === "view" && n.layoutName === "3D-1+") as { refs: { camera: string[] } } | undefined;
  assert(second, "the second row's 3D view is added");
  assertEquals((saved.shown.nodes[second.refs.camera[0]] as unknown as { position: number[] }).position, [22, -500, 0]);
  assertEquals((saved.shown.nodes.c1 as unknown as { position: number[] }).position, [11, -500, 0]);
  assertEquals(new Set(nodes.map((n) => n.id)).size, nodes.length, "every node its own id");
  assertEquals(Object.keys(parts.shown.nodes).length, 3, "the scene read is not changed by a save");
  // And opened again: each camera goes to its own view.
  const look = sceneLook(saved, [], new Set([3, 22, 501]));
  assertEquals(look.cameras.map((c) => [c.cell, c.camera?.posR]), [["1", 11], ["1+", 22]]);
});

Deno.test("scene look, compared for the colored button: the same screen the same; another window a change; a resize, a rename, a scan beside the scene, a moved slice not (step 5 piece 4b, findings 2, 4 and 11; a moved slice since 2026-11-22, Ron: \"Looking is not a change\")", async () => {
  const { signatureOf } = await import("./scene-look.ts");
  const img = { id: "a", type: "image", dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: ["da"] } };
  const parts = {
    name: "A scene",
    holds: { a: img },
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 16 },
      V: { id: "V", type: "view", kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], fieldOfView: [300, 200, 1] },
      C: { id: "C", type: "sliceComposite", layoutName: "Red", refs: { background: ["a"] } },
      da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 },
    } },
  } as unknown as SceneParts;
  const ct = { scan: "s1", display: "x1", name: "CT", series: "2.25.10", volume: 0, volumes: 1, label: "" };
  const place = { ...placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], [300, 200])!.place };
  const screen = (o: { aspect?: number; sliceMm?: number; window?: number } = {}) => ({
    layout: 16,
    views: [{ cell: "Red", background: "s1", place: { ...place, ...(o.sliceMm !== undefined ? { sliceMm: o.sliceMm } : {}) }, aspect: o.aspect ?? 1.5 }],
    displays: [{ display: "x1", data: { window: o.window ?? 400, level: 40 } }], cameras: [],
  });
  const base = signatureOf(parts, screen(), [ct]);
  assertEquals(signatureOf(parts, screen(), [ct]), base, "the same screen, the same");
  assertEquals(signatureOf(parts, screen({ aspect: 1.6 }), [ct]), base, "a view only changing shape is not a change");
  assertEquals(signatureOf({ ...parts, name: "Renamed" }, screen(), [ct]), base, "a rename is not a change");
  const mr = { scan: "s9", display: "x9", name: "MR", series: "2.25.99", volume: 0, volumes: 1, label: "" };
  assertEquals(signatureOf(parts, screen(), [ct, mr]), base, "a scan opened beside the scene is not written, so not a change");
  assertEquals(signatureOf(parts, screen({ sliceMm: (place.sliceMm ?? 0) + 5 }), [ct]), base, "a moved slice is looking, not a change");
  assert(signatureOf(parts, screen({ window: 900 }), [ct]) !== base, "another window is a change");
});

Deno.test("scene look, the color table: saved by its Slicer name with the list's version, read back as the same table; gray not written where none was; a table this version lacks said (step 5 piece 4c)", async () => {
  const { partsWithLook, colorTableIndex } = await import("./scene-look.ts");
  const { COLOR_TABLES_VERSION, colorTables } = await import("../../core/color-tables.ts");
  const img = { id: "a", type: "image", dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: ["da"] } };
  const parts = (display: Record<string, unknown> = {}) => ({
    holds: { a: img },
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 16 },
      V: { id: "V", type: "view", kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], fieldOfView: [300, 200, 1] },
      C: { id: "C", type: "sliceComposite", layoutName: "Red", refs: { background: ["a"] } },
      da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40, ...display },
    } },
  }) as unknown as SceneParts;
  const ct = { scan: "s1", display: "x1", name: "CT", series: "2.25.10", volume: 0, volumes: 1, label: "" };
  const place = { ...placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], [300, 200])!.place };
  const screen = (colorTable?: number) => ({ layout: 16, views: [{ cell: "Red", background: "s1", place, aspect: 1.5 }], displays: [{ display: "x1", data: { window: 400, level: 40, ...(colorTable !== undefined ? { colorTable } : {}) } }], cameras: [] });
  const rainbow = colorTables().findIndex((t) => t.id === "vtkMRMLColorTableNodeRainbow");
  assert(rainbow > 0);
  const saved = partsWithLook(parts(), screen(rainbow), [ct]).parts;
  const dn = saved.shown.nodes.da as Record<string, unknown>;
  assertEquals([dn.colorTable, dn.colorTables], ["vtkMRMLColorTableNodeRainbow", COLOR_TABLES_VERSION]);
  assertEquals(sceneLook(saved, [ct], new Set([16])).displays[0].patch.colorTable, rainbow, "read back as the same table");
  // Gray where the scene had no table: nothing written, so a scene saved by version 1 stays as it was.
  assert(!("colorTable" in (partsWithLook(parts(), screen(0), [ct]).parts.shown.nodes.da as Record<string, unknown>)));
  assert(!("colorTable" in (partsWithLook(parts(), screen(), [ct]).parts.shown.nodes.da as Record<string, unknown>)));
  // Gray over a table saved before: written as gray.
  assertEquals((partsWithLook(parts({ colorTable: "vtkMRMLColorTableNodeRainbow", colorTables: 1 }), screen(0), [ct]).parts.shown.nodes.da as Record<string, unknown>).colorTable, "vtkMRMLColorTableNodeGrey");
  // A table this version does not have: said, the rest put back.
  const odd = sceneLook(parts({ colorTable: "vtkMRMLColorTableNodeNoSuch", colorTables: 1 }), [ct], new Set([16]));
  assert(odd.missed.some((m) => m === "a scan's color table, which Albula does not have (shown in gray)"), JSON.stringify(odd.missed));
  assert(!odd.missed.some((m) => m.includes("vtkMRML")), "no identifier on the screen (critic 2026-11-20, piece 4c, finding 7)");
  assertEquals([odd.displays[0].patch.window, odd.displays[0].patch.colorTable], [400, 0]);
  const newer = sceneLook(parts({ colorTable: "vtkMRMLColorTableNodeRainbow", colorTables: 99 }), [ct], new Set([16]));
  assert(newer.missed.includes("a scan's color table, from a newer Albula (shown in gray)"), JSON.stringify(newer.missed));
  // A scene saved without a table, opened over the scan shown in another, puts it back to gray, Interpolate on and no
  // threshold: the scene's defaults, not what was on screen (critic 2026-11-20, piece 4c, finding 2).
  const plain = sceneLook(parts(), [ct], new Set([16])).displays[0].patch;
  assertEquals([plain.colorTable, plain.interpolate, plain.thresholdOn], [0, 1, 0]);
  assertEquals(colorTableIndex("vtkMRMLColorTableNodeRainbow", 99), undefined, "a version this build does not know");
});

Deno.test("scene look, In 3D: written on the image only when it differs from what the image says, read back the same; not chosen never written; the scene's own image untouched (step 6 piece 5a)", async () => {
  const { partsWithLook, signatureOf } = await import("./scene-look.ts");
  const img = { id: "a", type: "image", dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: ["da"] } };
  const parts = (extra: Record<string, unknown> = {}) => ({
    holds: { a: { ...img, ...extra } },
    shown: { protocol: null, nodes: { L: { id: "L", type: "layout", arrangement: 16 }, da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 } } },
  }) as unknown as SceneParts;
  const ct = { scan: "s1", display: "x1", name: "CT", series: "2.25.10", volume: 0, volumes: 1, label: "" };
  const screen = (look3D: number) => ({ layout: 16, views: [], displays: [{ display: "x1", data: { window: 400, level: 40, look3D } }], cameras: [] });
  // Not chosen (0) or as the image says: the scene's own holds, untouched.
  const p = parts();
  assert(partsWithLook(p, screen(0), [ct]).parts.holds === p.holds);
  const solid = parts({ look3D: "colored" });
  assert(partsWithLook(solid, screen(3), [ct]).parts.holds === solid.holds, "version 1's colored is read as Solid: unchanged");
  // Off chosen: written on a copy, read back as Off; the scene's image as it was.
  const off = partsWithLook(p, screen(1), [ct]).parts;
  assertEquals([(off.holds.a as Record<string, unknown>).look3D, "look3D" in (p.holds.a as Record<string, unknown>)], ["off", false]);
  assertEquals(sceneLook(off, [ct], new Set([16])).displays[0].patch.look3D, 1);
  // The change signature sees it.
  assert(signatureOf(p, screen(1), [ct]) !== signatureOf(p, screen(0), [ct]));
  // A PET scan's Volume, the brightest value along each line of sight (look3D 4, 2026-12-15): written "mip", read back as 4.
  const mip = partsWithLook(p, screen(4), [ct]).parts;
  assertEquals((mip.holds.a as Record<string, unknown>).look3D, "mip");
  assertEquals(sceneLook(mip, [ct], new Set([16])).displays[0].patch.look3D, 4);
});

Deno.test("scene look, what counts as a change: scrolling, zooming or moving a slice view and turning the 3D view do not; the window does (Ron, 2026-11-22: \"Looking is not a change\")", async () => {
  const { signatureOf } = await import("./scene-look.ts");
  const img = { id: "a", type: "image", dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: ["da"] } };
  const parts = {
    holds: { a: img },
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 16 },
      V: { id: "V", type: "view", kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], fieldOfView: [300, 200, 1] },
      T: { id: "T", type: "view", kind: "3d", layoutName: "1", refs: { camera: ["K"] } },
      K: { id: "K", type: "camera", position: [0, 500, 0], focalPoint: [0, 0, 0], viewUp: [0, 0, 1] },
      C: { id: "C", type: "sliceComposite", layoutName: "Red", refs: { background: ["a"] } },
      da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 },
    } },
  } as unknown as SceneParts;
  const ct = { scan: "s1", display: "x1", name: "CT", series: "2.25.10", volume: 0, volumes: 1, label: "" };
  const screenAt = (sliceMm: number, fov: number, cam: number[], window = 400, drawing = 1, marker = 0) => {
    const place = { ...placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, sliceMm, 0, 0, 0, 1], [fov, fov])!.place };
    return { layout: 16, views: [{ cell: "Red", background: "s1", place, aspect: 1.5 }], displays: [{ display: "x1", data: { window, level: 40 } }],
      cameras: [{ cell: "1", camera: { fitted: 0, posR: cam[0], posA: cam[1], posS: cam[2], focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 }, settings: { drawing, background: 0, marker } }] };
  };
  const at = (sliceMm: number, fov: number, cam: number[], window = 400, drawing = 1) => signatureOf(parts, screenAt(sliceMm, fov, cam, window, drawing), [ct]);
  const first = at(10, 300, [0, 500, 0]);
  assertEquals(at(25, 300, [0, 500, 0]), first, "scrolling the slice counted");
  assertEquals(at(10, 150, [0, 500, 0]), first, "zooming counted");
  assertEquals(at(10, 300, [300, 400, 50]), first, "turning the 3D view counted");
  assert(at(10, 300, [0, 500, 0], 500) !== first, "the window did not count");
  // The 3D view's look is a change (Illustration to Realistic), written on the view as version 1 wrote it; its background
  // is not a scene's.
  assert(at(10, 300, [0, 500, 0], 400, 0) !== first, "the 3D view's look did not count");
  const { partsWithLook } = await import("./scene-look.ts");
  const written = partsWithLook(parts, screenAt(10, 300, [0, 500, 0], 400, 0), [ct]).parts.shown.nodes.T as Record<string, unknown>;
  assertEquals([written.drawingLook, "background" in written, "shadingVersion" in written], [false, false, false]);
  // The shading the page gives is written on the 3D view and counts as a change.
  const shaded = { ...screenAt(10, 300, [0, 500, 0]), shadingVersion: 1 };
  assertEquals((partsWithLook(parts, shaded, [ct]).parts.shown.nodes.T as Record<string, unknown>).shadingVersion, 1);
  assert(signatureOf(parts, shaded, [ct]) !== signatureOf(parts, { ...shaded, shadingVersion: 2 }, [ct]), "the shading did not count");
  // A scene naming a shading this Albula does not have keeps its number at a save.
  const newer = structuredClone(parts) as SceneParts;
  (newer.shown.nodes.T as Record<string, unknown>).shadingVersion = 3;
  assertEquals((partsWithLook(newer, { ...shaded, shadingVersion: 2, shadingsKnown: [1, 2] }, [ct]).parts.shown.nodes.T as Record<string, unknown>).shadingVersion, 3);
  assertEquals((partsWithLook(newer, { ...shaded, shadingVersion: 2, shadingsKnown: [1, 2, 3] }, [ct]).parts.shown.nodes.T as Record<string, unknown>).shadingVersion, 2);
  // A scene whose camera is not whole still gives its look and marker, and says the camera could not be put back.
  const broken = structuredClone(parts) as SceneParts;
  (broken.shown.nodes.T as Record<string, unknown>).drawingLook = false;
  delete (broken.shown.nodes.K as Record<string, unknown>).viewUp;
  const bl = sceneLook(broken, [ct], new Set([16]));
  assertEquals([bl.cameras[0].camera, bl.cameras[0].settings, bl.missed.filter((m) => /camera/.test(m))], [undefined, { drawing: 0, marker: 0 }, ["the 3D view's camera"]]);
  // A layout with two 3D views, a scene with a part for one (Dual 3D is Slicer's layout 15): since 2026-12-11 (Two Studies)
  // the second's view and camera are added and written, and nothing is said (until then they were left out, and that was
  // said); with a layout of one 3D view, nothing is added, whatever hidden views the screen lists.
  const cam2 = { cell: "2", camera: { fitted: 0, posR: 9, posA: 500, posS: 0, focR: 0, focA: 0, focS: 0, upR: 0, upA: 0, upS: 1 }, settings: { drawing: 0, background: 0, marker: 0 } };
  const two = { ...screenAt(10, 300, [0, 500, 0]), layout: 15, cameras: [...screenAt(10, 300, [0, 500, 0]).cameras, cam2] };
  const savedTwo = partsWithLook(parts, two, [ct]);
  assertEquals(savedTwo.missed.filter((m) => /3D view/.test(m)), []);
  const added = Object.values(savedTwo.parts.shown.nodes).find((n) => n.type === "view" && n.layoutName === "3D-2") as unknown as { refs: { camera: string[] }; drawingLook?: boolean } | undefined;
  assertEquals([(savedTwo.parts.shown.nodes[added!.refs.camera[0]] as unknown as { position: number[] }).position, added!.drawingLook], [[9, 500, 0], false]);
  const one = partsWithLook(parts, { ...two, layout: 16 }, [ct]);
  assertEquals([one.missed.filter((m) => /3D view/.test(m)), Object.values(one.parts.shown.nodes).filter((n) => n.type === "view" && n.kind === "3d").length], [[], 1]);
  assertEquals(sceneLook(partsWithLook(parts, screenAt(10, 300, [0, 500, 0], 400, 0), [ct]).parts, [ct], new Set([16])).cameras[0].settings, { drawing: 0, marker: 0 });
  // The orientation marker: a change; written as Slicer's number for axes (3), a scene's own number kept, off as 0.
  assert(signatureOf(parts, screenAt(10, 300, [0, 500, 0], 400, 1, 1), [ct]) !== first, "the orientation marker did not count");
  const marked = partsWithLook(parts, screenAt(10, 300, [0, 500, 0], 400, 1, 1), [ct]).parts;
  assertEquals((marked.shown.nodes.T as Record<string, unknown>).orientationMarkerType, 3);
  const cube = structuredClone(parts) as SceneParts;
  (cube.shown.nodes.T as Record<string, unknown>).orientationMarkerType = 1;
  assertEquals((partsWithLook(cube, screenAt(10, 300, [0, 500, 0], 400, 1, 1), [ct]).parts.shown.nodes.T as Record<string, unknown>).orientationMarkerType, 1);
  assertEquals((partsWithLook(cube, screenAt(10, 300, [0, 500, 0], 400, 1, 0), [ct]).parts.shown.nodes.T as Record<string, unknown>).orientationMarkerType, 0);
  assertEquals(sceneLook(marked, [ct], new Set([16])).cameras[0].settings, { drawing: 1, marker: 1 });
});

// THE FRAME PUT BACK AND ITS WINDOW, ONE RULE (step 7 piece 1; its critic, findings 1 and 7): frames of a series share one
// display (the list gives every frame the series' display, Ron 2026-11-26 "Yes, share"); its values are those saved with
// the frame the first view naming the series shows, whatever the order of the scene's nodes; a view the scene showed
// another frame of the series in is said; an overlay alone names the frame too.
Deno.test("scene look, a series in time: the window of the frame the first view shows, though another frame's node comes first; a view on another frame said; an overlay alone names the frame", () => {
  const img = (id: string, frameIndex: number) => ({ id, type: "image", frameIndex, dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: [`d${id}`] } });
  const nodes = {
    VR: { id: "VR", type: "view", kind: "slice", layoutName: "Red" },
    VY: { id: "VY", type: "view", kind: "slice", layoutName: "Yellow" },
    C1: { id: "C1", type: "sliceComposite", layoutName: "Red", refs: { background: ["b"] } },
    C2: { id: "C2", type: "sliceComposite", layoutName: "Yellow", refs: { background: ["a"] } },
    da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 },
    db: { id: "db", type: "scalarVolumeDisplay", window: 1000, level: 500 },
  };
  const parts = { holds: { a: img("a", 0), b: img("b", 1) }, shown: { protocol: null, nodes } } as unknown as SceneParts;
  const open = [
    { scan: "s0", display: "x", name: "CT · 0 ms", series: "2.25.10", volume: 0, volumes: 2, label: "0 ms" },
    { scan: "s1", display: "x", name: "CT · 250 ms", series: "2.25.10", volume: 1, volumes: 2, label: "250 ms" },
  ];
  const look = sceneLook(parts, open, new Set([3]));
  assertEquals(look.views.map((v) => [v.cell, v.background]), [["Red", "s1"], ["Yellow", "s0"]]);
  assertEquals(look.displays.map((d) => [d.display, d.patch.window, d.patch.level]), [["x", 1000, 500]]);
  assert(look.missed.some((m) => /the Yellow view showed/.test(m) && /250 ms/.test(m)), JSON.stringify(look.missed));
  // Only an overlay of a later frame: its window is the one taken.
  const over = { holds: parts.holds, shown: { protocol: null, nodes: { VR: nodes.VR, C1: { id: "C1", type: "sliceComposite", layoutName: "Red", refs: { foreground: ["b"] } }, da: nodes.da, db: nodes.db } } } as unknown as SceneParts;
  assertEquals(sceneLook(over, open, new Set([3])).displays.map((d) => d.patch.window), [1000]);
});

Deno.test("a save writes the sequence browser's frame and each sequence's proxy from the frame on screen (version 1's selectedItemNumber; step 7 piece 6)", async () => {
  const { partsWithLook } = await import("./scene-look.ts");
  const frame = (id: string, k: number) => ({ id, type: "image", frameIndex: k, dicom: { seriesInstanceUID: "2.25.20" }, refs: { display: [`d${id}`] } });
  const parts = {
    holds: {
      f0: frame("f0", 0), f1: frame("f1", 1),
      g0: { id: "g0", type: "segmentation", referenceImage: "f0", sequence: "sq2" }, g1: { id: "g1", type: "segmentation", referenceImage: "f1", sequence: "sq2" },
      sq1: { id: "sq1", type: "sequence", items: [{ index: "0", node: "f0" }, { index: "1", node: "f1" }] },
      sq2: { id: "sq2", type: "sequence", companionOf: "sq1", items: [{ index: "0", node: "g0" }, { index: "1", node: "g1" }] },
    },
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 16 },
      V: { id: "V", type: "view", kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], fieldOfView: [300, 200, 1] },
      C: { id: "C", type: "sliceComposite", layoutName: "Red", refs: { background: ["f0"] } },
      B: { id: "B", type: "sequenceBrowser", sequences: [{ sequence: "sq1", playback: true, proxy: "f0" }, { sequence: "sq2", playback: true, proxy: "g0" }], selectedItemNumber: 0, playbackRateFps: 4, playbackLooped: true },
    } },
  } as unknown as SceneParts;
  const open = [0, 1].map((v) => ({ scan: `s${v}`, display: `x${v}`, name: "CT", series: "2.25.20", volume: v, volumes: 2, label: "" }));
  const place = { ...placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], [300, 200])!.place };
  const screen = { layout: 16, views: [{ cell: "Red", background: "s1", place, aspect: 1.5 }], displays: [], cameras: [] };
  const b = partsWithLook(parts, screen as never, open).parts.shown.nodes.B as Record<string, unknown>;
  assertEquals([b.selectedItemNumber, (b.sequences as { proxy: string }[]).map((x) => x.proxy), b.playbackRateFps], [1, ["f1", "g1"], 4]);
  // ITS SPEED AND LOOPING from the player at a save, and read back at an opening (version 1's browser fields).
  const fast = partsWithLook(parts, { ...screen, players: [{ scans: ["s0", "s1"], speed: 12, looped: 0, realTime: 1 }] } as never, open).parts;
  const fb = fast.shown.nodes.B as Record<string, unknown>;
  assertEquals([fb.playbackRateFps, fb.playbackLooped, fb.playbackRealTime], [12, false, true]);
  assertEquals(sceneLook(fast, open, new Set([16])).players, [{ scan: "s0", speed: 12, looped: 0, realTime: 1 }]);
  // VERSION 1'S SHAPE: the member for the frame as it is, the other hidden (the critics of piece 6, round 2).
  assertEquals([(fast.holds.g0 as Record<string, unknown>).visible, (fast.holds.g0 as Record<string, unknown>).visible3D, (fast.holds.g1 as Record<string, unknown>).visible], [false, false, undefined]);
  // A MEMBER TAKEN OUT (the critic of piece 6, finding 2): its sequence's items and the browser's proxy no longer name it;
  // the member for the frame is the latest earlier (version 1's rule).
  const { g1: _gone, ...rest } = parts.holds as Record<string, unknown>;
  const out = partsWithLook({ ...parts, holds: rest } as unknown as SceneParts, screen as never, open).parts;
  assertEquals(((out.holds.sq2 as Record<string, unknown>).items as { node: string }[]).map((x) => x.node), ["g0"]);
  assertEquals(((out.shown.nodes.B as Record<string, unknown>).sequences as { proxy: string }[]).map((x) => x.proxy), ["f1", "g0"]);
  // Both members out: the sequence leaves, and the browser keeps the volumes' alone.
  const { g0: _g0, g1: _g1, ...none } = parts.holds as Record<string, unknown>;
  const out2 = partsWithLook({ ...parts, holds: none } as unknown as SceneParts, screen as never, open).parts;
  assertEquals(["sq2" in out2.holds, ((out2.shown.nodes.B as Record<string, unknown>).sequences as { sequence: string }[]).map((x) => x.sequence)], [false, ["sq1"]]);
});

Deno.test("playing is looking (Ron, 2026-11-28: \"just looking\"): another frame, another speed, looping or real time are no change; the member on screen hidden or recolored, or another window, still is", async () => {
  const { signatureOf } = await import("./scene-look.ts");
  const frame = (id: string, k: number) => ({ id, type: "image", frameIndex: k, dicom: { seriesInstanceUID: "2.25.20" }, refs: { display: [`d${id}`] } });
  const member = (id: string, image: string, shown: boolean, order: "ab" | "ba" = "ab") => order === "ab"
    ? { id, type: "segmentation", referenceImage: image, sequence: "sq2", name: "heart", visible: shown, ...(shown ? {} : { visible3D: false }), segments: [{ labelValue: 1, color: [1, 0, 0, 1] }] }
    : { segments: [{ labelValue: 1, color: [1, 0, 0, 1] }], visible: shown, name: "heart", sequence: "sq2", referenceImage: image, type: "segmentation", id, ...(shown ? { visible3D: true } : { visible3D: false }) };
  const parts = {
    holds: {
      f0: frame("f0", 0), f1: frame("f1", 1),
      g0: member("g0", "f0", true), g1: member("g1", "f1", false),
      sq1: { id: "sq1", type: "sequence", items: [{ index: "0", node: "f0" }, { index: "1", node: "f1" }] },
      sq2: { id: "sq2", type: "sequence", companionOf: "sq1", items: [{ index: "0", node: "g0" }, { index: "1", node: "g1" }] },
    },
    shown: { protocol: null, nodes: {
      L: { id: "L", type: "layout", arrangement: 16 },
      V: { id: "V", type: "view", kind: "slice", layoutName: "Red", orientation: "Axial", sliceToRAS: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], fieldOfView: [300, 200, 1] },
      C: { id: "C", type: "sliceComposite", layoutName: "Red", refs: { background: ["f0"] } },
      df0: { id: "df0", type: "scalarVolumeDisplay", window: 400, level: 40 }, df1: { id: "df1", type: "scalarVolumeDisplay", window: 400, level: 40 },
      B: { id: "B", type: "sequenceBrowser", sequences: [{ sequence: "sq1", playback: true, proxy: "f0" }, { sequence: "sq2", playback: true, proxy: "g0" }], selectedItemNumber: 0, playbackRateFps: 4, playbackLooped: true },
    } },
  } as unknown as SceneParts;
  const open = [0, 1].map((v) => ({ scan: `s${v}`, display: `x${v}`, name: "CT", series: "2.25.20", volume: v, volumes: 2, label: "" }));
  const place = { ...placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], [300, 200])!.place };
  const screen = (k: number, player = { speed: 4, looped: 1, realTime: 0 }, window = 400) =>
    ({ layout: 16, views: [{ cell: "Red", background: `s${k}`, place, aspect: 1.5 }], displays: [{ display: `x${k}`, data: { window, level: 40 } }], cameras: [], players: [{ scans: ["s0", "s1"], ...player }] }) as never;
  // The segmentation nodes as a save would write them: the member on screen shown, the other as the file has it (its field
  // order different, as a member written at another time).
  const segs = (k: number, color = [1, 0, 0, 1], shown = true): [string, SceneNode][] => [
    ["g0", { ...member("g0", "f0", k === 0 && shown), segments: [{ labelValue: 1, color: k === 0 ? color : [1, 0, 0, 1] }] } as SceneNode],
    ["g1", { ...member("g1", "f1", k === 1 && shown, "ba"), segments: [{ labelValue: 1, color: k === 1 ? color : [1, 0, 0, 1] }] } as SceneNode],
  ];
  const base = signatureOf(parts, screen(0), open, segs(0));
  assertEquals(signatureOf(parts, screen(1), open, segs(1)), base, "a step to the next frame counted as a change");
  assertEquals(signatureOf(parts, screen(0, { speed: 12, looped: 0, realTime: 1 }), open, segs(0)), base, "another speed, looping or real time counted as a change");
  assert(signatureOf(parts, screen(1), open, segs(1, [0, 0, 1, 1])) !== base, "the member on screen recolored did not count");
  assert(signatureOf(parts, screen(1), open, segs(1, [1, 0, 0, 1], false)) !== base, "the member on screen hidden did not count");
  assert(signatureOf(parts, screen(1, undefined, 900), open, segs(1)) !== base, "another window did not count");
});

Deno.test("a save writes a series in time as version 1 did (step 7 piece 6, second part): a new segmentation in time a companion sequence of its members; a scene without sequence nodes gets them; a member replaced lets go of its sequence", async () => {
  const { partsWithLook } = await import("./scene-look.ts");
  const frame = (id: string, k: number) => ({ id, type: "image", frameIndex: k, dicom: { seriesInstanceUID: "2.25.20" }, refs: { display: [`d${id}`] } });
  const seg = (id: string, image: string, extra: Record<string, unknown> = {}) => ({ id, type: "segmentation", referenceImage: image, name: "ts:heart of CT", visible: true, segments: [], ...extra });
  const open = [0, 1, 2].map((v) => ({ scan: `s${v}`, display: `x${v}`, name: "CT", series: "2.25.20", volume: v, volumes: 3, label: "" }));
  const place = { ...placeFromSaved("Axial", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1], [300, 200])!.place };
  const series = (members: string[]) => ({
    indexValues: ["213", "250", "300"], times: [0.213, 0.25, 0.3], indexName: "delay after R-wave", indexUnit: "ms", indexType: "numeric", bpm: 86,
    documents: [{ series: "2.25.99", name: "ECG" }],
    companions: [{ name: "ts:heart of CT", members: members.map((m, i) => ({ index: ["213", "250", "300"][i], segmentation: m })) }],
  });
  const screen = (k: number, members: string[]) => ({ layout: 16, views: [{ cell: "Red", background: `s${k}`, place, aspect: 1.5 }], displays: [], cameras: [], players: [{ scans: ["s0", "s1", "s2"], speed: 4, looped: 1, realTime: 0, series: series(members) }] }) as never;
  const views = { L: { id: "L", type: "layout", arrangement: 16 }, C: { id: "C", type: "sliceComposite", layoutName: "Red", refs: { background: ["f0"] } } };

  // A SCENE VERSION 2 WROTE BEFORE (frames by frameIndex, no sequence nodes), with an AI result on every frame, new nodes.
  const bare = { holds: { f0: frame("f0", 0), f1: frame("f1", 1), f2: frame("f2", 2), g0: seg("g0", "f0"), g1: seg("g1", "f1"), g2: seg("g2", "f2") }, shown: { protocol: null, nodes: views } } as unknown as SceneParts;
  const keys = new Map([["G0", "g0"], ["G1", "g1"], ["G2", "g2"]]);
  const out = partsWithLook(bare, screen(1, ["G0", "G1", "G2"]), open, keys).parts;
  const h = out.holds as Record<string, Record<string, unknown>>;
  const seqs = Object.values(h).filter((n) => n.type === "sequence");
  const master = seqs.find((q) => !q.companionOf)!, comp = seqs.find((q) => q.companionOf)!;
  assertEquals([master.indexName, master.indexUnit, master.heartRateBpm, (master.items as { index: string; node: string; time: number }[]).map((it) => `${it.index}:${it.node}:${it.time}`)], ["delay after R-wave", "ms", 86, ["213:f0:0.213", "250:f1:0.25", "300:f2:0.3"]]);
  assertEquals(master.documents, [{ name: "ECG", seriesInstanceUID: "2.25.99" }]);
  assertEquals([comp.companionOf, (comp.items as { node: string }[]).map((it) => it.node)], [master.id, ["g0", "g1", "g2"]]);
  assertEquals([h.f0.sequence, h.g1.sequence], [master.id, comp.id]);
  const br = Object.values(out.shown.nodes).find((n) => n.type === "sequenceBrowser") as Record<string, unknown>;
  assertEquals([br.selectedItemNumber, (br.sequences as { sequence: string; proxy: string }[]).map((e) => `${e.sequence}>${e.proxy}`)], [1, [`${master.id}>f1`, `${comp.id}>g1`]]);
  // Version 1's shape: the member for the frame shown, the others hidden.
  assertEquals([h.g0.visible, h.g1.visible, h.g2.visible], [false, true, false]);

  // SAVED AGAIN: the same nodes, no new ones.
  const again = partsWithLook(out, screen(1, ["G0", "G1", "G2"]), open, keys).parts;
  assertEquals(Object.keys(again.holds).sort(), Object.keys(out.holds).sort());
  assertEquals(Object.values(again.shown.nodes).filter((n) => n.type === "sequenceBrowser").length, 1);

  // A NEWER RESULT ON FRAME 2 replaces g2 in its companion (version 1's joinSequence): g2 lets go of the sequence.
  const withNew = { ...out, holds: { ...out.holds, g9: seg("g9", "f2") } } as unknown as SceneParts;
  const out3 = partsWithLook(withNew, screen(2, ["G0", "G1", "G9"]), open, new Map([...keys, ["G9", "g9"]])).parts;
  const h3 = out3.holds as Record<string, Record<string, unknown>>;
  assertEquals([((h3[comp.id as string].items) as { node: string }[]).map((it) => it.node), "sequence" in h3.g2, h3.g9.sequence], [["g0", "g1", "g9"], false, comp.id]);

  // WITHOUT THE SEQUENCES MODULE (no series given), the scene's own nodes stay as they were.
  const plain = partsWithLook(bare, { ...(screen(1, []) as object), players: [] } as never, open).parts;
  assertEquals(Object.values(plain.holds).filter((n) => n.type === "sequence").length, 0);
});

Deno.test("scene look, passes of one series (stage 1, TRACKING-LIST 58): each view gets its pass back, each with its own window, and nothing is said missed (the critic of piece 3, finding 4)", () => {
  const img = (id: string, frameIndex: number, frameLabel: string) => ({ id, type: "image", frameIndex, frameLabel, dicom: { seriesInstanceUID: "1.2.3" }, refs: { display: [`d${id}`] } });
  const nodes = {
    VR: { id: "VR", type: "view", kind: "slice", layoutName: "Red" },
    VY: { id: "VY", type: "view", kind: "slice", layoutName: "Yellow" },
    C1: { id: "C1", type: "sliceComposite", layoutName: "Red", refs: { background: ["a"] } },
    C2: { id: "C2", type: "sliceComposite", layoutName: "Yellow", refs: { background: ["b"] } },
    da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 },
    db: { id: "db", type: "scalarVolumeDisplay", window: 350, level: 50 },
  };
  const parts = { holds: { a: img("a", 0, "10:09:34"), b: img("b", 2, "10:12:23") }, shown: { protocol: null, nodes } } as unknown as SceneParts;
  const open = ["10:09:34", "10:10:10", "10:12:23", "10:15:27"].map((label, v) => ({ scan: `s${v}`, display: `x${v}`, name: `CT · ${label}`, series: "1.2.3", volume: v, volumes: 4, label, timing: { kind: "acquisition" } }));
  const look = sceneLook(parts, open, new Set([3]));
  assertEquals(look.views.map((v) => [v.cell, v.background]), [["Red", "s0"], ["Yellow", "s2"]]);
  assertEquals(look.displays.map((d) => [d.display, d.patch.window, d.patch.level]).sort(), [["x0", 400, 40], ["x2", 350, 50]]);
  assertEquals(look.missed.filter((m) => /every view shows one frame/.test(m)), []);
});

Deno.test("scene look, a volume rendering (2026-12-16): version 1's transferFunction node read into the display (its points in order, held to 0 to 1), a frame's from its series' rendering, a shown rendering read as Volume where the image chose no look; written back in version 1's form, made where the scene has none, hidden when not Volume", async () => {
  const { partsWithLook, signatureOf, transferFromNode } = await import("./scene-look.ts");
  // As version 1 wrote Albula's Soft Tissue (render/demos/tf-editor.ts applyPreset at the branch v1).
  // As version 1's saved scenes hold Albula's Soft Tissue ("Beating heart with coronaries", read 2026-12-16): the light as
  // `shading`, the transfer function named by refs.transferFunction.
  const TF = { id: "tf", type: "transferFunction", name: "VR transfer function", preset: "Albula-Soft-Tissue", shading: { ambient: 0.35, diffuse: 0.7, specular: 0.05, power: 10 },
    colorStops: [{ value: -2048, rgba: [0.549, 0.251, 0.149] }, { value: 240, rgba: [0.8824, 0.6039, 0.2902] }],
    scalarOpacity: [{ value: -160, opacity: 1 }, { value: -167.01, opacity: 0 }] };
  const VR = { id: "vr", type: "volumeRenderingDisplay", visible: true, refs: { volume: ["a"], transferFunction: ["tf"] } };
  const img = { id: "a", type: "image", dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: ["da"] } };
  const parts = (nodes: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    holds: { a: { ...img, ...extra } },
    shown: { protocol: null, nodes: { L: { id: "L", type: "layout", arrangement: 16 }, da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 }, ...nodes } },
  }) as unknown as SceneParts;
  const ct = { scan: "s1", display: "x1", name: "CT", series: "2.25.10", volume: 0, volumes: 1, label: "" };
  const read = (p: SceneParts) => sceneLook(p, [ct], new Set([16])).displays[0].patch;
  const v1 = read(parts({ vr: VR, tf: TF }));
  assertEquals(v1.transferColors, [-2048, 0.549, 0.251, 0.149, 240, 0.8824, 0.6039, 0.2902]);
  assertEquals(v1.transferOpacities, [-167.01, 0, -160, 1]); // put in the order of their values
  assertEquals([v1.transferLight, v1.transferPreset, v1.look3D], [[0.35, 0.7, 0.05, 10], 0, 2]);
  // An image whose look says Off keeps Off, its curve read all the same.
  assertEquals(read(parts({ vr: VR, tf: TF }, { look3D: "off" })).look3D, 1);
  // A rendering not shown is not Volume.
  assertEquals(read(parts({ vr: { ...VR, visible: false }, tf: TF })).look3D, 0);
  // A frame of a series: its series' rendering, wherever version 1 left it.
  const seq = { holds: { a: { ...img, sequence: "q" }, b: { id: "b", type: "image", sequence: "q" } }, shown: parts({ vr: { ...VR, refs: { volume: ["b"], transferFunction: ["tf"] } }, tf: TF }).shown } as unknown as SceneParts;
  // Version 1's page named it `property`, its light as a list `shade`: read too.
  assertEquals(read(parts({ vr: { ...VR, refs: { volume: ["a"], property: ["tf"] } }, tf: { ...TF, shading: undefined, shade: [0.1, 0.9, 0.2, 10] } })).transferLight, [0.1, 0.9, 0.2, 10]);
  assertEquals(read(seq).transferColors?.length, 8);
  // Held to 0 to 1; a point that is not numbers: not read, and said.
  assertEquals(transferFromNode({ ...TF, scalarOpacity: [{ value: 0, opacity: 2 }, { value: 1, opacity: -1 }] } as unknown as SceneNode)?.opacities, [0, 1, 1, 0]);
  assertEquals(transferFromNode({ ...TF, colorStops: [{ value: "x", rgba: [0, 0, 0] }, { value: 1, rgba: [1, 1, 1] }] } as unknown as SceneNode), undefined);
  const bad = sceneLook(parts({ vr: VR, tf: { ...TF, scalarOpacity: [{ value: 0 }] } }), [ct], new Set([16]));
  assert(bad.missed.some((m) => m.includes("volume rendering")), bad.missed.join("; "));
  // Written back: a curve of its own on a scene with none, as version 1's two nodes, shown while Volume.
  const curve = { window: 400, level: 40, look3D: 2, transferColors: [0, 1, 0, 0, 100, 1, 1, 1], transferOpacities: [0, 0, 100, 0.5], transferLight: [0.1, 0.9, 0.2, 10], transferPreset: 2 };
  const plain = parts({});
  const out = partsWithLook(plain, { layout: 16, views: [], displays: [{ display: "x1", data: curve }], cameras: [] }, [ct]).parts;
  const vr = Object.values(out.shown.nodes).find((n) => n.type === "volumeRenderingDisplay") as Record<string, unknown>;
  const tf = Object.values(out.shown.nodes).find((n) => n.type === "transferFunction") as Record<string, unknown>;
  assertEquals([vr.visible, (vr.refs as Record<string, string[]>).volume[0], (vr.refs as Record<string, string[]>).transferFunction[0]], [true, "a", tf.id]);
  assertEquals(tf.colorStops, [{ value: 0, rgba: [1, 0, 0] }, { value: 100, rgba: [1, 1, 1] }]);
  assertEquals(tf.scalarOpacity, [{ value: 0, opacity: 0 }, { value: 100, opacity: 0.5 }]);
  assertEquals([tf.shading, tf.presetNumber], [{ ambient: 0.1, diffuse: 0.9, specular: 0.2, power: 10 }, 2]);
  // Read back as written.
  const back = read(out);
  assertEquals([back.transferColors, back.transferOpacities, back.transferLight, back.transferPreset, back.look3D], [curve.transferColors, curve.transferOpacities, curve.transferLight, 2, 2]);
  // Not Volume: the rendering hidden, the curve kept. The scene's own parts untouched.
  const hidden = partsWithLook(parts({ vr: VR, tf: TF }), { layout: 16, views: [], displays: [{ display: "x1", data: { ...curve, look3D: 1 } }], cameras: [] }, [ct]).parts;
  assertEquals(hidden.shown.nodes.vr.visible, false);
  assertEquals(VR.visible, true);
  // A scan with no curve of its own and no rendering in the scene: nothing added, the scene unchanged for the colored button.
  const none = { layout: 16, views: [], displays: [{ display: "x1", data: { window: 400, level: 40, look3D: 2 } }], cameras: [] };
  assertEquals(Object.values(partsWithLook(plain, none, [ct]).parts.shown.nodes).filter((n) => n.type === "transferFunction").length, 0);
  // VERSION 1'S SCENE OPENED AND SAVED UNCHANGED: the same scene, its rendering and curve as they were (the colored button
  // does not light).
  const v1parts = parts({ vr: VR, tf: { ...TF, scalarOpacity: [{ value: -167.01, opacity: 0 }, { value: -160, opacity: 1 }] } });
  const asOpened = sceneLook(v1parts, [ct], new Set([16])).displays[0].patch;
  const sameScreen = { layout: 16, views: [], displays: [{ display: "x1", data: { window: 400, level: 40, ...asOpened } }], cameras: [] };
  assertEquals(partsWithLook(v1parts, sameScreen, [ct]).parts.shown.nodes.tf, v1parts.shown.nodes.tf);
  // A curve changed on a version 1 scene: its preset's name goes (it no longer is that preset), the rest of the node stays.
  const changed = partsWithLook(v1parts, { ...sameScreen, displays: [{ display: "x1", data: { ...sameScreen.displays[0].data, transferOpacities: [-167.01, 0, -100, 1] } }] }, [ct]).parts.shown.nodes.tf;
  assertEquals(["preset" in changed, changed.name, changed.scalarOpacity], [false, "VR transfer function", [{ value: -167.01, opacity: 0 }, { value: -100, opacity: 1 }]]);
  // A new curve is a change for the colored button.
  assert(signatureOf(plain, none, [ct]) !== signatureOf(plain, { ...none, displays: [{ display: "x1", data: curve }] }, [ct]));
  // A CURVE PUT BACK TO ITS START (Reset on a curve of no preset: the display's lists emptied; compliance check 2026-12-16,
  // finding 3): the scene's curve and light taken away, so it is read back as the start, not as the curve reset; a change
  // for the colored button. A curve the scene holds that cannot be read is left as it was.
  const reset = { ...sameScreen, displays: [{ display: "x1", data: { window: 400, level: 40, look3D: 2, ...NO_CURVE, ...NOTHING_LEFT_OUT } }] };
  const wiped = partsWithLook(v1parts, reset, [ct]).parts;
  const wtf = wiped.shown.nodes.tf as Record<string, unknown>;
  assertEquals([wtf.colorStops, wtf.scalarOpacity, "shading" in wtf, "preset" in wtf, wtf.name], [[], [], false, false, "VR transfer function"]);
  const again = read(wiped);
  assertEquals([again.transferColors, again.transferOpacities, again.transferLight, again.transferPreset, again.look3D], [[], [], [], 0, 2]);
  assert(signatureOf(v1parts, sameScreen, [ct]) !== signatureOf(v1parts, reset, [ct]));
  // VERSION 1'S RENDERING SHOWN UNDER SOLID (a series' colorized look, "Beating heart with coronaries"; finding 7): read as
  // Solid, and saved unchanged it stays shown; Off hides it.
  const solidParts = parts({ vr: { ...VR, colorize: true }, tf: v1parts.shown.nodes.tf }, { look3D: "solid" });
  const asSolid = sceneLook(solidParts, [ct], new Set([16])).displays[0].patch;
  assertEquals(asSolid.look3D, 3);
  const solidScreen = { ...sameScreen, displays: [{ display: "x1", data: { window: 400, level: 40, ...asSolid } }] };
  assertEquals(partsWithLook(solidParts, solidScreen, [ct]).parts.shown.nodes.vr, solidParts.shown.nodes.vr);
  assertEquals(partsWithLook(solidParts, { ...solidScreen, displays: [{ display: "x1", data: { ...solidScreen.displays[0].data, look3D: 1 } }] }, [ct]).parts.shown.nodes.vr.visible, false);
  const unreadable = parts({ vr: VR, tf: { ...TF, scalarOpacity: [{ value: 0 }] } });
  assertEquals(partsWithLook(unreadable, reset, [ct]).parts.shown.nodes.tf, unreadable.shown.nodes.tf);
});

Deno.test("scene look: what is left out of a scan's projection read from its image (leaveOut: on, choice, set, grow), each 0 where absent or not a whole number (2026-12-16)", async () => {
  const { leaveOutOf } = await import("./scene-look.ts");
  assertEquals(leaveOutOf({ id: "i", type: "image" }), { leaveOut: 0, leaveOutChoice: 0, leaveOutSet: 0, leaveOutGrow: 0 });
  assertEquals(leaveOutOf({ id: "i", type: "image", leaveOut: { on: 1, choice: 3, set: 268435458, grow: 1 } }), { leaveOut: 1, leaveOutChoice: 3, leaveOutSet: 268435458, leaveOutGrow: 1 });
  assertEquals(leaveOutOf({ id: "i", type: "image", leaveOut: { on: 2, choice: -1, set: 1.5, grow: "x" } }), { leaveOut: 0, leaveOutChoice: 0, leaveOutSet: 0, leaveOutGrow: 0 });
});

Deno.test("scene look, what is left out of a projection (Ron, 2026-12-16: \"make the scene keep the organ uptake choice\"): written on the image when it differs, read back the same; nothing left out and nothing on the image: untouched; the change signature sees it", async () => {
  const { partsWithLook, signatureOf } = await import("./scene-look.ts");
  const img = { id: "a", type: "image", dicom: { seriesInstanceUID: "2.25.10" }, refs: { display: ["da"] } };
  const parts = { holds: { a: img }, shown: { protocol: null, nodes: { L: { id: "L", type: "layout", arrangement: 16 }, da: { id: "da", type: "scalarVolumeDisplay", window: 400, level: 40 } } } } as unknown as SceneParts;
  const pet = { scan: "s1", display: "x1", name: "PET", series: "2.25.10", volume: 0, volumes: 1, label: "" };
  const screen = (lo: Record<string, number>) => ({ layout: 16, views: [], displays: [{ display: "x1", data: { window: 400, level: 40, look3D: 4, ...lo } }], cameras: [] });
  const none = { leaveOut: 0, leaveOutChoice: 0, leaveOutSet: 0, leaveOutGrow: 0 };
  assertEquals((partsWithLook(parts, screen(none), [pet]).parts.holds.a as Record<string, unknown>).leaveOut, undefined, "nothing left out: not written");
  const chosen = { leaveOut: 1, leaveOutChoice: 3, leaveOutSet: 268435458, leaveOutGrow: 1 };
  const saved = partsWithLook(parts, screen(chosen), [pet]).parts;
  assertEquals((saved.holds.a as Record<string, unknown>).leaveOut, { on: 1, choice: 3, set: 268435458, grow: 1 });
  assertEquals("leaveOut" in (parts.holds.a as Record<string, unknown>), false, "the scene's own image untouched");
  const back = sceneLook(saved, [pet], new Set([16])).displays[0].patch;
  assertEquals([back.leaveOut, back.leaveOutChoice, back.leaveOutSet, back.leaveOutGrow], [1, 3, 268435458, 1]);
  assert(signatureOf(parts, screen(chosen), [pet]) !== signatureOf(parts, screen(none), [pet]), "a change");
});
