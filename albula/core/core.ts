// The core: the scene (Steve's own LiveScene, unchanged, in albula/steve/), the ledger beside it, and the only way in
// and out for data. Runs in the page.
//
// What it adds to Steve's scene, in our own layer (Ron, 2026-11-11: "yes, add it in our own layer"):
//   - a write that reports whether it worked: every write goes through his `write`, then the node is read back from his
//     node map and compared with what was asked; the caller gets { ok } or { ok: false, reason };
//   - a change that keeps the old version: a changeable kind's data gets a new version on each change, and the old one
//     stays while anyone holds it.
// What the scene holds: every entry's node. For "copy" kinds (small data) the node holds the data itself, so a change
// reaches the scene, not only its version number; for "pointer" kinds (scans) the node holds what describes the data
// (size, geometry), and the voxels stay in the ledger.
// And the ledger: for every piece of data, what it is, where it is (page, graphics card), which version, who holds it,
// and its bytes. A hold is an object only its holder has (`use` gives it); only that object lets go of it. When the last
// hold is let go, the piece is released: its texture destroyed, its data dropped, its node removed from the scene.
//
// Spares (Ron, 2026-11-12, "B first"): when a scan is released, its page memory and its texture on the graphics card
// are kept as spares, listed in the ledger, and the next scan of the same size is read into them. WebKit gives a released
// array's memory back only when its collector runs, which can take minutes (measured 11-12), so without spares two
// scans' worth can be held at once. The released array is handed over with ArrayBuffer.transfer(), so any reference to it
// a module kept finds it empty rather than showing the next scan's voxels -- except memory shared with the helper threads
// (in the app since 2026-11-14), which cannot be handed over and is kept as it is. `dropSpares` lets them go (the page
// does so after a while unused).
//
// Around the core: the scene is a private field, so a module cannot reach it. What the core hands out is frozen: a copy
// kind's data whole; a scan's description, size and geometry. A scan's voxels cannot be frozen in this JavaScript (a
// typed array has no read-only form here), so they are protected by checking: their sha256 is taken when they come in,
// and `verify()` compares it, with every node of the scene, against what the core wrote. Writes the core did not make
// are also seen on the scene's own change feed. Everything found is recorded once.

import { LiveScene } from "../steve/render/livescene.ts";
import type { MrsonNode } from "../steve/render/mrson.ts";
import type { Op } from "../steve/render/liveops.ts";
import { DISPLAY, type DisplayData, type Kind, type Registry, SCAN, type ScanData, SEGMENTATION, type SegmentationData } from "./kinds.ts";
import { type CopyTiming, type CopyVolume, readCopyVolume } from "./zarr-copy.ts";
import type { Unpacker } from "./unpack.ts";
import { fingerprint, isShared } from "./fingerprint.ts";
import { fillOnCard } from "./half-on-card.ts";
import { localStamp } from "./local-time.ts";

export type Result = { ok: true; id: string; version: number } | { ok: false; reason: string };

/** A hold on one entry. Only the object itself lets go of it (`release`); its fields only say whose it is. */
export interface Hold {
  readonly id: string;
  readonly user: string;
}

export interface Handle<D = unknown> {
  readonly id: string;
  readonly kind: string;
  readonly version: number;
  /** The data, frozen: the core's own object (a scan's voxels are checked, not frozen; see the header). */
  readonly data: D;
  /** This holder's hold: for reading the current version again, for the texture, and for letting go. */
  readonly hold: Hold;
}

export interface LedgerRow {
  id: string;
  kind: string;
  name: string;
  where: ("page" | "graphics card")[];
  version: number;
  /** Versions still kept because someone holds them (the current one included). */
  versionsKept: number[];
  /** Who holds it, one name per hold. */
  users: string[];
  bytes: { page: number; card: number };
}

export interface RecordRow {
  seq: number;
  at: string;
  by: string;
  id: string;
  what: "added" | "changed" | "appearance changed" | "renamed" | "released" | "changed around the core";
  version?: number;
  before?: unknown;
  after?: unknown;
}

interface Entry {
  id: string;
  kind: Kind;
  name: string;
  version: number;
  /** Every version still kept, the current one always. */
  versions: Map<number, unknown>;
  /** Every hold, with the version it holds. */
  holds: Map<Hold, number>;
  card?: { texture: GPUTexture; bytes: number; size: string };
  /** While the texture is being handed to the graphics card: the upload, so a second caller waits for the same one. */
  uploading?: Promise<GPUTexture | undefined>;
  /** For pointer kinds: the sha256 of the data as it came in. */
  digest?: Promise<string>;
  /** What describes it (its scan, its other entries), as given when it was added: what `listOf` gives back. */
  describe: Record<string, unknown>;
}

/** A released scan's memory kept for reuse: its page array's memory, or its texture on the graphics card. */
interface Spare { id: string; at: number; buffer?: ArrayBufferLike; texture?: GPUTexture; size?: string; bytes: number }

const NODE_TYPE: Record<string, string> = { "scan": "image", "display settings": "scalarVolumeDisplay" };

/** A list of finite numbers (an appearance list's value). */
function isNumbers(v: unknown): v is number[] {
  return Array.isArray(v) && v.every((x) => typeof x === "number" && Number.isFinite(x));
}

/** The same appearance value: the same number, or lists of the same numbers in the same order. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => x === b[i]);
  return a === b;
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !ArrayBuffer.isView(o)) {
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

const sha256 = fingerprint;

/** A drag begun on an entry (Core.beginDrag): its moves, its end, its cancel. */
export interface Drag {
  ok: true;
  id: string;
  /** The appearance where the drag began. */
  start: Readonly<Record<string, number>>;
  /** A change while dragging: shown at once, not recorded. */
  move(patch: Record<string, unknown>): Result;
  /** The release: one line in the record from where it began, if anything moved. */
  end(): Result;
  /** Escape: back to where it began, nothing recorded. */
  cancel(): void;
}

