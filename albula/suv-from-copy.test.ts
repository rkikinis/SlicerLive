// A PET SCAN'S SUV FROM ITS COPY, THE WHOLE WAY (2026-12-16; PET-CT-PLAN.md piece 1, minimal; the nightly critic of
// 2026-12-15, finding 3): the core's reader hands over what the copy keeps of the files' header (core/zarr-copy.ts `kept`),
// the Scenes module's adapter turns it into Steve's fields and his code gives the factor (scenes/shared/suv.ts). On the
// PSMA study's PET in the databases (read only): 7.892067793757008e-4, as PET-CT-PLAN.md records it; a CT has no SUV, said.

import { assert, assertEquals } from "./core/testing.testing.ts";
import { copyOf } from "./core/testing.testing.ts";
import { readCopyVolume } from "./core/zarr-copy.ts";
import { suvOf, suvReading } from "./scenes/shared/suv.ts";

/** The PSMA study's PET (227 slices, GE Discovery 690, BQML). */
const PSMA_PET = { database: "SlicerAlbulaMain", series: "1.3.6.1.4.1.14519.5.2.1.264526559943750375463868001212130656582" };

Deno.test("SUV from the copy: the PSMA PET's kept header, all 227 slices with their own times, gives 7.892067793757008e-4", async () => {
  const v = await readCopyVolume(await copyOf(PSMA_PET.database, PSMA_PET.series), 0);
  assert(v.kept, "the copy's header was not handed over");
  assertEquals([v.kept.tags.Modality, v.kept.tags.Units, v.kept.slices.length], ["PT", "BQML", 227]);
  const r = suvOf(v.kept);
  assert("factor" in r, JSON.stringify(r));
  assert(Math.abs(r.factor / 7.892067793757008e-4 - 1) < 1e-9, String(r.factor));
});

Deno.test("SUV in the readout (PET-CT-PLAN.md piece 4): the PSMA PET's hottest voxel, 83,931.69 Bq/mL, reads 66.24 SUV (body weight), its value times the factor", async () => {
  const v = await readCopyVolume(await copyOf(PSMA_PET.database, PSMA_PET.series), 0);
  const r = suvOf(v.kept);
  assert("factor" in r, JSON.stringify(r));
  let hot = -Infinity;
  for (let i = 0; i < v.voxels.length; i++) if (v.voxels[i] > hot) hot = v.voxels[i];
  assert(Math.abs(hot - 83931.69) < 0.01, String(hot));
  assertEquals(suvReading(hot * r.factor), "66.24 SUV (body weight)");
  assertEquals(suvReading(0), "0.00 SUV (body weight)");
});
