// The half-floats the core gives the graphics card (core.ts halfBits): the same bits as the platform's own Float16Array,
// except beyond the largest half-float (held at it),
// for every 16-bit whole number and two million 32-bit floats over forty powers of two, and the edges.

import { assertEquals } from "./testing.testing.ts";
import { halfBits } from "./core.ts";

Deno.test("core: a scan's values as half-floats are the standard's, for every 16-bit whole number and 32-bit floats", () => {
  const f = new Float16Array(1), u = new Uint16Array(f.buffer);
  const wrong: number[] = [];
  // The standard's bits, except beyond the largest half-float (65,504), which the core holds at that largest.
  const check = (v0: number) => { const v = Math.fround(v0); f[0] = v; const want = Number.isNaN(v) ? u[0] | 0x7e00 : (u[0] & 0x7fff) >= 0x7c00 ? (u[0] & 0x8000) | 0x7bff : u[0]; if ((want & 0xfe00) === 0x7e00 ? (halfBits(v) & 0x7e00) !== 0x7e00 : want !== halfBits(v)) { if (wrong.length < 5) wrong.push(v); } };
  for (let i = -32768; i < 65536; i++) check(i);
  for (let i = 0; i < 2e6; i++) check((Math.random() - 0.5) * 2 ** (Math.random() * 40 - 20));
  for (const v of [0, -0, 2048, 2049, 2051, 65504, 65519, 65520, 1e9, -1e9, 2 ** -24, 2 ** -25, 3 * 2 ** -26, NaN, Infinity, -Infinity]) check(v);
  assertEquals(wrong, []);
  // What it means for a CT: exact to 2048, then the nearest even number (ties to even).
  assertEquals([2048, 2049, 2050, 2051, 3071].map((v) => { u[0] = halfBits(v); return f[0]; }), [2048, 2048, 2050, 2052, 3072]);
  // Beyond the largest half-float: held at it, never infinity (critic 2026-11-14, finding 4).
  assertEquals([65504, 65519, 65520, 65535, 1e9, Infinity, -70000].map((v) => { u[0] = halfBits(v); return f[0]; }), [65504, 65504, 65504, 65504, 65504, 65504, -65504]);
});
