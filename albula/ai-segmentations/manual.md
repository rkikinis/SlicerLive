# AI segmentations

Finds the structures in a scan (organs, vessels, bones) with a trained network, and opens them in **Segmentations**.

## Segment a scan

1. Open the scan (Load / Save).
2. Open **AI segmentations**. The scan in view is already chosen.
3. Check the **Network**. It is chosen for the kind of scan: TotalSegmentator for a CT, its MR network for an MR. After
   that, the panel remembers the last network you chose for that kind of scan.
4. Press **Segment**.

The button becomes a bar: what is being done, how far, and the time so far. A line at the top of the 3D view says that it
runs, with its own **Stop**. You can go elsewhere in Albula. When it is
done, the result opens by itself and a notice says how many structures were found, with **Save to DICOM**, **Show** (to go
to Segmentations) and **Later**.

To stop a run, press **Stop** beside the bar. The scan stays as it was.

## A series in time

A scan of several volumes in time, such as the five phases of a gated heart CT, shows a **Frames** row: **This frame** runs
the network on the frame shown; **Every frame** runs it on each frame of the series, one after another, with one bar
("frame 2 of 5"). For the phases of a heartbeat Every frame is chosen when you open the panel; for any other series (a
diffusion scan, a resting-state fMRI, a bolus) This frame is. The results are named after the series, without the frame, and join one
segmentation in time: the Scenes list shows it once, "(5 frames · 250 ms)", and each frame draws its own, colored and
grouped (its folded rows in Segmentations) as the frame before. Stop stops the run
going and those waiting; the frames already done stay. Running the network again on a frame puts the new result in that
frame's place; the earlier one stays open as a segmentation of its own, drawn on every frame, until you remove it.
**Save** keeps them that way: the scene opens them again as one segmentation in time, and the earlier one as a
segmentation of its own.

## Choosing a network

Click the network's name to see the list. Type to narrow it: part of a name (`lung`, `heart`, `total`) is enough. Hold the
pointer over a network to read what it finds, where the server describes it.

Each network finds its own list of structures, and is made for one kind of scan: **About this network…** (under Advanced)
says which kind, and how many structures it finds.

