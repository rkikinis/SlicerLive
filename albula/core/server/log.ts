// THE LOG, a service of the core (Albula version 2, 2026-11-26). Runs in Deno. Nothing medical. Replaces the session log
// of 2026-11-16 (core/server/session-log.ts, version 1's desktop/session-log.ts: this session's file and the one before).
//
// Ron, 2026-11-26 morning (version 2's DECISIONS.md): "Log icon should have a archive that holds about a week's worth of
// data. User can change the duration. Archive is reachable from the popup when you open the log for the current session.
// It should be configured as a service following v2 architecture"; then one icon for the warnings and the log (the
// warnings icon, frame/warnings-icon.ts), the number of days at the top of the archive. Made after Slicer's Error Log
// (Base/QTApp/qSlicerMainWindow.cxx:343-370, 700-702), which keeps its last 10 log files (ctkFileLogger.cpp:54); here by
// days.
//
// ONE WRITER: `logLine` here. The page writes through POST /_log (core/log.ts, the page's one writer, sends to it); a
// server module that has something for the log calls `logLine`. Nothing else writes the files.
//
// ONE FILE PER SESSION in the settings folder's `logs` folder, named by the session's start in local time
// ("albula-2026-11-26T07-31-04.log"), one line each: the time (local, with its offset), the kind in brackets, the text.
//   2026-11-26T07:31:04.120-05:00 [warning] 3D view: …
// Plain text, so the file reads as it stands. Kinds: message (what the status line said), notice (a notice in the
// corner), warning (what the picture does not show), details (the timings, for whoever looks into a problem).
//
// At the start: the files of before (albula-session.log and albula-session.previous.log, in the settings folder) are taken
// into the folder once; the sessions older than the days kept are removed (the newest earlier session is always kept);
// a new file is begun. Earlier sessions with no lines go too. The days (1 to 90, 7 at first) are the core's part of the settings file (settings.ts, version 6).
//
//   POST /_log                     a line: plain text (a message), or {"kind", "text"}
//   GET  /api/log                  {"current": id, "days": n, "sessions": [{id, start, end, lines}]}, the earlier ones, newest first
//   GET  /api/log/<id>             {"lines": [{t, kind, text}]}; "current": this session's
//   POST /api/log {"days": n}      the days kept; the sessions older than that removed at the next start

import { settingsFolder } from "./settings-folder.ts";
import { json } from "./answers.ts";
import type { Addresses } from "./addresses.ts";
import { localStamp } from "../local-time.ts";

export type LogKind = "message" | "notice" | "warning" | "details";
export const LOG_KINDS: readonly LogKind[] = ["message", "notice", "warning", "details"];
export interface LogLine { t: string; kind: LogKind; text: string }
export interface LogSession { id: string; start: string; end: string; lines: number }

/** The days kept at first, and the range the person may choose. */
export const LOG_DAYS = 7, LOG_DAYS_MIN = 1, LOG_DAYS_MAX = 90;

/** Where the days are kept (server.ts hands the core's part of the settings). None: kept in memory, LOG_DAYS at first. */
export interface LogDaysStore { read(): Promise<number | undefined>; write(days: number): Promise<void> }

const ID = /^albula-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d(-\d+)?$/;
const LINE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?) (?:\[(message|notice|warning|details)\] )?(.*)$/;

const folder = () => `${settingsFolder()}/logs`;
/** This session's file: its id, in the folder it was begun in (the settings folder can change, in the tests: a write
 *  then begins a session there; the critic of 2026-11-26, finding 2). */
let current: { id: string; dir: string } | undefined;
const here = () => current && current.dir === folder() ? current.id : undefined;
/** Writes in order, one after the other (a line never splits another). */
let queue: Promise<void> = Promise.resolve();

/** A day count read or asked for: a whole number from 1 to 90, else undefined. */
export function logDaysChecked(v: unknown): number | undefined {
  return Number.isInteger(v) && (v as number) >= LOG_DAYS_MIN && (v as number) <= LOG_DAYS_MAX ? v as number : undefined;
}

