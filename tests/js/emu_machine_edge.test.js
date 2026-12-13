'use strict';
// Machine.run / Machine.loop on small hand-made programs: limits, stack overflow, the reset vector and segments in
// the core's register area. Expected behaviour from the Armv7-M ARM (DDI0403E): B1.5.5 (reset: SP_main and the
// reset vector from words 0 and 1 of the vector table), B3.1 Table B3-1 (0xE0000000 and up: PPB and vendor system
// area, no memory) and the ELF gABI (program headers).
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL } = require('./helpers.js');

const FLASH = 0x08000000,
  RAM = 0x20000000;

/**
 * ELF32 ARM executable: a vector table {sp0, reset = FLASH + 8 | 1} and `code` (halfwords) at FLASH + 8 in a
 * PT_LOAD R+X segment, and RAM (NOBITS) of `ram` bytes; `extra`: more program headers [{paddr, vaddr, filesz, memsz}].
 */
function progELF(code, { sp0 = RAM + 0x1000, ram = 0x1000, reset = FLASH + 9, extra = [] } = {}) {
  const text = Buffer.alloc(8 + 2 * code.length);
  text.writeUInt32LE(sp0 >>> 0, 0);
  text.writeUInt32LE(reset >>> 0, 4);
  code.forEach((h, i) => text.writeUInt16LE(h, 8 + 2 * i));
  const shstr = Buffer.from('\0.text\0.bss\0.shstrtab\0');
  const phs = [
    { type: 1, off: 0x100, vaddr: FLASH, paddr: FLASH, filesz: text.length, memsz: text.length, flags: 5 },
    { type: 1, off: 0x100, vaddr: RAM, paddr: RAM, filesz: 0, memsz: ram, flags: 6 },
    ...extra.map((e) => Object.assign({ type: 1, off: 0x100, flags: 6 }, e)),
  ];
  const strOff = 0x100 + text.length;
  const shoff = (strOff + shstr.length + 3) & ~3;
  const out = Buffer.alloc(shoff + 40 * 4);
  out.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1], 0);
  out.writeUInt16LE(2, 16); // ET_EXEC
  out.writeUInt16LE(40, 18); // EM_ARM
  out.writeUInt32LE(1, 20);
  out.writeUInt32LE(reset >>> 0, 24);
  out.writeUInt32LE(52, 28); // e_phoff
  out.writeUInt32LE(shoff, 32);
  out.writeUInt32LE(0x05000400, 36); // EABI5, hard-float
  out.writeUInt16LE(52, 40);
  out.writeUInt16LE(32, 42);
  out.writeUInt16LE(phs.length, 44);
  out.writeUInt16LE(40, 46);
  out.writeUInt16LE(4, 48);
  out.writeUInt16LE(3, 50);
  phs.forEach((p, i) => {
    const o = 52 + 32 * i;
    [p.type, p.off, p.vaddr, p.paddr, p.filesz, p.memsz, p.flags, 4].forEach((v, k) =>
      out.writeUInt32LE(v >>> 0, o + 4 * k),
    );
  });
  out.set(text, 0x100);
  out.set(shstr, strOff);
  const sh = (i, name, type, flags, addr, off, size) =>
    [name, type, flags, addr, off, size, 0, 0, 4, 0].forEach((v, k) =>
      out.writeUInt32LE(v >>> 0, shoff + 40 * i + 4 * k),
    );
  sh(1, 1, 1, 6, FLASH, 0x100, text.length); // .text: PROGBITS, ALLOC + EXECINSTR
  sh(2, 7, 8, 3, RAM, strOff, ram); // .bss: NOBITS, ALLOC + WRITE
  sh(3, 12, 3, 0, 0, strOff, shstr.length); // .shstrtab
  return CL.ELF.parseELF(new Uint8Array(out));
}

test('stack overflow below the start of RAM is reported as such, with the faulting access', () => {
  // push {r0-r7}; b <push>: SP walks down from RAM + 0x1000 past the start of RAM
  const r = CL.Machine.run(progELF([0xb4ff, 0xe7fd]), { core: CL.Timing.CORES.m4, maxIns: 1e5 });
  assert.equal(r.halted.kind, 'fault', JSON.stringify(r.halted));
  assert.match(r.halted.msg, /Przepełnienie stosu/);
  assert.match(r.halted.msg, /0x20000000/);
  assert.match(r.halted.msg, /spoza mapy pamięci @0x1fff/);
});

