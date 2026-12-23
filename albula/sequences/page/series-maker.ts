// THE INFORMATION ABOUT A SERIES IN TIME, MADE (Albula version 2, step 7 piece 1, 2026-11-27; STEP-7.md, "The order at an
// opening"). Page code. The Sequences module's one writer of a series' information and of its player's first values.
//
// Version 1 made a sequence for every series of more than one volume as it was loaded (logic/sequences.ts
// loadSequenceIntoScene at the branch v1): the frames in order, each one's index value from its label (`indexOf`), its time
// (`frameTime`), the index's name, unit and type, the heart rate, and a browser on the first frame, playing 4 a second (Ron,
// 2026-09-25), looped. The same here, written into the core (core/kinds.ts, SERIES_INFO and SERIES_PLAYER), which the
// views, the lists and Load / Save read (core/series-info.ts).
//
// WHEN (the plan's critics, rounds 5 and 6): once, for a whole series none of whose scans is yet a frame of one, in the
// first notice of the list of open scans in which every volume of it is open. Never for part of a series: an opening that
// fails part way closes its volumes one by one; a notice from another change can come while an opening still reads
// volumes; a series closed goes volume by volume. By the core's entries, not by the database and series, which a database
// renamed changes in place. A frame released (Remove from scene, a scene's closing) takes the information and the player
// with it: a series is opened and removed whole. This module holds no frame itself.

import type { Core, Hold } from "../../core/core.ts";
import { SCAN, SEGMENTATION, type SegmentationData, type SegmentationDisplayData, SERIES_INFO, SERIES_PLAYER, type SeriesInfoData, type SeriesPlayerData } from "../../core/kinds.ts";
import { chosenAt, memberForFrame, memberOf, seriesOf, seriesPlays } from "../../core/series-info.ts";
import type { PageCatalog } from "../../page/catalog.ts";
import { type FrameTiming, frameTime, indexOf } from "../shared/rules.ts";

const BY = "the Sequences module";

type ScansOpen = ReturnType<PageCatalog["the scans open now"]["run"]>;
/** The Segmentations module's list (its folded groups, version 11), when that module runs. */
export type SegmentationsOpen = ReturnType<PageCatalog["the segmentations open now"]["run"]>;
type ReadPictures = PageCatalog["read the pictures that document a series"]["run"];
/** The pictures of a series' attached series, as the Sequences panel shows them. */
export type SeriesDocuments = Extract<Awaited<ReturnType<ReadPictures>>, { ok: true }>["documents"];
type OpenScan = ReturnType<ScansOpen["list"]>[number];

/** A new player's values: the first frame, not playing, 4 a second (Ron, 2026-09-25: "4, not Slicer's 10"), not in real
 *  time, looped, offered in the transport. */
export function firstPlayer(frames: number): SeriesPlayerData {
  return { frame: 0, frames, playing: 0, speed: 4, realTime: 0, looped: 1, offered: 1 };
}

/** A SERIES' INFORMATION FROM ITS VOLUMES (version 1's loadSequenceIntoScene, its sequence node's fields): `volumes` in
 *  their order, each with its copy's own label and its timing. */
export function seriesInfo(volumes: readonly { scan: string; copyLabel?: string; label: string; timing?: FrameTiming }[], player: string): SeriesInfoData {
  const labels = volumes.map((v) => v.copyLabel ?? v.label);
  const allNumeric = labels.every((l, i) => indexOf(l, i).numeric);
  const unit = allNumeric && /ms\b/.test(labels[0] ?? "") ? "ms" : "";
  const timing = volumes.map((v) => v.timing) as FrameTiming[];
  const bpm = timing.find((t) => t?.bpm)?.bpm;
  // EACH FRAME ITS OWN INDEX VALUE: labels that repeat (a six-phase heart with two frames labeled "213 ms") would make two
  // frames one, and a segmentation of the second would take the first's place; a value met again gets its place in the
  // series after it ("213 #2"; the critic of 2026-11-27, AI every frame, finding 2).
  const raw = labels.map((l, i) => indexOf(l, i).value);
  const indexValues = raw.map((v, i) => raw.indexOf(v) === i ? v : `${v} #${i + 1}`);
  return {
    frames: volumes.map((v) => v.scan),
    indexValues,
    times: volumes.map((_, i) => frameTime(timing, i).time ?? null),
    indexName: unit === "ms" ? "delay after R-wave" : "frame",
    indexUnit: unit,
    indexType: allNumeric ? "numeric" : "text",
    ...(bpm ? { bpm } : {}),
    companions: [],
    documents: [],
    player,
  };
}

