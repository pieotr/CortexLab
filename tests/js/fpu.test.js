'use strict';
// Floating-point and memory-ordering corner cases of the emulator. Expected values were checked against
// qemu-arm -cpu cortex-m55 and again (2026-12-12) by hand against the Arm pseudocode, with exact rational
// arithmetic where rounding matters.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, HAVE_LLVM_MC, assemble } = require('./helpers.js');

const skip = !HAVE_LLVM_MC && 'llvm-mc not available';

function run(asm, setup, triple = 'v81m') {
  const list = assemble(asm + '\nbkpt #0', triple);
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
const hex = (v) => '0x' + (v >>> 0).toString(16);
const d64 = (c, i) => [c.s[2 * i] >>> 0, c.s[2 * i + 1] >>> 0];

test('VFMA.F64 is fused (one rounding), VMLA.F64 is not', { skip }, () => {
  const set = (c) => {
    c.d[0] = 1 + 2 ** -27;
    c.d[1] = 1 - 2 ** -27;
    c.d[2] = -1;
  };
  assert.equal(run('vfma.f64 d2, d0, d1', set).d[2], -(2 ** -54));
  assert.equal(run('vmla.f64 d2, d0, d1', set).d[2], 0);
});

test('VFNMS.F32 rounds once (no double rounding through a double)', { skip }, () => {
  const c = run('vfnms.f32 s30, s26, s20', (c) => {
    c.s[30] = 0x20;
    c.s[26] = 0x3fc00000;
    c.s[20] = 0xdd944927;
  });
  // exact -s30 + s26 * s20 rounded once; rounding the product to a double first gives 0xddde6dba
  assert.equal(hex(c.s[30]), '0xddde6dbb');
});

test('VRINTN/VRINTX keep the sign of a negative value rounded to zero', { skip }, () => {
  assert.equal(hex(run('vrintn.f32 s1, s0', (c) => (c.f[0] = -0.3)).s[1]), '0x80000000');
  assert.equal(hex(run('vrintx.f32 s1, s0', (c) => (c.s[0] = 0x80003e00)).s[1]), '0x80000000');
});

// Scalar single precision NaN rules (inf - inf, signalling NaN first and quietened, VMLS negating a NaN product,
// VMAXNM with a signalling NaN) are in fpexc.test.js with the same inputs and the FPSCR flags; here only what that
// file does not run: half-precision arithmetic and MVE.
test('NaN payloads: half-precision VFMA and VCVTB keep them, MVE arithmetic returns the default NaN', { skip }, () => {
  // half precision (Armv8.1-M FPMulAdd with N = 16, FPSCR.DN = 0): the quiet NaN operand is the result
  const h = run('vfma.f16 s2, s0, s1', (c) => {
    c.s[0] = 0xffff;
    c.s[1] = 0x3c00;
    c.s[2] = 0x3c00;
  });
  assert.equal(hex(h.s[2]), '0xffff');
  // FPConvert half -> single: payload shifted left by 13, sign kept
  assert.equal(hex(run('vcvtb.f32.f16 s1, s0', (c) => (c.s[0] = 0xffff)).s[1]), '0xffffe000');
  // MVE floating point uses StandardFPSCRValue() (DN = 1): a quiet NaN operand gives 0x7fc00000
  const v = run('vfma.f32 q0, q1, q2', (c) => {
    c.f[4] = 1;
    c.s[8] = 0x7fffffff;
  });
  assert.equal(hex(v.s[0]), '0x7fc00000');
});

test('VCVT between f64 and fixed point', { skip }, () => {
  const a = run('vcvt.f64.s32 d0, d0, #16', (c) => {
    c.s[0] = 0xfffe0000; // -2.0 in Q16
    c.s[1] = 0;
  });
  assert.equal(a.d[0], -2);
  const b = run('vcvt.s32.f64 d0, d0, #8', (c) => (c.d[0] = -3));
  assert.deepEqual(d64(b, 0).map(hex), ['0xfffffd00', '0xffffffff']); // sign-extended to 64 bits
});

test('exclusive monitor: STREX fails without a matching LDREX', { skip }, () => {
  const c = run(
    'movs r2, #7\nldrex r0, [r1]\nstrex r3, r2, [r1]\nstrex r4, r2, [r1]\nldr r5, [r1]\nclrex\nstrex r6, r2, [r1]',
    (c) => (c.r[1] = 0x20000100),
  );
  assert.deepEqual([c.r[3], c.r[4], c.r[5], c.r[6]], [0, 1, 7, 1]);
});

test('load-acquire / store-release (Armv8-M)', { skip }, () => {
  const c = run('movs r2, #9\nstlh r2, [r1]\nldab r3, [r1]\nldaex r4, [r1]\nstlex r5, r2, [r1]', (c) => {
    c.r[1] = 0x20000100;
  });
  assert.equal(c.halted.kind, 'bkpt');
  assert.deepEqual([c.r[3], c.r[4], c.r[5]], [9, 9, 0]);
});

test('LDRD, LDM, LDREX and VLDR need aligned addresses on every core; LDR/LDRH/STR only on Armv6-M', { skip }, () => {
  // Armv7-M ARM (DDI0403E) A3.2.1: LDRD/STRD, LDM/STM, LDREX/STREX and VLDR/VSTR/VLDM/VSTM always fault (UsageFault,
  // UFSR.UNALIGNED); LDR/LDRH/STR(H) are unaligned-capable while CCR.UNALIGN_TRP = 0 (its reset value, B3.2.8).
  // Armv8-M (DDI0553B) B7.6 the same, MVE VLDRW needs word alignment. Armv6-M (DDI0419E) A3.2, B3.2.8: CCR.UNALIGN_TRP
  // reads as one, every unaligned access is a HardFault.
  const at = (core, asm) =>
    run(
      asm,
      (c) => {
        c.isa = CL.Thumb.isaOf(CL.Timing.CORES[core]);
        if (!CL.Timing.CORES[core].mve) c.noMve();
        c.resetCcr();
        c.r[1] = 0x20000102;
      },
      { m0: 'v6m', m3: 'v7m', m4: 'v7em', m7: 'v7em', m33: 'v8m', m55: 'v81m' }[core],
    );
  const always = ['ldrd r2, r3, [r1]', 'ldm r1, {r2, r3}', 'ldrex r2, [r1]'];
  for (const [core, extra] of [
    ['m3', []],
    ['m4', ['vldr s0, [r1]']],
    ['m7', ['vldr d0, [r1]']],
    ['m33', ['vldr s0, [r1]', 'lda r2, [r1]']],
    ['m55', ['vldr s0, [r1]', 'vldrw.u32 q0, [r1]']],
  ]) {
    for (const asm of [...always, ...extra]) {
      const c = at(core, asm);
      assert.equal(c.halted.kind, 'fault', `${core} ${asm}`);
      assert.match(c.halted.msg, /^UsageFault \(UNALIGNED\)/, `${core} ${asm}`);
    }
    for (const asm of ['ldr r2, [r1]', 'ldrh r2, [r1, #1]', 'str r2, [r1]'])
      assert.equal(at(core, asm).halted.kind, 'bkpt', `${core} ${asm}: unaligned access allowed`);
  }
  for (const asm of ['ldr r2, [r1]', 'str r2, [r1]', 'adds r1, #1\nldrh r2, [r1]']) {
    const c = at('m0', asm);
    assert.equal(c.halted.kind, 'fault', `m0 ${asm}`);
    assert.match(c.halted.msg, /^HardFault/, `m0 ${asm}`);
  }
});

// ---- regression tests; expected values checked in qemu-arm -cpu cortex-m55 / cortex-m4 (QEMU 10, linux-user)

test('VCVTB/VCVTT between half and single/double precision follow FPSCR.AHP', { skip }, () => {
  const ahp = 0x04000000;
  // single -> half with AHP (inf, NaN, overflow) is in fpexc.test.js with the same inputs and the flags
  const fromHalf = run('vmsr fpscr, r0\nvcvtb.f32.f16 s0, s4\nvcvtt.f32.f16 s1, s4\nvcvtb.f64.f16 d1, s5', (c) => {
    c.r[0] = ahp;
    c.s[4] = 0xffff7c00; // 0x7c00 = 65536, 0xffff = -131008
    c.s[5] = 0x7c00;
  });
  assert.deepEqual([hex(fromHalf.s[0]), hex(fromHalf.s[1])], ['0x47800000', '0xc7ffe000']);
  assert.deepEqual(d64(fromHalf, 1).map(hex), ['0x0', '0x40f00000']);
  const ieee = run('vcvtb.f32.f16 s0, s4\nvcvtt.f32.f16 s1, s4', (c) => (c.s[4] = 0xffff7c00));
  assert.deepEqual([hex(ieee.s[0]), hex(ieee.s[1])], ['0x7f800000', '0xffffe000']);
});

test('half-precision conversions: VCVT (toward zero) and 16-bit fixed point results are extended', { skip }, () => {
  const c = run('vcvt.u32.f16 s0, s1\nvcvt.s32.f16 s2, s3\nvcvtr.s32.f16 s4, s3', (c) => {
    c.s[1] = 0x3891; // 0.5708
    c.s[3] = 0xd46d; // -70.81
  });
  assert.deepEqual([c.s[0], c.s[2], c.s[4]].map(hex), ['0x0', '0xffffffba', '0xffffffb9']);
  // vcvt.s16.f16 s2, s2, #8 ; vcvt.u16.f16 s3, s3, #8 (GNU as does not accept the fixed-point half forms)
  const f = run('.inst.w 0xeebe1944\n.inst.w 0xeeff1944', (c) => {
    c.s[2] = 0xb8de; // -0.6084 * 256 -> -155
    c.s[3] = 0x3c00; // 1.0 * 256
  });
  assert.deepEqual([hex(f.s[2]), hex(f.s[3])], ['0xffffff65', '0x100']);
});

test('FPSCR writes keep only implemented bits (M55 with MVE, M4 without)', { skip }, () => {
  const m55 = run('vmsr fpscr, r0\nvmrs r1, fpscr', (c) => (c.r[0] = 0xffffffff));
  assert.equal(hex(m55.r[1]), '0xffcf009f');
  const m4 = run(
    'vmsr fpscr, r0\nvmrs r1, fpscr',
    (c) => {
      c.noMve();
      c.r[0] = 0xffffffff;
    },
    'v7em',
  );
  assert.equal(hex(m4.r[1]), '0xf7c0009f', 'no QC, FZ16 and LTPSIZE');
  assert.equal(hex(run('vmrs r1, fpscr').r[1]), '0x40000', 'LTPSIZE = 4 after reset');
});

test('FLDMX/FSTMX (odd imm8): address and writeback move by imm8 * 4, imm8 DIV 2 doublewords move', { skip }, () => {
  // fstmdbx r0!, {d0, d1} ; fldmiax r1!, {d2, d3} (encodings: GNU as rejects the X forms)
  const c = run('.inst.w 0xed200b05\n.inst.w 0xecb12b05', (c, mem) => {
    c.r[0] = 0x20000400;
    c.r[1] = 0x20000500;
    [1, 2, 3, 4].forEach((w, i) => (c.s[i] = w));
    [5, 6, 7, 8, 9].forEach((w, i) => mem.w32(0x20000500 + 4 * i, w));
  });
  assert.equal(hex(c.r[0]), '0x200003ec', 'DB: R[n] - 20');
  assert.deepEqual(
    [0, 4, 8, 12].map((o) => c.mem.r32(0x200003ec + o)),
    [1, 2, 3, 4],
    'stored from R[n] - 20',
  );
  assert.equal(hex(c.r[1]), '0x20000514', 'IA: R[n] + 20');
  assert.deepEqual([c.s[4], c.s[5], c.s[6], c.s[7]], [5, 6, 7, 8]);
});

test('VCVTA.S32/U32.F16 rounds to nearest with ties away from zero', { skip }, () => {
  const cvt = (asm, h) => run(asm, (c) => (c.s[0] = h)).s[1] | 0;
  // qemu-arm -cpu cortex-m55: -4.586 -> -5, 2.5 -> 3, -2.5 -> -3, 0.5 -> 1
  assert.equal(cvt('vcvta.s32.f16 s1, s0', 0xc496), -5);
  assert.equal(cvt('vcvta.s32.f16 s1, s0', 0x4100), 3);
  assert.equal(cvt('vcvta.s32.f16 s1, s0', 0xc100), -3);
  assert.equal(cvt('vcvta.u32.f16 s1, s0', 0x3800), 1);
  // the other modes were right and stay so: N ties to even, P up, M down
  assert.equal(cvt('vcvtn.s32.f16 s1, s0', 0x4100), 2);
  assert.equal(cvt('vcvtp.s32.f16 s1, s0', 0xc496), -4);
  assert.equal(cvt('vcvtm.s32.f16 s1, s0', 0x4100), 2);
});
