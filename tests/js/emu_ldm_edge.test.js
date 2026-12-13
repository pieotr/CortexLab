'use strict';
// LDM/STM (32-bit encodings) and system-register loads narrower than a word. Expected behaviour from the Armv7-M ARM
// (DDI0403E): A7.7.40 LDM, A7.7.41 LDMDB, A7.7.99 POP, A7.7.159 STM, A7.7.160 STMDB, A7.7.101 PUSH (UNPREDICTABLE
// cases; QEMU and the emulator treat them as UNDEFINED) and B3.4.9 NVIC_IPRn (byte-accessible priority fields).
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL } = require('./helpers.js');

const T = CL.Thumb;
const CODE = 0x08000000,
  RAM = 0x20000000;

/** Runs halfwords `hws` followed by BKPT #0 on core `coreId`; r0…r3 preset from `regs`. */
function exec(hws, coreId, regs = {}) {
  const p = CL.Timing.CORES[coreId];
  const mem = new T.Memory();
  mem.add(CODE, 0x1000, 'flash', false);
  mem.add(RAM, 0x10000, 'ram', false);
  const bytes = [];
  for (const h of hws.concat([0xbe00])) bytes.push(h & 255, h >>> 8);
  mem.load(CODE, Uint8Array.from(bytes));
  for (let i = 0; i < 16; i++) mem.w32(RAM + 0x4000 + 4 * i, 0x1000 + i);
  const c = new T.CPU(mem);
  if (!p.mve) c.noMve();
  c.isa = T.isaOf(p);
  c.resetCcr();
  c.pc = CODE;
  c.r[13] = RAM + 0x8000;
  for (const [k, v] of Object.entries(regs)) c.r[+k] = v >>> 0;
  c.run(100);
  return c;
}

const faulted = (c) => c.halted && c.halted.kind === 'fault';

// encoding T2 of LDM / STM (A7.7.40, A7.7.159) and T1 of LDMDB / STMDB (A7.7.41, A7.7.160): hw1 = op | W << 5 | Rn
const LDM = 0xe890,
  LDMDB = 0xe910,
  STM = 0xe880,
  STMDB = 0xe900;

for (const core of ['m3', 'm4', 'm7', 'm33']) {
  test(`${core}: UNPREDICTABLE LDM/STM encodings stop the program instead of executing`, () => {
    const cases = [
      // BitCount(registers) < 2
      ['LDM r1, {r2}', LDM | 1, 0x0004],
      ['LDM r1!, {r2}', LDM | 0x20 | 1, 0x0004],
      ['LDMDB r1!, {r11}', LDMDB | 0x20 | 1, 0x0800],
      ['LDMDB r1!, {pc}', LDMDB | 0x20 | 1, 0x8000],
      ['STM r1!, {r10}', STM | 0x20 | 1, 0x0400],
      ['STMDB r1, {r2}', STMDB | 1, 0x0004],
      // SP in the list; PC in a store; PC and LR in a load
      ['LDM r1, {r2, sp}', LDM | 1, 0x2004],
      ['STM r1, {r2, sp}', STM | 1, 0x2004],
      ['STMDB r1!, {r2, pc}', STMDB | 0x20 | 1, 0x8004],
      ['LDM r1, {r2, lr, pc}', LDM | 1, 0xc004],
      // writeback with the base register in the list
      ['LDM r1!, {r1, r2}', LDM | 0x20 | 1, 0x0006],
      ['LDMDB r1!, {r0, r1}', LDMDB | 0x20 | 1, 0x0003],
      ['STM r1!, {r1, r2}', STM | 0x20 | 1, 0x0006],
      // Rn = PC
      ['STM pc, {r1, r2}', STM | 15, 0x0006],
      ['LDMDB pc, {r1, r2}', LDMDB | 15, 0x0006],
    ];
    for (const [name, hw1, hw2] of cases) {
      const c = exec([hw1, hw2], core, { 1: RAM + 0x4010 });
      assert.ok(faulted(c), `${name}: ${JSON.stringify(c.halted)}`);
    }
  });

  test(`${core}: valid LDM/STM edge cases still execute (base in the list without writeback, two registers)`, () => {
    // LDM r1, {r1, r2}: the base is loaded (no writeback), A7.7.40
    let c = exec([LDM | 1, 0x0006], core, { 1: RAM + 0x4010 });
    assert.equal(c.halted.kind, 'bkpt');
    assert.equal(c.r[1], 0x1004);
    assert.equal(c.r[2], 0x1005);
    // LDMDB r1!, {r2, r3}: writeback = start address
    c = exec([LDMDB | 0x20 | 1, 0x000c], core, { 1: RAM + 0x4010 });
    assert.equal(c.halted.kind, 'bkpt');
    assert.deepEqual([c.r[1], c.r[2], c.r[3]], [RAM + 0x4008, 0x1002, 0x1003]);
    // STM r1, {r1, r2} (no writeback): stores the base value
    c = exec([STM | 1, 0x0006, 0x6808 /* ldr r0, [r1] */], core, { 1: RAM + 0x4010, 2: 7 });
    assert.equal(c.halted.kind, 'bkpt');
    assert.equal(c.r[0], RAM + 0x4010);
    // PUSH.W {r4, lr} and POP.W {r4, r5}
    c = exec([0xe92d, 0x4010, 0xe8bd, 0x0030], core, { 4: 0x44 });
    assert.equal(c.halted.kind, 'bkpt');
    assert.equal(c.r[13], RAM + 0x8000);
    assert.equal(c.r[4], 0x44);
  });
}

test('LDRB of NVIC_IPR gives one priority byte also when the bus handler ignores the access size', () => {
  // Machine.run's sysRead takes only the address; B3.4.9: each NVIC_IPRn byte is the priority of one interrupt, so
  // LDRB of IP[17] (CMSIS NVIC_GetPriority) must not see the neighbours IP[18], IP[19], IP[20]
  const c = exec([], 'm4');
  const timer = new CL.Timing.Timer({ id: 'm4' });
  c.timer = timer;
  const exc = new CL.NVIC.Exc(c, timer, { nIrq: 32, vtor: RAM });
  c.exc = exc;
  c.mem.sysRead = (a) => {
    const v = exc.read(a);
    return v !== null ? v : 0;
  };
  c.mem.sysWrite = (a, v, size) => exc.write(a, v, size);
  c.mem.w32(0xe000e410, 0x80604020); // IP[16..19] = 0x20, 0x40, 0x60, 0x80 (4 priority bits: kept as is)
  c.mem.w32(0xe000e414, 0xf0e0d0c0);
  assert.equal(c.mem.r8(0xe000e411), 0x40);
  assert.equal(c.mem.r8(0xe000e413), 0x80);
  assert.equal(c.mem.r16(0xe000e412), 0x8060);
  assert.equal(c.mem.r32(0xe000e410), 0x80604020);
  // SHPR3 byte 3 = SysTick priority (B3.2.12)
  c.mem.w8(0xe000ed23, 0xa0);
  assert.equal(c.mem.r8(0xe000ed23), 0xa0);
  assert.equal(c.mem.r8(0xe000ed22), 0);
});
