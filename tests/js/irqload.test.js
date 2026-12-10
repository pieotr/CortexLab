'use strict';
// Interrupt overload: a handler longer than the period of its source starves Thread mode. The NVIC model stops such
// a run early (consecutive tail-chains into periodic source interrupts) instead of running to the instruction limit,
// and only a real overload is reported as one (a long program with light interrupts keeps the limit message).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync, spawnSync } = require('child_process');
const { CL, load, HAVE_LLVM_MC } = require('./helpers.js');

load(['demo_data.js']);
const M0 = CL.Timing.CORES.m0;
const parse = (b64) => CL.ELF.parseELF(new Uint8Array(zlib.gunzipSync(Buffer.from(b64, 'base64'))));
const irqDemo = (key) => parse(CL.DEMO.examples.irq.builds[key]);
/** Interrupt sources of the „irq” example (examples.js), periods in cycles of the core clock like main.js irqOpts. */
const exampleIrq = (core, tim2) => ({
  window: 'bench',
  lazyFp: true,
  sources: [
    Object.assign(
      { handler: 'TIM2_IRQHandler', period: Math.round((core.clockMHz * 1e6) / 200000), prio: 1, count: 0 },
      tim2,
    ),
    { handler: 'SysTick_Handler', period: Math.round((core.clockMHz * 1e6) / 1000), prio: 15, count: 0 },
  ],
});
const tim2 = (run) => run.irq.list.find((x) => x.name === 'TIM2_IRQHandler');

test('irq example on M0: variant A (soft-float biquad in the ISR) overloads the CPU and stops early', () => {
  for (const key of ['A|m0_O2', 'A|m0_O3_lto']) {
    const io = exampleIrq(M0);
    const period = io.sources[0].period;
    const run = CL.Machine.run(irqDemo(key), { core: M0, maxIns: 40e6, irq: io });
    assert.equal(run.halted.kind, 'overload', key);
    assert.match(run.halted.msg, /^Przeciążenie przerwaniami/, key);
    assert.ok(run.irq.overload, key);
    assert.ok(!run.ok, key);
    assert.ok(run.ins < 10e6, `${key}: stopped by the NVIC model after ${run.ins} instructions, not at the 40 M limit`);
    const t = tim2(run);
    // the cause: the ISR body alone is longer than the period (48 MHz / 200 kHz = 240 cycles), so every return finds
    // the next request pending and chains into it; half of the requests are lost
    assert.ok(
      t.durMin > period && t.durMin === t.durMax,
      `${key}: ISR ${t.durMin}–${t.durMax} cycles, period ${period}`,
    );
    assert.ok(run.irq.overhead.tails >= CL.NVIC.STARVED_CHAIN, key);
    assert.ok(t.lost > t.n * 0.4, `${key}: ${t.lost} of ${t.pends} requests lost`);
    // SysTick (priority 15, lower than TIM2) never gets the CPU either
    const st = run.irq.list.find((x) => x.name === 'SysTick_Handler');
    assert.equal(st.n, 0, key);
    assert.ok(run.irq.load > 0.99, key);
    // the benchmark never ended: no measurement
    assert.equal(run.benches.length, 0, key);
  }
});

test('irq example: variant B on M0 and variant A on M4/M7 fit in the period', () => {
  for (const [key, core] of [
    ['B|m0_O2', M0],
    ['B|m0_O3_lto', M0],
    ['A|O2', CL.Timing.CORES.m4],
    ['A|m7_O2', CL.Timing.CORES.m7],
  ]) {
    const run = CL.Machine.run(irqDemo(key), { core, maxIns: 40e6, irq: exampleIrq(core) });
    assert.ok(run.ok, `${key}: ${run.halted.msg || run.halted.kind}`);
    assert.ok(!run.irq.overload, key);
    assert.ok(tim2(run).n > 0, key);
    assert.equal(run.benches.length, 1, key);
  }
});

