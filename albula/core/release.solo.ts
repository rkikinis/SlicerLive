// Test 2 of step 1, the memory half, on a small series of two volumes: run in a process of its own by `build.ts --test`,
// beside the ordinary tests (see
// release.testing.ts for the measure, the numbers and the criteria).

import { firstLoadsKeepLittle, hundredStayFlat, releaseGivesBack } from "./release.testing.ts";
import { SMALL } from "./testing.testing.ts";

Deno.test("2. the first loads leave little freed memory behind (run first; small series)", () => firstLoadsKeepLittle(SMALL));
Deno.test("2. a release frees everything and memory is back where it was before the load (small series)", () => releaseGivesBack(SMALL));
Deno.test("2. a hundred loads and releases: every array collected, memory flat from the 10th to the 100th (small series)", () => hundredStayFlat(SMALL));