**Browse…**, beside the network, lists every network in a table: the kind of scan it is made for, the body regions its
structures lie in (read from their names, not said by the network's makers), how many structures, its family, whether it
runs on this computer now or downloads first, the longest it took to compute here, and its paper. The chips at the
top narrow the list (within a row any chosen value, across rows all); the box narrows it by a network's name, its family or
any structure's name (`liver`, `aorta`). **Use** chooses a network and closes the table. Tick several and **Run the
ticked** runs them one after another on the scan in view, or on every frame when Every frame is chosen. One that does not
finish leaves the others to run; **Stop** stops the one running and those waiting.

### Coronary arteries

On a CT angiogram of the heart, choose `dkfz:175_coronaries`, by the German Cancer Research Center (DKFZ). It needs no
license key; it is free for non-commercial use only, and Albula shows its terms when you press Segment. It learned from
1000 CT angiograms (ImageCAS).

It draws the arteries much wider than they are: on the one heart measured with Albula, its result held more than twice the
volume of TotalSegmentator's, much of it fat around the vessels. It also draws small vessels that may be veins. Use it to
see the course of the vessels, never to measure them.

If it is not in your list, Albula did not start the segmentation program itself (on Windows, or where haversack was already
running). Quit every Albula, quit that haversack, and start Albula again; on Windows it is not offered yet.

## The first time takes longer

AI segmentations runs on this computer. Two things take longer the first time, and only the first time:

- The first time Albula starts, it gets the segmentation program ready.
- The first time a network is used, its model files are downloaded. The bar says so: "Model files (first time only)".

Some of TotalSegmentator's networks (the heart chambers in high resolution, the coronary arteries, and a few more) are
given only to holders of its license (totalsegmentator.com). Albula says so when their model files are not on this
computer; whoever looks after the computer can put them there with the license.

After that, no internet is needed. The scans never leave this computer.

## What a result is

A network looks at the scan on a grid of its own, often coarser than the scan's. Its result is brought onto the scan's
grid smoothly: the edges fall between the network's voxels, not along them, so a result looks smooth on a finely sampled
scan too (on a scan of thick slices, it stays as coarse as the slices). Measurements (volumes, distances) are of that
result.

In 3D every segmentation is drawn the same way, its edges rounded off. Small structures (a lymph node, a rib) keep their
true size: where rounding off would make one smaller, it is drawn voxel by voxel instead, with rougher edges.

A result is named after the network and the scan, for example `ts.v2:lung_vessels of CT CTPA (40% ASIR)`. It is open, not
saved yet, and the **Scene** button at the top turns yellow.

## Saving a result

- **Save** (in the Scene menu; the keyboard shortcut is ⌘S on a Mac, Ctrl+S on Windows and Linux) writes every result
  not saved yet into the database its scan is in, under that scan, then saves the scene. Nothing is asked.
- **Save to DICOM** writes one result alone: in the notice when it arrives, or in its **⋯** in Segmentations.
- A name already used under that scan gets "(2)".
- A result on a scan opened from a file (NRRD, NIfTI; not from a database): the save first offers to put the scan into a
  database (**Save the scan, then the rest**). A window asks whose scan it is: the patient (the scans already open give
  it, so the scan joins their scene), the study, the kind of scan, and the database when there is more than one. Then the
  scan, the result and the scene are saved, in that order. **Save the scene without it** leaves the scan and its result
  on screen, not saved. A scan whose slices are tilted (as with a gantry tilt) cannot go into a database as it is; the
  card says so before anything is asked.
- If a result cannot be written, a card says why (a full disk, a missing image, too little memory). The
  scene is not saved either, and nothing on screen is lost; **Don't save it** saves the scene without that result, which
  stays on screen, not saved.
- **Save as file…** (in a result's **⋯** in Segmentations, or in Load / Save's list) opens the system's Save panel: you
  choose the name, the folder or disk, and the format: .seg.nrrd (3D Slicer opens it; "Packed (smaller)" makes it
  smaller) or its surfaces as STL or OBJ (for a 3D printer, "Closed, for 3D printing" ticked). It starts in your Downloads
  folder. While it is written, **Cancel** stops it and leaves no file behind. It is a way out when the database's disk is
  full. (On a computer where Albula has no Save panel yet, it saves in your Downloads folder.)
- **Close scene** (⌘W or Ctrl+W) asks first while a result is not saved, and says that closing anyway loses it.
  **Restart now** in Settings asks too, and offers to save first.

## Advanced

- **Field of view.** On a CT, the network looks only at the body and 20 mm around it: faster, and nothing of the body is
  left out. Choose 5 mm, or the whole scan, if you need to. The four lymph node networks (`lnq:`) look only **where
  these nodes lie**, found from the organs around them: faster, and the same result there. Nothing outside is marked. If
  those organs are not all in the scan, or the network that finds them (`ts.v2:total_fast`) was never run on this
  computer, the whole body is looked at. The notice at the end says which. To look at the whole body, choose **The body
  + 5 mm**. (Not on Windows yet: there the whole body is always looked at.)
- **This session.** Every run of this session: those still going, and those that ended. A finished one can be opened again
  with **Open** (the result is kept until Albula quits).
- **About this network…** Who made the network, its paper, its project page and its terms of use.

## Terms of use

Some networks are free only for academic use, or only for non-commercial use. Albula shows their terms when you press Segment, once a
session. For the few networks whose results themselves may not be used commercially, the terms are shown every time.

## When Segment is not offered

A line in its place says why, and what to do. For example: the segmentation program is still getting ready (wait); or it
is not running (the line gives the command that starts it).

## Who made it

The networks are their makers' (About this network…). The segmentation server is **haversack**, by Michael Halle. Most
networks offered are trained with **nnU-Net** (Isensee et al., Nature Methods 2021). **TotalSegmentator** is by Wasserthal
et al., University Hospital Basel. **dkfz:175_coronaries** is by the Division of Medical Image Computing, German Cancer
Research Center (DKFZ), trained on ImageCAS (Zeng et al., Computerized Medical Imaging and Graphics 2023).
