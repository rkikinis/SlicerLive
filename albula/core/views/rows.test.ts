// EACH ROW SHOWS ITS OWN STUDY (rows.ts; Two Studies, 2026-12-11).
import { drawnIn, isScoutView, rowsOf } from "./rows.ts";
import { assertEquals } from "../testing.testing.ts";

Deno.test("rows: a segmentation is drawn in the rows that show its series, never in a scout view; in a layout of one row, or when no row shows its series, everywhere (Two Studies, 2026-12-11)", () => {
  const twoRows = new Set([0, 1]);
  const views = [
    { group: 0, place: { frame: "scout-2" }, scout: true }, { group: 0, place: { frame: "ct-2" }, scout: false }, { group: 0, place: { frame: "ct-2" }, scout: false },
    { group: 1, place: { frame: "scout-1" }, scout: true }, { group: 1, place: { frame: "ct-1" }, scout: false }, { group: 1, scout: false },
  ];
  // Study 2's segmentation: the top row only; study 1's: the bottom row only.
  assertEquals([...rowsOf({ frame: "ct-2" }, views, twoRows)!], [0]);
  assertEquals([...rowsOf({ frame: "ct-1" }, views, twoRows)!], [1]);
  assertEquals([drawnIn(rowsOf({ frame: "ct-2" }, views, twoRows), 0), drawnIn(rowsOf({ frame: "ct-2" }, views, twoRows), 1)], [true, false]);
  // Never in a scout view, even of its own row; a scout's series counts for no row.
  assertEquals(drawnIn(rowsOf({ frame: "ct-2" }, views, twoRows), 0, true), false);
  assertEquals(rowsOf({ frame: "scout-2" }, views, twoRows), undefined);
  // A series both rows show: both. A series no row shows, or no series: every view.
  assertEquals([...rowsOf({ frame: "ct-2" }, [...views, { group: 1, place: { frame: "ct-2" }, scout: false }], twoRows)!].sort(), [0, 1]);
  assertEquals(rowsOf({ frame: "ct-9" }, views, twoRows), undefined);
  assertEquals(rowsOf(undefined, views, twoRows), undefined);
  assertEquals(drawnIn(undefined, 1), true);
  // A study of several frames (code critic, finding 3): a segmentation on its crop's own frame, which no row shows, goes to
  // the row of its study; a series no row's frame or study names, to the row showing that series.
  const studies = [
    { group: 0, place: { frame: "f-a", study: "s-1", series: "ct-1" }, scout: false },
    { group: 1, place: { frame: "f-b", study: "s-2", series: "ct-2" }, scout: false },
  ];
  assertEquals([...rowsOf({ frame: "f-crop", study: "s-2", series: "crop" }, studies, twoRows)!], [1]);
  assertEquals([...rowsOf({ series: "ct-1" }, studies, twoRows)!], [0]);
  assertEquals(rowsOf({ frame: "f-x", study: "s-9", series: "x" }, studies, twoRows), undefined);
  // A layout of one row (Four-Up): every view, as before.
  assertEquals(rowsOf({ frame: "ct-2" }, views.filter((v) => v.group === 0), new Set([0])), undefined);
  assertEquals([isScoutView("Scout"), isScoutView("Scout+"), isScoutView("Red+")], [true, true, false]);
});