/** The session's id from a stamp: "albula-2026-11-26T07-31-04". */
function idOf(stamp: string): string {
  return `albula-${stamp.slice(0, 19).replace(/:/g, "-")}`;
}

/** One line of a file read back; a line of the files of before (no kind) is a message, or details for a timing. */
export function parseLine(s: string): LogLine | undefined {
  const m = LINE.exec(s);
  if (!m) return undefined;
  const kind = (m[2] as LogKind | undefined) ?? (m[3].startsWith("timing:") || m[3].startsWith("window activated") || m[3].startsWith("first press") ? "details" : "message");
  return { t: m[1], kind, text: m[3] };
}

/** THE ONE WRITER: a line in this session's log. Control characters become spaces; at most 4000 characters. */
export function logLine(kind: LogKind, text: string): Promise<void> {
  const clean = text.replace(/[\x00-\x08\x0a-\x1f\x7f]/g, " ").replace(/\t/g, " ").slice(0, 4000);
  const at = localStamp();
  queue = queue.then(async () => {
    if (!here()) current = { id: await begin(at), dir: folder() };
    await Deno.writeTextFile(`${current!.dir}/${current!.id}.log`, `${at} [${kind}] ${clean}\n`, { append: true });
  }).catch(() => { /* a log that cannot be written must not stop Albula */ });
  return queue;
}

/** Makes a new empty file for a session that began at `stamp`, under a name no other has (made only if it does not
 *  exist, so two servers starting in the same second get two files: the critic of 2026-11-26, finding 8); its id. */
async function claimId(stamp: string): Promise<string> {
  await Deno.mkdir(folder(), { recursive: true });
  const base = idOf(stamp);
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    try { (await Deno.open(`${folder()}/${id}.log`, { write: true, createNew: true })).close(); return id; }
    catch (e) { if (!(e instanceof Deno.errors.AlreadyExists)) throw e; }
  }
}

/** Begins a session's file (empty) and gives its id. */
function begin(stamp: string): Promise<string> {
  return claimId(stamp);
}

/** The files of before taken into the folder once, each under the time of its first line (its own time, if empty). */
async function takeInOld(): Promise<void> {
  for (const name of ["albula-session.previous.log", "albula-session.log"]) {
    const from = `${settingsFolder()}/${name}`;
    const text = await Deno.readTextFile(from).catch(() => undefined);
    if (text === undefined) continue;
    const first = text.split("\n").map(parseLine).find((l) => l);
    const mtime = (await Deno.stat(from).catch(() => undefined))?.mtime ?? new Date();
    const id = await claimId(first?.t ?? localStamp(mtime));
    await Deno.rename(from, `${folder()}/${id}.log`);
    await Deno.utime(`${folder()}/${id}.log`, mtime, mtime).catch(() => {});
  }
}

/** The ids of the sessions in the folder, oldest first (the names sort by their start). */
async function ids(): Promise<string[]> {
  const out: string[] = [];
  try { for await (const e of Deno.readDir(folder())) if (e.isFile && e.name.endsWith(".log") && ID.test(e.name.slice(0, -4))) out.push(e.name.slice(0, -4)); }
  catch { /* no folder yet */ }
  return out.sort();
}

/** AT THE START ONLY (the mockup: "removed when Albula starts"; a lower number takes effect then, not at once: the critic
 *  of 2026-11-26, finding 3): removes the earlier sessions with no lines, and those last written more than `days` days
 *  ago. The earlier session last written (by the file's time, not its name's clock: finding 7) is always kept. */
export async function prune(days: number, now = Date.now()): Promise<void> {
  const earlier: { id: string; m: number; size: number }[] = [];
  for (const id of (await ids()).filter((i) => i !== here())) {
    const st = await Deno.stat(`${folder()}/${id}.log`).catch(() => undefined);
    if (st) earlier.push({ id, m: st.mtime?.getTime() ?? now, size: st.size });
  }
  const kept = earlier.filter((e) => e.size > 0).sort((a, b) => b.m - a.m)[0]?.id;
  for (const e of earlier) {
    if (e.id === kept) continue;
    if (e.size === 0 || now - e.m > days * 86_400_000) await Deno.remove(`${folder()}/${e.id}.log`).catch(() => {});
  }
}

