// Test 2 of step 1, the memory half, on the largest single volume in the databases (the 836 MB CT, 768 x 768 x 709,
// 16-bit; 1.67 GB more on the graphics card): run alone, on request, by `build.ts --test-release`, because a hundred
// loads take minutes (see release.testing.ts for the measure, the numbers and the criteria).

import { firstLoadsKeepLittle, hundredStayFlat, releaseGivesBack } from "./release.testing.ts";
import { LARGEST } from "./testing.testing.ts";

Deno.test("2. the first loads leave little freed memory behind (run first; the largest single volume)", () => firstLoadsKeepLittle(LARGEST));
Deno.test("2. a release frees everything and memory is back where it was before the load (the largest single volume)", () => releaseGivesBack(LARGEST));
Deno.test("2. a hundred loads and releases: every array collected, memory flat from the 10th to the 100th (the largest single volume)", () => hundredStayFlat(LARGEST));
