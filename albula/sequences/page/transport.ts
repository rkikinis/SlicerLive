// THE TRANSPORT IN THE TOOLBAR (Albula version 2, step 7 piece 2, 2026-11-27; version 1's render/demos/sequence-toolbar.ts at
// the branch v1, its face and words unchanged (Ron, 2026-11-26: "no change of the interface and functionality"), but for the
// speed, − and + since 2026-11-28 (Ron's choice from a mockup; below)). Page code.
//
// Which series, play and pause, first, previous, next, last, the scrub slider, the frame's value and "3/5 · 36 % of R-R at
// 86 bpm", the speed (− and +, 1 to 30 a second), real time: in the toolbar's scene zone, in every module, whenever a series in time is
// open (Slicer's Sequence Browser toolbar sits there; Ron: "you can go to different modules without losing it"). It drives
// the series' player through the Sequences module's player (player.ts), which writes it in the core.
//
// Everything updates in place on a step (the label, the slider, the play glyph) and is rebuilt only when the set of series
// or the one driven changes, so playing never replaces a control under the pointer (version 1's rule: "I can't pause it once
// the sequence is running"). Play is pressed on pointerdown for the same reason.

import type { Core } from "../../core/core.ts";
import { SERIES_PLAYER } from "../../core/kinds.ts";
import { asSequence, type SeriesPlayer } from "./player.ts";
import { heartbeatFraction, realTimeSchedule } from "../shared/rules.ts";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A label beside a slider in a centered bar KEEPS the widest width it has had (version 1's: text that shrank and grew back
 *  re-centered the bar and moved the slider under the pointer). */
const onlyGrow = (el: HTMLElement) => {
  const w = el.getBoundingClientRect().width, had = parseFloat(el.style.minWidth) || 0;
  if (w > had) el.style.minWidth = `${Math.ceil(w)}px`;
};