test('a wild store far from the stack keeps the plain memory-fault message', () => {
  // movs r0, #3; lsls r0, r0, #28 (0x30000000); str r0, [r0]
  const r = CL.Machine.run(progELF([0x2003, 0x0700, 0x6000, 0xe7fe]), { core: CL.Timing.CORES.m4, maxIns: 1e5 });
  assert.equal(r.halted.kind, 'fault');
  assert.doesNotMatch(r.halted.msg, /Przepełnienie stosu/);
  assert.match(r.halted.msg, /@0x30000000/);
});

test('a reset vector outside the program stops with a message instead of running garbage', () => {
  assert.throws(
    () => CL.Machine.run(progELF([0xe7fe], { reset: 0x30000001 }), { core: CL.Timing.CORES.m4, maxIns: 1e4 }),
    /Wektor resetu \(0x30000000\) nie wskazuje kodu programu/,
  );
  assert.throws(
    () => CL.Machine.loop(progELF([0xe7fe], { reset: 0 }), { core: 'm4', next: () => true, done() {} }),
    /Brak wektora resetu/,
  );
});

test('Machine.loop: start-up code that never reaches the first iteration stops (no maxIns given)', () => {
  // b . at the reset vector; the accuracy tab calls loop() without maxIns
  const t0 = Date.now();
  const r = CL.Machine.loop(progELF([0xe7fe]), { core: 'm4', perIter: 1e5, next: () => true, done() {} });
  assert.equal(r.halted.kind, 'limit');
  assert.match(r.halted.msg, /nie doszedł do pierwszej iteracji/);
  assert.ok(r.ins <= 4e5 + 1e5, String(r.ins));
  assert.ok(Date.now() - t0 < 20000);
});

test('Machine.loop: a program that does not come back after an iteration stops too', () => {
  // bkpt #0x70; bkpt #0x71; b . (CL_ACC_NEXT, CL_ACC_DONE, then stuck)
  let n = 0;
  const r = CL.Machine.loop(progELF([0xbe70, 0xbe71, 0xe7fe]), {
    core: 'm4',
    perIter: 1e5,
    next: () => true,
    done() {
      n++;
    },
  });
  assert.equal(n, 1);
  assert.equal(r.iters, 1);
  assert.equal(r.halted.kind, 'limit');
  assert.match(r.halted.msg, /nie wrócił do pętli iteracji/);
});

test('segment contents placed at 0xE0000000 or above (core registers) give a clear error', () => {
  const elf = progELF([0xe7fe], { extra: [{ paddr: 0xe000e000, vaddr: 0xe000e000, filesz: 8, memsz: 8 }] });
  assert.throws(() => CL.Machine.run(elf, { core: CL.Timing.CORES.m4, maxIns: 1e4 }), /obszarze rejestrów rdzenia/);
});

test('an empty segment over the system registers gets no RAM: accesses there still reach the register model', () => {
  const elf = progELF([0xe7fe], { extra: [{ paddr: 0xe000e000, vaddr: 0xe000e000, filesz: 0, memsz: 0x100 }] });
  const { mem } = CL.Machine.buildMemory(elf);
  assert.equal(mem.find(0xe000e010), null);
  assert.ok(mem.find(RAM + 0x10), 'RAM is still there');
  assert.ok(mem.find(FLASH + 8), 'flash is still there');
});

test('a call through a pointer into the peripheral or system area faults at once (Execute Never)', () => {
  // ldr r0, [pc, #4]; bx r0; b .; nop; .word target. Armv7-M B3.1 Table B3-1: Peripheral (0x40000000-0x5FFFFFFF)
  // and System (0xE0000000-) are XN; was: the zeros read from the peripheral area ran as MOVS r0, r0 until the
  // instruction limit, with a decoded instruction kept for every address (gigabytes for 5 million instructions)
  for (const [target, core, re] of [
    [0x40021001, 'm4', /MemManage \(IACCVIOL\).*0x40021000.*peryferiów/],
    [0xe000e011, 'm33', /MemManage \(IACCVIOL\).*0xe000e010.*systemowych/],
    [0x40021001, 'm0', /HardFault.*0x40021000/],
  ]) {
    const code = [0x4801, 0x4700, 0xe7fe, 0xbf00, target & 0xffff, target >>> 16];
    const r = CL.Machine.run(progELF(code), { core: CL.Timing.CORES[core], maxIns: 1e6 });
    assert.equal(r.halted.kind, 'fault', `${core}: ${JSON.stringify(r.halted)}`);
    assert.match(r.halted.msg, re);
    assert.ok(r.ins < 10, `${core}: ${r.ins} instructions`);
  }
});
