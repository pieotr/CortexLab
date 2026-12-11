'use strict';
// Timing model checks. Every expected value names its source; see docs/SOURCES.md.
//   TRM   = Arm Technical Reference Manual of the core (instruction timing tables)
//   GCC   = gcc/config/arm/cortex-m4.md, cortex-m4-fpu.md, cortex-m7.md
//   MEAS  = independent Cortex-M7 measurements on STM32H730 (quinapalus.com/cm7cycles.html)
//   SOG   = Arm Cortex-M55 Software Optimization Guide (instruction latency / issue tables)
//   G474  = NUCLEO-G474RE (STM32G474RE, Cortex-M4F r0p1), 16 MHz 0 WS, tests/calib/board/g474.c phases A/G,
//           2026-12-10 (tests/calib/measurements/nucleo_g474re_2026-12-10.md); cycles per copy of the case
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, HAVE_LLVM_MC, assemble, straight, steady, loop } = require('./helpers.js');

const skip = !HAVE_LLVM_MC && 'llvm-mc not available';

const TRIPLE = { m0: 'v6m', m0p: 'v6m', m3: 'v7m', m4: 'v7em', m33: 'v8m' };
/** Like straight(), with extra run-time context (effective address, multiply operands) and parameter overrides. */
function run(asm, coreId, ctx = {}, params = {}) {
  const t = new CL.Timing.Timer(Object.assign({}, CL.Timing.CORES[coreId], params));
  const c = Object.assign({ inIT: false, taken: false, ea: 0x20000000, divA: 100, divB: 7 }, ctx);
  for (const ins of assemble(asm, TRIPLE[coreId])) t.account(ins, true, c);
  return t.now();
}

test('Cortex-M4 integer pipeline (TRM, GCC)', { skip }, () => {
  assert.equal(straight('adds r0,r0,#1\nadds r1,r1,#1\nadds r2,r2,#1\nadds r3,r3,#1', 'm4'), 4, 'ALU: 1 cycle each');
  assert.equal(straight('adds r0,r0,#1\nadds r0,r0,r0\nadds r0,r0,#3\nadds r0,r0,r0', 'm4'), 4, 'ALU result forwarded');
  assert.equal(straight('ldr r0,[r4]\nldr r1,[r4,#4]\nldr r2,[r4,#8]\nldr r3,[r4,#12]', 'm4'), 5, 'TRM: N loads = N+1');
  assert.equal(straight('ldr r0,[r1,r5]\nldr r1,[r2]\nldr r2,[r3,#4]', 'm4'), 4, 'TRM example: 4 cycles');
  // TRM 3.3.3 rule "one cycle is removed from the cost of the next instruction" also for STR #imm (1 -> 0); the TRM
  // example "LDR R0,[R1,R2]; STR R0,[R3,#20] - normally three cycles total" does not follow it, G474: 2
  assert.equal(straight('ldr r0,[r1,r2]\nstr r0,[r3,#20]', 'm4'), 2, 'STR after LDR: 0 cycles (G474)');
  assert.equal(straight('ldr r0,[r4]\nldr r1,[r0]', 'm4'), 4, 'address from previous load: no pipelining');
  assert.equal(straight('adds r0,r4,#4\nldr r1,[r0]', 'm4'), 4, 'GCC: ALU -> load address +1');
  assert.equal(straight('mla r0,r1,r2,r0\nmla r0,r1,r2,r0', 'm4'), 2, 'TRM errata: MLA 1 cycle');
  assert.equal(straight('smlal r0,r1,r2,r3', 'm4'), 1, 'TRM: SMLAL 1 cycle');
});

test('Cortex-M4 branches (TRM: B 1+P, BL 1+P, POP{pc} 1+N+P; P = 1 forwarded, 2 ALU, 3 load)', { skip }, () => {
  assert.equal(straight('b 1f\n1:', 'm4', { taken: true }), 2, 'B: forwarded, P = 1');
  assert.equal(straight('bl 1f\n1:', 'm4', { taken: true }), 2, 'BL: forwarded, P = 1');
  assert.equal(straight('bx lr', 'm4', { taken: true }), 2, 'BX LR: forwarded, P = 1');
  assert.equal(straight('mov pc,lr', 'm4', { taken: true }), 3, 'MOV PC: ALU branch, P = 2');
  assert.equal(straight('pop {r4,pc}', 'm4', { taken: true }), 6, 'POP {PC}: reload like LDR PC, P = 3');
  assert.equal(loop('l: adds r0,r0,#1\nsubs r2,r2,#1\nbne l', 'm4'), 4);
});

test('Cortex-M4 FPU (GCC cortex-m4-fpu.md, TRM)', { skip }, () => {
  assert.equal(straight('vadd.f32 s0,s4,s5\nvadd.f32 s1,s4,s5\nvadd.f32 s2,s4,s5\nvadd.f32 s3,s4,s5', 'm4'), 4);
  assert.equal(
    straight('vadd.f32 s0,s0,s1\nvadd.f32 s0,s0,s1\nvadd.f32 s0,s0,s1\nvadd.f32 s0,s0,s1', 'm4'),
    7,
    '+1 when used at once',
  );
  assert.equal(steady('vfma.f32 s0,s4,s5', 'm4'), 3, 'VFMA chain: 3 cycles per element');
  assert.equal(steady('vfma.f32 s0,s4,s5\nvfma.f32 s1,s6,s7', 'm4'), 6, 'VFMA occupies the FPU for 3 cycles');
  assert.equal(
    straight('vdiv.f32 s0,s1,s2\nadds r0,#1\nadds r1,#1\nadds r2,#1', 'm4'),
    4,
    'integer work in the shadow of VDIV',
  );
  assert.equal(straight('vdiv.f32 s0,s1,s2\nvadd.f32 s3,s0,s0', 'm4'), 16, 'VDIV latency 15');
});

test('Cortex-M4/M33 FPU transfers (TRM M4 tab. 7-1, GCC f_mrc/f_mcr, G474)', { skip }, () => {
  for (const id of ['m4', 'm33']) {
    // TRM tab. 7-1: "VMOV one float to/from one core register: 2", G474: 1 (vmov_rs_x2 2 for two, vmov_rs_use and
    // vmov_sr_use 2 with the use); "two floats / one double to/from two core registers: 2" (vmov_rrd 3 with the use)
    assert.equal(straight('vmov r0,s0', id), 1, `${id}: VMOV Rt,Sn 1`);
    assert.equal(straight('vmov s0,r0', id), 1, `${id}: VMOV Sn,Rt 1`);
    assert.equal(straight('vmov r0,r1,d0', id), 2, `${id}: VMOV Rt,Rt2,Dm 2`);
    // FP result used by the next instruction: +1 (TRM M4 7.2.3); G474 vcvt_use 3
    assert.equal(straight('vcvt.s32.f32 s0,s0\nvmov r0,s0', id), 3, `${id}: VCVT -> VMOV`);
    assert.equal(straight('vmrs r0,fpscr', id), 1, `${id}: VMRS 1`);
    assert.equal(straight('vldr s0,[r0]', id), 2, `${id}: VLDR.32 2`);
    assert.equal(straight('vpush {s16-s19}', id), 5, `${id}: VPUSH 1+N`);
    assert.equal(straight('vpop {d8-d9}', id), 5, `${id}: VPOP.64 1+2N`);
  }
  // "VMOV top/bottom half of double to/from core register: 1"
  assert.equal(straight('vmov.32 r0,d0[1]', 'm4'), 1, 'm4: VMOV.32 Rt,Dn[x] 1');
});

test('Cortex-M3 multiplier (TRM)', { skip }, () => {
  assert.equal(straight('mla r0,r1,r2,r0', 'm3'), 2, 'MLA 2 cycles');
  assert.equal(straight('mul r0,r1,r2', 'm3'), 1, 'MUL 1 cycle');
  // TRM M3 tab. 3-1: UMULL/SMULL 3-5, UMLAL/SMLAL 4-7, early termination on the size of the source values;
  // r2p0 (DDI0337G) tab. 18-1 note c: "ABS(inputs) < 64K terminates early", "For MLAL, the signed version is one
  // cycle longer than the unsigned" (model: minimum when both operands are small). The operands are those of the
  // multiply itself.
  const small = { mulA: 100, mulB: 7 },
    big = { mulA: 1 << 20, mulB: 1 << 20 };
  assert.equal(run('umull r0,r1,r2,r3', 'm3', small), 3, 'UMULL small operands: 3');
  assert.equal(run('umull r0,r1,r2,r3', 'm3', big), 5, 'UMULL large operands: 5');
  assert.equal(run('smull r0,r1,r2,r3', 'm3', { mulA: -5, mulB: 7 }), 3, 'SMULL small negative operand: 3');
  assert.equal(run('smull r0,r1,r2,r3', 'm3', { mulA: -65535, mulB: 7 }), 3, 'SMULL |a| < 64K: 3');
  assert.equal(run('smull r0,r1,r2,r3', 'm3', { mulA: -65536, mulB: 7 }), 5, 'SMULL |a| = 64K: 5');
  assert.equal(run('umlal r0,r1,r2,r3', 'm3', small), 4, 'UMLAL small operands: 4');
  assert.equal(run('umlal r0,r1,r2,r3', 'm3', big), 6, 'UMLAL large operands: 6');
  assert.equal(run('smlal r0,r1,r2,r3', 'm3', small), 5, 'SMLAL small operands: 5 (signed +1)');
  assert.equal(run('smlal r0,r1,r2,r3', 'm3', { mulA: -(1 << 20), mulB: 7 }), 7, 'SMLAL large operands: 7');
  assert.equal(run('umull r0,r1,r2,r3', 'm4', big), 1, 'M4: UMULL always 1');
  assert.equal(run('smlal r0,r1,r2,r3', 'm4', big), 1, 'M4: SMLAL always 1');
  assert.equal(run('umlal r0,r1,r2,r3', 'm4', small), 1, 'M4: UMLAL always 1');
});

