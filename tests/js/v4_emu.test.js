'use strict';
// CortexLab 4.0 emulator audit: regression tests for the bugs found by differential testing against Unicorn
// (QEMU, Cortex-M0/M3/M4/M7/M33 models) and qemu-arm -cpu cortex-m55 (MVE), by fuzzing the ELF parser and by
// checking the exception model against the Armv7-M / Armv8-M ARM.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { CL, load, HAVE_LLVM_MC, assemble } = require('./helpers.js');

const skipAsm = !HAVE_LLVM_MC && 'llvm-mc not available';
const T = CL.Thumb;

function bytesOf(list) {
  const bytes = [];
  for (const i of list) {
    if (i.size === 4) bytes.push((i.raw >>> 16) & 255, (i.raw >>> 24) & 255, i.raw & 255, (i.raw >>> 8) & 255);
    else bytes.push(i.raw & 255, (i.raw >>> 8) & 255);
  }
  return Uint8Array.from(bytes);
}

/** Runs `asm` + BKPT on a bare CPU of core `coreId` (no exception model). */
function run(asm, coreId, setup, triple) {
  const p = CL.Timing.CORES[coreId];
  const tri = triple || { m0: 'v6m', m0p: 'v6m', m3: 'v7m', m4: 'v7em', m7: 'v7em', m33: 'v8m', m55: 'v81m' }[coreId];
  const list = assemble(asm + '\nbkpt #0', tri);
  const mem = new T.Memory();
  mem.add(0x08000000, 0x1000, 'flash', false);
  mem.add(0x20000000, 0x10000, 'ram', false);
  mem.load(0x08000000, bytesOf(list));
  const c = new T.CPU(mem);
  if (!p.mve) c.noMve();
  c.isa = T.isaOf(p);
  c.resetCcr();
  c.pc = 0x08000000;
  c.r[13] = 0x20008000;
  if (setup) setup(c, mem);
  c.run(10000);
  return c;
}

// ---------------------------------------------------------------- MVE scalar FP16 (Armv8.1-M)

