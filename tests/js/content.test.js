'use strict';
// Teaching content agrees with its sources and with the timing model: lessons (lessons.js), the ISA reference
// (isa.js) and the CMSIS-DSP catalog. Numbers quoted in a lesson or a cycle note come from the board measurements
// (tests/calib/measurements), from Arm documentation or from the model that tests/calib checks against the board.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { CL, load, HAVE_LLVM_MC, assemble, straight, steady } = require('./helpers.js');

global.CL.U = { esc: (s) => String(s), fmt: (x) => String(x), $: () => null, $$: () => [] };
global.CL.S = {};
load(['app/lessons_data.js', 'app/lessons.js', 'app/examples.js', 'data/isa.js', 'data/cmsis_catalog.js']);

const REPO = path.join(__dirname, '..', '..');
/** Markdown text with line breaks folded, so that a phrase wrapped over two lines still matches. */
const flat = (f) => fs.readFileSync(path.join(REPO, f), 'utf8').replace(/\s+/g, ' ');
const skip = !HAVE_LLVM_MC && 'llvm-mc not available';
const lesson = (id) => CL.Lessons.list.find((l) => l.id === id);
const text = (l) => (l.html || '') + (l.after || '');
const cy = (m) => CL.ISA.list.find((e) => e.m === m).cy;
const TRIP = { m0: 'v6m', m3: 'v7m', m4: 'v7em', m33: 'v8m', m7: 'v7em', m55: 'v81m' };
const T = { taken: true };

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

// ------------------------------------------------------------ lekcje (lessons.js)

test('every lesson fragment is assembled and has one C line per instruction', () => {
  for (const lesson of CL.Lessons.list) {
    for (const v of lesson.widget ? lesson.widget.variants : []) {
      assert.ok(CL.LESSON_BIN[v.id], `${v.id}: missing machine code (run tools/build_lessons.js)`);
      const lines = v.asm.split('\n').filter((l) => l.trim()).length;
      if (v.c) assert.equal(v.c.length, lines, `${v.id}: C lines`);
    }
  }
});

test('lessons simulate on every core they offer', () => {
  for (const lesson of CL.Lessons.list) {
    if (!lesson.widget) continue;
    const cores = lesson.sec === 'wspolne' ? CL.Timing.CORE_ORDER : lesson.sec === 'm0' ? ['m0', 'm0p'] : [lesson.sec];
    for (const id of cores) {
      const core = CL.Timing.CORES[id];
      for (const v of lesson.widget.variants) {
        const r = CL.Lessons.simulate(v, core, lesson.sec);
        if (core.arch === 'v6m' && lesson.sec === 'wspolne' && !CL.LESSON_BIN_V6M[v.id]) {
          assert.equal(r, null, `${v.id} must be unavailable on ${id}`);
          continue;
        }
        assert.ok(r && r.cycles > 0, `${lesson.id}/${v.id} on ${id}`);
        assert.ok(r.ideal <= r.cycles + 1e-9, `${v.id} on ${id}: ideal <= cycles`);
      }
    }
  }
});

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

