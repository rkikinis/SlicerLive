# Segmentations

Shows what the AI models and people have segmented on the open scans, each structure once, as an anatomy tree.

## Show a set at once

**Show** sets every structure in one click:

- **Tumor follow-up**: the lymph nodes, with structures to find your way by: the bronchi, the spine and its muscles, the
  heart and large vessels, the kidneys, the hip bones and femurs. The rest (lungs, lung vessels, rib cage, shoulder
  blades, the digestive organs) is hidden.
- **All structures**.
- **Nothing**.

## Each structure once

**All structures** lists every structure of every open segmentation once, whichever model, acquisition or study made it.
Its eye shows or hides it everywhere, and brings it back from a segmentation that is hidden (that structure alone). The
number beside a group counts its structures.

**2D** and **3D** at the end of each row show the structure in the slices and in the 3D views, each on its own. Lit is
shown there, unlit is not; on a group, half-lit means some of what is under it is shown there and some is not. A click on
a group acts on every structure under it; a click on a structure acts on it in every segmentation that has it, in both
rows of Two Studies too. The eye and the two agree: with the eye closed both are unlit; turning either on opens the eye;
turning off the last one closes the eye, and the eye then gives back what was shown. A structure switched into the
slices from a segmentation shown in 3D only comes into the slices alone; the rest of that segmentation stays out of them.
**Tumor follow-up** puts each structure back where its segmentation is shown; **All structures** and **Nothing** open
or close the eyes and keep each structure's 2D and 3D.

Point at a structure in a view: the data probe, bottom left, gives its volume. For a structure in several pieces, as the
lymph nodes of one region, it gives the piece under the pointer first: "this piece 2.4 mL · all 41.0 mL".

## One segmentation at a time

Folded below, **Segmentations** lists each segmentation. To compare two results on the same scan, click one's eye off and
the other's on: each comes back where it was shown, in the slices, in 3D or both; one that a scene had saved hidden comes
back in 3D (lymph nodes in the slices too). An eye with a ring for its pupil means one of the two; ⋯ adds the other
(**Show in 3D too**, **Show in the slices too**).

One made on every frame of a series in time (the phases of a heartbeat) is one row; its second line says what made it, how
many frames have one, and the frame on screen: "5 frames · 213 ms", or "2 of 5 frames". Its eye, see-through, colors and
name hold for every frame; Save to DICOM saves every frame not saved yet; Save as file… writes the one on screen.

Choose one to see its own structures, with see-through (◐), its
colors and the folding of its groups. A click on a color, here or in **All structures** (there it changes that structure
in every segmentation that has it), opens a box of Albula's colors beside it, the color now marked and the LNQ lymph
nodes' blue first; a click on one gives it, and Escape or a click elsewhere (in a view too) leaves the color as it was.
**Other colors…** at the bottom of the box opens your computer's own color chooser, for any color. From the keyboard:
Tab to the color, Return or the space bar opens the box, the arrow keys move among the colors, Return gives one, Tab
reaches Other colors…, and the focus comes back to the color.

## When a segmentation opens

Opened from its file, a segmentation is shown in 3D only; the lymph nodes are also shown in the slices. A scene opens as
it was saved, each structure's 2D and 3D included; a scene saved before these existed opens as it always did.

It opens on the scan it was drawn on, voxel for voxel. A DICOM segmentation whose voxels do not lie on that scan's (made
on a grid of its own: finer, coarser, turned or shifted) is not opened: the notice names the scan and says why. Albula
does not move a segmentation's voxels. A .seg.nrrd file is held to the same rule. On a CT taken with a tilted gantry, or
with slices not evenly spaced, a segmentation saved in a database opens where it was drawn: Albula reads where the scan's
own files put each slice.

On a scan of several volumes (the phases of a CT, the passes of the table), a segmentation from the database opens on
the volume its file names, which the Database window opens again if it was closed (with the series' other closed
volumes; the volumes open already are not read again). Where the file names images that
several volumes hold alike (a multi-frame scan, when the file gives no frame numbers), it opens on the first of them and
the notice says so; if that volume's voxels do not fit it, the others are tried.