test('M3/M4 divide: 2 to 12 cycles, minimum for a divisor of zero or larger than the dividend (TRM)', { skip }, () => {
  // TRM M3 r2p0 (DDI0337G) tab. 18-1 note e: "Minimum time is for cases of divisor larger than dividend and divisor of
  // zero"; between the extremes the M3 model takes 2 + ceil(b/4), b = difference of the operand lengths in bits
  assert.equal(run('udiv r0,r1,r2', 'm3', { divA: 0xffffffff, divB: 0 }), 2, 'm3: UDIV by zero');
  assert.equal(run('sdiv r0,r1,r2', 'm3', { divA: -(2 ** 31), divB: 0 }), 2, 'm3: SDIV by zero');
  assert.equal(run('udiv r0,r1,r2', 'm3', { divA: 7, divB: 1000 }), 2, 'm3: divisor larger');
  assert.equal(run('udiv r0,r1,r2', 'm3', { divA: 0xffffffff, divB: 1 }), 10, 'm3: 2 + ceil(31/4)');
  assert.equal(run('udiv r0,r1,r2', 'm3', { divA: 1000, divB: 7 }), 4, 'm3: calib udiv_small');
  // M4 (G474): 4 + ceil(q/4), q = length of the quotient in bits; 3 when the quotient is 0, 2 for a zero divisor.
  // [dividend, divisor, cycles] of the board cases udiv_eq, udiv_b4, udiv_b8, udiv_b16, udiv_small, udiv_big, udiv_lt,
  // udiv_zero; SDIV takes the magnitudes (sdiv_pos, sdiv_neg 6)
  for (const id of ['m4', 'm33']) {
    for (const [a, b, n] of [
      [1000, 999, 5],
      [0x100, 0x10, 6],
      [0xffff, 0xff, 7],
      [0xffffff, 0xff, 9],
      [1000, 7, 6],
      [0xffffffff, 3, 12],
      [7, 1000, 3],
      [1000, 0, 2],
    ])
      assert.equal(run('udiv r0,r1,r2', id, { divA: a, divB: b }), n, `${id}: UDIV ${a} / ${b}`);
    assert.equal(run('sdiv r0,r1,r2', id, { divA: -1000, divB: 7 }), 6, `${id}: SDIV -1000 / 7`);
    assert.equal(run('sdiv r0,r1,r2', id, { divA: 1000, divB: -7 }), 6, `${id}: SDIV 1000 / -7`);
    assert.equal(run('udiv r0,r1,r2', id, { divA: 0xffffffff, divB: 1 }), 12, `${id}: at most 12 (TRM: 2 to 12)`);
  }
  assert.equal(CL.Timing.provenance('m4', 'divQ').key, 'meas');
  assert.equal(CL.Timing.provenance('m3', 'divQ').key, 'model');
});

test('Cortex-M3 long multiply ignores the operands of the last division (regression)', { skip }, () => {
  // the early-termination decision used to read the operands of the most recent SDIV/UDIV
  assert.equal(run('umull r0,r1,r2,r3', 'm3', { divA: 1 << 20, divB: 1 << 20, mulA: 100, mulB: 7 }), 3);
  assert.equal(run('umull r0,r1,r2,r3', 'm3', { divA: 100, divB: 7, mulA: 1 << 20, mulB: 1 << 20 }), 5);
  const cpu = new CL.Thumb.CPU(new CL.Thumb.Memory());
  assert.ok('mulA' in cpu && 'mulB' in cpu, 'CPU records the operands of long multiplies');
});

test('Cortex-M3/M4 load/store timings (TRM M3 3.3.2, M4 3.3.3)', { skip }, () => {
  for (const id of ['m3', 'm4']) {
    // "LDR PC: at least 5 cycles" (2 for the load, 3 for the pipeline reload); never pipelined
    assert.equal(straight('ldr pc,[r0]', id, { taken: true }), 5, `${id}: LDR PC 5`);
    assert.equal(straight('ldr r1,[r2]\nldr pc,[r0]', id, { taken: true }), 7, `${id}: LDR PC after LDR`);
    // "TBB and TBH: at least 6 cycles" (2 for the load, 1 for the add, 3 for the pipeline reload)
    assert.equal(straight('tbb [pc,r0]', id, { taken: true }), 6, `${id}: TBB 6`);
    assert.equal(straight('tbh [pc,r0,lsl #1]', id, { taken: true }), 6, `${id}: TBH 6`);
    // "LDR R0,[R1,R2]; STR R1,[R3,R2]: 3 cycles"; nothing pipelines after a register-offset STR
    assert.equal(straight('ldr r0,[r1,r2]\nstr r1,[r3,r2]', id), 3, `${id}: TRM example: 3 cycles`);
    assert.equal(
      straight('ldr r0,[r1,r2]\nstr r1,[r3,r2]\nldr r4,[r5]', id),
      5,
      `${id}: no pipelining after STR [Rn,Rm]`,
    );
    // "LDREX and STREX can be pipelined exactly as LDR"
    assert.equal(straight('strex r0,r2,[r1]', id), 2, `${id}: STREX 2`);
    assert.equal(straight('ldrex r0,[r1]\nstrex r2,r3,[r1]', id), 3, `${id}: STREX pipelined after LDREX`);
    assert.equal(straight('ldr r0,[r1]\nstrex r2,r3,[r4]\nldr r5,[r6]', id), 4, `${id}: LDR after STREX pipelined`);
    // "Unaligned word or halfword loads or stores add penalty cycles": +1 (halfword-aligned word,
    // byte-aligned halfword), +2 (byte-aligned word); G474 (phase X16): an unaligned store costs 2 like a load
    const st = id === 'm4' ? 1 : 0;
    assert.equal(run('str r0,[r1]', id, { ea: 0x20000002 }), 2 + st, `${id}: STR halfword-aligned +1`);
    assert.equal(run('str r0,[r1]', id, { ea: 0x20000001 }), 3 + st, `${id}: STR byte-aligned +2`);
    assert.equal(run('strh r0,[r1]', id, { ea: 0x20000001 }), 2 + st, `${id}: STRH byte-aligned +1`);
    assert.equal(run('ldr r0,[r1]', id, { ea: 0x20000001 }), 4, `${id}: LDR byte-aligned +2`);
    // TRM tab. 3-1: DMB/DSB 1+B, ISB 1+B with B = P (pipeline flush); MRS/MSR 1 or 2 (model: 1)
    assert.equal(straight('isb sy', id), 3, `${id}: ISB 1+P`);
    assert.equal(straight('dmb sy', id), 1, `${id}: DMB 1`);
    assert.equal(straight('mrs r0,primask', id), 1, `${id}: MRS 1`);
  }
});

test(
  'M3/M4/M33 STR and VSTR after a load, loads with writeback, PPB loads (TRM M3 3.3.2, M4 3.3.3, G474)',
  { skip },
  () => {
    for (const id of ['m3', 'm4', 'm33']) {
      // "one cycle is removed from the cost of the next instruction" (an LDR or STR): STR #imm 1 -> 0; nothing is
      // pipelined after a store. G474: ldr_str 2, ldr_str_alu 3, str_ldr 2, 32-bit LDR.W + STR.W at 4n+2 with ADDS 4
      assert.equal(steady('ldr r0,[r2]\nstr r0,[r2,#24]', id), 2, `${id}: LDR + STR`);
      assert.equal(steady('ldr r0,[r2]\nstr r0,[r2,#24]\nadds r1,#1', id), 3, `${id}: LDR + STR + ADDS`);
      assert.equal(steady('str r1,[r2,#24]\nldr r0,[r2]', id), 2, `${id}: STR + LDR`);
      assert.equal(
        steady('adds r1,#1\nldr.w r3,[r2,#4]\nstr.w r3,[r2,#24]\nadds r1,#1', id),
        4,
        `${id}: LDR.W + STR.W at 4n+2`,
      );
      assert.equal(steady('str r1,[r2,#24]\nstr r0,[r2,#28]', id), 2, `${id}: STR after STR stays 1`);
    }
    // loads with writeback pipeline like other loads on M4 (TRM M4 100166 3.3.3 has no exception; G474 ldrh_wb2 2,
    // ldr_wb_ldr 2: the loop of dot_q15_c), not on M3 (TRM M3 DDI0337I 3.3.2: "not normally pipelined")
    for (const id of ['m4', 'm33']) {
      assert.equal(steady('ldrh r0,[r3,#2]!\nldrh r1,[r12,#2]!', id), 2, `${id}: two LDRH with writeback`);
      assert.equal(steady('ldr r0,[r3,#4]!\nldr r1,[r2]', id), 2, `${id}: LDR with writeback + LDR`);
      // VSTR after VLDR 0 cycles (G474 vstr_vldr 2, vldr_vstr 2); VSTR after VSTR 1 (vstr_x4 4)
      assert.equal(steady('vstr s0,[r2,#32]\nvldr s1,[r2]', id), 2, `${id}: VSTR + VLDR`);
      assert.equal(steady('vldr s1,[r2]\nvstr s0,[r2,#32]', id), 2, `${id}: VLDR + VSTR`);
    }
    assert.equal(steady('ldrh r0,[r3,#2]!\nldrh r1,[r12,#2]!', 'm3'), 4, 'm3: writeback loads are not pipelined');
    assert.equal(CL.Timing.provenance('m4', 'stPipe').key, 'meas');
    assert.equal(CL.Timing.provenance('m3', 'stPipe').key, 'trm');
    assert.equal(CL.Timing.provenance('m4', 'ldWbPipe').key, 'meas');
    // PPB (DWT_CYCCNT): the load keeps the load/store unit one cycle longer and waits for the store before it.
    // G474: LDR + STR 4 per copy (ldr_dwt_str), LDR + VADD 3 (fp_use_nolazy), LDR + STR + BX LR 5 (ret_base)
    const ppb = (asm, n) => {
      const t = new CL.Timing.Timer(CL.Timing.CORES.m4);
      const c = { inIT: false, taken: true, ea: 0, divA: 1, divB: 1 };
      for (const ins of assemble(Array(n).fill(asm).join('\n'), 'v7em')) {
        c.ea = / \[r3\]/.test(' ' + ins.ops) ? 0xe0001004 : 0x20000000;
        t.account(ins, true, c);
      }
      return t.now();
    };
    assert.equal(ppb('ldr r0,[r3]\nstr r0,[r2,#24]', 8) - ppb('ldr r0,[r3]\nstr r0,[r2,#24]', 7), 4, 'LDR(PPB) + STR');
    assert.equal(
      ppb('ldr r0,[r3]\nvadd.f32 s0,s0,s0', 8) - ppb('ldr r0,[r3]\nvadd.f32 s0,s0,s0', 7),
      3,
      'LDR(PPB) + VADD',
    );
    assert.equal(ppb('ldr r0,[r3]\nstr r0,[r2,#8]\nbx lr', 1), 5, 'LDR(PPB) + STR + BX LR');
    assert.equal(CL.Timing.provenance('m4', 'ppbLd').key, 'meas');
    assert.equal(CL.Timing.CORES.m3.ppbLd, 0, 'M3: not measured');
  },
);