/** AT THE START: the files of before taken in, the old sessions removed, a new session begun. Never throws: a log that
 *  cannot be kept must not stop Albula from starting (the critic of 2026-11-26, finding 5); its first line tries again. */
export async function newLogSession(days: number = LOG_DAYS): Promise<void> {
  await queue;
  current = undefined;
  await takeInOld().catch(() => {});
  await prune(days).catch(() => {});
  try { current = { id: await begin(localStamp()), dir: folder() }; } catch { current = undefined; }
}

/** A session's lines; undefined when there is no such session. */
export async function readSession(id: string): Promise<LogLine[] | undefined> {
  await queue;
  const which = id === "current" ? here() : id;
  if (!which || !ID.test(which)) return id === "current" ? [] : undefined;
  const text = await Deno.readTextFile(`${folder()}/${which}.log`).catch(() => undefined);
  if (text === undefined) return id === "current" ? [] : undefined;
  return text.split("\n").map(parseLine).filter((l): l is LogLine => !!l);
}

/** The earlier sessions, newest first by when each was last written (the file's time, as `prune` keeps the last one: the
 *  clock in a name repeats at the autumn hour and jumps across time zones; the night critic of 2026-11-26, on the log's
 *  finding 7), each with its first and last time and its number of lines. */
export async function earlierSessions(): Promise<LogSession[]> {
  const out: (LogSession & { m: number })[] = [];
  for (const id of (await ids()).filter((i) => i !== here())) {
    const lines = (await readSession(id)) ?? [];
    const start = lines[0]?.t ?? `${id.slice(7, 17)}T${id.slice(18, 26).replace(/-/g, ":")}`;
    const m = (await Deno.stat(`${folder()}/${id}.log`).catch(() => undefined))?.mtime?.getTime() ?? 0;
    out.push({ id, start, end: lines.at(-1)?.t ?? start, lines: lines.length, m });
  }
  return out.sort((a, b) => b.m - a.m || (a.id < b.id ? 1 : -1)).map(({ m: _m, ...s }) => s);
}

/** The core claims its addresses: the lines written (/_log) and the log read (/api/log). */
export function claimLog(table: Addresses, store?: LogDaysStore): void {
  let days: number | undefined;
  const readDays = async () => logDaysChecked(store ? await store.read().catch(() => undefined) : days) ?? LOG_DAYS;
  table.claim("the core (the log)", "_log", async (req, _url, rest) => {
    if (req.method !== "POST" || rest.length) return json({ error: "Not here." }, 404);
    const body = await req.text();
    let kind: LogKind = "message", text = body;
    if (body.startsWith("{")) {
      try {
        const o = JSON.parse(body) as { kind?: unknown; text?: unknown };
        if (typeof o.text === "string") { text = o.text; if ((LOG_KINDS as readonly unknown[]).includes(o.kind)) kind = o.kind as LogKind; }
      } catch { /* plain text that begins with a brace */ }
    }
    await logLine(kind, text);
    return new Response(null, { status: 204 });
  });
  table.claim("the core (the log, read)", "api/log", async (req, _url, rest) => {
    const parts = rest.filter((p) => p !== "");
    if (req.method === "GET" && !parts.length) {
      return json({ current: here() ?? "", days: await readDays(), sessions: await earlierSessions() });
    }
    if (req.method === "GET" && parts.length === 1) {
      const lines = await readSession(parts[0]);
      return lines ? json({ lines }) : json({ error: "No such session in the log (it may have been removed)." }, 404);
    }
    if (req.method === "POST" && !parts.length) {
      const o = await req.json().catch(() => null) as { days?: unknown } | null;
      const n = logDaysChecked(o?.days);
      if (n === undefined) return json({ ok: false, why: `The log is kept from ${LOG_DAYS_MIN} to ${LOG_DAYS_MAX} days; nothing was changed.` }, 400);
      try { if (store) await store.write(n); else days = n; } catch (e) { return json({ ok: false, why: (e as Error).message }, 409); }
      return json({ ok: true, days: n }); // the sessions older than that go at the next start
    }
    return json({ error: "Not here." }, 404);
  });
}