test('pipeline lesson: dependent ADDs cost the same as independent ones on M0–M4, not on M7', () => {
  const lesson = CL.Lessons.list.find((l) => l.id === 'potok');
  const [alu, dep] = lesson.widget.variants;
  for (const id of ['m0', 'm0p', 'm3', 'm4', 'm33']) {
    const core = CL.Timing.CORES[id];
    assert.equal(
      CL.Lessons.simulate(alu, core, 'wspolne').cycles,
      CL.Lessons.simulate(dep, core, 'wspolne').cycles,
      id,
    );
  }
  const m7 = CL.Timing.CORES.m7;
  assert.ok(CL.Lessons.simulate(alu, m7, 'wspolne').cycles < CL.Lessons.simulate(dep, m7, 'wspolne').cycles);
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

test('M55 lessons: Helium, low-overhead loops and 16-bit pairs show their effect', () => {
  const m55 = CL.Timing.CORES.m55;
  const sim = (lid, vid) => {
    const v = CL.Lessons.list.find((l) => l.id === lid).widget.variants.find((x) => x.id === vid);
    const r = CL.Lessons.simulate(v, m55, 'm55');
    return r.loop ? r.cycles / r.per : r.cycles;
  };
  assert.ok(sim('m55_helium', 'm55_dot_v') * 4 <= sim('m55_helium', 'm55_dot_s'), 'Helium: at least 4x per element');
  assert.ok(sim('m55_lob', 'm55_loop_le') < sim('m55_lob', 'm55_loop_bne'), 'LE is cheaper than SUBS+BNE');
  assert.ok(sim('m55_pair', 'm55_p16') < sim('m55_pair', 'm55_p32'), '16-bit pairs dual issue');
  assert.ok(sim('m55_pair', 'm55_p16') < sim('m55_pair', 'm55_pdep'), 'dependent 16-bit ops do not pair');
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

test('M4 FPU lesson: four VFMA take 10 cycles, each further one 3', { skip }, () => {
  const l = lesson('m4_fpu');
  const v = l.widget.variants.find((x) => x.id === 'f_fma');
  assert.equal(CL.Lessons.simulate(v, CL.Timing.CORES.m4, 'm4').cycles, 10);
  assert.equal(steady('vfma.f32 s0, s4, s5', 'm4'), 3);
  assert.match(l.html, /Cztery VFMA w wariancie niżej trwają 10 cykli/);
});

test('interrupt lesson: M3/M4 latencies follow TRM 3.9.2, M55 is marked as an estimate', () => {
  const html = CL.Lessons.list.find((l) => l.id === 'przerwania').html;
  assert.match(html, /<td>M3<\/td><td class="n">12<\/td><td class="n">12<\/td><td class="n">6<\/td>/);
  assert.match(
    html,
    /<td>M4<\/td><td class="n">12 [^<]*29\)<\/td><td class="n">10 [^<]*27\)<\/td><td class="n">6<\/td>/,
  );
  assert.match(html, /<td>M55<\/td><td class="n">≈12\*<\/td>/);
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

// ------------------------------------------------------------ opis instrukcji (isa.js)

test('ISA reference entries are complete and searchable', () => {
  const groups = new Set(CL.ISA.GROUP_ORDER);
  for (const e of CL.ISA.list) {
    assert.ok(e.m && e.d && e.syn.length && e.cy, e.m);
    assert.ok(groups.has(e.g), `${e.m}: group ${e.g}`);
    assert.ok(CL.ISA.ISA_CORES[e.isa], `${e.m}: isa ${e.isa}`);
  }
  for (const mn of [
    'adds',
    'ldr.w',
    'vfma.f32',
    'smlabb',
    'bne',
    'vrintm.f32',
    'uxtb',
    'qadd8',
    'vpop',
    'cbnz',
    'neg',
  ]) {
    assert.ok(CL.ISA.lookup(mn), mn);
  }
  assert.equal(CL.ISA.lookup('udiv').m, 'SDIV');
});

test('ISA lookup: every mnemonic the decoder produces has a description', () => {
  // xorshift32: deterministyczne losowe kodowania, 1/8 z nich 16-bitowe
  let x = 2463534242;
  const rnd = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  };
  const T = CL.Thumb;
  const miss = new Set();
  let n = 0;
  for (let i = 0; i < 300000; i++) {
    const hw1 = i % 8 === 0 ? rnd() % 0xe800 : 0xe800 + (rnd() % 0x1800);
    const ins = hw1 >= 0xe800 ? T.d32(hw1, rnd() & 0xffff, 0x08000000, false) : T.d16(hw1, 0x08000000, false);
    if (!ins || ins.cls === 'undef') continue;
    n++;
    const line = T.insText(ins);
    if (!CL.ISA.lookup(line)) miss.add(line.split(/\s/)[0]);
  }
  assert.ok(n > 100000, 'decoded ' + n);
  assert.deepEqual([...miss].sort(), []);
});

test('ISA lookup tells scalar FPU from Helium by operands and element type', () => {
  const m = (l) => (CL.ISA.lookup(l) || {}).m;
  const cases = {
    'vadd.f32 s0, s1, s2': 'VADD',
    'vadd.f32 q0, q1, q2': 'VFMA (wektor)',
    'vadd.i32': 'VADD.I (wektor)',
    'vmla.f32 s0, s1, s2': 'VMLA',
    'vmla.s32 q0, q1, r2': 'VADD.I (wektor)',
    'vmov.32 r0, d0[1]': 'VMOV',
    'vmov.f32 s0, #1.0': 'VMOV',
    'vmov.32 r0, q0[1]': 'VDUP (wektor)',
    'vmov q0, q1': 'VAND (wektor)',
    'vcmp.f32 s0, s1': 'VCMP',
    'vcmp.s32 gt, q0, q1': 'VPT',
    'vcvt.f32.s32 s0, s0': 'VCVT',
    'vcvt.f32.s32 q0, q1': 'VFMA (wektor)',
    'vcvtt.f16.f32 s0, s1': 'VCVT',
    'vmaxnm.f32 s0, s1, s2': 'VMAXNM',
    'vmaxnm.f32 q0, q1, q2': 'VMAX (wektor)',
    'vaddt.i32 q0, q1, q2': 'VADD.I (wektor)',
    'vstrwt.32 q0, [r0]': 'VLDRW',
    'vld21.32 {q0, q1}, [r0]': 'VLDRW',
    'vqmovnt.s32 q0, q1': 'VSHRN (zawężanie)',
    'vmovlt.s16 q0, q1': 'VSHRN (zawężanie)',
    vpstte: 'VPT',
    'ittet eq': 'IT',
    'movseq r0, #1': 'MOV',
    'stlexb r0, r1, [r2]': 'LDA',
    'ldrexh r0, [r1]': 'LDREX',
    'strd r0, r1, [r2]': 'LDRD',
    // DDI0403E (ARMv7-M ARM), A7.7: UQADD8/UQASX… nasycają wynik (Unsigned Saturating), UHASX dzieli przez 2;
    // SADD16 opisuje SIMD bez nasycenia, QADD16 SIMD z nasyceniem
    'uqasx r0, r1, r2': 'QADD16',
    'uqadd8 r0, r1, r2': 'QADD16',
    'uhasx r0, r1, r2': 'SADD16',
    'cinc r0, r1, eq': 'CSEL',
    'uqrshll r0, r1, #64, r2': 'ASRL',
  };
  for (const [line, want] of Object.entries(cases)) assert.equal(m(line), want, line);
  assert.equal(CL.ISA.lookup('mnożenie'), null);
});

test('ISA examples assemble for the ISA level they are listed under', { skip: !HAVE_LLVM_MC && 'no llvm-mc' }, () => {
  const TRIP = {
    v6m: ['-triple=thumbv6m-none-eabi'],
    v7m: ['-triple=thumbv7m-none-eabi'],
    dsp: ['-triple=thumbv7em-none-eabi', '-mattr=+dsp'],
    fp: ['-triple=thumbv7em-none-eabihf', '-mattr=+vfp4d16sp,+dsp'],
    fpv5: ['-triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16sp,+dsp'],
    dp: ['-triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16,+dsp'],
    v8m: ['-triple=thumbv8m.main-none-eabihf', '-mattr=+fp-armv8d16,+dsp,+8msecext'],
    v81m: ['-triple=thumbv8.1m.main-none-eabihf', '-mattr=+fp-armv8d16,+fullfp16,+lob,+dsp,+8msecext'],
    mve: ['-triple=thumbv8.1m.main-none-eabihf', '-mattr=+mve.fp,+fp64,+lob,+dsp,+8msecext'],
  };
  assert.deepEqual(Object.keys(TRIP).sort(), Object.keys(CL.ISA.ISA_CORES).sort());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-isa-'));
  const src = path.join(dir, 'a.s');
  const bad = [];
  for (const e of CL.ISA.list) {
    const ex = String(e.ex);
    // etykiety, do których przykład skacze, a których sam nie definiuje
    const stubs = ['petla', 'koniec', 'mniej', 'ustawiony', 'bufor', 'tab', 'cel', 'dot_f32']
      .filter((l) => new RegExp('\\b' + l + '\\b').test(ex) && !new RegExp('^\\s*' + l + ':', 'm').test(ex))
      .map((l) => l + ': nop');
    fs.writeFileSync(src, ['.syntax unified', '.thumb', ex, '.p2align 2', ...stubs, ''].join('\n'));
    const r = spawnSync('llvm-mc', [...TRIP[e.isa], '-filetype=obj', '-o', path.join(dir, 'a.o'), src], {
      encoding: 'utf8',
    });
    if (r.status !== 0) bad.push(`${e.m} (${e.isa}): ${(r.stderr.match(/error: .*/) || [''])[0]}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(bad, []);
});

test('ARMv6-M (M0, M0+): Thumb-2-only instructions are not offered, Thumb-2-only forms of v6m entries are marked M3+', () => {
  // ARMv6-M ARM (DDI0419), A5/A6: tych instrukcji nie ma w ARMv6-M
  for (const m of ['MLA', 'SDIV', 'CLZ', 'IT', 'UBFX', 'SSAT', 'TBB', 'CBZ', 'MOVW', 'LDRD']) {
    const e = CL.ISA.list.find((x) => x.m === m);
    assert.ok(!CL.ISA.cores(e).includes('m0') && !CL.ISA.cores(e).includes('m0p'), m);
  }
  // TRM Cortex-M0 DDI0432C tab. 3-1: tylko LDM Rn!/LDM Rn (Rn na liście), STM Rn!, LDR [Rn, #imm]/[Rn, Rm], CPSID/CPSIE i
  const t2 = /LSL #n\]|\], #off|\]!|DB Rn!|CPSID f/;
  for (const e of CL.ISA.list.filter((x) => x.isa === 'v6m')) {
    for (const s of e.syn) if (t2.test(s)) assert.match(s, /M3\+/, `${e.m}: ${s}`);
  }
  // ARMv6-M ma tylko MOVS Rd, #imm8 i MVNS Rd, Rm (16-bit); MOV{S} #imm i MVN{S} 32-bitowe to Thumb-2
  const syn = (m) => CL.ISA.list.find((e) => e.m === m).syn;
  assert.ok(syn('MOV').includes('MOV{S} Rd, #imm (M3+)'));
  assert.ok(syn('MVN').includes('MVN{S} Rd, Rm (M3+)'));
});

test('ISA: FPU compare, low-overhead loops and IT on M55 say what the sources say', () => {
  const e = (m) => CL.ISA.list.find((x) => x.m === m);
  // „mniejsze” po VCMP: MI (N=1); LT (N!=V) jest prawdą także dla NaN (C=V=1)
  assert.match(e('VCMP').ex, /\nbmi /);
  assert.doesNotMatch(e('VCMP').ex, /\nblt /);
  // TRM Cortex-M55 101051, 3.6: LO_BRANCH_INFO po resecie wyłączone (CCR.LOB)
  assert.match(e('LE').n, /LOB/);
  assert.match(e('LE').n, /CCR/);
  // SOG Cortex-M55 102692: IT to zwykła instrukcja ALU (klasa dual-issue), nie CSEL
  assert.doesNotMatch(e('IT').cy.m55, /CSEL/);
});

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

// ------------------------------------------------------------ katalog CMSIS-DSP

test('CMSIS catalog lists every CMSIS-DSP function the examples call and the lessons name', () => {
  const names = new Set(CL.CMSIS_CATALOG.funcs.map((f) => f.n));
  const used = new Map();
  for (const ex of CL.Examples.list) {
    const code = [ex.tests || '', ...(ex.variants || []).flatMap((v) => (v.files || []).map((f) => f.code))].join('\n');
    for (const m of code.matchAll(/\b(arm_[a-z0-9_]+)\s*\(/g)) used.set(m[1], 'example ' + ex.id);
  }
  for (const l of CL.Lessons.list)
    for (const m of text(l).matchAll(/<code>(arm_[a-z0-9_]+)<\/code>/g)) used.set(m[1], l.id);
  assert.ok(used.size >= 20, [...used.keys()].join(' '));
  for (const [fn, where] of used) assert.ok(names.has(fn), `${where}: ${fn}`);
  // funkcje, o których mówią przewodnik i zakładka CMSIS-DSP (FFT, filtry, transformacje Clarke i Parka)
  for (const fn of [
    'arm_dot_prod_f32',
    'arm_fir_f32',
    'arm_biquad_cascade_df2T_f32',
    'arm_rfft_fast_f32',
    'arm_sin_f32',
    'arm_scale_q15',
    'arm_add_q15',
    'arm_mat_mult_f32',
    'arm_clarke_f32',
    'arm_park_f32',
    'arm_rfft_fast_init_256_f32',
  ]) {
    assert.ok(names.has(fn), fn);
  }
});

test('CMSIS catalog shows the Cortex-M API, not the Neon variants of the headers', () => {
  const fn = (n) => CL.CMSIS_CATALOG.funcs.find((f) => f.n === n);
  assert.match(fn('arm_rfft_fast_f32').s, /float32_t \* pOut, uint8_t ifftFlag\);$/);
  assert.match(fn('arm_cfft_f32').s, /float32_t \* p1, uint8_t ifftFlag, uint8_t bitReverseFlag\);$/);
  assert.match(fn('arm_cfft_q15').s, /q15_t \* p1, uint8_t ifftFlag, uint8_t bitReverseFlag\);$/);
  assert.doesNotMatch(fn('arm_rfft_q31').s, /tmp|ifftFlag/);
  assert.equal(fn('arm_biquad_cascade_df2T_compute_coefs_f32'), undefined, 'Neon-only function');
  assert.match(fn('arm_biquad_cascade_df1_mve_init_f32').b, /Helium/);
});
