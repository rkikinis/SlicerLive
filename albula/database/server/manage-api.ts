// MANAGE DATABASES, THE SERVER'S ANSWERS (step 3b, STEP-3.md item 8): the list with In use, a new database, a database's
// description, taking one off the list or its folder to the Trash, checking a database (step 2's maintenance function),
// the daily copies of its record file and putting one back, and the person's word on what touches originals. Every
// function is the database module's own (manage.ts, check.ts, backup.ts); this file only answers the page. server.ts
// (the core's table of addresses) lets a request that changes something through only from the app's own page with its key.
//
// Not here, and why (each said on the page where it would be): a database on another Mac and sharing (they need the app,
// ROADMAP); the test cases' download (the server reaches no other computer, Ron's list of 11-13; open for him); Show in
// Finder (the server may not start the system's launcher, programs.ts); a new database in a place of its own (a place
// outside the databases folder goes on the server's write list only at its next start, tools/server-limits.ts).
//
//   GET  /api/manage                     the databases folder, every database (description, In use, the one Albula opens,
//                                        counts), and folders there not listed (a version 1 database not moved)
//   POST /api/manage/new        {description}            an empty database in the databases folder
//   POST /api/manage/describe   {name, description}      its description replaced (the earlier one kept in its record)
//   POST /api/manage/rename     {name, to}               renamed: its folder and every place that names it
//   POST /api/manage/in-use     {name, inUse}            switched on or off (its folder untouched)
//   POST /api/manage/remove     {name, trash}            off the list, or its folder to the Trash
//   POST /api/manage/check      {name}                   the check begun, in the background: {job}
//   GET  /api/manage/check/<job>                         its lines so far, and its report when done
//   POST /api/manage/originals  {name, what}             what touches originals, on the person's word: "missing files"
//                                                        (rows of files that are gone), "stray records" (records of
//                                                        series no database holds)
//   GET  /api/manage/copies?name=                        its daily copies, newest first
//   POST /api/manage/put-back   {name, file}             a daily copy put back (the record file as it was, to the Trash)

import { beginPutBack, beginRename, beginTrash, beingChanged, databaseJob, MOVING_TO_TRASH, whileUsing, whyBusy } from "./busy.ts";
import { jobOf } from "../../core/server/jobs.ts";
import { listDatabases, sameNameDatabases } from "./database.ts";
import "./convert.ts"; // its answer to "is it busy" (a working copy being made), busy.ts
import { bringDatabase, folderSize } from "./package.ts";
import { cleanDescription, createDatabase, folderNameFor, nameInside, notListed, readDescription, removeDatabase, renameDatabase, setInUse, trashRefusal, writeDescription } from "./manage.ts";
import { checkDatabase, type CheckReport, removeRowsOfMissingFiles, removeStrayRecords } from "./check.ts";
import { backups, restoreBackup } from "./backup.ts";
import { macTrash } from "./retire.ts";
import { restoreWaiting } from "./transfer-api.ts";
import { change, type DatabaseState } from "./state.ts";
import { localStamp } from "../../core/local-time.ts";

/** The database module's one state (state.ts); every change Manage makes to its lists goes through its one writer. */
export type Where = DatabaseState;

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-cache" } });

/** THE CHECKS BEGUN FROM MANAGE DATABASES, by their job in the core's one list (Ron, 2026-11-17, "One job service in the
 *  core"; core/server/jobs.ts): which database each checks. The job keeps its lines, how it ended and its report, for an
 *  hour after it ends; "is it busy" reads the job list (busy.ts), so a check wants the database to itself from there. */
const checks = new Map<string, { name: string; folder: string }>();
/** WHY A DATABASE MAY NOT BE CHANGED JUST NOW, or nothing: the one answer (busy.ts whyBusy). */
const busy = (d: { name: string; folder: string }) => whyBusy(d);
/** A refusal for the resident: what was refused, why, and what to do ("Alpha cannot be renamed now: scans are being added
 *  to it. Try again when that is done."); while it goes to the Trash, only that (critic 2026-11-16, second round). */