test('overload with a count-limited source is not stopped early: the program resumes when the source ends', () => {
  // the same overloading rate, but only 2 × STARVED_CHAIN + 4000 requests: about STARVED_CHAIN + 2000 handlers run
  // back to back (every second request is lost), then Thread mode runs again and the benchmark ends
  const count = 2 * CL.NVIC.STARVED_CHAIN + 4000;
  const run = CL.Machine.run(irqDemo('A|m0_O2'), { core: M0, maxIns: 40e6, irq: exampleIrq(M0, { count }) });
  assert.ok(run.ok, run.halted.msg || run.halted.kind);
  assert.ok(!run.irq.overload);
  const t = tim2(run);
  assert.equal(t.pends, count);
  assert.ok(t.n > CL.NVIC.STARVED_CHAIN, `${t.n} handlers, longer than the early-stop chain`);
  assert.equal(run.benches.length, 1);
});

test('instruction limit with light interrupts is a plain limit, not an overload', () => {
  const core = CL.Timing.CORES.m4;
  const irq = { window: 'all', sources: [{ handler: 'TIM2_IRQHandler', period: 400, prio: 1 }] };
  const run = CL.Machine.run(irqDemo('B|O2'), { core, maxIns: 20000, irq });
  assert.equal(run.halted.kind, 'limit');
  assert.match(run.halted.msg, /limit symulacji/);
  assert.ok(tim2(run).n > 10, 'interrupts were taken');
  assert.ok(run.irq.load < 0.5, `load ${run.irq.load}`);
  assert.ok(!run.irq.overload);
});

const HAVE_LLD = HAVE_LLVM_MC && spawnSync('ld.lld', ['--version'], { stdio: 'ignore' }).status === 0;

test(
  'a handler that pends itself in software chains without an early stop (only source interrupts count)',
  { skip: !HAVE_LLD && 'llvm-mc or ld.lld not available' },
  () => {
    const n = CL.NVIC.STARVED_CHAIN + 5000;
    // IRQ0 (exception 16) pends itself n times through NVIC_ISPR0, then Thread mode exits (BKPT 0)
    const asm = `.syntax unified
.thumb
.section .isr_vector,"a"
.word 0x20001000
.word _start
.rept 14
.word 0
.endr
.word irq0_handler
.text
.global _start
.type _start,%function
_start:
  ldr r0, =0xE000E100
  movs r1, #1
  str r1, [r0]
  ldr r0, =0xE000E200
  str r1, [r0]
  nop
  bkpt #0
.size _start, .-_start
.type irq0_handler,%function
irq0_handler:
  ldr r0, =0x20000100
  ldr r1, [r0]
  adds r1, #1
  str r1, [r0]
  ldr r2, =${n}
  cmp r1, r2
  bhs 1f
  ldr r0, =0xE000E200
  movs r1, #1
  str r1, [r0]
1:
  bx lr
  .ltorg
.size irq0_handler, .-irq0_handler
`;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-irq-'));
    const file = (x) => path.join(dir, x);
    fs.writeFileSync(file('a.s'), asm);
    fs.writeFileSync(
      file('a.ld'),
      'SECTIONS { . = 0x08000000; .isr_vector : { KEEP(*(.isr_vector)) } .text : { *(.text*) } }',
    );
    execFileSync('llvm-mc', ['-triple=thumbv7em-none-eabi', '-filetype=obj', '-o', file('a.o'), file('a.s')]);
    execFileSync('ld.lld', ['-T', file('a.ld'), '-e', '_start', '-o', file('a.elf'), file('a.o')]);
    const elf = CL.ELF.parseELF(fs.readFileSync(file('a.elf')));
    fs.rmSync(dir, { recursive: true, force: true });
    // a periodic source that never fires inside the run keeps NVIC's "sources fire forever" condition true, so only
    // the source/software distinction prevents the early stop
    const irq = { window: 'all', sources: [{ num: 17, period: 1e9, prio: 2 }] };
    const run = CL.Machine.run(elf, { core: CL.Timing.CORES.m4, maxIns: 5e6, irq });
    assert.equal(run.halted.kind, 'exit', run.halted.msg);
    assert.ok(!run.irq.overload);
    const h = run.irq.list.find((x) => x.num === 16);
    assert.equal(h.n, n);
    assert.equal(h.tail, n - 1, 'every software pend chained into the next handler');
  },
);
