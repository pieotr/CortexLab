'use strict';
// Runs every precompiled demo build in the emulator: programs must halt normally, unit tests must
// pass (except the intentional -flto trap) and all builds of an example must agree on the results.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync, spawnSync } = require('child_process');
const { CL, load, HAVE_LLVM_MC, assemble } = require('./helpers.js');

load(['demo_data.js']);

function parse(b64) {
  return CL.ELF.parseELF(zlib.gunzipSync(Buffer.from(b64, 'base64')));
}

/** The -flto example deliberately breaks variant A under LTO (variable written only "from outside"). */
function expectedFailure(example, key) {
  const [variant, config] = key.split('|');
  return example === 'lto' && variant === 'A' && /lto/i.test(config);
}

function close(a, b, type) {
  if (type !== 'f32' && type !== 'f64') return a === b;
  if (Number.isNaN(a) && Number.isNaN(b)) return true;
  return Math.abs(a - b) <= 1e-3 * Math.max(1, Math.abs(b));
}

for (const [example, data] of Object.entries(CL.DEMO.examples)) {
  test(`demo: ${example}`, () => {
    let reference = null;
    for (const [key, b64] of Object.entries(data.builds)) {
      const core = (key.split('|')[1].match(/^(m0p|m0|m33|m3|m4|m55|m7)(?=_|$)/) || [])[1] || 'm4';
      const run = CL.Machine.run(parse(b64), { maxIns: 40e6, core: { id: core } });
      assert.ok(run.ok, `${key}: halted with ${JSON.stringify(run.halted)}`);
      const failed = run.tests.filter((t) => !t.pass).map((t) => t.name);
      if (expectedFailure(example, key)) {
        assert.ok(failed.length > 0, `${key}: the LTO trap should make a test fail`);
        continue;
      }
      assert.deepEqual(failed, [], `${key}: failing unit tests`);
      if (!reference) {
        reference = run.outputs;
        continue;
      }
      for (const out of run.outputs) {
        const ref = reference.find((o) => o.name === out.name);
        if (!ref) continue;
        assert.equal(out.values.length, ref.values.length, `${key}: ${out.name} length`);
        out.values.forEach((v, i) =>
          assert.ok(close(v, ref.values[i], out.type), `${key}: ${out.name}[${i}] = ${v}, ref ${ref.values[i]}`),
        );
      }
    }
  });
}

// ---------------------------------------------------------------- benchmark windows (harness protocol)

/** Runs `elf` and records the address of every executed instruction (independent of the timing model). */
function runRecording(elf, opts) {
  const pcs = [];
  const step = CL.Thumb.CPU.prototype.step;
  CL.Thumb.CPU.prototype.step = function () {
    pcs.push(this.pc);
    return step.call(this);
  };
  try {
    return { run: CL.Machine.run(elf, opts), pcs };
  } finally {
    CL.Thumb.CPU.prototype.step = step;
  }
}

/** Instructions strictly between BKPT 0x10 and 0x11, and of the call to the function named like the benchmark:
 *  from its first instruction until the return address of the calling instruction (counted from the PC stream). */
function countWindows(elf, pcs, name) {
  const mem = CL.Machine.buildMemory(elf).mem;
  CL.Machine.loadSegments(elf, mem, false);
  const entries = new Set(
    elf.funcs.filter((f) => [f.name, ...(f.aliases || [])].some((n) => CL.ELF.baseName(n) === name)).map((f) => f.addr),
  );
  const out = [];
  let win = null,
    ret = -1,
    n = 0;
  pcs.forEach((pc, k) => {
    const hw = mem.r16(pc),
      bk = (hw & 0xff00) === 0xbe00 ? hw & 0xff : -1;
    if (bk === 0x10) return (win = { window: 0, call: null });
    if (bk === 0x11 && win) return (out.push(win), (win = null));
    if (!win || bk >= 0) return;
    win.window++;
    if (ret < 0 && entries.has(pc)) {
      const prev = pcs[k - 1];
      ret = prev + (mem.r16(prev) >>> 11 >= 0x1d ? 4 : 2);
      n = 0;
    }
    if (ret >= 0) {
      if (pc === ret) {
        win.call = (win.call || 0) + n;
        ret = -1;
      } else n++;
    }
  });
  return out;
}