test('M4 alignment penalty after POP {pc} and ISB, P up to 4 (G474; TRM M3: P = 1 to 3)', { skip }, () => {
  // G474: g4_pop_base 10 cycles with the return to LDR.W at 4n+2, 9 at 4n (pop_base, pop_base_al)
  assert.equal(straight('pop {r4,pc}\nldr.w r0,[r1]', 'm4', { taken: true }), 9, 'm4: POP 6 + 1 + LDR 2');
  assert.equal(straight('pop {r4,pc}\nldr.w r0,[r1]', 'm3', { taken: true }), 8, 'm3: P stays at most 3');
  assert.equal(straight('nop\nisb sy\nadd.w r0,r0,#1', 'm4'), 6, 'ISB refetch: 32-bit at 4n+2 +1');
  assert.equal(CL.Timing.provenance('m4', 'brPMax').key, 'meas');
});

test(
  'M4 branch to a load at 4n+2; the penalty hidden after VSTMIA (G474 rounds 4-5: b42_*, vstm_b42_*)',
  { skip },
  () => {
    const T = { taken: true };
    // G474 b42_ldrw_r 1 more than b40_ldrw_r, b42_vldr_r than b40_vldr_r: LDR.W and VLDR targets at 4n+2 pay it too
    // (one ADDS more before the branch puts the target at 4n+2: +1 ADDS, +1 alignment)
    for (const ld of ['ldr.w r1,[r2]', 'vldr s0,[r2]']) {
      const at = (pre) => straight(`${pre}bne 1f\n1: ${ld}`, 'm4', T);
      assert.equal(at('adds r0,#1\nadds r1,#1\n') - at('adds r0,#1\n'), 2, `${ld}: ADDS + 1 at 4n+2`);
    }
    // vstm_b42_ldrw, vstm_b42_vldr_*: no penalty when the branch waited in decode behind VSTMIA (brSpec)
    const vstm = 'vstmia r3!, {s15}\nbne 1f\n1: ldr.w r1,[r2]';
    assert.equal(straight(vstm, 'm4', T), 6, 'VSTMIA + BNE + LDR.W at 4n+2');
    assert.equal(run(vstm, 'm4', T, { brSpec: 0 }), 7, 'the same without brSpec');
    assert.equal(straight('vstmia r3!, {s15}\nnop\nbne 1f\n1: ldr.w r1,[r2]', 'm4', T), 7, 'a NOP between: paid');
    assert.equal(CL.Timing.provenance('m4', 'brSpec').key, 'meas');
  },
);

test(
  'M4: an instruction writing a core register right after a store to the PPB waits 1 cycle (G474: pst_*)',
  { skip },
  () => {
    const ppb = { ea: 0xe000e460 }; // NVIC_IPR24, the address the board cases write
    assert.equal(run('str r0,[r1]\nadds r2,#1', 'm4', ppb), 3, 'pst_alu: STR(PPB) + ADDS');
    assert.equal(run('str r0,[r1]\nmov r2,r3', 'm4', ppb), 3, 'pst_mov: STR(PPB) + MOV');
    assert.equal(run('str r0,[r1]\nnop', 'm4', ppb), 2, 'pst_nop: NOP writes no register');
    assert.equal(run('str r0,[r1]\nadds r2,#1', 'm4'), 2, 'STR to SRAM + ADDS');
    assert.equal(run('str r0,[r1]\nadds r2,#1', 'm3', ppb), 2, 'M3: not measured');
    assert.equal(CL.Timing.provenance('m4', 'ppbSt').key, 'meas');
  },
);

test('Cortex-M0 and M0+ system instructions (TRM DDI0432C, DDI0484C tab. 3-1)', { skip }, () => {
  for (const ins of ['mrs r0,primask', 'msr primask,r0', 'dmb sy', 'dsb sy', 'isb sy']) {
    assert.equal(straight(ins, 'm0'), 4, `M0: ${ins} 4`);
    assert.equal(straight(ins, 'm0p'), 3, `M0+: ${ins} 3`);
  }
  for (const id of ['m0', 'm0p']) {
    assert.equal(straight('wfi', id), 2, `${id}: WFI 2`);
    assert.equal(straight('wfe', id), 2, `${id}: WFE 2`);
    assert.equal(straight('cpsid i', id), 1, `${id}: CPSID 1`);
    assert.equal(straight('muls r0,r1,r0', id), 1, `${id}: MULS 1 (fast multiplier)`);
    assert.equal(run('muls r0,r1,r0', id, {}, { mul32: true }), 32, `${id}: MULS 32 (small multiplier)`);
  }
});

test('Cortex-M0+ single-cycle I/O port (TRM DDI0484C tab. 3-1 note b)', { skip }, () => {
  const io = { ea: 0x50000014 }; // GPIO of STM32G0/L0/C0/U0
  assert.equal(run('ldr r0,[r1]\nstr r0,[r1]', 'm0p', io), 2, 'M0+: LDR/STR to IOPORT 1 cycle');
  assert.equal(run('ldr r0,[r1]\nstr r0,[r1]', 'm0p'), 4, 'M0+: LDR/STR to SRAM 2 cycles');
  assert.equal(run('ldr r0,[r1]\nstr r0,[r1]', 'm0', io), 4, 'M0 has no I/O port');
});

test('Cortex-M0 and M0+ (TRM)', { skip }, () => {
  assert.equal(straight('b 1f\n1:', 'm0', { taken: true }), 3, 'M0: B 3');
  assert.equal(straight('bl 1f\n1:', 'm0', { taken: true }), 4, 'M0: BL 4');
  assert.equal(straight('bx lr', 'm0', { taken: true }), 3, 'M0: BX 3');
  assert.equal(straight('pop {r4,pc}', 'm0', { taken: true }), 6, 'M0: POP{pc} 4+N');
  assert.equal(straight('b 1f\n1:', 'm0p', { taken: true }), 2, 'M0+: B 2');
  assert.equal(straight('bl 1f\n1:', 'm0p', { taken: true }), 3, 'M0+: BL 3');
  assert.equal(straight('pop {r4,pc}', 'm0p', { taken: true }), 5, 'M0+: POP{pc} 3+N');
  assert.equal(straight('ldr r0,[r4]\nldr r1,[r4,#4]', 'm0'), 4, 'M0: LDR 2, no pipelining');
});

test('Cortex-M7 dual issue (MEAS)', { skip }, () => {
  assert.equal(steady('eor r0,r1,r2\neor r1,r2,r0', 'm7'), 2, 'dependent ALU: 1 cycle each');
  assert.equal(steady('eor r0,r1,r2\neor r3,r4,r5', 'm7'), 1, 'independent ALU pair');
  assert.equal(steady('ldr r2,[r0]\nldr r3,[r1]', 'm7'), 2, 'load + load: no dual issue');
  assert.equal(steady('mul r0,r1,r2\nmul r3,r4,r5', 'm7'), 2, 'MUL + MUL: no dual issue');
  assert.equal(steady('mul r0,r1,r2\neor r3,r4,r5', 'm7'), 1, 'MUL + ALU pair');
  assert.equal(steady('eor r0,r1,r2,ror #3\neor r3,r4,r5,ror #7', 'm7'), 2, 'two shifted operands: no pair');
  assert.equal(steady('eor r0,r1,r2,ror #3\neor r1,r2,r0,ror #7', 'm7'), 3, 'shifting previous result: +1');
  assert.equal(steady('ldr r1,[r0]\nadd r0,r1', 'm7'), 3, 'data-to-address dependency: 3');
  assert.equal(steady('umull r0,r1,r0,r2', 'm7'), 2, 'UMULL latency 2');
  assert.equal(steady('umlal r0,r1,r2,r3', 'm7'), 1, 'UMLAL accumulate chain: 1/cycle');
  assert.equal(steady('ldm r0,{r1-r2}', 'm7'), 1, 'LDM: two words per cycle');
  assert.equal(steady('ldm r0,{r1-r8}', 'm7'), 4, 'LDM 8 registers: 4 cycles');
});