export class SeriesMaker {
  #core: Core;
  #open: ScansOpen;
  /** What it made and holds, by the information's entry. */
  #made = new Map<string, { info: Hold; player: Hold; frames: readonly string[] }>();
  #stops: (() => void)[] = [];
  /** THE SCANNER'S PICTURES OF EACH SERIES (piece 3; version 1 read them as it loaded the series and wrote them on its
   *  sequence node, load-panel.ts:1272-1276 at v1): asked of the database once the series is held, kept here for the panel
   *  (page memory, a few hundred KB), and the series' information names their series (`documents`). */
  #docs = new Map<string, SeriesDocuments>();
  #docsListeners = new Set<() => void>();
  #readPictures?: ReadPictures;

  #say?: (text: string) => void;

  /** `say`: the status line, for pictures that could not be read. */
  constructor(core: Core, open: ScansOpen, readPictures?: ReadPictures, say?: (text: string) => void, segs?: SegmentationsOpen) {
    this.#core = core;
    this.#open = open;
    this.#segs = segs;
    this.#readPictures = readPictures;
    this.#say = say;
    this.#stops.push(open.onChange(() => this.#look()));
    this.#stops.push(core.onReleased((id, kind) => { if (kind === SCAN.name) this.#frameGone(id); else if (kind === SEGMENTATION.name) this.#leave(id); }));
    // A SEGMENTATION OPENED ON A FRAME JOINS ITS SERIES (piece 4), whichever module opened it (the database, AI segmentations,
    // Merge, a scene): the core says when one is added.
    this.#stops.push(core.onListChange((id, kind) => { if (kind === SEGMENTATION.name) this.#join(id); }));
    // THE LOOK OF A COMPANION, KEPT AS ITS MEMBER ON SCREEN SHOWS IT (for a member deleted: version 1's lastLook): read only.
    this.#stops.push(core.watchAppearance((id) => this.#noteLook(id)));
    this.#look();
  }