/** Totals that must add up for every benchmark entry. */
function checkSums(b, what) {
  const prof = b.profile.reduce((a, p) => a + p.self, 0);
  assert.equal(prof + b.irq + b.idle, b.cycles, `${what}: Σ profile + irq + idle = cycles`);
  let cyc = 0,
    n = 0;
  for (const s of b.stats.values()) {
    cyc += s.cyc;
    n += s.n;
  }
  assert.equal(cyc + b.irq + b.idle, b.cycles, `${what}: Σ stats.cyc + irq + idle = cycles`);
  assert.equal(n, b.ins, `${what}: Σ stats.n = instructions`);
  assert.equal(b.window.ins - b.overhead.ins, b.ins, `${what}: window = measured + overhead`);
}

test('benchmark windows of demo builds: instruction counts from the PC stream, scope and totals', () => {
  for (const [example, data] of Object.entries(CL.DEMO.examples)) {
    // cm_fft on M0 (35 M instructions) is left to the demo test above
    const keys = Object.keys(data.builds).filter(
      (k) => /^A\|(O2|O3_lto|m0_O2|m7_O2|m55_O3_lto)$/.test(k) && !(example === 'cm_fft' && k === 'A|m0_O2'),
    );
    for (const key of keys) {
      const core = (key.split('|')[1].match(/^(m0p|m0|m33|m3|m4|m55|m7)(?=_|$)/) || [])[1] || 'm4';
      const elf = parse(data.builds[key]);
      const { run, pcs } = runRecording(elf, { maxIns: 40e6, core: CL.Timing.CORES[core] });
      const what = `${example} ${key}`;
      assert.ok(run.ok, what);
      assert.equal(run.ins, pcs.length - run.bkpts, `${what}: program instructions without the harness BKPTs`);
      const wins = countWindows(elf, pcs, run.benches[0].name);
      assert.equal(wins.length, run.benches.length, what);
      run.benches.forEach((b, i) => {
        assert.equal(b.window.ins, wins[i].window, `${what}: instructions between the BKPT markers`);
        if (b.scope === 'call') assert.equal(b.ins, wins[i].call, `${what}: instructions of the measured call`);
        else assert.equal(wins[i].call, null, `${what}: window scope only without a call to ${b.name}`);
        checkSums(b, what);
      });
    }
  }
});

test('benchmark totals with interrupts: handlers and entry/exit costs are part of the measured call', () => {
  const data = CL.DEMO.examples.irq;
  for (const key of ['A|O2', 'B|m0_O2', 'A|m7_O2']) {
    const core = (key.split('|')[1].match(/^(m0|m7)(?=_)/) || [])[1] || 'm4';
    const run = CL.Machine.run(parse(data.builds[key]), {
      maxIns: 40e6,
      core: CL.Timing.CORES[core],
      irq: { sources: [{ handler: 'TIM2_IRQHandler', period: 900, prio: 1 }], window: 'bench' },
    });
    const b = run.benches[0];
    assert.ok(b.irq > 0 && b.irqIns > 0, `${key}: interrupts inside the benchmark`);
    assert.ok(
      b.profile.some((p) => p.name === 'TIM2_IRQHandler'),
      key,
    );
    checkSums(b, key);
  }
});

const HAVE_LLD = HAVE_LLVM_MC && spawnSync('ld.lld', ['--version'], { stdio: 'ignore' }).status === 0;
const skipLink = !HAVE_LLD && 'llvm-mc or ld.lld not available';

