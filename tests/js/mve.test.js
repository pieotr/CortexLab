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
  // the operand itself is flushed (FPUnpack with FZ = 1), not only the result: 2^-149 * 2^24 = 2^-125 is a normal
  // number, but the flushed operand gives +0 (StandardFPSCRValue: FZ = 1, DDI0553B.z)
  const m = run('vmul.f32 q2, q0, q1', (c) => {
    setQ(c, 0, [0x00000001, 0x80000001, 0x00400000, 0x3f800000]);
    setQ(c, 1, [0x4b800000, 0x4b800000, 0x4b800000, 0x4b800000]);
  });
  assert.deepEqual(q32(m, 2), [0, 0x80000000, 0, 0x4b800000]);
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

// ---- regression tests; expected values checked in qemu-arm -cpu cortex-m55 (QEMU 10, linux-user)

test('FPSCR.QC is set only by saturating lanes that are active', { skip }, () => {
  const qadd = (p0) =>
    run('vmsr p0, r0\nvpst\nvqaddt.s8 q0, q1, q2\nvmrs r5, fpscr', (c) => {
      c.r[0] = p0;
      setQ(c, 1, [127, 0, 0, 0]);
      setQ(c, 2, [1, 0, 0, 0]);
    });
  assert.equal(qadd(0xfffe).r[5] >>> 0, 0x40000, 'byte 0 saturates but is predicated off');
  assert.equal(qadd(1).r[5] >>> 0, 0x08040000);
  // VQDMULL: 16x16->32 follows the predicate of the source half (byte 2 for T), 32x32->64 either beat
  const qdmull = (asm, p0) =>
    run(`vmsr p0, r0\nvpst\n${asm}\nvmrs r5, fpscr`, (c) => {
      c.r[0] = p0;
      setQ(c, 1, [0x80000000, 0, 0, 0]);
      setQ(c, 2, [0x80000000, 0, 0, 0]);
    }).r[5] >>> 0;
  assert.equal(qdmull('vqdmulltt.s16 q0, q1, q2', 4), 0x08040000);
  assert.equal(qdmull('vqdmulltt.s16 q0, q1, q2', 1), 0x40000);
  assert.equal(qdmull('vqdmullbt.s32 q0, q1, q2', 0x10), 0x08040000, 'upper beat of the 64-bit lane');
});

test('64-bit gather loads predicate each 32-bit beat (QEMU DO_VLDR64_SG)', { skip }, () => {
  const c = run('vmsr p0, r0\nvpst\nvldrdt.u64 q0, [q1]', (c, mem) => {
    c.r[0] = 0x000f; // only the low word of doubleword 0 is active
    setQ(c, 0, [1, 2, 3, 4]);
    setQ(c, 1, [0x20000100, 0, 0x20000110, 0]);
    [0x11111111, 0x22222222, 0, 0, 0x33333333, 0x44444444].forEach((w, i) => mem.w32(0x20000100 + 4 * i, w));
  });
  assert.deepEqual(q32(c, 0), [0x11111111, 0, 0, 0], 'inactive beats are zeroed');
});

test('VMAXNM: quiet NaN loses, signalling NaN gives the default NaN; VMAXNMV without active lanes', { skip }, () => {
  const c = run('vmaxnm.f32 q0, q1, q2', (c) => {
    setQ(c, 1, [0x7fa00000, 0x7fc00000, 0x3f800000, 0x7fa00000]);
    setQ(c, 2, [0x3f800000, 0x3f800000, 0x7fc00000, 0x7fc00000]);
  });
  assert.deepEqual(q32(c, 0), [0x7fc00000, 0x3f800000, 0x3f800000, 0x7fc00000]);
  const v = run('vmsr p0, r0\nvpst\nvmaxnmvt.f16 r1, q1', (c) => {
    c.r[0] = 0;
    c.r[1] = 0xffff4001;
    setQ(c, 1, [0x3c00, 0, 0, 0]);
  });
  assert.equal(v.r[1], 0x4001, 'Rda<15:0> kept, zero-extended');
});

