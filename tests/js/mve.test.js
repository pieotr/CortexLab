'use strict';
// Helium (MVE) semantics of the emulator on short Armv8.1-M programs assembled by llvm-mc.
// Reference: Arm v8-M Architecture Reference Manual (MVE pseudocode) and QEMU target/arm/tcg/mve_helper.c.
// The full intrinsic coverage is in tests/firmware/src/t_mve.c (compared with a host reference).
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, HAVE_LLVM_MC, assemble } = require('./helpers.js');

const skip = !HAVE_LLVM_MC && 'llvm-mc not available';

function run(asm, setup) {
  const list = assemble(asm + '\nbkpt #0', 'v81m');
  const bytes = [];
  for (const i of list) {
    if (i.size === 4) bytes.push((i.raw >>> 16) & 255, (i.raw >>> 24) & 255, i.raw & 255, (i.raw >>> 8) & 255);
    else bytes.push(i.raw & 255, (i.raw >>> 8) & 255);
  }
  const mem = new CL.Thumb.Memory();
  mem.add(0x08000000, 0x1000, 'flash', false);
  mem.add(0x20000000, 0x10000, 'ram', false);
  mem.load(0x08000000, Uint8Array.from(bytes));
  const c = new CL.Thumb.CPU(mem);
  c.pc = 0x08000000;
  c.r[13] = 0x20008000;
  if (setup) setup(c, mem);
  c.run(10000);
  return c;
}
/** Q register n as 32-bit words (S registers 4n..4n+3). */
const q32 = (c, n) => Array.from({ length: 4 }, (_, i) => c.s[4 * n + i] >>> 0);
const setQ = (c, n, words) => words.forEach((w, i) => (c.s[4 * n + i] = w >>> 0));

test('VMOV two general-purpose registers <-> two lanes: Rt is the lower lane', { skip }, () => {
  const c = run(
    'movs r0, #10\nmovs r1, #20\nmovs r2, #30\nmovs r3, #40\n' +
      'vmov q1[2], q1[0], r0, r1\nvmov q1[3], q1[1], r2, r3\nvmov r4, r5, q1[2], q1[0]',
  );
  assert.deepEqual(q32(c, 1), [10, 30, 20, 40]);
  assert.deepEqual([c.r[4], c.r[5]], [10, 20]);
});

test('predication merges bytes, not lanes', { skip }, () => {
  const c = run('vmsr p0, r0\nvpst\nvaddt.i16 q0, q1, q2', (c) => {
    c.r[0] = 0x5a5a; // lane 0: byte 0 off, byte 1 on
    setQ(c, 0, [0xaaaaaaaa, 0xaaaaaaaa, 0xaaaaaaaa, 0xaaaaaaaa]);
    setQ(c, 1, [0x01020304, 0x01020304, 0x01020304, 0x01020304]);
    setQ(c, 2, [0x10101010, 0x10101010, 0x10101010, 0x10101010]);
  });
  // sums 0x1314 / 0x1112 per lane; predicate bits 0101 1010 0101 1010 pick alternate bytes
  assert.deepEqual(q32(c, 0), [0x11aa13aa, 0xaa12aa14, 0x11aa13aa, 0xaa12aa14]);
});

test('VRMLALDAVH rounds every beat (QEMU DO_LDAVH)', { skip }, () => {
  const c = run('vrmlaldavh.s32 r0, r1, q0, q1', (c) => {
    setQ(c, 0, [0x80, 0x80, 0x80, 0x80]);
    setQ(c, 1, [1, 1, 1, 1]);
  });
  // each product 128 -> (128 + 128) >> 8 = 1; a single rounding of the sum would give (512 + 128) >> 8 = 2
  assert.deepEqual([c.r[0], c.r[1]], [4, 0]);
});

test('single precision flushes subnormals, VABS does not', { skip }, () => {
  const c = run('vadd.f32 q2, q0, q1\nvabs.f32 q3, q0', (c) => {
    setQ(c, 0, [0x00000001, 0x80400000, 0x3f800000, 0x00800000]);
    setQ(c, 1, [0, 0x80000000, 0, 0]); // -subnormal flushes to -0, and -0 + -0 = -0
  });
  assert.deepEqual(q32(c, 2), [0, 0x80000000, 0x3f800000, 0x00800000]);
  assert.deepEqual(q32(c, 3), [0x00000001, 0x00400000, 0x3f800000, 0x00800000]);
});

test('tail-predicated loop (DLSTP/LETP) processes exactly n elements', { skip }, () => {
  const c = run(
    'mov r2, r0\nmovs r4, #0\ndlstp.32 lr, r2\n1:\nvldrw.u32 q0, [r1], #16\nvaddva.u32 r4, q0\nletp lr, 1b',
    (c, mem) => {
      c.r[0] = 7;
      c.r[1] = 0x20000100;
      for (let i = 0; i < 8; i++) mem.w32(0x20000100 + 4 * i, i + 1); // 8th word must be ignored
    },
  );
  assert.equal(c.r[4], 28);
});

test('VPT block: then/else predication', { skip }, () => {
  const c = run('vpte.s32 gt, q0, q1\nvmovt q2, q0\nvmove q2, q1', (c) => {
    setQ(c, 0, [5, 1, 9, 0]);
    setQ(c, 1, [3, 4, 2, 7]);
    setQ(c, 2, [0, 0, 0, 0]);
  });
  assert.deepEqual(q32(c, 2), [5, 4, 9, 7], 'max(q0, q1) through T/E slots');
});
