'use strict';
// Timing model checks. Every expected value names its source; see docs/SOURCES.md.
//   TRM   = Arm Technical Reference Manual of the core (instruction timing tables)
//   GCC   = gcc/config/arm/cortex-m4.md, cortex-m4-fpu.md, cortex-m7.md
//   MEAS  = independent Cortex-M7 measurements on STM32H730 (quinapalus.com/cm7cycles.html)
//   SOG   = Arm Cortex-M55 Software Optimization Guide (instruction latency / issue tables)
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, HAVE_LLVM_MC, straight, steady, loop } = require('./helpers.js');

const skip = !HAVE_LLVM_MC && 'llvm-mc not available';

test('Cortex-M4 integer pipeline (TRM, GCC)', { skip }, () => {
  assert.equal(straight('adds r0,r0,#1\nadds r1,r1,#1\nadds r2,r2,#1\nadds r3,r3,#1', 'm4'), 4, 'ALU: 1 cycle each');
  assert.equal(straight('adds r0,r0,#1\nadds r0,r0,r0\nadds r0,r0,#3\nadds r0,r0,r0', 'm4'), 4, 'ALU result forwarded');
  assert.equal(straight('ldr r0,[r4]\nldr r1,[r4,#4]\nldr r2,[r4,#8]\nldr r3,[r4,#12]', 'm4'), 5, 'TRM: N loads = N+1');
  assert.equal(straight('ldr r0,[r1,r5]\nldr r1,[r2]\nldr r2,[r3,#4]', 'm4'), 4, 'TRM example: 4 cycles');
  assert.equal(straight('ldr r0,[r1,r2]\nstr r0,[r3,#20]', 'm4'), 3, 'TRM example: 3 cycles');
  assert.equal(straight('ldr r0,[r4]\nldr r1,[r0]', 'm4'), 4, 'address from previous load: no pipelining');
  assert.equal(straight('adds r0,r4,#4\nldr r1,[r0]', 'm4'), 4, 'GCC: ALU -> load address +1');
  assert.equal(straight('mla r0,r1,r2,r0\nmla r0,r1,r2,r0', 'm4'), 2, 'TRM errata: MLA 1 cycle');
  assert.equal(straight('smlal r0,r1,r2,r3', 'm4'), 1, 'TRM: SMLAL 1 cycle');
});

test('Cortex-M4 branches (TRM: B 1+P, BL 1+P, TBB 2+P, POP{pc} 1+N+P; model P = 2)', { skip }, () => {
  assert.equal(straight('b 1f\n1:', 'm4', { taken: true }), 3);
  assert.equal(straight('bl 1f\n1:', 'm4', { taken: true }), 3);
  assert.equal(straight('tbb [pc,r0]', 'm4', { taken: true }), 4);
  assert.equal(straight('pop {r4,pc}', 'm4', { taken: true }), 5);
  assert.equal(loop('l: adds r0,r0,#1\nsubs r2,r2,#1\nbne l', 'm4'), 5);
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

test('Cortex-M3 multiplier (TRM)', { skip }, () => {
  assert.equal(straight('mla r0,r1,r2,r0', 'm3'), 2, 'MLA 2 cycles');
  assert.equal(straight('mul r0,r1,r2', 'm3'), 1, 'MUL 1 cycle');
  const small = straight('umull r0,r1,r2,r3', 'm3', { divA: 100, divB: 7 });
  const big = straight('umull r0,r1,r2,r3', 'm3', { divA: 1 << 20, divB: 1 << 20 });
  assert.ok(small >= 3 && big <= 5 && small < big, 'UMULL 3-5 cycles');
  assert.ok(straight('smlal r0,r1,r2,r3', 'm3', { divA: 1 << 20, divB: 1 << 20 }) <= 7, 'SMLAL 4-7 cycles');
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
