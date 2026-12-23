// MANAGE DATABASES, shown on Load / Save's face, the database module's page half (Ron, 2026-11-16: "B, go ahead": the
// windows that change databases belong to the database module; Load / Save opens them) (step 3b, STEP-3.md item 8;
// version 1's render/demos/databases-window.ts, the Databases section of 2026-10-29: Ron, "a database management section ... select, add, remove ... proper feedback"):
// the folder new databases go into; Add from elsewhere… and New database… above the list (nothing important under a
// list); every database a row, its In use switch, one click on it makes it the one Albula opens, its Details: what it
// holds and where it came from, Describe…, Check this database, Daily copies…, Delete… (off the list without
// deleting is the In use switch: the Databases section Ron answered on 2026-10-29, version 1's databases-window.ts:651;
// named Delete…, Ron 2026-11-14: "call it what it is").
// A line under the actions says what was just done. What version 1 had and this has not yet, each said where it would be:
// databases on other Macs and sharing (they need the app), the test cases' download (the server reaches no other
// computer; Ron, 2026-11-14: deferred to a Download public data module at the end of the list), Show in Finder (the
// server may not start the system's launcher; Ron, 2026-11-14: when Albula is an app).

import type { AppShell } from "../../core/frame/frame.ts";
import { runAction } from "../../core/frame/frame.ts";
import { addRowMenu, makeNameEditable, startEditing } from "../../core/frame/row-actions.ts";
import { chooseDatabase, plainWords, type CheckProblem, checkProgress, dailyCopies, type DbDescription, manage, managed, type ManagedDatabase } from "./requests.ts";
import type { ManageOptions } from "./declaration.ts";

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const button = (label: string, title: string, primary = false) => {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = label; b.title = title;
  if (primary) b.className = "sl-primary";
  return b;
};

const STYLE = `
  .sl-mdb-folder { color:var(--sl-fg-dim); font-size:11px; overflow-wrap:anywhere; margin:2px 0 6px; }
  .sl-mdb-acts { display:flex; gap:6px; flex-wrap:wrap; margin:6px 0; }
  .sl-mdb-acts.sl-end { justify-content:flex-end; }
  .sl-mdb-said { margin:6px 0; padding:6px 8px; border-radius:var(--sl-radius); background:var(--sl-accent-wash); border:1px solid var(--sl-accent); font-size:12px; }
  .sl-mdb-said:empty { display:none; }
  .sl-mdb-twoname label { display:block; margin:4px 0; overflow-wrap:anywhere; } /* one choice per line (tried 11-15: inline, the second button sat mid-sentence) */
  .sl-mdb-heads, .sl-mdb-row { display:grid; grid-template-columns:40px minmax(0,1fr) 62px; gap:6px; }
  .sl-mdb-heads { font-size:11px; color:var(--sl-fg-dim); padding:4px 2px 0; }
  .sl-mdb-row { align-items:start; padding:6px 2px; border-bottom:1px solid var(--sl-line); border-radius:4px; }
  .sl-mdb-row.sl-cur { background:var(--sl-accent-wash); outline:1px solid var(--sl-accent); }
  .sl-mdb-row.sl-off .sl-mdb-text { opacity:.55; }
  .sl-mdb-text { cursor:pointer; min-width:0; }
  .sl-mdb-name { font-weight:600; }
  .sl-mdb-tag { display:inline-block; border-radius:9px; padding:0 7px; margin-left:6px; font-size:10px; background:var(--sl-pill-bg); color:var(--sl-pill-fg); border:1px solid var(--sl-pill-edge); font-weight:400; }
  .sl-mdb-tag.sl-pt { background:var(--sl-error-bg); color:var(--sl-error-fg); border-color:var(--sl-error-edge); }
  .sl-mdb-meta { color:var(--sl-fg-dim); font-size:11px; margin-top:2px; overflow-wrap:anywhere; }
  .sl-mdb-holds { margin:2px 0 0; font-size:12px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  .sl-mdb-row > .sl-mdb-sub { grid-column:1 / -1; border-top:1px solid var(--sl-line); margin-top:4px; padding-top:4px; }
  .sl-mdb-detbtn { min-width:0; height:24px; padding:0 8px; margin:0; font-size:12px; }
  .sl-mdb-detbtn[aria-expanded=true] { outline:2px solid var(--sl-accent); outline-offset:-1px; }
  .sl-mdb-f { display:grid; grid-template-columns:96px 1fr; gap:8px; align-items:center; margin:5px 0; }
  .sl-mdb-f > span:first-child { color:var(--sl-fg-dim); text-align:right; font-size:11px; }
  .sl-mdb-f textarea, .sl-mdb-f input, .sl-mdb-f select { width:100%; box-sizing:border-box; }
  .sl-mdb-form { border:1px solid var(--sl-line-strong); border-radius:var(--sl-radius); padding:8px 10px; margin:6px 0; }
  .sl-mdb-sw { position:relative; display:inline-flex; cursor:pointer; margin-top:1px; }
  .sl-mdb-sw input { position:absolute; opacity:0; width:100%; height:100%; margin:0; cursor:pointer; }
  .sl-mdb-sw i { position:relative; width:34px; height:19px; border-radius:10px; background:var(--sl-line-strong); transition:background .15s; flex:none; pointer-events:none; }
  .sl-mdb-sw i::after { content:""; position:absolute; top:2px; left:2px; width:15px; height:15px; border-radius:50%; background:var(--sl-fg); transition:left .15s; }
  .sl-mdb-sw input:checked + i { background:var(--sl-ok, #8fc79a); }
  .sl-mdb-sw input:checked + i::after { left:17px; }
  .sl-mdb-sw input:focus-visible + i { outline:2px solid var(--sl-accent); outline-offset:2px; }
  .sl-mdb-problem { margin:6px 0; font-size:12px; }
  .sl-mdb-problem .sl-mdb-meta { margin-left:12px; }`;


