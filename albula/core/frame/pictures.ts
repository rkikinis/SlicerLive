// THE PICTURES, in the core with the window's frame (version 2, step 3a). Carried over from today's
// `render/demos/icon-set.ts` (SlicerLive albula-dev 200fe11). Changed: no module is named here; each module gives its own
// picture's file to the frame (PanelSpec.icon), and `pictureHtml` draws any file of the set. The pictures for the Segment
// Editor's tools stay listed until the editor moves (step 8). The rest of this header is today's.
//
// THE ICONS, BY VERSION -- which picture stands for what on the bar, the views' bars, the menus and the panels. Ron,
// 2026-11-07/08, on mockups/albula-icons-whole-window-2026-11-07.html and in the chat: Wendy Plesniak's icons (her
// SimpleColorStyle sets for Slicer, render/vendor/plesniak-icons/, the 3D Slicer License: NOTICE.md there); the top bar
// icons only, as Slicer's; a picture beside the word in the modules; the picture is the PLACE and an arrow the DIRECTION
// ("arrows say save (towards the icon) and load (away from the icon)"): a folder for files, a cylinder for the database
// (icon-conventions-2026-11-08.md: the cylinder is the database for Windows, KDE and Slicer itself); her scene picture
// for scenes; a person for a patient. Like the colors and the shading (render/shading-versions.ts): each version is a
// number, the old ones stay, Settings chooses.
//
//   v1  words, as before 2026-11-08 (no pictures).
//   v2  Wendy Plesniak's icons and two of ours derived from her DataIO/DICOMIO.svg (the cylinder with one arrow).
//
// ON A YELLOW BUTTON a picture needs dark lines (Ron: "use the version with most contrast"): every picture carries her
// dark set's file and her light set's (black lines), and theme.css shows the light one inside a yellow button. A
// button turns yellow and back (Open's three, the Save buttons), so the choice is the stylesheet's, at the moment.
//
// Everything that shows a picture asks this module; nobody holds a file name of hers.

export interface IconSetVersion { version: number; name: string; date: string; what: string }
export const ICON_SETS: readonly IconSetVersion[] = [
  { version: 1, name: "Words", date: "2026-09-05", what: "Words on the buttons, as before." },
  { version: 2, name: "Wendy Plesniak's icons", date: "2026-11-08",
    what: "Pictures on the bar and beside the words: Wendy Plesniak's icons for Slicer." },
];
export const LATEST_ICON_SET = ICON_SETS[ICON_SETS.length - 1].version;

let current = LATEST_ICON_SET;
/** The version in use. Set once at start from Settings (General › Icons); a change applies when the window is opened again. */
export function iconSetVersion(): number { return current; }
export function setIconSetVersion(v: number): void { current = ICON_SETS.some((s) => s.version === v) ? v : LATEST_ICON_SET; }
export const iconsOn = (): boolean => current >= 2;

const BASE = "pictures/"; // served from the page's folder; the files are albula/core/frame/pictures/, copied unchanged from render/vendor/plesniak-icons/ (SVG and license files)
const S = "Modules/SegmentEditorModule/", V3 = "3DViewers/3DViewers", L = "ViewerConfigurationV2/";