const refusal = (name: string, doing: string, why: string) => why === MOVING_TO_TRASH
  ? `${name} is being moved to the Trash just now, so nothing more can be done in it.`
  : `${name} cannot ${doing} now: ${why}. Try again when that is done.`;

/** A name not taken by a listed database, from `name`: "Work 2", "Work 3", … (proposed; the person may change it). */
async function freeName(name: string, all: () => Promise<{ name: string }[]>, top: string): Promise<string> {
  const taken = new Set((await all()).map((d) => d.name.toLowerCase()));
  // Nor a folder already in the databases folder (critic 2026-11-15 night, finding 5: a plain folder "Work 2" there made
  // the proposal one the copy-in then refused).
  const there = (n: string) => Deno.lstat(`${top}/${n}`).then(() => true, () => false);
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`.toLowerCase()) && !await there(`${name} ${n}`)) return `${name} ${n}`;
}

export async function manageApi(req: Request, url: URL, parts: string[], where: Where): Promise<Response> {
  await restoreWaiting(where); // a move waiting since before a start keeps its database busy
  const all = () => listDatabases(where);
  const named = async (name: unknown) => typeof name === "string" ? (await all()).find((d) => d.name === name) : undefined;
  try {
    if (req.method === "GET" && parts.length === 0) {
      // The databases folder this server was given (critic 2026-11-16, third round, finding 3: read from the settings
      // instead, a test's server listed the real folder's top).
      const top = where.top;
      const list = await all();
      return json({
        folder: top,
        databases: list.map((d) => ({ ...d, description: readDescription(d.folder) })),
        // Not listed: a version 1 database not moved yet; a second database of a name already listed (one database per
        // name, listDatabases), said with where each is and what to do.
        found: [
          ...await notListed(where).catch(() => []),
          // The person chooses which of the two gets a new name, and the name (Ron, 2026-11-15: "How about asking the
          // user?", "It should also ask what name the user wants, posssibly proposing a name and an option to over
          // ride"): the line carries where each is, what copying the second in takes, and a name proposed.
          ...await Promise.all((await sameNameDatabases(where).catch(() => [])).map(async (d) => ({ name: d.name, folder: d.folder, listed: d.listed,
            bytes: await folderSize(d.folder).catch(() => undefined), proposed: await freeName(d.name, all, where.top),
            why: `a second database of this name, at ${d.folder}, is not listed, because Albula knows databases by their names (the one listed is at ${d.listed})` }))),
        ],
      });
    }
    if (req.method === "GET" && parts[0] === "check" && parts.length === 2) {
      const c = checks.get(parts[1]), j = jobOf(parts[1]);
      return c && j ? json({ name: c.name, lines: j.lines, report: j.result as CheckReport | undefined, error: j.why, done: j.state !== "running" }) : json({ error: "No such check." }, 404);
    }
    if (req.method === "GET" && parts[0] === "copies" && parts.length === 1) {
      const d = await named(url.searchParams.get("name"));
      if (!d) return json({ error: "There is no database by that name." }, 404);
      return json((await backups(d.folder)).map((b) => ({ file: b.file, at: localStamp(b.at), bytes: b.bytes })));
    }
    if (req.method !== "POST" || parts.length !== 1) return json({ error: "Not here." }, 404);
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return json({ error: "The request said nothing." }, 400);
    switch (parts[0]) {
      case "new": {
        // THE DATABASE ALBULA OPENS STAYS WHAT IT WAS (critic 2026-11-14, 3b finding 4: with no choice kept in the settings,
        // the one first by name was it, so a new one named "Archive" became it): the one it is now is kept as the choice.
        const before = (await all()).find((d) => d.current)?.name;
        const r = await createDatabase(cleanDescription(body.description), undefined, where);
        if (!where.current && before) await change(where, () => ({ current: before }));
        return json({ ok: true, name: r.folder.split("/").pop(), warning: r.warning });
      }
      case "describe": {
        const d = await named(body.name);
        if (!d) return json({ error: "There is no database by that name." }, 404);
        const desc = cleanDescription(body.description);
        // ONE NAME (critic 2026-11-15 rename, finding 5): a new name in the description renames the database, with the
        // rename's refusals and lock; then the description is written under it.
        let folder = d.folder, name = d.name;
        if (desc.name && folderNameFor(desc.name) !== d.name) {
          const b = busy(d);
          if (b) return json({ ok: false, why: refusal(d.name, "be renamed", b) }, 409);
          let done: () => void;
          try {
            done = beginRename(d.folder);
          } catch (e) {
            return json({ ok: false, why: `${d.name}: ${(e as Error).message}` }, 409);
          }
          try {
            name = await renameDatabase(d.name, desc.name, where);
            folder = (await named(name))?.folder ?? folder;
          } catch (e) {
            return json({ ok: false, why: (e as Error).message }, 409);
          } finally {
            done();
          }
        }
        // Not while its folder is being renamed, moved to the Trash or given back a daily copy (critic 2026-11-16, second
        // round: a description without a new name was written meanwhile).
        const changing = beingChanged(folder);
        if (changing) return json({ ok: false, why: refusal(name, "be described", changing) }, 409);
        writeDescription(folder, { ...desc, name });
        return json({ ok: true, name });
      }
      case "copy-in": {
        // THE SECOND DATABASE OF A LISTED NAME, copied into the databases folder under a new name (the server may not
        // rename a folder outside it); its own folder stays where it is, untouched, and the settings stop listing it.
        const second = (await sameNameDatabases(where)).find((d) => d.folder === body.folder);
        if (!second || typeof body.to !== "string") return json({ error: "That is not the second database of a listed name." }, 404);
        const to = folderNameFor(body.to);
        if ((await all()).some((d) => d.name.toLowerCase() === to.toLowerCase())) return json({ ok: false, why: `There is already a database named “${to}”. Choose another name.` }, 409);
        let b;
        try {
          b = await bringDatabase(second.folder, to, false, { exactName: true, where });
        } catch (e) {
          return json({ ok: false, why: (e as Error).message }, 409);
        }
        // Its own name inside, not the other's (critic 2026-11-15 night, finding 3).
        nameInside(b.folder, to);
        await change(where, (now) => ({ others: now.others.filter((f) => f.replace(/\/+$/, "") !== second.folder) }));
        return json({ ok: true, name: b.folder.split("/").pop() });
      }
      case "rename": {
        // One rename for every name (row-actions.ts), here a database's: its folder and every place that names it
        // (manage.ts renameDatabase). Not while it is busy: a transfer or a check names it as it is.
        const d = await named(body.name);
        if (!d || typeof body.to !== "string") return json({ error: "There is no database by that name." }, 404);
        const b = busy(d);
        if (b) return json({ ok: false, why: refusal(d.name, "be renamed", b) }, 409);
        // A LOCK, NOT A MOMENT (critic 2026-11-15 rename, finding 2): nothing may be using it, and nothing may start on it
        // until the rename is done (busy.ts).
        let done: () => void;
        try {
          done = beginRename(d.folder);
        } catch (e) {
          return json({ ok: false, why: `${d.name}: ${(e as Error).message}` }, 409);
        }
        try {
          const to = await renameDatabase(d.name, body.to, where);
          return json({ ok: true, name: to });
        } catch (e) {
          return json({ ok: false, why: (e as Error).message }, 409);
        } finally {
          done();
        }
      }
      case "in-use": {
        const d = await named(body.name);
        if (!d || typeof body.inUse !== "boolean") return json({ error: "There is no database by that name." }, 404);
        const b = body.inUse ? undefined : busy(d);
        if (b) return json({ ok: false, why: refusal(d.name, "be switched off", b) }, 409);
        await setInUse(d.name, body.inUse, where);
        return json({ ok: true });
      }
      case "remove": {
        const d = await named(body.name);
        if (!d) return json({ error: "There is no database by that name." }, 404);
        const b = busy(d);
        if (b) return json({ ok: false, why: refusal(d.name, "be removed", b) }, 409);
        // A LOCK, NOT A MOMENT (as the rename): nothing may start on it until its folder is in the Trash (busy.ts).
        let done = () => {};
        if (body.trash === true) {
          try {
            done = beginTrash(d.folder);
          } catch (e) {
            return json({ ok: false, why: `${d.name}: ${(e as Error).message}` }, 409);
          }
        }
        try {
          if (body.trash === true) {
            const why = await trashRefusal(d.name, !!where.trash, where);
            if (why) return json({ ok: false, why }, 409);
          }
          await removeDatabase(d.name, { trash: body.trash === true, trashFn: where.trash, where });
        } finally {
          done();
        }
        return json({ ok: true });
      }
      case "check": {
        const d = await named(body.name);
        if (!d) return json({ error: "There is no database by that name." }, 404);
        for (const [id, c] of checks) if (c.name === d.name && jobOf(id)?.state === "running") return json({ error: `${d.name} is being checked already.` }, 409);
        // Not while a transfer or a clean-up runs or its folder is being changed (critic 2026-11-16, second round: a check
        // began while the catalog was cleaned up); beside openings, imports and copies, as before.
        const t = whyBusy(d, { aloneOnly: true });
        if (t) return json({ ok: false, why: refusal(d.name, "be checked", t) }, 409);
        // A JOB while it is checked (busy.ts databaseJob): on the list the person sees, wanting the database to itself, not
        // renamed under the check, and not begun while it is being renamed. Derived pieces fixed by the check itself; what
        // touches originals is only reported (step 2's rule).
        let job: string;
        try {
          const started = databaseJob({ what: `Checking ${d.name}`, busy: "it is being checked", folders: [d.folder], alone: true },
            (j) => checkDatabase(d.folder, { fix: true, progress: (line) => j.say({ line }) }));
          started.done.catch(() => {});
          job = started.id;
        } catch (e) {
          return json({ ok: false, why: `${d.name} cannot be checked now: ${(e as Error).message}` }, 409);
        }
        checks.set(job, { name: d.name, folder: d.folder });
        for (const id of checks.keys()) if (!jobOf(id)) checks.delete(id); // ended more than an hour ago
        return json({ ok: true, job });
      }
      case "originals": {
        const d = await named(body.name);
        if (!d) return json({ error: "There is no database by that name." }, 404);
        if (body.what !== "missing files" && body.what !== "stray records") return json({ error: "Nothing of that name can be done." }, 400);
        // Not while anything else works in it (critic 2026-11-16, finding 4), and registered while it runs.
        const b = busy(d);
        if (b) return json({ ok: false, why: refusal(d.name, "have its catalog cleaned up", b) }, 409);
        const removed = await whileUsing(d.folder, "its catalog is being cleaned up", async () =>
          body.what === "missing files" ? await removeRowsOfMissingFiles(d.folder) : removeStrayRecords(d.folder), { alone: true });
        return json({ ok: true, removed });
      }
      case "put-back": {
        const d = await named(body.name);
        if (!d || typeof body.file !== "string") return json({ error: "There is no database by that name." }, 404);
        // Not while anything else works in it, and nothing starts on it until the copy is back (critic 2026-11-16,
        // finding 4: put back while scans were being added, the live record went to the Trash under the import).
        const b = busy(d);
        if (b) return json({ ok: false, why: refusal(d.name, "have a daily copy of its record put back", b) }, 409);
        let done: () => void;
        try {
          done = beginPutBack(d.folder);
        } catch (e) {
          return json({ ok: false, why: `${d.name}: ${(e as Error).message}` }, 409);
        }
        try {
          await restoreBackup(d.folder, body.file, where.trash ?? macTrash);
        } finally {
          done();
        }
        return json({ ok: true });
      }
    }
    return json({ error: "Not here." }, 404);
  } catch (e) {
    return json({ ok: false, why: (e as Error).message }, 409);
  }
}