test('Cortex-M7 FPU latencies (MEAS)', { skip }, () => {
  assert.equal(steady('vadd.f32 s0,s1,s0', 'm7'), 3, 'VADD latency 3');
  assert.equal(steady('vmul.f32 s0,s1,s0', 'm7'), 3, 'VMUL latency 3');
  assert.equal(steady('vadd.f32 s0,s1,s2\nvadd.f32 s3,s4,s5', 'm7'), 2, 'FP + FP: no dual issue');
  assert.equal(steady('vfma.f32 s0,s1,s2', 'm7'), 3, 'VFMA accumulate chain: 3');
  assert.equal(steady('vfma.f32 s0,s1,s0', 'm7'), 5, 'VFMA multiplicand dependency: 5');
  assert.equal(steady('vmla.f32 s0,s1,s0', 'm7'), 6, 'VMLA multiplicand dependency: 6');
  assert.equal(steady('vadd.f64 d0,d1,d0', 'm7'), 4, 'VADD.F64 latency 4');
  assert.equal(steady('vmul.f64 d0,d1,d0', 'm7'), 7, 'VMUL.F64 latency 7');
  assert.equal(steady('vdiv.f32 s0,s1,s0', 'm7'), 18, 'VDIV latency 18');
});

test('Cortex-M7 integer divide: 3 + ceil(s/2) (MEAS)', { skip }, () => {
  assert.equal(straight('udiv r0,r1,r2', 'm7', { divA: 1000, divB: 10 }), 3 + Math.ceil(7 / 2));
  assert.equal(straight('udiv r0,r1,r2', 'm7', { divA: 5, divB: 0 }), 3, 'divide by zero');
});

test('Cortex-M55 scalar pipeline (SOG)', { skip }, () => {
  assert.equal(steady('adds r0, #1\nadds r1, #1', 'm55'), 1, 'two independent 16-bit ALU ops dual issue');
  assert.equal(steady('add r0, r1\nadds r2, #1', 'm55'), 1, 'slot classes 01 + 11 pair');
  assert.equal(steady('adds r0, #1\nadds r0, #1', 'm55'), 2, 'dependent pair does not dual issue');
  assert.equal(steady('add.w r0, r1, r2\nadd.w r3, r4, r5', 'm55'), 2, '32-bit instructions single issue');
  assert.equal(steady('ldr r0, [r1]\nadds r0, #1', 'm55'), 3, 'LDR latency 2');
  assert.equal(steady('muls r0, r1, r0', 'm55'), 2, 'MUL latency 2');
  assert.equal(steady('sdiv r0, r1, r2', 'm55', { divA: 100, divB: 7 }), 4, 'DIV: SOG formula');
  assert.equal(steady('ldm r0, {r1,r2,r3,r4}', 'm55'), 2, 'LDM: floor((regs + 1) / 2)');
  assert.equal(steady('push {r4,r5,r6,r7,lr}', 'm55'), 3, 'PUSH 5 registers');
  assert.equal(steady('asrl r0, r1, #3', 'm55'), 2, 'long shift latency 2');
});

test('Cortex-M55 scalar FPU (SOG)', { skip }, () => {
  assert.equal(steady('vadd.f32 s0, s0, s1', 'm55'), 2, 'VADD.F32 latency 2');
  assert.equal(steady('vfma.f32 s0, s1, s2', 'm55'), 2, 'VFMA.F32 accumulator chain 2');
  assert.equal(steady('vmla.f32 s0, s1, s2\nvmla.f32 s3, s4, s5', 'm55'), 6, 'chained VMLA occupies 3 cycles');
  assert.equal(steady('vdiv.f32 s0, s1, s2', 'm55'), 15, 'VDIV.F32 iterative');
  assert.equal(steady('vadd.f64 d0, d1, d2', 'm55'), 14, 'double precision is iterative');
});

test('Cortex-M55 Helium (SOG)', { skip }, () => {
  assert.equal(steady('vldrw.u32 q0, [r0]', 'm55'), 2, '128-bit load: two beats of 64 bits');
  assert.equal(steady('vldrw.u32 q0, [r0]\nvadd.i32 q1, q1, q2', 'm55'), 2, 'load and integer op overlap');
  assert.equal(steady('vldrw.u32 q0, [r0]\nvmla.u32 q1, q2, r1', 'm55'), 2, 'load and multiply overlap');
  assert.equal(steady('vadd.i32 q0, q0, q1', 'm55'), 2, 'vector op: 2 ticks');
  assert.equal(steady('vmul.i32 q0, q1, q2\nvadd.i32 q3, q0, q0', 'm55'), 3, 'dependent vector ops overlap one tick');
  assert.equal(steady('vmladava.s32 r0, q0, q1', 'm55'), 2, 'accumulator chain');
  assert.equal(steady('vmaxv.s8 r0, q0', 'm55'), 9, 'byte reductions across lanes');
  assert.equal(steady('vldrw.u32 q0, [r0, q1]', 'm55'), 2, 'word gather');
  assert.equal(steady('vldrb.u8 q0, [r0, q1]', 'm55'), 8, 'byte gather: 64 / 8 ticks');
  assert.equal(steady('vldrw.u32 q0, [r0]\nadds r1, #1', 'm55'), 2, 'scalar op overlaps the vector load');
});

test('Cortex-M55 low-overhead loops (SOG)', { skip }, () => {
  assert.equal(loop('1:\nadds r0, r0, r1\nsubs r2, #1\nbne 1b', 'm55'), 2, 'predicted backward branch');
  assert.equal(loop('1:\nadds r0, r0, r1\nle lr, 1b', 'm55'), 1, 'LE after the first iteration: no penalty');
  assert.equal(
    loop('1:\nvldrw.u32 q0, [r0], #16\nvldrw.u32 q1, [r1], #16\nvmladava.s32 r2, q0, q1\nletp lr, 1b', 'm55'),
    4,
    'dot product: two loads + MAC',
  );
  assert.equal(
    loop(
      '1:\nvldrw.u32 q0, [r0], #16\nvldrw.u32 q1, [r1]\nvfma.f32 q1, q0, q2\nvstrw.32 q1, [r1], #16\nletp lr, 1b',
      'm55',
    ),
    6,
    'axpy: load, load, FMA, store',
  );
});

test('interrupt entry latency (ARM)', () => {
  const C = CL.Timing.CORES;
  assert.deepEqual(
    [C.m0.irqEntry, C.m0p.irqEntry, C.m3.irqEntry, C.m4.irqEntry, C.m33.irqEntry, C.m7.irqEntry, C.m55.irqEntry],
    [16, 15, 12, 12, 12, 12, 12],
  );
  assert.equal(C.m3.irqTail, 6, 'TRM: tail-chaining 6');
  assert.equal(C.m4.irqTail, 6, 'TRM: tail-chaining 6');
  // TRM M3 (100165) 3.9.2: "Returns from interrupts similarly take twelve cycles"; TRM M4 (100166) 3.9.2: "ten
  // cycles", 27 with an FP context in the frame; entry 29 with an FP context and lazy stacking disabled
  assert.equal(C.m3.irqExit, 12);
  assert.equal(C.m4.irqExit, 10);
  assert.equal(C.m4.irqEntry + C.m4.irqLazyFp, 29);
  assert.equal(C.m4.irqExit + C.m4.irqLazyFp, 27);
  // TRM M0+ (DDI0484C) 3.6.1: worst case latency 15 cycles
  assert.equal(CL.Timing.provenance('m0p', 'irqEntry').key, 'trm');
  assert.equal(CL.Timing.provenance('m4', 'irqLazyFp').key, 'trm');
  assert.equal(CL.Timing.provenance('m0p', 'irqExit').key, 'model', 'no Arm figure for the M0/M0+ return');
});

test('every editable parameter has a provenance label', () => {
  for (const id of CL.Timing.CORE_ORDER) {
    for (const key of ['clockMHz', 'irqEntry', 'irqExit', 'bpMispredict']) {
      const p = CL.Timing.provenance(id, key);
      assert.ok(CL.Timing.SRC_LABEL[p.key], `${id}.${key}`);
    }
  }
  assert.equal(CL.Timing.provenance('m33', 'fpAddLat').key, 'model', 'M33 timings are not published');
  assert.equal(CL.Timing.provenance('m7', 'bpMispredict').key, 'model');
  assert.equal(CL.Timing.provenance('m4', 'ldPipelined').key, 'trm');
  assert.equal(CL.Timing.provenance('m55', 'mveLdLat').key, 'arm', 'M55 timings come from the SOG');
});

// ---- Cortex-M7 / Cortex-M55: regressions found while checking the model against MEAS and SOG ------------------

/** Cycles after accounting the instructions of `asm` in the given order (indices), every branch taken. */
function inOrder(asm, coreId, order) {
  const list = assemble(asm, coreId === 'm55' ? 'v81m' : 'v7em');
  const t = new CL.Timing.Timer(CL.Timing.CORES[coreId]);
  const ctx = { inIT: false, taken: true, ea: 0x20000000, divA: 100, divB: 7 };
  for (const i of order) t.account(list[i], true, ctx);
  return t.now();
}

