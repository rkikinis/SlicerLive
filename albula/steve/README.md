# Steve Pieper's files, copied unchanged

Copied on 2026-11-11 from `pieper/SlicerLive` main, commit `3f1b1813b5bbe32fddb11a6fc8cc03a3d7573902` (2026-11-02,
"docs: verify the AIMI SEG path against an independent decode"), with `git show <commit>:<path>`, keeping his folder
layout so his relative imports work as written. Ron, 2026-11-11: "A, use Steve's own scene class".

What is here: his scene class (`render/livescene.ts`) and every file it imports (`deno info`), and his slice renderer
(`render/slice-renderer.ts`) with what it imports. Added 2026-11-18 from the same commit, for the 3D view (step 4 part 5):
his slice shown as a plane in 3D (`render/slice-plane-field.ts`) and his port of Slicer's 3D camera and its mouse
(`render/vtk-camera.ts`, `render/vtk-interactor.ts`); they import only files already here. Added 2026-11-19 from the same commit, for scenes (step 5): his hanging protocols
(`logic/hanging-protocol.ts`, no imports), the presentation part of a scene (Ron, 11-12: "two parts at step 5"). Added
2026-12-16 from the same commit, for a PET scan's SUV (PET-CT-PLAN.md piece 1; used by `albula/scenes/shared/suv.ts`): his
SUV from the DICOM header (`logic/pet/suv.ts`, no imports; identical to the repository's own `logic/pet/suv.ts`). His 3D renderer
(`render/scene-renderer.ts`, 1159 lines, sha256 `3a03b925e38eddaa45510727910cf6b773388a3f52959eb801a9bee21f1a2391`) is
used through Albula's marked copy, `albula/core/scene-renderer.ts` (one line adjusted for version 2's type check; since
2026-11-18, night, version 1's slices in 3D, gradient background and pick carried into it: his slice plane in 3D,
`render/slice-plane-field.ts`, is kept here unchanged but no longer used), and is
not kept here: the build type-checks every file here, and his line does not pass. `core/slice-renderer-copy.test.ts`
rebuilds his file from the copy and compares it with the commit. NEVER EDIT THESE FILES. What his scene lacks is added in our own layer,
`albula/core/`. To take his later work: copy the same paths again from a newer commit, change the commit and the table
here, run the tests. `albula/steve-unchanged.test.ts` compares every file below with the commit.

| file | lines | sha256 |
|---|---|---|
| `logic/hanging-protocol.ts` | 203 | `25d641ab576e826423f4783289138a1708103a034a0ae63fc892b288ec6ebfbe` |
| `logic/pet/suv.ts` | 370 | `6722200b5ff2985d859916b2fe7e0f7d4342b5063f798be16e1c6007584f99b0` |
| `logic/transforms.ts` | 77 | `5cbe80a9958ffeaebd94a4dfdb2cc13a0440622483d505ac7aac8f853cf03d37` |
| `render/bake.ts` | 221 | `331830eadc9abe5e8b74396e810c4540a87f01382cd36959a60f59b8aa6657a7` |
| `render/capsule-field.ts` | 177 | `6a3e39922389b01151fa9b64ec676584d344c39eddc1f2c38f4700b30f5ba592` |
| `render/device.ts` | 40 | `d7812e79d994882fa97a948746af8f2c577cedb56f94d50198c17775df63e016` |
| `render/fiducial-field.ts` | 209 | `e58a896b71a9ca91fdddbf5cbb7026b7e1ae63765432126c338d0af909364c29` |
| `render/fields.ts` | 997 | `28b32b785eca65d8ac8ac09788842fdcd24449cce930fd71290491496c89c40b` |
| `render/liveops.ts` | 143 | `c5a64993fd774c73762a2fc02e516ca7fe4f8276bbafb24ec6e10e020eb19a88` |
| `render/livescene.ts` | 1071 | `7e0567555124367c816bd705ad9eac24b4ad5769ba764142d8504102ed9b7667` |
| `render/mat4.ts` | 217 | `b37d5ef65c1618ee7a28bf1c185b3e52be55aaef2832312f861452d3d3d65a0d` |
| `render/mrson.ts` | 170 | `dc20abe86642c5c555336db5aefd8d0debe10d9ab09d57f75a932433d98de32d` |
| `render/roi-box-field.ts` | 106 | `c4ec8ea1f079967980f09f5a46d6692b3e6c97a5606c08f241ff40b8dc8e561a` |
| `render/scene-volume.ts` | 177 | `e6aef796139c226977e02987600d93f820f2a5a80beb9d6d0acdbbd0e46a66fc` |
| `render/slice-renderer.ts` | 861 | `f89f2b12ee86156c43164efd63dae2d1f37611ebeb43e73e701ef9e7972bcf7f` |
| `render/slice-plane-field.ts` | 116 | `a907be6c54ae86a26bf7ac2d55f8af185643e6e0fa0bf49eb7df6ab36e390d22` |
| `render/vtk-camera.ts` | 193 | `bd70547f051cbc24c852bc1b58c06ad963ea2e6465b974678b363e6cb88bf34a` |
| `render/vtk-interactor.ts` | 149 | `043b419577bf75c6cc959845dab072180fc05ed20276da9caf1e60ecefcc0a5c` |
| `render/zarr.ts` | 137 | `dc747e9148509e66d2d0330bfb37fa316c404dd40bf95b354652ba951fb0e5a7` |
