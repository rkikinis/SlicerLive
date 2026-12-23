// THE VOLUME RENDERING MODULE PUT TOGETHER (Albula version 2, 2026-12-16; VOLUME-RENDERING-PORT.md): its one registration
// file, which the page's assembler (page/main.ts) calls when the module runs, with its declaration's asker (CORE-DESIGN-
// PLAN.md, C3b: "the assembler imports the module's declaration (types) and its one registration file"). It gives the core
// the scans' starting curves (core/volume/transfer-start.ts: a CT, Albula's Soft Tissue over the CT span; any other scan,
// the core's ramp) and registers its panel.

import type { AppShell } from "../../core/frame/frame.ts";
import type { Core } from "../../core/core.ts";
import type { ScanData } from "../../core/kinds.ts";
import type { Keys } from "../../core/keys.ts";
import type { PageAsker } from "../../page/catalog.ts";
import { setStartingTransfer } from "../../core/volume/transfer-start.ts";
import { valuesOf } from "../../core/volume/transfer.ts";
import type { VolumeRenderingPageAsks } from "./declaration.ts";
import { registerVolumeRenderingPanel, type ScansOpen } from "./panel.ts";
import { looksLikeHounsfield, startingFor } from "./transfer.ts";

/** Is this open scan's scale Hounsfield units: its modality as its series' record gave it, else its own values (version
 *  1's looksLikeHounsfield). */
export function hounsfieldOf(core: Core, open: ScansOpen, scan: string): boolean {
  const s = [...open.list(), ...open.stacks()].find((x) => x.scan === scan);
  if (s?.modality) return looksLikeHounsfield(undefined, s.modality);
  const h = core.use<ScanData>(scan, "Volume Rendering");
  if (!h) return false;
  try { return looksLikeHounsfield(valuesOf(h.data)); } finally { core.release(h.hold); }
}

/** Registers the module: its starting curves with the core, its panel with the window's frame. */
export function registerVolumeRendering(shell: AppShell, o: { core: Core; ask: PageAsker<VolumeRenderingPageAsks>; keys?: Keys }): void {
  const open = o.ask("the scans open now", 7)();
  const hounsfield = (scan: string) => hounsfieldOf(o.core, open, scan);
  setStartingTransfer(o.core, (scan) => startingFor(hounsfield(scan)));
  registerVolumeRenderingPanel(shell, { core: o.core, open, hounsfield, keys: o.keys });
}
