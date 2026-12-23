// The fit of a list to its module column (core/frame/fit-list.ts): the two pure parts.
// Run: deno test --config albula/browser-tests.deno.json -A albula/core/fit-list.test.ts
import { assertEquals } from "./testing.testing.ts";
import { autoHeight, freeBelow, freeUnder } from "./frame/fit-list.ts";

Deno.test("a list gives up exactly what its column lacks, never below the smallest height", () => {
  assertEquals(autoHeight(213, 0), 213);      // room for all of it
  assertEquals(autoHeight(213, 69), 144);     // the column would scroll by 69: the list gives 69
  assertEquals(autoHeight(213, 500), 96);     // never below the smallest
  assertEquals(autoHeight(60, 500), 60);      // a short list stays whole
  assertEquals(autoHeight(213, -30), 213);    // free space is not a reason to grow past the rows
  assertEquals(autoHeight(213, 68.6), 144);   // whole pixels: a fraction made the list take turns between two heights
});

Deno.test("the free space of a column is under its last part that is on screen", () => {
  // The Scenes module in a column of 1135 px that it fills exactly; the other modules' panels are hidden and measure as
  // nothing at the page's corner (the flicker Ron saw on 2026-11-25: the hidden last one made the whole column look free).
  const kids = [{ bottom: -45, shown: false }, { bottom: 1135, shown: true }, { bottom: -45, shown: false }, { bottom: -45, shown: false }];
  assertEquals(freeUnder(1135, kids), 0);
  // The same module in a taller column: what is under it is free.
  assertEquals(freeUnder(1219, [{ bottom: -45, shown: false }, { bottom: 1204, shown: true }, { bottom: -45, shown: false }]), 15);
  // A column that scrolls has nothing free; one with nothing on screen has nothing to measure.
  assertEquals(freeUnder(1135, [{ bottom: 1204, shown: true }]), 0);
  assertEquals(freeUnder(1135, [{ bottom: -45, shown: false }]), 0);
  assertEquals(freeUnder(1135, []), 0);
});

Deno.test("a hidden panel at the end of the column is not what the free space is measured under", () => {
  // The column as the page hands it over: four module panels, one on screen. A hidden one has no offsetParent and measures
  // as nothing at the page's corner; the column starts 45 px down the page. With the hidden last panel counted (the fault),
  // this column of 1135 px that the Scenes module fills exactly seemed to have 1180 px free.
  const kid = (bottom: number, shown: boolean) => ({ offsetParent: shown ? {} : null, getBoundingClientRect: () => ({ bottom }) });
  const column = (height: number, kids: ReturnType<typeof kid>[], scrollTop = 0) =>
    ({ clientHeight: height, scrollTop, getBoundingClientRect: () => ({ top: 45 }), children: kids });
  assertEquals(freeBelow(column(1135, [kid(0, false), kid(45 + 1135, true), kid(0, false), kid(0, false)])), 0);
  assertEquals(freeBelow(column(1219, [kid(0, false), kid(45 + 1204, true), kid(0, false)])), 15);
  // Scrolled by 60: the panel's bottom edge is 60 higher on the page and the answer is the same.
  assertEquals(freeBelow(column(1135, [kid(45 + 1204 - 60, true), kid(0, false)], 60)), 0);
  // A fraction of a pixel free is not room for a row: rounded down.
  assertEquals(freeBelow(column(1135, [kid(45 + 1134.4, true)])), 0);
});
