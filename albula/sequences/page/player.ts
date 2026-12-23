// PLAYING A SERIES IN TIME (Albula version 2, step 7 piece 2, 2026-11-27; version 1's logic/playback.ts at the branch v1).
// Page code. The Sequences module's: it writes the series' player in the core (core/kinds.ts SERIES_PLAYER); the views
// follow its frame (core/views/views.ts), the lists follow it in place.
//
// Version 1's player, its rules unchanged: one player, driven from the transport in the toolbar wherever one is; the wall
// clock with frames dropped; a timer at twice the speed (Slicer polls at 50 Hz; a browser throttles animation frames for a
// pane it thinks is in the background), 10 ms in real time; real time from the scanner's times (`realTimeSchedule`,
// `frameAtElapsed`); a step, a scrub or First / Last stops the play; a frame number wraps.
//
// RECORDED AS VERSION 2 RECORDS (STEP-7.md, "A play is one line"; the plan's critics R3-8, R4-2, R5-7, R5-8):
// - A PLAY is one drag on the player through the core: Play begins it (playing 1), each step is a move (written, shown, not
//   recorded), Pause ends it (playing 0): one line, where it began to where it stopped. A change of speed or real time while
//   it plays is a move of the same drag. Escape does nothing to a play, as in version 1 (nothing here cancels the drag).
// - Someone else writing the player (a scene opening) ends the drag in the core; the next move is refused, and the play
//   stops, writing playing 0.
// - A SCRUB is one drag of its own, from the slider's first move to its release; the SPEED set while paused the same (one click of − or +, since 2026-11-28; version 1's slider, from its press to its release); a
//   step, First, Last and real time while paused, one line each.

import type { Core, Drag } from "../../core/core.ts";
import { SERIES_INFO, type SeriesInfoData, type SeriesPlayerData } from "../../core/kinds.ts";
import { frameAtElapsed, type RealTimeSchedule, realTimeSchedule, type SequenceItem } from "../shared/rules.ts";

const BY = "the Sequences module";

/** A series' information as version 1's rules read a sequence node: its items with their times, and the heart rate. */
export function asSequence(info: Readonly<SeriesInfoData>): { items: SequenceItem[]; heartRateBpm?: number; indexType: string } {
  return {
    items: info.indexValues.map((index, i) => ({ index, node: info.frames[i], ...(typeof info.times[i] === "number" ? { time: info.times[i] as number } : {}) })),
    ...(info.bpm ? { heartRateBpm: info.bpm } : {}),
    indexType: info.indexType,
  };
}

interface Playing { info: string; player: string; drag: Drag; startedAt: number; startFrame: number; speed: number; schedule: RealTimeSchedule | null; timer: ReturnType<typeof setInterval> }

export class SeriesPlayer {
  #core: Core;
  #playing: Playing | undefined;
  #current = "";
  #listeners = new Set<() => void>();
  /** A scrub, or the speed set while paused: one drag each, ended at the release (speedEnd for − and +, right after). */
  #scrub: { player: string; drag: Drag } | undefined;
  #speedDrag: { player: string; drag: Drag } | undefined;

  /** Called before each write of a frame (the series' segmentations hand their look over first: series-maker.ts
   *  beforeFrame; STEP-7.md, R4-10). */
  #before?: (info: string, frame: number) => void;

