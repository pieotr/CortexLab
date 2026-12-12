'use strict';
// CortexLab 4.0: what the application and the documentation tell the user agrees with the timing model, the board
// measurements (tests/calib/measurements) and the code: ISA reference (isa.js), lessons, README and docs/*.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { CL, load, HAVE_LLVM_MC, assemble, straight, steady } = require('./helpers.js');

global.CL.U = { esc: (s) => String(s), fmt: (x) => String(x), $: () => null, $$: () => [] };
global.CL.S = {};
load(['app/lessons_data.js', 'app/lessons.js', 'app/examples.js', 'data/isa.js', 'data/cmsis_catalog.js']);

const REPO = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
/** Markdown text with line breaks folded, so that a phrase wrapped over two lines still matches. */
const flat = (f) => read(f).replace(/\s+/g, ' ');
const skip = !HAVE_LLVM_MC && 'llvm-mc not available';
const lesson = (id) => CL.Lessons.list.find((l) => l.id === id);
const text = (l) => (l.html || '') + (l.after || '');
const cy = (m) => CL.ISA.list.find((e) => e.m === m).cy;
const TRIP = { m0: 'v6m', m3: 'v7m', m4: 'v7em', m33: 'v8m', m7: 'v7em', m55: 'v81m' };
const T = { taken: true };

// ------------------------------------------------------------ opis instrukcji (isa.js)

/** Cycles of `asm` accounted `times` times at the same addresses (M7: the second pass sees a trained predictor). */
function repeated(asm, coreId, times) {
  const list = assemble(asm, TRIP[coreId]);
  const t = new CL.Timing.Timer(CL.Timing.CORES[coreId]);
  const ctx = { inIT: false, taken: true, ea: 0x20000000, divA: 100, divB: 7 };
  const out = [];
  for (let k = 0; k < times; k++) {
    const t0 = t.now();
    for (const ins of list) t.account(ins, true, ctx);
    out.push(t.now() - t0);
  }
  return out;
}

test('ISA reference: cycle notes only for cores that have the instruction', () => {
  for (const e of CL.ISA.list) {
    const cores = CL.ISA.cores(e);
    for (const k of Object.keys(e.cy)) assert.ok(cores.includes(k), `${e.m}: cy.${k} for ${e.isa}`);
  }
});

