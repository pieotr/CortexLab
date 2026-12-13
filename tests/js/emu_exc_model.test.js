'use strict';
// Exception model (nvic.js) against the Armv7-M ARM (DDI0403E B1.5: ExceptionTaken, PushStack, ExceptionReturn,
// PopStack, ExecutionPriority; B3.4 NVIC; B3.2 SCB; B1.6 lazy FP state preservation), the Armv6-M ARM (DDI0419) and
// the Armv8-M ARM (DDI0553). Expected values come from that pseudocode, not from the emulator.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, HAVE_LLVM_MC, assemble } = require('./helpers.js');

const skipAsm = !HAVE_LLVM_MC && 'llvm-mc not available';
const VT = 0x20000000;

/** Code at 0x08000000 (handlers placed with .org), RAM at 0x20000000 with the vector table; vectors: {exception: code
 *  offset}. System registers are accessed with the size of the load/store, as on the bus. */
function irqMachine(asm, vectors, opts = {}) {
  // (trailing NOPs: a literal pool at the very end is decoded as instructions, its last halfword must pair up)
  const list = assemble(asm + '\nnop\nnop', 'v81m');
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
  c.isa = CL.Thumb.isaOf(timer.p);
  c.resetCcr();
  const exc = new CL.NVIC.Exc(c, timer, { nIrq: 32, vtor: VT, window: 'all' });
  c.exc = exc;
  // as Machine.run: CCR is kept by the CPU
  mem.sysRead = (a, size) => {
    const v = exc.read(a, size);
    return v !== null ? v : a === 0xe000ed14 ? c.ccr : 0;
  };
  mem.sysWrite = (a, v, size) => {
    if (!exc.write(a, v, size) && a === 0xe000ed14) c.writeCcr(v);
  };
  for (const [n, off] of Object.entries(vectors)) mem.w32(VT + 4 * n, (0x08000000 + off) | 1);
  c.pc = 0x08000000;
  c.r[13] = 0x20008000;
  const run = () => {
    c.halted = null;
    c.run(5000);
    return c.halted;
  };
  return { c, mem, exc, run };
}
// pends IRQ n through NVIC_ISER0 / NVIC_ISPR0 (MOVS: also on Armv6-M)
const PEND = (n) => `ldr r6, =0xe000e100\nmovs r7, #${1 << n}\nstr r7, [r6]\nldr r6, =0xe000e200\nstr r7, [r6]`;

test(
  'SVC in a handler is taken at once, before the next instruction (synchronous), also right after CPSIE',
  { skip: skipAsm },
  () => {
    // Armv7-M B1.5.6 (ReturnAddress of SVCall: the instruction after the SVC), B1.5.4 (an SVC that cannot be taken at
    // once escalates): SVCall (priority 0x10) preempts the IRQ0 handler (0x40) that executes it, even when the
    // handler returns right after it. Was: on M4/M33 the entry waited until the handler returned (retLook) and the SVC
    // handler ran on the Thread frame (stacked R0 and the SVC number taken from the wrong frame).
    for (const core of ['m3', 'm4', 'm7', 'm33', 'm55']) {
      const m = irqMachine(
        `ldr r0, =0xe000ed1c\nldr r1, =0x10000000\nstr r1, [r0]\nldr r0, =0xe000e400\nmovs r1, #0x40\nstr r1, [r0]\n${PEND(0)}\nnop\nbkpt #1\n.ltorg\n` +
          '.org 0x100\npush {r4, lr}\nmovs r0, #5\nsvc #7\nmov r9, r0\npop {r4, pc}\n' +
          '.org 0x200\nldr r1, [sp, #24]\nsubs r1, #2\nldrb r2, [r1]\nmov r10, r2\nmov r11, lr\nldr r0, [sp]\nadds r0, #100\nstr r0, [sp]\nbx lr\n',
        { 16: 0x100, 11: 0x200 },
        { core },
      );
      assert.equal(m.run().imm, 1, core);
      assert.equal(m.c.r[10], 7, `${core}: SVC number read through the stacked PC`);
      assert.equal(m.c.r[9], 105, `${core}: stacked R0 written by the SVC handler is the IRQ handler's R0`);
      assert.equal(m.c.r[11] >>> 0, core === 'm33' || core === 'm55' ? 0xffffffb0 : 0xfffffff1, `${core}: nested`);
    }
    // AN321 4.7 lets up to two instructions after CPSIE run before a pending interrupt; an SVC after CPSIE is not
    // pending before it executes and nothing after it may run first
    for (const core of ['m0', 'm4', 'm33']) {
      const m = irqMachine(
        'cpsid i\nmovs r5, #0\ncpsie i\nsvc #1\nmovs r5, #1\nbkpt #1\n.org 0x200\nmov r9, r5\nbx lr',
        {
          11: 0x200,
        },
      );
      assert.equal(m.run().imm, 1, core);
      assert.equal(m.c.r[9], 0, `${core}: the instruction after SVC ran before the SVC handler`);
    }
  },
);