/** What each picture means, and her file for it (the dark set's path; the light set has the same names). */
const FILES = {
  // the place, and the direction (Ron, 2026-11-08)
  loadSave: "DataIO/DICOMIO.svg",                       // the cylinder with an arrow in and one out: Load / Save itself
  openFiles: "DataIO/SlicerLoadData.svg",               // a folder, an arrow out: open files
  saveFile: "DataIO/SlicerSaveData.svg",                // a folder, an arrow in: save as a file
  database: "SlicerDataSymbols/SlicerDatabase.svg",     // the cylinder: a database (the chooser at the top)
  openDatabase: "derived:out",                          // the cylinder, an arrow out: open from the database
  saveDatabase: "derived:in",                           // the cylinder, an arrow in: save to the database
  scene: "Capture/SlicerSceneViewCapture.svg",          // a scene (Ron: "keep the scene picture")
  package: "SlicerDataSymbols/SlicerDataBundle.svg",    // a scene as one file to share (Ron, 2026-11-20: "Wendy made a nice icon for MRB: a package with a bow tie")
  scenes: "derived:scenes",                             // the Scenes module: a folder with lines to what it holds (Ron's C)
  close: "ApplicationBasics/UIActions/SlicerRemove.svg", // a plain ✕: close what is open (Load / Save, 2026-12-22)
  patient: "ApplicationBasics/SubjectAndStudyRepresentation/HumanSubject.svg",
  segmentation: "SlicerDataSymbols/SlicerSegmentation.svg",
  more: "ApplicationBasics/UIActions/SlicerMoreOptionsHoriz.svg",
  // the bar
  picture: "Capture/SlicerCapture.svg",
  findModule: "ApplicationBasics/UIActions/SlicerSearch.svg",  // a plain magnifier: the cogwheel read as Settings (Ron, 2026-11-17, 12:30, "A")
  moduleBack: "ModuleNavigation/ModulePrevious.svg",
  moduleForward: "ModuleNavigation/ModuleNext.svg",
  settings: "ApplicationBasics/Configure/SlicerConfigure.svg",   // Settings, a window (Ron, 2026-11-17: "A")
  jobs: "ApplicationBasics/Communications/SlicerHourglassWorking.svg", // the background work (Ron, 2026-11-17: his icon)
  warnings: "ApplicationBasics/Communications/SlicerWarning.svg", // what the picture does not show (Ron, 2026-11-25: "an exclamation sign")
  crosshair: "SpatialProbes/SlicerCrosshair.svg", // the slice intersections menu (step 4 part 6; Slicer's crosshair picture in her set)
  // the link switches (Ron, 2026-12-12: "Check out the link slice viewer icon in slicer"): Slicer's view bar shows LinkOn.png or
  // LinkOff.png by the state (qMRMLSliceControllerWidget.cxx:891-900); her set's own pair
  link: "ApplicationBasics/UIActions/SlicerLink.svg", unlink: "ApplicationBasics/UIActions/SlicerUnlink.svg",
  // Ron's choice for the toolbar's two link switches (2026-12-12: "I like SlicerToggleLink"), the state shown by the button pressed
  toggleLink: "ApplicationBasics/Toggles/SlicerToggleLink.svg",
  // the 3D view's bar
  fit3d: `${V3}ViewRecentered.svg`,
  fromR: `${V3}ViewFromRight.svg`, fromA: `${V3}ViewFromAnterior.svg`, fromS: `${V3}ViewFromSuperior.svg`,
  fromL: `${V3}ViewFromLeft.svg`, fromP: `${V3}ViewFromPosterior.svg`, fromI: `${V3}ViewFromInferior.svg`,
  orthographic: `${V3}UseOrthographic.svg`,
  settings3d: `${V3}MoreOptions.svg`,
  // a slice view's bar
  sliceIn3d: "SlicerCommonSymbols/Slicer3DView.svg",
  sliceSettings: "SpatialProbes/SlicerSlicePlanesOptions.svg",
  // the Segment Editor's tools
  pointer: `${S}Select.svg`, paint: `${S}Paint.svg`, erase: `${S}Erase.svg`, draw: `${S}Draw.svg`, threshold: `${S}Threshold.svg`,
  scissors: `${S}ContentCut.svg`, grow: `${S}GrowFromSeed.svg`, undo: `${S}SlicerUndo.svg`, redo: `${S}SlicerRedo.svg`,
} as const;
export type IconName = keyof typeof FILES;

/** Each arrangement's picture, by the layout's name as the layout list shows it. */
const LAYOUTS: Record<string, string> = {
  "Conventional": "SlicerConventionalView", "Conventional Widescreen": "SlicerConventionalWidescreenView",
  "Four-Up": "SlicerFourUpView", "One-Up 3D": "Slicer3DOnlyView", "One-Up Red": "SlicerRedSliceOnlyView",
  "One-Up Yellow": "SlicerYellowSliceOnlyView", "One-Up Green": "SlicerGreenSliceOnlyView", "Dual 3D": "SlicerDual3DView",
  "Three over Three": "SlicerThreeOverThreeSliceView", "Two over Two": "SlicerTwoOverTwoSliceView",
  "Four over Four": "SlicerFourOverFourView",
  "Two Studies": "derived:twoStudies",
};

// The simple layout of a pair (layouts.ts 502): named after its pair, ", Simple" added.
LAYOUTS[`${Object.keys(LAYOUTS).find((k) => LAYOUTS[k] === "derived:twoStudies")}, Simple`] = "derived:twoRowsSimple";

