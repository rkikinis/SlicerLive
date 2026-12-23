// THE CHECK OF THE SERVICES' VERSIONS BITES (Ron, 2026-11-17 morning, v2 DECISIONS, "A service's version follows its
// shape"): each line marked "@ts-expect-error" below is a service changed without its version raised, and the type check
// must refuse it; if the check stopped refusing, the mark would be unused and the build would stop on it. The services as
// declared pass (service-versions.ts, DatabaseOffersChecked). Types only, apart from the one test that says so.

import { assert } from "jsr:@std/assert";
import type { NoProblems, VersionProblems } from "../../core/versions.ts";
import type { DatabaseOffers, ImportOptions, ImportResult } from "./declaration.ts";
import type { PosterOf } from "../../core/services.ts";
import type { DatabaseOffersKept, DatabaseOffersChecked } from "./service-versions.ts";

type Changed<N extends keyof DatabaseOffers, S> = Omit<DatabaseOffers, N> & { [K in N]: S };
type Offer<N extends keyof DatabaseOffers> = DatabaseOffers[N];

// A field added to what a service gives back, even an optional one. Written flat, as the declaration is, beside a
// control that differs in nothing but the field (critic 2026-11-17, finding 4: written with Omit<…> & {…}, the line was
// refused for its form alone, field or no field).
interface ImportResultSame extends ImportResult {}
interface ImportResultMore extends ImportResult { extra?: string }
type AddScans<R> = { version: 1; what: Offer<"add scans to a database">["what"]; run: (folder: string, files: string[], opts?: ImportOptions) => Promise<R> };
export type _FieldAddedControl = NoProblems<VersionProblems<Changed<"add scans to a database", AddScans<ImportResultSame>>, DatabaseOffersKept>>;
// @ts-expect-error -- "add scans to a database" gives back one more field, its version not raised
export type _FieldAdded = NoProblems<VersionProblems<Changed<"add scans to a database", AddScans<ImportResultMore>>, DatabaseOffersKept>>;

// A word of the sentence changed.
// @ts-expect-error -- "list a series' files" says something else, its version not raised
export type _SentenceChanged = NoProblems<VersionProblems<Changed<"list a series' files", { version: 1; what: "A series' files."; run: Offer<"list a series' files">["run"] }>, DatabaseOffersKept>>;

// What it takes changed: a parameter made optional.
// @ts-expect-error -- "find a series' working copy" takes its series as optional, its version not raised
export type _TakesChanged = NoProblems<VersionProblems<Changed<"find a series' working copy", { version: 1; what: Offer<"find a series' working copy">["what"]; run: (database: string, series?: string) => Promise<string | undefined> }>, DatabaseOffersKept>>;

// A version raised with no shape kept for it.
// @ts-expect-error -- "say where a database would go" at version 2, nothing kept for 2
export type _NothingKept = NoProblems<VersionProblems<Changed<"say where a database would go", Omit<Offer<"say where a database would go">, "version"> & { version: 2 }>, DatabaseOffersKept>>;

// A new service with no shape kept at all.
// @ts-expect-error -- a service not in the file of versions
export type _NotKept = NoProblems<VersionProblems<DatabaseOffers & { "a new service": { version: 1; what: "Something new."; run: () => void } }, DatabaseOffersKept>>;

// Raised properly: the old shape kept, the new one beside it. Passes.
export type _RaisedProperly = NoProblems<VersionProblems<
  Changed<"list a series' files", { version: 2; what: "A series' files."; run: Offer<"list a series' files">["run"] }>,
  Omit<DatabaseOffersKept, "list a series' files"> & { "list a series' files": DatabaseOffersKept["list a series' files"] & { 2: { version: 2; what: "A series' files."; run: Offer<"list a series' files">["run"] } } }
>>;

// WHAT IS POSTED IS EXACTLY WHAT IS DECLARED (critic 2026-11-17, findings 2 and 3): a function that gives back more than
// declared (the extra reached the asker), or, with the declaration written in a method's form, takes less, is refused by
// the poster (core/services.ts RunProblems). Never called: the type check is the test.
type Says = { "say a name": { version: 1; what: "A name."; run: (name: string) => Promise<{ name: string }> } };
type SaysMethod = { "say a name": { version: 1; what: "A name."; run(name: string): Promise<{ name: string }> } };
export function _posterProbes(post: PosterOf<Says, Says>, postMethod: PosterOf<SaysMethod, SaysMethod>) {
  post({ "say a name": { version: 1, what: "A name.", run: async (name) => ({ name }) } }); // exactly as declared: passes
  // @ts-expect-error -- gives back one more field than declared
  post({ "say a name": { version: 1, what: "A name.", run: async (name) => ({ name, settingsFile: "/x" }) } });
  // @ts-expect-error -- takes only two names, with the declaration in a method's form
  postMethod({ "say a name": { version: 1, what: "A name.", run: async (name: "Main" | "Other") => ({ name: name as string }) } });
  // @ts-expect-error -- takes one more parameter than declared
  post({ "say a name": { version: 1, what: "A name.", run: async (name: string, _also?: boolean) => ({ name }) } });
  // @ts-expect-error -- posts a service its declaration does not offer (critic 2026-11-17, settings by module, finding 4)
  post({ "say a name": { version: 1, what: "A name.", run: async (name) => ({ name }) }, "say hello": { version: 1, what: "Hello.", run: () => "hi" } });
}

// A PART OF THE SETTINGS RAISED TO A NEW VERSION NEEDS ITS STEP (critic 2026-11-17, settings by module, finding 5): the
// module's STEPS are typed from its kept versions, so keeping a version 2 without the step from version 1 does not build.
type KeptTwo = { 1: { version: 1; a?: string }; 2: { version: 2; b?: string } };
export const _stepsToday: { [V in Exclude<keyof { 1: { version: 1 } }, 1>]: (old: never) => Record<string, unknown> } = {};
// @ts-expect-error -- version 2 kept, and no step from version 1
export const _noStep: { [V in Exclude<keyof KeptTwo, 2>]: (old: KeptTwo[V]) => Record<string, unknown> } = {};
export const _withStep: { [V in Exclude<keyof KeptTwo, 2>]: (old: KeptTwo[V]) => Record<string, unknown> } = { 1: (old) => ({ b: old.a }) };

Deno.test("service versions: every service the database module offers is the shape kept for its version (the type check holds it; the marked lines above must be refused)", () => {
  const passes: DatabaseOffersChecked = {};
  assert(Object.keys(passes).length === 0);
});