test('LDRB / LDRH of NVIC_IPR, SHPR and NVIC_ISER read only the addressed bytes; STRB writes one byte', () => {
  // DDI0403E B3.4.9 NVIC_IPRn and B3.2.10-12 SHPRn are byte-accessible (CMSIS NVIC_GetPriority reads NVIC->IP[n]
  // with LDRB). Was: the whole word from that address, e.g. LDRB of IPR[16] gave 0x40302010.
  const m = irqMachine('bkpt #0', {});
  const { exc } = m;
  exc.write(0xe000e400, 0x40302010, 4);
  assert.equal(exc.read(0xe000e400, 1), 0x10);
  assert.equal(exc.read(0xe000e401, 1), 0x20);
  assert.equal(exc.read(0xe000e402, 2), 0x4030);
  assert.equal(exc.read(0xe000e400, 4) >>> 0, 0x40302010);
  exc.write(0xe000ed20, 0xf0e00000, 4); // SHPR3: PendSV 0xE0, SysTick 0xF0
  assert.equal(exc.read(0xe000ed23, 1), 0xf0, 'SysTick priority byte, not mixed with IRQ priorities');
  assert.equal(exc.read(0xe000ed22, 1), 0xe0);
  // STRB of a register holding 0x301 to ISER0 byte 0 enables IRQ0 only
  exc.write(0xe000e100, 0x301, 1);
  assert.equal(exc.read(0xe000e100, 4), 1);
  exc.write(0xe000e101, 0x302, 1);
  assert.equal(exc.read(0xe000e100, 4), 0x201);
  assert.equal(exc.read(0xe000e101, 1), 2);
  exc.write(0xe000e404, 0x1234, 1); // STRB to IPR[20]: one byte (0x34 & implemented bits 0xF0)
  assert.deepEqual([exc.read(0xe000e404, 1), exc.read(0xe000e405, 1)], [0x30, 0]);
});

test('LDRB of NVIC_IPR through the bus (as CMSIS NVIC_GetPriority)', { skip: skipAsm }, () => {
  const m = irqMachine(
    'ldr r0, =0xe000e400\nldr r1, =0x40302010\nstr r1, [r0]\nldrb r2, [r0]\nldrb r3, [r0, #1]\nldrh r4, [r0, #2]\nbkpt #1\n.ltorg',
    {},
  );
  assert.equal(m.run().imm, 1);
  assert.deepEqual([m.c.r[2], m.c.r[3], m.c.r[4]], [0x10, 0x20, 0x4030]);
});

/** Thread FP context (S0 = 1.0), IRQ0 switches to a hand-made extended frame of another task (S0 = 2.0, FPSCR RZ) on
 *  PSP and returns with EXC_RETURN 0xFFFFFFED; `fp`: the handler executes an FP instruction first. */
