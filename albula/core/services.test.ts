// The core's catalog of services (services.ts; SERVER-CORE.md item 5): posted by what they do, asked by name and version,
// one place for each. (That the database module posts what its declaration names: database/server/offers.test.ts; that
// no module's server half imports another module: the build's check, tools/build-lib.ts halvesProblems.)

import { assert, assertEquals, assertThrows } from "./testing.testing.ts";

/** The error's words include `words` (as jsr:@std/assert's assertThrows checks them; the page tests' helper has no such form). */
const throwsWith = (fn: () => unknown, words: string) => {
  const e = assertThrows(fn);
  assert(e.message.includes(words), `"${e.message}" does not say "${words}"`);
};
import { Services } from "./services.ts";

Deno.test("services: posted by what they do, asked by name and the version written for; two offers of one refused; a missing one said in words", () => {
  type C = { "say hello": { version: 2; what: "Says hello."; run: (who: string) => string } };
  const s = new Services<C>();
  throwsWith(() => s.ask("say hello", 2), "No module offers “say hello” now.");
  s.offer("say hello", { version: 2, owner: "a module", what: "Says hello.", run: (who) => `hello ${who}` });
  assertEquals(s.ask("say hello", 2)("Ron"), "hello Ron");
  throwsWith(() => s.offer("say hello", { version: 2, owner: "another module", what: "Says hello.", run: () => "" }), "Two modules offer the service “say hello”: a module and another module.");
  // A version other than the one offered: refused by the build's type check first (the probe of 2026-11-16), and here.
  // deno-lint-ignore no-explicit-any
  throwsWith(() => (s as any).ask("say hello", 1), "“say hello” is offered at version 2, not 1.");
  assertEquals(s.list(), [{ name: "say hello", version: 2, owner: "a module", what: "Says hello." }]);
});

Deno.test("services: a module is given a poster (every offer at once) and an asker (only its declared names), never the catalog", () => {
  type C = {
    "say hello": { version: 1; what: "Says hello."; run: (who: string) => string };
    "count": { version: 3; what: "Counts."; run: () => number };
  };
  const s = new Services<C>();
  // A module offering both, through its poster: under its name, each with its sentence.
  s.posterFor<C>("a module")({
    "say hello": { version: 1, what: "Says hello.", run: (who) => `hello ${who}` },
    "count": { version: 3, what: "Counts.", run: () => 7 },
  });
  assertEquals(s.list().map((p) => [p.name, p.owner]), [["say hello", "a module"], ["count", "a module"]]);
  // Another module asks with its asker, for what it declared.
  const other = s.askerFor<{ "say hello": 1 }>();
  assertEquals(other("say hello", 1)("Ron"), "hello Ron");
  // @ts-expect-error: "count" is not among this asker's declared names (the type check refuses it).
  other("count", 3);
});

Deno.test("services: every service of the app's list must be posted before the server starts -- left out, it does not compile; named by hand without its posting, it is refused in words", () => {
  type C = { "a": { version: 1; what: "A."; run: () => number }; "b": { version: 1; what: "B."; run: () => number } };
  const s = new Services<C>();
  const one = s.posterFor<Pick<C, "a">>("one module")({ "a": { version: 1, what: "A.", run: () => 1 } });
  // @ts-expect-error: "b" was never posted (its module's posting not called), so this does not compile.
  s.ready({ ...one });
  // Named without its posting (written by hand): refused while starting.
  throwsWith(() => s.ready({ ...one, b: true }), "Albula cannot start: no module posted “b”.");
  const two = s.posterFor<Pick<C, "b">>("another module")({ "b": { version: 1, what: "B.", run: () => 2 } });
  s.ready({ ...one, ...two });
  // Any module that asks may look through the list.
  assertEquals(s.askerFor<{ "a": 1 }>().list().map((p) => p.name), ["a", "b"]);
});

Deno.test("services: a module not started posts nothing; `ready` does not ask for its services, and an ask for one says why in words", () => {
  type C = { "a": { version: 1; what: "A."; run: () => number }; "b": { version: 1; what: "B."; run: () => number } };
  const s = new Services<C>();
  const one = s.posterFor<Pick<C, "a">>("one module")({ "a": { version: 1, what: "A.", run: () => 1 } });
  const two = s.notStarted<Pick<C, "b">>("another module", ["b"], "it is switched off in Settings");
  s.ready({ ...one, ...two });
  throwsWith(() => s.ask("b", 1), "“b” is not offered now: another module does not run (it is switched off in Settings).");
  assertEquals(s.list().map((p) => p.name), ["a"]);
  // Said not started, though posted: refused.
  throwsWith(() => s.notStarted<Pick<C, "a">>("one module", ["a"], "x"), "“a” is posted, though one module does not run.");
});