export class Core {
  #scene: LiveScene;
  #registry: Registry;
  #unpack: Unpacker | undefined;
  #away: ((v: ArrayBufferView) => Promise<string>) | undefined;
  #entries = new Map<string, Entry>();
  /** Who is told of a change of appearance (a panel's sliders following a drag: step 4, part 2). */
  #watchers = new Set<(id: string) => void>();
  /** Who is told when an entry is released (step 6 piece 1; critic 2026-11-21, step 6 plan round 5, P2). */
  #released = new Set<(id: string, kind: string) => void>();
  /** Who is told when an entry is added, renamed or released (step 6 piece 4: the Scenes list shows the segmentations). */
  #listChanged = new Set<(id: string, kind: string) => void>();
  /** Who is told when an entry changes to a new version (step 7 piece 1). */
  #changedWatchers = new Set<(id: string, kind: string) => void>();
  /** The drags open now, by the entry dragged (one at a time on an entry): each one's way to end itself. */
  #dragging = new Map<string, () => void>();
  #cardConversion: boolean;
  /** What the core last wrote for each node: what `verify` compares the scene with. */
  #expected = new Map<string, string>();
  #record: RecordRow[] = [];
  #found = new Set<string>();
  #seq = 0;
  #writing = false;
  #nextId = 0;
  /** Released scans' memory kept for the next scan of the same size: page arrays and textures, each with when. */
  #spares: Spare[] = [];

