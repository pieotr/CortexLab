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

// ---- exception timing (TRM M3 100165 / M4 100166 3.9.2, TRM M3 r2p0 DDI0337G ch. 5, Armv7-M ARM B1.5.11-12,
// AN298): entry, return, tail-chaining, late arrival, pop pre-emption, lazy FP stacking --------------------------

const skipMc = !HAVE_LLVM_MC && 'llvm-mc not available';
const { assemble } = require('./helpers.js');
const VT = 0x20000000;
/**
 * Runs Thread code at 0x08000000 (handlers placed with .org; vectors: {exception: code offset}) with simulated
 * sources until BKPT; returns the CPU, the NVIC model and its timeline (one [t0, t1, exception, kind] per event).
 */
function irqRig(asm, vectors, coreId, sources, setup) {
  const list = assemble(asm, coreId === 'm3' ? 'v7m' : 'v7em');
  const bytes = [];
  for (const i of list) {
    if (i.size === 4) bytes.push((i.raw >>> 16) & 255, (i.raw >>> 24) & 255, i.raw & 255, (i.raw >>> 8) & 255);
    else bytes.push(i.raw & 255, (i.raw >>> 8) & 255);
  }
  const mem = new CL.Thumb.Memory();
  mem.add(0x08000000, 0x2000, 'flash', false);
  mem.add(0x20000000, 0x10000, 'ram', false);
  mem.load(0x08000000, Uint8Array.from(bytes));
  const c = new CL.Thumb.CPU(mem);
  const timer = new CL.Timing.Timer({ id: coreId });
  c.timer = timer;
  if (!timer.p.mve) c.noMve();
  const exc = new CL.NVIC.Exc(c, timer, { nIrq: 32, vtor: VT, window: 'all' });
  c.exc = exc;
  mem.sysRead = (a) => {
    const v = exc.read(a);
    return v === null ? 0 : v;
  };
  mem.sysWrite = (a, v, size) => exc.write(a, v, size);
  for (const [n, off] of Object.entries(vectors)) mem.w32(VT + 4 * n, (0x08000000 + off) | 1);
  if (setup) setup(exc);
  for (const s of sources) exc.addSource(Object.assign({ period: 1e6, count: 1 }, s));
  c.pc = 0x08000000;
  c.r[13] = 0x20008000;
  c.run(20000);
  assert.equal(c.halted && c.halted.kind, 'bkpt', JSON.stringify(c.halted));
  const ev = (kind, num) => exc.timeline.filter((e) => e[3] === kind && (num === undefined || e[2] === num));
  return { c, exc, timer, ev, stat: (num) => exc.stats.get(num) };
}
const THREAD = (pre = '') => `${pre}\n.rept 400\nnop\n.endr\nbkpt #1\n`;
const cost = (e) => e[1] - e[0];

test('return from an interrupt: M3 12, M4 10 cycles; tail-chaining 6 (TRM 3.9.2)', { skip: skipMc }, () => {
  for (const [core, exit] of [
    ['m3', 12],
    ['m4', 10],
  ]) {
    const r = irqRig(`${THREAD()}.org 0x400\nbx lr\n`, { 16: 0x400, 17: 0x400 }, core, [
      { num: 16, first: 100, prio: 1 },
      { num: 17, first: 105, prio: 2 },
    ]);
    assert.deepEqual(r.ev('entry').map(cost), [12], `${core}: one entry`);
    assert.deepEqual(r.ev('tail').map(cost), [6], `${core}: IRQ1 pending at the return of IRQ0: tail-chain`);
    assert.deepEqual(r.ev('exit').map(cost), [exit], `${core}: return`);
    assert.equal(r.exc.report(r.timer.now()).overhead.total, r.timer.irqCycles);
  }
  assert.equal(CL.Timing.provenance('m4', 'irqExit').key, 'trm');
  assert.equal(CL.Timing.provenance('m3', 'irqExit').key, 'trm');
  assert.equal(CL.Timing.provenance('m0', 'irqExit').key, 'model');
});

test(
  'FP context: entry 29 without lazy stacking, return 27, lazy save 17 (TRM M4 3.9.2, AN298)',
  { skip: skipMc },
  () => {
    const asm = `${THREAD('vmov s0, r0')}.org 0x400\nvadd.f32 s1, s1, s1\nbx lr\n`;
    const lazy = irqRig(asm, { 16: 0x400 }, 'm4', [{ num: 16, first: 100, prio: 1 }]);
    assert.deepEqual(
      ['entry', 'lazy', 'exit'].map((k) => lazy.ev(k).map(cost).join()),
      ['12', '17', '27'],
      'LSPEN = 1 (default): stacking of S0-S15, FPSCR at the first FP instruction of the handler',
    );
    // LSPEN = 0, ASPEN = 1: the FP context is stacked at entry
    const eager = irqRig(asm, { 16: 0x400 }, 'm4', [{ num: 16, first: 100, prio: 1 }], (exc) =>
      exc.write(0xe000ef34, 0x80000000),
    );
    assert.deepEqual(
      ['entry', 'lazy', 'exit'].map((k) => eager.ev(k).map(cost).join()),
      ['29', '', '27'],
    );
    // the overhead counts the FP stacking once (it was added to both the entry and the FPU share)
    const ov = eager.exc.report(eager.timer.now()).overhead;
    assert.deepEqual([ov.entry, ov.exit, ov.lazy, ov.total], [12, 10, 34, 56]);
    assert.equal(ov.total, eager.timer.irqCycles);
  },
);