/** Mounts the transport in `zone` (the toolbar's scene zone, after the scene control). */
export function mountTransport(zone: HTMLElement, core: Core, player: SeriesPlayer): { refresh(): void } {
  const el = document.createElement("div");
  el.className = "sl-transport";
  el.hidden = true;
  zone.appendChild(el);
  let builtFor = "";
  const q = <T extends HTMLElement>(sel: string) => el.querySelector(sel) as T | null;

  /** The parts that change on a step: label, beat, slider, the play glyph, the speed. */
  const update = () => {
    const st = player.state();
    if (!st) return;
    const { info, values } = st;
    const seq = asSequence(info);
    const item = seq.items[values.frame];
    const label = q(".sl-transport-label");
    if (label) { label.textContent = `${item?.index ?? ""}${info.indexUnit ? " " + info.indexUnit : ""}`; onlyGrow(label); }
    const beat = heartbeatFraction(seq, item);
    const where = q(".sl-transport-where");
    if (where) { where.textContent = `${values.frame + 1}/${info.frames.length}${beat ? " · " + beat : ""}`; onlyGrow(where); }
    const slider = q<HTMLInputElement>(".sl-transport-scrub");
    if (slider && document.activeElement !== slider) slider.value = String(values.frame);
    const play = q<HTMLButtonElement>(".sl-transport-play");
    if (play) {
      const on = player.isPlaying && player.playingId === player.current;
      // Touched only when its state changed: a button rewritten under a press is a press that may never become a click.
      const glyph = on ? "❚❚" : "▶";
      if (play.textContent !== glyph) { play.textContent = glyph; play.title = on ? "Pause" : "Play through the frames, looping"; play.classList.toggle("sl-transport-on", on); }
    }
    q<HTMLButtonElement>(".sl-transport-rt")?.classList.toggle("sl-transport-on", values.realTime === 1);
    // THE SPEED: − and + off in real time and at its ends (1 and 30 a second).
    const rt = values.realTime === 1;
    const slower = q<HTMLButtonElement>(".sl-transport-slower"), faster = q<HTMLButtonElement>(".sl-transport-faster");
    if (slower) slower.disabled = rt || values.speed <= 1;
    if (faster) faster.disabled = rt || values.speed >= 30;
    const fps = q(".sl-transport-fps");
    if (fps) { fps.textContent = rt ? "as acquired" : `${values.speed} /s`; onlyGrow(fps); }
  };

  const build = () => {
    const all = player.offered();
    // The series chosen in the panel and hidden from the player: the player's first (version 1's sequence-toolbar.ts:70-73).
    if (all.length && !all.some((s) => s.id === player.current)) player.current = all[0].id;
    const id = player.current;
    const key = all.map((s) => s.id).join(",") + "|" + id;
    if (key === builtFor) { update(); return; }
    builtFor = key;
    // A slider's drag under way ends with the controls it was on (the critic of piece 2, finding 6).
    player.endSliders();
    if (!all.length) { el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false;
    const st = player.state(id);
    if (!st) return;
    const { info } = st;
    const schedule = realTimeSchedule(asSequence(info));
    const name = all.find((s) => s.id === id)?.name ?? "";
    const picker = all.length > 1
      ? `<select class="sl-transport-pick" title="Which sequence the sequence player plays">${all.map((s) => `<option value="${s.id}"${s.id === id ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`
      : `<span class="sl-transport-name" title="${esc(name)}">${esc(name)}</span>`;
    const rtTitle = schedule
      ? (schedule.kind === "cardiac"
        // Say what the frames cover: the last is held for the rest of the beat, which is the acquisition window, not a stall.
        ? `Real time: one heartbeat per loop at ${schedule.bpm} bpm (${Math.round(schedule.period * 1000)} ms). The ${schedule.times.length} frames cover ${Math.round(Math.min(...schedule.times) * 1000)}–${Math.round(Math.max(...schedule.times) * 1000)} ms after the R-wave; the last is held for the rest of the beat.`
        : `Real time: a frame every ${(schedule.period / schedule.times.length).toFixed(1)} s, as acquired`)
      : "Real time is not available: the scanner did not say when these frames are";
    el.innerHTML = `
      ${picker}
      <button class="sl-tool sl-transport-first" title="First frame">⏮</button>
      <button class="sl-tool sl-transport-prev" title="Previous frame">◀</button>
      <button class="sl-tool sl-transport-play" title="Play through the frames, looping">▶</button>
      <button class="sl-tool sl-transport-next" title="Next frame">▶|</button>
      <button class="sl-tool sl-transport-last" title="Last frame">⏭</button>
      <input class="sl-transport-scrub" type="range" min="0" max="${Math.max(0, info.frames.length - 1)}" step="1" value="0" title="Which frame is shown; drag to scrub">
      <span class="sl-transport-label"></span>
      <span class="sl-transport-where"></span>
      <button class="sl-tool sl-transport-slower" title="Slower: one frame a second less">−</button>
      <span class="sl-transport-fps" title="Frames per second when playing"></span>
      <button class="sl-tool sl-transport-faster" title="Faster: one frame a second more">+</button>
      <button class="sl-tool sl-transport-rt" title="${esc(rtTitle)}"${schedule ? "" : " disabled"}>real time</button>`;
    q<HTMLSelectElement>(".sl-transport-pick")?.addEventListener("change", (e) => { player.current = (e.target as HTMLSelectElement).value; });
    const cur = () => player.state()?.values.frame ?? 0;
    const n = () => player.state()?.info.frames.length ?? 0;
    q(".sl-transport-first")!.addEventListener("click", () => player.step(0));
    q(".sl-transport-prev")!.addEventListener("click", () => player.step(cur() - 1));
    q(".sl-transport-next")!.addEventListener("click", () => player.step(cur() + 1));
    q(".sl-transport-last")!.addEventListener("click", () => player.step(n() - 1));
    q(".sl-transport-play")!.addEventListener("pointerdown", (e) => { e.preventDefault(); player.toggle(); });
    const scrub = q<HTMLInputElement>(".sl-transport-scrub")!;
    scrub.addEventListener("input", () => player.scrub(Number(scrub.value)));
    // Ended at the release, also where nothing changed (a slider dragged back to where it began fires no "change").
    for (const ev of ["change", "pointerup", "blur"]) scrub.addEventListener(ev, () => player.scrubEnd());
    // THE SPEED BY − AND + (Ron, 2026-11-28, from a mockup: version 1's slider put 30 speeds in 56 pixels, "Going from 4 to 6
    // or 3 is not easy"; Slicer's player sets it with a number box, qMRMLSequenceBrowserPlayWidget.ui:98-116): one frame a
    // second per click, 1 to 30 (a speed saved between whole numbers goes to the next whole one: the critic of 2026-11-28,
    // finding 7); paused, one line in the record per click; while it plays, a move of the play, which goes on at the new
    // speed from the frame shown.
    const by = (d: number) => {
      const v = player.state()?.values;
      if (!v || v.realTime === 1) return;
      player.setSpeed(d > 0 ? Math.floor(v.speed) + 1 : Math.ceil(v.speed) - 1);
      player.speedEnd();
      update();
    };
    q(".sl-transport-slower")!.addEventListener("click", () => by(-1));
    q(".sl-transport-faster")!.addEventListener("click", () => by(1));
    q(".sl-transport-rt")!.addEventListener("click", () => { const v = player.state()?.values; if (v) player.setRealTime(v.realTime !== 1); update(); });
    update();
  };

  // A step is a change of the player's appearance: update in place. The set of series or play and pause: build (which only
  // updates when nothing it shows changed).
  core.watchAppearance((id) => { if (core.listOf(SERIES_PLAYER.name).some((e) => e.id === id)) build(); });
  player.onChange(build);
  build();
  return { refresh: build };
}