  /** Every whole series open that no information names yet gets its own. */
  #look(): void {
    const bySeries = new Map<string, OpenScan[]>();
    for (const s of this.#open.list()) {
      if (s.volumes < 2) continue;
      // By the series' own identifier alone (a DICOM series UID, or a looked-at file's id): a database renamed while the
      // series opens changes the database of the volumes opened so far only (the critic of piece 1, finding 2).
      const key = s.series;
      bySeries.set(key, [...(bySeries.get(key) ?? []), s]);
    }
    // A SERIES RENAMED (its Scenes row): its information takes the new name, which Load / Save writes (finding 12).
    for (const m of this.#made.values()) {
      const s = this.#open.list().find((x) => x.scan === m.frames[0]);
      if (s && s.seriesName && this.#core.nameOf(m.info.id) !== s.seriesName) this.#core.rename(m.info.id, s.seriesName, BY);
    }
    for (const g of bySeries.values()) {
      const vols = [...g].sort((a, b) => a.volume - b.volume);
      if (vols.length !== vols[0].volumes || vols.some((s, i) => s.volume !== i)) continue;
      // A SERIES OF PARTS (stage 1, TRACKING-LIST 58; Ron, 2026-12-06, 19:41: one volume per acquisition, "not four frames
      // in the sequence player"; 2026-12-10, 11:43: a localizer alone, bolus images a series in time of their own): passes
      // and localizers stay volumes of their own; the frames of each group make a series in time.
      if (vols.some((s) => s.timing?.kind)) {
        const groups = new Map<string, OpenScan[]>();
        for (const s of vols) if (s.timing?.kind === "frame") groups.set(s.timing.group ?? "", [...(groups.get(s.timing.group ?? "") ?? []), s]);
        for (const f of groups.values()) if (f.length > 1 && !f.some((s) => seriesOf(this.#core, s.scan))) this.#make(f);
        continue;
      }
      if (vols.some((s) => seriesOf(this.#core, s.scan))) continue;
      this.#make(vols);
    }
  }

  #make(vols: OpenScan[]): void {
    const name = vols[0].seriesName;
    const p = this.#core.add(SERIES_PLAYER.name, firstPlayer(vols.length), BY, {}, `${name} player`);
    if (!p.ok) return;
    const data = seriesInfo(vols, p.id);
    const i = this.#core.add(SERIES_INFO.name, data, BY, {}, name);
    if (!i.ok) { this.#core.release(p.hold); return; }
    this.#made.set(i.id, { info: i.hold, player: p.hold, frames: data.frames });
    // Segmentations already open on its frames join it (a scene opens its scans first).
    for (const e of this.#core.listOf(SEGMENTATION.name)) this.#join(e.id);
    // Its pictures, after: finding them asks the database, which waits (version 1 wrote them after the sequence; R4-10).
    const first = vols[0];
    // What could not be read is said on the status line, as version 1 said it (load-panel.ts:68-85 at v1; the critic of
    // piece 3, finding 4); the series is held either way.
    if (this.#readPictures && first.database && first.series) void this.#readPictures(first.database, first.series).then((r) => {
      if (!r.ok) { this.#say?.(`${name}: its scanner's pictures were not read: ${r.why}`); return; }
      if (r.skipped.length) this.#say?.(`${name}: ${r.skipped.length} of its scanner's pictures not read (${[...new Set(r.skipped)].slice(0, 3).join("; ")})`);
      if (!r.documents.length || !this.#made.has(i.id)) return;
      const now = this.#core.peek<SeriesInfoData>(i.id);
      if (!now) return;
      this.#docs.set(i.id, r.documents);
      this.#core.change(i.id, { ...now, documents: r.documents.map((d) => ({ series: d.series, name: d.name })) }, BY);
      for (const f of [...this.#docsListeners]) f();
    }).catch((e) => this.#say?.(`${name}: its scanner's pictures were not read: ${(e as Error).message}`));
  }

  /** The pictures of a series' attached series (none while they are read, or when it has none). */
  documentsOf(info: string): SeriesDocuments {
    return this.#docs.get(info) ?? [];
  }
  onDocuments(fn: () => void): () => void { this.#docsListeners.add(fn); return () => { this.#docsListeners.delete(fn); }; }

  #frameGone(scan: string): void {
    for (const [id, m] of [...this.#made]) {
      if (!m.frames.includes(scan)) continue;
      this.#made.delete(id);
      this.#docs.delete(id);
      this.#core.release(m.info);
      this.#core.release(m.player);
    }
  }

  // ── SEGMENTATIONS IN TIME (step 7 piece 4; version 1's joinSequence and stepCompanions, logic/sequences.ts:205-262 and
  //    render/livescene.ts:3471-3537 at the branch v1) ───────────────────────────────────────────────────────────────────

  /** Each companion's look as its member on screen last showed it, by "<information>#<companion's name>" (by name, not
   *  place: a companion emptied and gone moves the places of those after it; the critic of piece 4, finding 1). */
  #lastLook = new Map<string, Look>();
  #segs?: SegmentationsOpen;
  /** Each segmentation a scene placed in a sequence, by that sequence's key in the scene (TRACKING-LIST 34). */
  #sceneSeq = new Map<string, string>();

  #segEntry(id: string) { return this.#core.listOf(SEGMENTATION.name).find((e) => e.id === id); }
  #displayOf(id: string): string | undefined { return ((this.#segEntry(id)?.describe.refs as { display?: string[] } | undefined)?.display ?? [])[0]; }
  /** A segmentation's structures' names, in its order (read through a hold of the module's own for the moment). */
  #names(id: string): string[] {
    const h = this.#core.use<SegmentationData>(id, BY);
    if (!h) return [];
    try { return h.data.structures.map((s) => s.name || String(s.value)); } finally { this.#core.release(h.hold); }
  }
  #lookOf(id: string): Look | undefined {
    const display = this.#displayOf(id);
    const d = display ? this.#core.peek<SegmentationDisplayData>(display) : undefined;
    return d ? { names: this.#names(id), d, id } : undefined;
  }

  /** A SEGMENTATION ON A FRAME JOINS THE COMPANION WHOSE MEMBERS CARRY ITS NAME, at the frame's index value, else a new
   *  companion of one; a newer one at an index replaces the older, which becomes an ordinary segmentation again (version 1's
   *  joinSequence). It takes the look of its companion's member on screen (STEP-7.md, R3-4); a scene opens each companion's
   *  member for the frame saved first (load-save/page/scene-open.ts), so that one is the member on screen when the others
   *  join. Only a series this module holds; a segmentation already a member, or on no frame, is left as it is. */
  #join(seg: string, again = true): void {
    if (memberOf(this.#core, seg)) return;
    const e = this.#segEntry(seg);
    const scan = e?.describe.scan as string | undefined;
    const s = scan ? seriesOf(this.#core, scan) : undefined;
    if (!e || !s || !this.#made.has(s.id)) return;
    // A SCENE'S SEGMENTATION JOINS AS THE SCENE PLACED IT (TRACKING-LIST 34; version 1 read a scene's sequences as they were
    // written): one whose node names a sequence joins the members of that sequence, whatever their names; one the scene
    // holds outside any sequence stays an ordinary segmentation. What the scene says of it is what the Segmentations
    // module keeps of its node (`kept`: its `type`, its `sequence`), listed there just after the core has it, so asked
    // again once. A segmentation made here (an AI result) joins by its name, as before.
    const listed = this.#segs?.list().find((x) => x.segmentation === seg);
    if (this.#segs && !listed && again) { queueMicrotask(() => this.#join(seg, false)); return; }
    const kept = listed?.kept as Record<string, unknown> | undefined;
    const placed = kept?.type === "segmentation" && typeof kept.referenceImage === "string";
    const sceneSeq = placed && typeof kept.sequence === "string" ? kept.sequence : undefined;
    if (placed && !sceneSeq) return;
    if (sceneSeq) this.#sceneSeq.set(seg, sceneSeq);
    const index = s.info.indexValues[s.at];
    const comps = s.info.companions.map((c) => ({ name: c.name, members: [...c.members] }));
    let name = e.name;
    let k = sceneSeq
      ? comps.findIndex((c) => c.members.some((m) => this.#sceneSeq.get(m.segmentation) === sceneSeq))
      : comps.findIndex((c) => c.name === name);
    // A family the scene placed takes its members' name, or, when another family has it, a name of its own (a companion's
    // name is only how this module tells them apart; nothing shows it).
    if (sceneSeq && k < 0) for (let n = 2; comps.some((c) => c.name === name); n++) name = `${e.name} \u2063${n}`;
    const shownBefore = k >= 0 ? memberForFrame(s.info, k, chosenAt(s)) : undefined;
    if (k < 0) { comps.push({ name, members: [] }); k = comps.length - 1; }
    const at = comps[k].members.findIndex((m) => m.index === index);
    if (at >= 0) comps[k].members[at] = { index, segmentation: seg };
    else {
      comps[k].members.push({ index, segmentation: seg });
      const order = new Map(s.info.indexValues.map((v, i) => [v, i]));
      comps[k].members.sort((a, b) => (order.get(a.index) ?? 0) - (order.get(b.index) ?? 0));
    }
    const look = shownBefore && shownBefore !== seg ? this.#lookOf(shownBefore) : this.#lastLook.get(`${s.id}#${comps[k].name}`);
    this.#core.change(s.id, { ...s.info, companions: comps }, BY);
    if (look) this.#apply(look, seg);
    // ONE NAME ON EVERY FRAME (2026-12-21; the critic of the one row, finding 7): the family renamed, a frame's result made
    // again by its network joins by the family's first name and takes the name it has now. A scene's members keep theirs.
    const named = !sceneSeq && shownBefore && shownBefore !== seg ? this.#core.nameOf(shownBefore) : undefined;
    if (named && named !== e.name) this.#core.rename(seg, named, BY);
  }

  /** A member let go (Remove from scene): out of its companion, an empty companion gone; the member now on screen takes the
   *  companion's last look (version 1's: "a member deleted leaves its look to the next"). */
  #leave(seg: string): void {
    this.#sceneSeq.delete(seg);
    for (const id of this.#made.keys()) {
      const info = this.#core.peek<SeriesInfoData>(id);
      const k = info ? info.companions.findIndex((c) => c.members.some((m) => m.segmentation === seg)) : -1;
      if (!info || k < 0) continue;
      const comps = info.companions.map((c, i) => ({ name: c.name, members: i === k ? c.members.filter((m) => m.segmentation !== seg) : [...c.members] }));
      const now = comps[k].members.length ? memberForFrame({ ...info, companions: comps }, k, chosenAt({ info, player: this.#core.peek<SeriesPlayerData>(info.player) })) : undefined;
      this.#core.change(id, { ...info, companions: comps.filter((c) => c.members.length) }, BY);
      const look = this.#lastLook.get(`${id}#${info.companions[k].name}`);
      if (now && look) this.#apply(look, now);
      if (!comps[k].members.length) this.#lastLook.delete(`${id}#${info.companions[k].name}`);
    }
  }

  /** BEFORE A STEP (the player calls it before it writes the frame, as version 1 handed over before it moved the views:
   *  STEP-7.md, R4-10): each companion's member arriving takes the look of the member leaving, by structure name (the
   *  number only where a structure has no name), only what differs; so "an aorta switched off stays off through the beat". */
  beforeFrame(info: string, next: number): void {
    const s = this.#core.peek<SeriesInfoData>(info);
    if (!s || !this.#made.has(info)) return;
    const cur = chosenAt({ info: s, player: this.#core.peek<SeriesPlayerData>(s.player) });
    s.companions.forEach((_c, k) => {
      const from = memberForFrame(s, k, cur), to = memberForFrame(s, k, next);
      if (!to || from === to) return;
      const look = (from ? this.#lookOf(from) : undefined) ?? this.#lastLook.get(`${info}#${s.companions[k].name}`);
      if (look) this.#apply(look, to);
    });
  }

  /** The look `from` given to segmentation `to`: its switches, opacity and place in the drawing order, and per structure by
   *  name its visibility, opacity and color (version 1's list). One line, only when something differs. AND ITS FOLDED
   *  GROUPING (Ron, 2026-11-27, "Yes": one grouping on every frame). Version 1's 3D drew every frame with the family's
   *  look from the member shown, its folds included (livescene.ts familyLook at v1); its 2D drew each member's own folds
   *  and handed none over at a step (:3511). Here the Segmentations module folds the arriving member at the same rows of
   *  its tree as the member it was read from, while that one is open, each group in its own structures' colors (the
   *  panel makes the groups again when the colors handed over change). The person's folding reaches every member at once
   *  (the panel's), so at a step this is for a member that joined since; a member removed leaves nothing to fold from. */
  #apply(from: Look, to: string): void {
    this.#applyFolds(from, to, true);
    const display = this.#displayOf(to);
    const td = display ? this.#core.peek<SegmentationDisplayData>(display) : undefined;
    if (!display || !td) return;
    const tn = this.#names(to);
    const j = tn.map((n) => from.names.indexOf(n));
    const pick = (mine: readonly number[], theirs: readonly number[] | undefined, width: number) => mine.map((v, x) => {
      const i = Math.floor(x / width), f = j[i];
      return f >= 0 && theirs && theirs.length > f * width + (x % width) ? theirs[f * width + (x % width)] : v;
    });
    const patch: Record<string, unknown> = {
      visible: from.d.visible, visible3D: from.d.visible3D, opacity: from.d.opacity,
      ...(from.d.order !== undefined ? { order: from.d.order } : {}),
      structureVisible: pick(td.structureVisible, from.d.structureVisible, 1),
      structureOpacity: pick(td.structureOpacity, from.d.structureOpacity, 1),
      colors: pick(td.colors, from.d.colors, 3),
    };
    // EACH STRUCTURE'S OWN SWITCHES IN THE SLICES AND IN 3D (2026-12-13; core/kinds.ts structureVisible2D), handed over by
    // name as its visibility is; none on either side is every one on, so a family without them changes nothing.
    const ones = td.structureVisible.map(() => 1);
    if (td.structureVisible2D || from.d.structureVisible2D) patch.structureVisible2D = pick(td.structureVisible2D ?? ones, from.d.structureVisible2D ?? from.d.structureVisible.map(() => 1), 1);
    if (td.structureVisible3D || from.d.structureVisible3D) patch.structureVisible3D = pick(td.structureVisible3D ?? ones, from.d.structureVisible3D ?? from.d.structureVisible.map(() => 1), 1);
    this.#core.setAppearance(display, patch, BY);
  }

  #applyFolds(from: Look, to: string, again: boolean): void {
    const segs = this.#segs;
    if (!segs || !from.id || from.id === to) return;
    // A member being opened is listed by the Segmentations module after the core has it: asked again once it is.
    if (!segs.list().some((x) => x.segmentation === to)) { if (again) queueMicrotask(() => this.#applyFolds(from, to, false)); return; }
    segs.foldLike(to, from.id);
  }

  /** A shown member's look changed (by anyone): kept as its companion's last look. */
  #noteLook(id: string): void {
    for (const info of this.#made.keys()) {
      const s = this.#core.peek<SeriesInfoData>(info);
      if (!s?.companions.length) continue;
      const cur = chosenAt({ info: s, player: this.#core.peek<SeriesPlayerData>(s.player) });
      s.companions.forEach((_c, k) => {
        const m = memberForFrame(s, k, cur);
        if (m && this.#displayOf(m) === id) { const look = this.#lookOf(m); if (look) this.#lastLook.set(`${info}#${s.companions[k].name}`, look); }
      });
    }
  }

  /** Stops listening and lets go of everything it made (tests; the module switched off at the next start). */
  close(): void {
    for (const s of this.#stops.splice(0)) s();
    for (const [id, m] of [...this.#made]) { this.#made.delete(id); this.#core.release(m.info); this.#core.release(m.player); }
  }
}

/** A member's look as it was: its structures' names and its display's values. */
/** A member's look: its structures' names in its order, its display, and the member it was read from (whose folding the
 *  next takes while it is open). */
interface Look { names: string[]; d: Readonly<SegmentationDisplayData>; id?: string }

/** EVERY FRAME OF A SERIES THAT PLAYS READY ON THE CARD BEFORE THE FIRST PLAY (step 7 piece 7; version 1's, load-panel.ts
 *  :1249-1269 at the branch v1: without it the first loop of Play waited for each frame's upload, "the stutter before the
 *  heart beat"). The Sequences module's own since 2026-12-12 (CORE-DESIGN-PLAN.md, seventh draft, piece B4; the 11-28
 *  review, finding 4: page/main.ts did it), given the views' `prepare` and the status line by the page. Once for each
 *  series' information as it arrives, and only for a series that plays (core/series-info.ts seriesPlays: a time rising
 *  frame by frame); a diffusion scan's frames are made when first shown, as in version 1. The frame chosen first, which
 *  the views show; the status line says each, as version 1's did, and the time it took; the end only while the series is
 *  open (a Remove during it said otherwise; the critic of piece 7, its nits). Returns the stop. */
export function makeFramesReady(core: Pick<Core, "onListChange" | "peek" | "nameOf">, prepare: (frames: readonly string[], step: (i: number, n: number) => void) => Promise<number>,
  say: (text: string) => void): () => void {
  const prepared = new Set<string>();
  return core.onListChange((id, kind) => {
    if (kind !== SERIES_INFO.name || prepared.has(id)) return;
    const info = core.peek<SeriesInfoData>(id);
    if (!info) return;
    prepared.add(id);
    if (!seriesPlays(info)) return;
    const at = core.peek<SeriesPlayerData>(info.player)?.frame ?? 0;
    const order = [...info.frames.slice(at), ...info.frames.slice(0, at)];
    const name = core.nameOf(id) ?? "The series";
    const t = performance.now();
    void prepare(order, (i, n) => say(`${name}: preparing frame ${i + 1} of ${n}…`)).then((made) => {
      if (made && core.peek(id)) say(`${name}: ${made} frames ready (${((performance.now() - t) / 1000).toFixed(1)} s)`);
    }, (e) => console.warn(`Albula: ${name}: its frames were not made ready: ${e}`));
  });
}