test('FPSCR.FZ16 flushes half-precision subnormals of vector operations', { skip }, () => {
  const go = (fpscr) =>
    run('vmsr fpscr, r0\nvadd.f16 q0, q1, q2\nvrintp.f16 q3, q1', (c) => {
      c.r[0] = fpscr;
      setQ(c, 1, [0x00000001, 0x80008000, 0x3c00, 0x03ff]);
      setQ(c, 2, [0, 0, 0, 1]);
    });
  const on = go(0xc0000);
  assert.deepEqual(q32(on, 0), [0, 0, 0x3c00, 0], 'subnormal operands and results become zero');
  assert.deepEqual(q32(on, 3), [0, 0x80008000, 0x3c00, 0]);
  const off = go(0x40000);
  assert.deepEqual(q32(off, 0), [1, 0, 0x3c00, 0x400]);
  assert.deepEqual(q32(off, 3), [0x3c00, 0x80008000, 0x3c00, 0x3c00]);
});

test('VCVTB/VCVTT (vector) follow FPSCR.AHP', { skip }, () => {
  const c = run('vmsr fpscr, r0\nvcvtb.f16.f32 q0, q1\nvcvtt.f32.f16 q3, q2', (c) => {
    c.r[0] = 0x04040000; // AHP, LTPSIZE 4
    setQ(c, 0, [0, 0, 0, 0]);
    setQ(c, 1, [0x7f800000, 0x7fc00000, 0x48000000, 0xc0000000]); // inf, NaN, 131072 (overflow), -2
    setQ(c, 2, [0x7c000000, 0xffff0000, 0xfc000000, 0x3c000000]);
  });
  assert.deepEqual(q32(c, 0), [0x7fff, 0, 0x7fff, 0xc000], 'inf/overflow saturate, NaN gives zero');
  assert.deepEqual(q32(c, 3), [0x47800000, 0xc7ffe000, 0xc7800000, 0x3f800000], 'exponent 31 is a number');
});

test('FPSCR.LTPSIZE: VMSR/VMRS, DLS keeps it, LETP resets it to 4, LE needs 4', { skip }, () => {
  const c = run('vmsr fpscr, r0\nmov lr, r1\nvadd.i32 q0, q1, q2\nvmrs r5, fpscr', (c) => {
    c.r[0] = 0x20000; // LTPSIZE = 2 (32-bit elements)
    c.r[1] = 1; // LR = 1: last iteration, one element left
    setQ(c, 0, [0, 0, 0, 0]);
    setQ(c, 1, [1, 2, 3, 4]);
    setQ(c, 2, [16, 16, 16, 16]);
  });
  assert.equal(c.r[5] >>> 0, 0x20000);
  assert.deepEqual(q32(c, 0), [0x11, 0, 0, 0], 'tail predication from the written LTPSIZE');
  const l = run(
    'vmsr fpscr, r0\ndls lr, r1\nvmrs r5, fpscr\ndlstp.32 lr, r1\n1: vmrs r6, fpscr\nletp lr, 1b\nvmrs r7, fpscr',
    (c) => {
      c.r[0] = 0x20000;
      c.r[1] = 3;
    },
  );
  assert.deepEqual([l.r[5], l.r[6], l.r[7]], [0x20000, 0x20000, 0x40000]);
  const f = run('vmsr fpscr, r0\ndls lr, r1\n1: adds r2, #1\nle lr, 1b', (c) => {
    c.r[0] = 0x20000;
    c.r[1] = 3;
  });
  assert.match(f.halted.msg, /INVSTATE/, 'QEMU raises SIGILL (UsageFault INVSTATE)');
});

// ---- regression tests against the Arm v8-M ARM (DDI0553B.z) pseudocode and its machine-readable pseudocode release