test('ISA reference: the first number of every cycle note is the cost the model gives', { skip }, () => {
  // one or more copies without a dependency on the previous copy; X: a single instruction (the first load)
  const PROBE = {
    MOV: 'mov r0, r1',
    MOVW: 'movw r0, #0x1234',
    MOVT: 'movt r0, #0x1234',
    MVN: 'mvns r1, r2',
    MRS: 'mrs r0, primask',
    MSR: 'msr primask, r0',
    ADD: 'adds r0, r1, #1',
    ADC: 'adcs r0, r1',
    SUB: 'subs r0, r1, #1',
    SBC: 'sbcs r0, r1',
    RSB: 'rsbs r0, r1, #0',
    MUL: 'muls r0, r1, r0\nmuls r2, r3, r2',
    MLA: 'mla r5, r3, r4, r6',
    MLS: 'mls r0, r1, r2, r3',
    UMULL: 'smull r0, r1, r2, r3',
    UMLAL: 'smlal r4, r5, r2, r3\nsmlal r6, r7, r2, r3',
    UMAAL: 'umaal r0, r1, r2, r3\numaal r4, r5, r2, r3',
    CMP: 'cmp r0, #10',
    CMN: 'cmn r0, r1',
    TST: 'tst r0, r1',
    TEQ: 'teq r0, r1',
    AND: 'ands r0, r1',
    ORR: 'orrs r1, r2',
    EOR: 'eors r0, r1',
    BIC: 'bics r0, r1',
    ORN: 'orn r0, r1, r2',
    LSL: 'lsls r1, r2, #2',
    LSR: 'lsrs r0, r1, #4',
    ASR: 'asrs r0, r1, #15',
    ROR: 'rors r0, r1\nrors r2, r3',
    CLZ: 'clz r0, r1',
    RBIT: 'rbit r0, r1',
    REV: 'rev r0, r1',
    UBFX: 'ubfx r0, r1, #4, #3',
    BFI: 'bfi r0, r1, #8, #4',
    SXTH: 'sxth r0, r1',
    SXTAH: 'sxtab r0, r2, r1',
    LDR: 'X:ldr r3, [r0, #4]',
    LDRB: 'X:ldrsh r3, [r0, r1]',
    LDRD: 'ldrd r2, r3, [r0]',
    STR: 'str r5, [r1, #4]',
    LDREX: 'X:ldrex r1, [r0]',
    PLD: 'pld [r0, #64]',
    LDA: 'lda r1, [r0]',
    LDM: 'ldm r0, {r1, r2, r3, r4}',
    SSAT: 'ssat r0, #16, r1, asr #15',
    QADD: 'qadd r0, r2, r1',
    QADD16: 'qadd16 r0, r1, r2',
    SADD16: 'uadd8 r0, r1, r2',
    SEL: 'sel r2, r0, r1',
    USAD8: 'usad8 r4, r0, r1',
    SMLAD: 'smlad r5, r3, r4, r6',
    SMUAD: 'smusd r2, r0, r1',
    SMLALD: 'smlald r4, r5, r2, r3\nsmlald r6, r7, r2, r3',
    SMULBB: 'smulbb r0, r1, r2',
    SMMUL: 'smmulr r0, r1, r2',
    PKHBT: 'pkhbt r0, r1, r2, lsl #16',
    SSAT16: 'ssat16 r0, #8, r1',
    VADD: 'vadd.f32 s0, s1, s2',
    VMUL: 'vmul.f32 s2, s4, s6',
    VFMA: 'vfma.f32 s0, s4, s5\nvfma.f32 s1, s4, s5\nvfma.f32 s2, s4, s5\nvfma.f32 s3, s4, s5',
    VMLA: 'vmla.f32 s0, s4, s5\nvmla.f32 s1, s4, s5\nvmla.f32 s2, s4, s5\nvmla.f32 s3, s4, s5',
    VDIV: 'vdiv.f32 s0, s1, s2',
    VSQRT: 'vsqrt.f32 s0, s1',
    VABS: 'vabs.f32 s0, s1',
    VCMP: 'vcmp.f32 s0, s1',
    VMRS: 'vmrs APSR_nzcv, fpscr',
    VCVT: 'vcvt.s32.f32 s0, s1',
    VMOV: 'vmov.f32 s1, #1.0',
    VSEL: 'vselge.f32 s2, s0, s1',
    VMAXNM: 'vmaxnm.f32 s0, s1, s2',
    VRINT: 'vrintm.f32 s0, s1',
    VCVTA: 'vcvta.s32.f32 s0, s1',
    CSEL: 'csel r0, r1, r2, gt',
    ASRL: 'asrl r0, r1, #3\nasrl r2, r3, #3',
    VCTP: 'vctp.32 r2',
    VLDRW: 'vldrw.u32 q0, [r0]',
    VMLADAV: 'vmladava.s32 r4, q0, q1',
    'VFMA (wektor)': 'vfma.f32 q2, q0, q1',
    'VADD.I (wektor)': 'vadd.i32 q0, q1, q2',
    'VQADD (wektor)': 'vqadd.s16 q0, q1, q2',
    'VSHL (wektor)': 'vshr.s32 q0, q1, #4',
    'VSHRN (zawężanie)': 'vqmovnb.s32 q0, q1',
    'VAND (wektor)': 'vand q0, q1, q2',
    'VMAX (wektor)': 'vmax.s32 q0, q1, q2',
    'VIDUP (wektor)': 'vidup.u32 q0, r0, #1',
    'VCADD (zespolone)': 'vcmul.f32 q2, q0, q1, #0',
    NOP: 'nop',
    CPSID: 'cpsid i',
  };
  // 16 copies assembled once per ISA level; cycles of copies 9-16 averaged (M7 and M55 pairs cost half a cycle each)
  const asmCache = new Map();
  const per = (asm, c) => {
    const one = asm.startsWith('X:');
    const src = one ? asm.slice(2) : Array(16).fill(asm).join('\n');
    const key = TRIP[c] + '|' + src;
    if (!asmCache.has(key)) asmCache.set(key, assemble(src, TRIP[c]));
    const list = asmCache.get(key);
    const t = new CL.Timing.Timer(CL.Timing.CORES[c]);
    const ctx = { inIT: false, taken: false, ea: 0x20000000, divA: 100, divB: 7 };
    let half = 0;
    list.forEach((ins, i) => {
      if (i === list.length / 2) half = t.now();
      t.account(ins, true, ctx);
    });
    if (one) return t.now();
    return Math.ceil((t.now() - half) / 8 / asm.split('\n').length - 1e-9);
  };
  let checked = 0;
  for (const e of CL.ISA.list) {
    if (!PROBE[e.m]) continue;
    for (const [k, txt] of Object.entries(e.cy)) {
      const m = /^(\d+)(?=$|[ ;(,])/.exec(txt);
      if (!m) continue;
      assert.equal(per(PROBE[e.m], k), +m[1], `${e.m} ${k}: "${txt}"`);
      checked++;
    }
  }
  assert.ok(checked > 280, 'checked ' + checked);
});

test('ISA reference: M4 notes give the board values where the model follows the board (G474)', { skip }, () => {
  // taken CBZ/CBNZ 1 + 2 (phase X16), M3 keeps the TRM value 1 + 1
  assert.equal(straight('cbz r2, 1f\nnop\n1:', 'm4', T) - 1, 3);
  assert.match(cy('CBZ').m4, /^1 \/ 3 /);
  assert.equal(straight('cbz r2, 1f\nnop\n1:', 'm3', T) - 1, 2);
  assert.match(cy('CBZ').m3, /^1 \/ 2 /);
  // VMRS waits for the result of FP arithmetic (vmrsWait)
  assert.equal(straight('vadd.f32 s0, s1, s2\nvmrs r0, fpscr', 'm4'), 3);
  assert.equal(straight('vdiv.f32 s0, s1, s2\nvmrs r0, fpscr', 'm4'), 16);
  assert.match(cy('VMRS').m4, /VADD \+ VMRS 3, VDIV \+ VMRS 16/);
  // VCVT result used at once: +1
  assert.equal(steady('vcvt.s32.f32 s0, s0', 'm4') - steady('vcvt.s32.f32 s0, s1', 'm4'), 1);
  assert.match(cy('VCVT').m4, /\+1/);
  // WFI that does not sleep 2, DSB right after a store 2
  assert.equal(straight('wfi', 'm4'), 2);
  assert.match(cy('WFI').m4, /^2\+/);
  assert.equal(straight('str r0, [r1]\ndsb', 'm4') - 1, 2);
  assert.match(cy('DMB').m4, /DSB zaraz po zapisie: 2/);
  // POP {pc}: 1 + N + 3, a 32-bit target at 4n+2 one more (brPMax 4)
  assert.equal(straight('pop {r4, pc}', 'm4', T), 6);
  assert.equal(straight('pop {r4, pc}\nldr.w r0, [r1]', 'm4', T), 9);
  assert.match(cy('POP').m4, /4n\+2: \+1/);
});

test('ISA reference: M7 notes follow the model (predictor, latencies)', { skip }, () => {
  assert.deepEqual(repeated('bl 1f\n1:', 'm7', 2), [3, 1], 'BL: first 3, then 1');
  assert.match(cy('BL').m7, /^1, przy pierwszym wykonaniu 3/);
  assert.deepEqual(repeated('bx lr', 'm7', 2), [4, 2], 'BX LR: first 4, then 2');
  assert.deepEqual(repeated('bx r1', 'm7', 2), [3, 1], 'BX Rm: first 3, then 1');
  assert.match(cy('BX').m7, /BX LR: 2, przy pierwszym wykonaniu 4; BX\/BLX Rm: 1, przy pierwszym wykonaniu 3/);
  assert.deepEqual(repeated('pop {r4, pc}', 'm7', 2), [4, 2], 'POP {r4,pc}: at least 4, then at least 2');
  assert.deepEqual(repeated('pop {r4-r7, pc}', 'm7', 2), [4, 3], 'POP 5 registers: N/2 when longer');
  assert.match(cy('POP').m7, /co najmniej 2, przy pierwszym wykonaniu co najmniej 4/);
  assert.equal(repeated('b 1f\n1:', 'm7', 1)[0], 3, 'B: first time 3');
  assert.match(cy('B').m7, /pierwszy raz: 3/);
  assert.equal(steady('usada8 r4, r0, r1, r4', 'm7'), 2, 'USAD8 uses the multiplier: latency 2');
  assert.match(cy('USAD8').m7, /^1 \(2\)/);
  assert.equal(steady('umaal r0, r1, r2, r3\numaal r4, r5, r0, r6', 'm7'), 3, 'UMAAL multiplicand latency 2');
  assert.match(cy('UMAAL').m7, /^1 \(2; przez akumulator 1\)/);
  assert.equal(steady('vselge.f32 s2, s2, s1', 'm7'), 1, 'VSEL latency 1');
  assert.match(cy('VSEL').m7, /^1 \(1,/);
  assert.equal(straight('ldrex r1, [r0]\nadds r2, r1, #1', 'm7'), 3, 'LDREX like LDR: 1 (2)');
  assert.match(cy('LDREX').m7, /^1 \(2\)/);
  assert.equal(straight('ldrd r2, r3, [r0]\nadds r4, r3, #1', 'm7'), 4, 'LDRD result after 3');
  assert.match(cy('LDRD').m7, /wynik po 3/);
  assert.equal(straight('vcmp.f32 s0, s1\nvmrs APSR_nzcv, fpscr', 'm7'), 4, 'VCMP flags after 3');
  assert.match(cy('VCMP').m7, /po 3/);
  assert.equal(straight('vldr d1, [r0]\nvadd.f64 d2, d1, d1', 'm7'), 4, 'VLDR D: 2 (3)');
  assert.match(cy('VLDR').m7, /D: 2 \(3\)/);
  assert.equal(straight('str r0, [r1]\ndsb', 'm7'), 1, 'DSB does not wait in the model');
  assert.match(cy('DMB').m7, /model: 1/);
});

test('ISA reference: M33 and M55 notes follow the model', { skip }, () => {
  for (const m of ['VRINT', 'VCVTA']) assert.match(cy(m).m33, /\+1/, m);
  assert.equal(steady('vrintm.f32 s0, s0', 'm33'), 2, 'VRINT result used at once: +1');
  assert.equal(steady('vmaxnm.f32 s0, s0, s1', 'm33'), 1, 'VMAXNM: no +1');
  assert.equal(straight('sg', 'm33'), 1);
  assert.match(cy('SG').m33, /model: 1/);
  // SOG tab. 3-7 note 1: latency 4 + ceil(d/4); a divisor with more bits than the dividend 3, divisor 0 2
  const div = (a, b) => straight('udiv r0, r1, r2\nadds r3, r0, #1', 'm55', { divA: a, divB: b }) - 1;
  assert.equal(div(0xffffffff, 1), 12);
  assert.equal(div(5, 7), 4, 'same length: d = 0');
  assert.equal(div(5, 0x70), 3);
  assert.equal(div(5, 0), 2);
  assert.match(cy('SDIV').m55, /^2–12 .*dłuższy od dzielnej: 3, dzielnik 0: 2/);
  assert.equal(straight('vfma.f32 q2, q0, q1\nvadd.f32 q3, q2, q2', 'm55'), 3);
  assert.equal(cy('VFMA (wektor)').m55, '2 (2 takty, potok F; latencja 2)');
});

test('ISA reference: Thumb-2 forms of MOV and MVN are marked M3+ (ARMv6-M has only MOVS #imm8 and MVNS)', () => {
  const syn = (m) => CL.ISA.list.find((e) => e.m === m).syn;
  assert.ok(syn('MOV').includes('MOV{S} Rd, #imm (M3+)'));
  assert.ok(syn('MVN').includes('MVN{S} Rd, Rm (M3+)'));
});

// ------------------------------------------------------------ lekcje (lessons.js)

test('lessons: every example button and tab link points at something that exists', () => {
  const main = fs.readFileSync(path.join(REPO, 'ui', 'js', 'app', 'main.js'), 'utf8');
  const tabs = new Set([...main.match(/const TABS = \[([\s\S]*?)\];/)[1].matchAll(/\['(\w+)', '/g)].map((m) => m[1]));
  for (const l of CL.Lessons.list) {
    for (const m of text(l).matchAll(/data-ex="(\w+)"/g)) assert.ok(CL.Examples.byId(m[1]), `${l.id}: example ${m[1]}`);
    for (const m of text(l).matchAll(/data-go="(\w+)"/g)) assert.ok(tabs.has(m[1]), `${l.id}: tab ${m[1]}`);
    assert.doesNotMatch(text(l), /Autooptymalizator|zakładk\w* Projekt/, l.id);
    // przykład „clone”: GCC wstawia funkcję, clang częściowo; klonu nie ma (examples.js)
    assert.doesNotMatch(text(l), /LTO klonuje/, l.id);
  }
});

test('M4 board lesson quotes the last board run (nucleo_g474re_2026-12-11_noc_*.json)', () => {
  const dir = path.join(REPO, 'tests', 'calib', 'measurements');
  const h16 = (tc) =>
    JSON.parse(fs.readFileSync(path.join(dir, `nucleo_g474re_2026-12-11_noc_${tc}.json`), 'utf8')).g474.phases.find(
      (p) => p.id === 'H16',
    ).rows;
  const pct = (r) => (100 * r.diff) / r.board;
  const pl = (x) => x.toFixed(1).replace('.', ',');
  const html = lesson('m4_board').html;
  // funkcje w C z gcc (bez CMSIS): płytka − model
  const cg = h16('gcc').filter((r) => !r.kernel.startsWith('cmsis_'));
  const lo = Math.min(...cg.map((r) => r.diff)),
    hi = Math.max(...cg.map((r) => r.diff));
  assert.match(html, new RegExp(`o ${lo}–${hi} cykli dłużej niż w modelu`));
  // zmiennoprzecinkowe funkcje CMSIS-DSP z gcc, 16 MHz (procent: różnica / czas na płytce, jak w sprawozdaniach)
  const g = Object.fromEntries(h16('gcc').map((r) => [r.kernel, r]));
  const fir = ['cmsis_fir_f32_t8', 'cmsis_fir_f32', 'cmsis_fir_f32_t24'].map((k) => g[k]);
  assert.ok(
    fir.every((r) => r.diff === fir[0].diff),
    'fir: ta sama nadwyżka przy 8, 16 i 24 współczynnikach',
  );
  assert.match(
    html,
    new RegExp(`o ${pl(pct(g.cmsis_biquad_df1_f32))} %, <code>arm_cfft_f32</code> o ${pl(pct(g.cmsis_cfft_f32_64))} %`),
  );
  const [p8, p16, p24] = fir.map((r) => pl(pct(r)) + ' %');
  assert.ok(
    html.includes(`o te same ${fir[0].diff} cykli przy 8, 16 i 24 współczynnikach (${p8}, ${p16} i ${p24})`),
    `fir: ${p8}, ${p16}, ${p24}`,
  );
  // 170 MHz z presetem STM32G4: zakres w lekcji i w README
  const h170 = JSON.parse(
    fs.readFileSync(path.join(dir, 'nucleo_g474re_2026-12-11_noc_gcc.json'), 'utf8'),
  ).g474.phases.find((p) => p.id === 'H170').rows;
  const fp170 = h170.filter((r) => /^cmsis_(fir|cfft|biquad)/.test(r.kernel)).map(pct);
  const fp16 = h16('gcc')
    .filter((r) => /^cmsis_(fir|cfft|biquad)/.test(r.kernel))
    .map(pct);
  const r170 = `${pl(Math.min(...fp170))}–${pl(Math.max(...fp170))} %`;
  const r16 = `${pl(Math.min(...fp16))}–${pl(Math.max(...fp16))} %`;
  assert.ok(html.includes(`zmiennoprzecinkowe funkcje CMSIS-DSP są na płytce o ${r170} wolniejsze`), r170);
  const readme = flat('README.md');
  assert.ok(readme.includes(`zmiennoprzecinkowe funkcje CMSIS-DSP na płytce o ${r16} wolniejsze`), 'README ' + r16);
  assert.ok(readme.includes(`(te funkcje o ${r170} wolniejsze niż model)`), 'README ' + r170);
  // kernele FPU z clangiem, które różnią się o więcej niż 1 %
  const cl = h16('clang')
    .filter((r) => pct(r) > 1)
    .map(pct);
  const range = `${pl(Math.min(...cl))}–${pl(Math.max(...cl))} %`;
  assert.equal(html.split(range).length - 1, 2, `${range} w obu miejscach lekcji`);
  assert.doesNotMatch(html, /w granicach 1–2 cykli|do 5 %|2,7–5 %|Wynik był za każdym razem ten sam/);
});

test('M3 long multiply: the threshold in the lesson is the one the model uses', { skip }, () => {
  assert.match(lesson('m3_mul').after, /−65535…65535/);
  const smlal = (v) => steady('smlal r0, r1, r2, r3', 'm3', { divA: v, divB: v });
  assert.equal(smlal(65535), 5, 'SMLAL krótki');
  assert.equal(smlal(-65535), 5);
  assert.equal(smlal(-65536), 7, 'SMLAL długi');
  assert.equal(smlal(65536), 7);
  // fragment lekcji nie zna argumentów: wariant długi (SMLAL 7)
  const v = lesson('m3_mul').widget.variants.find((x) => x.id === 'm3_smlal');
  const r = CL.Lessons.simulate(v, CL.Timing.CORES.m3, 'm3');
  assert.equal(r.trace.find((x) => /smlal/.test(CL.Thumb.insText(x.ins))).ex, 7);
  assert.match(lesson('m3_mul').after, /SMLAL 7 cykli/);
});

test('pipeline lesson: which dependencies cost on M3/M4 is what the model computes', { skip }, () => {
  const after = lesson('potok').after;
  assert.match(after, /Wynik LDR, MUL albo UDIV użyty w następnej instrukcji ALU nic nie dokłada/);
  for (const c of ['m3', 'm4']) {
    const d = (dep, ind) => straight(dep, c) - straight(ind, c);
    assert.equal(d('ldr r0, [r1]\nadds r2, r0, #1', 'ldr r0, [r1]\nadds r2, r3, #1'), 0, `${c}: LDR → ALU`);
    assert.equal(d('muls r0, r1, r0\nadds r3, r0, #1', 'muls r0, r1, r0\nadds r3, r4, #1'), 0, `${c}: MUL → ALU`);
    assert.equal(d('udiv r0, r1, r2\nadds r3, r0, #1', 'udiv r0, r1, r2\nadds r3, r4, #1'), 0, `${c}: UDIV → ALU`);
    assert.equal(d('ldr r0, [r1]\nldr r2, [r0]', 'ldr r0, [r1]\nldr r2, [r3]'), 1, `${c}: LDR → adres LDR`);
    assert.equal(d('adds r1, r1, #4\nldr r0, [r1]', 'adds r2, r2, #4\nldr r0, [r1]'), 1, `${c}: ALU → adres`);
  }
  const fp = (dep, ind) => straight(dep, 'm4') - straight(ind, 'm4');
  assert.equal(fp('vadd.f32 s0, s1, s2\nvadd.f32 s3, s0, s0', 'vadd.f32 s0, s1, s2\nvadd.f32 s3, s4, s4'), 1);
  for (const c of ['m7', 'm55']) {
    assert.ok(straight('ldr r0, [r1]\nadds r2, r0, #1', c) > straight('ldr r0, [r1]\nadds r2, r3, #1', c), c);
  }
});

test('M4 FPU lesson: four VFMA take 10 cycles, each further one 3', { skip }, () => {
  const l = lesson('m4_fpu');
  const v = l.widget.variants.find((x) => x.id === 'f_fma');
  assert.equal(CL.Lessons.simulate(v, CL.Timing.CORES.m4, 'm4').cycles, 10);
  assert.equal(steady('vfma.f32 s0, s4, s5', 'm4'), 3);
  assert.match(l.html, /Cztery VFMA w wariancie niżej trwają 10 cykli/);
});

// ------------------------------------------------------------ README.md i docs/*.md

test('README and user guide: number of ISA entries and CMSIS-DSP functions, CMSIS-DSP version', () => {
  const readme = flat('README.md');
  const guide = flat('docs/user-guide.md');
  const n = Number(readme.match(/opis (\d+) grup instrukcji/)[1]);
  assert.equal(n, CL.ISA.list.length, 'README: „opis N grup instrukcji” = wpisy CL.ISA.list');
  for (const [doc, txt] of [
    ['README.md', readme],
    ['docs/user-guide.md', guide],
  ]) {
    const m = txt.match(/ponad (\d+) funkcji/);
    assert.ok(m, `${doc}: „ponad N funkcji”`);
    assert.ok(CL.CMSIS_CATALOG.funcs.length > Number(m[1]), `${doc}: katalog ma ${CL.CMSIS_CATALOG.funcs.length}`);
  }
  const v = readme.match(/CMSIS-DSP (\d+\.\d+\.\d+)\*\* w zestawie/)[1];
  assert.ok(read('third_party/README.md').includes(`| ${v} `), 'third_party/README.md');
  assert.ok(read('cortexlab/cmsis.py').includes(`"CMSIS-DSP ${v} `), 'cortexlab/cmsis.py VERSION_TEXT');
});

test('calibration.md: the table of expected results equals tests/calib/expected.json', () => {
  const doc = read('docs/calibration.md');
  const exp = JSON.parse(read('tests/calib/expected.json'));
  const cores = ['m0', 'm0p', 'm3', 'm4', 'm33', 'm7'];
  const rows = [
    ...doc.matchAll(
      /^\| `([a-z0-9_]+)` \| [a-f] \| .*?\| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| (.*) \|$/gm,
    ),
  ];
  assert.ok(rows.length >= 80, 'rows ' + rows.length);
  const seen = new Set();
  for (const r of rows) {
    const id = r[1];
    seen.add(id);
    cores.forEach((c, i) => {
      const v = r[2 + i].trim();
      const want = exp[c][id];
      if (v === '–') assert.equal(want, undefined, `${id} ${c}: „–”, a expected.json ma ${want}`);
      else assert.equal(Number(v.replace(',', '.')), want, `${id} ${c}`);
    });
    // „DISOOFP: n” w kolumnie źródła = wariant m4:fpOoo=0
    const d = r[8].match(/DISOOFP: (\d+)/);
    if (d) assert.equal(exp['m4:fpOoo=0'][id], Number(d[1]), `${id} DISOOFP`);
  }
  assert.deepEqual(
    Object.keys(exp.m4).filter((k) => !seen.has(k)),
    [],
    'every M4 case of expected.json is in the table',
  );
  // „Przebieg DISFOLD różni się od zwykłego tylko w it_fold (2 → 3)”
  for (const c of ['m3', 'm4', 'm33']) {
    const v = exp[`${c}:itFold=0`];
    const diff = Object.keys(v).filter((k) => v[k] !== exp[c][k]);
    assert.deepEqual(diff, ['it_fold'], c);
    assert.equal(exp[c].it_fold, 2);
    assert.equal(v.it_fold, 3);
  }
});

test('user guide: tab groups, tab names and keyboard shortcuts match shell.js and main.js', () => {
  const guide = flat('docs/user-guide.md');
  const guideLines = read('docs/user-guide.md');
  const shell = read('ui/js/app/shell.js');
  const main = read('ui/js/app/main.js');
  const label = Object.fromEntries([...main.matchAll(/\['([a-z]+)', '([^']+)'\]/g)].map((m) => [m[1], m[2]]));
  const groups = [...shell.matchAll(/label: '([^']*)',\s*tabs: \[([^\]]*)\]/g)].map((m) => ({
    label: m[1],
    tabs: [...m[2].matchAll(/'([a-z]+)'/g)].map((x) => label[x[1]]),
  }));
  assert.ok(groups.length >= 4, 'GROUPS');
  for (const g of groups.filter((x) => x.label)) {
    // „**Pomiar** (Kod, Przegląd, …)”
    assert.ok(guide.includes(`**${g.label}** (${g.tabs.join(', ')})`), `docs/user-guide.md: ${g.label}`);
  }
  assert.equal(label.projekt, 'Firmware');
  assert.equal(label.optymalizator, 'Optymalizator');
  assert.ok(guide.includes('## Zakładka Firmware'));
  assert.doesNotMatch(guide + flat('README.md'), /[Aa]utooptymalizator|zakładk\w* Projekt\b/);
  // skróty z listy „?” (KEYS w shell.js) są w tabeli przewodnika
  const keys = shell.slice(shell.indexOf('const KEYS'), shell.indexOf('function shortcuts'));
  for (const k of ['Ctrl+K', 'Ctrl+Enter', 'Ctrl+B', 'Esc']) {
    assert.ok(keys.includes(`'${k}'`), `shell.js KEYS: ${k}`);
    assert.match(guideLines, new RegExp(`^\\| ${k.replace('+', '\\+')} \\|`, 'm'), `docs/user-guide.md: ${k}`);
  }
});

test('user guide: the clock sweep and G4 wait states are those of insights.js (RM0440 tab. 9)', () => {
  const guide = flat('docs/user-guide.md');
  const ins = read('ui/js/app/insights.js');
  const f = ins
    .match(/SWEEP_G4 = \[([^\]]+)\]/)[1]
    .split(',')
    .map((x) => x.trim());
  assert.ok(guide.includes(`przy ${f.slice(0, -1).join(', ')} i ${f[f.length - 1]} MHz`), f.join(','));
  // RM0440 tab. 9, zakres 1 boost: 0 WS do 34 MHz, potem +1 co 34 MHz
  load(['app/util.js', 'app/insights.js']);
  const ws = (mhz) => Math.max(0, Math.ceil(mhz / 34) - 1);
  for (let mhz = 1; mhz <= 170; mhz++) assert.equal(CL.Insights.g4ws(mhz), ws(mhz), mhz + ' MHz');
  assert.match(guide, /0 WS do 34 MHz, potem \+1 co 34 MHz/);
});

test('development.md lists every generated file of ui/js with its generator', () => {
  const dev = read('docs/development.md');
  const gen = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(REPO, d), { withFileTypes: true })) {
      const p = path.posix.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.js')) {
        const head = fs.readFileSync(path.join(REPO, p), 'utf8').slice(0, 300);
        const m = head.match(/(?:generowany przez|Generated by) (tools\/[a-z_]+\.(?:py|js))/);
        if (m) gen.push([p, m[1]]);
      }
    }
  };
  walk('ui/js');
  assert.ok(gen.length >= 4, gen.map((g) => g[0]).join(', '));
  for (const [file, tool] of gen) {
    const row = dev.split('\n').find((l) => l.startsWith(`| \`${file}\``));
    assert.ok(row, `docs/development.md: ${file}`);
    // build:demo i build:lessons w package.json wołają te same narzędzia
    const scripts = JSON.parse(read('package.json')).scripts;
    const via = Object.entries(scripts).find(([k, v]) => row.includes(`npm run ${k}`) && v.includes(tool));
    assert.ok(row.includes(tool) || via, `${file}: ${tool}`);
  }
});

