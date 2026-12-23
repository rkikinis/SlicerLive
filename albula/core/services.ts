// THE CATALOG OF SERVICES, the core's (Albula version 2; SERVER-CORE.md item 5). Nothing medical. One for each half: the
// server's (albula/catalog.ts, held by server.ts) and, since 2026-11-17, the page's (page/catalog.ts, held by
// page/main.ts; Ron, 2026-11-17 morning, "The page halves also reach other modules only through the core": "A"). So it
// lives in core/, which both halves use (moved from core/server/ on 2026-11-17), and uses nothing of either.
//
// Ron, 2026-11-16: modules ask each other "through the core itself", the services "posted by what they do"; "Having a
// central place ... means that we don't need to update all modules when a change occurs. If that information gets
// versioned, then we improve reproducibility. It maps into that one place for each piece of information". And 11-11: a
// module may ask another module to do something, one level deep.
//
// So: each module posts here, under the name of what it does ("add scans to a database"), each service it offers other
// modules, with its version; a module that needs one asks for it here by that name and the version it was written for,
// and gets it without knowing which module offers it. Any module that asks may look through the catalog (its asker's
// `list`; Ron, 11-16: "A module could 'go shopping'").
//
// WHAT A MODULE IS GIVEN (2026-11-16 evening, after the critic's fifth round, finding 1: Load / Save was handed the whole
// catalog, so it, or any module given it, could ask for what it never declared): never the catalog itself. A module
// that offers is given a poster (`posterFor`), which posts every service its declaration offers at once (one left out
// is a type error); a module that asks is given an asker (`askerFor`), whose type (catalog.ts `Asker`) takes only the
// names its declaration lists, at the declared version, and may look through the list. Only albula/server.ts, which puts
// the server together, holds the catalog. A poster gives back what it posted, and server.ts hands all of it to `ready`,
// whose type takes nothing less than every service of the app's list: a module's offers never posted (its posting never
// called) do not compile (critic 2026-11-16, sixth round, finding 3).
//
// ONE LEVEL DEEP (Ron, 2026-11-11: "dependence: A, one level") is held by the build, not here (Ron, 2026-11-16, 19:1x:
// "Yes. Your recommendation"): a module that offers services may not itself ask for any (tools/build-lib.ts
// declarationProblems), checked service by service the day a module needs both; with one exception, the I/O module, which
// any module may ask and which asks nobody (Ron, 2026-11-22, 15:17, "Yes D"). A check made here while running was
// tried that evening and taken out: it could be bypassed and refused legitimate background work (critic 2026-11-16,
// sixth round, findings 2 and 5).
//
// THE TYPES, ONE PLACE (`Catalog`, given by the app: albula/catalog.ts gathers every module's declaration): what each
// service takes and gives back, and its version, by its name. An ask for a name nobody declares, or for another version
// than the one declared, fails the build's type check, which names the asker; so a change to what a service takes or
// gives back raises its version, and the build lists every module still asking for the old one (Ron, 11-10: "every build
// checks that a module's declared needs match exactly what it uses"). A change inside a service keeps its version, and
// no other module changes.

import type { Same } from "./versions.ts";

/** What a catalog says of each service, by its name: its version, the sentence on what it does, and the function. */
// deno-lint-ignore no-explicit-any
export type CatalogShape<C> = { [K in keyof C]: { version: number; what: string; run: (...args: any[]) => any } };

/** What a module asks with: only the names `A` (its declaration's asks) lists, each at the version `A` gives. */
export type AskerOf<C extends CatalogShape<C>, A> = (<N extends keyof A & keyof C & string>(name: N, version: A[N] & C[N]["version"]) => C[N]["run"]) & { list(): Posted[] };

/** The entries a module posts: every service `O` names, each with the declaration's version, sentence and function. */
export type OfferEntries<C extends CatalogShape<C>, O> = { [N in keyof O & keyof C & string]: { version: C[N]["version"]; what: C[N]["what"]; run: C[N]["run"] } };

/** Each posted function that takes or gives back other than its declaration says, exactly (critic 2026-11-17,
 *  qa/2026-11-17-service-versions.md findings 2 and 3: a function only had to fit the declaration, so one could give back
 *  more than declared, the extra reaching the asker, or, with the declaration written in a method's form, take less). */
export type RunProblems<E, C> = {
  [N in keyof E & keyof C as E[N] extends { run: infer R } ? C[N] extends { run: infer D }
    ? [R, D] extends [(...a: infer RA) => infer RR, (...a: infer DA) => infer DR]
      ? Same<RA, DA> extends true ? Same<RR, DR> extends true ? never : N : N
      : N
    : N : N]: "posted to take or give back other than the declaration says: post exactly what is declared, or change the declaration (and raise its version)";
};

/** What a module posts its offers with: every service `O` (its declaration's offers) names, at once, each function taking
 *  and giving back exactly what the declaration says (the type check names one that does not). */