test('Cortex-M7 shifter pairing and multiply-accumulate chains (MEAS)', { skip }, () => {
  // MEAS: an immediate that needs a rotation (#0x124) uses the shifter like a shifted operand
  assert.equal(straight('adc r0,r1,#0x124\nadc r3,r4,r5,ror #7', 'm7'), 2, 'rotated immediate + shifted operand');
  assert.equal(straight('adc r0,r1,#0x124\nadc r3,r4,#0x238', 'm7'), 2, 'two rotated immediates');
  assert.equal(straight('adc r0,r1,#0x124\nadc r3,r4,#2', 'm7'), 1, 'rotated + plain immediate pair');
  assert.equal(straight('adc r0,r1,#0x124\nadc r3,r4,#0x00ab00ab', 'm7'), 1, 'replicated immediate: no rotation');
  // MEAS: "mla r0,r1,r2,r0" 1 cycle, "ldr r1,[r0] ; mla r2,r3,r4,r2" 1 cycle (accumulator bypass)
  assert.equal(steady('mla r0,r1,r2,r0', 'm7'), 1, 'MLA through the accumulator');
  assert.equal(steady('ldr r1,[r0]\nmla r2,r3,r4,r2', 'm7'), 1, 'load + MLA accumulator chain, dual issued');
});

test('Cortex-M7 double precision (MEAS)', { skip }, () => {
  // MEAS: "vmla.d d0,d1,d2" 11, "vfma.d d0,d1,d2" 10: no accumulator shortcut in double precision
  assert.equal(steady('vmla.f64 d0,d1,d2', 'm7'), 11);
  assert.equal(steady('vfma.f64 d0,d1,d2', 'm7'), 10);
  // MEAS: "vadd.d d0,d1,d2 ; ldm r0,{r1-r2}" 3 cycles (LDM waits for the FPU, GCC: loadm uses all units)
  assert.equal(steady('vadd.f64 d0,d1,d2\nldm r0,{r1-r2}', 'm7'), 3);
});

test('Cortex-M55 scalar latencies, review fixes (SOG)', { skip }, () => {
  // SOG tab. 3-3, notes 1-2: a non-zero shift costs latency 2 only in data-processing (register) instructions
  assert.equal(straight('add.w r0,r1,r2,lsl #2\nadds.w r3,r0,#1', 'm55'), 3, 'ADD (register) with shift: 2');
  assert.equal(straight('uxtb.w r0,r1,ror #8\nadds.w r3,r0,#1', 'm55'), 2, 'UXTB (T2) with rotation: 1');
  assert.equal(straight('usat r0,#8,r1,asr #3\nadds.w r3,r0,#1', 'm55'), 2, 'USAT with shift: 1');
  assert.equal(straight('csel r0,r1,r2,eq\nadds.w r3,r0,#1', 'm55'), 2, 'CSEL: 1');
  // SOG tab. 3-11: STREX latency 2 (status register)
  assert.equal(straight('strex r0,r1,[r2]\nadds.w r3,r0,#1', 'm55'), 3, 'STREX status: 2');
  // SOG 2.2: a load multiple that branches loads the PC first, the refill (3, model) overlaps the other words
  assert.equal(straight('pop {pc}', 'm55', { taken: true }), 4);
  assert.equal(straight('pop {r4-r7,pc}', 'm55', { taken: true }), 4, '3 transfer cycles hidden by the refill');
  assert.equal(straight('pop {r0-r7,pc}', 'm55', { taken: true }), 5, '5 transfer cycles');
});

test('Cortex-M55 low-overhead loops, review fixes (SOG, Armv8.1-M LO_BRANCH_INFO)', { skip }, () => {
  // Armv8.1-M: LO_BRANCH_INFO holds one loop, so an inner loop's LE evicts the outer one (SOG tab. 3-1: LE 3)
  const nested = '1: adds r0, #1\nle lr, 1b\n2: adds r1, #1\nle lr, 2b';
  assert.equal(inOrder(nested, 'm55', [0, 1, 0, 1, 2, 3, 2, 3, 0, 1]), 14, 'outer LE pays 3 again');
  // SOG 4.1: a scalar instruction cannot overlap the vector instruction that carries the implicit LE
  assert.equal(loop('1:\nadds r0, #1\nvadd.i32 q0, q0, q1\nle lr, 1b', 'm55'), 3);
});

test('Cortex-M55 Helium overlap and hazards, review fixes (SOG)', { skip }, () => {
  // SOG 4.1: MVE scalar shifts, system instructions and load multiples (LDRD, tab. 3-9) do not overlap
  assert.equal(straight('vmul.i32 q0,q1,q2\nlsll r0,r1,#3', 'm55'), 3, 'LSLL');
  assert.equal(straight('vadd.i32 q0,q1,q2\nmrs r0,apsr', 'm55'), 3, 'MRS');
  assert.equal(straight('vadd.i32 q0,q1,q2\nldrd r0,r1,[r2]', 'm55'), 3, 'LDRD');
  assert.equal(straight('vadd.i32 q0,q1,q2\nldr r0,[r2]', 'm55'), 2, 'LDR overlaps');
  // SOG 4.1.1-4.1.2, tab. 3-16 notes 2-3, tab. 3-17 note 2: integer VMAXV and VIDUP write the SRF in E3 like
  // VADDV, VMOV lane -> Rt in E2; only writes in the same stage cannot overlap
  assert.equal(straight('vmaxv.s32 r0,q0\nvaddv.s32 r2,q1', 'm55'), 3, 'VMAXV + VADDV: E3 + E3');
  assert.equal(straight('vidup.u32 q0,r0,#1\nvaddv.u32 r2,q1', 'm55'), 3, 'VIDUP + VADDV: E3 + E3');
  assert.equal(straight('vmaxv.s32 r0,q0\nvmov.u8 r1,q1[0]', 'm55'), 2, 'VMAXV + VMOV: E3 + E2 overlap');
  // SOG tab. 3-18 note 2: floating-point VPT (not VCMP) cannot overlap a following I-pipe instruction
  assert.equal(straight('vcmp.f32 gt,q0,q1\nvadd.i32 q2,q3,q3', 'm55'), 2, 'VCMP.F32');
  assert.equal(straight('vpt.f32 gt,q0,q1\nvaddt.i32 q2,q0,q1', 'm55'), 3, 'VPT.F32');
  // SOG tab. 3-20 note 1: VLDRB gathers (T1, any lane size) see the offsets 4 cycles after the producer's latency
  assert.equal(straight('vldrb.u8 q0,[r0,q1]', 'm55'), 7, 'no producer: 8 ticks, no penalty');
  assert.equal(straight('vadd.i8 q1,q1,q1\nvldrb.u8 q0,[r0,q1]', 'm55'), 12, '1 + 4, then 8 ticks');
  assert.equal(straight('vadd.i16 q1,q1,q1\nvldrb.u16 q0,[r0,q1]', 'm55'), 8, 'VLDRB.U16: 1 + 4, then 4 ticks');
  assert.equal(straight('vadd.i16 q1,q1,q1\nvldrh.u16 q0,[r0,q1]', 'm55'), 4, 'VLDRH gathers read forwarded data');
  // SOG tab. 3-17 note 1: VMOV Rt -> lane issues to the F pipe when the I pipe is busy
  assert.equal(straight('vadd.i32 q0,q1,q2\nvmov.8 q3[0],r0', 'm55'), 2);
  // SOG tab. 3-16 note 1, tab. 3-20 note 3: instructions that alternate two pipes keep their throughput
  assert.equal(steady('vabav.s32 r0,q0,q1\nvabav.s32 r2,q2,q3', 'm55'), 8, 'VABAV 1/4');
  assert.equal(steady('vldrw.u32 q0,[q1,#16]', 'm55'), 2, 'VLDRW [Qm, #imm] 1/2');
  assert.equal(steady('vldrd.u64 q0,[q1,#16]', 'm55'), 4, 'VLDRD [Qm, #imm] 1/4');
});

test('M7/M55 cycle notes in the ISA reference agree with the SOG and MEAS', () => {
  require('./helpers.js').load(['data/isa.js']);
  const cy = (m) => CL.ISA.list.find((e) => e.m === m).cy;
  assert.equal(cy('CSEL').m55, '1', 'SOG tab. 3-3: CSEL latency 1');
  for (const m of ['QADD', 'QADD16', 'SADD16', 'SEL', 'PKHBT', 'SSAT16', 'SXTAH'])
    assert.equal(cy(m).m55, '1 (2)', `SOG tab. 3-3, 3-7: ${m} latency 2`);
  for (const m of ['MLA', 'MLS', 'UMLAL', 'SMLAD', 'SMLALD']) assert.match(cy(m).m7, /akumulator 1/, `MEAS: ${m}`);
});

// ---- Cortex-M0…M33 pipeline review: branches (P), FPU overlap, FPU transfers ------------------------------------
//   TRM-M3 = Cortex-M3 TRM r2p0 (DDI 0337G) 1.4 "Prefetch Unit", 1.5 "Branch target forwarding", fig. 1-2
//   TRM-M4 = Cortex-M4 TRM r0p1 (100166_0001_00) tab. 3-1, 3.3.3 "Load/store timings", tab. 4-2 ACTLR, tab. 7-1
//   MEAS-L = modm delay-loop tuning: SUBS + taken BPL = 3 cycles (M4 code on ICode: STM32F303/G476; M33), SOURCES.md
//   RWT    = realworldtech.com forum thread 192032 (STM32F303 FIR measurements, Wilco Dijkstra's answer)
// Values for tests/calib (the same cases on a real board) are listed in docs/calibration.md.

