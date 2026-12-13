'use strict';
// Opis instrukcji (ui/js/data/isa.js): liczby cykli i flagi takie, jak w dokumentacji Arm. Oczekiwane wartości
// pochodzą z tabel Arm (cytowane przy każdym teście), nie z isa.js; tam, gdzie test liczy model (timing.js),
// sprawdza, że opis i model mówią to samo co dokument.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CL, load, HAVE_LLVM_MC, straight, steady } = require('./helpers.js');

load(['data/isa.js']);

const E = (m) => CL.ISA.list.find((e) => e.m === m);
const cy = (m) => E(m).cy;
const skip = !HAVE_LLVM_MC && 'llvm-mc not available';
const T = { taken: true };

test('M0/M0+ row quotes TRM Cortex-M0 DDI0432C and Cortex-M0+ DDI0484C, tab. 3-1', () => {
  // DDI0432C tab. 3-1: B<cc> „1 or 3” (przypis d: 3 if taken), BL 4, BX/BLX 3, MRS/MSR 4, ISB/DMB/DSB 4,
  // POP {…, PC} 4+N, LDR/STR 2, WFI/WFE 2. DDI0484C tab. 3-1: B<cc> „1 or 2” (przypis e: 2 if taken), BL 3,
  // BX/BLX 2, MRS/MSR 3, ISB/DMB/DSB 3, POP {…, PC} 3+N, LDR/STR „2 or 1” (przypis b: 1 przez port I/O).
  // Wiersz ma etykietę „M0/M0+”, więc wartość M0+ musi być podana wszędzie tam, gdzie jest inna.
  assert.match(cy('B').m0, /^1 niewykonany, 3 wykonany/);
  assert.match(cy('B').m0, /M0\+: 2\b/);
  assert.equal(cy('BL').m0, '4 (M0+: 3)');
  assert.equal(cy('BX').m0, '3 (M0+: 2)');
  assert.equal(cy('MRS').m0, '4 (M0+: 3)');
  assert.equal(cy('MSR').m0, '4 (M0+: 3)');
  assert.equal(cy('DMB').m0, '4 (M0+: 3)');
  assert.match(cy('POP').m0, /z PC: 4\+N \(M0\+: 3\+N\)/);
  for (const m of ['LDR', 'LDRB', 'STR']) assert.equal(cy(m).m0, '2 (1 przez port I/O M0+)', m);
  assert.match(cy('WFI').m0, /^2\+/);
  assert.match(cy('MUL').m0, /^1 .*\/ 32/, 'MULS: „1 or 32” (przypis a: zależy od mnożnika)');
});

test('M0 and M0+ model: taken conditional branch 3 and 2 cycles (TRM tab. 3-1)', { skip }, () => {
  // nieprzeskoczony NOP też jest liczony (straight liczy całą listę), więc + 1
  assert.equal(straight('bne 1f\nnop\n1:', 'm0', T), 3 + 1);
  assert.equal(straight('bne 1f\nnop\n1:', 'm0p', T), 2 + 1);
  assert.equal(straight('bne 1f\nnop\n1:', 'm0p'), 1 + 1);
});

test('M3/M4 rows quote TRM 100165 / 100166 tab. 3-1, 3.3.2/3.3.3 and FPU tab. 7-1', () => {
  // M3 tab. 3-1: MLA/MLS 2, SMULL/UMULL „3 to 5”, SMLAL/UMLAL „4 to 7”, SDIV/UDIV „2 to 12”, LDRD 1+N (N = 2)
  assert.equal(cy('MLA').m3, '2');
  assert.equal(cy('MLS').m3, '2');
  assert.match(cy('UMULL').m3, /^3–5\b/);
  assert.equal(cy('UMLAL').m3, '4–7');
  assert.equal(cy('SDIV').m3, '2–12');
  assert.equal(cy('LDRD').m3, '3');
  // M4 tab. 3-1: MUL/MLA/MLS, długie mnożenia i UMAAL 1 cykl
  for (const m of ['MUL', 'MLA', 'MLS', 'UMULL', 'UMLAL', 'UMAAL']) assert.equal(cy(m).m4, '1', m);
  // 3.3.3: „LDR PC … at least five cycles”, „TBB and TBH … at least six cycles”
  assert.match(cy('LDR').m4, /LDR PC: 5\)/);
  assert.match(cy('TBB').m4, /^6 /);
  // FPU tab. 7-1: VDIV.F32 i VSQRT.F32 14, VMLA/VFMA 3, VLDM.32 1+N, VLDR.32 2, VLDR.64 3
  assert.equal(cy('VDIV').m4, '14');
  assert.equal(cy('VSQRT').m4, '14');
  assert.match(cy('VFMA').m4, /^3 /);
  assert.match(cy('VMLA').m4, /^3 /);
  assert.match(cy('VLDM').m4, /^1\+N/);
  assert.match(cy('VLDR').m4, /^VLDR 2 \(D: 3/);
});