test('VCVTA.S32/U32.F16 rounds to nearest with ties away from zero (was: towards zero)', { skip: skipAsm }, () => {
  const cvt = (asm, h) => run(asm, 'm55', (c) => (c.s[0] = h)).s[1] | 0;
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

// ---------------------------------------------------------------- Armv6-M instruction set

test('Cortex-M0: Thumb-2 and DSP instructions fault (HardFault) instead of executing', { skip: skipAsm }, () => {
  // assembled for Armv7E-M, executed on the M0 model
  for (const asm of [
    'cbz r0, 1f\nnop\n1:',
    'it eq\nmoveq r0, r1',
    'sdiv r0, r1, r2',
    'ldr.w r0, [sp, #4]',
    'movw r0, #0x1234',
    'sadd16 r0, r1, r2',
    'clz r0, r1',
    'ldrex r0, [sp]',
    'clrex',
  ]) {
    const c = run(asm, 'm0', null, 'v7em');
    assert.equal(c.halted.kind, 'fault', asm);
    assert.match(c.halted.msg, /^HardFault/, asm);
    assert.match(c.halted.msg, /ARMv6-M/, asm);
  }
  // the Armv6-M 32-bit instructions run (BL, MRS, MSR, DMB, DSB, ISB)
  const c = run('bl 1f\n1: mrs r0, primask\nmsr primask, r0\ndmb\ndsb\nisb', 'm0', null, 'v6m');
  assert.equal(c.halted.kind, 'bkpt', JSON.stringify(c.halted));
});

// ---------------------------------------------------------------- ELF parser robustness

function demoElf() {
  load(['demo_data.js']);
  const ex = Object.values(CL.DEMO.examples)[0];
  return new Uint8Array(zlib.gunzipSync(Buffer.from(Object.values(ex.builds)[0], 'base64')));
}

test('ELF: a segment or section of impossible size gives a readable error, not a RangeError', () => {
  const base = demoElf();
  const dv0 = new DataView(base.buffer, base.byteOffset);
  const phoff = dv0.getUint32(28, true),
    shoff = dv0.getUint32(32, true),
    shnum = dv0.getUint16(48, true);
  // PT_LOAD p_memsz = 2 GB: Machine.run used to fail allocating it ("Array buffer allocation failed")
  for (const v of [0x7fffffff, 0x80000000, 0xfffffff0]) {
    const u8 = Uint8Array.from(base);
    new DataView(u8.buffer).setUint32(phoff + 20, v, true);
    assert.throws(
      () => CL.ELF.parseELF(u8),
      (e) => e.constructor === Error && /Uszkodzony plik ELF/.test(e.message),
    );
  }
  // an allocated section without file contents (.bss) of 2 GB
  const u8 = Uint8Array.from(base);
  const dv = new DataView(u8.buffer);
  let done = false;
  for (let i = 0; i < shnum && !done; i++) {
    const o = shoff + 40 * i;
    if (dv.getUint32(o + 4, true) === 8 && dv.getUint32(o + 8, true) & 2) {
      dv.setUint32(o + 20, 0x80000000, true);
      done = true;
    }
  }
  assert.ok(done);
  assert.throws(() => CL.ELF.parseELF(u8), /Uszkodzony plik ELF: sekcja .* niemożliwy rozmiar/);
  // the unmodified file still loads and runs
  assert.ok(CL.ELF.parseELF(base).funcs.length > 0);
});

test('ELF: randomly damaged files give a Polish Error quickly (fuzzing, fixed seed)', () => {
  const base = demoElf();
  let seed = 7;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const t0 = Date.now();
  for (let it = 0; it < 400; it++) {
    let u8 = Uint8Array.from(base);
    if (it % 4 === 0) u8 = u8.subarray(0, Math.floor(rnd() * u8.length));
    else {
      const n = 1 + Math.floor(rnd() * 30);
      for (let k = 0; k < n; k++) {
        // half of the flips go to the headers (ELF header, program and section headers)
        const o =
          rnd() < 0.5
            ? Math.floor(rnd() * u8.length)
            : rnd() < 0.3
              ? Math.floor(rnd() * 52)
              : u8.length - 1 - Math.floor(rnd() * 1200);
        u8[o] = Math.floor(rnd() * 256);
      }
    }
    try {
      const elf = CL.ELF.parseELF(u8);
      CL.ELF.sizeStats(elf);
      for (const f of elf.funcs.slice(0, 10)) CL.ELF.lineFor(elf, f.addr);
    } catch (e) {
      assert.equal(e.constructor, Error, `iteration ${it}: ${e.stack}`);
      assert.match(e.message, /[ąćęłńóśźż]|ELF|plik/i, `iteration ${it}`);
    }
  }
  assert.ok(Date.now() - t0 < 5000, 'fuzzing took too long');
});

// ---------------------------------------------------------------- exception model (nvic.js)

const VT = 0x20000000;
/** Code at 0x08000000 (handlers placed with .org), vectors {exception: code offset}, run until a BKPT. */
function irqMachine(asm, vectors, opts = {}) {
  const list = assemble(asm, 'v7em');
  const mem = new T.Memory();
  mem.add(0x08000000, 0x1000, 'flash', false);
  mem.add(0x20000000, 0x10000, 'ram', false);
  mem.load(0x08000000, bytesOf(list));
  const c = new T.CPU(mem);
  const timer = new CL.Timing.Timer({ id: opts.core || 'm4' });
  c.timer = timer;
  if (!timer.p.mve) c.noMve();
  c.isa = T.isaOf(timer.p);
  c.resetCcr();
  const exc = new CL.NVIC.Exc(c, timer, { nIrq: 32, vtor: VT, window: 'all' });
  c.exc = exc;
  mem.sysRead = (a) => {
    const v = exc.read(a);
    return v !== null ? v : 0;
  };
  mem.sysWrite = (a, v, size) => exc.write(a, v, size);
  for (const [n, off] of Object.entries(vectors)) mem.w32(VT + 4 * n, (0x08000000 + off) | 1);
  c.pc = 0x08000000;
  c.r[13] = 0x20008000;
  const go = () => {
    c.halted = null;
    c.run(20000);
    assert.equal(c.halted.kind, 'bkpt', JSON.stringify(c.halted));
    return c.halted.imm;
  };
  return { c, exc, timer, go };
}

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
    );
    assert.equal(m.go(), 1);
    assert.ok(m.timer.now() < 200, `WFI slept: ${m.timer.now()} cycles`);
    assert.equal(m.go(), 2, 'the interrupt is taken after CPSIE');
    assert.equal(m.go(), 3);
    // with BASEPRI masking the interrupt instead (not a wake-up event) the core waits for the SysTick event
    const b = irqMachine(
      'movs r0, #0x10\nmsr basepri, r0\nldr r0, =0xe000e400\nmovs r1, #0x20\nstr r1, [r0]\n' +
        'ldr r0, =0xe000e014\nldr r1, =9999\nstr r1, [r0]\nldr r0, =0xe000e010\nmovs r1, #5\nstr r1, [r0]\n' +
        'ldr r0, =0xe000e100\nmovs r1, #1\nstr r1, [r0]\nldr r0, =0xe000e200\nstr r1, [r0]\ndsb\nisb\n' +
        'wfi\nbkpt #1\n.ltorg\n.org 0x200\nbkpt #2\nbx lr',
      { 16: 0x200 },
    );
    assert.equal(b.go(), 1);
    assert.ok(b.timer.now() >= 9999, `WFI woke early: ${b.timer.now()} cycles`);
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
    );
    const intervals = (m) => {
      const t = [];
      while (m.go() === 2) t.push(m.timer.now());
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
  );
  assert.equal(m.go(), 3);
  const { c } = m;
  assert.ok(c.r[4] > 300 && c.r[4] < 900, `SYST_CVR after the stop = ${c.r[4]}`);
  assert.equal(c.r[5], c.r[4], 'the stopped counter does not move');
  const t0 = m.timer.now();
  assert.equal(m.go(), 2);
  const d = m.timer.now() - t0;
  // the interrupt comes SYST_CVR + 1 cycles after the enabling store (+ the store and the exception entry)
  assert.ok(d > c.r[4] && d < c.r[4] + 40, `interrupt ${d} cycles after enabling, SYST_CVR = ${c.r[4]}`);
  assert.equal(m.go(), 1);
});