/** steady() with timing parameter overrides (e.g. fpOoo: 0 = ACTLR.DISOOFP set). */
function steadyWith(asm, coreId, params, n = 8) {
  const many = Array(n).fill(asm).join('\n');
  const fewer = Array(n - 1)
    .fill(asm)
    .join('\n');
  return run(many, coreId, {}, params) - run(fewer, coreId, {}, params);
}

test(
  'M3/M4/M33 taken branches: forwarded P = 1, ALU P = 2, load P = 3 (TRM-M3 1.5, TRM-M4 3.3.3, MEAS-L)',
  {
    skip,
  },
  () => {
    const T = { taken: true };
    for (const c of ['m3', 'm4', 'm33']) {
      // PC + immediate and BX LR are forwarded from decode (TRM-M3 1.5): 1 + 1
      assert.equal(straight('b 1f\n1:', c, T), 2, `${c} B`);
      assert.equal(straight('bl 1f\n1:', c, T), 2, `${c} BL`);
      // G474 (phase X16): a taken CBZ/CBNZ 1 + 2 on M4 (and M33, which uses the M4 timings)
      const cb = c === 'm3' ? 1 : 2;
      assert.equal(straight('cbz r0, 1f\nnop\n1:', c, T), 2 + cb, `${c} CBZ taken 1 + ${cb} + NOP`);
      assert.equal(straight('bx lr', c, T), 2, `${c} BX LR`);
      assert.equal(loop('l: subs r2,r2,#1\nbne l', c), 3, `${c} MEAS-L: SUBS + BNE = 3`);
      // "ALU branch not forwarded" (TRM-M3 fig. 1-2): 1 + 2; LR written just before BX LR is not forwarded either
      assert.equal(straight('mov lr,r0\nbx lr', c, T), 4, `${c} MOV LR + BX LR`);
      assert.equal(straight('bx r1', c, T), 3, `${c} BX Rm`);
      assert.equal(straight('blx r1', c, T), 3, `${c} BLX Rm`);
      assert.equal(straight('mov pc,lr', c, T), 3, `${c} MOV PC`);
      assert.equal(straight('isb', c, T), 3, `${c} ISB 1 + B`);
      // TRM-M4 3.3.3: LDR PC 2 + 3 (reload), TBB 2 + 1 + 3; POP {PC} like LDR PC (model): 1 + N + 3
      assert.equal(straight('ldr pc,[r0]', c, T), 5, `${c} LDR PC`);
      assert.equal(straight('tbb [r0,r1]', c, T), 6, `${c} TBB`);
      assert.equal(straight('pop {r4,pc}', c, T), 6, `${c} POP {r4,pc}`);
      // TRM tab. 3-1: P depends on the alignment and width of the target; model: 32-bit target at 4n+2 +1, P <= 3
      assert.equal(straight('b 1f\n1: adds r0,r0,#1', c, T), 3, `${c} 16-bit target at 4n+2`);
      assert.equal(straight('b 1f\n1: add.w r0,r0,#1', c, T), 4, `${c} 32-bit target at 4n+2`);
      assert.equal(straight('nop\nb 1f\n1: add.w r0,r0,#1', c, T), 4, `${c} 32-bit target at 4n`);
      assert.equal(straight('bx r1\nadd.w r0,r0,#1', c, T), 5, `${c} BX Rm + unaligned target: P = 3`);
      assert.equal(straight('ldr pc,[r0]\nadd.w r0,r0,#1', c, T), 6, `${c} LDR PC: P stays 3`);
      assert.equal(loop('nop\nl: add.w r0,r0,#1\nsubs r2,#1\nbne l', c), 5, `${c} loop head at 4n+2`);
      assert.equal(loop('l: add.w r0,r0,#1\nsubs r2,#1\nbne l', c), 4, `${c} loop head at 4n`);
    }
    // Cortex-M0/M0+ keep their TRM values (B 3/2, BL 4/3, BX 3/2, POP {PC} 4+N/3+N)
    const v6 = (c) =>
      ['b 1f\n1:', 'bl 1f\n1:', 'bx lr', 'blx r1', 'pop {r4,pc}'].map((a) => straight(a, c, T)).join(' ');
    assert.equal(v6('m0'), '3 4 3 3 6');
    assert.equal(v6('m0p'), '2 3 2 2 5');
    // the previous model (P = 2 for every branch) is still available through the parameters
    const old = { branchP: 2, blP: 2, bxP: 2, popPcP: 2, alignP: 0 };
    assert.equal(run('b 1f\n1:', 'm4', T, old), 3);
    assert.equal(run('pop {r4,pc}', 'm4', T, old), 5);
  },
);

test(
  'Cortex-M4 VFMA/VMLA: not pipelined, 3 cycles each, chains 3/4 (TRM-M4 tab. 7-1 notes 2-3, GCC, RWT)',
  {
    skip,
  },
  () => {
    for (const c of ['m4', 'm33']) {
      const indep8 = Array.from({ length: 8 }, (_, i) => `vfma.f32 s${i},s8,s9`).join('\n');
      assert.equal(steady(indep8, c), 24, `${c}: 8 independent accumulators: still 3 cycles per VFMA`);
      assert.equal(steady('vfma.f32 s0,s8,s9', c), 3, `${c}: accumulator chain: 3 (addend read one cycle later)`);
      assert.equal(steady('vfma.f32 s1,s0,s9\nvfma.f32 s0,s1,s9', c), 8, `${c}: result as multiplicand: 4`);
      assert.equal(steady('vmla.f32 s0,s8,s9\nvmla.f32 s1,s8,s9', c), 6, `${c}: VMLA = VFMA`);
      assert.equal(steady('vmla.f32 s0,s8,s9', c), 3, `${c}: VMLA chain`);
      // RWT (Wilco Dijkstra): same latency and throughput, but VMUL + VADD frees an issue slot: 2 cycles per MAC
      const mulAdd = 'vmul.f32 s4,s8,s9\nvmul.f32 s5,s8,s9\nvadd.f32 s0,s0,s4\nvadd.f32 s1,s1,s5';
      assert.equal(steady(mulAdd, c), 4, `${c}: VMUL + VADD, two accumulators`);
      assert.equal(steady('vmul.f32 s4,s8,s9\nvadd.f32 s0,s0,s4', c), 3, `${c}: VMUL -> VADD +1`);
    }
  },
);

test(
  'Cortex-M4 integer work in the shadow of VFMA/VDIV, ACTLR.DISOOFP (TRM-M4 tab. 4-2, 7-1 note 1; GCC)',
  {
    skip,
  },
  () => {
    const div8 = 'vdiv.f32 s0,s8,s9\n' + Array(4).fill('adds r0,#1\nadds r1,#1').join('\n');
    // GCC cortex-m4-fpu.md: "Integer instructions following multiply-accumulate instructions complete out-of-order"
    assert.equal(steady('vfma.f32 s0,s8,s9\nadds r0,#1\nadds r1,#1', 'm4'), 3, 'two ALU in the shadow');
    assert.equal(steady('vfma.f32 s0,s8,s9\nadds r0,#1\nadds r1,#1\nadds r3,#1', 'm4'), 4, 'the third one costs');
    assert.equal(steady('vfma.f32 s0,s8,s9\nmuls r0,r1,r0\nadds r1,#1', 'm4'), 3, 'MUL in the shadow');
    assert.equal(steady('vfma.f32 s0,s8,s9\nldr r0,[r2]\nadds r1,#1', 'm4'), 4, 'LDR 2 + ADDS 1');
    assert.equal(steady(div8, 'm4'), 14, 'TRM note 1: integer work after VDIV');
    // ACTLR.DISOOFP = 1: the next instruction waits until the FPU is free
    assert.equal(steadyWith('vfma.f32 s0,s8,s9\nadds r0,#1\nadds r1,#1', 'm4', { fpOoo: 0 }), 5);
    assert.equal(steadyWith(div8, 'm4', { fpOoo: 0 }), 22);
    // FP instructions (also loads, stores and transfers) wait for the FPU (GCC: they reserve the FPU pipe)
    assert.equal(steady('vfma.f32 s0,s8,s9\nvldr s10,[r2]', 'm4'), 5, 'VLDR waits, 2 cycles');
    assert.equal(steady('vfma.f32 s0,s8,s9\nvstr s10,[r2]', 'm4'), 4, 'VSTR waits, 1 cycle (GCC; TRM: 2)');
    assert.equal(steady('vfma.f32 s0,s8,s9\nvmov r0,s10', 'm4'), 4, 'VMOV waits, 1 cycle (G474)');
    assert.equal(steady('vfma.f32 s0,s8,s9\nvadd.f32 s1,s8,s9', 'm4'), 4, 'VADD waits');
    assert.equal(CL.Timing.provenance('m4', 'fpOoo').key, 'trm');
    assert.equal(CL.Timing.provenance('m4', 'aguPenalty').key, 'trm', 'TRM-M4 3.3.3');
    assert.equal(CL.Timing.provenance('m4', 'alignP').key, 'model');
    assert.equal(CL.Timing.provenance('m4', 'popPcP').key, 'model');
    assert.equal(CL.Timing.provenance('m33', 'branchP').key, 'meas', 'M33: modm delay loop SUBS + BPL = 3');
    assert.equal(CL.Timing.provenance('m33', 'fpMacOcc').key, 'model', 'M33: no published FPU timings');
  },
);

