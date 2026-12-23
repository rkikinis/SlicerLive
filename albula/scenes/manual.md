# Scenes

Lists what is open, puts each scan in the views you choose, and keeps an arrangement as a scene to open again.

## What is open

**In this scene** lists every scan and segmentation open now. The small buttons beside a scan (**R**, **Y**, **G**, and in
layouts of two rows **R+**, **Y+**, **G+**, **S**, **S+**) show it in that view. **⋯** holds Rename and Remove from scene.

Under each scan, **In 3D** says what it shows in the 3D view: **Off**, **Volume** or **Solid** (the anatomy of its
segmentations as solid shapes).

A saved scene is in the list above. A click chooses it, **space** shows what it holds and its versions, **return** opens it.

## A PET scan in 3D: where the segmentations lie in the uptake

**Volume** on a PET scan shows the brightest value along each line of sight, a maximum intensity projection, as 3D
Slicer's Volume Rendering draws it with its technique "Maximum Intensity Projection". It is drawn in inverted gray: dark
where the uptake is high, white at SUV 0 and black at SUV 5 and above (SUV by body weight, from the scan's own header:
weight, dose, injection and scan times). A scan whose header does not give SUV is drawn from 0 to its 99.9th percentile,
in its own units, and the warnings (the triangle in the top bar) say why, for example "No SUV: the scan does not record
the patient's weight". The tooltip of **Volume** says which. In the slice views a PET with SUV shows its window and level
in SUV (bottom left, "W:5.0 L:2.5 SUV"), and the data probe adds a line below the values: "4.21 SUV (body weight)". A
PET without SUV (a NAC scan, or one without the patient's weight) shows its own unit instead ("W:30000 L:15000 Bq/mL"),
and the probe's line says why, dimmed. The window and level in Volumes are still in the scan's own values. The scan's segmentations shown in 3D are drawn in front of
the projection, always whole, so each lesion is seen where it lies on the uptake, even inside or behind a bright organ. A
see-through lesion (◐ in Segmentations) tints the projection behind it. (3D Slicer darkens a structure behind a bright
spot; Albula does not, so no lesion is hidden.)

**Organ uptake**, under a PET's In 3D while it shows Volume, leaves out of the projection the organs that take up the tracer
in everyone (Some left out), so the uptake that remains stands out; All shown brings them back. Under **Which organs**: the
tracer (read from the PET's header, or chosen when the header does not say), an eye for each organ (the guideline's
reference organs marked), the margin around each organ in the PET's voxels, and what cannot be left out. The organs come from
TotalSegmentator's result on the CT of the same study, which must be open (set the CT's In 3D to Off, so its organs are not
drawn in front). A left-out organ keeps a gray outline, and the 3D view says what is left out. Only the projection changes:
the PET's values, its SUV and the slice views stay as they are. A lesion inside a left-out organ is hidden with it unless it
is segmented. With the bladder left out, its margin stops at the prostate, and the prostate bed beside it is hard to read. For a PSMA tracer, faint uptake (below SUV 4) is left out too out to 6 PET voxels beyond the
organs, since the PET's blur and the bowel's movement spread their uptake beyond TotalSegmentator's outline; brighter spots,
such as lesions, stay. Around a bright organ, such as a kidney, the PET spreads its uptake 1 to 1.5 cm further; out to 8 PET voxels, uptake no
brighter than that predicted spread (the organ's own uptake, blurred) is left out too, and a spot clearly brighter stays.
A saved scene keeps the choice.

Turn the view to see where the lesions lie among the bright spots from another side. The slices shown in 3D hide what is behind them, as in 3D Slicer;
switch them off in 3D to see the whole projection. While a projection is drawn, the 3D view is drawn on white, whatever
background its settings choose (black ink is not seen on black); the background chosen comes back when it is switched off.
On scans of other kinds, Volume shows the scan itself see-through, from a preset: a CT in flesh colors, any other scan
as a gray ramp from its window and level. Its presets, colors, opacity and lighting are set in Volume Rendering.

## Compare two studies

The layout **Two Studies** (the layout button at the right end of the toolbar) has two rows, one study in each: a scout,
a 3D view, and an axial, a coronal and a sagittal view.

1. Choose **Two Studies**.
2. In **Load / Save**, open **Database…**, tick a study's scout and its scan, and press **Load**.
3. Tick the other study's scout and scan, and press **Load and close**.

The first study fills a row. The second goes into the empty row, and the newer study is put on top. A saved scene opens in
the order it was saved in.

### Fewer views: Two Studies, Simple

The button right after the layout button switches to **Two Studies, Simple**: in each row a 3D view and an axial view,
twice as wide. The slice view's orientation menu turns it to another plane; that view is the axial view of Two Studies
too, so it comes back turned. The same button switches back.

The scout, coronal and sagittal views are only hidden and come back as they were. What is opened, chosen with Link slice
views on, or switched with Overlap in the simple layout goes to them too, and Shift with a move moves their slices as well.
Link views stays on across the switch. A scene saved in either layout keeps all the views, with what is drawn over them.
Opening a scene turns Link views off: line the rows up again and turn it on.

### The line over each row

It says which study the row shows: its date, how many days later or earlier it is than the other row's, the acquisition
times, and the study's name from the scanner.

### The scout and its bars

Each bar on a scout is one acquisition's stretch of the body. A click on a bar shows that acquisition in the row's views.
Where two acquisitions overlap, the bar is darker.

- **Bars** (bottom right of the scout) hides or shows the bars.
- **Relative times** counts each acquisition's time from the first of its series, instead of the clock, in both rows. The
  injection time is not known, so these are not times after the injection.

When a scout series holds a picture from the front and one from the side, the one from the front is shown.

### Where two acquisitions overlap

A chest and an abdomen scanned seconds apart share a stretch of the body. Albula shows them as one scan, and in the shared
stretch one of the two. **Overlap**, top right of a view that shows the shared stretch, names the one shown by its scan
time. A click shows the other one there, in every view of that series. It works in every layout.

### Segmentations

A segmentation opened while the layout is Two Studies is drawn in the 3D view of its study's row, not in the slice views.
In **Segmentations**, the eye beside it then reads "Showing in 3D only". With **Link rows** on, hiding a structure, making
it see-through or coloring it does the same in the other study's segmentation by the same network.