/** Links a bare program: vector table (SP, _start) at 0x0800_0000, code and strings in flash. */
function linkElf(asm, triple) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-elf-'));
  const file = (n) => path.join(dir, n);
  fs.writeFileSync(
    file('a.s'),
    `.syntax unified\n.thumb\n.section .isr_vector,"a"\n.word 0x20001000\n.word _start\n.text\n${asm}\n` +
      '.section .rodata\nnm_spin: .asciz "spin"\nnm_f: .asciz "f"\nnm_frag: .asciz "frag"\n',
  );
  fs.writeFileSync(
    file('a.ld'),
    'SECTIONS { . = 0x08000000; .isr_vector : { KEEP(*(.isr_vector)) } .text : { *(.text*) *(.rodata*) } }',
  );
  execFileSync('llvm-mc', ['-triple=' + triple, '-filetype=obj', '-o', file('a.o'), file('a.s')]);
  execFileSync('ld.lld', ['-T', file('a.ld'), '-e', '_start', '-o', file('a.elf'), file('a.o')]);
  const elf = CL.ELF.parseELF(fs.readFileSync(file('a.elf')));
  fs.rmSync(dir, { recursive: true, force: true });
  return elf;
}
const TRIPLE = {
  m0: 'thumbv6m-none-eabi',
  m0p: 'thumbv6m-none-eabi',
  m3: 'thumbv7m-none-eabi',
  m4: 'thumbv7em-none-eabi',
  m33: 'thumbv8m.main-none-eabi',
  m7: 'thumbv7em-none-eabi',
  m55: 'thumbv8.1m.main-none-eabi',
};
/** Harness frame: BKPT 0x10 (name), argument, call, BKPT 0x11, exit. */
const harness = (name, arg, call, fns) => `
.global _start
.type _start,%function
_start:
  movs r0, #0
  ldr r1, =${name}
  bkpt #0x10
  movs r0, #${arg}
  ${call}
  movs r0, #0
  bkpt #0x11
  bkpt #0
  .ltorg
.size _start, .-_start
${fns}`;
const spinFn = (inner) => `
.type spin,%function
spin:
1: subs r0, #1
   ${inner || ''}
   bne 1b
   bx lr
.size spin, .-spin`;

test(
  'harness BKPTs cost nothing: the measured call has exactly its own instructions and cycles',
  { skip: skipLink },
  () => {
    for (const core of Object.keys(TRIPLE)) {
      const P = CL.Timing.CORES[core];
      const elf = linkElf(harness('nm_spin', 5, 'bl spin', spinFn()), TRIPLE[core]);
      const run = CL.Machine.run(elf, { core: P, traceBench: 0 });
      const b = run.benches[0];
      assert.equal(b.scope, 'call', core);
      assert.equal(b.ins, 5 * 2 + 1, `${core}: 5 × (subs, bne) + bx lr`);
      assert.deepEqual(b.window, { cycles: b.window.cycles, ins: 14 }, `${core}: + movs, bl, movs of the harness`);
      assert.equal(run.ins, 16, `${core}: program without the 3 BKPTs`);
      assert.equal(run.bkpts, 3, core);
      // the same function run alone (empty pipeline, return to the caller) costs the same
      const alone = CL.Machine.run(elf, { core: P, call: { name: 'spin', args: [5] } });
      assert.equal(b.cycles, alone.cycles, `${core}: measured call = function alone`);
      if (!P.dual && !P.m55) {
        const T = 1 + P.branchP; // subs 1, taken bne 1 + P, last bne 1, bx lr 1 + P
        assert.equal(b.cycles, 5 + 4 * T + 1 + T, `${core}: hand-computed cycles`);
      }
      // harness trace: BKPTs never appear, entries of the harness frame are marked h
      assert.ok(!b.trace.some((e) => e.ins.mn === 'bkpt'), core);
      assert.equal(b.trace.filter((e) => !e.h).length, b.ins, core);
      assert.deepEqual(
        b.trace.filter((e) => e.h).map((e) => e.ins.mn),
        ['movs', 'bl', 'movs'],
        core,
      );
      // a harness BKPT executed inside the measured loop (here TEST_END without a test) changes nothing
      const withBk = CL.Machine.run(linkElf(harness('nm_spin', 5, 'bl spin', spinFn('bkpt #0x41')), TRIPLE[core]), {
        core: P,
      }).benches[0];
      assert.equal(withBk.cycles, b.cycles, `${core}: BKPT inside the loop costs 0 cycles`);
      assert.equal(withBk.ins, b.ins, `${core}: BKPT inside the loop is not counted`);
    }
  },
);