/** The section, drawn into `host`; `refresh` draws it again. */
export function mountManage(host: HTMLElement, shell: AppShell, o: ManageOptions): { refresh(): Promise<void> } {
  const style = document.createElement("style");
  style.textContent = STYLE;
  host.appendChild(style);
  const body = document.createElement("div");
  host.appendChild(body);
  // RETURN RENAMES THE CHOSEN DATABASE, as in the Finder (Ron, 2026-11-15: "A with keyboard shortcuts", "yes, like the
  // Finder"): the one Albula opens, when the list has the keys (not while typing in a field or on a button).
  body.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, select, button, .sl-name-input")) return;
    const chosen = body.querySelector(".sl-mdb-row.sl-cur .sl-mdb-name")?.textContent;
    if (!chosen) return;
    e.preventDefault();
    renamers.get(chosen.toLowerCase())?.();
  });
  const said = document.createElement("div");
  said.className = "sl-mdb-said";
  said.setAttribute("role", "status");
  const say = (m: string) => { const t = plainWords(m); said.textContent = t; shell.setStatus(t); };
  const open = new Set<string>(); // the rows whose panel (details and actions) is open, kept across a redraw
  let drawing = 0;

  const form = (d: DbDescription | undefined, okLabel: string, ok: (d: DbDescription) => Promise<void>, cancel: () => void) => {
    const f = document.createElement("div");
    f.className = "sl-mdb-form";
    f.innerHTML = `
      <label class="sl-mdb-f"><span>Name</span><input data-k="name" maxlength="80" value="${esc(d?.name ?? "")}" placeholder="What to call it"></label>
      <label class="sl-mdb-f"><span>What it holds</span><textarea data-k="holds" rows="2" maxlength="1000" placeholder="In a sentence: whose scans, of what">${esc(d?.holds ?? "")}</textarea></label>
      <label class="sl-mdb-f"><span>Data</span><select data-k="patientData" title="Whether its scans are public data (anonymized) or not. Not said until you choose (critic 2026-11-14: version 1 did not choose for you)."><option value=""${d?.patientData === undefined ? " selected" : ""}>Not said</option><option value="public"${d?.patientData === false ? " selected" : ""}>Public data (anonymized)</option><option value="patient"${d?.patientData === true ? " selected" : ""}>Not public</option></select></label>
      <label class="sl-mdb-f"><span>Approval</span><input data-k="approval" maxlength="120" value="${esc(d?.approval ?? "")}" placeholder="The approval it is held under, if any"></label>
      <label class="sl-mdb-f"><span>Whom to ask</span><input data-k="contact" maxlength="200" value="${esc(d?.contact ?? "")}"></label>
      <label class="sl-mdb-f"><span>Came from</span><input data-k="source" maxlength="300" value="${esc(d?.source ?? "")}" placeholder="Where its scans came from"></label>
      <div class="sl-mdb-acts sl-end"></div>`;
    const v = (k: string) => (f.querySelector(`[data-k="${k}"]`) as HTMLInputElement).value.trim();
    const acts = f.querySelector(".sl-mdb-acts") as HTMLElement;
    const no = button("Cancel", "Close this without changing anything");
    const yes = button(okLabel, "", true);
    no.addEventListener("click", cancel);
    yes.addEventListener("click", () => void runAction(yes, async () => {
      if (!v("name")) { say("A database needs a name."); throw new Error("no name"); }
      await ok({ name: v("name"), holds: v("holds") || undefined, patientData: v("patientData") === "patient" ? true : v("patientData") === "public" ? false : undefined, approval: v("approval") || undefined, contact: v("contact") || undefined, source: v("source") || undefined });
    }, { busyLabel: `${okLabel}…`, doneLabel: "Done ✓", failedLabel: "Not done" }).catch((e) => { if ((e as Error).message !== "no name") say((e as Error).message); }));
    acts.append(no, yes);
    return f;
  };

  /** A question; with `keepFirst`, Keep is the yellow button (a final removal: MODULE-DESIGN-RULES, "Keep is the way back"). */
  const ask = (title: string, words: string, yesLabel: string, keepFirst = false) => new Promise<boolean>((resolve) => {
    // Closed with its ×: Keep it (critic 2026-11-19, piece 3a, rerun R2: it waited for ever).
    shell.notify({ title, body: words, actions: [{ label: yesLabel, primary: !keepFirst, onClick: () => resolve(true) }, { label: "Keep it", primary: keepFirst, onClick: () => resolve(false) }], onClose: () => resolve(false) });
  });

  /** A check of one database, followed in `box`: its last line while it runs; then what it found, with the person's
   *  choices for what touches originals. */
  const check = async (d: ManagedDatabase, box: HTMLElement) => {
    box.innerHTML = `<div class="sl-mdb-meta">Starting the check…</div>`;
    const { job } = await manage<{ job: string }>("check", { name: d.name });
    const line = box.firstElementChild as HTMLElement;
    for (;;) {
      const p = await checkProgress(job);
      if (!p.done) { line.textContent = p.lines.at(-1) ?? "Checking…"; await new Promise((r) => setTimeout(r, 800)); continue; }
      if (p.error || !p.report) { line.textContent = `The check stopped: ${p.error ?? "no report"}.`; return; }
      const r = p.report;
      const fixed = r.problems.filter((x) => x.action === "fixed"), rest = r.problems.filter((x) => x.action !== "fixed");
      box.innerHTML = `<div class="sl-mdb-meta">Checked in ${(r.ms / 1000).toFixed(1)} s: ${n(r.looked.files, "file")}, ${n(r.looked.series, "series", "series")}, ${n(r.looked.copies, "working copy", "working copies")}.${fixed.map((x) => `<br>Done by the check: ${esc(x.what.replace(/\.$/, ""))} (${x.count}).`).join("")}</div>` +
        (rest.length ? "" : `<div class="sl-mdb-problem">Nothing else was found.</div>`);
      for (const x of rest) box.appendChild(problemRow(d, x));
      say(rest.length ? `${d.name}: checked, ${rest.length} thing${rest.length === 1 ? "" : "s"} found.` : `${d.name}: checked, nothing to do.`);
      return;
    }
  };

  const problemRow = (d: ManagedDatabase, x: CheckProblem) => {
    const el = document.createElement("div");
    el.className = "sl-mdb-problem";
    // No file paths or identifiers on the face (MODULE-DESIGN-RULES, words; critic 2026-11-14): the examples are in the
    // check's report, kept in the record file.
    el.innerHTML = `<div>${esc(x.what)} (${x.count})</div>`;
    if (x.action !== "for you to decide") {
      el.insertAdjacentHTML("beforeend", `<div class="sl-mdb-meta">${x.action === "failed" ? "Tried, and not fixed." : "Not fixed here."}</div>`);
      return el;
    }
    if (x.remedy === "put back a daily copy") { el.insertAdjacentHTML("beforeend", `<div class="sl-mdb-meta">Use Daily copies… below.</div>`); return el; }
    if (!x.remedy) { el.insertAdjacentHTML("beforeend", `<div class="sl-mdb-meta">Left as it is: Albula cannot do this yet.</div>`); return el; }
    const label = x.remedy === "missing files" ? "Remove those rows from the catalog…" : "Remove those records…";
    const b = button(label, "Done only after you say so: it changes the database's record of its originals");
    b.addEventListener("click", () => void (async () => {
      const yes = await ask(label.replace("…", "?"), x.remedy === "missing files"
        ? `<p>${x.count} files ${esc(d.name)}'s catalog names are not on disk. Only their rows go from the catalog (kept in its reports); their series stay listed, and cannot be opened in full. No file is touched.</p><p>If they are on a disk that is not connected, connect it and check again instead.</p>`
        : `<p>${x.count} records point at series ${esc(d.name)} does not hold. They are removed from its record.</p>`, "Remove them");
      if (!yes) return;
      await runAction(b, async () => {
        const r = await manage<{ removed: Record<string, number> }>("originals", { name: d.name, what: x.remedy });
        say(`${d.name}: removed ${Object.entries(r.removed).map(([k, n]) => `${n} ${k}`).join(", ")}.`);
      }, { busyLabel: "Removing…", doneLabel: "Removed ✓", failedLabel: "Not removed" }).catch((e) => say((e as Error).message));
    })());
    el.appendChild(b);
    return el;
  };

  const copies = async (d: ManagedDatabase, box: HTMLElement) => {
    const list = await dailyCopies(d.name);
    box.innerHTML = list.length ? `<div class="sl-mdb-meta">Daily copies of ${esc(d.name)}'s record file (its catalog, scenes and records), newest first. Putting one back puts the record file as it is now in the Trash first.</div>` : `<div class="sl-mdb-meta">No daily copies yet.</div>`;
    for (const c of list) {
      const row = document.createElement("div");
      row.className = "sl-mdb-acts";
      row.innerHTML = `<span style="flex:1">${esc(new Date(c.at).toLocaleString())} · ${Math.max(1, Math.round(c.bytes / 1e6))} MB</span>`;
      const b = button("Put back…", "Put this copy back in place of the record file as it is now");
      b.addEventListener("click", () => void (async () => {
        if (!await ask("Put back this daily copy?", `<p>${esc(d.name)}'s record file as it is now goes to the Trash, and the copy of ${esc(new Date(c.at).toLocaleString())} takes its place. What was added since is no longer listed.</p>`, "Put it back")) return;
        await runAction(b, async () => { await manage("put-back", { name: d.name, file: c.file }); say(`${d.name}: the daily copy of ${new Date(c.at).toLocaleString()} is back.`); o.changed(); },
          { busyLabel: "Putting back…", doneLabel: "Back ✓", failedLabel: "Not put back" }).catch((e) => say((e as Error).message));
      })());
      row.appendChild(b);
      box.appendChild(row);
    }
  };

  const details = (d: ManagedDatabase) => {
    const sub = document.createElement("div");
    sub.className = "sl-mdb-sub";
    const desc = d.description;
    sub.innerHTML = `<div class="sl-mdb-meta">${[desc?.source && `Came from: ${esc(desc.source)}`, desc?.approval && `Approval: ${esc(desc.approval)}`, desc?.contact && `Whom to ask: ${esc(desc.contact)}`, `In ${esc(d.folder.replace(/^\/Users\/[^/]+/, "~"))}`].filter(Boolean).join("<br>")}</div><div class="sl-mdb-acts"></div><div class="sl-mdb-box"></div>`;
    const acts = sub.querySelector(".sl-mdb-acts") as HTMLElement, box = sub.querySelector(".sl-mdb-box") as HTMLElement;
    const describe = button("Describe…", "What it is called, what it holds, whether it is public data, under which approval, whom to ask");
    describe.addEventListener("click", () => {
      box.innerHTML = "";
      box.appendChild(form(desc ?? { name: d.name }, "Keep it", async (nd) => {
        const r = await manage<{ name: string }>("describe", { name: d.name, description: nd });
        if (r.name && r.name !== d.name) { if (open.has(d.name)) { open.delete(d.name); open.add(r.name); } o.renamed?.(d.name, r.name); o.changed(); say(`${d.name} is now named ${r.name}, and described.`); }
        else say(`${d.name}: described.`);
        await draw();
      }, () => { box.innerHTML = ""; }));
    });
    const chk = button("Check this database", "Looks for problems: working copies missing or out of date are made again, the DICOM headers kept with a working copy read again from the files when damaged, and where each series came from recorded where it is missing; anything touching the originals is shown for you to decide");
    chk.addEventListener("click", () => void runAction(chk, () => check(d, box), { busyLabel: "Checking…", doneLabel: "Checked ✓", failedLabel: "Not checked" }).catch((e) => say((e as Error).message)));
    const cps = button("Daily copies…", "The copies of its record file taken each day: put one back");
    cps.addEventListener("click", () => void copies(d, box).catch((e) => say((e as Error).message)));
    // "Delete…" (Ron, 2026-11-14: "call it what it is. Delete..."); what it does is unchanged: the folder to the Trash.
    const bin = button("Delete…", "Deletes this database: its folder goes to the Trash, where Put Back in the Finder still brings it back. It asks first");
    bin.addEventListener("click", () => void (async () => {
      if (!await ask(`Delete ${d.name}?`, `<p>Its folder, with ${n(d.counts.series, "series", "series")} of ${n(d.counts.patients, "patient")}, its scenes and its records, goes to the Trash. Put Back in the Finder brings it back until the Trash is emptied.</p>` +
        (d.current ? `<p><b>It is the database Albula opens.</b> Another one in use becomes it.</p>` : ""), "Delete", true)) return;
      await runAction(bin, async () => { await manage("remove", { name: d.name, trash: true }); say(`${d.name}: deleted (its folder is in the Trash).`); o.changed(); await draw(); },
        { busyLabel: "Deleting…", doneLabel: "Deleted ✓", failedLabel: "Not deleted" }).catch((e) => say((e as Error).message));
    })());
    acts.append(describe, chk, cps, bin);
    // An action chosen from the row's ⋯ starts here, in the panel where its words and progress show.
    const start = pending.get(d.name);
    pending.delete(d.name);
    const which = start === "describe" ? describe : start === "check" ? chk : start === "copies" ? cps : start === "delete" ? bin : undefined;
    if (which) queueMicrotask(() => which.click());
    return sub;
  };
  /** An action chosen from a row's ⋯, for the panel to start when it is drawn. */
  const pending = new Map<string, "describe" | "check" | "copies" | "delete">();
  const openWith = (d: ManagedDatabase, what?: "describe" | "check" | "copies" | "delete") => {
    if (what) pending.set(d.name, what);
    open.add(d.name);
    void draw();
  };

  const row = (d: ManagedDatabase) => {
    const el = document.createElement("div");
    el.className = `sl-mdb-row${d.current ? " sl-cur" : ""}${d.inUse ? "" : " sl-off"}`;
    const pub = d.description?.patientData === false ? `<span class="sl-mdb-tag">public data</span>` : d.description?.patientData ? `<span class="sl-mdb-tag sl-pt">not public</span>` : "";
    el.innerHTML = `<label class="sl-mdb-sw" title="On: Albula uses this database. Off: it stays on disk, unused."><input type="checkbox"${d.inUse ? " checked" : ""}><i></i></label>` +
      `<div class="sl-mdb-text" title="${d.inUse ? (d.current ? "The database Albula opens" : "Click to make it the one Albula opens") : "Switched off: switch it on to open it"}"><span class="sl-mdb-name">${esc(d.name)}</span>${pub}` +
      `${d.description?.holds ? `<div class="sl-mdb-holds">${esc(d.description.holds)}</div>` : ""}<div class="sl-mdb-meta">${n(d.counts.patients, "patient")}, ${n(d.counts.series, "series", "series")}</div></div>`;
    // ⋯ AND RIGHT-CLICK ON EVERY ROW (Ron, 2026-11-15: "the .... is more recent. do b"; the rule of 2026-11-01, a Details
    // button, superseded): the row's actions in one menu, Rename first; each opens the row's panel, where its words and
    // progress show.
    el.tabIndex = 0;
    addRowMenu(el, () => [
      { label: "Rename", run: () => renamers.get(d.name.toLowerCase())?.() },
      { label: open.has(d.name) ? "Hide details" : "Details", title: "What it holds, where it came from and where it is", run: () => { if (open.has(d.name)) { open.delete(d.name); void draw(); } else openWith(d); } },
      { label: "Describe…", title: "What it is called, what it holds, whether it is public data, under which approval, whom to ask", run: () => openWith(d, "describe") },
      { label: "Check", title: "Looks for problems: working copies missing, out of date or damaged are made again, the DICOM headers kept with a working copy read again from the files when damaged, and where each series came from recorded where it is missing; anything touching the originals is shown for you to decide", run: () => openWith(d, "check") },
      { label: "Daily copies…", title: "The copies of its record file taken each day: put one back", run: () => openWith(d, "copies") },
      { label: "Delete…", title: "Its folder goes to the Trash, where Put Back in the Finder still brings it back. It asks first", run: () => openWith(d, "delete") },
    ], `“${d.name}”`);
    if (open.has(d.name)) el.appendChild(details(d));
    // ONE RENAME (row-actions.ts; 2026-11-15, mockups/save-rename-2026-11-15.html): a click on the name of the database
    // Albula opens renames it, as a click on a chosen row does in the Finder (a click on another selects it, as before);
    // ⋯ › Rename for any; Return renames the chosen one (Ron: "yes, like the Finder"). A name refused is said under the row.
    const nameEl = el.querySelector(".sl-mdb-name") as HTMLElement;
    makeNameEditable(nameEl, { get: () => d.name, commit: (v) => renameTo(d.name, v), selected: () => d.current });
    renamers.set(d.name.toLowerCase(), () => startEditing(nameEl, d.name, (v) => renameTo(d.name, v)));
    const r = refused.get(d.name);
    if (r && Date.now() - r.at < 8000) queueMicrotask(() => el.insertAdjacentHTML("afterend", `<div class="sl-name-refused" role="alert">${esc(r.why)}</div>`));
    (el.querySelector("input") as HTMLInputElement).addEventListener("change", (e) => void (async () => {
      const on = (e.target as HTMLInputElement).checked;
      try { await manage("in-use", { name: d.name, inUse: on }); say(`${d.name}: ${on ? "in use" : "switched off; its folder is untouched"}.`); o.changed(); } catch (err) { say((err as Error).message); }
      await draw();
    })());
    (el.querySelector(".sl-mdb-text") as HTMLElement).addEventListener("click", () => void (async () => {
      if (!d.inUse || d.current) return;
      const why = await chooseDatabase(d.name);
      say(why ?? `${d.name} is the database Albula opens.`);
      o.changed();
      await draw();
    })());
    return el;
  };

  /** The rename of one database (the server's manage.ts renameDatabase); nothing when done, else why not. */
  const renameTo = async (from: string, to: string): Promise<string | undefined> => {
    try {
      const r = await manage<{ name: string }>("rename", { name: from, to });
      if (r.name === from) return undefined; // the same name once made plain ("Work/" is "Work"): nothing changed
      if (open.has(from)) { open.delete(from); open.add(r.name); }
      say(`${from} is now named ${r.name}.`);
      o.renamed?.(from, r.name);
      o.changed();
      await draw();
      return undefined;
    } catch (e) {
      // THE WORDS OUTLIVE A REDRAW (critic 2026-11-15 rename, finding 6: the click that sent the name, on Details or
      // another row, redrew the list and wiped them): kept for a while and put under the row again by draw; if the list
      // was redrawn before the answer came, it is drawn once more to show them.
      refused.set(from, { why: (e as Error).message, at: Date.now() });
      setTimeout(() => { if (!body.querySelector(".sl-name-refused")) void draw(); }, 0);
      return (e as Error).message;
    }
  };
  const renamers = new Map<string, () => void>();
  const refused = new Map<string, { why: string; at: number }>();

  const draw = async () => {
    const gen = ++drawing;
    let m;
    try { m = await managed(); } catch (e) { say(`The databases could not be read: ${(e as Error).message}`); return; }
    if (gen !== drawing) return;
    renamers.clear();
    const keptForm = body.querySelector(".sl-mdb-new");
    body.innerHTML = `<div class="sl-mdb-folder" title="The folder new databases go into; every database in it is listed below">Folder: ${esc(m.folder.replace(/^\/Users\/[^/]+/, "~"))}</div>`;
    const acts = document.createElement("div");
    acts.className = "sl-mdb-acts sl-end";
    const add = button("Add from elsewhere…", "A folder that already holds a database (made by Albula or Slicer, or copied from someone): Choose… shows the Mac's window; it is moved or copied into the folder above, after it asks.");
    add.addEventListener("click", () => o.choose());
    const neu = button("New database…", "An empty database in the folder above, named and described, ready for scans", true);
    neu.addEventListener("click", () => {
      if (body.querySelector(".sl-mdb-new")) return;
      const f = form(undefined, "Make it", async (d) => {
        const r = await manage<{ name: string; warning?: string }>("new", { description: d });
        f.remove();
        say(`${r.name}: made${r.warning ? `. ${r.warning}` : "."}`);
        o.changed();
        await draw();
      }, () => f.remove());
      f.classList.add("sl-mdb-new");
      acts.after(f);
      (f.querySelector("input") as HTMLInputElement).focus();
    });
    acts.append(add, neu);
    body.appendChild(acts);
    if (keptForm) acts.after(keptForm);
    body.appendChild(said);
    if (m.databases.length) {
      body.insertAdjacentHTML("beforeend", `<div class="sl-mdb-heads"><span title="On: Albula uses this database. Off: it stays on disk, unused.">In use</span><span>Click a database to open it by default</span><span></span></div>`);
      for (const d of m.databases) body.appendChild(row(d));
    } else body.insertAdjacentHTML("beforeend", `<p class="sl-hint">No database yet. Make one, or add one you have.</p>`);
    for (const f of m.found) {
      const line = document.createElement("div");
      line.className = "sl-mdb-meta";
      line.textContent = `${f.name}: ${f.why}.`;
      // A SECOND DATABASE OF A LISTED NAME (Ron, 2026-11-15: "How about asking the user?"; "It should also ask what name
      // the user wants, posssibly proposing a name and an option to over ride"): the person chooses which of the two
      // gets a new name, and the name, proposed and editable. The listed one is renamed in place; the other, outside the
      // databases folder where Albula may not rename, is copied in under the new name, its own folder left untouched.
      const listed = m.databases.find((x) => x.name.toLowerCase() === f.name.toLowerCase());
      if (listed && f.listed) {
        const b = button("Give one a new name…", "Choose which of the two databases of this name gets a new name, and the name");
        b.addEventListener("click", () => {
          if (line.querySelector(".sl-mdb-twoname")) return;
          const gb = (x?: number) => x === undefined ? "its size not known" : x >= 1e9 ? `${(x / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(x / 1e6))} MB`;
          const home = (p: string) => p.replace(/^\/Users\/[^/]+/, "~");
          const form = document.createElement("div");
          // Its own class, not the New database form's: a redraw keeps that one open on purpose, and kept this one, done,
          // above the list (tried 11-15). Done, the list is redrawn without it, the words said above the list.
          form.className = "sl-mdb-twoname";
          form.innerHTML = `
            <div class="sl-hint">Which one gets a new name?</div>
            <label><input type="radio" name="sl-twoname" value="listed" checked> the one listed, in ${esc(home(f.listed!))}: renamed where it is</label>
            <label><input type="radio" name="sl-twoname" value="other"> the other one, in ${esc(home(f.folder))}: copied into the databases folder under the new name (${gb(f.bytes)}); its own folder stays where it is</label>
            <div class="sl-row"><span class="sl-hint">New name</span><input class="sl-twoname-name" value="${esc(f.proposed ?? `${f.name} 2`)}"></div>
            <div class="sl-row sl-end"><button type="button" class="sl-twoname-no">Cancel</button><button type="button" class="sl-primary sl-twoname-go">Give it this name</button></div>`;
          line.appendChild(form);
          const go = form.querySelector(".sl-twoname-go") as HTMLButtonElement;
          (form.querySelector(".sl-twoname-no") as HTMLButtonElement).addEventListener("click", () => form.remove());
          go.addEventListener("click", () => void runAction(go, async () => {
            const to = (form.querySelector(".sl-twoname-name") as HTMLInputElement).value.trim();
            if (!to) throw new Error("A database needs a name.");
            // Albula tells names apart without capitals: "work" for "Work" would leave the two still of one name (critic
            // 2026-11-15 night, finding 4: the words then said the other was listed when it was not).
            if (to.toLowerCase() === f.name.toLowerCase()) throw new Error(`Both would still be named “${f.name}”: Albula does not tell names apart by capital letters. Choose a different name.`);
            const which = (form.querySelector('input[name="sl-twoname"]:checked') as HTMLInputElement).value;
            if (which === "listed") {
              const why = await renameTo(listed.name, to);
              if (why) throw new Error(why);
              // The rename's own words name the name it was given (made plain by the server); the other one added.
              say(`${said.textContent} The other ${f.name}, from ${home(f.folder)}, is now listed beside it.`);
            } else {
              const r = await manage<{ name: string }>("copy-in", { folder: f.folder, to });
              say(`The other ${f.name} is now listed as ${r.name}: copied into the databases folder; its own folder is where it was.`);
              o.changed();
              await draw();
            }
          }, { busyLabel: "Working…", doneLabel: "Done ✓", failedLabel: "Not done" }).catch((e) => say((e as Error).message)));
        });
        line.append(" ", b);
      }
      body.appendChild(line);
    }
    body.insertAdjacentHTML("beforeend", `<p class="sl-hint">Not here yet: databases on your other Macs and sharing (they come when Albula is an app), the test cases' download, and Show in Finder.</p>`);
  };
  void draw();
  return { refresh: draw };
}