test('user guide: the M33 row of the ISA reference is only where M4 lacks the instruction', () => {
  const guide = flat('docs/user-guide.md');
  assert.match(guide, /model przyjmuje wartości M4, więc wiersz M33 jest tylko przy instrukcjach, których M4 nie ma/);
  assert.doesNotMatch(guide, /źródło przy każdej wartości/);
  assert.match(guide, /transformacjami Clarke i Parka/);
  for (const e of CL.ISA.list.filter((x) => x.cy.m33)) {
    assert.ok(!CL.ISA.cores(e).includes('m4'), `${e.m}: M4 ma tę instrukcję, a cy.m33 = ${e.cy.m33}`);
  }
  // czasy instrukcji M33 liczą się jak M4 (Arm nie podaje czasów M33; koszty przerwań mają własne wartości)
  const { m4, m33 } = CL.Timing.CORES;
  for (const k of [
    'branchP',
    'cbP',
    'ldCycles',
    'fpMacOcc',
    'fpDivOcc',
    'divQ',
    'mulCycles',
    'stPipe',
    'fpXferCycles',
  ]) {
    assert.equal(m33[k], m4[k], k);
  }
});

test('user guide: enum sizes in GCC and clang for arm-none-eabi are what the compilers give', (t) => {
  const { spawnSync } = require('child_process');
  const os = require('os');
  const has = (c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0;
  assert.match(
    flat('docs/user-guide.md'),
    /najmniejszy rozmiar, który mieści jego stałe \(1, 2 albo 4 bajty\), a w clangu zawsze 4/,
  );
  if (!has('arm-none-eabi-gcc') || !has('clang')) return t.skip('no arm-none-eabi-gcc or clang');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-enum-'));
  const src = path.join(dir, 'e.c');
  fs.writeFileSync(
    src,
    'enum a { A0, A1 }; enum b { B1 = 300 }; enum c { C1 = 70000 };\n' +
      'char sa[sizeof(enum a)], sb[sizeof(enum b)], sc[sizeof(enum c)];\n',
  );
  const sizes = (cmd, args) => {
    const r = spawnSync(cmd, [...args, '-mcpu=cortex-m4', '-mthumb', '-O2', '-S', '-o', '-', src], {
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    return ['sa', 'sb', 'sc'].map((n) => Number(new RegExp(`\\.(?:comm|lcomm)\\s+${n},\\s*(\\d+)`).exec(r.stdout)[1]));
  };
  try {
    assert.deepEqual(sizes('arm-none-eabi-gcc', ['-fcommon']), [1, 2, 4], 'GCC');
    assert.deepEqual(sizes('clang', ['--target=arm-none-eabi', '-fcommon']), [4, 4, 4], 'clang');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
