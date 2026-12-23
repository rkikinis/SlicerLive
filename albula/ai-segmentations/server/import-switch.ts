// THE IMPORT JOB'S SWITCH AND ITS START (AI-AT-IMPORT-PLAN.md step 7, "The switch" and "Older studies: ... what the start
// does"; 2026-12-17 night). One switch for all databases (Ron, 2026-12-16 night: "One for all"), kept in the module's part of
// the settings file (settings.ts). When it is on, the job (import-job.ts) starts 30 s after Albula, so its first look does
// not compete with the start's own work; each database's first look starts at the time the switch was first on, so series
// added while Albula was not running are caught now, and older ones are never taken by themselves (the button's work).
//
// OFF WHERE ALBULA IS TESTED (the plan's critic, finding 20): `ALBULA_IMPORT_JOBS=off` keeps it off; a server started with a
// settings folder of its own (`ALBULA_SETTINGS_DIR`, every test runner and test server) has it off unless
// `ALBULA_IMPORT_JOBS=on` says otherwise.
//
// ITS DEFAULT, FOR NOW: OFF. The plan says on unless switched off; until Ron has seen the job's first results on a copy of
// SlicerAlbulaMain, the Dock's Albula does not start it by itself (2026-12-17 night). Changing ON_BY_DEFAULT is his word.

import { localStamp } from "../../core/local-time.ts";
import type { AiSegmentationsSettings } from "./declaration.ts";
import { startImportJob } from "./import-job.ts";
import { segmentationServerAnswers } from "./run.ts";
import type { Ask } from "./asks.ts";

export const ON_BY_DEFAULT = false;

/** The module's part of the settings, as the server hands it (settings.ts is read only by the server and the tests). */
export interface SwitchSettings {
  read: () => Promise<AiSegmentationsSettings>;
  write: (changes: Partial<Omit<AiSegmentationsSettings, "version">>) => Promise<AiSegmentationsSettings>;
}

/** A test's own place: the folder that holds its settings folder, inside this computer's temporary space (a scratch place
 *  made for the test), with the databases folder in it; a test given `ALBULA_IMPORT_JOBS=on` never runs the job on a
 *  person's databases, and the job then looks only at databases inside that place (the critics of steps 4-7, finding 13,
 *  and of the fixes, finding 5: a settings folder in the home folder let the person's databases in). */
const real = (p: string) => { try { return Deno.realPathSync(p); } catch { return undefined; } };
const TEMPORARY = () => [Deno.env.get("TMPDIR"), "/tmp", "/var/folders"].flatMap((p) => p ? [real(p)] : []).filter((p): p is string => !!p);
export function testPlace(settingsDir: string, top: string | undefined): string | undefined {
  const place = real(settingsDir.replace(/\/+$/, "").replace(/\/[^/]+$/, "")), t = top ? real(top) : undefined;
  if (!place || !t || !t.startsWith(`${place}/`)) return undefined;
  return TEMPORARY().some((r) => place.startsWith(`${r.replace(/\/+$/, "")}/`)) ? place : undefined;
}

/** Is the import job on, and why, in words for the log. `databasesTop`: the databases folder this server uses. */
export async function importJobSwitch(settings: SwitchSettings, databasesTop?: string): Promise<{ on: boolean; why: string }> {
  const env = Deno.env.get("ALBULA_IMPORT_JOBS");
  const test = Deno.env.get("ALBULA_SETTINGS_DIR") !== undefined;
  if (env === "off") return { on: false, why: "ALBULA_IMPORT_JOBS=off" };
  if (env === "on") {
    if (test && !testPlace(Deno.env.get("ALBULA_SETTINGS_DIR")!, databasesTop)) return { on: false, why: "ALBULA_IMPORT_JOBS=on, but this test's databases are not in its own place" };
    return { on: true, why: "ALBULA_IMPORT_JOBS=on" };
  }
  if (test) return { on: false, why: "a settings folder of its own (a test)" };
  const s = await settings.read();
  if (s.importJob) return { on: s.importJob === "on", why: `switched ${s.importJob} in Settings` };
  return { on: ON_BY_DEFAULT, why: ON_BY_DEFAULT ? "on unless switched off" : "off until switched on" };
}

/** Starts the import job when it is on: its stop, or nothing. `ownPort`: Albula's own port (a segmentation server looked
 *  for there is Albula itself, never asked); `databasesTop`: the databases folder this server uses. */
export async function startImportJobIfOn(ask: Ask, settings: SwitchSettings, ownPort?: number, databasesTop?: string): Promise<{ stop: () => void } | undefined> {
  const sw = await importJobSwitch(settings, databasesTop);
  console.log(`The import job: ${sw.on ? "on" : "off"} (${sw.why}).`);
  if (!sw.on) {
    // OFF IN SETTINGS (or by default): its first time goes, so scans added while it said no are not run when it is on again
    // (finding 4); a test's off leaves the settings as they are.
    if (!Deno.env.get("ALBULA_IMPORT_JOBS") && Deno.env.get("ALBULA_SETTINGS_DIR") === undefined && (await settings.read()).importJobSince) await settings.write({ importJobSince: undefined });
    return undefined;
  }
  const s = await settings.read();
  const since = s.importJobSince ?? (await settings.write({ importJobSince: localStamp() })).importJobSince!;
  const serverAnswers = () => segmentationServerAnswers(ownPort);
  const dir = Deno.env.get("ALBULA_SETTINGS_DIR");
  const within = dir !== undefined ? testPlace(dir, databasesTop) : undefined;
  const job = startImportJob({ ask, firstLook: () => since, serverAnswers, startAfterMs: 30_000, ...(within ? { within } : {}), log: (line) => console.log(`The import job: ${line}`) });
  return { stop: job.stop };
}
