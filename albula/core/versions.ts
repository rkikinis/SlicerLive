// A VERSION'S SHAPE, KEPT AND COMPARED BY THE TYPE CHECK (Albula version 2; Ron, 2026-11-17 morning, v2 DECISIONS, "A
// service's version follows its shape, and its meaning is the provider's to declare": "A", with the sentence of each version
// kept too; and "Each module's part of the settings file carries its own version": the same check). Types only: nothing
// here runs.
//
// What is checked: something offered or kept under a version (a service: what it takes, what it gives back, and the
// sentence that says what it does) is exactly the shape kept for that version in the module's file of versions. A change
// without a raised version stops the build, naming what changed and what to do. Old versions stay in that file, as old
// palettes and shading versions do, so a past version's shape can be read back.
//
// What is not checked: a change of meaning that keeps the shape and the sentence (the same list sorted differently). That
// is the provider's to declare by raising the version (Ron, 11-17: "A change in meaning should be propagated from the origin
// of the service and should result in a appropriate declaration by the service provider"), and catching up is then the
// asking module's work. Nor an edit of an old version's kept shape: the file's history shows it.

/** True when A and B are the same type exactly: an optional field added, a word of the sentence changed, a parameter
 *  made optional, each makes them differ (two types that only accept each other's values are not enough). */
export type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;

/** What is wrong with one entry `N` of `Live` against the shapes kept, or never. */
type Problem<Live, Kept, N extends keyof Live> = N extends keyof Kept
  ? Live[N] extends { version: infer V }
    ? V extends keyof Kept[N]
      ? Same<Live[N], Kept[N][V]> extends true ? never
      : "changed without its version raised: raise its version and keep the new shape beside the old ones, or put back what it took, gave back and said"
    : "no shape is kept for its version: keep it in the module's file of versions"
  : "it has no version"
  : "no shape is kept for it: keep it in the module's file of versions";

/** Every entry of `Live` whose shape is not the one kept for its version, with what to do. Empty when all agree. */
export type VersionProblems<Live, Kept> = {
  [N in keyof Live as [Problem<Live, Kept, N>] extends [never] ? never : N]: Problem<Live, Kept, N>;
};

/** Written `NoProblems<VersionProblems<…>>` in a module's file of versions: the type check refuses it while anything is
 *  listed, and its message names each entry and what to do. */
export type NoProblems<T extends Record<string, never>> = T;