export type PosterOf<C extends CatalogShape<C>, O> = <E extends OfferEntries<C, O>>(entries: E & ([RunProblems<E, C>] extends [Record<string, never>] ? unknown : RunProblems<E, C>) & NotDeclared<E, O>) => PostedAll<keyof O & keyof C>;

/** Each entry posted that the module's declaration does not offer, refused by name (critic 2026-11-17,
 *  qa/2026-11-17-settings-by-module.md finding 4: the poster, made generic for RunProblems, let a module post services
 *  its declaration did not name, which the type check had refused before). */
export type NotDeclared<E, O> = { [K in Exclude<keyof E, keyof O>]: "not offered in the module's declaration: declare it there (with its kept versions), or do not post it" };

/** What a poster gives back: every name it posted (for `ready`). */
export type PostedAll<N extends PropertyKey> = { [K in N & string]: true };


/** One service as posted: what any module sees when it looks through the catalog. */
export interface Posted { name: string; version: number; owner: string; what: string }

export class Services<C extends CatalogShape<C>> {
  #posted = new Map<keyof C, Posted & { run: C[keyof C]["run"] }>();
  /** The services of the modules not started at this start, with who offers them and why it does not run. */
  #notStarted = new Map<string, { owner: string; why: string }>();

  /** `owner` posts the service `name`: its version, a sentence on what it does, and the function that does it. Throws if
   *  it is posted already (one place for each service). */
  offer<N extends keyof C & string>(name: N, entry: { version: C[N]["version"]; owner: string; what: C[N]["what"]; run: C[N]["run"] }): void {
    const there = this.#posted.get(name);
    if (there) throw new Error(`Two modules offer the service “${name}”: ${there.owner} and ${entry.owner}.`);
    this.#posted.set(name, { name, ...entry });
  }

  /** The service `name`, at the version the asker was written for. Throws in plain words if no module offers it, or
   *  offers another version (the build's type check catches both first; this is for a module switched off). */
  ask<N extends keyof C & string>(name: N, version: C[N]["version"]): C[N]["run"] {
    const s = this.#posted.get(name);
    const off = this.#notStarted.get(name);
    if (!s && off) throw new Error(`“${name}” is not offered now: ${off.owner} does not run (${off.why}).`);
    if (!s) throw new Error(`No module offers “${name}” now.`);
    if (s.version !== version) throw new Error(`“${name}” is offered at version ${s.version}, not ${version}.`);
    return s.run as C[N]["run"];
  }

  /** What a module that asks is given: this catalog's ask, and nothing else of it. Its type at the module is
   *  `Asker<its declared asks>` (catalog.ts). */
  askerFor<A>(): AskerOf<C, A> {
    return Object.assign(<N extends keyof A & keyof C & string>(name: N, version: A[N] & C[N]["version"]) => this.ask(name, version), { list: () => this.list() });
  }

  /** What a module that offers is given: posts every service of its declaration, under the module's name. */
  posterFor<O>(owner: string): PosterOf<C, O> {
    return (entries) => {
      for (const [name, e] of Object.entries(entries) as [keyof C & string, { version: number; what: string; run: C[keyof C]["run"] }][]) {
        this.offer(name, { ...e, owner } as Parameters<Services<C>["offer"]>[1]);
      }
      return Object.fromEntries(Object.keys(entries).map((n) => [n, true])) as PostedAll<keyof O & keyof C>;
    };
  }

  /** A MODULE NOT STARTED (switched off in Settings, or needing one that is; core/server/modules.ts whatRuns): its
   *  services are not posted, `ready` does not ask for them, and an ask for one says why in words. `names`: what its
   *  declaration offers, from the build's list of modules (a module that asks for one is not started either, unless its
   *  declaration names it as one it can do without, …AsksIfRunning: then its ask says why in words). Stands in
   *  for the module's poster in what `ready` is given. */
  notStarted<O>(owner: string, names: readonly string[], why: string): PostedAll<keyof O & keyof C> {
    for (const n of names) {
      if (this.#posted.has(n as keyof C)) throw new Error(`“${n}” is posted, though ${owner} does not run.`);
      this.#notStarted.set(n, { owner, why });
    }
    return Object.fromEntries(names.map((n) => [n, true])) as PostedAll<keyof O & keyof C>;
  }

  /** Every module has posted: `all`, what the posters gave back, must name every service of the app's list (the type
   *  check), and each must be posted (checked here too). */
  ready(all: PostedAll<keyof C>): void {
    const missing = Object.keys(all).filter((n) => !this.#posted.has(n as keyof C) && !this.#notStarted.has(n));
    if (missing.length) throw new Error(`Albula cannot start: no module posted ${missing.map((n) => `“${n}”`).join(", ")}.`);
  }

  /** Every service posted, for any module that looks (and the tests). */
  list(): Posted[] {
    return [...this.#posted.values()].map(({ name, version, owner, what }) => ({ name, version, owner, what }));
  }
}