function taskSwitch(core, fp, xpsr = 0x01000000) {
  const m = irqMachine(
    `ldr r0, =0x3f800000\nvmov s0, r0\n${PEND(0)}\nnop\nbkpt #1\n.ltorg\n.org 0x80\nvmov r4, s0\nvmrs r5, fpscr\nbkpt #3\n` +
      '.org 0x100\nldr r0, =0xe000ef34\nldr r8, [r0]\nldr r9, [r0, #4]\nmov r10, sp\n' +
      (fp ? 'vmov r1, s5\nldr r11, [r0]\n' : '') +
      'ldr r0, =0x20004000\nmsr psp, r0\nldr r0, =0xffffffed\nbx r0\n.ltorg',
    { 16: 0x100 },
    { core },
  );
  [7, 0, 0, 0, 0, 0, 0x08000080, xpsr].forEach((w, i) => m.mem.w32(0x20004000 + 4 * i, w));
  for (let i = 0; i < 16; i++) m.mem.w32(0x20004020 + 4 * i, i === 0 ? 0x40000000 : 0);
  m.mem.w32(0x20004060, 0x00c00000);
  return m;
}

test('lazy FP state preservation: FPCCR.LSPACT, FPCAR, and no FP restore while LSPACT = 1', { skip: skipAsm }, () => {
  for (const core of ['m4', 'm33']) {
    // PushStack with FPCCR.LSPEN = 1 (UpdateFPCCR): LSPACT = 1, FPCAR = frame + 0x20. PopStack with LSPACT = 1:
    // "FPCCR.LSPACT = '0'; // state in FP is still valid", S0-S15 and FPSCR are not loaded from the new frame
    const a = taskSwitch(core, false);
    assert.equal(a.run().imm, 3, core);
    const c = a.c;
    assert.equal(c.r[0], 7, `${core}: integer part of the new frame`);
    assert.equal(c.r[8] >>> 0, 0xc0000001, `${core}: ASPEN, LSPEN, LSPACT in the handler`);
    assert.equal(c.r[9] >>> 0, (c.r[10] + 0x20) >>> 0, `${core}: FPCAR = reserved space of the frame`);
    assert.deepEqual([c.r[4] >>> 0, c.r[5]], [0x3f800000, 0], `${core}: FP registers keep the preempted task's state`);
    // an FP instruction in the handler preserves the state (LSPACT = 0): the return loads the new frame
    const b = taskSwitch(core, true);
    assert.equal(b.run().imm, 3, core);
    assert.equal(b.c.r[11] >>> 0, 0xc0000000, `${core}: LSPACT cleared by the lazy save`);
    assert.deepEqual([b.c.r[4] >>> 0, b.c.r[5]], [0x40000000, 0x00c00000], `${core}: S0 and FPSCR from the frame`);
  }
});

test(
  'exception return checks the stacked xPSR: T = 0 is INVSTATE, IPSR not matching the mode is INVPC',
  {
    skip: skipAsm,
  },
  () => {
    // PopStack restores EPSR.T = psr<24> (executing with T = 0 is an INVSTATE UsageFault) and IPSR = psr<8:0>;
    // ExceptionReturn: "if CurrentMode==Mode_Thread AND IPSR<8:0> != '000000000' then UFSR.INVPC = '1'"
    // (DDI0403E B1.5.8; Armv6-M B1.5.8: HardFault). Was: the task ran on with a bad frame.
    const t = taskSwitch('m4', false, 0);
    t.run();
    assert.match(t.c.halted.msg, /^UsageFault \(INVSTATE\): powrót z wyjątku do ramki z xPSR = 0x0 \(bit T = 0\)/);
    assert.equal(t.c.halted.pc, 0x08000080, 'reported at the return address');
    const p = taskSwitch('m33', false, 0x01000010);
    p.run();
    assert.match(p.c.halted.msg, /^UsageFault \(INVPC\): powrót do trybu wątku z IPSR = 16 w xPSR ramki/);
    // Armv6-M: HardFault; a good frame still returns
    // (literal pool loads only: Armv6-M has no MOV.W)
    const src = (x) =>
      `${PEND(0)}\nnop\nbkpt #1\n.ltorg\n.org 0x80\nbkpt #3\n.org 0x100\nldr r0, 1f\nmsr psp, r0\n` +
      'ldr r1, 2f\nstr r1, [r0, #28]\nldr r1, 3f\nstr r1, [r0, #24]\nldr r0, 4f\nbx r0\n.p2align 2\n' +
      `1: .word 0x20004000\n2: .word ${x}\n3: .word 0x08000081\n4: .word 0xfffffffd`;
    for (const [x, want] of [
      [0x01000000, 3],
      [0x00000000, /^HardFault: powrót z wyjątku do ramki z xPSR = 0x0 \(bit T = 0\)/],
      [0x01000003, /^HardFault: powrót do trybu wątku z IPSR = 3/],
    ]) {
      const m = irqMachine(src(x), { 16: 0x100 }, { core: 'm0' });
      const h = m.run();
      if (typeof want === 'number') assert.equal(h.imm, want, JSON.stringify(h));
      else assert.match(h.msg, want);
    }
  },
);

