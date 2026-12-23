// THE SCANS OPEN NOW (step 3a), in the Scenes module (saving and opening scenes are Load / Save's, Ron 2026-11-19): the one place that
// opens a series, names a scan and closes one. Load / Save opens through it, the Scenes list shows it, renames and closes
// through it, and the views are told before a scan goes. It holds the page's holds on the core's entries; the voxels are
// the core's.
//
// Every volume of a series opens (STEP-3.md item 6), one after the other, so two large ones are never read at once;
// nothing plays (the sequencer, step 7).

import type { Core, Hold } from "../../core/core.ts";
import { setWarning, spacingWarning } from "../../core/warnings.ts";
import { drawnWith } from "../../core/series-info.ts";
import type { ScanData } from "../../core/kinds.ts";
import { copyVolumes } from "../../core/zarr-copy.ts";
import { SCAN } from "../../core/kinds.ts";
import { runsOf, type StackInput, stackVoxels } from "./stack.ts";
import { setMaximumRange } from "../../core/volume/max-range.ts";
import { setShownUnit } from "../../core/shown-unit.ts";
import { SUV_DRAWN, suvOf, type SuvOf, suvReading } from "../shared/suv.ts";
import { tracerOf } from "../shared/organ-uptake.ts";
import { type ProbeModuleRow, type Vec3, voxelAt } from "../../core/probe.ts";
import type { CopyFrom, OpenResult, OpenScan, ScansOpen, SeriesName } from "./declaration.ts";
export type { CopyFrom, Opened, OpenResult, OpenScan, ScansOpen, SeriesName } from "./declaration.ts";

const PAGE = "open scans";

/** An open scan and this list's holds on its entries. */
type Held = { scan: OpenScan; holds: Hold[] };

export class OpenScans implements ScansOpen {
  #core: Core;
  #open: Held[] = [];
  #listeners = new Set<() => void>();
  /** Told before a scan is let go, so every view showing it lets go first. */
  #closing = new Set<(scan: string) => void>();
  /** THE STACKS (Two Studies piece 4; STACK-PLAN.md): each one contrast run's passes made into one scan for display, held
   *  by this list, apart from `#open`; which pass each slice came from. Worked out again whenever the scans open change. */
  #stacks: { scan: OpenScan; hold: Hold; of: string[]; from: Uint8Array; firstK: number[]; stepSign: number[]; counts: number[]; overlap: "lower" | "upper" }[] = [];
  /** The series opened with uneven slices, by their warning's key. */
  #uneven = new Map<string, Uneven>();

  constructor(core: Core) {
    this.#core = core;
  }

  /** THE SCANS OPEN NOW, each a copy, `display` the display it is drawn with: for a frame of a series the series' own (the
   *  core's reader, core/series-info.ts; Ron, 2026-11-26, 21:58, "Yes, share"), worked out at each call, since a series'
   *  information is made after its scans (version 4; STEP-7.md, R4-7). */
  list(): OpenScan[] {
    return this.#open.map((o) => this.#seen(o.scan));
  }

  stacks(): OpenScan[] {
    return this.#stacks.map((t) => ({ ...this.#seen(t.scan), stack: { of: [...t.of], overlap: t.overlap } }));
  }

  stackOf(scan: string): string | undefined {
    return this.#stacks.find((t) => t.of.includes(scan))?.scan.scan;
  }

  placeInStack(pass: string): { stack: string; k0: number; up: boolean; zlo: number; zhi: number; order: number; shown: [number, number]; count: number } | undefined {
    const t = this.#stacks.find((x) => x.of.includes(pass));
    if (!t) return undefined;
    const i = t.of.indexOf(pass);
    // Every slice of the pass (not only those the stack shows): where two overlap, the lower pass is merged over the upper.
    const up = t.stepSign[i] > 0, n = t.counts[i];
    // The order the 3D merge writes them in, the pass shown in an overlap last (over the other).
    const order = t.overlap === "lower" ? i : t.of.length - 1 - i;
    // The pass's own slices the stack shows (for the slice views, which draw its segmentations only there).
    const a = t.from.indexOf(i), z = t.from.lastIndexOf(i);
    const shown: [number, number] = up ? [t.firstK[i] - z, t.firstK[i] - a] : [a - t.firstK[i], z - t.firstK[i]];
    return { stack: t.scan.scan, k0: t.firstK[i], up, zlo: up ? t.firstK[i] - (n - 1) : t.firstK[i], zhi: up ? t.firstK[i] : t.firstK[i] + n - 1, order, shown, count: n };
  }

