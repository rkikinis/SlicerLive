// THE TWO LINK SWITCHES IN THE TOOLBAR (Ron, 2026-12-12: the proposal mockups/comparing-two-studies-2026-12-12.html, "Link
// views and Link segmentations in the toolbar after the layout button, each also kept in its module", approved; "yes, build
// the linking switches"). Page code. Right after the layout button, as pictures with tooltips like their neighbors
// (MODULE-DESIGN-RULES, "Pictures with tooltips, as Slicer"); shown only while the layout has two rows or more. Link views
// is the views' (views.ts linkViews); Link segmentations' state is the core's (core/links.ts), the same switch the
// Segmentations module shows.

import type { AppShell } from "../frame/frame.ts";
import { iconHtml } from "../frame/pictures.ts";
import { linkSegmentations, onLinkSegmentations, setLinkSegmentations } from "../links.ts";
import type { Views } from "./views.ts";

// THE PICTURES (Ron, 2026-12-12: "They don't fit the visual language that Wendy is using. Check out the link slice viewer
// icon in slicer"): Slicer's view bar shows its chain, linked or broken, by the state (qMRMLSliceControllerWidget.cxx:891-900,
// LinkOn.png and LinkOff.png); here her pair of the same, SlicerLink and SlicerUnlink. Link views is the chain alone, as
// Slicer's; Link segmentations is her segmentation picture with the chain, so the two switches are told apart.
// Then Ron chose her toggle picture for both (2026-12-12, from her repository's link pictures: "I like SlicerToggleLink"):
// one picture, the state shown by the button pressed (aria-pressed), as the other toggles.
const chain = (_on: boolean) => iconHtml("toggleLink");
const seg = () => iconHtml("segmentation");

/** Puts the two switches after `after` (the layout button's host) in the toolbar. */
export function mountLinkSwitches(shell: AppShell, views: Views, after: Element): void {
  const host = document.createElement("div");
  host.className = "sl-link-switches";
  const make = () => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sl-tool sl-bar-ico";
    host.append(b);
    return b;
  };
  const viewsBtn = make(), segsBtn = make();
  after.after(host);

  const draw = () => {
    host.hidden = views.rowCount() < 2;
    const l = views.viewsLinked();
    viewsBtn.setAttribute("aria-pressed", String(!!l));
    viewsBtn.innerHTML = chain(!!l) || "Link views"; // words when pictures are off (Settings, icons v1)
    viewsBtn.setAttribute("aria-label", "Link views");
    const mm = l ? Math.hypot(...l.shift) : 0;
    viewsBtn.title = l
      ? `Link views is on: scrolling, zoom, pan and turning the 3D view move every row together, the rows shifted by ${mm.toFixed(0)} mm. Click to unlink`
      : "Link views: scroll, zoom, pan and turn the 3D view in all rows together. First hold Shift and move to the same spot in each row, then click";
    const on = linkSegmentations();
    segsBtn.setAttribute("aria-pressed", String(on));
    segsBtn.innerHTML = (seg() + chain(on)) || "Link segmentations";
    segsBtn.setAttribute("aria-label", "Link segmentations");
    segsBtn.title = on
      ? "Link segmentations is on: hiding a structure, making it see-through or giving it a color is done in every open segmentation of the same AI model. Click to unlink"
      : "Link segmentations: hiding a structure, making it see-through or giving it a color done in every open segmentation of the same AI model (the other row too)";
  };
  viewsBtn.addEventListener("click", () => {
    const why = views.linkViews(!views.viewsLinked());
    const l = views.viewsLinked();
    shell.setStatus(why ?? (l ? `Views linked, the rows shifted by ${Math.hypot(...l.shift).toFixed(0)} mm.` : "Views unlinked."));
    draw();
  });
  segsBtn.addEventListener("click", () => setLinkSegmentations(!linkSegmentations()));
  views.onLinkChange(draw);
  onLinkSegmentations(draw);
  // The layout can change from the menu, a scene or a key: the views say so (views.ts onLayoutChange; CORE-DESIGN-PLAN.md,
  // seventh draft, piece A4; the slim-core review, finding 9). Until 2026-12-12 the switches looked again after every click
  // anywhere in the document, so a scene that opened in two rows showed them only at the next click.
  views.onLayoutChange(draw);
  draw();
}