test('VLD2/VLD4/VST2/VST4 need only element alignment (B7.6 RCWNS, VLD2/VLD4 pseudocode)', { skip }, () => {
  const fill = (mem) => {
    for (let i = 0; i < 80; i++) mem.w8(0x20000100 + i, i);
  };
  // .8 at an odd address: byte accesses, deinterleaved as VLD20 + VLD21
  const c = run('vld20.8 {q0, q1}, [r0]\nvld21.8 {q0, q1}, [r0]!', (c, mem) => {
    c.r[0] = 0x20000101;
    fill(mem);
  });
  assert.equal(c.halted.kind, 'bkpt', c.halted.msg);
  const even = Array.from({ length: 16 }, (_, i) => 1 + 2 * i),
    odd = Array.from({ length: 16 }, (_, i) => 2 + 2 * i);
  const bytes = (n) => Array.from({ length: 16 }, (_, i) => (c.s[4 * n + (i >> 2)] >>> (8 * (i & 3))) & 255);
  assert.deepEqual(bytes(0), even);
  assert.deepEqual(bytes(1), odd);
  assert.equal(c.r[0], 0x20000121, 'write-back adds 32');
  // .16 at an address that is halfword- but not word-aligned
  const h = run(
    'vld40.16 {q0, q1, q2, q3}, [r0]\nvld41.16 {q0, q1, q2, q3}, [r0]\nvld42.16 {q0, q1, q2, q3}, [r0]\nvld43.16 {q0, q1, q2, q3}, [r0]',
    (c, mem) => {
      c.r[0] = 0x20000102;
      fill(mem);
    },
  );
  assert.equal(h.halted.kind, 'bkpt', h.halted.msg);
  const half = (n, i) => (h.s[4 * n + (i >> 1)] >>> (16 * (i & 1))) & 0xffff;
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 8; i++) {
      const a = 2 + 2 * (4 * i + r);
      assert.equal(half(r, i), a | ((a + 1) << 8), `q${r}[${i}]`);
    }
  // VST2.8 to an odd address writes the interleaved bytes
  const s = run('vst20.8 {q0, q1}, [r0]\nvst21.8 {q0, q1}, [r0]', (c) => {
    c.r[0] = 0x20000201;
    setQ(c, 0, [0x03020100, 0x07060504, 0x0b0a0908, 0x0f0e0d0c]);
    setQ(c, 1, [0x13121110, 0x17161514, 0x1b1a1918, 0x1f1e1d1c]);
  });
  assert.equal(s.halted.kind, 'bkpt', s.halted.msg);
  const st = Array.from({ length: 32 }, (_, i) => s.mem.r8(0x20000201 + i));
  assert.deepEqual(
    st,
    Array.from({ length: 32 }, (_, i) => (i & 1 ? 0x10 : 0) + (i >> 1)),
  );
  // the element size still has to be aligned
  const f16 = run('vld20.16 {q0, q1}, [r0]', (c) => (c.r[0] = 0x20000101));
  assert.match(f16.halted.msg, /niewyrównany/);
  const f32 = run('vld20.32 {q0, q1}, [r0]', (c) => (c.r[0] = 0x20000102));
  assert.match(f32.halted.msg, /niewyrównany/);
});

test('VCTP: bit 0 is fixed to 1 (DDI0553B.z VCTP T1); with bit 0 = 0 the word is UNDEFINED', () => {
  assert.equal(CL.MVE.lookup(0xf010e800), null);
  assert.equal(CL.Thumb.d32(0xf010, 0xe800, 0x08000000, false).cls, 'undef');
  const ok = CL.Thumb.d32(0xf010, 0xe801, 0x08000000, false);
  assert.equal(CL.Thumb.insText(ok), 'vctp.16 r0');
});

test(
  'VCTP: elements with index < Rn are active, in byte lanes of P0; inside a VPT block ANDed (DDI0553B.z VCTP)',
  {
    skip,
  },
  () => {
    // pseudocode: elements = UInt(R[n]); mask bit of each byte of element e = (e < elements), then the VPT predicate
    const p0 = (asm, rn) =>
      run(`${asm}\nvmrs r1, p0`, (c) => {
        c.r[0] = rn;
      }).r[1] >>> 0;
    assert.equal(p0('vctp.8 r0', 5), 0x001f);
    assert.equal(p0('vctp.16 r0', 7), 0x3fff);
    assert.equal(p0('vctp.32 r0', 3), 0x0fff);
    assert.equal(p0('vctp.64 r0', 1), 0x00ff);
    assert.equal(p0('vctp.32 r0', 0), 0);
    assert.equal(p0('vctp.32 r0', 4), 0xffff);
    assert.equal(p0('vctp.8 r0', 0xffffffff), 0xffff, 'UInt: a negative-looking count is large');
    // VCTPT in a VPT block: the result keeps only lanes that the block's predicate has active
    const t = run('vpt.i32 eq, q0, q1\nvctpt.32 r0\nvmrs r1, p0', (c) => {
      c.r[0] = 3;
      setQ(c, 0, [1, 2, 3, 4]);
      setQ(c, 1, [1, 0, 3, 4]); // lanes 0, 2, 3 equal
    });
    assert.equal(t.r[1] >>> 0, 0x0f0f);
  },
);