test('benchmark without a call to the named function measures the whole window', { skip: skipLink }, () => {
  const elf = linkElf(harness('nm_frag', 5, 'bl spin', spinFn()), TRIPLE.m4);
  const b = CL.Machine.run(elf, { core: CL.Timing.CORES.m4 }).benches[0];
  assert.equal(b.scope, 'window');
  assert.equal(b.ins, 14);
  assert.deepEqual(b.overhead, { cycles: 0, ins: 0 });
  checkSums(b, 'frag');
});

test(
  'a call that never returns to its BL (Thumb-1 switch helper) does not stretch the measured call',
  { skip: skipLink },
  () => {
    // f calls `helper`, which jumps back into f past the return address (like __gnu_thumb1_case_uqi), then f returns
    const fns = `
.type f,%function
f:
  push {lr}
  bl helper
  nop
cont:
  movs r0, #7
  pop {pc}
.size f, .-f
.type helper,%function
helper:
  ldr r1, =cont + 1
  bx r1
  .ltorg
.size helper, .-helper`;
    for (const core of ['m0', 'm4']) {
      const run = CL.Machine.run(linkElf(harness('nm_f', 2, 'bl f', fns), TRIPLE[core]), {
        core: CL.Timing.CORES[core],
      });
      const b = run.benches[0];
      assert.equal(b.scope, 'call', core);
      assert.equal(b.ins, 6, `${core}: push, bl, ldr, bx, movs, pop`);
      assert.equal(b.overhead.ins, 3, `${core}: movs, bl and movs of the harness`);
      checkSums(b, core);
      const f = run.funcs.find((x) => x.name === 'f');
      assert.equal(f.calls, 1, core);
      assert.ok(f.incl > 0 && f.incl <= b.cycles, `${core}: inclusive time of f ends at its return`);
    }
  },
);

// ---- exceptions (nvic.js) against the Armv7-M / Armv8-M ARM pseudocode: PushStack, ExceptionTaken,
// ExceptionReturn, PopStack, ExecutionPriority. No QEMU reference here (linux-user has no NVIC).

const skipAsm = !HAVE_LLVM_MC && 'llvm-mc not available';
const VT = 0x20000000;

/** Runs `asm` (code at 0x08000000, handlers placed with .org) until a BKPT; vectors: {exception: code offset}. */
function irqMachine(asm, vectors, opts = {}) {
  const list = assemble(asm, 'v81m');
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
  const timer = new CL.Timing.Timer({ id: opts.core || 'm4' });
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
  c.pc = 0x08000000;
  c.r[13] = opts.sp || 0x20008000;
  const addr = (mn) => list.find((i) => i.mn === mn).addr;
  const go = () => {
    c.halted = null;
    c.run(5000);
    assert.equal(c.halted.kind, 'bkpt', JSON.stringify(c.halted));
    return c.halted.imm;
  };
  return { c, mem, exc, list, addr, go };
}
// pends IRQ n (exception 16 + n) through NVIC_ISER0 / NVIC_ISPR0
// (MOV, not MOVS: the flags of the interrupted code stay as they are)
const PEND = (n) => `ldr r6, =0xe000e100\nmov r7, #${1 << n}\nstr r7, [r6]\nldr r6, =0xe000e200\nstr r7, [r6]`;

test(
  'exception entry: 8-word frame, 8-byte alignment (xPSR bit 9), EXC_RETURN, return restores state',
  { skip: skipAsm },
  () => {
    const m = irqMachine(
      `movs r0, #10\nmovs r1, #11\nmovs r2, #12\nmovs r3, #13\nmov r12, r3\nmovs r4, #0\nsubs r4, #1\n${PEND(0)}\nnop\nbkpt #1\n.ltorg\n` +
        '.org 0x100\nmovs r0, #0\nmovs r1, #0\nmovs r2, #0\nmovs r3, #0\nadds r0, #0\nbkpt #2\nbx lr',
      { 16: 0x100 },
      { sp: 0x20007ffc },
    );
    const { c, mem } = m;
    c.r[14] = 0x08000abc;
    assert.equal(m.go(), 2);
    // PushStack: SP<2> = 1 -> frame 0x20 + 4 bytes of padding, xPSR<9> records it
    assert.equal(c.r[13], 0x20007ffc - 0x24);
    const f = Array.from({ length: 8 }, (_, i) => mem.r32(c.r[13] + 4 * i));
    const ret = m.list.find((i) => i.mn === 'nop').addr;
    assert.deepEqual(f.slice(0, 7), [10, 11, 12, 13, 13, 0x08000abc, ret]);
    assert.equal(f[7] >>> 24, 0x81, 'N flag (from subs) and EPSR.T');
    assert.equal((f[7] >>> 9) & 1, 1, 'stack realignment bit');
    assert.equal(f[7] & 0x1ff, 0, 'IPSR of the interrupted thread');
    assert.equal(c.r[14], 0xfffffff9, 'Thread mode, main stack, no FP context');
    assert.equal(c.ipsr, 16);
    assert.equal(m.go(), 1);
    assert.equal(c.r[13], 0x20007ffc, 'SP restored with the padding');
    assert.deepEqual([c.r[0], c.r[1], c.r[2], c.r[3], c.r[12]], [10, 11, 12, 13, 13]);
    assert.deepEqual([c.N, c.Z, c.ipsr], [1, 0, 0], 'APSR from the frame');
  },
);

