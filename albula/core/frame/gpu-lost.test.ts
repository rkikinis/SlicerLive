// The graphics card stopping is said (gpu-lost.ts; version 1's, the review of 2026-11-28, finding 2.1): the device lost and
// an error nothing caught each said in the status line; the card once; a device let go by the page itself not said.
import { assert, assertEquals } from "../testing.testing.ts";
import { watchGraphicsCard } from "./gpu-lost.ts";

function fakeDevice() {
  let lose!: (info: { reason: string; message: string }) => void;
  const t = new EventTarget() as EventTarget & { lost: Promise<{ reason: string; message: string }> };
  t.lost = new Promise((r) => { lose = r; });
  return { device: t as unknown as GPUDevice, lose, error: (message: string) => { const e = new Event("uncapturederror") as Event & { error: unknown }; e.error = { message }; t.dispatchEvent(e); } };
}
function fakeShell() {
  const status: string[] = [], cards: string[] = [];
  return { status, cards, shell: { setStatus: (s: string) => { status.push(s); }, confirm: (o: { title: string }) => { cards.push(o.title); return Promise.resolve(false); } } };
}

Deno.test("the graphics card stopping: each error said in the status line, the card once", () => {
  const d = fakeDevice(), s = fakeShell();
  watchGraphicsCard(d.device, s.shell as never);
  d.error("Out of memory");
  d.error("Out of memory");
  assertEquals(s.status.length, 2);
  assert(s.status[0].includes("the views have stopped drawing") && s.status[0].includes("Out of memory"), s.status[0]);
  assertEquals(s.cards, ["The views have stopped drawing"]);
});

Deno.test("the graphics card stopping: a device lost is said; one the page let go itself is not", async () => {
  const a = fakeDevice(), sa = fakeShell();
  watchGraphicsCard(a.device, sa.shell as never);
  a.lose({ reason: "unknown", message: "the GPU process ended" });
  await a.device.lost; await Promise.resolve();
  assert(sa.status.some((x) => x.startsWith("device lost") && x.includes("the GPU process ended")), sa.status.join(" | "));
  const b = fakeDevice(), sb = fakeShell();
  watchGraphicsCard(b.device, sb.shell as never);
  b.lose({ reason: "destroyed", message: "" });
  await b.device.lost; await Promise.resolve();
  assertEquals([sb.status, sb.cards], [[], []]);
});