test('Cortex-M4 FPU dependencies and transfers (TRM-M4 tab. 7-1, GCC cortex-m4-fpu.md)', { skip }, () => {
  assert.equal(steady('vadd.f32 s0,s0,s9', 'm4'), 2, 'note 2: result used at once +1');
  assert.equal(straight('vadd.f32 s0,s8,s9\nvstr s0,[r2]', 'm4'), 3, 'VADD -> VSTR');
  assert.equal(straight('vldr s0,[r2]\nvadd.f32 s1,s0,s0', 'm4'), 3, 'VLDR -> VADD');
  assert.equal(straight('vmov s0,r1\nvadd.f32 s1,s0,s0', 'm4'), 2, 'VMOV core -> FPU 1 (G474 vmov_sr_use 2)');
  assert.equal(straight('vmov r0,s8\nadds r1,r0,#1', 'm4'), 2, 'VMOV FPU -> core 1 (G474 vmov_rs_use 2)');
  assert.equal(straight('vcmp.f32 s8,s9\nvmrs APSR_nzcv,fpscr', 'm4'), 2, 'VCMP 1, VMRS 1');
  assert.equal(straight('vcvt.s32.f32 s0,s8\nvmov r0,s0', 'm4'), 3, 'VCVT +1 when used at once');
  assert.equal(steady('vldr s0,[r2]\nvldr s1,[r2,#4]\nvldr s2,[r2,#8]\nvldr s3,[r2,#12]', 'm4'), 4, 'VLDR pipelined');
  assert.equal(steady('ldr r0,[r2]\nvldr s1,[r2,#4]', 'm4'), 2, 'LDR + VLDR pipelined');
  assert.equal(steady('vstr s0,[r2]\nvstr s1,[r2,#4]', 'm4'), 2, 'VSTR 1 (GCC; TRM 2)');
  assert.equal(straight('vldmia r2,{s0-s3}', 'm4'), 5, 'VLDM 1+N');
  assert.equal(straight('vpush {s0-s3}\nvpop {s0-s3}', 'm4'), 10, 'VPUSH/VPOP 1+N');
});