test('M3 STR after LDR: the text does not hide that the TRM example counts 1 cycle', () => {
  // TRM 100165 3.3.2: reguła „one cycle is removed from the cost of the next instruction” daje 0, ale przykład
  // „LDR R0,[R1,R2]; STR R0,[R3,#20] - normally three cycles total” daje STR 1 cykl. Model idzie za regułą
  // (na M4 potwierdza ją pomiar); na M3 pomiaru nie ma, więc opis musi podać oba.
  assert.match(cy('STR').m3, /zaraz po LDR: 0/);
  assert.match(cy('STR').m3, /przykład w TRM liczy 1/);
});

test('logical instructions with S set C from a shifted operand or a rotated constant (Armv7-M ARM A7.7)', () => {
  // DDI0403E A7.7.9 AND (register) i pozostałe: „(shifted, carry) = Shift_C(...); if setflags then … APSR.C = carry”;
  // wersje ze stałą: carry z ThumbExpandImm_C
  for (const m of ['MOV', 'MVN', 'AND', 'ORR', 'EOR', 'BIC']) {
    assert.match(E(m).f, /\bN, Z\b/, m);
    assert.match(E(m).f, /\bC\b/, m);
  }
});

test('unsigned saturating SIMD (UQADD16, UQSUB8, UQASX…) is described as saturating, not as GE-setting SIMD', () => {
  // TRM Cortex-M4 100166 tab. 3-2: UQADD16 „Dual 16-bit unsigned saturating addition”, UQSUB8 „Quad 8-bit unsigned
  // saturating subtraction”; Armv7-M ARM DDI0403E A7.7.207 UQASX: „saturates the results to the 16-bit unsigned integer
  // range” (Operation: UnsignedSat, bez APSR.GE). GE ustawiają SADD16, UADD8, SASX itd.
  for (const m of ['uqadd16', 'uqsub16', 'uqadd8', 'uqsub8', 'uqasx', 'uqsax', 'qadd16', 'qsax'])
    assert.equal(CL.ISA.lookup(m).m, 'QADD16', m);
  for (const m of ['uadd8', 'usub16', 'sasx', 'uhadd8', 'shsub16']) assert.equal(CL.ISA.lookup(m).m, 'SADD16', m);
});

test('M55: only instructions SOG lets dual-issue are described as pairs (SOG 102692 tab. 3-4, 3-6, 3-10, 3-12)', () => {
  // „Dual-issue” 00 (nigdy w parze): CMN (register) T1, LDM/POP T1, PUSH/STM T1
  for (const m of ['CMN', 'LDM', 'POP', 'PUSH', 'STM']) assert.doesNotMatch(cy(m).m55, /\(16-bit: para\)/, m);
  // 01 albo 11: m.in. CMP (immediate) 11, ADD (immediate) 11, MOV (immediate) 11, NOP 11, IT 11
  for (const m of ['CMP', 'ADD', 'MOV', 'IT']) assert.match(cy(m).m55, /para/, m);
});

test('M55 model: CMN is not paired, CMP with an immediate is (SOG tab. 3-4)', { skip }, () => {
  assert.equal(steady('cmn r0, r1\nadds r2, #1', 'm55'), 2);
  assert.equal(steady('cmp r0, #1\nadds r2, #1', 'm55'), 1);
});

test('M55: VABAV and complex add (SOG tab. 3-16 and 3-18)', () => {
  // tab. 3-16: VABAV latencja 5, przepustowość 1/4 (potoki I i F); VCADD i VHCADD (całkowite) w grupie
  // „MVE Arithmetic”, potok I, latencja 1. tab. 3-18: VCADD (floating-point) w potoku F, VCMUL/VCMLA latencja 2, potok F
  assert.match(cy('VMAX (wektor)').m55, /VABAV: 4 \(5\)/);
  const c = cy('VCADD (zespolone)').m55;
  assert.match(c, /VCADD\.I, VHCADD: potok I/);
  assert.match(c, /VCMUL, VCMLA, VCADD\.F: potok F, latencja 2/);
});

test('M55 model: VABAV costs 4 cycles, 5 through the accumulator (SOG tab. 3-16)', { skip }, () => {
  assert.equal(steady('vabav.s32 r0, q1, q2\nvabav.s32 r1, q3, q4', 'm55'), 8);
  assert.equal(steady('vabav.s32 r0, q1, q2', 'm55'), 5);
});

test('M55: values SOG does not give are marked as assumptions', () => {
  // SOG 102692 tab. 3-1…3-21 nie opisują MRS, MSR, CPSID/CPSIE, WFI/WFE, SVC ani DMB/DSB/ISB
  for (const m of ['MRS', 'MSR', 'CPSID', 'WFI', 'SVC', 'DMB']) assert.match(cy(m).m55, /założenie/, m);
  // tab. 3-2: CBNZ, CBZ (T1) latencja 3, bez podziału na wykonany i niewykonany
  assert.match(cy('CBZ').m55, /SOG podaje 3/);
  // tab. 3-15: VLDM „(N/2)+1” (przypis 2 definiuje N tylko dla zapisu wielu rejestrów)
  assert.match(cy('VLDM').m55, /SOG: \(N\/2\)\+1/);
});