// OURS, DERIVED FROM HERS (Ron, 2026-11-08: "use ours"): her DICOMIO cylinder (DataIO/DICOMIO.svg, its six strokes as
// she drew them) with one arrow, centered under it: out of the cylinder (open from the database) or into it (save to it).
// Drawn in her line color for each set (#e5e5f6 dark, #000000 light); to be sent back to her.
// THE SCENES PICTURE, ours (Ron, 2026-11-08, mockups/scenes-module-2026-11-08.html: "4 C", after a home-automation picture he
// sent: "replacing the house with a monochrome folder with lines signifying the different elements ... minimalist"): a folder
// at the left, three lines to the right ending in circles. In her line (2 on her 48 grid).
const SCENES_SVG = `<path d="M3 11h8.5l2.5 3H28v21H3z"/><path d="M28 16.5h9M28 24.5h9M28 32h9"/><circle cx="40.5" cy="16.5" r="2.5"/><circle cx="40.5" cy="24.5" r="2.5"/><circle cx="40.5" cy="32" r="2.5"/>`;
// THE TWO STUDIES PICTURE, ours, in her layout pictures' own terms (Ron, 2026-12-11: "can you make an icon for the two
// studies layout. Make it philosophically fit with the other ones"; her SlicerFourOverFourView.svg read for them): her
// frame (36 on her 48 grid, line 2), each view a cell with its bar on top (her red, green and yellow; a neutral bar for the
// 3D view and the scout), her thin lines between, her 3D cell (tinted, a box with its corner marks). Two rows of five, as
// the layout: scout, 3D, axial, coronal, sagittal. The scout's cell holds two bars, the acquisitions' bars on a scout.
function twoStudiesSvg(ink: string): string {
  const sym = "#8686ce", tint = "#d6d6ff", line = `fill="none" stroke="${ink}" stroke-width="1" stroke-opacity="0.698039"`;
  let out = "";
  for (const [top, bot] of [[6, 23], [24, 40]]) {
    out += `<rect x="13" y="${top}" width="6" height="${bot - top}" fill="${tint}"/>`;
    for (const x of [6, 13]) out += `<rect x="${x}" y="${top}" width="6" height="2" fill="${ink}" fill-opacity="0.5"/>`;
    for (const [x, c] of [[20, "#ed726c"], [27, "#8ed595"], [34, "#f7ce63"]] as const) out += `<rect x="${x}" y="${top}" width="6" height="2" fill="${c}"/>`;
    for (const x of [12.5, 19.5, 26.5, 33.5]) out += `<path d="M ${x},${top} V ${bot}" ${line}/>`;
    const m = top + 2, cy = (m + bot) / 2;
    out += `<rect x="7.5" y="${m + 2}" width="1.5" height="${bot - m - 4}" fill="${sym}"/><rect x="9.5" y="${m + 5}" width="1.5" height="${bot - m - 8}" fill="${sym}"/>`;
    out += `<rect x="14.5" y="${cy - 2.5}" width="3" height="5" fill="none" stroke="${sym}" stroke-width="1"/>`;
    for (const x of [13, 18]) for (const y of [cy - 4.5, cy + 3.5]) out += `<rect x="${x}" y="${y}" width="1" height="1" fill="${sym}"/>`;
  }
  out += `<path d="M 6,23.5 H 40" ${line}/><rect x="5" y="5" width="36" height="36" fill="none" stroke="${ink}" stroke-width="2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${out}</svg>`;
}
// TWO STUDIES, SIMPLE (TRACKING-LIST 107): the same terms, two rows of two, the 3D view and the axial view.
function twoRowsSimpleSvg(ink: string): string {
  const sym = "#8686ce", tint = "#d6d6ff", line = `fill="none" stroke="${ink}" stroke-width="1" stroke-opacity="0.698039"`;
  let out = "";
  for (const [top, bot] of [[6, 23], [24, 40]]) {
    out += `<rect x="6" y="${top}" width="17" height="${bot - top}" fill="${tint}"/>`;
    out += `<rect x="6" y="${top}" width="17" height="2" fill="${ink}" fill-opacity="0.5"/><rect x="24" y="${top}" width="17" height="2" fill="#ed726c"/>`;
    out += `<path d="M 23.5,${top} V ${bot}" ${line}/>`;
    const cy = (top + 2 + bot) / 2;
    out += `<rect x="12" y="${cy - 3.5}" width="5" height="7" fill="none" stroke="${sym}" stroke-width="1"/>`;
    for (const x of [8, 20]) for (const y of [cy - 6, cy + 5]) out += `<rect x="${x}" y="${y}" width="1" height="1" fill="${sym}"/>`;
  }
  out += `<path d="M 6,23.5 H 40" ${line}/><rect x="5" y="5" width="36" height="36" fill="none" stroke="${ink}" stroke-width="2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${out}</svg>`;
}
type Derived = "out" | "in" | "scenes" | "twoStudies" | "twoRowsSimple";
function derived(dir: Derived, ink: string): string {
  if (dir === "twoStudies") return `data:image/svg+xml;utf8,${encodeURIComponent(twoStudiesSvg(ink))}`;
  if (dir === "twoRowsSimple") return `data:image/svg+xml;utf8,${encodeURIComponent(twoRowsSimpleSvg(ink))}`;
  if (dir === "scenes") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g style="fill:none;stroke:${ink};stroke-width:2;stroke-linecap:round;stroke-linejoin:round">${SCENES_SVG}</g></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
  const cyl = `<path d="M 35.05,7.3 V 19.95"/><path d="M 13,6.95 V 20.17"/><path d="m 13,19.95 a 11,4 0 0 0 11,4 11,4 0 0 0 11,-4"/>` +
    `<path d="m 13,7.05 a 11,4 0 0 1 11,-4 11,4 0 0 1 11,4"/><path d="m 35,13.54 a 11,4 0 0 1 -11,4 11,4 0 0 1 -11,-4"/>` +
    `<path d="m 35,7.05 a 11,4 0 0 1 -11,4 11,4 0 0 1 -11,-4"/>`;
  const arrow = dir === "out" ? `<path d="M 24,28 V 44.5"/><path d="M 16.5,37.4 24,44.9 31.5,37.4"/>`
    : `<path d="M 24,30 V 45"/><path d="M 16.5,36.9 24,29.4 31.5,36.9"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g style="fill:none;stroke:${ink};stroke-width:2;` +
    `stroke-linecap:round;stroke-linejoin:round">${cyl}${arrow}</g></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function srcs(file: string): [dark: string, light: string] {
  const d = /^derived:(out|in|scenes|twoStudies|twoRowsSimple)$/.exec(file);
  if (d) return [derived(d[1] as Derived, "#e5e5f6"), derived(d[1] as Derived, "#000000")];
  return [`${BASE}DarkThemeIcons/${file}`, `${BASE}LightThemeIcons/${file}`];
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A picture as HTML, both sets in it (theme.css shows the right one); "" under v1 or when there is none. Decorative:
 *  the button's word or tooltip says what it is. */
function html(file: string | undefined, cls = ""): string {
  if (!iconsOn() || !file) return "";
  const [dark, light] = srcs(file);
  return `<span class="sl-pic${cls ? " " + cls : ""}" aria-hidden="true"><img class="sl-pic-d" src="${esc(dark)}" alt="">` +
    `<img class="sl-pic-l" src="${esc(light)}" alt=""></span>`;
}
export const iconHtml = (name: IconName, cls = ""): string => html(FILES[name], cls);
/** Any picture of the set by its file (the dark set's path, as FILES gives them), as HTML; "" for none. */
export const pictureHtml = (file: string | undefined, cls = ""): string => html(file, cls);
export const layoutIconHtml = (layoutName: string, cls = ""): string => { const f = LAYOUTS[layoutName]; return html(f && (f.startsWith("derived:") ? f : `${L}${f}.svg`), cls); };

/** Put a picture in front of a button's word (or alone, `only`: the word becomes the tooltip). Does nothing under v1. */
export function decorate(btn: HTMLElement, name: IconName, o: { only?: boolean } = {}): void {
  if (!iconsOn()) return;
  btn.querySelector(":scope > .sl-pic")?.remove();
  if (o.only) {
    // The word stays in the button, hidden, so it is still read out and still found; it is the tooltip when there is none.
    const word = (btn.textContent ?? "").trim();
    for (const n of [...btn.childNodes]) if (n.nodeType === 3 && n.textContent?.trim()) {
      const s = document.createElement("span"); s.className = "sl-pic-word"; s.textContent = n.textContent; n.replaceWith(s);
    }
    if (!btn.title && word) btn.title = word;
    if (word) btn.setAttribute("aria-label", word);
  }
  btn.insertAdjacentHTML("afterbegin", iconHtml(name));
  btn.classList.add(o.only ? "sl-pic-only" : "sl-pic-btn");
}
