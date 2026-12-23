# Volume Rendering

Shows a scan in the 3D view see-through: each value of the scan gets a color and an opacity, from a preset, and you can
change both by hand. This is called the scan's transfer function.

## Showing a scan

Choose **Volume** under the scan in Scenes › In 3D, or open **Volume Rendering**, choose the scan under **Volume** and
press **Show in 3D**. A PET scan's Volume in Scenes is the brightest value along each line of sight instead (see the
Scenes page); Show in 3D here draws a PET scan with a transfer function like any other.

A CT starts with **Soft Tissue (flesh)**: the skin and everything inside it, in warm flesh colors. Any other scan starts
with a gray ramp from its own window and level: clear below a quarter of the window, a little solid in its middle, mostly
solid at its top. While a scan is shown this way its segmentations are not drawn in 3D; choose **Solid** in Scenes to see
them.

## Presets

**Preset** lists 3D Slicer's CT presets (CT Bone, CT AAA, CT Lung, CT Muscle and the others) and Albula's Soft Tissue.
Each brings its own colors, opacities and lighting. These presets are written for CT values (Hounsfield units); on an MR
they may show nothing.

**Review presets…** beside the list shows every preset as a small picture of this scan, drawn at the 3D view's angle now;
a click on one uses it. The scan is shown in 3D first if it was not. Nothing changes until a picture is clicked.

**Shift** slides the whole transfer function along the values, colors and opacity together: to the right, fewer values
show; to the left, more.

## Advanced

- **Colors** slides the colors alone; the opacity stays where it is.
- **Opacity** pushes the whole opacity curve up or down. A point at zero stays at zero. Moving it past the top and back
  gives the curve back, until you edit it another way.
- **Lighting**: **Matte**, **Standard** and **Glossy** set the four sliders below them. **Ambient** is brightness
  everywhere, **Diffuse** the light falling on surfaces, **Specular** the highlight and **Shininess** how small it is. A
  line warns when the settings leave nothing brighter than a certain level.
- **Scalar opacity**: the opacity curve over the colors of the scan's values. Click on empty space to add a point, drag a
  point to move it (it stops at its neighbors), double-click a point to remove it (two always stay). The bar under the
  curve zooms into part of it: drag its handles, drag the bar to move along, double-click it to show everything.
- **Reset to preset** puts back the preset's own curve and lighting, undoing every edit.

Every change is kept in the session's record; a slider or a point dragged is one line. Nothing changes the scan's
values: this is only how the scan is drawn.

## Saving

The transfer function of each scan is kept with the scene when it is saved, and comes back when the scene is opened.

## Not available yet

- **Colorized volume**: the scan see-through, tinted by its segmentation.
