'use strict';
// Memory model of the STM32G4 (timing.js MEM_G4: the core's prefetch unit, 64-bit flash reads, ART caches, code
// fetched over the System bus, bus-matrix slave changes). Expected values are cycles measured on the NUCLEO-G474RE
// (STM32G474RE, Cortex-M4F r0p1) on 2026-12-10 (tests/calib/measurements/nucleo_g474re_2026-12-10.md), named by phase
// and case of tests/calib/board/g474_cases.h: D = 170 MHz, 4 WS, ART off; F = code in SRAM1 (System bus);
// X16 = 16 MHz, 0 WS; XC = 170 MHz, 4 WS, ART on. Where the model differs from the board, the comment says so.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, HAVE_LLVM_MC, assemble } = require('./helpers.js');

const skip = !HAVE_LLVM_MC && 'llvm-mc not available';
const T = CL.Timing;
const G4 = (over) => Object.assign({}, T.MEM_G4, over);
const NOART = G4({ art: false });
const FLASH = 0x08000000;

/** Instructions of `asm` placed at `base` (assembled at 0x0800_0000 and moved). */
function at(asm, base = FLASH) {
  const list = assemble(asm, 'v7em');
  for (const ins of list) {
    ins.addr += base - FLASH;
    if (ins.target >= 0) ins.target += base - FLASH;
  }
  return list;
}
/** Cycles of `list` (instructions in execution order) on a Cortex-M4 with memory `mem`; ctxOf(ins, i) adds to the
 *  run-time context (taken, ea). */
function run(list, mem, ctxOf) {
  const t = new T.Timer(Object.assign({}, T.CORES.m4, { mem }));
  list.forEach((ins, i) =>
    t.account(
      ins,
      true,
      Object.assign({ inIT: false, taken: false, ea: 0x20000000, divA: 100, divB: 7 }, ctxOf ? ctxOf(ins, i) : {}),
    ),
  );
  return t.now();
}
const rep = (asm, n) => Array(n).fill(asm).join('\n');
/** Cycles per copy: difference between n2 and n1 copies. */
const per = (f, n1, n2) => (f(n2) - f(n1)) / (n2 - n1);
const taken = (ins) => ({ taken: ins.target >= 0 });

test('STM32G4 flash without ART: 64-bit reads, 6 cycles per 8 bytes of straight code (D: alu)', { skip }, () => {
  // ADDS: 2 bytes, 1 cycle; D alu 1.5 per copy (A: 1)
  assert.equal(
    per((n) => run(at(rep('adds r0, #1', n)), NOART), 16, 32),
    1.5,
  );
  // ADD.W: 4 bytes, 6 cycles per 8 bytes = 3 (D add32 3; A: 1)
  assert.equal(
    per((n) => run(at(rep('add.w r0, r0, #1', n)), NOART), 16, 32),
    3,
  );
});

test('STM32G4 flash without ART: branch targets read again, the read under way finishes first', { skip }, () => {
  // D b_fwd: B to the next halfword 5 cycles (A: 2)
  assert.equal(
    per((n) => run(at(rep('b 1f\n1:', n)), NOART, taken), 20, 40),
    5,
  );
  // D b_unal16: B, ADDS at the target: 9 per pair; dual_mov_b: MOVS, B: 8.5 per pair
  assert.equal(
    per((n) => run(at('nop\nnop\nnop\nnop\n' + rep('b 1f\n1: adds r0, #1', n)), NOART, taken), 8, 16),
    9,
  );
  assert.equal(
    per((n) => run(at('nop\nnop\nnop\nnop\n' + rep('movs r0, #1\nb 1f\n1:', n)), NOART, taken), 8, 16),
    8.5,
  );
  // D loop_subs_bne: SUBS + BNE at 8n+4, the core has fetched the next line already: 2 reads per iteration
  // (board 9.81, model 10)
  const [n1, n2, n3, n4, n5, n6, subs, bne] = at('nop\nnop\nnop\nnop\nnop\nnop\n1: subs r0, r0, #1\nbne 1b');
  const loopRun = (k) => run([n1, n2, n3, n4, n5, n6, ...Array(k).fill([subs, bne]).flat()], NOART, taken);
  assert.equal(per(loopRun, 10, 30), 10);
});

test('STM32G4 code in SRAM1 over the System bus: one cycle more per word (F)', { skip }, () => {
  const SRAM = 0x2000c000;
  // F add32: 2 cycles per ADD.W (A: 1); code in CCM over the I-bus (phase E): 1
  assert.equal(
    per((n) => run(at(rep('add.w r0, r0, #1', n), SRAM), G4()), 8, 16),
    2,
  );
  assert.equal(
    per((n) => run(at(rep('add.w r0, r0, #1', n), 0x10000000), G4()), 8, 16),
    1,
  );
  // F b_fwd 4 (A 2)
  assert.equal(
    per((n) => run(at(rep('b 1f\n1:', n), SRAM), G4(), taken), 20, 40),
    4,
  );
  // F vldr_x4: 8 per 4 VLDR of SRAM data, the data phase uses the cycle the code fetch leaves free
  assert.equal(
    per((n) => run(at(rep('vldr s0, [r2]', n), SRAM), G4(), () => ({ ea: 0x2000a000 })), 8, 16),
    2,
  );
  // F ldr_x4: 6 per 4 LDR (2 words of code, 4 of data)
  assert.equal(
    per((n) => run(at(rep('ldr r0, [r2]', n), SRAM), G4(), () => ({ ea: 0x2000a000 })), 16, 32),
    1.5,
  );
});

