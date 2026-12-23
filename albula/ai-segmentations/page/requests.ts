// THE AI SEGMENTATIONS MODULE'S PAGE ASKS ITS OWN SERVER HALF (its addresses, ai-segmentations/server/addresses.ts): the
// runs, a run started, a result read onto a scan's grid. A JSON head's length, the head, then the byte volumes.

import type { Looked } from "../shared/lymph-node-regions.ts";
import { keyed } from "../../core/page-key.ts";

const base = () => new URL("api/ai-segmentations/", location.href);

/** A run as the server says it (run.ts RunFacts). */
export interface Run {
  /** While it runs: its job's line and count (the panel's bar). */
  line?: string; done?: number; of?: number;
  run: string; job: string; network: string; database: string; series: string; volume: number; scanName: string;
  state: "waiting" | "running" | "done" | "failed" | "stopped"; why?: string;
  /** When it was asked for (ms since 1970). */
  started?: number; notes: string[]; cached?: boolean;
  /** A lymph node network's: where it looked (shared/lymph-node-regions.ts). */
  looked?: Looked;
  /** What ran, as a saved segmentation keeps it (piece 4c-1). */
  record?: Record<string, unknown>;
}

/** This session's runs. */
export async function listRuns(): Promise<Run[]> {
  const r = await fetch(new URL("runs", base()));
  const b = await r.json().catch(() => ({})) as { runs?: Run[] };
  return b.runs ?? [];
}

/** A run started: its facts, or why not. */
export async function startRun(asked: { database: string; series: string; volume: number; network: string; scanName?: string; envelopeMm?: 5 | 20 }): Promise<{ ok: true; run: Run } | { ok: false; why: string }> {
  const r = await fetch(new URL("run", base()), keyed({ method: "POST", body: JSON.stringify(asked) }));
  return await r.json().catch(() => ({ ok: false, why: `The AI segmentations module answered ${r.status}.` }));
}

async function headAndVolumes(r: Response): Promise<{ ok: true; head: Record<string, unknown>; volumes: Uint8Array[] } | { ok: false; why: string; none?: boolean }> {
  if (r.headers.get("content-type") !== "application/octet-stream") {
    const b = await r.json().catch(() => ({})) as { why?: string; none?: boolean };
    if (r.ok && b.none) return { ok: false, why: "", none: true };
    return { ok: false, why: b.why ?? `The AI segmentations module answered ${r.status}.` };
  }
  const bytes = new Uint8Array(await r.arrayBuffer());
  const len = bytes.byteLength >= 4 ? new DataView(bytes.buffer).getUint32(0, true) : -1;
  let head: Record<string, unknown>;
  try { head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len))); } catch { return { ok: false, why: "The result did not arrive whole." }; }
  const count = Number(head.count);
  const rest = bytes.byteLength - 4 - len;
  if (!Number.isInteger(count) || count < 0 || (count && rest % count)) return { ok: false, why: "The result did not arrive whole." };
  const n = count ? rest / count : 0;
  return { ok: true, head, volumes: [...Array(count).keys()].map((i) => bytes.slice(4 + len + i * n, 4 + len + (i + 1) * n)) };
}

/** A structure of the result (the Format repository's SegFileStructure). */
export interface ResultStructure { value: number; fileValue: number; name: string; color?: [number, number, number]; layer: number }

/** A run's labels read onto the scan's grid: its label maps, structures and notes; or why not. */
export async function readResult(run: string, grid: { dims: [number, number, number]; ijkToRAS: number[] }): Promise<{ ok: true; layers: Uint8Array[]; structures: ResultStructure[]; notes: string[]; network: string } | { ok: false; why: string }> {
  const r = await headAndVolumes(await fetch(new URL(`result/${encodeURIComponent(run)}`, base()), keyed({ method: "POST", body: JSON.stringify(grid) })));
  if (!r.ok) return { ok: false, why: r.why };
  return { ok: true, layers: r.volumes, structures: r.head.structures as ResultStructure[], notes: (r.head.notes as string[]) ?? [], network: String(r.head.network ?? "") };
}

/** The module's status (is haversack there; getting ready; why not), as its server says it. */
export interface Status { ok: boolean; running?: boolean; starting?: boolean; release?: string; tested?: string; why?: string; note?: string; start?: string; port?: number }
export async function readStatus(): Promise<Status> {
  const r = await fetch(new URL("status", base()), { cache: "no-store" }).catch(() => undefined);
  return r ? await r.json().catch(() => ({ ok: false, why: "The AI segmentations module did not answer." })) : { ok: false, why: "Albula's server did not answer." };
}

/** A network haversack offers: its name, and what its list says of it (what it finds, the modality it is for). */
export interface Network { name: string; description?: string; modality?: string }
/** The networks haversack offers (its list of tasks: the names, and a line on each). */
export async function readNetworks(): Promise<Network[]> {
  const r = await fetch(new URL("tasks", base()), { cache: "no-store" }).catch(() => undefined);
  const b = r?.ok ? await r.json().catch(() => ({})) as { tasks?: unknown; detail?: Record<string, { description?: unknown; modality?: unknown }> } : {};
  const names = Array.isArray(b.tasks) ? b.tasks.filter((x): x is string => typeof x === "string") : [];
  return names.map((name) => {
    const d = b.detail?.[name];
    return { name, ...(typeof d?.description === "string" ? { description: d.description } : {}), ...(typeof d?.modality === "string" ? { modality: d.modality } : {}) };
  });
}

/** A network's record (its modality, whether its model files are here, which options it takes, who made it). */
export interface NetworkRecord { name: string; modality?: string; n_structures?: number; weights_installed?: { installed?: boolean }[]; materialized?: boolean; parameters?: Record<string, { properties?: Record<string, unknown> }>; attribution?: unknown }
export async function readNetwork(name: string): Promise<NetworkRecord | undefined> {
  const r = await fetch(new URL(`tasks/${encodeURIComponent(name)}`, base()), { cache: "no-store" }).catch(() => undefined);
  return r?.ok ? await r.json().catch(() => undefined) : undefined;
}

/** Stops a run (the core's Stop of its job). */
export async function stopRun(run: string): Promise<void> {
  await fetch(new URL(`stop/${encodeURIComponent(run)}`, base()), keyed({ method: "POST" })).then((r) => r.body?.cancel()).catch(() => {});
}
