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
  // as Machine.run: the core's instruction set, CCR and FPDSCR
  c.isa = CL.Thumb.isaOf(timer.p);
  c.resetCcr();
  const exc = new CL.NVIC.Exc(c, timer, { nIrq: 32, vtor: VT, window: 'all' });
  c.exc = exc;
  mem.sysRead = (a) => {
    const v = exc.read(a);
    return v !== null ? v : a === 0xe000ed14 ? c.ccr : a === 0xe000ef3c ? c.fpdscr : 0;
  };
  mem.sysWrite = (a, v, size) => {
    if (exc.write(a, v, size)) return;
    if (a === 0xe000ed14) c.writeCcr(v);
    else if (a === 0xe000ef3c) c.writeFpdscr(v);
  };
  for (const [n, off] of Object.entries(vectors)) mem.w32(VT + 4 * n, (0x08000000 + off) | 1);
  c.pc = 0x08000000;
  c.r[13] = opts.sp || 0x20008000;
  const addr = (mn) => list.find((i) => i.mn === mn).addr;
  const go = () => {
    c.halted = null;
    c.run(opts.steps || 5000);
    assert.equal(c.halted.kind, 'bkpt', JSON.stringify(c.halted));
    return c.halted.imm;
  };
  return { c, mem, exc, list, addr, go };
}
// pends IRQ n (exception 16 + n) through NVIC_ISER0 / NVIC_ISPR0
// (MOV, not MOVS: the flags of the interrupted code stay as they are)
const PEND = (n) => `ldr r6, =0xe000e100\nmov r7, #${1 << n}\nstr r7, [r6]\nldr r6, =0xe000e200\nstr r7, [r6]`;
// the same with 16-bit instructions only (Armv6-M; MOVS changes the flags)
const PEND16 = (n) => `ldr r6, =0xe000e100\nmovs r7, #${1 << n}\nstr r7, [r6]\nldr r6, =0xe000e200\nstr r7, [r6]`;