test(
  'exception entry with an active FP context: extended frame, EXC_RETURN 0xFFFFFFE9, FP state restored',
  { skip: skipAsm },
  () => {
    const m = irqMachine(
      `vmov s0, r0\nvmsr fpscr, r1\n${PEND(0)}\nnop\nvmov r2, s0\nvmrs r3, fpscr\nbkpt #1\n.ltorg\n` +
        '.org 0x100\nbkpt #2\nvmov s0, r4\nvmsr fpscr, r4\nbx lr',
      { 16: 0x100 },
    );
    const { c, mem } = m;
    c.r[0] = 0x3f800000;
    c.r[1] = 0x02c00000; // DN, RMode = RZ
    c.r[4] = 0;
    assert.equal(m.go(), 2);
    assert.equal(c.r[13], 0x20008000 - 0x68, 'extended frame (FType = 0)');
    assert.equal(c.r[14], 0xffffffe9);
    assert.equal(mem.r32(c.r[13] + 0x20), 0x3f800000, 'S0 at 0x20');
    assert.equal(mem.r32(c.r[13] + 0x60), 0x02c00000, 'FPSCR at 0x60');
    assert.equal(c.fpca, 0, 'CONTROL.FPCA cleared in the handler');
    assert.equal(m.go(), 1);
    assert.deepEqual([c.r[2], c.r[3], c.fpca], [0x3f800000, 0x02c00000, 1]);
  },
);

test('Armv8.1-M: VPR is stacked at 0x64 of the extended frame and restored', { skip: skipAsm }, () => {
  const m = irqMachine(
    `vmov s0, r0\nvmsr p0, r1\n${PEND(0)}\nnop\nvmrs r2, p0\nbkpt #1\n.ltorg\n` +
      '.org 0x100\nbkpt #2\nvmsr p0, r4\nbx lr',
    { 16: 0x100 },
    { core: 'm55' },
  );
  const { c, mem } = m;
  c.r[1] = 0x1234;
  c.r[4] = 0xffff;
  assert.equal(m.go(), 2);
  assert.equal(mem.r32(c.r[13] + 0x64), 0x1234);
  assert.equal(m.go(), 1);
  assert.equal(c.r[2], 0x1234);
});

test(
  'process stack: frame on PSP, handler on MSP, EXC_RETURN 0xFFFFFFFD, CONTROL.SPSEL restored',
  { skip: skipAsm },
  () => {
    const m = irqMachine(
      'ldr r0, =0x20004000\nmsr psp, r0\nmovs r0, #2\nmsr control, r0\nisb\nmovs r1, #42\npush {r1}\n' +
        `${PEND(0)}\nnop\nmrs r2, msp\nmrs r3, psp\nmrs r4, control\nbkpt #1\n.ltorg\n` +
        '.org 0x100\nmrs r8, psp\nmrs r9, control\nbkpt #2\nbx lr',
      { 16: 0x100 },
    );
    const { c, mem } = m;
    assert.equal(m.go(), 2);
    assert.equal(c.r[13], 0x20008000, 'handler runs on SP_main');
    assert.equal(c.r[8], 0x20004000 - 4 - 0x24, 'frame (realigned) below the pushed word on SP_process');
    assert.equal(mem.r32(c.r[8] + 0x24), 42);
    assert.equal(c.r[9], 0, 'CONTROL.SPSEL = 0 in Handler mode');
    assert.equal(c.r[14], 0xfffffffd);
    assert.equal(m.go(), 1);
    assert.deepEqual([c.r[13], c.r[2], c.r[3], c.r[4]], [0x20004000 - 4, 0x20008000, 0x20004000 - 4, 2]);
  },
);