  /** `scene` is for tests that play the part of code holding the scene; the app never passes one. */
  /** `opts.unpack`: helper threads for unpacking a copy's pieces (unpack.ts; the page gives them); without, this thread. */
  /** `opts.away`: a scan's fingerprint taken in a helper thread when its voxels are in shared memory (unpack.ts), so the
   *  page's thread is not held while the scan goes to the screen. */
  /** `cardConversion`: the conversion on the card, on as in the app (Ron, 2026-11-14); the memory test's ?card=0 turns it
   *  off, so the numbers without it can be made again. */
  constructor(registry: Registry, opts: { scene?: LiveScene; unpack?: Unpacker; away?: (v: ArrayBufferView) => Promise<string>; cardConversion?: boolean } = {}) {
    this.#registry = registry;
    this.#cardConversion = opts.cardConversion ?? CARD_CONVERSION;
    this.#unpack = opts.unpack;
    this.#away = opts.away;
    this.#scene = opts.scene ?? new LiveScene("http://localhost/", []);
    this.#scene.subscribe((c) => {
      if (this.#writing) return;
      this.#note({ by: c.origin || "unknown", id: c.id, what: "changed around the core", after: c.kind });
    });
  }

  // ── in ──────────────────────────────────────────────────────────────────────

  /** Adds a piece of data of a registered kind, held by `user` from the start. `describe` is what the scene shows of a
   *  pointer kind (never the bulk data); a copy kind's node holds its data itself. */
  add(kindName: string, data: unknown, user: string, describe: Record<string, unknown> = {}, name = ""):
    { ok: true; id: string; version: number; hold: Hold } | { ok: false; reason: string } {
    const kind = this.#registry.get(kindName);
    if (!kind) return { ok: false, reason: `No kind named "${kindName}" is registered.` };
    // An appearance's values are checked as a change of them is (finding 10: a reversed threshold was taken when added,
    // as a scene read back would add it).
    if (kind.appearance && data && typeof data === "object") {
      const whole = data as Record<string, unknown>;
      const bad = kind.appearanceFields.filter((k) => k in whole && (typeof whole[k] !== "number" || !Number.isFinite(whole[k])));
      if (bad.length) return { ok: false, reason: `Not added: ${bad.join(", ")} must be numbers.` };
      const badLists = kind.appearanceLists.filter((k) => k in whole && !isNumbers(whole[k]));
      if (badLists.length) return { ok: false, reason: `Not added: ${badLists.join(", ")} must be lists of numbers.` };
      const problems = [
        ...kind.appearanceFields.filter((k) => typeof whole[k] === "number").map((k) => kind.appearanceProblem(k, whole[k] as number, whole)),
        ...kind.appearanceLists.filter((k) => k in whole).map((k) => kind.appearanceListProblem(k, whole[k] as number[], whole)),
      ].filter((p, i, all): p is string => !!p && all.indexOf(p) === i);
      if (problems.length) return { ok: false, reason: `Not added: ${[...new Set(problems)].join("; ")}.` };
    }
    const id = `${kindName.replace(/\s+/g, "-")}-${++this.#nextId}`;
    const stored = deepFreeze(kind.sharing === "copy" ? structuredClone(data) : data);
    const w = this.#write({ op: "put", id, node: this.#node(kind, id, name, 1, stored, describe) }, id);
    if (!w.ok) return w;
    const hold: Hold = Object.freeze({ id, user });
    const e: Entry = { id, kind, name, version: 1, versions: new Map([[1, stored]]), holds: new Map([[hold, 1]]), describe: deepFreeze(structuredClone(describe)) };
    if (kind.sharing === "pointer") {
      const v = (stored as ScanData).voxels;
      e.digest = this.#away && isShared(v.buffer) ? this.#away(v) : sha256(v);
    }
    this.#entries.set(id, e);
    this.#note({ by: user, id, what: "added", version: 1 });
    this.#tellList(id, kind.name);
    return { ok: true, id, version: 1, hold };
  }

  /** Reads volume `frame` of a series' working copy into the core: a scan and its display settings, both held by
   *  `user`. `name`: what people call it, given at loading (Ron, 2026-11-14: so the session's record says "renamed" only
   *  when a person renames it); without it, the copy's own name. */
  async loadScan(copy: URL, frame: number, user: string, name?: string):
    Promise<{ scan: Hold; display: Hold; ms: number; irregularSpacing?: { worstMm: number; atSlice: number }; label: string; timing?: CopyTiming; kept?: CopyVolume["kept"] } | { ok: false; reason: string }> {
    let v;
    try {
      v = await readCopyVolume(copy, frame, this.#unpack ? 16 : 8, (bytes, shared) => this.#spare((x) => x.buffer?.byteLength === bytes && isShared(x.buffer) === shared)?.buffer, this.#unpack);
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
    const called = name || v.name;
    const display = this.add(DISPLAY.name, { window: v.display.window, level: v.display.level } satisfies DisplayData, user, {},
      `${called} display`);
    if (!display.ok) return display;
    const scan = this.add(SCAN.name, { voxels: v.voxels, dims: v.dims, ijkToRAS: v.ijkToRAS, range: v.range } satisfies ScanData, user,
      { dims: v.dims, ijkToRAS: v.ijkToRAS, comps: 1, dtype: v.dtype, label: v.label, refs: { display: [display.id] } }, called);
    if (!scan.ok) return scan;
    // THE FINGERPRINT IS NOT WAITED FOR (2026-11-14, 0.37 s of the 836 MB CT's open): it is finished while the scan goes
    // to the screen, 64 MB at a time (fingerprint.ts), so it holds the voxels as each part is read, not the moment they
    // were added: a change made around the core in that first half second can be missed (critic 2026-11-14, finding 3).
    // verify() waits for it; in the app nothing calls verify() yet (only the tests).
    const fp = performance.now();
    void this.#entries.get(scan.id)!.digest?.then(() => performance.measure?.("albula: the core's fingerprint (not waited for)", { start: fp, end: performance.now() }));
    // THE COPY'S OWN LABEL AND THE VOLUME'S TIMING (step 7 piece 1): read from the description already read, for the
    // Sequences module, which makes a series' information from them (STEP-7.md, "What the core adds").
    // WHAT THE COPY KEEPS OF ITS FILES' HEADER (2026-12-16): handed to the opener, for the module that reads units from it;
    // not kept in the core.
    return { scan: scan.hold, display: display.hold, ms: v.stats.ms, ...(v.irregularSpacing ? { irregularSpacing: v.irregularSpacing } : {}), label: v.label, ...(v.timing ? { timing: v.timing } : {}), ...(v.kept ? { kept: v.kept } : {}) };
  }

  // ── use and release ─────────────────────────────────────────────────────────

  /** A new hold on an entry for `user`, with its current version. Nothing if there is no such entry. */
  use<D = unknown>(id: string, user: string): Handle<D> | undefined {
    const e = this.#entries.get(id);
    if (!e) return undefined;
    const hold: Hold = Object.freeze({ id, user });
    e.holds.set(hold, e.version);
    return this.#handle<D>(e, hold);
  }

  /** The current version again, for a hold already given; the hold moves to it. */
  read<D = unknown>(hold: Hold): Handle<D> | undefined {
    const e = this.#entries.get(hold.id);
    if (!e || !e.holds.has(hold)) return undefined;
    const was = e.holds.get(hold)!;
    e.holds.set(hold, e.version);
    this.#dropUnheld(e, was);
    return this.#handle<D>(e, hold);
  }

  /** Lets go of a hold. Only the hold itself does it: a name is not enough. When the last hold goes, the entry is
   *  released: its texture destroyed, its data dropped, its node removed from the scene. */
  release(hold: Hold): Result {
    const e = this.#entries.get(hold?.id);
    if (!e || !e.holds.has(hold)) return { ok: false, reason: `That is not a hold on ${hold?.id} (or it was let go already).` };
    const was = e.holds.get(hold)!;
    e.holds.delete(hold);
    this.#dropUnheld(e, was);
    if (e.holds.size > 0) return { ok: true, id: e.id, version: e.version };
    const now = Date.now();
    // Only a scan's texture is kept for the next scan; any other's (a segmentation's labels) is let go now.
    if (e.card && e.kind.name === SCAN.name) this.#spares.push({ id: `spare-${++this.#nextId}`, at: now, texture: e.card.texture, size: e.card.size, bytes: e.card.bytes });
    else e.card?.texture.destroy();
    e.card = undefined;
    if (e.kind.sharing === "pointer") {
      for (const v of e.versions.values()) {
        // A SCAN'S MEMORY IS KEPT AS A SPARE for the next scan; any other kind's (a segmentation's label maps) is let go,
        // emptied first so a reference kept elsewhere finds it empty (critic 2026-11-21, step 6 piece 1, finding 3: a
        // segmentation's maps were kept as a scan's spare that no scan read into shared memory could use, 1.67 GB for the
        // largest CT's four). Its other label maps likewise.
        const views = e.kind.name === SCAN.name ? [(v as ScanData).voxels] : ((v as { layers?: ArrayBufferView[] }).layers ?? [(v as ScanData).voxels]);
        for (const view of views) {
          const b = view.buffer;
          const bytes = b.byteLength; // before the transfer, which empties b
          if (bytes === 0) continue;
          // Memory shared with the helper threads cannot be handed over (it has no transfer; critic 2026-11-14, finding 1:
          // every close threw, and the scan's memory stayed): kept as it is.
          if (e.kind.name === SCAN.name) this.#spares.push({ id: `spare-${++this.#nextId}`, at: now, buffer: isShared(b) ? b : (b as ArrayBuffer).transfer(), bytes });
          else if (!isShared(b)) (b as ArrayBuffer).transfer(0);
        }
      }
    }
    e.versions.clear();
    e.digest = undefined;
    this.#entries.delete(e.id);
    const w = this.#write({ op: "del", id: e.id }, e.id, true);
    this.#note({ by: hold.user, id: e.id, what: "released", version: e.version });
    for (const fn of [...this.#released]) fn(e.id, e.kind.name);
    this.#tellList(e.id, e.kind.name);
    return w.ok ? { ok: true, id: e.id, version: e.version } : w;
  }

  /** THE CORE SAYS WHEN AN ENTRY GOES (step 6 piece 1; critic 2026-11-21, step 6 plan round 5, P2): told the entry's id and
   *  kind once its last hold is let go, so what lies on it can go with it (a segmentation with its scan) without the
   *  module that holds it asking the module that held the scan (one level deep, the strict rule: Ron, 2026-11-19). Gives
   *  back the function that stops it. */
  onReleased(fn: (id: string, kind: string) => void): () => void {
    this.#released.add(fn);
    return () => this.#released.delete(fn);
  }

  /** THE LIST OF ONE KIND, in the order they came (step 6 piece 4): each one's id, its name for people and what describes
   *  it (a segmentation's scan and display), as the core holds them. For what shows them (the Scenes list shows each scan's
   *  segmentations from here, asking no module: the strict rule, STEP-6.md); reading the data itself takes a hold. */
  listOf(kindName: string): { id: string; name: string; describe: Readonly<Record<string, unknown>> }[] {
    return [...this.#entries.values()].filter((e) => e.kind.name === kindName).map((e) => ({ id: e.id, name: e.name, describe: e.describe }));
  }

  /** A SMALL ENTRY'S CURRENT VALUE, READ WITHOUT A HOLD (step 7 piece 1): for a kind whose data is a frozen copy ("copy":
   *  display settings, a series' information and its player), which cannot change under the reader; a hold keeps a
   *  version alive, which only large data needs. Nothing for a pointer kind or an entry that is not there. For reading,
   *  never for changing. */
  peek<D = unknown>(id: string): Readonly<D> | undefined {
    const e = this.#entries.get(id);
    if (!e || e.kind.sharing !== "copy") return undefined;
    return e.versions.get(e.version) as Readonly<D>;
  }

  /** TOLD THE ID AND KIND OF AN ENTRY CHANGED to a new version (step 7 piece 1; STEP-7.md, "What the core adds"): a series'
   *  information when a frame or a member joins or leaves, a segmentation's names. Not told for appearance (that is
   *  watchAppearance) nor at adding, renaming or releasing (onListChange). A notice of its own, so the Segmentations
   *  module, which tells its listeners of its own changes, is not told twice. Gives back the stop. */
  onChanged(fn: (id: string, kind: string) => void): () => void {
    this.#changedWatchers.add(fn);
    return () => this.#changedWatchers.delete(fn);
  }

  /** Told the id and kind of an entry added, renamed or released; gives back the function that stops it. For what lists
   *  them, never for changing them. */
  onListChange(fn: (id: string, kind: string) => void): () => void {
    this.#listChanged.add(fn);
    return () => this.#listChanged.delete(fn);
  }

  #tellList(id: string, kind: string) {
    for (const fn of [...this.#listChanged]) fn(id, kind);
  }

  /** The texture of a drawable entry on the graphics card, made once and shared by every view: 16-bit half-floats, as
   *  the frozen app keeps a scan (Ron, 2026-11-14: "16-bit half-float, as the frozen app does"). Whole numbers are exact
   *  up to 2048; above, a CT's value is the nearest even number on the card (the voxels in the core stay exact). Only
   *  for a hold on the entry. */
  async texture(hold: Hold, device: GPUDevice): Promise<GPUTexture | undefined> {
    const e = this.#entries.get(hold?.id);
    if (!e || !e.kind.drawable || !e.holds.has(hold)) return undefined;
    if (e.card) return e.card.texture;
    if (!e.uploading) e.uploading = (e.kind.name === SEGMENTATION.name ? this.#uploadLabels(e, device) : this.#upload(e, device)).finally(() => { e.uploading = undefined; });
    return await e.uploading;
  }

  /** A SEGMENTATION'S LABELS ON THE GRAPHICS CARD (step 6 piece 2): one byte a voxel, as version 1's baker uploaded them
   *  (r8uint), its label maps stacked along the slices (depth = slices x maps: Steve's slice renderer reads overlapping
   *  structures that way, `ov_layer`). Made once and shared by every view; handed over in slabs of at most 32 MB, so the
   *  engine never copies the whole at once. Let go with the entry, never kept as a spare (no scan could use it). */
  async #uploadLabels(e: Entry, device: GPUDevice): Promise<GPUTexture | undefined> {
    const d = e.versions.get(e.version) as SegmentationData;
    const [nx, ny, nz] = d.dims;
    // NO DEEPER THAN THE CARD ALLOWS (critic 2026-11-21, piece 2, finding 1: two maps on a scan of more than 1,024 slices
    // made a texture the card refused, and every slice view went black): the maps that fit, the first always; the view says
    // which segmentation lost some (SliceView.cutShort).
    const limit = device.limits.maxTextureDimension3D;
    if (nz > limit) return undefined;
    const all = d.layers.length ? d.layers : [d.voxels];
    const maps = all.slice(0, Math.max(1, Math.floor(limit / nz)));
    const texture = device.createTexture({
      size: [nx, ny, nz * maps.length], dimension: "3d", format: "r8uint",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    const gone = () => this.#entries.get(e.id) !== e;
    const slab = Math.max(1, Math.floor((32 << 20) / (nx * ny)));
    for (let l = 0; l < maps.length; l++) {
      for (let z = 0; z < nz; z += slab) {
        if (gone()) { texture.destroy(); return undefined; }
        const n = Math.min(slab, nz - z);
        device.queue.writeTexture({ texture, origin: [0, 0, l * nz + z] }, maps[l].subarray(z * nx * ny, (z + n) * nx * ny), { bytesPerRow: nx, rowsPerImage: ny }, [nx, ny, n]);
        await device.queue.onSubmittedWorkDone();
      }
    }
    if (gone()) { texture.destroy(); return undefined; }
    e.card = { texture, bytes: nx * ny * nz * maps.length, size: `${nx}x${ny}x${nz * maps.length} r8uint` };
    return texture;
  }

  /** Hands a scan to the graphics card in slabs of at most 32 MB of slices: each slab through a buffer of its own,
   *  destroyed once the card has taken it. The next slab is filled while the card takes the one before (2026-11-14,
   *  "Parallelize wherever it gains us something"), so at most two slabs are held. Converted by the core's own table,
   *  not the engine's Float16Array: in WebKit that left about 50 MB held after each load (the memory test, 2026-11-14,
   *  53.4 and 52.9 MB above the first load's, against 0.0 MB with the table). (Measured 11-12 with the earlier
   *  upload, which queued every slab at once: WebKit and Chrome each kept a block the size of the whole texture after it
   *  was destroyed, 1,597-1,623 MB for the 836 MB CT.) A copy from a buffer needs rows padded to 256 bytes. If the entry
   *  is released meanwhile, the texture is destroyed and nothing is returned. */
  async #upload(e: Entry, device: GPUDevice): Promise<GPUTexture | undefined> {
    const d = e.versions.get(e.version) as ScanData;
    const [nx, ny, nz] = d.dims;
    const size = `${nx}x${ny}x${nz} r16float`;
    const texture = this.#spare((x) => x.size === size)?.texture ?? device.createTexture({
      size: [nx, ny, nz], dimension: "3d", format: "r16float",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    const gone = () => this.#entries.get(e.id) !== e;
    // On the card, where the engine can (half-on-card.ts); else converted here, slab by slab.
    const t0 = performance.now();
    const onCard = this.#cardConversion ? await fillOnCard(device, texture, d.voxels, d.dims, gone).catch(() => "not here" as const) : "not here";
    const said = (converted: string) => performance.measure?.("albula: to the card", { start: t0, end: performance.now(), detail: { converted } });
    if (onCard === "gone") { texture.destroy(); return undefined; }
    if (onCard === "done") {
      e.card = { texture, bytes: nx * ny * nz * 2, size };
      said("on the card");
      return texture;
    }
    const half = toHalf(d.voxels);
    const row = Math.ceil((nx * 2) / 256) * 256, rowHalves = row / 2;
    const per = Math.min(nz, Math.max(1, Math.floor((32 << 20) / (row * ny))));
    let before: { buffer: GPUBuffer; done: Promise<void> } | undefined;
    for (let z = 0; z < nz; z += per) {
      const n = Math.min(per, nz - z);
      const buffer = device.createBuffer({ size: row * ny * n, usage: GPUBufferUsage.COPY_SRC, mappedAtCreation: true });
      const h = new Uint16Array(buffer.getMappedRange());
      // A whole slab in one pass when its rows need no padding, else row by row.
      if (rowHalves === nx) half(z * ny * nx, n * ny * nx, h, 0);
      else for (let k = 0; k < n; k++) for (let y = 0; y < ny; y++) half(((z + k) * ny + y) * nx, nx, h, (k * ny + y) * rowHalves);
      buffer.unmap();
      if (before) { await before.done; before.buffer.destroy(); before = undefined; }
      if (gone()) { buffer.destroy(); texture.destroy(); return undefined; }
      const enc = device.createCommandEncoder();
      enc.copyBufferToTexture({ buffer, bytesPerRow: row, rowsPerImage: ny }, { texture, origin: [0, 0, z] }, [nx, ny, n]);
      device.queue.submit([enc.finish()]);
      before = { buffer, done: device.queue.onSubmittedWorkDone() };
    }
    if (before) { await before.done; before.buffer.destroy(); }
    if (gone()) { texture.destroy(); return undefined; }
    e.card = { texture, bytes: nx * ny * nz * 2, size };
    said("on the page");
    return texture;
  }

  /** Takes the oldest spare that `fits`, if any. */
  #spare(fits: (x: Spare) => boolean): Spare | undefined {
    const i = this.#spares.findIndex(fits);
    return i < 0 ? undefined : this.#spares.splice(i, 1)[0];
  }

  /** Lets go of spares kept at least `olderThanMs` (all, by default): their textures destroyed, their memory left to
   *  the engine to collect. Returns how many went. */
  dropSpares(olderThanMs = 0): number {
    const now = Date.now();
    const going = this.#spares.filter((x) => now - x.at >= olderThanMs);
    this.#spares = this.#spares.filter((x) => now - x.at < olderThanMs);
    for (const x of going) x.texture?.destroy();
    return going.length;
  }

  // ── change ──────────────────────────────────────────────────────────────────

  /** Changes a changeable entry: a new version, in the scene and in the record with who made it. The old version stays
   *  while someone holds it. Refused for kinds that cannot be changed (scans) and for appearance (setAppearance). */
  /** `describe`: what describes it, changed with it (a segmentation's structures' names; step 6 piece 4); the rest of
   *  what described it is kept (before, a change wrote none, which no changeable kind had needed).
   *  A POINTER KIND'S ARRAYS ARE NOT CHANGED HERE YET (critic 2026-11-21, piece 4b, finding 1): a change that brings other
   *  arrays (a segmentation's labels) would need its fingerprint taken again, its copy on the card made again without a
   *  race with an upload under way, the views told, and the arrays checked against its grid; that comes with the editor
   *  (step 8). Until then such a change is refused; a change with the same arrays (new names) is taken. */
  change(id: string, next: unknown, by: string, describe: Record<string, unknown> = {}): Result {
    const e = this.#entries.get(id);
    if (!e) return { ok: false, reason: `There is no entry ${id}.` };
    if (!e.kind.changeable) return { ok: false, reason: `A ${e.kind.name} cannot be changed.` };
    if (e.kind.sharing === "pointer") {
      const arrays = (v: unknown) => { const d = v as { voxels?: unknown; layers?: unknown[] } | undefined; return [d?.voxels, ...(d?.layers ?? [])]; };
      const was = arrays(e.versions.get(e.version)), now = arrays(next);
      if (was.length !== now.length || was.some((a, i) => a !== now[i])) return { ok: false, reason: `A ${e.kind.name}'s voxels cannot be changed yet; only what describes it.` };
    }
    const version = e.version + 1;
    const stored = deepFreeze(e.kind.sharing === "copy" ? structuredClone(next) : next);
    const described = deepFreeze(structuredClone({ ...e.describe, ...describe }));
    const w = this.#write({ op: "put", id, node: this.#node(e.kind, id, e.name, version, stored, described) }, id);
    if (!w.ok) return w;
    const old = e.version;
    e.versions.set(version, stored);
    e.version = version;
    e.describe = described;
    this.#dropUnheld(e, old);
    this.#note({ by, id, what: "changed", version });
    for (const fn of [...this.#changedWatchers]) fn(id, e.kind.name);
    return { ok: true, id, version };
  }

  /** Changes how an entry is shown: only the fields its kind declares as appearance, numbers only. Recorded, with
   *  before and after, in one write; no new version. */
  setAppearance(id: string, patch: Record<string, unknown>, by: string): Result {
    // A DRAG OPEN ON IT ENDS FIRST, its line recorded (critic 2026-11-17, qa/2026-11-17-step-4-part-1.md finding 2: a preset
    // chosen mid-drag was undone on screen by the drag's Escape while the record said it was shown).
    this.#dragging.get(id)?.();
    // A CHANGE TO THE VALUES ALREADY SHOWN changes nothing and is not recorded, as a drag back to its start (critic
    // 2026-11-17, part 2, finding 10: Auto or a preset giving the same values wrote a line with before equal to after).
    const e = this.#entries.get(id);
    const cur = e?.kind.appearance ? e.versions.get(e.version) as Record<string, unknown> | undefined : undefined;
    const keys = Object.keys(patch);
    if (cur && keys.length && keys.every((k) => (e!.kind.appearanceFields.includes(k) || e!.kind.appearanceLists.includes(k)) && sameValue(cur[k], patch[k]))) return { ok: true, id, version: e!.version };
    const r = this.#appear(id, patch);
    if (!r.ok) return r;
    this.#note({ by, id, what: "appearance changed", version: r.version, before: r.before, after: r.after });
    return { ok: true, id, version: r.version };
  }

  /** An appearance written, not recorded: the shared part of setAppearance and a drag's moves. */
  #appear(id: string, patch: Record<string, unknown>): { ok: true; version: number; before: unknown; after: unknown } | { ok: false; reason: string } {
    const e = this.#entries.get(id);
    if (!e) return { ok: false, reason: `There is no entry ${id}.` };
    if (!e.kind.appearance) return { ok: false, reason: `A ${e.kind.name} has no appearance of its own to change.` };
    const keys = Object.keys(patch);
    const wrong = keys.filter((k) => e.kind.appearanceLists.includes(k) ? !isNumbers(patch[k])
      : !e.kind.appearanceFields.includes(k) || typeof patch[k] !== "number" || !Number.isFinite(patch[k]));
    if (keys.length === 0 || wrong.length) {
      const lists = e.kind.appearanceLists.length ? `, and ${e.kind.appearanceLists.join(" and ")} as lists of numbers` : "";
      return { ok: false, reason: `Only ${e.kind.appearanceFields.join(" and ")} can be set, as numbers${lists}${wrong.length ? `; not ${wrong.join(", ")}` : ""}.` };
    }
    const before = e.versions.get(e.version);
    // Each field set is checked with the whole value it would make (a field that depends on another: a threshold's lower
    // end not above its upper; critic 2026-11-18, qa/2026-11-18-step-4-part-5ab.md finding 11).
    const whole = { ...(before as Record<string, unknown>), ...Object.fromEntries(keys.map((k) => [k, Array.isArray(patch[k]) ? [...patch[k] as number[]] : patch[k]])) };
    const problems = keys.map((k) => Array.isArray(patch[k]) ? e.kind.appearanceListProblem(k, patch[k] as number[], whole) : e.kind.appearanceProblem(k, patch[k] as number, whole)).filter((p, i, all): p is string => !!p && all.indexOf(p) === i);
    if (problems.length) return { ok: false, reason: `Not set: ${[...new Set(problems)].join("; ")}.` };
    const after = deepFreeze(whole);
    const w = this.#write({ op: "put", id, node: this.#node(e.kind, id, e.name, e.version, after, {}) }, id);
    if (!w.ok) return w;
    e.versions.set(e.version, after);
    for (const fn of this.#watchers) fn(id);
    return { ok: true, version: e.version, before, after };
  }

  /** Told the entry's id at every change of its appearance (a drag's moves included, a cancel's return too); gives back
   *  the function that stops it. For what shows the values (a panel), never for changing them. */
  watchAppearance(fn: (id: string) => void): () => void {
    this.#watchers.add(fn);
    return () => this.#watchers.delete(fn);
  }

  // ── a drag ──────────────────────────────────────────────────────────────────

  /** THE CORE'S ONE DRAG (Albula version 2, step 4; Ron, 2026-11-12: "yes, put it in step 4"; ROADMAP.md, "Step 4,
   *  Volumes"): at press a module begins a drag on an entry; while it moves, each change goes through the core and the
   *  screen follows at once, nothing recorded; at release the core closes it with one line in the session's record, from
   *  where it began to where it ended (Ron, 11-11, confirmed 11-12: "yes, same record, one line per drag"). Escape cancels
   *  it: back to where it began, nothing recorded (Ron, 2026-11-17, 13:50, "B": Escape only, for every drag). Appearance
   *  only today (window and level); a drag of data (a brush stroke, a point) comes with the steps that need it, one
   *  version and one Undo step. One drag at a time on an entry.
   *  `seen`: where the drag began as the screen showed it, when the stored values do not say it (a fitted slice view, whose
   *  center and field of view follow its scan and its size: step 4 part 4, critic 2026-11-18, qa/2026-11-18-step-4-part-4.md
   *  finding 3); the record's "before" carries it. Escape still puts back the stored values. */
  beginDrag(id: string, by: string, seen?: Record<string, number>): Drag | { ok: false; reason: string } {
    const e = this.#entries.get(id);
    if (!e) return { ok: false, reason: `There is no entry ${id}.` };
    if (!e.kind.appearance) return { ok: false, reason: `A ${e.kind.name} has no appearance to drag.` };
    if (this.#dragging.has(id)) return { ok: false, reason: `${e.name} is being dragged already.` };
    const start = e.versions.get(e.version) as Record<string, unknown>;
    if (seen && Object.entries(seen).some(([k, v]) => !e.kind.appearanceFields.includes(k) || typeof v !== "number" || !Number.isFinite(v))) {
      return { ok: false, reason: `Only ${e.kind.appearanceFields.join(" and ")} can say where a drag began, as numbers.` };
    }
    const before = seen ? deepFreeze({ ...start, ...seen }) : start;
    // The fields the entry has (a display made before a field was added has none of it: step 4 part 2b).
    const startFields = Object.fromEntries(e.kind.appearanceFields.filter((k) => typeof start[k] === "number").map((k) => [k, start[k]]));
    let open = true, moved = false;
    const close = () => { open = false; this.#dragging.delete(id); };
    const end = (): Result => {
      if (!open) return { ok: false, reason: "The drag has ended." };
      close();
      const now = this.#entries.get(id);
      if (!now) return { ok: false, reason: `There is no entry ${id}.` };
      const after = now.versions.get(now.version) as Record<string, unknown>;
      // A press and release with no move, or a drag back to where it began, changes nothing and is not recorded (critic,
      // finding 6b).
      const same = e.kind.appearanceFields.every((k) => after[k] === startFields[k]) && e.kind.appearanceLists.every((k) => sameValue(after[k], start[k]));
      if (moved && !same) this.#note({ by, id, what: "appearance changed", version: now.version, before, after });
      return { ok: true, id, version: now.version };
    };
    this.#dragging.set(id, () => { end(); });
    return {
      ok: true,
      id,
      start: { ...startFields } as Readonly<Record<string, number>>,
      move: (patch) => {
        if (!open) return { ok: false, reason: "The drag has ended." };
        const r = this.#appear(id, patch);
        if (r.ok) moved = true;
        return r.ok ? { ok: true, id, version: r.version } : r;
      },
      end,
      cancel: () => {
        if (!open) return;
        close();
        // Back to exactly what was there at the press: the version as it began, a field the drag added taken away too
        // (critic 2026-11-18, qa/2026-11-18-step-4-part-5c.md finding 8: a slice position the view did not have stayed).
        const now = this.#entries.get(id);
        if (!moved || !now) return;
        const w = this.#write({ op: "put", id, node: this.#node(now.kind, id, now.name, now.version, start, {}) }, id);
        if (!w.ok) return;
        now.versions.set(now.version, start);
        for (const fn of this.#watchers) fn(id);
      },
    };
  }

  /** Gives an entry another name for people (the Scenes list, step 3a). The data and its version stay; recorded with
   *  the name before and after. */
  rename(id: string, name: string, by: string): Result {
    const e = this.#entries.get(id);
    if (!e) return { ok: false, reason: `There is no entry ${id}.` };
    const now = this.#scene.nodes.get(id);
    if (!now) return { ok: false, reason: `The scene holds no ${id}.` };
    const before = e.name;
    const w = this.#write({ op: "put", id, node: { ...structuredClone(now), name } as MrsonNode }, id);
    if (!w.ok) return w;
    e.name = name;
    this.#note({ by, id, what: "renamed", version: e.version, before, after: name });
    this.#tellList(id, e.kind.name);
    return { ok: true, id, version: e.version };
  }

  /** An entry's name for people, or nothing if there is no such entry. */
  nameOf(id: string): string | undefined {
    return this.#entries.get(id)?.name;
  }

  // ── what the core knows ────────────────────────────────────────────────────

  ledger(): LedgerRow[] {
    return [...this.#entries.values()].map((e) => {
      // Versions that share their arrays (a segmentation renamed: its labels kept) count them once (critic 2026-11-21,
      // piece 4b, finding 8).
      const seen = new Set<unknown>();
      const page = [...e.versions.values()].reduce((s: number, v) => {
        const key = e.kind.sharing === "pointer" ? (v as { voxels?: unknown }).voxels : v;
        if (key !== undefined && seen.has(key)) return s;
        seen.add(key);
        return s + e.kind.bytes(v);
      }, 0);
      const where: LedgerRow["where"] = ["page"];
      if (e.card) where.push("graphics card");
      return {
        id: e.id, kind: e.kind.name, name: e.name, where, version: e.version,
        versionsKept: [...e.versions.keys()].sort((a, b) => a - b), users: [...e.holds.keys()].map((h) => h.user).sort(),
        bytes: { page, card: e.card?.bytes ?? 0 },
      };
    }).concat(this.#spares.map((x) => ({
      id: x.id, kind: "spare", name: x.texture ? `a released scan's texture, ${x.size}, kept for reuse` : "a released scan's page memory, kept for reuse",
      where: [x.texture ? "graphics card" as const : "page" as const], version: 0, versionsKept: [], users: [],
      bytes: { page: x.buffer ? x.bytes : 0, card: x.texture ? x.bytes : 0 },
    })));
  }

  record(): readonly RecordRow[] {
    return this.#record.map((r) => ({ ...r }));
  }

  /** Compares the scene, and every scan's voxels, with what the core wrote. Returns every difference; each is recorded
   *  once, the first time it is found. */
  async verify(): Promise<string[]> {
    const found: string[] = [];
    const nodes = this.#scene.nodes;
    for (const [id, want] of this.#expected) {
      const got = nodes.get(id);
      if (!got) found.push(`${id} is gone from the scene`);
      else if (JSON.stringify(got) !== want) found.push(`${id} in the scene is not what the core wrote`);
    }
    for (const id of nodes.keys()) if (!this.#expected.has(id)) found.push(`${id} is in the scene, and the core did not put it there`);
    for (const e of this.#entries.values()) {
      if (!e.digest) continue;
      // A fingerprint that could not be taken is said, and the other scans are still checked (critic 2026-11-14).
      const was = await e.digest.catch((err) => { found.push(`${e.id}: its fingerprint could not be taken (${(err as Error).message})`); return undefined; });
      if (was === undefined) continue;
      const now = await sha256((e.versions.get(e.version) as ScanData).voxels);
      if (now !== was) found.push(`${e.id}: its voxels were changed around the core`);
    }
    for (const f of found) {
      if (this.#found.has(f)) continue;
      this.#found.add(f);
      this.#note({ by: "unknown", id: f.split(/[ :]/)[0], what: "changed around the core", after: f });
    }
    return found;
  }

  // ── inside ──────────────────────────────────────────────────────────────────

  #node(kind: Kind, id: string, name: string, version: number, data: unknown, describe: Record<string, unknown>): MrsonNode {
    const content = kind.sharing === "copy" ? structuredClone(data as Record<string, unknown>) : structuredClone(describe);
    return { ...content, type: NODE_TYPE[kind.name] ?? kind.name, id, name, version };
  }

  #handle<D>(e: Entry, hold: Hold): Handle<D> {
    return Object.freeze({ id: e.id, kind: e.kind.name, version: e.version, data: e.versions.get(e.version) as D, hold });
  }

  /** One write through Steve's scene, read back: done only if the node is now what was written (or gone). */
  #write(op: Op, id: string, removed = false): { ok: true } | { ok: false; reason: string } {
    this.#writing = true;
    try {
      this.#scene.write({ ...op, origin: "core" } as Op);
    } finally {
      this.#writing = false;
    }
    const got = this.#scene.nodes.get(id);
    if (removed) {
      if (got) return { ok: false, reason: `The scene still holds ${id} after it was removed.` };
      this.#expected.delete(id);
      return { ok: true };
    }
    const wantText = JSON.stringify((op as { node: MrsonNode }).node);
    if (!got || JSON.stringify(got) !== wantText) return { ok: false, reason: `The scene did not take the change to ${id}.` };
    this.#expected.set(id, wantText);
    return { ok: true };
  }

  /** A version nobody holds any more, other than the current one, is dropped. */
  #dropUnheld(e: Entry, version: number) {
    if (version === e.version) return;
    for (const v of e.holds.values()) if (v === version) return;
    e.versions.delete(version);
  }

  #note(r: Omit<RecordRow, "seq" | "at">) {
    this.#record.push({ seq: ++this.#seq, at: localStamp(), ...r });
  }
}

/** THE CONVERSION ON THE CARD IS ON (half-on-card.ts; Ron, 2026-11-14, 23:42 CET: "yes, switch"). Measured from the switch
 *  with the settled-memory test in the app's configuration, 23:12-23:14 (qa/2026-11-14-memory-measured.md): the 836 MB CT
 *  to the card in 0.20 s a load against 0.90 s; it passes, and holds about 160 MB more throughout, OUTSIDE THE LEDGER (the
 *  speed critic's finding 7 of qa/2026-11-14-speed.md: its transfer buffers are not in the ledger; on the tracking list).
 *  Where the card cannot do it, the conversion falls back to this thread's (toHalf). */
const CARD_CONVERSION = true;

/** The 16-bit half-float (IEEE 754 binary16) of a 32-bit float, rounded to the nearest, ties to even (a voxel is never
 *  wider: a number that is not a 32-bit float is first made one). EXCEPT that a value beyond the largest a half-float
 *  holds (65,504) is held at that largest, not made infinite (a 16-bit scan's values of
 *  65,520 and above would be drawn as infinity; the speed critic's finding 5); not a number stays not a number.
 *  ONE PAIR OF ARRAYS FOR EVERY CALL (Ron, 2026-11-14, shortly before 23:19: "yes, switch it on"). The form that made two new arrays per
 *  call (the speed critic's finding 4: 136 ns each in JavaScriptCore) failed the settled-memory test on a float scan,
 *  memory growing with every load, and took 0.37 s a load to hand a 14.7 MB float volume to the card; this one passes and
 *  takes 0.02 s (WebKit memory test, measured again from the switch 23:14-23:16, qa/2026-11-14-memory-measured.md). The
 *  same bits either way (half.test.ts). */
const ONE_F32 = new Float32Array(1), ONE_U32 = new Uint32Array(ONE_F32.buffer);
export function halfBits(v: number): number {
  ONE_F32[0] = v;
  return halfOfFloatBits(ONE_U32[0]);
}

/** The half-float of a 32-bit float given by its bits (the rounding and holding described at halfBits). */
function halfOfFloatBits(x: number): number {
  const sign = (x >>> 16) & 0x8000, exp = (x >>> 23) & 0xff, man = x & 0x7fffff;
  if (exp === 0xff) return man ? sign | 0x7e00 : sign | 0x7bff;          // not a number; infinity held at the largest
  const e = exp - 127 + 15;
  if (e >= 0x1f) return sign | 0x7bff;                                    // too large: the largest
  if (e <= 0) {                                                           // too small: a subnormal, or zero
    if (e < -10) return sign;
    const m = man | 0x800000, shift = 14 - e;
    let r = m >>> shift;
    const rest = m & ((1 << shift) - 1), halfway = 1 << (shift - 1);
    if (rest > halfway || (rest === halfway && (r & 1))) r++;
    return sign | r;
  }
  let r = (e << 10) | (man >>> 13);
  const rest = man & 0x1fff;
  if (rest > 0x1000 || (rest === 0x1000 && (r & 1))) r++;                 // may carry into the exponent: still right
  return sign | Math.min(r, 0x7bff);                                      // ... unless it carried past the largest
}

/** A row of voxels written as half-floats: through a table for 16-bit and 8-bit whole numbers (every value made once),
 *  else value by value. */
function toHalf(voxels: ScanData["voxels"]): (from: number, count: number, to: Uint16Array, at: number) => void {
  if (voxels instanceof Int16Array || voxels instanceof Uint16Array || voxels instanceof Int8Array || voxels instanceof Uint8Array) {
    const signed = voxels instanceof Int16Array || voxels instanceof Int8Array;
    const bits = voxels.BYTES_PER_ELEMENT * 8, n = 1 << bits, off = signed ? n / 2 : 0;
    const table = new Uint16Array(n);
    for (let i = 0; i < n; i++) table[i] = halfBits(i - off);
    return (from, count, to, at) => { for (let x = 0; x < count; x++) to[at + x] = table[voxels[from + x] + off]; };
  }
  return (from, count, to, at) => { for (let x = 0; x < count; x++) to[at + x] = halfBits(voxels[from + x]); };
}