test(
  'EXC_RETURN to Thread mode with another exception active, or to Handler mode on PSP, is INVPC',
  {
    skip: skipAsm,
  },
  () => {
    // ExceptionReturn (DDI0403E B1.5.8): '1001'/'1101' with NestedActivation != 1 and CCR.NONBASETHRDENA = 0, and any
    // EXC_RETURN<3:0> other than 0001, 1001, 1101 (here 0101) are INVPC
    const nested = (v) =>
      `ldr r0, =0xe000e400\nldr r1, =0x2040\nstr r1, [r0]\n${PEND(0)}\nnop\nbkpt #1\n.ltorg\n` +
      `.org 0x100\n${PEND(1)}\ndsb\nisb\nnop\nnop\nnop\nbx lr\n.ltorg\n` +
      `.org 0x200\nldr r0, =${v}\nbx r0\n.ltorg`;
    const a = irqMachine(nested('0xfffffff9'), { 16: 0x100, 17: 0x200 });
    a.run();
    assert.match(
      a.c.halted.msg,
      /^UsageFault \(INVPC\): niepoprawna wartość EXC_RETURN 0xfffffff9 \(powrót do trybu wątku/,
    );
    const b = irqMachine(nested('0xfffffff5'), { 16: 0x100, 17: 0x200 });
    b.run();
    assert.match(b.c.halted.msg, /^UsageFault \(INVPC\): niepoprawna wartość EXC_RETURN 0xfffffff5$/);
    const ok = irqMachine(nested('0xfffffff1'), { 16: 0x100, 17: 0x200 });
    assert.equal(ok.run().imm, 1);
  },
);

test(
  'interrupt inside an IT block: ITSTATE stacked in xPSR<26:25,15:10> and the block resumes',
  { skip: skipAsm },
  () => {
    // PushStack stacks EPSR with ITSTATE, PopStack restores it (DDI0403E B1.5.6, B1.5.8; A7.3.3 ITSTATE layout)
    for (const core of ['m3', 'm4', 'm7', 'm33']) {
      const m = irqMachine(
        `ldr r6, =0xe000e100\nmov r7, #1\nstr r7, [r6]\nldr r6, =0xe000e200\nmovs r0, #0\nmovs r1, #0\nmovs r2, #0\nmovs r3, #0\nmovs r4, #0\ncmp r0, #0\n` +
          'itttt eq\nstreq r7, [r6]\nmoveq r1, #1\nmoveq r2, #2\nmoveq r3, #3\nite ne\nmovne r4, #4\nmoveq r5, #5\nbkpt #1\n.ltorg\n' +
          '.org 0x100\nldr r8, [sp, #28]\nldr r9, [sp, #24]\nmovs r0, #1\ncmp r0, #0\nbx lr',
        { 16: 0x100 },
        { core },
      );
      assert.equal(m.run().imm, 1, core);
      const x = m.c.r[8];
      const it = ((x >>> 25) & 3) | (((x >>> 10) & 0x3f) << 2);
      // ITTTT EQ: ITSTATE = 0000:0001, shifted left by one bit per executed instruction of the block
      assert.ok(it === 2 || it === 4 || it === 8, `${core}: interrupted inside the block (ITSTATE ${it})`);
      assert.equal(x >>> 30, 1, `${core}: Z from CMP stacked`);
      assert.deepEqual(
        [m.c.r[1], m.c.r[2], m.c.r[3], m.c.r[4], m.c.r[5]],
        [1, 2, 3, 0, 5],
        `${core}: the rest of the block uses the stacked flags`,
      );
    }
  },
);

test(
  'nested tail-chaining keeps EXC_RETURN 0xFFFFFFF1 and the frame; same priority: lower number first',
  {
    skip: skipAsm,
  },
  () => {
    // IRQ0 (0x40) -> IRQ1 (0x20) preempts; IRQ1 pends IRQ2 (0x30), which beats IRQ0 at IRQ1's return: TailChain with
    // LR = IRQ1's EXC_RETURN, no new frame (two frames on the main stack), then IRQ0 resumes
    const m = irqMachine(
      `ldr r0, =0xe000e400\nldr r1, =0x302040\nstr r1, [r0]\nldr r11, =0x20000100\n${PEND(0)}\nnop\nnop\nbkpt #1\n.ltorg\n` +
        `.org 0x100\nmovs r0, #10\nstr r0, [r11], #4\n${PEND(1)}\ndsb\nisb\nnop\nnop\nnop\nmovs r0, #11\nstr r0, [r11], #4\nnop\nnop\nbx lr\n.ltorg\n` +
        `.org 0x200\nmovs r0, #20\nstr r0, [r11], #4\n${PEND(2)}\ndsb\nisb\nnop\nnop\nnop\nmovs r0, #21\nstr r0, [r11], #4\nbx lr\n.ltorg\n` +
        '.org 0x300\nmovs r0, #30\nstr r0, [r11], #4\nmov r9, lr\nmov r10, sp\nbx lr\n',
      { 16: 0x100, 17: 0x200, 18: 0x300 },
    );
    assert.equal(m.run().imm, 1);
    const seq = [];
    for (let a = 0x20000100; a < m.c.r[11]; a += 4) seq.push(m.mem.r32(a));
    assert.deepEqual(seq, [10, 20, 21, 30, 11]);
    assert.deepEqual([m.c.r[9] >>> 0, m.c.r[10]], [0xfffffff1, 0x20008000 - 0x40]);
    // ExecutionPriority / pending selection: group priority, then subpriority, then the lower exception number
    for (const [aircr, prios, want] of [
      [0x05fa0000, 0x0, [0, 1]],
      [0x05fa0000, 0x2020, [0, 1]],
      [0x05fa0000, 0x1020, [1, 0]],
      [0x05fa0400, 0x2030, [1, 0]], // PRIGROUP 4: same group 0x20, subpriority 0x00 before 0x10
    ]) {
      const s = irqMachine(
        `ldr r0, =0xe000ed0c\nldr r1, =${aircr}\nstr r1, [r0]\nldr r0, =0xe000e400\nldr r1, =${prios}\nstr r1, [r0]\nldr r11, =0x20000100\ncpsid i\n` +
          `ldr r6, =0xe000e100\nmovs r7, #3\nstr r7, [r6]\nldr r6, =0xe000e200\nstr r7, [r6]\ndsb\nisb\ncpsie i\nnop\nnop\nnop\nbkpt #1\n.ltorg\n` +
          '.org 0x100\nmovs r0, #0\nstr r0, [r11], #4\nbx lr\n.org 0x200\nmovs r0, #1\nstr r0, [r11], #4\nbx lr\n',
        { 16: 0x100, 17: 0x200 },
      );
      assert.equal(s.run().imm, 1);
      assert.deepEqual(
        [s.mem.r32(0x20000100), s.mem.r32(0x20000104)],
        want,
        `AIRCR ${aircr.toString(16)} IPR ${prios}`,
      );
    }
  },
);

test(
  'NMI is taken under PRIMASK and FAULTMASK, and its return keeps FAULTMASK; BASEPRI_MAX only raises',
  {
    skip: skipAsm,
  },
  () => {
    // ExecutionPriority: FAULTMASK boosts to -1, NMI is -2; DeActivate clears FAULTMASK except on return from NMI
    const m = irqMachine(
      'cpsid i\ncpsid f\nmovs r9, #0\nldr r0, =0xe000ed04\nmov r1, #0x80000000\nstr r1, [r0]\ndsb\nisb\nnop\nnop\n' +
        'mrs r2, faultmask\nmrs r3, primask\nbkpt #1\n.ltorg\n.org 0x100\nmovs r9, #1\nmrs r10, ipsr\nbx lr\n',
      { 2: 0x100 },
    );
    assert.equal(m.run().imm, 1);
    assert.deepEqual([m.c.r[9], m.c.r[10], m.c.r[2], m.c.r[3]], [1, 2, 1, 1]);
    // MSR BASEPRI_MAX (DDI0403E B5.2.3): written only when nonzero and below the current BASEPRI (or BASEPRI = 0);
    // priority bits the core does not implement (M4: 4 bits) read as zero
    const b = irqMachine(
      'movs r0, #0x40\nmsr basepri_max, r0\nmrs r1, basepri\nmovs r0, #0x60\nmsr basepri_max, r0\nmrs r2, basepri\n' +
        'movs r0, #0x20\nmsr basepri_max, r0\nmrs r3, basepri\nmovs r0, #0\nmsr basepri_max, r0\nmrs r4, basepri\n' +
        'movs r0, #0x2f\nmsr basepri, r0\nmrs r5, basepri\nmovs r0, #0x1f\nmsr basepri_max, r0\nmrs r8, basepri\nbkpt #1',
      {},
    );
    assert.equal(b.run().imm, 1);
    assert.deepEqual(
      [1, 2, 3, 4, 5, 8].map((i) => b.c.r[i]),
      [0x40, 0x40, 0x20, 0x20, 0x20, 0x10],
    );
  },
);

test('SCR.SLEEPONEXIT: after the last handler returns to Thread mode the core sleeps again', { skip: skipAsm }, () => {
  // ExceptionReturn: "if CurrentMode==Mode_Thread AND NestedActivation == 0 AND SCR.SLEEPONEXIT == '1' then
  // SleepOnExit()" (DDI0403E B1.5.8, DDI0419 B1.5.8); SCR at 0xE000ED10 (B3.2.7). Three interrupts from a source:
  // with SLEEPONEXIT the instruction after WFI runs after all three (here: when no interrupt comes any more), without
  // it after the first. Was: SCR read as 0 and writes were ignored.
  for (const [scr, core, want] of [
    [2, 'm4', 3],
    [0, 'm4', 1],
    [2, 'm0', 3],
    [2, 'm33', 3],
  ]) {
    const m = irqMachine(
      `movs r5, #0\nldr r0, =0xe000ed10\nmovs r1, #${scr}\nstr r1, [r0]\nldr r2, [r0]\nwfi\nmov r8, r5\nbkpt #1\n.ltorg\n` +
        '.org 0x100\nadds r5, #1\nbx lr',
      { 16: 0x100 },
      { core },
    );
    m.exc.addSource({ num: 16, period: 500, count: 3 });
    assert.equal(m.run().imm, 1, core);
    assert.deepEqual([m.c.r[2], m.c.r[8]], [scr, want], `${core} SCR = ${scr}`);
  }
});

test(
  'unprivileged access to NVIC, SCB or SysTick is a BusFault; STIR with CCR.USERSETMPEND is allowed',
  {
    skip: skipAsm,
  },
  () => {
    // DDI0403E B3.2.1 / B3.4.1 / B3.3.1: the System Control Space is privileged only; B3.2.8 CCR.USERSETMPEND lets
    // unprivileged code write STIR. Was: unprivileged code could enable interrupts and change priorities.
    const run = (asm, pre = '') => {
      const m = irqMachine(`${pre}movs r0, #1\nmsr control, r0\nisb\n${asm}\nbkpt #1\n.ltorg`, {});
      return m.run();
    };
    assert.match(
      run('ldr r0, =0xe000e100\nmovs r1, #1\nstr r1, [r0]').msg,
      /^BusFault: zapis do rejestru systemowego 0xe000e100 w trybie nieuprzywilejowanym/,
    );
    assert.match(run('ldr r0, =0xe000ed04\nldr r1, [r0]').msg, /^BusFault: odczyt z rejestru systemowego 0xe000ed04 /);
    assert.match(run('ldr r0, =0xe000e018\nldr r1, [r0]').msg, /^BusFault: odczyt z rejestru systemowego 0xe000e018 /);
    assert.match(run('ldr r0, =0xe000ef00\nmovs r1, #0\nstr r1, [r0]').msg, /^BusFault: zapis /);
    const ccr = 'ldr r0, =0xe000ed14\nldr r1, [r0]\nmovs r2, #2\norrs r1, r2\nstr r1, [r0]\n';
    assert.equal(run('ldr r0, =0xe000ef00\nmovs r1, #0\nstr r1, [r0]', ccr).imm, 1, 'STIR with USERSETMPEND');
    // privileged Thread mode and handlers keep full access
    const m = irqMachine(`ldr r0, =0xe000e100\nmovs r1, #1\nstr r1, [r0]\nldr r2, [r0]\nbkpt #1\n.ltorg`, {});
    assert.equal(m.run().imm, 1);
    assert.equal(m.c.r[2], 1);
  },
);

test(
  'SysTick with SYST_RVR = 0: no wrap from 0, and a running counter stops after its current count',
  {
    skip: skipAsm,
  },
  () => {
    // DDI0403E B3.3.1: "Writing a value of zero to the SYST_RVR disables the counter on the next wrap. The SysTick
    // counter logic maintains this counter value of zero after the wrap." Was: one SysTick exception every cycle.
    const run = (pre) => {
      const m = irqMachine(
        `movs r5, #0\nldr r2, =0xe000e010\nmovs r3, #0\n${pre}movs r4, #200\n1: subs r4, #1\nbne 1b\n` +
          'ldr r6, [r2]\nldr r7, [r2, #8]\nbkpt #1\n.ltorg\n.org 0x100\nadds r5, #1\nbx lr',
        { 15: 0x100 },
      );
      assert.equal(m.run().imm, 1);
      return [m.c.r[5], m.c.r[6] >>> 0, m.c.r[7]];
    };
    // enabled with LOAD = 0 and VAL = 0: never counts, COUNTFLAG stays 0
    assert.deepEqual(run('str r3, [r2, #4]\nstr r3, [r2, #8]\nmovs r0, #7\nstr r0, [r2]\n'), [0, 7, 0]);
    // LOAD = 99, then LOAD = 0 while running: the count in progress ends (one exception, COUNTFLAG), then it stays at 0
    assert.deepEqual(
      run('movs r0, #99\nstr r0, [r2, #4]\nstr r3, [r2, #8]\nmovs r0, #7\nstr r0, [r2]\nstr r3, [r2, #4]\n'),
      [1, 0x10007, 0],
    );
    // a new nonzero LOAD restarts it: 600 cycles with LOAD = 99 give several exceptions
    const [n] = run('str r3, [r2, #4]\nstr r3, [r2, #8]\nmovs r0, #7\nstr r0, [r2]\nmovs r0, #99\nstr r0, [r2, #4]\n');
    assert.ok(n >= 3 && n <= 8, `restarted: ${n} exceptions`);
  },
);