  passAt(stack: string, k: number): { scan: string; k: number } | undefined {
    const t = this.#stacks.find((x) => x.scan.scan === stack);
    if (!t || !Number.isInteger(k) || k < 0 || k >= t.from.length) return undefined;
    const i = t.from[k];
    // The pass's own slice: the stack's k runs down the body from its top; the pass's own k from its origin.
    return { scan: t.of[i], k: t.stepSign[i] > 0 ? t.firstK[i] - k : k - t.firstK[i] };
  }

  /** THE RUNS AMONG THE PASSES OPEN NOW, as stacks: a stack whose passes still form a run stays; one that no longer does
   *  goes (the views let go first); a new run gets a stack. */
  #restack(): void {
    const bySeries = new Map<string, { o: Held; data: ScanData }[]>();
    for (const o of this.#open) {
      if (o.scan.timing?.kind !== "acquisition" || o.scan.timing.timeSec === undefined) continue;
      const data = this.#core.read<ScanData>(o.holds[0])?.data;
      if (!data) continue;
      const key = `${o.scan.database}|${o.scan.series}`;
      if (!bySeries.has(key)) bySeries.set(key, []);
      bySeries.get(key)!.push({ o, data });
    }
    const runs: { of: string[]; passes: { o: Held; data: ScanData }[] }[] = [];
    for (const ps of bySeries.values()) {
      for (const of of runsOf(ps.map(({ o, data }) => ({ scan: o.scan.scan, dims: data.dims, ijkToRAS: data.ijkToRAS, timeSec: o.scan.timing!.timeSec, dtype: data.voxels.constructor.name })))) {
        runs.push({ of, passes: of.map((id) => ps.find((p) => p.o.scan.scan === id)!) });
      }
    }
    const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
    for (const t of [...this.#stacks]) if (!runs.some((r) => same(r.of, t.of))) this.#dropStack(t.scan.scan);
    for (const r of runs) if (!this.#stacks.some((t) => same(t.of, r.of))) this.#makeStack(r.passes);
  }

  /** WHERE TWO PASSES OVERLAP, WHICH ONE A STACK SHOWS (Ron, 2026-12-06: the lower, "and allow the user to switch";
   *  2026-12-11: "one switch per row"): the stack made again with the other choice, in its place (the views that showed it
   *  are told it closes, and the page shows the new one there). Gives the new stack's entry. */
  setOverlap(stack: string, overlap: "lower" | "upper"): string | undefined {
    const t = this.#stacks.find((x) => x.scan.scan === stack);
    if (!t || t.overlap === overlap) return t?.scan.scan;
    const passes = t.of.map((id) => this.#open.find((o) => o.scan.scan === id)).filter((o): o is Held => !!o)
      .map((o) => ({ o, data: this.#core.read<ScanData>(o.holds[0])!.data }));
    if (passes.length !== t.of.length || passes.some((p) => !p.data)) return undefined;
    this.#dropStack(stack);
    const made = this.#makeStack(passes, overlap);
    this.#changed();
    return made;
  }

  /** Where a stack's passes overlap (by more than one slice): the passes shown there now and the others, by their labels;
   *  none without an overlap. */
  overlapOf(stack: string): { shown: string[]; other: string[]; overlap: "lower" | "upper" } | undefined {
    const t = this.#stacks.find((x) => x.scan.scan === stack);
    if (!t) return undefined;
    const label = (i: number) => { const o = this.#open.find((x) => x.scan.scan === t.of[i])?.scan; return o ? o.copyLabel || o.label : ""; };
    const shown = new Set<number>(), other = new Set<number>();
    for (let i = 0; i + 1 < t.of.length; i++) {
      // Passes i (upper) and i + 1 (lower) overlap when the upper's lowest slice lies below the lower's highest. Not when
      // they share one slice only (study 2's abdomen and pelvis at -475 mm): one pass on each side of the switch would show
      // the same (the overlap switch's critic, 2026-12-11, finding 4; core/views/scout-bars.ts overlapsOf, the same rule).
      const upLow = t.stepSign[i] > 0 ? t.firstK[i] : t.firstK[i] + t.counts[i] - 1;
      const lowHigh = t.stepSign[i + 1] > 0 ? t.firstK[i + 1] - (t.counts[i + 1] - 1) : t.firstK[i + 1];
      if (lowHigh >= upLow) continue;
      (t.overlap === "lower" ? shown : other).add(i + 1);
      (t.overlap === "lower" ? other : shown).add(i);
    }
    return shown.size ? { shown: [...shown].map(label), other: [...other].map(label), overlap: t.overlap } : undefined;
  }

  #makeStack(passes: { o: Held; data: ScanData }[], overlap: "lower" | "upper" = "lower"): string | undefined {
    const inputs: StackInput[] = passes.map(({ o, data }) => ({ scan: o.scan.scan, dims: data.dims, ijkToRAS: data.ijkToRAS, timeSec: o.scan.timing!.timeSec, voxels: data.voxels }));
    const st = stackVoxels(inputs, overlap);
    const first = passes[0].o.scan;
    const labels = passes.map(({ o }) => o.scan.copyLabel || o.scan.label);
    const range: [number, number] | undefined = passes.every(({ data }) => data.range)
      ? [Math.min(...passes.map(({ data }) => data.range![0])), Math.max(...passes.map(({ data }) => data.range![1]))] : undefined;
    const name = `${first.seriesName} · ${labels.join(" + ")}`;
    // DRAWN WITH ITS FIRST PASS'S DISPLAY (critic of the plan, finding 4; the precedent of a series' frames, core/series-info.ts):
    // one window and level for what is on screen, set from the view or the Volumes module alike, saved with the pass.
    const display = first.display;
    const a = this.#core.add(SCAN.name, { voxels: st.voxels, dims: st.dims, ijkToRAS: st.ijkToRAS, ...(range ? { range } : {}) } satisfies ScanData, PAGE,
      { dims: st.dims, ijkToRAS: st.ijkToRAS, comps: 1, label: labels.join(" + "), stackOf: passes.map(({ o }) => o.scan.scan), refs: { display: [display] } }, name);
    if (!a.ok) {
      console.warn(`Albula: a stack not made: ${a.reason}`);
      return undefined;
    }
    // The place in the stack of each pass's own slice 0 (its bottom when its k runs up the body), which way its k runs, and
    // its slice count.
    const top = st.ijkToRAS[11], step = -st.ijkToRAS[10];
    const firstK = passes.map(({ data }) => Math.round((top - data.ijkToRAS[11]) / step));
    const stepSign = passes.map(({ data }) => Math.sign(data.ijkToRAS[10]));
    const { timing: _t, ...rest } = first;
    const scan: OpenScan = { ...rest, scan: a.id, display, label: labels.join(" + "), copyLabel: labels.join(" + ") };
    this.#stacks.push({ scan, hold: a.hold, of: passes.map(({ o }) => o.scan.scan), from: st.from, firstK, stepSign, counts: passes.map(({ data }) => data.dims[2]), overlap });
    return a.id;
  }

  #dropStack(stack: string): void {
    const i = this.#stacks.findIndex((t) => t.scan.scan === stack);
    if (i < 0) return;
    for (const fn of this.#closing) fn(stack);
    const [gone] = this.#stacks.splice(i, 1);
    this.#core.release(gone.hold);
    // Its memory freed now: a stack's size is its own, so the core's spare kept for reuse would wait for a scan of the
    // same size that seldom comes (code critic of 2026-12-11, finding 4).
    this.#core.dropSpares(0);
  }

  #seen(s: OpenScan): OpenScan {
    return { ...s, display: drawnWith(this.#core, s.scan) ?? s.display };
  }

  /** The name a person sees for an open scan (the core's, which renaming changes). */
  nameOf(scan: string): string {
    return this.#core.nameOf(scan) ?? "";
  }

  /** Is this series open already (any of its volumes)? */
  isOpen(database: string, series: string): boolean {
    return this.#open.some((o) => o.scan.database === database && o.scan.series === series);
  }

  /** The open scans of patients other than this one, to ask before mixing two patients on screen. */
  otherPatients(database: string, patient: string): OpenScan[] {
    return this.list().filter((s) => s.database !== database || s.patient !== patient);
  }

  /** Opens every volume of a working copy it is handed (only those named in `from.volumes`, when it names some): a series' (the database module asked for it first, by whoever
   *  opens: Ron, 2026-11-17, 10:47, "A") or a looked-at file's. A series' fields are named as today names an opened
   *  series; a volume file's name is used as it is. */
  async openCopy(copy: URL, from: CopyFrom): Promise<OpenResult> {
    const base = typeof from.name === "string" ? from.name : seriesName(from.name);
    const modality = typeof from.name === "object" && from.name.modality ? from.name.modality : undefined;
    return await this.#openCopy(copy, from.database, from.series, from.patient, base, from.notice, from.since ?? performance.now(), modality, from.volumes);
  }

  async #openCopy(copy: URL, database: string, series: string, patient: string, base: string, notice: string | undefined, t0: number, modality?: string, only?: number[]): Promise<OpenResult> {
    let labels: string[];
    try {
      labels = await copyVolumes(copy);
    } catch (e) {
      return { ok: false, why: (e as Error).message };
    }
    if (!labels.length) return { ok: false, why: "The working copy holds no volume." };
    labels = distinctLabels(labels);
    const opened: OpenScan[] = [];
    const warnings: string[] = [];
    const uneven: Uneven["volumes"] = [];
    // ONLY THE VOLUMES ASKED FOR, when some are named (version 7; the critic of the afternoon fixes, 2026-12-13, finding 4):
    // the others are not read (a series' passes open already stay as they are).
    if (only && !only.some((v) => v >= 0 && v < labels.length)) return { ok: false, why: "None of the volumes asked for is in the working copy." };
    for (let v = 0; v < labels.length; v++) {
      if (only && !only.includes(v)) continue;
      const r = await this.#core.loadScan(copy, v, PAGE, labels.length > 1 ? `${base} · ${labels[v] || `volume ${v + 1} of ${labels.length}`}` : base);
      if ("ok" in r) {
        // What was opened of this series goes again: half a series on screen would look like all of it.
        for (const s of opened) this.close(s.scan);
        return { ok: false, why: labels.length > 1 ? `Volume ${v + 1} of ${labels.length} could not be read: ${r.reason}` : r.reason };
      }
      const label = labels.length > 1 ? labels[v] || `volume ${v + 1} of ${labels.length}` : "";
      const scan: OpenScan = { scan: r.scan.id, display: r.display.id, database, series, patient, volume: v, volumes: labels.length, seriesName: base, label, ...(modality ? { modality } : {}),
        copyLabel: r.label, ...(r.timing ? { timing: r.timing } : {}) };
      this.#open.push({ scan, holds: [r.scan, r.display] });
      // Its frame of reference as its header gives it (the scans of one patient coordinate system: a PET/CT's PET and CT).
      const fr = r.kept?.tags?.FrameOfReferenceUID;
      if (fr) this.#frame.set(r.scan.id, String(Array.isArray(fr) ? fr[0] : fr));
      opened.push(scan);
      // A PET SCAN'S SUV (2026-12-16; PET-CT-PLAN.md piece 1, minimal): from the header its copy keeps, through Steve's code
      // (../shared/suv.ts). Its projection in 3D is drawn SUV 0 to 5 (Ron's answer of 2026-12-15), given to the core in the
      // scan's own values; without SUV, the core draws its own range and says why (core/volume/max-range.ts).
      if (modality === "PT") {
        const suv = suvOf(r.kept);
        this.#suv.set(r.scan.id, suv);
        // Its tracer, for the organs whose uptake may be left out of its projection (../shared/organ-uptake.ts).
        this.#tracer.set(r.scan.id, tracerOf(r.kept));
        setMaximumRange(this.#core, r.scan.id, "factor" in suv
          ? { range: [SUV_DRAWN[0] / suv.factor, SUV_DRAWN[1] / suv.factor], said: `SUV ${SUV_DRAWN[0]} to ${SUV_DRAWN[1]}` }
          : { why: suv.why });
        // Its window and level shown in SUV in the slice views (PET-CT-PLAN.md piece 4; core/shown-unit.ts); stored as its own.
        // Without SUV, its own unit (factor 1; the SUV critic of 2026-12-16, finding 2): "W:30000 L:15000 Bq/mL".
        setShownUnit(this.#core, r.scan.id, "factor" in suv ? { factor: suv.factor, unit: "SUV" } : suv.unit ? { factor: 1, unit: suv.unit } : undefined);
      }
      // A GAP OR AN OVERLAP IN THE SLICE POSITIONS (today's notice, load-panel.ts; second critic, 2026-09-17, finding 4).
      const irr = r.irregularSpacing;
      // In the warnings icon since 2026-11-26 (Ron: "q2 yes"), one warning per series while any of its volumes is open,
      // each uneven volume named, as version 1 said each (load-panel.ts:1315-1319 at v1). KEPT BY THE CORE'S ENTRIES, not
      // by the database and series, which a rename of the database or a file put into one changes while it is open (the
      // night critic of 2026-11-26, findings 1 and 10). The words below stay for the opener's own record.
      if (irr) uneven.push({ scan: r.scan.id, label, atSlice: irr.atSlice, worstMm: irr.worstMm, at: slicePosition(this.#core.read<ScanData>(r.scan)?.data.ijkToRAS, irr.atSlice) });
      if (irr && !warnings.length) warnings.push(`WARNING: the slices of ${base} are not evenly spaced — slice ${irr.atSlice + 1} is ${irr.worstMm.toFixed(1)} mm off a regular grid (a gap or an overlap in the acquisition). Positions near there are wrong on screen, and a segmentation saved from this volume would be too`);
    }
    if (uneven.length) this.#uneven.set(`spacing:${uneven[0].scan}`, { volumes: uneven });
    this.#restack();
    this.#changed();
    // Read as the list gives them, after its notice, in which a series' information is made (STEP-7.md, R4-7).
    return { ok: true, scans: opened.map((s) => this.#seen(s)), notice, ms: performance.now() - t0, warnings };
  }

  /** An open scan's voxels, size, place, type and name, for saving it as a file (Load / Save's As a file…, step 3b);
   *  nothing if it is not open. Read through this list's own hold. */
  volumeOf(scan: string): { dims: [number, number, number]; ijkToRAS: number[]; data: ScanData["voxels"]; dtype: string; name: string } | undefined {
    const o = this.#open.find((x) => x.scan.scan === scan);
    const d = o ? this.#core.read<ScanData>(o.holds[0])?.data : undefined;
    if (!o || !d) return undefined;
    const dtype = d.voxels instanceof Int16Array ? "<i2" : d.voxels instanceof Uint16Array ? "<u2" : d.voxels instanceof Uint8Array ? "|u1"
      : d.voxels instanceof Int8Array ? "|i1" : d.voxels instanceof Float32Array ? "<f4" : d.voxels instanceof Int32Array ? "<i4" : "<u4";
    return { dims: d.dims, ijkToRAS: [...d.ijkToRAS], data: d.voxels, dtype, name: this.nameOf(scan) };
  }

  /** A series of many volumes renamed as one (Load / Save's list): each volume is named "<name> · <its label>". */
  renameSeries(database: string, series: string, name: string): boolean {
    const t = name.trim();
    const all = this.#open.filter((o) => o.scan.database === database && o.scan.series === series);
    if (!t || !all.length) return false;
    for (const o of all) {
      const r = this.#core.rename(o.scan.scan, o.scan.label ? `${t} · ${o.scan.label}` : t, PAGE);
      if (!r.ok) return false;
      o.scan.seriesName = t;
    }
    // Its stacks follow the series' name (critic of the plan, finding 9).
    for (const st of this.#stacks.filter((x) => x.scan.database === database && x.scan.series === series)) {
      this.#core.rename(st.scan.scan, `${t} · ${st.scan.label}`, PAGE);
      st.scan.seriesName = t;
    }
    this.#changed();
    return true;
  }

  rename(scan: string, name: string): boolean {
    const t = name.trim();
    if (!t || !this.#open.some((o) => o.scan.scan === scan)) return false;
    const r = this.#core.rename(scan, t, PAGE);
    if (r.ok) this.#changed();
    return r.ok;
  }

  /** A database renamed (Manage databases): the scans open from it say its new name, so what is asked of it later (its
   *  copies, a save) goes to the right place. The scans themselves are untouched. */
  databaseRenamed(from: string, to: string): void {
    let any = false;
    for (const o of [...this.#open, ...this.#stacks]) if (o.scan.database === from) { o.scan.database = to; any = true; }
    if (any) this.#changed();
  }

  /** A SCAN OPENED FROM A FILE, PUT INTO A DATABASE (step 6 piece 4d): from now on it says the database and series it went
   *  into (one volume, as a file's working copy is), its patient and the kind of scan. The core's entry is the same, so its
   *  name, how it is shown and what lies on it stay. Only a scan whose series is a file's id (the scratch place's "file-…"). */
  filePutInto(scan: string, to: { database: string; series: string; patient: string; modality: string }): boolean {
    const o = this.#open.find((x) => x.scan.scan === scan);
    if (!o || !o.scan.series.startsWith("file-") || !to.database || !to.series) return false;
    o.scan.database = to.database;
    o.scan.series = to.series;
    o.scan.patient = to.patient;
    o.scan.volume = 0;
    o.scan.volumes = 1;
    o.scan.modality = to.modality;
    this.#changed();
    return true;
  }

  /** A PET scan's SUV factor, or why it has none (set at opening); nothing for another scan. */
  suvOf(scan: string): SuvOf | undefined {
    return this.#suv.get(scan);
  }
  #suv = new Map<string, SuvOf>();

  /** A PET scan's tracer as its header names it, with the words it was read from (set at opening); nothing for another scan. */
  tracerOf(scan: string): ReturnType<typeof tracerOf> | undefined {
    return this.#tracer.get(scan);
  }
  #tracer = new Map<string, ReturnType<typeof tracerOf>>();

  /** A scan's frame of reference as its header gives it, if it does. */
  frameOf(scan: string): string | undefined {
    return this.#frame.get(scan);
  }
  #frame = new Map<string, string>();

  /** A PET SCAN'S SUV UNDER THE POINTER, the readout's line (PET-CT-PLAN.md piece 4): its value at the point times its factor,
   *  "4.21 SUV (body weight)"; without SUV, why, dimmed. None for a scan of another kind, or a point outside it. */
  suvRow(scan: string, ras: Vec3, name?: string): ProbeModuleRow | undefined {
    const suv = this.#suv.get(scan);
    const o = suv ? this.#open.find((x) => x.scan.scan === scan) : undefined;
    const d = o ? this.#core.read<ScanData>(o.holds[0])?.data : undefined;
    const ijk = d ? voxelAt(d.ijkToRAS, d.dims, ras) : undefined;
    if (!suv || !d || !ijk) return undefined;
    // Named as the image line above names it (the SUV critic of 2026-12-16, finding 11).
    const source = name ?? this.nameOf(scan);
    if ("why" in suv) return { text: suv.unit ? `In ${suv.unit}. ${suv.why}` : suv.why, source, none: true };
    return { text: suvReading(d.voxels[(ijk[2] * d.dims[1] + ijk[1]) * d.dims[0] + ijk[0]] * suv.factor), source, ijk };
  }

  /** Closes one scan: the views let go first, then this list; the core frees it when nobody holds it. */
  close(scan: string): void {
    this.#closeOne(scan);
    if (!this.#batch) {
      this.#restack();
      this.#core.dropSpares(60_000);
      this.#changed();
    }
  }

  /** Closing many at once (a series, a scene): the runs are worked out once at the end, not after each (code critic of
   *  2026-12-11, finding 4: closing a run of three made a stack of two on the way). */
  #batch = false;

  #closeOne(scan: string): void {
    // A stack closed: its passes are closed (it is made from them and has nothing of its own).
    const st = this.#stacks.find((t) => t.scan.scan === scan);
    if (st) {
      for (const p of [...st.of]) this.#closeOne(p);
      return;
    }
    const i = this.#open.findIndex((o) => o.scan.scan === scan);
    if (i < 0) return;
    // A stack made from this pass goes first (the views let go of it); the rest are stacked again below if they still form
    // a run.
    for (const t of this.#stacks.filter((x) => x.of.includes(scan))) this.#dropStack(t.scan.scan);
    for (const fn of this.#closing) fn(scan);
    const [gone] = this.#open.splice(i, 1);
    if (this.#suv.delete(scan)) { setMaximumRange(this.#core, scan, undefined); setShownUnit(this.#core, scan, undefined); }
    this.#tracer.delete(scan);
    this.#frame.delete(scan);
    for (const h of gone.holds) this.#core.release(h);
    for (const [key, u] of this.#uneven) {
      u.volumes = u.volumes.filter((v) => v.scan !== scan);
      if (!u.volumes.length) this.#uneven.delete(key), setWarning(key, undefined);
    }
  }

  /** Closes every open scan (the other patient's, when the person says so). */
  closeAll(scans = this.list().map((s) => s.scan)): void {
    this.#batch = true;
    try {
      for (const s of scans) this.#closeOne(s);
    } finally {
      this.#batch = false;
      this.#restack();
      this.#core.dropSpares(60_000);
      this.#changed();
    }
  }

  onChange(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  onClosing(fn: (scan: string) => void): () => void {
    this.#closing.add(fn);
    return () => this.#closing.delete(fn);
  }

  #changed() {
    // The spacing warnings said again with the scans' names as they are now (a rename in Scenes; setWarning says nothing
    // when the words are the same).
    for (const [key, u] of this.#uneven) {
      const first = this.#open.find((o) => o.scan.scan === u.volumes[0]?.scan)?.scan;
      if (first) setWarning(key, spacingWarning(first.seriesName, u.volumes.map((v) => ({ volume: first.volumes > 1 ? v.label : "", at: v.at, offMm: v.worstMm }))));
    }
    for (const fn of this.#listeners) fn();
  }
}

/** The uneven volumes of one series opened: each one's entry, its label, and where its worst slice lies. */
interface Uneven { volumes: { scan: string; label: string; atSlice: number; worstMm: number; at: { letter: string; mm: number } | undefined }[] }

/** WHERE A SLICE OF A SCAN LIES, in the words the slice views' bottom line uses ("S: 37.0 mm", corner-names.ts): the
 *  patient axis its slices are stacked along (the largest part of the slice direction: S for axial slices, A for
 *  coronal, R for sagittal) and the slice's centre on it. Nothing without the scan's place. */
export function slicePosition(ijkToRAS: readonly number[] | undefined, k: number): { letter: string; mm: number } | undefined {
  if (!ijkToRAS || ijkToRAS.length < 12) return undefined;
  const col = [ijkToRAS[2], ijkToRAS[6], ijkToRAS[10]].map(Math.abs);
  const axis = col.indexOf(Math.max(...col));
  return { letter: "RAS"[axis], mm: ijkToRAS[axis * 4 + 2] * k + ijkToRAS[axis * 4 + 3] };
}

/** VOLUMES OF ONE SERIES ARE TOLD APART BY THEIR NAMES (Ron, 2026-11-18, the two volumes of sub-PAT01's PA series both named
 *  "b 0": "Check why the diffusion series is listed twice"; they are two repeats of the b 0 image, 60 slices each): a
 *  label more than one volume shares gets its place in the series, "b 0, 1 of 2"; a label of its own stays as it is; an
 *  empty one is left for the caller's "volume n of m". */
export function distinctLabels(labels: readonly string[]): string[] {
  const count = new Map<string, number>();
  for (const l of labels) if (l) count.set(l, (count.get(l) ?? 0) + 1);
  return labels.map((l, v) => l && (count.get(l) ?? 0) > 1 ? `${l}, ${v + 1} of ${labels.length}` : l);
}

/** A description that says nothing ("none", "n/a", "-") counts as none (today's realDescription, load-panel.ts). */
export function realDescription(d?: string | null): string {
  const raw = (d ?? "").trim();
  return /^(=?\s*none\s*=?|n\/?a|unknown|\^|-+)$/i.test(raw) ? "" : raw;
}

/** A date as people read it (2026-09-06), from either form the record holds; empty when it is neither. */
export function dayOf(d: string | number | null | undefined): string {
  const t = String(d ?? "").trim().replace(/\.0+$/, "");
  if (/^\d{8}$/.test(t)) return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : "";
}

/** A series' name on screen, as today names an opened series (seriesLabel, load-panel.ts): the patient's ID (else the
 *  name), what the series is, and the study's date. */
export function seriesName(s: SeriesName): string {
  const desc = realDescription(s.description);
  const what = desc || (s.number != null && s.number !== "" ? `series ${s.number}` : "");
  const kind = [s.modality, what].filter(Boolean).join(" ");
  const who = (s.patientId ?? "").trim() || (s.patientName ?? "").replace(/\^+$/, "").replace(/\^/g, " ").trim();
  const when = dayOf(s.date);
  const parts = [who, kind, when].filter(Boolean);
  return parts.length ? parts.join(" · ") : "DICOM series";
}