  constructor(core: Core, before?: (info: string, frame: number) => void) {
    this.#core = core;
    this.#before = before;
    // The series let go while it plays (Remove from scene): the play goes with it.
    core.onListChange((id, kind) => {
      if (kind !== SERIES_INFO.name) return;
      if (this.#playing?.info === id && !core.peek(id)) { clearInterval(this.#playing.timer); this.#playing.drag.end(); this.#playing = undefined; }
      this.#emit();
    });
  }

  /** The series offered in the transport (every series but one a module plays itself, version 1's "hidden"). */
  offered(): { id: string; name: string; info: Readonly<SeriesInfoData> }[] {
    return this.#core.listOf(SERIES_INFO.name).map((e) => ({ id: e.id, name: e.name, info: this.#core.peek<SeriesInfoData>(e.id)! }))
      .filter((x) => x.info && (this.#core.peek<SeriesPlayerData>(x.info.player)?.offered ?? 1) === 1);
  }

  /** Every series in time (the Sequences panel lists them all, as version 1's did). */
  all(): { id: string; name: string; info: Readonly<SeriesInfoData> }[] {
    return this.#core.listOf(SERIES_INFO.name).map((e) => ({ id: e.id, name: e.name, info: this.#core.peek<SeriesInfoData>(e.id)! })).filter((x) => x.info);
  }

  /** The series the transport drives: the one chosen, else the first offered (version 1's: any series may be chosen in the
   *  panel; the transport, which offers only those not hidden, chooses its first when the one chosen is hidden). */
  get current(): string {
    const all = this.all();
    if (!all.some((s) => s.id === this.#current)) this.#current = this.offered()[0]?.id ?? all[0]?.id ?? "";
    return this.#current;
  }
  set current(id: string) { if (id !== this.#current) { this.#current = id; this.#emit(); } }

  get isPlaying(): boolean { return !!this.#playing; }
  get playingId(): string | undefined { return this.#playing?.info; }
  onChange(fn: () => void): () => void { this.#listeners.add(fn); return () => { this.#listeners.delete(fn); }; }
  #emit() { for (const f of [...this.#listeners]) f(); }

  #info(id = this.current) { return id ? this.#core.peek<SeriesInfoData>(id) : undefined; }
  #values(id = this.current) { const i = this.#info(id); return i ? this.#core.peek<SeriesPlayerData>(i.player) : undefined; }

  /** The frame shown and how it plays, of the series driven. */
  state(id = this.current): { info: Readonly<SeriesInfoData>; values: Readonly<SeriesPlayerData> } | undefined {
    const info = this.#info(id), values = this.#values(id);
    return info && values ? { info, values } : undefined;
  }

  stop(): void {
    const p = this.#playing;
    if (!p) return;
    clearInterval(p.timer);
    this.#playing = undefined;
    // The play's drag ended by another writer (a scene opening) before a tick saw it: playing 0 written as one line, as
    // version 1's stop cleared the flag (the critic of piece 2, finding 7).
    if (p.drag.move({ playing: 0 }).ok) p.drag.end();
    else this.#core.setAppearance(p.player, { playing: 0 }, BY);
    this.#emit();
  }

  play(id = this.current): void {
    this.stop();
    this.#endScrub();
    this.#endSpeed();
    const info = this.#info(id), v = this.#values(id);
    if (!info || !v) return;
    const drag = this.#core.beginDrag(info.player, BY);
    if (!drag.ok) return;
    drag.move({ playing: 1 });
    const schedule = v.realTime === 1 ? realTimeSchedule(asSequence(info)) : null;
    const p: Playing = { info: id, player: info.player, drag, startedAt: performance.now(), startFrame: v.frame, speed: v.speed, schedule, timer: 0 as unknown as ReturnType<typeof setInterval> };
    // Real time steps as fast as the frames come (37 ms apart in a beat), so the timer is tight (version 1's).
    p.timer = setInterval(() => this.#tick(), schedule ? 10 : Math.max(10, Math.round(500 / p.speed)));
    this.#playing = p;
    this.#emit();
  }

  /** Playing, stops; else plays. */
  toggle(id = this.current): void { if (this.#playing) this.stop(); else this.play(id); }

  /** Step by hand (First, Previous, Next, Last): stops the play; the frame number wraps (version 1's selectFrame). One line. */
  step(n: number, id = this.current): void {
    this.stop();
    const info = this.#info(id);
    if (!info || !info.frames.length) return;
    const k = ((n % info.frames.length) + info.frames.length) % info.frames.length;
    this.#before?.(id, k);
    this.#core.setAppearance(info.player, { frame: k }, BY);
  }

  /** The scrub slider moved: stops the play; one drag until its release (scrubEnd). */
  scrub(n: number, id = this.current): void {
    this.stop();
    this.#endSpeed();
    const info = this.#info(id);
    if (!info) return;
    if (this.#scrub && this.#scrub.player !== info.player) this.#endScrub();
    if (!this.#scrub) { const d = this.#core.beginDrag(info.player, BY); if (!d.ok) return; this.#scrub = { player: info.player, drag: d }; }
    const k = Math.max(0, Math.min(info.frames.length - 1, Math.round(n)));
    this.#before?.(id, k);
    if (!this.#scrub.drag.move({ frame: k }).ok) this.#scrub = undefined;
  }
  scrubEnd(): void { this.#endScrub(); }
  /** Both sliders' drags ended (the transport rebuilt under the pointer, a slider let go outside the window). */
  endSliders(): void { this.#endScrub(); this.speedEnd(); }
  #endScrub() { const s = this.#scrub; this.#scrub = undefined; s?.drag.end(); }

  /** The speed set (1 to 30 a second; the transport's − and +, each followed by speedEnd): while it plays, a move of the
   *  play (the timing starts again from the frame shown at speedEnd); while paused, one drag until speedEnd. */
  setSpeed(fps: number, id = this.current): void {
    const speed = Math.max(1, Math.min(30, Math.round(fps) || 4));
    const p = this.#playing;
    if (p && p.info === id) {
      // Written at once; the play keeps its speed until speedEnd, then goes on at the new one from the frame shown (version
      // 1's slider: written on every input, the player restarted on release; the critic of piece 2, finding 8: restarted at
      // every input, the play stood still while the slider moved).
      if (!p.drag.move({ speed }).ok) this.#endedElsewhere();
      return;
    }
    this.#endScrub();
    const info = this.#info(id);
    if (!info) return;
    if (this.#speedDrag && this.#speedDrag.player !== info.player) this.#endSpeed();
    if (!this.#speedDrag) { const d = this.#core.beginDrag(info.player, BY); if (!d.ok) return; this.#speedDrag = { player: info.player, drag: d }; }
    if (!this.#speedDrag.drag.move({ speed }).ok) this.#speedDrag = undefined;
  }
  speedEnd(): void {
    this.#endSpeed();
    const p = this.#playing;
    const v = p ? this.#values(p.info) : undefined;
    if (p && v && v.speed !== p.speed) this.#retime(p, { speed: v.speed });
  }
  #endSpeed() { const s = this.#speedDrag; this.#speedDrag = undefined; s?.drag.end(); }

  /** Real time on or off: while it plays, a move of the play; else one line. */
  setRealTime(on: boolean, id = this.current): void {
    const info = this.#info(id);
    if (!info) return;
    const p = this.#playing;
    if (p && p.info === id) {
      if (!p.drag.move({ realTime: on ? 1 : 0 }).ok) { this.#endedElsewhere(); return; }
      this.#retime(p, { schedule: on ? realTimeSchedule(asSequence(info)) : null });
      return;
    }
    this.#core.setAppearance(info.player, { realTime: on ? 1 : 0 }, BY);
  }

  /** Keep playing under a new speed or schedule, from the frame shown now (version 1's restart). */
  #retime(p: Playing, change: { speed?: number; schedule?: RealTimeSchedule | null }) {
    clearInterval(p.timer);
    if (change.speed !== undefined) p.speed = change.speed;
    if (change.schedule !== undefined) p.schedule = change.schedule;
    p.startedAt = performance.now();
    p.startFrame = this.#values(p.info)?.frame ?? 0;
    p.timer = setInterval(() => this.#tick(), p.schedule ? 10 : Math.max(10, Math.round(500 / p.speed)));
    this.#emit();
  }

  /** The play's drag ended by another writer of the player: the play stops, said in the core as playing 0. */
  #endedElsewhere() {
    const p = this.#playing;
    if (!p) return;
    clearInterval(p.timer);
    this.#playing = undefined;
    this.#core.setAppearance(p.player, { playing: 0 }, BY);
    this.#emit();
  }

  #tick() {
    const p = this.#playing;
    if (!p) return;
    const info = this.#info(p.info);
    if (!info || !info.frames.length) { this.stop(); return; }
    const elapsed = (performance.now() - p.startedAt) / 1000;
    // Real time: the frame whose moment in the beat (or on the clock) has come, the loop starting at the frame that was
    // showing. Otherwise floor(elapsed * speed + 0.5): the frame due now, whatever was drawn since (version 1's).
    const due = p.schedule
      ? frameAtElapsed(p.schedule, p.schedule.times[Math.min(p.startFrame, p.schedule.times.length - 1)] + elapsed)
      : (p.startFrame + Math.floor(elapsed * p.speed + 0.5)) % info.frames.length;
    const cur = this.#values(p.info)?.frame ?? 0;
    if (due === cur) return;
    this.#before?.(p.info, due);
    if (!p.drag.move({ frame: due }).ok) this.#endedElsewhere();
  }
}