test(
  'exception entry: 8-word frame, 8-byte alignment (xPSR bit 9), EXC_RETURN, return restores state',
  { skip: skipAsm },
  () => {
    const m = irqMachine(
      `movs r0, #10\nmovs r1, #11\nmovs r2, #12\nmovs r3, #13\nmov r12, r3\nmovs r4, #0\nsubs r4, #1\n${PEND(0)}\ndsb\nisb\nnop\nbkpt #1\n.ltorg\n` +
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
    // M4: the write to ISPR takes effect 2 cycles after the STR (ppbPend, measured on the G474), during the DSB that
    // waits for it; the entry follows the DSB (the architecture allows it before the ISB or the instruction after it)
    const ret = m.list.find((i) => i.mn === 'isb').addr;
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
  // IRQ0 (priority 0x40) pends IRQ1 (0x20) and records whether IRQ1 ran before it continued; the pend takes effect by
  // the end of the DSB, and the handler does not end within the next two instructions (retLook would tail-chain it)
  const src = (aircr, basepri) =>
    `ldr r0, =0xe000ed0c\nldr r1, =${aircr}\nstr r1, [r0]\nldr r0, =0xe000e400\nldr r1, =0x2040\nstr r1, [r0]\n` +
    `movs r5, #0\nmovs r1, #${basepri}\nmsr basepri, r1\n${PEND(0)}\nnop\nldr r0, =0xe000ed0c\nldr r1, [r0]\nbkpt #1\n.ltorg\n` +
    `.org 0x100\n${PEND(1)}\ndsb\nisb\nmov r4, r5\nnop\nnop\nbx lr\n.ltorg\n` +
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

// ---- interworking, fault traps, privilege, FP context (Armv7-M A2.3.1, B1.5, B3.2.8, B5.2; Armv8-M pseudocode)

test(
  'BX, BLX, POP, LDM and LDR to an even address: INVSTATE (UsageFault, HardFault on Armv6-M)',
  { skip: skipAsm },
  () => {
    const run = (asm, core, target = '0x08000080') => {
      const m = irqMachine(`ldr r1, =${target}\nmov r2, r1\n${asm}\nbkpt #1\n.ltorg\n.org 0x80\nbkpt #2`, {}, { core });
      m.c.run(100);
      return m;
    };
    const forms = [
      'bx r1',
      'blx r1',
      'push {r1}\npop {pc}',
      'push {r1, r2}\nldmia.w sp!, {r3, pc}',
      'push {r1}\nldr pc, [sp], #4',
    ];
    for (const asm of forms) {
      const m = run(asm, 'm4');
      assert.equal(m.c.halted.kind, 'fault', asm);
      assert.match(m.c.halted.msg, /^UsageFault \(INVSTATE\): skok pod adres 0x8000080 /, asm);
      const br = m.list.find((i) => /^(bx|blx|pop|ldm|ldr)/.test(i.mn) && i.br);
      assert.equal(m.c.halted.pc, br.addr, `${asm}: reported at the branch`);
      assert.equal(run(asm, 'm4', '0x08000081').c.halted.imm, 2, `${asm}: bit 0 = 1 is a Thumb address`);
    }
    assert.match(run('bx r1', 'm0').c.halted.msg, /^HardFault: skok pod adres/);
    assert.match(run('push {r1}\npop {pc}', 'm0').c.halted.msg, /^HardFault: /);
  },
);

test('Armv8-M EXC_RETURN without the Security Extension: S = 0, DCRS = 1, ES = 0', { skip: skipAsm }, () => {
  const lr = (core, pre = '', psp = false) => {
    const sp = psp ? 'ldr r0, =0x20004000\nmsr psp, r0\nmovs r0, #2\nmsr control, r0\nisb\n' : '';
    const m = irqMachine(
      `${sp}${pre}\n${PEND16(0)}\nnop\nbkpt #1\n.ltorg\n.org 0x100\nmov r9, lr\nbx lr`,
      { 16: 0x100 },
      {
        core,
      },
    );
    assert.equal(m.go(), 1, core);
    return m.c.r[9] >>> 0;
  };
  assert.equal(lr('m33'), 0xffffffb8, 'Thread mode, main stack');
  assert.equal(lr('m33', '', true), 0xffffffbc, 'Thread mode, process stack');
  assert.equal(lr('m33', 'vmov s0, r0'), 0xffffffa8, 'FP context (FType = 0)');
  assert.equal(lr('m55', 'vmov s0, r0', true), 0xffffffac);
  assert.equal(lr('m4'), 0xfffffff9, 'Armv7-M keeps 0xFFFFFFF9');
  assert.equal(lr('m0'), 0xfffffff9);
  // nested: Handler mode
  const m = irqMachine(
    `ldr r0, =0xe000e400\nldr r1, =0x2040\nstr r1, [r0]\n${PEND(0)}\nnop\nbkpt #1\n.ltorg\n` +
      `.org 0x100\n${PEND(1)}\ndsb\nisb\nnop\nnop\nbx lr\n.ltorg\n.org 0x180\nmov r9, lr\nbx lr`,
    { 16: 0x100, 17: 0x180 },
    { core: 'm33' },
  );
  assert.equal(m.go(), 1);
  assert.equal(m.c.r[9] >>> 0, 0xffffffb0);
});

test('EXC_RETURN keeps bit 0: 0xFFFFFFF8 is INVPC on Armv7-M (EXC_RETURN<3:0> = 1000)', { skip: skipAsm }, () => {
  const ret = (core, v) => {
    const m = irqMachine(
      `${PEND16(0)}\nnop\nbkpt #1\n.ltorg\n.org 0x100\nldr r0, =${v}\nbx r0\n.ltorg`,
      { 16: 0x100 },
      {
        core,
      },
    );
    m.c.run(5000);
    return m.c.halted;
  };
  assert.match(ret('m4', '0xfffffff8').msg, /^UsageFault \(INVPC\): niepoprawna wartość EXC_RETURN 0xfffffff8$/);
  assert.match(ret('m0', '0xfffffff8').msg, /^HardFault: /);
  assert.equal(ret('m4', '0xfffffff9').imm, 1);
  assert.equal(ret('m33', '0xffffffb8').imm, 1, 'Armv8-M: bit 0 is ES (0 without the Security Extension)');
});

test('exception return clears FAULTMASK; MSR/CPS set it only above priority -1', { skip: skipAsm }, () => {
  for (const core of ['m4', 'm33']) {
    const m = irqMachine(
      `${PEND(0)}\nnop\nmrs r7, faultmask\ncpsid f\nmrs r6, faultmask\nmovs r0, #0\nmsr faultmask, r0\nmrs r5, faultmask\nbkpt #1\n.ltorg\n` +
        '.org 0x100\ncpsid f\nmrs r8, faultmask\nbx lr',
      { 16: 0x100 },
      { core },
    );
    assert.equal(m.go(), 1);
    assert.deepEqual([m.c.r[8], m.c.r[7]], [1, 0], `${core}: set in the handler, cleared by its return`);
    assert.deepEqual([m.c.r[6], m.c.r[5]], [1, 0], `${core}: CPSID f in Thread mode, MSR clears it`);
  }
});

test(
  'unprivileged Thread mode: MSR and CPS are ignored, MRS of the masks reads 0 (Cortex-M0: no nPRIV)',
  { skip: skipAsm },
  () => {
    const src =
      'movs r0, #1\nmsr control, r0\nisb\nmrs r1, control\nmsr primask, r0\ncpsid i\nmrs r2, primask\n' +
      'ldr r0, =0x20001000\nmsr msp, r0\nmov r3, sp\nmovs r0, #0\nmsr control, r0\nmrs r4, control\nbkpt #1\n.ltorg';
    const m = irqMachine(src, {});
    assert.equal(m.go(), 1);
    assert.deepEqual([m.c.r[1], m.c.r[2], m.c.r[3], m.c.r[4]], [1, 0, 0x20008000, 1]);
    assert.equal(m.c.primask, 0);
    // privileged code (a handler) may clear nPRIV again
    const s = irqMachine(
      'movs r0, #1\nmsr control, r0\nsvc #0\nmrs r4, control\nbkpt #1\n.org 0x100\nmovs r0, #0\nmsr control, r0\nbx lr',
      { 11: 0x100 },
    );
    assert.equal(s.go(), 1);
    assert.equal(s.c.r[4], 0);
    const m0 = irqMachine(src, {}, { core: 'm0' });
    assert.equal(m0.go(), 1);
    assert.deepEqual([m0.c.r[1], m0.c.r[2]], [0, 1], 'CONTROL.nPRIV is RAZ/WI on Cortex-M0');
  },
);

test('CCR: DIV_0_TRP and UNALIGN_TRP trap, reset values per architecture', { skip: skipAsm }, () => {
  const run = (asm, core = 'm4') => {
    const m = irqMachine(`ldr r6, =0xe000ed14\nldr r7, [r6]\n${asm}\nbkpt #1\n.ltorg`, {}, { core });
    m.c.r[0] = 7;
    m.c.r[1] = 0;
    m.c.r[2] = 0x20000001;
    m.c.run(200);
    return m.c;
  };
  const div = 'udiv r3, r0, r1\nsdiv r4, r0, r1';
  const off = run(div);
  assert.deepEqual([off.halted.imm, off.r[3], off.r[4], off.r[7]], [1, 0, 0, 0x200], 'x / 0 = 0, STKALIGN = 1');
  const trap = run(`movs r5, #0x10\nstr r5, [r6]\n${div}`);
  assert.match(trap.halted.msg, /^UsageFault \(DIVBYZERO\): /);
  const ld = 'ldr r3, [r2]\nldrh r4, [r2]';
  assert.equal(run(ld).halted.imm, 1, 'unaligned LDR/LDRH allowed by default');
  const ua = run(`movs r5, #8\nstr r5, [r6]\n${ld}`);
  assert.match(
    ua.halted.msg,
    /^UsageFault \(UNALIGNED\): niewyrównany dostęp 4-bajtowy @0x20000001 \(CCR\.UNALIGN_TRP = 1\)/,
  );
  assert.equal(run('ldr r5, [r6]', 'm33').r[5], 0x201, 'Armv8-M: STKALIGN and bit 0 are RES1');
  const m0 = run('movs r5, #0\nstr r5, [r6]\nldr r5, [r6]\nldr r3, [r2]', 'm0');
  assert.equal(m0.r[5], 0x208, 'Armv6-M: read-only, UNALIGN_TRP reads as one');
  assert.match(m0.halted.msg, /^HardFault: niewyrównany dostęp 4-bajtowy .*ARMv6-M/);
});

test(
  'SDIV/UDIV: the time depends on the operand values, not on Rd = Rn; INT_MIN / -1 = INT_MIN',
  { skip: skipAsm },
  () => {
    // Cortex-M3/M4 TRM 3.3.1: division takes 2-12 cycles depending on the values of the operands (early termination);
    // the destination register plays no part, so `sdiv r0, r0, r1` (the dividend overwritten by the quotient) costs
    // as much as `sdiv r2, r0, r1` with the same values. Armv7-M A7.7.127: INT_MIN / -1 = 0x80000000, no fault.
    const div = (asm, a, b, rd) => {
      const m = irqMachine(`${asm}\nbkpt #1`, {});
      m.c.r[0] = a;
      m.c.r[1] = b;
      assert.equal(m.go(), 1);
      return [m.c.timer.now(), m.c.r[rd] >>> 0];
    };
    for (const op of ['sdiv', 'udiv'])
      for (const [a, b, q] of [
        [1000, 3, 333],
        [0x7fffffff, 3, 0x2aaaaaaa],
        [7, 3, 2],
      ]) {
        const own = div(`${op} r0, r0, r1`, a, b, 0);
        const other = div(`${op} r2, r0, r1`, a, b, 2);
        assert.deepEqual(own, other, `${op} ${a} / ${b}: Rd = Rn`);
        assert.equal(own[1], q, `${op} ${a} / ${b}`);
      }
    // the operands matter: a 31-bit quotient takes longer than a 1-bit one
    assert.ok(div('sdiv r0, r0, r1', 0x7fffffff, 3, 0)[0] > div('sdiv r0, r0, r1', 7, 3, 0)[0]);
    assert.equal(div('sdiv r2, r0, r1', 0x80000000, 0xffffffff, 2)[1], 0x80000000);
  },
);

test(
  'ExecuteFPCheck: a new FP context takes FPSCR from FPDSCR; FPCCR.ASPEN = 0 leaves CONTROL.FPCA alone',
  { skip: skipAsm },
  () => {
    // Thread mode: FPSCR RMode = RM; the handler's first FP instruction starts a new context with FPDSCR (RMode = RP)
    const src = (aspen) =>
      `ldr r0, =0xe000ef3c\nldr r1, =0x00400000\nstr r1, [r0]\nldr r0, =0xe000ef34\nldr r1, =${aspen}\nstr r1, [r0]\n` +
      `ldr r1, =0x00800000\nvmsr fpscr, r1\nmrs r11, control\n${PEND(0)}\nnop\nvmrs r3, fpscr\nbkpt #1\n.ltorg\n` +
      '.org 0x100\nmrs r8, control\nvmov s0, r0\nvmrs r9, fpscr\nmrs r10, control\nbx lr';
    for (const core of ['m4', 'm33', 'm55']) {
      const m = irqMachine(src(0xc0000000), { 16: 0x100 }, { core });
      assert.equal(m.go(), 1);
      const c = m.c;
      assert.deepEqual([c.r[11], c.r[8], c.r[10]], [4, 0, 4], `${core}: FPCA set by VMSR, cleared on entry, set again`);
      assert.equal((c.r[9] >>> 22) & 3, 1, `${core}: handler FPSCR.RMode from FPDSCR`);
      assert.equal((c.r[3] >>> 22) & 3, 2, `${core}: Thread FPSCR restored from the frame`);
      const n = irqMachine(src(0x40000000), { 16: 0x100 }, { core });
      assert.equal(n.go(), 1);
      assert.deepEqual([n.c.r[11], n.c.r[8], n.c.r[10]], [0, 0, 0], `${core}: ASPEN = 0: FPCA stays 0`);
      assert.equal((n.c.r[9] >>> 22) & 3, 2, `${core}: no new context, FPSCR unchanged`);
    }
  },
);

test('Armv8.1-M: a handler interrupting a tail-predicated loop sees LTPSIZE = 4 and VPR = 0', { skip: skipAsm }, () => {
  // Thread: DLSTP.32 (LTPSIZE = 2), VPR.P0 set; the IRQ handler runs a plain LE loop and a vector add with LR = 1
  const m = irqMachine(
    `movs r1, #8\nvmsr p0, r2\ndlstp.32 lr, r1\n${PEND(0)}\nnop\nvmrs r4, fpscr\nvmrs r5, p0\nlctp\nbkpt #1\n.ltorg\n` +
      '.org 0x100\npush {lr}\nmovs r0, #3\ndls lr, r0\n1: adds r3, #1\nle lr, 1b\nmov r11, r3\nmovs r0, #1\nmov lr, r0\n' +
      'vadd.i32 q0, q1, q2\nvmov r9, s1\nvmov r10, s3\nvmrs r6, fpscr\nvmrs r8, p0\npop {pc}',
    { 16: 0x100 },
    { core: 'm55' },
  );
  const c = m.c;
  c.r[2] = 0x00ff;
  for (let i = 0; i < 4; i++) {
    c.s[4 + i] = i + 1;
    c.s[8 + i] = 16;
  }
  assert.equal(m.go(), 1, JSON.stringify(c.halted));
  assert.equal(c.r[11], 3, 'LE loop in the handler: no INVSTATE');
  assert.deepEqual([c.r[9], c.r[10]], [18, 20], 'no tail predication in the handler (LR = 1)');
  assert.deepEqual([(c.r[6] >>> 16) & 7, c.r[8]], [4, 0], 'new FP context: LTPSIZE = 4, VPR = 0');
  assert.deepEqual([(c.r[4] >>> 16) & 7, c.r[5]], [2, 0xff], 'Thread state restored from the frame');
});

test('VRINTR and VRINTX round with FPSCR.RMode, VRINTZ toward zero', { skip: skipAsm }, () => {
  const m = irqMachine(
    'vmsr fpscr, r0\nvrintr.f32 s1, s0\nvrintx.f32 s2, s0\nvrintz.f32 s3, s0\nvrintr.f64 d2, d3\nbkpt #1',
    {},
    { core: 'm7' },
  );
  const out = [];
  for (const [rm, x] of [
    [0, 2.5],
    [1, 2.25],
    [2, -2.25],
    [3, -2.75],
  ]) {
    const c = new CL.Thumb.CPU(m.mem);
    Object.assign(c, { isa: m.c.isa, pc: 0x08000000 });
    c.noMve();
    c.r[0] = rm << 22;
    c.f[0] = x;
    c.d[3] = x;
    c.run(100);
    out.push([c.f[1], c.f[2], c.f[3], c.d[2]]);
  }
  assert.deepEqual(out, [
    [2, 2, 2, 2],
    [3, 3, 2, 3],
    [-3, -3, -2, -3],
    [-2, -2, -2, -2],
  ]);
});

test('SVC that cannot preempt escalates to HardFault; an even vector is INVSTATE', { skip: skipAsm }, () => {
  const svc = (pre) => {
    const m = irqMachine(`${pre}\nsvc #3\nbkpt #1\n.org 0x100\nmov r9, lr\nbx lr`, { 11: 0x100 });
    m.c.run(200);
    return m.c.halted;
  };
  assert.equal(svc('').imm, 1);
  assert.match(svc('cpsid i').msg, /^HardFault: SVC #3 nie może wywłaszczyć/);
  // a handler address without the Thumb bit
  const m = irqMachine(`${PEND(0)}\ndsb\nisb\nnop\nbkpt #1\n.ltorg\n.org 0x100\nbx lr`, {});
  m.mem.w32(VT + 4 * 16, 0x08000100);
  m.c.run(200);
  assert.match(m.c.halted.msg, /^UsageFault \(INVSTATE\): wektor IRQ0 = 0x8000100 ma bit 0 = 0/);
});

test(
  'M4 sleep: WFI and WFE woken by SysTick enter the handler as soon as a busy thread does (G474: LOAD - SYST_CVR = 12)',
  { skip: skipAsm },
  () => {
    // tests/calib/board/g474.c g4_sleep_seq, phase G items wfi_sl_val, wfe_sl_val, busy_val (night 10/11.12): the
    // handler reads SYST_CVR in its first instruction 12 cycles after the reload, with and without sleep, DBG_SLEEP 0/1
    for (const wait of ['wfi', 'sev\nwfe\nwfe', 'nop']) {
      const m = irqMachine(
        `ldr r2, =0xe000e010\nmovs r3, #0\nstr r3, [r2]\nmovs r0, #199\nstr r0, [r2, #4]\nstr r3, [r2, #8]\n` +
          `ldr r1, =0xe000e018\nmovs r0, #7\nmovs r5, #0\ndsb\nisb\nstr r0, [r2]\n${wait}\n1:\nldr r3, [r6]\n` +
          'cmp r5, #0\nbeq 1b\nbkpt #1\n.ltorg\n.org 0x100\nldr.w r4, [r1]\nmovs r5, #1\nmovs r0, #0\nstr r0, [r2]\nbx lr',
        { 15: 0x100 },
      );
      m.c.r[6] = 0x20000000;
      assert.equal(m.go(), 1, wait);
      assert.equal(199 - m.c.r[4], 12, wait);
    }
  },
);

test(
  'M4: an LDM interrupted by SysTick continues after the return, its cycles before the entry are not repeated (G474)',
  { skip: skipAsm },
  () => {
    // tests/calib/board/g474.c g4_st_stream, phase G items st_ldm_N.end (2026-12-11): SysTick arrives in successive
    // cycles of 40 x LDM with 8 registers; on the board the whole stream takes the same time for every arrival cycle
    // (401 cycles at 16 MHz; 2-3 less at two of the nine), so the interrupted LDM is continued, not restarted
    const ldm = Array(40).fill('ldmia.w r6, {r3, r4, r5, r7, r8, r9, r10, r11}').join('\n');
    const totals = new Set();
    let cut = 0;
    for (let s = 0; s < 9; s++) {
      const m = irqMachine(
        `ldr r2, =0xe000e010\nmovs r3, #0\nstr r3, [r2]\nldr r0, =${199 + s}\nstr r0, [r2, #4]\nstr r3, [r2, #8]\n` +
          `movs r0, #7\ndsb\nisb\nstr r0, [r2]\n${ldm}\nbkpt #1\n.ltorg\n.org 0x200\nmovs r0, #0\nstr r0, [r2]\nbx lr`,
        { 15: 0x200 },
      );
      for (let k = 0; k < 8; k++) m.mem.w32(0x20000000 + 4 * k, 0x1000 + k);
      m.c.r[6] = 0x20000000;
      assert.equal(m.go(), 1);
      assert.deepEqual(
        [3, 4, 5, 7, 8, 9, 10, 11].map((r) => m.c.r[r]),
        [0, 1, 2, 3, 4, 5, 6, 7].map((k) => 0x1000 + k),
      );
      if (m.exc.over.abandoned > 0) cut++;
      totals.add(m.c.timer.now());
    }
    assert.equal(cut, 8, 'entries in the middle of an LDM (one of nine arrives between two)');
    assert.equal(totals.size, 1, [...totals].join(', '));
  },
);

// ---- NVIC registers, SysTick and WFI (Armv7-M B1.5.19, B3.2.4, B3.3, B3.4)

test(
  'WFI with PRIMASK = 1 and an interrupt already pending does not sleep until the next SysTick',
  { skip: skipAsm },
  () => {
    // SysTick runs (LOAD = 9999, no interrupt), IRQ0 is pended while PRIMASK = 1, then WFI. Armv7-M B1.5.19: the
    // pending interrupt is a wake-up event (it would preempt if PRIMASK were 0), so WFI ends at once; CPSIE then takes
    // it. Before the fix WFI slept until the SysTick wrap 10000 cycles later.
    const m = irqMachine(
      'cpsid i\nldr r0, =0xe000e014\nldr r1, =9999\nstr r1, [r0]\nldr r0, =0xe000e010\nmovs r1, #5\nstr r1, [r0]\n' +
        'ldr r0, =0xe000e100\nmovs r1, #1\nstr r1, [r0]\nldr r0, =0xe000e200\nstr r1, [r0]\ndsb\nisb\n' +
        'wfi\nbkpt #1\ncpsie i\nisb\nbkpt #3\n.ltorg\n.org 0x200\nbkpt #2\nbx lr',
      { 16: 0x200 },
      { steps: 20000 },
    );
    assert.equal(m.go(), 1);
    assert.ok(m.c.timer.now() < 200, `WFI slept: ${m.c.timer.now()} cycles`);
    assert.equal(m.go(), 2, 'the interrupt is taken after CPSIE');
    assert.equal(m.go(), 3);
    // with BASEPRI masking the interrupt instead (not a wake-up event) the core waits for the SysTick event
    const b = irqMachine(
      'movs r0, #0x10\nmsr basepri, r0\nldr r0, =0xe000e400\nmovs r1, #0x20\nstr r1, [r0]\n' +
        'ldr r0, =0xe000e014\nldr r1, =9999\nstr r1, [r0]\nldr r0, =0xe000e010\nmovs r1, #5\nstr r1, [r0]\n' +
        'ldr r0, =0xe000e100\nmovs r1, #1\nstr r1, [r0]\nldr r0, =0xe000e200\nstr r1, [r0]\ndsb\nisb\n' +
        'wfi\nbkpt #1\n.ltorg\n.org 0x200\nbkpt #2\nbx lr',
      { 16: 0x200 },
      { steps: 20000 },
    );
    assert.equal(b.go(), 1);
    assert.ok(b.c.timer.now() >= 9999, `WFI woke early: ${b.c.timer.now()} cycles`);
  },
);

test(
  'ICSR: NMIPENDSET pends NMI (taken even with PRIMASK = 1); ISRPENDING and RETTOBASE read back',
  { skip: skipAsm },
  () => {
    const m = irqMachine(
      // IRQ1 pending but disabled -> ISRPENDING; then NMI through ICSR
      'cpsid i\nldr r0, =0xe000e200\nmovs r1, #2\nstr r1, [r0]\ndsb\nldr r0, =0xe000ed04\nldr r4, [r0]\n' +
        'mov r1, #0x80000000\nstr r1, [r0]\ndsb\nisb\nbkpt #1\n.ltorg\n' +
        '.org 0x200\nldr r0, =0xe000ed04\nldr r5, [r0]\nbkpt #2\nbx lr\n.ltorg',
      { 2: 0x200 },
    );
    assert.equal(m.go(), 2, 'NMI handler runs although PRIMASK = 1');
    const { c } = m;
    assert.equal((c.r[4] >>> 22) & 1, 1, 'ISRPENDING: IRQ1 is pending');
    assert.equal(c.r[5] & 0x1ff, 2, 'VECTACTIVE = NMI');
    assert.equal((c.r[5] >>> 11) & 1, 1, 'RETTOBASE: no other active exception');
    assert.equal(c.r[5] >>> 31, 0, 'NMIPENDSET reads 0 once NMI is active');
    assert.equal(m.go(), 1);
  },
);

test(
  'execution priority follows a priority change of the active exception (ExecutionPriority reads the registers)',
  { skip: skipAsm },
  () => {
    // IRQ0 (priority 0x40) lowers its own priority to 0xC0 and pends IRQ1 (0x80): IRQ1 now preempts it at once.
    // Before the fix the priority saved at activation (0x40) blocked IRQ1 until IRQ0 returned.
    const m = irqMachine(
      'ldr r0, =0xe000e400\nmovs r1, #0x40\nstrb r1, [r0]\nmovs r1, #0x80\nstrb r1, [r0, #1]\n' +
        'ldr r0, =0xe000e100\nmovs r1, #3\nstr r1, [r0]\nldr r0, =0xe000e200\nmovs r1, #1\nstr r1, [r0]\ndsb\nisb\n' +
        'bkpt #3\n.ltorg\n' +
        '.org 0x200\nldr r0, =0xe000e400\nmovs r1, #0xc0\nstrb r1, [r0]\nldr r0, =0xe000e200\nmovs r1, #2\n' +
        'str r1, [r0]\ndsb\nisb\nbkpt #1\nbx lr\n.ltorg\n' +
        '.org 0x300\nbkpt #2\nbx lr',
      { 16: 0x200, 17: 0x300 },
    );
    assert.deepEqual([m.go(), m.go(), m.go()], [2, 1, 3]);
  },
);

test(
  'SysTick: a LOAD write while counting takes effect at the next reload, without an extra interrupt',
  {
    skip: skipAsm,
  },
  () => {
    // LOAD = 999, after the fifth interrupt LOAD = 4999. Armv7-M B3.3.3: the current count goes on to zero, the new
    // value is loaded at the wrap. Before the fix the period was recomputed from the start of counting and the
    // interrupt came at once, right after the store.
    const m = irqMachine(
      'movs r7, #0\nldr r0, =0xe000e014\nldr r1, =999\nstr r1, [r0]\nmovs r1, #0\nstr r1, [r0, #4]\n' +
        'movs r1, #7\nstr r1, [r0, #-4]\n1: cmp r7, #5\nbne 1b\nldr r1, =4999\nstr r1, [r0]\n' +
        '2: cmp r7, #7\nbne 2b\nbkpt #1\n.ltorg\n.org 0x200\nadds r7, #1\nbkpt #2\nbx lr',
      { 15: 0x200 },
      { steps: 20000 },
    );
    const intervals = (m) => {
      const t = [];
      while (m.go() === 2) t.push(m.c.timer.now());
      return t.slice(1).map((x, i) => x - t[i]);
    };
    assert.deepEqual(intervals(m), [1000, 1000, 1000, 1000, 1000, 5000]);
    // a shorter LOAD (99) right after the second interrupt: the current count still ends 1000 cycles after it and
    // SYST_CVR read just after the store shows that count (was LOAD - (elapsed mod (LOAD + 1)) of the new value)
    const s = irqMachine(
      'movs r7, #0\nldr r0, =0xe000e014\nldr r1, =999\nstr r1, [r0]\nmovs r1, #0\nstr r1, [r0, #4]\n' +
        'movs r1, #7\nstr r1, [r0, #-4]\n1: cmp r7, #2\nbne 1b\nmovs r1, #99\nstr r1, [r0]\nldr r6, [r0, #4]\n' +
        '2: cmp r7, #4\nbne 2b\nbkpt #1\n.ltorg\n.org 0x200\nadds r7, #1\nbkpt #2\nbx lr',
      { 15: 0x200 },
      { steps: 20000 },
    );
    assert.deepEqual(intervals(s), [1000, 1000, 100]);
    assert.ok(s.c.r[6] > 900 && s.c.r[6] < 1000, `SYST_CVR = ${s.c.r[6]}`);
  },
);

test('SysTick: a stopped counter keeps SYST_CVR and goes on from it when enabled again', { skip: skipAsm }, () => {
  // Armv7-M B3.3.1: clearing ENABLE stops the count, SYST_CVR reads the value reached; on enable the count goes on
  // from it (only SYST_CVR = 0 reloads SYST_RVR). Before the fix a stopped counter read LOAD and restarted from it.
  const m = irqMachine(
    'movs r7, #0\nldr r0, =0xe000e014\nldr r1, =999\nstr r1, [r0]\nmovs r1, #0\nstr r1, [r0, #4]\n' +
      'movs r1, #7\nstr r1, [r0, #-4]\nmovs r2, #100\n1: subs r2, #1\nbne 1b\nmovs r1, #4\nstr r1, [r0, #-4]\n' +
      'ldr r4, [r0, #4]\nmovs r2, #200\n2: subs r2, #1\nbne 2b\nldr r5, [r0, #4]\nbkpt #3\nmovs r1, #7\n' +
      'str r1, [r0, #-4]\n3: cmp r7, #1\nbne 3b\nbkpt #1\n.ltorg\n.org 0x200\nadds r7, #1\nbkpt #2\nbx lr',
    { 15: 0x200 },
    { steps: 20000 },
  );
  assert.equal(m.go(), 3);
  const { c } = m;
  assert.ok(c.r[4] > 300 && c.r[4] < 900, `SYST_CVR after the stop = ${c.r[4]}`);
  assert.equal(c.r[5], c.r[4], 'the stopped counter does not move');
  const t0 = m.c.timer.now();
  assert.equal(m.go(), 2);
  const d = m.c.timer.now() - t0;
  // the interrupt comes SYST_CVR + 1 cycles after the enabling store (+ the store and the exception entry)
  assert.ok(d > c.r[4] && d < c.r[4] + 40, `interrupt ${d} cycles after enabling, SYST_CVR = ${c.r[4]}`);
  assert.equal(m.go(), 1);
});

// ---- golden cases from Unicorn 2.1.4 (QEMU)
const T = CL.Thumb;
// One case per instruction form (data processing with shifts and carries, multiplies, DSP/SIMD with Q and GE,
// bit fields, IT blocks, FPv4/FPv5 single and double precision with FPSCR modes and flags). Generated by the
// differential test (~170 000 random cases, all equal); [core, asm, initial registers, APSR, FPSCR,
// changed registers, APSR after, FPSCR after (cumulative flags included)]. Registers not listed start at 0.
// core|asm (';' = new line)|initial registers|APSR|FPSCR|changed registers|APSR after|FPSCR after (hex)
const GOLDEN = [
  'm4|sbcs.w r8, r10, r1, lsr #27|r1=f5ee8c72 r8=fe807f7f r10=ffffffc8|d0040000|53800000|r8=ffffffa9|a0040000|53800000',
  'm4|bic r11, r12, #3789677025|r11=192f09a9 r12=2|700e0000|f1400000|r11=2|700e0000|f1400000',
  'm4|eors.w r1, r1, r4|r1=d7aa2208 r4=f0acdebe|100a0000|47000000|r1=2706fcb6|100a0000|47000000',
  'm4|sub.w r5, r12, r6|r5=101 r6=16ff01ff r12=fe7f01fe|b80f0000|24400000|r5=e77fffff|b80f0000|24400000',
  'm4|orr r11, r5, #149|r5=7f r11=10001|e00b0000|82400000|r11=ff|e00b0000|82400000',
  'm4|orns r10, r11, #536|r10=20 r11=80000000|c80c0000|e4800000|r10=fffffde7|880c0000|e4800000',
  'm4|adc.w r6, r1, r6, rrx|r1=34 r6=ffffffe6|800c0000|33000000|r6=80000027|800c0000|33000000',
  'm4|eor r1, r6, #58624|r1=ffffffff r6=ffffffd2|80d0000|55000000|r1=ffff1ad2|80d0000|55000000',
  'm4|teq.w r8, r8|r8=ffffffc6|80000|72800000||40080000|72800000',
  'm4|adds r12, r2, #52|r2=733c6676 r12=f|780f0000|74800000|r12=733c66aa|80f0000|74800000',
  'm4|orn r2, r7, r3|r2=2bb53283 r3=ff r7=10001|50070000|91c00000|r2=ffffff01|50070000|91c00000',
  'm4|sbcs r7, r10, #2155905152|r7=11cb4ea7 r10=80800001|b00a0000|e0000000|r7=ffff7f81|800a0000|e0000000',
  'm4|eor.w r4, r8, r12|r4=ff r8=ff r12=2341bbbe|280a0000|d1400000|r4=2341bb41|280a0000|d1400000',
  'm4|cmp.w r0, r2|r0=2c r2=80010180|780f0000|c6800000||80f0000|c6800000',
  'm4|asr.w r4, r7, r8|r4=1 r7=f6181e7c r8=3f|40050000|a4000000|r4=ffffffff|40050000|a4000000',
  'm4|lsrs.w r8, r12, r1|r1=1f r12=3e289120|78000000|f1c00000||58000000|f1c00000',
  'm4|lsls.w r1, r7, r6|r1=dcb30d7d r6=ffffff20 r7=5c2472e5|f00c0000|34400000|r1=0|700c0000|34400000',
  'm4|asrs.w r0, r5, r8|r0=57fbeeeb r5=5fee13c8 r8=ffffff20|880c0000|77000000|r0=0|480c0000|77000000',
  'm4|rors.w r1, r9, r8|r1=94a0df05 r8=101 r9=275e1a38|780e0000|7800000|r1=13af0d1c|180e0000|7800000',
  'm4|lsr.w r4, r9, r5|r4=28 r5=20 r9=ffff8000|58080000|b2000000|r4=0|58080000|b2000000',
  'm4|lsl.w r1, r0, r12|r0=ffffffff r1=4b2bee4|18010000|25c00000|r1=ffffffff|18010000|25c00000',
  'm4|ror.w r6, r4, r10|r4=2 r6=18 r10=120|48080000|42c00000|r6=2|48080000|42c00000',
  'm0|adds r2, r3, r1|r1=15938452 r2=ff007f00 r3=fd0e648f|38000000|0|r2=12a1e8e1|20000000|0',
  'm0|sbcs r5, r0|r0=e913f8da r5=7f7f7f7f|d0000000|0|r5=966b86a4|90000000|0',
  'm0|lsrs r5, r3, #5|r3=3e r5=ffff|c8000000|0|r5=1|20000000|0',
  'm0|asrs r6, r4|r4=1f r6=7fff|80000000|0|r6=0|40000000|0',
  'm0|add r2, r8|r2=66618c34 r8=6|d0000000|0|r2=66618c3a|d0000000|0',
  'm0|movs r1, r2|r1=ffffffd0 r2=a53c9521|a8000000|0|r1=a53c9521|a0000000|0',
  'm0|muls r5, r7, r5|r5=fe802e80 r7=17|10000000|0|r5=dd842d80|90000000|0',
  'm0|orrs r1, r5|r1=dd0e4de9 r5=c263064f|40000000|0|r1=df6f4fef|80000000|0',
  'm4|smuad r8, r12, r6|r6=daa8f7b7 r8=3e7705c8 r12=8001007f|98060000|77c00000|r8=12a7be71|98060000|77c00000',
  'm4|smlalbb r5, r6, r12, r10|r5=6f797e3e r6=10000 r10=7f80fe r12=2|c0050000|a1000000|r5=6f78803a|c0050000|a1000000',
  'm4|smuadx r11, r5, r2|r2=7f613600 r5=ee800100 r11=eb0c1184|f8080000|c7c00000|r11=fcce6100|f8080000|c7c00000',
  'm4|umlal r10, r2, r11, r6|r2=ffffffe1 r6=20 r10=fe800080 r11=1|68020000|65000000|r10=fe8000a0|68020000|65000000',
  'm4|smulbb r1, r6, r10|r1=21 r6=ff007f80 r10=4eba6849|400c0000|c3400000|r1=33f05b80|400c0000|c3400000',
  'm4|smmls r4, r10, r7, r8|r4=b1e27df5 r7=2 r8=ffffffd5 r10=ff01da7f|68040000|4400000|r4=ffffffd5|68040000|4400000',
  'm4|umull r6, r2, r0, r8|r0=86ffc468 r2=b70101fe r6=ff00387f r8=ff80fefe|70090000|65400000|r2=86bccafd r6=82a40f30|70090000|65400000',
  'm4|mla r8, r3, r5, r7|r3=7fff7fff r5=fe217fc4 r7=33 r8=b380077f|400c0000|70000000|r8=41fc806f|400c0000|70000000',
  'm4|mls r0, r1, r8, r7|r0=37 r7=4b410b7b r8=99808000|f00b0000|40000000|r0=4b410b7b|f00b0000|40000000',
  'm4|smlsd r4, r0, r11, r1|r0=1 r1=7fffffff r4=7fff7fff r11=f6042370|98080000|70c00000|r4=8000236f|98080000|70c00000',
  'm4|smulwb r5, r6, r0|r0=895bf10a r5=fe01007f r6=e867bc4e|180c0000|c0800000|r5=1610004|180c0000|c0800000',
  'm4|smlawb r4, r3, r0, r12|r0=dfd7dfe8 r3=635d846d r4=ffff0000 r12=8fd56b45|b8000000|c6000000|r4=836069f2|b8000000|c6000000',
  'm4|sdiv r5, r1, r2|r1=68b131ad r2=8e86e483 r5=cb3348b8|70030000|e0400000|r5=0|70030000|e0400000',
  'm4|mul r9, r5, r8|r5=ffffffe6 r8=15 r9=b743433b|8010000|77800000|r9=fffffdde|8010000|77800000',
  'm4|smlabb r11, r2, r7, r9|r2=307f4b80 r7=ffff r9=3b r11=1000101|70060000|12c00000|r11=ffffb4bb|70060000|12c00000',
  'm4|smlalbt r0, r4, r7, r9|r0=ffffffd3 r4=291bf4d r7=ffffffd7 r9=1c|30050000|40800000||30050000|40800000',
  'm4|smmlar r7, r3, r2, r8|r2=e r3=12ba7845 r7=76c79a3b r8=80fe0101|40090000|a3c00000|r7=80fe0102|40090000|a3c00000',
  'm4|smulwt r0, r9, r8|r0=fffffff0 r8=f0248f25 r9=ffffffd0|e80a0000|91000000|r0=2|e80a0000|91000000',
  'm4|usad8 r9, r4, r8|r4=e0aa4d38 r8=7fffffff r9=7f7f7f7f|88030000|d6c00000|r9=22f|88030000|d6c00000',
  'm4|usat16 r5, #1, r1|r1=d39118a7 r5=ffffffc1|78050000|64000000|r5=1|78050000|64000000',
  'm4|uxtah r5, r1, r4, ror #24|r1=80ff807f r4=1ff00 r5=180|c0000|94000000|r5=80ff807f|c0000|94000000',
  'm4|usada8 r9, r4, r2, r11|r2=15a0080 r4=da51f7bb r9=7ffffffe r11=ffff|80020000|5800000|r9=10213|80020000|5800000',
  'm4|qdsub r4, r11, r1|r1=ffffffe7 r4=22 r11=ffff0000|c0070000|43400000|r4=ffff0032|c0070000|43400000',
  'm4|sxtah r1, r11, r0, ror #8|r0=628a45cc r1=15 r11=1cee9db7|680b0000|77000000|r1=1cee27fc|680b0000|77000000',
  'm4|pkhtb r11, r1, r8, asr #4|r1=ffffffe8 r8=2 r11=d598e7d7|f0030000|d7c00000|r11=ffff0000|f0030000|d7c00000',
  'm4|sadd16 r5, r10, r2|r2=4a36b1ae r5=32 r10=19|d8020000|14400000|r5=4a36b1c7|d80c0000|14400000',
  'm4|uqasx r3, r0, r4|r0=9352174f r3=ffff r4=2|200b0000|65800000|r3=9354174f|200b0000|65800000',
  'm4|qadd16 r5, r2, r9|r2=2a r5=2839de8f r9=2a979623|700d0000|11c00000|r5=2a97964d|700d0000|11c00000',
  'm4|pkhbt r9, r11, r12, lsl #23|r9=fe00fe01 r11=20 r12=10001|58020000|91400000|r9=800020|58020000|91400000',
  'm4|sxth.w r8, r5, ror #8|r5=ffff8000 r8=80808080|f0050000|74800000|r8=ffffff80|f0050000|74800000',
  'm4|uxtab r2, r8, r12, ror #8|r2=7f01fe00 r8=1 r12=e4ed676d|b8040000|50000000|r2=68|b8040000|50000000',
  'm4|uxth.w r9, r12, ror #16|r9=121abbf3 r12=7fff7fff|980f0000|c2400000|r9=7fff|980f0000|c2400000',
  'm4|ssat r0, #5, r6|r0=2e r6=d6bfe9ff|a0080000|42800000|r0=fffffff0|a8080000|42800000',
  'm4|uxtab16 r2, r0, r5|r0=eae2fbd4 r2=ffff0000 r5=b657ab6a|80050000|17000000|r2=eb39fc3e|80050000|17000000',
  'm4|usat r4, #27, r2|r2=e r4=1c8ac736|300c0000|30800000|r4=e|300c0000|30800000',
  'm4|uxtb.w r6, r3, ror #24|r3=5f74cd53 r6=2|c00a0000|4400000|r6=5f|c00a0000|4400000',
  'm4|bfi r11, r3, #29, #3|r3=e939518f r11=7fff|380b0000|3c00000|r11=e0007fff|380b0000|3c00000',
  'm4|rev.w r1, r0|r0=39 r1=fffffff1|a80e0000|c4400000|r1=39000000|a80e0000|c4400000',
  'm4|subw r1, r5, #1097|r1=7ffffe r5=ff00fe22|a0050000|67800000|r1=ff00f9d9|a0050000|67800000',
  'm4|revsh.w r1, r0|r0=7fff r1=7f|a80d0000|d2c00000|r1=ffffff7f|a80d0000|d2c00000',
  'm4|ubfx r10, r8, #3, #10|r8=baea4222 r10=ffffffdc|80000000|b3800000|r10=44|80000000|b3800000',
  'm4|addw r8, r5, #2486|r5=59938b9e r8=ffffffdc|e8070000|27800000|r8=59939554|e8070000|27800000',
  'm4|rbit r8, r0|r0=b2835848 r8=b|10020000|d1000000|r8=121ac14d|10020000|d1000000',
  'm4|rev16.w r6, r10|r6=e57d89a6 r10=2f7bf991|800d0000|44400000|r6=7b2f91f9|800d0000|44400000',
  'm4|bcc.w 1f;movs r0, #77;movs r1, #78;1:|r0=2b872bc0 r1=21|50040000|96400000||50040000|96400000',
  'm4|it vc;movvc r0, #91|r0=7f|80020000|31c00000|r0=5b|80020000|31c00000',
  'm4|itte ne;lslne r1, r0, #7;subsne.w r7, r6, #247;roreq.w r2, r1, r0|r0=feae0001 r1=ffffffe0 r2=ffff0000 r6=fffffffb r7=4fb4a29a|880d0000|36400000|r1=57000080 r7=ffffff04|a80d0000|36400000',
  'm4|cbz r2, 1f;movs r0, #77;1:|r0=3f r2=100|10090000|f7000000|r0=4d|10090000|f7000000',
  'm4|cbnz r2, 1f;movs r0, #77;1:|r0=80fffeff r2=1|b0060000|15000000||b0060000|15000000',
  'm4|bcc 1f;movs r0, #77;movs r1, #78;1:|r0=80 r1=ffffffc2|a0030000|72c00000|r0=4d r1=4e|20030000|72c00000',
  'm4|vnmls.f32 s9, s26, s0|s0=4f7fffff s9=8078f794 s26=4a192af0|98060000|e1400000|s9=5a192af0|98060000|e1400090',
  'm4|vcvt.f32.s16 s26, s26, #6|s26=bfc00000|b80a0000|90000000|s26=0|b80a0000|90000000',
  'm4|vnmul.f32 s30, s25, s7|s7=cf000001 s25=33800000 s30=c5f29900|c8080000|23400000|s30=43000001|c8080000|23400000',
  'm4|vdiv.f32 s0, s17, s13|s0=bd789ce2 s13=c66cc700 s17=477fe000|f80e0000|d2000000|s0=c08a52f5|f80e0000|d2000010',
  'm4|vcvtr.s32.f32 s25, s22|s22=1 s25=c22b6a00|68000000|73400000|s25=0|68000000|73400080',
  'm4|vcvt.u32.f32 s26, s23|s23=88f13b4e s26=506210b9|30050000|15800000|s26=0|30050000|15800010',
  'm4|vcmp.f32 s22, s14;vmrs APSR_nzcv, fpscr|s14=5f114 s22=ceffffff|d0010000|b1c00000||80010000|81c00080',
  'm4|vcvtr.u32.f32 s28, s2|s2=cf000000 s28=486abd87|90010000|61400000|s28=0|90010000|61400001',
  'm4|vmov.f32 s5, s21|s5=22731398 s21=b36b23e3|28040000|91400000|s5=b36b23e3|28040000|91400000',
  'm4|vcvtt.f32.f16 s3, s25|s3=cf000001 s25=4046ae3f|e0080000|b3c00000|s3=4008c000|e0080000|b3c00000',
  'm4|vmov s17, r9|r9=21 s17=6bf2eb|880a0000|b5000000|s17=21|880a0000|b5000000',
  'm4|vmsr fpscr, r2;vmrs r3, fpscr|r2=e94c330d r3=b1e1e8b8|50020000|21400000|r3=e140000d|50020000|e140000d',
  'm4|vfms.f32 s26, s24, s2|s2=57b388c2 s24=a0ff793f s26=80800000|c0050000|17400000|s26=39332a42|c0050000|17400010',
  'm4|vnmla.f32 s15, s28, s21|s15=703ab6f1 s21=c664a800 s28=800000|88010000|c3800000|s15=f03ab6f1|88010000|c3800010',
  'm4|vsub.f32 s19, s7, s23|s7=ffc00000 s19=c198d800 s23=2b5e53|800e0000|e0c00000|s19=ffc00000|800e0000|e0c00000',
  'm4|vneg.f32 s26, s1|s1=bffc70d9 s26=80000000|40080000|10400000|s26=3ffc70d9|40080000|10400000',
  'm4|vmul.f32 s8, s3, s11|s3=bf000000 s8=48d45927 s11=c7800040|8000000|50400000|s8=47000040|8000000|50400000',
  'm4|vcvtt.f16.f32 s6, s1|s1=477fe000 s6=fb476cae|d00b0000|77400000|s6=7bff6cae|d00b0000|77400000',
  'm7|vcvtb.f64.f16 d11, s30|s22=35a2b2ee s23=be6e59fb s30=2c4d8eca|8030000|26400000|s22=0 s23=bf3b2800|8030000|26400000',
  'm7|vsub.f64 d2, d1, d2|s2=c48585d8 s3=c7fa5195 s4=7f800001 s5=c0c43300|d8090000|24400000|s4=c48585d7 s5=c7fa5195|d8090000|24400010',
  'm7|vfma.f64 d1, d4, d6|s2=c76b3c00 s3=100000 s8=3b268cdc s9=fff00000 s12=3f358627|500f0000|75c00000|s2=3b268cdc s3=fff80000|500f0000|75c00081',
  'm7|vneg.f64 d6, d13|s12=4f000000 s13=e53b8cd4 s26=405ee153 s27=c17e9d30|d8060000|17c00000|s12=405ee153 s13=417e9d30|d8060000|17c00000',
  'm7|vnmul.f64 d15, d15, d2|s4=59b682 s5=47efffff s30=5c84dbcf s31=fff00000|e00a0000|16000000|s30=0 s31=fff80000|e00a0000|16000001',
  'm7|vcvtp.u32.f64 s11, d5|s10=ffa00000 s11=40dc1260|880a0000|52000000|s11=704a|880a0000|52000010',
  'm7|vcvt.f64.s32 d2, s6|s4=bf000000 s5=2ef5b611 s6=4f800000|d80f0000|10800000|s4=0 s5=41d3e000|d80f0000|10800000',
  'm7|vcvt.s32.f64 s1, d6|s1=19cf945f s12=b9d170f0 s13=bff00000|88040000|42c00000|s1=ffffffff|88040000|42c00010',
  'm7|vfms.f64 d2, d5, d2|s4=c540b000 s5=380c6cef s10=80000000 s11=800bf579|900d0000|f7c00000||900d0000|f7c00080',
  'm7|vselge.f32 s9, s0, s20|s0=41298800 s9=38100000 s20=9770a961|70000|800000|s9=41298800|70000|800000',
  'm7|vmls.f64 d0, d15, d1|s0=7a921869 s1=41f00000 s2=c43943e1 s3=b7dee4ae s30=807cfc17 s31=380fffff|e0030000|57000000||e0030000|57000010',
  'm7|vcvtb.f16.f64 s12, d8|s12=440d4e22 s16=c8c2146e s17=c0df93c0|8030000|a2400000|s12=440df7e4|8030000|a2400010',
  'm33|vmsr fpscr, lr;vmaxnm.f32 s25, s17, s9|s9=4a265947 s17=c5446000 s25=cf000001 r14=3c00000|f8050000|3c00000|s25=4a265947|f8050000|3c00000',
  'm33|vmsr fpscr, lr;vseleq.f32 s18, s6, s23|s6=cf800000 s18=35a61f89 s23=b52b8050 r14=47800000|90060000|47800000|s18=b52b8050|90060000|47800000',
  'm33|vmsr fpscr, lr;vrintm.f32 s14, s24|s14=33181372 s24=c9048e8f r14=11400000|78050000|11400000|s14=c9048e90|78050000|11400000',
  'm33|vmsr fpscr, lr;vcvtt.f16.f32 s6, s28|s6=33800000 s28=80439f58 r14=d3400000|500f0000|d3400000|s6=80000000|500f0000|d3400080',
  'm33|vmsr fpscr, lr;vrintn.f32 s18, s17|s17=804f9f86 s18=c0200000 r14=46800000|d8030000|46800000|s18=80000000|d8030000|46800000',
  'm33|vmsr fpscr, lr;vcvtb.f32.f16 s12, s0|s0=46a7b900 s12=bcdd69fe r14=b3800000|f00a0000|b3800000|s12=bf200000|f00a0000|b3800000',
  'm33|vmsr fpscr, lr;vcvtp.u32.f32 s29, s6|s6=800000 s29=7f800001 r14=e5000000|680c0000|e5000000|s29=1|680c0000|e5000010',
  'm33|vmsr fpscr, lr;vrintr.f32 s31, s23|s23=40b06e50 s31=1af3dbd r14=23400000|500b0000|23400000|s31=40c00000|500b0000|23400000',
  // 16-bit flag-setting forms (carry and overflow out of ADDS/SUBS/CMP/CMN/RSBS/ADCS/SBCS and the shifts) and IT
  // blocks with else slots; hand-checked against the AddWithCarry and ConditionPassed pseudocode (DDI0403E
  // A2.2.1, A7.3.1); the results come from Unicorn 2.1.4, as above
  'm0|adds r1, #200|r1=ffffff80|0|0|r1=48|20000000|0',
  'm0|adds r1, #1|r1=7fffffff|20000000|0|r1=80000000|90000000|0',
  'm0|adds r2, r3, #5|r3=fffffffd|0|0|r2=2|20000000|0',
  'm0|subs r4, #1||20000000|0|r4=ffffffff|80000000|0',
  'm0|subs r4, r5, #7|r5=7|0|0||60000000|0',
  'm0|cmp r5, #10|r5=9|20000000|0||80000000|0',
  'm0|cmn r0, r1|r0=80000000 r1=80000000|0|0||70000000|0',
  'm0|rsbs r6, r7, #0||0|0||60000000|0',
  'm0|rsbs r6, r7, #0|r7=1|20000000|0|r6=ffffffff|80000000|0',
  'm0|adcs r0, r1|r0=ffffffff|20000000|0|r0=0|60000000|0',
  'm0|sbcs r0, r1|r0=5 r1=5|0|0|r0=ffffffff|80000000|0',
  'm0|subs r0, r1, r2|r1=5 r2=6|20000000|0|r0=ffffffff|80000000|0',
  'm0|lsls r0, r1, #1|r1=80000001|0|0|r0=2|20000000|0',
  'm0|lsrs r0, r1, #1|r1=1|0|0||60000000|0',
  'm0|asrs r0, r1, #32|r1=80000000|0|0|r0=ffffffff|a0000000|0',
  'm4|itete eq;moveq r0, #1;movne r1, #2;addeq r2, #3;addne r3, #4|r2=a r3=14|40000000|0|r0=1 r2=d|40000000|0',
  'm4|itete eq;moveq r0, #1;movne r1, #2;addeq r2, #3;addne r3, #4|r2=a r3=14|0|0|r1=2 r3=18|0|0',
  'm4|ite cs;addcs r0, #1;subcc r0, #1|r0=64|0|0|r0=63|0|0',
  'm4|itt gt;movgt r0, #5;addgt r1, r1, r2|r1=1 r2=2|90000000|0|r0=5 r1=3|90000000|0',
  'm4|ittee lt;movlt r0, #5;movlt r1, #6;movge r2, #7;movge r3, #8||80000000|0|r0=5 r1=6|80000000|0',
  'm4|it hi;addhi r0, #1|r0=1|60000000|0||60000000|0',
].map((row) => {
  const [core, asm, init, apsr, fpscr, exp, eapsr, efpscr] = row.split('|');
  const regs = (t) =>
    Object.fromEntries(t ? t.split(' ').map((x) => [x.split('=')[0], parseInt(x.split('=')[1], 16)]) : []);
  return [
    core,
    asm.replace(/;/g, '\n'),
    regs(init),
    parseInt(apsr, 16),
    parseInt(fpscr, 16),
    regs(exp),
    parseInt(eapsr, 16),
    parseInt(efpscr, 16),
  ];
});

const MC = {
  m0: ['--triple=thumbv6m-none-eabi'],
  m4: ['--triple=thumbv7em-none-eabihf', '-mattr=+vfp4d16sp,+dsp'],
  m7: ['--triple=thumbv7em-none-eabihf', '-mattr=+fp-armv8d16,+dsp'],
  m33: ['--triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16sp,+dsp'],
};
/** Assembles the snippets 256 bytes apart, each ending with BKPT; returns the code bytes. */
function assembleAll(snips, core) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-golden-'));
  try {
    const src = path.join(dir, 'a.s'),
      obj = path.join(dir, 'a.o'),
      bin = path.join(dir, 'a.bin');
    const body = snips.map((x) => '.p2align 8\n' + x + '\nbkpt #0x55').join('\n');
    fs.writeFileSync(src, '.syntax unified\n.thumb\n' + body + '\n');
    execFileSync('llvm-mc', [...MC[core], '-filetype=obj', '-o', obj, src], { stdio: 'pipe' });
    execFileSync('llvm-objcopy', ['-O', 'binary', '--only-section=.text', obj, bin]);
    return new Uint8Array(fs.readFileSync(bin));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('instruction semantics agree with Unicorn (QEMU) golden cases', { skip: skipAsm }, () => {
  const AM = { m0: 0xf0000000, m3: 0xf8000000 };
  let n = 0;
  for (const core of Object.keys(MC)) {
    const cases = GOLDEN.filter((g) => g[0] === core);
    if (!cases.length) continue;
    const code = assembleAll(
      cases.map((g) => g[1]),
      core,
    );
    const p = CL.Timing.CORES[core];
    cases.forEach(([, asm, init, apsr, fpscr, exp, eapsr, efpscr], i) => {
      const base = 0x08000000 + 256 * i;
      const mem = new T.Memory();
      mem.add(0x08000000, Math.ceil(code.length / 4096) * 4096 + 4096, 'flash', false);
      mem.add(0x20000000, 0x10000, 'ram', false);
      mem.load(0x08000000, code);
      const c = new T.CPU(mem);
      if (!p.mve) c.noMve();
      c.isa = T.isaOf(p);
      c.resetCcr();
      c.fpca = 1;
      c.pc = base;
      c.r[13] = 0x20008000;
      for (const [k, v] of Object.entries(init)) (k[0] === 'r' ? c.r : c.s)[+k.slice(1)] = v;
      [c.N, c.Z, c.C, c.V, c.Q] = [31, 30, 29, 28, 27].map((b) => (apsr >>> b) & 1);
      c.GE = (apsr >>> 16) & 15;
      c.setFpscr(fpscr);
      c.run(100);
      assert.equal(c.halted.kind, 'bkpt', `${core} ${asm}: ${JSON.stringify(c.halted)}`);
      const want = { ...init, ...exp };
      for (let k = 0; k < 13; k++) assert.equal(c.r[k], want['r' + k] || 0, `${core} ${asm}: r${k}`);
      for (let k = 0; k < 32; k++) assert.equal(c.s[k], want['s' + k] || 0, `${core} ${asm}: s${k}`);
      const am = AM[core] || 0xf80f0000;
      assert.equal((c.apsr() & am) >>> 0, eapsr, `${core} ${asm}: APSR`);
      if (core !== 'm0') assert.equal((c.fpscr & 0xf7c0009f) >>> 0, efpscr, `${core} ${asm}: FPSCR`);
      n++;
    });
  }
  assert.equal(n, GOLDEN.length);
});