test('vector table: weak aliases of the default handler are not handlers (SysTick source without a procedure)', () => {
  // runtime/cl_startup.c: NMI_Handler … SysTick_Handler are weak aliases of cl_Default_Handler. handlerMap gave all of
  // them the first vector pointing there (NMI = 2), so a SysTick source in a program without SysTick_Handler ran as
  // a non-maskable NMI. Now such a source is reported as missing and the program runs to the end.
  load(['demo_data.js']);
  const ex = CL.DEMO.examples;
  const elfOf = (e) =>
    CL.ELF.parseELF(new Uint8Array(zlib.gunzipSync(Buffer.from(Object.values(e.builds)[0], 'base64'))));
  const elf = elfOf(ex.double);
  const def = elf.funcs.find((f) => f.name === 'cl_Default_Handler');
  assert.ok(def && def.aliases.includes('SysTick_Handler'), 'the build has the weak alias');
  const r = CL.Machine.run(elf, { core: 'm4', irq: { sources: [{ handler: 'SysTick_Handler', period: 1000 }] } });
  assert.equal(r.halted.kind, 'exit', JSON.stringify(r.halted));
  assert.deepEqual(r.irq.warn, ['Nie znaleziono „SysTick_Handler” w tablicy wektorów']);
  for (const nm of ['SysTick_Handler', 'PendSV_Handler', 'NMI_Handler', 'cl_Default_Handler', 'Reset_Handler'])
    assert.ok(!r.irq.handlers.includes(nm), nm);
  assert.ok(r.irq.handlers.includes('HardFault_Handler'), 'HardFault_Handler (alias of cl_HardFault) stays');
  // a program with its own SysTick_Handler: exception 15, as before
  const irq = elfOf(ex.irq);
  const { mem } = CL.Machine.buildMemory(irq);
  CL.Machine.loadSegments(irq, mem, false);
  const map = CL.NVIC.handlerMap(irq, mem, CL.Machine.vectorBase(irq), 16 + 128);
  assert.equal(map.byName.SysTick_Handler, 15);
  assert.equal(map.byName.HardFault_Handler, 3);
  assert.equal(map.byName.NMI_Handler, undefined);
});
// ---------------------------------------------------------------- golden cases from Unicorn 2.1.4 (QEMU)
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-v4-'));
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