test('M3/M4 cycle notes in the ISA reference agree with the model (P, VFMA)', () => {
  require('./helpers.js').load(['data/isa.js']);
  const cy = (m) => CL.ISA.list.find((e) => e.m === m).cy;
  for (const k of ['m3', 'm4']) {
    assert.match(cy('B')[k], /^1 \/ 2 \(1\+P, P = 1/, `B ${k}`);
    assert.match(cy('BL')[k], /^2 \(1\+P, P = 1\)/, `BL ${k}`);
    assert.match(cy('BX')[k], /BX LR: 2 .*Rm, MOV PC: 3/, `BX ${k}`);
    assert.match(cy('POP')[k], /1\+N\+P, P = 3/, `POP ${k}`);
  }
  assert.match(cy('VFMA').m4, /^3 .*akumulator 3, wynik jako mnożna 4/);
  assert.match(cy('VMLA').m4, /^3 /);
});

// ---- Cortex-M7 / M33 / M55 audit (Arm TRMs, SOG, measurements) ------------------------------------------------
//   TRM-M7  = Cortex-M7 TRM r1p2 (DDI 0489F): 3.2.? tab. 3-3 ACTLR (DISDI), 5.9 L1 caches
//   TRM-M55 = Cortex-M55 TRM r1p1 (101051_0101_03) 10.9; SOG = Cortex-M55 SOG (102692_0101_03)
//   MEAS    = quinapalus.com/cm7cycles.html (STM32H730); MEAS-L7 = modm delay_ns loop, "CM7 tested on F767 / H743
//             in ITCM": 4 cycles per loop (src/modm/platform/core/stm32/module.lb, cortex/delay_ns.cpp.in)

test('Cortex-M7: every quinapalus.com measurement is reproduced (MEAS)', { skip }, () => {
  // [sequence, cycles]: (14 copies − 4 copies) / 10, as measured; all 90 rows of the page
  const rows = [
    ['eor r0,r1,r2 ; eor r3,r4,r5', 1],
    ['adc r0,r1,r2 ; adc r3,r4,r5', 1],
    ['eor r0,r1,r2 ; eor r1,r2,r0', 2],
    ['adc r0,r1,r2 ; adc r1,r2,r0', 2],
    ['adcs r0,r1,r2 ; adcs r3,r4,r5', 2],
    ['eor r0,r1,r2 ; eor r3,r4,r5,ror#7', 1],
    ['adc r0,r1,r2 ; adc r3,r4,r5,ror#7', 1],
    ['adc r0,r1,r2,ror#7 ; adc r3,r4,r5', 1],
    ['eor r0,r1,r2,ror#3 ; eor r3,r4,r5,ror#7', 2],
    ['adc r0,r1,r2,ror#3 ; adc r3,r4,r5,ror#7', 2],
    ['adc r0,r1,#2 ; adc r3,r4,r5,ror#7', 1],
    ['adc r0,r1,#0x124 ; adc r3,r4,r5,ror#7', 2],
    ['adc r0,r1,#0x124 ; adc r3,r4,#2', 1],
    ['adc r0,r1,#0x124 ; adc r3,r4,#0x238', 2],
    ['eor r0,r1,r2,ror#3 ; eor r1,r2,r0,ror#7', 3],
    ['eor r0,r1,r2,ror#3 ; eor r2,r1,r0,ror#7', 4],
    ['mul r0,r1,r2 ; eor r3,r4,r5', 1],
    ['mul r0,r1,r2 ; adc r3,r4,r5', 1],
    ['mul r0,r1,r2 ; adc r3,r4,r5,ror#7', 1],
    ['mul r0,r1,r2 ; mul r3,r4,r5', 2],
    ['mul r0,r1,r2 ; adc r3,r4,r0', 2],
    ['mul r0,r1,r2 ; adc r1,r4,r0', 3],
    ['mla r0,r1,r2,r3 ; eor r4,r5,r6', 1],
    ['mla r0,r1,r2,r3 ; adc r4,r5,r6', 1],
    ['mla r0,r1,r2,r3 ; adc r4,r5,r6,ror#7', 1],
    ['mla r0,r1,r2,r0', 1],
    ['mla r0,r1,r0,r2', 2],
    ['mla r0,r1,r2,r3 ; adc r1,r4,r0', 3],
    ['umull r0,r1,r2,r3', 1],
    ['umull r0,r1,r2,r3 ; adc r4,r5,r6', 1],
    ['umull r0,r1,r0,r2', 2],
    ['umlal r0,r1,r2,r3', 1],
    ['umlal r0,r1,r2,r3 ; umlal r2,r3,r0,r1', 4],
    ['umlal r0,r1,r2,r3 ; adc r4,r5,r6', 1],
    ['ldr r1,[r0]', 1],
    ['ldr r2,[r0] ; ldr r3,[r1]', 2],
    ['ldr r1,[r0] ; adc r2,#1', 1],
    ['ldr r1,[r0] ; mul r2,r3,r4', 1],
    ['ldr r1,[r0] ; mla r2,r3,r4,r2', 1],
    ['ldr r1,[r0,#4]! ; mla r2,r3,r4,r2', 1],
    ['ldr r1,[r0] ; mla r2,r1,r3,r2', 2],
    ['ldr r1,[r0] ; add r0,r1', 3],
    ['ldr r1,[r0,r2] ; add r0,r1', 3],
    ['ldm r0,{r1-r2}', 1],
    ['ldm r0,{r1-r3}', 2],
    ['ldm r0,{r1-r4}', 2],
    ['ldm r0,{r1-r5}', 3],
    ['ldm r0,{r1-r6}', 3],
    ['ldm r0,{r1-r7}', 4],
    ['ldm r0,{r1-r8}', 4],
    ['ldm r0,{r1-r2} ; adc r3,#1', 2],
    ['ldm r0,{r1-r2} ; mul r3,r4,r5', 2],
    ['vadd.f32 s0,s1,s2', 1],
    ['vadd.f32 s0,s1,s0', 3],
    ['vadd.f32 s0,s1,s2 ; vadd.f32 s3,s4,s5', 2],
    ['vadd.f32 s0,s1,s2 ; vmul.f32 s3,s4,s5', 2],
    ['vadd.f32 s0,s1,s2 ; ldr r1,[r0]', 1],
    ['vadd.f32 s0,s1,s2 ; ldm r0,{r1-r2}', 2],
    ['vadd.f32 s0,s1,s2 ; vldr s3,[r0]', 1],
    ['vadd.f32 s0,s1,s2 ; vldr s0,[r0]', 2],
    ['vmul.f32 s0,s1,s2', 1],
    ['vmul.f32 s0,s1,s0', 3],
    ['vdiv.f32 s0,s1,s2', 16],
    ['vdiv.f32 s0,s1,s0', 18],
    ['vdiv.f32 s0,s0,s1', 18],
    ['vsqrt.f32 s0,s1', 14],
    ['vsqrt.f32 s0,s0', 16],
    ['vmla.f32 s0,s1,s2', 3],
    ['vmla.f32 s0,s1,s0', 6],
    ['vfma.f32 s0,s1,s2', 3],
    ['vfma.f32 s0,s1,s0', 5],
    ['vadd.f64 d0,d1,d2', 2],
    ['vadd.f64 d0,d1,d0', 4],
    ['vadd.f64 d0,d1,d2 ; vadd.f64 d3,d4,d5', 4],
    ['vadd.f64 d0,d1,d2 ; vmul.f64 d3,d4,d5', 7],
    ['vadd.f64 d0,d1,d2 ; ldr r1,[r0]', 2],
    ['vadd.f64 d0,d1,d2 ; ldm r0,{r1-r2}', 3],
    ['vadd.f64 d0,d1,d2 ; vldr d3,[r0]', 3],
    ['vadd.f64 d0,d1,d2 ; vldr d0,[r0]', 3],
    ['vmul.f64 d0,d1,d2', 5],
    ['vmul.f64 d0,d1,d0', 7],
    ['vdiv.f64 d0,d1,d2', 30],
    ['vdiv.f64 d0,d1,d0', 32],
    ['vdiv.f64 d0,d0,d1', 32],
    ['vsqrt.f64 d0,d1', 28],
    ['vsqrt.f64 d0,d0', 30],
    ['vmla.f64 d0,d1,d2', 11],
    ['vmla.f64 d0,d1,d0', 11],
    ['vfma.f64 d0,d1,d2', 10],
    ['vfma.f64 d0,d1,d0', 10],
  ];
  for (const [seq, cycles] of rows) {
    const body = seq.split(';').map((s) => s.trim());
    const rep = (n) => Array(n).fill(body.join('\n')).join('\n');
    assert.equal((straight(rep(14), 'm7') - straight(rep(4), 'm7')) / 10, cycles, seq);
  }
  // PROVENANCE: the measured double-precision occupancies are labelled as measurements, the FPU latencies taken
  // from cortex_m7_fpalu (GCC) as GCC; the assumptions stay "model"
  for (const k of ['dpAddOcc', 'dpMulOcc', 'dpDivOcc', 'dpSqrtOcc', 'dpSqrtLat'])
    assert.equal(CL.Timing.provenance('m7', k).key, 'meas', k);
  for (const k of ['fpArithLat', 'fpCvtLat', 'fpCmpLat']) assert.equal(CL.Timing.provenance('m7', k).key, 'gcc', k);
  for (const k of ['fpMovLat', 'ldAguPenalty', 'bpFirst']) assert.equal(CL.Timing.provenance('m7', k).key, 'model', k);
});

test('Cortex-M7: modm delay loop and not-taken branches in channel 0 (MEAS-L7, TRM-M7 tab. 3-3)', { skip }, () => {
  // modm delay_ns on M7: SUBS + 6 NOPs + BPL = 4 cycles per loop (NOPs pair, the predicted BPL pairs as 2nd)
  assert.equal(loop('1: subs r0, r0, r2\nnop\nnop\nnop\nnop\nnop\nnop\nbpl 1b', 'm7'), 4);
  // ACTLR.DISDI[16] "Nothing can be dual-issued when this instruction type [direct branch] is in channel 0":
  // normally a correctly predicted not-taken branch pairs with the next instruction
  assert.equal(straight('cmp r0,r1\nbne 1f\nadds r2,#1\n1:', 'm7'), 2, 'BNE not taken + ADDS in one cycle');
  assert.equal(straight('cbz r0,1f\nadds r2,#1\n1:', 'm7'), 1, 'CBZ not taken + ADDS');
  const [bne, add] = assemble('bne 1f\n1: adds r2,#1', 'v7em');
  assert.ok(CL.Timing.pairOK(bne, add), 'B<c> in channel 0 pairs (when not taken)');
  // BL and TBB/TBH always redirect the fetch: they never pair as the first instruction
  assert.ok(!CL.Timing.pairOK(assemble('bl 1f\n1: adds r2,#1', 'v7em')[0], add), 'BL + ADDS');
});

test('Cortex-M7/M55 caches: I 2-way, D 4-way, 32-byte lines (TRM-M7 5.9, TRM-M55 10.9)', { skip }, () => {
  const ld = assemble('ldr r0,[r1]', 'v7em')[0];
  ld.addr = 0; // code in ITCM (not cached): only data-cache misses are counted
  const timer = (coreId) =>
    new CL.Timing.Timer(Object.assign({}, CL.Timing.CORES[coreId], { mem: { model: 'cache' } }));
  /** Data-cache misses when `addrs` are loaded round-robin 8 times (16 KB D-cache: 128 sets, 4 KB per way). */
  const misses = (coreId, addrs) => {
    const t = timer(coreId);
    for (let i = 0; i < 8; i++) for (const a of addrs) t.account(ld, true, { inIT: false, taken: false, ea: a });
    return t.memCycles / t.p.mem.miss;
  };
  const AXI = 0x24000000;
  for (const id of ['m7', 'm55']) {
    assert.equal(CL.Timing.CORES[id].mem.dcWays, 4, `${id} D-cache ways`);
    assert.equal(CL.Timing.CORES[id].mem.icWays, 2, `${id} I-cache ways`);
    const same = (n) => Array.from({ length: n }, (_, k) => AXI + k * 4096);
    assert.equal(misses(id, same(4)), 4, `${id}: 4 lines in one set fit (compulsory misses only)`);
    assert.equal(misses(id, same(5)), 40, `${id}: 5 lines in one 4-way set thrash (LRU)`);
    assert.equal(misses(id, [AXI, AXI + 32, AXI + 64, AXI + 96, AXI + 128]), 5, `${id}: 5 lines in different sets`);
    // 16 KB 2-way I-cache: 256 sets, 8 KB per way
    const ic = (n) => {
      const t = timer(id);
      let m = 0;
      for (let i = 0; i < 4; i++) for (let k = 0; k < n; k++) m += t.ic.touch(0x08000000 + k * 8192) ? 0 : 1;
      return m;
    };
    assert.equal(ic(2), 2, `${id}: 2 code lines in one I-cache set fit`);
    assert.equal(ic(3), 12, `${id}: 3 code lines in one 2-way set thrash`);
  }
});

test('Cortex-M55: SOG values, 5-stage EPU pipeline, PROVENANCE (SOG tab. 3-1…3-15, 2.2)', { skip }, () => {
  const T = { taken: true };
  assert.equal(straight('mov pc, r1', 'm55', T), 4, 'tab. 3-6: MOV PC 4');
  assert.equal(straight('bx r1', 'm55', T), 3, 'tab. 3-2: BX Rm 3');
  assert.equal(straight('blx r1', 'm55', T), 3, 'tab. 3-2: BLX 3');
  // straight() also accounts the skipped NOP (1 cycle)
  assert.equal(straight('cbz r0, 1f\nnop\n1:', 'm55', T), 3 + 1, 'tab. 3-2: CBZ 3');
  assert.equal(straight('wls lr, r0, 1f\nnop\n1:', 'm55', T), 3 + 1, 'tab. 3-1 note 3: WLS skipping the loop 3');
  assert.equal(straight('wls lr, r0, 1f\n1:', 'm55'), 1, 'tab. 3-1: WLS entering the loop 1');
  assert.equal(steady('clrm {r1,r2,r3,r4}', 'm55'), 2, 'tab. 3-13 note 2: CLRM 2 registers per cycle');
  assert.equal(steady('stmia r0!, {r1,r2,r3,r4,r5}', 'm55'), 3, 'tab. 3-11: STM floor((5+1)/2)');
  for (const ins of ['umull r0,r1,r2,r3', 'smlad r0,r1,r2,r3', 'pkhbt r0,r1,r2', 'tt r0,r1', 'ssat16 r0,#8,r1'])
    assert.equal(straight(`${ins}\nadds.w r3,r0,#1`, 'm55'), 3, `latency 2: ${ins}`);
  assert.equal(steady('vdiv.f16 s0,s1,s2', 'm55'), 8, 'tab. 3-15: VDIV.F16 1/8');
  assert.equal(steady('vsqrt.f64 d0,d1', 'm55'), 28, 'tab. 3-15: VSQRT.F64 1/28');
  assert.equal(straight('vsqrt.f32 s0,s1\nvadd.f32 s3,s0,s0', 'm55'), 17, 'tab. 3-15: VSQRT.F32 latency 16');
  assert.equal(steady('vmul.f64 d0,d0,d1', 'm55'), 21, 'tab. 3-15: VMUL.F64 21');
  assert.equal(steady('vmla.f64 d0,d1,d2', 'm55'), 36, 'tab. 3-15: VMLA.F64 36');
  assert.equal(steady('vcvt.f64.f32 d0,s0', 'm55'), 2, 'tab. 3-15: VCVT between precisions 2');
  assert.equal(steady('vldmia r0, {s0-s7}', 'm55'), 5, 'tab. 3-15: VLDM 8 words: 4 + 1');
  // "bez potoku": 4 stages for integer instructions, 5 for FP and MVE (SOG 2.2)
  const np = (asm) => {
    const t = new CL.Timing.Timer(CL.Timing.CORES.m55);
    for (const ins of assemble(asm, 'v81m')) t.account(ins, true, { inIT: false, taken: false, ea: 0x20000000 });
    return t.nonPipe;
  };
  assert.equal(np('adds r0, #1'), 3 + 1, 'integer: 4 stages');
  assert.equal(np('vadd.f32 s0, s1, s2'), 4 + 1, 'scalar FP: 5 stages');
  assert.equal(np('vadd.i32 q0, q1, q2'), 4 + 2, 'MVE: 5 stages, 2 ticks');
  // PROVENANCE: SOG values one by one; inherited parameters the M55 path does not use are not "ARM"
  for (const k of ['mveLdLat', 'fpXferLat', 'tcmBank', 'gatherFwd', 'cxLat', 'leFirst', 'hpDivOcc'])
    assert.equal(CL.Timing.provenance('m55', k).key, 'arm', k);
  for (const k of ['ldPcP', 'popPcP', 'alignP', 'shiftLat', 'fpMacAccLat', 'bpFirst', 'irqEntry', 'hasDP'])
    assert.equal(CL.Timing.provenance('m55', k).key, 'model', k);
});