test(
  'late arrival: a higher priority interrupt during the stacking uses the same entry (Armv7-M ARM B1.5.11)',
  { skip: skipMc },
  () => {
    for (const [at, start] of [
      [105, 112], // stacking ends at 112
      [110, 116], // vector fetch and refill irqTail = 6 cycles after it arrived (model)
    ]) {
      const r = irqRig(`${THREAD()}.org 0x400\nbx lr\n.org 0x420\nbx lr\n`, { 16: 0x400, 17: 0x420 }, 'm4', [
        { num: 16, first: 100, prio: 2 },
        { num: 17, first: at, prio: 1 },
      ]);
      assert.deepEqual(
        r.ev('entry').map((e) => [e[0], e[1], e[2]]),
        [[100, start, 17]],
        `IRQ1 at ${at}: one stacking`,
      );
      assert.equal(r.exc.over.late, 1);
      assert.equal(r.stat(17).lat[2], start - at, 'latency of the late-arriving interrupt');
      assert.equal(r.stat(17).nested, 0, 'not a nested preemption');
      assert.equal(r.ev('tail', 16).length, 1, 'the original interrupt is tail-chained after it');
      assert.equal(r.ev('exit').length, 1);
    }
  },
);

test(
  'pop pre-emption: an interrupt during the unstacking is tail-chained (TRM M3 r2p0 5.8.1)',
  { skip: skipMc },
  () => {
    const run = (at) =>
      irqRig(`${THREAD()}.org 0x400\nbx lr\n.org 0x420\nbx lr\n`, { 16: 0x400, 17: 0x420 }, 'm4', [
        { num: 16, first: 100, prio: 1 },
        { num: 17, first: at, prio: 1 },
      ]);
    // IRQ0: entry 100-112, BX LR 112-114, return 114-124 (M4: 10)
    const p = run(118);
    assert.deepEqual(
      p.ev('tail').map((e) => [e[0], e[1], e[2]]),
      [[114, 124, 17]],
      '4 cycles of unstacking + 6',
    );
    assert.equal(p.exc.over.popPre, 1);
    assert.equal(p.stat(17).lat[2], 6);
    assert.equal(p.ev('exit').length, 1, 'one return (from IRQ1)');
    const q = run(124);
    assert.equal(q.exc.over.popPre, 0, 'arrives when the return has ended: a new entry');
    assert.deepEqual(
      q.ev('entry').map((e) => e[0]),
      [100, 124],
    );
  },
);

test(
  'lazy FP stacking from a preempting handler; tail-chaining clears CONTROL.FPCA (AN298, Armv7-M ARM B1.5.12)',
  { skip: skipMc },
  () => {
    // Thread uses the FPU; IRQ0 does not, IRQ1 preempts it and executes VADD: S0-S15 and FPSCR of Thread go to the
    // space reserved in the frame of IRQ0 (LSPACT), so the return from IRQ0 restores them (27 cycles)
    const r = irqRig(
      `${THREAD('vmov s0, r0')}.org 0x400\n.rept 30\nnop\n.endr\nbx lr\n.org 0x480\nvadd.f32 s1, s1, s1\nbx lr\n`,
      { 16: 0x400, 17: 0x480 },
      'm4',
      [
        { num: 16, first: 100, prio: 2 },
        { num: 17, first: 130, prio: 1 },
      ],
    );
    assert.deepEqual(r.ev('lazy').map(cost), [17]);
    assert.deepEqual(r.ev('exit', 17).map(cost), [10], 'IRQ1: basic frame');
    assert.deepEqual(r.ev('exit', 16).map(cost), [27], 'IRQ0: FP context restored');
    // a handler that used the FPU tail-chains into one that reads CONTROL: FPCA = 0 there
    const t = irqRig(
      `${THREAD()}.org 0x400\nvadd.f32 s1, s1, s1\nbx lr\n.org 0x420\nmrs r8, control\nbkpt #2\n`,
      { 16: 0x400, 17: 0x420 },
      'm4',
      [
        { num: 16, first: 100, prio: 1 },
        { num: 17, first: 105, prio: 2 },
      ],
    );
    assert.equal(t.c.halted.imm, 2);
    assert.equal(t.c.r[8] & 4, 0, 'CONTROL.FPCA');
  },
);
