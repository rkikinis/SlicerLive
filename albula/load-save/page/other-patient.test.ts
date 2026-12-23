// THE QUESTION BEFORE ANOTHER PATIENT'S SCANS JOIN THESE (load-save/page/other-patient.ts), tested (critic 2026-11-13,
// finding 6: the patient is the Patient ID whatever database a scan came from; a series counts once however many volumes;
// a volume file, whose patient is not known, is not counted). The list of open scans and the frame's notice are stood in
// for: the question is answered by pressing one of the notice's buttons.

import type { AppShell } from "../../core/frame/frame.ts";
import { assertEquals } from "../../core/testing.testing.ts";
import type { OpenScan, OpenScans } from "./asks.ts";
import { askAboutOtherPatients } from "./other-patient.ts";

const scan = (id: string, patient: string, database: string, series: string, volume = 0, volumes = 1): OpenScan =>
  ({ scan: id, display: `${id}-display`, database, series, patient, volume, volumes, seriesName: id, label: "" });

/** An open list holding `scans`, and a notice that answers with the button named `press` (none: no notice expected). */
function setUp(scans: OpenScan[], press?: string) {
  let list = [...scans];
  const closed: string[] = [];
  const shown: { title: string; body: string; buttons: string[] }[] = [];
  const open = {
    list: () => list,
    nameOf: (id: string) => `name of ${id}`,
    closeAll: (ids: string[]) => { closed.push(...ids); list = list.filter((s) => !ids.includes(s.scan)); },
  } as unknown as OpenScans;
  const shell = {
    notify: (o: { title: string; body?: string; actions?: { label: string; onClick: () => void }[] }) => {
      shown.push({ title: o.title, body: o.body ?? "", buttons: (o.actions ?? []).map((a) => a.label) });
      const b = o.actions?.find((a) => a.label === press);
      if (!b) throw new Error(`no button "${press}" on the notice "${o.title}"`);
      b.onClick();
    },
  } as unknown as AppShell;
  return { open, shell, closed, shown, list: () => list };
}

Deno.test("other patient: nothing is asked when the scans open are this patient's, or of no known patient, or nothing is open", async () => {
  for (const [scans, incoming] of [
    [[], ["sub-CON05"]],
    [[scan("a", "sub-CON05", "Brain tumor test cases", "s1")], ["sub-CON05"]],
    // The same patient in another database is the same patient.
    [[scan("a", "sub-CON05", "Test Data", "s1")], ["sub-CON05"]],
    // A volume file: no patient known, so not another patient.
    [[scan("f", "", "~scratch", "file-1")], ["sub-CON05"]],
    // What comes has no known patient (a volume file): nothing to compare.
    [[scan("a", "sub-CON04", "Brain tumor test cases", "s1")], [""]],
  ] as [OpenScan[], string[]][]) {
    const t = setUp(scans);
    assertEquals(await askAboutOtherPatients(t.shell, t.open, "Brain tumor test cases", new Set(incoming)), "go");
    assertEquals([t.shown, t.closed], [[], []]);
  }
});

Deno.test("other patient: a series of many volumes counts once; Close them closes every volume, Keep adds, Stop stops", async () => {
  const dwi = Array.from({ length: 102 }, (_, v) => scan(`d${v}`, "sub-CON04", "Brain tumor test cases", "dwi", v, 102));
  const t1 = scan("t1", "sub-CON04", "Brain tumor test cases", "t1");
  const file = scan("f", "", "~scratch", "file-1");
  const all = [t1, ...dwi, file];

  const close = setUp(all, "Close them, then load");
  assertEquals(await askAboutOtherPatients(close.shell, close.open, "Brain tumor test cases", new Set(["sub-CON05"])), "go");
  assertEquals(close.shown.map((s) => [s.title, s.buttons]), [["2 things of another patient are open", ["Close them, then load", "Keep them and add", "Stop"]]]);
  assertEquals(close.shown[0].body, "<b>name of t1</b><br><b>name of d0 (102 volumes)</b>");
  assertEquals(close.closed.length, 103, "every volume of the other patient, nothing of no known patient");
  assertEquals(close.list(), [file]);

  const keep = setUp(all, "Keep them and add");
  assertEquals(await askAboutOtherPatients(keep.shell, keep.open, "Test Data", new Set(["sub-CON05"])), "go");
  assertEquals([keep.closed.length, keep.list().length], [0, 104]);

  const stop = setUp(all, "Stop");
  assertEquals(await askAboutOtherPatients(stop.shell, stop.open, "Brain tumor test cases", new Set(["sub-CON05"])), "stop");
  assertEquals([stop.closed.length, stop.list().length], [0, 104]);
});

Deno.test("other patient: one thing is said as one; more than four are named four and counted; names are shown as text", async () => {
  const one = setUp([scan("a", "sub-<b>", "Brain tumor test cases", "s1")], "Stop");
  await askAboutOtherPatients({ notify: (o: Parameters<AppShell["notify"]>[0]) => (one.shell as AppShell).notify(o) } as AppShell,
    { ...one.open, nameOf: () => "T1 <script>" } as unknown as OpenScans, "x", new Set(["sub-CON05"]));
  assertEquals(one.shown.map((s) => [s.title, s.body]), [["One thing of another patient is open", "<b>T1 &lt;script&gt;</b>"]]);

  const six = setUp(Array.from({ length: 6 }, (_, i) => scan(`s${i}`, `p${i}`, "Brain tumor test cases", `series ${i}`)), "Stop");
  await askAboutOtherPatients(six.shell, six.open, "Brain tumor test cases", new Set(["sub-CON05"]));
  assertEquals(six.shown[0].title, "6 things of another patient are open");
  assertEquals(six.shown[0].body, "<b>name of s0</b><br><b>name of s1</b><br><b>name of s2</b><br><b>name of s3</b><br>… and 2 more");
});