test('STM32G4 ART data cache: 8 lines of 4 × 64 bits (XC: ldr_flash_s32)', { skip }, () => {
  const one = at('ldr r0, [r3], #32')[0];
  // cycles of the second of `passes` walks over n words of flash `stride` bytes apart
  const walk = (n, stride, passes) =>
    run(Array(n * passes).fill(one), G4(), (ins, i) => ({ ea: 0x08020000 + stride * (i % n) }));
  const second = (n, stride) => (walk(n, stride, 2) - walk(n, stride, 1)) / n;
  // 8 lines fit (RM0440 3.3.3: 8 lines of the D-cache): the second walk hits, a pipelined LDR 1 cycle (TRM M4 3.3.3)
  assert.equal(second(8, 32), 1, '8 lines');
  // 9 lines of 32 B do not (LRU): every load reads the flash again, at least the read time ws + 1 = 5 (RM0440 3.3.3,
  // 4 WS); the board gives 6.44 per load (XC ldr_flash_s32), docs/timing-model.md lists the difference
  assert.ok(second(9, 32) >= 5, `9 lines: ${second(9, 32)}`);
  assert.ok(second(20, 32) >= 5, `20 lines: ${second(20, 32)}`);
  // 20 words in 3 lines: hits
  assert.equal(second(20, 4), 1, 'stride 4');
});

test('STM32G4 bus matrix: back-to-back accesses to another slave (X16 groups i, m)', { skip }, () => {
  const ideal = { model: 'ideal', swPen: 1 };
  // r3 points to the flash (calib_xconst), r2 to SRAM1; X16 ldr_flash_ldr 4 per copy (without the rule 2)
  const ea = (ins) => ({ ea: ins.ops.includes('r3') ? 0x08030000 : 0x20007db8 });
  const pair = (asm, mem) => per((n) => run(at(rep(asm, n)), mem, ea), 8, 16);
  assert.equal(pair('ldr r0, [r3, #4]\nldr r1, [r2, #24]', ideal), 4);
  assert.equal(pair('ldr r0, [r3, #4]\nldr r1, [r2, #24]', { model: 'ideal' }), 2);
  assert.equal(pair('str r1, [r2, #24]\nldr r0, [r3, #4]', ideal), 4, 'str_ldr_flash');
  // a single change after a non-pipelined access is free: f_s_ld, s_f_ld 5
  assert.equal(pair('ldr r0, [r3, #4]\nldr r1, [r2, #24]\nnop\nnop', ideal), 5);
  assert.equal(pair('ldr r1, [r2, #24]\nldr r0, [r3, #4]\nnop\nnop', ideal), 5);
  // ... but not before a store: l_s_st-like (flash load, SRAM store) 5
  assert.equal(pair('ldr r0, [r3, #4]\nstr r0, [r2, #24]\nnop\nnop', ideal), 5);
  // SRAM2 and SRAM1 are different slaves: s2_s_ld 4
  const s2 = (ins) => ({ ea: ins.ops.includes('r3') ? 0x20017f00 : 0x20007db8 });
  assert.equal(
    per((n) => run(at(rep('ldr r0, [r3]\nldr r1, [r2, #24]', n)), ideal, s2), 8, 16),
    4,
  );
});

const PPB_TODO =
  'TODO timing.js: model gives 2, board 4 (store to the PPB, then an SRAM1 access); a rule that adds it must keep ' +
  'G and G170 pendsv_ret (docs/timing-model.md, "Niepewności")';
test(
  'STM32G4: a store to the PPB, then an access to SRAM1 (X16 str_ppb_str, str_ppb_ldr)',
  { skip, todo: PPB_TODO },
  () => {
    // Expected values are the board's. The model gives 2 for both (it treats the PPB as off the bus matrix, no penalty):
    // a known difference listed in docs/timing-model.md ("zapis do PPB i zaraz dostęp do SRAM1 +2"). Marked todo: the
    // test runs and reports its result, but does not fail the suite until timing.js models it. r3 = 0xE000_E460
    // (NVIC_IPR24) as on the board.
    const ideal = { model: 'ideal', swPen: 1 };
    const ppb = (ins) => ({ ea: ins.ops.includes('r3') ? 0xe000e460 : 0x20007db8 });
    const pair = (asm) => per((n) => run(at(rep(asm, n)), ideal, ppb), 8, 16);
    assert.equal(pair('str r0, [r3]\nstr r1, [r2, #24]'), 4, 'str_ppb_str');
    assert.equal(pair('str r0, [r3]\nldr r1, [r2, #24]'), 4, 'str_ppb_ldr');
  },
);

test('memory model parameters: defaults keep the generic model, G4 values are sourced', () => {
  assert.equal(T.MEM_DEF.fetchQ, 0, 'generic flash model unchanged');
  assert.equal(T.MEM_DEF.swPen, 0);
  for (const p of T.MEM_META) {
    assert.ok(p.key in T.MEM_DEF, p.key);
    assert.equal(T.MEM_G4[p.key], p.g4, p.key);
    assert.ok(T.SRC_LABEL[p.src], `${p.key}: ${p.src}`);
    assert.ok(p.ref && p.label, p.key);
    assert.ok(p.g4 >= p.min && p.g4 <= p.max, p.key);
  }
});