test('EXC_RETURN selects the stack to unstack from (PendSV-style context switch)', { skip: skipAsm }, () => {
  // the handler points PSP at a hand-made frame of another "task" and returns to it
  const m = irqMachine(
    `${PEND(0)}\nnop\nbkpt #1\n.ltorg\n.org 0x80\nbkpt #3\n` +
      '.org 0x100\nldr r0, =0x20004000\nmsr psp, r0\nldr r0, =0xfffffffd\nbx r0\n.ltorg',
    { 16: 0x100 },
  );
  const { c, mem } = m;
  const frame = [7, 0, 0, 0, 0, 0, 0x08000080, 0x01000000];
  frame.forEach((w, i) => mem.w32(0x20004000 + 4 * i, w));
  assert.equal(m.go(), 3);
  assert.deepEqual([c.r[0], c.r[13], c.control & 2, c.ipsr], [7, 0x20004020, 2, 0]);
  assert.equal(c.mrs(8), 0x20008000 - 0x20, 'the interrupted frame stays on the main stack');
});

test('invalid EXC_RETURN is a UsageFault (INVPC)', { skip: skipAsm }, () => {
  const m = irqMachine(`${PEND(0)}\nnop\nbkpt #1\n.ltorg\n.org 0x100\nldr r0, =0xfffffff1\nbx r0\n.ltorg`, {
    16: 0x100,
  });
  m.c.run(5000);
  assert.match(m.c.halted.msg, /INVPC/, 'return to Handler mode with no other active exception');
});

test('priorities: preemption by group priority (AIRCR.PRIGROUP), BASEPRI, tail-chaining', { skip: skipAsm }, () => {
  // IRQ0 (priority 0x40) pends IRQ1 (0x20) and records whether IRQ1 ran before it continued
  const src = (aircr, basepri) =>
    `ldr r0, =0xe000ed0c\nldr r1, =${aircr}\nstr r1, [r0]\nldr r0, =0xe000e400\nldr r1, =0x2040\nstr r1, [r0]\n` +
    `movs r5, #0\nmovs r1, #${basepri}\nmsr basepri, r1\n${PEND(0)}\nnop\nldr r0, =0xe000ed0c\nldr r1, [r0]\nbkpt #1\n.ltorg\n` +
    `.org 0x100\n${PEND(1)}\nnop\nmov r4, r5\nbx lr\n.ltorg\n` +
    '.org 0x180\nadds r5, #1\nmov r9, lr\nmov r10, sp\nbx lr';
  const run = (aircr, basepri = 0) => {
    const m = irqMachine(src(aircr, basepri), { 16: 0x100, 17: 0x180 });
    m.go();
    return m.c;
  };
  const a = run(0x05fa0000);
  assert.deepEqual([a.r[4], a.r[5]], [1, 1], 'PRIGROUP 0: 0x20 preempts 0x40');
  assert.equal(a.r[9], 0xfffffff1, 'nested: EXC_RETURN to Handler mode');
  const b = run(0x05fa0600);
  assert.deepEqual([b.r[4], b.r[5]], [0, 1], 'PRIGROUP 6: same group priority, IRQ1 waits');
  assert.equal(b.r[1] >>> 0, 0xfa050600, 'AIRCR reads back PRIGROUP');
  assert.deepEqual([b.r[9], b.r[10]], [0xfffffff9, 0x20008000 - 0x20], 'tail-chained: no new frame');
  const k = run(0x05fa0000, 0x20);
  assert.deepEqual([k.r[4], k.r[5]], [0, 0], 'BASEPRI = 0x20 masks both');
  const w = run(0x00000600);
  assert.equal(w.r[4], 1, 'AIRCR write without VECTKEY is ignored');
});
