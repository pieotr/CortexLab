'use strict';
// How the timing model splits cycles, against the definitions in docs/timing-model.md („Tryby potoku”):
//  - „bez potoku”: every instruction passes all stages before the next one starts, so it takes the stages before
//    execute plus its execution cycles (TRM/SOG cycle counts: VDIV.F32 on M4 is 14 cycles) and is never shorter
//    than the latency of its result. A machine without a pipeline therefore cannot be faster than the pipeline.
//  - „Rodzaje instrukcji” (classes) are execution cycles without stalls: on a core that issues one instruction
//    at a time they add up to cycles − stalls (M7, which issues two instructions per cycle, has its own note).
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, HAVE_LLVM_MC, assemble } = require('./helpers.js');

const skip = !HAVE_LLVM_MC && 'llvm-mc not available';
const TM = CL.Timing;
const TRIPLE = { m0: 'v6m', m0p: 'v6m', m3: 'v7m', m4: 'v7em', m33: 'v8m', m7: 'v7em', m55: 'v81m' };

function timer(asm, core, copies = 1) {
  const t = new TM.Timer(TM.CORES[core]);
  const list = assemble(Array(copies).fill(asm).join('\n'), TRIPLE[core]);
  for (const ins of list) t.account(ins, true, { inIT: false, taken: false, ea: 0x20000000, divA: 100, divB: 7 });
  const sum = (o) => Object.values(o || {}).reduce((a, v) => a + v, 0);
  return { cycles: t.now(), nonPipe: t.nonPipe, classes: sum(t.classTotals), stalls: sum(t.reasonTotals) };
}

// chains of dependent instructions with long latencies or long occupancy of a unit
const CHAINS = {
  m3: ['sdiv r0,r0,r1', 'ldr r0,[r0]', 'mul r0,r0,r1'],
  m4: ['vdiv.f32 s0,s0,s1', 'vsqrt.f32 s0,s0', 'vfma.f32 s0,s1,s2', 'sdiv r0,r0,r1', 'ldr r0,[r0]'],
  m33: ['vdiv.f32 s0,s0,s1', 'vsqrt.f32 s0,s0', 'sdiv r0,r0,r1'],
  m7: [
    'vdiv.f64 d0,d0,d1',
    'vdiv.f32 s0,s0,s1',
    'vsqrt.f64 d0,d0',
    'vfma.f64 d0,d1,d2',
    'vmul.f64 d0,d0,d1',
    'sdiv r0,r0,r1',
    'ldr r0,[r0]',
  ],
  m55: [
    'vmul.f64 d0,d0,d1',
    'vfma.f64 d0,d1,d2',
    'vmla.f64 d0,d1,d2',
    'vdiv.f32 s0,s0,s1',
    'vdiv.f64 d0,d0,d1',
    'vsqrt.f64 d0,d0',
    'vmla.f32 s0,s1,s2',
    'sdiv r0,r0,r1',
    'vldmia r0,{s0-s15}\nvadd.f32 s0,s0,s15',
    'vaddv.s32 r0,q0\nadds r0,#1',
  ],
};

test('„bez potoku” is never faster than the pipeline, also for chains of long-latency instructions', { skip }, () => {
  for (const [core, list] of Object.entries(CHAINS))
    for (const asm of list) {
      const r = timer(asm, core, 6);
      assert.ok(r.nonPipe >= r.cycles, `${core} ${asm}: bez potoku ${r.nonPipe} < cycles ${r.cycles}`);
    }
});

test('„bez potoku” of one instruction: stages before execute + execution cycles of the TRM/SOG', { skip }, () => {
  // M4: 3 stages (TRM 1.3); VDIV.F32 / VSQRT.F32 14 cycles, VFMA.F32 3 cycles (TRM M4 tab. 7-1)
  assert.equal(timer('adds r0,#1', 'm4').nonPipe, 2 + 1);
  assert.equal(timer('ldr r0,[r1]', 'm4').nonPipe, 2 + 2);
  assert.equal(timer('vdiv.f32 s0,s1,s2', 'm4').nonPipe, 2 + 14);
  assert.equal(timer('vsqrt.f32 s0,s1', 'm4').nonPipe, 2 + 14);
  assert.equal(timer('vfma.f32 s0,s1,s2', 'm4').nonPipe, 2 + 3);
  // M55: 4 stages for integer instructions, 5 for FP and MVE (SOG 2.2); VMUL.F64 issues 1/20, result after 21,
  // VDIV.F32 1/15, result after 16 (SOG tab. 3-15)
  assert.equal(timer('adds r0,#1', 'm55').nonPipe, 3 + 1);
  assert.equal(timer('vadd.f32 s0,s1,s2', 'm55').nonPipe, 4 + 1);
  assert.equal(timer('vmul.f64 d0,d1,d2', 'm55').nonPipe, 4 + 20);
  assert.equal(timer('vdiv.f32 s0,s1,s2', 'm55').nonPipe, 4 + 15);
});

test('M55 instruction classes add up to cycles − stalls (beats overlap, 16-bit pairs, VLDM)', { skip }, () => {
  const cases = [
    'vldmia r0,{s0-s15}\nvadd.f32 s0,s0,s15',
    'vaddv.s32 r0,q0\nadds r0,#1',
    'vmul.f32 q0,q0,q1',
    'vldrw.u32 q0,[r0]\nvadd.i32 q1,q0,q0',
    'add r0,r1\nadds r2,#1',
    'vmul.f64 d0,d0,d1',
    'sdiv r0,r0,r1',
  ];
  for (const asm of cases) {
    const r = timer(asm, 'm55', 6);
    assert.equal(r.classes, r.cycles - r.stalls, `m55 ${asm}`);
  }
});

test('single-issue cores: instruction classes add up to cycles − stalls', { skip }, () => {
  for (const core of ['m0', 'm3', 'm4', 'm33'])
    for (const asm of ['adds r0,#1\nldr r1,[r0]\nadds r1,#2', 'ldr r0,[r0]', 'muls r0,r1,r0'].concat(
      CHAINS[core] || [],
    )) {
      const r = timer(asm, core, 6);
      assert.equal(r.classes, r.cycles - r.stalls, `${core} ${asm}`);
    }
});
