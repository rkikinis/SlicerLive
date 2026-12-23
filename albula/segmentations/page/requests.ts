// THE SEGMENTATIONS MODULE'S PAGE REQUESTS OF ITS OWN SERVER HALF (step 6 piece 4, third part, 2026-11-21): the color scheme
// kept in its part of the settings file (server/addresses.ts, api/segmentations/colors). The one file of the module that
// asks its server (names.test.ts lets only such files call it), as the database module's and Load / Save's.

import { keyed } from "../../core/page-key.ts";

const ADDRESS = "api/segmentations/colors";

/** The scheme kept, or nothing when none was chosen or the server does not answer. */
export async function readScheme(): Promise<number | undefined> {
  const r = await fetch(new URL(ADDRESS, location.href), { cache: "no-store" }).catch(() => undefined);
  const v = r?.ok ? (await r.json().catch(() => ({})) as { scheme?: unknown }).scheme : undefined;
  return typeof v === "number" ? v : undefined;
}

/** Keeps a scheme; what could not be kept, said back. */
export async function keepScheme(scheme: number): Promise<string | undefined> {
  const r = await fetch(new URL(ADDRESS, location.href), keyed({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scheme }) })).catch(() => undefined);
  if (!r) return "Albula's server does not answer, so the color scheme is not kept for the next start.";
  if (r.status === 404) return "Albula's server does not keep the color scheme (the Segmentations module's address is not answered), so it is not kept for the next start.";
  const b = await r.json().catch(() => ({})) as { ok?: boolean; why?: string };
  return b.ok ? undefined : b.why ?? `The color scheme is not kept for the next start (the server answered ${r.status}).`;
}
